/**
 * How a checker's move sounds and feels in the 3D board try-out (owner,
 * 2026-12-01): one checker moved with several dice goes point by point, and
 * each stop taps, so a three-step move sounds "tap, tap, tap".
 *
 * Only the theme's own recordings play (the game's sounds). Every stop and
 * the landing play one take each: `checkerPlace`, `checkerHit` on a blot,
 * `bearOff` into the tray. The player rotates the takes (0.19 s each) and the
 * stops are `STEP_MS` apart, so no take cuts the one before. The stops tick
 * a light haptic; the landing's haptic grows with the steps.
 */
import type { HapticStyle } from '@tavli/contracts';

import { appFeedback, appSound } from '@/features/feedback/feedback';

/** Time between two steps of one checker's move, in ms: it lands, ticks, goes on. */
export const STEP_MS = 230;
/** From the start of a step to its landing (the checker eases there), in ms. */
export const LAND_MS = 170;
/** A dropped checker is at its place already: it lands this soon. */
export const DROP_LAND_MS = 40;

/** How the move ends: on a point, on a blot (a hit), or in the tray. */
export type Landing = 'place' | 'hit' | 'off';

export interface Feel {
  /** Theme sounds and when each starts (ms after the landing). */
  readonly sounds: readonly { readonly name: string; readonly at: number }[];
  readonly haptic: HapticStyle;
}

const soundOf = (landing: Landing) =>
  landing === 'hit' ? 'checkerHit' : landing === 'off' ? 'bearOff' : 'checkerPlace';

/** The landing of a move of `steps` steps (dice) by one checker: one take, a haptic by steps. */
export function landingFeel(steps: number, landing: Landing = 'place'): Feel {
  const haptic: HapticStyle =
    steps >= 3 ? 'heavy' : steps === 2 || landing === 'hit' ? 'medium' : 'light';
  return { sounds: [{ name: soundOf(landing), at: 0 }], haptic };
}

/** A stop on the way of a long move: a tap of its own, and a light tick. */
export function stopFeel(landing: Landing = 'place'): Feel {
  return {
    sounds: [{ name: soundOf(landing), at: 0 }],
    haptic: landing === 'hit' ? 'medium' : 'selection',
  };
}

/**
 * Every sound and haptic of one checker's move of `landings.length` steps,
 * with when it plays (ms after the move starts): a tap at each stop, then
 * the landing. A dropped checker is at its first stop already.
 */
export function moveFeels(
  landings: readonly Landing[],
  dropped: boolean,
): { readonly at: number; readonly feel: Feel }[] {
  const steps = landings.length;
  return landings.map((landing, i) => ({
    at: i * STEP_MS + (dropped && i === 0 ? DROP_LAND_MS : LAND_MS),
    feel: i === steps - 1 ? landingFeel(steps, landing) : stopFeel(landing),
  }));
}

/** Plays a feel: its sounds (if Sound is on) and its haptic (if Haptics is on). */
export function playFeel(feel: Feel): void {
  for (const { name, at } of feel.sounds) {
    if (at === 0) appSound.play(name);
    else setTimeout(() => appSound.play(name), at);
  }
  appFeedback.haptic(feel.haptic);
}
