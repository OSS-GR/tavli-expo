/**
 * The 3D dice at rest in the engine (`Board3D.setDice`): the fade, the
 * slash and a double's split. WebGL and the rounded dice are faked.
 */
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { layoutBoard } from '@/features/board/boardModel';
import { boardLayout } from '@/features/board/boardTheme';
import { fitBoardWithShadow, slotRect } from '@/features/board/geometry';
import { LOST_OPACITY, USED_OPACITY } from '@/features/board/diceMotion';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';

import { Board3D } from './board3d';
import { BOARD3D_GEO } from './geometry3d';
import { theme3D } from './themes3d';
import { restDice } from './restDice';
import { toModel } from './screenMap';

jest.mock('three', () => {
  const actual = jest.requireActual<typeof import('three')>('three');
  class FakeRenderer {
    shadowMap = { enabled: false, type: 0 };
    toneMapping = 0;
    toneMappingExposure = 1;
    outputColorSpace = '';
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    compile() {}
    render() {}
    dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});

interface FakeDie {
  group: THREE.Group;
  opacity: number;
  slash: boolean;
  setFaces: jest.Mock;
  setOpacity(o: number): void;
  setSlash(t: unknown): void;
}
const made: FakeDie[] = [];
jest.mock('./dice3d', () => ({
  dieCorner: () => 0,
  createDie: () => {
    const { Group } = jest.requireActual<typeof import('three')>('three');
    const die: FakeDie = {
      group: new Group(),
      opacity: 1,
      slash: false,
      setFaces: jest.fn(),
      setOpacity(o) {
        die.opacity = o;
      },
      setSlash(t) {
        die.slash = t !== false;
      },
    };
    made.push(die);
    return die;
  },
}));

const gl = {
  endFrameEXP() {},
  pixelStorei() {},
  drawingBufferWidth: 400,
  drawingBufferHeight: 700,
};

function settle(board: Board3D, from: number, ms = 3000): number {
  let t = from;
  for (; t < from + ms; t += 16) board.frame(t);
  return t;
}

describe('the 3D dice at rest', () => {
  beforeEach(() => {
    made.length = 0;
  });

  const board = () =>
    new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );

  it('fades a played die and slashes a lost one', () => {
    const b = board();
    b.rollDice([6, 2], null, true);
    let t = settle(b, 1);
    b.setDice(
      [
        { value: 6, used: true },
        { value: 2, used: false, lost: true },
      ],
      false,
    );
    t = settle(b, t);
    expect(made[0]!.opacity).toBeCloseTo(USED_OPACITY, 2);
    expect(made[0]!.slash).toBe(false);
    expect(made[1]!.opacity).toBeCloseTo(LOST_OPACITY, 2);
    expect(made[1]!.slash).toBe(true);
    // A new roll shows its dice fresh.
    b.rollDice([4, 1], null, true);
    settle(b, t);
    expect(made[0]!.opacity).toBe(1);
    expect(made[1]!.slash).toBe(false);
  });

  it('warms up four dice out of sight before the first throw (R10), then throws as before', () => {
    const b = board();
    const compile = jest.spyOn(
      (b as unknown as { renderer: { compile: () => void } }).renderer,
      'compile',
    );
    b.warmUp();
    expect(compile).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(4);
    expect(made.filter((d) => d.group.visible)).toHaveLength(0);
    b.rollDice([6, 2], null, true);
    settle(b, 1);
    // No new dice: the throw uses the warm ones.
    expect(made).toHaveLength(4);
    expect(made.filter((d) => d.group.visible)).toHaveLength(2);
  });

  it('splits a double into four, each in its grid place', () => {
    const b = board();
    b.rollDice([5, 5], null, true);
    const views = [0, 1, 2, 3].map(() => ({ value: 5 as const, used: false }));
    b.setDice(views, false);
    let t = settle(b, 1);
    expect(made.filter((d) => d.group.visible)).toHaveLength(2);
    b.setDice(views, true);
    t = settle(b, t);
    const shown = made.filter((d) => d.group.visible);
    expect(shown).toHaveLength(4);
    restDice(BOARD3D_GEO, true, true).forEach((place, i) => {
      expect(made[i]!.group.position.x).toBeCloseTo(place.x, 1);
      expect(made[i]!.group.position.z).toBeCloseTo(place.z, 1);
    });
    // The copies show the same face as the die they copy.
    expect(made[2]!.group.quaternion.equals(made[0]!.group.quaternion)).toBe(true);
    b.rollDice([3, 1], null, true);
    settle(b, t);
    expect(made.filter((d) => d.group.visible)).toHaveLength(2);
  });
});

describe('the 3D dice report when they are still', () => {
  it('after a throw, and again after a double splits', () => {
    const b = new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
    const still = jest.fn();
    b.onDiceStill = still;
    b.rollDice([5, 5], null);
    let t = 1;
    b.frame(t);
    b.frame((t += 16));
    // In the air: not yet.
    expect(still).not.toHaveBeenCalled();
    t = settle(b, t, 4000);
    expect(still).toHaveBeenCalledTimes(1);
    const views = [0, 1, 2, 3].map(() => ({ value: 5 as const, used: false }));
    b.setDice(views, true);
    b.frame((t += 16));
    // The four slide out: still moving.
    expect(still).toHaveBeenCalledTimes(1);
    settle(b, t);
    expect(still).toHaveBeenCalledTimes(2);
  });
});

describe('the 3D checkers', () => {
  it('draw as one instanced mesh per color, one instance per checker shown', () => {
    const b = new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
    const meshes = () =>
      b.scene.children.filter(
        (c): c is THREE.InstancedMesh =>
          c instanceof THREE.InstancedMesh && c.geometry instanceof THREE.LatheGeometry,
      );
    expect(meshes()).toHaveLength(2);
    b.setPicture(
      layoutBoard(BOARD3D_GEO, SAMPLE_POSITIONS.start, {
        viewer: 'white',
        direction: SAMPLE_DIRECTIONS.start,
      }),
    );
    b.frame(1);
    expect(meshes().map((m) => m.count)).toEqual([15, 15]);
  });
});

describe('Reduce Motion on the 3D board (parity R8)', () => {
  const make = () =>
    new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
  const view = { viewer: 'white' as const, direction: SAMPLE_DIRECTIONS.start };
  /** Every checker's place. */
  const places = (b: Board3D) =>
    b.scene.children
      .filter(
        (c): c is THREE.InstancedMesh =>
          c instanceof THREE.InstancedMesh && c.geometry instanceof THREE.LatheGeometry,
      )
      .flatMap((m) =>
        Array.from({ length: m.count }, (_, i) => {
          const at = new THREE.Matrix4();
          m.getMatrixAt(i, at);
          return new THREE.Vector3().setFromMatrixPosition(at);
        }),
      );
  const moved = (b: Board3D, frames: number) => {
    b.setPicture(layoutBoard(BOARD3D_GEO, SAMPLE_POSITIONS.start, view));
    let t = settle(b, 1);
    b.setPicture(layoutBoard(BOARD3D_GEO, SAMPLE_POSITIONS.midgame, view));
    for (let i = 0; i < frames; i += 1) b.frame((t += 16));
    return places(b);
  };
  /** How many of `these` places have no checker of `those` within half a point. */
  const misses = (these: THREE.Vector3[], those: THREE.Vector3[]) =>
    these.filter((p) => !those.some((q) => q.distanceTo(p) < 0.5)).length;

  it('puts the checkers in their new places in one frame, with no arc', () => {
    const settled = moved(make(), 300);
    const still = make();
    still.setReduceMotion(true);
    expect(misses(moved(still, 1), settled)).toBe(0);
    // Without it, one frame is still on the way.
    expect(misses(moved(make(), 1), settled)).toBeGreaterThan(0);
  });
});

describe('the top camera on every board pose (phase 3)', () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])('turned %s, mirrored %s: a touch picks the point the screen map gives', (turned, mirrored) => {
    const b = new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
    b.resize(400, 700);
    const geo = fitBoardWithShadow(
      boardLayout(
        getTheme('carved-walnut'),
        turned ? 'classic' : 'tall',
        mirrored ? 'left' : 'right',
      ),
      { width: 400, height: 700 },
    );
    b.setFrame({ x: geo.x, y: geo.y, width: geo.width, height: geo.height, turned, mirrored });
    for (const index of [1, 7, 13, 24]) {
      const r = slotRect(geo, { kind: 'point', index });
      const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      const want = toModel(geo, BOARD3D_GEO, c, { turned, mirrored });
      const got = b.pointAt(c.x, c.y, 0)!;
      expect(got.x).toBeCloseTo(want.x, 1);
      expect(got.y).toBeCloseTo(want.y, 1);
    }
  });
});

describe('Plakoto pins on the 3D board (parity M7)', () => {
  it('lays the pinned checker on the wood and rests the pinner on it', () => {
    const b = new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
    const view = { viewer: 'white' as const, direction: SAMPLE_DIRECTIONS.plakotoPins };
    const picture = layoutBoard(BOARD3D_GEO, SAMPLE_POSITIONS.plakotoPins, view);
    expect(picture.pins).toHaveLength(2);
    b.setPicture(picture);
    settle(b, 1);
    const all = b.scene.children
      .filter(
        (c): c is THREE.InstancedMesh =>
          c instanceof THREE.InstancedMesh && c.geometry instanceof THREE.LatheGeometry,
      )
      .flatMap((m) =>
        Array.from({ length: m.count }, (_, i) => {
          const at = new THREE.Matrix4();
          m.getMatrixAt(i, at);
          return new THREE.Vector3().setFromMatrixPosition(at);
        }),
      );
    expect(all).toHaveLength(30);
    const at = (x: number, z: number) =>
      all.filter((p) => Math.hypot(p.x - x, p.z - z) < 0.5).map((p) => p.y);
    for (const pin of picture.pins) {
      const under = at(pin.x, pin.y);
      expect(under).toHaveLength(1);
      const first = picture.checkers.find((c) => c.key === pin.key.replace(':pinned', ':0'))!;
      const over = at(first.x, first.y);
      expect(over).toHaveLength(1);
      // One checker's thickness higher: it rests on the pinned one.
      expect(over[0]! - under[0]!).toBeGreaterThan(1);
    }
    // Each pinned checker wears a brass ring, as on the Skia board.
    const rings = b.scene.children.filter(
      (c): c is THREE.InstancedMesh =>
        c instanceof THREE.InstancedMesh && c.geometry instanceof THREE.RingGeometry,
    );
    expect(rings).toHaveLength(1);
    expect(rings[0]!.count).toBe(2);
  });
});

describe('timed flights on the 3D board (parity C4, C7)', () => {
  it('waits, flies the checker that lands on the chain, then sets it down', () => {
    const b = new Board3D(
      gl as never,
      theme3D('carved-walnut').model,
      BOARD3D_GEO,
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
    const view = { viewer: 'white' as const, direction: SAMPLE_DIRECTIONS.start };
    const before = layoutBoard(BOARD3D_GEO, SAMPLE_POSITIONS.start, view);
    const after = layoutBoard(BOARD3D_GEO, SAMPLE_POSITIONS.midgame, view);
    b.setPicture(before);
    let t = settle(b, 1);
    // A white checker that rests where none rested before, and a white
    // place it may have left.
    const near = (a: { x: number; y: number }, c: { x: number; y: number }) =>
      Math.hypot(a.x - c.x, a.y - c.y) < 0.5;
    const landed = after.checkers.find(
      (c) => c.owner === 'white' && !before.checkers.some((o) => near(o, c)),
    )!;
    const left = before.checkers.find(
      (c) => c.owner === 'white' && !after.checkers.some((o) => near(o, c)),
    )!;
    b.setPicture(after);
    b.fly([
      {
        owner: 'white',
        ids: ['f1'],
        legs: [{ start: 300, ms: 200, from: left, to: landed }],
        to: landed,
      },
    ]);
    const pieces = () =>
      b.scene.children
        .filter(
          (c): c is THREE.InstancedMesh =>
            c instanceof THREE.InstancedMesh && c.geometry instanceof THREE.LatheGeometry,
        )
        .flatMap((m) =>
          Array.from({ length: m.count }, (_, i) => {
            const at = new THREE.Matrix4();
            m.getMatrixAt(i, at);
            return new THREE.Vector3().setFromMatrixPosition(at);
          }),
        );
    const at = (p: { x: number; y: number }) =>
      pieces().filter((q) => Math.hypot(q.x - p.x, q.z - p.y) < 0.5);
    b.frame((t += 16));
    const start = t;
    // Waiting: still where it left, nothing on the landing yet.
    while (t < start + 250) b.frame((t += 16));
    expect(at(left)).toHaveLength(1);
    expect(at(landed)).toHaveLength(0);
    // Half way, it is in the air between the two.
    while (t < start + 400) b.frame((t += 16));
    expect(at(left)).toHaveLength(0);
    expect(at(landed)).toHaveLength(0);
    // Landed on time.
    while (t < start + 520) b.frame((t += 16));
    expect(at(landed)).toHaveLength(1);
    // A chain comes once: the same ids again do nothing.
    b.fly([
      {
        owner: 'white',
        ids: ['f1'],
        legs: [{ start: 0, ms: 200, from: left, to: landed }],
        to: landed,
      },
    ]);
    b.frame((t += 16));
    expect(at(landed)).toHaveLength(1);
  });
});
