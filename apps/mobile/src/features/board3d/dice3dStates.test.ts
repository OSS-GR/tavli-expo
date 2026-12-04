import { applyGameAction, legalNextMoves, type GameFlow } from '@tavli/engine';
import * as THREE from 'three';

import { boardDiceBox } from '@/features/board/boardDice';
import { LOST_OPACITY, USED_OPACITY } from '@/features/board/diceMotion';

import { upFace } from './diceMath';
import { BOARD3D_GEO } from './geometry3d';
import { dieOpacity, restDice, viewsByDie } from './restDice';
import { newGame, turnDice } from './useGame3D';

const rolled = (dice: [1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | 5 | 6]): GameFlow => {
  const flow = newGame();
  return applyGameAction(flow, { type: 'roll', player: flow.state.toMove, dice });
};

describe('the 3D dice as the turn goes on', () => {
  it('fade like the 2D row: played, and lost', () => {
    expect(dieOpacity({ value: 3, used: false })).toBe(1);
    expect(dieOpacity({ value: 3, used: true })).toBe(USED_OPACITY);
    expect(dieOpacity({ value: 3, used: false, lost: true })).toBe(LOST_OPACITY);
  });

  it('marks a die played once a move uses it', () => {
    let flow = rolled([6, 1]);
    expect(turnDice(flow)).toEqual([
      { value: 6, used: false },
      { value: 1, used: false },
    ]);
    const six = legalNextMoves(flow)
      .flatMap((s) => s.moves)
      .find((m) => m.die === 6);
    flow = applyGameAction(flow, { type: 'move', player: flow.state.toMove, move: six! });
    expect(turnDice(flow).map((d) => d.used)).toEqual([true, false]);
  });

  it('gives each 3D die the view of its own value (the views list the highest first)', () => {
    let flow = rolled([5, 6]);
    const six = legalNextMoves(flow)
      .flatMap((s) => s.moves)
      .find((m) => m.die === 6);
    flow = applyGameAction(flow, { type: 'move', player: flow.state.toMove, move: six! });
    const views = turnDice(flow);
    expect(views.map((v) => v.value)).toEqual([6, 5]);
    // Die 0 shows the 5, die 1 the 6 that was played.
    expect(viewsByDie([5, 6], views)).toEqual([
      { value: 5, used: false },
      { value: 6, used: true },
    ]);
    expect(viewsByDie([6, 5], views)).toEqual(views);
  });

  it('shows no dice before a roll', () => {
    expect(turnDice(newGame())).toEqual([]);
  });

  it('gives a double four dice', () => {
    expect(turnDice(rolled([3, 3]))).toHaveLength(4);
  });

  it('rests a double as a pair of plain-size dice, then four in a grid', () => {
    const plain = restDice(BOARD3D_GEO, false, false);
    const pair = restDice(BOARD3D_GEO, true, false);
    const grid = restDice(BOARD3D_GEO, true, true);
    expect(plain).toHaveLength(2);
    expect(pair).toHaveLength(2);
    expect(grid).toHaveLength(4);
    expect(pair[0]!.size).toBeCloseTo(plain[0]!.size);
    // The grid sits in the double's box, its dice in two rows of two.
    const box = boardDiceBox(BOARD3D_GEO, 4);
    for (const d of grid) {
      expect(d.x).toBeGreaterThan(box.left);
      expect(d.x).toBeLessThan(box.left + box.width);
    }
    expect(grid[0]!.z).toBeCloseTo(grid[1]!.z);
    expect(grid[2]!.z).toBeGreaterThan(grid[0]!.z);
    expect(grid[2]!.x).toBeCloseTo(grid[0]!.x);
  });
});

describe('the slash of a lost 3D die', () => {
  it('lies on the face that is up', () => {
    const flat = new THREE.Quaternion();
    const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    for (const q of [flat, turned]) {
      const { normal } = upFace(q);
      expect(normal.clone().applyQuaternion(q).y).toBeCloseTo(1);
    }
  });

  it('runs from the bottom-left to the top-right as seen from above', () => {
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.3);
    const tumbled = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)
      .premultiply(yaw);
    for (const q of [new THREE.Quaternion(), yaw, tumbled]) {
      const { normal, along } = upFace(q);
      expect(along.dot(normal)).toBeCloseTo(0);
      const world = along.clone().applyQuaternion(q);
      // Right (x) and up the screen (-z).
      expect(world.x).toBeGreaterThan(0);
      expect(world.z).toBeLessThan(0);
    }
  });
});
