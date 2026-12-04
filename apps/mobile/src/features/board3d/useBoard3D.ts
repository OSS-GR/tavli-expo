/**
 * The 3D board for a screen that draws a live board (the game, the
 * tutorial, the app tour), or `null` for the Skia board: the `boardRenderer`
 * setting in a dev build, Skia in a store build (ADR-0012). A 3D board that
 * failed draws as Skia from then on (parity R4); `onRendererFailed` tells the
 * screen, so it mounts the Skia dice too.
 */
import { useState, type ComponentType } from 'react';

import type { BoardRendererProps } from '@/features/board/boardRenderer';
import { useBoardRenderer } from '@/features/board/useBoardRenderer';

import { GameBoard3D } from './gameBoard3D';

export function useBoard3D(): {
  Board3D: ComponentType<BoardRendererProps> | null;
  onRendererFailed: () => void;
} {
  const choice = useBoardRenderer();
  const [failed, setFailed] = useState(false);
  return {
    Board3D: choice === '3d' && !failed ? GameBoard3D : null,
    onRendererFailed: () => setFailed(true),
  };
}
