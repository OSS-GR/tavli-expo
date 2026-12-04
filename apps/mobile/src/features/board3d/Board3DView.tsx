/**
 * The 3D board view (a try-out): an expo-gl surface that `Board3D` draws on.
 * A pan and a tap race, like on the game board (#174):
 *
 * - A pan that starts on a checker the screen lets move (`BoardTouch`)
 *   picks it up and moves it: the sandbox's rule or the game's. A pan that
 *   starts anywhere else is a swipe: it throws the dice the game's way
 *   (`swipeToThrow`: in from the wall nearest the touch, as fast as the
 *   finger), when the screen allows a throw.
 * - A tap goes to the screen first (select a checker, pick a target); if it
 *   does nothing there, it throws from the player's wall (`tapThrow`).
 *
 * The values come first (the screen rolls them); the throw lands on them.
 */
import type { BoardState } from '@tavli/engine';
import { getTheme, type ThemeManifest } from '@tavli/themes';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PixelRatio, View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import { useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { layoutBoard, toneOf, type BoardView } from '@/features/board/boardModel';
import type { BoardIntro } from '@/features/board/boardRenderer';
import { BOARD_GESTURES, keepPeak, type SwipeEnd } from '@/features/board/interaction';
import { swipeToThrow, tapThrow, type ThrowStart } from '@/features/dice-throw/throwPath';
import { createGameFeedback, loadThemeSounds } from '@/features/feedback/feedback';
import type { DieView } from '@/features/game/gameStore';

import {
  Board3D,
  type Board3DStats,
  type BoardMarks3D,
  type CameraMode,
  type GlContext,
  type WoodFinish,
} from './board3d';
import { board3DGeometry } from './geometry3d';
import type { TopFrame } from './screenMap';
import type { Chain } from './flights3d';
import { colorTexture, KEEPS_CONTEXT } from './colorTexture';
import { introPictures } from './introPictures';
import { KOMBOLOI_AMBER, type IntroPictures } from './introScene3d';
import { board3DFor, FALLBACK_3D_THEME, theme3D, type ModelShape } from './themes3d';
import { dragOrbit, pinchOrbit } from './orbit';

export interface Board3DViewProps {
  /**
   * The board theme: its 3D model (`themes3d.ts`, Carved Walnut's for a theme
   * with none yet), dice, highlights and sounds. Default: Carved Walnut.
   */
  theme?: ThemeManifest;
  board: BoardState;
  view: BoardView;
  camera: CameraMode;
  /** Where the sun is: azimuth in the table plane, elevation above it (radians). */
  sun: { azimuth: number; elevation: number };
  /** The sun turns around the board while playing. */
  sunPlaying: boolean;
  /** Where the sun has got to, about 10 times a second while it plays. */
  onSunMoved?: (sun: { azimuth: number; elevation: number }) => void;
  /**
   * A dice throw: a new `key` throws again. `start` is the swipe or tap
   * that asked for it, `null` the Roll button. `null` clears the dice.
   */
  roll: {
    key: number;
    values: readonly [number, number];
    start: ThrowStart | null;
    /** The dice show at rest, with no throw (dice that no throw gave). */
    still?: boolean;
  } | null;
  /**
   * The throw plays its own `diceRoll` sound (default). The game plays it
   * from its store events instead (parity R9); the knocks stay here.
   */
  rollSound?: boolean;
  /** A swipe or a tap on the board asks for a throw (the screen rolls the values). */
  onThrowAsked: (start: ThrowStart) => void;
  /**
   * With this, a swipe is reported in view points instead (where it began,
   * how far and how fast it went), and the screen decides what it does: the
   * game board's `onBoardSwipe` (`InteractiveBoard3D`).
   */
  onSwipe?: (swipe: SwipeEnd) => void;
  /**
   * The top view frames the model's board on this rect (view points): the
   * game screen's board geometry (`screenMap.ts`). Without it the board fits
   * the view with a small margin.
   */
  frame?: TopFrame | null;
  /** The game's flights as chains (`flights3d.ts`): their checkers fly on the screen's timing. */
  flights?: readonly Chain[];
  /** Which of the theme's models to draw (the tall one by default). A new shape builds a new scene. */
  shape?: ModelShape;
  /** Two fingers moved the view: it is the free view now. */
  onFreeView?: () => void;
  /** How the thrown dice look as the turn goes on (Play mode): played, lost, a double's four. */
  dice?: { views: readonly DieView[]; split: boolean; key?: string };
  /**
   * The dice stopped moving (the throw, the glide to rest, a double's split),
   * with the `dice.key` they were last given.
   */
  onDiceStill?: (key: string | undefined) => void;
  /**
   * The speed readout: when set, the view reports the frame numbers twice a
   * second and probes the GL queue (`frameStats.ts`). A new `statsKey`
   * starts the numbers again.
   */
  onStats?: ((stats: Board3DStats) => void) | undefined;
  statsKey?: number;
  /** The dice of throw `key` are still. */
  onRolled?: (key: number) => void;
  /**
   * A cheaper scene (1024 px shadow map, plain materials, no MSAA). The iOS
   * simulator draws GL on the CPU, many seconds a frame at full quality.
   */
  lowPower: boolean;
  /** The wood's sheen. */
  finish?: WoodFinish;
  /** What a touch does: the sandbox's rules or a real game's (`BoardTouch`). */
  touch: BoardTouch;
  /** The move highlights: the picked checker and where it may go. */
  marks?: BoardMarks3D;
  /**
   * `false`: the screen is not on top (parity R3). The board stops drawing
   * and gives back its GL context, so only one is live; it builds its scene
   * again when it comes back.
   */
  active?: boolean;
  /** The game-start intro, while set (`BoardRendererProps.intro`). */
  intro?: BoardIntro | null;
  /**
   * The scene could not start or a frame threw (parity R4). The view stops
   * drawing; the caller shows the Skia board and reports it.
   */
  onFailed?: (error: unknown) => void;
  /**
   * Two fingers may turn and zoom the view (the try-out screen). Off on a
   * board in play: its touches and the screen's marks assume the top view.
   */
  freeView?: boolean;
  /** The board's words for screen readers: the view (its `testID`) is one image (parity X1). */
  accessibilityLabel?: string;
  /** The view's own layout (its `testID` view), for a caller that measures with it. */
  onViewLayout?: (e: LayoutChangeEvent) => void;
  testID?: string;
}

/** A place on the board, in board points (the game board's geometry, `board3DGeometry`). */
export interface BoardPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * What touches on the board do, in board points, so the game can use the
 * game board's own hit tests (`resolveTap`, `resolveDrop`). The screen
 * decides: the sandbox or the game rules.
 */
export interface BoardTouch {
  /** A drag starts at `at`: the key of the checker it picks up, or `null` (then it may throw). */
  pick(at: BoardPoint): string | null;
  /** The picked-up checker was let go at `at` (`null`: off the board). True if it moved. */
  drop(at: BoardPoint | null): boolean;
  /** A drag the system took away: the picked-up checker goes back. */
  cancel(): void;
  /** A tap at `at` (`null`: off the board). True if the tap did something (then it does not throw). */
  tap(at: BoardPoint | null): boolean;
  /** May a swipe or a tap throw the dice now? */
  canThrow(): boolean;
}

const FALLBACK_THEME = getTheme(FALLBACK_3D_THEME);

export function Board3DView({
  theme = FALLBACK_THEME,
  board,
  view,
  camera,
  sun,
  sunPlaying,
  onSunMoved,
  roll,
  onThrowAsked,
  onSwipe,
  frame,
  onRolled,
  onDiceStill,
  dice,
  onStats,
  statsKey,
  onFreeView,
  lowPower,
  finish = 'matte',
  touch,
  marks,
  active = true,
  intro = null,
  rollSound = true,
  onFailed,
  onViewLayout,
  shape = 'tall',
  flights,
  freeView: twoFingers3D = true,
  accessibilityLabel,
  testID,
}: Board3DViewProps) {
  const { model, colorMap } = board3DFor(theme.id, shape) ?? theme3D(theme.id);
  const geo = board3DGeometry(model);
  const picture = useMemo(() => layoutBoard(geo, board, view), [geo, board, view]);

  const engine = useRef<Board3D | null>(null);
  const viewSize = useRef({ width: 1, height: 1 });
  const latest = useRef({ board, view, picture, touch });
  /** A checker is under the finger. */
  const drag = useRef(false);
  /** A pan that did not start on a checker: a swipe to throw, from this board point. */
  const swipe = useRef<{ x: number; y: number } | null>(null);
  /** Where that swipe began, in view points (for `onSwipe`). */
  const swipeAt = useRef<{ x: number; y: number } | null>(null);
  const latestFrame = useRef(frame ?? null);
  useEffect(() => {
    latestFrame.current = frame ?? null;
    engine.current?.setFrame(frame ?? null);
  }, [frame]);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    engine.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion]);
  const feedback = useMemo(() => createGameFeedback({ theme }), [theme]);
  useEffect(() => {
    loadThemeSounds(theme);
  }, [theme]);
  useEffect(() => {
    engine.current?.setFinish(finish);
  }, [finish]);
  const latestRoll = useRef(roll);
  useEffect(() => {
    latestRoll.current = roll;
  }, [roll]);

  useEffect(() => {
    latest.current = { board, view, picture, touch };
  }, [board, view, picture, touch]);
  // Only a new picture moves the checkers: a new `touch` (each render of
  // the board) must not send a held checker home.
  useEffect(() => {
    engine.current?.setPicture(picture);
  }, [picture]);
  // After the picture: the checkers that land fly on the screen's timing.
  useEffect(() => {
    if (flights) engine.current?.fly(flights);
  }, [flights, picture]);
  // Around the board the GL view shows the app theme's background, so a
  // light theme gets a light screen (the view reaches to the window edges).
  const background = useUnistyles().theme.colors.background;
  const latestBackground = useRef(background);
  useEffect(() => {
    latestBackground.current = background;
    engine.current?.setBackground(background);
  }, [background]);
  const latestMarks = useRef(marks);
  useEffect(() => {
    latestMarks.current = marks;
    engine.current?.setMarks(marks ?? null);
  }, [marks]);
  useEffect(() => {
    engine.current?.setCamera(camera);
  }, [camera]);
  useEffect(() => {
    engine.current?.setSunMoving(sunPlaying);
  }, [sunPlaying]);
  useEffect(() => {
    if (!sunPlaying) engine.current?.setSun(sun.azimuth, sun.elevation);
  }, [sun.azimuth, sun.elevation, sunPlaying]);
  useEffect(() => {
    if (!sunPlaying || !onSunMoved) return;
    const id = setInterval(() => {
      const now = engine.current?.getSun();
      if (now) onSunMoved(now);
    }, 100);
    return () => clearInterval(id);
  }, [sunPlaying, onSunMoved]);
  const throwNow = (b: Board3D, r: NonNullable<typeof roll>) => {
    const still = reduceMotion || r.still === true;
    const { cues, durationMs } = b.rollDice(r.values, r.start, still);
    if (!still && rollSound) feedback.event('diceRoll');
    const timers = cues.map((ms) => setTimeout(() => feedback.event('diceLand'), ms));
    timers.push(setTimeout(() => onRolled?.(r.key), durationMs));
    return () => timers.forEach(clearTimeout);
  };
  useEffect(() => {
    const b = engine.current;
    if (!b) return;
    if (!roll) {
      b.clearDice();
      return;
    }
    return throwNow(b, roll);
    // One throw per roll key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roll?.key, roll === null]);
  // After the throw effect: a new throw shows its dice fresh first.
  const latestDice = useRef(dice);
  // The key of the dice the engine was last given: a still report names it.
  const appliedDiceKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    latestDice.current = dice;
    appliedDiceKey.current = dice?.key;
    if (dice) engine.current?.setDice(dice.views, dice.split);
  }, [dice, roll?.key]);
  const latestDiceStill = useRef(onDiceStill);
  useEffect(() => {
    latestDiceStill.current = onDiceStill;
  }, [onDiceStill]);

  // The intro plays once, on the engine there is when it is asked for (or
  // the first one built after). Taking it away ends it on the top view, and
  // a later ask plays it again (the dev replay in the game menu).
  const latestIntro = useRef(intro);
  const introStarted = useRef(false);
  const startIntro = (b: Board3D, pictures: IntroPictures | null, from = 0) => {
    introStarted.current = true;
    const played = b.playIntro(() => latestIntro.current?.onDone(true), pictures, from);
    b.holdIntro(latestIntro.current?.held ?? false);
    if (played) latestIntro.current?.onStart?.();
    else latestIntro.current?.onDone(false);
  };
  const introAsked = intro !== null;
  useEffect(() => {
    latestIntro.current = intro;
  }, [intro]);
  // The game menu holds the intro where it is; closing it lets it go on.
  const introHeld = intro?.held ?? false;
  useEffect(() => {
    engine.current?.holdIntro(introHeld);
  }, [introHeld]);
  useEffect(() => {
    const b = engine.current;
    if (!b) return;
    if (introAsked && !introStarted.current) {
      introStarted.current = true;
      void introPictures(theme.id, shape).then((pictures) => {
        if (engine.current === b && latestIntro.current) startIntro(b, pictures);
        else introStarted.current = false;
      });
    } else if (!introAsked) {
      if (b.introPlaying) b.skipIntro();
      introStarted.current = false;
    }
  }, [introAsked, shape, theme.id]);

  const statsOn = useRef(false);
  useEffect(() => {
    statsOn.current = onStats !== undefined;
    engine.current?.resetStats(statsOn.current);
    if (!onStats) return;
    const id = setInterval(() => {
      const now = engine.current?.readStats();
      if (now) onStats(now);
    }, STATS_EVERY_MS);
    return () => clearInterval(id);
  }, [onStats, statsKey]);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  // expo-gl on iOS resizes its buffers when the view's size changes, so the
  // context stays (R2: turning the phone, the Duo fold, the chat panel). On
  // Android a new size still gets a new surface, as does a new quality.
  const [surface, setSurface] = useState('');
  /** The surface that is on screen; a replaced one must not build its scene. */
  const surfaceKey = `${theme.id}-${shape}-${lowPower ? 'light' : 'full'}-${KEEPS_CONTEXT ? (surface === '' ? '' : 'sized') : surface}${active ? '' : '-off'}`;
  // Off screen: no scene and no context (R3).
  useEffect(() => {
    if (active) return;
    engine.current?.dispose();
    engine.current = null;
  }, [active]);
  const currentSurface = useRef('');
  useEffect(() => {
    currentSurface.current = surfaceKey;
  }, [surfaceKey]);
  const failedRef = useRef(onFailed);
  useEffect(() => {
    failedRef.current = onFailed;
  }, [onFailed]);
  const fail = (e: unknown) => {
    engine.current?.dispose();
    engine.current = null;
    if (failedRef.current) failedRef.current(e);
    else console.error('[board3d] failed', e);
  };
  // In the background a GL draw is not allowed (iOS): the loop waits (R4).
  const awake = useRef(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      awake.current = state === 'active';
      // Back in front: draw the board once, whatever happened meanwhile.
      if (awake.current) engine.current?.redraw();
    });
    return () => sub.remove();
  }, []);
  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    // The surface this GL view was made for. On the web the context comes
    // while the view mounts, before the effect that updates
    // `currentSurface` runs, so read the key of this render, not the ref.
    const mine = surfaceKey;
    start(gl, mine).catch(fail);
  };
  const start = async (gl: ExpoWebGLRenderingContext, mine: string) => {
    const texture = await colorTexture(colorMap, model);
    // The intro's kafeneio loads before the first frame, so the board never
    // shows before the box drops.
    // A new board while the intro plays (the phone turned, a new shape) goes
    // on with it from where the old one was.
    const introNeeded =
      latestIntro.current !== null &&
      (!introStarted.current || engine.current?.introPlaying === true);
    const pictures = introNeeded ? await introPictures(theme.id, shape) : null;
    // The view changed size while the texture loaded: this surface is gone.
    if (!alive.current || mine !== currentSurface.current) return;
    const b = new Board3D(
      gl as unknown as GlContext,
      model,
      geo,
      texture,
      latestBackground.current,
      theme.dice,
      lowPower,
    );
    b.resize(
      viewSize.current.width,
      viewSize.current.height,
      KEEPS_CONTEXT ? PixelRatio.get() : undefined,
    );
    b.setFrame(latestFrame.current);
    b.warmUp();
    b.setPicture(latest.current.picture);
    b.setHighlightStyle(theme.highlights);
    b.setPinRingColor(theme.checkers.badge.fill);
    // The komboloi's beads take the board's color (a token reference keeps amber).
    const field = theme.palette['board.field'];
    b.setIntroBeadColor(field?.startsWith('#') ? field : KOMBOLOI_AMBER);
    b.setCheckerColors(theme.checkers[toneOf('white')].fill, theme.checkers[toneOf('black')].fill);
    b.setMarks(latestMarks.current ?? null);
    b.setCamera(camera, true);
    b.setSun(sun.azimuth, sun.elevation);
    b.setFinish(finish);
    b.setSunMoving(sunPlaying);
    b.setReduceMotion(reduceMotion);
    b.resetStats(statsOn.current);
    b.onDiceStill = () => latestDiceStill.current?.(appliedDiceKey.current);
    // A throw asked for before the scene was ready shows at rest.
    if (latestRoll.current) throwNow(b, { ...latestRoll.current, start: null, still: true });
    if (latestDice.current) b.setDice(latestDice.current.views, latestDice.current.split);
    const resumeAt = latestIntro.current ? (engine.current?.introAt ?? null) : null;
    if (latestIntro.current && !introStarted.current) startIntro(b, pictures);
    else if (resumeAt !== null) startIntro(b, pictures, resumeAt);
    engine.current?.dispose();
    engine.current = b;
    // A new size of the GL buffer wipes what was drawn: expo-gl on the web
    // sizes the canvas just after the view mounts, and a new board with the
    // old view's size gets no layout event. Draw again then.
    let buffer = `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`;
    const loop = (time: number) => {
      if (!alive.current || engine.current !== b) return;
      const now = `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`;
      if (now !== buffer) {
        buffer = now;
        b.redraw();
      }
      if (awake.current) {
        try {
          b.frame(time);
        } catch (e) {
          fail(e);
          return;
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    onViewLayout?.(e);
    const { width, height } = e.nativeEvent.layout;
    viewSize.current = { width, height };
    engine.current?.resize(width, height, KEEPS_CONTEXT ? PixelRatio.get() : undefined);
    setSurface(`${Math.round(width)}x${Math.round(height)}`);
  };

  const down = (x: number, y: number) => {
    const b = engine.current;
    if (!b) return;
    const p = b.pointAt(x, y, b.touchHeight());
    const t = latest.current.touch;
    const key = p ? t.pick(p) : null;
    if (!key || !b.pickUp(key)) {
      if (key) t.cancel();
      // Not on a checker that may move: a swipe to throw the dice.
      if (t.canThrow()) {
        swipe.current = p;
        swipeAt.current = { x, y };
      }
      return;
    }
    drag.current = true;
    if (p) b.dragTo(p);
  };
  const move = (x: number, y: number) => {
    const b = engine.current;
    if (!b || !drag.current) return;
    const p = b.pointAt(x, y, b.touchHeight());
    if (p) b.dragTo(p);
  };
  const up = (x: number, y: number, dx: number, dy: number, vx: number, vy: number) => {
    const b = engine.current;
    const d = drag.current;
    drag.current = false;
    const from = swipe.current;
    const fromAt = swipeAt.current;
    swipe.current = null;
    swipeAt.current = null;
    if (from && fromAt && onSwipe) {
      onSwipe({ x: fromAt.x, y: fromAt.y, dx, dy, vx, vy });
      return;
    }
    if (b && from) {
      // The swipe in board points: where it ended, and the finger speed
      // scaled by the board points per screen point along the swipe.
      const to = b.pointAt(x, y, b.touchHeight());
      if (!to) return;
      const moved = { x: to.x - from.x, y: to.y - from.y };
      const onScreen = Math.hypot(dx, dy);
      const k = onScreen > 0 ? Math.hypot(moved.x, moved.y) / onScreen : 1;
      const len = Math.hypot(moved.x, moved.y) || 1;
      const speed = Math.hypot(vx, vy) * k;
      const { box, dieSize, bar } = b.throwBox();
      onThrowAsked(
        swipeToThrow(
          from,
          moved,
          { x: (moved.x / len) * speed, y: (moved.y / len) * speed },
          box,
          dieSize,
          bar,
        ),
      );
      return;
    }
    if (!b || !d) return;
    const p = b.pointAt(x, y, b.touchHeight());
    b.drop();
    const { picture: pic, touch: t } = latest.current;
    if (!t.drop(p)) b.setPicture(pic); // back to where it was
  };

  /** A touch the system took away (a call, the notification shade) throws nothing. */
  const cancel = () => {
    swipe.current = null;
    swipeAt.current = null;
    if (drag.current) {
      drag.current = false;
      engine.current?.drop();
      engine.current?.setPicture(latest.current.picture);
      latest.current.touch.cancel();
    }
  };
  const tapped = (x: number, y: number) => {
    const b = engine.current;
    if (!b) return;
    const p = b.pointAt(x, y, b.touchHeight());
    const t = latest.current.touch;
    if (t.tap(p) || !t.canThrow()) return;
    const { box, dieSize } = b.throwBox();
    onThrowAsked(tapThrow(p ?? undefined, box, dieSize));
  };

  /** Two fingers take the view: from what shows now, into the free view. */
  const freeView = () => {
    const b = engine.current;
    if (!b || !twoFingers3D) return;
    // A one-finger drag that a second finger interrupts puts its checker back.
    cancel();
    b.setCamera('free');
    onFreeView?.();
  };
  const turnView = (dx: number, dy: number) => {
    const b = engine.current;
    if (b) b.setOrbit(dragOrbit(b.getOrbit(), dx, dy));
  };
  const zoomView = (scale: number) => {
    const b = engine.current;
    if (b) b.setOrbit(pinchOrbit(b.getOrbit(), scale));
  };

  // Two fingers: drag to turn and tilt the board, pinch to bring it nearer.
  const orbitPan = usePanGesture({
    enabled: twoFingers3D,
    minPointers: 2,
    maxPointers: 2,
    testID: testID ? `${testID}-orbit` : 'board3d-orbit',
    onActivate: () => {
      'worklet';
      scheduleOnRN(freeView);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(turnView, e.changeX, e.changeY);
    },
  });
  const pinch = usePinchGesture({
    enabled: twoFingers3D,
    testID: testID ? `${testID}-pinch` : 'board3d-pinch',
    onActivate: () => {
      'worklet';
      scheduleOnRN(freeView);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(zoomView, e.scaleChange);
    },
  });
  const twoFingers = useSimultaneousGestures(orbitPan, pinch);

  // A swipe throws at its fastest moment, not the speed as the finger
  // lifts: a flick often slows just before (#625, parity T6).
  const peakVX = useSharedValue(0);
  const peakVY = useSharedValue(0);
  // No spread in the config: the Worklets Babel plugin does not allow one (#174).
  const pan = usePanGesture({
    minDistance: BOARD_GESTURES.pan.minDistance,
    maxPointers: 1,
    testID: testID ? `${testID}-pan` : 'board3d-pan',
    onActivate: (e) => {
      'worklet';
      // A pan activates after the finger moved: pick up where the touch began.
      peakVX.set(0);
      peakVY.set(0);
      keepPeak(peakVX, peakVY, e);
      scheduleOnRN(down, e.x - e.translationX, e.y - e.translationY);
      scheduleOnRN(move, e.x, e.y);
    },
    onUpdate: (e) => {
      'worklet';
      keepPeak(peakVX, peakVY, e);
      scheduleOnRN(move, e.x, e.y);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) scheduleOnRN(cancel);
      else {
        keepPeak(peakVX, peakVY, e);
        scheduleOnRN(up, e.x, e.y, e.translationX, e.translationY, peakVX.get(), peakVY.get());
      }
    },
  });

  const tap = useTapGesture({
    maxDistance: BOARD_GESTURES.tap.maxDistance,
    maxDuration: BOARD_GESTURES.tap.maxDuration,
    testID: testID ? `${testID}-tap` : 'board3d-tap',
    onDeactivate: (e) => {
      'worklet';
      if (!e.canceled) scheduleOnRN(tapped, e.x, e.y);
    },
  });

  // Race: the first gesture to activate cancels the other.
  const gesture = useCompetingGestures(twoFingers, pan, tap);

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.fill}
        onLayout={onLayout}
        collapsable={false}
        testID={testID}
        {...(accessibilityLabel
          ? { accessible: true, accessibilityLabel, accessibilityRole: 'image' as const }
          : {})}>
        {surface === '' || !active ? null : (
          <GLView
            // A new theme or quality (and on Android a new size) needs a new GL context and scene.
            key={surfaceKey}
            style={frame?.mirrored ? GL_MIRRORED : GL_FILL}
            onContextCreate={onContextCreate}
            {...(testID ? { testID: `${testID}-canvas` } : {})}
            msaaSamples={lowPower ? 0 : 4}
          />
        )}
      </View>
    </GestureDetector>
  );
}

// GLView is not a React Native view: a Unistyles style does nothing on it,
// so it gets a plain style object (see CLAUDE.md, #708).
const GL_FILL = { flex: 1 } as const;
/** The home on the left: the picture flipped left to right (the engine frames and picks for it). */
const GL_MIRRORED = { flex: 1, transform: [{ scaleX: -1 }] } as const;
/** How often the speed readout updates, ms. */
const STATS_EVERY_MS = 500;

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
