// Scene 2 "The meeting" (24 s), rendered on its own from meeting.html.
//   0–5.2 s   the Farmer hoes his field; the Adventurer walks in from the left
//   5.2–6.4   the Farmer stops, straightens up and turns; the Adventurer arrives
//   6.2–14.5  they take turns waving and saying "Bonjour", whoever faces the camera (WAVES below)
//   7.0–15.6  the camera circles them once, slowly
//   16.0–17.7 the Adventurer's goodbye wave and "Bonjour"
//   Every "Bonjour" pops up a low-poly speech bubble over the speaker: farmer purple, explorer orange
//   17.8–     he walks off to the right, out of frame by ~22 s
//   18.2–     the Farmer turns back to his field and hoes again from 19.2 s
// renderAt(t) draws the frame for time t (seconds). HyperFrames calls it on every seek.

import * as THREE from 'three';
import { config } from './config.js';
import {
  mulberry32, makeNoise, makeRenderer, makeGround, makeSky, makeLights,
  makeRock, scatter, loadProps, pickFrom, makeField, makeHoe, attachToBone, orientYZ,
  makeDirtBursts, loadCharacter, poseCharacter,
  asset,
} from './kit.js';
import { addGesture, SHRUG, ASK } from './gestures.js';
import { SpeechCast } from './bubble.js';

window.THREE = THREE; // lets the HyperFrames three.js adapter see the loading manager

const WIDTH = 1920, HEIGHT = 1080;
const ease = (name) => window.gsap.parseEase(name);
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v) => THREE.MathUtils.clamp(v, 0, 1);
const progress = (t, start, end) => clamp01((t - start) / (end - start));
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- timing (seconds) ----------

const T = {
  workUntil: 5.2, // farmer stops hoeing
  turnFarmer: [5.3, 6.3],
  walkEnd: 6.0, // adventurer arrives
  orbit: [7.0, 15.6], // one slow turn around them
  exitTurn: [17.5, 18.3], // adventurer turns towards the way out
  exitWalk: 17.8, // ...and walks off
  farmerBack: [18.2, 19.2], // farmer turns back to the field
  workAgain: 19.2, // ...and hoes again
  end: 24,
};

// ---------- places ----------

const FARMER_AT = v3(2.3, 0, -1.3); // at the front edge of the field
const WALK_FROM = v3(-9, 0, 3.4);
const WALK_TO = v3(0.2, 0, 0.1);
const EXIT_TOWARDS = v3(8, 0, 5); // he leaves to the right, passing in front of the field
const EXIT_SPEED = 1.5; // metres per second, the same pace as his walk in
const FIELD = { center: [4.8, -4.2], size: [7, 5.4], rows: 6 };
const MEET = v3().lerpVectors(WALK_TO, FARMER_AT, 0.5).setY(1.15); // camera circles this point

// ---------- scene ----------

const renderer = makeRenderer(document.getElementById('stage'), WIDTH, HEIGHT, config.exposure);
const scene = new THREE.Scene();
scene.background = new THREE.Color(config.sky.horizon);
scene.fog = new THREE.Fog(config.sky.horizon, config.fog.near, config.fog.far);
const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, 0.1, 600);

const rand = mulberry32(config.seed);
const noise = makeNoise(config.seed);
const ground = makeGround(config, noise);
scene.add(ground.mesh, makeSky(config), ...makeLights(config));

// ---------- props: field first, then everything else kept off the field and the path ----------

const S = config.scatter;
const layers = ['trees', 'deadTrees', 'bushes', 'grass', 'flowers'];
const props = await loadProps(asset('assets/nature'), [...new Set(layers.flatMap((l) => S[l].models))]);

scene.add(makeField({ ...FIELD, rand }));

const distToSegment = (x, z, a, b) => {
  const abx = b.x - a.x, abz = b.z - a.z;
  const k = clamp01(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz));
  return Math.hypot(x - (a.x + abx * k), z - (a.z + abz * k));
};
const inField = (x, z, margin) =>
  Math.abs(x - FIELD.center[0]) < FIELD.size[0] / 2 + margin &&
  Math.abs(z - FIELD.center[1]) < FIELD.size[1] / 2 + margin;
const pathStart = WALK_FROM.clone().addScaledVector(WALK_FROM.clone().sub(WALK_TO).normalize(), 20);
const blockedWithin = (halfWidth, aroundPeople, fieldMargin) => (x, z) =>
  distToSegment(x, z, pathStart, WALK_TO) < halfWidth ||
  distToSegment(x, z, WALK_TO, FARMER_AT) < halfWidth ||
  Math.hypot(x - FARMER_AT.x, z - FARMER_AT.z) < aroundPeople ||
  inField(x, z, fieldMargin);

// Big things share one "placed" list so they never overlap each other;
// grass and flowers get their own, so they can grow between bushes and rocks.
const solid = { rand, heightAt: ground.heightAt, isBlocked: blockedWithin(S.pathHalfWidth, 3, 2.5), placed: [] };
const cover = { rand, heightAt: ground.heightAt, isBlocked: blockedWithin(S.grassPathHalfWidth, 0.8, 0.5), placed: [] };

scene.add(scatter(S.trees, pickFrom(props, S.trees.models), solid));
scene.add(scatter(S.deadTrees, pickFrom(props, S.deadTrees.models), solid));
scene.add(scatter(S.bushes, pickFrom(props, S.bushes.models), solid));
scene.add(scatter(S.rocks, makeRock, solid));
scene.add(scatter(S.grass, pickFrom(props, S.grass.models), cover));
scene.add(scatter(S.flowers, pickFrom(props, S.flowers.models), cover));

// ---------- characters ----------

const [hero, farmer] = await Promise.all([
  loadCharacter(asset('assets/characters/Adventurer.gltf')),
  loadCharacter(asset('assets/characters/Farmer.gltf')),
]);
scene.add(hero.root, farmer.root);
// New clips made here (see gestures.js): the explorer's shrug, the farmer's "Ça va ?".
addGesture(hero, SHRUG);
addGesture(farmer, ASK);

// ---------- the hoe ----------
// The hoe is driven from the soil end: each frame its blade is put on a point in front of the
// farmer, and the handle is pointed up through his hand (which slides along it like a real grip).
// That way the blade really meets the ground, whatever the arm animation does.
const hoe = makeHoe(config.hoe.length);
scene.add(hoe);
const grip = attachToBone(farmer, 'Wrist.R', new THREE.Object3D(), { position: config.hoe.grip });

const WORK_CLIP = 'Interact'; // reach forward and pull back: with the hoe, a chop-and-drag stroke
const strokeSeconds = farmer.actions[WORK_CLIP].getClip().duration / config.hoeSpeed;

// One stroke, as [phase 0–1, distance in front of the farmer, blade height] in metres.
const STROKE = [
  [0.0, 0.8, 0.42], // lifted
  [0.22, 1.1, 0.38], // swung forward
  [0.32, 1.1, 0.02], // strike: into the soil
  [0.8, 0.72, 0.02], // dragged back through the soil
  [1.0, 0.8, 0.42], // lifted again
];
const STRIKE_PHASE = 0.32;

function strokeAt(t) {
  const u = ((t / strokeSeconds) % 1 + 1) % 1;
  let i = 0;
  while (u > STROKE[i + 1][0]) i++;
  const [u0, f0, y0] = STROKE[i], [u1, f1, y1] = STROKE[i + 1];
  const k = THREE.MathUtils.smoothstep(u, u0, u1);
  return { fwd: lerp(f0, f1, k), y: lerp(y0, y1, k) };
}

const _hand = v3(), _handLocal = v3(), _blade = v3();
function placeHoe(t) {
  farmer.root.updateMatrixWorld(true);
  grip.getWorldPosition(_hand);
  _handLocal.copy(_hand);
  farmer.root.worldToLocal(_handLocal);

  // Working: follow the stroke. In between: blade resting on the ground just in front of his hand.
  const work = strokeAt(t - (t >= T.workAgain - 0.6 ? T.workAgain : 0));
  const rest = ease('power2.inOut')(progress(t, T.workUntil - 0.1, T.workUntil + 0.5)) *
    (1 - ease('power2.inOut')(progress(t, T.workAgain - 0.6, T.workAgain)));
  _blade.set(_handLocal.x, lerp(work.y, 0.02, rest), lerp(work.fwd, _handLocal.z + 0.22, rest));
  farmer.root.localToWorld(_blade);

  hoe.position.copy(_blade);
  orientYZ(hoe, _hand.clone().sub(_blade), farmer.root.position.clone().sub(_blade).setY(0));
}

// Dirt kicked up at every strike while he works. Strike positions are worked out once, here.
const dirt = makeDirtBursts(14, config.seed + 7);
scene.add(dirt.group);
const strikes = [];

// Cue sheets: which animation plays when. "Interact" (reach down) with a hoe in hand reads as hoeing.
// The greeting: they take turns waving, each wave with a "Bonjour". A character only waves
// while facing the camera (the orbit decides who that is): the farmer 6.0–9.1 s and 12.5 s on,
// the adventurer 9.75–12.0 s. Entries: [who, start, seconds]. The voice clips in index.html are
// placed at start + VOICE_DELAY: if you change a time here, move its <audio> too.
const WAVES = [
  ['farmer', 6.2, 1.67],
  ['hero', 9.9, 2.0],
  ['farmer', 12.8, 1.67],
  ['hero', 16.0, 1.7], // goodbye: to the farmer, so we see his back, and that's fine
];
const VOICE_DELAY = 0.2; // the "Bonjour" starts as the hand comes up

// Opening clips, then Wave / Idle for each of this character's turns, then the closing clips.
function withWaves(who, opening, closing = []) {
  const waves = WAVES.filter(([w]) => w === who);
  const clips = [...opening];
  clips[clips.length - 1] = { ...clips[clips.length - 1], end: waves[0][1] };
  waves.forEach(([, at, seconds], i) => {
    clips.push({ clip: 'Wave', start: at, end: at + seconds, fade: 0.35 });
    const next = waves[i + 1]?.[1] ?? closing[0]?.start ?? 99;
    clips.push({ clip: 'Idle', start: at + seconds, end: next, fade: 0.35, offset: 0.4 * i });
  });
  return [...clips, ...closing];
}

const heroClips = withWaves('hero', [
  { clip: 'Walk', start: 0, end: T.walkEnd, fade: 0.4 },
  { clip: 'Idle', start: T.walkEnd, fade: 0.35 },
], [
  { clip: 'Walk', start: T.exitWalk, end: 99 },
]);
const farmerClips = withWaves('farmer', [
  { clip: WORK_CLIP, start: 0, end: T.workUntil, fade: 0.45, speed: config.hoeSpeed },
  { clip: 'Idle', start: T.workUntil, fade: 0.35 },
], [
  { clip: WORK_CLIP, start: T.workAgain, end: 99, speed: config.hoeSpeed },
]);

// Distance walked on the way out: a half-second pick-up, then a steady pace.
const exitDistance = (t) => {
  const s = Math.max(0, t - T.exitWalk);
  return s < 0.5 ? EXIT_SPEED * s * s : EXIT_SPEED * (s - 0.25);
};
const exitDir = EXIT_TOWARDS.clone().sub(WALK_TO).normalize();

const faceAngle = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
// Turn the short way round between two headings.
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

function placeCharacters(t) {
  // Adventurer: walks in, slowing into the stop, faces the farmer; at the end turns and walks off.
  const walk = ease('power1.out')(progress(t, 0, T.walkEnd + 0.3));
  hero.root.position.lerpVectors(WALK_FROM, WALK_TO, walk);
  hero.root.position.addScaledVector(exitDir, exitDistance(t));
  const facingFarmer = turn(
    faceAngle(WALK_FROM, WALK_TO), faceAngle(WALK_TO, FARMER_AT),
    ease('power2.inOut')(progress(t, T.walkEnd - 0.6, T.walkEnd + 0.5)),
  );
  hero.root.rotation.y = turn(
    facingFarmer, faceAngle(WALK_TO, EXIT_TOWARDS), ease('power2.inOut')(progress(t, ...T.exitTurn)),
  );
  poseCharacter(hero, heroClips, t);

  // Farmer: hoes facing into the field, turns to the adventurer, and back to the field at the end.
  farmer.root.position.copy(FARMER_AT);
  const towardsHero = ease('power2.inOut')(progress(t, ...T.turnFarmer)) *
    (1 - ease('power2.inOut')(progress(t, ...T.farmerBack)));
  farmer.root.rotation.y = turn(
    faceAngle(FARMER_AT, v3(FIELD.center[0] + 1, 0, FIELD.center[1])), faceAngle(FARMER_AT, WALK_TO),
    towardsHero,
  );
  poseCharacter(farmer, farmerClips, t);
  placeHoe(t);
  dirt.update(t, strikes, farmer.root);
}

// Both working spells: the opening one and the one after the goodbye.
for (const [from, until] of [[0, T.workUntil], [T.workAgain, T.end]]) {
  for (let k = 0; from + (k + STRIKE_PHASE) * strokeSeconds < until - 0.2; k++) {
    const time = from + (k + STRIKE_PHASE) * strokeSeconds;
    placeCharacters(time);
    strikes.push({ time, index: strikes.length, at: hoe.position.clone() });
  }
}
// ---------- speech bubbles ----------
// A "Bonjour !" bubble pops up over whoever speaks, for each wave in WAVES (SpeechCast, bubble.js).
// The voice starts VOICE_DELAY after the wave; the bubble a touch before it.
const B = config.bubbles;
const cast = new SpeechCast({
  scene, camera, ...B,
  speakers: Object.fromEntries(['hero', 'farmer'].map((who) => [who, {
    ...B[who], text: B.text, head: attachToBone(who === 'hero' ? hero : farmer, 'Head', new THREE.Object3D()),
  }])),
  speeches: WAVES.map(([who, at, seconds]) => ({ who, from: at + VOICE_DELAY - 0.12, until: at + seconds + B.linger })),
});

console.log('[french-show] hoe strikes at', strikes.map((s) => s.time.toFixed(3)).join(', '));

// ---------- camera ----------

// Opening: a wide view from the front-left that sees the field and the path.
const OPEN_FROM = v3(-5.6, 2.6, 9.6);
const OPEN_TO = v3(-4.4, 2.3, 8.2);
const ORBIT = { radius: 6.2, height: 2.3, turns: 1 };
const lookTarget = v3();
// After the orbit the camera holds and eases its aim towards the farmer, ending on him at work.
const FINAL_LOOK = v3().lerpVectors(MEET, FARMER_AT, 0.4).setY(MEET.y);

// Where the opening camera is at the moment the orbit starts, as an angle/radius around MEET.
const orbitStart = OPEN_TO.clone().sub(MEET);
const startAngle = Math.atan2(orbitStart.x, orbitStart.z);
const startRadius = Math.hypot(orbitStart.x, orbitStart.z);

function placeCamera(t) {
  if (t < T.orbit[0]) {
    // Slow drift while the story sets up; look from the farmer towards the approaching hero.
    camera.position.lerpVectors(OPEN_FROM, OPEN_TO, ease('sine.inOut')(progress(t, 0, T.orbit[0])));
    const heroHead = hero.root.position.clone().setY(1.2);
    const farmerHead = FARMER_AT.clone().setY(1.2);
    lookTarget.lerpVectors(farmerHead, heroHead, 0.45);
    lookTarget.lerp(MEET, ease('power2.inOut')(progress(t, 4.5, T.orbit[0])));
  } else {
    // Orbit: one full turn that starts and ends where the opening camera left off,
    // easing gently in and out so it never jerks. Radius and height pull in, then back out.
    const k = progress(t, ...T.orbit);
    const angle = startAngle + ease('sine.inOut')(k) * Math.PI * 2 * ORBIT.turns;
    const pullIn = ease('power2.inOut')(progress(t, T.orbit[0], T.orbit[0] + 2.2)) *
      (1 - ease('power2.inOut')(progress(t, T.orbit[1] - 2.2, T.orbit[1])));
    const radius = lerp(startRadius, ORBIT.radius, pullIn);
    const height = lerp(OPEN_TO.y, ORBIT.height, pullIn);
    camera.position.set(MEET.x + Math.sin(angle) * radius, height, MEET.z + Math.cos(angle) * radius);
    lookTarget.lerpVectors(MEET, FINAL_LOOK, ease('sine.inOut')(progress(t, 18, 22)));
  }
  camera.lookAt(lookTarget);
}

// Which side each speech bubble goes: towards the middle of the frame from the speaker.
cast.chooseSides((t) => { placeCharacters(t); placeCamera(t); });

// ---------- frame ----------

// Debug close-up: set config.debug.closeup = true, take snapshots, set it back.
// { who: 'hero' } looks at the adventurer instead of the farmer; { clip: 'Shrug' } plays that
// clip on a loop on whoever is looked at, from 0 s, so it can be checked frame by frame.
function placeDebugCamera() {
  const d = config.debug;
  const who = d.who === 'hero' ? hero : farmer;
  const p = who.root.position.clone();
  const a = who.root.rotation.y + (d.angle ?? 0.9);
  camera.position.set(p.x + Math.sin(a) * 3.2, 1.4, p.z + Math.cos(a) * 3.2);
  camera.lookAt(p.x, 0.95, p.z);
}

window.__renderAt = (t) => {
  if (config.debug?.clip) {
    placeCharacters(7); // both standing face to face
    poseCharacter(config.debug.who === 'hero' ? hero : farmer, [{ clip: config.debug.clip, start: 0, end: 99 }], t);
    if (config.debug.who !== 'hero') placeHoe(7);
  } else placeCharacters(t);
  if (config.debug?.closeup) placeDebugCamera();
  else placeCamera(t);
  camera.updateMatrixWorld(true);
  cast.update(t);
  renderer.render(scene, camera);
};
window.__renderAt(window.__hfThreeTime ?? 0);
window.__resolveSceneReady();
