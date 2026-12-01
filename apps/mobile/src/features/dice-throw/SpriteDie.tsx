/**
 * The sprite die renderer (3D dice): the body comes from a sheet of die
 * bodies rendered in Blender (`spriteView.ts` picks one and its 2D turn),
 * the pips are vector, drawn on each face that looks up (`cubeView`), so a
 * sheet of 73 bodies covers every turn and every number.
 *
 * Only the Carved Walnut board has a sheet; other boards keep the vector
 * die (`dieRendererFor`).
 */
import { Group, Image, useImage, type SkImage } from '@shopify/react-native-skia';
import type { DiceStyle } from '@tavli/themes';
import { useDerivedValue, type DerivedValue } from 'react-native-reanimated';

import { CubeDie, type DieRenderer, type DieRendererProps } from './CubeDie';
import { CubeFaceArt } from './CubeDieArt';
import { cubeView } from './cubeView';
import type { Quat } from './dieOrientation';
import { CARVED_WALNUT_SHEET, DieShadow, atlasOrigin, spriteMatrix } from './SpriteDieArt';
import { pickSprite, type SpriteSheet } from './spriteView';

function AnimatedPips({
  style,
  size,
  index,
  value,
  pipTurn,
  orient,
}: {
  style: DiceStyle;
  size: number;
  index: number;
  value: number;
  pipTurn: number;
  orient: DerivedValue<Quat>;
}) {
  const view = useDerivedValue(() => cubeView(orient.get(), size).faces[index]);
  const matrix = useDerivedValue(() => view.get()?.matrix ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const opacity = useDerivedValue(() => view.get()?.opacity ?? 0);
  return (
    <Group matrix={matrix} opacity={opacity}>
      <CubeFaceArt style={style} size={size} value={value} pipTurn={pipTurn} pipsOnly />
    </Group>
  );
}

function SpriteBody({
  sheet,
  image,
  size,
  orient,
}: {
  sheet: SpriteSheet;
  image: SkImage;
  size: number;
  orient: DerivedValue<Quat>;
}) {
  const pick = useDerivedValue(() => pickSprite(orient.get(), sheet));
  const matrix = useDerivedValue(() => spriteMatrix(pick.get(), sheet, size));
  const x = useDerivedValue(() => atlasOrigin(pick.get().index, sheet).x);
  const y = useDerivedValue(() => atlasOrigin(pick.get().index, sheet).y);
  const t = sheet.tile;
  return (
    <Group matrix={matrix} clip={{ x: -t / 2, y: -t / 2, width: t, height: t }}>
      <Image image={image} x={x} y={y} width={image.width()} height={image.height()} fit="fill" />
    </Group>
  );
}

/** A sprite renderer for one sheet; the vector die until the atlas loads. */
export function makeSpriteDie(sheet: SpriteSheet, source: number): DieRenderer {
  function SpriteDie(props: DieRendererProps) {
    const image = useImage(source);
    if (image === null) return <CubeDie {...props} />;
    const { style, size, faces, pipTurns, orient } = props;
    return (
      <Group>
        <DieShadow style={style} size={size} />
        <SpriteBody sheet={sheet} image={image} size={size} orient={orient} />
        {faces.map((value, k) => (
          <AnimatedPips
            key={k}
            style={style}
            size={size}
            index={k}
            value={value}
            pipTurn={pipTurns[k] ?? 0}
            orient={orient}
          />
        ))}
      </Group>
    );
  }
  return SpriteDie;
}

const CarvedWalnutDie = makeSpriteDie(
  CARVED_WALNUT_SHEET,
  require('../../../assets/dice/carved-walnut.webp'),
);

/** The die renderer of a board theme: sprites where the theme has a sheet. */
export function dieRendererFor(themeId: string): DieRenderer {
  return themeId === 'carved-walnut' ? CarvedWalnutDie : CubeDie;
}
