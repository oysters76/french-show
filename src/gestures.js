// New animation clips, made from an existing one plus hand-keyed bone rotations.
// The characters only ship with 24 clips (no shrug, no "how are you?"), so these are built
// on load: the base clip (Idle) keeps breathing underneath, and the gesture is laid on top.
//
// Keys are rotations in degrees, in the character's own space: +X is the character's left,
// +Y up, +Z forward. A child bone's rotation is relative to its parent's move, so a forearm
// key reads "from where the upper arm took it". Euler order YXZ: bend (X) first, then swing (Y).

import * as THREE from 'three';

const FPS = 30;
const DEG = Math.PI / 180;
const smooth = (k) => k * k * (3 - 2 * k);
const boneTrack = (name) => THREE.PropertyBinding.sanitizeNodeName(name);

// Shrug: shoulders up, forearms out, palms up, head tilts. "Ça va, ça va": I'm fine.
export const SHRUG = {
  name: 'Shrug',
  duration: 1.8,
  bones: {
    'Shoulder.L': [[0, [0, 0, 0]], [0.35, [0, 0, 14]], [1.15, [0, 0, 12]], [1.7, [0, 0, 0]]],
    'Shoulder.R': [[0, [0, 0, 0]], [0.35, [0, 0, -14]], [1.15, [0, 0, -12]], [1.7, [0, 0, 0]]],
    'UpperArm.L': [[0, [0, 0, 0]], [0.35, [-8, 0, 9]], [1.15, [-8, 0, 8]], [1.7, [0, 0, 0]]],
    'UpperArm.R': [[0, [0, 0, 0]], [0.35, [-8, 0, -9]], [1.15, [-8, 0, -8]], [1.7, [0, 0, 0]]],
    'LowerArm.L': [[0, [0, 0, 0]], [0.35, [-80, 28, 0]], [1.15, [-78, 30, 0]], [1.7, [0, 0, 0]]],
    'LowerArm.R': [[0, [0, 0, 0]], [0.35, [-80, -28, 0]], [1.15, [-78, -30, 0]], [1.7, [0, 0, 0]]],
    'Wrist.L': [[0, [0, 0, 0]], [0.35, [0, 80, 0]], [1.15, [0, 80, 0]], [1.7, [0, 0, 0]]],
    'Wrist.R': [[0, [0, 0, 0]], [0.35, [0, -80, 0]], [1.15, [0, -80, 0]], [1.7, [0, 0, 0]]],
    Neck: [[0, [0, 0, 0]], [0.35, [-4, 0, 6]], [1.15, [-3, 0, 8]], [1.7, [0, 0, 0]]],
    Head: [[0, [0, 0, 0]], [0.4, [-6, 0, 10]], [0.8, [-2, 0, 12]], [1.15, [-4, 0, 10]], [1.7, [0, 0, 0]]],
  },
};

// Asking "Ça va ?": leans in, head tilted, left hand offered palm up towards the other person.
// The right arm is left alone: it holds the hoe (or the spade).
export const ASK = {
  name: 'Ask',
  duration: 1.7,
  bones: {
    Chest: [[0, [0, 0, 0]], [0.4, [6, 0, 0]], [1.1, [5, 0, 0]], [1.6, [0, 0, 0]]],
    Neck: [[0, [0, 0, 0]], [0.4, [6, 0, -4]], [1.1, [5, 0, -5]], [1.6, [0, 0, 0]]],
    Head: [[0, [0, 0, 0]], [0.35, [6, 0, -10]], [0.6, [12, 0, -12]], [0.85, [4, 0, -12]], [1.1, [6, 0, -10]], [1.6, [0, 0, 0]]],
    'UpperArm.L': [[0, [0, 0, 0]], [0.35, [-22, 0, 10]], [1.1, [-20, 0, 10]], [1.6, [0, 0, 0]]],
    'LowerArm.L': [[0, [0, 0, 0]], [0.35, [-65, -10, 0]], [0.6, [-72, -8, 0]], [1.1, [-66, -10, 0]], [1.6, [0, 0, 0]]],
    'Wrist.L': [[0, [0, 0, 0]], [0.35, [-10, 80, 0]], [1.1, [-10, 80, 0]], [1.6, [0, 0, 0]]],
  },
};

// A friendly double nod ("bon !"): head and neck only, so it fits any arm pose.
export const NOD = {
  name: 'Nod',
  duration: 1.2,
  bones: {
    Neck: [[0, [0, 0, 0]], [0.25, [6, 0, 0]], [0.45, [1, 0, 0]], [0.65, [6, 0, 0]], [1.1, [0, 0, 0]]],
    Head: [[0, [0, 0, 0]], [0.25, [14, 0, 3]], [0.45, [2, 0, 3]], [0.65, [12, 0, 3]], [1.1, [0, 0, 0]]],
  },
};

// Rotation at time t from a bone's keys, eased between neighbours.
function keyAt(keys, t, out) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  const k = t1 > t0 ? smooth(THREE.MathUtils.clamp((t - t0) / (t1 - t0), 0, 1)) : 0;
  const qa = new THREE.Quaternion().setFromEuler(new THREE.Euler(a[0] * DEG, a[1] * DEG, a[2] * DEG, 'YXZ'));
  const qb = new THREE.Quaternion().setFromEuler(new THREE.Euler(b[0] * DEG, b[1] * DEG, b[2] * DEG, 'YXZ'));
  return out.slerpQuaternions(qa, qb, k);
}

// Build `gesture` on top of `base` for this character and add it to character.actions.
export function addGesture(character, gesture, base = 'Idle') {
  const baseAction = character.actions[base];
  const baseClip = baseAction.getClip();

  // Each gesture bone's orientation in character space, in the base pose: the frame the keys are
  // written in. Taken from frame 0 of the base clip, with the character at its origin.
  for (const action of Object.values(character.actions)) action.setEffectiveWeight(0);
  baseAction.time = 0;
  baseAction.setEffectiveWeight(1);
  character.mixer.update(0);
  character.root.updateMatrixWorld(true);
  const rootInv = character.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const frames = {};
  for (const name of Object.keys(gesture.bones)) {
    const bone = character.root.getObjectByName(boneTrack(name));
    if (!bone) throw new Error(`No bone "${name}"`);
    frames[boneTrack(name)] = { keys: gesture.bones[name], q: rootInv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())) };
  }
  baseAction.setEffectiveWeight(0);

  // Resample every base track over the gesture's length (the base loops underneath), and
  // turn the gesture bones by their key: local' = local * (Q^-1 * R * Q).
  const n = Math.round(gesture.duration * FPS) + 1;
  const times = Float32Array.from({ length: n }, (_, i) => i / FPS);
  const r = new THREE.Quaternion(), q = new THREE.Quaternion(), qi = new THREE.Quaternion();
  const tracks = baseClip.tracks.map((track) => {
    const [node, prop] = track.name.split('.');
    const size = track.getValueSize();
    const sample = track.createInterpolant();
    const values = new Float32Array(n * size);
    for (let i = 0; i < n; i++) {
      const v = sample.evaluate(times[i] % baseClip.duration);
      values.set(v, i * size);
      const frame = frames[node];
      if (frame && prop === 'quaternion') {
        keyAt(frame.keys, times[i], r);
        qi.copy(frame.q).invert();
        const delta = qi.multiply(r).multiply(frame.q);
        q.fromArray(values, i * 4).multiply(delta).normalize().toArray(values, i * 4);
      }
    }
    const Track = prop === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
    return new Track(track.name, times, values);
  });
  const missing = Object.keys(frames).filter((b) => !baseClip.tracks.some((t) => t.name === `${b}.quaternion`));
  if (missing.length) throw new Error(`Base clip "${base}" has no rotation track for ${missing.join(', ')}`);

  const action = character.mixer.clipAction(new THREE.AnimationClip(gesture.name, gesture.duration, tracks));
  action.play();
  action.setEffectiveWeight(0);
  character.actions[gesture.name] = action;
  return action;
}
