import { describe, expect, it } from 'vitest';

import { applyMoveToBoard, createBoard, takeBackMove } from './board';
import type { BoardState } from './board';
import { currentBoard } from './flow/game-flow';
import { applyMatchAction, createMatchFlow, matchPhase } from './flow/match-flow';
import type { MatchFlow } from './flow/match-flow';
import type { Move } from './move';
import { DEFAULT_PRESET_BY_GAME, getPreset } from './presets';
import { createSeededRng } from './rng';
import type { StandardVariantId } from './state';
import { randomAction } from './testing/random-flow';
import { validateBoard } from './validate';

const outOfRange = expect.objectContaining({ code: 'OUT_OF_RANGE' });

const GAMES: readonly StandardVariantId[] = ['portes', 'plakoto', 'fevga', 'asodio'];

const move = (from: Move['from'], to: Move['to'], die: number, capture: Move['capture'] = 'none') =>
  ({ from, to, die, capture }) as Move;

describe('takeBackMove (#764)', () => {
  it('puts a hit checker back from the bar', () => {
    const before = createBoard(
      { white: { points: { 13: 15 } }, black: { points: { 19: 1, 1: 14 } } },
      'contrary',
    );
    // White's 6 is Black's 19.
    const hit = move(13, 6, 7, 'hit');
    const after = applyMoveToBoard(before, 'white', hit, 'contrary');
    expect(after.bar.black).toBe(1);
    expect(takeBackMove(after, 'white', hit, 'contrary')).toEqual(before);
  });

  it('ends a pin it made, and brings back a pin the last checker left', () => {
    const pinBoard = createBoard(
      { white: { points: { 24: 14, 10: 1 } }, black: { points: { 20: 1, 2: 14 } } },
      'contrary',
    );
    // White's 5 is Black's 20.
    const pin = move(10, 5, 5, 'pin');
    const pinned = applyMoveToBoard(pinBoard, 'white', pin, 'contrary');
    expect(takeBackMove(pinned, 'white', pin, 'contrary')).toEqual(pinBoard);
    // The pinning checker leaves: the pin ends. Taking it back brings it back.
    const leave = move(5, 2, 3);
    const freed = applyMoveToBoard(pinned, 'white', leave, 'contrary');
    expect(freed.points[4]?.pinned).toBeNull();
    expect(takeBackMove(freed, 'white', leave, 'contrary')).toEqual(pinned);
  });

  it('takes back a bear-off and an entry from the bar or from outside', () => {
    const home = createBoard(
      { white: { points: { 3: 15 } }, black: { points: { 24: 15 } } },
      'contrary',
    );
    const bearOff = move(3, 'off', 5);
    expect(
      takeBackMove(
        applyMoveToBoard(home, 'white', bearOff, 'contrary'),
        'white',
        bearOff,
        'contrary',
      ),
    ).toEqual(home);
    const onBar = createBoard(
      { white: { bar: 1, points: { 3: 14 } }, black: { points: { 24: 15 } } },
      'contrary',
    );
    const enter = move('bar', 20, 5);
    expect(
      takeBackMove(applyMoveToBoard(onBar, 'white', enter, 'contrary'), 'white', enter, 'contrary'),
    ).toEqual(onBar);
    const outside = createBoard({ white: { outside: 15 }, black: { outside: 15 } }, 'contrary');
    const fromOutside = move('outside', 22, 3);
    expect(
      takeBackMove(
        applyMoveToBoard(outside, 'white', fromOutside, 'contrary'),
        'white',
        fromOutside,
        'contrary',
      ),
    ).toEqual(outside);
  });

  it('refuses a board that cannot be the board after the move', () => {
    const start = createBoard(
      { white: { points: { 13: 15 } }, black: { points: { 1: 15 } } },
      'contrary',
    );
    // Nothing on White's 6, nothing off, no hit checker on the bar.
    expect(() => takeBackMove(start, 'white', move(13, 6, 7), 'contrary')).toThrow(outOfRange);
    expect(() => takeBackMove(start, 'white', move(3, 'off', 3), 'contrary')).toThrow(outOfRange);
    expect(() => takeBackMove(start, 'white', move(19, 13, 6, 'hit'), 'contrary')).toThrow(
      outOfRange,
    );
    expect(() => takeBackMove(start, 'white', move(19, 13, 6, 'pin'), 'contrary')).toThrow(
      outOfRange,
    );
    expect(() => takeBackMove(start, 'white', move(30 as never, 13, 6), 'contrary')).toThrow(
      outOfRange,
    );
  });

  it('never changes its input', () => {
    const before = createBoard(
      { white: { points: { 13: 15 } }, black: { points: { 19: 1, 1: 14 } } },
      'contrary',
    );
    const hit = move(13, 6, 7, 'hit');
    const after = applyMoveToBoard(before, 'white', hit, 'contrary');
    const copy = JSON.parse(JSON.stringify(after)) as BoardState;
    takeBackMove(after, 'white', hit, 'contrary');
    expect(after).toEqual(copy);
  });

  // Every move of seeded random games, in every game: taking it back gives
  // the board before it, and whole turns go back to the turn's start.
  it.each(GAMES)('takes back every move and every turn of random %s games', (game) => {
    const rules = getPreset(DEFAULT_PRESET_BY_GAME[game]);
    let moves = 0;
    let turns = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const dice = createSeededRng(seed);
      const choices = createSeededRng(seed + 1000);
      let flow: MatchFlow = createMatchFlow({ rules });
      while (matchPhase(flow) === 'playing') {
        const action = randomAction(flow, choices);
        if (action === null) break;
        const before = flow.game;
        flow = applyMatchAction(flow, action, { rng: dice });
        const after = flow.game;
        const direction = after.state.rules.movement.direction;
        if (action.type === 'move') {
          const played = after.played[after.played.length - 1] as Move;
          const back = takeBackMove(currentBoard(after), action.player, played, direction);
          expect(back).toEqual(currentBoard(before));
          moves += 1;
        }
        // A confirm ends the turn: its moves lead from the start of the turn.
        if (action.type === 'confirm' && after.lastTurn !== null) {
          let board = after.state.board;
          for (const m of [...after.lastTurn.moves].reverse()) {
            board = takeBackMove(board, after.lastTurn.player, m, direction);
          }
          expect(board).toEqual(before.state.board);
          expect(() => validateBoard(board)).not.toThrow();
          turns += 1;
        }
      }
    }
    expect(moves).toBeGreaterThan(500);
    expect(turns).toBeGreaterThan(100);
  });
});
