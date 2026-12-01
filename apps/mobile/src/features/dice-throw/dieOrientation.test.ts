import { createSeededRng, rollDice } from '@tavli/engine';

import { cubeView } from './cubeView';
import {
  CUBE_FACES,
  UP,
  cross,
  numberFaces,
  quatAxisAngle,
  rotate,
  slerp,
  spinAt,
  spinPlan,
  type Quat,
  type Vec3,
} from './dieOrientation';
import { planThrow, swipeToThrow, type Box } from './throwPath';

const box: Box = { left: 20, top: 20, right: 300, bottom: 420 };
const dieSize = 30;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const quatAt = (s: ReturnType<typeof spinPlan>[number], i: number): Quat => [
  s.qw[i] ?? 1,
  s.qx[i] ?? 0,
  s.qy[i] ?? 0,
  s.qz[i] ?? 0,
];

function throwOf(seed: number) {
  const values = rollDice(createSeededRng(seed));
  const start = swipeToThrow(
    { x: 60, y: 300 },
    { x: 100 + (seed % 7) * 20, y: -140 },
    { x: 900 + (seed % 5) * 100, y: -1300 },
    box,
    dieSize,
  );
  const tilts = [8, -12] as const;
  const plan = planThrow({ box, start, dieSize, values, tilts });
  return { values, plan, tilts, spins: spinPlan(plan, dieSize, values) };
}

/** The face (index) that looks up at turn `q`. */
const topFace = (q: Quat) => {
  let best = 0;
  let up = -2;
  CUBE_FACES.forEach((f, k) => {
    const d = dot(rotate(q, f.normal), UP);
    if (d > up) {
      up = d;
      best = k;
    }
  });
  return { index: best, up };
};

describe('numberFaces', () => {
  it('puts each value on each face, as a real die', () => {
    for (let top = 0; top < 6; top += 1) {
      for (let value = 1; value <= 6; value += 1) {
        const n = numberFaces(top, value);
        expect(n[top]).toBe(value);
        expect([...n].sort()).toEqual([1, 2, 3, 4, 5, 6]);
        // Opposite faces add up to 7 (faces come in pairs: 0/1, 2/3, 4/5).
        for (let k = 0; k < 6; k += 2) expect((n[k] ?? 0) + (n[k + 1] ?? 0)).toBe(7);
        // 1, 2 and 3 go round their corner the same way on every die.
        const at = (v: number) => CUBE_FACES[n.indexOf(v)]?.normal ?? [0, 0, 0];
        const base = numberFaces(0, 1);
        const atBase = (v: number) => CUBE_FACES[base.indexOf(v)]?.normal ?? [0, 0, 0];
        expect(Math.sign(dot(cross(at(1), at(2)), at(3)))).toBe(
          Math.sign(dot(cross(atBase(1), atBase(2)), atBase(3))),
        );
      }
    }
  });
});

describe('spinPlan', () => {
  it('lands each die flat, with the rolled value on top, at the tilt', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const { values, spins, tilts } = throwOf(seed);
      spins.forEach((spin, i) => {
        const end = quatAt(spin, spin.qw.length - 1);
        const top = topFace(end);
        expect(top.up).toBeCloseTo(1, 6);
        expect(spin.faces[top.index]).toBe(values[i]);
        // The pips' right, after the pip turn, lies at the theme tilt.
        const face = CUBE_FACES[top.index]!;
        const u = rotate(end, face.u);
        const turn = ((spin.pipTurns[top.index] ?? 0) * Math.PI) / 2;
        const shown = Math.atan2(u[1], u[0]) + turn;
        const tilt = ((tilts[i] ?? 0) * Math.PI) / 180;
        const diff = Math.atan2(Math.sin(shown - tilt), Math.cos(shown - tilt));
        expect(Math.abs(diff)).toBeLessThan(1e-6);
      });
    }
  });

  it('never jumps between samples', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const { spins } = throwOf(seed);
      for (const spin of spins) {
        for (let i = 1; i < spin.qw.length; i += 1) {
          const a = quatAt(spin, i - 1);
          const b = quatAt(spin, i);
          const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
          // A hard throw tumbles fast, but never more than 70° a frame.
          expect(2 * Math.acos(Math.min(1, d))).toBeLessThan((70 * Math.PI) / 180);
        }
      }
    }
  });

  it('tumbles on the way', () => {
    const { spins } = throwOf(3);
    const tops = new Set(spins[0].qw.map((_, i) => topFace(quatAt(spins[0], i)).index));
    expect(tops.size).toBeGreaterThan(2);
  });

  it('is the same for the same throw', () => {
    expect(throwOf(12).spins).toEqual(throwOf(12).spins);
  });
});

describe('spinAt', () => {
  it('reads the samples and turns smoothly between them', () => {
    const { spins, plan } = throwOf(5);
    const s = spins[0];
    const close = (a: Quat, b: Quat) => a.forEach((v, k) => expect(v).toBeCloseTo(b[k] ?? 0, 9));
    close(spinAt(s, plan.sampleMs, 0), quatAt(s, 0));
    close(spinAt(s, plan.sampleMs, plan.durationMs + 500), quatAt(s, s.qw.length - 1));
    close(spinAt(s, plan.sampleMs, plan.sampleMs * 1.5), slerp(quatAt(s, 1), quatAt(s, 2), 0.5));
  });
});

describe('cubeView', () => {
  it('shows only the top face on a flat die', () => {
    const view = cubeView(quatAxisAngle([0, 0, 1], 0.3), 30);
    const shown = view.faces.filter((f) => f.opacity > 0);
    expect(shown).toHaveLength(1);
    expect(view.outline.startsWith('M')).toBe(true);
  });

  it('shows three faces on a die on its corner', () => {
    const q = quatAxisAngle([1, -1, 0], Math.atan(Math.SQRT2));
    expect(cubeView(q, 30).faces.filter((f) => f.opacity > 0.5)).toHaveLength(3);
  });
});
