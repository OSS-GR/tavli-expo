/**
 * Play mode of the 3D board try-out: a real Portes game on the 3D board,
 * both sides on one phone. The rules are the engine's (`applyGameAction`,
 * `legalNextMoves`); what the player may touch and where it may go is the
 * game board's own `buildSources`, with the "2+3" targets of one checker
 * (`flowPaths`). Nothing here is a rule.
 *
 * - Roll (button, swipe or tap): the RNG rolls, the engine takes the roll,
 *   then the dice are thrown (the throw shows the result, never makes it).
 * - Tap a checker that may move: it rises and its targets light up. Tap a
 *   target, or drag the checker there. A move of several steps goes point by
 *   point, with a tap on each stop and a heavier landing (`moveFeel.ts`).
 * - Undo takes the last move back; Confirm ends the turn.
 */
import {
  applyGameAction,
  canConfirm,
  canUndo,
  createGameFlow,
  currentBoard,
  legalNextMoves,
  maySkipTurn,
  portes,
  rollDice,
  type BoardState,
  type GameFlow,
  type Move,
  type PlayerId,
  type Rng,
} from '@tavli/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { BoardView } from '@/features/board/boardModel';
import { flowPaths } from '@/features/board/combined';
import { sameSlot, type Slot } from '@/features/board/geometry';
import { buildSources, type MovableSource, type MoveTarget } from '@/features/board/interaction';
import { lessonRules } from '@/features/tutorial/lessons';

import type { BoardMarks3D } from './board3d';
import type { BoardTouch } from './Board3DView';
import { BOARD3D_GEO } from './geometry3d';
import { HIT_FEEL, LAND_MS, landingFeel, PASS_FEEL, playFeel, STEP_MS } from './moveFeel';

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
}

export function useGame3D(rng: Rng): Game3D {
  const [flow, setFlow] = useState<GameFlow>(newGame);
  const [selected, setSelected] = useState<string | null>(null);
  /** A move playing step by step, or dice in the air: touches wait. */
  const [busy, setBusy] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const mover = flow.state.toMove;
  const board = useMemo(() => currentBoard(flow), [flow]);
  const sources = useMemo<MovableSource[]>(() => {
    if (flow.phase !== 'moving') return [];
    return buildSources(
      BOARD3D_GEO,
      board,
      PLAY_VIEW,
      mover,
      legalNextMoves(flow),
      flowPaths(flow),
    );
  }, [flow, board, mover]);
  const picked = sources.find((s) => s.key === selected) ?? null;

  const sourceAt = (slot: Slot) => sources.find((s) => sameSlot(s.slot, slot)) ?? null;

  /** Plays `target`'s moves one by one, each step a little after the last. */
  const playTarget = (target: MoveTarget) => {
    const flows: GameFlow[] = [];
    let at = flow;
    try {
      for (const move of target.moves) {
        at = applyGameAction(at, { type: 'move', player: mover, move: move as Move });
        flows.push(at);
      }
    } catch {
      return false;
    }
    setSelected(null);
    setBusy(true);
    const steps = target.moves.length;
    flows.forEach((next, i) => {
      const step = target.moves[i] as Move;
      timers.current.push(
        setTimeout(() => setFlow(next), i * STEP_MS),
        setTimeout(
          () => {
            if (step.capture === 'hit') playFeel(HIT_FEEL);
            playFeel(i === steps - 1 ? landingFeel(steps) : PASS_FEEL);
            if (i === steps - 1) setBusy(false);
          },
          i * STEP_MS + LAND_MS,
        ),
      );
    });
    return true;
  };

  const touch: BoardTouch = {
    canPick: (slot, owner) =>
      !busy && flow.phase === 'moving' && owner === mover && sourceAt(slot) !== null,
    drop: (from, to) => {
      const source = sourceAt(from);
      const target = to ? source?.targets.find((t) => !t.undo && sameSlot(t.slot, to)) : undefined;
      if (!target) return false;
      return playTarget(target);
    },
    tap: (slot) => {
      if (busy) return true;
      if (flow.phase !== 'moving') return flow.phase !== 'awaiting-roll';
      const target =
        picked && slot ? picked.targets.find((t) => !t.undo && sameSlot(t.slot, slot)) : undefined;
      if (target) {
        playTarget(target);
        return true;
      }
      const source = slot ? sourceAt(slot) : null;
      setSelected(source && source.key !== selected ? source.key : null);
      return true;
    },
    canThrow: () => !busy && flow.phase === 'awaiting-roll',
  };

  const marks: BoardMarks3D = {
    selected: picked?.checker.key ?? null,
    targets: (picked?.targets ?? [])
      .filter((t) => !t.undo)
      .map((t) => ({ x: t.landing.x, y: t.landing.y, kind: t.slot.kind })),
  };

  const roll = () => {
    if (busy || flow.phase !== 'awaiting-roll') return null;
    let at = flow;
    // A player who cannot move with any roll does not roll (#728).
    while (at.phase === 'awaiting-roll' && maySkipTurn(at)) {
      at = applyGameAction(at, { type: 'skipTurn', player: at.state.toMove });
    }
    const dice = rollDice(rng);
    setFlow(applyGameAction(at, { type: 'roll', player: at.state.toMove, dice }));
    setSelected(null);
    setBusy(true);
    return [dice[0], dice[1]] as const;
  };

  return {
    flow,
    board,
    view: PLAY_VIEW,
    touch,
    marks,
    roll,
    rolled: useCallback(() => setBusy(false), []),
    undo: () => {
      if (busy || !canUndo(flow)) return;
      setSelected(null);
      setFlow(applyGameAction(flow, { type: 'undo', player: mover }));
    },
    confirm: () => {
      if (busy || !canConfirm(flow)) return;
      setSelected(null);
      setFlow(applyGameAction(flow, { type: 'confirm', player: mover }));
    },
    restart: () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      setBusy(false);
      setSelected(null);
      setFlow(newGame());
    },
    canRoll: !busy && flow.phase === 'awaiting-roll',
    canUndo: !busy && canUndo(flow),
    canConfirm: !busy && canConfirm(flow),
    mover,
  };
}
