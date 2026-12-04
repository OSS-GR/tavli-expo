/**
 * The 3D board's color maps of Walnut Kafeneio, the theme still drawn as
 * flat art (ADR-0012, parity A1; Olive Inlay and Kafeneio Night are built in
 * Blender, `carved-walnut/export_3d.py -- --theme <id>`). Its 3D board is
 * the shared board model (every theme shares one geometry), and its
 * top-down color comes from the theme's own art: the board image under
 * the points, and the points, at 3x. The shade image (the frame's painted
 * shadows), the lamp and the board's shadow are left out: the 3D engine
 * lights the board and casts the shadows itself.
 *
 * Writes `packages/themes/<id>/3d/color-<layout>.jpg` for the portrait, wide
 * and deep layouts (the classic board turns the portrait one).
 *
 *   pnpm --filter @tavli/mobile screenshots board3dColors
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  Group,
  ImageFormat,
  drawOffscreen,
  makeOffscreenSurface,
} from '@shopify/react-native-skia/lib/commonjs/headless';
import { getLayout, getTheme, type LayoutId } from '@tavli/themes';
import { expect, it } from 'vitest';

import { fitBoard } from '@/features/board/geometry';
import { BoardScene } from '@/features/board/skia/BoardScene';

import { loadSkia, loadThemeImages } from './render';

const THEMES = path.resolve(__dirname, '../../../../packages/themes');
const SCALE = 3;
const QUALITY = 86;

const FILES: readonly [LayoutId, string][] = [
  ['portrait-rotated', 'portrait'],
  ['landscape-wide', 'landscape-wide'],
  ['landscape-deep', 'landscape-deep'],
];

const CASES = ['walnut-kafeneio'].flatMap((id) =>
  FILES.map(([layout, file]) => [id, layout, file] as const),
);

it.each(CASES)('draws the 3D color map of %s, %s', async (id, layoutId, file) => {
  await loadSkia();
  const theme = getTheme(id);
  const base = getLayout(theme, layoutId);
  // No board shadow, no lamp: the engine lights the board.
  const layout = { ...base, shadow: { ...base.shadow, opacity: 0 }, overlay: undefined };
  const W = base.referenceSize.width * SCALE;
  const geo = fitBoard(layout, { width: W, height: W / layout.aspectRatio });
  const images = { ...loadThemeImages(theme, SCALE) };
  // The painted shadows go: the frame's real shadows fall in the scene.
  const clear = await drawOffscreen(makeOffscreenSurface(1, 1), <Group />);
  for (const l of layout.layers) if (l.z === 'overPoints') images[l.image] = clear;
  const empty = { pins: [], checkers: [], badges: [], trays: [] };
  const image = await drawOffscreen(
    makeOffscreenSurface(Math.round(geo.width), Math.round(geo.height)),
    <BoardScene theme={theme} geo={geo} images={images} picture={empty} font={null} />,
  );
  const out = path.join(THEMES, id, '3d', `color-${file}.jpg`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const bytes = Buffer.from(image.encodeToBase64(ImageFormat.JPEG, QUALITY), 'base64');
  fs.writeFileSync(out, bytes);
  expect(bytes.length).toBeGreaterThan(0);
});
