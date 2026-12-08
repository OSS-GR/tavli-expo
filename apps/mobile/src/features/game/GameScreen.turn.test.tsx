import { fitScreenBoard } from '../../../test/boardRenderer';
import { InlineBotRunner, createBot } from '@tavli/bot';
import {
  createBoard,
  createGameFlow,
  createSeededRng,
  legalNextMoves,
  portes,
  type BoardState,
  type PerPlayer,
  type PlayerId,
} from '@tavli/engine';
import { getLayout, getTheme } from '@tavli/themes';
import { themes } from '@tavli/ui';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { AccessibilityInfo } from 'react-native';

import { slotRect, stackPosition } from '@/features/board/geometry';
import { DEFAULT_SETTINGS } from '@/features/settings/settings';
import { settingsStore } from '@/features/settings/store';
import i18n from '@/i18n';
import { storage } from '@/services';

import {
  CONFIRM_HINT_KEY,
  CONFIRM_HINT_TURNS,
  reloadConfirmHintForTest,
  turnNoteKey,
} from './confirmHint';
import { createGameStore, type GameStore } from './gameStore';
import { PASS_NOTICE_MS, GameScreen, MATCH_END_DELAY_MS, type BotSeat } from './GameScreen';
import type { Seat } from './seats';

import { runOnFakeTimers, setupUser } from '../../../test/clock';
import { touch } from '../../../test/gestureHandlerMock';
import { renderWithRoot } from '../../../test/render';
import { LANDSCAPE_SE, PORTRAIT_SE, resetWindow, setWindow } from '../../../test/window';

const SIZE = { width: 375, height: 500 };
const geo = fitScreenBoard(getLayout(getTheme('walnut-kafeneio'), 'portrait-rotated'), SIZE);
const PAN = 'game-board-pan';

const center = (slot: Parameters<typeof slotRect>[1]) => {
  const r = slotRect(geo, slot);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const point = (index: number) => center({ kind: 'point', index });
const top = (index: number, count: number) =>
  stackPosition(geo, { kind: 'point', index }, count, count - 1);

function newStore(targetPoints = 3): GameStore {
  return createGameStore({
    players: { white: 'Ann', black: 'Bob' },
    targetPoints,
    rng: createSeededRng(5),
  });
}

/** Puts the current game on `board`, with `player` to roll. */
function setPosition(store: GameStore, board: BoardState, player: PlayerId = 'white') {
  const { flow } = store.getState();
  const state = { ...portes.initialState({ startingPlayer: player }), board };
  store.setState({ flow: { ...flow, game: createGameFlow({ state, starter: player }) } });
}

async function show(store: GameStore, props: Partial<ComponentProps<typeof GameScreen>> = {}) {
  await renderWithRoot(<GameScreen store={store} {...props} />);
  await act(async () => {
    fireEvent(screen.getByTestId('game-board', { includeHiddenElements: true }), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, ...SIZE } },
    });
  });
}

/** Ann (White) starts with 6-1; the opening card is closed. */
async function annMoves61(store = newStore()) {
  store.getState().dispatch({ type: 'rollOpening', player: 'white', die: 6 });
  store.getState().dispatch({ type: 'rollOpening', player: 'black', die: 1 });
  await show(store);
  // The opening card takes taps on the whole board area, not only on the card.
  expect(screen.getByTestId('opening-overlay')).toHaveStyle({ flex: 1 });
  await act(async () => {
    fireEvent.press(screen.getByTestId('opening-overlay'));
  });
  return store;
}

const button = (name: RegExp | string) => screen.getByRole('button', { name });
const phase = (store: GameStore) => store.getState().flow.game.phase;

// The opening result, the pass inlay and the match end run on timers.
runOnFakeTimers();

beforeEach(async () => {
  await act(async () => {
    settingsStore.setState({ ...DEFAULT_SETTINGS });
  });
});

describe('<GameScreen /> undo and confirm', () => {
  it('takes back one move at a time', async () => {
    const user = setupUser();
    const store = await annMoves61();
    expect(button('Undo')).toBeDisabled();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    expect(store.getState().flow.game.played).toHaveLength(2);
    await user.press(button('Undo'));
    expect(store.getState().flow.game.played.map((m) => `${m.from}/${m.to}`)).toEqual(['13/7']);
    expect(phase(store)).toBe('moving');
  });

  it('enables Confirm only when the turn is complete, then passes the turn', async () => {
    const user = setupUser();
    const store = await annMoves61();
    expect(button('Confirm')).toBeDisabled();
    await touch(PAN, [top(13, 5), point(7)]);
    expect(button('Confirm')).toBeDisabled();
    expect(screen.queryByTestId('confirm-hint')).toBeNull();
    await touch(PAN, [top(8, 3), point(7)]);
    expect(button('Confirm')).toBeEnabled();
    expect(screen.getByText('All dice used. Confirm or undo.')).toBeOnTheScreen();

    await user.press(button('Confirm'));
    expect(phase(store)).toBe('awaiting-roll');
    expect(store.getState().flow.game.state.toMove).toBe('black');
    expect(button('Roll dice, or swipe the board')).toBeOnTheScreen();
  });

  it('ends the turn by itself with auto-confirm on', async () => {
    await act(async () => {
      settingsStore.getState().setSetting('autoConfirmMoves', true);
    });
    const store = await annMoves61();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    expect(phase(store)).toBe('awaiting-roll');
    expect(store.getState().flow.game.state.toMove).toBe('black');
  });
});

describe('<GameScreen /> "All dice used" note (#575)', () => {
  const hint = () => screen.queryByTestId('confirm-hint');
  const saved = () => storage.getString(CONFIRM_HINT_KEY);

  it('counts each turn it shows, once, and keeps it for that turn', async () => {
    const user = setupUser();
    await annMoves61();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    expect(hint()).toBeOnTheScreen();
    expect(saved()).toBe('1');
    await user.press(button('Undo'));
    expect(hint()).toBeNull();
    await touch(PAN, [top(8, 3), point(7)]);
    expect(hint()).toBeOnTheScreen();
    expect(saved()).toBe('1');
  });

  it('stays on the turn that reached the limit', async () => {
    const user = setupUser();
    storage.setString(CONFIRM_HINT_KEY, String(CONFIRM_HINT_TURNS - 1));
    reloadConfirmHintForTest();
    await annMoves61();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    expect(hint()).toBeOnTheScreen();
    expect(saved()).toBe(String(CONFIRM_HINT_TURNS));
    await user.press(button('Undo'));
    await touch(PAN, [top(8, 3), point(7)]);
    expect(hint()).toBeOnTheScreen();
  });

  it('shows no more after the limit, also in a new app run', async () => {
    storage.setString(CONFIRM_HINT_KEY, String(CONFIRM_HINT_TURNS));
    reloadConfirmHintForTest();
    await annMoves61();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    expect(button('Confirm')).toBeEnabled();
    expect(hint()).toBeNull();
    // Screen readers still hear that no die is left.
    expect(screen.getByLabelText(/0 left to play/)).toBeOnTheScreen();
    expect(saved()).toBe(String(CONFIRM_HINT_TURNS));
  });

  it('counts a bad saved value as done', async () => {
    storage.setString(CONFIRM_HINT_KEY, 'oops');
    reloadConfirmHintForTest();
    await annMoves61();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    expect(button('Confirm')).toBeEnabled();
    expect(hint()).toBeNull();
  });
});

describe('<GameScreen /> a die you cannot play (#579)', () => {
  const note = () => screen.queryByTestId('lost-dice-hint');
  // tavli-match.md #10: White may play the 6 or the 5, not both: the 6 wins.
  const higherDie = createBoard(
    { white: { points: { 13: 14, 10: 1 } }, black: { points: { 18: 2, 17: 2, 24: 11 } } },
    'contrary',
  );
  // tavli-match.md #9: no checker can move 6, only the 5 plays.
  const blockedSix = createBoard(
    { white: { points: { 13: 15 } }, black: { points: { 18: 2, 23: 2, 24: 11 } } },
    'contrary',
  );

  async function rolled(board: BoardState, dice: [5 | 6, 5 | 6]) {
    const store = newStore();
    setPosition(store, board);
    await show(store);
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice });
    });
    return store;
  }

  it('names the higher die rule at once, then asks for Confirm in place of "All dice used"', async () => {
    await rolled(higherDie, [6, 5]);
    expect(note()).toHaveTextContent(
      "The 5 can't be played\nOnly one die moves, so it must be the 6.",
    );
    // Screen readers hear it from the dice label (the note is hidden from them).
    expect(
      screen.getByLabelText(
        "Dice 6-5, 1 left to play. The 5 can't be played. Only one die moves, so it must be the 6.",
      ),
    ).toBeOnTheScreen();
    await touch(PAN, [top(10, 1), point(4)]);
    expect(button('Confirm')).toBeEnabled();
    expect(note()).toHaveTextContent(/^The 5 can't be played\. Confirm or undo\./);
    expect(screen.queryByTestId('confirm-hint')).toBeNull();
    expect(storage.getString(turnNoteKey('lost.higherDie'))).toBe('1');
    expect(storage.getString(CONFIRM_HINT_KEY)).toBeUndefined();
  });

  it('shows no note for a blocked die (#596): the slashed die says it, then "All dice used"', async () => {
    await rolled(blockedSix, [6, 5]);
    expect(note()).toBeNull();
    expect(
      screen.getByLabelText(
        "Dice 6-5, 1 left to play. The 6 can't be played. No checker can move 6 now.",
      ),
    ).toBeOnTheScreen();
    await touch(PAN, [top(13, 15), point(8)]);
    expect(button('Confirm')).toBeEnabled();
    expect(note()).toBeNull();
    expect(screen.getByTestId('confirm-hint')).toHaveTextContent('All dice used. Confirm or undo.');
    expect(storage.getString(CONFIRM_HINT_KEY)).toBe('1');
  });

  it('stops after the limit', async () => {
    storage.setString(turnNoteKey('lost.higherDie'), String(CONFIRM_HINT_TURNS));
    reloadConfirmHintForTest();
    await rolled(higherDie, [6, 5]);
    expect(note()).toBeNull();
    // The dice still say it, with the reason.
    expect(screen.getByLabelText(/The 5 can't be played\. Only one die moves/)).toBeOnTheScreen();
  });

  it('loses no dice on the turn that ends the game (#596, tavli-match.md #39)', async () => {
    // White's last two checkers are on the 6: a 6-6 bears both off.
    const lastTwo = createBoard(
      { white: { points: { 6: 2 }, off: 13 }, black: { points: { 24: 15 } } },
      'contrary',
    );
    const store = newStore();
    setPosition(store, lastTwo);
    await show(store);
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice: [6, 6] });
    });
    const play = async () => {
      const move = legalNextMoves(store.getState().flow.game)[0]!.moves[0]!;
      await act(async () => {
        store.getState().dispatch({ type: 'move', player: 'white', move });
      });
    };
    await play();
    await play();
    expect(phase(store)).toBe('awaiting-confirm');
    expect(note()).toBeNull();
    expect(screen.queryByLabelText(/can't be played/)).toBeNull();
    expect(screen.getByLabelText('Dice 6-6-6-6, 0 left to play')).toBeOnTheScreen();
    expect(storage.getString(turnNoteKey('lost.higherDie'))).toBeUndefined();
  });
});

describe('<GameScreen /> turn indicator', () => {
  it('marks the player to move, and flips the board to them (flip)', async () => {
    const user = setupUser();
    const store = await annMoves61();
    const bottom = () => within(screen.getByTestId('strip-bottom'));
    const upper = () => within(screen.getByTestId('strip-top'));
    expect(bottom().getByText('Ann')).toBeOnTheScreen();
    // Gold words on the seat, no ALL-CAPS pill (#499).
    expect(bottom().getByText(/^Your turn/)).toBeOnTheScreen();
    expect(upper().queryByText(/Your turn/)).toBeNull();
    expect(screen.queryByText('YOUR TURN')).toBeNull();

    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    // The moves change nothing in the strip: it has no pip count (#238).
    expect(screen.getByTestId('strip-bottom')).toHaveAccessibleName(
      'Ann, 0 of 3 points, Your turn',
    );
    await user.press(button('Confirm'));
    expect(bottom().getByText('Bob')).toBeOnTheScreen();
    expect(bottom().getByText(/^Your turn/)).toBeOnTheScreen();
    expect(upper().getByText('Ann')).toBeOnTheScreen();
    expect(store.getState().flow.game.state.toMove).toBe('black');
  });

  it('keeps White at the bottom in fixed view', async () => {
    const user = setupUser();
    await act(async () => {
      settingsStore.getState().setSetting('boardFlipMode', 'fixed');
    });
    await annMoves61();
    await touch(PAN, [top(13, 5), point(7)]);
    await touch(PAN, [top(8, 3), point(7)]);
    await user.press(button('Confirm'));
    const bottom = within(screen.getByTestId('strip-bottom'));
    expect(bottom.getByText('Ann')).toBeOnTheScreen();
    expect(bottom.queryByText(/Your turn/)).toBeNull();
    expect(within(screen.getByTestId('strip-top')).getByText(/^Your turn/)).toBeOnTheScreen();
  });
});

// Face-to-face (#394): the phone lies flat between the players. The board
// stays still; the buttons and the cards go to the player whose turn it is.
describe('<GameScreen /> face-to-face (#394)', () => {
  const playWhiteTurn = async (store: GameStore) => {
    while (store.getState().flow.game.phase === 'moving') {
      const next = legalNextMoves(store.getState().flow.game)[0];
      if (next === undefined) break;
      await act(async () => {
        store.getState().dispatch({ type: 'move', player: 'white', move: next.moves[0]! });
      });
    }
    await act(async () => {
      store.getState().dispatch({ type: 'confirm', player: 'white' });
    });
  };

  it('turns the buttons to the top player on their turn, and the board stays', async () => {
    await act(async () => {
      settingsStore.getState().setSetting('boardFlipMode', 'faceToFace');
    });
    const store = await annMoves61();
    const faceTop = () => screen.getByTestId('face-top-controls');
    // Ann's turn: the buttons are at the bottom, the top box is empty.
    expect(within(faceTop()).queryByTestId('game-controls')).toBeNull();
    expect(screen.getByTestId('game-controls')).toBeOnTheScreen();
    expect(faceTop()).not.toHaveStyle({ transform: [{ rotate: '180deg' }] });

    await playWhiteTurn(store);
    expect(store.getState().flow.game.state.toMove).toBe('black');
    // Bob's turn: the buttons are at the top edge, upside down.
    expect(within(faceTop()).getByTestId('game-controls')).toBeOnTheScreen();
    expect(faceTop()).toHaveStyle({ transform: [{ rotate: '180deg' }] });
    expect(within(faceTop()).getByTestId('roll-button')).toBeOnTheScreen();
    // The board does not turn: Ann keeps the bottom seat.
    expect(within(screen.getByTestId('strip-bottom')).getByText('Ann')).toBeOnTheScreen();
  });

  it('keeps the buttons at the bottom in Flip view', async () => {
    const store = await annMoves61();
    await playWhiteTurn(store);
    expect(screen.queryByTestId('face-top-controls')).toBeNull();
    expect(within(screen.getByTestId('strip-bottom')).getByText('Bob')).toBeOnTheScreen();
  });

  it('is off vs the bot: the human sits at the bottom', async () => {
    await act(async () => {
      settingsStore.getState().setSetting('boardFlipMode', 'faceToFace');
    });
    const store = newStore();
    store.getState().dispatch({ type: 'rollOpening', player: 'white', die: 6 });
    store.getState().dispatch({ type: 'rollOpening', player: 'black', die: 1 });
    const bot: BotSeat = {
      player: 'black',
      difficulty: 'easy',
      runner: new InlineBotRunner(createBot()),
      rng: createSeededRng(1),
      timing: { beforeRollMs: 0, moveMs: 0, thinkMs: () => 0 },
    };
    await show(store, { bot });
    expect(screen.queryByTestId('face-top-controls')).toBeNull();
  });
});

// The strips show no pip count (#238): the owner removed it.
describe('<GameScreen /> strips without a pip count (#238)', () => {
  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await resetWindow();
  });

  it.each([
    ['portrait', 'en', PORTRAIT_SE, 'Ann, 0 of 3 points, Your turn', 'Bob, 0 of 3 points'],
    ['landscape', 'en', LANDSCAPE_SE, 'Ann, 0 of 3 points, Your turn', 'Bob, 0 of 3 points'],
    ['portrait', 'el', PORTRAIT_SE, 'Ann, 0 από 3 πόντους, Σειρά σου', 'Bob, 0 από 3 πόντους'],
    ['landscape', 'el', LANDSCAPE_SE, 'Ann, 0 από 3 πόντους, Σειρά σου', 'Bob, 0 από 3 πόντους'],
  ] as const)(
    '%s, %s: only the name and the turn; the score between the seats',
    async (layout, language, window, you, them) => {
      await setWindow(window);
      await act(async () => {
        await i18n.changeLanguage(language);
      });
      await annMoves61();
      const bottom = screen.getByTestId('strip-bottom');
      const upper = screen.getByTestId('strip-top');
      if (layout === 'landscape') {
        // The stacked seats of the left rail, with the score between them.
        const rail = within(screen.getByTestId('game-left'));
        expect(rail.getByTestId('strip-top')).toBe(upper);
        expect(rail.getByTestId('game-score', { includeHiddenElements: true })).toBeTruthy();
      }
      // The score once between the seats, not on them, and the game under it.
      expect(screen.getByTestId('game-score', { includeHiddenElements: true })).toHaveTextContent(
        language === 'en' ? '0 – 0first to 3Portes' : '0 – 0στους 3Πόρτες',
      );
      expect(bottom).not.toHaveTextContent(/of 3|από 3/);
      expect(bottom).toHaveAccessibleName(you);
      expect(upper).toHaveAccessibleName(them);
      for (const strip of [bottom, upper]) {
        // No "Pips 167" or «Πόντοι 167».
        expect(strip).not.toHaveTextContent(/pip|πόντ|167/i);
      }
      // Portes has no note: the other seat has no status line, and yours
      // says only the turn, with no dice text (#499, Figma "18").
      expect(upper).not.toHaveTextContent(/·/);
      expect(bottom).toHaveTextContent(language === 'en' ? /Your turn$/ : /Σειρά σου$/);
      expect(bottom).not.toHaveTextContent(/6-1/);
      // No plate: a brass ring around the checker marks the seat to move.
      const accent = themes['walnut-kafeneio'].colors.accent;
      expect(screen.getByTestId('strip-bottom-halo')).toHaveStyle({ borderColor: accent });
      expect(screen.getByTestId('strip-top-halo')).toHaveStyle({ borderColor: 'transparent' });
    },
  );
});

// Ann is on the bar and Bob holds all six entry points.
const closedBoard = createBoard(
  {
    white: { points: { 6: 14 }, bar: 1 },
    black: { points: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 13: 3 } },
  },
  'contrary',
);

describe('<GameScreen /> no legal moves', () => {
  const closed = closedBoard;

  it('shows the inlay on the bar, slashes the dice and closes on a tap (#613)', async () => {
    const user = setupUser();
    const store = newStore();
    setPosition(store, closed);
    await show(store);
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice: [6, 6] });
    });
    expect(store.getState().flow.game.state.toMove).toBe('black');
    const inlay = within(screen.getByTestId('pass-inlay'));
    expect(inlay.getByText('No moves')).toBeOnTheScreen();
    expect(inlay.getByText('Ann rolled 6-6 · Bob’s turn')).toBeOnTheScreen();
    expect(screen.getByTestId('pass-inlay')).toHaveProp(
      'accessibilityLabel',
      'No moves. Ann rolled 6-6. Bob’s turn',
    );
    // The dice of the pass stay on the board, all slashed: none can be played.
    expect(
      screen.getByLabelText(/^Dice 6-6-6-6, 0 left to play\. 4 dice can't be played/),
    ).toBeOnTheScreen();
    // No scrim: the board stays in view, also for screen readers.
    expect(screen.getByTestId('game-board')).toBeOnTheScreen();
    // The board stays with Ann until the inlay closes.
    expect(within(screen.getByTestId('strip-bottom')).getByText('Ann')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Roll dice, or swipe the board' })).toBeNull();

    await user.press(screen.getByTestId('pass-inlay-cover'));
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
    expect(within(screen.getByTestId('strip-bottom')).getByText('Bob')).toBeOnTheScreen();
    expect(button('Roll dice, or swipe the board')).toBeOnTheScreen();
  });

  it('your own pass closes by itself after 2 s too (#613)', async () => {
    const store = newStore();
    setPosition(store, closed);
    await show(store);
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice: [5, 2] });
    });
    await act(async () => {
      jest.advanceTimersByTime(PASS_NOTICE_MS / 2);
    });
    // A settings change draws the screen again meanwhile: the time does not start again.
    await act(async () => {
      settingsStore.setState({ showHints: false });
    });
    await act(async () => {
      jest.advanceTimersByTime(PASS_NOTICE_MS / 2 - 100);
    });
    expect(
      within(screen.getByTestId('pass-inlay')).getByText('Ann rolled 5-2 · Bob’s turn'),
    ).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(110);
    });
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
  });

  it('with a screen reader on, the inlay waits for its Close action (#613)', async () => {
    const reader = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    const store = newStore();
    setPosition(store, closed);
    await show(store);
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice: [5, 2] });
    });
    await act(async () => {
      jest.advanceTimersByTime(PASS_NOTICE_MS * 10);
    });
    const inlay = screen.getByTestId('pass-inlay');
    expect(inlay).toHaveProp('accessibilityActions', [{ name: 'activate', label: 'Close' }]);
    await act(async () => {
      fireEvent(inlay, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    });
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
    // Back to the RN mock's answer (no screen reader): mockRestore would
    // leave a mock that returns undefined.
    reader.mockResolvedValue(false);
  });
});

describe('<GameScreen /> no legal moves vs the bot (#178)', () => {
  const seats: PerPlayer<Seat> = {
    white: { name: 'You', label: 'You', turnLabel: 'Your turn', you: true },
    black: { name: 'Bot', label: 'Bot · Easy', turnLabel: 'Playing', you: false },
  };
  const bot: BotSeat = {
    player: 'black',
    difficulty: 'easy',
    runner: new InlineBotRunner(createBot()),
    rng: createSeededRng(1),
    timing: { beforeRollMs: 0, moveMs: 0, thinkMs: () => 0 },
  };
  // The bot (Black) is on the bar and you hold all six entry points.
  const botClosed = createBoard(
    {
      white: { points: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 13: 3 } },
      black: { points: { 6: 14 }, bar: 1 },
    },
    'contrary',
  );
  const tick = async (ms: number) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
  };
  /** The bot rolls (no wait before the roll) and passes; its card shows. */
  async function botPasses(paused = false) {
    const store = newStore();
    setPosition(store, botClosed, 'black');
    await show(store, { seats, bot });
    await tick(0);
    expect(store.getState().flow.game.state.toMove).toBe('white');
    expect(screen.getByTestId('pass-inlay')).toBeOnTheScreen();
    if (paused) await screen.rerender(<GameScreen store={store} seats={seats} bot={bot} paused />);
    return store;
  }

  it('your pass closes after 2 s; then the bot plays its turn', async () => {
    const store = newStore();
    setPosition(store, closedBoard);
    await show(store, { seats, bot });
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice: [6, 6] });
    });
    const inlay = within(screen.getByTestId('pass-inlay'));
    expect(inlay.getByText('No moves for you')).toBeOnTheScreen();
    expect(inlay.getByText('You rolled 6-6 · Bot’s turn')).toBeOnTheScreen();
    // The bot waits while the inlay shows: it has not rolled.
    await tick(PASS_NOTICE_MS - 100);
    expect(screen.getByTestId('pass-inlay')).toBeOnTheScreen();
    expect(store.getState().flow.game.state.dice).toBeNull();

    await tick(110);
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
    // A whole bot turn at Normal speed (#172) takes a few seconds of fake time.
    await waitFor(() => expect(store.getState().flow.game.state.toMove).toBe('white'), {
      timeout: 30_000,
    });
    const rolls = store.getState().flow.log.filter((e) => e.type === 'roll');
    expect(rolls.length).toBeGreaterThan(1);
  });

  it('the bot’s pass shows 2 s, then you can roll', async () => {
    await botPasses();
    const inlay = within(screen.getByTestId('pass-inlay'));
    expect(inlay.getByText('No moves')).toBeOnTheScreen();
    expect(inlay.getByText(/^Bot rolled \d-\d · Your turn$/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Roll dice, or swipe the board' })).toBeNull();
    await tick(PASS_NOTICE_MS - 100);
    expect(screen.getByTestId('pass-inlay')).toBeOnTheScreen();
    await tick(110);
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
    expect(button('Roll dice, or swipe the board')).toBeOnTheScreen();
  });

  it('a tap closes the bot’s pass sooner', async () => {
    const user = setupUser();
    await botPasses();
    await user.press(screen.getByTestId('pass-inlay-cover'));
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
    expect(button('Roll dice, or swipe the board')).toBeOnTheScreen();
  });

  it('the bot’s pass does not close while the screen is paused (menu open)', async () => {
    const store = await botPasses(true);
    await tick(PASS_NOTICE_MS * 3);
    expect(screen.getByTestId('pass-inlay')).toBeOnTheScreen();
    // Back from the menu: the inlay shows its full time again.
    await screen.rerender(<GameScreen store={store} seats={seats} bot={bot} />);
    await tick(PASS_NOTICE_MS - 100);
    expect(screen.getByTestId('pass-inlay')).toBeOnTheScreen();
    await tick(110);
    expect(screen.queryByTestId('pass-inlay')).toBeNull();
  });
});

describe('<GameScreen /> game and match end', () => {
  // Ann bears off her last checker; Bob has borne off none: diplo.
  const lastChecker = createBoard(
    { white: { points: { 1: 1 }, off: 14 }, black: { points: { 6: 15 } } },
    'contrary',
  );
  // The same, but Bob has borne off one checker: mono.
  const lastCheckerMono = createBoard(
    { white: { points: { 1: 1 }, off: 14 }, black: { points: { 6: 14 }, off: 1 } },
    'contrary',
  );

  async function winGame(
    store: GameStore,
    board = lastChecker,
    props: Partial<ComponentProps<typeof GameScreen>> = {},
  ) {
    const user = setupUser();
    setPosition(store, board);
    await show(store, props);
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'white', dice: [3, 2] });
    });
    // Tap the checker, then the tray.
    await touch(PAN, [top(1, 1)]);
    await touch(PAN, [center({ kind: 'tray', side: 'player' })]);
    await user.press(button('Confirm'));
    return user;
  }

  it('shows the winner, diplo, why, and the score, then starts the next game', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const store = newStore(3);
    const onHome = jest.fn();
    const user = await winGame(store, lastChecker, { onHome });
    const sheet = within(screen.getByTestId('game-end-card'));
    expect(sheet.getByRole('header', { name: 'Ann wins the game!' })).toBeOnTheScreen();
    expect(sheet.getByText('Diplo · +2 points')).toBeOnTheScreen();
    expect(sheet.getByText('Bob did not bear off any checker.')).toBeOnTheScreen();
    expect(sheet.getByText('Match')).toBeOnTheScreen();
    expect(sheet.getByText('Ann 2 – 0 Bob')).toBeOnTheScreen();
    expect(sheet.getByText('First to 3 points')).toBeOnTheScreen();
    // Pass-and-play: the winner is a human, so the celebration plays.
    // Screen readers skip it (hidden from accessibility).
    expect(screen.queryByTestId('game-celebration')).toBeNull();
    expect(
      screen.getByTestId('game-celebration', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    // Screen readers hear the result.
    expect(announce).toHaveBeenCalledWith(
      'Ann wins the game! Diplo · +2 points Bob did not bear off any checker. Ann 2 – 0 Bob',
    );
    // No moves on the final board while the sheet shows.
    expect(screen.queryByTestId('roll-button')).toBeNull();

    await user.press(button('Home'));
    expect(onHome).toHaveBeenCalled();
    await user.press(button('Next game, Ann starts'));
    const { game } = store.getState().flow;
    expect(game.phase).toBe('awaiting-roll');
    expect(game.state.toMove).toBe('white');
    expect(store.getState().flow.match.games).toHaveLength(1);
    expect(screen.queryByTestId('game-end-card')).toBeNull();
    announce.mockRestore();
  });

  it('shows mono with no reason line when the loser has borne off', async () => {
    const store = newStore(3);
    await winGame(store, lastCheckerMono);
    const sheet = within(screen.getByTestId('game-end-card'));
    expect(sheet.getByText('Mono · +1 point')).toBeOnTheScreen();
    expect(sheet.queryByText(/did not bear off/)).toBeNull();
    expect(sheet.getByText('Ann 1 – 0 Bob')).toBeOnTheScreen();
    // No Home button without `onHome`.
    expect(screen.queryByRole('button', { name: 'Home' })).toBeNull();
  });

  it('skips the game-end sheet at the target and asks for the match-end screen', async () => {
    const store = newStore(2);
    const onMatchOver = jest.fn();
    await winGame(store, lastChecker, { onMatchOver });
    expect(store.getState().flow.match.status).toBe('finished');
    expect(screen.queryByTestId('game-end-card')).toBeNull();
    // The final position stays a moment, so the last checker lands first.
    expect(onMatchOver).not.toHaveBeenCalled();
    expect(screen.queryByTestId('roll-button')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(MATCH_END_DELAY_MS);
    });
    expect(onMatchOver).toHaveBeenCalledTimes(1);
  });
});

describe('a player who cannot move with any roll (#728)', () => {
  it('says why the same player rolls again', async () => {
    const store = newStore();
    // White on the bar against Black's six doors, Black to roll.
    const board = createBoard(
      {
        white: { points: { 6: 14 }, bar: 1 },
        black: { points: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 13: 3 } },
      },
      'contrary',
    );
    setPosition(store, board, 'black');
    await show(store);
    const line = 'Ann cannot move with any roll. Bob rolls again.';
    expect(screen.queryByText(line)).toBeNull();
    await act(async () => {
      const { dispatch } = store.getState();
      dispatch({ type: 'roll', player: 'black', dice: [6, 5] });
      dispatch({ type: 'move', player: 'black', move: { from: 13, to: 7, die: 6 } });
      dispatch({ type: 'move', player: 'black', move: { from: 13, to: 8, die: 5 } });
      dispatch({ type: 'confirm', player: 'black' });
    });
    expect(store.getState().flow.game.state.toMove).toBe('black');
    expect(await screen.findByText(line)).toBeTruthy();
    // Black's next roll ends the line.
    await act(async () => {
      store.getState().dispatch({ type: 'roll', player: 'black', dice: [2, 1] });
    });
    expect(screen.queryByText(line)).toBeNull();
  });
});
