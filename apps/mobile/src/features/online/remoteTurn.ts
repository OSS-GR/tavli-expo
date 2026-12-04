/**
 * The other player's turn in an online game (#255). Pure.
 *
 * Their turn ends in one view: `game.lastTurn` holds its moves, and the
 * board already shows the end. The screen flies the moves from the board
 * of the view before. That works only when the view before is that turn
 * so far: their roll, the turn before it when the view of the roll was
 * missed (#355), or their draft (#374). So `remoteTurn` replays the moves
 * on it with the engine's `applyMoveToBoard` and checks that they end on
 * the new board. Moves the draft showed already do not fly again. Anything
 * else (a new game, a missed view, a turn of yours) gives `null`: the
 * board just shows the new position. So does a view with no new turn: a
 * skipped turn (#728) keeps `lastTurn`, so only a higher turn number says
 * a turn ended. A move that does not fit the board gives `null` too, never
 * an engine error (#762).
 *
 * Coming back (#764): when the screen opens on the other player's turn,
 * or a view comes while the app is away, there is no view before.
 * `catchUpTurn` then rebuilds the board before their last turn from the
 * view alone (`takeBackMove`), and `remoteTurnDecides` says when
 * `remoteTurn` gave the answer already. The phone keeps the last turn it
 * showed (`seenTurns.ts`), so a turn flies only once.
 *
 * Live moves (#374): while they move, each draft adds or takes back moves
 * on the same view. `remoteSteps` gives those too: the new moves fly from
 * the board before, and the moves taken back fly back, the last one first.
 */
import {
  applyMoveToBoard,
  currentBoard,
  takeBackMove,
  type BoardState,
  type GameFlow,
  type GamePhase,
  type MatchFlow,
  type Move,
  type PlayerId,
} from '@tavli/engine';

export interface RemoteTurn {
  readonly player: PlayerId;
  readonly moves: readonly Move[];
  /** The board before the first move. */
  readonly before: BoardState;
}

const SIDES = ['white', 'black'] as const;

/** Field by field: a view that crossed the network may list its keys in another order. */
function sameBoard(a: BoardState, b: BoardState): boolean {
  if (a.points.length !== b.points.length) return false;
  const pointsMatch = a.points.every((p, i) => {
    const q = b.points[i];
    return q !== undefined && p.white === q.white && p.black === q.black && p.pinned === q.pinned;
  });
  return (
    pointsMatch &&
    SIDES.every(
      (side) =>
        a.bar[side] === b.bar[side] &&
        a.off[side] === b.off[side] &&
        a.outside[side] === b.outside[side],
    )
  );
}

/** The same move: a view that crossed the network may add or drop fields. */
function sameMove(a: Move, b: Move): boolean {
  return a.from === b.from && a.to === b.to && a.die === b.die;
}

/** True when `start` is the first moves of `moves`. */
function startsWith(moves: readonly Move[], start: readonly Move[]): boolean {
  return start.length <= moves.length && start.every((move, i) => sameMove(move, moves[i] as Move));
}

/**
 * The board after `moves`, or `null` when a move does not fit the board
 * (the engine throws then). A flight is only for show: a turn that does
 * not fit must never break the screen (Sentry TAVLI-EXPO-3, #762).
 */
function replay(
  board: BoardState,
  game: GameFlow,
  player: PlayerId,
  moves: readonly Move[],
): BoardState | null {
  const direction = game.state.rules.movement.direction;
  let end = board;
  try {
    for (const move of moves) end = applyMoveToBoard(end, player, move, direction);
  } catch {
    return null;
  }
  return end;
}

/** True when `replay` gives a board and it is `end`. */
function endsOn(start: BoardState | null, end: BoardState): boolean {
  return start !== null && sameBoard(start, end);
}

/** Phases of a turn that has its roll. */
const IN_TURN: ReadonlySet<GamePhase> = new Set(['moving', 'awaiting-confirm']);

/** The turn of the other player that leads from `before` to `after`, or `null`. */
export function remoteTurn(before: MatchFlow, after: MatchFlow, me: PlayerId): RemoteTurn | null {
  const last = after.game.lastTurn;
  if (last === null || last.player === me || last.moves.length === 0) return null;
  const begun = IN_TURN.has(before.game.phase) || before.game.phase === 'awaiting-roll';
  if (!begun || before.game.state.toMove !== last.player) return null;
  // A turn ended between the two views only if the turn number went up. A
  // skipped turn (#728) keeps `lastTurn`: after it, the same player rolls
  // again, and their last turn is on the board already. It must not fly again.
  if (after.game.state.turnNumber <= before.game.state.turnNumber) return null;
  const end = currentBoard(after.game);
  // Their draft showed the first moves already (#374): only the rest flies.
  const shown = before.game.played;
  if (shown.length > 0 && startsWith(last.moves, shown)) {
    const start = currentBoard(before.game);
    const moves = last.moves.slice(shown.length);
    if (endsOn(replay(start, after.game, last.player, moves), end)) {
      return moves.length === 0 ? null : { player: last.player, moves, before: start };
    }
  }
  // The whole turn, from its start (with no draft, the board before).
  const start = before.game.state.board;
  if (!endsOn(replay(start, after.game, last.player, last.moves), end)) return null;
  return { player: last.player, moves: last.moves, before: start };
}

/** What flies between two flows of the other player's turn. */
export interface RemoteSteps extends RemoteTurn {
  /**
   * True when they took the moves back (#374): the moves fly back, the
   * last one first, and `before` is the board after the undo.
   */
  readonly undo: boolean;
}

/**
 * The other player's draft (#374) between two flows of the same turn:
 * moves added on top, or moves taken back. `null` for anything else.
 */
function draftSteps(before: GameFlow, after: GameFlow, me: PlayerId): RemoteSteps | null {
  const player = after.state.toMove;
  if (player === me || before.state.toMove !== player) return null;
  if (!IN_TURN.has(before.phase) || !IN_TURN.has(after.phase)) return null;
  if (before.state.turnNumber !== after.state.turnNumber) return null;
  if (!sameBoard(before.state.board, after.state.board)) return null;
  const was = before.played;
  const now = after.played;
  if (now.length > was.length && startsWith(now, was)) {
    return { player, moves: now.slice(was.length), before: currentBoard(before), undo: false };
  }
  if (now.length < was.length && startsWith(was, now)) {
    return { player, moves: was.slice(now.length), before: currentBoard(after), undo: true };
  }
  return null;
}

/**
 * What of the other player's turn flies from `before` to `after`: the end
 * of their turn (`remoteTurn`), or a step of their draft (#374). `null`
 * when nothing flies.
 */
export function remoteSteps(before: MatchFlow, after: MatchFlow, me: PlayerId): RemoteSteps | null {
  const turn = remoteTurn(before, after, me);
  if (turn !== null) return { ...turn, undo: false };
  if (before.match.games.length !== after.match.games.length) return null;
  return draftSteps(before.game, after.game, me);
}

/**
 * True when `remoteTurn` is the one to say whether the turn of `after`
 * flies: `before` is that turn of the other player (their roll, or their
 * draft) and the turn ended between the two flows. Its `null` is then an
 * answer, not a gap: a turn their draft showed whole (#374) must not fly
 * again as a catch-up (#764).
 */
export function remoteTurnDecides(before: MatchFlow, after: MatchFlow): boolean {
  const last = after.game.lastTurn;
  if (last === null) return true;
  if (before.match.games.length !== after.match.games.length) return false;
  const begun = IN_TURN.has(before.game.phase) || before.game.phase === 'awaiting-roll';
  return (
    begun &&
    before.game.state.toMove === last.player &&
    after.game.state.turnNumber > before.game.state.turnNumber
  );
}

/** A short text hash (FNV-1a), so a saved mark stays small. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * A mark for the last turn that `flow` shows (#764), or `null` when it
 * shows none: the game number, the turn and the board it ended on. The
 * phone keeps the mark of the last turn it showed for each game, so the
 * same turn never flies twice.
 */
export function shownTurnMark(flow: MatchFlow): string | null {
  const last = flow.game.lastTurn;
  if (last === null) return null;
  const board = flow.game.state.board;
  const points = board.points.map((p) => `${p.white}.${p.black}.${p.pinned ?? ''}`).join(',');
  const sides = SIDES.map((s) => `${board.bar[s]}.${board.off[s]}.${board.outside[s]}`).join(',');
  const moves = last.moves.map((m) => `${m.from}>${m.to}:${m.die}${m.capture}`).join(',');
  const turn = `${last.player}:${last.dice.join('-')}:${moves}`;
  return `${flow.match.games.length}:${hash(`${turn}|${points}|${sides}`)}`;
}

/** Phases where the board shows the end of the last turn, with no draft on it. */
const AT_TURN_END: ReadonlySet<GamePhase> = new Set(['awaiting-roll', 'moving']);

/**
 * The other player's last turn, rebuilt from `flow` alone (#764): for a
 * player who comes back to an online game (the app was closed, a push
 * opened it, the screen was not open). Its moves are taken back from the
 * board with the engine's `takeBackMove`, last first, and played forward
 * again: they must land on the board `flow` shows, or nothing flies.
 *
 * `null` when there is nothing to show: no last turn, your own turn, a
 * pass, a game that is over, a draft on the board, or dice you rolled
 * already (you saw the board then).
 */
export function catchUpTurn(flow: MatchFlow, me: PlayerId): RemoteTurn | null {
  const { game } = flow;
  const last = game.lastTurn;
  if (last === null || last.player === me || last.moves.length === 0) return null;
  if (game.result !== null || !AT_TURN_END.has(game.phase) || game.played.length > 0) return null;
  if (game.phase === 'moving' && game.state.toMove === me) return null;
  const end = game.state.board;
  const direction = game.state.rules.movement.direction;
  let start = end;
  try {
    for (const move of [...last.moves].reverse()) {
      start = takeBackMove(start, last.player, move, direction);
    }
  } catch {
    return null;
  }
  if (!endsOn(replay(start, game, last.player, last.moves), end)) return null;
  return { player: last.player, moves: last.moves, before: start };
}
