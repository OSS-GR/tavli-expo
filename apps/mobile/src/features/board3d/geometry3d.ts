/**
 * The board geometry of the 3D board try-out: the Carved Walnut tall layout,
 * fitted to the 3D model's size, so board points are model points. The view
 * and the game logic share it.
 */
import { getLayout, getTheme } from '@tavli/themes';

import { fitBoard, type BoardGeometry } from '@/features/board/geometry';

import { CARVED_WALNUT_MODEL } from './model';

export const BOARD3D_GEO: BoardGeometry = fitBoard(
  getLayout(getTheme('carved-walnut'), 'portrait-rotated'),
  { width: CARVED_WALNUT_MODEL.width, height: CARVED_WALNUT_MODEL.height },
);
