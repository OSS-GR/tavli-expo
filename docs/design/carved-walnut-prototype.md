# Carved Walnut and the Blender work: where it stands

A checkpoint of the Blender work done with the owner from 2026-11-29 to
2026-12-01, before the 3D engine try-out. It lists what is in the app, what is
a preview only, the owner's decisions, how to build each part again, and what
is open. Nothing here is released; there is no issue or PR yet.

## In the app (dev builds and tests)

| Part                          | What it is                                                                                                                                                                                        | Where                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Carved Walnut board theme** | A fourth board in Settings → Board: a walnut box built and rendered in Blender, with real shadows in the fields. Same geometry as Walnut Kafeneio, so hit tests and layouts are unchanged.       | `packages/themes/carved-walnut/`, app colors `packages/ui/src/themes/carved-walnut.ts`, `themeImages.ts`, `themeSounds.ts` |
| **3D dice (sprite renderer)** | On Carved Walnut the thrown dice are 3D: 73 die bodies rendered in Blender, picked and turned per frame; the pips stay vector. Other boards keep the vector cube.                              | `features/dice-throw/` (`SpriteDie.tsx`, `spriteView.ts`, `CubeDie.tsx`, `dieOrientation.ts`), `assets/dice/`             |
| **Bar checkers full size**    | A checker on the bar is as big as the others on every board (owner, 2026-12-01). Before, it shrank to fit the 34 pt bar.                                                                          | `features/board/geometry.ts` (`barCheckerRadius`), `docs/architecture/board-screen.md`                                      |

## The board (owner's choices)

- Colors matched to Walnut Kafeneio, measured on its images (frame, field, bar, trays within a few levels).
- Brass from Walnut Kafeneio, in 3D: two hinges on the seam, a clasp at each end, L-shaped corner caps.
- Rounded outer corners (5 pt, like the old board's clip) and the old board's worn, lighter edge and corner rubs.
- The old board's field wear (grime, rubs, scratches) under the 3D shadows: `fieldWear` is shared from `walnut-kafeneio/design.mjs`.
- A real tavli box (owner, 2026-12-01): each half 36 pt tall (about 3 cm), fields 25 pt deep, trays 21 pt deep.
- Fixed on the way: the lower half had lost its bevel (the rounded corners' short edges made the bevel clamp to nothing; `use_clamp_overlap = False`).
- The theme is 2.18 MB (limit 2.5 MB). The shade pass is blurred by 2 px at 3x: Cycles' leftover grain made the WebP files too big.

## Previews only (not in the app)

| Preview                  | What it shows                                                                                                                                                                                          | Files                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| **Board opening intro**  | A 4.8 s game-start video: the box drops on a marble kafeneio table (from the owner's photos), the lid opens away from you, the trays slide in, the view rises to the game board, the checkers fade in. | `docs/design/board-opening/` (video, frames, `scene-plan.md` with every review round)     |
| **3D checkers**          | Bone and ebony checkers modelled and lit in Blender, one image per side, next to today's vector checkers.                                                                                              | `docs/design/checkers-3d/before-after.png`                                                |
| **Live light**           | A Skia shader that lights the board from baked material maps, so the light can move. Close to the baked board; not wired in.                                                                           | `docs/design/live-light/`, `features/board/skia/liveLight.ts`                             |
| **Dice throws, angles**  | Throws from several angles and over the bar, and the before and after of the board and dice.                                                                                                          | `docs/design/dice-throw/`                                                                 |

## Owner decisions not built yet

- **Live shadows for things that move** (2026-12-01): checkers and dice should cast their shadow live from one fixed light, and a dragged checker lifts and casts a moving shadow that climbs onto stacks (draw it twice: on the board, cut out under the checkers, and on the checkers, 8.4 pt nearer). So the checker images must be rendered without a shadow.
- **A 3D engine try-out** (2026-12-01): a board drawn by a real 3D engine with shadow maps, with this board's look, in a dev build. Started after this checkpoint.
- The 3D checkers were about to be wired in when the live-shadow question came up; they wait for that decision.

## Open

- The intro: the 3D board and the game board differ a little in light, so the cut to the game screen needs a short cross-fade; it is one phone shape only (portrait 540 × 960); no app wiring (a pre-rendered video needs `expo-video` behind an adapter).
- The board's light comes from the top left; a mirrored classic board draws the same images, so its shadows fall the other way.
- Live light: brass is a little flat, no bounce light in the recesses, a Display P3 phone may bend the data maps (check on a phone).
- 3D checkers: the borne-off checkers in the trays need a side view.
- No What's new entry: nothing here is a released feature yet.

## Build it again

All Blender scripts run headless (`/Applications/Blender.app/Contents/MacOS/Blender -b -P <script> -- <args>`); their working files go to `packages/themes/tools/carved-walnut/.render/` (git ignores it).

| Step                     | Command                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Field wear (first)       | `node packages/themes/tools/carved-walnut/field_wear.mjs` (Playwright Chromium)                               |
| Board and shade images   | `build_board.py -- [--only portrait-rotated] [--samples 96]`                                                  |
| Die sprites              | `build_dice.py`                                                                                               |
| 3D checkers              | `build_checkers.py -- [--samples 128]`                                                                        |
| Live-light maps          | `bake_maps.py`                                                                                                |
| Intro: points and end    | `cd apps/mobile && npx vitest run --config tools/screenshots/vitest.config.mts introEnd`                      |
| Intro frames             | `intro_scene.py -- [--samples 48] [--still N]`, then ffmpeg (see `docs/design/board-opening/scene-plan.md`)   |
| Previews                 | `npx vitest run --config tools/screenshots/vitest.config.mts <name>`, where name is beforeAfter, diceAngles, dice3d, checkers3d or liveLight |

Running every screenshot file at once also rewrites unrelated PNGs (`board-midgame-black-view.png`, `throw*.gif`): put those back with `git checkout`.
