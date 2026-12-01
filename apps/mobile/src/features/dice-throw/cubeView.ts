/**
 * What a turned die looks like from above (3D dice prototype): the outline
 * and, per face, the flat map that draws it. A face is a flat square, and a
 * straight-down (orthographic) view maps a flat square with one 2D affine
 * matrix, so the 2D face drawing can be reused as it is.
 *
 * Pure worklets: the vector die reads it on the UI thread every frame, the
 * headless screenshots read it in Node.
 */
import { CUBE_FACES, cross, rotate, type Quat, type Vec3 } from './dieOrientation';

/** Where the light comes from: above, a bit to the top left. */
const LIGHT: Vec3 = (() => {
  const v: Vec3 = [-0.35, -0.55, -0.76];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
})();

export interface FaceView {
  /** Skia `Matrix3`, rows: face space (−size/2..size/2) to die space. */
  readonly matrix: [number, number, number, number, number, number, number, number, number];
  /** 0 when the face looks away, 1 when it faces the viewer. */
  readonly opacity: number;
  /** 0..1, how much darker than the lit top. */
  readonly shade: number;
}

export interface CubeView {
  /** The outline (SVG path), around (0, 0). */
  readonly outline: string;
  readonly faces: FaceView[];
}

export function cubeView(q: Quat, size: number): CubeView {
  'worklet';
  const h = size / 2;
  // The outline: the hull of the eight corners, seen from above.
  const pts: [number, number][] = [];
  for (let i = 0; i < 8; i += 1) {
    const c = rotate(q, [i & 1 ? h : -h, i & 2 ? h : -h, i & 4 ? h : -h]);
    pts.push([c[0], c[1]]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && turn(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0)
      lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i]!;
    while (upper.length >= 2 && turn(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0)
      upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let outline = '';
  hull.forEach((p, i) => {
    outline += `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)} `;
  });
  outline += 'Z';

  const faces: FaceView[] = [];
  for (const f of CUBE_FACES) {
    const n = rotate(q, f.normal);
    const u = rotate(q, f.u);
    const v = rotate(q, cross(f.u, f.normal));
    const facing = -n[2];
    const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    faces.push({
      matrix: [u[0], v[0], n[0] * h, u[1], v[1], n[1] * h, 0, 0, 1],
      opacity: Math.min(1, Math.max(0, facing * 6)),
      shade: 1 - lit,
    });
  }
  return { outline, faces };
}
