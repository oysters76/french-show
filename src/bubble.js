// A low-poly 3D speech bubble: a faceted slab with a flat front face for the words and a
// spiked tail. Drop it into any scene like any other Object3D.
//
//   import { SpeechBubble } from './bubble.js';
//   const bubble = new SpeechBubble({ text: 'BONJOUR !', color: '#e8734f' });
//   scene.add(bubble);
//   bubble.position.set(0, 2, 0);
//   bubble.rotation.y = 0.3;          // rotate / scale / move like any Object3D
//   bubble.setColor('#3fa7a0');       // recolour (the facet shading follows the light)
//   bubble.setText('ÇA VA ?');        // rewrite the words ('\n' breaks a line)
//   bubble.setTextColor('#2a1609');   // ink colour
//   bubble.setUnderline(false);       // the thin rule under the last line
//   bubble.setOutline('#2b0f3d');     // a dark stroke round the letters (null for none)
//
// Options (all optional):
//   text        words on the front, '\n' for a new line           'LOW POLY\nSPEECH BUBBLE'
//   color       body colour                                        '#e8734f'
//   textColor   ink                                                '#ffffff'
//   underline   thin rule under the last line                      true
//   outline     colour of a stroke round the letters, for contrast  null (none)
//   glow        0–1: how much of the colour shows even in shade     0
//   font        canvas font family                                 '"DejaVu Sans", sans-serif'
//   align       'left' | 'center'                                  'left'
//   width       body width in metres (height follows the outline)  2.2
//   depth       thickness front to back, in metres                 0.6
//   tail        'right' | 'left' | false                           'right'
//   seed        reshapes the facets (same seed, same bubble)       1
//   jitter      how lumpy the facets are, 0 = smooth slab          1
//
// Setters cache their last value, so calling them from renderAt(t) on every frame is cheap.
// Deterministic: no Math.random, no clocks. The same options always build the same bubble.

import * as THREE from 'three';

// The body outline, traced from a classic low-poly bubble: a lopsided octagon, wider than tall.
// Units: width ≈ 2.2. Counter-clockwise, starting at the pointed left side.
const OUTLINE = [
  [-1.1, 0.07], [-1.03, 0.4], [-0.58, 0.72], [0.12, 0.82], [0.87, 0.64],
  [1.12, 0.14], [1.02, -0.19], [0.67, -0.69], [0.07, -0.81], [-0.53, -0.64], [-0.98, -0.29],
];
// How far in from the edge the flat front face starts (per outline point): uneven on purpose,
// so the bevel facets around the edge come out in different widths, as in the hand-made look.
const INSET = [0.74, 0.8, 0.78, 0.83, 0.76, 0.8, 0.84, 0.86, 0.8, 0.78, 0.82];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Triangles in, flat-shaded geometry out. Each triangle is wound to face away from `centre`, so
// the shape building below doesn't have to care about vertex order.
function facetGeometry(tris, centre) {
  const pos = [];
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3(), mid = new THREE.Vector3();
  for (let [a, b, c] of tris) {
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac);
    mid.copy(a).add(b).add(c).divideScalar(3).sub(centre);
    if (n.dot(mid) < 0) [b, c] = [c, b];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals(); // non-indexed, so every facet keeps its own flat normal
  return geo;
}

export class SpeechBubble extends THREE.Group {
  constructor({
    text = 'LOW POLY\nSPEECH BUBBLE',
    color = '#e8734f',
    textColor = '#ffffff',
    underline = true,
    outline = null,
    glow = 0,
    font = '"DejaVu Sans", sans-serif',
    align = 'left',
    width = 2.2,
    depth = 0.6,
    tail = 'right',
    seed = 1,
    jitter = 1,
  } = {}) {
    super();
    this.name = 'SpeechBubble';
    const rand = mulberry32(seed);
    const k = width / 2.2; // outline units -> metres
    const half = depth / 2;
    const wob = (amount) => (rand() - 0.5) * 2 * amount * jitter;

    // ---- body: outer rim ring, flat front plateau, flat back plateau ----
    const V = (x, y, z) => new THREE.Vector3(x * k, y * k, z);
    const rim = OUTLINE.map(([x, y]) => V(x + wob(0.04), y + wob(0.04), wob(half * 0.35)));
    const front = OUTLINE.map(([x, y], i) => V(x * INSET[i] + wob(0.03), y * INSET[i] + wob(0.03), half));
    const back = OUTLINE.map(([x, y], i) => V(x * INSET[i] + wob(0.03), y * INSET[i] + wob(0.03), -half));
    const fc = V(0, 0, half), bc = V(0, 0, -half);

    const tris = [];
    const n = OUTLINE.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      // Alternate the diagonal so neighbouring bevels don't all lean the same way.
      const flip = i % 2 === 0;
      for (const ring of [front, back]) {
        if (flip) tris.push([rim[i], rim[j], ring[j]], [rim[i], ring[j], ring[i]]);
        else tris.push([rim[i], rim[j], ring[i]], [rim[j], ring[j], ring[i]]);
      }
      tris.push([fc, front[i], front[j]], [bc, back[i], back[j]]);
    }
    const bodyGeo = facetGeometry(tris, new THREE.Vector3(0, 0, 0));

    // ---- tail: a three-sided spike from the lower corner, its base buried in the body ----
    const side = tail === 'left' ? -1 : 1;
    const T = (x, y, z) => new THREE.Vector3(side * x * k, y * k, z);
    const tailTris = [];
    if (tail) {
      const a = T(0.6, -0.52, half * 0.95), b = T(0.92, -0.18, half * 0.1), c = T(0.68, -0.5, -half * 0.8);
      const tip = T(1.2, -1.32, half * 0.25);
      tailTris.push([a, b, tip], [b, c, tip], [c, a, tip], [a, b, c]);
    }
    const tailCentre = T(0.8, -0.6, 0);

    this.material = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, metalness: 0 });
    this.glow = glow;
    this.material.emissive.set(color).multiplyScalar(glow);
    this.body = new THREE.Mesh(bodyGeo, this.material);
    this.add(this.body);
    if (tail) {
      this.tail = new THREE.Mesh(facetGeometry(tailTris, tailCentre), this.material);
      this.add(this.tail);
    }

    // ---- the words: a transparent canvas laid on the front plateau ----
    // The plateau's safe box: well inside the inset ring, so letters never touch a bevel.
    const xs = front.map((p) => p.x), ys = front.map((p) => p.y);
    this.textBox = {
      w: (Math.max(...xs) - Math.min(...xs)) * 0.8,
      h: (Math.max(...ys) - Math.min(...ys)) * 0.7,
    };
    this.pxPerMetre = 900;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(this.textBox.w * this.pxPerMetre);
    this.canvas.height = Math.round(this.textBox.h * this.pxPerMetre);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.label = new THREE.Mesh(
      new THREE.PlaneGeometry(this.textBox.w, this.textBox.h),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, depthWrite: false }),
    );
    this.label.position.set(0, 0.02 * k, half + 0.004);
    this.add(this.label);

    this.traverse((m) => {
      if (m.isMesh && m !== this.label) m.castShadow = m.receiveShadow = true;
    });

    this._text = { text, textColor, underline, outline, font, align };
    this._drawText();
  }

  setColor(color) {
    this.material.color.set(color);
    this.material.emissive.set(color).multiplyScalar(this.glow);
    return this;
  }

  setText(text) {
    return this._update({ text });
  }

  setTextColor(textColor) {
    return this._update({ textColor });
  }

  setUnderline(underline) {
    return this._update({ underline });
  }

  setOutline(outline) {
    return this._update({ outline });
  }

  setFont(font) {
    return this._update({ font });
  }

  _update(changes) {
    const next = { ...this._text, ...changes };
    if (Object.keys(changes).every((key) => next[key] === this._text[key])) return this;
    this._text = next;
    this._drawText();
    return this;
  }

  _drawText() {
    const { text, textColor, underline, outline, font, align } = this._text;
    const ctx = this.canvas.getContext('2d');
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    const lines = String(text).split('\n');
    if (!lines.join('').trim()) {
      this.texture.needsUpdate = true;
      return;
    }

    // Narrow the letters a touch, for a condensed poster look in any font.
    const squash = 0.86;
    // Fit: the biggest size where the widest line fits the box width and all lines its height.
    const probe = 100;
    ctx.font = `bold ${probe}px ${font}`;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width)) * squash;
    const lineGap = 1.28;
    const rule = underline ? 0.42 : 0; // extra height for the rule, in lines
    const byWidth = (W * 0.94 * probe) / widest;
    const byHeight = (H * 0.98) / (lines.length * lineGap + rule);
    const size = Math.min(byWidth, byHeight, H * 0.62); // short words don't balloon
    ctx.font = `bold ${size}px ${font}`;

    const lineH = size * lineGap;
    const blockH = lines.length * lineH + rule * size;
    const top = (H - blockH) / 2;
    const widths = lines.map((l) => ctx.measureText(l).width * squash);
    const blockW = Math.max(...widths);
    const left = (W - blockW) / 2;

    const stroke = size * 0.16; // outline thickness (half of it shows outside the letters)
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    lines.forEach((line, i) => {
      const x = align === 'center' ? (W - widths[i]) / 2 : left;
      ctx.save();
      ctx.translate(x, top + lineH * (i + 0.5));
      ctx.scale(squash, 1);
      if (outline) {
        ctx.strokeStyle = outline;
        ctx.lineWidth = stroke;
        ctx.strokeText(line, 0, 0);
      }
      ctx.fillText(line, 0, 0);
      ctx.restore();
    });
    if (underline) {
      const y = top + lines.length * lineH + size * 0.12;
      const w = widths[widths.length - 1];
      const x = align === 'center' ? (W - w) / 2 : left;
      const h = Math.max(2, size * 0.07);
      if (outline) {
        ctx.fillStyle = outline;
        ctx.fillRect(x - stroke / 2, y - stroke / 2, w + stroke, h + stroke);
        ctx.fillStyle = textColor;
      }
      ctx.fillRect(x, y, w, h);
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.traverse((m) => {
      if (m.isMesh) {
        m.geometry.dispose();
        m.material.dispose();
      }
    });
    this.texture.dispose();
  }
}

export const makeSpeechBubble = (options) => new SpeechBubble(options);

// ---------- speech bubbles over talking characters ----------
// One bubble per line of dialogue: it pops up over the speaker, faces the camera, and sits above
// the head, off to the side towards the middle of the frame, its tail pointing down at the head.
//
//   const cast = new SpeechCast({
//     scene, camera,
//     speakers: { hero: { head, text, color, ink, outline, seed }, ... },  // head: an Object3D on the head bone
//     speeches: [{ who: 'hero', from: 6.1, until: 8.4 }, ...],
//     width, lift, readableAt, glow, underline,
//   });
//   cast.chooseSides((t) => { placeCharacters(t); placeCamera(t); });   // once, after setup
//   cast.update(t);                                                     // every frame, after the camera
//
// Each speaker gets two bubbles (tail left / tail right); which one a speech uses is worked out
// once, from where the speaker is on screen in the middle of it.
const _progress = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const _head = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();

export class SpeechCast {
  constructor({ scene, camera, speakers, speeches, width = 1.15, lift = 0.85, readableAt = 7, glow = 0.35, underline = false }) {
    Object.assign(this, { camera, speakers, width, lift, readableAt });
    this.speeches = speeches.map((s) => ({ tail: 'right', ...s }));
    this.bubbles = {};
    for (const [who, look] of Object.entries(speakers)) {
      this.bubbles[who] = {};
      for (const tail of ['left', 'right']) {
        const b = new SpeechBubble({
          text: look.text, color: look.color, textColor: look.ink, outline: look.outline,
          underline, tail, width, depth: width * 0.26, seed: look.seed, glow,
        });
        b.traverse((m) => {
          if (m.isMesh) {
            m.castShadow = false; // a floating bubble shouldn't shadow the grass
            m.material.fog = false;
          }
        });
        b.visible = false;
        scene.add(b);
        this.bubbles[who][tail] = b;
      }
    }
  }

  // placeAt(t) must pose the characters and the camera for time t.
  chooseSides(placeAt) {
    for (const s of this.speeches) {
      placeAt((s.from + s.until) / 2);
      this.camera.updateMatrixWorld(true);
      this.speakers[s.who].head.getWorldPosition(_head).project(this.camera);
      s.tail = _head.x > 0 ? 'right' : 'left'; // on the right half: bubble to its left, tail pointing right
    }
  }

  update(t) {
    const ease = (name) => window.gsap.parseEase(name);
    const { camera } = this;
    for (const pair of Object.values(this.bubbles)) pair.left.visible = pair.right.visible = false;
    for (const s of this.speeches) {
      if (t < s.from || t > s.until) continue;
      const b = this.bubbles[s.who][s.tail];
      const grow = ease('back.out(2.2)')(_progress(t, s.from, s.from + 0.35));
      const shrink = 1 - ease('power2.in')(_progress(t, s.until - 0.25, s.until));
      b.visible = true;
      // Grow with distance in the wide shots, so the words stay easy to read.
      this.speakers[s.who].head.getWorldPosition(_head);
      const reach = Math.max(1, _head.distanceTo(camera.position) / this.readableAt);
      b.scale.setScalar(Math.max(0.001, grow * shrink * reach));
      // Face the camera, with a little lively wobble.
      b.quaternion.copy(camera.quaternion);
      b.rotateZ(0.05 * Math.sin((t - s.from) * 3.1));
      b.rotateY(0.12 * Math.sin((t - s.from) * 1.7));
      // Above the head, shifted sideways so the tail tip lands near it.
      _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const side = s.tail === 'right' ? -1 : 1; // tail on the right: the bubble sits to the head's left
      b.position.copy(_head)
        .addScaledVector(_right, side * this.width * 0.5 * reach)
        .addScaledVector(_up, (this.lift + 0.03 * Math.sin((t - s.from) * 2.4)) * reach);
    }
  }
}
