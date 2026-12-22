# French Show

Low-poly 3D video scenes made with [three.js](https://threejs.org) and rendered to video with
[HyperFrames](https://github.com/heygen-com/hyperframes).

Everything runs on the host with Node 22 (`nvm use 22`), or in Docker: the preview server and the render.

## The film (69 s)

Each scene is its own composition, rendered to its own video; the edit (`index.html`) puts the
videos one after the other in HyperFrames.

| # | Scene | File | Length | What happens |
|---|---|---|---|---|
| 1 | Over the hill | `scenes/hill.html`, `src/hill.js` | 6 s | Fade in. The explorer comes over a hill towards us: face first, then his body. A "Naples →" sign at screen right |
| 2 | The meeting | `scenes/meeting.html`, `src/meeting.js` | 24 s | Straight cut. The farmer hoes, the explorer arrives, they wave and say "Bonjour" as the camera circles, each "Bonjour" popping up in a low-poly speech bubble over the speaker (farmer purple, explorer orange), he walks on, the farmer goes back to work |
| 3 | Comment ça va ? | `scenes/farm.html`, `src/farm.js` | 39 s | Straight cut. A second farmer digs his pumpkin patch at screen right; the explorer walks in. The camera circles them three times, and each time round the farmer asks "Comment ça va ?" and the explorer shrugs "Ça va !", each as the camera faces him, in speech bubbles over the speaker (farmer purple, explorer orange); he walks on past the farmer |

## Run it

On the host (Node 22, ffmpeg; the CLI is the pinned `hyperframes@0.10.55` through npx):

```bash
nvm use 22
npx -y hyperframes@0.10.55 browser ensure      # once: the Chrome used for rendering
bash scripts/render-all.sh                     # every scene, then the edit -> renders/french-show.mp4
bash scripts/render-all.sh farm                # re-render one scene, then the edit
npx -y hyperframes@0.10.55 render -c scenes/farm.html -q draft -f 2 -o renders/test.mp4  # quick look
bash scripts/prepare-audio.sh                  # re-cut the sound clips
```

Or in Docker:

```bash
docker compose build                 # once: Node 22, FFmpeg, Chrome, HyperFrames 0.10.55
docker compose up studio             # preview at http://localhost:3002 (edits reload live)
docker compose run --rm render       # every scene, then the edit -> renders/french-show.mp4
docker compose run --rm render bash scripts/render-all.sh hill   # re-render one scene, then the edit
docker compose run --rm render hyperframes render -c scenes/hill.html -q draft -f 2 -o renders/test.mp4  # quick look
docker compose run --rm render bash scripts/prepare-audio.sh     # re-cut the sound clips
docker compose run --rm render hyperframes audio --export-mix renders/mix.m4a  # the edit's sound only, fast
```

A quick look at a scene: render it at 2 frames a second (`-f 2`, as above): 12 frames instead of 180.
(`hyperframes snapshot` takes the project's `index.html`, which is now the edit.)

### Sound

Each scene carries its own action sounds: `<audio>` elements at the end of its `#root`, placed
with `data-start` and played through buses (`<hf-audio-group>`: `sfx`, `voices`), each with one
level (`data-volume`) and an effect chain (`data-fx-chain`). Footsteps sit on the walk's foot
contacts and digs on the hoe strikes, worked out from the animation timing in the scene's
script; if that timing changes, move the clips too.

The birdsong bed (`ambience`) is in the edit, so it runs unbroken across the cut. It dips under
every "Bonjour" via a volume lane (`data-automation`).

## Layout

| Path | What it is |
|---|---|
| `index.html` | The edit: both scene videos, the opening fade, the birdsong bed |
| `scenes/hill.html`, `scenes/meeting.html`, `scenes/farm.html` | The scenes: three.js canvas, vignette, titles, their sounds and GSAP timeline |
| `src/hill.js`, `src/meeting.js`, `src/farm.js` | Each scene's layout, character timing and camera. `renderAt(t)` draws the frame at time `t` |
| `src/config.js` | Every value to tweak by eye: colours, fog, sun, scatter, the hill (`hill`), the hoe |
| `src/bubble.js` | The low-poly 3D speech bubble: `new SpeechBubble({ text, color, … })`, then `setText` / `setColor` / `setTextColor` / `setOutline`, and rotate it like any object |
| `src/kit.js` | Building blocks: seeded random, ground (with optional hills), sky, lights, scatter, signpost, fields (cabbages, pumpkins), hoe, spade, characters |
| `src/gestures.js` | Animation clips the models don't ship with (Shrug, Ask, Nod), built on Idle from hand-keyed bone rotations |
| `scripts/render-all.sh`, `scripts/prepare-audio.sh` | Render scenes + edit; cut the sound clips |
| `assets/characters/` | Character models (glTF), from the Ultimate Modular Men Pack |
| `assets/sounds/`, `assets/audio/` | Downloaded sounds, and the cut clips the film uses |
| `assets/nature/` | Trees, bushes, grass and flowers (glTF + textures), from the Ultimate Stylized Nature Pack |
| `vendor/three/` | three.js r170, pinned and served locally |

**The one rule:** every frame is a pure function of its time `t`. No `Math.random()` (use the seeded
`mulberry32`), no clocks, no `requestAnimationFrame`. HyperFrames seeks to each frame in any order,
so the same `t` must always draw the same picture.

## Credits and thanks

The 3D models in this project are by **Quaternius**, who releases them for free under the
CC0 license. Thank you for making such generous, consistent and beautifully crafted assets
available to everyone.

| Asset pack | Author | License | Source |
|---|---|---|---|
| Ultimate Modular Men Pack (February 2022) | Quaternius | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [quaternius.com](https://quaternius.com) |
| Ultimate Stylized Nature Pack (May 2022) | Quaternius | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | [quaternius.com](https://quaternius.com) |

CC0 does not require attribution; we credit the author anyway as thanks. If you like these
assets, consider supporting Quaternius through their website or Patreon.

### Sounds

Thank you to the recordists who share their work. The cut excerpts used in the film are in
`assets/audio/`. The originals are too large for the repository (one is 176 MB), so they aren't
committed: download them from the links below into `assets/sounds/` before running
`scripts/prepare-audio.sh` to re-cut the clips.

| Sound | Author | License | Used for |
|---|---|---|---|
| [180510-meadow_Sokolec](https://freesound.org/s/427978/) | miastodzwiekow (Freesound) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Meadow birdsong ambience (cut, loudness changed) |
| [Frogs meadow](https://freesound.org/s/546480/) | invertedturtle (Freesound) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Quiet frog layer under the birds |
| [02032 meadow walk](https://freesound.org/s/102804/) | Robinhood76 (Freesound) | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) | The explorer's footsteps (single steps cut out) |
| [Digging 1](https://freesound.org/s/541904/) | Alexbuk (Freesound) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | The hoe striking the soil (three digs cut out) |
| [Fr-bonjour.ogg](https://commons.wikimedia.org/wiki/File:Fr-bonjour.ogg) | Vion Nicolas, via Wikimedia Commons | [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/deed.en) | A "Bonjour" voice |
| [Fr-bonjour-2.ogg](https://commons.wikimedia.org/wiki/File:Fr-bonjour-2.ogg) | Erkan Yilmaz, via Wikimedia Commons | [GFDL](http://www.gnu.org/copyleft/fdl.html) | A "Bonjour" voice |
| [LL-Q150 (fra)-Jérémy-Günther-Heinz Jähnick-ça va.wav](https://commons.wikimedia.org/wiki/File:LL-Q150_(fra)-J%C3%A9r%C3%A9my-G%C3%BCnther-Heinz_J%C3%A4hnick-%C3%A7a_va.wav) | Jérémy-Günther-Heinz Jähnick, Lingua Libre via Wikimedia Commons | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Farmer's "ça va" (`assets/audio/wiktionary/farmer-ca-va.wav`) |
| [LL-Q150 (fra)-Jérémy-Günther-Heinz Jähnick-comment ça va.wav](https://commons.wikimedia.org/wiki/File:LL-Q150_(fra)-J%C3%A9r%C3%A9my-G%C3%BCnther-Heinz_J%C3%A4hnick-comment_%C3%A7a_va.wav) | Jérémy-Günther-Heinz Jähnick, Lingua Libre via Wikimedia Commons | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Farmer's "comment ça va" (`farmer-comment-ca-va.wav`) |
| [LL-Q150 (fra)-LoquaxFR-ça va.wav](https://commons.wikimedia.org/wiki/File:LL-Q150_(fra)-LoquaxFR-%C3%A7a_va.wav) | LoquaxFR, Lingua Libre via Wikimedia Commons | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Explorer's "ça va" (`explorer-ca-va.wav`) |
| [LL-Q150 (fra)-LoquaxFR-comment ça va?.wav](https://commons.wikimedia.org/wiki/File:LL-Q150_(fra)-LoquaxFR-comment_%C3%A7a_va%3F.wav) | LoquaxFR, Lingua Libre via Wikimedia Commons | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Explorer's "comment ça va ?" (`explorer-comment-ca-va.wav`) |

**Non-commercial only:** the footsteps are CC BY-NC 4.0, so this film may not be used
commercially (monetised video, ads, client work) while they are in it. Swap in a CC0 or CC BY
footstep to lift that. When publishing, copy these credits into the video's description.

### Tools

- [three.js](https://threejs.org) (MIT)
- [HyperFrames](https://github.com/heygen-com/hyperframes) by HeyGen
- [GSAP](https://gsap.com) for timelines and easing

## License

The code in this repository (HTML, JavaScript, scripts and Docker files) is MIT licensed: see
[LICENSE](LICENSE). The 3D models and sounds keep their own licenses, listed under
[Credits and thanks](#credits-and-thanks). three.js in `vendor/three/` is MIT, with its license
alongside it.
