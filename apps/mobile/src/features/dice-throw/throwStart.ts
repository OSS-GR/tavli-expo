/**
 * Where a throw starts, from the touch that asked for it. Shared by the Skia
 * throw (`BoardThrow`) and the 3D board, so both throw the same way. Pure:
 * no drawing here.
 */
import {
  buttonThrow,
  swipeToThrow,
  tapThrow,
  type Box,
  type ThrowBar,
  type ThrowStart,
  type ThrowTuning,
} from './throwPath';

/**
 * The touch that caused the roll, in the board's points. A swipe carries
 * where the finger went down (`x`, `y`), its translation (`dx`, `dy`) and
 * finger speed (`vx`, `vy`); a tap carries only its position. The opening
 * card sends neither: it never throws.
 */
export interface ThrowSwipe {
  readonly x?: number;
  readonly y?: number;
  readonly dx?: number;
  readonly dy?: number;
  readonly vx?: number;
  readonly vy?: number;
}

/** Button throws alternate their slight sideways angle. */
let buttonTurns = 0;

/**
 * The throw a touch asks for: a swipe comes in from the wall closest to
 * where the finger went down, a tap from the roller's wall under the tap
 * (`nearEnd`), and the button (also the bot) from the middle, a bit to the side.
 */
export function throwStart(
  swipe: ThrowSwipe | null,
  box: Box,
  dieSize: number,
  bar: ThrowBar | undefined,
  nearEnd: 'top' | 'bottom',
  wall: 'top' | 'bottom',
  tuning: ThrowTuning,
): ThrowStart {
  if (swipe === null) return buttonThrow(box, buttonTurns++, tuning, wall);
  if (swipe.dx !== undefined && swipe.dy !== undefined) {
    return swipeToThrow(
      swipe.x === undefined || swipe.y === undefined ? undefined : { x: swipe.x, y: swipe.y },
      { x: swipe.dx, y: swipe.dy },
      swipe.vx === undefined || swipe.vy === undefined ? undefined : { x: swipe.vx, y: swipe.vy },
      box,
      dieSize,
      bar,
      tuning,
    );
  }
  if (swipe.x !== undefined && swipe.y !== undefined) {
    return tapThrow({ x: swipe.x, y: swipe.y }, box, dieSize, tuning, nearEnd);
  }
  return buttonThrow(box, buttonTurns++, tuning);
}
