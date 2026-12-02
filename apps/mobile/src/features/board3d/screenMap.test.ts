import { getLayout, getTheme } from '@tavli/themes';

import { fitBoardWithShadow } from '@/features/board/geometry';

import { BOARD3D_GEO } from './geometry3d';
import {
  marksTo3D,
  modelScale,
  slotKindOfKey,
  swipeToModel,
  toModel,
  toScreen,
  topFrame,
} from './screenMap';

const layout = getLayout(getTheme('carved-walnut'), 'portrait-rotated');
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
  it('puts the model board exactly on the frame', () => {
    const view = { width: 390, height: 700 };
    const f = topFrame(screen, model, view);
    // The model's edges, as fractions of the view, are the frame's.
    const sx = (m: number) => ((m - f.left) / (f.right - f.left)) * view.width;
    const sy = (m: number) => ((m - f.top) / (f.bottom - f.top)) * view.height;
    expect(sx(0)).toBeCloseTo(screen.x, 6);
    expect(sx(model.width)).toBeCloseTo(screen.x + screen.width, 6);
    expect(sy(0)).toBeCloseTo(screen.y, 6);
    expect(sy(model.height)).toBeCloseTo(screen.y + screen.height, 6);
  });
});
