import { applyGameAction, currentBoard, legalNextMoves } from '@tavli/engine';

import { flowPaths } from '@/features/board/combined';
import { buildSources, withTakeBack } from '@/features/board/interaction';

import { BOARD3D_GEO } from './geometry3d';
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { targetMark } from './marks3d';
import { landingFeel, STOP_FEEL } from './moveFeel';
import { newGame, PLAY_VIEW } from './useGame3D';

describe('the landing of a move in the 3D try-out', () => {
  const names = (steps: number, landing?: 'place' | 'hit' | 'off') =>
    landingFeel(steps, landing).sounds.map((s) => s.name);

  it('lays one theme take per die, at most three, and a stronger haptic', () => {
    expect(names(1)).toEqual(['checkerPlace']);
    expect(names(2)).toEqual(['checkerPlace', 'checkerPlace']);
    expect(names(3)).toHaveLength(3);
    expect(names(4)).toHaveLength(3);
    expect(landingFeel(1).haptic).toBe('light');
    expect(landingFeel(2).haptic).toBe('medium');
    expect(landingFeel(4).haptic).toBe('heavy');
  });

  it('starts each take a little after the one before', () => {
    const at = landingFeel(4).sounds.map((s) => s.at);
    expect(at[0]).toBe(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('lands a hit with the hit sound and a bear-off with the bear-off sound', () => {
    expect(names(1, 'hit')).toEqual(['checkerHit']);
    expect(names(2, 'hit')).toEqual(['checkerHit', 'checkerPlace']);
    expect(names(1, 'off')).toEqual(['bearOff']);
    expect(landingFeel(1, 'hit').haptic).toBe('medium');
  });

  it('only ticks on the stops of a long move', () => {
    expect(STOP_FEEL.sounds).toEqual([]);
  });
});

describe('the 3D target marks', () => {
  const style = getTheme('carved-walnut').highlights;
  const discs = (g: THREE.Group) =>
    g.children.filter((m) => m instanceof THREE.Mesh && m.geometry instanceof THREE.CircleGeometry)
      .length;

  it('fill a single-die target, and give a combined one a dot per die', () => {
    // A single target: the faint fill. A combined one: no fill, four dots with an outline each.
    expect(discs(targetMark(style, 20, 1))).toBe(1);
    expect(discs(targetMark(style, 20, 4))).toBe(8);
  });
});

describe('play mode', () => {
  it('lights the targets of a checker, one checker playing a whole double too', () => {
    const flow = applyGameAction(newGame(), { type: 'roll', player: 'white', dice: [1, 1] });
    const sources = buildSources(
      BOARD3D_GEO,
      flow.state.board,
      PLAY_VIEW,
      'white',
      legalNextMoves(flow),
      flowPaths(flow),
    );
    expect(sources.length).toBeGreaterThan(0);
    const longest = Math.max(...sources.flatMap((s) => s.targets.map((t) => t.moves.length)));
    expect(longest).toBe(4);
  });

  it('lets the checker moved last go back where it came from', () => {
    const rolled = applyGameAction(newGame(), { type: 'roll', player: 'white', dice: [6, 5] });
    const move = buildSources(
      BOARD3D_GEO,
      currentBoard(rolled),
      PLAY_VIEW,
      'white',
      legalNextMoves(rolled),
    )[0]?.targets[0]?.move;
    if (!move) throw new Error('no move');
    const moved = applyGameAction(rolled, { type: 'move', player: 'white', move });
    const forward = buildSources(
      BOARD3D_GEO,
      currentBoard(moved),
      PLAY_VIEW,
      'white',
      legalNextMoves(moved),
      flowPaths(moved),
    );
    const sources = withTakeBack(BOARD3D_GEO, currentBoard(moved), PLAY_VIEW, 'white', forward, [
      move,
    ]);
    expect(sources.some((s) => s.targets.some((t) => t.undo))).toBe(true);
  });
});
