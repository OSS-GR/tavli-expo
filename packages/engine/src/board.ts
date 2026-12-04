/**
 * The board model.
 *
 * The board is plain data (no classes), so it can go into JSON, the database
 * and the network as is. All helpers are pure: they never change their input.
 *
 * Layout:
 *
 * - `points` has 24 entries. Index `i` is absolute point `i + 1`
 *   (White's own numbering). Each entry counts both players' checkers.
 * - A point can hold checkers of both players only when one lone checker is
 *   pinned under the other player's checkers (Plakoto, Asodio). `pinned` says
 *   whose checker is at the bottom. In hitting games (Portes) and in Fevga,
 *   `pinned` is always `null` and at most one player is on a point.
 * - `bar`: checkers that were hit and wait to re-enter (Portes, Asodio with
 *   hitting). Notation number 25.
 * - `outside`: checkers that have not entered yet (Asodio start). Also
 *   notation number 25, but tracked apart from `bar`, because hit checkers
 *   must enter first and starting checkers need not (`asodio.md`).
 * - `off`: checkers borne off. Notation number 0.
 */

import { BAR_NUMBER, POINTS_ON_BOARD } from './constants';
import { EngineError } from './errors';
import { absoluteToOwn, ownToAbsolute } from './numbering';
import type { Move } from './move';
import type { Direction, PointNumber } from './numbering';
import { PLAYERS, opponent } from './player';
import type { PerPlayer, PlayerId } from './player';
import { validateBoard } from './validate';

export interface PointState {
  readonly white: number;
  readonly black: number;
  /** Whose lone checker is pinned under the other player's checkers. */
  readonly pinned: PlayerId | null;
}

export interface BoardState {
  /** 24 points. Index `i` = absolute point `i + 1`. */
  readonly points: readonly PointState[];
  readonly bar: PerPlayer<number>;
  readonly outside: PerPlayer<number>;
  readonly off: PerPlayer<number>;
}

export const EMPTY_POINT: PointState = { white: 0, black: 0, pinned: null };

/** One player's checkers, written in that player's own numbering. */
export interface SideLayout {
  /** Own point number → checker count. */
  readonly points?: Readonly<Record<number, number>>;
  readonly bar?: number;
  readonly outside?: number;
  readonly off?: number;
  /** Own points where this player's lone checker is pinned by the opponent. */
  readonly pinned?: readonly PointNumber[];
}

/** A board with no checkers anywhere. Not a valid game board on its own. */
export function emptyBoard(): BoardState {
  return {
    points: Array.from({ length: POINTS_ON_BOARD }, () => EMPTY_POINT),
    bar: { white: 0, black: 0 },
    outside: { white: 0, black: 0 },
    off: { white: 0, black: 0 },
  };
}

/**
 * Builds a board from each player's own view. Each player must have exactly
 * 15 checkers in total. Throws `EngineError` if the result is not valid.
 *
 * Example (Portes start):
 * `createBoard({ white: { points: { 24: 2, 13: 5, 8: 3, 6: 5 } }, black: { ...same } }, 'contrary')`
 */
export function createBoard(layout: PerPlayer<SideLayout>, direction: Direction): BoardState {
  const points: { white: number; black: number; pinned: PlayerId | null }[] = Array.from(
    { length: POINTS_ON_BOARD },
    () => ({ white: 0, black: 0, pinned: null }),
  );
  for (const player of PLAYERS) {
    const side = layout[player];
    for (const [key, count] of Object.entries(side.points ?? {})) {
      const abs = ownToAbsolute(Number(key), player, direction);
      const point = points[abs - 1];
      if (point === undefined) throw new EngineError('OUT_OF_RANGE', `bad point ${key}`);
      point[player] += count;
    }
    for (const own of side.pinned ?? []) {
      const point = points[ownToAbsolute(own, player, direction) - 1];
      if (point === undefined) throw new EngineError('OUT_OF_RANGE', `bad point ${own}`);
      point.pinned = player;
    }
  }
  return validateBoard({
    points,
    bar: { white: layout.white.bar ?? 0, black: layout.black.bar ?? 0 },
    outside: { white: layout.white.outside ?? 0, black: layout.black.outside ?? 0 },
    off: { white: layout.white.off ?? 0, black: layout.black.off ?? 0 },
  });
}

/** The point at an absolute number (1–24). */
export function pointAt(board: BoardState, absolutePoint: PointNumber): PointState {
  const point = board.points[absolutePoint - 1];
  if (point === undefined || !Number.isInteger(absolutePoint)) {
    throw new EngineError('OUT_OF_RANGE', `absolute point must be 1 to 24, got ${absolutePoint}`);
  }
  return point;
}

/** How many checkers `player` has on their own point `ownPoint`. */
export function checkersAt(
  board: BoardState,
  player: PlayerId,
  ownPoint: PointNumber,
  direction: Direction,
): number {
  return pointAt(board, ownToAbsolute(ownPoint, player, direction))[player];
}

/** How many checkers `player` has on the 24 points. */
export function checkersOnPoints(board: BoardState, player: PlayerId): number {
  let total = 0;
  for (const point of board.points) total += point[player];
  return total;
}

/** All checkers of `player`: points + bar + outside + off. Always 15 in a valid board. */
export function totalCheckers(board: BoardState, player: PlayerId): number {
  return (
    checkersOnPoints(board, player) + board.bar[player] + board.outside[player] + board.off[player]
  );
}

/**
 * Pip count: the total number of pips `player` must still move to bear off
 * all checkers. A checker on own point `p` counts `p`. A checker on the bar
 * or outside counts 25. Borne-off checkers count 0. Pinned checkers count
 * like any other checker.
 */
export function pipCount(board: BoardState, player: PlayerId, direction: Direction): number {
  let pips = (board.bar[player] + board.outside[player]) * BAR_NUMBER;
  board.points.forEach((point, index) => {
    const count = point[player];
    if (count > 0) pips += count * absoluteToOwn(index + 1, player, direction);
  });
  return pips;
}

function boardError(message: string): never {
  throw new EngineError('OUT_OF_RANGE', message);
}

/**
 * Plays one move of `player` on a board and returns the new board. The
 * turn flow uses it to show the board in the middle of a turn.
 *
 * It does not check the game rules. That is the variant's job
 * (`Variant.nextMoves`). It only does what the move says, and throws
 * `OUT_OF_RANGE` when the move does not fit the board:
 *
 * - `from`: an own point, `'bar'` or `'outside'`. A pinned checker cannot
 *   move.
 * - `to`: an own point or `'off'`.
 * - `capture: 'hit'`: the lone opponent checker on `to` goes to the bar.
 * - `capture: 'pin'`: the lone opponent checker on `to` stays, pinned.
 * - When the last own checker leaves a point where it pinned an opponent
 *   checker, the pin ends.
 */
export function applyMoveToBoard(
  board: BoardState,
  player: PlayerId,
  move: Move,
  direction: Direction,
): BoardState {
  const other = opponent(player);
  const points = board.points.map((p) => ({ ...p }));
  const bar = { ...board.bar };
  const outside = { ...board.outside };
  const off = { ...board.off };
  const at = (own: PointNumber) => {
    const point = points[ownToAbsolute(own, player, direction) - 1];
    if (point === undefined) boardError(`bad point ${own}`);
    return point;
  };

  if (move.from === 'bar' || move.from === 'outside') {
    const from = move.from === 'bar' ? bar : outside;
    if (from[player] < 1) boardError(`no ${player} checker on the ${move.from}`);
    from[player] -= 1;
  } else {
    const point = at(move.from);
    if (point[player] < 1) boardError(`no ${player} checker on point ${move.from}`);
    if (point.pinned === player) boardError(`the ${player} checker on ${move.from} is pinned`);
    point[player] -= 1;
    if (point[player] === 0 && point.pinned === other) point.pinned = null;
  }

  if (move.to === 'off') {
    off[player] += 1;
  } else {
    const point = at(move.to);
    if (move.capture === 'none') {
      if (point[other] > 0 && point.pinned !== other) {
        boardError(`point ${move.to} has ${other} checkers`);
      }
    } else if (point[other] !== 1 || point.pinned !== null) {
      boardError(`a ${move.capture} on ${move.to} needs one free ${other} checker there`);
    } else if (move.capture === 'hit') {
      point[other] = 0;
      bar[other] += 1;
    } else {
      point.pinned = other;
    }
    point[player] += 1;
  }
  return { points, bar, outside, off };
}

/**
 * The board before `move`: the reverse of `applyMoveToBoard` (#764). The
 * app uses it to show the other player's last turn to a player who comes
 * back to an online game.
 *
 * Take the moves of a turn back last first. Like `applyMoveToBoard` it
 * checks only the board, and throws `OUT_OF_RANGE` when `board` cannot be
 * the board after `move`:
 *
 * - The checker leaves `to` (or the `off` count).
 * - `capture: 'hit'`: the opponent checker comes back from the bar to `to`.
 * - `capture: 'pin'`: the pin on `to` ends.
 * - The checker comes back to `from`, the bar or `outside`. A point there
 *   that holds one free opponent checker and none of the player's: the
 *   move took the last checker off a pin, so the pin comes back.
 */
export function takeBackMove(
  board: BoardState,
  player: PlayerId,
  move: Move,
  direction: Direction,
): BoardState {
  const other = opponent(player);
  const points = board.points.map((p) => ({ ...p }));
  const bar = { ...board.bar };
  const outside = { ...board.outside };
  const off = { ...board.off };
  const at = (own: PointNumber) => {
    const point = points[ownToAbsolute(own, player, direction) - 1];
    if (point === undefined) boardError(`bad point ${own}`);
    return point;
  };

  if (move.to === 'off') {
    if (off[player] < 1) boardError(`no ${player} checker off`);
    off[player] -= 1;
  } else {
    const point = at(move.to);
    if (point[player] < 1) boardError(`no ${player} checker on point ${move.to}`);
    if (point.pinned === player) boardError(`the ${player} checker on ${move.to} is pinned`);
    point[player] -= 1;
    if (move.capture !== 'none' && point[player] !== 0) {
      boardError(`a ${move.capture} on ${move.to} leaves no other ${player} checker there`);
    }
    if (move.capture === 'hit') {
      if (point[other] !== 0 || bar[other] < 1) boardError(`no hit ${other} checker to put back`);
      bar[other] -= 1;
      point[other] = 1;
    } else if (move.capture === 'pin') {
      if (point.pinned !== other || point[other] !== 1) boardError(`no pin on ${move.to}`);
      point.pinned = null;
    }
  }

  if (move.from === 'bar' || move.from === 'outside') {
    const from = move.from === 'bar' ? bar : outside;
    from[player] += 1;
  } else {
    const point = at(move.from);
    if (point[other] > 0 && point.pinned !== other) {
      // Only a pin lets both players share a point.
      if (point[player] !== 0 || point[other] !== 1 || point.pinned !== null) {
        boardError(`point ${move.from} has ${other} checkers`);
      }
      point.pinned = other;
    }
    point[player] += 1;
  }
  return { points, bar, outside, off };
}
