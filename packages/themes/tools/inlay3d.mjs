/* global console, process */
// The inlay of a theme's 3D board (ADR-0012): what its flat art sets into
// the wood (banding, stringing, point cores), drawn flat at 3x with no light
// on it, for `carved-walnut/export_3d.py` to lay into the color map. A theme
// with raised brass (`brass3d` in its design.mjs) also gets where it goes.
//
//   node packages/themes/tools/inlay3d.mjs <theme id>
//
// Writes `carved-walnut/.render/<id>/inlay-<layout file>.png` and
// `brass-<layout file>.json` (ignored by git). Needs Playwright with Chromium.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { launch, renderPng, svgPage } from './lib/render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCALE = 3;
/**
 * The layouts and their file names (`LAYOUT_FILES` in build_board.py): the
 * three with a 3D model, and the classic `landscape`, which only the flat
 * board images need (`build_board.py`).
 */
const FILES = {
  'portrait-rotated': 'portrait',
  landscape: 'landscape',
  'landscape-wide': 'landscape-wide',
  'landscape-deep': 'landscape-deep',
};

async function main() {
  const id = process.argv[2];
  if (!id) throw new Error('Name a theme: node inlay3d.mjs <theme id>');
  const design = await import(`./${id}/design.mjs`);
  if (!design.inlay3dSVG) throw new Error(`${id} has no inlay3dSVG`);
  const texDir = path.join(HERE, id, 'textures');
  const tex = {};
  for (const [name, file] of Object.entries(design.BUILD.textures)) {
    tex[name] =
      `data:image/jpeg;base64,${fs.readFileSync(path.join(texDir, file)).toString('base64')}`;
  }
  const out = path.join(HERE, 'carved-walnut', '.render', id);
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch();
  try {
    for (const g of design.geometries()) {
      const file = FILES[g.id];
      if (!file) continue;
      const png = await renderPng(
        browser,
        svgPage(design.inlay3dSVG(g, tex)),
        g.width,
        g.height,
        SCALE,
      );
      fs.writeFileSync(path.join(out, `inlay-${file}.png`), png);
      if (design.brass3d) {
        fs.writeFileSync(path.join(out, `brass-${file}.json`), JSON.stringify(design.brass3d(g)));
      }
      console.log(`${id} ${file}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
