// The catch-up flight (#764): the other player's last turn, rebuilt from
// one view for a player who comes back, and the rules that keep it from
// flying when it must not. Over the in-memory server.
import {
  createMemoryStorage,
  ONLINE_GAME_CHOICES,
  type OnlineGameChoice,
  type Storage,
} from '@tavli/contracts';
import {
  applyMoveToBoard,
  createSeededRng,
  getVariant,
  VARIANT_REGISTRY,
  type MatchFlow,
  type Move,
} from '@tavli/engine';
import { createMemoryGameServer } from '@tavli/online';
import { closedOut, openMemoryGame, pickTurn } from '@tavli/online/testing';

import { draftFlow, viewFlow } from './onlineStore';
import {
  catchUpTurn,
  remoteSteps,
  remoteTurn,
  remoteTurnDecides,
  shownTurnMark,
} from './remoteTurn';
import { createSeenTurns, MAX_SEEN_GAMES, SEEN_TURNS_STORAGE_KEY } from './seenTurns';
import { catchUpCandidate } from './useCatchUpTurn';

type Server = ReturnType<typeof createMemoryGameServer>;

async function newGame(choice: OnlineGameChoice = 'portes', seed = 5, target = 3) {
  const server = createMemoryGameServer({ rng: createSeededRng(seed), now: () => 0 });
  const gameId = server.createGame('me', { white: 'me', black: 'bot' }, choice, target, 1);
  await openMemoryGame(server, gameId);
  return { server, gameId };
}

const flowOf = (server: Server, gameId: string): MatchFlow => viewFlow(server.getGame(gameId)!);

/**
 * Plays the turn of the side the server waits for: the roll, then a
 * random turn. Gives the flow after the roll (the board the turn starts
 * from) and after the turn, or `null` for both when the roll passed.
 */
async function playTurn(server: Server, gameId: string, rng = createSeededRng(9)) {
  let view = server.getGame(gameId)!;
  const side = view.waitingFor;
  const transport = server.transportFor(side === 'white' ? 'me' : 'bot');
  if (view.game.phase === 'awaiting-roll') {
    await transport.rollDice({ gameId, expectedVersion: view.version });
    view = server.getGame(gameId)!;
    if (view.waitingFor !== side || view.game.phase !== 'moving') return null;
  }
  const rolled = viewFlow(view);
  await transport.sendTurn({
    gameId,
    expectedVersion: view.version,
    moves: pickTurn(view.game, rng),
  });
  return { rolled, ended: flowOf(server, gameId) };
}

/** Plays until the bot (Black) has just ended a turn with moves. */
async function untilBotMoved(server: Server, gameId: string, rng = createSeededRng(9)) {
  for (let i = 0; i < 200; i++) {
    const side = server.getGame(gameId)!.waitingFor;
    const turn = await playTurn(server, gameId, rng);
    const last = turn?.ended.game.lastTurn;
    if (side === 'black' && turn !== null && last?.player === 'black' && last.moves.length > 0) {
      return turn;
    }
  }
  throw new Error('the bot never moved');
}

describe('catchUpTurn (#764)', () => {
  it.each(ONLINE_GAME_CHOICES)(
    'rebuilds the start of every bot turn of random %s games from the view alone',
    async (choice) => {
      let checked = 0;
      let hits = 0;
      for (const seed of [1, 2, 3]) {
        const { server, gameId } = await newGame(choice, seed, 5);
        const rng = createSeededRng(seed + 50);
        for (let i = 0; i < 120 && server.getGame(gameId)!.status !== 'finished'; i++) {
          const side = server.getGame(gameId)!.waitingFor;
          const turn = await playTurn(server, gameId, rng);
          if (turn === null || side !== 'black') continue;
          const { rolled, ended } = turn;
          const last = ended.game.lastTurn;
          // A new game (the turn ended one) shows no last turn: nothing flies.
          if (ended.match.games.length !== rolled.match.games.length) {
            expect(catchUpTurn(ended, 'white')).toBeNull();
            continue;
          }
          if (last === null || last.moves.length === 0) continue;
          const caught = catchUpTurn(ended, 'white');
          expect(caught).toEqual({
            player: 'black',
            moves: last.moves,
            before: rolled.game.state.board,
          });
          // The usual flight from the view before agrees.
          expect(remoteTurn(rolled, ended, 'white')).toEqual(caught);
          // Never for your own side.
          expect(catchUpTurn(ended, 'black')).toBeNull();
          checked += 1;
          if (last.moves.some((m: Move) => m.capture !== 'none')) hits += 1;
        }
      }
      expect(checked).toBeGreaterThan(20);
      if (choice === 'portes' || choice === 'plakoto') expect(hits).toBeGreaterThan(0);
    },
  );

  it('gives null for a game that is over, a draft, your own roll, and no last turn', async () => {
    const { server, gameId } = await newGame();
    // A new match: no last turn.
    expect(catchUpTurn(flowOf(server, gameId), 'white')).toBeNull();
    const { ended } = await untilBotMoved(server, gameId);
    expect(catchUpTurn(ended, 'white')).not.toBeNull();
    const over: MatchFlow = {
      ...ended,
      game: {
        ...ended.game,
        phase: 'game-over',
        result: { winner: 'black', points: 1, reason: 'bore-off' } as never,
      },
    };
    expect(catchUpTurn(over, 'white')).toBeNull();
    // You rolled: you saw the board then.
    const view = server.getGame(gameId)!;
    expect(view.waitingFor).toBe('white');
    await server.transportFor('me').rollDice({ gameId, expectedVersion: view.version });
    const rolled = flowOf(server, gameId);
    if (rolled.game.phase === 'moving') {
      expect(rolled.game.state.toMove).toBe('white');
      expect(catchUpTurn(rolled, 'white')).toBeNull();
      // Your draft on the board.
      const moves = pickTurn(server.getGame(gameId)!.game, createSeededRng(4));
      const drafted: MatchFlow = {
        ...rolled,
        game: { ...rolled.game, played: moves.slice(0, 1) as Move[] },
      };
      expect(catchUpTurn(drafted, 'white')).toBeNull();
    }
  });

  it('gives null for a pass', async () => {
    const { server, gameId } = await newGame();
    const { ended } = await untilBotMoved(server, gameId);
    const passed: MatchFlow = {
      ...ended,
      game: { ...ended.game, lastTurn: { ...ended.game.lastTurn!, moves: [] } },
    };
    expect(catchUpTurn(passed, 'white')).toBeNull();
  });

  it('gives null, never an engine error, for a last turn that does not fit the board', async () => {
    const { server, gameId } = await newGame();
    const { ended } = await untilBotMoved(server, gameId);
    const last = ended.game.lastTurn!;
    const bad = (moves: readonly Move[]): MatchFlow => ({
      ...ended,
      game: { ...ended.game, lastTurn: { ...last, moves } },
    });
    // From a point Black never had, a hit that hit nothing, a doubled turn.
    const empty = ended.game.state.board.points.findIndex((p) => p.black === 0 && p.white === 0);
    const cases: Move[][] = [
      [{ from: empty + 1, to: empty, die: 1, capture: 'none' } as Move],
      last.moves.map((m) => ({ ...m, capture: 'hit' as const })),
      [...last.moves, ...last.moves],
    ];
    for (const moves of cases) {
      expect(() => catchUpTurn(bad(moves), 'white')).not.toThrow();
      expect(catchUpTurn(bad(moves), 'white')).toBeNull();
    }
  });

  it('shows their turn before your skip (#728) when they roll again', async () => {
    const server = createMemoryGameServer({ rng: createSeededRng(5), now: () => 0 });
    const gameId = server.createGame('me', { white: 'me', black: 'bot' }, 'portes', 3, 1);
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
    await bot.rollDice({ gameId, expectedVersion: server.getGame(gameId)!.version });
    const rolled = flowOf(server, gameId);
    const view = server.getGame(gameId)!;
    // A turn that keeps you closed out (as in the #728 test of
    // `onlineParts.test.ts`): one that empties a point.
    const state = view.game.state;
    const turns = getVariant(VARIANT_REGISTRY, state.variant).legalTurns(state, state.dice!);
    const twice = (moves: readonly Move[]) => {
      try {
        let board = state.board;
        for (let pass = 0; pass < 2; pass++) {
          for (const move of moves) {
            board = applyMoveToBoard(board, 'black', move, state.rules.movement.direction);
          }
        }
        return true;
      } catch {
        return false;
      }
    };
    const moves = turns.map((turn) => turn.moves).find((m) => m.length > 0 && !twice(m))!;
    await bot.sendTurn({ gameId, expectedVersion: view.version, moves });
    const skipped = flowOf(server, gameId);
    expect(skipped.game.skipped).toBe('white');
    // You open the game now, or after they rolled again: their turn shows.
    expect(catchUpTurn(skipped, 'white')).toMatchObject({
      player: 'black',
      before: rolled.game.state.board,
    });
    await bot.rollDice({ gameId, expectedVersion: server.getGame(gameId)!.version });
    const again = flowOf(server, gameId);
    if (again.game.phase === 'moving') {
      expect(catchUpTurn(again, 'white')).toMatchObject({
        player: 'black',
        before: rolled.game.state.board,
      });
      // Their new draft on the board: nothing flies.
      const draft = pickTurn(server.getGame(gameId)!.game, createSeededRng(3)).slice(0, 1);
      await bot.setDraft({
        gameId,
        expectedVersion: server.getGame(gameId)!.version,
        moves: draft,
      });
      expect(catchUpTurn(draftFlow(server.getGame(gameId)!, 'white'), 'white')).toBeNull();
    }
  });
});

describe('when a turn is a catch-up candidate (#764)', () => {
  it('the first flow the screen shows is one', async () => {
    const { server, gameId } = await newGame();
    const { ended } = await untilBotMoved(server, gameId);
    expect(catchUpCandidate(null, ended, 'white', false)).toBe(true);
  });

  it('a turn you watched is not, also when its draft showed it whole', async () => {
    const { server, gameId } = await newGame();
    const { rolled, ended } = await untilBotMoved(server, gameId);
    expect(remoteTurnDecides(rolled, ended)).toBe(true);
    expect(catchUpCandidate(rolled, ended, 'white', false)).toBe(false);
    // Their draft showed every move before the turn ended: nothing flies
    // live, and nothing flies as a catch-up, in front or after a return.
    const whole: MatchFlow = {
      ...rolled,
      game: { ...rolled.game, phase: 'awaiting-confirm', played: ended.game.lastTurn!.moves },
    };
    expect(remoteSteps(whole, ended, 'white')).toBeNull();
    expect(catchUpCandidate(whole, ended, 'white', false)).toBe(false);
    expect(catchUpCandidate(whole, ended, 'white', true)).toBe(false);
  });

  it('a turn that ended while the app was away is one, unless its draft showed it whole', async () => {
    const { server, gameId } = await newGame();
    const { rolled, ended } = await untilBotMoved(server, gameId);
    expect(catchUpCandidate(rolled, ended, 'white', true)).toBe(true);
    const moves = ended.game.lastTurn!.moves;
    if (moves.length > 1) {
      const part: MatchFlow = {
        ...rolled,
        game: { ...rolled.game, played: moves.slice(0, 1) },
      };
      expect(catchUpCandidate(part, ended, 'white', true)).toBe(true);
    }
  });

  it('a flow after missed views is one', async () => {
    const { server, gameId } = await newGame();
    // You saw your own turn begin; then yours and theirs ended unseen.
    while (server.getGame(gameId)!.waitingFor !== 'white') await playTurn(server, gameId);
    const seen = flowOf(server, gameId);
    expect(seen.game.state.toMove).toBe('white');
    const { ended } = await untilBotMoved(server, gameId);
    expect(remoteTurnDecides(seen, ended)).toBe(false);
    expect(catchUpCandidate(seen, ended, 'white', false)).toBe(true);
  });

  it('a new game is one; a flow with no last turn decides nothing', async () => {
    const { server, gameId } = await newGame();
    const start = flowOf(server, gameId);
    expect(remoteTurnDecides(start, start)).toBe(true);
    const { ended } = await untilBotMoved(server, gameId);
    const nextGame: MatchFlow = { ...ended, match: { ...ended.match, games: [{} as never] } };
    expect(remoteTurnDecides(ended, nextGame)).toBe(false);
  });
});

describe('shownTurnMark (#764)', () => {
  it('names the last turn and its board, and the same view gives the same mark', async () => {
    const { server, gameId } = await newGame();
    expect(shownTurnMark(flowOf(server, gameId))).toBeNull();
    const { rolled, ended } = await untilBotMoved(server, gameId);
    const mark = shownTurnMark(ended);
    expect(mark).not.toBeNull();
    // A view that crossed the network (other key order) has the same mark.
    expect(shownTurnMark(JSON.parse(JSON.stringify(ended)) as MatchFlow)).toBe(mark);
    expect(shownTurnMark(flowOf(server, gameId))).toBe(mark);
    expect(shownTurnMark(rolled)).not.toBe(mark);
    // Your roll keeps the turn: the same mark.
    const view = server.getGame(gameId)!;
    await server.transportFor('me').rollDice({ gameId, expectedVersion: view.version });
    expect(shownTurnMark(flowOf(server, gameId))).toBe(mark);
    // Your turn ends: a new mark.
    const yours = await playTurn(server, gameId);
    if (yours !== null) expect(shownTurnMark(yours.ended)).not.toBe(mark);
    expect(mark).toMatch(/^0:[0-9a-z]+$/);
  });
});

describe('seenTurns (#764)', () => {
  it('keeps the last mark per game, saved for the next app run', () => {
    const storage = createMemoryStorage();
    const seen = createSeenTurns(storage);
    expect(seen.seen('online:a', '0:x')).toBe(false);
    seen.mark('online:a', '0:x');
    seen.mark('online:b', '0:y');
    expect(seen.seen('online:a', '0:x')).toBe(true);
    // A new app run reads it back.
    const later = createSeenTurns(storage);
    expect(later.seen('online:a', '0:x')).toBe(true);
    expect(later.seen('online:b', '0:y')).toBe(true);
    // A newer turn replaces the old one.
    later.mark('online:a', '0:z');
    expect(later.seen('online:a', '0:x')).toBe(false);
    expect(createSeenTurns(storage).seen('online:a', '0:z')).toBe(true);
  });

  it(`keeps at most ${MAX_SEEN_GAMES} games, the newest`, () => {
    const storage = createMemoryStorage();
    const seen = createSeenTurns(storage);
    for (let i = 0; i <= MAX_SEEN_GAMES; i++) seen.mark(`online:${i}`, 'm');
    const list = JSON.parse(storage.getString(SEEN_TURNS_STORAGE_KEY)!) as unknown[];
    expect(list).toHaveLength(MAX_SEEN_GAMES);
    expect(seen.seen('online:0', 'm')).toBe(false);
    expect(seen.seen(`online:${MAX_SEEN_GAMES}`, 'm')).toBe(true);
  });

  it('reads a broken save as empty and never throws on a storage error', () => {
    const broken = createSeenTurns(createMemoryStorage({ [SEEN_TURNS_STORAGE_KEY]: '{oops' }));
    expect(broken.seen('online:a', 'm')).toBe(false);
    const odd = createSeenTurns(
      createMemoryStorage({ [SEEN_TURNS_STORAGE_KEY]: '[[1,2],["online:a","m"]]' }),
    );
    expect(odd.seen('online:a', 'm')).toBe(true);
    const failing: Storage = {
      getString: () => {
        throw new Error('disk');
      },
      setString: () => {
        throw new Error('disk');
      },
      remove: () => undefined,
    };
    const seen = createSeenTurns(failing);
    expect(() => seen.mark('online:a', 'm')).not.toThrow();
    // Kept for this app run.
    expect(seen.seen('online:a', 'm')).toBe(true);
  });
});
