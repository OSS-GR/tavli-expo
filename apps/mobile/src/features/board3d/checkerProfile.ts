/**
 * The half section of a turned tavli checker, the same shape as the Blender
 * render (`packages/themes/tools/carved-walnut/build_checkers.py` `profile`):
 * a dish in the middle with a raised lip, two cut rings, a rounded edge.
 * Pairs of (radius, height) in checker radii, from the middle of the top to
 * the middle of the bottom. Pure.
 */

/** Height of a checker, in radii (about 7 mm on 37 mm). */
export const CHECKER_THICKNESS = 0.38;

export function checkerProfile(): [number, number][] {
  const t = CHECKER_THICKNESS;
  const pts: [number, number][] = [];
  for (let k = 0; k <= 8; k += 1) {
    const r = (0.5 * k) / 8;
    pts.push([r, t - 0.11 + 0.11 * (r / 0.5) ** 2]); // a round hollow
  }
  pts.push([0.515, t + 0.012], [0.545, t + 0.018], [0.575, t + 0.012], [0.6, t]); // the lip
  for (const g of [0.68, 0.86]) pts.push([g - 0.022, t], [g, t - 0.05], [g + 0.022, t]); // rings
  pts.push([0.9, t]);
  for (let k = 1; k <= 8; k += 1) {
    const a = ((Math.PI / 2) * k) / 8;
    pts.push([0.9 + 0.1 * Math.sin(a), t - 0.1 + 0.1 * Math.cos(a)]);
  }
  for (let k = 1; k <= 4; k += 1) {
    const a = ((Math.PI / 2) * k) / 4;
    pts.push([0.96 + 0.04 * Math.cos(a), 0.04 - 0.04 * Math.sin(a)]);
  }
  pts.push([0, 0]);
  return pts;
}
