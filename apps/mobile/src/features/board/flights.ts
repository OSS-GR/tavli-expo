/**
 * Checkers in the air: a move, a hit and an undo as short flights from one
 * place to another. Pure TypeScript; `FlightChecker` animates them.
 *
 * A pin (Plakoto) is a plain move: the pinned checker stays where it is and
 * the pinner lands on top. Only a hit (Portes) sends a checker to the bar.
 *
 * While a checker flies, the checker at its landing place is hidden, so the
 * player sees one checker travel, not one that jumps and one that flies.
 *
 * One checker moved with several dice (#180) flies one path: it stops on
 * each middle point on the way (`Flight.via`), one leg per die.
 */
import {
  applyMoveToBoard,
  type BoardState,
  type Direction,
  type Move,
  type PlayerId,
} from '@tavli/engine';

import {
  countIn,
  pinnedIn,
  slotOfDestination,
  slotOfOrigin,
  topCheckerKey,
  type BoardView,
} from './boardModel';
import { stackGeometry, type BoardGeometry, type ScreenPoint, type Slot } from './geometry';
import { slotTop } from './interaction';

/** Flight time of a moved checker, in ms. */
export const FLIGHT_MS = 200;
/** A hit checker leaves a moment after the hitter lands. */
export const HIT_DELAY_MS = 120;

export interface Flight {
  readonly id: string;
  readonly owner: PlayerId;
  readonly from: ScreenPoint;
  readonly to: ScreenPoint;
  /** Radius at the start and at the end (bar checkers are smaller). */
  readonly fromR: number;
  readonly toR: number;
  /** The checker (a `layoutBoard` key) to hide until this flight lands. */
  readonly hide: string | null;
  readonly delay: number;
  /**
   * Stops on the way, in order (a move with several dice). The flight has
   * one leg per stop, plus the last one.
   */
  readonly via?: readonly { readonly x: number; readonly y: number; readonly r: number }[];
  /**
   * Not drawn for this long after it starts (a whole turn, #255): the
   * checker waits where an earlier flight lands, and that one is still in
   * the air. Without it, one checker shows twice.
   */
  readonly hiddenMs?: number;
  /**
   * The time of one leg, in ms. Default `FLIGHT_MS`. The other player's
   * turn online flies slower (`REMOTE_FLIGHT_MS`, #348).
   */
  readonly legMs?: number;
}

/** How long a flight is in the air: one leg (`legMs`, default `FLIGHT_MS`) per stop, plus one. */
export function flightMs(flight: Flight): number {
  'worklet';
  return (flight.legMs ?? FLIGHT_MS) * (1 + (flight.via?.length ?? 0));
}

/** When the last of `flights` lands, in ms from their start. 0 for none. */
export function flightsEndMs(flights: readonly Flight[]): number {
  return flights.reduce((end, f) => Math.max(end, f.delay + flightMs(f)), 0);
}

/** The key of the top checker of a slot, if it is a drawn checker that only this flight brings. */
function hideKey(geo: BoardGeometry, slot: Slot, count: number): string | null {
  if (count > geo.layout.checker.maxVisible) return null;
  return topCheckerKey(geo, slot, count);
}

/** The checker of a blot that is hit: the first checker of the point. */
function blotOf(geo: BoardGeometry, slot: Slot) {
  const { centers, radius } = stackGeometry(geo, slot, 1);
  const c = centers[0];
  return c ? { x: c.x, y: c.y, r: radius } : null;
}

export interface MoveFlightOptions {
  /** Id prefix; each flight gets `<id>:<n>`. */
  readonly id: string;
  /** Start of the moved checker (a drop point). Default: its place on `before`. */
  readonly from?: ScreenPoint;
  /** `true` when `move` is taken back: `before` has it played, `after` does not. */
  readonly undo?: boolean;
}

/**
 * The flights that show `move` (or its undo) on screen: the moved checker,
 * plus the hit checker going to (or coming back from) the bar.
 */
export function moveFlights(
  geo: BoardGeometry,
  view: BoardView,
  mover: PlayerId,
  move: Move,
  before: BoardState,
  after: BoardState,
  options: MoveFlightOptions,
): Flight[] {
  const undo = options.undo === true;
  const origin = slotOfOrigin(move.from, mover, view);
  const destination = slotOfDestination(move.to, mover, view);
  // An undo flies the checker back: from the destination to the origin.
  const start = undo ? destination : origin;
  const end = undo ? origin : destination;
  // A pinned checker (Plakoto) under a stack moves the stack along a little.
  const from = slotTop(geo, start, countIn(before, start, view), pinnedIn(before, start, view));
  const endCount = countIn(after, end, view);
  const to = slotTop(geo, end, endCount, pinnedIn(after, end, view));
  const flights: Flight[] = [];
  if (from && to) {
    flights.push({
      id: `${options.id}:0`,
      owner: mover,
      from: options.from ?? from,
      to,
      fromR: from.r,
      toR: to.r,
      hide: hideKey(geo, end, endCount),
      delay: 0,
    });
  }
  if (move.capture === 'hit' && destination.kind === 'point') {
    const victim: PlayerId = mover === 'white' ? 'black' : 'white';
    const bar = slotOfOrigin('bar', victim, view);
    const blot = blotOf(geo, destination);
    if (undo) {
      // The hit checker comes back from the bar to its point.
      const fromBar = slotTop(geo, bar, countIn(before, bar, view));
      if (fromBar && blot) {
        flights.push({
          id: `${options.id}:1`,
          owner: victim,
          from: fromBar,
          to: blot,
          fromR: fromBar.r,
          toR: blot.r,
          hide: hideKey(geo, destination, 1),
          delay: 0,
        });
      }
    } else {
      const barCount = countIn(after, bar, view);
      const toBar = slotTop(geo, bar, barCount);
      if (toBar && blot) {
        flights.push({
          id: `${options.id}:1`,
          owner: victim,
          from: blot,
          to: toBar,
          fromR: blot.r,
          toR: toBar.r,
          hide: hideKey(geo, bar, barCount),
          delay: HIT_DELAY_MS,
        });
      }
    }
  }
  return flights;
}

export interface PathFlightOptions extends MoveFlightOptions {
  /** The engine's movement direction (to replay the steps on the board). */
  readonly direction: Direction;
}

/**
 * The flights that show one checker moved with several dice (#180), or
 * their undo: one flight for the checker, through each middle point, and
 * one for each checker hit on the way.
 *
 * `before` is the board before the first step. For an undo, that is the
 * board after the undo. The steps are replayed on it with the
 * engine's `applyMoveToBoard`, so every leg starts and ends where the
 * checker is drawn at that moment.
 *
 * A checker hit on a middle point leaves when the mover gets there (one
 * leg later per step). On an undo it comes back as the mover passes.
 */
export function pathFlights(
  geo: BoardGeometry,
  view: BoardView,
  mover: PlayerId,
  steps: readonly Move[],
  before: BoardState,
  options: PathFlightOptions,
): Flight[] {
  const undo = options.undo === true;
  const boards: BoardState[] = [before];
  for (const step of steps) {
    boards.push(
      applyMoveToBoard(boards[boards.length - 1] as BoardState, mover, step, options.direction),
    );
  }
  // Each step as its own flights, in the order the checker flies them.
  const order = steps.map((_, i) => (undo ? steps.length - 1 - i : i));
  const legs: Flight[] = [];
  const others: Flight[] = [];
  order.forEach((i, leg) => {
    const step = steps[i] as Move;
    const start = boards[undo ? i + 1 : i] as BoardState;
    const end = boards[undo ? i : i + 1] as BoardState;
    const parts = moveFlights(geo, view, mover, step, start, end, {
      id: `${options.id}:${leg}`,
      ...(leg === 0 && options.from ? { from: options.from } : {}),
      ...(undo ? { undo: true } : {}),
    });
    // `moveFlights` names the moved checker `<id>:0` and a hit checker `<id>:1`.
    for (const f of parts) {
      if (f.id.endsWith(':0')) legs.push(f);
      else others.push({ ...f, delay: f.delay + leg * FLIGHT_MS });
    }
  });
  const first = legs[0];
  const last = legs[legs.length - 1];
  if (first === undefined || last === undefined) return others;
  const checker: Flight = {
    id: `${options.id}:0`,
    owner: mover,
    from: first.from,
    to: last.to,
    fromR: first.fromR,
    toR: last.toR,
    hide: last.hide,
    delay: 0,
    via: legs.slice(0, -1).map((f) => ({ x: f.to.x, y: f.to.y, r: f.toR })),
  };
  return [checker, ...others.map((f, n) => ({ ...f, id: `${options.id}:hit${n}` }))];
}

/**
 * How much slower the other player's turn plays online than a move on the
 * phone (#348): a quarter slower, so the player can follow it. It scales
 * the flight, the hit delay and the pause between moves.
 */
export const REMOTE_PACE = 1.25;
/** Flight time of a checker in a turn that arrives whole (online), in ms. */
export const REMOTE_FLIGHT_MS = FLIGHT_MS * REMOTE_PACE;
/** The hit checker of such a turn leaves this long after the hitter starts. */
export const REMOTE_HIT_DELAY_MS = HIT_DELAY_MS * REMOTE_PACE;
/** The pause between two moves of a turn that arrives whole (online, #255). */
export const TURN_MOVE_GAP_MS = 100 * REMOTE_PACE;

/** When move `i` (from 0) of a turn that arrives whole starts to fly, in ms. */
export function turnMoveDelay(i: number): number {
  return i * (REMOTE_FLIGHT_MS + TURN_MOVE_GAP_MS);
}

/**
 * The flights of a whole turn that arrives at once: the other player's
 * turn in an online game (#255). It plays at `REMOTE_PACE` (#348): each
 * checker flies `REMOTE_FLIGHT_MS`, and the moves fly one after the
 * other, each `REMOTE_FLIGHT_MS + TURN_MOVE_GAP_MS` after the one before. Until its turn
 * comes, a checker waits at its start. A checker that moves again (a
 * double) waits where its last flight lands: it stays hidden until that
 * flight is down (`hiddenMs`). `before` is the board before the first
 * move; the moves are replayed on it with the engine's `applyMoveToBoard`.
 *
 * With `undo` (the other player took moves back, #374), the moves fly
 * back the same way, the last one first, and `before` is the board after
 * the undo (as for `pathFlights`).
 */
export function turnFlights(
  geo: BoardGeometry,
  view: BoardView,
  mover: PlayerId,
  moves: readonly Move[],
  before: BoardState,
  options: PathFlightOptions,
): Flight[] {
  const undo = options.undo === true;
  const boards: BoardState[] = [before];
  for (const move of moves) {
    boards.push(
      applyMoveToBoard(boards[boards.length - 1] as BoardState, mover, move, options.direction),
    );
  }
  const flights: Flight[] = [];
  moves.forEach((_, leg) => {
    const i = undo ? moves.length - 1 - leg : leg;
    const move = moves[i] as Move;
    const start = boards[undo ? i + 1 : i] as BoardState;
    const end = boards[undo ? i : i + 1] as BoardState;
    const delay = turnMoveDelay(leg);
    const earlier = flights.length;
    for (const f of moveFlights(geo, view, mover, move, start, end, {
      id: `${options.id}:${leg}`,
      ...(undo ? { undo: true } : {}),
    })) {
      // `moveFlights` paces a move as on the phone: scale it (a hit's delay).
      const flight = { ...f, delay: f.delay * REMOTE_PACE + delay, legMs: REMOTE_FLIGHT_MS };
      const lands = landsAt(flights.slice(0, earlier), flight);
      flights.push(lands === null ? flight : { ...flight, hiddenMs: lands });
    }
  });
  return flights;
}

/**
 * When the last of `earlier` that lands where `flight` starts is down (ms
 * from the start), or `null` when none does.
 */
function landsAt(earlier: readonly Flight[], flight: Flight): number | null {
  let down: number | null = null;
  for (const e of earlier) {
    const same =
      e.owner === flight.owner &&
      Math.abs(e.to.x - flight.from.x) < 0.5 &&
      Math.abs(e.to.y - flight.from.y) < 0.5;
    if (same) down = Math.max(down ?? 0, e.delay + flightMs(e));
  }
  return down;
}

/**
 * `flights` starting `ms` later. Until then each checker waits at its
 * start, so the board shows the turn's start first (the catch-up, #764).
 */
export function delayFlights(flights: readonly Flight[], ms: number): Flight[] {
  return flights.map((f) => ({
    ...f,
    delay: f.delay + ms,
    ...(f.hiddenMs !== undefined ? { hiddenMs: f.hiddenMs + ms } : {}),
  }));
}
