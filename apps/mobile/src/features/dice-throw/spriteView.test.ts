import { createSeededRng } from '@tavli/engine';

import sheet from './carvedWalnutDice.json';
import { quatAxisAngle, quatNormalize, rotate, type Quat, type Vec3 } from './dieOrientation';
import { pickSprite } from './spriteView';

const CORNERS: Vec3[] = [];
for (let i = 0; i < 8; i += 1)
  CORNERS.push([i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5]);

/** The cube's corners at `q`, seen from above. */
const seen = (q: Quat) => CORNERS.map((c) => rotate(q, c)).map(([x, y]) => [x, y] as const);

/** The same corners as the picked sprite draws them. */
function drawn(q: Quat) {
  const pick = pickSprite(q, sheet);
  const r = sheet.sprites[pick.index]!.r;
  return CORNERS.map(([x, y, z]) => {
    const sx = r[0]! * x + r[1]! * y + r[2]! * z;
    const sy = r[3]! * x + r[4]! * y + r[5]! * z;
    return [pick.a * sx + pick.b * sy, pick.c * sx + pick.d * sy] as const;
  });
}

describe('pickSprite', () => {
  it('draws a flat die with the flat sprite, turned by its yaw', () => {
    const q = quatAxisAngle([0, 0, 1], 0.4);
    const pick = pickSprite(q, sheet);
    expect(sheet.sprites[pick.index]!.d[0]).toBeCloseTo(1, 6);
    const want = seen(q);
    for (const p of drawn(q)) {
      const near = Math.min(...want.map((w) => Math.hypot(w[0] - p[0], w[1] - p[1])));
      expect(near).toBeLessThan(1e-6);
    }
  });

  it('puts every corner where the turned cube has one, within the grid step', () => {
    const rng = createSeededRng(7);
    const n = () => (rng.nextUint32() / 2 ** 32) * 2 - 1;
    for (let k = 0; k < 500; k += 1) {
      const q = quatNormalize([n(), n(), n(), n()]);
      const want = seen(q);
      for (const p of drawn(q)) {
        const near = Math.min(...want.map((w) => Math.hypot(w[0] - p[0], w[1] - p[1])));
        // 4° apart: the nearest sprite is at most about 3° off.
        expect(near).toBeLessThan(0.06);
      }
    }
  });
});
