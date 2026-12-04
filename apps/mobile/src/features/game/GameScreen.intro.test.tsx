/**
 * "Grab a chair" (#509): when a match opens, the table scene plays over the
 * board, on a cover that fades out, before the opening card. Once per match, never on a rematch; a tap
 * skips it; Reduce motion skips it. On fake timers: the intro waits on a timer.
 */
import { createSeededRng, getPreset } from '@tavli/engine';
import { act, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { INTRO_TIMES } from '@/features/board3d/intro3d';
import { resetIntrosForTest } from '@/features/intro/introRuns';
import { TABLE_SCENE_MS } from '@/features/intro/tableMotion';

import { createGameStore, type GameStore } from './gameStore';
import {
  GameScreen,
  INTRO_3D_LOAD_MS,
  INTRO_UI_FADE_MS,
  INTRO_3D_SPARE_MS,
  TABLE_INTRO_LEAD_MS,
  TABLE_INTRO_MS,
} from './GameScreen';

import { useIntroShowing } from './introLock';

import { ON_3D_BOARD, skiaOnly } from '../../../test/boardRenderer';
import { runOnFakeTimers, setupUser } from '../../../test/clock';

import { renderWithRoot as render } from '../../../test/render';
import { DUO_OPEN, resetWindow, setWindow } from '../../../test/window';

const hidden = { includeHiddenElements: true };

function newStore(): GameStore {
  const portes = getPreset('portes');
  return createGameStore({
    players: { white: 'Ann', black: 'Bob' },
    targetPoints: 3,
    // A rematch opens with a roll too, so it could show the intro.
    rules: { ...portes, match: { ...portes.match, rematchStarter: 'openingRoll' } },
    rng: createSeededRng(5),
  });
}

async function wait(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

const intro = () => screen.queryByTestId('table-intro', hidden);
const openingCard = () => screen.queryByTestId('opening-card', hidden);

runOnFakeTimers();

beforeEach(() => {
  resetIntrosForTest({ matches: true });
});

describe('<GameScreen /> table intro (#509)', () => {
  // On the 3D board the box itself plays the intro (below).
  skiaOnly('Q5')('plays the scene first, then shows the opening card', async () => {
    await render(<GameScreen store={newStore()} />);
    expect(intro()).toBeOnTheScreen();
    expect(screen.getByTestId('table-intro-scene', hidden)).toBeTruthy();
    expect(openingCard()).toBeNull();

    // The cover hides the board while the screen slides in and the scene plays.
    await wait(TABLE_INTRO_LEAD_MS + TABLE_SCENE_MS);
    expect(screen.getByTestId('table-intro-cover', hidden)).toBeTruthy();
    expect(openingCard()).toBeNull();

    await wait(TABLE_INTRO_MS - TABLE_INTRO_LEAD_MS - TABLE_SCENE_MS - 1);
    expect(intro()).toBeOnTheScreen();
    await wait(1);
    expect(intro()).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });

  skiaOnly('Q5')('skips to the opening card on a tap', async () => {
    const user = setupUser();
    await render(<GameScreen store={newStore()} />);
    await user.press(screen.getByTestId('table-intro'));
    expect(intro()).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });

  it('plays once per match: the same match on a new screen goes to the card', async () => {
    const store = newStore();
    const first = await render(<GameScreen store={store} />);
    await wait(TABLE_INTRO_MS);
    await first.unmount();
    await render(<GameScreen store={store} />);
    expect(intro()).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });

  it('plays none on a rematch, which the app shows on a new screen', async () => {
    const store = newStore();
    const first = await render(<GameScreen store={store} />);
    await wait(TABLE_INTRO_MS);
    // A rematch needs a finished match.
    await act(async () => {
      store.getState().dispatch({ type: 'resignMatch', player: 'black' });
    });
    await first.unmount();
    // Like the match-end route: rematch, then a new game screen.
    await act(async () => {
      store.getState().rematch();
    });
    await render(<GameScreen store={store} />);
    expect(intro()).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });

  it('keeps only the menu while it plays, then fades the game in', async () => {
    const user = setupUser();
    await render(<GameScreen store={newStore()} onOpenMenu={() => {}} />);
    const look = (testID: string) => {
      const view = screen.getByTestId(testID, hidden);
      return {
        opacity: StyleSheet.flatten(view.props.style).opacity as number | undefined,
        touch: view.props.pointerEvents as string | undefined,
      };
    };
    expect(screen.getByTestId('menu-button')).toBeOnTheScreen();
    for (const part of ['game-intro-fade-lead', 'game-controls']) {
      expect(look(part)).toEqual({ opacity: 0, touch: 'none' });
    }
    await user.press(screen.getByTestId(ON_3D_BOARD ? 'board-intro' : 'table-intro', hidden));
    await wait(INTRO_UI_FADE_MS);
    // The test's Reanimated reads a style at a render: the opening card's
    // roll gives one.
    await user.press(screen.getByTestId('opening-overlay', hidden));
    for (const part of ['game-intro-fade-lead', 'game-controls']) {
      expect(look(part)).toEqual({ opacity: 1, touch: 'box-none' });
    }
  });

  it('keeps its layout through a fold, then follows the window', async () => {
    const user = setupUser();
    try {
      await render(<GameScreen store={newStore()} />);
      // The open iPhone Duo mid-way: the same portrait layout, on the bigger screen.
      await setWindow(DUO_OPEN);
      expect(screen.getByTestId('game-controls', hidden)).toBeTruthy();
      expect(screen.queryByTestId('game-right', hidden)).toBeNull();
      await user.press(screen.getByTestId(ON_3D_BOARD ? 'board-intro' : 'table-intro', hidden));
      // Once it ends, rows: the buttons on the rail.
      expect(screen.queryByTestId('game-controls', hidden)).toBeNull();
      expect(screen.getByTestId('game-right', hidden)).toBeTruthy();
    } finally {
      await resetWindow();
    }
  });

  it('says while it shows, so the game route holds the orientation', async () => {
    const user = setupUser();
    const seen: boolean[] = [];
    function Watch() {
      seen.push(useIntroShowing());
      return null;
    }
    await render(
      <>
        <Watch />
        <GameScreen store={newStore()} />
      </>,
    );
    expect(seen.at(-1)).toBe(true);
    await user.press(screen.getByTestId(ON_3D_BOARD ? 'board-intro' : 'table-intro', hidden));
    expect(seen.at(-1)).toBe(false);
  });

  it('plays none with Reduce motion', async () => {
    const reduce = jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    try {
      await render(<GameScreen store={newStore()} />);
      expect(intro()).toBeNull();
      expect(openingCard()).toBeOnTheScreen();
    } finally {
      reduce.mockRestore();
    }
  });

  it('plays none in a test unless the test turns it on', async () => {
    resetIntrosForTest();
    await render(<GameScreen store={newStore()} />);
    expect(intro()).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });
});

(ON_3D_BOARD ? describe : describe.skip)('<GameScreen /> intro on the 3D board', () => {
  it('plays the box intro on the board, then shows the opening card', async () => {
    await render(<GameScreen store={newStore()} />);
    expect(screen.getByTestId('board-intro', hidden)).toBeTruthy();
    expect(screen.queryByTestId('table-intro-scene', hidden)).toBeNull();
    expect(openingCard()).toBeNull();
    // The test's GL board never starts it (no pictures load), like a slow
    // phone: the card waits for the load too, and never shows over the box.
    await wait(INTRO_TIMES.end + INTRO_3D_SPARE_MS);
    expect(screen.getByTestId('board-intro', hidden)).toBeTruthy();
    expect(openingCard()).toBeNull();
    await wait(INTRO_3D_LOAD_MS);
    expect(screen.queryByTestId('board-intro', hidden)).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });

  it('skips to the opening card on a tap', async () => {
    const user = setupUser();
    await render(<GameScreen store={newStore()} />);
    await user.press(screen.getByTestId('board-intro', hidden));
    expect(openingCard()).toBeOnTheScreen();
  });

  it('waits under the game menu and goes on when it closes', async () => {
    const store = newStore();
    const view = await render(<GameScreen store={store} paused />);
    await wait(INTRO_TIMES.end + INTRO_3D_SPARE_MS + INTRO_3D_LOAD_MS + 1000);
    expect(screen.getByTestId('board-intro', hidden)).toBeTruthy();
    expect(openingCard()).toBeNull();
    await view.rerender(<GameScreen store={store} />);
    await wait(INTRO_TIMES.end + INTRO_3D_SPARE_MS + INTRO_3D_LOAD_MS);
    expect(screen.queryByTestId('board-intro', hidden)).toBeNull();
    expect(openingCard()).toBeOnTheScreen();
  });
});
