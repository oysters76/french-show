// Scene 3 "Comment ça va ?" (39 s), rendered on its own from farm.html. Built the same way as
// meeting.js (scene 2), with a different farmer, field and lines:
//   0–5.2 s   the farmer (Worker) digs his pumpkin patch at screen right; the explorer walks in from the left
//   5.2–6.3   the farmer stops, straightens up and turns; the explorer arrives
//   7.0–31.0  the camera circles them three times; the exchange is said three times, so it sinks in:
//             each line when the camera is in front of whoever says it (LINES below)
//   27.2      the farmer nods; 31.0 both wave goodbye
//   32.7–     the explorer walks on to the right, past the farmer, and out of frame
//   34.9–     the farmer turns back to his patch and digs again from 35.9 s
// The voice clips in farm.html are placed on these times: move them together.
// Each line pops up in a speech bubble over the speaker (SpeechCast, bubble.js).

import * as THREE from 'three';
import { config } from './config.js';
import {
  mulberry32, makeNoise, makeRenderer, makeGround, makeSky, makeLights,
  makeRock, scatter, loadProps, pickFrom, makeField, makePumpkin, makeSpade, attachToBone, orientYZ,
  makeDirtBursts, loadCharacter, poseCharacter,
  asset,
} from './kit.js';
import { addGesture, SHRUG, ASK, NOD } from './gestures.js';
import { SpeechCast } from './bubble.js';

window.THREE = THREE; // lets the HyperFrames three.js adapter see the loading manager

const WIDTH = 1920, HEIGHT = 1080;
const F = config.farm;
const ease = (name) => window.gsap.parseEase(name);
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v) => THREE.MathUtils.clamp(v, 0, 1);
const progress = (t, start, end) => clamp01((t - start) / (end - start));
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- timing (seconds) ----------

const T = {
  workUntil: 5.2, // farmer stops digging
  turnFarmer: [5.3, 6.3],
  walkEnd: 6.0, // explorer arrives
  orbit: [7.0, 31.0], // three turns around them, ~7 s each at full speed
  goodbye: 31.0, // both wave
  exitTurn: [32.4, 33.2], // explorer turns towards the way on
  exitWalk: 32.7, // ...and walks off, past the farmer
  farmerBack: [34.9, 35.9], // farmer turns back to the patch once he has passed
  workAgain: 35.9, // ...and digs again
  end: 39,
};

// The exchange, three times. Each line starts as the camera comes round to face the speaker
// (farmer: the opening, then 13.0 and 20.0 s; explorer: 9.4, 16.5 and 23.6 s into each window).
// The voices in farm.html start VOICE_DELAY later: move them with these.
const LINES = [
  ['farmer', 6.3], ['hero', 9.6],
  ['farmer', 13.1], ['hero', 16.6],
  ['farmer', 20.1], ['hero', 23.65],
];
const VOICE_DELAY = 0.2; // the words start as the gesture gets going

// ---------- places ----------
// Seen from the opening camera (in front, slightly left): the explorer comes in from the left,
// the farmer stands at the front corner of his patch on the right, and the way on runs further right.

const FARMER_AT = v3(2.6, 0, -0.5);
const WALK_FROM = v3(-9.6, 0, 1.6);
const WALK_TO = v3(0, 0, 0);
const EXIT_TOWARDS = v3(14, 0, 4.5); // passes ~1.3 m in front of the farmer, clear of the patch
const EXIT_SPEED = 1.5; // metres per second, the same pace as his walk in
const FIELD = { center: [5.6, -2.9], size: [5, 4], rows: 5, crop: makePumpkin, spacing: 0.85 };
const MEET = v3().lerpVectors(WALK_TO, FARMER_AT, 0.5).setY(1.15); // camera circles this point

// ---------- scene ----------

const renderer = makeRenderer(document.getElementById('stage'), WIDTH, HEIGHT, config.exposure);
const scene = new THREE.Scene();
scene.background = new THREE.Color(config.sky.horizon);
scene.fog = new THREE.Fog(config.sky.horizon, config.fog.near, config.fog.far);
const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, 0.1, 600);

const rand = mulberry32(F.seed);
const noise = makeNoise(F.seed);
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
const pathEnd = EXIT_TOWARDS.clone().addScaledVector(EXIT_TOWARDS.clone().sub(WALK_TO).normalize(), 20);
const blockedWithin = (halfWidth, aroundPeople, fieldMargin) => (x, z) =>
  distToSegment(x, z, pathStart, WALK_TO) < halfWidth ||
  distToSegment(x, z, WALK_TO, pathEnd) < halfWidth ||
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
  loadCharacter(asset('assets/characters/Worker.gltf')),
]);
scene.add(hero.root, farmer.root);
// The clips these models don't have (gestures.js): his shrug, the farmer's question and nod.
addGesture(hero, SHRUG);
addGesture(farmer, ASK);
addGesture(farmer, NOD);

// ---------- the spade ----------
// Driven from the soil end like the hoe in meeting.js: each frame the blade is put on a point in
// front of the farmer, and the handle is pointed up through his hand (which slides along it).
const spade = makeSpade(F.spade.length);
scene.add(spade);
const grip = attachToBone(farmer, 'Wrist.R', new THREE.Object3D(), { position: F.spade.grip });

const WORK_CLIP = 'Interact'; // reach forward and pull back: with the spade, push in and lever up
const strokeSeconds = farmer.actions[WORK_CLIP].getClip().duration / F.digSpeed;

// One dig, as [phase 0–1, distance in front of the farmer, blade height] in metres.
// Below zero the blade is in the soil.
const STROKE = [
  [0.0, 0.5, 0.3], // lifted
  [0.22, 0.68, 0.22], // brought forward
  [0.32, 0.68, -0.12], // strike: driven into the soil
  [0.62, 0.6, -0.1], // levered back
  [0.8, 0.52, 0.1], // lifting the clod
  [1.0, 0.5, 0.3], // lifted again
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
function placeSpade(t) {
  farmer.root.updateMatrixWorld(true);
  grip.getWorldPosition(_hand);
  _handLocal.copy(_hand);
  farmer.root.worldToLocal(_handLocal);

  // Working: follow the dig. In between: blade resting on the ground just in front of his hand.
  const work = strokeAt(t - (t >= T.workAgain - 0.6 ? T.workAgain : 0));
  const rest = ease('power2.inOut')(progress(t, T.workUntil - 0.1, T.workUntil + 0.5)) *
    (1 - ease('power2.inOut')(progress(t, T.workAgain - 0.6, T.workAgain)));
  _blade.set(_handLocal.x, lerp(work.y, 0.02, rest), lerp(work.fwd, _handLocal.z + 0.18, rest));
  farmer.root.localToWorld(_blade);

  spade.position.copy(_blade);
  orientYZ(spade, _hand.clone().sub(_blade), farmer.root.position.clone().sub(_blade).setY(0));
}

// Dirt thrown up at every strike while he works.
const dirt = makeDirtBursts(14, F.seed + 7);
scene.add(dirt.group);
const strikes = [];

// ---------- cue sheets: which animation plays when ----------
// Entries as in kit.js poseCharacter. The gestures play once (loop: false).

// Opening clips, then for each of this character's lines its gesture followed by Idle,
// then the closing clips.
function withLines(who, gesture, opening, closing) {
  const clips = [...opening];
  const lines = LINES.filter(([w]) => w === who);
  clips[clips.length - 1] = { ...clips[clips.length - 1], end: lines[0][1] };
  lines.forEach(([, at], i) => {
    const seconds = (who === 'hero' ? SHRUG : ASK).duration;
    clips.push({ clip: gesture, start: at, end: at + seconds, fade: 0.3, loop: false });
    const next = lines[i + 1]?.[1] ?? closing[0].start;
    clips.push({ clip: 'Idle', start: at + seconds, end: next, fade: 0.35, offset: 0.4 * i });
  });
  return [...clips, ...closing];
}

const heroClips = withLines('hero', 'Shrug', [ // "Ça va !"
  { clip: 'Walk', start: 0, end: T.walkEnd, fade: 0.4 },
  { clip: 'Idle', start: T.walkEnd, fade: 0.35 },
], [
  { clip: 'Wave', start: T.goodbye, end: T.goodbye + 1.6, fade: 0.35 },
  { clip: 'Walk', start: T.exitWalk, end: 99 },
]);
const farmerClips = withLines('farmer', 'Ask', [ // "Comment ça va ?"
  { clip: WORK_CLIP, start: 0, end: T.workUntil, fade: 0.45, speed: F.digSpeed },
  { clip: 'Idle', start: T.workUntil, fade: 0.35 },
], [
  { clip: 'Nod', start: 27.2, end: 28.4, fade: 0.3, loop: false }, // facing the camera once more
  { clip: 'Idle', start: 28.4, end: T.goodbye + 0.2, fade: 0.35, offset: 0.8 },
  { clip: 'Wave', start: T.goodbye + 0.2, end: T.goodbye + 1.9, fade: 0.35 }, // waves back
  { clip: 'Idle', start: T.goodbye + 1.9, end: T.workAgain, fade: 0.35 },
  { clip: WORK_CLIP, start: T.workAgain, end: 99, speed: F.digSpeed },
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
  // Explorer: walks in, slowing into the stop, faces the farmer; at the end turns and walks on.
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

  // Farmer: digs facing into the patch, turns to the explorer, and back to the patch at the end.
  farmer.root.position.copy(FARMER_AT);
  const towardsHero = ease('power2.inOut')(progress(t, ...T.turnFarmer)) *
    (1 - ease('power2.inOut')(progress(t, ...T.farmerBack)));
  farmer.root.rotation.y = turn(
    faceAngle(FARMER_AT, v3(FIELD.center[0], 0, FIELD.center[1])), faceAngle(FARMER_AT, WALK_TO),
    towardsHero,
  );
  poseCharacter(farmer, farmerClips, t);
  placeSpade(t);
  dirt.update(t, strikes, farmer.root);
}

// Both working spells: the opening one and the one after the goodbye.
for (const [from, until] of [[0, T.workUntil], [T.workAgain, T.end]]) {
  for (let k = 0; from + (k + STRIKE_PHASE) * strokeSeconds < until - 0.2; k++) {
    const time = from + (k + STRIKE_PHASE) * strokeSeconds;
    placeCharacters(time);
    strikes.push({ time, index: strikes.length, at: spade.position.clone().setY(0.03) });
  }
}
console.log('[french-show] voices at', LINES.map(([w, at]) => `${w} ${(at + VOICE_DELAY).toFixed(2)}`).join(', '));
console.log('[french-show] spade strikes at', strikes.map((s) => s.time.toFixed(3)).join(', '));

// ---------- camera (the meeting's, around this MEET) ----------

// Opening: a view from the front-left that sees the path coming in and the farmer on the right.
const OPEN_FROM = v3(-1.6, 2.6, 11.2);
const OPEN_TO = v3(-0.9, 2.3, 9.4);
const ORBIT = { radius: 6.2, height: 2.3, turns: 3, ramp: 0.12 };
// Share of the orbit turned by k (0–1): speeds up over the first `a` of it, holds a steady
// speed, and slows down over the last `a`. Steady turns give each speaker an even window.
const orbitTurned = (k, a = ORBIT.ramp) =>
  k < a ? (k * k) / (2 * a * (1 - a)) : k > 1 - a ? 1 - ((1 - k) ** 2) / (2 * a * (1 - a)) : (k - a / 2) / (1 - a);
const lookTarget = v3();
// After the orbit the camera holds and eases its aim towards the farmer, ending on him at work.
const FINAL_LOOK = v3().lerpVectors(MEET, FARMER_AT, 0.4).setY(MEET.y);

// Where the opening camera is at the moment the orbit starts, as an angle/radius around MEET.
const orbitStart = OPEN_TO.clone().sub(MEET);
const startAngle = Math.atan2(orbitStart.x, orbitStart.z);
const startRadius = Math.hypot(orbitStart.x, orbitStart.z);

function placeCamera(t) {
  if (t < T.orbit[0]) {
    // Slow drift while the story sets up; look from the farmer towards the approaching explorer.
    camera.position.lerpVectors(OPEN_FROM, OPEN_TO, ease('sine.inOut')(progress(t, 0, T.orbit[0])));
    const heroHead = hero.root.position.clone().setY(1.2);
    const farmerHead = FARMER_AT.clone().setY(1.2);
    lookTarget.lerpVectors(farmerHead, heroHead, 0.45);
    lookTarget.lerp(MEET, ease('power2.inOut')(progress(t, 4.5, T.orbit[0])));
  } else {
    // Orbit: three full turns that start and end where the opening camera left off,
    // easing in and out so it never jerks. Radius and height pull in, then back out.
    const k = progress(t, ...T.orbit);
    const angle = startAngle + orbitTurned(k) * Math.PI * 2 * ORBIT.turns;
    const pullIn = ease('power2.inOut')(progress(t, T.orbit[0], T.orbit[0] + 2.2)) *
      (1 - ease('power2.inOut')(progress(t, T.orbit[1] - 2.2, T.orbit[1])));
    const radius = lerp(startRadius, ORBIT.radius, pullIn);
    const height = lerp(OPEN_TO.y, ORBIT.height, pullIn);
    camera.position.set(MEET.x + Math.sin(angle) * radius, height, MEET.z + Math.cos(angle) * radius);
    lookTarget.lerpVectors(MEET, FINAL_LOOK, ease('sine.inOut')(progress(t, T.orbit[1] + 2.5, T.orbit[1] + 6.5)));
  }
  camera.lookAt(lookTarget);
}

// ---------- speech bubbles ----------
// Each line of LINES pops up over whoever says it: farmer purple, explorer orange, as in scene 2.
// The bubble shows a touch before the voice and stays a moment after the gesture.
const B = config.bubbles;
const cast = new SpeechCast({
  scene, camera, ...B,
  speakers: Object.fromEntries(['hero', 'farmer'].map((who) => [who, {
    ...B[who], text: B.farm[who], head: attachToBone(who === 'hero' ? hero : farmer, 'Head', new THREE.Object3D()),
  }])),
  speeches: LINES.map(([who, at]) => ({
    who, from: at + VOICE_DELAY - 0.12, until: at + (who === 'hero' ? SHRUG : ASK).duration + B.linger,
  })),
});
cast.chooseSides((t) => { placeCharacters(t); placeCamera(t); });

// ---------- frame ----------

// Debug close-up, as in meeting.js: config.debug = { closeup: true, who: 'hero' | 'farmer', clip, angle }.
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
    placeCharacters(8.5); // both standing face to face
    poseCharacter(config.debug.who === 'hero' ? hero : farmer, [{ clip: config.debug.clip, start: 0, end: 99 }], t);
    if (config.debug.who !== 'hero') placeSpade(8.5);
  } else placeCharacters(t);
  if (config.debug?.closeup) placeDebugCamera();
  else placeCamera(t);
  camera.updateMatrixWorld(true);
  cast.update(t);
  renderer.render(scene, camera);
};
window.__renderAt(window.__hfThreeTime ?? 0);
window.__resolveSceneReady();
