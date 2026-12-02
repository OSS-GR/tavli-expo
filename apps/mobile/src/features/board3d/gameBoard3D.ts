/**
 * The 3D game board for the game screen (ADR-0012), or `null` where it must
 * not load. Only a dev build (or one built with `EXPO_PUBLIC_BOARD3D=1`)
 * may draw it until the switch (owner, 2026-12-02), so a store bundle holds
 * no three.js: Metro folds this literal condition and drops the `require`.
 * The web twin (`gameBoard3D.web.ts`) is always `null` (three stays off
 * the web build until phase 8).
 */
import type { ComponentType } from 'react';

import type { BoardRendererProps } from '@/features/board/boardRenderer';

type Board3DModule = typeof import('./InteractiveBoard3D');

// The condition stays written out here: Metro folds only literal expressions.
export const GameBoard3D: ComponentType<BoardRendererProps> | null =
  __DEV__ || process.env.EXPO_PUBLIC_BOARD3D === '1'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('./InteractiveBoard3D') as Board3DModule).InteractiveBoard3D
    : null;
