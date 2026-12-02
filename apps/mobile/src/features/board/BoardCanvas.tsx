/**
 * The board on screen: a Skia canvas that draws a `BoardScene`. The theme,
 * layout and space hooks are in `boardTheme.ts`.
 */
import { Canvas } from '@shopify/react-native-skia';
import type { ThemeManifest } from '@tavli/themes';
import type { ReactNode } from 'react';

import type { BoardPicture } from './boardModel';
import type { Size } from './boardTheme';
import { checkerRadius, type BoardGeometry } from './geometry';
import type { BoardHighlights } from './marks';
import { BoardScene } from './skia/BoardScene';
import { useWarming, WarmDice } from './skia/WarmDice';
import { useBoardImages, useNumberFont } from './useBoardAssets';

export interface BoardCanvasProps {
  theme: ThemeManifest;
  geo: BoardGeometry;
  /** The canvas size: the measured space, not only the board. */
  size: Size;
  picture: BoardPicture;
  highlights?: BoardHighlights;
  hidden?: ReadonlySet<string>;
  children?: ReactNode;
  testID?: string;
}

export function BoardCanvas({
  theme,
  geo,
  size,
  picture,
  highlights,
  hidden,
  children,
  testID,
}: BoardCanvasProps) {
  const images = useBoardImages(theme, geo.layout);
  const font = useNumberFont(theme.checkers.badge.fontSize * checkerRadius(geo));
  // The web's dice warm-up (#679): under the board art, in the middle.
  const warming = useWarming();
  const warm = warming ? (
    <WarmDice
      style={theme.dice}
      size={geo.layout.dice.size * geo.width}
      x={size.width / 2}
      y={size.height / 2}
    />
  ) : null;
  return (
    <Canvas testID={testID} style={{ width: size.width, height: size.height }}>
      <BoardScene
        theme={theme}
        geo={geo}
        images={images}
        picture={picture}
        font={font}
        under={warm}
        {...(hidden ? { hidden } : {})}
        {...(highlights ? { highlights } : {})}>
        {children}
      </BoardScene>
    </Canvas>
  );
}
