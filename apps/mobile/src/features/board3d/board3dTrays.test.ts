/**
 * A borne-off checker stands on its edge in its tray, thin along the tray's
 * length: across the width on the tall board, across
 * the depth on a board on its side, where the trays run down the board.
 * WebGL and the rounded dice are faked.
 */
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import type { BoardPicture } from '../board/boardModel';

import { Board3D } from './board3d';
import { board3DGeometry } from './geometry3d';
import { board3DFor } from './themes3d';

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

jest.mock('./dice3d', () => ({
  dieCorner: () => 0,
  createDie: () => {
    const { Group } = jest.requireActual<typeof import('three')>('three');
    return { group: new Group(), setFaces() {}, setOpacity() {}, setSlash() {} };
  },
}));

const gl = {
  endFrameEXP() {},
  pixelStorei() {},
  drawingBufferWidth: 700,
  drawingBufferHeight: 400,
};

interface Inside {
  pieces: { key: string | null; pose: THREE.Object3D }[];
}

/** The rotation of the one checker in the player's tray, on `shape`'s board. */
function trayChecker(shape: 'tall' | 'wide', rect: BoardPicture['trays'][number]['rects'][number]) {
  const model = board3DFor('carved-walnut', shape)!.model;
  const b = new Board3D(
    gl as never,
    model,
    board3DGeometry(model),
    new THREE.Texture(),
    '#000',
    getTheme('carved-walnut').dice,
  );
  b.setPicture({
    pins: [],
    checkers: [],
    badges: [],
    trays: [{ key: 'tray:player', owner: 'white', side: 'player', rects: [rect] }],
  } as unknown as BoardPicture);
  b.frame(1);
  const piece = (b as unknown as Inside).pieces.find((p) => p.key === 'tray:player:0')!;
  return piece.pose.rotation;
}

describe('a checker in a tray', () => {
  it('stands thin across the width in a tray along the board', () => {
    const r = trayChecker('tall', { x: 100, y: 600, width: 5, height: 30 });
    expect(r.z).toBeCloseTo(Math.PI / 2);
    expect(r.x).toBeCloseTo(0);
  });

  it('stands thin across the depth in a tray that runs down the board', () => {
    const r = trayChecker('wide', { x: 650, y: 300, width: 30, height: 5 });
    expect(r.x).toBeCloseTo(Math.PI / 2);
    expect(r.z).toBeCloseTo(0);
  });
});
