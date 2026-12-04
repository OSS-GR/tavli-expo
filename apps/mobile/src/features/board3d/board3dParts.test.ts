import { createBoard } from '@tavli/engine';
import { getLayout, getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { countIn, layoutIndexOf, type BoardView } from '@/features/board/boardModel';
import { fitBoard } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import { CUBE_FACES, spinAt, spinPlan, type Quat } from '@/features/dice-throw/dieOrientation';
import { boardThrowBox, throwBar, throwDieSize } from '@/features/dice-throw/throwField';
import { buttonThrow, planThrow } from '@/features/dice-throw/throwPath';

import { CHECKER_THICKNESS, checkerProfile } from './checkerProfile';
import { flightHeight, glideTurn, lowestReach, planVector, sceneTurn } from './diceMath';
import { decodePart, restHeight } from './model';
import { theme3D } from './themes3d';
import {
  dragOrbit,
  MAX_DISTANCE,
  MAX_PITCH,
  MIN_DISTANCE,
  MIN_PITCH,
  orbitEye,
  orbitFrom,
  pinchOrbit,
} from './orbit';
import { sandboxMove } from './sandbox';
import { dialPoint, MAX_ELEVATION, MIN_ELEVATION, sunAt } from './SunDial';

const view: BoardView = { viewer: 'white', direction: SAMPLE_DIRECTIONS.start };
const point = (absolute: number) =>
  ({ kind: 'point', index: layoutIndexOf(absolute, view) }) as const;

describe('the 3D board model', () => {
  const model = theme3D('carved-walnut').model;

  it('decodes every part into whole triangles inside the board', () => {
    expect(model.parts.length).toBeGreaterThan(10);
    for (const part of model.parts) {
      const d = decodePart(part);
      expect(d.positions.length).toBe(part.count * 3);
      expect(d.normals.length).toBe(part.count * 3);
      expect(d.uvs.length).toBe(part.count * 2);
      expect(d.indices.length % 3).toBe(0);
      expect(Math.max(...d.indices)).toBeLessThan(part.count);
      for (let i = 0; i < d.positions.length; i += 3) {
        // The brass stands a little proud of the box (up to 3 pt).
        expect(d.positions[i]).toBeGreaterThanOrEqual(-3);
        expect(d.positions[i]).toBeLessThanOrEqual(model.width + 3);
        expect(d.positions[i + 1]).toBeGreaterThanOrEqual(-1);
        expect(d.positions[i + 2]).toBeGreaterThanOrEqual(-3);
        expect(d.positions[i + 2]).toBeLessThanOrEqual(model.height + 3);
      }
    }
  });

  it('has the deep tavli box and both part kinds', () => {
    expect(model.top).toBe(36);
    expect(restHeight(model, 'point')).toBe(11);
    expect(restHeight(model, 'bar')).toBe(36);
    expect(restHeight(model, 'tray')).toBe(15);
    const kinds = new Set(model.parts.map((p) => p.kind));
    expect(kinds).toEqual(new Set(['wood', 'brass', 'brassDark', 'outside']));
  });

  it("has the box's bottoms facing down, and the tall board's tray strip cut off", () => {
    for (const part of model.parts.filter((p) => p.kind === 'outside')) {
      const { normals } = decodePart(part);
      for (let i = 1; i < normals.length; i += 3) expect(normals[i]).toBeCloseTo(-1);
    }
    expect(model.trayCut).toBeGreaterThan(model.height * 0.85);
    expect(model.parts.some((p) => p.name === 'drawer')).toBe(true);
  });

  it('leaves every field open: nothing covers the checkers above the floor', () => {
    // A failed cut once left the near half's top closed over its field: the
    // board looked whole from above (the color map), but hid the checkers.
    const floor = restHeight(model, 'point');
    const { fields } = getLayout(getTheme('carved-walnut'), 'portrait-rotated');
    const samples = fields.flatMap((f) =>
      Array.from({ length: 36 }, (_, k) => [
        (f.x + (f.w * ((k % 6) + 0.5)) / 6) * model.width,
        (f.y + (f.h * (Math.floor(k / 6) + 0.5)) / 6) * model.height,
      ]),
    );
    const covered: string[] = [];
    for (const part of model.parts) {
      const { positions: p, indices } = decodePart(part);
      for (let t = 0; t < indices.length; t += 3) {
        const a = 3 * indices[t]!;
        const b = 3 * indices[t + 1]!;
        const c = 3 * indices[t + 2]!;
        for (const [x, z] of samples) {
          // Barycentric weights of (x, z) in the triangle seen from above.
          const d =
            (p[b + 2]! - p[c + 2]!) * (p[a]! - p[c]!) + (p[c]! - p[b]!) * (p[a + 2]! - p[c + 2]!);
          if (Math.abs(d) < 1e-6) continue;
          const u =
            ((p[b + 2]! - p[c + 2]!) * (x! - p[c]!) + (p[c]! - p[b]!) * (z! - p[c + 2]!)) / d;
          const v =
            ((p[c + 2]! - p[a + 2]!) * (x! - p[c]!) + (p[a]! - p[c]!) * (z! - p[c + 2]!)) / d;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const y = u * p[a + 1]! + v * p[b + 1]! + (1 - u - v) * p[c + 1]!;
          if (y > floor + 0.5) covered.push(`${part.name} at ${Math.round(x!)}, ${Math.round(z!)}`);
        }
      }
    }
    expect(covered).toEqual([]);
  });
});

describe('the checker profile', () => {
  it('starts and ends on the axis, stays within a radius and its height', () => {
    const pts = checkerProfile();
    expect(pts[0]![0]).toBe(0);
    expect(pts[pts.length - 1]).toEqual([0, 0]);
    for (const [r, h] of pts) {
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(CHECKER_THICKNESS + 0.02);
    }
  });
});

describe('sandboxMove', () => {
  const start = SAMPLE_POSITIONS.start;

  it('moves a top checker to an empty point and leaves the start as it was', () => {
    const before = countIn(start, point(24), view);
    const next = sandboxMove(start, point(24), point(20), 'white', view);
    expect(next).not.toBeNull();
    expect(countIn(next!, point(24), view)).toBe(before - 1);
    expect(countIn(next!, point(20), view)).toBe(1);
    expect(countIn(start, point(24), view)).toBe(before);
  });

  it('hits a lone checker and sends it to the bar', () => {
    const board = createBoard(
      // All 15 a side (the engine checks): Black's lone checker on its 24.
      { white: { points: { 6: 2, 8: 13 } }, black: { points: { 24: 1, 13: 14 } } },
      view.direction,
    );
    // Black's 24 is White's 1 in a contrary game.
    const target = board.points.findIndex((p) => p.black === 1) + 1;
    const next = sandboxMove(board, point(6), point(target), 'white', view);
    expect(next).not.toBeNull();
    expect(next!.bar.black).toBe(1);
    expect(next!.points[target - 1]).toMatchObject({ white: 1, black: 0 });
  });

  it('refuses a made point, the bar, the other tray and an empty source', () => {
    const blocked = start.points.findIndex((p) => p.black >= 2) + 1;
    expect(sandboxMove(start, point(24), point(blocked), 'white', view)).toBeNull();
    expect(
      sandboxMove(start, point(24), { kind: 'bar', side: 'player' }, 'white', view),
    ).toBeNull();
    expect(
      sandboxMove(start, point(24), { kind: 'tray', side: 'opponent' }, 'white', view),
    ).toBeNull();
    const empty = start.points.findIndex((p) => p.white === 0 && p.black === 0) + 1;
    expect(sandboxMove(start, point(empty), point(20), 'white', view)).toBeNull();
  });

  it("bears off into the mover's own tray", () => {
    const next = sandboxMove(start, point(6), { kind: 'tray', side: 'player' }, 'white', view);
    expect(next?.off.white).toBe(1);
  });
});

describe('the 3D dice', () => {
  it("turns the plan world into the scene: up is up, the screen's down is toward the player", () => {
    // The plan's up (toward the viewer) is -z; the scene's is +y.
    const close = (v: THREE.Vector3, x: number, y: number, z: number) => {
      expect(v.x).toBeCloseTo(x, 6);
      expect(v.y).toBeCloseTo(y, 6);
      expect(v.z).toBeCloseTo(z, 6);
    };
    close(planVector([0, 0, -1]), 0, 1, 0);
    close(planVector([0, 1, 0]), 0, 0, 1);
    // A die with no turn in the plan shows its plan top (-z) up in the scene.
    const up = new THREE.Vector3(0, 0, -1).applyQuaternion(sceneTurn([1, 0, 0, 0]));
    expect(up.y).toBeCloseTo(1, 6);
  });

  it("lands each value on top through the game's throw plan", () => {
    const geo = fitBoard(getLayout(getTheme('carved-walnut'), 'portrait-rotated'), {
      width: theme3D('carved-walnut').model.width,
      height: theme3D('carved-walnut').model.height,
    });
    const box = boardThrowBox(geo);
    const dieSize = throwDieSize(geo);
    const tilt = geo.layout.dice.tilt;
    for (const values of [
      [1, 6],
      [3, 5],
      [2, 2],
    ] as const) {
      const plan = planThrow({
        box,
        bar: throwBar(geo),
        start: buttonThrow(box, 0),
        dieSize,
        values,
        tilts: [tilt[0], tilt[1]],
      });
      const spins = spinPlan(plan, dieSize, values);
      spins.forEach((spin, i) => {
        const end = spinAt(spin, plan.sampleMs, plan.durationMs);
        const turn = sceneTurn(end);
        // The face whose normal ends up pointing up in the scene has the value.
        const top = CUBE_FACES.findIndex(
          (f) => new THREE.Vector3(...f.normal).applyQuaternion(turn).y > 0.99,
        );
        expect(spin.faces[top]).toBe(values[i]);
      });
    }
  });

  it('lifts a turned die so no corner goes into the wood', () => {
    const flat = new THREE.Quaternion();
    expect(lowestReach(flat, 30, 4)).toBeCloseTo(15, 6);
    const onEdge = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 4);
    const onCorner = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 4, 0, 0.6155));
    expect(lowestReach(onEdge, 30, 4)).toBeGreaterThan(15);
    expect(lowestReach(onCorner, 30, 4)).toBeGreaterThan(lowestReach(onEdge, 30, 4));
  });

  it('keeps a landed die flat on its face while it glides to its slot', () => {
    const landed: Quat = [1, 0, 0, 0];
    for (const yaw of [0.3, -1.2, 2]) {
      const up = new THREE.Vector3(0, 0, -1).applyQuaternion(sceneTurn(glideTurn(landed, yaw)));
      expect(up.y).toBeCloseTo(1, 6);
    }
  });

  it('flies higher the more the 2D throw would grow the die', () => {
    expect(flightHeight(1, 30)).toBe(0);
    expect(flightHeight(0.9, 30)).toBe(0);
    expect(flightHeight(1.3, 30)).toBeGreaterThan(flightHeight(1.16, 30));
  });
});

describe('the sun dial', () => {
  it('maps a touch to a sun and back', () => {
    for (const [x, y] of [
      [0.5, 0],
      [-0.3, 0.6],
      [0, -0.9],
    ] as const) {
      const p = dialPoint(sunAt(x, y));
      expect(p.x).toBeCloseTo(x, 5);
      expect(p.y).toBeCloseTo(y, 5);
    }
  });

  it('keeps the sun between its lowest and highest', () => {
    expect(sunAt(0, 0).elevation).toBe(MAX_ELEVATION);
    expect(sunAt(5, 5).elevation).toBeCloseTo(MIN_ELEVATION, 5);
  });
});

describe('the free view', () => {
  const center = [188, 0, 315] as const;

  it('puts the camera back where it was', () => {
    const o = { yaw: 0.7, pitch: 0.9, distance: 900 };
    const back = orbitFrom(center, orbitEye(center, o));
    expect(back.yaw).toBeCloseTo(o.yaw, 6);
    expect(back.pitch).toBeCloseTo(o.pitch, 6);
    expect(back.distance).toBeCloseTo(o.distance, 6);
  });

  it("starts on the player's side and stays between low and straight down", () => {
    const eye = orbitEye(center, { yaw: 0, pitch: 0.5, distance: 800 });
    expect(eye[2]).toBeGreaterThan(center[2]);
    const low = dragOrbit({ yaw: 0, pitch: 0.5, distance: 800 }, 0, 1000);
    const high = dragOrbit({ yaw: 0, pitch: 0.5, distance: 800 }, 0, -1000);
    expect(low.pitch).toBe(MIN_PITCH);
    expect(high.pitch).toBe(MAX_PITCH);
  });

  it('comes nearer on a spread and keeps its distance in bounds', () => {
    const o = { yaw: 0, pitch: 1, distance: 1000 };
    expect(pinchOrbit(o, 2).distance).toBe(500);
    expect(pinchOrbit(o, 100).distance).toBe(MIN_DISTANCE);
    expect(pinchOrbit(o, 0.01).distance).toBe(MAX_DISTANCE);
  });
});
