# A 3D engine for the board: the try-out

The owner asked (2026-12-01) for the board drawn by a real 3D engine with
shadow maps, in the Carved Walnut look, to try on a phone. This is that
try-out. It is a dev screen only: the game still draws the board with Skia.

Open it in a development build: `tavlaki://dev/board3d`.

## What it is

- **Engine:** three.js (0.180) on an `expo-gl` surface. One sun (the board's: top left, 42° up) with a
  2048 px shadow map (soft PCF), a warm room light, AgX tone mapping.
- **Board:** the Carved Walnut model from Blender (`export_3d.py`): 39 parts, about 4,700 vertices,
  126 KB of base64 arrays in `packages/themes/carved-walnut/3d/portrait.json`. Its color comes from one top-down map with no
  light in it (`packages/themes/carved-walnut/3d/color-portrait.jpg`, 311 KB): bake_maps.py's albedo with the
  game's points and the field wear laid in. The engine lights it; the frame shades the fields live.
  The wide and deep boards have their own models and maps (`landscape-wide.json`,
  `landscape-deep.json`, `export_3d.py -- --only <layout id>`); the classic board is the tall
  model turned a quarter under the top camera, and the home on the left flips the GL view.
- **Checkers:** turned in the engine from the same profile as the Blender checkers
  (`checkerProfile.ts`), bone and ebony. Borne-off checkers stand on their edge in the trays.
- **Play** (the default mode): a real Portes game, both sides on one phone (`useGame3D.ts`). The
  engine's rules play it (`applyGameAction`). The touches are the game board's own
  (`board/interaction.ts`): `buildSources` with the one-checker "2+3" targets (`flowPaths`),
  `resolveTap` for tap-tap, `resolveDrop` for a drag, and `withTakeBack` (#626): the checker moved
  last may go back where it came from, by drag or tap-tap, like the Undo button. Undo takes a "2+3"
  move back whole (`game/moveGroups.ts`). **Sandbox** keeps the free drag below.
- **Marks** (`marks3d.ts`): drawn like the game board's from the theme's `highlights`. A target is
  a faint gold fill, a dark halo and a dashed gold ring; a target reached with several dice has no
  fill, shorter dashes and one gold dot per die. The picked checker rises a little with a solid gold
  ring round it.
- **Move sounds** (`moveFeel.ts`): only the theme's own takes. A checker moved with several dice
  goes point by point and each stop taps with its own take, so three steps sound "tap, tap, tap"
  (owner, 2026-12-01); the stops tick a light haptic and the landing's haptic grows with the steps.
  A hit plays `checkerHit`, a bear-off `bearOff`. One take per stop, 230 ms apart: a take lasts
  0.19 s and the player rotates three, so none cuts another. (An earlier try laid two or three
  takes on the landing, 22 ms apart; the rotated takes cut each other and it sounded broken.) Undo
  and the take-back land with `checkerPlace`; a pick-up and a wrong drop play the game's
  `checkerPickUp` and `invalidMove`.
- **Stacks and flights** (`stacks3d.ts`): past the fifth checker on a point the others stand on the
  fifth, one layer each (the flat board shows a count badge instead); a touch picks the top one.
  A checker that travels flies in an arc, higher for a long move and over the frame between the
  halves.
- **Light and finish:** the sun starts at the bottom left, 51° up, and goes round once in 5 minutes
  (`SUN_TURN`, owner, 2026-12-01). A low sun shone harshly on the wood: a smooth, half-metal surface
  gives a sharp highlight at grazing light. **Wood finish** sets the roughness: Matte (the default,
  the owner's pick), Satin or Gloss. On the simulator, Stop sun and pick Light: expo-gl queues each
  frame for its GL thread, which draws on the simulator's CPU in seconds, so a moving sun or a throw
  builds a backlog and the picture falls minutes behind. A phone keeps up.
- **Sandbox touch:** drag any top checker. It lifts 34 pt and grows a little; its shadow falls on the board
  and over other checkers, live. A drop moves it by `sandboxMove` (no turns or dice: any point that
  is empty, yours or has one opposing checker, a hit goes to the bar; your own tray bears off).
- **Dice:** real 3D dice (`dice3d.ts`, the Carved Walnut die style), not the Blender sprites (those
  are pictures for the Skia board). They follow the throw rules of
  [the dice throw spike](dice-throw-spike.md) by playing the game's own plan: the engine's RNG rolls
  first (`rollDice`), `planThrow` makes the path (walls, bounces, the hop over the raised bar),
  `spinPlan` the tumble that lands on the value at the theme's tilt, `settlePlan` the glide into the
  dice slots. `diceMath.ts` carries a plan pose into the scene, and the 2D "in the air" scale becomes
  real height. The tumble runs over the flight alone, so a die lands flat on its value and lies still
  for `REST_HOLD_MS` before the glide, which only turns it in the flat. A die sits on its lowest
  corner at every turn (`lowestReach`), so no corner goes into the wood. A swipe that does not start on a checker throws (`swipeToThrow`), a tap throws from
  your wall (`tapThrow`), **Roll** throws like the game's button (`buttonThrow`). Knocks play the
  theme's sound (`hitCues`), Reduce Motion shows the dice at rest, and the result is read out.
- **Dice in play** (`restDice.ts`, `Board3D.setDice`): the 2D dice row's rules. A played die fades
  to `USED_OPACITY` and casts no shadow; a die no legal turn can play (#579) fades to
  `LOST_OPACITY` and gets a slash on its top face, from bottom-left to top-right as seen from
  above, like `DieSlash`. A double lands as two dice of the plain size, then splits into four in a
  2 x 2 grid: the copies slide out from under the rolled dice after `DOUBLE_BEAT_MS`, or at once
  when a die is played (`useGame3D` `split`). No last-move marker (owner, 2026-12-01).
  The game's `diceView` lists the dice highest first, while each 3D die shows its own roll value,
  so a die takes the view of its value (`viewsByDie`). Without that a 5-6 faded the 5 after a 6
  was played (owner's phone, 2026-12-01).
- **Views:** Top (orthographic, the game board's frame), Tilted, Seated, and **Free**: two fingers
  on the board turn and tilt it, a pinch brings it nearer (`orbit.ts`; it starts from the view that
  shows, and any two-finger touch switches to it). One finger still moves checkers and throws. **Full view** hides the
  header and the controls, so the board fills the screen as in a game (Roll and Exit under it).
- **Light:** the dial is the board seen from above, with the sun as a dot: drag it round to turn the
  sun, toward the middle to raise it. **Move sun** sends it round the board; **Stop sun** stops it
  where it is.
- **Web:** `Board3DScreen.web.tsx` says it is phones only, so three.js stays out of the web build.

## How it is built

| Part                         | File                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| Model export (Blender)       | `packages/themes/tools/carved-walnut/export_3d.py` (after `bake_maps.py --only portrait-rotated`, `field_wear.mjs`, the `introEnd` screenshot) |
| Model decode, rest heights   | `apps/mobile/src/features/board3d/model.ts`                                           |
| Scene, light, drag, cameras  | `apps/mobile/src/features/board3d/board3d.ts` (`Board3D`)                            |
| View and touch               | `apps/mobile/src/features/board3d/Board3DView.tsx`                                   |
| Screen and route             | `Board3DScreen.tsx`, `apps/mobile/src/app/dev/board3d.tsx`                           |
| Tests (pure parts)           | `board3dParts.test.ts`                                                               |

expo-gl notes:

- three uploads a texture's image through browser APIs that React Native lacks. The color map is an
  Expo asset handed to three as a "data texture", so three passes it to `texImage2D` as it is, and
  expo-gl reads the file.
- expo-gl logs every `pixelStorei` setting it does not know, and three sets several; `Board3D` keeps
  only the two expo-gl has.
- `GLView` is not a React Native view, so a Unistyles style does nothing on it (it got no size and
  never made a context). It takes a plain style object.
- expo-gl keeps the drawing buffer of the size it was made at. A new size (Full view) or quality
  gets a new surface (the `GLView` key), and a surface replaced while its texture loads does not
  build its scene (the screen lays out twice at start).
- A pan activates only after the finger moves, so the pick-up reads where the touch began
  (`e.x - e.translationX`), not where the finger is at activation.
- It draws only while something moves (a drag, a checker easing in, the camera, the moving sun). A
  still board costs no GPU time.
- **The iOS simulator draws on the CPU.** At full quality one frame takes many seconds there (the
  first, with the shader compile, about 16 s), and a sync GL call such as `getError()` stalls the JS
  thread until the queue drains. **Quality → Light** uses a 1024 px shadow map, plain materials and
  no MSAA, so the simulator stays usable. Judge looks and speed on a phone at Full.
- No `expo-device`: PostHog loads it when it is installed, and a build without its native part
  then crashes at start.

## Measuring on a phone

The owner plans to move the game onto this board (2026-12-02), so it is measured on a phone
first. **Show speed** (under the sun buttons) puts a readout over the board (`frameStats.ts`,
`SpeedReadout.tsx`); a tap on it starts the numbers again.

| Line                    | What it says                                                                  | Good on a phone          |
| ----------------------- | ----------------------------------------------------------------------------- | ------------------------ |
| fps · gap               | The time between frames drawn in a row, while something moves (median, p95, worst) | 60 fps, p95 under 20 ms |
| Dropped frames          | Gaps over 25 ms                                                               | Under 5%                 |
| JS · first frame        | The JS time of one frame; the first frame compiles the shaders               | Median under 4 ms        |
| GL queue                | How long a sync GL call waits for the GL thread (probed twice a second)      | Near 0 ms, never growing |
| draws · triangles · shaders | What one frame draws                                                      | For the record           |

expo-gl draws on its own GL thread, so the JS side can run at 60 fps while the GPU falls behind
(the simulator falls minutes behind). Only the GL queue shows that: if it grows while the sun moves,
the phone cannot keep up.

How to measure:

1. A dev bundle runs React and three.js in dev mode, which is slower than the store app. Measure on a
   production bundle in the dev build: `EXPO_PUBLIC_BOARD3D=1 npx expo start --no-dev --minify` in
   `apps/mobile`, open the dev build, then `tavlaki://dev/board3d` (the route allows itself in a
   production bundle only with that variable).
2. Full quality, Top view. Tap **Show speed**, then tap the readout to start clean.
3. Run each case for about 20 seconds, note the lines, tap the readout before the next case:
   - **Sun:** Move sun on, nothing else (the most work: every frame redraws the shadow map).
   - **Play:** roll and play a few turns (throws, flights, marks).
   - **Free view:** two fingers turning the board.
4. **Heat and battery:** Move sun on for 10 minutes with the screen on; note the battery before and
   after and whether the phone gets warm.
5. Scope (owner, 2026-12-02): only **Top** view at **Full** quality is measured, the way the game
   would use it. Tilted, Seated, Free and Light stay as try-out tools. There is no older iPhone to
   test on, so the numbers are from the iPhone 18 Pro only; an older phone stays a risk to check
   with testers later.

Results (fill in):

| Phone | Case | fps | gap p95 | dropped | JS median / p95 | GL queue worst | first frame | Notes |
| ----- | ---- | --- | ------- | ------- | --------------- | -------------- | ----------- | ----- |
| iPhone 18 Pro | Play + Move sun, Top, Full (2026-12-02) | 60 | 16.8 ms | 0% | 6.0 / 10.8 ms | 1.1 ms | 77 ms | 2,182 frames; worst gap 46.9 ms (one hitch); 114 draws, 131,206 triangles, 6 shaders |

What it says so far: the GPU keeps up with room to spare (the queue stays near 0). The cost is on
the JS thread: 6 ms of a 16.7 ms frame, and 10.8 ms at p95. In the game the same thread also runs
React and the game store, so that is the part to cut before the move: fewer draw calls (one
instanced mesh for the checkers, merged board parts; the shadow pass draws them all again) and less
work per frame while only the sun moves. The rate is capped at 60 fps: React Native's frame loop does
not run at the phone's 120 Hz.

## Compared with the Skia board

|                    | Skia board (today)                         | 3D engine (this try-out)                               |
| ------------------ | ------------------------------------------ | ------------------------------------------------------ |
| Shadows            | Baked in images; checker shadows painted   | Cast live by one light, onto everything                |
| Views              | Straight down only                         | Any camera                                             |
| Size               | Board images about 2.2 MB per theme        | three.js about 0.7 MB of JS; one model and color map   |
| Battery            | Draws only when something changes          | Draws only while something moves                       |
| Game features      | All (hints, move list, flights, tutorial)  | None yet: a sandbox                                    |
| Web                | Yes                                        | Not in this try-out                                    |

## Open

- Not timed on a phone yet: see "Measuring on a phone".
- In Tilted and Seated, the checkers in the far row of each half show only as faint outlines
  (seen on the simulator, Light). Not found yet.
- One layout (portrait).
- Moving it into the game means the game's touch, flights, hints and screen-reader move list on top
  of `Board3D`, behind a setting. That is the real cost, and a decision for the owner after trying it.

## Bugs seen on the phone

From the owner's screen recording on the iPhone 18 Pro (2026-12-01, 28 s, Play mode, top view, roll
2-3), and the owner's note after it. All fixed the same day; the cause of each is below.

1. **A moved checker went invisible.** A drop on the point with 5 checkers made it 6, and the flat
   layout draws at most 5 and a count badge (`layoutBoard`). The 3D board drew no badge, so the
   sixth checker had no place and was hidden. Now the checkers past the fifth stand on the fifth,
   one layer each (`towerPlaces` in `stacks3d.ts`); a touch there picks the top one (`topKeyOf`),
   and a target mark sits on top of the checkers already there.
2. **Undo put the position back but not the checker.** Same cause as 1.
3. **A 2+3 move hid the checker for a moment.** Its first stop was that same point with 5.
   Same cause as 1.
4. **Flights went through things.** A checker flew too low and slid under the stacks and under
   the frame between the halves. Now it flies in an arc (`arcPeak`, `arcHop`): higher for a long
   move, over the frame when it changes halves, at full height over most of the trip.
5. **The select ring was dark, not gold.** three draws solid things before see-through ones, so
   the solid gold ring went under its see-through dark halo. Every mark layer is see-through now,
   so they draw in their order.
6. **No tap at each stop.** A move of several steps by one checker made one landing sound, so 3
   steps did not sound "tap, tap, tap". Now each stop plays its own take and the landing ends it
   (`moveFeels` in `moveFeel.ts`). The stops are 230 ms apart and a take lasts 0.19 s, so no take
   cuts the one before.
7. **No take-back once both dice were played.** Play mode took no touches while the turn waited
   for Confirm, so the moved checker could not go back by tap-tap or drag; the game allows it then
   (#626). Now it does (`takeBack3d.test.tsx`).
8. **Sounds dropped now and then** (owner, after the fixes above). The phone's sound player
   (`@tavli/audio-expo`, used by the game too) rewound a take with `seekTo(0)` and called `play()`
   at once. The rewind is async, so a take that had played before could start at its end and stop
   at once. It now plays once the rewind lands, and a take that never played starts at once. Not
   heard on the phone yet.
