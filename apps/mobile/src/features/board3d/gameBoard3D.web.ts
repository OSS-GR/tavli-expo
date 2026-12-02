/** The web build draws the Skia board until phase 8 (ADR-0012): no three.js. */
import type { ComponentType } from 'react';

import type { BoardRendererProps } from '@/features/board/boardRenderer';

export const GameBoard3D: ComponentType<BoardRendererProps> | null = null;
