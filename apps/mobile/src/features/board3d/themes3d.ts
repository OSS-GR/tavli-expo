/**
 * The 3D boards of the themes (ADR-0012 point 3): each theme's Blender
 * script writes a model and a color map into `packages/themes/<id>/3d/`.
 * Metro bundles only files named in a literal `require`, so each theme has a
 * block here (as `board/themeImages.ts` does for the 2D art); a test checks
 * that every file in a theme's `3d/` folder is listed.
 *
 * A theme with no 3D board yet draws Carved Walnut's model with its own dice,
 * highlights and sounds until phase 5 (`docs/design/board-3d-parity.md`).
 */
import type { BoardModel } from './model';

export interface Theme3D {
  /** The board model of the tall (portrait) layout. */
  readonly model: BoardModel;
  /** Its top-down color map (a Metro asset). */
  readonly colorMap: number;
}

/** The theme whose model stands in for a theme with none. */
export const FALLBACK_3D_THEME = 'carved-walnut';

export const THEMES_3D: Readonly<Record<string, Theme3D>> = {
  'carved-walnut': {
    model: require('@tavli/themes/carved-walnut/3d/portrait.json') as BoardModel,
    colorMap: require('@tavli/themes/carved-walnut/3d/color-portrait.jpg'),
  },
};

/** Does this theme have its own 3D board? */
export function has3DBoard(themeId: string): boolean {
  return themeId in THEMES_3D;
}

/** The 3D board of a theme, or the stand-in. */
export function theme3D(themeId: string): Theme3D {
  return THEMES_3D[themeId] ?? THEMES_3D[FALLBACK_3D_THEME]!;
}
