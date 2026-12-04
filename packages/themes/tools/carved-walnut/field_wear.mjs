/* global console, process */
/**
 * Carved Walnut: the wear on the fields (grime, rubs, scratches), the same
 * as Walnut Kafeneio's (`fieldWear` in its design.mjs). It renders one
 * transparent PNG per layout at 3x into `.render/` (not shipped);
 * `build_board.py` lays it under the 3D shadows in the `shade-*` images, so
 * the app draws it over the points, as on Walnut Kafeneio.
 *
 * Run before build_board.py (needs Playwright Chromium):
 *
 *   node packages/themes/tools/carved-walnut/field_wear.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderPng, launch, svgPage } from '../lib/render.mjs';
import { rectAttrs, svgDoc } from '../lib/svg.mjs';
import { defs, fieldWear, geometries } from '../walnut-kafeneio/design.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '.render');

function wearSVG(g) {
  // The wear uses only gradients; the wood patterns stay empty.
  const tex = { field: '', frame: '' };
  const body = g.fields.map(
    (r, i) =>
      `<clipPath id="wf${i}"><rect ${rectAttrs(r)}/></clipPath><g clip-path="url(#wf${i})">${fieldWear(g, r, i)}</g>`,
  );
  return svgDoc(g, defs(g, tex), body.join('\n'));
}

/** Writes `.render/wear-<art>.png` for every layout with `browser`. */
export async function renderWear(browser) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const g of geometries()) {
    const art = g.art ?? g.orientation;
    const png = await renderPng(browser, svgPage(wearSVG(g)), g.width, g.height, 3);
    const file = path.join(OUT, `wear-${art}.png`);
    fs.writeFileSync(file, png);
    console.log(`${path.basename(file)}: ${Math.round(png.length / 1024)} KB`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const browser = await launch();
  try {
    await renderWear(browser);
  } finally {
    await browser.close();
  }
}
