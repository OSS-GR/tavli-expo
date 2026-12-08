import type { createRecordingAnalytics } from '@tavli/contracts';
import {
  VARIANT_REGISTRY,
  asodio,
  createBoard,
  createGameFlow,
  createSeededRng,
  getVariant,
  portes,
  type Dice,
  type PerPlayer,
  type PlayerId,
  type SideLayout,
} from '@tavli/engine';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { themes } from '@tavli/ui';

import { BOT_SPEED_TIMING, type BotTiming } from '@/features/bot/botTurn';
import { SAMPLE_POSITIONS } from '@/features/board/positions';
import { MATCH_END_DELAY_MS } from '@/features/game/GameScreen';
import {
  BOARD_LAYOUT_MODES,
  DEFAULT_SETTINGS,
  type BoardLayoutMode,
} from '@/features/settings/settings';
import { settingsStore } from '@/features/settings/store';
import i18n from '@/i18n';
import { analytics } from '@/services';

import { MatchScreen } from './MatchScreen';
import { createSessionRegistry, type MatchSession } from './sessions';
import { defaultSetup, type MatchSetup } from './setup';

import { runOnFakeTimers, setupUser } from '../../../test/clock';
import { renderWithRoot } from '../../../test/render';

const FAST = {
  beforeRollMs: 20,
  afterRollMs: 5,
  doubleMs: 5,
  moveMs: 5,
  hitMs: 0,
  landMs: 5,
  thinkMs: () => 5,
};
const WAIT = { timeout: 4000 };

/** The game-end chip is filled (diplo) or outlined (mono, per checker, #245). */
const expectChip = (filled: boolean) => {
  const chip = screen.getByTestId('game-end-chip');
  if (filled) expect(chip).not.toHaveStyle({ backgroundColor: 'transparent' });
  else expect(chip).toHaveStyle({ backgroundColor: 'transparent' });
};

function session(setup: MatchSetup, seed = 11): MatchSession {
  return createSessionRegistry({ createRng: () => createSeededRng(seed) }).start(setup);
}

/** Skips the opening roll: `starter` is to roll on the Portes start. */
function startWith(s: MatchSession, starter: PlayerId) {
  const state = portes.initialState({ startingPlayer: starter });
  s.store.setState({
    flow: { ...s.store.getState().flow, game: createGameFlow({ state, starter }) },
  });
}

function show(s: MatchSession, timing: Partial<BotTiming> = FAST) {
  const props = {
    onExit: jest.fn(),
    onSettings: jest.fn(),
    onRules: jest.fn(),
    onMatchOver: jest.fn(),
  };
  const view = renderWithRoot(<MatchScreen session={s} botTiming={timing} {...props} />);
  return { props, view };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const game = (s: MatchSession) => s.store.getState().flow.game;

// The bot waits and thinks on timers, and the game screen closes its cards
// on timers (see test/clock.ts).
runOnFakeTimers();

beforeEach(async () => {
  await act(async () => {
    settingsStore.setState({ ...DEFAULT_SETTINGS });
  });
});

describe('<MatchScreen /> vs bot', () => {
  it('rolls both opening dice with one tap', async () => {
    const user = setupUser();
    const s = session(defaultSetup('bot'));
    await show(s).view;

    expect(within(screen.getByTestId('strip-bottom')).getByText('You')).toBeOnTheScreen();
    // The bot's seat: its name, then the level (#499). In portrait the game
    // name sits under the score, between the seats.
    expect(within(screen.getByTestId('strip-top')).getByText('Bot')).toBeOnTheScreen();
    expect(within(screen.getByTestId('strip-top')).getByText('Easy')).toBeOnTheScreen();
    expect(
      screen.getByTestId('game-score-name', { includeHiddenElements: true }),
    ).toHaveTextContent('Portes');
    await user.press(button('Roll to start, or swipe the board'));
    const opening = game(s).opening;
    expect(opening?.ties.length || (opening?.white !== null && opening?.black !== null)).toBe(true);
  });

  it('plays the bot turn through the flow and locks your controls meanwhile', async () => {
    const s = session(defaultSetup('bot'));
    startWith(s, 'black');
    await show(s, { ...FAST, beforeRollMs: 150 }).view;

    // The bot's turn: a locked box, no Roll button, the bot strip is active.
    expect(screen.getByTestId('bot-turn')).toHaveTextContent("Bot's turn…");
    expect(screen.queryByTestId('roll-button')).toBeNull();
    expect(within(screen.getByTestId('strip-top')).getByText(/^Playing/)).toBeOnTheScreen();

    await waitFor(() => expect(screen.getByTestId('roll-button')).toBeOnTheScreen(), WAIT);
    const { lastTurn, state } = game(s);
    expect(lastTurn?.player).toBe('black');
    expect(lastTurn?.moves.length).toBeGreaterThan(0);
    expect(state.toMove).toBe('white');
    expect(within(screen.getByTestId('strip-bottom')).getByText(/^Your turn/)).toBeOnTheScreen();
  });

  it('waits while the menu is open and goes on after Resume', async () => {
    const user = setupUser();
    const s = session(defaultSetup('bot'));
    startWith(s, 'black');
    // The bot waits 600 ms before it rolls. On the fake clock the tap on the
    // menu takes 130 ms (setupUser), so the menu opens before the bot rolls.
    await show(s, { ...FAST, beforeRollMs: 600 }).view;

    await user.press(button('Game menu'));
    expect(screen.getByTestId('game-menu')).toBeOnTheScreen();
    expect(game(s).phase).toBe('awaiting-roll');
    // The menu stays open much longer than the bot's wait.
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(game(s).phase).toBe('awaiting-roll');
    expect(game(s).state.toMove).toBe('black');

    await user.press(button('Resume'));
    await waitFor(() => expect(game(s).state.toMove).toBe('white'), WAIT);
  });

  it('resigns the game after the confirm dialog (diplo at the start)', async () => {
    const user = setupUser();
    const s = session({ ...defaultSetup('bot'), targetPoints: 3 });
    startWith(s, 'white');
    const { props, view } = show(s);
    await view;

    await user.press(button('Game menu'));
    const menu = screen.getByTestId('game-menu');
    expect(
      within(menu).getByLabelText('Portes · vs Bot (Easy) · You 0 – 0 Bot · first to 3'),
    ).toBeOnTheScreen();
    await user.press(button('Resign this game, Bot wins 2 points'));

    const dialog = screen.getByTestId('resign-game-dialog');
    expect(
      within(dialog).getByText(
        'Bot wins 2 points (diplo), because you have not borne off any checker yet.',
      ),
    ).toBeOnTheScreen();
    expect(within(dialog).getByText('Match after resign: You 0 – 2 Bot (to 3)')).toBeOnTheScreen();

    // Keep playing closes the dialog and changes nothing.
    await user.press(button('Keep playing'));
    expect(screen.queryByTestId('resign-game-dialog')).toBeNull();
    expect(game(s).phase).toBe('awaiting-roll');

    await user.press(button('Game menu'));
    await user.press(button('Resign this game, Bot wins 2 points'));
    await user.press(button('Resign'));
    expect(game(s).result).toEqual({ winner: 'black', points: 2, reason: 'resigned' });
    const card = screen.getByTestId('game-end-card');
    expect(within(card).getByText('Bot wins the game!')).toBeOnTheScreen();
    // The card says why it is a diplo (#181).
    expect(
      within(card).getByText('Diplo: you resigned before you bore off a checker.'),
    ).toBeOnTheScreen();
    expect(within(card).getByText('You 0 – 2 Bot')).toBeOnTheScreen();
    expectChip(true);
    // Vs the bot, a bot win is not celebrated.
    expect(screen.queryByTestId('game-celebration', { includeHiddenElements: true })).toBeNull();

    await user.press(within(card).getByRole('button', { name: 'Home' }));
    expect(props.onExit).toHaveBeenCalled();
  });

  it('offers Review on the game-end sheet when the route gives it (#215)', async () => {
    const user = setupUser();
    const s = session({ ...defaultSetup('bot'), targetPoints: 3 });
    startWith(s, 'white');
    const onReview = jest.fn();
    await renderWithRoot(
      <MatchScreen
        session={s}
        botTiming={FAST}
        onExit={jest.fn()}
        onSettings={jest.fn()}
        onRules={jest.fn()}
        onMatchOver={jest.fn()}
        onReview={onReview}
      />,
    );
    await act(async () => {
      s.store.getState().dispatch({ type: 'resign', player: 'black' });
    });
    const card = screen.getByTestId('game-end-card');
    await user.press(within(card).getByRole('button', { name: 'Review' }));
    expect(onReview).toHaveBeenCalledTimes(1);
    // The sheet stays: Back from the review returns to it.
    expect(screen.getByTestId('game-end-card')).toBeOnTheScreen();
  });

  it('has no Review button without a review to open', async () => {
    const s = session({ ...defaultSetup('bot'), targetPoints: 3 });
    startWith(s, 'white');
    await show(s).view;
    await act(async () => {
      s.store.getState().dispatch({ type: 'resign', player: 'black' });
    });
    expect(screen.getByTestId('game-end-card')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
  });

  it('resigns the match and asks for the match-end screen', async () => {
    const user = setupUser();
    const s = session(defaultSetup('bot'));
    startWith(s, 'white');
    const { props, view } = show(s);
    await view;

    await user.press(button('Game menu'));
    await user.press(button('Resign the match, Bot wins the match'));
    // The game in play counts for the bot, like Resign game (2026-11-09).
    expect(
      screen.getByText('Bot wins the match. The game in play counts: Bot wins 2 points.'),
    ).toBeOnTheScreen();
    expect(screen.getByText(/^Match after resign: You 0 – 2 Bot \(to \d\)$/)).toBeOnTheScreen();
    await user.press(button('Resign'));

    expect(s.store.getState().flow.match.winner).toBe('black');
    expect(s.store.getState().flow.match.score).toEqual({ white: 0, black: 2 });
    // No card over the board: the match-end screen opens after a moment.
    expect(screen.queryByTestId('game-end-card')).toBeNull();
    expect(props.onMatchOver).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(MATCH_END_DELAY_MS);
    });
    expect(props.onMatchOver).toHaveBeenCalledTimes(1);
  });

  it('Resign match in the next game after a resigned game adds that game: 0–4 (#181)', async () => {
    const user = setupUser();
    const s = session({ ...defaultSetup('bot'), targetPoints: 5 });
    startWith(s, 'white');
    const { props, view } = show(s);
    await view;

    await user.press(button('Game menu'));
    await user.press(button('Resign this game, Bot wins 2 points'));
    await user.press(button('Resign'));
    expect(s.store.getState().flow.match.score).toEqual({ white: 0, black: 2 });
    await user.press(button(/^Next game/));
    // The bot starts game 2: the menu stops it.
    await user.press(button('Game menu'));
    expect(
      within(screen.getByTestId('game-menu')).getByLabelText(
        'Portes · vs Bot (Easy) · You 0 – 2 Bot · first to 5',
      ),
    ).toBeOnTheScreen();
    await user.press(button('Resign the match, Bot wins the match'));
    expect(
      screen.getByText('Bot wins the match. The game in play counts: Bot wins 2 points.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Match after resign: You 0 – 4 Bot (to 5)')).toBeOnTheScreen();
    await user.press(button('Resign'));

    expect(s.store.getState().flow.match).toMatchObject({
      status: 'finished',
      winner: 'black',
      resignedBy: 'white',
      score: { white: 0, black: 4 },
    });
    expect(s.store.getState().flow.match.games).toHaveLength(2);
    await act(async () => {
      jest.advanceTimersByTime(MATCH_END_DELAY_MS);
    });
    expect(props.onMatchOver).toHaveBeenCalledTimes(1);
  });

  it('opens rules, settings and home from the menu', async () => {
    const user = setupUser();
    const s = session(defaultSetup('bot'));
    startWith(s, 'white');
    const { props, view } = show(s);
    await view;

    await user.press(button('Game menu'));
    await user.press(button('How to play Portes'));
    expect(props.onRules).toHaveBeenCalled();
    expect(screen.queryByTestId('game-menu')).toBeNull();

    await user.press(button('Game menu'));
    await user.press(button('Settings'));
    expect(props.onSettings).toHaveBeenCalled();

    await user.press(button('Game menu'));
    await user.press(button(/^Exit to Home/));
    expect(props.onExit).toHaveBeenCalled();
  });

  it('changes the pass-and-play view from the menu (#394)', async () => {
    const user = setupUser();
    const s = session(defaultSetup('local'));
    startWith(s, 'white');
    await show(s).view;
    await user.press(button('Game menu'));
    const picker = within(screen.getByTestId('menu-board-view'));
    await user.press(picker.getByRole('radio', { name: 'Face-to-face' }));
    expect(settingsStore.getState().boardFlipMode).toBe('faceToFace');
    expect(screen.getByTestId('face-top-controls', { includeHiddenElements: true })).toBeTruthy();
  });

  it('has no pass-and-play view in the menu vs the bot (#394)', async () => {
    const user = setupUser();
    const s = session(defaultSetup('bot'));
    startWith(s, 'white');
    await show(s).view;
    await user.press(button('Game menu'));
    expect(screen.queryByTestId('menu-board-view')).toBeNull();
  });

  it('shows the game as the title, the score with checkers, safe actions first (#515)', async () => {
    const user = setupUser();
    const s = session(defaultSetup('bot'));
    startWith(s, 'white');
    await show(s).view;

    await user.press(button('Game menu'));
    const menu = within(screen.getByTestId('game-menu'));
    expect(menu.getByRole('header')).toHaveTextContent('Game 1 · Portes');
    // The score line: each side's checker, the scores, the target.
    const score = within(screen.getByTestId('menu-score'));
    expect(score.getByText('· first to 1')).toBeOnTheScreen();
    expect(screen.getByTestId('menu-checker-white', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('menu-checker-black', { includeHiddenElements: true })).toBeTruthy();
    // Safe actions in one card, the resigns in another, in coral.
    const safe = within(screen.getByTestId('menu-actions'));
    expect(safe.getByRole('button', { name: 'How to play Portes' })).toBeOnTheScreen();
    expect(
      safe.getByRole('button', { name: 'Exit to Home, Your game is saved' }),
    ).toBeOnTheScreen();
    const resigns = within(screen.getByTestId('menu-resigns'));
    expect(resigns.getAllByRole('button')).toHaveLength(2);
    expect(resigns.getByText('Resign this game')).toHaveStyle({
      color: themes['walnut-kafeneio'].colors.problem,
    });
    // Close and Resume both close the menu.
    await user.press(button('Close the menu'));
    expect(screen.queryByTestId('game-menu')).toBeNull();
    await user.press(button('Game menu'));
    await user.press(button('Resume'));
    expect(screen.queryByTestId('game-menu')).toBeNull();
  });
});

describe('<MatchScreen /> pass-and-play', () => {
  it('uses the typed names, and Player 2 for an empty one', async () => {
    const s = session({ ...defaultSetup('local'), names: { white: 'Maria', black: '' } });
    await show(s).view;
    expect(button('Maria: roll, or swipe the board')).toBeOnTheScreen();
    expect(within(screen.getByTestId('strip-top')).getByText('Player 2')).toBeOnTheScreen();
  });

  it('lets the player to move resign; no game resign during the opening roll', async () => {
    const user = setupUser();
    const s = session({ ...defaultSetup('local'), names: { white: 'Maria', black: 'Nikos' } });
    await show(s).view;

    await user.press(button('Game menu'));
    expect(button('Resign this game')).toBeDisabled();
    await user.press(button('Resume'));

    await act(async () => startWith(s, 'black'));
    await user.press(button('Game menu'));
    await user.press(button('Resign this game, Maria wins 2 points'));
    expect(
      screen.getByText(
        'Maria wins 2 points (diplo), because Nikos has not borne off any checker yet.',
      ),
    ).toBeOnTheScreen();
  });

  it('a resign after a checker is off is a mono, and the card says why (#181)', async () => {
    const user = setupUser();
    const s = session({
      ...defaultSetup('local'),
      targetPoints: 3,
      names: { white: 'Maria', black: 'Nikos' },
    });
    // Both players are bearing off; Maria (white) has 6 checkers off.
    const state = {
      ...portes.initialState({ startingPlayer: 'white' }),
      board: SAMPLE_POSITIONS.bearoff,
    };
    s.store.setState({
      flow: { ...s.store.getState().flow, game: createGameFlow({ state, starter: 'white' }) },
    });
    await show(s).view;

    await user.press(button('Game menu'));
    await user.press(button('Resign this game, Nikos wins 1 point'));
    await user.press(button('Resign'));
    expect(game(s).result).toEqual({ winner: 'black', points: 1, reason: 'resigned' });
    const card = screen.getByTestId('game-end-card');
    expect(within(card).getByText('Mono · +1 point')).toBeOnTheScreen();
    expect(within(card).getByText('Mono: Maria resigned the game.')).toBeOnTheScreen();
    expectChip(false);
    expect(within(card).getByText('Maria 0 – 1 Nikos')).toBeOnTheScreen();
  });

  it('screen readers skip the game under the menu and the resign dialog (#153)', async () => {
    const user = setupUser();
    const s = session(defaultSetup('local'));
    startWith(s, 'white');
    await show(s).view;
    expect(screen.getByTestId('game-board')).toBeOnTheScreen();

    await user.press(button('Game menu'));
    expect(screen.getByTestId('game-menu')).toBeOnTheScreen();
    expect(screen.queryByTestId('game-board')).toBeNull();
    expect(screen.queryByTestId('strip-bottom')).toBeNull();
    expect(screen.getByTestId('game-content', { includeHiddenElements: true })).toHaveProp(
      'importantForAccessibility',
      'no-hide-descendants',
    );

    await user.press(screen.getByTestId('menu-resign-game'));
    expect(screen.getByTestId('resign-game-dialog')).toBeOnTheScreen();
    expect(screen.queryByTestId('game-board')).toBeNull();

    await user.press(screen.getByTestId('dialog-cancel'));
    expect(screen.queryByTestId('resign-game-dialog')).toBeNull();
    expect(screen.getByTestId('game-board')).toBeOnTheScreen();
    expect(screen.getByTestId('strip-bottom')).toBeOnTheScreen();
  });

  it('the menu and the resign dialogs turn with the game screen (#185)', async () => {
    const user = setupUser();
    const s = session(defaultSetup('local'));
    startWith(s, 'white');
    await show(s).view;
    /** The Modal around a sheet: on iOS it would turn the screen upright without landscape. */
    const modalOf = (testID: string) => {
      let node = screen.getByTestId(testID).parent;
      while (node !== null && node.type !== 'Modal') node = node.parent;
      return node;
    };
    await user.press(button('Game menu'));
    expect(modalOf('game-menu')?.props.supportedOrientations).toEqual(['portrait', 'landscape']);
    await user.press(screen.getByTestId('menu-resign-game'));
    expect(modalOf('resign-game-dialog')?.props.supportedOrientations).toEqual([
      'portrait',
      'landscape',
    ]);
  });
});

/** Plays one full turn for the player to move, through the store (like taps). */
function playTurn(s: MatchSession, dice: Dice) {
  const { dispatch } = s.store.getState();
  const player = game(s).state.toMove;
  dispatch({ type: 'roll', player, dice });
  const turn = getVariant(VARIANT_REGISTRY, 'portes').legalTurns(game(s).state, dice)[0]!;
  for (const move of turn.moves) dispatch({ type: 'move', player, move });
  dispatch({ type: 'confirm', player });
}

describe('<MatchScreen /> pass-and-play turns', () => {
  const names = { white: 'Maria', black: 'Nikos' };
  const bottom = () => within(screen.getByTestId('strip-bottom'));
  const top = () => within(screen.getByTestId('strip-top'));

  it('flips the board to the player to move, with their name in the pill', async () => {
    const s = session({ ...defaultSetup('local'), names });
    startWith(s, 'white');
    await show(s).view;

    expect(bottom().getByText('Maria')).toBeOnTheScreen();
    expect(bottom().getByText(/^Maria’s turn/)).toBeOnTheScreen();

    await act(async () => playTurn(s, [6, 5]));
    expect(game(s).state.toMove).toBe('black');
    expect(bottom().getByText('Nikos')).toBeOnTheScreen();
    expect(bottom().getByText(/^Nikos’s turn/)).toBeOnTheScreen();
    expect(top().getByText('Maria')).toBeOnTheScreen();
    // No "pass the phone" screen: Nikos can roll at once (wireframe 6e).
    expect(screen.getByRole('button', { name: 'Roll dice, or swipe the board' })).toBeOnTheScreen();
  });

  it('keeps the board fixed when Settings say Fixed, and switches at once', async () => {
    await act(async () => {
      settingsStore.setState({ boardFlipMode: 'fixed' });
    });
    const s = session({ ...defaultSetup('local'), names });
    startWith(s, 'white');
    await show(s).view;

    await act(async () => playTurn(s, [6, 5]));
    expect(bottom().getByText('Maria')).toBeOnTheScreen();
    expect(top().getByText(/^Nikos’s turn/)).toBeOnTheScreen();

    // A change in Settings (from the in-game menu) applies at once.
    await act(async () => {
      settingsStore.setState({ boardFlipMode: 'flip' });
    });
    expect(bottom().getByText('Nikos')).toBeOnTheScreen();
  });

  it('never flips vs the bot, whatever Settings say', async () => {
    const s = session(defaultSetup('bot'));
    startWith(s, 'black');
    await show(s, { ...FAST, beforeRollMs: 10_000 }).view;
    expect(bottom().getByText('You')).toBeOnTheScreen();
  });

  it.each(['slow', 'normal', 'fast'] as const)(
    'waits as long as Settings → Bot speed says before the bot rolls (%s, #172)',
    async (speed) => {
      await act(async () => {
        settingsStore.setState({ botSpeed: speed });
      });
      const s = session(defaultSetup('bot'));
      startWith(s, 'black');
      // Only the think time is set: the rest comes from the setting.
      await show(s, { thinkMs: () => 0 }).view;
      const { beforeRollMs } = BOT_SPEED_TIMING[speed];

      await act(async () => {
        jest.advanceTimersByTime(beforeRollMs - 1);
      });
      expect(game(s).phase).toBe('awaiting-roll');
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(game(s).phase).not.toBe('awaiting-roll');
    },
  );
});

describe('<MatchScreen /> the chosen game (#109)', () => {
  /**
   * The game label: on the screen in the classic layout; in the menu in
   * both (the tall layout has no room for it, #184).
   */
  async function expectGameLabel(
    user: ReturnType<typeof setupUser>,
    layout: BoardLayoutMode,
    text: string,
  ) {
    if (layout === 'classic') expect(screen.getByTestId('game-label')).toHaveTextContent(text);
    else expect(screen.queryByTestId('game-label', { includeHiddenElements: true })).toBeNull();
    await user.press(button('Game menu'));
    expect(screen.getByTestId('menu-game-label')).toHaveTextContent(text);
    await user.press(button(/^Resume/));
  }

  it.each(BOARD_LAYOUT_MODES)(
    'names the game of the Tavli rotation and the next one after each game (%s layout)',
    async (layout) => {
      await act(async () => {
        settingsStore.getState().setSetting('boardLayout', layout);
      });
      const user = setupUser();
      const s = session({ ...defaultSetup('local'), game: 'tavli', targetPoints: 5 });
      expect(s.store.getState().flow.match.rules.presetId).toBe('tavli');
      startWith(s, 'white');
      const { props, view } = show(s);
      await view;

      await expectGameLabel(user, layout, 'Game 1 · Portes');
      await user.press(button('Game menu'));
      expect(
        within(screen.getByTestId('game-menu')).getByLabelText(
          'Tavli · pass-and-play · Player 1 0 – 0 Player 2 · first to 5',
        ),
      ).toBeOnTheScreen();
      await user.press(button(/^Resign this game/));
      await user.press(button('Resign'));

      let card = screen.getByTestId('game-end-card');
      expect(within(card).getByTestId('next-game-label')).toHaveTextContent(
        'Next: game 2 · Plakoto',
      );
      if (layout === 'classic') {
        // The finished game keeps its own label until Next game (under the
        // sheet, so screen readers skip it).
        expect(screen.queryByTestId('game-label')).toBeNull();
        expect(screen.getByTestId('game-label', { includeHiddenElements: true })).toHaveTextContent(
          'Game 1 · Portes',
        );
      }
      await user.press(within(card).getByRole('button', { name: /^Next game/ }));

      expect(game(s).state.variant).toBe('plakoto');
      await expectGameLabel(user, layout, 'Game 2 · Plakoto');
      await user.press(button('Game menu'));
      await user.press(button('How to play Plakoto'));
      expect(props.onRules).toHaveBeenCalled();

      await user.press(button('Game menu'));
      await user.press(button(/^Resign this game/));
      await user.press(button('Resign'));
      card = screen.getByTestId('game-end-card');
      expect(within(card).getByTestId('next-game-label')).toHaveTextContent('Next: game 3 · Fevga');
      await user.press(within(card).getByRole('button', { name: /^Next game/ }));
      expect(game(s).state.variant).toBe('fevga');
      await expectGameLabel(user, layout, 'Game 3 · Fevga');
    },
  );

  it('plays a one-game match of Fevga: every game is Fevga', async () => {
    const user = setupUser();
    const s = session({ ...defaultSetup('local'), game: 'fevga' });
    expect(game(s).state.variant).toBe('fevga');
    expect(s.store.getState().flow.match.rules.match.rotation).toEqual(['fevga']);
    await show(s).view;
    await user.press(button('Game menu'));
    expect(screen.getByTestId('menu-game-label')).toHaveTextContent('Game 1 · Fevga');
    // The game's plain line under the title (#574).
    expect(screen.getByTestId('menu-game-line')).toHaveTextContent('A race with no hitting');
    expect(button('How to play Fevga')).toBeOnTheScreen();
  });
});

describe('<MatchScreen /> Hint (#209)', () => {
  const recorded = analytics as ReturnType<typeof createRecordingAnalytics>;

  beforeEach(() => {
    recorded.optIn();
    recorded.sent.length = 0;
  });
  afterEach(() => {
    recorded.optOut();
  });

  it.each(['bot', 'local'] as const)(
    'shows the best turn in a %s match and sends hint_shown with the game only',
    async (mode) => {
      const s = session({ ...defaultSetup(mode), game: 'tavli' });
      startWith(s, 'white');
      await show(s).view;
      await act(async () => {
        s.store.getState().dispatch({ type: 'roll', player: 'white', dice: [6, 5] });
      });
      await act(async () => {
        fireEvent.press(button('Hint'));
      });
      await act(async () => {
        jest.advanceTimersByTime(0);
      });
      expect(screen.getByTestId('hint-text')).toHaveTextContent(/^Hint: /);
      expect(recorded.sent.filter((e) => e.type === 'track' && e.event === 'hint_shown')).toEqual([
        { type: 'track', event: 'hint_shown', props: { game: 'tavli', variant: 'portes' } },
      ]);
    },
  );
});

describe('<MatchScreen /> Acey-Deucey American scoring (#245)', () => {
  // 1 point per checker the loser has not borne off (`perChecker`). The
  // points come from the engine; the texts say how they were counted.
  const american = (mode: MatchSetup['mode']): MatchSetup => ({
    ...defaultSetup(mode),
    game: 'asodio',
    targetPoints: 7,
    names: mode === 'local' ? { white: 'Maria', black: 'Nikos' } : { white: '', black: '' },
    rulesVersions: { asodio: 'asodio.aceyDeuceyAmerican' },
  });

  /** `toMove` is to roll on `layout` (each side in its own numbering). */
  function startAt(s: MatchSession, layout: PerPlayer<SideLayout>, toMove: PlayerId = 'white') {
    const { rules } = game(s).state;
    expect(rules.scoring.method).toBe('perChecker');
    const state = {
      ...asodio.initialState({ startingPlayer: toMove, rules }),
      board: createBoard(layout, rules.movement.direction),
    };
    s.store.setState({
      flow: { ...s.store.getState().flow, game: createGameFlow({ state, starter: toMove }) },
    });
  }

  /** `player` rolls 3-2, bears off from point 1 with the 3 and confirms. */
  async function bearOffLast(s: MatchSession, player: PlayerId) {
    await act(async () => {
      const { dispatch } = s.store.getState();
      expect(dispatch({ type: 'roll', player, dice: [3, 2] })).toBe(true);
      expect(dispatch({ type: 'move', player, move: { from: 1, to: 'off', die: 3 } })).toBe(true);
      expect(dispatch({ type: 'confirm', player })).toBe(true);
    });
  }

  // White bears off her last checker; Black has 3 on the board and 2 outside.
  const lastChecker: PerPlayer<SideLayout> = {
    white: { points: { 1: 1 }, off: 14 },
    black: { points: { 6: 3 }, outside: 2, off: 10 },
  };

  it('a finished game says 1 point for each checker the loser did not bear off', async () => {
    const s = session(american('local'));
    startAt(s, lastChecker);
    await show(s).view;
    await bearOffLast(s, 'white');

    expect(game(s).result).toEqual({ winner: 'white', points: 5, reason: 'borneOff' });
    const card = within(screen.getByTestId('game-end-card'));
    expect(card.getByText('Maria wins the game!')).toBeOnTheScreen();
    expect(card.getByText('+5 points')).toBeOnTheScreen();
    expect(card.getByText('Nikos did not bear off 5 checkers: 1 point each.')).toBeOnTheScreen();
    expect(card.getByText('Maria 5 – 0 Nikos')).toBeOnTheScreen();
    // 5 points, but not a diplo: the chip stays outlined.
    expectChip(false);
    expect(card.queryByText(/Mono|Diplo|any checker/)).toBeNull();
  });

  it('a resign with one checker left: 1 point, not a mono', async () => {
    const user = setupUser();
    const s = session(american('local'));
    startAt(s, lastChecker);
    await show(s).view;

    await user.press(button('Game menu'));
    await user.press(button('Resign this game, Nikos wins 1 point'));
    const dialog = within(screen.getByTestId('resign-game-dialog'));
    expect(
      dialog.getByText('Nikos wins 1 point, because Maria has 1 checker left to bear off.'),
    ).toBeOnTheScreen();
    expect(dialog.getByText('Match after resign: Maria 0 – 1 Nikos (to 7)')).toBeOnTheScreen();
    await user.press(button('Resign'));

    expect(game(s).result).toEqual({ winner: 'black', points: 1, reason: 'resigned' });
    const card = within(screen.getByTestId('game-end-card'));
    expect(card.getByText('+1 point')).toBeOnTheScreen();
    expect(
      card.getByText('Maria resigned and did not bear off 1 checker: 1 point.'),
    ).toBeOnTheScreen();
    expect(card.queryByText(/Mono|Diplo/)).toBeNull();
  });

  it('vs the bot: your resign counts your checkers left', async () => {
    const user = setupUser();
    const s = session(american('bot'));
    startAt(s, { white: { points: { 6: 2, 13: 3 }, off: 10 }, black: { points: { 6: 15 } } });
    await show(s).view;

    await user.press(button('Game menu'));
    await user.press(button('Resign this game, Bot wins 5 points'));
    expect(
      within(screen.getByTestId('resign-game-dialog')).getByText(
        'Bot wins 5 points, because you have 5 checkers left to bear off: 1 point each.',
      ),
    ).toBeOnTheScreen();
    await user.press(button('Resign'));

    expect(game(s).result).toEqual({ winner: 'black', points: 5, reason: 'resigned' });
    const card = within(screen.getByTestId('game-end-card'));
    expect(card.getByText('+5 points')).toBeOnTheScreen();
    expect(
      card.getByText('You resigned and did not bear off 5 checkers: 1 point each.'),
    ).toBeOnTheScreen();
    expect(card.getByText('You 0 – 5 Bot')).toBeOnTheScreen();
    expectChip(false);
  });

  it('vs the bot: a bear-off loss says how many of your checkers count', async () => {
    const s = session(american('bot'));
    // The bot (Black) bears off its last checker; you have 6 left.
    startAt(
      s,
      { white: { points: { 13: 6 }, off: 9 }, black: { points: { 1: 1 }, off: 14 } },
      'black',
    );
    await bearOffLast(s, 'black');
    expect(game(s).result).toEqual({ winner: 'black', points: 6, reason: 'borneOff' });
    await show(s).view;

    const card = within(screen.getByTestId('game-end-card'));
    expect(card.getByText('Bot wins the game!')).toBeOnTheScreen();
    expect(card.getByText('+6 points')).toBeOnTheScreen();
    expect(card.getByText('You did not bear off 6 checkers: 1 point each.')).toBeOnTheScreen();
  });

  it('Greek: the resign dialog and the game-end line', async () => {
    const user = setupUser();
    await act(async () => {
      await i18n.changeLanguage('el');
    });
    try {
      const s = session(american('local'));
      startAt(s, lastChecker);
      await show(s).view;
      await user.press(button('Μενού παιχνιδιού'));
      await user.press(button(/^Παραίτηση από την παρτίδα/));
      expect(
        within(screen.getByTestId('resign-game-dialog')).getByText(
          'Nikos κερδίζει 1 πόντο, γιατί Maria έχει ακόμα 1 πούλι αμάζευτο.',
        ),
      ).toBeOnTheScreen();
      await user.press(button('Παραίτηση'));
      const card = within(screen.getByTestId('game-end-card'));
      expect(card.getByText('+1 πόντος')).toBeOnTheScreen();
      expect(
        card.getByText('Maria παραιτήθηκε και άφησε 1 πούλι αμάζευτο: 1 πόντος.'),
      ).toBeOnTheScreen();
    } finally {
      await act(async () => {
        await i18n.changeLanguage('en');
      });
    }
  });
});
