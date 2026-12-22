// Every value worth tweaking by eye lives here. Change one, save, and the preview reloads.

export const config = {
  seed: 42, // change to reshuffle trees and rocks

  sky: {
    top: '#5b8fd8',
    horizon: '#f6cfa2', // also the fog colour, so the distance melts into the sky
  },
  fog: { near: 18, far: 85 },

  ground: {
    color: '#6f9a4f',
    clearingRadius: 12, // flat area where the action happens
    hills: 1.6, // height of the bumps outside the clearing
  },

  sun: {
    color: '#ffd8a6',
    intensity: 3.2,
    position: [-28, 22, 18], // low and to the side: long, warm shadows
    shadowSize: 18, // half-width of the box that gets shadows: smaller is sharper
  },
  fill: { sky: '#a8c8ff', ground: '#4c6b3a', intensity: 1.1 },
  exposure: 1.0,

  // The farmer's hoe: handle length (m) and where his palm is, relative to the right wrist bone.
  hoe: { length: 1.7, grip: [0, 0.09, 0.02] },
  hoeSpeed: 0.8, // slows the chop a little so it reads as steady work

  // Scene 3 (farm.html): a second farmer, digging pumpkins with a spade.
  farm: {
    seed: 1789, // its own trees, bushes and rocks
    spade: { length: 1.5, grip: [0, 0.09, 0.02] }, // handle length (m); palm relative to the right wrist
    digSpeed: 0.8, // the Interact clip slowed into a steady dig
  },

  // The speech bubbles (src/bubble.js) over each speaker: "Bonjour !" in scene 2 (meeting.html),
  // the "Comment ça va ?" / "Ça va !" exchange in scene 3 (farm.html, words in `farm`).
  // White letters with a dark outline read on both colours, lit or in shade.
  bubbles: {
    text: 'BONJOUR !',
    width: 1.15, // metres
    lift: 0.85, // how far above the head bone the bubble's centre sits (m)
    linger: 0.5, // seconds it stays after the wave ends
    readableAt: 7, // beyond this camera distance (m) the bubble grows, so it reads in wide shots
    glow: 0.35, // keeps the colour true when the bubble's front is in shade
    underline: false, // the thin rule under the words
    farmer: { color: '#7b3fb8', ink: '#ffffff', outline: '#24093d', seed: 2 },
    hero: { color: '#ee7a2c', ink: '#ffffff', outline: '#4a1d02', seed: 5 },
    farm: { farmer: 'COMMENT\nÇA VA ?', hero: 'ÇA VA !' }, // '\n' breaks a line
  },

  debug: null, // { closeup: true } holds the camera on the farmer, for checking the hoe

  // Scene 1 (hill.html): the explorer comes over a hill towards the camera.
  // The path runs along Z through the crest at z = 0; he walks towards +Z, where the camera is.
  // These values give: top of his head over the crest at ~1 s, whole body by ~3.6 s.
  hill: {
    seed: 7, // its own scatter of grass and flowers
    height: 1.8, // hill height at the top (m)
    width: 2.0, // how gently it slopes towards / away from the camera (m): sets the reveal
    across: 4.5, // how wide it is left to right (m): the skyline curves down on both sides
    walkFrom: [0, -4], // [x, z]: hidden behind the crest
    // Trees placed by hand to frame the hill on both sides: [model, x, z, scale, turn].
    // Their trunks start behind the hill, so they rise from behind it.
    trees: [
      // left side                              // right side (roughly mirrored around the camera)
      ['BirchTree_3', -4.4, -7.5, 1.05, 1.2], ['BirchTree_1', 5.1, -7.0, 1.05, 0.3],
      ['MapleTree_2', -6.2, -11.0, 1.0, 0.4], ['MapleTree_1', 6.9, -11.5, 1.0, 1.7],
      ['MapleTree_4', -8.8, -5.5, 0.95, 2.0], ['MapleTree_3', 9.4, -5.5, 0.9, 0.9],
    ],
    bushes: [
      ['Bush_Large_Flowers', -2.9, 0.6, 0.95, 0.5], ['Bush_Large', 3.7, 0.4, 0.95, 2.1],
    ],
    walkSpeed: 1.1, // m/s, a little slower than on the flat: he's climbing
    walkClipSpeed: 0.8, // the Walk animation slowed to match
    camera: { at: [0.35, 8], eye: 0.5, pushTo: 7.5, lookAt: [0.45, 2.05, -0.6], fov: 24 }, // x/z, eye height, dolly to z, lens
    sign: { label: 'Naples', at: [1.75, 0.7], turn: -0.15 }, // screen right of the path; the arrow is painted on
    // Depth behind the hill, kept quiet so the explorer stays the focus:
    // light mist that leaves the foreground crisp and softens only the distance...
    mist: { near: 25, far: 230 },
    // ...a treeline at 45-70 m (the hill hides the part behind him; it shows at the sides)...
    treeline: { count: 34, from: 45, to: 70, gap: 6 }, // gap: no trees within this many m of the path
    // ...and three mountain ranges, each paler with distance. Shaped as a valley: low behind the
    // crest where he appears (hidden or barely peeking), rising towards the edges of the frame.
    // [distance z, height in the middle, height at the sides, how wide the valley floor is]
    mountains: {
      color: '#4f5d78', // cool blue-grey
      hazeColor: '#bfb6c9', // the sky's lavender at that height: far ranges melt into it
      layers: [
        { z: -150, middle: 30, sides: 52, valley: 16, haze: 0.5, spacing: 70 },
        { z: -230, middle: 48, sides: 82, valley: 22, haze: 0.64, spacing: 90 },
        { z: -320, middle: 72, sides: 116, valley: 28, haze: 0.78, spacing: 110 },
      ],
    },
  },

  // Models from the Ultimate Stylized Nature pack (assets/nature), by layer.
  // count: how many; min/maxRadius: the ring around the clearing; spacing: gap between them.
  scatter: {
    trees: {
      models: ['BirchTree_1', 'BirchTree_2', 'BirchTree_3', 'BirchTree_4', 'BirchTree_5',
        'MapleTree_1', 'MapleTree_2', 'MapleTree_3', 'MapleTree_4', 'MapleTree_5'],
      count: 60, minRadius: 15, maxRadius: 55, spacing: 4.5, minScale: 0.8, maxScale: 1.3,
    },
    deadTrees: {
      models: ['DeadTree_1', 'DeadTree_3', 'DeadTree_6'],
      count: 4, minRadius: 18, maxRadius: 40, spacing: 4, minScale: 0.8, maxScale: 1.1,
    },
    bushes: {
      models: ['Bush', 'Bush_Large', 'Bush_Small', 'Bush_Flowers', 'Bush_Large_Flowers', 'Bush_Small_Flowers'],
      count: 34, minRadius: 9, maxRadius: 24, spacing: 2.2, minScale: 0.9, maxScale: 1.6,
    },
    rocks: { count: 12, minRadius: 8, maxRadius: 28, spacing: 2.0 },
    grass: {
      models: ['Grass_Large', 'Grass_Small', 'Grass_Large_Extruded'],
      count: 420, minRadius: 0, maxRadius: 26, spacing: 0.7, minScale: 0.9, maxScale: 1.6,
    },
    flowers: {
      models: ['Flower_1_Clump', 'Flower_2_Clump', 'Flower_3_Clump', 'Flower_4_Clump', 'Flower_5_Clump'],
      count: 90, minRadius: 2, maxRadius: 22, spacing: 0.9, minScale: 0.9, maxScale: 1.4,
    },
    pathHalfWidth: 2.2, // keep trees, bushes and rocks off the walking line
    grassPathHalfWidth: 0.6, // grass and flowers may grow closer to the path
  },
};
