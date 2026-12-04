// The Convex functions, run offline with convex-test. The dice come from
// the server's own RNG (Web Crypto); the tests read them from `getGame`.
// Each call is signed in with a convex-test identity (#131): `as(t, id)`
// calls as the user whose token subject is `id`.

import betterAuthTest from '@convex-dev/better-auth/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { ASYNC_TURN_TIME_MS, MAX_LISTED_GAMES, RANKED_TURN_TIME_MINUTES } from '@tavli/contracts';
import type { GameTransportErrorCode, OnlineGameChoice, OnlineGameView } from '@tavli/contracts';
import { createSeededRng, replay } from '@tavli/engine';
import type { FlowEvent, PerPlayer, PlayerId } from '@tavli/engine';
import { NEW_RATING, loadFlow, storeFlow } from '@tavli/online';
import { closedOut, motherPin } from '@tavli/online/testing';

import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { createGame as createGameFunction } from './games';
import schema from './schema';
import { authUsers, modules, openGame, pickTurn } from './test.setup';

const ALICE = 'alice';
const BOB = 'bob';
const PLAYERS = { white: ALICE, black: BOB };

type Tester = ReturnType<typeof setup>;

function setup() {
  const t = convexTest(schema, modules);
  // A match that ends asks Better Auth whether both players are saved (#407).
  betterAuthTest.register(t);
  return t;
}

/** Calls as the signed-in user `id` (the token `subject`, the player id). */
function as(t: Tester, id: string) {
  return t.withIdentity({ subject: id });
}

// Every game schedules a turn timer. Fake timers keep those checks from
// firing on their own; the timer tests move the clock by hand.
const START = Date.UTC(2026, 9, 27, 12, 0, 0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * A new game between Alice (White) and Bob (Black). With `open` (the
 * default) both players roll the opening first (#379, `openGame`), so the
 * first player waits to move.
 */
async function createGame(
  t: Tester,
  choice: OnlineGameChoice = 'portes',
  targetPoints = 1,
  turnTimeMinutes: number | null = 1,
  { open = true }: { readonly open?: boolean } = {},
) {
  const gameId = await t.mutation(internal.games.createGame, {
    callerId: ALICE,
    players: PLAYERS,
    choice,
    targetPoints,
    turnTimeMinutes,
  });
  if (open) await openGame(t, gameId, PLAYERS);
  return gameId;
}

/** The game as White (Alice) sees it. */
async function view(t: Tester, gameId: Id<'games'>): Promise<OnlineGameView> {
  const game = await as(t, ALICE).query(api.games.getGame, { gameId });
  if (game === null) throw new Error('no game');
  return game;
}

function idOf(side: PlayerId): string {
  return PLAYERS[side];
}

function otherSide(side: PlayerId): PlayerId {
  return side === 'white' ? 'black' : 'white';
}

/** Expects a rejected call with this error code. */
async function rejectsWith(call: Promise<unknown>, code: GameTransportErrorCode) {
  await expect(call).rejects.toMatchObject({ data: { code } });
}

async function events(t: Tester, gameId: Id<'games'>): Promise<FlowEvent[]> {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query('moves')
      .withIndex('by_game', (q) => q.eq('gameId', gameId))
      .collect(),
  );
  return rows.map((row) => JSON.parse(row.event) as FlowEvent);
}

describe('createGame', () => {
  it('is internal: a client cannot call it (#274)', () => {
    // A game between two people starts only from an accepted invite.
    expectTypeOf(api.games).not.toHaveProperty('createGame');
    expectTypeOf(internal.games).toHaveProperty('createGame');
    expect(createGameFunction.isMutation).toBe(true);
    expect(createGameFunction.isInternal).toBe(true);
    expect(createGameFunction).not.toHaveProperty('isPublic');
  });

  it('starts a game in the opening roll: each player rolls their own die (#379)', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 1, 1, { open: false });
    const v = await view(t, gameId);
    expect(v.version).toBe(1);
    expect(v.status).toBe('active');
    expect(v.players).toEqual(PLAYERS);
    expect(v.game.phase).toBe('opening-roll');
    expect(v.game.opening).toEqual({ white: null, black: null, ties: [] });
    expect(v.waitingFor).toBe('white');
    expect(v.prompt).toBeNull();
    expect(v.match.rules.match.rotation).toEqual(['portes']);
    expect((await events(t, gameId)).map((e) => e.type)).toEqual(['start']);
    const opened = await openGame(t, gameId, PLAYERS);
    expect(opened.game.phase).toBe('moving');
    expect(opened.game.state.dice).not.toBeNull();
    expect(opened.waitingFor).toBe(opened.game.state.toMove);
  });

  it('rejects a caller who is not a player, and the same player twice', async () => {
    const t = setup();
    await rejectsWith(
      t.mutation(internal.games.createGame, {
        callerId: 'eve',
        players: PLAYERS,
        choice: 'portes',
        targetPoints: 1,
        turnTimeMinutes: 1,
      }),
      'BAD_REQUEST',
    );
    await rejectsWith(
      t.mutation(internal.games.createGame, {
        callerId: ALICE,
        players: { white: ALICE, black: ALICE },
        choice: 'portes',
        targetPoints: 1,
        turnTimeMinutes: 1,
      }),
      'BAD_REQUEST',
    );
  });

  it('rejects the player id "server", which marks server events in the log', async () => {
    const t = setup();
    await rejectsWith(
      t.mutation(internal.games.createGame, {
        callerId: ALICE,
        players: { white: ALICE, black: 'server' },
        choice: 'portes',
        targetPoints: 1,
        turnTimeMinutes: 1,
      }),
      'BAD_REQUEST',
    );
  });

  it('stores no RNG state: the next dice do not exist before they are rolled', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const doc = await t.run(async (ctx) => ctx.db.get(gameId));
    expect(Object.keys(doc ?? {}).sort()).toEqual([
      '_creationTime',
      '_id',
      'choice',
      'eventCount',
      'flow',
      'players',
      'ranked',
      'rules',
      'status',
      'targetPoints',
      'turnDeadline',
      'turnTimeMinutes',
      'updatedAt',
      'variant',
      'version',
      'winner',
    ]);
    expect(doc?.flow).not.toMatch(/seed|rng/i);
  });
});

describe('a full Portes game between two players', () => {
  it('plays to the end with server dice; the log replays to the saved game', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const picker = createSeededRng(42);
    let v = await view(t, gameId);
    let turns = 0;
    while (v.status === 'active') {
      const side = v.waitingFor;
      if (side === null) throw new Error('nobody to wait for');
      const call = { gameId, expectedVersion: v.version };
      // The server rolls only when the player asks (#355).
      const result = await (v.game.phase === 'awaiting-roll'
        ? as(t, idOf(side)).mutation(api.games.rollDice, call)
        : as(t, idOf(side)).mutation(api.games.makeMove, {
            ...call,
            moves: pickTurn(v.game, picker),
          }));
      expect(result).toEqual({ ok: true, version: v.version + 1 });
      v = await view(t, gameId);
      turns += 1;
      if (turns > 4000) throw new Error('the game does not end');
    }
    expect(v.match.status).toBe('finished');
    expect(v.match.winner).not.toBeNull();
    expect(v.match.score[v.match.winner as PlayerId]).toBeGreaterThanOrEqual(1);
    expect(v.waitingFor).toBeNull();

    const log = await events(t, gameId);
    expect(log[0]?.type).toBe('start');
    const again = replay(log);
    expect(again.match).toEqual(v.match);
    expect(again.game).toEqual(v.game);

    const doc = await t.run(async (ctx) => ctx.db.get(gameId));
    expect(doc?.status).toBe('finished');
    expect(doc?.winner).toBe(v.match.winner);
    expect(doc?.eventCount).toBe(log.length);
  });
});

describe('gameRecord (#604)', () => {
  it("gives each game that is over, and it replays to that game's end", async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 3);
    const picker = createSeededRng(7);
    let v = await view(t, gameId);
    // No help during play: the game on the board has no record.
    await rejectsWith(
      as(t, BOB).query(api.games.gameRecord, { gameId, gameNumber: 1 }),
      'ILLEGAL_ACTION',
    );
    for (let turns = 0; v.status === 'active'; turns++) {
      const side = v.waitingFor;
      if (side === null) throw new Error('nobody to wait for');
      const call = { gameId, expectedVersion: v.version };
      await (v.game.phase === 'awaiting-roll'
        ? as(t, idOf(side)).mutation(api.games.rollDice, call)
        : as(t, idOf(side)).mutation(api.games.makeMove, {
            ...call,
            moves: pickTurn(v.game, picker),
          }));
      v = await view(t, gameId);
      if (turns > 8000) throw new Error('the match does not end');
    }
    const games = v.match.games;
    for (const [i, ended] of games.entries()) {
      const record = await as(t, BOB).query(api.games.gameRecord, { gameId, gameNumber: i + 1 });
      const flow = replay(record.log);
      expect(flow.game.phase).toBe('game-over');
      expect(flow.match.games).toEqual(games.slice(0, i + 1));
      expect(flow.game.result?.winner).toBe(ended.winner);
      // No player id in it.
      expect(JSON.stringify(record)).not.toMatch(/alice|bob/);
    }
    await rejectsWith(
      as(t, ALICE).query(api.games.gameRecord, { gameId, gameNumber: games.length + 1 }),
      'ILLEGAL_ACTION',
    );
    // A whole match with real dice: its length varies, and the CI runner is
    // slower than a laptop, so 5 s is not enough (#662).
  }, 30_000);

  it('answers only the two players, and only a signed-in caller', async () => {
    const t = setup();
    const gameId = await createGame(t);
    await as(t, ALICE).mutation(api.games.resign, { gameId });
    const record = await as(t, ALICE).query(api.games.gameRecord, { gameId, gameNumber: 1 });
    expect(record.log.at(-1)).toEqual({ type: 'resignMatch', player: 'white' });
    await rejectsWith(
      as(t, 'eve').query(api.games.gameRecord, { gameId, gameNumber: 1 }),
      'NOT_A_PLAYER',
    );
    await rejectsWith(t.query(api.games.gameRecord, { gameId, gameNumber: 1 }), 'NOT_SIGNED_IN');
    await rejectsWith(
      as(t, ALICE).query(api.games.gameRecord, { gameId, gameNumber: 0 }),
      'BAD_REQUEST',
    );
  });

  it('refuses a game that is not over before it reads the log', async () => {
    const t = setup();
    const gameId = await createGame(t);
    // A broken row would throw if the query read it.
    await t.run(async (ctx) => {
      const rows = await ctx.db
        .query('moves')
        .withIndex('by_game', (q) => q.eq('gameId', gameId))
        .collect();
      for (const row of rows) await ctx.db.patch(row._id, { event: 'not json' });
    });
    for (const gameNumber of [1, 2, 1000]) {
      await rejectsWith(
        as(t, ALICE).query(api.games.gameRecord, { gameId, gameNumber }),
        'ILLEGAL_ACTION',
      );
    }
  });
});

describe('makeMove', () => {
  it('rejects an illegal move and keeps the game as it was', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const v = await view(t, gameId);
    await rejectsWith(
      as(t, idOf(v.game.state.toMove)).mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves: [{ from: 1, to: 'off', die: 1 }],
      }),
      'ILLEGAL_MOVE',
    );
    // A die the roll does not have, or no die at all.
    await rejectsWith(
      as(t, idOf(v.game.state.toMove)).mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves: [{ from: 24, to: 17, die: 7 }],
      }),
      'ILLEGAL_MOVE',
    );
    expect(await view(t, gameId)).toEqual(v);
  });

  it('rejects the player who is not to move, and a stranger', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const v = await view(t, gameId);
    const moves = pickTurn(v.game, createSeededRng(1));
    await rejectsWith(
      as(t, idOf(otherSide(v.game.state.toMove))).mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves,
      }),
      'NOT_YOUR_TURN',
    );
    await rejectsWith(
      as(t, 'eve').mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves,
      }),
      'NOT_A_PLAYER',
    );
    expect((await view(t, gameId)).version).toBe(v.version);
  });

  it('rejects an old version: two phones send the same turn at once', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const v = await view(t, gameId);
    const phone = as(t, idOf(v.game.state.toMove));
    const turn = {
      gameId,
      expectedVersion: v.version,
      moves: pickTurn(v.game, createSeededRng(1)),
    };
    const results = await Promise.allSettled([
      phone.mutation(api.games.makeMove, turn),
      phone.mutation(api.games.makeMove, turn),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected');
    expect(failed?.reason).toMatchObject({ data: { code: 'STALE_VERSION' } });
    // Sent again later, the old turn is still stale.
    await rejectsWith(phone.mutation(api.games.makeMove, turn), 'STALE_VERSION');
    expect((await view(t, gameId)).version).toBe(v.version + 1);
  });

  it('rejects a game that does not exist', async () => {
    const t = setup();
    const gameId = await createGame(t);
    await t.run(async (ctx) => ctx.db.delete(gameId));
    await rejectsWith(
      as(t, ALICE).mutation(api.games.makeMove, { gameId, expectedVersion: 1, moves: [] }),
      'NOT_FOUND',
    );
    expect(await as(t, ALICE).query(api.games.getGame, { gameId })).toBeNull();
    expect(await as(t, 'eve').query(api.games.getGame, { gameId })).toBeNull();
  });
});

describe('setDraft (#374)', () => {
  async function scheduled(t: Tester) {
    return (await t.run(async (ctx) => ctx.db.system.query('_scheduled_functions').collect()))
      .length;
  }

  async function draftRows(t: Tester) {
    return await t.run(async (ctx) => ctx.db.query('drafts').collect());
  }

  it('shows the turn so far to both players; no version, clock, log row or push', async () => {
    const t = setup();
    // An async game, so a saved turn would send a push.
    const gameId = await createGame(t, 'portes', 1, null);
    const before = await view(t, gameId);
    expect(before.draft).toBeNull();
    const mover = idOf(before.game.state.toMove);
    const moves = pickTurn(before.game, createSeededRng(1));
    const jobs = await scheduled(t);
    const log = (await events(t, gameId)).length;
    vi.setSystemTime(START + 1000);
    const draft = { gameId, expectedVersion: before.version, moves: moves.slice(0, 1) };
    expect(await as(t, mover).mutation(api.games.setDraft, draft)).toBeNull();
    const shown = await view(t, gameId);
    expect(shown).toEqual({ ...before, draft: { seq: 1, moves: moves.slice(0, 1) } });
    expect(await as(t, BOB).query(api.games.getGame, { gameId })).toEqual(shown);
    await as(t, mover).mutation(api.games.setDraft, { ...draft, moves: [] });
    expect((await view(t, gameId)).draft).toEqual({ seq: 2, moves: [] });
    expect(await scheduled(t)).toBe(jobs);
    expect(await events(t, gameId)).toHaveLength(log);
    expect(await draftRows(t)).toHaveLength(1);
    // The "my games" list does not change.
    const listed = await as(t, mover).query(api.games.listMyGames, { status: 'active' });
    expect(listed[0]?.updatedAt).toBe(START);
  });

  it('a saved turn deletes the draft', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const before = await view(t, gameId);
    const mover = as(t, idOf(before.game.state.toMove));
    const moves = pickTurn(before.game, createSeededRng(1));
    await mover.mutation(api.games.setDraft, {
      gameId,
      expectedVersion: before.version,
      moves: moves.slice(0, 1),
    });
    await mover.mutation(api.games.makeMove, { gameId, expectedVersion: before.version, moves });
    expect((await view(t, gameId)).draft).toBeNull();
    expect(await draftRows(t)).toEqual([]);
  });

  it('refuses the other player, a stranger, an old version, a bad move and the wrong phase', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 3);
    const v = await view(t, gameId);
    const side = v.game.state.toMove;
    const moves = pickTurn(v.game, createSeededRng(1));
    const draft = { gameId, expectedVersion: v.version, moves: moves.slice(0, 1) };
    await rejectsWith(
      as(t, idOf(otherSide(side))).mutation(api.games.setDraft, draft),
      'NOT_YOUR_TURN',
    );
    await rejectsWith(as(t, 'eve').mutation(api.games.setDraft, draft), 'NOT_A_PLAYER');
    await rejectsWith(
      as(t, idOf(side)).mutation(api.games.setDraft, { ...draft, expectedVersion: 0 }),
      'STALE_VERSION',
    );
    await rejectsWith(
      as(t, idOf(side)).mutation(api.games.setDraft, {
        ...draft,
        moves: [{ from: 24, to: 17, die: 7 }],
      }),
      'ILLEGAL_MOVE',
    );
    await rejectsWith(t.mutation(api.games.setDraft, draft), 'NOT_SIGNED_IN');
    expect(await draftRows(t)).toEqual([]);
    await as(t, idOf(side)).mutation(api.games.makeMove, {
      gameId,
      expectedVersion: v.version,
      moves,
    });
    const next = await view(t, gameId);
    await rejectsWith(
      as(t, idOf(next.game.state.toMove)).mutation(api.games.setDraft, {
        gameId,
        expectedVersion: next.version,
        moves: [],
      }),
      'ILLEGAL_ACTION',
    );
    await as(t, ALICE).mutation(api.games.resign, { gameId });
    const done = await view(t, gameId);
    await rejectsWith(
      as(t, ALICE).mutation(api.games.setDraft, {
        gameId,
        expectedVersion: done.version,
        moves: [],
      }),
      'GAME_OVER',
    );
    expect(await draftRows(t)).toEqual([]);
  });

  it('a late draft gets TIMED_OUT and saves nothing; the scheduled check ends the game', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    const before = await view(t, gameId);
    const late = before.game.state.toMove;
    vi.setSystemTime(START + 60_000);
    await rejectsWith(
      as(t, idOf(late)).mutation(api.games.setDraft, {
        gameId,
        expectedVersion: before.version,
        moves: [],
      }),
      'TIMED_OUT',
    );
    expect(await view(t, gameId)).toEqual(before);
    // The fake timers have not run the scheduled check yet: run it now.
    vi.advanceTimersByTime(60_000);
    await t.finishInProgressScheduledFunctions();
    const after = await view(t, gameId);
    expect(after.version).toBe(before.version + 1);
    expect(after.match.games[0]).toMatchObject({ winner: otherSide(late), reason: 'timeout' });
  });
});

describe('sign-in (#131)', () => {
  it('the player id is the token subject, so a new session of the same user plays on', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const v = await view(t, gameId);
    // Another session (another issuer string, another token) of the same subject.
    const again = t.withIdentity({
      subject: idOf(v.game.state.toMove),
      issuer: 'https://example.test',
      sessionId: 'second-session',
    });
    const result = await again.mutation(api.games.makeMove, {
      gameId,
      expectedVersion: v.version,
      moves: pickTurn(v.game, createSeededRng(1)),
    });
    expect(result).toEqual({ ok: true, version: v.version + 1 });
  });

  it('refuses every call without a sign-in, and saves nothing', async () => {
    const t = setup();
    const gameId = await createGame(t);
    const v = await view(t, gameId);
    const moves = pickTurn(v.game, createSeededRng(1));
    await rejectsWith(
      t.mutation(api.games.makeMove, { gameId, expectedVersion: v.version, moves }),
      'NOT_SIGNED_IN',
    );
    await rejectsWith(
      t.mutation(api.games.answer, { gameId, expectedVersion: v.version, choice: 'playOn' }),
      'NOT_SIGNED_IN',
    );
    await rejectsWith(t.mutation(api.games.resign, { gameId }), 'NOT_SIGNED_IN');
    await rejectsWith(t.query(api.games.getGame, { gameId }), 'NOT_SIGNED_IN');
    await rejectsWith(t.query(api.games.listMyGames, { status: 'active' }), 'NOT_SIGNED_IN');
    // Also for a game that does not exist.
    await t.run(async (ctx) => ctx.db.delete(gameId));
    await rejectsWith(t.query(api.games.getGame, { gameId }), 'NOT_SIGNED_IN');
    const games = await t.run(async (ctx) => ctx.db.query('games').collect());
    expect(games).toHaveLength(0);
  });

  it('a stranger cannot read a game; both players can', async () => {
    const t = setup();
    const gameId = await createGame(t);
    await rejectsWith(as(t, 'eve').query(api.games.getGame, { gameId }), 'NOT_A_PLAYER');
    const white = await as(t, ALICE).query(api.games.getGame, { gameId });
    const black = await as(t, BOB).query(api.games.getGame, { gameId });
    expect(white).not.toBeNull();
    expect(black).toEqual(white);
  });

  it('rejects the token subject "server" and an empty one', async () => {
    const t = setup();
    const gameId = await createGame(t);
    for (const id of ['server', '', '  ']) {
      await rejectsWith(as(t, id).mutation(api.games.resign, { gameId }), 'BAD_REQUEST');
      await rejectsWith(as(t, id).query(api.games.getGame, { gameId }), 'BAD_REQUEST');
      await rejectsWith(
        as(t, id).query(api.games.listMyGames, { status: 'active' }),
        'BAD_REQUEST',
      );
    }
    expect((await view(t, gameId)).status).toBe('active');
  });
});

describe('listMyGames (#296)', () => {
  /** The ids of the games `id` lists with `status`, in order. */
  async function listed(t: Tester, id: string, status: 'active' | 'finished' = 'active') {
    const games = await as(t, id).query(api.games.listMyGames, { status });
    return games.map((game) => game.gameId);
  }

  it('returns at most MAX_LISTED_GAMES games, the newest of both sides', async () => {
    const t = setup();
    const ids: Id<'games'>[] = [];
    // Alice plays White in the even games and Black in the odd ones.
    for (let i = 0; i < MAX_LISTED_GAMES + 3; i++) {
      const players = i % 2 === 0 ? PLAYERS : { white: BOB, black: ALICE };
      ids.push(
        await t.mutation(internal.games.createGame, {
          callerId: ALICE,
          players,
          choice: 'portes',
          targetPoints: 1,
          turnTimeMinutes: null,
        }),
      );
      vi.advanceTimersByTime(1000);
    }
    expect(await listed(t, ALICE)).toEqual(ids.slice(3).reverse());
    expect(await listed(t, BOB)).toEqual(ids.slice(3).reverse());
    expect(await listed(t, 'eve')).toEqual([]);
  });

  it('a save sets updatedAt: the changed game comes first', async () => {
    const t = setup();
    const first = await createGame(t);
    vi.advanceTimersByTime(1000);
    const second = await createGame(t);
    vi.advanceTimersByTime(1000);
    expect(await listed(t, ALICE)).toEqual([second, first]);
    await as(t, BOB).mutation(api.games.resign, { gameId: second });
    expect(await listed(t, ALICE)).toEqual([first]);
    expect(await listed(t, ALICE, 'finished')).toEqual([second]);
    const [summary] = await as(t, ALICE).query(api.games.listMyGames, { status: 'finished' });
    expect(summary).toMatchObject({ updatedAt: START + 2000, winner: 'white', mySide: 'white' });
  });

  it('a game saved before #296 (no updatedAt) counts its creation time and comes last', async () => {
    const t = setup();
    const old = await createGame(t);
    await t.run(async (ctx) => ctx.db.patch(old, { updatedAt: undefined }));
    vi.advanceTimersByTime(1000);
    const next = await createGame(t);
    const games = await as(t, ALICE).query(api.games.listMyGames, { status: 'active' });
    expect(games.map((game) => game.gameId)).toEqual([next, old]);
    const created = await t.run(async (ctx) => (await ctx.db.get(old))?._creationTime);
    expect(games[1]?.updatedAt).toBe(created);
  });

  it('tells nothing about the other player but their id, side and name', async () => {
    const t = setup();
    await createGame(t);
    const games = await as(t, ALICE).query(api.games.listMyGames, { status: 'active' });
    expect(games).toHaveLength(1);
    // The id is in the game's view too (`players`): the app reports or blocks with it (#435).
    const { opponentId, ...rest } = games[0]!;
    expect(opponentId).toBe(BOB);
    expect(JSON.stringify(rest)).not.toContain(BOB);
  });
});

describe('resign', () => {
  it('ends the match: the opponent wins, and no more moves are taken', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    const before = await view(t, gameId);
    // The player who is not to move may resign too.
    const resigner = otherSide(before.game.state.toMove);
    await as(t, idOf(resigner)).mutation(api.games.resign, { gameId });
    const v = await view(t, gameId);
    expect(v.status).toBe('finished');
    expect(v.match.winner).toBe(otherSide(resigner));
    expect(v.match.resignedBy).toBe(resigner);
    // The game in play counts for the winner, like Resign game (a diplo).
    expect(v.match.score[otherSide(resigner)]).toBe(2);
    expect(v.match.score[resigner]).toBe(0);
    expect(v.match.games).toHaveLength(1);
    expect(v.waitingFor).toBeNull();
    await rejectsWith(
      as(t, idOf(before.game.state.toMove)).mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves: pickTurn(before.game, createSeededRng(1)),
      }),
      'GAME_OVER',
    );
    await rejectsWith(as(t, ALICE).mutation(api.games.resign, { gameId }), 'GAME_OVER');
    await rejectsWith(as(t, 'eve').mutation(api.games.resign, { gameId }), 'NOT_A_PLAYER');
  });
});

describe('the Plakoto mother question', () => {
  /** Black pins White's mother (`motherPin`: every White roll after it has a move). */
  async function pinTheMother(t: Tester): Promise<Id<'games'>> {
    const gameId = await createGame(t, 'plakoto');
    const pin = await t.run(async (ctx) => {
      const doc = await ctx.db.get(gameId);
      if (doc === null) throw new Error('no game');
      const pinned = motherPin(loadFlow(doc.flow));
      await ctx.db.patch(gameId, { flow: storeFlow(pinned.flow, null) });
      return pinned.pin;
    });
    const v = await view(t, gameId);
    await as(t, BOB).mutation(api.games.makeMove, {
      gameId,
      expectedVersion: v.version,
      moves: [...pin],
    });
    return gameId;
  }

  it('asks the pinned player; only they may answer, through `answer`', async () => {
    const t = setup();
    const gameId = await pinTheMother(t);
    const v = await view(t, gameId);
    expect(v.game.phase).toBe('awaiting-answer');
    expect(v.prompt).toEqual({
      player: 'white',
      kind: 'motherPinned',
      choices: ['resign', 'playOn'],
    });
    expect(v.waitingFor).toBe('white');
    // No dice for White before the answer.
    expect(v.game.state.dice).toBeNull();

    const call = { gameId, expectedVersion: v.version };
    await rejectsWith(
      as(t, BOB).mutation(api.games.answer, { ...call, choice: 'playOn' }),
      'NOT_YOUR_TURN',
    );
    await rejectsWith(
      as(t, ALICE).mutation(api.games.answer, { ...call, choice: 'maybe' }),
      'ILLEGAL_ACTION',
    );
    await rejectsWith(
      as(t, ALICE).mutation(api.games.makeMove, { ...call, moves: [] }),
      'ILLEGAL_ACTION',
    );

    await as(t, ALICE).mutation(api.games.answer, { ...call, choice: 'playOn' });
    const after = await view(t, gameId);
    expect(after.version).toBe(v.version + 1);
    expect(after.status).toBe('active');
    expect(after.prompt).toBeNull();
    // The server waits for White's roll (#355).
    expect(after.waitingFor).toBe('white');
    expect(after.game.state.toMove).toBe('white');
    expect(after.game.phase).toBe('awaiting-roll');
    expect(after.game.state.dice).toBeNull();
    await rejectsWith(
      as(t, ALICE).mutation(api.games.answer, { ...call, choice: 'playOn' }),
      'STALE_VERSION',
    );
    // Every White roll has a move here (`motherPin`), so White moves next.
    await as(t, ALICE).mutation(api.games.rollDice, { gameId, expectedVersion: after.version });
    const rolled = await view(t, gameId);
    expect(rolled.game.phase).toBe('moving');
    expect(rolled.waitingFor).toBe('white');
    expect(rolled.game.state.dice).not.toBeNull();
  });

  it('"resign" gives the game to the opponent (double, 2 points)', async () => {
    const t = setup();
    const gameId = await pinTheMother(t);
    const v = await view(t, gameId);
    await as(t, ALICE).mutation(api.games.answer, {
      gameId,
      expectedVersion: v.version,
      choice: 'resign',
    });
    const after = await view(t, gameId);
    expect(after.status).toBe('finished');
    expect(after.match.winner).toBe('black');
    expect(after.match.score).toEqual({ white: 0, black: 2 });
  });

  it('a late answer gets TIMED_OUT: the pinned player loses the game on time', async () => {
    const t = setup();
    const gameId = await pinTheMother(t);
    const v = await view(t, gameId);
    expect(v.turnDeadline).toBe(START + 60_000);
    vi.setSystemTime(START + 60_000);
    const result = await as(t, ALICE).mutation(api.games.answer, {
      gameId,
      expectedVersion: v.version,
      choice: 'playOn',
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'TIMED_OUT' } });
    const after = await view(t, gameId);
    expect(after.status).toBe('finished');
    // A resign here gives a double; a time out is always 1 point (#378).
    expect(after.match.games[0]).toMatchObject({ winner: 'black', points: 1, reason: 'timeout' });
    expect(after.turnDeadline).toBeNull();
  });
});

describe('turn timers (#133)', () => {
  const LIVE = 60_000;
  const ASYNC = ASYNC_TURN_TIME_MS;

  /** Moves the clock and runs the checks that are due. */
  async function wait(t: Tester, ms: number) {
    vi.advanceTimersByTime(ms);
    await t.finishInProgressScheduledFunctions();
  }

  /** The side the server waits for. */
  function waiting(v: OnlineGameView): PlayerId {
    if (v.waitingFor === null) throw new Error('nobody to wait for');
    return v.waitingFor;
  }

  async function playOneTurn(t: Tester, gameId: Id<'games'>) {
    const v = await view(t, gameId);
    return await as(t, idOf(waiting(v))).mutation(api.games.makeMove, {
      gameId,
      expectedVersion: v.version,
      moves: pickTurn(v.game, createSeededRng(v.version)),
    });
  }

  it('createGame sets the turn time and the first deadline (1 minute)', async () => {
    const t = setup();
    const v = await view(t, await createGame(t));
    expect(v.turnTimeMinutes).toBe(1);
    expect(v.turnDeadline).toBe(START + LIVE);
  });

  it('a timed-out turn loses the game, and the next game starts with a new deadline', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    const before = await view(t, gameId);
    const late = waiting(before);
    await wait(t, LIVE);
    const v = await view(t, gameId);
    expect(v.version).toBe(before.version + 1);
    expect(v.status).toBe('active');
    expect(v.match.games).toHaveLength(1);
    // Nothing is borne off, so a resign would give a diplo: a time out is 1 point (#378).
    expect(v.match.games[0]).toMatchObject({
      winner: otherSide(late),
      points: 1,
      reason: 'timeout',
    });
    expect(v.match.score[otherSide(late)]).toBe(1);
    // The next game runs, waits for its first roll (#355), and that turn
    // has its own minute.
    expect(v.game.phase).toBe('awaiting-roll');
    expect(v.game.result).toBeNull();
    expect(v.turnDeadline).toBe(START + 2 * LIVE);

    // The server played the time out, and the log still replays.
    const rows = await t.run(async (ctx) =>
      ctx.db
        .query('moves')
        .withIndex('by_game', (q) => q.eq('gameId', gameId))
        .collect(),
    );
    const timeout = rows.find((row) => row.event.includes('"timeout"'));
    expect(timeout?.actor).toBe('server');
    expect(JSON.parse(timeout?.event ?? 'null')).toEqual({ type: 'timeout', player: late });
    const again = replay(await events(t, gameId));
    expect(again.match).toEqual(v.match);
    expect(again.game).toEqual(v.game);
  });

  it('the match ends when the time out gives the last point; no clock runs then', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 1);
    const late = waiting(await view(t, gameId));
    await wait(t, LIVE);
    const v = await view(t, gameId);
    expect(v.status).toBe('finished');
    expect(v.match.winner).toBe(otherSide(late));
    expect(v.match.games[0]).toMatchObject({ points: 1, reason: 'timeout' });
    expect(v.turnDeadline).toBeNull();
    expect(v.waitingFor).toBeNull();
    const doc = await t.run(async (ctx) => ctx.db.get(gameId));
    expect(doc?.turnDeadline).toBeNull();
    // Nothing is scheduled any more.
    await wait(t, 10 * ASYNC);
    expect((await view(t, gameId)).version).toBe(v.version);
  });

  it('a time out in the opening roll is 1 point too, and can end the match (#378, #379)', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 1, 1, { open: false });
    const before = await view(t, gameId);
    // Black rolls their opening die; White never rolls.
    const rolled = await as(t, BOB).mutation(api.games.rollDice, {
      gameId,
      expectedVersion: before.version,
    });
    expect(rolled).toEqual({ ok: true, version: before.version + 1 });
    await wait(t, LIVE);
    const v = await view(t, gameId);
    // Nothing is borne off, where a resign gives a diplo: still 1 point.
    expect(v.match.games).toEqual([
      expect.objectContaining({ starter: 'black', winner: 'black', points: 1, reason: 'timeout' }),
    ]);
    expect(v.match.score).toEqual({ white: 0, black: 1 });
    expect(v.status).toBe('finished');
    expect(v.match.winner).toBe('black');
    expect(v.turnDeadline).toBeNull();
  });

  it('a move just in time is fine, and the old check after it does nothing', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    const { version } = await view(t, gameId);
    await wait(t, LIVE - 1);
    const result = await playOneTurn(t, gameId);
    expect(result).toEqual({ ok: true, version: version + 1 });
    // The check for the old version runs now, at the first deadline: it does nothing.
    await wait(t, 1);
    const v = await view(t, gameId);
    expect(v.version).toBe(version + 1);
    expect(v.match.games).toHaveLength(0);
    expect(v.turnDeadline).toBe(START + LIVE - 1 + LIVE);
    // The new deadline holds for the next player.
    const late = waiting(v);
    await wait(t, LIVE - 1);
    const after = await view(t, gameId);
    expect(after.version).toBe(version + 2);
    expect(after.match.games[0]).toMatchObject({ winner: otherSide(late), reason: 'timeout' });
  });

  it('a move after the deadline gets TIMED_OUT, and the time out is saved', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    const before = await view(t, gameId);
    const late = waiting(before);
    // The clock reaches the deadline before the scheduled check runs.
    vi.setSystemTime(START + LIVE);
    const result = await as(t, idOf(late)).mutation(api.games.makeMove, {
      gameId,
      expectedVersion: before.version,
      moves: pickTurn(before.game, createSeededRng(1)),
    });
    expect(result).toEqual({
      ok: false,
      version: before.version + 1,
      error: { code: 'TIMED_OUT', message: expect.any(String) },
    });
    const v = await view(t, gameId);
    expect(v.version).toBe(before.version + 1);
    expect(v.match.games[0]).toMatchObject({ winner: otherSide(late), reason: 'timeout' });
    // The scheduled check for the old version runs later and does nothing.
    await wait(t, 0);
    expect((await view(t, gameId)).version).toBe(v.version);
  });

  it('default games have 24 hours per turn', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5, null);
    const before = await view(t, gameId);
    expect(before.turnTimeMinutes).toBeNull();
    expect(before.turnDeadline).toBe(START + ASYNC);
    await wait(t, ASYNC - 1);
    expect((await view(t, gameId)).version).toBe(before.version);
    await wait(t, 1);
    const v = await view(t, gameId);
    expect(v.version).toBe(before.version + 1);
    expect(v.match.games[0]).toMatchObject({
      winner: otherSide(waiting(before)),
      reason: 'timeout',
    });
    expect(v.turnDeadline).toBe(START + 2 * ASYNC);
  });

  it('a roll keeps the turn deadline; the check at it still runs (#355)', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    await playOneTurn(t, gameId);
    const before = await view(t, gameId);
    const roller = waiting(before);
    expect(before.game.phase).toBe('awaiting-roll');
    expect(before.turnDeadline).toBe(START + LIVE);
    await wait(t, LIVE / 2);
    const result = await as(t, idOf(roller)).mutation(api.games.rollDice, {
      gameId,
      expectedVersion: before.version,
    });
    expect(result).toEqual({ ok: true, version: before.version + 1 });
    const v = await view(t, gameId);
    if (v.waitingFor !== roller) {
      // The roll had no legal move: the other player gets a full turn.
      expect(v.turnDeadline).toBe(START + LIVE / 2 + LIVE);
      return;
    }
    expect(v.game.phase).toBe('moving');
    expect(v.turnDeadline).toBe(START + LIVE);
    // The check scheduled by the roll's save runs at the same deadline.
    await wait(t, LIVE / 2);
    const after = await view(t, gameId);
    expect(after.version).toBe(v.version + 1);
    expect(after.match.games[0]).toMatchObject({ winner: otherSide(roller), reason: 'timeout' });
  });

  it('a roll with no legal move passes; the other player gets a full turn (#355)', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    await t.run(async (ctx) => {
      const doc = await ctx.db.get(gameId);
      if (doc === null) throw new Error('no game');
      await ctx.db.patch(gameId, { flow: storeFlow(closedOut(loadFlow(doc.flow)), null) });
    });
    const before = await view(t, gameId);
    expect(before.waitingFor).toBe('white');
    await wait(t, 1000);
    const result = await as(t, ALICE).mutation(api.games.rollDice, {
      gameId,
      expectedVersion: before.version,
    });
    expect(result).toEqual({ ok: true, version: before.version + 1 });
    // Both players see the dice and the pass.
    const v = await view(t, gameId);
    const seen = await as(t, BOB).query(api.games.getGame, { gameId });
    expect(seen).toEqual(v);
    expect(v.game.phase).toBe('awaiting-roll');
    expect(v.waitingFor).toBe('black');
    expect(v.game.lastTurn).toMatchObject({ player: 'white', moves: [] });
    expect(v.game.lastTurn?.dice).toHaveLength(2);
    expect(v.turnDeadline).toBe(START + 1000 + LIVE);
    const rows = await t.run(async (ctx) =>
      ctx.db
        .query('moves')
        .withIndex('by_game', (q) => q.eq('gameId', gameId))
        .collect(),
    );
    const roll = rows.find((row) => row.event.includes('"roll"'));
    expect(roll?.actor).toBe(ALICE);
  });

  it('rollDice checks the caller, the version and the phase (#355)', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    const first = await view(t, gameId);
    // The first turn plays the opening dice: no roll.
    await rejectsWith(
      as(t, idOf(waiting(first))).mutation(api.games.rollDice, {
        gameId,
        expectedVersion: first.version,
      }),
      'ILLEGAL_ACTION',
    );
    await playOneTurn(t, gameId);
    const v = await view(t, gameId);
    const roller = waiting(v);
    const call = { gameId, expectedVersion: v.version };
    await rejectsWith(
      as(t, idOf(otherSide(roller))).mutation(api.games.rollDice, call),
      'NOT_YOUR_TURN',
    );
    await rejectsWith(as(t, 'eve').mutation(api.games.rollDice, call), 'NOT_A_PLAYER');
    await rejectsWith(t.mutation(api.games.rollDice, call), 'NOT_SIGNED_IN');
    await rejectsWith(
      as(t, idOf(roller)).mutation(api.games.rollDice, { ...call, expectedVersion: 1 }),
      'STALE_VERSION',
    );
    await rejectsWith(
      as(t, idOf(roller)).mutation(api.games.makeMove, { ...call, moves: [] }),
      'ILLEGAL_ACTION',
    );
    expect(await view(t, gameId)).toEqual(v);
  });

  it('a late roll gets TIMED_OUT, and the time out is saved', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    await playOneTurn(t, gameId);
    const before = await view(t, gameId);
    const late = waiting(before);
    vi.setSystemTime(START + LIVE);
    const result = await as(t, idOf(late)).mutation(api.games.rollDice, {
      gameId,
      expectedVersion: before.version,
    });
    expect(result).toEqual({
      ok: false,
      version: before.version + 1,
      error: { code: 'TIMED_OUT', message: expect.any(String) },
    });
    const v = await view(t, gameId);
    expect(v.match.games[0]).toMatchObject({ winner: otherSide(late), reason: 'timeout' });
  });

  it('resign stops the clock: the check at the deadline does nothing', async () => {
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    await as(t, BOB).mutation(api.games.resign, { gameId });
    const v = await view(t, gameId);
    expect(v.turnDeadline).toBeNull();
    await wait(t, LIVE);
    const after = await view(t, gameId);
    expect(after.version).toBe(v.version);
    expect(after.match).toEqual(v.match);
  });
});

describe('Play ranked: two time outs in a row lose the match (#529, ADR-0009)', () => {
  const RANKED_MS = RANKED_TURN_TIME_MINUTES * 60_000;

  /** Moves the clock and runs the checks that are due. */
  async function wait(t: Tester, ms: number) {
    vi.advanceTimersByTime(ms);
    await t.finishInProgressScheduledFunctions();
  }

  async function newGame(
    t: Tester,
    { ranked = true, players = PLAYERS }: { ranked?: boolean; players?: PerPlayer<string> } = {},
  ): Promise<Id<'games'>> {
    const gameId = await t.mutation(internal.games.createGame, {
      callerId: players.white,
      players,
      choice: 'portes',
      targetPoints: 5,
      turnTimeMinutes: RANKED_TURN_TIME_MINUTES,
      ranked,
    });
    await openGame(t, gameId, players);
    return gameId;
  }

  async function viewAs(t: Tester, id: string, gameId: Id<'games'>): Promise<OnlineGameView> {
    const game = await as(t, id).query(api.games.getGame, { gameId });
    if (game === null) throw new Error('no game');
    return game;
  }

  /** White plays in time (rolls, moves or passes) until the server waits for Black. */
  async function untilBlack(t: Tester, gameId: Id<'games'>, players = PLAYERS) {
    for (let i = 0; i < 50; i++) {
      const v = await viewAs(t, players.white, gameId);
      if (v.waitingFor !== 'white') break;
      const white = as(t, players.white);
      if (v.game.phase === 'awaiting-roll') {
        await white.mutation(api.games.rollDice, { gameId, expectedVersion: v.version });
      } else {
        await white.mutation(api.games.makeMove, {
          gameId,
          expectedVersion: v.version,
          moves: pickTurn(v.game, createSeededRng(v.version)),
        });
      }
    }
    expect((await viewAs(t, players.white, gameId)).waitingFor).toBe('black');
  }

  /** Black's turn time runs out. Returns the view after the scheduled check. */
  async function blackTimesOut(t: Tester, gameId: Id<'games'>, players = PLAYERS) {
    await untilBlack(t, gameId, players);
    await wait(t, RANKED_MS);
    return await viewAs(t, players.white, gameId);
  }

  it('a ranked game says so in the view and in the list', async () => {
    const t = setup();
    const ranked = await newGame(t);
    const friend = await newGame(t, { ranked: false });
    expect((await view(t, ranked)).ranked).toBe(true);
    expect((await view(t, friend)).ranked).toBe(false);
    const list = await as(t, BOB).query(api.games.listMyGames, { status: 'active' });
    expect(list.find((row) => row.gameId === ranked)?.ranked).toBe(true);
    expect(list.find((row) => row.gameId === friend)?.ranked).toBe(false);
  });

  it(`a ranked game needs ${RANKED_TURN_TIME_MINUTES} minutes per turn`, async () => {
    const t = setup();
    for (const turnTimeMinutes of [1, 3, null]) {
      await rejectsWith(
        t.mutation(internal.games.createGame, {
          callerId: ALICE,
          players: PLAYERS,
          choice: 'portes',
          targetPoints: 5,
          turnTimeMinutes,
          ranked: true,
        }),
        'BAD_REQUEST',
      );
    }
  });

  it('a game saved before #529 has no ranked field: it is a friend game', async () => {
    const t = setup();
    const gameId = await newGame(t);
    await t.run(async (ctx) => ctx.db.patch(gameId, { ranked: undefined }));
    expect((await t.run(async (ctx) => ctx.db.get(gameId)))?.ranked).toBeUndefined();
    expect((await view(t, gameId)).ranked).toBe(false);
    await blackTimesOut(t, gameId);
    const v = await blackTimesOut(t, gameId);
    expect(v.status).toBe('active');
    expect(v.matchEndReason).toBeNull();
  });

  it('two time outs in a row end the match; the log replays and no clock runs', async () => {
    const t = setup();
    const gameId = await newGame(t);
    const first = await blackTimesOut(t, gameId);
    expect(first.status).toBe('active');
    expect(first.matchEndReason).toBeNull();
    expect(first.match.score).toEqual({ white: 1, black: 0 });
    const second = await blackTimesOut(t, gameId);
    expect(second).toMatchObject({
      status: 'finished',
      waitingFor: null,
      turnDeadline: null,
      matchEndReason: 'timeouts-in-a-row',
    });
    expect(second.match).toMatchObject({
      status: 'finished',
      winner: 'white',
      resignedBy: 'black',
      score: { white: 2, black: 0 },
    });
    // Black sees the same reason.
    expect((await viewAs(t, BOB, gameId)).matchEndReason).toBe('timeouts-in-a-row');
    const doc = await t.run(async (ctx) => ctx.db.get(gameId));
    expect(doc).toMatchObject({ status: 'finished', winner: 'white', turnDeadline: null });
    // The server played both steps, and the log replays.
    const log = await events(t, gameId);
    expect(log.slice(-2)).toEqual([
      { type: 'timeout', player: 'black' },
      { type: 'resignMatch', player: 'black' },
    ]);
    expect(replay(log).match).toEqual(second.match);
    // Nothing is scheduled any more.
    await wait(t, 10 * RANKED_MS);
    expect((await view(t, gameId)).version).toBe(second.version);
  });

  it('a late call that finds the second time out ends the match too', async () => {
    const t = setup();
    const gameId = await newGame(t);
    await blackTimesOut(t, gameId);
    await untilBlack(t, gameId);
    const before = await viewAs(t, BOB, gameId);
    // The clock reaches the deadline before the scheduled check runs.
    vi.setSystemTime(Date.now() + RANKED_MS);
    const late = await as(t, BOB).mutation(api.games.rollDice, {
      gameId,
      expectedVersion: before.version,
    });
    expect(late).toMatchObject({ ok: false, error: { code: 'TIMED_OUT' } });
    const v = await view(t, gameId);
    expect(v.status).toBe('finished');
    expect(v.matchEndReason).toBe('timeouts-in-a-row');
  });

  it('a turn played between two time outs keeps the match going', async () => {
    const t = setup();
    const gameId = await newGame(t);
    await blackTimesOut(t, gameId);
    // Black plays one turn in time: a roll, then the moves (or a pass).
    await untilBlack(t, gameId);
    const bob = as(t, BOB);
    let v = await viewAs(t, BOB, gameId);
    await bob.mutation(api.games.rollDice, { gameId, expectedVersion: v.version });
    v = await viewAs(t, BOB, gameId);
    if (v.waitingFor === 'black' && v.game.phase === 'moving') {
      await bob.mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves: pickTurn(v.game, createSeededRng(v.version)),
      });
    }
    const after = await blackTimesOut(t, gameId);
    expect(after.status).toBe('active');
    expect(after.match.resignedBy).toBeNull();
    expect(after.matchEndReason).toBeNull();
  });

  it("a friend game keeps today's rule: only the games are lost", async () => {
    const t = setup();
    const gameId = await newGame(t, { ranked: false });
    await blackTimesOut(t, gameId);
    const v = await blackTimesOut(t, gameId);
    expect(v.status).toBe('active');
    expect(v.match.score).toEqual({ white: 2, black: 0 });
    expect(v.matchEndReason).toBeNull();
  });

  it('the match lost on time is rated as a full loss', async () => {
    const t = setup();
    const [white = '', black = ''] = await authUsers(t, 2, true);
    const players = { white, black };
    const gameId = await newGame(t, { players });
    await blackTimesOut(t, gameId, players);
    const v = await blackTimesOut(t, gameId, players);
    expect(v.matchEndReason).toBe('timeouts-in-a-row');
    const winner = await as(t, white).query(api.ratings.myRating, {});
    const loser = await as(t, black).query(api.ratings.myRating, {});
    expect(winner.matches).toBe(1);
    expect(loser.matches).toBe(1);
    expect(winner.rating).toBeGreaterThan(NEW_RATING.rating);
    expect(loser.rating).toBeLessThan(NEW_RATING.rating);
  });
});

describe('a player who cannot move with any roll (#728)', () => {
  it('skips White on the real functions, and Black can roll and play again', async () => {
    const { VARIANT_REGISTRY, getVariant } = await import('@tavli/engine');
    const t = setup();
    const gameId = await createGame(t, 'portes', 5);
    await t.run(async (ctx) => {
      const doc = await ctx.db.get(gameId);
      if (doc === null) throw new Error('no game');
      const closed = closedOut(loadFlow(doc.flow), 'white');
      const flow = {
        ...closed,
        game: { ...closed.game, state: { ...closed.game.state, toMove: 'black' as const } },
      };
      await ctx.db.patch(gameId, { flow: storeFlow(flow, null) });
    });
    let skips = 0;
    for (let turn = 0; turn < 20; turn++) {
      let v = await view(t, gameId);
      if (v.waitingFor === 'white') break;
      expect(v.waitingFor).toBe('black');
      const rolled = await as(t, BOB).mutation(api.games.rollDice, {
        gameId,
        expectedVersion: v.version,
      });
      expect(rolled).toEqual({ ok: true, version: v.version + 1 });
      v = await view(t, gameId);
      if (v.game.phase !== 'moving') continue;
      const { state } = v.game;
      const turns = getVariant(VARIANT_REGISTRY, state.variant).legalTurns(state, state.dice!);
      const keep =
        turns.find((x) => x.moves.every((m) => typeof m.from !== 'number' || m.from > 6)) ??
        turns[0]!;
      const moved = await as(t, BOB).mutation(api.games.makeMove, {
        gameId,
        expectedVersion: v.version,
        moves: keep.moves.map(({ from, to, die, capture }) => ({ from, to, die, capture })),
      });
      expect(moved).toEqual({ ok: true, version: v.version + 1 });
      const after = await view(t, gameId);
      const seen = await as(t, BOB).query(api.games.getGame, { gameId });
      expect(seen?.version).toBe(after.version);
      if (after.game.skipped === 'white') skips += 1;
    }
    expect(skips).toBeGreaterThan(0);
  });
});
