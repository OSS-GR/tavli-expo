import { FrameStats, LONG_FRAME_MS, percentile } from './frameStats';

describe('the 3D board speed numbers', () => {
  it('reads a percentile by nearest rank', () => {
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([4, 1, 3, 2], 0.5)).toBe(2);
    expect(percentile([4, 1, 3, 2], 0.95)).toBe(4);
  });

  it('counts gaps only between frames drawn in a row', () => {
    const stats = new FrameStats();
    stats.drawn(0, 40); // the first frame: shaders compile
    stats.drawn(16, 2);
    stats.drawn(33, 3);
    stats.idle(); // a still board draws nothing
    stats.drawn(5000, 2);
    stats.drawn(5050, 2); // a dropped frame
    const s = stats.summary();
    expect(s.drawn).toBe(5);
    expect(s.firstFrameMs).toBe(40);
    // The first frame is not in the frame times; the idle wait is not a gap.
    expect(s.jsP95Ms).toBe(3);
    expect(s.gapWorstMs).toBe(50);
    expect(s.gapMedianMs).toBe(17);
    expect(s.longShare).toBeCloseTo(1 / 3);
    expect(50).toBeGreaterThan(LONG_FRAME_MS);
  });

  it('keeps the latest and the worst GL queue wait', () => {
    const stats = new FrameStats();
    stats.queued(0.4);
    stats.queued(12);
    stats.queued(1);
    expect(stats.summary().queueMs).toBe(1);
    expect(stats.summary().queueWorstMs).toBe(12);
  });

  it('keeps the first frame across a reset', () => {
    const stats = new FrameStats(40);
    stats.drawn(0, 3);
    expect(stats.summary().firstFrameMs).toBe(40);
    expect(stats.summary().jsMedianMs).toBe(3);
  });
});
