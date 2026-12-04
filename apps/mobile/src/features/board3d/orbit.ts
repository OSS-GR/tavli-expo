/**
 * The free view of the 3D board: a camera on a sphere round the board's
 * middle. Two fingers turn and tilt it, a pinch brings it nearer. Pure.
 *
 * Scene axes: x right, y up, z toward the player. `yaw` 0 puts the camera
 * on the player's side; `pitch` is its height angle (π/2 straight down).
 */

export interface Orbit {
  /** Round the board, radians; 0 is the player's side. */
  readonly yaw: number;
  /** Above the table, radians: low over the table up to straight down. */
  readonly pitch: number;
  /** From the board's middle, in board points. */
  readonly distance: number;
}

export const MIN_PITCH = 0.12;
/** Just short of straight down, so "up" on screen stays the far side. */
export const MAX_PITCH = 1.55;
export const MIN_DISTANCE = 300;
export const MAX_DISTANCE = 2600;

/** How far a two-finger drag turns and tilts the view, radians per point. */
const TURN_PER_PT = 0.008;
const TILT_PER_PT = 0.006;

export function clampOrbit(o: Orbit): Orbit {
  return {
    yaw: o.yaw,
    pitch: Math.min(MAX_PITCH, Math.max(MIN_PITCH, o.pitch)),
    distance: Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, o.distance)),
  };
}

/** The camera's place for `o`, round `center` (x, y, z). */
export function orbitEye(
  center: readonly [number, number, number],
  o: Orbit,
): [number, number, number] {
  const flat = Math.cos(o.pitch) * o.distance;
  return [
    center[0] + Math.sin(o.yaw) * flat,
    center[1] + Math.sin(o.pitch) * o.distance,
    center[2] + Math.cos(o.yaw) * flat,
  ];
}

/** The orbit that puts the camera at `eye`, round `center`. */
export function orbitFrom(
  center: readonly [number, number, number],
  eye: readonly [number, number, number],
): Orbit {
  const dx = eye[0] - center[0];
  const dy = eye[1] - center[1];
  const dz = eye[2] - center[2];
  const distance = Math.hypot(dx, dy, dz);
  return clampOrbit({
    yaw: Math.atan2(dx, dz),
    pitch: Math.asin(Math.min(1, Math.max(-1, dy / (distance || 1)))),
    distance,
  });
}

/**
 * A two-finger drag of (`dx`, `dy`) screen points: sideways turns the board
 * round, up and down tilts it (drag down to look from lower down).
 */
export function dragOrbit(o: Orbit, dx: number, dy: number): Orbit {
  return clampOrbit({
    yaw: o.yaw - dx * TURN_PER_PT,
    pitch: o.pitch - dy * TILT_PER_PT,
    distance: o.distance,
  });
}

/** A pinch by `scale` (bigger than 1 spreads the fingers): nearer. */
export function pinchOrbit(o: Orbit, scale: number): Orbit {
  return clampOrbit({ ...o, distance: o.distance / (scale > 0 ? scale : 1) });
}
