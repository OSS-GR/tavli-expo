/**
 * The boundary between the screens and whatever draws the board (ADR-0005
 * point 8, ADR-0012 point 2). Both renderers take the same props, so a screen
 * does not change when the renderer does:
 * - `skia`: `InteractiveBoard`, with the dice in `DiceRow` and `BoardThrow`
 *   that the screen mounts itself (the web build, and a failed 3D board);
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

/** The board a new install draws (ADR-0012, phase 8). */
export const DEFAULT_BOARD_RENDERER: BoardRendererId = '3d';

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
  /**
   * Names what the dice do now (a roll, a double's split). The 3D board calls
   * `onStill` with it once its dice stop moving; the Skia board never does.
   */
  readonly motion?: string;
  readonly onStill?: (motion: string | undefined) => void;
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
  /**
   * The game-start intro, while set (`board3d/intro3d.ts`): the box drops on
   * the kafeneio table, opens, and the view rises to the board. `onDone(true)`
   * when it ends; `onDone(false)` at once when this board cannot play it (the
   * Skia board, or a 3D board turned for the classic layout).
   */
  intro?: BoardIntro | null;
  /**
   * How far the 3D board's GL view reaches past its space on each side (pt):
   * the game screen passes the distance to the window's edges, so the table
   * and the intro fill the screen under its rows and buttons. The board
   * itself stays on the space. The Skia board ignores it.
   */
  bleed?: BoardBleed | null;
}

export interface BoardBleed {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
}

export interface BoardIntro {
  /** The board starts playing it: its pictures are in and the first frame comes. */
  readonly onStart?: () => void;
  readonly onDone: (played: boolean) => void;
  /** Hold it on its frame (the game menu is open); it goes on when this turns off. */
  readonly held?: boolean;
}

/**
 * The renderer that draws (ADR-0012, phase 8): the 3D board. A dev build
 * may pick Skia (`/dev/board3d` → Board in games) to compare; a store build
 * has no switch (owner, 2026-12-02), and a 3D board that fails still draws
 * as Skia (parity R4).
 */
export function boardRendererInUse(choice: BoardRendererId, devBuild: boolean): BoardRendererId {
  return devBuild ? choice : '3d';
}
