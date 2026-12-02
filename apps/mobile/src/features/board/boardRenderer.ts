/**
 * The boundary between the screens and whatever draws the board (ADR-0005
 * point 8, ADR-0012 point 2). Both renderers take the same props, so a screen
 * does not change when the renderer does:
 * - `skia`: `InteractiveBoard`, with the dice in `DiceRow` and `BoardThrow`
 *   that the screen mounts itself today;
 * - `3d`: the three.js board (`features/board3d`), with the dice in its scene.
 *
 * The dice props are part of the boundary (`BoardDiceProps`), so the game
 * screen hands the dice to the board once, for both renderers (parity list,
 * "The boundary"). Types only, plus the pick: this file draws nothing and
 * loads neither renderer.
 */
import type { ThrowSwipe } from '@/features/dice-throw/BoardThrow';
import type { DieView } from '@/features/game/gameStore';

import type { InteractiveBoardProps } from './InteractiveBoard';

/** The renderers. */
export type BoardRendererId = 'skia' | '3d';

export const BOARD_RENDERERS: readonly BoardRendererId[] = ['skia', '3d'];

/** A throw in flight: what `BoardThrow` takes from the screen today. */
export interface BoardThrowRequest {
  /** A new key starts a new throw. */
  readonly key: string;
  readonly values: readonly [number, number];
  readonly swipe: ThrowSwipe | null;
  /** The side of the board nearer to the thrower. */
  readonly nearEnd: 'top' | 'bottom';
  readonly wall?: 'top' | 'bottom';
  /** The throw ended and the dice lie still. */
  readonly onDone: () => void;
}

/** The dice on the board: what `DiceRow` takes from the screen today. */
export interface BoardDiceProps {
  readonly dice: readonly DieView[];
  /** A new key is a new roll. */
  readonly rollKey: string | null;
  /** The dice lie where the throw left them (no roll-in). */
  readonly rest?: boolean;
  /** A double shows four dice. */
  readonly split?: boolean;
  readonly onLanded?: () => void;
  /** Why a die cannot be played, read by screen readers. */
  readonly lostReason?: string;
  /** The throw in flight, or `null`. */
  readonly throwing: BoardThrowRequest | null;
}

/** The props every renderer takes. */
export interface BoardRendererProps extends InteractiveBoardProps {
  /** The dice; without them the board shows none (the tutorial's fixed dice row stays outside). */
  dice?: BoardDiceProps;
  /**
   * `false` while the screen is not on top (a game under the tutorial, a
   * paused game): the 3D board gives back its GL context (parity R3). The
   * Skia board ignores it.
   */
  active?: boolean;
  /**
   * The 3D board failed and now draws as the Skia board (parity R4): the
   * screen shows the Skia dice too. The Skia board never calls it.
   */
  onRendererFailed?: () => void;
}

/**
 * The renderer that draws: the setting in a dev build, Skia everywhere else
 * until the switch (owner, 2026-12-02: no hidden setting in store builds).
 */
export function boardRendererInUse(choice: BoardRendererId, devBuild: boolean): BoardRendererId {
  return devBuild ? choice : 'skia';
}
