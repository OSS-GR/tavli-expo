/**
 * The 3D board in the game's screen points (ADR-0012 point 2). The game
 * screen fits the board on screen with `fitBoardWithShadow` and places
 * everything from that geometry (`onGeometry`, flights, the pass inlay). The
 * 3D board works in its model's points. The top camera is framed so the
 * model's board lands exactly on the screen geometry's rect, so the two are
 * the same board up to a scale and a shift, and these helpers turn one into
 * the other. Pure: no three.js here.
 *
 * The model is the tall board. On a classic board the model lies turned a
 * quarter (`turned`: the tall board's top edge is the classic board's left
 * edge), and with the home on the left it is mirrored (`mirrored`, as
 * `mirrorLayout` mirrors the screen layout). The view draws the mirror
 * (`Board3DView`), the top camera the turn (`Board3D.setFrame`).
 */
import type { BoardGeometry, ScreenPoint, ScreenRect } from '@/features/board/geometry';
import type { BoardMarks3D } from './board3d';
import type { BoardHighlights } from '@/features/board/marks';
import type { ThrowStart } from '@/features/dice-throw/throwPath';
import type { ThrowSwipe } from '@/features/dice-throw/throwStart';

/** How the tall model sits on the screen's board. */
export interface ModelPose {
  /** A classic board: the model turned a quarter. */
  readonly turned: boolean;
  /** The home on the left: the screen board is mirrored left to right. */
  readonly mirrored: boolean;
}

/** The rect the top camera frames the model on, and how the model sits there. */
export interface TopFrame extends ScreenRect, Partial<ModelPose> {}

/** The tall board, home on the right. */
export const UPRIGHT: ModelPose = { turned: false, mirrored: false };

/** A screen point (on `screen`) in model points (on `model`). */
export function toModel(
  screen: BoardGeometry,
  model: BoardGeometry,
  p: ScreenPoint,
  pose: ModelPose = UPRIGHT,
): ScreenPoint {
  let u = (p.x - screen.x) / screen.width;
  const v = (p.y - screen.y) / screen.height;
  if (pose.mirrored) u = 1 - u;
  const [tx, ty] = pose.turned ? [1 - v, u] : [u, v];
  return { x: model.x + tx * model.width, y: model.y + ty * model.height };
}

/** A model point (on `model`) in screen points (on `screen`). */
export function toScreen(
  screen: BoardGeometry,
  model: BoardGeometry,
  p: ScreenPoint,
  pose: ModelPose = UPRIGHT,
): ScreenPoint {
  const tx = (p.x - model.x) / model.width;
  const ty = (p.y - model.y) / model.height;
  let [u, v] = pose.turned ? [ty, 1 - tx] : [tx, ty];
  if (pose.mirrored) u = 1 - u;
  return { x: screen.x + u * screen.width, y: screen.y + v * screen.height };
}

/** Model points per screen point. */
export function modelScale(
  screen: BoardGeometry,
  model: BoardGeometry,
  pose: ModelPose = UPRIGHT,
): number {
  return model.width / (pose.turned ? screen.height : screen.width);
}

/** A screen vector (length or speed) in model points. */
function vectorToModel(dx: number, dy: number, k: number, pose: ModelPose): [number, number] {
  const du = pose.mirrored ? -dx : dx;
  return pose.turned ? [-dy * k, du * k] : [du * k, dy * k];
}

/** A touch that asked for a throw, from screen points into model points. */
export function swipeToModel(
  screen: BoardGeometry,
  model: BoardGeometry,
  swipe: ThrowSwipe,
  pose: ModelPose = UPRIGHT,
): ThrowSwipe {
  const k = modelScale(screen, model, pose);
  const at =
    swipe.x !== undefined && swipe.y !== undefined
      ? toModel(screen, model, { x: swipe.x, y: swipe.y }, pose)
      : undefined;
  const d =
    swipe.dx !== undefined || swipe.dy !== undefined
      ? vectorToModel(swipe.dx ?? 0, swipe.dy ?? 0, k, pose)
      : null;
  const v =
    swipe.vx !== undefined || swipe.vy !== undefined
      ? vectorToModel(swipe.vx ?? 0, swipe.vy ?? 0, k, pose)
      : null;
  return {
    ...(at ? { x: at.x, y: at.y } : {}),
    ...(d ? { dx: d[0], dy: d[1] } : {}),
    ...(v ? { vx: v[0], vy: v[1] } : {}),
  };
}

/** Which kind of slot a slot key names (`p13`, `bar:player`, `tray:opponent`). */
/**
 * A throw worked out on the screen's board (its throw box, walls and
 * near end), in model points. The turned board needs it: a button or tap
 * throw comes from the screen's bottom or top wall, which is a side wall
 * of the turned model (parity L2).
 */
export function throwStartToModel(
  screen: BoardGeometry,
  model: BoardGeometry,
  start: ThrowStart,
  pose: ModelPose = UPRIGHT,
): ThrowStart {
  const k = modelScale(screen, model, pose);
  const [vx, vy] = vectorToModel(start.velocity.x, start.velocity.y, k, pose);
  return { at: toModel(screen, model, start.at, pose), velocity: { x: vx, y: vy } };
}

export function slotKindOfKey(key: string): 'point' | 'bar' | 'tray' {
  if (key.startsWith('bar')) return 'bar';
  if (key.startsWith('tray')) return 'tray';
  return 'point';
}

/**
 * The game's highlights (screen points) as the 3D board's marks (model
 * points): the selected checker and its targets. The hint gives the same
 * shape. `null` when nothing is lit.
 */
export function marksTo3D(
  screen: BoardGeometry,
  model: BoardGeometry,
  highlights: BoardHighlights | undefined,
  pose: ModelPose = UPRIGHT,
): BoardMarks3D | null {
  if (!highlights) return null;
  return {
    selected: highlights.select?.key ?? null,
    targets: highlights.targets.map((t) => {
      const p = toModel(screen, model, t, pose);
      return { x: p.x, y: p.y, kind: slotKindOfKey(t.key), steps: t.steps ?? 1 };
    }),
    cues: (highlights.cues ?? []).map((c) => toModel(screen, model, c, pose)),
  };
}

/**
 * The top camera's view of the model, so that the model's board lands on
 * `frame` (the screen geometry's board rect) in a view of `view` size. The
 * camera's own axes: `left`..`right` along the screen's x, `bottom`..`top`
 * along its y (up), both from the model's middle. Upright, x is the model's
 * x and up is the model's -y; turned, x is the model's y and up its x.
 */
export function topFrame(
  frame: ScreenRect,
  model: { width: number; height: number },
  view: { width: number; height: number },
  turned = false,
): { left: number; right: number; top: number; bottom: number } {
  const W = model.width;
  const H = model.height;
  // Screen x runs along the model's height when turned.
  const k = (turned ? H : W) / frame.width;
  const across = turned ? H : W;
  const down = turned ? W : H;
  const left = -frame.x * k - across / 2;
  const top = frame.y * k + down / 2;
  return { left, right: left + view.width * k, top, bottom: top - view.height * k };
}
