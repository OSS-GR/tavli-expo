/**
 * The 3D board run of the screen suites (ADR-0012, parity E2):
 * `TEST_BOARD_RENDERER=3d` picks the 3D board (`test/afterEnv.ts`).
 *
 * `skiaOnly('Q5')` marks a test of the Skia board's own native views (the
 * dice row canvas that keeps its parent, #173, its box): it has no 3D
 * meaning and goes with the Skia board. Every other screen test runs on
 * both boards and reads the board through the probes below (Q2 done).
 *
 * The board probes (`targetRingsOf`, `diceShown`, `diceOpacityOf`,
 * `throwLanded3D`, `throwsPlayed3D`) read what the board draws on either
 * renderer (parity Q5): on the Skia board they count its drawing in the
 * tree; on the 3D board they read what the screen told the 3D engine
 * (`Board3D`), which `recordBoard3D` watches.
 */
import { fitBoard3D, fitBoardWithShadow } from '../src/features/board/geometry';
import type { Board3D } from '../src/features/board3d/board3d';
import { dieOpacity, viewsByDie } from '../src/features/board3d/restDice';
import type { DieView } from '../src/features/game/gameStore';
import { countNodes, findAllNodes, type JsonNode } from './tree';

export const ON_3D_BOARD = process.env.TEST_BOARD_RENDERER === '3d';

/** Where the board sits in its space: the 3D board keeps a thin margin, the Skia board room for its shadow. */
export const fitScreenBoard = ON_3D_BOARD ? fitBoard3D : fitBoardWithShadow;

export function skiaOnly(_row: 'Q5'): jest.It {
  return ON_3D_BOARD ? it.skip : it;
}

/** The 3D engine's state the probes read (private fields: a test may look). */
interface EngineState {
  targetMarks: readonly unknown[];
  cueRings: readonly unknown[];
  selected: string | null;
  dragged: unknown;
  values: readonly [number, number] | null;
  split: boolean;
  diceViews: readonly DieView[];
  throwDone: boolean;
}

let latest: EngineState | null = null;
/** The marks last given to the 3D engine. */
let marks: { targets: readonly { steps?: number }[] } | null = null;
let throws = 0;

/**
 * Watches the 3D engine: the newest board and each throw. `test/afterEnv.ts`
 * calls it once per file on the 3D run. It wraps the methods by hand, not
 * with `jest.spyOn`, so `jest.restoreAllMocks()` in a test keeps it.
 */
export function recordBoard3D(): void {
  // Loaded only on the 3D run: three stays out of the Skia run.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Board3D: Engine } = require('../src/features/board3d/board3d') as {
    Board3D: typeof Board3D;
  };
  const proto = Engine.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const setMarks = proto.setMarks!;
  proto.setMarks = function (this: EngineState, ...args: unknown[]) {
    latest = this;
    marks = (args[0] as typeof marks) ?? null;
    return setMarks.apply(this, args);
  };
  const rollDice = proto.rollDice!;
  proto.rollDice = function (this: EngineState, ...args: unknown[]) {
    latest = this;
    if (args[2] !== true) throws += 1;
    return rollDice.apply(this, args);
  };
  beforeEach(() => {
    latest = null;
    marks = null;
    throws = 0;
  });
}

type Screen = { toJSON(): unknown };
const tree = (screen: Screen) => screen.toJSON() as JsonNode | JsonNode[] | null;

/**
 * Whether the probe reads the 3D engine: on the 3D run, once a screen made a
 * 3D board. A test that renders the Skia board itself reads its tree.
 */
const on3D = () => ON_3D_BOARD && latest !== null;

/** The target rings the board shows now (one per target point). */
export function targetRingsOf(screen: Screen): number {
  if (on3D()) return latest!.targetMarks.length;
  return countNodes(tree(screen), 'DashPathEffect');
}

/** The step dots of the combined targets (one per die a "2+3" target uses). */
export function stepDotsOf(screen: Screen, targetColor: string): number {
  if (on3D()) {
    return (marks?.targets ?? [])
      .map((t) => t.steps ?? 1)
      .filter((steps) => steps > 1)
      .reduce((a, b) => a + b, 0);
  }
  return findAllNodes(
    tree(screen),
    (n) => n.type === 'Circle' && n.props['color'] === targetColor && !n.props['style'],
  ).length;
}

/** The "touch this" rings: the lit checkers, or the picked one. */
export function selectRingsOf(screen: Screen, selectColor: string): number {
  if (on3D()) return latest!.cueRings.length + (latest!.selected ? 1 : 0);
  return findAllNodes(
    tree(screen),
    (n) => n.type === 'Circle' && n.props['style'] === 'stroke' && n.props['color'] === selectColor,
  ).length;
}

/** The dice the board shows at rest now: 0, 2, or 4 once a double splits. */
export function diceShown(screen: Screen): number {
  if (on3D()) {
    const values = latest?.values;
    if (!values) return 0;
    // A double's copies come out only once the throw has landed.
    return values[0] === values[1] && latest!.split && latest!.throwDone ? 4 : 2;
  }
  const [canvas] = findAllNodes(
    tree(screen),
    (n) => n.type === 'Canvas' && n.props.testID === 'dice-row',
  );
  if (canvas === undefined) return 0;
  return findAllNodes(canvas, (n) => n.type === 'Group' && n.props.transform !== undefined).length;
}

/**
 * The opacity of each die the board shows at rest, in grid order: 1, or
 * faded once used (`USED_OPACITY`) or lost (`LOST_OPACITY`).
 */
export function diceOpacityOf(screen: Screen): number[] {
  if (on3D()) {
    const values = latest?.values;
    if (!values) return [];
    return viewsByDie(values, latest!.diceViews)
      .slice(0, diceShown(screen))
      .map((v) => dieOpacity(v));
  }
  const [canvas] = findAllNodes(
    tree(screen),
    (n) => n.type === 'Canvas' && n.props.testID === 'dice-row',
  );
  if (canvas === undefined) return [];
  // Each die's first inner group holds the body and the faces (the slash of
  // a lost die sits beside it, #579).
  return findAllNodes(canvas, (n) => n.type === 'Group' && n.props.transform !== undefined).map(
    (g) => {
      const fade = (g.children ?? []).find((c): c is JsonNode => typeof c !== 'string');
      return (fade?.props.opacity as { value: number }).value;
    },
  );
}

/** Whether a dragged checker shows under the finger now (0 or 1). */
export function dragShownOf(screen: Screen): number {
  if (on3D()) return latest!.dragged ? 1 : 0;
  const [board] = findAllNodes(tree(screen), (n) => n.props['testID'] === 'game-board-canvas');
  const groups = findAllNodes(
    board ?? null,
    (n) => n.type === 'Group' && typeof n.props['opacity'] === 'object',
  );
  if (groups.length !== 1) throw new Error(`One drag copy expected, found ${groups.length}`);
  return (groups[0]!.props['opacity'] as { value: number }).value;
}

/** Whether the 3D board's throw has landed (always on the Skia run). */
export function throwLanded3D(): boolean {
  return !on3D() || latest!.throwDone;
}

/** How many throws played over the 3D board since the test began. */
export function throwsPlayed3D(): number {
  return throws;
}
