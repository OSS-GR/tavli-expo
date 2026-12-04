/**
 * The 3D turn of a thrown die (3D dice prototype). A `ThrowPlan` already
 * says where each die goes; this adds how it tumbles on the way, as one
 * quaternion per sample.
 *
 * 1. Roll: each sample turns the die about the axis at right angles to its
 *    path, by how far it went (one quarter turn per `faceEvery` die sizes,
 *    the same pace the 2D faces change at), plus the plan's spin in the plane.
 * 2. Land: the face nearest the top at the end turns flat, at the theme's
 *    tilt. The fix is spread over the end of the throw, so nothing jumps.
 * 3. Number: the faces get their numbers last, so the rolled value is on top
 *    (the dice were rolled first; the path only shows it).
 *
 * World axes: x to the right, y down the screen, z into the board. Up, to the
 * viewer, is -z. The view is straight down (orthographic). Pure and
 * deterministic: the same plan gives the same turn.
 */
import { THROW_TUNING, type DieTrack, type ThrowPlan } from './throwPath';

/** A rotation as a unit quaternion `[w, x, y, z]`. */
export type Quat = readonly [number, number, number, number];
export type Vec3 = readonly [number, number, number];

export const IDENTITY: Quat = [1, 0, 0, 0];
/** Toward the viewer. */
export const UP: Vec3 = [0, 0, -1];

export function quatMul(a: Quat, b: Quat): Quat {
  'worklet';
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

export function quatConj(q: Quat): Quat {
  'worklet';
  return [q[0], -q[1], -q[2], -q[3]];
}

export function quatNormalize(q: Quat): Quat {
  'worklet';
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** A turn by `angle` radians about `axis` (any length but zero). */
export function quatAxisAngle(axis: Vec3, angle: number): Quat {
  const n = Math.hypot(axis[0], axis[1], axis[2]);
  if (n === 0 || angle === 0) return IDENTITY;
  const s = Math.sin(angle / 2) / n;
  return [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}

/** Turns vector `v` by `q`. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  'worklet';
  const [w, x, y, z] = q;
  // v + 2w(q×v) + 2q×(q×v), with q the vector part.
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ];
}

/** The short way from `a` to `b`, at `t` in 0..1. */
export function slerp(a: Quat, b: Quat, t: number): Quat {
  'worklet';
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  if (d > 0.9995) {
    return quatNormalize([
      a[0] + (s * b[0] - a[0]) * t,
      a[1] + (s * b[1] - a[1]) * t,
      a[2] + (s * b[2] - a[2]) * t,
      a[3] + (s * b[3] - a[3]) * t,
    ]);
  }
  const th = Math.acos(d);
  const sa = Math.sin((1 - t) * th) / Math.sin(th);
  const sb = (s * Math.sin(t * th)) / Math.sin(th);
  return [
    a[0] * sa + b[0] * sb,
    a[1] * sa + b[1] * sb,
    a[2] * sa + b[2] * sb,
    a[3] * sa + b[3] * sb,
  ];
}

/** The rotation whose matrix has these columns (a right-handed frame). */
export function quatFromBasis(cx: Vec3, cy: Vec3, cz: Vec3): Quat {
  const [m00, m10, m20] = cx;
  const [m01, m11, m21] = cy;
  const [m02, m12, m22] = cz;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return quatNormalize([s / 4, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return quatNormalize([(m21 - m12) / s, s / 4, (m01 + m10) / s, (m02 + m20) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return quatNormalize([(m02 - m20) / s, (m01 + m10) / s, s / 4, (m12 + m21) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return quatNormalize([(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, s / 4]);
}

/**
 * The six faces in the die's own axes: the outward normal and the pips'
 * "right" (`u`). The pips' "down" is `v = u × normal`, so a face that is on
 * top with no turn reads like the 2D die (u to the right, v down).
 */
export interface CubeFace {
  readonly normal: Vec3;
  readonly u: Vec3;
}

export const CUBE_FACES: readonly CubeFace[] = [
  { normal: [0, 0, -1], u: [1, 0, 0] },
  { normal: [0, 0, 1], u: [1, 0, 0] },
  { normal: [1, 0, 0], u: [0, 1, 0] },
  { normal: [-1, 0, 0], u: [0, 1, 0] },
  { normal: [0, 1, 0], u: [0, 0, 1] },
  { normal: [0, -1, 0], u: [0, 0, 1] },
];

export function cross(a: Vec3, b: Vec3): Vec3 {
  'worklet';
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A die's numbers, by `CUBE_FACES` index: a real die (opposite faces add up
 * to 7, 1-2-3 the same way round on every die) turned so `top` has `value`.
 */
export function numberFaces(top: number, value: number): number[] {
  // A standard die: face 0 is 1, its opposite 6; 2/5 and 3/4 on the sides.
  const base = [1, 6, 2, 5, 3, 4];
  // Turning the numbers is a turn of the cube. Find one that brings `value`
  // to face `top`, the same one every time.
  for (const g of CUBE_TURNS) {
    const numbers = CUBE_FACES.map((f) => base[faceIndex(applyTurn(g, f.normal))] ?? 1);
    if (numbers[top] === value) return numbers;
  }
  return base;
}

/** The 24 turns of a cube, as 3×3 matrices of 0 and ±1 (rows). */
const CUBE_TURNS: readonly (readonly Vec3[])[] = (() => {
  const out: Vec3[][] = [];
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const p of perms) {
    for (let signs = 0; signs < 8; signs += 1) {
      const rows = p.map((col, r) => {
        const row: [number, number, number] = [0, 0, 0];
        row[col] = signs & (1 << r) ? -1 : 1;
        return row as Vec3;
      });
      const det = dot(rows[0] as Vec3, cross(rows[1] as Vec3, rows[2] as Vec3));
      if (det === 1) out.push(rows);
    }
  }
  return out;
})();

function applyTurn(g: readonly Vec3[], v: Vec3): Vec3 {
  return [dot(g[0] as Vec3, v), dot(g[1] as Vec3, v), dot(g[2] as Vec3, v)];
}

function faceIndex(n: Vec3): number {
  return CUBE_FACES.findIndex((f) => dot(f.normal, n) > 0.5);
}

/** One die's turn over the throw, sample by sample, and its numbers. */
export interface DieSpin {
  readonly qw: readonly number[];
  readonly qx: readonly number[];
  readonly qy: readonly number[];
  readonly qz: readonly number[];
  /** The number on each of `CUBE_FACES`. */
  readonly faces: readonly number[];
  /** Quarter turns of each face's pips, so the top reads like the 2D die. */
  readonly pipTurns: readonly number[];
}

export interface SpinTuning {
  /** Die sizes of travel for each quarter turn of tumble. */
  readonly faceEvery: number;
  /** The part of the throw, from the end, that turns the die flat. */
  readonly landShare: number;
  /** How far the die leans at the start, radians. */
  readonly startLean: number;
}

export const SPIN_TUNING: SpinTuning = {
  faceEvery: THROW_TUNING.faceEvery,
  landShare: 0.45,
  startLean: 0.5,
};

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * Plans the tumble of one die along its `track`, landing with `value` on
 * top. `index` picks a start lean, so the two dice do not tumble alike.
 */
export function spinTrack(
  track: DieTrack,
  dieSize: number,
  value: number,
  index: number,
  tuning: SpinTuning = SPIN_TUNING,
): DieSpin {
  const n = track.x.length;
  const perUnit = Math.PI / 2 / (tuning.faceEvery * dieSize);
  // 1. Roll along the path.
  const raw: Quat[] = [];
  const travel: number[] = [0];
  let q = quatAxisAngle(index === 0 ? [1, 1, 0] : [1, -1, 0], tuning.startLean);
  q = quatMul(quatAxisAngle([0, 0, 1], track.angle[0] ?? 0), q);
  raw.push(q);
  for (let i = 1; i < n; i += 1) {
    const dx = (track.x[i] ?? 0) - (track.x[i - 1] ?? 0);
    const dy = (track.y[i] ?? 0) - (track.y[i - 1] ?? 0);
    const d = Math.hypot(dx, dy);
    travel.push((travel[i - 1] ?? 0) + d);
    // The top moves with the die: the turn axis is up × direction.
    const roll = d > 0 ? quatAxisAngle(cross(UP, [dx, dy, 0]), d * perUnit) : IDENTITY;
    // The 2D spin, about the board's normal (`rotate` in Skia turns about +z).
    const yaw = quatAxisAngle([0, 0, 1], (track.angle[i] ?? 0) - (track.angle[i - 1] ?? 0));
    q = quatNormalize(quatMul(yaw, quatMul(roll, q)));
    raw.push(q);
  }
  const end = raw[n - 1] ?? IDENTITY;

  // 2. The landing pose: the face nearest the top, flat, at the 2D tilt.
  let top = 0;
  let best = -2;
  CUBE_FACES.forEach((f, k) => {
    const up = dot(rotate(end, f.normal), UP);
    if (up > best) {
      best = up;
      top = k;
    }
  });
  const face = CUBE_FACES[top] as CubeFace;
  const tilt = track.angle[n - 1] ?? 0;
  // Of the four ways the top can lie square, take the one nearest to how the
  // die already lies, and turn the pips to make up for it.
  const uNow = rotate(end, face.u);
  const lie = Math.atan2(uNow[1], uNow[0]);
  const quarter = Math.round((lie - tilt) / (Math.PI / 2));
  const a = tilt + quarter * (Math.PI / 2);
  const uW: Vec3 = [Math.cos(a), Math.sin(a), 0];
  const vW: Vec3 = [-Math.sin(a), Math.cos(a), 0];
  // (u, v, -normal) is right-handed: the screen's (right, down) faces away.
  const local = quatFromBasis(face.u, cross(face.u, face.normal), neg(face.normal));
  const world = quatFromBasis(uW, vW, neg(UP));
  const target = quatMul(world, quatConj(local));
  const fix = quatMul(target, quatConj(end));

  const total = travel[n - 1] ?? 0;
  const qw: number[] = [];
  const qx: number[] = [];
  const qy: number[] = [];
  const qz: number[] = [];
  raw.forEach((r, i) => {
    const share = total > 0 ? (travel[i] ?? 0) / total : 1;
    const w = smoothstep((share - (1 - tuning.landShare)) / tuning.landShare);
    const out = i === n - 1 ? target : quatNormalize(quatMul(slerp(IDENTITY, fix, w), r));
    qw.push(out[0]);
    qx.push(out[1]);
    qy.push(out[2]);
    qz.push(out[3]);
  });

  // 3. The numbers, with the rolled value on top.
  const pipTurns = CUBE_FACES.map(() => 0);
  pipTurns[top] = (((-quarter % 4) + 4) % 4) as number;
  return { qw, qx, qy, qz, faces: numberFaces(top, value), pipTurns };
}

/** The tumble of both dice of a plan. */
export function spinPlan(
  plan: ThrowPlan,
  dieSize: number,
  values: readonly [number, number],
  tuning: SpinTuning = SPIN_TUNING,
): [DieSpin, DieSpin] {
  return [
    spinTrack(plan.dice[0], dieSize, values[0], 0, tuning),
    spinTrack(plan.dice[1], dieSize, values[1], 1, tuning),
  ];
}

/** The die's turn at `ms` into the throw (UI thread). */
export function spinAt(spin: DieSpin, sampleMs: number, ms: number): Quat {
  'worklet';
  const n = spin.qw.length;
  const at = Math.min(n - 1, Math.max(0, ms / sampleMs));
  const i = Math.floor(at);
  const j = Math.min(n - 1, i + 1);
  const a: Quat = [spin.qw[i] ?? 1, spin.qx[i] ?? 0, spin.qy[i] ?? 0, spin.qz[i] ?? 0];
  const b: Quat = [spin.qw[j] ?? 1, spin.qx[j] ?? 0, spin.qy[j] ?? 0, spin.qz[j] ?? 0];
  return slerp(a, b, at - i);
}
