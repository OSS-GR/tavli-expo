/**
 * The 3D try-out moves checkers freely, without the game's turns or dice:
 * any top checker to any point, the bar or its own tray. Pure.
 *
 * - A checker goes to an empty point, its own point, or a point with one
 *   opposing checker (a hit: that one goes to the bar).
 * - Never onto two or more opposing checkers, never onto the bar, and only
 *   into the mover's own tray.
 */
import type { BoardState, PlayerId } from '@tavli/engine';

import { absoluteOfLayout, sideOf, type BoardView } from '@/features/board/boardModel';
import { sameSlot, type Slot } from '@/features/board/geometry';

const other = (p: PlayerId): PlayerId => (p === 'white' ? 'black' : 'white');

export function sandboxMove(
  board: BoardState,
  from: Slot,
  to: Slot,
  owner: PlayerId,
  view: BoardView,
): BoardState | null {
  if (sameSlot(from, to)) return null;
  // Mutable copies (the engine's types are read-only).
  const points = board.points.map((p) => ({ white: p.white, black: p.black, pinned: p.pinned }));
  const bar = { white: board.bar.white, black: board.bar.black };
  const off = { white: board.off.white, black: board.off.black };

  if (from.kind === 'point') {
    const p = points[absoluteOfLayout(from.index, view) - 1]!;
    if (p[owner] === 0) return null;
    p[owner] -= 1;
  } else if (from.kind === 'bar') {
    if (bar[owner] === 0) return null;
    bar[owner] -= 1;
  } else {
    if (off[owner] === 0) return null;
    off[owner] -= 1;
  }

  if (to.kind === 'bar') return null;
  if (to.kind === 'tray') {
    if (to.side !== sideOf(owner, view)) return null;
    off[owner] += 1;
  } else {
    const p = points[absoluteOfLayout(to.index, view) - 1]!;
    const them = other(owner);
    if (p[them] >= 2) return null;
    if (p[them] === 1) {
      p[them] = 0;
      bar[them] += 1;
    }
    p[owner] += 1;
  }
  return { ...board, points, bar, off };
}
