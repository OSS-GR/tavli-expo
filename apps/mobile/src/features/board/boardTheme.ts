/**
 * The board's theme, layout and space, for every renderer (ADR-0012): the
 * Skia board (`BoardCanvas`), the 3D board and the screens read them here.
 * Nothing here draws.
 *
 * `useBoardTheme` reads the board theme from Settings and `useHomeBoardSide`
 * the home board side. The game screen layout (tall, classic or landscape)
 * comes from `useScreenLayout` (`screenLayout.ts`, #184, #185).
 * `boardLayout` gives the theme layout: the tall board on its side
 * (`portraitLayout`) or the classic wide board. `useBoardSpace`
 * measures the space the board may fill; `fitBoard` then gives the geometry.
 */
import {
  getLayout,
  getTheme,
  hasTheme,
  mirrorLayout,
  DEFAULT_THEME_ID,
  type BoardLayout,
  type LayoutId,
  type ThemeManifest,
} from '@tavli/themes';
import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import type { HomeBoardSide } from '@/features/settings/settings';
import { useSettings } from '@/features/settings/store';

import type { BoardShape } from './screenLayout';

/** The board theme picked in Settings → Board (the default theme for an unknown id). */
export function useBoardTheme(): ThemeManifest {
  const id = useSettings((s) => s.boardTheme);
  return getTheme(hasTheme(id) ? id : DEFAULT_THEME_ID);
}

/** Where your home is, from Settings → Home board (#175). */
export function useHomeBoardSide(): HomeBoardSide {
  return useSettings((s) => s.homeBoardSide);
}

/** One mirrored layout per theme layout, so its identity stays the same between renders. */
const mirrored = new WeakMap<BoardLayout, BoardLayout>();

function forSide(layout: BoardLayout, side: HomeBoardSide): BoardLayout {
  if (side === 'right') return layout;
  let flipped = mirrored.get(layout);
  if (flipped === undefined) {
    flipped = mirrorLayout(layout);
    mirrored.set(layout, flipped);
  }
  return flipped;
}

/**
 * The theme layout for a board layout and a home board side. This is the
 * one place that picks it: drawing, hit tests, highlights, flights,
 * combined targets and the dice on the board all read the layout it gives.
 *
 * - `tall`: the theme's portrait layout (wireframe option B), the board on
 *   its side. Your home is at the bottom left of the screen.
 * - `classic`: the theme's landscape layout, the board as on a table seen
 *   from your seat. Your home is at the bottom right, as on a real board.
 * - `wide`: the classic board 10% longer (`landscape-wide`), for a phone on
 *   its side (#611): the extra width goes to the points.
 * - `deep`: the classic board made deeper (`landscape-deep`), for the open
 *   iPhone Duo (#659): the extra depth goes to the points.
 *
 * With `left` the layout is mirrored left to right (`mirrorLayout`): every
 * point, bar half and tray moves to the other side. The tall art fits both
 * ways; the classic art has its trays on one side, so it is mirrored too
 * (`artMirrored`).
 */
const LAYOUT_OF: Readonly<Record<BoardShape, LayoutId>> = {
  tall: 'portrait-rotated',
  classic: 'landscape',
  wide: 'landscape-wide',
  deep: 'landscape-deep',
};

export function boardLayout(
  theme: ThemeManifest,
  mode: BoardShape = 'tall',
  side: HomeBoardSide = 'right',
): BoardLayout {
  return forSide(getLayout(theme, LAYOUT_OF[mode]), side);
}

/** The tall (portrait) layout of a theme for a home board side. See `boardLayout`. */
export function portraitLayout(theme: ThemeManifest, side: HomeBoardSide = 'right'): BoardLayout {
  return boardLayout(theme, 'tall', side);
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Measures a view. `size` is `null` until the first layout. */
export function useBoardSpace(): [Size | null, (e: LayoutChangeEvent) => void] {
  const [size, setSize] = useState<Size | null>(null);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((old) =>
      old && old.width === width && old.height === height ? old : { width, height },
    );
  }, []);
  return [size, onLayout];
}
