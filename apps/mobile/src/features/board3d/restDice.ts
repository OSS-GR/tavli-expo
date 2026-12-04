/**
 * Where the 3D dice rest once thrown, and how they look as the turn goes on:
 * the 2D dice row's rules (`DiceRow`, `diceMotion.ts`). A played die fades,
 * a die no legal turn can play fades less and gets a slash, and a double
 * shows its two rolled dice, then splits into four in a 2 x 2 grid.
 * Pure: no three.js here.
 */
import { boardDiceBox } from '@/features/board/boardDice';
import { dicePlaces, doublePlaces, LOST_OPACITY, USED_OPACITY } from '@/features/board/diceMotion';
import type { BoardGeometry } from '@/features/board/geometry';
import type { DieView } from '@/features/game/gameStore';

/** One die's rest place, in board points (`z` is the board's y). */
export interface RestDie {
  readonly x: number;
  readonly z: number;
  /** The die's edge, in board points. */
  readonly size: number;
}

/** Is this roll a double? */
export function isDouble(values: readonly [number, number]): boolean {
  return values[0] === values[1];
}

/**
 * Where each die rests. A plain roll: its two dice. A double: its two rolled
 * dice side by side (the throw lands them there), or after `split` the four
 * of the grid, the rolled dice on the top row and their copies under them.
 */
export function restDice(geo: BoardGeometry, double: boolean, split: boolean): RestDie[] {
  const box = boardDiceBox(geo, double ? 4 : 2);
  const at = (p: { x: number; y: number; size: number }): RestDie => ({
    x: box.left + p.x,
    z: box.top + p.y,
    size: p.size,
  });
  if (!double) return dicePlaces(2, box.size).places.map(at);
  const places = doublePlaces(box.size, box.pairSize);
  return split ? places.grid.map(at) : places.pair.map(at);
}

/** How opaque a die is drawn: the 2D row's fades. */
export function dieOpacity(die: DieView | undefined): number {
  if (!die) return 1;
  return die.lost ? LOST_OPACITY : die.used ? USED_OPACITY : 1;
}

/**
 * The game's dice views in the order of the 3D dice. `diceView` lists the
 * dice highest first (`diceMoves`), while die `i` on the board shows the
 * roll's `values[i]`, so each die takes the view of its own value. A
 * double's four views keep their order.
 */
export function viewsByDie(
  values: readonly [number, number],
  views: readonly DieView[],
): DieView[] {
  if (isDouble(values) || views.length !== 2) return [...views];
  const pool = [...views];
  return values.map((value) => {
    const i = pool.findIndex((v) => v.value === value);
    return i < 0 ? pool.shift()! : pool.splice(i, 1)[0]!;
  });
}
