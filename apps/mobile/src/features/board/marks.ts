/**
 * The rings the board draws (targets, the selected checker, cues, pins,
 * frozen checkers), for every renderer (ADR-0012). Nothing here draws.
 */

/** A ring on the board, in points. `r` is the checker radius at that place. */
export interface Mark {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /**
   * A target one checker reaches with this many dice (#180, two or more).
   * Drawn as a dotted ring without the fill, with one dot per die inside.
   */
  readonly steps?: number;
}

export interface BoardHighlights {
  /** The picked-up or selected checker. */
  readonly select: Mark | null;
  /** Where the selected checker may go. */
  readonly targets: readonly Mark[];
  /** Checkers to touch now (the tutorial's lit checkers). Drawn like the selected ring. */
  readonly cues?: readonly Mark[];
}

/**
 * A combined target (#180, `Mark.steps`): the ring is dotted (its dash
 * shorter by `dash`) and has no fill, so it reads as "further, more dice".
 * Inside sit `steps` dots of `dot` checker radii, `gap` apart, each with a
 * thin dark outline (`outline`) so it shows on light and dark points.
 */
export const COMBINED_MARK = { dash: 0.45, dot: 0.12, gap: 0.34, outline: 0.06 } as const;

/** Width of the ring on a pinned checker, in checker radii. */
export const PIN_RING_WIDTH = 0.16;

/**
 * Asodio: a checker frozen by the quarter lock gets a soft shade and a thin
 * frost ring. Quiet on purpose: it says "waits", not "danger".
 */
export const FROZEN_MARK = {
  shade: { color: '#0E1A2A', opacity: 0.32 },
  ring: { color: '#DCEBFF', opacity: 0.55, radius: 0.62, width: 0.08 },
} as const;
