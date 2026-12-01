/**
 * How a checker's landing sounds and feels in the 3D board try-out (owner,
 * 2026-12-01): a one-step move lands with the theme's normal tap; one checker
 * moved two steps lands firmer, three or four steps (a double played with one
 * checker) land heavy. On the way, it taps once on each point it stops on.
 *
 * The sounds are Carved Walnut's own takes, made louder, deeper or softer
 * (`packages/themes/tools/carved-walnut/make_move_sounds.sh`).
 */
import type { HapticStyle } from '@tavli/contracts';
import type { ThemeManifest } from '@tavli/themes';

import { appFeedback, appSound, soundBank } from '@/features/feedback/feedback';

/** The extra sounds, by name. */
const MOVE_SOUNDS: Readonly<Record<string, readonly number[]>> = {
  board3dTap: [require('../../../assets/board3d/sounds/checker-tap.m4a')],
  board3dFirm: [require('../../../assets/board3d/sounds/checker-firm.m4a')],
  board3dHeavy: [require('../../../assets/board3d/sounds/checker-heavy.m4a')],
};

/** Time between two steps of one checker's move, in ms: it lands, taps, goes on. */
export const STEP_MS = 230;
/** From the start of a step to its landing (the checker eases there), in ms. */
export const LAND_MS = 170;

export interface Feel {
  readonly sound: string;
  readonly haptic: HapticStyle;
}

/** The landing of a move of `steps` steps (dice) by one checker. */
export function landingFeel(steps: number): Feel {
  if (steps >= 3) return { sound: 'board3dHeavy', haptic: 'heavy' };
  if (steps === 2) return { sound: 'board3dFirm', haptic: 'medium' };
  return { sound: 'checkerPlace', haptic: 'light' };
}

/** A stop on the way (a point between two steps of one move). */
export const PASS_FEEL: Feel = { sound: 'board3dTap', haptic: 'selection' };

/** A hit: the checker knocks the blot off. */
export const HIT_FEEL: Feel = { sound: 'checkerHit', haptic: 'medium' };

/**
 * Loads the theme's sounds and these. The player keeps only what the last
 * `load` named, so both go in one bank.
 */
export function loadMoveSounds(theme: ThemeManifest): void {
  appSound.load({ ...soundBank(theme), ...MOVE_SOUNDS });
}

/** Plays a feel: its sound (if Sound is on) and its haptic (if Haptics is on). */
export function playFeel(feel: Feel): void {
  appSound.play(feel.sound);
  appFeedback.haptic(feel.haptic);
}
