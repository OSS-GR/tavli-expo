/**
 * Prototype preview: Carved Walnut with today's vector checkers next to the
 * 3D checkers rendered in Blender
 * (`packages/themes/tools/carved-walnut/build_checkers.py`, one image per
 * side). Writes `docs/design/checkers-3d/before-after.png`.
 *
 * Run: `pnpm --filter @tavli/mobile screenshots` (after build_checkers.py).
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  Fill,
  Group,
  Image,
  Rect,
  Text,
  drawOffscreen,
  getSkiaExports,
  makeOffscreenSurface,
} from '@shopify/react-native-skia/lib/commonjs/headless';
import type { SkFont, SkImage } from '@shopify/react-native-skia';
import { getLayout, getTheme } from '@tavli/themes';
import { expect, it } from 'vitest';

import { layoutBoard } from '@/features/board/boardModel';
import { checkerRadius, fitBoard } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import { BoardScene } from '@/features/board/skia/BoardScene';

import { loadFont, loadSkia, loadThemeImages } from './render';

const SPRITES = path.resolve(
  __dirname,
  '../../../../packages/themes/tools/carved-walnut/.render/checkers',
);
const OUT = path.resolve(__dirname, '../../../../docs/design/checkers-3d');
/** Radii across one sprite (build_checkers.py EXTENT). */
const EXTENT = 3.2;
const BOARD = { width: 377, height: 630 };
const LABEL = 30;

function readImage(file: string): SkImage | null {
  const { Skia } = getSkiaExports();
  return Skia.Image.MakeImageFromEncoded(
    Skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
}

/** The labels need a font; `loadFont` knows Linux paths only, so try the Mac's too. */
function labelFont(size: number): SkFont | null {
  const file = '/System/Library/Fonts/Supplemental/Arial Bold.ttf';
  if (!fs.existsSync(file)) return null;
  const { Skia } = getSkiaExports();
  const face = Skia.Typeface.MakeFreeTypeFaceFromData(
    Skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
  return face ? Skia.Font(face, size) : null;
}

it('renders the 3D checkers next to the vector ones', async () => {
  await loadSkia();
  const sprite = {
    white: readImage(path.join(SPRITES, 'checker-light.png')),
    black: readImage(path.join(SPRITES, 'checker-dark.png')),
  };
  expect(sprite.white).not.toBeNull();
  const theme = getTheme('carved-walnut');
  const layout = getLayout(theme, 'portrait-rotated');
  const geo = fitBoard(layout, BOARD);
  const picture = layoutBoard(geo, SAMPLE_POSITIONS.midgame, {
    viewer: 'white',
    direction: SAMPLE_DIRECTIONS.midgame,
  });
  const images = loadThemeImages(theme, 3);
  const font = loadFont(theme.checkers.badge.fontSize * checkerRadius(geo));
  const label = loadFont(13) ?? labelFont(13);
  const all = new Set(picture.checkers.map((c) => c.key));

  const cells = [
    { title: 'Today: vector checkers', sprites: false },
    { title: '3D checkers from Blender', sprites: true },
  ];
  const W = BOARD.width * 2 + 12;
  const H = BOARD.height + LABEL;
  const scale = 2;
  const image = await drawOffscreen(
    makeOffscreenSurface(W * scale, H * scale),
    <Group transform={[{ scale }]}>
      <Fill color="#1b120c" />
      {cells.map((c, i) => (
        <Group key={i} transform={[{ translateX: i * (BOARD.width + 12) }]}>
          <Rect x={0} y={0} width={BOARD.width} height={BOARD.height} color="#33241A" />
          <BoardScene
            theme={theme}
            geo={geo}
            images={images}
            picture={picture}
            font={font}
            hidden={c.sprites ? all : undefined}>
            {c.sprites
              ? picture.checkers.map((k) => {
                  const half = (EXTENT / 2) * k.r;
                  return (
                    <Image
                      key={k.key}
                      image={sprite[k.owner] as SkImage}
                      x={k.x - half}
                      y={k.y - half}
                      width={2 * half}
                      height={2 * half}
                      fit="fill"
                    />
                  );
                })
              : null}
          </BoardScene>
          {label ? (
            <Text x={6} y={BOARD.height + 20} text={c.title} font={label} color="#f2e6d0" />
          ) : null}
        </Group>
      ))}
    </Group>,
  );
  fs.mkdirSync(OUT, { recursive: true });
  const bytes = Buffer.from(image.encodeToBase64(), 'base64');
  fs.writeFileSync(path.join(OUT, 'before-after.png'), bytes);
  expect(bytes.length).toBeGreaterThan(0);
});
