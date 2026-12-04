# Board opening intro: scene plan

A prototype intro for the start of a game on Carved Walnut. The scene is
built and rendered by `packages/themes/tools/carved-walnut/intro_scene.py`
(Blender), and its last frame by `apps/mobile/tools/screenshots/introEnd.shot.tsx`.
The video is put together with ffmpeg (see "Build" below).

## The idea

You sit down at a kafeneio table. Someone drops the tavli box in front of
you, it lands with a knock, the lid swings open, and you lean over the board.
The view ends exactly on the game screen's board, and the checkers for the
game you start are put out.

## Budget

- At most about 4.5 s from the first frame to the first roll. A player sees
  it at the start of each match (never on a rematch), so it must stay short.
- One phone shape first (portrait, 540 × 960). Other shapes later.

## Shots (30 fps)

| Beat          | Frames | What happens                                                                                                         | Camera                                                |
| ------------- | ------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 1. The table  | 0–4    | The empty marble table in a kafeneio, a Greek coffee, a komboloi and loukoumi on the far side.                       | Seated: about 50 cm up and back from the table edge.  |
| 2. The drop   | 4–16   | The closed box falls in from above the frame, a little turned, with motion blur. It lands flat with a knock (sound). | Seated, still.                                        |
| 3. The settle | 16–30  | A small bounce and a rock that dies out. The coffee shivers in its cup.                                              | Seated, a slow lean in starts.                        |
| 4. The lid    | 30–62  | The lid lifts slowly, faster over the top, lands flat with a small bounce and a click (sound).                       | Leaning in.                                           |
| 5. The rise   | 52–92  | Over the board.                                                                                                      | Rises and tilts to straight down; the blur fades out. |
| 6. The pieces | 97–107 | The checkers for the game fade in (in the app: they are placed by the game).                                         | Above, still: the game screen's board, to the pixel.  |

## Light

- One warm hanging lamp, large and soft, a little to the top left (the
  game's light comes from the top left). It makes a pool of light on the
  table that falls off toward the edges of the frame, with no hard edge.
- A cool window light from the far side catches the box's edges and the brass.
- A soft fill from the chair, so the near side of the box is not black.
- A warm, dim room: shadows stay brown, never black.

## What looked wrong, and the fix

Round 1 (owner review, 2026-12-01):

- A dark band behind the table: the camera's far clip (1000 units) cut the
  table off. Fixed: clip at 20000.
- Hard light and a spotlight edge: fixed with soft area lights.
- The board opened with no design: fixed, the points are on the 3D fields.

Round 2:

- The box entered already big and cut off at the frame edge, with no motion
  blur. Fixed: the motion is keyed (Cycles blurs only between keys), and the
  box drops in from above the frame.
- The light was flat. A narrow lamp first blew the board out and left the
  far table dark (a dark band again); fixed with a wide, softer lamp aimed a
  little past the board.
- The table was empty: a Greek coffee and a glass of water now stand on the
  far side. The glass was a dark block until its top was opened.
- A keying bug moved the last frame: each frame must be set before it is keyed.

Round 3:

- The near half (with the trays) as the lid hid the step, but a lid that
  opens toward the chair stands in front of the camera and fills the frame.
  Back to the far half: a player opens the box away from themselves.
- The camera now starts to rise while the lid opens, to look over it.

Round 4:

- A drop from high up comes close to the eye and fills the frame: lower drop.
- The open lid was cut off at the sides: the chair moved back a little.
- Found on the way: the board's lower half had no bevel (the rounded corners'
  short edges made the bevel clamp to nothing). Fixed in `build_board.py`
  (`use_clamp_overlap = False`); the theme images are rendered again.

Round 5 (owner review, 2026-12-01):

- The step on the closed box: the tray strip is now its own piece (cut in the
  middle of the rail under the near field). The closed box is two halves of
  about the same length; once the lid is open, the trays slide in from the
  chair and join the board's bottom edge (frames 60–78, a click when they join).
- A double edge at the end: the fade put a second, whole board over the 3D
  one, and the camera framed the table, not the board's top (12 pt higher),
  so the 3D board was about 8 px larger. Now the camera frames the board's
  top, and only the checkers fade in.

Round 6 (owner review, 2026-12-01: "I hate the table color", "the coffee and
water are not making a nice enough scene", "the board looks too thin"):

- The box is a real tavli box: each half 36 pt tall (about 3 cm) with fields
  25 pt deep. The game board images use it too (owner, 2026-12-01):
  `build_board.py` sets the depths, and the intro reads them from there.
- A white marble kafeneio table on an iron stand, with wandering grey veins.
- A room: a lime-washed wall with a blue-framed window, three warm wall lamps
  that light their patch of wall, an old photo and a clock, a tiled floor,
  the other player's chair across the table and a second table with chairs.
  A strong depth of field keeps it soft; the focus stays on the box.
- Props: the Greek coffee, a komboloi of amber beads, a plate of loukoumi.
  The glass of water went: it mirrored the window and read as a metal shaker.
- The seated view looks ahead (32 mm lens), so the room shows past the table.
  On the way up, a dolly zoom: the camera backs away as the lens grows to
  about 116 mm, so the board's framing holds while the view turns flat, and
  the deep fields line up with the game board's checkers.

Open:

- The 3D board and the game board differ a little in light, so the cut from
  the intro to the game screen needs a short cross-fade in the app.

## Live in the app (3D board)

On the 3D board the intro is not a video: the engine plays it with the game's
own box (`apps/mobile/src/features/board3d/intro3d.ts` for the timeline and
the camera, `introScene3d.ts` for the kafeneio, `Board3D.playIntro`). The
timeline and the camera path are this plan's, at the same frames.

- The box: the model's far half is the lid, turned about the bar's middle.
  The model's undersides (`outside` parts, from `export_3d.py`) carry the
  box's inlaid outside while the intro plays: the theme's veneer, a border
  and a compass rose of its inlay woods (Carved Walnut: walnut, ebony and
  bone; `<theme>/intro/box-outside.jpg`, picked by `introPictures`). The
  plain outside, seen while the box turns, is the veneer's mean color
  (`BoardModel.outside`). The outer
  corners of each half are rounded (`SEAM_R`).
- The tray strip is its own piece (`trayCut` in the model). While the box is
  closed it waits off to the chair's side, so the two closed halves are the
  same length; once the lid is open it slides in and joins the board
  (`INTRO_TIMES.slideFrom` to `slideTo`, frames 60–78, `TRAY_SLIDE`).
- The kafeneio: our table (the marble from above, `intro-marble.jpg`), the
  coffee, the loukoumi and the komboloi are 3D. The cup and saucer are turned
  profiles with a gold line, the coffee is dark under a brown kaimaki (a
  small texture made in code), and the komboloi has 21 barrel amber beads on
  a red cord, a priest bead, a shield and a fanned tassel (owner review,
  2026-12-03: the cup was too plain, the coffee too light, the komboloi not
  well made). The beads take the theme board's color (`board.field`,
  `Board3D.setIntroBeadColor`).
- No dice on the table while it plays: the engine hides its dice layer, and
  the opening card shows only when it ends (owner, 2026-12-03). The stack
  counts and frozen marks (`BoardMarks3D`, an overlay over the GL view) wait
  for the end too. The game
  screen's safety timer counts from the board's `onStart` (the pictures are
  in), so a slow phone never ends it early; before the start it waits
  `INTRO_3D_LOAD_MS` more. The room is one picture,
  `intro-room.jpg`, rendered from the chair with the box, our table and the
  props left out, standing far away square to the chair's view. From the
  chair it is the render to the pixel; it is out of sight before the view
  has risen far.
- The view ends far above the board with a narrow field, which draws as the
  game's flat top view, so the hand-over has no jump. The kafeneio fades out
  once the view is over the board, then the checkers come in.
- A tap skips it. Reduce motion and a rematch play none, as before.
- The screen does not turn while it plays (owner, 2026-12-03): the game
  screen says it shows (`setIntroShowing`, `features/game/introLock.ts`)
  and the game route locks its `orientation` option to the interface
  orientation it started in; it turns with the phone again at the end.
  On iOS the option alone does not hold: react-native-screens tells iOS
  only when it must turn the screen, so the lock follows it with
  expo-screen-orientation's lock (and its unlock at the end), which makes
  iOS read the allowed orientations again.
- A fold of the iPhone Duo mid-way keeps the layout and the board it
  started with (owner, 2026-12-03): the same scene on the bigger screen.
  The layout follows the window once it ends.
- If something else builds a new board (a new shape) mid-way, it goes on
  with the intro from where the old board was (`Board3D.introAt`,
  `playIntro`'s `from`), so it is never cut short.
- The landscape boards (wide and deep) play the same intro (owner,
  2026-12-03). Their bar stands upright, so the lid is the left half and
  turns about the bar (`Hinge` in `board3d.ts`). The tray strip on the right
  slides in along the board from past the screen's right edge
  (`SIDE_TRAY_SLIDE`) and stays hidden until it moves, so it never waits in
  view (owner, 2026-12-03). The chair faces the shut half and sits
  back (`SIDE_SEAT_BACK`), the lens keeps its 32 mm across the wide screen,
  and the room picture grows until it covers the screen's width. Each shape
  has its own inlaid outside (`box-outside-landscape-wide.jpg`,
  `-deep.jpg`, from `export_3d.py`).
- The classic board (Board layout → Landscape: the tall model turned a
  quarter under the top camera) plays the tall board's intro turned with it
  (owner, 2026-12-03): the kafeneio is built in the chair's frame and turned
  a quarter, the chair sits at the board's long side (`turnedIntro`,
  `chairToModel`, a little farther back: `TURNED_SEAT_BACK`), and the view
  ends on the turned top view. The tray strip comes in from past the
  screen's right edge, hidden until it moves.
- The game's own parts (the seats, the score, the move list, the buttons
  and the hint notes) wait while it plays and fade in when it ends
  (`INTRO_UI_FADE_MS`); only the menu button stays (owner, 2026-12-03).
- The game menu holds the intro on its frame (`BoardIntro.held`,
  `Board3D.holdIntro`), and closing the menu lets it go on from there, so
  opening the menu never costs the intro (owner, 2026-12-03). The screen's
  safety timer waits while it is held too.
- To look at one frame in a dev build: `__board3dIntro.at = 1500` in the
  console (ms from the start); `null` lets it run on.

## Build

```bash
cd apps/mobile && npx vitest run --config tools/screenshots/vitest.config.mts introEnd
/Applications/Blender.app/Contents/MacOS/Blender -b -P packages/themes/tools/carved-walnut/intro_scene.py -- --samples 48
```

The pictures for the live intro:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b -P packages/themes/tools/carved-walnut/intro_scene.py -- --samples 48 --room packages/themes/carved-walnut/intro
```

Then ffmpeg joins `.render/intro/f*.png`, fades `.render/intro-end.png` in,
and adds `dice-land.m4a` at the landing and `checker-place-2.m4a` when the lid
lands (`docs/design/board-opening/board-opening.mp4`).
