import { createSeededRng, currentBoard, legalNextMoves } from '@tavli/engine';
import { act, renderHook } from '@testing-library/react-native';

import { flowPaths } from '@/features/board/combined';
import { buildSources, type MovableSource } from '@/features/board/interaction';

import { BOARD3D_GEO } from './geometry3d';
import { PLAY_VIEW, useGame3D } from './useGame3D';

const centre = (r: { x: number; y: number; width: number; height: number }) => ({
  x: r.x + r.width / 2,
  y: r.y + r.height / 2,
});

/** Rolls, then plays both dice one by one with taps; returns the hook and the last move's places. */
async function playWholeTurn() {
  jest.useFakeTimers();
  const { result } = await renderHook(() => useGame3D(createSeededRng(7)));
  await act(async () => {
    result.current.roll();
  });
  await act(async () => {
    result.current.rolled();
  });
  let last: { from: MovableSource['rect']; to: MovableSource['rect'] } | null = null;
  while (result.current.flow.phase === 'moving') {
    const flow = result.current.flow;
    const sources = buildSources(
      BOARD3D_GEO,
      currentBoard(flow),
      PLAY_VIEW,
      flow.state.toMove,
      legalNextMoves(flow),
      flowPaths(flow),
    );
    const source = sources.find((s) => s.targets.some((t) => t.moves.length === 1))!;
    const target = source.targets.find((t) => t.moves.length === 1)!;
    await act(async () => {
      result.current.touch.tap(centre(source.rect));
    });
    await act(async () => {
      result.current.touch.tap(centre(target.rect));
    });
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    last = { from: source.rect, to: target.rect };
  }
  return { result, last: last! };
}

describe('the take-back on the 3D board (#626)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('takes the last move back by tap-tap while the turn waits for Confirm', async () => {
    const { result, last } = await playWholeTurn();
    expect(result.current.flow.phase).toBe('awaiting-confirm');
    expect(result.current.flow.played).toHaveLength(2);
    await act(async () => {
      result.current.touch.tap(centre(last.to));
    });
    expect(result.current.marks.targets).toHaveLength(1);
    await act(async () => {
      result.current.touch.tap(centre(last.from));
    });
    expect(result.current.flow.played).toHaveLength(1);
    expect(result.current.flow.phase).toBe('moving');
  });

  it('takes the last move back by dragging it home', async () => {
    const { result, last } = await playWholeTurn();
    await act(async () => {
      expect(result.current.touch.pick(centre(last.to))).not.toBeNull();
    });
    await act(async () => {
      expect(result.current.touch.drop(centre(last.from))).toBe(true);
    });
    expect(result.current.flow.played).toHaveLength(1);
  });
});
