import { applyGameAction, currentBoard, legalNextMoves, type GameFlow } from '@tavli/engine';
import { getTheme } from '@tavli/themes';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { boardLayout } from '@/features/board/boardTheme';
import { frozenSlotKeys, layoutBoard } from '@/features/board/boardModel';
import { fitBoard3D, slotRect, type BoardGeometry } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import { buildSources } from '@/features/board/interaction';
import type { DieView } from '@/features/game/gameStore';

import type { RecordingCrashReporter } from '@tavli/contracts';
import { Asset } from 'expo-asset';

import { settingsStore } from '@/features/settings/store';
import { crashReporter } from '@/services';

import { touch } from '../../../test/gestureHandlerMock';
import { renderWithRoot } from '../../../test/render';
import { Board3D, type BoardMarks3D as BoardMarks3DType } from './board3d';
import { InteractiveBoard3D } from './InteractiveBoard3D';
import { newGame, PLAY_VIEW } from './useGame3D';

const theme = getTheme('carved-walnut');
const SIZE = { width: 390, height: 700 };

const centre = (r: { x: number; y: number; width: number; height: number }) => ({
  x: r.x + r.width / 2,
  y: r.y + r.height / 2,
});

/** White has rolled 3-1 at the start of a Portes game. */
function rolled(): GameFlow {
  return applyGameAction(newGame(), { type: 'roll', player: 'white', dice: [3, 1] });
}

async function renderBoard(
  flow: GameFlow,
  extra: Partial<Parameters<typeof InteractiveBoard3D>[0]> = {},
) {
  const onMove = jest.fn(() => true);
  const onGeometry = jest.fn<void, [BoardGeometry]>();
  const element = (more: typeof extra = {}) => (
    <InteractiveBoard3D
      theme={theme}
      board={currentBoard(flow)}
      view={PLAY_VIEW}
      mover={flow.state.toMove}
      legal={legalNextMoves(flow)}
      positionKey="p1"
      flights={[]}
      onFlightDone={() => {}}
      onMove={onMove}
      testID="board"
      {...extra}
      {...more}
    />
  );
  const { rerender } = await renderWithRoot(element());
  // The space, then the GL view's own fill, get their size.
  const layout = { nativeEvent: { layout: { x: 0, y: 0, ...SIZE } } };
  await act(async () => {
    fireEvent(screen.getByTestId('board').parent!, 'layout', layout);
  });
  await act(async () => {
    fireEvent(screen.getByTestId('board'), 'layout', layout);
  });
  // The engine starts after its color map loads.
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
  return { onMove, onGeometry, rerender: (more: typeof extra) => rerender(element(more)) };
}

describe('<InteractiveBoard3D />', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('reports the same geometry the Skia board fits on screen', async () => {
    const onGeometry = jest.fn();
    await renderBoard(rolled(), { onGeometry });
    expect(onGeometry).toHaveBeenCalled();
    const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
    // Parity R7: the points, the bar and the trays are the Skia board's, to the point.
    expect(geo).toEqual(fitBoard3D(boardLayout(theme, 'tall', 'right'), SIZE));
  });

  it('plays a move with tap, tap in screen points', async () => {
    const onGeometry = jest.fn();
    const flow = rolled();
    const { onMove } = await renderBoard(flow, { onGeometry });
    const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
    const sources = buildSources(
      geo,
      currentBoard(flow),
      PLAY_VIEW,
      'white',
      legalNextMoves(flow),
      [],
    );
    const source = sources[0]!;
    const target = source.targets[0]!;
    await act(async () => {
      touch('board-tap', [centre(source.rect)]);
    });
    await act(async () => {
      touch('board-tap', [centre(target.rect)]);
    });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith(target.moves[0], geo, null);
  });

  it('plays a move with a drag, from where the finger let go', async () => {
    const onGeometry = jest.fn();
    const flow = rolled();
    const { onMove } = await renderBoard(flow, { onGeometry });
    const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
    const sources = buildSources(
      geo,
      currentBoard(flow),
      PLAY_VIEW,
      'white',
      legalNextMoves(flow),
      [],
    );
    const source = sources[0]!;
    const target = source.targets[0]!;
    const from = centre(source.rect);
    const to = centre(target.rect);
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    await act(async () => {
      touch('board-pan', [from, mid, to]);
    });
    expect(onMove).toHaveBeenCalledTimes(1);
    const [move, , at] = onMove.mock.calls[0] as unknown as [
      unknown,
      unknown,
      { x: number; y: number },
    ];
    expect(move).toEqual(target.moves[0]);
    // The drop point comes back in screen points.
    expect(at.x).toBeCloseTo(to.x, 0);
    expect(at.y).toBeCloseTo(to.y, 0);
  });

  it('reports a swipe in screen points when no checker can move', async () => {
    const onBoardSwipe = jest.fn();
    await renderBoard(newGame(), { onBoardSwipe });
    await act(async () => {
      touch('board-pan', [
        { x: 200, y: 500 },
        { x: 200, y: 420 },
        { x: 200, y: 300 },
      ]);
    });
    expect(onBoardSwipe).toHaveBeenCalledTimes(1);
    const swipe = onBoardSwipe.mock.calls[0][0] as { x: number; y: number; dy: number };
    expect(swipe.x).toBeCloseTo(200, 0);
    expect(swipe.y).toBeCloseTo(500, 0);
    expect(swipe.dy).toBeLessThan(0);
  });

  it('throws a swipe at its fastest moment, not the speed as the finger lifts', async () => {
    const onBoardSwipe = jest.fn();
    await renderBoard(newGame(), { onBoardSwipe });
    await act(async () => {
      touch('board-pan', [
        { x: 200, y: 500, velocityX: 0, velocityY: -400 },
        { x: 200, y: 420, velocityX: 0, velocityY: -2400 },
        { x: 200, y: 300, velocityX: 0, velocityY: -300 },
      ]);
    });
    const swipe = onBoardSwipe.mock.calls[0][0] as { vy: number };
    expect(swipe.vy).toBe(-2400);
  });

  it('reports a tap on the board when no checker can move', async () => {
    const onBoardTap = jest.fn();
    await renderBoard(newGame(), { onBoardTap });
    await act(async () => {
      touch('board-tap', [{ x: SIZE.width / 2, y: SIZE.height / 2 }]);
    });
    expect(onBoardTap).toHaveBeenCalledTimes(1);
  });

  it('draws the classic board with the home on the left, and plays it with taps (P2)', async () => {
    settingsStore.setState({ homeBoardSide: 'left' });
    try {
      const onGeometry = jest.fn();
      const flow = rolled();
      const { onMove } = await renderBoard(flow, { onGeometry, layout: 'classic' });
      const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
      expect(geo).toEqual(fitBoard3D(boardLayout(theme, 'classic', 'left'), SIZE));
      // The view flips the picture for the home on the left.
      expect(screen.getByTestId('board-canvas').props.style).toEqual(
        expect.objectContaining({ transform: [{ scaleX: -1 }] }),
      );
      const sources = buildSources(
        geo,
        currentBoard(flow),
        PLAY_VIEW,
        'white',
        legalNextMoves(flow),
        [],
      );
      const source = sources[0]!;
      const target = source.targets[0]!;
      await act(async () => {
        touch('board-tap', [centre(source.rect)]);
      });
      await act(async () => {
        touch('board-tap', [centre(target.rect)]);
      });
      expect(onMove).toHaveBeenCalledWith(target.moves[0], geo, null);
    } finally {
      settingsStore.setState({ homeBoardSide: 'right' });
    }
  });

  it.each(['wide', 'deep'] as const)(
    'draws the %s board with its own model, at the Skia geometry (P2, R7)',
    async (shape) => {
      const onGeometry = jest.fn();
      const flow = rolled();
      const { onMove } = await renderBoard(flow, { onGeometry, layout: shape });
      const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
      expect(geo).toEqual(fitBoard3D(boardLayout(theme, shape, 'right'), SIZE));
      const sources = buildSources(
        geo,
        currentBoard(flow),
        PLAY_VIEW,
        'white',
        legalNextMoves(flow),
        [],
      );
      const target = sources[0]!.targets[0]!;
      await act(async () => {
        touch('board-tap', [centre(sources[0]!.rect)]);
      });
      await act(async () => {
        touch('board-tap', [centre(target.rect)]);
      });
      expect(onMove).toHaveBeenCalledWith(target.moves[0], geo, null);
    },
  );

  it('badges the to-enter stacks and marks frozen checkers over the picture (M8, M10)', async () => {
    const view = { viewer: 'white' as const, direction: SAMPLE_DIRECTIONS.asodioFrozen };
    const board = SAMPLE_POSITIONS.asodioFrozen;
    const frozen = frozenSlotKeys({ white: [18, 16, 14], black: [5] }, view);
    const onGeometry = jest.fn();
    await renderBoard(newGame(), {
      onGeometry,
      board,
      view,
      legal: [],
      marks: { frozen },
    });
    const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
    const picture = layoutBoard(geo, board, view, { frozen });
    const marked = picture.checkers.filter((c) => c.frozen);
    expect(marked.length).toBeGreaterThan(0);
    for (const c of marked) {
      const mark = screen.getByTestId(`board-marks-frozen-${c.key}`, {
        includeHiddenElements: true,
      });
      expect(StyleSheet.flatten(mark.props.style)).toMatchObject({
        left: c.x - c.r,
        top: c.y - c.r,
      });
    }
    // Asodio's stacks waiting to enter always show their count.
    const loading = SAMPLE_POSITIONS.asodioLoading;
    await renderBoard(newGame(), { onGeometry, board: loading, view, legal: [] });
    const counts = layoutBoard(
      onGeometry.mock.calls.at(-1)![0] as BoardGeometry,
      loading,
      view,
    ).badges;
    expect(counts.length).toBeGreaterThan(0);
    for (const b of counts) {
      const badge = screen.getByTestId(`board-marks-badge-${b.key}`, {
        includeHiddenElements: true,
      });
      expect(badge).toHaveTextContent(String(b.count), { exact: true });
    }
  });

  it('shows no stack counts over the game-start intro', async () => {
    const view = { viewer: 'white' as const, direction: SAMPLE_DIRECTIONS.asodioFrozen };
    const loading = SAMPLE_POSITIONS.asodioLoading;
    await renderBoard(newGame(), {
      board: loading,
      view,
      legal: [],
      intro: { onDone: () => {} },
    });
    expect(screen.queryByTestId('board-marks', { includeHiddenElements: true })).toBeNull();
    await renderBoard(newGame(), { board: loading, view, legal: [] });
    expect(screen.getByTestId('board-marks', { includeHiddenElements: true })).toBeTruthy();
  });

  describe('the cue, the hint and a missed tap (P12, P14, P18)', () => {
    const lastMarks = (spy: jest.SpyInstance) =>
      spy.mock.calls.at(-1)![0] as BoardMarks3DType | null;
    let spy: jest.SpyInstance;
    beforeEach(() => {
      spy = jest.spyOn(Board3D.prototype, 'setMarks');
    });
    afterEach(() => {
      spy.mockRestore();
    });

    it('rings every checker that may move while none is selected (P14)', async () => {
      const flow = rolled();
      const onGeometry = jest.fn();
      await renderBoard(flow, { cue: true, onGeometry });
      const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
      const sources = buildSources(
        geo,
        currentBoard(flow),
        PLAY_VIEW,
        'white',
        legalNextMoves(flow),
        [],
      );
      expect(lastMarks(spy)?.cues).toHaveLength(sources.length);
      // A pick ends the cue: the selected ring and its targets show instead.
      await act(async () => {
        touch('board-tap', [centre(sources[0]!.rect)]);
      });
      expect(lastMarks(spy)?.cues).toEqual([]);
      expect(lastMarks(spy)?.selected).not.toBeNull();
    });

    it("rings the hint's checkers and targets (P18)", async () => {
      const flow = rolled();
      const geo = fitBoard3D(boardLayout(theme, 'tall', 'right'), SIZE);
      const sources = buildSources(
        geo,
        currentBoard(flow),
        PLAY_VIEW,
        'white',
        legalNextMoves(flow),
        [],
      );
      const hint = [sources[0]!.targets[0]!.moves[0]!];
      await renderBoard(flow, { hint });
      const marks = lastMarks(spy);
      expect(marks?.cues?.length).toBeGreaterThan(0);
      expect(marks?.targets.length).toBeGreaterThan(0);
    });

    it('says a tap after a pick that hits no target missed (P12)', async () => {
      const flow = rolled();
      const onGeometry = jest.fn();
      const onMissTap = jest.fn();
      await renderBoard(flow, { onGeometry, onMissTap });
      const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
      const sources = buildSources(
        geo,
        currentBoard(flow),
        PLAY_VIEW,
        'white',
        legalNextMoves(flow),
        [],
      );
      await act(async () => {
        touch('board-tap', [centre(sources[0]!.rect)]);
      });
      // Point 12 is far from every target of a 3-1 at the start.
      const far = centre(slotRect(geo, { kind: 'point', index: 12 }));
      await act(async () => {
        touch('board-tap', [far]);
      });
      expect(onMissTap).toHaveBeenCalledTimes(1);
    });
  });

  it('gives back its GL view while the screen is not on top, and builds it again (R3)', async () => {
    const onMove = jest.fn(() => true);
    const flow = rolled();
    const onGeometry = jest.fn();
    const { rerender } = await renderBoard(flow, { onMove, onGeometry });
    expect(screen.getByTestId('board-canvas')).toBeOnTheScreen();
    await act(async () => {
      await rerender({ onMove, onGeometry, active: false });
    });
    expect(screen.queryByTestId('board-canvas')).toBeNull();
    await act(async () => {
      await rerender({ onMove, onGeometry, active: true });
    });
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(screen.getByTestId('board-canvas')).toBeOnTheScreen();
    // The new scene takes taps again.
    const geo = onGeometry.mock.calls.at(-1)![0] as BoardGeometry;
    const sources = buildSources(
      geo,
      currentBoard(flow),
      PLAY_VIEW,
      'white',
      legalNextMoves(flow),
      [],
    );
    const source = sources[0]!;
    await act(async () => {
      touch('board-tap', [centre(source.rect)]);
    });
    await act(async () => {
      touch('board-tap', [centre(source.targets[0]!.rect)]);
    });
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it('falls back to the Skia board and reports when the 3D scene cannot start (R4)', async () => {
    const reporter = crashReporter as RecordingCrashReporter;
    reporter.clear();
    const load = jest.spyOn(Asset, 'fromModule').mockReturnValue({
      downloadAsync: () => Promise.reject(new Error('no texture')),
    } as never);
    const onRendererFailed = jest.fn();
    const onLanded = jest.fn();
    await renderBoard(rolled(), {
      onRendererFailed,
      dice: { dice: [], rollKey: 0, onLanded, throwing: null } as never,
    });
    load.mockRestore();
    expect(screen.queryByTestId('board-canvas')).toBeNull();
    // The Skia board took its place (it draws its canvas after its own layout).
    expect(screen.getByTestId('board', { includeHiddenElements: true })).toBeTruthy();
    expect(onRendererFailed).toHaveBeenCalledTimes(1);
    expect(onLanded).toHaveBeenCalledTimes(1);
    expect(reporter.reports).toEqual([
      expect.objectContaining({ kind: 'exception', context: { tags: { feature: 'board3d' } } }),
    ]);
  });

  it('throws a roll whose dice showed at rest under the same key first', async () => {
    const throws = jest.spyOn(Board3D.prototype, 'rollDice');
    const onDone = jest.fn();
    const views: DieView[] = [
      { value: 3, used: false },
      { value: 1, used: false },
    ];
    const { rerender } = await renderBoard(rolled(), {
      dice: { dice: views, rollKey: '0:2', throwing: null },
    });
    expect(throws).toHaveBeenLastCalledWith([3, 1], null, true);
    await act(async () => {
      rerender({
        dice: {
          dice: views,
          rollKey: '0:2',
          throwing: { key: '0:2', values: [6, 6], swipe: null, nearEnd: 'bottom', onDone },
        },
      });
    });
    expect(throws).toHaveBeenLastCalledWith([6, 6], expect.anything(), false);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    throws.mockRestore();
  });

  it('says when its dice are still, with the motion they were given', async () => {
    const onStill = jest.fn();
    const views: DieView[] = [
      { value: 3, used: false },
      { value: 1, used: false },
    ];
    await renderBoard(rolled(), {
      dice: { dice: views, rollKey: '0:2', throwing: null, motion: 'm1', onStill },
    });
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(onStill).toHaveBeenLastCalledWith('m1');
  });

  it('ends each flight on time', async () => {
    const onFlightDone = jest.fn();
    const flow = rolled();
    await renderBoard(flow, {
      onFlightDone,
      flights: [
        {
          id: 'f1',
          delay: 0,
          from: { x: 10, y: 10 },
          to: { x: 100, y: 100 },
          owner: 'white',
        } as never,
      ],
    });
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(onFlightDone).toHaveBeenCalledWith('f1');
  });

  it('flies an id again once its flight left the list (online views, tour undo)', async () => {
    const onFlightDone = jest.fn();
    const flow = rolled();
    const flight = {
      id: 'm2:0',
      delay: 0,
      from: { x: 10, y: 10 },
      to: { x: 100, y: 100 },
      owner: 'white',
    } as never;
    const { rerender } = await renderBoard(flow, { onFlightDone, flights: [flight] });
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    // The screen drops it, and a later view brings the same id.
    await act(async () => {
      rerender({ onFlightDone, flights: [] });
    });
    await act(async () => {
      rerender({ onFlightDone, flights: [flight] });
    });
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(onFlightDone).toHaveBeenCalledTimes(2);
  });
});
