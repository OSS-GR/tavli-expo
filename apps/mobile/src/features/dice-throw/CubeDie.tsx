/**
 * The vector 3D die (3D dice prototype): a rounded outline in the side
 * color, then each face that looks up, drawn like the 2D die's face and
 * pips and mapped onto the cube with one matrix (`cubeView`).
 *
 * The renderer only gets the die's turn (`orient`) and its numbers. A
 * Blender sprite sheet can take its place later: it maps the same turn to
 * the nearest pre-rendered frame. See `DieRenderer`.
 */
import {
  BlurMask,
  Circle,
  CornerPathEffect,
  Group,
  Path,
  RoundedRect,
} from '@shopify/react-native-skia';
import type { DiceStyle } from '@tavli/themes';
import type { ComponentType } from 'react';
import { useDerivedValue, type DerivedValue } from 'react-native-reanimated';

import { rgba } from '@/features/board/paint';

import { CubeFaceArt, SHADE } from './CubeDieArt';
import { cubeView } from './cubeView';
import type { Quat } from './dieOrientation';

/** What a die renderer gets: the swap point for a sprite renderer. */
export interface DieRendererProps {
  readonly style: DiceStyle;
  readonly size: number;
  /** The number on each of `CUBE_FACES`. */
  readonly faces: readonly number[];
  /** Quarter turns of each face's pips. */
  readonly pipTurns: readonly number[];
  /** The die's turn, read on the UI thread. */
  readonly orient: DerivedValue<Quat>;
}

export type DieRenderer = ComponentType<DieRendererProps>;

function AnimatedFace({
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
  const shade = useDerivedValue(() => (view.get()?.shade ?? 0) * SHADE);
  const h = size / 2;
  return (
    <Group matrix={matrix} opacity={opacity}>
      <CubeFaceArt style={style} size={size} value={value} pipTurn={pipTurn} />
      <RoundedRect
        x={-h}
        y={-h}
        width={size}
        height={size}
        r={style.cornerRadius * size}
        color="#000000"
        opacity={shade}
      />
    </Group>
  );
}

/** The vector renderer, played by Reanimated. */
export function CubeDie({ style, size, faces, pipTurns, orient }: DieRendererProps) {
  const outline = useDerivedValue(() => cubeView(orient.get(), size).outline);
  const corner = style.cornerRadius * size;
  return (
    <Group>
      <Circle
        cx={style.shadow.dx * size}
        cy={style.shadow.dy * size}
        r={size * 0.62}
        color={rgba(style.shadow.color, style.shadow.opacity)}>
        <BlurMask blur={style.shadow.blur * size} style="normal" />
      </Circle>
      <Path path={outline} color={style.side}>
        <CornerPathEffect r={corner} />
      </Path>
      {faces.map((value, k) => (
        <AnimatedFace
          key={k}
          style={style}
          size={size}
          index={k}
          value={value}
          pipTurn={pipTurns[k] ?? 0}
          orient={orient}
        />
      ))}
      <Path path={outline} style="stroke" strokeWidth={style.edgeWidth * size} color={style.edge}>
        <CornerPathEffect r={corner} />
      </Path>
    </Group>
  );
}
