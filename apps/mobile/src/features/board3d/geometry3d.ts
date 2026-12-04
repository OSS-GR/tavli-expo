/**
 * The board geometry of the 3D board: the model's theme layout (the tall one
 * unless the model names another), fitted to the
 * 3D model's size, so board points are model points. The view and the game
 * logic share it. Every theme shares the Walnut Kafeneio geometry
 * (`themes.test.ts`), so it depends only on the model's size.
 */
import { getLayout, getTheme } from '@tavli/themes';

import { fitBoard, type BoardGeometry } from '@/features/board/geometry';

import type { BoardModel } from './model';
import { FALLBACK_3D_THEME, theme3D } from './themes3d';

const byModel = new WeakMap<BoardModel, BoardGeometry>();

/** The geometry of a 3D board model (one object per model). */
export function board3DGeometry(model: BoardModel): BoardGeometry {
  let geo = byModel.get(model);
  if (!geo) {
    geo = fitBoard(getLayout(getTheme(FALLBACK_3D_THEME), model.layout ?? 'portrait-rotated'), {
      width: model.width,
      height: model.height,
    });
    byModel.set(model, geo);
  }
  return geo;
}

/** Carved Walnut's geometry: the try-out screen and the tests use it. */
export const BOARD3D_GEO: BoardGeometry = board3DGeometry(theme3D(FALLBACK_3D_THEME).model);
