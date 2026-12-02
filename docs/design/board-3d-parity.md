# The 3D board: parity list

> Living document. Started 2026-12-02. Decision: [ADR-0012](../decisions/0012-3d-board.md).
> The try-out: [board-3d-engine.md](board-3d-engine.md).

The owner decided (2026-12-02) that the three.js board replaces the Skia board, once it does
everything the Skia board does. This page lists all of it, so nothing is lost or broken. Each row
says where the feature lives today, what the 3D board has, and the phase that brings it.

**Status:** ✅ done in the 3D board · ◐ partly · ☐ not yet · — not needed (with the reason).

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

`skia/BoardScene.tsx` also exports the `Mark` and `BoardHighlights` types and `COMBINED_MARK`; they
move to a renderer-free file in phase 1.

## 1. The `InteractiveBoard` props

Every prop the screens pass today (game screen, tutorial, tour). The 3D twin takes them all.

| #    | Prop                                   | What it does                                                                                          | 3D  | Phase |
| ---- | -------------------------------------- | ----------------------------------------------------------------------------------------------------- | --- | ----- |
| P1   | `theme`                                | The board theme                                                                                      | ◐ Carved Walnut is hard-coded | 1 |
| P2   | `layout` (`tall`, `classic`, `wide`, `deep`) | Which theme layout to draw                                                                     | ◐ tall only | 3 |
| P3   | `spaceKey`                             | Keeps the old layout until the new space is measured; no `onGeometry` before                         | ☐   | 2 |
| P4   | `board`, `view`, `mover`, `legal`      | The position, who sits at the bottom, who moves, the legal moves                                     | ✅ (in `useGame3D`) | 2 |
| P5   | `positionKey`                          | A new key clears the selection and the drag                                                          | ☐   | 2 |
| P6   | `flights`, `onFlightDone`              | Checkers in the air, from `flights.ts`; the board only draws them                                    | ◐ own easing, not `Flight` | 2 |
| P7   | `onMove(move, geo, from)`              | A single move; `false` flies the checker back                                                        | ◐   | 2 |
| P8   | `paths`, `onSteps`                     | "2+3" targets, lit only with `onSteps`                                                               | ✅  | 2 |
| P9   | `onBoardTap`                           | A tap on no movable checker (tap to roll; the point picks the wall)                                  | ✅  | 2 |
| P10  | `onBoardSwipe`                         | A swipe not on a checker, only while no checker can move forward (#625)                              | ✅  | 2 |
| P11  | `takeBack`                             | Drag or tap-tap the last group back (#626)                                                           | ✅  | 2 |
| P12  | `onMissTap`                            | A tap after a selection that hits no target (tutorial "wrong")                                       | ☐   | 2 |
| P13  | `overlay`                              | Drawn in the board, over the checkers: the thrown dice (`BoardThrow`)                                | ◐ dice thrown in the scene instead | 2 |
| P14  | `cue`                                  | Rings every movable checker while none is selected (tutorial, tour)                                  | ☐   | 2 |
| P15  | `onPickUp`, `onIllegalDrop`            | Feedback hooks (pick-up sound, invalid move)                                                         | ✅  | 2 |
| P16  | `onGeometry`                           | The fitted geometry after each layout (flights, dice box, tests)                                     | ☐   | 2 |
| P17  | `marks.frozen`                         | Asodio checkers frozen by the quarter lock                                                           | ☐   | 4 |
| P18  | `hint`                                 | Rings the hint's checkers and targets while none is selected (#209)                                  | ☐   | 2 |
| P19  | `accessibilityLabel`                   | The board is one `image` with this label                                                             | ☐   | 2 |
| P20  | `testID` (+ `-pan`, `-tap`, `-canvas`) | Tests fire `layout` on it and drive the gestures by these ids                                        | ☐   | 2 |

`StaticBoard` props: `board`, `view`, `marks`, `theme`, `homeSide`, `layout`, `turn` (rings a turn
like the hint, game review #230), `testID` (+ `-canvas`). See section 9 for how small boards draw.

`DiceRow` props: `theme`, `dice`, `rollKey`, `split`, `onLanded`, `rest`, `size`, `pairSize`,
`lostReason`, `testID`. In 3D the dice are in the board scene (section 5), so the game screen's
`DiceRow` and `BoardThrow` become props of the 3D board.

## 2. Touch

| #   | Feature                                                                                  | Today                                    | 3D  | Phase |
| --- | ---------------------------------------------------------------------------------------- | ---------------------------------------- | --- | ----- |
| T1  | Tap-tap: select, move, deselect; a target wins over another checker; taps snap 22 pt     | `interaction.ts` `resolveTap`            | ✅  | —     |
| T2  | Drag: the checker keeps its offset, grows 1.1×, the original hides                       | `dragPoint`, `DragChecker`               | ✅ (lifts and grows) | — |
| T3  | Drop: move, cancel on its own point, illegal flies back in `RETURN_MS` (160 ms)          | `resolveDrop`                            | ◐ no fly-back timing | 2 |
| T4  | A drag the system cancels (a call, the app to the background) flies back with no move    | `panEnd`                                 | ☐   | 2     |
| T5  | Tap and pan race; tap up to 1.5 s; drag from 8 pt (`BOARD_GESTURES`)                     | `useCompetingGestures`                   | ✅  | —     |
| T6  | Swipe to roll keeps the fastest finger speed (`keepPeak`, `swipeEnd`)                    | `interaction.ts`                         | ✅  | —     |
| T7  | Take-back target, also re-pinning in Plakoto and Asodio; none after a bear-off           | `withTakeBack`                           | ✅ (shared code) | — |
| T8  | "2+3" combined targets in the engine's order                                             | `combined.ts`                            | ✅  | —     |
| T9  | Hit-testing: 28 areas, nearest within snap                                               | `geometry.ts` `hitAreas`                 | ✅  | —     |
| T10 | The checker that just moved stays a source (#179)                                        | `buildSources`                           | ✅ (shared) | — |
| T11 | A second measure when `spaceKey` changes but the size does not                           | `InteractiveBoard`                       | ☐   | 2     |
| T12 | The game screen's second pan: swipe to roll outside the board (`SWIPE_AREA`, #183)       | `GameScreen`                             | ☐ (screen part) | 6 |
| T13 | Pick the top checker of a stack past five                                                | (badge, no tower)                        | ✅ `topKeyOf` | — |

## 3. Marks and highlights

| #   | Feature                                                                                 | Today                         | 3D  | Phase |
| --- | --------------------------------------------------------------------------------------- | ----------------------------- | --- | ----- |
| M1  | Target: faint fill, halo, dashed ring (theme `highlights.target`); the ghost landing     | `BoardScene`                  | ✅ `marks3d.ts` | — |
| M2  | Combined target: dotted ring, no fill, one dot per die                                  | `COMBINED_MARK`               | ✅  | —     |
| M3  | Selected checker: halo and solid ring (theme `highlights.select`)                       | `BoardScene`                  | ✅ (and it rises) | — |
| M4  | Cues on every movable checker                                                           | `cue`                         | ☐   | 2     |
| M5  | Hint rings and ghosts, runs grouped by checker, stacked ghosts (#209)                    | `hintMarks.ts`                | ☐   | 2     |
| M6  | Review: a turn ringed like the hint (#230)                                              | `StaticBoard turn`            | ☐   | 7     |
| M7  | Pinned checker peeks out under its pinner, ring in the badge color, hidden while the pinner flies | `BoardScene`, `PIN_PEEK` | ☐ | 4 |
| M8  | Asodio frozen checkers: shade and frost ring                                            | `FROZEN_MARK`                 | ☐   | 4     |
| M9  | Count badge on a stack past five                                                         | `BoardScene` badges           | — towers instead (owner, 2026-12-01) | — |
| M10 | Asodio "to enter" stacks always show their count                                         | badges                        | ☐ (a count is still needed there) | 4 |
| M11 | Marks sit on top of the checkers already on a point                                     | —                             | ✅  | —     |

## 4. Checkers, bar, trays, flights

| #   | Feature                                                                                          | Today                     | 3D  | Phase |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------- | --- | ----- |
| C1  | Checker look from theme `checkers` (fill, gradient, dish, grooves, bevel, ring, rim); light/dark by `toneOf` | `CheckerShape` | ◐ one turned profile, bone/ebony hard-coded | 5 |
| C2  | Bar: each half holds hit checkers (Portes) or Asodio's checkers still out                        | `layoutBoard`             | ✅  | —     |
| C3  | Trays: borne-off checkers edge-on                                                                | `trayGeometry`            | ✅ (standing) | — |
| C4  | Flights follow `Flight`: `from`, `to`, radii, `hide`, `delay`, `via` legs, `hiddenMs`, `legMs`   | `flights.ts`, `MovingCheckers` | ☐ (own arcs) | 2 |
| C5  | A hit blot leaves for the bar `HIT_DELAY_MS` later; undo brings it back                          | `moveFlights`             | ◐   | 2     |
| C6  | Paths stop visibly on each middle point; a hit on the way leaves when the mover gets there       | `pathFlights`             | ✅ (step by step) | 2 (as `Flight`) |
| C7  | The other player's turn and live drafts fly at `REMOTE_PACE`, undo flies back (#255, #374)       | `turnFlights`             | ☐   | 6     |
| C8  | `flightsEndMs` holds the game end until the checkers land                                        | `GameScreen`              | ☐ (screen part) | 6 |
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
| D6  | "Doubles!" label for 1.5 s                                                               | `useDoubleReveal`              | ☐ (screen part) | 6 |
| D7  | Dice label for screen readers: values, dice left, the lost reason                        | `DiceRow` `role="image"`       | ☐   | 2     |
| D8  | Dice at rest with no tumble (`rollKey` null, `rest`)                                     | `DiceRow`                      | ✅ (`still`) | — |
| D9  | Reduce Motion shows the dice at rest                                                     | `diceMotion`                   | ✅  | —     |
| D10 | Die look from theme `dice` (face, pips, ace pip, corner, edge)                           | `DieShape`                     | ◐ Carved Walnut hard-coded | 5 |
| D11 | Opening roll card: one die each, its own canvas                                          | `game/OpeningCard.tsx` (`AnimatedDie`) | ☐ | 6 |
| D12 | Tutorial, tour and review show dice at rest off the board                                | `DiceRow` `rollKey={null}`     | ☐   | 7     |

## 6. Layouts and orientation

| #   | Feature                                                                                       | Today                                | 3D  | Phase |
| --- | --------------------------------------------------------------------------------------------- | ------------------------------------ | --- | ----- |
| L1  | Tall (`portrait-rotated`, 377 × 630)                                                          | theme layout                         | ✅  | —     |
| L2  | Classic (`landscape`, 630 × 377), the board layout setting (#184)                             | theme layout                         | ☐   | 3     |
| L3  | Wide (`landscape-wide`, 693 × 377): the phone on its side (#611)                              | theme layout                         | ☐   | 3     |
| L4  | Deep (`landscape-deep`, 630 × 425): the open iPhone Duo rows layout (#649, #659)              | theme layout                         | ☐   | 3     |
| L5  | Home board side left or right: mirrored layout, mirrored art when not symmetric (#175)        | `mirrorLayout`, `boardLayout`        | ☐   | 3     |
| L6  | The pass-and-play flip is a change of viewer only                                             | `boardModel`                         | ✅ (shared) | — |
| L7  | Turning the phone never remounts the board, the dice or a card; dice wait for the new geometry | `spaceKey`, `useScreenLayout`        | ☐   | 3     |
| L8  | Fevga's `parallel` direction                                                                  | `boardModel`                         | ✅ (shared) | 4 (check) |
| L9  | The board fits its space with room for its shadow (`fitBoardWithShadow`)                     | `geometry.ts`                        | ◐   | 3     |

## 7. Games

| #   | Feature                                                         | 3D  | Phase |
| --- | --------------------------------------------------------------- | --- | ----- |
| G1  | Portes                                                          | ✅  | —     |
| G2  | Plakoto: pins drawn (M7), the mother question card (screen)     | ☐   | 4     |
| G3  | Fevga: start position, direction                                | ☐   | 4     |
| G4  | Asodio: to-enter stacks, loading lock, frozen marks, A6 (M8, M10) | ☐ | 4     |
| G5  | Acey-Deucey presets: a turn that keeps the same player          | ☐ (follows `toMove`) | 4 |

## 8. Look and themes

| #   | Feature                                                                                         | Today                          | 3D  | Phase |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------ | --- | ----- |
| A1  | Four themes: Walnut Kafeneio (default today), Olive Inlay (light), Kafeneio Night, Carved Walnut | `packages/themes`             | ◐ Carved Walnut only | 5 |
| A2  | Board picked in Settings (`boardTheme`), separate from the app colors; "Match the board"        | settings, `packages/ui`        | ☐   | 5     |
| A3  | Points: wood texture per tone, tile size and rotation from the layout                           | `BoardScene`                   | ✅ (in the color map) | 5 per theme |
| A4  | The lamp: a radial gradient overlay                                                             | layout `overlay`               | — the sun lights the scene | — |
| A5  | The first frame falls back to the theme colors while images load                                | `BoardScene`                   | ☐ (show the board only when ready) | 2 |
| A6  | Switching theme on the same frame; all themes warm in the background                            | `useBoardAssets`               | ☐   | 5     |
| A7  | Sounds and haptics per theme event (12 events, same map in all four)                            | `theme.json`, `themeSounds.ts` | ✅ (theme's own) | — |
| A8  | Carved Walnut becomes the default board                                                         | registry default               | ☐   | 8     |
| A9  | Theme size under 2.5 MB; no unused files                                                        | `themes.test.ts`               | ☐ (models count) | 5 |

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

**Small boards (S4 to S8).** A screen may show several boards at once (the theme picker shows
four). One live GL context per board is too many (a browser keeps about 16, and `web:smoke` allows
12 canvases per screen). So a still board is a **picture**: each theme's 3D model also renders its
top-down images in Blender (as `carved-walnut/build_board.py` does today), and `StaticBoard` keeps
drawing those images with the checkers on top. This keeps small boards cheap and the same as the
big one. It is decided in ADR-0012 point 6.

## 10. Accessibility

| #   | Feature                                                                                | 3D  | Phase |
| --- | -------------------------------------------------------------------------------------- | --- | ----- |
| X1  | The board is one `image` with the game screen's label (position, pins, Asodio lines)   | ☐   | 2     |
| X2  | Screen reader users play through the move list (`accessibility/MoveList`), not the board | ✅ (not board code) | — |
| X3  | Cards over the board hide it from screen readers; `collapsable={false}` on the layer    | ☐ (screen part) | 6 |
| X4  | Reduce Motion: no tumble, no flight easing beyond the minimum                          | ◐ dice only | 2 |
| X5  | Text scaling never touches the board                                                    | ✅  | —     |

## 11. Web

| #   | Feature                                                                                          | 3D  | Phase |
| --- | ------------------------------------------------------------------------------------------------ | --- | ----- |
| W1  | The board draws in a browser                                                                     | ☐ (`Board3DScreen.web.tsx` says phones only) | 8 |
| W2  | First screen under 4 MB with Brotli (`web:smoke`); three.js is about 0.7 MB                      | ☐   | 8     |
| W3  | At most 12 canvases on a screen; the dice canvas stays mounted                                   | ☐ (one context for board and dice) | 8 |
| W4  | No `Platform.OS` checks in screens; a vendor's web twin is a `.web.ts` file in its adapter       | ☐   | 8     |
| W5  | Sounds only through the one `AudioContext`                                                       | ✅ (same feedback) | — |

## 12. Tests and tools

| #   | Feature                                                                                                     | Phase |
| --- | ----------------------------------------------------------------------------------------------------------- | ----- |
| Q1  | Screen tests find `game-board`, `-pan`, `-canvas`, `dice-row`, `board-dice` and fire `layout` on them         | 2     |
| Q2  | Tests that read the Skia tree (dashed rings, dots, dice transforms: `GameScreen.combined`, `.moves`, `.doubles`, `.houseRules`, `.opening`, `TutorialScreen`, `ReviewScreen`, `DiceThrowBoard`) read the 3D board's marks and dice through a test-visible model instead | 2, 6 |
| Q3  | `test/nativeParent.ts`: the board and dice keep their native parent (#173)                                 | 2     |
| Q4  | A Jest mock for `expo-gl` `GLView` (no WebGL in Jest), like `skiaMock.tsx`                                 | 2     |
| Q5  | `test/boardPlay.ts`, `test/tutorialTaps.ts` play by geometry: they keep working when `onGeometry` matches   | 2     |
| Q6  | Screenshots tool (`tools/screenshots`) draws `BoardScene` headless; a 3D twin renders with headless WebGL or stays 2D from the Blender images | 8 |
| Q7  | Maestro flows use no board testIDs (the bot plays)                                                          | —     |

## Phases

Each phase is its own issue and PR (one issue, one PR). The owner checks each on the phone.

| Phase | What                                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------------------------------------- |
| 0     | ADR-0012 and this list                                                                                                     |
| 1     | Foundations: the `boardRenderer` dev setting (default Skia); `Mark` types out of `skia/`; the 3D board reads the theme (no hard-coded Carved Walnut); fewer draw calls (one instanced mesh per checker look) |
| 2     | `InteractiveBoard3D`: every prop of section 1, flights from `Flight`, hint, cues, dice in the scene (`DiceRow` and `BoardThrow` props), testIDs, the `GLView` Jest mock |
| 3     | Layouts: classic, wide, deep, the home side mirror, turning the phone                                                      |
| 4     | Plakoto, Fevga, Asodio, Acey-Deucey                                                                                        |
| 5     | 3D models for Walnut Kafeneio, Olive Inlay and Kafeneio Night (Blender scripts per theme), checker and dice looks from `theme.json` |
| 6     | The game screen on the 3D board behind the setting: local, bot, online, opening card, remote flights                       |
| 7     | Tutorial, tour, review; small boards from the Blender pictures                                                             |
| 8     | Web, the switch of the default, Carved Walnut the default board; after one store build, the removal PR                    |
