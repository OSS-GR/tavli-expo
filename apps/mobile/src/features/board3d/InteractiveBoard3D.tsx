/**
 * The playing board drawn in 3D (ADR-0012, parity list section 1): the twin
 * of `InteractiveBoard`. It takes the same props (`BoardRendererProps`), so a
 * screen does not change when the renderer does.
 *
 * The game logic stays shared: the touch sources, taps and drops come from
 * `board/interaction.ts`, the hint from `hintMarks.ts`, the combined targets
 * from `paths`. The board fills its space but for a thin margin
 * (`fitBoard3D`, no room for a shadow as the Skia board keeps), and the 3D
 * top view is framed on that rect, so the geometry `onGeometry` reports,
 * the flights and the overlays placed from it all meet the 3D board. With
 * `bleed` the GL view reaches past the space (under the screen's top row
 * and buttons, to the window's edges), so the table and the intro's
 * kafeneio fill the screen; the board stays on the space's rect. Touches
 * arrive in model points and go back to screen points (`screenMap.ts`)
 * before the shared hit tests.
 *
 * The dice are part of the board here (`dice`): the throw plays in the
 * scene from the same touch (`throwStart`), and the dice at rest fade as
 * the turn goes on.
 *
 * Every layout and home side is drawn (`ModelPose`), the marks (pins,
 * frozen checkers, badges) too, and the checkers fly on the screen's
 * `Flight` timing (`flights3d.ts`). `overlay` (the Skia throw) is not used:
 * the 3D dice live in the scene. Two fingers do not turn the view here.
 */
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { View, type LayoutChangeEvent } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { BoardRendererProps } from '@/features/board/boardRenderer';
import type { BoardShape } from '@/features/board/screenLayout';
import { layoutBoard } from '@/features/board/boardModel';
import { boardDiceBox } from '@/features/board/boardDice';
import { diceLabel } from '@/features/board/diceLabel';
import { InteractiveBoard } from '@/features/board/InteractiveBoard';
import { boardLayout, useHomeBoardSide, type Size } from '@/features/board/boardTheme';
import { FLIGHT_MS, flightMs } from '@/features/board/flights';
import { fitBoard3D, type ScreenPoint } from '@/features/board/geometry';
import { hintHighlights } from '@/features/board/hintMarks';
import {
  buildSources,
  pickSource,
  resolveDrop,
  resolveTap,
  withTakeBack,
  type MovableSource,
} from '@/features/board/interaction';
import type { BoardHighlights, Mark } from '@/features/board/marks';
import { boardThrowBox, throwBar, throwDieSize } from '@/features/dice-throw/throwField';
import { THROW_TUNING, type ThrowStart } from '@/features/dice-throw/throwPath';
import { throwStart } from '@/features/dice-throw/throwStart';
import { crashReporter } from '@/services';

import { BOARD_SUN } from './board3d';
import { BoardMarks3D } from './BoardMarks3D';
import { Board3DView, type BoardTouch } from './Board3DView';
import { board3DGeometry } from './geometry3d';
import { chainFlights } from './flights3d';
import {
  marksTo3D,
  swipeToModel,
  throwStartToModel,
  toModel,
  toScreen,
  type ModelPose,
} from './screenMap';
import { board3DFor, theme3D, type ModelShape } from './themes3d';

/** The sun of the game board: the light the board art is drawn with. */
const SUN = { azimuth: BOARD_SUN.azimuth, elevation: BOARD_SUN.elevation };

function highlightsFor(
  source: MovableSource | undefined,
  cues: readonly MovableSource[],
): BoardHighlights | undefined {
  if (source === undefined) {
    if (cues.length === 0) return undefined;
    return { select: null, targets: [], cues: cues.map((s) => s.checker) };
  }
  const targets: Mark[] = source.targets.map((t) => ({
    key: t.key,
    x: t.landing.x,
    y: t.landing.y,
    r: t.r,
    ...(t.moves.length > 1 ? { steps: t.moves.length } : {}),
  }));
  return { select: source.checker, targets };
}

/**
 * The 3D board, or the Skia board when the 3D one failed (parity R4): a
 * scene that cannot start or a frame that throws is reported, and the game
 * goes on on the Skia board. A black board would not crash, so the switch's
 * crash gate would not see it without this report.
 */
export function InteractiveBoard3D(props: BoardRendererProps) {
  const [failed, setFailed] = useState(false);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const onFailed = useCallback((error: unknown) => {
    crashReporter.captureException(error, { tags: { feature: 'board3d' } });
    setFailed(true);
    // A throw in flight ends, so the turn goes on.
    const { dice, onRendererFailed, intro } = latest.current;
    dice?.throwing?.onDone();
    dice?.onLanded?.();
    intro?.onDone(true);
    onRendererFailed?.();
  }, []);
  if (failed) {
    const {
      dice: _dice,
      active: _active,
      onRendererFailed: _failed,
      intro: _intro,
      bleed: _bleed,
      ...skia
    } = props;
    return <InteractiveBoard {...skia} />;
  }
  return <Board3DPlay {...props} onFailed={onFailed} />;
}

function Board3DPlay({
  theme,
  layout = 'tall',
  spaceKey = '',
  board,
  view,
  mover,
  legal,
  positionKey,
  flights,
  onFlightDone,
  onMove,
  paths,
  onSteps,
  onBoardTap,
  onBoardSwipe,
  takeBack,
  onMissTap,
  cue = false,
  onPickUp,
  onIllegalDrop,
  onGeometry,
  hint,
  marks,
  accessibilityLabel,
  testID,
  dice,
  active = true,
  intro,
  bleed,
  onFailed,
}: BoardRendererProps & { onFailed: (error: unknown) => void }) {
  const { t } = useTranslation();
  const [measured, setMeasured] = useState<{
    size: Size;
    key: string;
    mode: BoardShape;
  } | null>(null);
  const keep = (width: number, height: number) =>
    setMeasured((old) =>
      old &&
      old.size.width === width &&
      old.size.height === height &&
      old.key === spaceKey &&
      old.mode === layout
        ? old
        : { size: { width, height }, key: spaceKey, mode: layout },
    );
  // How far the GL view reaches past the space on each side (view points).
  const out = {
    top: bleed?.top ?? 0,
    left: bleed?.left ?? 0,
    right: bleed?.right ?? 0,
    bottom: bleed?.bottom ?? 0,
  };
  // The GL view's size, less what it reaches past the space: the space.
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    keep(width - out.left - out.right, height - out.top - out.bottom);
  };
  // A new space may keep its size, and then no layout event comes: measure
  // it at once, as the Skia board does (parity T11).
  const spaceRef = useRef<ComponentRef<typeof View>>(null);
  const measureNow = useEffectEvent(() => {
    spaceRef.current?.measure((_x, _y, width, height) => {
      if (width > 0 && height > 0) keep(width, height);
    });
  });
  useLayoutEffect(() => {
    measureNow();
  }, [spaceKey]);
  const size = measured?.size ?? null;
  const fresh = measured !== null && measured.key === spaceKey;
  // Not measured for this space yet: the old layout at the old size, as the Skia board does.
  const drawn = measured === null || fresh ? layout : measured.mode;
  const homeSide = useHomeBoardSide();

  // The tall board and, when the theme has them, the wide and deep boards
  // have models of their own. A classic board is the tall one turned a
  // quarter, as is a wide or deep board with no model yet. The home on the
  // left mirrors it.
  const own = drawn === 'wide' || drawn === 'deep' ? board3DFor(theme.id, drawn) : null;
  const modelShape: ModelShape = own ? (drawn as ModelShape) : 'tall';
  const shape: BoardShape = own ? drawn : drawn === 'tall' ? 'tall' : 'classic';
  const model = own?.model ?? theme3D(theme.id).model;
  const modelGeo = board3DGeometry(model);
  const pose: ModelPose = useMemo(
    () => ({ turned: shape === 'classic', mirrored: homeSide === 'left' }),
    [shape, homeSide],
  );
  const geo = useMemo(
    () => (size ? fitBoard3D(boardLayout(theme, shape, homeSide), size) : null),
    [size, theme, shape, homeSide],
  );
  useEffect(() => {
    if (geo && fresh) onGeometry?.(geo);
  }, [geo, fresh, onGeometry]);

  const combined = onSteps && legal.length > 0 ? (paths ?? []) : [];
  const forward = useMemo(
    () => (geo ? buildSources(geo, board, view, mover, legal, combined) : []),
    // `combined` is a new empty list on some renders; its source is `paths`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, board, view, mover, legal, paths, onSteps],
  );
  const sources = useMemo(
    () =>
      geo && takeBack && takeBack.moves.length > 0
        ? withTakeBack(geo, board, view, mover, forward, takeBack.moves)
        : forward,
    [geo, board, view, mover, forward, takeBack],
  );

  // The selected source belongs to one position, as on the Skia board.
  const [selection, setSelection] = useState<{ key: string; source: number } | null>(null);
  const selected = selection?.key === positionKey ? selection.source : null;
  const setSelected = (source: number | null) =>
    setSelection(source === null ? null : { key: positionKey, source });
  /** The source a drag picked up. */
  const dragging = useRef<number | null>(null);
  const [dragOn, setDragOn] = useState(false);

  const toScreenPoint = (p: ScreenPoint) => (geo ? toScreen(geo, modelGeo, p, pose) : p);

  const doMove = (source: number, target: number, from: ScreenPoint | null): boolean => {
    const chosen = sources[source]?.targets[target];
    const moves = chosen?.moves ?? [];
    const [move] = moves;
    setSelected(null);
    if (move === undefined || geo === null) return false;
    if (chosen?.undo === true) return takeBack?.onTakeBack(moves, geo, from) ?? false;
    if (moves.length > 1) return onSteps?.(moves, geo, from) ?? false;
    return onMove(move, geo, from);
  };

  const touch: BoardTouch = {
    pick: (at) => {
      const p = toScreenPoint(at);
      const i = pickSource(sources, p.x, p.y);
      const source = sources[i];
      if (source === undefined) return null;
      dragging.current = i;
      setDragOn(true);
      setSelected(i);
      onPickUp?.();
      return source.checker.key;
    },
    drop: (at) => {
      const i = dragging.current;
      dragging.current = null;
      setDragOn(false);
      if (i === null || at === null) return false;
      const p = toScreenPoint(at);
      const result = resolveDrop(sources, i, p.x, p.y);
      if (result.kind === 'move') return doMove(i, result.target, p);
      if (result.kind === 'illegal') onIllegalDrop?.();
      return false;
    },
    cancel: () => {
      dragging.current = null;
      setDragOn(false);
      setSelected(null);
    },
    tap: (at) => {
      if (at === null) {
        setSelected(null);
        return true;
      }
      const p = toScreenPoint(at);
      const result = resolveTap(sources, selected, p.x, p.y);
      if (result.kind === 'move') {
        doMove(result.source, result.target, null);
      } else if (result.kind === 'select') {
        setSelected(result.source);
        onPickUp?.();
      } else {
        setSelected(null);
        if (sources.length === 0 || selected === null) onBoardTap?.(p);
        // A second tap on the selected checker only drops it; a tap elsewhere missed.
        else if (pickSource(sources, p.x, p.y, 0) !== selected) onMissTap?.();
      }
      // The board never throws by itself: the screen rolls, then hands the throw back.
      return true;
    },
    // A swipe is reported only while no checker can move on (a take-back alone does not count).
    canThrow: () => forward.length === 0 && onBoardSwipe !== undefined,
  };

  // The marks: the selected checker wins over the hint; the hint comes back when it is dropped.
  const current = selected === null ? undefined : sources[selected];
  const marks3d = useMemo(() => {
    if (!geo) return null;
    const lit =
      current === undefined && hint && hint.length > 0
        ? hintHighlights(geo, board, view, mover, hint)
        : highlightsFor(current, cue && !dragOn ? sources : []);
    return marksTo3D(geo, modelGeo, lit, pose);
  }, [geo, modelGeo, pose, current, hint, board, view, mover, cue, dragOn, sources]);

  // The flights in model points, joined per checker: the 3D checkers fly on
  // the screen's timing (a hit's delay, the other player's pace, fast forward).
  const chains = useMemo(() => {
    if (!geo) return [];
    const at = (p: ScreenPoint) => toModel(geo, modelGeo, p, pose);
    return chainFlights(
      flights.map((f) => ({
        id: f.id,
        owner: f.owner,
        from: at(f.from),
        to: at(f.to),
        via: (f.via ?? []).map(at),
        delay: f.delay,
        legMs: f.legMs ?? FLIGHT_MS,
      })),
    );
  }, [flights, geo, modelGeo, pose]);

  // Each flight ends on time, as on the Skia board, so the game goes on.
  const flown = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const flightDone = useRef(onFlightDone);
  useEffect(() => {
    flightDone.current = onFlightDone;
  }, [onFlightDone]);
  useEffect(() => {
    // A flight that left the list is over: forget it, so an id that comes
    // again (an online view starts its log anew, the tour after Undo) flies.
    const now = new Set(flights.map((f) => f.id));
    for (const [id, timer] of flown.current) {
      if (now.has(id)) continue;
      clearTimeout(timer);
      flown.current.delete(id);
    }
    for (const f of flights) {
      if (flown.current.has(f.id)) continue;
      flown.current.set(
        f.id,
        setTimeout(() => flightDone.current(f.id), f.delay + flightMs(f)),
      );
    }
  }, [flights]);
  useEffect(() => {
    const timers = flown.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  // The dice. A throw plays in the scene from the screen's touch (in model
  // points, on the model's throw field). Dice that no throw gave (Reduce
  // Motion, the opening dice, a chosen double) show at rest. `rolledFor`
  // is the roll key the scene shows, so the dice of a throw are not shown
  // again when the screen re-keys the same roll after it.
  // `thrownFor` is the last throw played: a throw is skipped only when it
  // played already, never because dice at rest showed under its key.
  const throwKeys = useRef({
    rolledFor: null as string | null,
    thrownFor: null as string | null,
    n: 0,
  });
  const [roll, setRoll] = useState<{
    key: number;
    values: readonly [number, number];
    start: ThrowStart | null;
    still?: boolean;
  } | null>(null);
  const throwing = dice?.throwing ?? null;
  const shown = useMemo(() => dice?.dice ?? [], [dice?.dice]);
  const rollKey = dice?.rollKey ?? null;
  const firstTwo = shown.length >= 2 ? ([shown[0]!.value, shown[1]!.value] as const) : null;
  useEffect(() => {
    const keys = throwKeys.current;
    if (throwing) {
      if (throwing.key === keys.thrownFor) return;
      keys.thrownFor = throwing.key;
      keys.rolledFor = throwing.key;
      keys.n += 1;
      const wall = throwing.wall ?? 'bottom';
      // The turned board: the throw starts from the screen's walls, so it is
      // worked out on the screen's board, then taken to the model.
      const start =
        pose.turned && geo
          ? throwStartToModel(
              geo,
              modelGeo,
              throwStart(
                throwing.swipe,
                boardThrowBox(geo),
                throwDieSize(geo),
                throwBar(geo),
                throwing.nearEnd,
                wall,
                THROW_TUNING,
              ),
              pose,
            )
          : throwStart(
              throwing.swipe ? swipeToModel(geo ?? modelGeo, modelGeo, throwing.swipe, pose) : null,
              boardThrowBox(modelGeo),
              throwDieSize(modelGeo),
              throwBar(modelGeo),
              throwing.nearEnd,
              wall,
              THROW_TUNING,
            );
      setRoll({ key: keys.n, values: throwing.values, start });
    } else if (firstTwo === null) {
      // No dice and no throw: the next throw is new, even under an old key (a rematch).
      keys.rolledFor = null;
      keys.thrownFor = null;
      setRoll(null);
    } else if (rollKey !== null && rollKey !== keys.rolledFor) {
      keys.rolledFor = rollKey;
      keys.n += 1;
      setRoll({ key: keys.n, values: firstTwo, start: null, still: true });
    }
    // `firstTwo` is new each render; its values are in the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [throwing, rollKey, firstTwo?.[0], firstTwo?.[1], geo, modelGeo, pose]);
  // The latest props: the scene may call back from a render made before
  // the throw (a scene built after the roll replays it).
  const latestThrow = useRef({ throwing, dice, roll });
  useEffect(() => {
    latestThrow.current = { throwing, dice, roll };
  });
  const onRolled = (key: number) => {
    if (key !== throwKeys.current.n) return;
    const now = latestThrow.current;
    now.throwing?.onDone();
    // A throw played its own knocks; dice shown at rest land with one, as
    // the Skia dice row's roll-in does.
    if (now.roll?.still === true) now.dice?.onLanded?.();
  };

  // The rect in the GL view's points: the view starts `out` before the space.
  const frame = useMemo(
    () =>
      geo && fresh
        ? { x: geo.x + out.left, y: geo.y + out.top, width: geo.width, height: geo.height, ...pose }
        : null,
    [geo, fresh, pose, out.left, out.top],
  );
  // Badges and frozen marks over the picture, in screen points (M8, M10).
  const screenPicture = useMemo(
    () => (geo && fresh ? layoutBoard(geo, board, view, marks) : null),
    [geo, fresh, board, view, marks],
  );
  const flying = new Set<string>();
  for (const f of flights) if (f.hide) flying.add(f.hide);

  const motion = dice?.motion;
  const diceShown = useMemo(
    () =>
      shown.length > 0
        ? { views: shown, split: dice?.split ?? false, ...(motion ? { key: motion } : {}) }
        : undefined,
    [shown, dice?.split, motion],
  );

  // The dice are in the scene; screen readers read them from a box over
  // the dice area, as they read the Skia dice row (same words, `diceLabel`).
  const diceBox = geo && fresh && shown.length > 0 ? boardDiceBox(geo, shown.length) : null;

  return (
    <View ref={spaceRef} style={styles.space} collapsable={false}>
      <View
        style={styles.gl(out.top, out.left, out.right, out.bottom)}
        collapsable={false}
        pointerEvents="box-none">
        <Board3DView
          theme={theme}
          board={board}
          view={view}
          camera="top"
          sun={SUN}
          sunPlaying={false}
          roll={roll}
          onThrowAsked={() => {}}
          onSwipe={(swipe) => {
            // Back in the space's points, where the screen places the throw.
            if (forward.length === 0)
              onBoardSwipe?.({ ...swipe, x: swipe.x - out.left, y: swipe.y - out.top });
          }}
          frame={frame}
          shape={modelShape}
          flights={chains}
          freeView={false}
          {...(accessibilityLabel ? { accessibilityLabel } : {})}
          onRolled={onRolled}
          onDiceStill={(key) => latestThrow.current.dice?.onStill?.(key)}
          rollSound={false}
          {...(diceShown ? { dice: diceShown } : {})}
          lowPower={false}
          touch={touch}
          active={active}
          intro={intro ?? null}
          onFailed={onFailed}
          onViewLayout={onLayout}
          {...(marks3d ? { marks: marks3d } : {})}
          {...(testID ? { testID } : {})}
        />
      </View>
      {/* The badges and frozen marks sit over the GL view: none while the
          intro plays, or they would float over the box and the room. */}
      {screenPicture && !intro ? (
        <BoardMarks3D
          theme={theme}
          picture={screenPicture}
          hidden={flying}
          {...(testID ? { testID: `${testID}-marks` } : {})}
        />
      ) : null}
      {diceBox ? (
        <View
          testID={testID ? `${testID}-dice` : undefined}
          pointerEvents="none"
          accessible
          accessibilityRole="image"
          accessibilityLabel={diceLabel(t, shown, dice?.lostReason)}
          style={{
            position: 'absolute',
            left: diceBox.left,
            top: diceBox.top,
            width: diceBox.width,
            height: diceBox.height,
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  space: {
    flex: 1,
    alignSelf: 'stretch',
  },
  // The GL view: the space, and `bleed` more on each side.
  gl: (top: number, left: number, right: number, bottom: number) => ({
    position: 'absolute',
    top: -top,
    left: -left,
    right: -right,
    bottom: -bottom,
  }),
});
