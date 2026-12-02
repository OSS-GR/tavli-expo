/**
 * The 3D dice at rest in the engine (`Board3D.setDice`): the fade, the
 * slash and a double's split. WebGL and the rounded dice are faked.
 */
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { layoutBoard } from '@/features/board/boardModel';
import { LOST_OPACITY, USED_OPACITY } from '@/features/board/diceMotion';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';

import { Board3D } from './board3d';
import { BOARD3D_GEO } from './geometry3d';
import { theme3D } from './themes3d';
import { restDice } from './restDice';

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
      b.scene.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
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
