import { getLayout, getTheme } from '@tavli/themes';

import type { HomeBoardSide } from '@/features/settings/settings';
import { boardLayout } from '@/features/board/boardTheme';
import { fitBoardWithShadow, slotKey, slotRect, type Slot } from '@/features/board/geometry';
import type { BoardShape } from '@/features/board/screenLayout';

import { BOARD3D_GEO, board3DGeometry } from './geometry3d';
import { board3DFor } from './themes3d';
import { buttonThrow } from '@/features/dice-throw/throwPath';
import { boardThrowBox } from '@/features/dice-throw/throwField';
import {
  marksTo3D,
  modelScale,
  slotKindOfKey,
  swipeToModel,
  throwStartToModel,
  toModel,
  toScreen,
  topFrame,
  type ModelPose,
} from './screenMap';

const theme = getTheme('carved-walnut');
const layout = getLayout(theme, 'portrait-rotated');
const screen = fitBoardWithShadow(layout, { width: 390, height: 700 });
const model = BOARD3D_GEO;

describe('screen and model points', () => {
  it('map the board corners onto each other and back', () => {
    expect(toModel(screen, model, { x: screen.x, y: screen.y })).toEqual({
      x: model.x,
      y: model.y,
    });
    const far = toModel(screen, model, {
      x: screen.x + screen.width,
      y: screen.y + screen.height,
    });
    expect(far.x).toBeCloseTo(model.x + model.width, 6);
    expect(far.y).toBeCloseTo(model.y + model.height, 6);
    const p = { x: 123.4, y: 456.7 };
    const back = toScreen(screen, model, toModel(screen, model, p));
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
  });

  it('scale a swipe: place, length and speed', () => {
    const k = modelScale(screen, model);
    const s = swipeToModel(screen, model, {
      x: screen.x,
      y: screen.y,
      dx: 10,
      dy: -20,
      vx: 300,
      vy: 0,
    });
    expect(s).toEqual({ x: model.x, y: model.y, dx: 10 * k, dy: -20 * k, vx: 300 * k, vy: 0 });
    // A tap keeps only its place; the button's throw has none.
    expect(Object.keys(swipeToModel(screen, model, { x: 200, y: 300 }))).toEqual(['x', 'y']);
    expect(swipeToModel(screen, model, {})).toEqual({});
  });

  it('read the slot kind from a slot key', () => {
    expect(slotKindOfKey('p13')).toBe('point');
    expect(slotKindOfKey('bar:player')).toBe('bar');
    expect(slotKindOfKey('tray:opponent')).toBe('tray');
  });

  it('turn highlights into 3D marks in model points', () => {
    expect(marksTo3D(screen, model, undefined)).toBeNull();
    const at = { x: screen.x + screen.width / 2, y: screen.y + screen.height / 4 };
    const marks = marksTo3D(screen, model, {
      select: { key: 'p6:0', x: 0, y: 0, r: 10 },
      targets: [
        { key: 'p3', ...at, r: 10 },
        { key: 'tray:player', ...at, r: 10, steps: 2 },
      ],
    });
    expect(marks?.selected).toBe('p6:0');
    expect(marks?.targets).toEqual([
      { ...toModel(screen, model, at), kind: 'point', steps: 1 },
      { ...toModel(screen, model, at), kind: 'tray', steps: 2 },
    ]);
  });
});

describe('topFrame', () => {
  const view = { width: 390, height: 700 };

  it('puts the model board exactly on the frame', () => {
    const f = topFrame(screen, model, view);
    // Camera x runs along the model's x, camera up along the model's -y, from the middle.
    const sx = (m: number) => ((m - model.width / 2 - f.left) / (f.right - f.left)) * view.width;
    const sy = (m: number) => ((f.top - (model.height / 2 - m)) / (f.top - f.bottom)) * view.height;
    expect(sx(0)).toBeCloseTo(screen.x, 6);
    expect(sx(model.width)).toBeCloseTo(screen.x + screen.width, 6);
    expect(sy(0)).toBeCloseTo(screen.y, 6);
    expect(sy(model.height)).toBeCloseTo(screen.y + screen.height, 6);
  });

  it('turned, puts the model height across and its width up the frame', () => {
    const wide = { width: 700, height: 390 };
    const classic = fitBoardWithShadow(boardLayout(theme, 'classic', 'right'), wide);
    const f = topFrame(classic, model, wide, true);
    // Camera x runs along the model's y, camera up along the model's x.
    const sx = (my: number) => ((my - model.height / 2 - f.left) / (f.right - f.left)) * wide.width;
    const sy = (mx: number) =>
      ((f.top - (mx - model.width / 2)) / (f.top - f.bottom)) * wide.height;
    expect(sx(0)).toBeCloseTo(classic.x, 6);
    expect(sx(model.height)).toBeCloseTo(classic.x + classic.width, 6);
    // The model's right edge is the classic board's top.
    // The classic layout's aspect is the tall one's to a thousandth of a point.
    expect(sy(model.width)).toBeCloseTo(classic.y, 2);
    expect(sy(0)).toBeCloseTo(classic.y + classic.height, 2);
  });
});

describe('the classic and mirrored boards (phase 3)', () => {
  const centre = (r: { x: number; y: number; width: number; height: number }) => ({
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
  });
  const cases: [BoardShape, HomeBoardSide, ModelPose][] = [
    ['tall', 'left', { turned: false, mirrored: true }],
    ['classic', 'right', { turned: true, mirrored: false }],
    ['classic', 'left', { turned: true, mirrored: true }],
  ];

  it.each(cases)(
    '%s with the home on the %s: every slot lands on the model slot',
    (shape, side, pose) => {
      const size = shape === 'tall' ? { width: 390, height: 700 } : { width: 700, height: 390 };
      const geo = fitBoardWithShadow(boardLayout(theme, shape, side), size);
      const slots: Slot[] = [
        ...Array.from({ length: 24 }, (_, i) => ({ kind: 'point' as const, index: i + 1 })),
        { kind: 'bar', side: 'player' },
        { kind: 'bar', side: 'opponent' },
        { kind: 'tray', side: 'player' },
        { kind: 'tray', side: 'opponent' },
      ];
      for (const slot of slots) {
        const on = toModel(geo, model, centre(slotRect(geo, slot)), pose);
        const want = centre(slotRect(model, slot));
        expect([slotKey(slot), on.x]).toEqual([slotKey(slot), expect.closeTo(want.x, 1)]);
        expect([slotKey(slot), on.y]).toEqual([slotKey(slot), expect.closeTo(want.y, 1)]);
        const back = toScreen(geo, model, on, pose);
        expect(back.x).toBeCloseTo(centre(slotRect(geo, slot)).x, 6);
        expect(back.y).toBeCloseTo(centre(slotRect(geo, slot)).y, 6);
      }
    },
  );

  it.each([
    ['wide', 'right'],
    ['wide', 'left'],
    ['deep', 'right'],
    ['deep', 'left'],
  ] as const)('%s with the home on the %s: its own model, every slot on it', (shape, side) => {
    const own = board3DFor('carved-walnut', shape)!;
    const ownGeo = board3DGeometry(own.model);
    const pose = { turned: false, mirrored: side === 'left' };
    const geo = fitBoardWithShadow(boardLayout(theme, shape, side), { width: 800, height: 390 });
    for (let index = 1; index <= 24; index += 1) {
      const slot = { kind: 'point' as const, index };
      const on = toModel(geo, ownGeo, centre(slotRect(geo, slot)), pose);
      const want = centre(slotRect(ownGeo, slot));
      expect(on.x).toBeCloseTo(want.x, 1);
      expect(on.y).toBeCloseTo(want.y, 1);
    }
  });

  it('turns and mirrors a swipe with the board', () => {
    const geo = fitBoardWithShadow(boardLayout(theme, 'classic', 'left'), {
      width: 700,
      height: 390,
    });
    const pose = { turned: true, mirrored: true };
    const k = modelScale(geo, model, pose);
    const s = swipeToModel(geo, model, { dx: 10, dy: -20, vx: 0, vy: 300 }, pose);
    // Screen right is model -y here (mirrored), screen down is model -x (turned).
    expect(s.dx).toBeCloseTo(20 * k, 6);
    expect(s.dy).toBeCloseTo(-10 * k, 6);
    expect(s.vx).toBeCloseTo(-300 * k, 6);
    expect(s.vy).toBeCloseTo(0, 6);
  });
});

describe('throwStartToModel (parity L2)', () => {
  it('a Roll button throw on the turned board comes from the screen bottom, in from the model side', () => {
    const turned: ModelPose = { turned: true, mirrored: false };
    const classic = fitBoardWithShadow(boardLayout(theme, 'classic', 'right'), {
      width: 390,
      height: 700,
    });
    const start = throwStartToModel(classic, model, buttonThrow(boardThrowBox(classic), 0), turned);
    // Screen bottom is the model's left: the die starts in the left half
    // and flies to the right (into the board), not up or down the model.
    expect(start.at.x).toBeLessThan(model.x + model.width / 2);
    expect(start.velocity.x).toBeGreaterThan(0);
    expect(Math.abs(start.velocity.x)).toBeGreaterThan(Math.abs(start.velocity.y));
  });
});
