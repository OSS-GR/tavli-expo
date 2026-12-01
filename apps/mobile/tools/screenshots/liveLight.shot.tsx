/**
 * Live light test: Carved Walnut's portrait board lit by the SkSL shader in
 * `features/board/skia/liveLight.ts` from the Blender material maps. Needs
 * the maps first (they are not in git):
 *
 *   /Applications/Blender.app/Contents/MacOS/Blender -b -P \
 *     packages/themes/tools/carved-walnut/bake_maps.py
 *
 * Writes to `docs/design/live-light/`:
 *
 * - `positions.png`: the board lit from 4 places.
 * - `compare.png`: today's baked board + shade, the live light from the same
 *   sun, and Cycles' own render of the 3D model.
 * - `circle.mp4`: the light going round, only with `ffmpeg` (no GIF: it was 2.9 MB).
 *
 * Run only this file: `npx vitest run --config tools/screenshots/vitest.config.mts liveLight`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  getSkiaExports,
  makeOffscreenSurface,
} from '@shopify/react-native-skia/lib/commonjs/headless';
import type { SkCanvas, SkFont, SkImage } from '@shopify/react-native-skia';
import { expect, it } from 'vitest';

import {
  BAKED_LIGHT,
  SHADOW_STEPS,
  lightFrom,
  makeLiveLightEffect,
  makeLiveLightShader,
  type LiveLight,
  type LiveLightMaps,
  type SkiaApi,
} from '@/features/board/skia/liveLight';

import { loadSkia } from './render';

const ROOT = path.resolve(__dirname, '../../../..');
const OUT = path.join(ROOT, 'docs/design/live-light');
const TOOL = path.join(ROOT, 'packages/themes/tools/carved-walnut/.render');
const MAPS = path.join(TOOL, 'maps/portrait');
const THEME = path.join(ROOT, 'packages/themes/carved-walnut');
const BOARD = { width: 377, height: 630 };
const MAP_SCALE = 3;
const LABEL_H = 40;
const GAP = 8;
const BG = '#1b120c';

function image(skia: SkiaApi, file: string): SkImage {
  const img = skia.Image.MakeImageFromEncoded(
    skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
  if (img === null) throw new Error(`cannot read ${file}`);
  return img;
}

/** `loadFont` knows Linux paths only; the labels use the Mac's Arial. */
function labelFont(skia: SkiaApi, size: number, bold = true): SkFont | null {
  const file = [
    `/System/Library/Fonts/Supplemental/Arial${bold ? ' Bold' : ''}.ttf`,
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ].find((f) => fs.existsSync(f));
  if (file === undefined) return null;
  const face = skia.Typeface.MakeFreeTypeFaceFromData(
    skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
  return face ? skia.Font(face, size) : null;
}

interface Panel {
  title: string;
  note: string;
  draw: (canvas: SkCanvas) => void;
}

it('lights the Carved Walnut board live from its material maps', async () => {
  if (!fs.existsSync(path.join(MAPS, 'surface.png'))) {
    console.log(`No maps in ${MAPS}: run bake_maps.py first. Skipped.`);
    return;
  }
  await loadSkia();
  // The headless build types Skia from its own source copy; it is the same API.
  const skia = getSkiaExports().Skia as unknown as SkiaApi;
  const effect = makeLiveLightEffect(skia);
  expect(effect).not.toBeNull();

  const maps: LiveLightMaps = {
    albedo: image(skia, path.join(MAPS, 'albedo.png')),
    surface: image(skia, path.join(MAPS, 'surface.png')),
    extra: image(skia, path.join(MAPS, 'extra.png')),
  };
  // The field wear lies over the fields, under the light (build_board.py
  // puts it in the shade layer). Here it goes on top of the lit board.
  const wearFile = path.join(TOOL, 'wear-portrait.png');
  const wear = fs.existsSync(wearFile) ? image(skia, wearFile) : null;
  const cycles = image(skia, path.join(MAPS, 'cycles.png'));
  const baked = image(skia, path.join(THEME, 'board-portrait@2x.webp'));
  const shade = image(skia, path.join(THEME, 'shade-portrait@2x.webp'));
  const title = labelFont(skia, 13);
  const small = labelFont(skia, 11, false);

  const full = skia.XYWHRect(0, 0, BOARD.width, BOARD.height);
  const drawFull = (canvas: SkCanvas, img: SkImage) =>
    canvas.drawImageRect(img, skia.XYWHRect(0, 0, img.width(), img.height()), full, skia.Paint());

  const lit = (light: LiveLight) => (canvas: SkCanvas) => {
    const paint = skia.Paint();
    paint.setShader(makeLiveLightShader(skia, effect, maps, light, MAP_SCALE));
    canvas.drawRect(full, paint);
    if (wear) drawFull(canvas, wear);
  };

  function sheet(panels: Panel[], scale: number): Buffer {
    const W = panels.length * BOARD.width + (panels.length - 1) * GAP;
    const H = BOARD.height + LABEL_H;
    const surface = makeOffscreenSurface(W * scale, H * scale);
    const canvas = surface.getCanvas();
    canvas.clear(skia.Color(BG));
    canvas.scale(scale, scale);
    panels.forEach((p, i) => {
      canvas.save();
      canvas.translate(i * (BOARD.width + GAP), 0);
      canvas.clipRect(full, 1, true);
      p.draw(canvas);
      canvas.restore();
      const ink = skia.Paint();
      const x = i * (BOARD.width + GAP) + 8;
      if (title) {
        ink.setColor(skia.Color('#f2e6d0'));
        canvas.drawText(p.title, x, BOARD.height + 17, ink, title);
      }
      if (small) {
        ink.setColor(skia.Color('#bfa987'));
        canvas.drawText(p.note, x, BOARD.height + 33, ink, small);
      }
    });
    surface.flush();
    return Buffer.from(surface.makeImageSnapshot().encodeToBase64(), 'base64');
  }

  fs.mkdirSync(OUT, { recursive: true });
  const write = (name: string, bytes: Buffer) => {
    const file = path.join(OUT, name);
    fs.writeFileSync(file, bytes);
    console.log(`${file}: ${Math.round(bytes.length / 1024)} KB`);
  };

  // 1. Four places for the light.
  const positions: { title: string; note: string; light: LiveLight }[] = [
    { title: 'Top left, 42° up', note: 'the baked sun', light: BAKED_LIGHT },
    { title: 'Top right, 30° up', note: 'the lamp moved', light: lightFrom(-45, 30) },
    { title: 'Bottom, 25° up', note: 'low, long shadows', light: lightFrom(100, 25) },
    { title: 'Overhead, 75° up', note: 'short shadows', light: lightFrom(-120, 75) },
  ];
  write(
    'positions.png',
    sheet(
      positions.map((p) => ({ title: p.title, note: p.note, draw: lit(p.light) })),
      2,
    ),
  );

  // 2. Baked against live, same sun.
  write(
    'compare.png',
    sheet(
      [
        {
          title: 'Today: baked board + shade',
          note: 'board-portrait@2x + shade-portrait@2x',
          draw: (c) => {
            drawFull(c, baked);
            drawFull(c, shade);
          },
        },
        {
          title: 'Live light, same sun',
          note: `SkSL, ${3 + SHADOW_STEPS} map reads per pixel`,
          draw: lit(BAKED_LIGHT),
        },
        {
          title: 'Cycles, full render',
          note: 'the 3D model, frame shadows on',
          draw: (c) => drawFull(c, cycles),
        },
      ],
      2,
    ),
  );

  // 3. A rough frame time, on the CPU (CanvasKit in Node, no GPU): a phone
  // GPU runs this shader very differently, so this is only an upper bound.
  for (const scale of [2, 3]) {
    const surface = makeOffscreenSurface(BOARD.width * scale, BOARD.height * scale);
    const canvas = surface.getCanvas();
    canvas.scale(scale, scale);
    const runs = 6;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) {
      lit(lightFrom(i * 30, 40))(canvas);
      surface.flush();
    }
    const ms = (performance.now() - t0) / runs;
    console.log(`frame at ${scale}x (CPU, CanvasKit in Node): ${ms.toFixed(0)} ms`);
  }

  // 4. The light going round, 40° up.
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    console.log('No ffmpeg: no GIF.');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-light-'));
  const FRAMES = 60;
  const scale = 1;
  for (let f = 0; f < FRAMES; f++) {
    const surface = makeOffscreenSurface(BOARD.width * scale, BOARD.height * scale);
    const canvas = surface.getCanvas();
    canvas.scale(scale, scale);
    lit(lightFrom(-135 + (360 * f) / FRAMES, 40))(canvas);
    surface.flush();
    fs.writeFileSync(
      path.join(dir, `f${String(f).padStart(3, '0')}.png`),
      Buffer.from(surface.makeImageSnapshot().encodeToBase64(), 'base64'),
    );
  }
  const frames = path.join(dir, 'f%03d.png');
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    '15',
    '-i',
    frames,
    '-vf',
    'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '22',
    path.join(OUT, 'circle.mp4'),
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const name of ['circle.mp4']) {
    const bytes = fs.statSync(path.join(OUT, name)).size;
    console.log(`${path.join(OUT, name)}: ${Math.round(bytes / 1024)} KB`);
  }
}, 600_000);
