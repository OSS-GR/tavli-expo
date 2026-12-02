/**
 * How a checker's landing sounds and feels in the 3D board try-out (owner,
 * 2026-12-01): one checker moved with more dice lands harder.
 *
 * Only the theme's own recordings play (the game's sounds): a one-step move
 * is one `checkerPlace` take; two steps lay two takes a moment apart, three
 * or four steps (a double with one checker) three, with a stronger haptic.
 * The player rotates the takes, so a layer never cuts the one before it. A
 * hit lands with `checkerHit`, a bear-off with `bearOff`. Stops on the way
 * of a long move only tick (a haptic), so nothing cuts the landing short.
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

/** When the layered takes of a landing start: one per die, at most three. */
const LAYERS = [0, 22, 46] as const;

/** The landing of a move of `steps` steps (dice) by one checker. */
export function landingFeel(steps: number, landing: Landing = 'place'): Feel {
  const n = Math.min(LAYERS.length, Math.max(1, steps));
  const first = landing === 'hit' ? 'checkerHit' : landing === 'off' ? 'bearOff' : 'checkerPlace';
  const sounds = LAYERS.slice(0, n).map((at, i) => ({
    name: i === 0 ? first : 'checkerPlace',
    at,
  }));
  const haptic: HapticStyle = n >= 3 ? 'heavy' : n === 2 || landing === 'hit' ? 'medium' : 'light';
  return { sounds, haptic };
}

/** A stop on the way of a long move: a tick, no sound. */
export const STOP_FEEL: Feel = { sounds: [], haptic: 'selection' };

/** Plays a feel: its sounds (if Sound is on) and its haptic (if Haptics is on). */
export function playFeel(feel: Feel): void {
  for (const { name, at } of feel.sounds) {
    if (at === 0) appSound.play(name);
    else setTimeout(() => appSound.play(name), at);
  }
  appFeedback.haptic(feel.haptic);
}
