// Scene 1 "Over the hill" (6 s), rendered on its own from hill.html.
//   0–1 s    an empty crest against the sky, a "Naples →" sign at screen right
//   ~1–2 s   the explorer's head and face rise over the crest as he climbs towards us
//   ~3.6 s   his whole body is in view; he keeps walking towards the camera
// renderAt(t) draws the frame for time t (seconds). HyperFrames calls it on every seek.

import * as THREE from 'three';
import { config } from './config.js';
import {
  mulberry32, makeNoise, makeRenderer, makeGround, makeSky, makeLights,
  makeRock, scatter, loadProps, pickFrom, makeSignpost, makeMountains, loadCharacter, poseCharacter,
  asset,
} from './kit.js';

window.THREE = THREE; // lets the HyperFrames three.js adapter see the loading manager

const WIDTH = 1920, HEIGHT = 1080;
const H = config.hill;
const ease = (name) => window.gsap.parseEase(name);
const clamp01 = (v) => THREE.MathUtils.clamp(v, 0, 1);
const progress = (t, start, end) => clamp01((t - start) / (end - start));

// ---------- scene ----------

const renderer = makeRenderer(document.getElementById('stage'), WIDTH, HEIGHT, config.exposure);
const scene = new THREE.Scene();
scene.background = new THREE.Color(config.sky.horizon);
scene.fog = new THREE.Fog(config.sky.horizon, H.mist.near, H.mist.far); // light mist: only the distance softens
const camera = new THREE.PerspectiveCamera(H.camera.fov, WIDTH / HEIGHT, 0.1, 600); // longer lens: he reads bigger

const rand = mulberry32(H.seed);
const noise = makeNoise(H.seed);
// A rounded hill: highest at the origin, sloping away in every direction, so its skyline curves
// down on both sides of the frame. `width` (along the path) sets the reveal; `across` its breadth.
const hill = (x, z) =>
  H.height * Math.exp(-(z * z) / (2 * H.width * H.width) - (x * x) / (2 * H.across * H.across));
// A finer mesh than the meeting scene's, so the crest's silhouette is smooth enough to hide him.
const ground = makeGround(config, noise, { extraHeight: hill, size: 160, segments: 220 });
scene.add(ground.mesh, makeSky(config), ...makeLights(config));

// ---------- distance: mountains (paler with each layer), then a treeline ----------

H.mountains.layers.forEach((layer, i) => {
  const profile = (x) => {
    const k = THREE.MathUtils.smoothstep(Math.abs(x - H.camera.at[0]), layer.valley, layer.valley * 4.5);
    return THREE.MathUtils.lerp(layer.middle, layer.sides, k);
  };
  scene.add(makeMountains({
    z: layer.z, profile, spacing: layer.spacing, color: H.mountains.color, haze: layer.haze,
    hazeColor: H.mountains.hazeColor,
    seed: H.seed * 31 + i,
  }));
});

// ---------- the sign ----------

const sign = makeSignpost(H.sign.label);
sign.position.set(H.sign.at[0], ground.heightAt(H.sign.at[0], H.sign.at[1]) - 0.05, H.sign.at[1]);
sign.rotation.y = H.sign.turn; // turned a little towards the camera
scene.add(sign);

// ---------- dressing: keep the path, the sign and the lens clear ----------

const [camX, camZ] = H.camera.at;
const blocked = (pathHalf, signGap, lensGap) => (x, z) =>
  Math.abs(x - H.walkFrom[0]) < pathHalf ||
  Math.hypot(x - H.sign.at[0], z - H.sign.at[1]) < signGap ||
  Math.hypot(x - camX, z - camZ) < lensGap;

const S = config.scatter;
const layers = ['trees', 'bushes', 'grass', 'flowers'];
const props = await loadProps(asset('assets/nature'), [...new Set(layers.flatMap((l) => S[l].models))]);

// Framing trees and bushes, placed by hand so the two sides balance.
const placed = [];
for (const [model, x, z, size, turn] of [...H.trees, ...H.bushes]) {
  const obj = props[model].clone();
  obj.position.set(x, ground.heightAt(x, z), z);
  obj.scale.setScalar(size);
  obj.rotation.y = turn;
  obj.traverse((m) => {
    if (m.isMesh) m.castShadow = m.receiveShadow = true;
  });
  scene.add(obj);
  placed.push({ x, z, spacing: 4 });
}

// Scattered (not hand-placed) trees and bushes stay out of a wide strip behind the crest, so he
// rises over the hill against clear sky.
const behindCrest = (x, z) => Math.abs(x) < 5.5 && z < -1;
const clear = blocked(2.0, 1.6, 4);
const solid = { rand, heightAt: ground.heightAt, isBlocked: (x, z) => clear(x, z) || behindCrest(x, z), placed };
const cover = { rand, heightAt: ground.heightAt, isBlocked: blocked(0.55, 0.6, 1.8), placed: [] };

// The treeline: a loose row of trees across the view, softened by the mist.
const lineRand = mulberry32(H.seed + 101);
const T = H.treeline;
const treeline = new THREE.Group();
for (let i = 0; i < T.count; i++) {
  const x = -80 + (160 * (i + lineRand())) / T.count;
  if (Math.abs(x - camX) < T.gap) continue;
  const z = -(T.from + lineRand() * (T.to - T.from));
  const tree = pickFrom(props, S.trees.models)(lineRand);
  tree.position.set(x, ground.heightAt(x, z), z);
  tree.scale.setScalar(1.0 + lineRand() * 0.6);
  tree.rotation.y = lineRand() * Math.PI * 2;
  treeline.add(tree); // no shadows needed this far away
}
scene.add(treeline);

// Far trees and bushes only, for depth: the near frame is the hand-placed set above.
scene.add(scatter({ ...S.trees, count: 40, minRadius: 20 }, pickFrom(props, S.trees.models), solid));
scene.add(scatter({ ...S.bushes, count: 16, minRadius: 10, maxRadius: 24 }, pickFrom(props, S.bushes.models), solid));
scene.add(scatter({ ...S.rocks, count: 6, minRadius: 3 }, makeRock, solid));
scene.add(scatter({ ...S.grass, count: 380, maxRadius: 22 }, pickFrom(props, S.grass.models), cover));
scene.add(scatter({ ...S.flowers, count: 80, minRadius: 1, maxRadius: 20 }, pickFrom(props, S.flowers.models), cover));

// ---------- the explorer ----------

const hero = await loadCharacter(asset('assets/characters/Adventurer.gltf'));
scene.add(hero.root);
const heroClips = [{ clip: 'Walk', start: 0, end: 99, speed: H.walkClipSpeed, offset: 0.3 }];

function placeHero(t) {
  const x = H.walkFrom[0], z = H.walkFrom[1] + H.walkSpeed * t;
  hero.root.position.set(x, ground.heightAt(x, z), z);
  hero.root.rotation.y = 0; // facing +Z: towards the camera
  poseCharacter(hero, heroClips, t);
}

// ---------- camera: low on our side of the crest, looking up at it; a very slow push-in ----------

// It looks at the crest for the reveal, then eases to his chest as he comes closer, so his
// whole body stays in frame instead of walking out of the top of it.
const crestLook = new THREE.Vector3(...H.camera.lookAt);
const lookAt = new THREE.Vector3();
function placeCamera(t) {
  const z = THREE.MathUtils.lerp(camZ, H.camera.pushTo, ease('sine.inOut')(progress(t, 0, 6)));
  camera.position.set(camX, ground.heightAt(camX, z) + H.camera.eye, z);
  const chest = hero.root.position.clone().add(new THREE.Vector3(0.35, 0.95, 0));
  lookAt.lerpVectors(crestLook, chest, ease('sine.inOut')(progress(t, 2.8, 5.6)));
  camera.lookAt(lookAt);
}

// ---------- frame ----------

window.__renderAt = (t) => {
  placeHero(t);
  placeCamera(t);
  renderer.render(scene, camera);
};
window.__renderAt(window.__hfThreeTime ?? 0);
window.__resolveSceneReady();
