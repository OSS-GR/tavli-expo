/**
 * The art of the vector 3D die (3D dice prototype), with no Reanimated, so
 * the headless screenshots can draw it too. `CubeDie` plays it.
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

import { rgba } from '@/features/board/paint';
import { PIP_LAYOUT } from '@/features/board/skia/DieShape';

import { cubeView } from './cubeView';
import type { Quat } from './dieOrientation';

/** How dark a face gets when it looks away from the light. */
export const SHADE = 0.5;

/** A face in face space: −size/2..size/2, like the 2D die's top. */
export function CubeFaceArt({
  style,
  size,
  value,
  pipTurn,
  pipsOnly = false,
}: {
  style: DiceStyle;
  size: number;
  value: number;
  pipTurn: number;
  /** Only the pips: the sprite renderer draws the face itself. */
  pipsOnly?: boolean;
}) {
  const h = size / 2;
  const inset = style.faceInset * size;
  const step = style.pipSpacing * size;
  const turn = (((pipTurn % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  const place = ([u, v]: readonly [number, number]) =>
    turn === 0 ? [u, v] : turn === 1 ? [-v, u] : turn === 2 ? [-u, -v] : [v, -u];
  return (
    <>
      {pipsOnly ? null : (
        <RoundedRect
          x={-h + inset}
          y={-h + inset}
          width={size - 2 * inset}
          height={size - 2 * inset}
          r={style.cornerRadius * size * 0.85}
          color={style.face}
        />
      )}
      {(PIP_LAYOUT[value] ?? []).map((p, i) => {
        const [u, v] = place(p);
        return (
          <Circle
            key={i}
            cx={(u ?? 0) * step}
            cy={(v ?? 0) * step}
            r={style.pipRadius * size}
            color={value === 1 ? style.acePip : style.pip}
          />
        );
      })}
    </>
  );
}

/** The same die, still, at turn `q` (headless screenshots, no Reanimated). */
export function CubeDieStill({
  style,
  size,
  faces,
  pipTurns,
  q,
}: {
  style: DiceStyle;
  size: number;
  faces: readonly number[];
  pipTurns: readonly number[];
  q: Quat;
}) {
  const view = cubeView(q, size);
  const corner = style.cornerRadius * size;
  const h = size / 2;
  return (
    <Group>
      <Circle
        cx={style.shadow.dx * size}
        cy={style.shadow.dy * size}
        r={size * 0.62}
        color={rgba(style.shadow.color, style.shadow.opacity)}>
        <BlurMask blur={style.shadow.blur * size} style="normal" />
      </Circle>
      <Path path={view.outline} color={style.side}>
        <CornerPathEffect r={corner} />
      </Path>
      {view.faces.map((f, k) =>
        f.opacity > 0 ? (
          <Group key={k} matrix={f.matrix} opacity={f.opacity}>
            <CubeFaceArt
              style={style}
              size={size}
              value={faces[k] ?? 1}
              pipTurn={pipTurns[k] ?? 0}
            />
            <RoundedRect
              x={-h}
              y={-h}
              width={size}
              height={size}
              r={corner}
              color="#000000"
              opacity={f.shade * SHADE}
            />
          </Group>
        ) : null,
      )}
      <Path
        path={view.outline}
        style="stroke"
        strokeWidth={style.edgeWidth * size}
        color={style.edge}>
        <CornerPathEffect r={corner} />
      </Path>
    </Group>
  );
}
