/**
 * The renderer the game board uses now (ADR-0012): the `boardRenderer`
 * setting in a dev build, the 3D board in a store build.
 */
import { useSettings } from '@/features/settings/store';

import { boardRendererInUse, type BoardRendererId } from './boardRenderer';

export function useBoardRenderer(): BoardRendererId {
  const choice = useSettings((s) => s.boardRenderer);
  return boardRendererInUse(choice, __DEV__);
}
