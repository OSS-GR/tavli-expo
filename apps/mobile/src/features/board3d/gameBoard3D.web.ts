/**
 * The 3D game board in a browser (ADR-0012 point 5, parity W1 to W3).
 * three.js loads with the first board, not with the first screen
 * (`web:smoke` keeps that under 4 MB): `lazyBoard3D.web.tsx` imports it on first use,
 * and the Skia board stands in while it loads.
 */
import type { ComponentType } from 'react';

import type { BoardRendererProps } from '@/features/board/boardRenderer';

import { LazyBoard3D } from './lazyBoard3D.web';

export const GameBoard3D: ComponentType<BoardRendererProps> | null = LazyBoard3D;
