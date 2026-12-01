/**
 * The pure parts of the 3D dice. The throw itself is the game's
 * (`features/dice-throw`, docs/design/dice-throw-spike.md): `planThrow` for
 * the path, the walls, the bounces and the hop over the bar, `spinPlan` for
 * the tumble that lands on the rolled value at the theme's tilt, and
 * `settlePlan` for the glide into the dice slots. This file only carries a
 * plan's pose into the 3D scene. No geometry here, so tests can load it.
 *
 * The plan's world: x right, y down the screen, z into the board (up is -z).
 * The scene's: x right, y up, z toward the player (the screen's y). So a
 * plan point (x, y, z) is the scene's (x, -z, y): a quarter turn about x.
 */
import * as THREE from 'three';

import type { Quat } from '@/features/dice-throw/dieOrientation';

/** A quarter turn about x: the plan's world into the scene's. */
export const PLAN_TO_SCENE = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  Math.PI / 2,
);

/** A plan vector (x right, y down, z into the board) in the scene. */
export function planVector(v: readonly [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(v[0], -v[2], v[1]);
}

/** A die's turn in the plan (`[w, x, y, z]`), as the scene's turn of a die built in plan axes. */
export function sceneTurn(q: Quat): THREE.Quaternion {
  return PLAN_TO_SCENE.clone().multiply(new THREE.Quaternion(q[1], q[2], q[3], q[0]));
}

/**
 * How high a die flies, in die sizes per unit of the plan's "in the air"
 * scale. The 2D throw draws a flying die up to 16% bigger, and up to 30%
 * bigger at the top of a hop over the bar; in 3D that is real height.
 */
export const LIFT_PER_SCALE = 5;

/** The height (pt above where it rests) of a die drawn at `scale` in the 2D throw. */
export function flightHeight(scale: number, dieSize: number): number {
  return Math.max(0, scale - 1) * LIFT_PER_SCALE * dieSize;
}
