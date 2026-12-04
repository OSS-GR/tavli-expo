// The small parts of the online screen (#255): the remote turn, the clock
// text, the board store, the online bot and the dev invite (#256), over
// the in-memory server.
import { ONLINE_GAME_CHOICES, ASYNC_TURN_TIME_MS, type OnlineGameChoice } from '@tavli/contracts';
import {
  applyMatchAction,
  applyMoveToBoard,
  createSeededRng,
  currentBoard,
  getVariant,
  opponent,
  VARIANT_REGISTRY,
  type MatchFlow,
  type Move,
} from '@tavli/engine';
import { createMemoryGameServer } from '@tavli/online';
import { closedOut, lastBearOff, openMemoryGame, pickTurn } from '@tavli/online/testing';

import { moveEvent, storeEvents } from '@/features/game/gameFeedback';
import { inviteAccepted } from '@/features/invites/acceptedInvite';
import { currentGameLabel } from '@/features/match/summary';
import i18n from '@/i18n';
import { botLevels, botRunner } from '@/services';

import { gameEnd, onlineBoardStore } from './boardStore';
import {
  clockText,
  clockTickMs,
  clockUrgent,
  inLastSeconds,
  lastSeconds,
  turnShareLeft,
} from './clock';
import {
  DEV_BOT_ID,
  DEV_TICK_MS,
  devGameRunning,
  startDevGame,
  startDevInvite,
  stopAnyDevGame,
  stopDevGame,
} from './devGame';
import {
  MAX_TRIES_PER_TURN,
  ONLINE_BOT_ROLL_AFTER_PASS_MS,
  ONLINE_BOT_ROLL_MS,
  startOnlineBot,
  type OnlineBot,
} from './onlineBot';
import { viewEvents } from './onlineFeedback';
import { createOnlineStore, draftFlow, viewFlow, type OnlineStore } from './onlineStore';
import { remoteSteps, remoteTurn } from './remoteTurn';

const START = Date.UTC(2026, 9, 28, 12, 0, 0);

let open: (OnlineStore | OnlineBot)[] = [];
beforeEach(async () => {
  jest.useFakeTimers({ now: START });
  await i18n.changeLanguage('en');
});
afterEach(() => {
  for (const item of open) {
    if ('stop' in item) item.stop();
    else item.getState().dispose();
  }
  open = [];
  jest.useRealTimers();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** A server with one game, after both opening dice (#379) unless `opened` is false. */
async function serverWithGame(
  choice: OnlineGameChoice = 'portes',
  targetPoints = 3,
  seed = 5,
  opened = true,
) {
  const server = createMemoryGameServer({ rng: createSeededRng(seed), now: () => Date.now() });
  const gameId = server.createGame('me', { white: 'me', black: 'bot' }, choice, targetPoints, 1);
  if (opened) await openMemoryGame(server, gameId);
  return { server, gameId };
}

/**
 * Plays a random full turn for the player the server waits for, from its
 * own transport: the roll (#355), then the moves. A roll with no legal
 * move ends the turn.
 */
async function playServerTurn(
  server: Awaited<ReturnType<typeof serverWithGame>>['server'],
  gameId: string,
  rng = createSeededRng(9),
) {
  let view = server.getGame(gameId)!;
  const side = view.waitingFor;
  const transport = server.transportFor(side === 'white' ? 'me' : 'bot');
  if (view.game.phase === 'awaiting-roll') {
    await transport.rollDice({ gameId, expectedVersion: view.version });
    view = server.getGame(gameId)!;
    if (view.waitingFor !== side || view.game.phase !== 'moving') return;
  }
  await transport.sendTurn({
    gameId,
    expectedVersion: view.version,
    moves: pickTurn(view.game, rng),
  });
}

/** Plays the server's turns until you (White, `store`) have rolled and can move. */
async function untilYouMove(
  server: Awaited<ReturnType<typeof serverWithGame>>['server'],
  gameId: string,
  store: OnlineStore,
) {
  for (let i = 0; i < 100; i++) {
    const view = server.getGame(gameId)!;
    if (view.waitingFor === 'white' && view.game.phase === 'moving') return;
    if (view.waitingFor === 'white' && view.game.phase === 'awaiting-roll') {
      expect(store.getState().dispatch({ type: 'roll', player: 'white' })).toBe(true);
    } else {
      await playServerTurn(server, gameId);
    }
    await flush();
  }
  throw new Error('your move never came');
}

describe('remoteTurn', () => {
  it('replays the other player’s turn from the view before', async () => {
    const { server, gameId } = await serverWithGame();
    // Until the bot is to move.
    while (server.getGame(gameId)!.waitingFor !== 'black') await playServerTurn(server, gameId);
    const before = viewFlow(server.getGame(gameId)!);
    await playServerTurn(server, gameId);
    const after = viewFlow(server.getGame(gameId)!);
    const turn = remoteTurn(before, after, 'white');
    expect(turn).not.toBeNull();
    expect(turn?.player).toBe('black');
    expect(turn?.moves).toEqual(after.game.lastTurn?.moves);
    // Your own turn, or a view that does not follow, does not fly.
    expect(remoteTurn(before, after, 'black')).toBeNull();
    expect(remoteTurn(after, after, 'white')).toBeNull();
  });

  it('does not fly a turn that does not start on the view before', async () => {
    const { server, gameId } = await serverWithGame();
    while (server.getGame(gameId)!.waitingFor !== 'black') await playServerTurn(server, gameId);
    const start = viewFlow(server.getGame(gameId)!);
    // The bot plays, you play, the bot plays again: views were missed.
    await playServerTurn(server, gameId);
    while (server.getGame(gameId)!.waitingFor !== 'white') await playServerTurn(server, gameId);
    const waiting = server.getGame(gameId)!;
    await server.transportFor('me').rollDice({ gameId, expectedVersion: waiting.version });
    const mine = viewFlow(server.getGame(gameId)!);
    await playServerTurn(server, gameId);
    while (server.getGame(gameId)!.waitingFor !== 'white') await playServerTurn(server, gameId);
    const later = viewFlow(server.getGame(gameId)!);
    expect(later.game.lastTurn?.player).toBe('black');
    expect(remoteTurn(start, later, 'white')).toBeNull();
    // Your own turn is not theirs to fly, even with a move on the board.
    const [move] = pickTurn(mine.game, createSeededRng(1));
    const moved = applyMatchAction(mine, { type: 'move', player: 'white', move: move! });
    expect(remoteTurn(moved, later, 'white')).toBeNull();
  });
});

describe('remoteTurn after a skipped turn (#728)', () => {
  // The crash of build 48 (Sentry TAVLI-EXPO-3 and -4): you (White) are
  // closed out, so the server skips you and the other player rolls again.
  // `lastTurn` still holds their turn before, which the board shows already.
  it('does not fly their last turn again when they roll after your skip', async () => {
    const { server, gameId } = await serverWithGame('portes', 3, 5, false);
    const closed = closedOut(viewFlow(server.getGame(gameId)!), 'white');
    server.setFlowForTest(gameId, {
      ...closed,
      game: {
        ...closed.game,
        opening: null,
        starter: 'black',
        state: { ...closed.game.state, toMove: 'black' },
      },
    });
    const bot = server.transportFor('bot');
    // Their turn: one that empties a point, so a second replay cannot play it.
    let view = server.getGame(gameId)!;
    await bot.rollDice({ gameId, expectedVersion: view.version });
    view = server.getGame(gameId)!;
    const state = view.game.state;
    const direction = state.rules.movement.direction;
    const turns = getVariant(VARIANT_REGISTRY, state.variant).legalTurns(state, state.dice!);
    const twice = (moves: readonly Move[]) => {
      try {
        let board = state.board;
        for (let pass = 0; pass < 2; pass++) {
          for (const move of moves) board = applyMoveToBoard(board, 'black', move, direction);
        }
        return true;
      } catch {
        return false;
      }
    };
    const moves = turns.map((turn) => turn.moves).find((m) => m.length > 0 && !twice(m));
    expect(moves).toBeDefined();
    await bot.sendTurn({ gameId, expectedVersion: view.version, moves: moves! });
    const skipped = viewFlow(server.getGame(gameId)!);
    expect(skipped.game.skipped).toBe('white');
    expect(skipped.game.state.toMove).toBe('black');
    // They roll again: their old turn must not fly a second time.
    await bot.rollDice({ gameId, expectedVersion: server.getGame(gameId)!.version });
    const rolled = viewFlow(server.getGame(gameId)!);
    expect(rolled.game.lastTurn?.moves).toEqual(skipped.game.lastTurn?.moves);
    expect(remoteTurn(skipped, rolled, 'white')).toBeNull();
    expect(remoteSteps(skipped, rolled, 'white')).toBeNull();
    // While you wait, you still see each of their new moves live (#374),
    // and the end of their turn flies what the draft did not show.
    const rolledView = server.getGame(gameId)!;
    const next = pickTurn(rolledView.game, createSeededRng(3));
    expect(next.length).toBeGreaterThan(1);
    await bot.setDraft({ gameId, expectedVersion: rolledView.version, moves: next.slice(0, 1) });
    const drafted = draftFlow(server.getGame(gameId)!, 'white');
    expect(remoteSteps(rolled, drafted, 'white')).toMatchObject({
      player: 'black',
      moves: next.slice(0, 1),
      undo: false,
    });
    await bot.sendTurn({ gameId, expectedVersion: rolledView.version, moves: next });
    const ended = viewFlow(server.getGame(gameId)!);
    expect(ended.game.state.turnNumber).toBeGreaterThan(rolled.game.state.turnNumber);
    expect(remoteSteps(drafted, ended, 'white')).toMatchObject({
      player: 'black',
      moves: next.slice(1),
      undo: false,
    });
  });

  it('gives null, never an engine error, for moves that do not fit the board', async () => {
    const { server, gameId } = await serverWithGame();
    while (server.getGame(gameId)!.waitingFor !== 'black') await playServerTurn(server, gameId);
    const before = viewFlow(server.getGame(gameId)!);
    await playServerTurn(server, gameId);
    const after = viewFlow(server.getGame(gameId)!);
    // A turn from a point with no black checker on the board before.
    const empty = before.game.state.board.points.findIndex((p, i) => i > 0 && p.black === 0);
    const bad: MatchFlow = {
      ...after,
      game: {
        ...after.game,
        lastTurn: {
          ...after.game.lastTurn!,
          moves: [{ from: empty, to: empty - 1, die: 1 } as Move],
        },
      },
    };
    expect(() => remoteSteps(before, bad, 'white')).not.toThrow();
    expect(remoteSteps(before, bad, 'white')).toBeNull();
  });
});

describe('remoteSteps (#374)', () => {
  /** Plays until the bot (Black) has rolled two different dice and can move. */
  async function botMoves() {
    const { server, gameId } = await serverWithGame();
    const bot = server.transportFor('bot');
    for (let i = 0; i < 100; i++) {
      const view = server.getGame(gameId)!;
      if (view.waitingFor === 'black' && view.game.phase === 'awaiting-roll') {
        await bot.rollDice({ gameId, expectedVersion: view.version });
        continue;
      }
      const dice = view.game.state.dice;
      const twoMoves = dice !== null && dice[0] !== dice[1];
      if (view.waitingFor === 'black' && view.game.phase === 'moving' && twoMoves) {
        const moves = pickTurn(view.game, createSeededRng(4));
        if (moves.length === 2) return { server, gameId, bot, view, moves };
      }
      await playServerTurn(server, gameId, createSeededRng(i));
    }
    throw new Error('the bot never got a turn of two moves');
  }

  it('flies each new draft move, and the moves taken back back', async () => {
    const { view, moves } = await botMoves();
    const start = draftFlow(view, 'white');
    const one = draftFlow({ ...view, draft: { seq: 1, moves: moves.slice(0, 1) } }, 'white');
    const two = draftFlow({ ...view, draft: { seq: 2, moves } }, 'white');
    expect(remoteSteps(start, one, 'white')).toEqual({
      player: 'black',
      moves: [one.game.played[0]],
      before: currentBoard(start.game),
      undo: false,
    });
    expect(remoteSteps(one, two, 'white')).toMatchObject({
      moves: [two.game.played[1]],
      before: currentBoard(one.game),
      undo: false,
    });
    // Taken back: the board after the undo, the moves in the order played.
    expect(remoteSteps(two, one, 'white')).toMatchObject({
      moves: [two.game.played[1]],
      before: currentBoard(one.game),
      undo: true,
    });
    expect(remoteSteps(two, start, 'white')).toMatchObject({
      moves: two.game.played,
      before: currentBoard(start.game),
      undo: true,
    });
    // Your own moves are not theirs to fly.
    expect(remoteSteps(start, one, 'black')).toBeNull();
    // Sounds: a new move plays, a move taken back plays nothing.
    expect(viewEvents(one, two, 'white').map(({ event }) => event)).toEqual([
      moveEvent(two.game.played[1]!),
    ]);
    expect(viewEvents(two, one, 'white')).toEqual([]);
  });

  it('the end of the turn flies only the moves the draft did not show', async () => {
    const { server, gameId, bot, view, moves } = await botMoves();
    const start = draftFlow(view, 'white');
    const one = draftFlow({ ...view, draft: { seq: 1, moves: moves.slice(0, 1) } }, 'white');
    const two = draftFlow({ ...view, draft: { seq: 2, moves } }, 'white');
    await bot.sendTurn({ gameId, expectedVersion: view.version, moves });
    const after = viewFlow(server.getGame(gameId)!);
    const last = after.game.lastTurn!.moves;
    expect(remoteTurn(start, after, 'white')).toEqual({
      player: 'black',
      moves: last,
      before: currentBoard(start.game),
    });
    expect(remoteSteps(one, after, 'white')).toEqual({
      player: 'black',
      moves: last.slice(1),
      before: currentBoard(one.game),
      undo: false,
    });
    // Every move showed already: nothing flies, and no move sounds again.
    expect(remoteSteps(two, after, 'white')).toBeNull();
    expect(viewEvents(two, after, 'white').map(({ event }) => event)).toEqual(['turnStart']);
    // A draft that is not the start of the turn: the whole turn flies from its start.
    const other = view.game.state;
    let diverged: MatchFlow | null = null;
    for (let seed = 1; seed < 40 && diverged === null; seed++) {
      const [move] = pickTurn(view.game, createSeededRng(seed));
      if (move !== undefined && (move.from !== moves[0]!.from || move.die !== moves[0]!.die)) {
        diverged = draftFlow({ ...view, draft: { seq: 1, moves: [move] } }, 'white');
      }
    }
    expect(diverged).not.toBeNull();
    expect(remoteSteps(diverged!, after, 'white')).toEqual({
      player: 'black',
      moves: last,
      before: other.board,
      undo: false,
    });
  });
});

describe('clockText', () => {
  const t = i18n.t;
  it('counts down live as a clock, rounded up, never "300 s" (#499)', () => {
    expect(clockText(5 * 60_000, 5, t)).toBe('5:00');
    expect(clockText(294_000, 5, t)).toBe('4:54');
    expect(clockText(60_000, 1, t)).toBe('1:00');
    expect(clockText(41_200, 1, t)).toBe('0:42');
    expect(clockText(0, 1, t)).toBe('0:00');
    expect(clockText(-5, 1, t)).toBe('0:00');
    expect(clockUrgent(30_000)).toBe(false);
    expect(clockUrgent(29_999)).toBe(true);
  });

  it('counts hours async, and minutes in the last hour', () => {
    expect(clockText(ASYNC_TURN_TIME_MS, null, t)).toBe('24 h');
    expect(clockText(90 * 60_000, null, t)).toBe('1 h');
    expect(clockText(40 * 60_000 - 1, null, t)).toBe('40 min');
    expect(clockTickMs(1)).toBe(1000);
    expect(clockTickMs(null)).toBeGreaterThan(1000);
  });

  it('has Greek words', async () => {
    await i18n.changeLanguage('el');
    expect(clockText(5 * 60 * 60_000, null, i18n.t)).toBe('5 ώρες');
    expect(clockText(1000, 1, i18n.t)).toBe('0:01');
  });
});

describe('the turn clock ring (#530)', () => {
  it('stays red from 10 seconds down to 0 and past it', () => {
    expect(inLastSeconds(10_001, 1)).toBe(false);
    expect(inLastSeconds(10_000, 1)).toBe(true);
    expect(inLastSeconds(0, 1)).toBe(true);
    expect(inLastSeconds(-5, 2)).toBe(true);
    // No time limit: never.
    expect(inLastSeconds(0, null)).toBe(false);
  });

  it('counts the last 10 seconds of a timed turn only', () => {
    expect(lastSeconds(10_001, 1)).toBeNull();
    expect(lastSeconds(10_000, 1)).toBe(10);
    expect(lastSeconds(9_001, 1)).toBe(10);
    expect(lastSeconds(9_000, 1)).toBe(9);
    expect(lastSeconds(1, 2)).toBe(1);
    expect(lastSeconds(0, 1)).toBeNull();
    expect(lastSeconds(-5, 1)).toBeNull();
    // A turn with no time limit has no last seconds.
    expect(lastSeconds(5_000, null)).toBeNull();
  });

  it('gives the share of the turn left, from 1 to 0', () => {
    expect(turnShareLeft(60_000, 1)).toBe(1);
    expect(turnShareLeft(30_000, 1)).toBe(0.5);
    expect(turnShareLeft(60_000, 2)).toBe(0.5);
    expect(turnShareLeft(0, 1)).toBe(0);
    expect(turnShareLeft(-1, 1)).toBe(0);
    // A late view of the deadline never draws more than a full ring.
    expect(turnShareLeft(90_000, 1)).toBe(1);
  });
});

describe('onlineBoardStore', () => {
  it('is null until the first view, then follows the flow only', async () => {
    const { server, gameId } = await serverWithGame();
    const store = createOnlineStore({ transport: server.transportFor('me'), gameId, me: 'me' });
    open.push(store);
    expect(onlineBoardStore(store, gameId)).toBeNull();
    await flush();
    const board = onlineBoardStore(store, gameId)!;
    expect(board.getState().flow).toBe(store.getState().flow);
    expect(board.getState().matchKey).toBe(`online:${gameId}`);

    const seen: MatchFlow[] = [];
    const a = board.subscribe((state) => seen.push(state.flow));
    const b = board.subscribe((state) => seen.push(state.flow));
    // A field the board does not read: no new snapshot.
    const snapshot = board.getState();
    store.setState({ sending: true });
    expect(board.getState()).toBe(snapshot);
    expect(seen).toEqual([]);
    store.setState({ sending: false });
    // A new view: both listeners hear it, even after one read it first.
    await playServerTurn(server, gameId);
    await flush();
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(store.getState().flow);
    expect(seen[1]).toBe(store.getState().flow);
    a();
    b();
  });
});

describe('onlineBoardStore refusals', () => {
  it('gives a new snapshot for each refusal, also the same one twice', async () => {
    const { server, gameId } = await serverWithGame();
    const store = createOnlineStore({ transport: server.transportFor('me'), gameId, me: 'me' });
    open.push(store);
    await flush();
    const board = onlineBoardStore(store, gameId)!;
    const errors: (string | null)[] = [];
    const stop = board.subscribe((state) => errors.push(state.lastError));
    // The server does the next game by itself: the store refuses it, with
    // the same text each time.
    expect(board.getState().dispatch({ type: 'nextGame' })).toBe(false);
    expect(board.getState().dispatch({ type: 'nextGame' })).toBe(false);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toBe(errors[1]);
    expect(errors[0]).toMatch(/by itself/);
    stop();
  });

  it('does not buzz for a call that did not go through or a lost connection', async () => {
    const { server, gameId } = await serverWithGame();
    const real = server.transportFor('me');
    let lost: ((error: unknown) => void) | undefined;
    const store = createOnlineStore({
      transport: {
        subscribe: (id, onView, onError) => {
          lost = onError;
          return real.subscribe(id, onView, onError);
        },
        rollDice: (request) => real.rollDice(request),
        sendTurn: (request) => real.sendTurn(request),
        setDraft: (request) => real.setDraft(request),
        sendAnswer: (request) => real.sendAnswer(request),
        resign: () => Promise.reject(new Error('no network')),
        gameRecord: () => Promise.reject(new Error('network request failed')),
        listMyGames: (request) => real.listMyGames(request),
        watchMyGames: (request, onList, onError) => real.watchMyGames(request, onList, onError),
      },
      gameId,
      me: 'me',
    });
    open.push(store);
    await flush();
    const board = onlineBoardStore(store, gameId)!;
    const before = board.getState();
    const heard: unknown[] = [];
    const stop = board.subscribe((state) => heard.push(state));
    // The resign does not go through: the notice tells about it.
    expect(board.getState().dispatch({ type: 'resignMatch', player: 'white' })).toBe(true);
    await flush();
    expect(store.getState().notice).toBe('sendFailed');
    expect(store.getState().lastError).not.toBeNull();
    // The connection drops.
    lost!(new Error('offline'));
    expect(store.getState().loadError).toBe('network');
    expect(heard).toEqual([]);
    expect(board.getState()).toBe(before);
    expect(storeEvents(before, board.getState())).toEqual([]);
    // A refused move still buzzes.
    expect(board.getState().dispatch({ type: 'nextGame' })).toBe(false);
    expect(storeEvents(before, board.getState())).toEqual(['invalidMove']);
    stop();
  });
});

describe('onlineBoardStore between games (#286)', () => {
  /** A board over a store that has its first view. */
  async function openBoard(targetPoints = 3, choice: OnlineGameChoice = 'portes') {
    const { server, gameId } = await serverWithGame(choice, targetPoints);
    const store = createOnlineStore({ transport: server.transportFor('me'), gameId, me: 'me' });
    open.push(store);
    await flush();
    return { server, gameId, store, board: onlineBoardStore(store, gameId)! };
  }

  /** The turn time of the player the server waits for runs out. */
  async function timeOut(server: Awaited<ReturnType<typeof serverWithGame>>['server']) {
    jest.advanceTimersByTime(60_000 + 1);
    expect(server.runDueTimeouts()).toBe(1);
    await flush();
  }

  it('holds the end of a game until release, while the store takes every view', async () => {
    const { server, gameId, store, board } = await openBoard();
    const seen: MatchFlow[] = [];
    const stop = board.subscribe((state) => seen.push(state.flow));
    const before = board.getState().flow;
    const loser = server.getGame(gameId)!.waitingFor!;

    await timeOut(server);
    // The store has the next game. Its winner starts it with a roll (#355).
    const next = store.getState().flow!;
    const [record] = next.match.games;
    expect(record).toEqual(expect.objectContaining({ winner: opponent(loser), reason: 'timeout' }));
    expect(next.game.phase).toBe('awaiting-roll');
    expect(next.game.state.toMove).toBe(opponent(loser));
    expect(next.game.state.dice).toBeNull();
    // The board shows the end of game 1, as a local game does.
    const held = board.getState().flow;
    expect(held).not.toBe(next);
    expect(held.match).toBe(next.match);
    expect(held.game.phase).toBe('game-over');
    expect(held.game.result).toEqual({
      winner: record!.winner,
      points: record!.points,
      reason: 'timeout',
    });
    expect(held.game.state.board).toEqual(currentBoard(before.game));
    expect(held.log).toEqual([]);
    expect(seen).toEqual([held]);

    // Game 2 goes on in the store under the sheet; the board waits.
    await playServerTurn(server, gameId);
    await flush();
    expect(store.getState().view?.version).toBe(server.getGame(gameId)!.version);
    expect(board.getState().flow).toBe(held);
    expect(seen).toHaveLength(1);

    // The sheet closes: the newest view, once.
    board.release();
    expect(board.getState().flow).toBe(store.getState().flow);
    board.release();
    expect(seen).toEqual([held, store.getState().flow]);
    stop();
  });

  it('replays the other player’s winning turn: the board ends on the final position (#299)', async () => {
    const server = createMemoryGameServer({ rng: createSeededRng(5), now: () => Date.now() });
    const gameId = server.createGame('them', { white: 'them', black: 'me' }, 'portes', 3, 1);
    server.setFlowForTest(gameId, lastBearOff(viewFlow(server.getGame(gameId)!)));
    const store = createOnlineStore({ transport: server.transportFor('me'), gameId, me: 'me' });
    open.push(store);
    await flush();
    const board = onlineBoardStore(store, gameId)!;
    const before = board.getState().flow;
    const moves = pickTurn(before.game, createSeededRng(2));
    const { version } = server.getGame(gameId)!;
    await server.transportFor('them').sendTurn({ gameId, expectedVersion: version, moves });
    await flush();

    // The store has game 2; the board holds the end of game 1.
    const view = store.getState().view!;
    expect(view.match.games).toHaveLength(1);
    expect(view.game.phase).toBe('awaiting-roll');
    const held = board.getState().flow;
    expect(held.match).toBe(store.getState().flow!.match);
    expect(held.game).toEqual(view.previousGame);
    expect(held.game.phase).toBe('game-over');
    expect(held.game.result).toMatchObject({ winner: 'white', reason: 'borneOff' });
    expect(held.game.state.board.off.white).toBe(15);
    expect(currentBoard(held.game)).not.toEqual(currentBoard(before.game));
    expect(held.log).toEqual([]);

    // The winning turn flies from the board before it, and sounds as a remote turn.
    const turn = remoteTurn(before, held, 'black');
    expect(turn).toEqual({ player: 'white', moves, before: currentBoard(before.game) });
    expect(viewEvents(before, held, 'black').map(({ event }) => event)).toEqual(
      moves.map(moveEvent),
    );
    // The sheet closes: the next game, with no turn to fly.
    board.release();
    expect(board.getState().flow).toBe(store.getState().flow);
    expect(remoteTurn(held, board.getState().flow, 'black')).toBeNull();
  });

  it('drops the moves of a turn that timed out', async () => {
    const { server, gameId, store, board } = await openBoard();
    await untilYouMove(server, gameId, store);
    const start = store.getState().flow!;
    const [move] = pickTurn(start.game, createSeededRng(2));
    expect(store.getState().dispatch({ type: 'move', player: 'white', move: move! })).toBe(true);
    expect(board.getState().flow.game.played).toHaveLength(1);

    await timeOut(server);
    const held = board.getState().flow;
    expect(held.game.phase).toBe('game-over');
    expect(held.game.played).toEqual([]);
    expect(held.game.state.board).toEqual(start.game.state.board);
  });

  it('keeps the moves that ended a game, then shows the next game that times out under the sheet', async () => {
    const { server, gameId, store, board } = await openBoard(5);
    await untilYouMove(server, gameId, store);
    const start = store.getState().flow!;
    const [move] = pickTurn(start.game, createSeededRng(2));
    expect(store.getState().dispatch({ type: 'move', player: 'white', move: move! })).toBe(true);
    const local = board.getState().flow;
    const end = currentBoard(local.game);
    expect(end).not.toEqual(start.game.state.board);

    // Views the board only draws: your turn ended game 1 (not by time),
    // then game 2 ends by a time out while the sheet is open.
    const ended = (flow: MatchFlow, player: 'white' | 'black') =>
      applyMatchAction(applyMatchAction(flow, { type: 'timeout', player }), { type: 'nextGame' });
    const afterOne = ended(start, 'white');
    const [one] = afterOne.match.games;
    const won = { ...one!, winner: 'white' as const, reason: 'borneOff' as const };
    const gameTwo: MatchFlow = {
      ...afterOne,
      match: { ...afterOne.match, games: [won] },
      log: [],
    };
    store.setState({ flow: gameTwo });
    expect(board.getState().flow.game.state.board).toEqual(end);

    const afterTwo = ended(gameTwo, gameTwo.game.state.toMove);
    expect(afterTwo.match.status).toBe('in-progress');
    store.setState({ flow: { ...afterTwo, log: [] } });
    const held = board.getState().flow;
    expect(held.match.games).toHaveLength(2);
    expect(held.game.result?.reason).toBe('timeout');
    // The board shows how game 2 ended, not game 1.
    expect(held.game.state.board).toEqual(gameTwo.game.state.board);
  });

  it('names the game that ended under the sheet: its variant and its board (Tavli)', async () => {
    const t = i18n.t.bind(i18n);
    const { server, store, board } = await openBoard(15, 'tavli');
    await timeOut(server);
    const first = board.getState().flow;
    expect(first.game.state.variant).toBe('portes');
    expect(currentGameLabel(first, t)).toBe('Game 1 · Portes');
    // Game 2 is Plakoto: the store has it, the board waits.
    const two = store.getState().flow!;
    expect(two.game.state.variant).toBe('plakoto');

    // Nobody plays game 2 while the sheet is open: the server ends it.
    await timeOut(server);
    expect(store.getState().view?.status).toBe('active');
    expect(store.getState().flow!.game.state.variant).toBe('fevga');
    const held = board.getState().flow;
    expect(held.match.games.map((g) => g.variant)).toEqual(['portes', 'plakoto']);
    expect(held.game.phase).toBe('game-over');
    // The label and the menu's Rules read the variant of the board's game.
    expect(held.game.state.variant).toBe('plakoto');
    expect(currentGameLabel(held, t)).toBe('Game 2 · Plakoto');
    expect(held.game.state.board).toEqual(two.game.state.board);
  });

  it('shows a next game that ends under the sheet, and lets go when the match ends', async () => {
    const { server, store, board } = await openBoard(5);
    await timeOut(server);
    const first = board.getState().flow;
    expect(first.match.games).toHaveLength(1);
    expect(store.getState().view?.status).toBe('active');
    const second = store.getState().flow!;
    // Nobody plays game 2 either: the sheet shows its end, in place of game 1.
    await timeOut(server);
    if (store.getState().view?.status === 'active') {
      const held = board.getState().flow;
      expect(held.match.games).toHaveLength(2);
      expect(held.game.phase).toBe('game-over');
      expect(held.game.result?.reason).toBe('timeout');
      expect(held.game.state.board).toEqual(second.game.state.board);
    }
    while (store.getState().view?.status === 'active') await timeOut(server);
    // Match end: the board shows the last view, nothing waits.
    expect(board.getState().flow).toBe(store.getState().flow);
  });

  it('shows the newest game when the board missed one, with no turn to fly (#299)', async () => {
    const { server, gameId, store, board } = await openBoard(5);
    // Nobody reads the board while two games time out (the phone was away).
    const before = board.getState().flow;
    for (let i = 0; i < 2; i++) {
      jest.advanceTimersByTime(60_000 + 1);
      expect(server.runDueTimeouts()).toBe(1);
    }
    await flush();
    const view = store.getState().view!;
    expect(view.status).toBe('active');
    expect(view.match.games).toHaveLength(2);
    expect(server.getGame(gameId)!.previousGame).toEqual(view.previousGame);

    // The board holds game 2, the game the sheet shows (the newest record).
    const held = board.getState().flow;
    const record = held.match.games.at(-1)!;
    expect(held.game).toEqual(view.previousGame);
    expect(held.game.result).toEqual({
      winner: record.winner,
      points: record.points,
      reason: 'timeout',
    });
    // Its last turn is not one from the board before: nothing flies or sounds.
    expect(remoteTurn(before, held, 'white')).toBeNull();
    const moveSounds: string[] = ['checkerPlace', 'checkerHit', 'bearOff'];
    const events = viewEvents(before, held, 'white').map(({ event }) => event);
    expect(events.filter((event) => moveSounds.includes(event))).toEqual([]);
  });

  it('does not show a previousGame that is not the newest game (an older server)', async () => {
    const { server, store } = await openBoard(5);
    const before = store.getState().flow!;
    await timeOut(server);
    const view = store.getState().view!;
    const next = store.getState().flow!;
    const ended = view.previousGame!;
    expect(gameEnd(before, next, ended).game).toBe(ended);
    // A game whose result is not the newest record: the board marks its own flow over.
    const other = { ...ended, result: { ...ended.result!, points: ended.result!.points + 1 } };
    const held = gameEnd(before, next, other);
    expect(held.game).not.toBe(other);
    expect(held.game.phase).toBe('game-over');
    expect(held.game.state.board).toEqual(before.game.state.board);
    const record = next.match.games.at(-1)!;
    expect(held.game.result).toEqual({
      winner: record.winner,
      points: record.points,
      reason: record.reason,
    });
  });

  it('does not hold a game that ended before the board was made', async () => {
    const { server, gameId } = await serverWithGame('portes', 3);
    const store = createOnlineStore({ transport: server.transportFor('me'), gameId, me: 'me' });
    open.push(store);
    await flush();
    jest.advanceTimersByTime(60_000 + 1);
    expect(server.runDueTimeouts()).toBe(1);
    await flush();
    const board = onlineBoardStore(store, gameId)!;
    expect(board.getState().flow).toBe(store.getState().flow);
    expect(board.getState().flow.game.phase).toBe('awaiting-roll');
  });
});

describe('devGame', () => {
  it('stops only the game it names, and the dev screen stops any', () => {
    const server = createMemoryGameServer({ rng: createSeededRng(3), now: () => Date.now() });
    const options = {
      server,
      me: 'me',
      choice: 'portes',
      turnTimeMinutes: 1,
      targetPoints: 1,
      difficulty: botLevels.portes[0]!,
      runner: botRunner,
      rng: createSeededRng(4),
    } as const;
    const game = startDevGame(options);
    expect(server.getGame(game.gameId)?.players.black).toBe(DEV_BOT_ID);
    stopDevGame('another-game');
    expect(devGameRunning()).toBe(true);
    stopDevGame(game.gameId);
    expect(devGameRunning()).toBe(false);
    startDevGame(options);
    stopAnyDevGame();
    expect(devGameRunning()).toBe(false);
  });
});

describe('startOnlineBot', () => {
  it('gives up on a turn the server keeps refusing, then waits for a new view', async () => {
    const { server, gameId } = await serverWithGame();
    while (server.getGame(gameId)!.waitingFor !== 'black') await playServerTurn(server, gameId);
    const real = server.transportFor('bot');
    const sendTurn = jest.fn(() =>
      Promise.reject({ code: 'BAD_REQUEST', message: 'refused for the test' }),
    );
    const errors: unknown[] = [];
    open.push(
      startOnlineBot({
        transport: {
          subscribe: (id, onView, onError) => real.subscribe(id, onView, onError),
          rollDice: (request) => real.rollDice(request),
          sendTurn,
          setDraft: (request) => real.setDraft(request),
          sendAnswer: (request) => real.sendAnswer(request),
          resign: (id) => real.resign(id),
          gameRecord: (request) => real.gameRecord(request),
          listMyGames: (request) => real.listMyGames(request),
          watchMyGames: (request, onList, onError) => real.watchMyGames(request, onList, onError),
        },
        gameId,
        botId: 'bot',
        difficulty: botLevels.portes[0]!,
        runner: botRunner,
        rng: createSeededRng(2),
        timing: { thinkMs: () => 0 },
        onError: (error) => errors.push(error),
      }),
    );
    // Well within the turn time: the bot does not try again and again.
    for (let i = 0; i < 200; i++) {
      jest.advanceTimersByTime(100);
      await flush();
    }
    expect(sendTurn).toHaveBeenCalledTimes(MAX_TRIES_PER_TURN);
    expect(errors.map(String)).toContainEqual(expect.stringMatching(/gave up on version/));
    expect(server.getGame(gameId)!.waitingFor).toBe('black');
  });

  it('rolls its own opening die after a moment, also before the other player (#379)', async () => {
    const { server, gameId } = await serverWithGame('portes', 3, 5, false);
    open.push(
      startOnlineBot({
        transport: server.transportFor('bot'),
        gameId,
        botId: 'bot',
        difficulty: botLevels.portes[0]!,
        runner: botRunner,
        rng: createSeededRng(2),
        timing: { thinkMs: () => 0 },
      }),
    );
    await flush();
    // The view waits for White, but the bot (Black) may roll first.
    expect(server.getGame(gameId)!.waitingFor).toBe('white');
    jest.advanceTimersByTime(ONLINE_BOT_ROLL_MS - 1);
    await flush();
    expect(server.getGame(gameId)!.game.opening?.black).toBeNull();
    jest.advanceTimersByTime(1);
    await flush();
    expect(server.getGame(gameId)!.game.opening?.black).not.toBeNull();
    // You roll yours; after a tie the bot rolls again by itself.
    for (let i = 0; i < 20 && server.getGame(gameId)!.game.phase === 'opening-roll'; i++) {
      const view = server.getGame(gameId)!;
      if (view.game.opening?.white === null) {
        await server.transportFor('me').rollDice({ gameId, expectedVersion: view.version });
      }
      jest.advanceTimersByTime(ONLINE_BOT_ROLL_MS);
      await flush();
    }
    expect(server.getGame(gameId)!.game.phase).not.toBe('opening-roll');
  });

  it('plays a view that came before it listened', async () => {
    const { server, gameId } = await serverWithGame();
    while (server.getGame(gameId)!.waitingFor !== 'black') await playServerTurn(server, gameId);
    const version = server.getGame(gameId)!.version;
    const real = server.transportFor('bot');
    open.push(
      startOnlineBot({
        // This transport gives the view at once, inside `subscribe`.
        transport: {
          subscribe: (id, onView, onError) => {
            onView(server.getGame(id)!);
            return real.subscribe(id, onView, onError);
          },
          rollDice: (request) => real.rollDice(request),
          sendTurn: (request) => real.sendTurn(request),
          setDraft: (request) => real.setDraft(request),
          sendAnswer: (request) => real.sendAnswer(request),
          resign: (id) => real.resign(id),
          gameRecord: (request) => real.gameRecord(request),
          listMyGames: (request) => real.listMyGames(request),
          watchMyGames: (request, onList, onError) => real.watchMyGames(request, onList, onError),
        },
        gameId,
        botId: 'bot',
        difficulty: botLevels.portes[0]!,
        runner: botRunner,
        rng: createSeededRng(2),
        timing: { thinkMs: () => 0 },
      }),
    );
    for (let i = 0; i < 50 && server.getGame(gameId)!.version === version; i++) {
      jest.advanceTimersByTime(100);
      await flush();
    }
    expect(server.getGame(gameId)!.version).toBeGreaterThan(version);
  });

  it('waits a moment before it rolls, and longer after the other player’s pass (#355)', async () => {
    const start = (server: Awaited<ReturnType<typeof serverWithGame>>['server'], gameId: string) =>
      open.push(
        startOnlineBot({
          transport: server.transportFor('bot'),
          gameId,
          botId: 'bot',
          difficulty: botLevels.portes[0]!,
          runner: botRunner,
          rng: createSeededRng(2),
          timing: { thinkMs: () => 60_000 },
        }),
      );
    const waits = async (
      server: Awaited<ReturnType<typeof serverWithGame>>['server'],
      gameId: string,
      ms: number,
    ) => {
      const { version } = server.getGame(gameId)!;
      jest.advanceTimersByTime(ms - 1);
      await flush();
      expect(server.getGame(gameId)!.version).toBe(version);
      jest.advanceTimersByTime(1);
      await flush();
      expect(server.getGame(gameId)!.version).toBe(version + 1);
      expect(server.getGame(gameId)!.game.phase).toBe('moving');
    };

    // Your turn, then the bot's roll.
    const plain = await serverWithGame();
    const botRolls = () => {
      const view = plain.server.getGame(plain.gameId)!;
      return view.waitingFor === 'black' && view.game.phase === 'awaiting-roll';
    };
    while (!botRolls()) await playServerTurn(plain.server, plain.gameId);
    start(plain.server, plain.gameId);
    await flush();
    await waits(plain.server, plain.gameId, ONLINE_BOT_ROLL_MS);

    // Your roll with no legal move: your phone shows it before the bot rolls.
    const passed = await serverWithGame();
    const flow = closedOut(viewFlow(passed.server.getGame(passed.gameId)!), 'white');
    passed.server.setFlowForTest(passed.gameId, flow);
    const { version } = passed.server.getGame(passed.gameId)!;
    await passed.server
      .transportFor('me')
      .rollDice({ gameId: passed.gameId, expectedVersion: version });
    expect(passed.server.getGame(passed.gameId)!.waitingFor).toBe('black');
    start(passed.server, passed.gameId);
    await flush();
    await waits(passed.server, passed.gameId, ONLINE_BOT_ROLL_AFTER_PASS_MS);
  });

  // Two bots, each on its own transport, play whole matches. They follow
  // `waitingFor` and the questions: an Asodio turn can keep the same player.
  it.each(ONLINE_GAME_CHOICES.filter((c) => botLevels[c].length > 0))(
    'plays a whole %s match against another bot',
    async (choice) => {
      const { server, gameId } = await serverWithGame(choice, 1, 7);
      const level = botLevels[choice][0]!;
      const errors: unknown[] = [];
      for (const [player, seed] of [
        ['me', 1],
        ['bot', 2],
      ] as const) {
        open.push(
          startOnlineBot({
            transport: server.transportFor(player),
            gameId,
            botId: player,
            difficulty: level,
            runner: botRunner,
            rng: createSeededRng(seed),
            timing: { thinkMs: () => 0, beforeRollMs: 0 },
            onError: (error) => errors.push(error),
          }),
        );
      }
      for (let i = 0; i < 5000 && server.getGame(gameId)!.status !== 'finished'; i++) {
        jest.advanceTimersByTime(10);
        await flush();
      }
      expect(errors).toEqual([]);
      const view = server.getGame(gameId)!;
      expect(view.status).toBe('finished');
      expect(view.match.winner).not.toBeNull();
      // Nobody ran out of time.
      expect(view.match.games.every((g) => g.reason !== 'timeout')).toBe(true);
    },
  );
});

describe('startDevInvite (#256)', () => {
  afterEach(() => stopAnyDevGame());

  function devInvite() {
    const server = createMemoryGameServer({ rng: createSeededRng(5), now: () => Date.now() });
    const invite = startDevInvite({
      server,
      choice: 'portes',
      turnTimeMinutes: 1,
      targetPoints: 1,
      difficulty: botLevels.portes[0]!,
      runner: botRunner,
      rng: createSeededRng(2),
      timing: { thinkMs: () => 0 },
    });
    return { server, code: invite.code };
  }

  it('the bot makes the invite, and plays the game once it is accepted', async () => {
    const { server, code } = devInvite();
    expect(server.getInvite(code)).toMatchObject({
      from: DEV_BOT_ID,
      status: 'open',
      choice: 'portes',
      targetPoints: 1,
      turnTimeMinutes: 1,
    });
    const gameId = await server.invitesFor('me').acceptInvite(code);
    // The bot made the invite, so it plays White. Let it be White's turn.
    const first = server.getGame(gameId)!;
    if (first.waitingFor === 'black') {
      await server.transportFor('me').sendTurn({
        gameId,
        expectedVersion: first.version,
        moves: pickTurn(first.game, createSeededRng(9)),
      });
    }
    const before = server.getGame(gameId)!;
    expect(before.waitingFor).toBe('white');

    // The dev invite sees the answer on its next tick, then the bot plays.
    for (let i = 0; i < 50 && server.getGame(gameId)!.version === before.version; i++) {
      jest.advanceTimersByTime(DEV_TICK_MS / 4);
      await flush();
    }
    expect(server.getGame(gameId)!.version).toBeGreaterThan(before.version);
  });

  it('stops when the invite is declined', async () => {
    const { server, code } = devInvite();
    expect(jest.getTimerCount()).toBe(1);
    await server.invitesFor('me').declineInvite(code);
    jest.advanceTimersByTime(DEV_TICK_MS);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('starts the bot at once after Accept on this phone, not on the next tick', async () => {
    const { server, code } = devInvite();
    const gameId = await server.invitesFor('me').acceptInvite(code);
    inviteAccepted(gameId);
    // No time has passed, and the dev game of the invite runs.
    expect(devGameRunning()).toBe(true);
    stopDevGame(gameId);
    expect(devGameRunning()).toBe(false);
  });

  it('an Accept of another invite leaves the open dev invite alone', () => {
    const { server, code } = devInvite();
    inviteAccepted('another-game');
    expect(server.getInvite(code)?.status).toBe('open');
    expect(devGameRunning()).toBe(true);
  });

  it('cancels an open invite when it stops, so a late Accept is refused', async () => {
    const { server, code } = devInvite();
    stopAnyDevGame();
    expect(server.getInvite(code)?.status).toBe('cancelled');
    await expect(server.invitesFor('me').acceptInvite(code)).rejects.toMatchObject({
      code: 'INVITE_CLOSED',
    });
  });

  it('cancels the old invite when a new invite or a dev game starts', () => {
    const first = devInvite();
    const second = devInvite();
    expect(first.server.getInvite(first.code)?.status).toBe('cancelled');
    expect(second.server.getInvite(second.code)?.status).toBe('open');
    startDevGame({
      server: second.server,
      me: 'me',
      choice: 'portes',
      turnTimeMinutes: 1,
      targetPoints: 1,
      difficulty: botLevels.portes[0]!,
      runner: botRunner,
      rng: createSeededRng(2),
      timing: { thinkMs: () => 0 },
    });
    expect(second.server.getInvite(second.code)?.status).toBe('cancelled');
  });

  it('keeps an accepted invite as it is when it stops', async () => {
    const { server, code } = devInvite();
    await server.invitesFor('me').acceptInvite(code);
    stopAnyDevGame();
    expect(server.getInvite(code)?.status).toBe('accepted');
  });
});
