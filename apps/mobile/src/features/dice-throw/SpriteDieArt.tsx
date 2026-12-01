/**
 * The art of the sprite die (3D dice), with no Reanimated, so the headless
 * screenshots can draw it too. `SpriteDie` plays it.
 */
import { BlurMask, Circle, Group, Image, type SkImage } from '@shopify/react-native-skia';
import type { DiceStyle } from '@tavli/themes';

import { rgba } from '@/features/board/paint';

import carvedWalnutSheet from './carvedWalnutDice.json';
import { CubeFaceArt } from './CubeDieArt';
import { cubeView } from './cubeView';
import type { Quat } from './dieOrientation';
import { pickSprite, type SpritePick, type SpriteSheet } from './spriteView';

type Matrix = [number, number, number, number, number, number, number, number, number];

/** The sprite's 2D map, scaled from atlas pixels to a die of `size`. */
export function spriteMatrix(pick: SpritePick, sheet: SpriteSheet, size: number): Matrix {
  'worklet';
  const k = (size * sheet.extent) / sheet.tile;
  return [pick.a * k, pick.b * k, 0, pick.c * k, pick.d * k, 0, 0, 0, 1];
}

/** Where to draw the atlas so the picked sprite sits on (0, 0). */
export function atlasOrigin(index: number, sheet: SpriteSheet): { x: number; y: number } {
  'worklet';
  const col = index % sheet.columns;
  const row = Math.floor(index / sheet.columns);
  return { x: -col * sheet.tile - sheet.tile / 2, y: -row * sheet.tile - sheet.tile / 2 };
}

export function DieShadow({ style, size }: { style: DiceStyle; size: number }) {
  return (
    <Circle
      cx={style.shadow.dx * size}
      cy={style.shadow.dy * size}
      r={size * 0.6}
      color={rgba(style.shadow.color, style.shadow.opacity)}>
      <BlurMask blur={style.shadow.blur * size} style="normal" />
    </Circle>
  );
}

/** The same die, still, at turn `q` (headless screenshots, no Reanimated). */
export function SpriteDieStill({
  sheet,
  image,
  style,
  size,
  faces,
  pipTurns,
  q,
}: {
  sheet: SpriteSheet;
  image: SkImage;
  style: DiceStyle;
  size: number;
  faces: readonly number[];
  pipTurns: readonly number[];
  q: Quat;
}) {
  const pick = pickSprite(q, sheet);
  const origin = atlasOrigin(pick.index, sheet);
  const t = sheet.tile;
  const view = cubeView(q, size);
  return (
    <Group>
      <DieShadow style={style} size={size} />
      <Group
        matrix={spriteMatrix(pick, sheet, size)}
        clip={{ x: -t / 2, y: -t / 2, width: t, height: t }}>
        <Image
          image={image}
          x={origin.x}
          y={origin.y}
          width={image.width()}
          height={image.height()}
          fit="fill"
        />
      </Group>
      {view.faces.map((f, k) =>
        f.opacity > 0 ? (
          <Group key={k} matrix={f.matrix} opacity={f.opacity}>
            <CubeFaceArt
              style={style}
              size={size}
              value={faces[k] ?? 1}
              pipTurn={pipTurns[k] ?? 0}
              pipsOnly
            />
          </Group>
        ) : null,
      )}
    </Group>
  );
}

/** The Carved Walnut die bodies (`build_dice.py`). */
export const CARVED_WALNUT_SHEET: SpriteSheet = carvedWalnutSheet;
