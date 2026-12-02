/**
 * The renderer the game board uses now (ADR-0012): the `boardRenderer`
 * setting in a dev build (or one built with `EXPO_PUBLIC_BOARD3D=1`),
 * Skia in a store build.
 */
import { useSettings } from '@/features/settings/store';

import { boardRendererInUse, type BoardRendererId } from './boardRenderer';

export function useBoardRenderer(): BoardRendererId {
  const choice = useSettings((s) => s.boardRenderer);
  // A production bundle built with EXPO_PUBLIC_BOARD3D=1 (to measure the
  // speed, ADR-0012 point 7) may pick the 3D board too, as `gameBoard3D.ts`.
  return boardRendererInUse(choice, __DEV__ || process.env.EXPO_PUBLIC_BOARD3D === '1');
}
