/**
 * Stacks and flights of the 3D board try-out, as pure helpers.
 *
 * - Towers: the flat board shows at most 5 checkers on a point and a count
 *   badge (`layoutBoard`). On the 3D board the checkers past the fifth stand
 *   on the fifth, one layer each, and the game board shows the same badge
 *   over the top one (`BoardMarks3D`): seen from above, a tower's height
 *   does not show.
 * - Arcs: a checker that travels flies in an arc high enough to clear the
 *   stacks on its way, and the frame and hinges when it changes halves.
 */
import type { PlayerId } from '@tavli/engine';

import type { BoardPicture } from '@/features/board/boardModel';

/** Where one checker rests: on the board (layer 0) or on the checker below. */
export interface RestPlace {
  readonly x: number;
  readonly y: number;
  readonly owner: PlayerId;
  /** 0 on the wood, 1 on the checker under it, and so on. */
  readonly layer: number;
}

/** The checkers past the fifth on each point, standing on the fifth (keys `<slot>:<n>`). */
export function towerPlaces(picture: BoardPicture): Map<string, RestPlace> {
  const places = new Map<string, RestPlace>();
  for (const badge of picture.badges) {
    const shown = picture.checkers.filter((c) => c.key.startsWith(`${badge.key}:`));
    const top = shown[shown.length - 1];
    if (!top) continue;
    for (let i = 0; i < badge.count - shown.length; i += 1) {
      places.set(`${badge.key}:${shown.length + i}`, {
        x: top.x,
        y: top.y,
        owner: top.owner,
        layer: i + 1,
      });
    }
  }
  return places;
}

/** The key of the checker on top at `key`'s place: the tower's top, or `key`. */
export function topKeyOf(key: string, keys: Iterable<string>): string {
  const cut = key.lastIndexOf(':');
  const slot = key.slice(0, cut);
  const n = Number(key.slice(cut + 1));
  if (!Number.isInteger(n)) return key;
  let top = key;
  let best = n;
  for (const k of keys) {
    if (!k.startsWith(`${slot}:`)) continue;
    const m = Number(k.slice(slot.length + 1));
    if (Number.isInteger(m) && m > best) {
      best = m;
      top = k;
    }
  }
  return top;
}

/** A short hop between two near points; long flights go higher, up to `ARC_MAX`. */
export const ARC_MIN = 18;
export const ARC_PER_PT = 0.3;
export const ARC_MAX = 70;

/**
 * How high above its path a checker flies at the middle of a trip of `trip`
 * board points. `clear` is the least height that passes over what stands
 * between (the frame between the halves, a tray's wall).
 */
export function arcPeak(trip: number, clear = 0): number {
  return Math.max(ARC_MIN, clear, Math.min(ARC_MAX, trip * ARC_PER_PT));
}

/**
 * The hop when `away` of the `trip` is still to go: 0 at both ends, and at
 * full height over the middle 3/4 of the trip, so a frame near one end is
 * cleared too (the checker eases out fast and lands slowly).
 */
export function arcHop(peak: number, trip: number, away: number): number {
  if (trip <= 0) return 0;
  const f = Math.min(1, Math.max(0, 1 - away / trip));
  return peak * Math.min(1, 12 * f * (1 - f));
}
