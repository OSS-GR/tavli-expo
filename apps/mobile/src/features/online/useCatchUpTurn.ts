/**
 * The catch-up flight (#764): the other player's last turn flies once for
 * a player who comes back to an online game and did not see it. See
 * `catchUpTurn` (`remoteTurn.ts`) for the turn and `seenTurns.ts` for the
 * once-only list.
 *
 * A turn is a candidate only when the screen could not fly it the usual
 * way (`remoteSteps`):
 *
 * - the first flow the screen shows (it opened: from Home, a push, a
 *   link, or after the app started again);
 * - a flow that does not follow the other player's turn
 *   (`remoteTurnDecides`): views were missed;
 * - a flow that came while the app was away (`appInFront`):
 *   the screen flies nothing then, so the turn waits for the return. A
 *   turn whose moves the draft showed whole before the app went away
 *   (#374) is no candidate.
 *
 * Every other flow keeps its turn as seen, flown or not. A candidate
 * flies only when the board is ready (`ready`: measured, no intro, not
 * paused or covered) and the app is in front, and only while the flow is
 * still the one it was found on.
 */
import { type MatchFlow, type PlayerId } from '@tavli/engine';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  catchUpTurn,
  remoteTurn,
  remoteTurnDecides,
  shownTurnMark,
  type RemoteTurn,
} from './remoteTurn';
import { seenTurns } from './seenTurns';

interface Pending {
  readonly flow: MatchFlow;
  readonly turn: RemoteTurn;
  readonly mark: string;
}

/**
 * True unless the app is away: in the background, or `inactive` (iOS: the
 * app switcher, Control Center). An unknown state counts as in front.
 */
export function appInFront(): boolean {
  const state: unknown = AppState.currentState;
  return state !== 'background' && state !== 'inactive';
}

function useAppInFront(): boolean {
  const [front, setFront] = useState(appInFront);
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => setFront(appInFront()));
    return () => sub.remove();
  }, []);
  return front;
}

export interface CatchUpOptions {
  readonly flow: MatchFlow;
  /** Your side; `null` turns it off (not an online game). */
  readonly me: PlayerId | null;
  /** Names the game (`online:<gameId>`). */
  readonly matchKey: string;
  /** The board can show a flight now. */
  readonly ready: boolean;
  /** Flies the turn. */
  readonly fly: (turn: RemoteTurn) => void;
}

/** True when the last turn of `after` is a catch-up candidate (see the file header). */
export function catchUpCandidate(
  before: MatchFlow | null,
  after: MatchFlow,
  me: PlayerId,
  away: boolean,
): boolean {
  if (before === null) return true;
  if (!remoteTurnDecides(before, after)) return true;
  return away && remoteTurn(before, after, me) !== null;
}

export function useCatchUpTurn({ flow, me, matchKey, ready, fly }: CatchUpOptions): void {
  const shownBefore = useRef<MatchFlow | null>(null);
  // The turn that waits to fly, with the flow it was found on.
  const pending = useRef<Pending | null>(null);
  const front = useAppInFront();

  const flyPending = useEffectEvent(() => {
    const waiting = pending.current;
    if (waiting === null || waiting.flow !== flow || !ready || !appInFront()) return;
    pending.current = null;
    seenTurns().mark(matchKey, waiting.mark);
    fly(waiting.turn);
  });
  const note = useEffectEvent((before: MatchFlow | null, after: MatchFlow, side: PlayerId) => {
    // A newer flow: the old candidate is gone (this flow decides now).
    pending.current = null;
    const mark = shownTurnMark(after);
    if (mark === null) return;
    const seen = seenTurns();
    if (seen.seen(matchKey, mark)) return;
    const candidate = catchUpCandidate(before, after, side, !appInFront());
    const turn = candidate ? catchUpTurn(after, side) : null;
    if (turn === null) {
      seen.mark(matchKey, mark);
      return;
    }
    pending.current = { flow: after, turn, mark };
  });
  useLayoutEffect(() => {
    if (me === null) return;
    const before = shownBefore.current;
    if (before === flow) return;
    shownBefore.current = flow;
    note(before, flow, me);
  }, [flow, me]);
  // It flies once the board is ready and the app is in front: now, or
  // when one of them changes.
  useEffect(() => {
    flyPending();
  }, [flow, ready, front]);
}
