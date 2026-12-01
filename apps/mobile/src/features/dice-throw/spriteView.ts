/**
 * Which pre-rendered die body to draw for a turn, and how (3D dice, sprite
 * renderer). See `packages/themes/tools/carved-walnut/build_dice.py`.
 *
 * A die with no pips looks the same after any of the cube's 48 turns and
 * mirrors, and the sprites are lit straight down the view, so they look the
 * same after any turn about it. The sheet holds one body per view direction
 * in one 48th of the sphere (x ≥ y ≥ z ≥ 0, in die space). For a turn `q`:
 *
 * 1. `d`, the direction to the viewer in die space, goes into that 48th by
 *    a signed swap of axes `s` (a cube symmetry).
 * 2. The nearest sprite was rendered at turn `R0`.
 * 3. The cube at `q` is the cube at `q·sᵀ`, which is `M·R0` with `M` a turn
 *    (or mirror) about the view axis, up to the grid's few degrees. Its 2D
 *    part is how to draw the sprite.
 *
 * Pure worklets: `SpriteDie` reads it on the UI thread every frame.
 */
import { UP, rotate, type Quat } from './dieOrientation';

export interface SpriteSheet {
  /** Pixels per sprite, across. */
  readonly tile: number;
  /** Die sizes across one sprite. */
  readonly extent: number;
  /** Sprites per atlas row. */
  readonly columns: number;
  /** `d`: the view direction (die space); `r`: the turn it was rendered at, rows. */
  readonly sprites: readonly { readonly d: readonly number[]; readonly r: readonly number[] }[];
}

export interface SpritePick {
  /** The sprite's place in the sheet. */
  readonly index: number;
  /** The 2D map, rows: sprite (die sizes, around the middle) to die space. */
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
}

/** The turn `q` as a matrix, rows. */
function matrixOf(q: Quat): number[] {
  'worklet';
  const x = rotate(q, [1, 0, 0]);
  const y = rotate(q, [0, 1, 0]);
  const z = rotate(q, [0, 0, 1]);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

export function pickSprite(q: Quat, sheet: SpriteSheet): SpritePick {
  'worklet';
  const rq = matrixOf(q);
  // The viewer in die space: qᵀ·UP.
  const view = [
    rq[0]! * UP[0] + rq[3]! * UP[1] + rq[6]! * UP[2],
    rq[1]! * UP[0] + rq[4]! * UP[1] + rq[7]! * UP[2],
    rq[2]! * UP[0] + rq[5]! * UP[1] + rq[8]! * UP[2],
  ];
  // s: row k takes axis p[k] with its sign, so s·view = |view| sorted down.
  const p = [0, 1, 2].sort((i, j) => Math.abs(view[j]!) - Math.abs(view[i]!));
  const sign = view.map((v) => (v < 0 ? -1 : 1));
  const s = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 0; k < 3; k += 1) s[k * 3 + p[k]!] = sign[p[k]!]!;
  const dv = [Math.abs(view[p[0]!]!), Math.abs(view[p[1]!]!), Math.abs(view[p[2]!]!)];

  let index = 0;
  let best = -2;
  sheet.sprites.forEach((sp, i) => {
    const dot = dv[0]! * sp.d[0]! + dv[1]! * sp.d[1]! + dv[2]! * sp.d[2]!;
    if (dot > best) {
      best = dot;
      index = i;
    }
  });
  const r0 = sheet.sprites[index]!.r;

  // M = Rq·sᵀ·R0ᵀ; only its top-left 2×2 matters.
  const m = (row: number, col: number) => {
    let sum = 0;
    for (let k = 0; k < 3; k += 1) {
      // (Rq·sᵀ)[row][k] = Σj Rq[row][j]·s[k][j]
      let rs = 0;
      for (let j = 0; j < 3; j += 1) rs += rq[row * 3 + j]! * s[k * 3 + j]!;
      sum += rs * r0[col * 3 + k]!;
    }
    return sum;
  };
  const a = m(0, 0);
  const b = m(0, 1);
  const c = m(1, 0);
  const d = m(1, 1);
  // The nearest sprite is a few degrees off: keep only the turn or mirror.
  if (a * d - b * c >= 0) {
    const t = Math.atan2(c - b, a + d);
    return { index, a: Math.cos(t), b: -Math.sin(t), c: Math.sin(t), d: Math.cos(t) };
  }
  const t = Math.atan2(c + b, a - d);
  return { index, a: Math.cos(t), b: Math.sin(t), c: Math.sin(t), d: -Math.cos(t) };
}
