/**
 * The 3D board in the game's screen points (ADR-0012 point 2). The game
 * screen fits the board on screen with `fitBoardWithShadow` and places
 * everything from that geometry (`onGeometry`, flights, the pass inlay). The
 * 3D board works in its model's points. The top camera is framed so the
 * model's board lands exactly on the screen geometry's rect, so the two are
 * the same board up to a scale and a shift, and these helpers turn one into
 * the other. Pure: no three.js here.
 */
import type { BoardGeometry, ScreenPoint, ScreenRect } from '@/features/board/geometry';
import type { BoardMarks3D } from './board3d';
import type { BoardHighlights } from '@/features/board/marks';
import type { ThrowSwipe } from '@/features/dice-throw/throwStart';

/** A screen point (on `screen`) in model points (on `model`). */
export function toModel(screen: BoardGeometry, model: BoardGeometry, p: ScreenPoint): ScreenPoint {
  return {
    x: model.x + ((p.x - screen.x) / screen.width) * model.width,
    y: model.y + ((p.y - screen.y) / screen.height) * model.height,
  };
}

/** A model point (on `model`) in screen points (on `screen`). */
export function toScreen(screen: BoardGeometry, model: BoardGeometry, p: ScreenPoint): ScreenPoint {
  return {
    x: screen.x + ((p.x - model.x) / model.width) * screen.width,
    y: screen.y + ((p.y - model.y) / model.height) * screen.height,
  };
}

/** Model points per screen point. */
export function modelScale(screen: BoardGeometry, model: BoardGeometry): number {
  return model.width / screen.width;
}

/** A touch that asked for a throw, from screen points into model points. */
export function swipeToModel(
  screen: BoardGeometry,
  model: BoardGeometry,
  swipe: ThrowSwipe,
): ThrowSwipe {
  const k = modelScale(screen, model);
  const at =
    swipe.x !== undefined && swipe.y !== undefined
      ? toModel(screen, model, { x: swipe.x, y: swipe.y })
      : undefined;
  return {
    ...(at ? { x: at.x, y: at.y } : {}),
    ...(swipe.dx !== undefined ? { dx: swipe.dx * k } : {}),
    ...(swipe.dy !== undefined ? { dy: swipe.dy * k } : {}),
    ...(swipe.vx !== undefined ? { vx: swipe.vx * k } : {}),
    ...(swipe.vy !== undefined ? { vy: swipe.vy * k } : {}),
  };
}

/** Which kind of slot a slot key names (`p13`, `bar:player`, `tray:opponent`). */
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
): BoardMarks3D | null {
  if (!highlights) return null;
  return {
    selected: highlights.select?.key ?? null,
    targets: highlights.targets.map((t) => {
      const p = toModel(screen, model, t);
      return { x: p.x, y: p.y, kind: slotKindOfKey(t.key), steps: t.steps ?? 1 };
    }),
  };
}

/**
 * The top camera's view of the model, so that the model's board lands on
 * `frame` (the screen geometry's board rect) in a view of `view` size: the
 * model points at the view's edges.
 */
export function topFrame(
  frame: ScreenRect,
  model: { width: number; height: number },
  view: { width: number; height: number },
): { left: number; right: number; top: number; bottom: number } {
  const k = model.width / frame.width;
  const left = -frame.x * k;
  const top = -frame.y * k;
  return { left, right: left + view.width * k, top, bottom: top + view.height * k };
}
