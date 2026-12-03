/**
 * The game-start intro in the engine (`Board3D.playIntro`): it plays on the
 * tall board, ends on the top view with the board as it was, and puts the
 * kafeneio up and takes it away. WebGL and the rounded dice are faked.
 */
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { Board3D } from './board3d';
import { BOARD3D_GEO } from './geometry3d';
import { INTRO_TIMES } from './intro3d';
import { theme3D } from './themes3d';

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
  drawingBufferWidth: 400,
  drawingBufferHeight: 700,
};

const board = () =>
  new Board3D(
    gl as never,
    theme3D('carved-walnut').model,
    BOARD3D_GEO,
    new THREE.Texture(),
    '#000',
    getTheme('carved-walnut').dice,
  );

interface Inside {
  scene: THREE.Scene;
  box: THREE.Group;
  lid: THREE.Group;
  ground: THREE.Mesh;
  lidBack: THREE.Mesh;
  camera: THREE.Camera;
  top: THREE.Camera;
}
const inside = (b: Board3D) => b as unknown as Inside;

function run(b: Board3D, from: number, ms: number): number {
  let t = from;
  for (; t < from + ms; t += 16) b.frame(t);
  return t;
}

describe('the 3D game-start intro', () => {
  it('drops the box, opens the lid and ends on the top view, as the board was', () => {
    const b = board();
    const done = jest.fn();
    expect(b.playIntro(done)).toBe(true);
    let t = run(b, 1, INTRO_TIMES.land);
    expect(b.introPlaying).toBe(true);
    expect(inside(b).camera).not.toBe(inside(b).top);
    expect(inside(b).lidBack.visible).toBe(true);
    // The lid is shut until it opens.
    expect(inside(b).lid.rotation.x).toBeCloseTo(Math.PI);
    t = run(b, t, INTRO_TIMES.end - INTRO_TIMES.land + 100);
    expect(done).toHaveBeenCalledTimes(1);
    expect(b.introPlaying).toBe(false);
    expect(inside(b).camera).toBe(inside(b).top);
    expect(inside(b).lid.rotation.x).toBe(0);
    expect(inside(b).box.rotation.x).toBe(0);
    expect(inside(b).box.position.y).toBe(0);
    expect(inside(b).lidBack.visible).toBe(false);
    run(b, t, 500);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('puts the kafeneio up in place of the plain table, and takes it away at the end', () => {
    const b = board();
    const before = inside(b).scene.children.length;
    b.playIntro(() => {}, { room: new THREE.Texture(), marble: new THREE.Texture() });
    expect(inside(b).scene.children.length).toBe(before + 1);
    expect(inside(b).ground.visible).toBe(false);
    run(b, 1, INTRO_TIMES.end + 100);
    expect(inside(b).scene.children.length).toBe(before);
    expect(inside(b).ground.visible).toBe(true);
  });

  it('ends at once when skipped', () => {
    const b = board();
    const done = jest.fn();
    b.playIntro(done, { room: new THREE.Texture(), marble: new THREE.Texture() });
    run(b, 1, 800);
    b.skipIntro();
    expect(done).toHaveBeenCalledTimes(1);
    expect(b.introPlaying).toBe(false);
    expect(inside(b).ground.visible).toBe(true);
    expect(inside(b).lid.rotation.x).toBe(0);
  });
});
