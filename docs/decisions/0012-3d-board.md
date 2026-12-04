# ADR-0012: A real-time 3D board (three.js) replaces the Skia board

- **Status:** Accepted (owner decisions 2026-12-02, parity list). The switch (phase 8, #744) merges
  only after the owner's check on the iPhone 18 Pro (owner decision 3).
- **Date:** 2026-12-02
- **Issue:** #735 (epic), phases #736 to #744
- **Parity list:** [`docs/design/board-3d-parity.md`](../design/board-3d-parity.md)
- **Changes:** ADR-0005 point 1 for the game board (points 2 to 8 stay), and ADR-0010's "the board
  stays on Skia"

## Context

ADR-0005 drew the board in 2D with Skia and kept "3D later, behind a `BoardRenderer` boundary"
(point 8). On 2026-12-01 the owner asked for a try-out of a real 3D board, and on 2026-12-02 decided
to move the game onto it (`docs/design/board-3d-engine.md`):

- The try-out (`apps/mobile/src/features/board3d/`, dev route `/dev/board3d`) draws the Carved Walnut
  board from its Blender model with three.js on `expo-gl`: one sun with live shadow maps, turned
  checkers, real 3D dice that play the game's own throw plan, the game's touch rules, marks, sounds,
  stacks past five checkers, arcs over the frame, used and lost dice, a double's split.
- It plays a real Portes game on the engine, both sides on one phone (`useGame3D`).
- Measured on the owner's iPhone 18 Pro (Top view, Full quality, production bundle, 2026-12-02):
  60 fps, p95 frame gap 16.8 ms, 0% dropped frames, GL queue at most 1.1 ms (the GPU keeps up),
  first frame 77 ms. The cost is on the JS thread: 6.0 ms per frame (p95 10.8 ms), 114 draw calls.
- The owner plays only the Top view at Full quality; the other views are try-out tools.
- There is no older iPhone to measure on.

What we must not lose: everything the Skia board does today. The full list is
[`docs/design/board-3d-parity.md`](../design/board-3d-parity.md). The board is used by the game
screen (local, bot, online), the tutorial, the game review, Home's hero card, the app tour, the
welcome board step and Settings pickers, the web build, the screenshots tool and many tests.

## Options

| Option | Pros | Cons | Cost |
| ------ | ---- | ---- | ---- |
| A. Keep Skia (today) | Nothing to do; small; proven on web | Shadows and light are baked into pictures; no real depth; the owner prefers the 3D look | None |
| B. three.js on `expo-gl` behind a `BoardRenderer` port, Skia kept until parity, then removed | The look the owner wants; the try-out already runs at 60 fps; three.js runs in a browser too (WebGL); one model per theme from Blender | JS work per frame (6 ms today); about 0.7 MB more JS; every board feature must be built again; every theme needs a 3D model | XL, in phases |
| C. A native 3D engine (Filament, SceneKit) | Less JS work per frame | No web; a native module per platform; the agents cannot build or test it as easily | XL+ |
| D. React Three Fiber on top of three.js | React-style scene | Another layer on the JS thread, which is already the cost; the try-out does not need it | XL |

## Decision

We choose **B**: the board is drawn with **three.js on `expo-gl`**, in the **Top view at Full
quality**, behind a **`BoardRenderer`** boundary (ADR-0005 point 8).

1. **Parity first.** The 3D board replaces the Skia board only when every row of the parity list is
   done or the owner has dropped it. Until then both run: a dev setting picks the renderer, and the
   default stays Skia.
2. **One boundary.** Screens keep the props they pass today (`InteractiveBoard`, `StaticBoard`). A
   3D twin takes the same props; the rules, the touches (`board/interaction.ts`), the marks
   (`hintMarks.ts`, `combined.ts`), the flights (`flights.ts`), the dice plan (`features/dice-throw`)
   and the layout (`boardModel.ts`, `geometry.ts`) stay shared and renderer-free. No rule check moves
   into a renderer.
3. **Themes are still data.** Each theme gets a 3D model and color map made in Blender by a script
   (the Carved Walnut pipeline: `packages/themes/tools/carved-walnut/export_3d.py`) next to its
   `theme.json`; sounds, haptics, highlights and dice style stay in `theme.json`. Every current
   theme (Walnut Kafeneio, Kafeneio Night, Olive Inlay, Carved Walnut) gets a 3D board; Carved
   Walnut is the default wooden board.
4. **Layouts.** The 3D board draws every layout the game uses today (portrait tall and classic,
   landscape wide and deep, the rows layout) from the same `geometries()` the themes build.
5. **Web.** The web build draws the 3D board with WebGL through the same code; a `.web.ts` twin only
   where `expo-gl` differs. The budget rules of `docs/architecture/web-app.md` stay (first screen
   under 4 MB with Brotli, at most 12 canvases per screen). three.js loads with the game screen, not
   the first screen.
6. **Small boards are pictures.** A still, small board (Home's hero card, the game review, the
   welcome step, How to play, the Settings pickers, which show four boards at once) stays a
   `StaticBoard` drawn from top-down images, as today, so a screen never holds more than one live
   GL context. Carved Walnut's images are rendered in Blender from its 3D model
   (`carved-walnut/build_board.py`). The flat themes (Walnut Kafeneio, Olive Inlay, Kafeneio Night)
   go the other way: their 3D board is Carved Walnut's wood model with a color map drawn from their
   own board images (`board3dColors`), so the small and the big board still match.
7. **Budget.** Draw only while something moves (as today). The switch needs, on the owner's
   phone, 60 fps and JS work per frame under 4 ms median and 8 ms p95 in each of these cases: a
   throw while the bot thinks, a four-step flight, a drag while a hint runs. Other phones are
   fixed when reports come in (owner decision 3). ADR-0005's "animate with
   Reanimated on the UI thread" no longer holds for the 3D board: its frame loop runs on the JS
   thread, so the bot, the hint and the review must not stall it (parity R1).
   The try-out measured 6.0 ms median and 10.8 ms p95 (over the gate), so the switch waits for a
   new measure on the game screen. A production bundle built with `EXPO_PUBLIC_BOARD3D=1` draws the
   3D board in games once `/dev/board3d` → "Board in games" picks 3D (`useBoardRenderer`), so the
   three cases are measured where they happen.
9. **Open before the switch.** Android: only iOS keeps the GL context through a size change
   (`KEEPS_CONTEXT`), so Android builds the scene again on each resize; it needs its own check
   before it gets the 3D board. Web: the color map is an expo-gl asset passed as a data texture,
   which a browser canvas cannot take; the web path (phase 8, W1 to W4) loads it as an image. A lost
   GL context (a black board with no error) does not reach `onFailed`; the removal waits for a
   check of that case too.
8. **Removal.** After the switch and one store build with no 3D-board crash reports, the Skia
   game board (`InteractiveBoard`'s Skia path, `DiceRow`, `BoardThrow` and its die art, the web
   sprite and warm-up paths) is removed in its own PR. Skia stays for the small boards, icons and
   the intro scene, so CanvasKit stays on the web until a later decision.

## Owner decisions (2026-12-02)

From the review of ADR-0012; they were open and blocked phases.

1. **Art for Walnut Kafeneio, Olive Inlay and Kafeneio Night:** build all three in 3D from their
   current colors and woods; the owner reviews them on the phone at the end (owner, 2026-12-02).
   **Done:** the owner reviewed the three boards on the phone (2026-12-04).
2. **Theme size:** raise the cap for 3D themes (owner, 2026-12-02).
3. **Phones:** switch when it is good on the owner's iPhone 18 Pro; fix other phones if reports
   come in (owner, 2026-12-02).
4. **Store builds:** no hidden setting; only dev builds show the 3D board until the switch (owner,
   2026-12-02).

## What changes elsewhere

- ADR-0005 point 1 (Skia and Reanimated on the UI thread) for the game board.
- ADR-0010 and `docs/architecture/web-app.md` ("the board stays on Skia"): the game board draws with
  WebGL in the browser from phase 8.
- CLAUDE.md: "The board is drawn with Skia" (phase 8), and the 3D try-out bullet "three must not
  reach the web build" (phase 8: three may load with the game screen, never the first screen).
- Render libraries are app code, not vendors (ADR-0002): `three` and `expo-gl` stay off the vendor
  list, and a lint rule keeps them inside `features/board3d/**`.

## Consequences

- The board gets live light and shadows, real dice and checkers in depth, in every theme.
- Every theme needs a Blender model; the art pipeline becomes 3D-first (`docs/design/art-pipeline.md`
  and `carved-walnut-prototype.md` show how).
- More JS per frame and a larger JS bundle; the web first screen must stay in budget.
- Tests: Jest cannot run WebGL. Renderer-free parts keep unit tests; the 3D renderer gets a fake
  WebGL harness (`board3dDice.test.ts` shows how) and screen tests keep testing through the shared
  props and testIDs. A phone check stays part of each phase.
- Switching back is cheap until the removal PR: the `BoardRenderer` setting picks Skia again.
