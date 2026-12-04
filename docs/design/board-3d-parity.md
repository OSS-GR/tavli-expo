# The 3D board: parity list

> Living document. Started 2026-12-02. Decision: [ADR-0012](../decisions/0012-3d-board.md). Epic #735, phases #736 to #744.
> The try-out: [board-3d-engine.md](board-3d-engine.md).

The owner decided (2026-12-02) that the three.js board replaces the Skia board, once it does
everything the Skia board does. This page lists all of it, so nothing is lost or broken. Each row
says where the feature lives today, what the 3D board has, and the phase that brings it.

**Status:** ✅ done in the 3D board · ◐ partly · ☐ not yet · — not needed (with the reason).

In section 1, ✅ means `board3d/InteractiveBoard3D.tsx` takes the prop and a test drives it
(`InteractiveBoard3D.test.tsx`, through the `GLView` and three mocks and the gesture mock). It
draws the tall layout only until phase 3. "(in `useGame3D`)" means only the try-out does it yet.

Paths are under `apps/mobile/src/features/` unless they say otherwise.

## How to use this list

- A row is done when the 3D board does it on a phone **and** a test covers it (a unit test of the
  shared part, the fake-WebGL harness of `board3d/board3dDice.test.ts`, or a screen test).
- A phase ends with a phone check by the owner.
- A change that adds a board feature to the Skia board adds a row here too, until the switch.
- Drop a row only with the owner's OK, and write the date and the reason.

## The boundary

The screens talk to the board through two components and a few pure modules. The 3D board takes
the **same props**, so the screens do not change when the renderer does (ADR-0005 point 8).

| Shared, renderer-free (keep as they are)               | Skia only (gets a 3D twin)                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| `board/boardModel.ts` (view mapping, `layoutBoard`)    | `board/InteractiveBoard.tsx`, `board/StaticBoard.tsx`        |
| `board/geometry.ts` (fit, rects, hit areas)            | `board/BoardCanvas.tsx`, `board/skia/*`                      |
| `board/interaction.ts` (sources, tap, drop, take-back) | `board/DiceRow.tsx` (its own canvas)                         |
| `board/combined.ts`, `board/hintMarks.ts`              | `dice-throw/BoardThrow.tsx`, `ThrownDie`, `CubeDie`, sprites |
| `board/flights.ts` (flight plans and timing)           | `board/useBoardAssets.ts`, `board/themeImages.ts`            |
| `board/boardDice.ts`, `board/diceMotion.ts` (numbers)  | `board/skia/checkerSprite.ts`, `WarmDice.tsx` (web)          |
| `board/asodio.ts`, `board/screenLayout.ts`, `islandSide.ts` | `board/skia/liveLight.ts` (experiment, unused)          |
| `dice-throw/throwPath.ts`, `throwField.ts`, `dieOrientation.ts` |                                                     |

The mark types and looks (`Mark`, `BoardHighlights`, `COMBINED_MARK`, `FROZEN_MARK`) live in
`board/marks.ts`, and the hooks that draw nothing (`useBoardTheme`, `useHomeBoardSide`,
`boardLayout`, `portraitLayout`, `useBoardSpace`) in `board/boardTheme.ts` (phase 1). Both
renderers use them.

The dice are the one place where the screens change: `GameScreen` mounts `DiceRow` and `BoardThrow`
itself today, and in 3D the dice live in the board's scene. Phase 1 writes the `BoardRenderer`
TypeScript interface, with the dice props in it; `GameScreen` changes once, for both renderers.
It is `board/boardRenderer.ts`: `BoardRendererProps` (the `InteractiveBoard` props plus
`dice: BoardDiceProps`, which holds `DiceRow`'s props and the throw in flight). The `boardRenderer`
setting (`skia` or `3d`, default `skia`) picks the renderer through `useBoardRenderer()`; only a
dev build reads it (`boardRendererInUse`).

**Render libraries are app code, not vendors** (ADR-0002): `three` and `expo-gl` are not on the
lint vendor list, like Skia and Reanimated. A lint rule keeps them inside `features/board3d/**`, so
three.js cannot leak into Home or the web first screen (phase 1).

## 1. The `InteractiveBoard` props

Every prop the screens pass today (game screen, tutorial, tour). The 3D twin takes them all.

| #    | Prop                                   | What it does                                                                                          | 3D  | Phase |
| ---- | -------------------------------------- | ----------------------------------------------------------------------------------------------------- | --- | ----- |
| P1   | `theme`                                | The board theme                                                                                      | ✅ The 3D board takes the theme (dice, highlights, sounds, checker colors) and each theme's own model (`themes3d.ts`; Walnut Kafeneio shares Carved Walnut's wood) | 1, 5 |
| P2   | `layout` (`tall`, `classic`, `wide`, `deep`) | Which theme layout to draw. **Phase 3:** tall, and classic as the tall model turned a quarter (the top camera's `up`, `screenMap.ts` `ModelPose`); the home on the left mirrors it (the GL view flips, the engine frames and picks for the flip). `wide` and `deep` have models of their own (`export_3d.py -- --only landscape-wide`, `landscape-deep`; `Theme3D.wide`, `.deep`); a theme with none turns the tall one as classic. | ✅ | 3 |
| P3   | `spaceKey`                             | Keeps the old layout until the new space is measured; no `onGeometry` before                         | ✅  | 2 |
| P4   | `board`, `view`, `mover`, `legal`      | The position, who sits at the bottom, who moves, the legal moves                                     | ✅  | 2 |
| P5   | `positionKey`                          | A new key clears the selection and the drag                                                          | ✅  | 2 |
| P6   | `flights`, `onFlightDone`              | Checkers in the air, from `flights.ts`; the board only draws them                                    | ✅ the engine flies each checker on its `Flight` (`flights3d.ts`, `Board3D.fly`) | 2 |
| P7   | `onMove(move, geo, from)`              | A single move; `false` flies the checker back                                                        | ✅ (tap and drag; `from` in screen points) | 2 |
| P8   | `paths`, `onSteps`                     | "2+3" targets, lit only with `onSteps`                                                               | ✅  | 2 |
| P9   | `onBoardTap`                           | A tap on no movable checker (tap to roll; the point picks the wall)                                  | ✅  | 2 |
| P10  | `onBoardSwipe`                         | A swipe not on a checker, only while no checker can move forward (#625)                              | ✅  | 2 |
| P11  | `takeBack`                             | Drag or tap-tap the last group back (#626)                                                           | ✅  | 2 |
| P12  | `onMissTap`                            | A tap after a selection that hits no target (tutorial "wrong")                                       | ✅ `InteractiveBoard3D.test.tsx` | 2 |
| P13  | `overlay`                              | Drawn in the board, over the checkers: the thrown dice (`BoardThrow`)                                | ✅ dice thrown in the scene instead (`dice.throwing`; `GameScreen` passes it on the 3D board) | 2 |
| P14  | `cue`                                  | Rings every movable checker while none is selected (tutorial, tour)                                  | ✅ a ring on each cued checker (`BoardMarks3D.cues`), tested | 2 |
| P15  | `onPickUp`, `onIllegalDrop`            | Feedback hooks (pick-up sound, invalid move)                                                         | ✅  | 2 |
| P16  | `onGeometry`                           | The fitted geometry after each layout (flights, dice box, tests)                                     | ✅  | 2 |
| P17  | `marks.frozen`                         | Asodio checkers frozen by the quarter lock                                                           | ✅ (`BoardMarks3D`) | 4 |
| P18  | `hint`                                 | Rings the hint's checkers and targets while none is selected (#209)                                  | ✅ the hint's checkers get cue rings, its targets the target marks; tested | 2 |
| P19  | `accessibilityLabel`                   | The board is one `image` with this label                                                             | ✅  | 2 |
| P20  | `testID` (+ `-pan`, `-tap`, `-canvas`) | Tests fire `layout` on it and drive the gestures by these ids                                        | ✅ `-pan`, `-tap`, `-canvas` (the `GLView`) | 2 |

`StaticBoard` props: `board`, `view`, `marks`, `theme`, `homeSide`, `layout`, `turn` (rings a turn
like the hint, game review #230), `testID` (+ `-canvas`). See section 9 for how small boards draw.

`DiceRow` props: `theme`, `dice`, `rollKey`, `split`, `onLanded`, `rest`, `size`, `pairSize`,
`lostReason`, `testID`. In 3D the dice are in the board scene (section 5), so the game screen's
`DiceRow` and `BoardThrow` become props of the 3D board.

## 2. Touch

| #   | Feature                                                                                  | Today                                    | 3D  | Phase |
| --- | ---------------------------------------------------------------------------------------- | ---------------------------------------- | --- | ----- |
| T1  | Tap-tap: select, move, deselect; a target wins over another checker; taps snap 22 pt     | `interaction.ts` `resolveTap`            | ✅  | —     |
| T2  | Drag: the checker keeps its offset, grows 1.1×, the original hides                       | `dragPoint`, `DragChecker`               | ◐ lifts and grows 1.08×, but sits centred on the finger (no offset, and the drop point is the finger). Owner's call after the phone check (2026-12-04) | — |
| T3  | Drop: move, cancel on its own point, illegal flies back in `RETURN_MS` (160 ms)          | `resolveDrop`                            | ✅ an illegal drop goes back to the picture and eases home in about `FLIGHT_MS` (`EASE` 16: 95% at 190 ms) | 2 |
| T4  | A drag the system cancels (a call, the app to the background) flies back with no move    | `panEnd`                                 | ✅ a cancelled pan drops the checker and eases it home (`Board3DView` `cancel`) | 2 |
| T5  | Tap and pan race; tap up to 1.5 s; drag from 8 pt (`BOARD_GESTURES`)                     | `useCompetingGestures`                   | ✅  | —     |
| T6  | Swipe to roll keeps the fastest finger speed (`keepPeak`, `swipeEnd`)                    | `interaction.ts`                         | ✅ the board's pan keeps the fastest speed (`keepPeak` in `Board3DView`), tested in `InteractiveBoard3D.test.tsx` | 2 |
| T7  | Take-back target, also re-pinning in Plakoto and Asodio; none after a bear-off           | `withTakeBack`                           | ✅ (shared code) | — |
| T8  | "2+3" combined targets in the engine's order                                             | `combined.ts`                            | ✅  | —     |
| T9  | Hit-testing: 28 areas, nearest within snap                                               | `geometry.ts` `hitAreas`                 | ✅  | —     |
| T10 | The checker that just moved stays a source (#179)                                        | `buildSources`                           | ✅ (shared) | — |
| T11 | A second measure when `spaceKey` changes but the size does not                           | `InteractiveBoard`                       | ✅ `InteractiveBoard3D` measures its space again on a new `spaceKey` | 2     |
| T12 | The game screen's second pan: swipe to roll outside the board (`SWIPE_AREA`, #183)       | `GameScreen`                             | ✅ screen part; `test:board3d` runs the swipe tests on the 3D board | 6 |
| T13 | Pick the top checker of a stack past five                                                | (badge, no tower)                        | ✅ `topKeyOf` | — |

## 3. Marks and highlights

| #   | Feature                                                                                 | Today                         | 3D  | Phase |
| --- | --------------------------------------------------------------------------------------- | ----------------------------- | --- | ----- |
| M1  | Target: faint fill, halo, dashed ring (theme `highlights.target`); the ghost landing     | `BoardScene`                  | ✅ `marks3d.ts` | — |
| M2  | Combined target: dotted ring, no fill, one dot per die                                  | `COMBINED_MARK`               | ✅  | —     |
| M3  | Selected checker: halo and solid ring (theme `highlights.select`)                       | `BoardScene`                  | ✅ (and it rises) | — |
| M4  | Cues on every movable checker                                                           | `cue`                         | ✅ see P14 | 2     |
| M5  | Hint rings and ghosts, runs grouped by checker, stacked ghosts (#209)                    | `hintMarks.ts`                | ✅ the same `hintHighlights` as the Skia board: rings on the hint's checkers and targets, stacked on the "ghosts" (where earlier runs land; the Skia board draws no ghost checker either), tray targets at tray height (P18) | 2     |
| M6  | Review: a turn ringed like the hint (#230)                                              | `StaticBoard turn`            | ✅ the review keeps `StaticBoard` (ADR-0012 point 6: a still board is a picture) | 7     |
| M7  | Pinned checker peeks out under its pinner, ring in the badge color, hidden while the pinner flies | `BoardScene`, `PIN_PEEK` | ✅ (lies under the pinner, which rests on it; a brass ring in the badge color once the pinner lands) | 4 |
| M8  | Asodio frozen checkers: shade and frost ring                                            | `FROZEN_MARK`                 | ✅ (`BoardMarks3D`, over the picture) | 4     |
| M9  | Count badge on a stack past five                                                         | `BoardScene` badges           | — towers instead (owner, 2026-12-01) | — |
| M10 | Asodio "to enter" stacks always show their count                                         | badges                        | ✅ (`BoardMarks3D`: every badge, towers too, since the top view hides a height) | 4 |
| M11 | Marks sit on top of the checkers already on a point                                     | —                             | ✅  | —     |

## 4. Checkers, bar, trays, flights

| #   | Feature                                                                                          | Today                     | 3D  | Phase |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------- | --- | ----- |
| C1  | Checker look from theme `checkers` (fill, gradient, dish, grooves, bevel, ring, rim); light/dark by `toneOf` | `CheckerShape` | ✅ one turned profile in the theme's checker fills (`setCheckerColors`); the 2D detail (grooves, dish) is in the model | 5 |
| C2  | Bar: each half holds hit checkers (Portes) or Asodio's checkers still out                        | `layoutBoard`             | ✅  | —     |
| C3  | Trays: borne-off checkers edge-on                                                                | `trayGeometry`            | ✅ (standing) | — |
| C4  | Flights follow `Flight`: `from`, `to`, radii, `hide`, `delay`, `via` legs, `hiddenMs`, `legMs`   | `flights.ts`, `MovingCheckers` | ✅ `delay`, `via` legs and `legMs` per leg, an arc each; a checker's flights in one turn join into one chain; an id that comes again flies again (online views, tour Undo) | 2 |
| C5  | A hit blot leaves for the bar `HIT_DELAY_MS` later; undo brings it back                          | `moveFlights`             | ✅ each flight keeps its `delay` (`InteractiveBoard3D`) | 2     |
| C6  | Paths stop visibly on each middle point; a hit on the way leaves when the mover gets there       | `pathFlights`             | ✅ (step by step) | 2 (as `Flight`) |
| C7  | The other player's turn and live drafts fly at `REMOTE_PACE`, undo flies back (#255, #374)       | `turnFlights`             | ◐ flies at the flights' `legMs`; check a remote turn and an undo on a phone | 6     |
| C8  | `flightsEndMs` holds the game end until the checkers land                                        | `GameScreen`              | ✅ screen part; the 3D board calls `onFlightDone` on time | 6 |
| C9  | Arcs over the stacks and the frame; towers past five                                             | —                         | ✅  | —     |
| C10 | Move sounds per stop ("tap, tap, tap")                                                           | store events              | ✅ (`moveFeel.ts`) | 6 (from store events) |

## 5. Dice

| #   | Feature                                                                                  | Today                          | 3D  | Phase |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------ | --- | ----- |
| D1  | The engine rolls first; the throw only shows it (ADR-0005 point 6)                       | `features/dice-throw`          | ✅  | —     |
| D2  | Throw from a tap, a swipe or the Roll button; walls, bounces, hop over the bar; knocks   | `planThrow`, `hitCues`         | ✅  | —     |
| D3  | Dice settle in the dice box (`boardDiceBox`, `MIN_BOARD_DIE` 32, double 1.25×)           | `boardDice.ts`                 | ✅  | —     |
| D4  | Used die fades; lost die fades less with a slash (#579)                                  | `AnimatedDie`                  | ✅  | —     |
| D5  | A double: the pair, then four in a grid after the beat, or at once when a die is played; stays split after undo | `useDoubleReveal`  | ✅  | —     |
| D6  | "Doubles!" label for 1.5 s                                                               | `useDoubleReveal`              | ✅ screen part (`doubles-hint`, checked on the 3D board) | 6 |
| D7  | Dice label for screen readers: values, dice left, the lost reason                        | `DiceRow` `role="image"`       | ✅ a box over the dice area with the same label (`board/diceLabel.ts`, `<testID>-dice`) | 2 |
| D8  | Dice at rest with no tumble (`rollKey` null, `rest`)                                     | `DiceRow`                      | ✅ (`still`) | — |
| D9  | Reduce Motion shows the dice at rest                                                     | `diceMotion`                   | ✅  | —     |
| D10 | Die look from theme `dice` (face, pips, ace pip, corner, edge)                           | `DieShape`                     | ✅ the theme's `dice` style (`createDie(dieSize, theme.dice)`) | 5 |
| D11 | Opening roll card: one die each, its own canvas                                          | `game/OpeningCard.tsx` (`AnimatedDie`) | — the card's dice stay Skia die art (R12) | 6 |
| D12 | Tutorial, tour and review show dice at rest off the board                                | `DiceRow` `rollKey={null}`     | ✅ they keep `DiceRow` at rest off the board; the 3D board gets no `dice` there | 7     |

## 6. Layouts and orientation

| #   | Feature                                                                                       | Today                                | 3D  | Phase |
| --- | --------------------------------------------------------------------------------------------- | ------------------------------------ | --- | ----- |
| L1  | Tall (`portrait-rotated`, 377 × 630)                                                          | theme layout                         | ✅  | —     |
| L2  | Classic (`landscape`, 630 × 377), the board layout setting (#184)                             | theme layout                         | ✅ (the tall model turned); a button or tap throw starts from the screen's wall (`throwStartToModel`) | 3     |
| L3  | Wide (`landscape-wide`, 693 × 377): the phone on its side (#611)                              | theme layout                         | ✅ (own model) | 3     |
| L4  | Deep (`landscape-deep`, 630 × 425): the open iPhone Duo rows layout (#649, #659)              | theme layout                         | ✅ (own model) | 3     |
| L5  | Home board side left or right: mirrored layout, mirrored art when not symmetric (#175)        | `mirrorLayout`, `boardLayout`        | ✅ (the view flips) | 3     |
| L6  | The pass-and-play flip is a change of viewer only                                             | `boardModel`                         | ✅ (shared) | — |
| L7  | Turning the phone never remounts the board, the dice or a card; dice wait for the new geometry | `spaceKey`, `useScreenLayout`        | ◐ (a new model builds a new scene: check on the phone) | 3     |
| L8  | Fevga's `parallel` direction                                                                  | `boardModel`                         | ✅ (shared; Fevga suites run on 3D) | 4 (check) |
| L9  | The board fits its space with room for its shadow (`fitBoardWithShadow`; 3D: `fitBoard3D`)   | `geometry.ts`                        | ✅ | 3     |

## 7. Games

| #   | Feature                                                         | 3D  | Phase |
| --- | --------------------------------------------------------------- | --- | ----- |
| G1  | Portes                                                          | ✅  | —     |
| G2  | Plakoto: pins drawn (M7), the mother question card (screen)     | ✅ (pins M7; the mother card is the screen) | 4     |
| G3  | Fevga: start position, direction                                | ✅ | 4     |
| G4  | Asodio: to-enter stacks, loading lock, frozen marks, A6 (M8, M10) | ✅ | 4     |
| G5  | Acey-Deucey presets: a turn that keeps the same player          | ✅ (`GameScreen.chosenDouble` runs on 3D) | 4 |

## 8. Look and themes

| #   | Feature                                                                                         | Today                          | 3D  | Phase |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------ | --- | ----- |
| A1  | Four themes: Walnut Kafeneio (default today), Olive Inlay (light), Kafeneio Night, Carved Walnut | `packages/themes`             | ✅ Carved Walnut, Olive Inlay (no raised brass; its banding, meander and inlaid point cores in the color map) and Kafeneio Night (its own corner plates and nails, the hinges and clasps, brass stringing) built in Blender (`export_3d.py -- --theme <id>`); Walnut Kafeneio on the shared board (wood only) with its own art and points as color (`board3dColors.shot.tsx`). The intro's closed lid shows each theme's own inlaid outside (`<id>/intro/box-outside*.jpg`); checker colors from `theme.checkers` (owner reviews on the phone) | 5 |
| A2  | Board picked in Settings (`boardTheme`), separate from the app colors; "Match the board"        | settings, `packages/ui`        | ✅ (the game screen hands the picked theme to the 3D board) | 5     |
| A3  | Points: wood texture per tone, tile size and rotation from the layout                           | `BoardScene`                   | ✅ (in the color map) | 5 per theme |
| A4  | The lamp: a radial gradient overlay                                                             | layout `overlay`               | — the sun lights the scene | — |
| A5  | The first frame falls back to the theme colors while images load                                | `BoardScene`                   | — the GL view clears to the app theme's background until the scene is ready, then the intro plays | 2 |
| A6  | Switching theme on the same frame; all themes warm in the background                            | `useBoardAssets`               | ✅ a new theme builds a new scene; switch checked on the owner's phone (2026-12-04) | 5     |
| A7  | Sounds and haptics per theme event (12 events, same map in all four)                            | `theme.json`, `themeSounds.ts` | ✅ (theme's own) | — |
| A8  | Carved Walnut becomes the default board                                                         | registry default               | ✅ `DEFAULT_THEME_ID` in `@tavli/themes` and `@tavli/ui` (a new install; a saved choice stays) | 8     |
| A9  | Theme size under 2.5 MB; no unused files                                                        | `themes.test.ts`               | ✅ The 3D files (`<theme>/3d/`) count apart, under 2 MB per theme (owner, 2026-12-02); `themes3d.test.ts` checks each is bundled | 1 |

## 9. Where the board shows

| #   | Screen                                                     | Uses today                                                      | Phase |
| --- | ---------------------------------------------------------- | --------------------------------------------------------------- | ----- |
| S1  | Game screen: local, bot, online, dev race and dev online   | `InteractiveBoard`, `DiceRow`, `BoardThrow`, flights            | 6     |
| S2  | Tutorial                                                   | `InteractiveBoard` (`cue`, `onMissTap`), `DiceRow` at rest      | 7     |
| S3  | App tour: Try a move, Try a roll                           | `InteractiveBoard`, `DiceRow`, `BoardThrow`, `Finger` demo      | 7     |
| S4  | Game review (local and online)                             | `StaticBoard` with `turn`, `DiceRow`                            | 7     |
| S5  | Home hero card                                             | `StaticBoard` classic                                           | 7     |
| S6  | Settings: layout, theme picker, theme strip, look, home side | `StaticBoard` (several at once)                               | 7     |
| S7  | Welcome board step                                         | `StaticBoard`                                                   | 7     |
| S8  | How to play: start pictures                                | `StaticBoard`                                                   | 7     |
| S9  | Dev: `/dev/board`, `DiceThrowBoard`                        | `StaticBoard`, `BoardCanvas`                                    | 8 (may stay Skia) |
| S10 | Opening roll card                                          | `AnimatedDie`, `WarmDice`                                       | 6     |
| S11 | Game-start intro ("Grab a chair", #509)                  | Skia `TableScene` over the board. **3D:** the box itself drops on a kafeneio table, the lid opens and the view rises to the top view (`intro3d.ts`, `introScene3d.ts`, `Board3D.playIntro`); the classic board (turned view) keeps the Skia scene | 8 |

**Phase 7.** The tutorial (S2) and the tour's Try a move (S3) draw the 3D board through `useBoard3D()`
(`features/board3d/useBoard3D.ts`, the same pick as the game screen), with their dice row at rest off
the board. Try a roll hands its dice and its throw to the 3D board, as the game screen does.
`test:board3d` runs the tutorial and tour suites on the 3D board too. The small boards (S4 to S8)
stay `StaticBoard` pictures, as below: Carved Walnut's board images are rendered from its 3D model
(`build_board.py`), and the flat themes' 3D color maps come from their board images, so the
pictures and the live board match.

**Small boards (S4 to S8).** A screen may show several boards at once (the theme picker shows
four). One live GL context per board is too many (a browser keeps about 16, and `web:smoke` allows
12 canvases per screen). So a still board is a **picture**: each theme's 3D model also renders its
top-down images in Blender (as `carved-walnut/build_board.py` does today), and `StaticBoard` keeps
drawing those images with the checkers on top. This keeps small boards cheap and the same as the
big one. It is decided in ADR-0012 point 6.

## 10. Accessibility

| #   | Feature                                                                                | 3D  | Phase |
| --- | -------------------------------------------------------------------------------------- | --- | ----- |
| X1  | The board is one `image` with the game screen's label (position, pins, Asodio lines)   | ✅ `accessibilityLabel` on the fill view, role `image` | 2     |
| X2  | Screen reader users play through the move list (`accessibility/MoveList`), not the board | ✅ (not board code) | — |
| X3  | Cards over the board hide it from screen readers; `collapsable={false}` on the layer    | ✅ screen part; the 3D board's layers are `collapsable={false}` | 6 |
| X4  | Reduce Motion: no tumble, no flight easing beyond the minimum                          | ✅ dice at rest with no tumble, checkers to their place at once (`setReduceMotion`), and no game-start intro | 2 |
| X5  | Text scaling never touches the board                                                    | ✅  | —     |

## 11. Web

| #   | Feature                                                                                          | 3D  | Phase |
| --- | ------------------------------------------------------------------------------------------------ | --- | ----- |
| W1  | The board draws in a browser                                                                     | ◐ the game board loads the 3D board on first use (`lazyBoard3D.web.tsx`, the Skia board while it loads); the color map loads as an image (`colorTexture.web.ts`). A browser gives the GL context while the view mounts: the view reads the surface key of that render, not a ref an effect sets later, or the engine never starts and the board stays blank. The export builds; CI's `web:smoke` plays it in Chromium. The try-out screen stays phones only | 8 |
| W2  | First screen under 4 MB with Brotli (`web:smoke`); three.js is about 0.7 MB                      | ◐ three.js and the 3D board are their own chunk (1.2 MB before Brotli), fetched with the first board; `web:smoke` checks the first screen in CI | 8     |
| W3  | At most 12 canvases on a screen; the dice canvas stays mounted                                   | ✅ one GL canvas for the board and the dice; no dice canvas with the 3D board | 8 |
| W4  | No `Platform.OS` checks in screens; a vendor's web twin is a `.web.ts` file in its adapter       | ✅ no screen checks the platform; the 3D board's web parts are `.web.ts(x)` twins (`colorTexture`, `lazyBoard3D`, `gameBoard3D`) | 8     |
| W5  | Sounds only through the one `AudioContext`                                                       | ✅ (same feedback) | — |

## 12. Tests and tools

| #   | Feature                                                                                                     | Phase |
| --- | ----------------------------------------------------------------------------------------------------------- | ----- |
| Q1  | Screen tests find `game-board`, `-pan`, `-canvas`, `dice-row`, `board-dice` and fire `layout` on them         **Phase 2:** the 3D board measures on its `testID` view (`onViewLayout`) and has `-pan`, `-tap`, `-canvas` and `-dice`; there is no `dice-row` or `board-dice` (the dice are in the scene). | ◐ | 2 |
| Q2  | Tests that read the Skia tree (dashed rings, dots, dice transforms: `GameScreen.combined`, `.moves`, `.doubles`, `.houseRules`, `.opening`, `TutorialScreen`, `ReviewScreen`, `DiceThrowBoard`) read the 3D board's marks and dice through a test-visible model instead. **Done (2026-12-04):** the dice tests of `GameScreen.doubles` and `GameScreen.landscape` read the board through the probes (`diceShown`, `diceOpacityOf`, `throwLanded3D` in `test/boardRenderer.ts`) and run on both boards; a 3D throw lasts longer, so they wait for it to land. The tests of the Skia dice row's own views are `skiaOnly('Q5')`. | ✅ | 2, 6 |
| Q3  | `test/nativeParent.ts`: the board and dice keep their native parent (#173)                                 | 2     |
| Q4  | A Jest mock for `expo-gl` `GLView` (no WebGL in Jest), like `skiaMock.tsx`: done, `test/glViewMock.tsx` (the context comes after the effects, as on a phone) and `test/threeMock.ts` (real three, fake renderer) | ✅ 2 |
| Q5  | `test/boardPlay.ts`, `test/tutorialTaps.ts` play by geometry: they keep working when `onGeometry` matches   | 2     |
| Q6  | Screenshots tool (`tools/screenshots`) draws `BoardScene` headless; a 3D twin renders with headless WebGL or stays 2D from the Blender images | 8 |
| Q7  | Maestro flows use no board testIDs (the bot plays)                                                          | —     |

## 13. Threads, surfaces and timing

These are not drawing features, but the screens depend on them (review, 2026-12-02).

| #   | Feature                                                                                                                                                         | 3D  | Phase |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ----- |
| R1  | **No frame stall while the bot, the hint or the review thinks.** Skia moves the drag, the fly-back, the flights and the throw on the UI thread (Reanimated). The 3D frame loop and pan updates run on the JS thread, where the bot's `chooseMove` runs during the throw (`botTurn.ts`), and the 2-ply hint and the review analyzer run too. Measure a throw while the bot thinks and a drag while a hint runs; if frames drop, move the bot, hint and analyzer off the JS thread (a worker runner) or run them in slices. **Measured (phase 1, 2026-12-02):** one 2-ply hint is one blocking call of median 2 to 38 ms and worst 63 to 165 ms by preset (`pnpm --filter @tavli/bot bench:hint`, 500 positions per game, Node on a Mac; Hermes on a phone is slower). The worst hint alone drops 4 to 10 frames, so the fix is needed. **Phase 2:** the bot starts its search only once its dice landed, a double split and the board throw ended (`untilStill` from `GameScreen`, at most `STILL_WAIT_CAP_MS`; `botTurn.ts`, the whole wait is unchanged), so no search runs during a throw. The hint runs on a tap of Hint, while the board is at rest (it draws nothing then); the review ranks behind small boards, which are pictures (ADR point 6). Owner check: a throw and a hint on the phone. | ◐ phone check | 2 |
| R2  | **A size change keeps the GL context.** Today a new size makes a new `GLView` (expo-gl keeps the buffer size it was made at), which builds the scene, texture and shaders again. That breaks "turning the phone never remounts the board" (#185), the Duo fold (#655) and the chat side panel (`sideSpace`, #716). Prove a resize without a new context (a buffer at the largest size and a viewport) before the layouts phase. **Phase 1:** expo-gl on iOS resizes its buffers itself when the view's size changes (`GLView.swift` `layoutSubviews`), but the JS `drawingBufferWidth` stays the first size. So on iOS the `GLView` now stays, and `Board3D.resize(width, height, pixelRatio)` sets the renderer to the new pixel size (`KEEPS_CONTEXT` in `Board3DView.tsx`). Android still makes a new surface (owner decision 3: fix other phones when reports come). Owner check: Full view on and off keeps the board without a reload. | ◐ iOS, phone check | 1 |
| R3  | **One live GL context at a time.** Expo Router keeps earlier screens mounted (a game under the tutorial, a rematch). A board that is not on top stops drawing and gives back its context. **Phase 2:** `BoardRendererProps.active` (`false` while the screen is not on top): the 3D board disposes its scene and unmounts its `GLView`, and builds both again when it comes back (`InteractiveBoard3D.test.tsx`). The game screen sends only the route's focus (`GameScreen` `away`); its menu and dialogs keep the board drawn. | ✅ | 2, 6 |
| R4  | **GL lifetime:** the app going to the background and back, a lost context (Android), a context that fails. A failed board falls back to the Skia board and sends a crash report (a black board does not crash, so the removal gate would not see it). **Phase 2:** the frame loop waits while the app is not active (`AppState`) and draws once on return; a scene that cannot start or a frame that throws calls `onFailed`: `InteractiveBoard3D` sends a crash report (`feature: board3d`), ends a throw in flight, calls `onRendererFailed` (the screen shows the Skia dice) and draws the Skia `InteractiveBoard` with the same props (`InteractiveBoard3D.test.tsx`). A lost context on Android waits for reports (owner decision 3). | ◐ phone check | 2 |
| R5  | **Timing contracts.** The screens and the bot time themselves by the shared numbers: `FLIGHT_MS` 200, `HIT_DELAY_MS`, `REMOTE_PACE`, `turnMoveDelay`, `flightsEndMs` (`flights.ts`); `DICE_LAND_MS`, `DOUBLE_*` (`diceMotion.ts`); the Bot speed setting (`botSpeed.ts`: `moveMs` ≥ `FLIGHT_MS` + 200); `ONLINE_PASS_DICE_MS`, `PASS_AFTER_THROW_MS` (`GameScreen`). The 3D board keeps these numbers. Its own `STEP_MS` 230 and `REST_HOLD_MS` 450 either become the shared numbers (then every user and test changes in the same PR) or go. **Phase 2:** `InteractiveBoard3D` ends each flight at `delay + flightMs(f)`, and its checkers ease in about `FLIGHT_MS` (`EASE` 16: 95% at 190 ms). The throw ends at `onDone`, as on Skia, so the screen and the bot follow the real end; `REST_HOLD_MS` (owner, 2026-12-01) stays inside the 3D throw and no shared number depends on it. `STEP_MS` is the try-out's only (`useGame3D`) and goes with it. | ◐ phone check | 2 |
| R6  | **Fast forward a race:** dice at rest with no throw and no split, `FAST_FORWARD_TIMING.moveMs` 260 (a 200 ms flight).                                          | ◐ the moves fly at `legMs`; the dice are not checked yet | 6 |
| R7  | **The 3D projection equals the 2D `BoardGeometry` to the point** (`fitBoard3D`: a 5 pt margin and no shadow room, since the GL view reaches past the space to the window's edges, `bleed`, and draws the table and the shadow there; owner, 2026-12-03): the dice box, `PassInlay` on the bar, the tour's `Finger` and the test helpers place things from `onGeometry`. A test checks points, bar and trays: `InteractiveBoard3D.test.tsx` checks `onGeometry` equals `fitBoard3D`, and its taps hit the checkers through the real raycasts. Phase 3: the same for classic, wide and deep and both home sides (`screenMap.test.ts` maps every slot; `board3dDice.test.ts` checks the camera's pick on every pose; `InteractiveBoard3D.test.tsx` plays each shape by taps). | ✅ | 2, 3 |
| R8  | **Reduce Motion:** Reanimated's timings follow the system setting; the 3D loop must do it on purpose: flights, fly-backs, the throw and the double split end at once. **Phase 2:** `Board3D.setReduceMotion` (from `useReducedMotion`): checkers go to their new place in one frame with no arc, and the dice at rest slide and fade at once; the throw already shows at rest (`board3dDice.test.ts`). | ✅ | 2 |
| R9  | **Who plays each sound.** The try-out plays `diceRoll` and `diceLand` itself; the game plays `diceRoll` from store events (`useGameFeedback`). In the game, the knocks come from the throw and every other sound from store events, as today. **Phase 2:** in the game the 3D board plays no `diceRoll` of its own (`rollSound={false}`): it comes from store events; the knocks come from the throw; dice shown at rest land with `onLanded`, as the Skia row's roll-in. | ◐ phone check | 2, 6 |
| R10 | **Warm-up:** compile the shaders and draw the dice once before the first throw (the web board has `WarmDice`), so the first throw does not stutter. **Phase 2:** `Board3D.warmUp()` makes the four dice, compiles the scene and draws them once under the board, then hides them; `Board3DView` calls it when the scene starts (`board3dDice.test.ts`). Owner check: the first throw on the phone. | ◐ phone check | 2 |
| R11 | **The checker look off the board** (`PlayerStrip`'s `CheckerAvatar`, the opening card) matches the 3D checkers.                                              | ☐ | 6 |
| R12 | **The opening card's dice** (`AnimatedDie`) stay Skia die art, drawn from the theme's dice style, until a later decision.                                     | — | — |

## 14. Simulator, testers and test runs

| #   | Feature                                                                                                                                                       | Phase |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| E1  | The iOS simulator draws GL on the CPU (seconds a frame). Maestro flows and agents' simulator checks pick the Skia board (a launch flag) until a fast path exists. | 2 |
| E2  | Key screen suites (`GameScreen.*`, tutorial, tour, `nativeParent`) run on **both** renderers from phase 2, so a row can be done with a screen test.            **Phase 2:** `GameScreen` picks the board with `useBoardRenderer()` (dev builds; `features/board3d/gameBoard3D.ts` keeps three.js out of store and web bundles). `pnpm --filter @tavli/mobile test:board3d` (CI job `test-app-board3d`) runs the `GameScreen.*`, tutorial and tour suites with the 3D board; 13 are `skiaOnly('Q2')` (they read the Skia dice row's own views). | ✅ | 2 |
| E3  | No hidden setting: only dev builds show the 3D board until the switch (owner decision 4). A production bundle built with `EXPO_PUBLIC_BOARD3D=1`, for the speed measure, may too; a store build sets neither. `/dev/board3d` has the "Board in games" switch. | —     |
| E4  | `web:smoke` fails when three.js is in the first screen's download.                                                                                            | 8     |
| E6  | **Play is in the top view.** Two fingers never turn or zoom a board in play (`Board3DView` `freeView={false}`): its touches and the screen's marks assume the top camera. Only the try-out screen has the free view. | 2 |
| E7  | **The scene may build after the roll.** A throw asked for while the scene builds plays when it is ready, and its end reaches the screen's latest `onDone` (`InteractiveBoard3D` reads the props through a ref), or the pass card would wait for ever. Touches while it builds are dropped: the board shows nothing to touch yet. | 6 |
| E8  | **A held checker stays held.** Only a new picture moves the checkers (`Board3DView`): a re-render of the board while the finger is still does not send it home. | 2 |
| E9  | **Try a roll:** the throw's key is the dice's roll key, so the dice that landed do not roll in again. | 7 |
| Q5  | **Skia-only screen checks.** Done: the screen tests read the board through probes (`targetRingsOf`, `stepDotsOf`, `selectRingsOf`, `diceShown`, `dragShownOf`, `throwsPlayed3D` in `test/boardRenderer.ts`), which count the Skia drawing on the default run and read the 3D engine on `test:board3d`. Six tests stay `skiaOnly('Q5')`: they check the Skia board's own native views (the dice row canvas keeps its parent, #173; a theme's 2D point colors) and go with the Skia board. | 8 |
| E5  | The art tools keep `BoardScene` (`export_3d.py` needs the `introEnd` screenshot).                                                                            | —     |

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

## Phase 8: the switch (#744)

- Store builds draw the 3D board (`boardRendererInUse`); a dev build keeps the switch on
  `/dev/board3d` → Board in games. A 3D board that fails draws as Skia (R4).
- A new install gets Carved Walnut (A8). A saved board choice stays.
- Jest: the default run keeps the Skia board on Walnut Kafeneio (the board its fixtures were
  written on; `jest.setup.ts` sets `DEFAULT_BOARD_RENDERER` and the default theme per run), and
  `test:board3d` runs the screen suites on the 3D board. Before this, a test that reset the
  settings to `DEFAULT_SETTINGS` fell back to the Skia board in the 3D run too. Now it stays on 3D,
  and the screen tests read the board through renderer-neutral probes (Q5); only the six
  tests of the Skia board's own native views stay `skiaOnly('Q5')`.
- The Skia game board stays in the code until one store build with the 3D board has no 3D crash
  reports (ADR-0012 point 8); its removal is its own PR.

## Phases

Each phase is its own issue and PR (one issue, one PR). The owner checks each on the phone.

| Phase | What                                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------------------------------------- |
| 0     | ADR-0012 and this list                                                                                                     |
| 1     | Foundations: the `BoardRenderer` interface; the `boardRenderer` dev setting (default Skia); `Mark` types and the non-drawing hooks out of `skia/` and `BoardCanvas`; a lint rule for `three` and `expo-gl`; the 3D board reads the theme; fewer draw calls (one instanced mesh per checker look); spikes for R1 (JS thread) and R2 (resize keeps the context). **Done 2026-12-02**, except the owner's phone check of R2 |
| 2     | `InteractiveBoard3D`: every prop of section 1, flights from `Flight`, hint, cues, dice in the scene (`DiceRow` and `BoardThrow` props), testIDs, the `GLView` Jest mock |
| 3     | Layouts: classic, wide, deep, the home side mirror, turning the phone. **Models per layout:** the Blender script exports one model per layout from the theme's `geometries()` (the classic art is not symmetric, so a camera turn on one model is not enough) |
| 4     | Plakoto, Fevga, Asodio, Acey-Deucey                                                                                        |
| 5     | 3D models for Walnut Kafeneio, Olive Inlay and Kafeneio Night (Blender scripts per theme), checker and dice looks from `theme.json` |
| 6     | The game screen on the 3D board behind the setting: local, bot, online, opening card, remote flights                       |
| 7     | Tutorial, tour, review; small boards from the Blender pictures                                                             |
| 8     | Web, the switch of the default, Carved Walnut the default board; after one store build, the removal PR                    |
