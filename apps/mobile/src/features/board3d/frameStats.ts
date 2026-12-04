/**
 * How fast the 3D board draws, to judge it on a phone (owner, 2026-12-02:
 * measure before the 3D board goes into the game). Pure: `Board3D` feeds it
 * times, the dev screen shows the summary.
 *
 * Three numbers matter, because expo-gl draws on its own GL thread:
 * - the gap between drawn frames while something moves (what the eye sees
 *   on the JS side: 16.7 ms is 60 fps);
 * - the JS time of a frame (scene update plus three's draw calls);
 * - the GL queue: how long a sync GL call waits for the GL thread to catch
 *   up. The JS side can run at 60 fps while the GL thread falls behind (the
 *   simulator falls minutes behind), so only this shows a GPU that cannot
 *   keep up. Near 0 ms means the phone keeps up.
 */

/** A frame gap longer than this counts as a dropped frame (60 Hz, with slack). */
export const LONG_FRAME_MS = 25;
/** How many recent gaps and queue waits the summary looks at. */
const KEEP = 600;

export interface FrameSummary {
  /** Frames drawn since the stats started. */
  readonly drawn: number;
  /** Frames per second while moving (from the median gap); 0 before two frames in a row. */
  readonly fps: number;
  /** The gap between frames in a moving run, ms. */
  readonly gapMedianMs: number;
  readonly gapP95Ms: number;
  readonly gapWorstMs: number;
  /** Share of gaps longer than `LONG_FRAME_MS`, 0 to 1. */
  readonly longShare: number;
  /** JS time of one frame, ms. */
  readonly jsMedianMs: number;
  readonly jsP95Ms: number;
  /** The GL queue wait, ms: the latest and the worst. */
  readonly queueMs: number;
  readonly queueWorstMs: number;
  /** JS time of the first frame (three compiles its shaders then), ms. */
  readonly firstFrameMs: number | null;
}

/** The value at fraction `p` (0 to 1) of a list, by nearest rank. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i]!;
}

const push = (list: number[], value: number) => {
  list.push(value);
  if (list.length > KEEP) list.shift();
};

export class FrameStats {
  private drawnCount = 0;
  private lastDrawn: number | null = null;
  private readonly gaps: number[] = [];
  private readonly js: number[] = [];
  private readonly queue: number[] = [];
  private queueWorst = 0;
  private first: number | null;

  /** `first`: a first frame's time kept from earlier stats (a reset keeps it). */
  constructor(first: number | null = null) {
    this.first = first;
  }

  /** A frame was drawn at `time` (the frame's clock, ms) and took `jsMs` of JS. */
  drawn(time: number, jsMs: number) {
    this.drawnCount += 1;
    // The first frame compiles shaders: keep it out of the frame times.
    if (this.first === null) this.first = jsMs;
    else push(this.js, jsMs);
    if (this.lastDrawn !== null) push(this.gaps, time - this.lastDrawn);
    this.lastDrawn = time;
  }

  /** A frame with nothing to draw: the next drawn frame starts a new run. */
  idle() {
    this.lastDrawn = null;
  }

  /** A sync GL call waited `ms` for the GL thread. */
  queued(ms: number) {
    push(this.queue, ms);
    this.queueWorst = Math.max(this.queueWorst, ms);
  }

  summary(): FrameSummary {
    const median = percentile(this.gaps, 0.5);
    return {
      drawn: this.drawnCount,
      fps: median > 0 ? 1000 / median : 0,
      gapMedianMs: median,
      gapP95Ms: percentile(this.gaps, 0.95),
      gapWorstMs: this.gaps.length ? Math.max(...this.gaps) : 0,
      longShare: this.gaps.length
        ? this.gaps.filter((g) => g > LONG_FRAME_MS).length / this.gaps.length
        : 0,
      jsMedianMs: percentile(this.js, 0.5),
      jsP95Ms: percentile(this.js, 0.95),
      queueMs: this.queue[this.queue.length - 1] ?? 0,
      queueWorstMs: this.queueWorst,
      firstFrameMs: this.first,
    };
  }
}
