/**
 * The 3D game board for the screens that draw a live board (ADR-0012). The
 * web twin (`gameBoard3D.web.ts`) is `null`: the web build draws the Skia
 * board until its own 3D path is done (parity W1 to W4), so three.js stays
 * out of the web bundle.
 */
import type { ComponentType } from 'react';

import type { BoardRendererProps } from '@/features/board/boardRenderer';

import { InteractiveBoard3D } from './InteractiveBoard3D';

export const GameBoard3D: ComponentType<BoardRendererProps> | null = InteractiveBoard3D;
