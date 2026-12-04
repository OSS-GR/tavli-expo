/**
 * The game-start intro on the 3D board: you sit at a kafeneio table, the
 * closed box drops in front of you, the lid swings open away from you, and
 * the view rises over the board to the game's own top view. Then the
 * checkers come in. It follows the Blender prototype
 * (`packages/themes/tools/carved-walnut/intro_scene.py`,
 * `docs/design/board-opening/scene-plan.md`), live in the engine.
 *
 * Pure: the timeline (`introFrame`) and the camera path (`introCamera`).
 * The engine (`board3d.ts`) applies them. Units are model points; the axes
 * are the engine's: x right, y up from the table, z toward the player.
 */

/** The prototype's frames at 30 fps, in ms. */
const F = (frame: number) => (frame * 1000) / 30;

export const INTRO_TIMES = {
  /** The empty table shows for a beat, then the box comes in. */
  drop: F(4),
  /** The box hits the table. */
  land: F(16),
  /** The lid swings open. */
  openFrom: F(33),
  openTo: F(65),
  /** The view rises over the lid as it opens, to straight above the board. */
  riseFrom: F(42),
  riseTo: F(92),
  /**
   * The tray strip slides in from the chair and joins the board, once the
   * lid is open: closed, the box is two halves of the same length.
   */
  slideFrom: F(60),
  slideTo: F(78),
  /** The checkers come in. */
  fadeFrom: F(97),
  fadeTo: F(107),
  /** The intro is over: the game's top view. */
  end: F(113),
} as const;

/**
 * Dev only: when `at` is a number, the intro stands still at that ms (and
 * does not end), to look at its frames one by one. In a dev build it is
 * `globalThis.__board3dIntro`: set `__board3dIntro.at = 1500` in the console.
 */
export const introDebug: { at: number | null } = { at: null };
if (__DEV__) (globalThis as { __board3dIntro?: typeof introDebug }).__board3dIntro = introDebug;

/** How high the box starts (pt): not too high, or it comes close to the eye. */
const DROP_HEIGHT = 210;
/** It comes in a little from the far side. */
const DROP_BACK = 60;
/** How far toward the chair the tray strip starts (pt), as in the prototype. */
export const TRAY_SLIDE = 380;

export interface IntroPose {
  /** The box: lifted, moved toward the far side, turned (rad). */
  readonly box: {
    readonly lift: number;
    readonly back: number;
    readonly rotX: number;
    readonly rotY: number;
    readonly rotZ: number;
  };
  /** The lid's turn about the hinge (rad): π is closed, 0 is open flat. */
  readonly lid: number;
  /** How far toward the chair the tray strip still is (pt): 0 once it joined the board. */
  readonly trays: number;
  /** 0 seated, 1 straight above the board. */
  readonly rise: number;
  /** The slow lean in while seated, 0 to 1. */
  readonly lean: number;
  /** The checkers' opacity. */
  readonly checkers: number;
  /** The kafeneio's opacity: it fades out once the view is over the board. */
  readonly scenery: number;
  readonly done: boolean;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Smooth in and out. */
export function ease(t: number): number {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

/** The intro at `ms` from its start. */
export function introFrame(ms: number): IntroPose {
  const T = INTRO_TIMES;
  // The drop: in from above, a little turned, then a small bounce and a rock
  // that dies out.
  let lift: number;
  let back: number;
  let tilt: number;
  let yaw: number;
  if (ms <= T.land) {
    const t = clamp01((ms - T.drop) / (T.land - T.drop));
    lift = ms < T.drop ? 4000 : DROP_HEIGHT * (1 - t * t);
    back = DROP_BACK * (1 - t) ** 1.5;
    tilt = ((9 * Math.PI) / 180) * (1 - t);
    yaw = ((-5 * Math.PI) / 180) * (1 - t);
  } else {
    const u = (ms - T.land) / 1000;
    lift = 7 * Math.abs(Math.sin(u * 14)) * Math.exp(-u * 9);
    back = 0;
    tilt = ((1.6 * Math.PI) / 180) * Math.sin(u * 22) * Math.exp(-u * 7);
    yaw = 0;
  }
  // The lid: slow off the box, faster over the top, a small bounce when it
  // lands flat (the back swing would go into the table: it bounces up).
  const o = (ms - T.openFrom) / (T.openTo - T.openFrom);
  const open =
    ease(o) ** 1.4 + (o > 1 && o < 1.25 ? 0.03 * Math.sin((Math.PI * (o - 1)) / 0.25) : 0);
  const lid = open <= 1 ? Math.PI * (1 - open) : Math.PI * (open - 1);
  // The trays: in from the chair, a quick stop as they join the board.
  const trays = TRAY_SLIDE * (1 - clamp01((ms - T.slideFrom) / (T.slideTo - T.slideFrom))) ** 3;
  const rise = ease((ms - T.riseFrom) / (T.riseTo - T.riseFrom));
  const lean = ease(ms / T.riseFrom);
  const checkers = clamp01((ms - T.fadeFrom) / (T.fadeTo - T.fadeFrom));
  const scenery = 1 - clamp01((ms - T.riseTo) / (T.fadeFrom - T.riseTo));
  return {
    box: { lift, back, rotX: -tilt, rotY: yaw, rotZ: -tilt * 0.4 },
    lid,
    trays,
    rise,
    lean,
    checkers,
    scenery,
    done: ms >= T.end,
  };
}

export type Vec3 = readonly [number, number, number];

/** A perspective camera: where it is, where it looks, its up and its vertical field (deg). */
export interface IntroCamera {
  readonly eye: Vec3;
  readonly look: Vec3;
  readonly up: Vec3;
  readonly fov: number;
}

/**
 * Where the view ends: a perspective camera straight above `look` (on the
 * board's top) at `distance`, with the field that shows `halfHeight` pt
 * above and below `look` on the board's top. Far away with a narrow field,
 * it draws the board as the game's flat top view does, so the engine can
 * hand over to that view with no jump.
 */
export function topCamera(look: Vec3, halfHeight: number, distance: number): IntroCamera {
  return {
    eye: [look[0], look[1] + distance, look[2]],
    look,
    up: [0, 0, -1],
    fov: (2 * Math.atan(halfHeight / distance) * 180) / Math.PI,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The camera at `rise` (0 seated, 1 above), after a `lean` toward the box
 * while seated. The path keeps what it looks at framed: the look point and
 * the view's direction move from `seat` to `end`, while the distance grows
 * from the seat's to the end's and the field narrows to keep the framing (a
 * dolly zoom). At `rise` 1 it is `end` exactly.
 */
export function introCamera(
  seat: IntroCamera,
  end: IntroCamera,
  rise: number,
  lean: number,
): IntroCamera {
  const leaned: IntroCamera = {
    ...seat,
    // A small lean in: 8% of the way to the box.
    eye: lerp3(seat.eye, seat.look, 0.08 * lean),
  };
  const look = lerp3(leaned.look, end.look, rise);
  const fromSeat = sub(leaned.eye, leaned.look);
  const fromEnd = sub(end.eye, end.look);
  const dir = norm(lerp3(norm(fromSeat), norm(fromEnd), rise));
  // The distance grows on a log scale (a slow start, then far away), and the
  // half height framed at the look point moves straight from seat to end.
  const d0 = len(fromSeat);
  const d1 = len(fromEnd);
  const distance = Math.exp(lerp(Math.log(d0), Math.log(d1), rise * rise));
  const half = (fov: number, d: number) => Math.tan((fov * Math.PI) / 360) * d;
  const framed = lerp(half(seat.fov, d0), half(end.fov, d1), rise);
  const fov = rise >= 1 ? end.fov : (2 * Math.atan(framed / distance) * 180) / Math.PI;
  const eye: Vec3 =
    rise >= 1
      ? end.eye
      : [look[0] + dir[0] * distance, look[1] + dir[1] * distance, look[2] + dir[2] * distance];
  return {
    eye,
    look: rise >= 1 ? end.look : look,
    up: rise >= 1 ? end.up : norm(lerp3(seat.up, end.up, rise)),
    fov,
  };
}
