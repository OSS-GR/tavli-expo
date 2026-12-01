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
import type { BoardState, PlayerId } from '@tavli/engine';
import { getTheme } from '@tavli/themes';
import { Asset } from 'expo-asset';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StyleSheet } from 'react-native-unistyles';
import * as THREE from 'three';

import { countIn, layoutBoard, topCheckerKey, type BoardView } from '@/features/board/boardModel';
import { hitAreas, hitTest, type Slot } from '@/features/board/geometry';
import { BOARD_GESTURES } from '@/features/board/interaction';
import { swipeToThrow, tapThrow, type ThrowStart } from '@/features/dice-throw/throwPath';
import { createGameFeedback } from '@/features/feedback/feedback';

import {
  Board3D,
  type BoardMarks3D,
  type CameraMode,
  type GlContext,
  type WoodFinish,
} from './board3d';
import { BOARD3D_GEO } from './geometry3d';
import { loadMoveSounds } from './moveFeel';
import { CARVED_WALNUT_MODEL } from './model';
import { dragOrbit, pinchOrbit } from './orbit';

const COLOR_MAP = require('../../../assets/board3d/carved-walnut-color.jpg');
const BACKGROUND = '#2A1D14';

export interface Board3DViewProps {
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
  roll: { key: number; values: readonly [number, number]; start: ThrowStart | null } | null;
  /** A swipe or a tap on the board asks for a throw (the screen rolls the values). */
  onThrowAsked: (start: ThrowStart) => void;
  /** Two fingers moved the view: it is the free view now. */
  onFreeView?: () => void;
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
  testID?: string;
}

/** What touches on the board do. The screen decides: the sandbox or the game rules. */
export interface BoardTouch {
  /** May the top checker of `slot` (of `owner`) be picked up and dragged? */
  canPick(slot: Slot, owner: PlayerId): boolean;
  /** A checker picked up on `from` was let go over `to` (`null`: off the board). True if it moved. */
  drop(from: Slot, to: Slot | null, owner: PlayerId): boolean;
  /** A tap on `slot` (`null`: not on a point). True if the tap did something (then it does not throw). */
  tap(slot: Slot | null): boolean;
  /** May a swipe or a tap throw the dice now? */
  canThrow(): boolean;
}

/** Loads the color map as an expo-gl texture (expo-gl reads the file itself). */
async function colorTexture(): Promise<THREE.Texture> {
  const asset = Asset.fromModule(COLOR_MAP);
  await asset.downloadAsync();
  const texture = new THREE.Texture();
  texture.image = {
    data: asset,
    width: asset.width ?? CARVED_WALNUT_MODEL.colorSize[0],
    height: asset.height ?? CARVED_WALNUT_MODEL.colorSize[1],
  };
  // three hands a data texture's `data` to `texImage2D` as it is: expo-gl
  // takes an asset there.
  (texture as unknown as { isDataTexture: boolean }).isDataTexture = true;
  texture.needsUpdate = true;
  return texture;
}

export function Board3DView({
  board,
  view,
  camera,
  sun,
  sunPlaying,
  onSunMoved,
  roll,
  onThrowAsked,
  onRolled,
  onFreeView,
  lowPower,
  finish = 'satin',
  touch,
  marks,
  testID,
}: Board3DViewProps) {
  const model = CARVED_WALNUT_MODEL;
  const geo = BOARD3D_GEO;
  const areas = useMemo(() => hitAreas(geo), [geo]);
  const picture = useMemo(() => layoutBoard(geo, board, view), [geo, board, view]);

  const engine = useRef<Board3D | null>(null);
  const viewSize = useRef({ width: 1, height: 1 });
  const latest = useRef({ board, view, picture, touch });
  const drag = useRef<{ from: Slot; owner: PlayerId } | null>(null);
  /** A pan that did not start on a checker: a swipe to throw, from this board point. */
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const reduceMotion = useReducedMotion();
  const theme = useMemo(() => getTheme('carved-walnut'), []);
  const feedback = useMemo(() => createGameFeedback({ theme }), [theme]);
  useEffect(() => {
    loadMoveSounds(theme);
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
    engine.current?.setPicture(picture);
  }, [board, view, picture, touch]);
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
    const { cues, durationMs } = b.rollDice(r.values, r.start, reduceMotion);
    if (!reduceMotion) feedback.event('diceRoll');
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

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  // expo-gl keeps the drawing buffer of the size it was made at, so a new
  // size (Full view) or quality gets a new surface.
  const [surface, setSurface] = useState('');
  /** The surface that is on screen; a replaced one must not build its scene. */
  const surfaceKey = `${lowPower ? 'light' : 'full'}-${surface}`;
  const currentSurface = useRef('');
  useEffect(() => {
    currentSurface.current = surfaceKey;
  }, [surfaceKey]);
  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    const mine = currentSurface.current;
    start(gl, mine).catch((e: unknown) => console.error('[board3d] start failed', e));
  };
  const start = async (gl: ExpoWebGLRenderingContext, mine: string) => {
    const texture = await colorTexture();
    // The view changed size while the texture loaded: this surface is gone.
    if (!alive.current || mine !== currentSurface.current) return;
    const b = new Board3D(gl as unknown as GlContext, model, geo, texture, BACKGROUND, lowPower);
    b.resize(viewSize.current.width, viewSize.current.height);
    b.setPicture(latest.current.picture);
    b.setMarks(latestMarks.current ?? null);
    b.setCamera(camera, true);
    b.setSun(sun.azimuth, sun.elevation);
    b.setFinish(finish);
    b.setSunMoving(sunPlaying);
    // A throw asked for before the scene was ready shows at rest.
    if (latestRoll.current) b.rollDice(latestRoll.current.values, null, true);
    engine.current?.dispose();
    engine.current = b;
    const loop = (time: number) => {
      if (!alive.current || engine.current !== b) return;
      b.frame(time);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    viewSize.current = { width, height };
    engine.current?.resize(width, height);
    setSurface(`${Math.round(width)}x${Math.round(height)}`);
  };

  const down = (x: number, y: number) => {
    const b = engine.current;
    if (!b) return;
    const { board: now, view: v, picture: pic } = latest.current;
    const p = b.pointAt(x, y, b.touchHeight());
    const slot = p ? hitTest(areas, p.x, p.y) : null;
    const key =
      slot && slot.kind !== 'tray' ? topCheckerKey(geo, slot, countIn(now, slot, v)) : null;
    const owner = key ? pic.checkers.find((c) => c.key === key)?.owner : undefined;
    const t = latest.current.touch;
    if (!slot || !key || !owner || !t.canPick(slot, owner) || !b.pickUp(key)) {
      // Not on a checker that may move: a swipe to throw the dice.
      if (t.canThrow()) swipe.current = b.pointAt(x, y, b.touchHeight());
      return;
    }
    drag.current = { from: slot, owner };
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
    drag.current = null;
    const from = swipe.current;
    swipe.current = null;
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
    const to = p ? hitTest(areas, p.x, p.y) : null;
    if (!t.drop(d.from, to, d.owner)) b.setPicture(pic); // back to where it was
  };

  /** A touch the system took away (a call, the notification shade) throws nothing. */
  const cancel = () => {
    swipe.current = null;
    if (drag.current) {
      drag.current = null;
      engine.current?.drop();
      engine.current?.setPicture(latest.current.picture);
    }
  };
  const tapped = (x: number, y: number) => {
    const b = engine.current;
    if (!b) return;
    const p = b.pointAt(x, y, b.touchHeight());
    const t = latest.current.touch;
    if (t.tap(p ? hitTest(areas, p.x, p.y) : null) || !t.canThrow()) return;
    const { box, dieSize } = b.throwBox();
    onThrowAsked(tapThrow(p ?? undefined, box, dieSize));
  };

  /** Two fingers take the view: from what shows now, into the free view. */
  const freeView = () => {
    const b = engine.current;
    if (!b) return;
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

  // No spread in the config: the Worklets Babel plugin does not allow one (#174).
  const pan = usePanGesture({
    minDistance: BOARD_GESTURES.pan.minDistance,
    maxPointers: 1,
    testID: testID ? `${testID}-pan` : 'board3d-pan',
    onActivate: (e) => {
      'worklet';
      // A pan activates after the finger moved: pick up where the touch began.
      scheduleOnRN(down, e.x - e.translationX, e.y - e.translationY);
      scheduleOnRN(move, e.x, e.y);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(move, e.x, e.y);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.canceled) scheduleOnRN(cancel);
      else scheduleOnRN(up, e.x, e.y, e.translationX, e.translationY, e.velocityX, e.velocityY);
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
      <View style={styles.fill} onLayout={onLayout} collapsable={false} testID={testID}>
        {surface === '' ? null : (
          <GLView
            // A new quality or size needs a new GL context and scene.
            key={surfaceKey}
            style={GL_FILL}
            onContextCreate={onContextCreate}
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

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
