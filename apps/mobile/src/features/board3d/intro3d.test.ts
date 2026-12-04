import { INTRO_TIMES, introCamera, introFrame, topCamera, type IntroCamera } from './intro3d';

const seat: IntroCamera = { eye: [200, 600, 1090], look: [190, 0, -65], up: [0, 1, 0], fov: 58 };
const end = topCamera([190, 36, 315], 330, 12000);

describe('the 3D intro timeline', () => {
  it('starts on the empty table with the box out of sight and the lid closed', () => {
    const p = introFrame(0);
    expect(p.box.lift).toBeGreaterThan(1000);
    expect(p.lid).toBeCloseTo(Math.PI);
    expect(p.rise).toBe(0);
    expect(p.checkers).toBe(0);
    expect(p.scenery).toBe(1);
    expect(p.done).toBe(false);
  });

  it('lands the box flat, then opens the lid flat', () => {
    expect(introFrame(INTRO_TIMES.land).box.lift).toBeCloseTo(0);
    expect(introFrame(INTRO_TIMES.land).box.rotX).toBeCloseTo(0);
    expect(introFrame(INTRO_TIMES.openFrom).lid).toBeCloseTo(Math.PI);
    expect(introFrame(INTRO_TIMES.openTo + 500).lid).toBeCloseTo(0);
  });

  it('ends above the board with the checkers in and the kafeneio gone', () => {
    const p = introFrame(INTRO_TIMES.end);
    expect(p.rise).toBe(1);
    expect(p.checkers).toBe(1);
    expect(p.scenery).toBe(0);
    expect(p.box.lift).toBeCloseTo(0, 1);
    expect(p.done).toBe(true);
  });

  it('keeps the kafeneio until the view is over the board', () => {
    expect(introFrame(INTRO_TIMES.riseTo).scenery).toBe(1);
    expect(introFrame(INTRO_TIMES.fadeFrom).scenery).toBe(0);
  });
});

describe('the 3D intro camera', () => {
  it('sits at the seat before the rise', () => {
    const c = introCamera(seat, end, 0, 0);
    c.eye.forEach((v, i) => expect(v).toBeCloseTo(seat.eye[i]!));
    expect(c.fov).toBeCloseTo(seat.fov);
  });

  it('ends exactly on the top camera', () => {
    expect(introCamera(seat, end, 1, 1)).toEqual(end);
  });

  it('frames the same half height on the look point all the way up (a dolly zoom)', () => {
    const halfAt = (c: IntroCamera) => {
      const d = Math.hypot(...c.eye.map((v, i) => v - c.look[i]!));
      return Math.tan((c.fov * Math.PI) / 360) * d;
    };
    const from = halfAt(introCamera(seat, end, 0, 0));
    const to = halfAt(end);
    for (const rise of [0.25, 0.5, 0.75]) {
      const h = halfAt(introCamera(seat, end, rise, 1));
      expect(h).toBeGreaterThanOrEqual(Math.min(from, to) - 1e-6);
      expect(h).toBeLessThanOrEqual(Math.max(from, to) + 1e-6);
    }
  });

  it('looks straight down from far away at the end, with the field that shows the board', () => {
    expect(end.eye[1] - end.look[1]).toBe(12000);
    expect(Math.tan((end.fov * Math.PI) / 360) * 12000).toBeCloseTo(330);
  });
});
