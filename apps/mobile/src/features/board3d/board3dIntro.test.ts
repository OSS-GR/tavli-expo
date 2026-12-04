/**
 * The game-start intro in the engine (`Board3D.playIntro`): it plays on the
 * tall board and on the boards on their side, ends on the top view with the board as it was, and puts the
 * kafeneio up and takes it away. WebGL and the rounded dice are faked.
 */
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { Board3D } from './board3d';
import { BOARD3D_GEO, board3DGeometry } from './geometry3d';
import { INTRO_TIMES, TRAY_SLIDE } from './intro3d';
import { board3DFor, theme3D } from './themes3d';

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
  drawer: THREE.Group;
  diceLayer: THREE.Group;
  outside: THREE.MeshStandardMaterial;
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
    // The lid is shut until it opens, and the tray strip is not on yet.
    expect(inside(b).lid.rotation.x).toBeCloseTo(Math.PI);
    expect(inside(b).drawer.children.length).toBeGreaterThan(0);
    expect(inside(b).drawer.position.z).toBeCloseTo(TRAY_SLIDE);
    // No dice on the table while the box comes in.
    expect(inside(b).diceLayer.visible).toBe(false);
    t = run(b, t, INTRO_TIMES.end - INTRO_TIMES.land + 100);
    expect(done).toHaveBeenCalledTimes(1);
    expect(b.introPlaying).toBe(false);
    expect(inside(b).camera).toBe(inside(b).top);
    expect(inside(b).lid.rotation.x).toBe(0);
    expect(inside(b).box.rotation.x).toBe(0);
    expect(inside(b).box.position.y).toBe(0);
    expect(inside(b).drawer.position.z).toBe(0);
    expect(inside(b).diceLayer.visible).toBe(true);
    run(b, t, 500);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('puts the kafeneio up in place of the plain table, and takes it away at the end', () => {
    const b = board();
    const before = inside(b).scene.children.length;
    const outside = new THREE.Texture();
    b.playIntro(() => {}, { room: new THREE.Texture(), marble: new THREE.Texture(), outside });
    expect(inside(b).scene.children.length).toBe(before + 1);
    expect(inside(b).ground.visible).toBe(false);
    // The closed lid shows the box's inlaid outside.
    expect(inside(b).outside.map).toBe(outside);
    run(b, 1, INTRO_TIMES.end + 100);
    expect(inside(b).scene.children.length).toBe(before);
    expect(inside(b).ground.visible).toBe(true);
    // The picture is cached for the next intro: the board lets it go.
    expect(inside(b).outside.map).toBeNull();
  });

  it('ends at once when skipped', () => {
    const b = board();
    const done = jest.fn();
    b.playIntro(done, {
      room: new THREE.Texture(),
      marble: new THREE.Texture(),
      outside: new THREE.Texture(),
    });
    run(b, 1, 800);
    b.skipIntro();
    expect(done).toHaveBeenCalledTimes(1);
    expect(b.introPlaying).toBe(false);
    expect(inside(b).ground.visible).toBe(true);
    expect(inside(b).lid.rotation.x).toBe(0);
  });

  it.each(['wide', 'deep'] as const)(
    'opens the %s board (on its side) about its upright bar',
    (shape) => {
      const model = board3DFor('carved-walnut', shape)!.model;
      const b = new Board3D(
        gl as never,
        model,
        board3DGeometry(model),
        new THREE.Texture(),
        '#000',
        getTheme('carved-walnut').dice,
      );
      const done = jest.fn();
      expect(b.playIntro(done)).toBe(true);
      let t = run(b, 1, INTRO_TIMES.land);
      const { lid, drawer } = inside(b);
      // Shut: the left half lies on the right half, turned about z.
      expect(lid.children.length).toBeGreaterThan(0);
      expect(lid.rotation.z).toBeCloseTo(-Math.PI);
      expect(lid.rotation.x).toBe(0);
      // The tray strip waits past the screen's right edge.
      expect(drawer.children.length).toBeGreaterThan(0);
      expect(drawer.position.x).toBeCloseTo(2 * TRAY_SLIDE);
      t = run(b, t, INTRO_TIMES.end - INTRO_TIMES.land + 100);
      expect(done).toHaveBeenCalledTimes(1);
      expect(lid.rotation.z).toBe(0);
      expect(drawer.position.x).toBe(0);
      expect(drawer.visible).toBe(true);
      run(b, t, 100);
    },
  );

  it('goes on from where another board was (the phone turned)', () => {
    const b = board();
    const done = jest.fn();
    expect(b.playIntro(done, null, INTRO_TIMES.openTo)).toBe(true);
    b.frame(5000);
    expect(b.introAt).toBe(INTRO_TIMES.openTo);
    // The lid is open already: no new drop.
    expect(inside(b).lid.rotation.x).toBeCloseTo(0);
    b.frame(5000 + INTRO_TIMES.end - INTRO_TIMES.openTo + 50);
    expect(done).toHaveBeenCalledTimes(1);
    expect(b.introAt).toBeNull();
  });

  it('holds on its frame under the game menu, then goes on from there', () => {
    const b = board();
    const done = jest.fn();
    expect(b.playIntro(done)).toBe(true);
    let t = run(b, 1, INTRO_TIMES.land);
    const at = b.introAt!;
    b.holdIntro(true);
    t = run(b, t, INTRO_TIMES.end + 1000);
    expect(done).not.toHaveBeenCalled();
    expect(b.introAt).toBeGreaterThanOrEqual(at);
    expect(b.introAt).toBeLessThan(at + 20);
    b.holdIntro(false);
    t = run(b, t, INTRO_TIMES.end - at - 100);
    expect(done).not.toHaveBeenCalled();
    run(b, t, 200);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('slides the tray strip of a board on its side in from past the screen edge', () => {
    const model = board3DFor('carved-walnut', 'wide')!.model;
    const b = new Board3D(
      gl as never,
      model,
      board3DGeometry(model),
      new THREE.Texture(),
      '#000',
      getTheme('carved-walnut').dice,
    );
    b.playIntro(() => {});
    const { drawer } = inside(b);
    run(b, 1, INTRO_TIMES.slideFrom - 50);
    // Out of sight until it moves.
    expect(drawer.visible).toBe(false);
    run(b, INTRO_TIMES.slideFrom, (INTRO_TIMES.slideTo - INTRO_TIMES.slideFrom) / 2);
    expect(drawer.visible).toBe(true);
    expect(drawer.position.x).toBeGreaterThan(0);
    expect(drawer.position.z).toBe(0);
  });

  it('plays turned with the classic board, the chair at its long side', () => {
    const b = board();
    b.resize(400, 700);
    b.setFrame({ x: 0, y: 200, width: 400, height: 240, turned: true });
    const done = jest.fn();
    expect(b.playIntro(done)).toBe(true);
    let t = run(b, 1, INTRO_TIMES.land);
    const { box, lid, drawer, top } = inside(b);
    // The chair sits at the model's left (-x), so the camera looks along +x.
    expect(inside(b).camera.position.x).toBeLessThan(0);
    expect(lid.rotation.x).toBeCloseTo(Math.PI);
    // The tray strip waits past the screen's right edge (the model's +z), hidden.
    expect(drawer.position.z).toBeCloseTo(2 * TRAY_SLIDE);
    expect(drawer.visible).toBe(false);
    t = run(b, t, INTRO_TIMES.end - INTRO_TIMES.land + 100);
    expect(done).toHaveBeenCalledTimes(1);
    expect(inside(b).camera).toBe(top);
    expect(box.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
    expect(drawer.visible).toBe(true);
    run(b, t, 100);
  });
});
