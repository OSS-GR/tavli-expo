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

import { quatAxisAngle, quatMul, type Quat } from '@/features/dice-throw/dieOrientation';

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

/**
 * How long a die lies still where it landed, flat, before it glides to its
 * dice slot (owner, 2026-12-01: the roll should be seen at rest first).
 */
export const REST_HOLD_MS = 450;

/**
 * How far below its centre a turned die reaches (pt): a cube of edge `size`
 * with rounded corners of radius `corner`. Its centre sits this high above
 * the board, so no corner or edge goes into the wood while it tumbles.
 */
export function lowestReach(turn: THREE.Quaternion, size: number, corner: number): number {
  // The world's up in the die's own axes.
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(turn.clone().invert());
  const flat = Math.max(0, size / 2 - corner);
  return flat * (Math.abs(up.x) + Math.abs(up.y) + Math.abs(up.z)) + corner;
}

/**
 * A die's turn in the glide to its slot: it stays flat on the face it landed
 * on and only turns about the vertical, by `yaw` (the plan's in-plane turn).
 */
export function glideTurn(landed: Quat, yaw: number): Quat {
  return quatMul(quatAxisAngle([0, 0, 1], yaw), landed);
}
