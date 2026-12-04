import { applyGameAction, currentBoard, legalNextMoves } from '@tavli/engine';

import { flowPaths } from '@/features/board/combined';
import { layoutBoard } from '@/features/board/boardModel';
import { buildSources, withTakeBack } from '@/features/board/interaction';

import { BOARD3D_GEO } from './geometry3d';
import { getTheme } from '@tavli/themes';
import * as THREE from 'three';

import { targetMark } from './marks3d';
import { DROP_LAND_MS, LAND_MS, landingFeel, moveFeels, STEP_MS, stopFeel } from './moveFeel';
import { arcHop, arcPeak, ARC_MAX, ARC_MIN, topKeyOf, towerPlaces } from './stacks3d';
import { newGame, PLAY_VIEW } from './useGame3D';

describe('the sound of a move in the 3D try-out', () => {
  const names = (feel: { sounds: readonly { name: string }[] }) => feel.sounds.map((s) => s.name);

  it('taps at every stop: three steps sound tap, tap, tap', () => {
    const feels = moveFeels(['place', 'place', 'place'], false);
    expect(feels.map((f) => names(f.feel))).toEqual([
      ['checkerPlace'],
      ['checkerPlace'],
      ['checkerPlace'],
    ]);
    expect(feels.map((f) => f.at)).toEqual([LAND_MS, STEP_MS + LAND_MS, 2 * STEP_MS + LAND_MS]);
  });

  it('spaces the taps wider than one take, so none cuts the one before', () => {
    // The theme's checkerPlace takes are 0.19 s; the player rotates three.
    expect(STEP_MS).toBeGreaterThan(190);
  });

  it('lands a dropped checker at once', () => {
    expect(moveFeels(['place'], true)[0]?.at).toBe(DROP_LAND_MS);
  });

  it('lands harder with more steps', () => {
    expect(landingFeel(1).haptic).toBe('light');
    expect(landingFeel(2).haptic).toBe('medium');
    expect(landingFeel(4).haptic).toBe('heavy');
    expect(stopFeel().haptic).toBe('selection');
  });

  it('plays the hit and bear-off sounds where they happen', () => {
    expect(names(landingFeel(1, 'hit'))).toEqual(['checkerHit']);
    expect(names(stopFeel('hit'))).toEqual(['checkerHit']);
    expect(names(landingFeel(2, 'off'))).toEqual(['bearOff']);
    expect(landingFeel(1, 'hit').haptic).toBe('medium');
  });
});

describe('the 3D target marks', () => {
  const style = getTheme('carved-walnut').highlights;
  const discs = (g: THREE.Group) =>
    g.children.filter((m) => m instanceof THREE.Mesh && m.geometry instanceof THREE.CircleGeometry)
      .length;

  it('fill a single-die target, and give a combined one a dot per die', () => {
    // A single target: the faint fill. A combined one: no fill, four dots with an outline each.
    expect(discs(targetMark(style, 20, 1))).toBe(1);
    expect(discs(targetMark(style, 20, 4))).toBe(8);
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

  it('lets the checker moved last go back where it came from', () => {
    const rolled = applyGameAction(newGame(), { type: 'roll', player: 'white', dice: [6, 5] });
    const move = buildSources(
      BOARD3D_GEO,
      currentBoard(rolled),
      PLAY_VIEW,
      'white',
      legalNextMoves(rolled),
    )[0]?.targets[0]?.move;
    if (!move) throw new Error('no move');
    const moved = applyGameAction(rolled, { type: 'move', player: 'white', move });
    const forward = buildSources(
      BOARD3D_GEO,
      currentBoard(moved),
      PLAY_VIEW,
      'white',
      legalNextMoves(moved),
      flowPaths(moved),
    );
    const sources = withTakeBack(BOARD3D_GEO, currentBoard(moved), PLAY_VIEW, 'white', forward, [
      move,
    ]);
    expect(sources.some((s) => s.targets.some((t) => t.undo))).toBe(true);
  });
});

describe('stacks and flights on the 3D board', () => {
  it('stands the checkers past the fifth on the fifth, so all show', () => {
    let flow = applyGameAction(newGame(), { type: 'roll', player: 'white', dice: [2, 3] });
    // From the point with 3 onto the point with 5: six there now.
    const sources = buildSources(
      BOARD3D_GEO,
      currentBoard(flow),
      PLAY_VIEW,
      'white',
      legalNextMoves(flow),
      flowPaths(flow),
    );
    const onto = sources
      .flatMap((s) => s.targets)
      .find((t) => t.moves.length === 1 && t.moves[0]?.to === 6);
    flow = applyGameAction(flow, { type: 'move', player: 'white', move: onto!.moves[0]! });
    const picture = layoutBoard(BOARD3D_GEO, currentBoard(flow), PLAY_VIEW);
    const towers = towerPlaces(picture);
    expect(picture.checkers.filter((c) => c.owner === 'white').length + towers.size).toBe(15);
    const [key, place] = [...towers][0]!;
    const fifth = picture.checkers.find((c) => c.key === key.replace(/:5$/, ':4'));
    expect(place).toEqual({ x: fifth?.x, y: fifth?.y, owner: 'white', layer: 1 });
    // A touch on the fifth picks the one on top.
    expect(topKeyOf(fifth!.key, [...picture.checkers.map((c) => c.key), key])).toBe(key);
    expect(topKeyOf('p8:2', ['p8:0', 'p8:1', 'p8:2'])).toBe('p8:2');
  });

  it('flies a long move higher, and over the frame when it changes halves', () => {
    expect(arcPeak(10)).toBe(ARC_MIN);
    expect(arcPeak(1000)).toBe(ARC_MAX);
    expect(arcPeak(100, 35)).toBe(35);
  });

  it('starts and ends a flight on the wood and holds its height over the middle', () => {
    expect(arcHop(40, 200, 200)).toBe(0);
    expect(arcHop(40, 200, 0)).toBe(0);
    expect(arcHop(40, 200, 100)).toBe(40);
    // Already high a little way out, so a frame near either end is cleared.
    expect(arcHop(40, 200, 180)).toBeCloseTo(40);
    expect(arcHop(40, 0, 0)).toBe(0);
  });
});
