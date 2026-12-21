// Reusable scene building blocks: random, ground, sky, lights, scatter, characters.
// Nothing here may depend on wall-clock time or Math.random: every render must be identical.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

// A project file's URL, resolved from this script's location (src/), so scenes can live in any folder.
export const asset = (path) => new URL(`../${path}`, import.meta.url).href;

// ---------- seeded randomness ----------

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth 2D value noise, deterministic for a given seed.
export function makeNoise(seed) {
  const hash = (x, z) => {
    let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = smooth(x - xi), zf = smooth(z - zi);
    const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, xf), THREE.MathUtils.lerp(c, d, xf), zf);
  };
}

// ---------- renderer ----------

export function makeRenderer(canvas, width, height, exposure) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

// ---------- ground ----------

// options.extraHeight(x, z) adds a shape on top (e.g. a hill); options.size / segments set the
// mesh: more segments where a shape needs detail (the defaults suit gentle, flat ground).
export function makeGround(cfg, noise, { extraHeight = () => 0, size = 240, segments = 120 } = {}) {
  const { clearingRadius, hills } = cfg.ground;
  const heightAt = (x, z) => {
    const d = Math.hypot(x, z);
    const blend = THREE.MathUtils.smoothstep(d, clearingRadius, clearingRadius + 6);
    const n = noise(x * 0.06, z * 0.06) * 0.7 + noise(x * 0.17, z * 0.17) * 0.3;
    return blend * n * hills * (1 + d * 0.02) + extraHeight(x, z);
  };

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: cfg.ground.color, flatShading: true, roughness: 1 }),
  );
  mesh.receiveShadow = true;
  return { mesh, heightAt };
}

// ---------- sky and fog ----------

export function makeSky(cfg) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(cfg.sky.top) },
      horizon: { value: new THREE.Color(cfg.sky.horizon) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      varying vec3 vDir;
      void main() {
        float h = pow(max(vDir.y, 0.0), 0.55);
        gl_FragColor = vec4(mix(horizon, top, h), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), material);
}

// ---------- lights ----------

export function makeLights(cfg) {
  const sun = new THREE.DirectionalLight(cfg.sun.color, cfg.sun.intensity);
  sun.position.set(...cfg.sun.position);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096); // no real-time budget when rendering: go sharp
  const s = cfg.sun.shadowSize;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;

  const fill = new THREE.HemisphereLight(cfg.fill.sky, cfg.fill.ground, cfg.fill.intensity);
  return [sun, sun.target, fill];
}

// ---------- props from model packs ----------

// Load each prop model once; clones share its geometry and textures.
export async function loadProps(folder, names) {
  const entries = await Promise.all(
    names.map(async (name) => {
      const gltf = await loader.loadAsync(`${folder}/${name}.gltf`);
      gltf.scene.traverse((m) => {
        if (!m.isMesh) return;
        for (const mat of [m.material].flat()) {
          // Leaves and flowers ship as alpha-blended cards. Cut-out (alpha test) instead:
          // no sorting glitches where hundreds of leaves overlap, and leaf-shaped shadows.
          if (mat.transparent || mat.alphaTest > 0) {
            mat.transparent = false;
            mat.alphaTest = 0.5;
            mat.side = THREE.DoubleSide;
            mat.depthWrite = true;
          }
        }
      });
      return [name, gltf.scene];
    }),
  );
  return Object.fromEntries(entries);
}

// A maker for scatter(): picks one of the given models at random and clones it.
export const pickFrom = (props, names) => (rand) => props[names[Math.floor(rand() * names.length)]].clone();

// ---------- distant mountains ----------

// One faceted mountain range along X, `z` metres away. Peaks every ~`spacing` m with valleys
// between. The height follows `profile(x)` (e.g. low in the middle, rising to the sides), so a
// range can frame the subject instead of competing with it. Distance haze is painted into the
// colour (`haze` 0–1 towards `hazeColor`), not left to the scene fog, so each layer can be paler
// than the one in front of it.
export function makeMountains({ z, width = 900, spacing = 34, profile, color, haze, hazeColor, seed }) {
  const rand = mulberry32(seed);
  const peaks = [];
  for (let x = -width / 2; x <= width / 2; x += spacing * (0.7 + rand() * 0.6)) {
    peaks.push({ x, h: profile(x) * (0.75 + rand() * 0.5), dz: (rand() - 0.5) * spacing * 0.6 });
  }
  const positions = [];
  const tri = (a, b, c) => positions.push(...a, ...b, ...c);
  const foot = -6, front = z + 60, back = z - 60;
  for (let i = 0; i < peaks.length - 1; i++) {
    const p = peaks[i], q = peaks[i + 1];
    const vx = (p.x + q.x) / 2, vh = Math.min(p.h, q.h) * (0.68 + rand() * 0.14); // a shallow saddle: rolling, not spiky
    const P = [p.x, p.h, z + p.dz], Q = [q.x, q.h, z + q.dz], V = [vx, vh, z + (p.dz + q.dz) / 2];
    const F0 = [p.x, foot, front], F1 = [q.x, foot, front], FV = [vx, foot, front];
    const B0 = [p.x, foot, back], B1 = [q.x, foot, back], BV = [vx, foot, back];
    // front faces (towards the camera), then back faces so the silhouette is closed
    tri(F0, FV, P); tri(FV, V, P); tri(FV, F1, V); tri(F1, Q, V);
    tri(B0, P, BV); tri(BV, P, V); tri(BV, V, B1); tri(B1, V, Q);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const tint = new THREE.Color(color).lerp(new THREE.Color(hazeColor), haze);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ color: tint, flatShading: true, fog: false, side: THREE.DoubleSide }),
  );
  mesh.receiveShadow = false;
  return mesh;
}

// ---------- signpost ----------

// A signpost: a wooden post centred under an arrow-shaped board pointing right (+X). The board's
// front (+Z) is painted cream with a dark border, `label` in bold dark letters and a painted
// arrow after it, so it reads clearly against grass and sky. The paint is a canvas texture using
// a font installed in the Docker image.
export function makeSignpost(label, { width = 1.7, height = 0.48, tip = 0.36, postHeight = 1.55 } = {}) {
  const sign = new THREE.Group();
  const w = width, h = height;

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, postHeight, 7), flat('#6e4a2c'));
  post.position.y = postHeight / 2;
  sign.add(post);

  // The board outline: a long rectangle ending in a big, clear arrow point on the right.
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2 - tip, -h / 2);
  shape.lineTo(w / 2 - tip, -h / 2 - 0.06); // the point flares out past the board: a real arrowhead
  shape.lineTo(w / 2, 0);
  shape.lineTo(w / 2 - tip, h / 2 + 0.06);
  shape.lineTo(w / 2 - tip, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();

  const board = new THREE.Group();
  // Centre the rectangular body (not the whole arrow) over the post, so it sits balanced.
  board.position.set(tip / 2, postHeight - h / 2 + 0.02, 0.08);
  sign.add(board);
  const depth = 0.06;
  board.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), flat('#8a6038')));

  // Painted front: the same outline, with UVs spanning its bounding box so the canvas maps 1:1.
  const face = new THREE.ShapeGeometry(shape);
  const bx = [-w / 2, w / 2], by = [-h / 2 - 0.06, h / 2 + 0.06];
  const uv = face.attributes.uv, fp = face.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    uv.setXY(i, (fp.getX(i) - bx[0]) / (bx[1] - bx[0]), (fp.getY(i) - by[0]) / (by[1] - by[0]));
  }
  const scale = 1400; // canvas pixels per metre
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((bx[1] - bx[0]) * scale);
  canvas.height = Math.round((by[1] - by[0]) * scale);
  const ctx = canvas.getContext('2d');
  const X = (x) => (x - bx[0]) * scale, Y = (y) => (by[1] - y) * scale;
  const outline = () => {
    ctx.beginPath();
    const pts = shape.getPoints();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
    ctx.closePath();
  };
  ctx.fillStyle = '#f3e7cc'; // cream paint
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  outline(); // dark painted border just inside the edge
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.035 * scale;
  ctx.strokeStyle = '#4a2a14';
  ctx.stroke();
  // The label, bold and dark, in the body of the board.
  const ink = '#2a1609';
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `bold ${Math.round(h * 0.56 * scale)}px "DejaVu Sans", sans-serif`;
  const textX = X(-w / 2 + 0.11);
  ctx.fillText(label, textX, Y(-0.01));
  // A painted arrow after the label: thick shaft and a solid head, pointing right.
  const textEnd = textX + ctx.measureText(label).width;
  const a0 = textEnd + 0.07 * scale, a1 = X(w / 2 - 0.12), ay = Y(0), aw = h * 0.13 * scale, ah = h * 0.3 * scale;
  const head = Math.min(0.17 * scale, (a1 - a0) * 0.55);
  ctx.beginPath();
  ctx.moveTo(a0, ay - aw / 2);
  ctx.lineTo(a1 - head, ay - aw / 2);
  ctx.lineTo(a1 - head, ay - ah);
  ctx.lineTo(a1, ay);
  ctx.lineTo(a1 - head, ay + ah);
  ctx.lineTo(a1 - head, ay + aw / 2);
  ctx.lineTo(a0, ay + aw / 2);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const painted = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 }));
  painted.position.z = depth + 0.002;
  board.add(painted);

  sign.traverse((m) => {
    if (m.isMesh) m.castShadow = m.receiveShadow = true;
  });
  return sign;
}

// ---------- stand-in rocks (until the pack's rock models are downloaded) ----------

const flat = (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95 });

export function makeRock(rand) {
  const geo = new THREE.DodecahedronGeometry(0.6, 0);
  const pos = geo.attributes.position;
  // Jitter shared corners the same way so the rock stays closed.
  const offsets = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!offsets.has(key)) offsets.set(key, 0.75 + rand() * 0.5);
    const k = offsets.get(key);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.7, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, flat(rand() > 0.5 ? '#8a8d8f' : '#7a7d80'));
  rock.position.y = 0.2;
  return rock;
}

// Place `count` objects in a ring around the origin, keeping spacing and the path clear.
export function scatter(
  { count, minRadius, maxRadius, spacing, minScale = 0.75, maxScale = 1.35 },
  make,
  { rand, heightAt, isBlocked, placed },
) {
  const group = new THREE.Group();
  let made = 0;
  for (let tries = 0; made < count && tries < count * 60; tries++) {
    const angle = rand() * Math.PI * 2;
    const r = minRadius + Math.sqrt(rand()) * (maxRadius - minRadius);
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    if (isBlocked(x, z)) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(spacing, p.spacing))) continue;
    const obj = make(rand);
    obj.position.set(x, heightAt(x, z) + obj.position.y, z);
    obj.rotation.y = rand() * Math.PI * 2;
    obj.scale.setScalar(minScale + rand() * (maxScale - minScale));
    obj.traverse((m) => {
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    group.add(obj);
    placed.push({ x, z, spacing });
    made++;
  }
  return group;
}

// ---------- farm ----------

// A crop field: dark soil, raised rows, and small plants along each row.
// center/size are in metres; the rows run along the X axis.
// A low-poly cabbage: a squashed core with a few open leaves around it.
export function makeCabbage(rand) {
  const cabbage = new THREE.Group();
  const greens = ['#8cc45a', '#7ab34c', '#9fd06a'];
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), flat(greens[Math.floor(rand() * 3)]));
  core.scale.set(1, 0.8, 1);
  core.position.y = 0.12;
  cabbage.add(core);
  const leafGeo = new THREE.CircleGeometry(0.17, 5);
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(leafGeo, flat('#6aa244'));
    leaf.material.side = THREE.DoubleSide;
    const a = (i / 5) * Math.PI * 2 + rand();
    leaf.position.set(Math.sin(a) * 0.14, 0.07, Math.cos(a) * 0.14);
    leaf.rotation.set(-Math.PI / 2 + 0.6, a, 0, 'YXZ');
    cabbage.add(leaf);
  }
  return cabbage;
}

// A pumpkin: a ribbed, squashed ball with a stem and a leaf or two at its foot.
export function makePumpkin(rand) {
  const pumpkin = new THREE.Group();
  const oranges = ['#e0782a', '#d86a1f', '#ea8a35'];
  const geo = new THREE.SphereGeometry(0.2, 10, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const rib = 1 + 0.09 * Math.cos(Math.atan2(z, x) * 8); // eight ribs round the middle
    pos.setXYZ(i, x * rib, pos.getY(i), z * rib);
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, flat(oranges[Math.floor(rand() * 3)]));
  body.scale.set(1, 0.68, 1);
  body.position.y = 0.12;
  pumpkin.add(body);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.09, 5), flat('#5d6b2e'));
  stem.position.y = 0.27;
  stem.rotation.z = (rand() - 0.5) * 0.5;
  pumpkin.add(stem);
  const leafGeo = new THREE.CircleGeometry(0.15, 5);
  for (let i = 0, n = 1 + Math.floor(rand() * 2); i < n; i++) {
    const leaf = new THREE.Mesh(leafGeo, flat('#5f9a3c'));
    leaf.material.side = THREE.DoubleSide;
    const a = rand() * Math.PI * 2;
    leaf.position.set(Math.sin(a) * 0.24, 0.03, Math.cos(a) * 0.24);
    leaf.rotation.set(-Math.PI / 2 + 0.25, a, 0, 'YXZ');
    pumpkin.add(leaf);
  }
  return pumpkin;
}

// crop: what grows on the ridges (a function of rand), spacing: metres between plants.
export function makeField({ center, size, rows, rand, crop = makeCabbage, spacing: along = 0.65 }) {
  const field = new THREE.Group();
  field.position.set(center[0], 0, center[1]);

  const soil = new THREE.Mesh(new THREE.PlaneGeometry(size[0] + 0.8, size[1] + 0.8), flat('#5a3f2a'));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.015;
  soil.receiveShadow = true;
  field.add(soil);

  const spacing = size[1] / rows;
  for (let r = 0; r < rows; r++) {
    const z = -size[1] / 2 + spacing * (r + 0.5);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(size[0], 0.16, spacing * 0.55, 12, 1, 1), flat('#6e4e33'));
    const pos = ridge.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setY(i, pos.getY(i) + (rand() - 0.5) * 0.06);
    ridge.geometry.computeVertexNormals();
    ridge.position.set(0, 0.08, z);
    ridge.castShadow = ridge.receiveShadow = true;
    field.add(ridge);

    for (let x = -size[0] / 2 + 0.4; x < size[0] / 2 - 0.2; x += along) {
      if (rand() < 0.12) continue; // a few gaps look hand-planted
      const plant = crop(rand);
      plant.position.set(x + (rand() - 0.5) * 0.12, 0.15, z + (rand() - 0.5) * 0.08);
      plant.rotation.y = rand() * Math.PI * 2;
      plant.scale.setScalar(0.85 + rand() * 0.35);
      plant.traverse((m) => {
        if (m.isMesh) m.castShadow = m.receiveShadow = true;
      });
      field.add(plant);
    }
  }
  return field;
}

// A low-poly hoe. Its origin is the blade's cutting edge (the point that touches the soil);
// the handle runs up the local +Y axis and the blade reaches back along +Z, towards the user.
export function makeHoe(length = 1.7) {
  const hoe = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, length, 6), flat('#8a6440'));
  handle.position.y = 0.1 + length / 2;
  hoe.add(handle);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 5), flat('#6f7377'));
  neck.position.set(0, 0.1, 0.06);
  neck.rotation.x = Math.PI / 2.6;
  hoe.add(neck);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.025), flat('#9aa0a6'));
  blade.position.set(0, 0.075, 0.13); // hangs down from the neck to the cutting edge at y≈0
  blade.rotation.x = -0.25;
  hoe.add(blade);
  hoe.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  return hoe;
}

// A low-poly spade, built like the hoe: origin at the blade's cutting edge, handle up +Y,
// so it is driven from the soil end the same way. The blade is in line with the handle.
export function makeSpade(length = 1.25) {
  const spade = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.02), flat('#9aa0a6'));
  blade.position.y = 0.14;
  spade.add(blade);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.1, 6), flat('#6f7377'));
  collar.position.y = 0.32;
  spade.add(collar);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, length - 0.45, 6), flat('#8a6440'));
  handle.position.y = 0.37 + (length - 0.45) / 2;
  spade.add(handle);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.035), flat('#7a5636'));
  grip.position.y = length - 0.06;
  spade.add(grip);
  spade.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  return spade;
}

// Point an object's local +Y along `up` and its local +Z as close as possible to `toward`.
export function orientYZ(object, up, toward) {
  const y = up.clone().normalize();
  const z = toward.clone().addScaledVector(y, -toward.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

// Clods of dirt kicked up at each hoe strike. update(t, strikes) shows the clods of every
// strike [{ time, at: Vector3 }] still in the air; a pure function of t like everything else.
export function makeDirtBursts(count, seed) {
  const rand = mulberry32(seed);
  const geo = new THREE.DodecahedronGeometry(0.035, 0);
  const mat = flat('#5b3d27');
  const group = new THREE.Group();
  const clods = Array.from({ length: count }, () => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.visible = false;
    group.add(mesh);
    // Mostly up and back towards the farmer, a little to the sides.
    const a = (rand() - 0.5) * 2.2;
    return { mesh, vx: Math.sin(a) * 0.6, vz: -0.3 - rand() * 0.7, vy: 1.4 + rand() * 1.1, spin: rand() * 9, size: 0.6 + rand() * 0.9 };
  });
  const LIFE = 0.65, G = -9.8;

  // frame: the farmer's root, so "back" means towards him whichever way he faces.
  function update(t, strikes, frame) {
    for (const c of clods) c.mesh.visible = false;
    // Strikes are further apart than a clod's flight, so at most one burst is in the air.
    const s = strikes.find((st) => t >= st.time && t < st.time + LIFE);
    if (!s) return;
    const dt = t - s.time;
    clods.forEach((c, i) => {
      const vary = 0.8 + 0.4 * ((Math.sin((i + 1) * 12.9898 + s.index * 78.233) * 43758.5453) % 1 + 1) % 1;
      const local = new THREE.Vector3(c.vx * vary * dt, c.vy * vary * dt + 0.5 * G * dt * dt, c.vz * vary * dt);
      if (local.y < -0.01) return; // landed: gone into the soil
      local.applyQuaternion(frame.quaternion);
      c.mesh.position.copy(s.at).add(local);
      c.mesh.rotation.set(c.spin * dt, c.spin * dt * 0.7, 0);
      c.mesh.scale.setScalar(c.size);
      c.mesh.visible = true;
    });
  }
  return { group, update };
}

// Attach an object to a named bone (e.g. "Wrist.R") so it follows the animation.
export function attachToBone(character, boneName, object, { position = [0, 0, 0], rotation = [0, 0, 0] } = {}) {
  // GLTFLoader strips characters like "." from node names: "Wrist.R" becomes "WristR".
  const bone =
    character.root.getObjectByName(boneName) ??
    character.root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(boneName));
  if (!bone) throw new Error(`No bone "${boneName}"`);
  object.position.set(...position);
  object.rotation.set(...rotation);
  bone.add(object);
  return object;
}

// ---------- characters ----------

export async function loadCharacter(url) {
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  root.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false; // skinned meshes move outside their bind-pose bounds
    }
  });
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    action.play();
    action.setEffectiveWeight(0);
    actions[clip.name] = action;
  }
  return { root, mixer, actions };
}

// Pose a character at time t from a list of clip segments, cross-fading between them.
// segments: [{ clip, start, end, fade = 0.35, loop = true, speed = 1 }]
// Pure function of t: seeking backwards or jumping around gives the same pose.
export function poseCharacter(character, segments, t) {
  for (const action of Object.values(character.actions)) action.setEffectiveWeight(0);

  segments.forEach((seg, i) => {
    const fadeIn = i === 0 ? 0 : (segments[i - 1].fade ?? 0.35);
    const fadeOut = i === segments.length - 1 ? 0 : (seg.fade ?? 0.35);
    let w = 1;
    if (fadeIn > 0) w = Math.min(w, THREE.MathUtils.clamp((t - seg.start) / fadeIn, 0, 1));
    else if (t < seg.start) w = 0;
    if (fadeOut > 0) w = Math.min(w, THREE.MathUtils.clamp(1 - (t - seg.end) / fadeOut, 0, 1));
    else if (t > seg.end) w = 0;
    if (w <= 0) return;

    const action = character.actions[seg.clip];
    if (!action) throw new Error(`Unknown clip "${seg.clip}"`);
    const duration = action.getClip().duration;
    const local = Math.max(0, t - seg.start) * (seg.speed ?? 1) + (seg.offset ?? 0);
    action.time = seg.loop === false ? Math.min(local, duration - 1e-4) : local % duration;
    action.setEffectiveWeight(action.getEffectiveWeight() + w);
  });

  character.mixer.update(0);
}
