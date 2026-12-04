/**
 * Play mode of the 3D board try-out: a real Portes game on the 3D board,
 * both sides on one phone. The rules are the engine's (`applyGameAction`,
 * `legalNextMoves`), and the touches are the game board's own
 * (`board/interaction.ts`), so the 3D board does what `InteractiveBoard`
 * does. Nothing here is a rule.
 *
 * - Roll (button, swipe or tap): the RNG rolls, the engine takes the roll,
 *   then the dice are thrown (the throw shows the result, never makes it).
 * - Tap a checker that may move: it rises with a ring, and its targets get
 *   the game's marks, with one dot per die for a "2+3" target (#180). Tap a
 *   target, or drag the checker there (`resolveTap`, `resolveDrop`).
 * - The checker of the last move group may go back where it came from, by
 *   drag or tap-tap (`withTakeBack`, #626): the Undo button on the board.
 *   It works while the turn waits for Confirm too, as in the game.
 *   Undo takes back a "2+3" move whole (`moveGroups.ts`).
 * - A move of several steps goes point by point, taps at each stop and
 *   lands harder (`moveFeel.ts`).
 */
import {
  applyGameAction,
  canConfirm,
  canUndo,
  createGameFlow,
  currentBoard,
  legalNextMoves,
  lostDiceWithReason,
  remainingDice,
  maySkipTurn,
  portes,
  rollDice,
  type BoardState,
  type GameFlow,
  type Move,
  type PlayerId,
  type Rng,
} from '@tavli/engine';
import { getTheme, type ThemeManifest } from '@tavli/themes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { BoardView } from '@/features/board/boardModel';
import { flowPaths } from '@/features/board/combined';
import {
  buildSources,
  pickSource,
  resolveDrop,
  resolveTap,
  withTakeBack,
  type MovableSource,
  type MoveTarget,
} from '@/features/board/interaction';
import { DOUBLE_BEAT_MS } from '@/features/board/diceMotion';
import { createGameFeedback } from '@/features/feedback/feedback';
import { diceView, type DieView } from '@/features/game/gameStore';
import {
  addGroup,
  dropTop,
  takeBackMoves,
  undoSize,
  type MoveGroup,
} from '@/features/game/moveGroups';
import { lessonRules } from '@/features/tutorial/lessons';

import type { BoardMarks3D } from './board3d';
import type { BoardTouch } from './Board3DView';
import { BOARD3D_GEO } from './geometry3d';
import {
  DROP_LAND_MS,
  LAND_MS,
  landingFeel,
  moveFeels,
  playFeel,
  STEP_MS,
  type Landing,
} from './moveFeel';

const RULES = lessonRules('portes');

/** A new Portes game, White to roll first. */
export function newGame(): GameFlow {
  const state = portes.initialState({ startingPlayer: 'white', rules: RULES });
  return createGameFlow({ state, starter: 'white' });
}

/** The board seen from White's side, the way Portes moves. */
export const PLAY_VIEW: BoardView = { viewer: 'white', direction: RULES.movement.direction };

export interface Game3D {
  readonly flow: GameFlow;
  readonly board: BoardState;
  readonly view: BoardView;
  readonly touch: BoardTouch;
  readonly marks: BoardMarks3D;
  /** The roll the engine took, for the throw; `null` when a roll was not allowed. */
  roll(): readonly [number, number] | null;
  /** The thrown dice are still: moves may start. */
  rolled(): void;
  undo(): void;
  confirm(): void;
  restart(): void;
  readonly canRoll: boolean;
  readonly canUndo: boolean;
  readonly canConfirm: boolean;
  /** Who acts now. */
  readonly mover: PlayerId;
  /** The dice of this turn as the game's row shows them: played, lost (#579). */
  readonly dice: readonly DieView[];
  /** A double shows its four dice (after a beat, or once one is played). */
  readonly split: boolean;
}

/** The dice of the turn, as the game screen's `turnView` gives them. */
export function turnDice(flow: GameFlow): DieView[] {
  const roll = flow.state.dice;
  if (roll === null || (flow.phase !== 'moving' && flow.phase !== 'awaiting-confirm')) return [];
  const lost = lostDiceWithReason(flow);
  // A complete turn that ends the game loses no dice (#596).
  const left = flow.phase === 'awaiting-confirm' ? (lost?.dice ?? []) : remainingDice(flow);
  return diceView(roll, left, lost?.dice);
}

/** Checkers take touches while moving, and while the turn waits for Confirm (the take-back). */
const touchable = (flow: GameFlow) => flow.phase === 'moving' || flow.phase === 'awaiting-confirm';

const landingOf = (move: Move): Landing =>
  move.capture === 'hit' ? 'hit' : move.to === 'off' ? 'off' : 'place';

/** `theme`: the board theme, for its sounds and haptics. */
export function useGame3D(rng: Rng, theme: ThemeManifest = getTheme('carved-walnut')): Game3D {
  const feedback = useMemo(() => createGameFeedback({ theme }), [theme]);
  const [flow, setFlow] = useState<GameFlow>(newGame);
  const [groups, setGroups] = useState<readonly MoveGroup[]>([]);
  /** The selected checker's source (its slot key), by tap or by drag. */
  const [selected, setSelected] = useState<string | null>(null);
  /** A move playing step by step, or dice in the air: touches wait. */
  const [busy, setBusy] = useState(false);
  /** A double's beat after the throw is over: then it splits into four. */
  const [beat, setBeat] = useState(false);
  /** The source a drag picked up. */
  const dragging = useRef<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  const mover = flow.state.toMove;
  const dice = useMemo(() => turnDice(flow), [flow]);
  const anyUsed = dice.some((d) => d.used);
  // Once a die of a double is played, the double stays split.
  if (anyUsed && !beat) setBeat(true);
  const double = dice.length === 4;
  const board = useMemo(() => currentBoard(flow), [flow]);
  const sources = useMemo<readonly MovableSource[]>(() => {
    if (!touchable(flow)) return [];
    // While the turn waits for Confirm only the take-back is left (#626).
    const forward =
      flow.phase === 'moving'
        ? buildSources(BOARD3D_GEO, board, PLAY_VIEW, mover, legalNextMoves(flow), flowPaths(flow))
        : [];
    // The legal moves, then the take-back on the checker moved last.
    const back = canUndo(flow) ? takeBackMoves(groups, flow) : [];
    return back.length > 0
      ? withTakeBack(BOARD3D_GEO, board, PLAY_VIEW, mover, forward, back)
      : forward;
  }, [flow, board, mover, groups]);
  const selectedIndex = sources.findIndex((s) => s.key === selected);
  const picked = sources[selectedIndex];

  /** Takes back the group on top (or one move), as the Undo button does. */
  const undoTop = (dropped: boolean) => {
    if (!canUndo(flow)) return false;
    const size = undoSize(groups, flow);
    let at = flow;
    for (let i = 0; i < size && canUndo(at); i += 1) {
      at = applyGameAction(at, { type: 'undo', player: mover });
    }
    setGroups(dropTop(groups, flow));
    setSelected(null);
    setFlow(at);
    later(dropped ? DROP_LAND_MS : LAND_MS, () => playFeel(landingFeel(1)));
    return true;
  };

  /** Plays `target`'s moves one by one, each step a little after the last. */
  const playTarget = (target: MoveTarget, dropped: boolean) => {
    if (target.undo) return undoTop(dropped);
    const flows: GameFlow[] = [];
    let at = flow;
    try {
      for (const move of target.moves) {
        at = applyGameAction(at, { type: 'move', player: mover, move });
        flows.push(at);
      }
    } catch {
      return false;
    }
    const steps = target.moves.length;
    if (steps > 1) setGroups(addGroup(groups, at, steps));
    setSelected(null);
    setBusy(true);
    flows.forEach((next, i) => later(i * STEP_MS, () => setFlow(next)));
    const feels = moveFeels(target.moves.map(landingOf), dropped);
    feels.forEach(({ at, feel }, i) =>
      later(at, () => {
        playFeel(feel);
        if (i === feels.length - 1) setBusy(false);
      }),
    );
    return true;
  };

  const touch: BoardTouch = {
    pick: (at) => {
      if (busy || !touchable(flow)) return null;
      const i = pickSource(sources, at.x, at.y);
      const source = sources[i];
      if (source === undefined) return null;
      dragging.current = i;
      setSelected(source.key);
      feedback.event('checkerPickUp');
      return source.checker.key;
    },
    drop: (at) => {
      const i = dragging.current;
      dragging.current = null;
      const source = i === null ? undefined : sources[i];
      if (i === null || source === undefined || at === null) return false;
      const result = resolveDrop(sources, i, at.x, at.y);
      if (result.kind === 'move') {
        const target = source.targets[result.target];
        return target !== undefined && playTarget(target, true);
      }
      // Back on its own point it stays selected (tap a target next); elsewhere a warning.
      if (result.kind === 'illegal') feedback.event('invalidMove');
      return false;
    },
    cancel: () => {
      dragging.current = null;
    },
    tap: (at) => {
      if (busy) return true;
      if (!touchable(flow)) return flow.phase !== 'awaiting-roll';
      if (at === null) {
        setSelected(null);
        return true;
      }
      const result = resolveTap(sources, selectedIndex < 0 ? null : selectedIndex, at.x, at.y);
      if (result.kind === 'move') {
        const target = sources[result.source]?.targets[result.target];
        if (target) playTarget(target, false);
      } else if (result.kind === 'select') {
        setSelected(sources[result.source]?.key ?? null);
        feedback.event('checkerPickUp');
      } else {
        setSelected(null);
      }
      return true;
    },
    canThrow: () => !busy && flow.phase === 'awaiting-roll',
  };

  // One object per selection, so the scene builds its marks only when they change.
  const marks = useMemo<BoardMarks3D>(
    () => ({
      selected: picked?.checker.key ?? null,
      targets: (picked?.targets ?? []).map((t) => ({
        x: t.landing.x,
        y: t.landing.y,
        kind: t.slot.kind,
        steps: t.moves.length,
      })),
    }),
    [picked],
  );

  const roll = () => {
    if (busy || flow.phase !== 'awaiting-roll') return null;
    let at = flow;
    // A player who cannot move with any roll does not roll (#728).
    while (at.phase === 'awaiting-roll' && maySkipTurn(at)) {
      at = applyGameAction(at, { type: 'skipTurn', player: at.state.toMove });
    }
    const dice = rollDice(rng);
    setFlow(applyGameAction(at, { type: 'roll', player: at.state.toMove, dice }));
    setGroups([]);
    setSelected(null);
    setBusy(true);
    setBeat(false);
    return [dice[0], dice[1]] as const;
  };

  return {
    flow,
    board,
    view: PLAY_VIEW,
    touch,
    marks,
    roll,
    rolled: useCallback(() => {
      setBusy(false);
      timers.current.push(setTimeout(() => setBeat(true), DOUBLE_BEAT_MS));
    }, []),
    undo: () => {
      if (!busy) undoTop(false);
    },
    confirm: () => {
      if (busy || !canConfirm(flow)) return;
      setSelected(null);
      setGroups([]);
      setFlow(applyGameAction(flow, { type: 'confirm', player: mover }));
    },
    restart: () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      dragging.current = null;
      setBusy(false);
      setBeat(false);
      setSelected(null);
      setGroups([]);
      setFlow(newGame());
    },
    canRoll: !busy && flow.phase === 'awaiting-roll',
    canUndo: !busy && canUndo(flow),
    canConfirm: !busy && canConfirm(flow),
    mover,
    dice,
    split: double && (beat || anyUsed),
  };
}
