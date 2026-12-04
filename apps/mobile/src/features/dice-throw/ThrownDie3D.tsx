/**
 * A thrown die that tumbles in 3D (3D dice prototype). Like `ThrownDie`, it
 * plays one `DieTrack` back from `clock`, but the turn comes from its
 * `DieSpin` (a quaternion per sample) and the drawing from a `DieRenderer`.
 * The track's 2D angle is not used: the spin holds it.
 */
import { Group } from '@shopify/react-native-skia';
import type { DiceStyle } from '@tavli/themes';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { CubeDie, type DieRenderer } from './CubeDie';
import { spinAt, type DieSpin } from './dieOrientation';
import { sampleAt, type DieTrack } from './throwPath';

export interface ThrownDie3DProps {
  style: DiceStyle;
  track: DieTrack;
  spin: DieSpin;
  sampleMs: number;
  size: number;
  clock: SharedValue<number>;
  renderer?: DieRenderer;
}

export function ThrownDie3D({
  style,
  track,
  spin,
  sampleMs,
  size,
  clock,
  renderer: Renderer = CubeDie,
}: ThrownDie3DProps) {
  const transform = useDerivedValue(() => {
    const p = sampleAt(track, sampleMs, clock.get());
    return [{ translateX: p.x }, { translateY: p.y }, { scale: p.scale }];
  });
  const orient = useDerivedValue(() => spinAt(spin, sampleMs, clock.get()));
  return (
    <Group transform={transform}>
      <Renderer
        style={style}
        size={size}
        faces={spin.faces}
        pipTurns={spin.pipTurns}
        orient={orient}
      />
    </Group>
  );
}
