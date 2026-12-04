/**
 * The last frame of the Carved Walnut intro prototype
 * (`packages/themes/tools/carved-walnut/intro_scene.py`): the checkers in the
 * start position, on a transparent 540 × 960 frame, at the place where the
 * intro's camera ends (the board 10 pt in from each side).
 * Writes `packages/themes/tools/carved-walnut/.render/intro-end.png` (not shipped).
 *
 * Also `intro-points.png`: only the points, on a transparent board at 3x, for
 * the intro's 3D fields and the 3D board's portrait color map (the board art
 * and the shadows are left out), and `points-landscape-wide.png` and
 * `points-landscape-deep.png` the same for those layouts (`export_3d.py`).
 * Olive Inlay and Kafeneio Night get theirs in `.render/<id>/points-<layout>.png`.
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  Group,
  drawOffscreen,
  makeOffscreenSurface,
} from '@shopify/react-native-skia/lib/commonjs/headless';
import { getLayout, getTheme, type LayoutId } from '@tavli/themes';
import { expect, it } from 'vitest';

import { layoutBoard } from '@/features/board/boardModel';
import { checkerRadius, fitBoard } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import { BoardScene } from '@/features/board/skia/BoardScene';

import { loadFont, loadSkia, loadThemeImages } from './render';

const FRAME = { width: 540, height: 960 };
const OUT = path.resolve(__dirname, '../../../../packages/themes/tools/carved-walnut/.render');

it('renders the last frame of the intro', async () => {
  await loadSkia();
  const theme = getTheme('carved-walnut');
  const base = getLayout(theme, 'portrait-rotated');
  const geo = fitBoard(base, FRAME, 10);
  const picture = layoutBoard(geo, SAMPLE_POSITIONS.start, {
    viewer: 'white',
    direction: SAMPLE_DIRECTIONS.start,
  });
  // Only the checkers: the 3D board under them already has the board and its
  // points, and a second board over it shows a double edge.
  const bare = {
    ...geo,
    layout: { ...base, points: [], shadow: { ...base.shadow, opacity: 0 }, overlay: undefined },
  };
  const clear = await drawOffscreen(makeOffscreenSurface(1, 1), <Group />);
  const images = { ...loadThemeImages(theme, 2) };
  for (const l of base.layers) images[l.image] = clear;
  const font = loadFont(theme.checkers.badge.fontSize * checkerRadius(geo));
  const image = await drawOffscreen(
    makeOffscreenSurface(FRAME.width, FRAME.height),
    <BoardScene theme={theme} geo={bare} images={images} picture={picture} font={font} />,
  );
  fs.mkdirSync(OUT, { recursive: true });
  const bytes = Buffer.from(image.encodeToBase64(), 'base64');
  fs.writeFileSync(path.join(OUT, 'intro-end.png'), bytes);
  expect(bytes.length).toBeGreaterThan(0);
});

const POINT_FILES: [string, LayoutId, string][] = [
  ['carved-walnut', 'portrait-rotated', 'intro-points.png'],
  ['carved-walnut', 'landscape-wide', 'points-landscape-wide.png'],
  ['carved-walnut', 'landscape-deep', 'points-landscape-deep.png'],
  // The themes with a 3D board of their own beside Carved Walnut's
  // (`export_3d.py -- --theme <id>`): into `.render/<id>/`.
  ...['olive-inlay', 'kafeneio-night'].flatMap((t) =>
    (
      [
        ['portrait-rotated', 'portrait'],
        ['landscape-wide', 'landscape-wide'],
        ['landscape-deep', 'landscape-deep'],
      ] as [LayoutId, string][]
    ).map(([id, file]): [string, LayoutId, string] => [t, id, `${t}/points-${file}.png`]),
  ),
];

it.each(POINT_FILES)('renders the points of %s, %s', async (themeId, id, file) => {
  await loadSkia();
  const theme = getTheme(themeId);
  const base = getLayout(theme, id);
  // No board shadow, no lamp: only the points.
  const layout = { ...base, shadow: { ...base.shadow, opacity: 0 }, overlay: undefined };
  const W = base.referenceSize.width * 3;
  const geo = fitBoard(layout, { width: W, height: W / layout.aspectRatio });
  const clear = await drawOffscreen(makeOffscreenSurface(1, 1), <Group />);
  const images = { ...loadThemeImages(theme, 3) };
  for (const l of layout.layers) images[l.image] = clear;
  const empty = { pins: [], checkers: [], badges: [], trays: [] };
  const image = await drawOffscreen(
    makeOffscreenSurface(Math.round(geo.width), Math.round(geo.height)),
    <BoardScene theme={theme} geo={geo} images={images} picture={empty} font={null} />,
  );
  fs.mkdirSync(path.dirname(path.join(OUT, file)), { recursive: true });
  const bytes = Buffer.from(image.encodeToBase64(), 'base64');
  fs.writeFileSync(path.join(OUT, file), bytes);
  expect(bytes.length).toBeGreaterThan(0);
});
