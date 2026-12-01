import { createBoard } from '@tavli/engine';

import { countIn, layoutIndexOf, type BoardView } from '@/features/board/boardModel';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';

import { CHECKER_THICKNESS, checkerProfile } from './checkerProfile';
import { CARVED_WALNUT_MODEL, decodePart, restHeight } from './model';
import { sandboxMove } from './sandbox';

const view: BoardView = { viewer: 'white', direction: SAMPLE_DIRECTIONS.start };
const point = (absolute: number) =>
  ({ kind: 'point', index: layoutIndexOf(absolute, view) }) as const;

describe('the 3D board model', () => {
  const model = CARVED_WALNUT_MODEL;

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
    expect(kinds).toEqual(new Set(['wood', 'brass', 'brassDark']));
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
