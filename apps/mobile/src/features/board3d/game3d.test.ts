import { applyGameAction, legalNextMoves } from '@tavli/engine';

import { flowPaths } from '@/features/board/combined';
import { buildSources } from '@/features/board/interaction';

import { BOARD3D_GEO } from './geometry3d';
import { landingFeel } from './moveFeel';
import { newGame, PLAY_VIEW } from './useGame3D';

describe('the landing of a move in the 3D try-out', () => {
  it('gets heavier the more steps one checker moves', () => {
    expect(landingFeel(1)).toEqual({ sound: 'checkerPlace', haptic: 'light' });
    expect(landingFeel(2)).toEqual({ sound: 'board3dFirm', haptic: 'medium' });
    expect(landingFeel(3)).toEqual({ sound: 'board3dHeavy', haptic: 'heavy' });
    expect(landingFeel(4)).toEqual({ sound: 'board3dHeavy', haptic: 'heavy' });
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
});
