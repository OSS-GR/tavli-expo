/**
 * The 3D boards of the themes (ADR-0012 point 3): each theme's Blender
 * script writes a model and a color map into `packages/themes/<id>/3d/`.
 * Metro bundles only files named in a literal `require`, so each theme has a
 * block here (as `board/themeImages.ts` does for the 2D art); a test checks
 * that every file in a theme's `3d/` folder is listed.
 *
 * Carved Walnut, Olive Inlay and Kafeneio Night are built in Blender
 * (`carved-walnut/export_3d.py -- --theme <id>`). Walnut Kafeneio shares
 * Carved Walnut's board, wood only, with its own color maps. A theme with no
 * 3D board draws Carved Walnut's with its own dice, highlights and sounds.
 */
import type { BoardModel } from './model';

/** One board model and its top-down color map (a Metro asset). */
export interface Board3DAsset {
  readonly model: BoardModel;
  readonly colorMap: number;
}

/** The board shapes that may have a model of their own. The classic board turns the tall one. */
export type ModelShape = 'tall' | 'wide' | 'deep';

/** A theme's 3D boards: the tall one (its own fields), and the wide and deep ones when made. */
export interface Theme3D extends Board3DAsset {
  readonly wide?: Board3DAsset;
  readonly deep?: Board3DAsset;
}

/** The theme whose model stands in for a theme with none. */
export const FALLBACK_3D_THEME = 'carved-walnut';

const CARVED = {
  tall: require('@tavli/themes/carved-walnut/3d/portrait.json') as BoardModel,
  wide: require('@tavli/themes/carved-walnut/3d/landscape-wide.json') as BoardModel,
  deep: require('@tavli/themes/carved-walnut/3d/landscape-deep.json') as BoardModel,
};

/** One theme's three board models, built in Blender. */
const OLIVE = {
  tall: require('@tavli/themes/olive-inlay/3d/portrait.json') as BoardModel,
  wide: require('@tavli/themes/olive-inlay/3d/landscape-wide.json') as BoardModel,
  deep: require('@tavli/themes/olive-inlay/3d/landscape-deep.json') as BoardModel,
};

const NIGHT = {
  tall: require('@tavli/themes/kafeneio-night/3d/portrait.json') as BoardModel,
  wide: require('@tavli/themes/kafeneio-night/3d/landscape-wide.json') as BoardModel,
  deep: require('@tavli/themes/kafeneio-night/3d/landscape-deep.json') as BoardModel,
};

/**
 * A board model with its wood only: a theme drawn as flat art paints its own
 * brass where its art has it, so Carved Walnut's raised brass would not fit.
 */
export function woodOnly(model: BoardModel): BoardModel {
  return { ...model, parts: model.parts.filter((p) => p.kind === 'wood' || p.kind === 'outside') };
}

const FLAT = {
  tall: woodOnly(CARVED.tall),
  wide: woodOnly(CARVED.wide),
  deep: woodOnly(CARVED.deep),
};

export const THEMES_3D: Readonly<Record<string, Theme3D>> = {
  // Built in Blender (export_3d.py): its own models and color maps.
  'carved-walnut': {
    model: CARVED.tall,
    colorMap: require('@tavli/themes/carved-walnut/3d/color-portrait.jpg'),
    wide: {
      model: CARVED.wide,
      colorMap: require('@tavli/themes/carved-walnut/3d/color-landscape-wide.jpg'),
    },
    deep: {
      model: CARVED.deep,
      colorMap: require('@tavli/themes/carved-walnut/3d/color-landscape-deep.jpg'),
    },
  },
  // Drawn as flat art: the shared board (every theme shares one geometry)
  // with the theme's own board art and points as its color
  // (`tools/screenshots/board3dColors.shot.tsx`).
  'walnut-kafeneio': {
    model: FLAT.tall,
    colorMap: require('@tavli/themes/walnut-kafeneio/3d/color-portrait.jpg'),
    wide: {
      model: FLAT.wide,
      colorMap: require('@tavli/themes/walnut-kafeneio/3d/color-landscape-wide.jpg'),
    },
    deep: {
      model: FLAT.deep,
      colorMap: require('@tavli/themes/walnut-kafeneio/3d/color-landscape-deep.jpg'),
    },
  },
  // Built in Blender with their own woods, inlay and brass (`export_3d.py
  // -- --theme <id>`): Olive Inlay has no raised brass, Kafeneio Night its
  // corner plates and nails.
  'olive-inlay': {
    model: OLIVE.tall,
    colorMap: require('@tavli/themes/olive-inlay/3d/color-portrait.jpg'),
    wide: {
      model: OLIVE.wide,
      colorMap: require('@tavli/themes/olive-inlay/3d/color-landscape-wide.jpg'),
    },
    deep: {
      model: OLIVE.deep,
      colorMap: require('@tavli/themes/olive-inlay/3d/color-landscape-deep.jpg'),
    },
  },
  'kafeneio-night': {
    model: NIGHT.tall,
    colorMap: require('@tavli/themes/kafeneio-night/3d/color-portrait.jpg'),
    wide: {
      model: NIGHT.wide,
      colorMap: require('@tavli/themes/kafeneio-night/3d/color-landscape-wide.jpg'),
    },
    deep: {
      model: NIGHT.deep,
      colorMap: require('@tavli/themes/kafeneio-night/3d/color-landscape-deep.jpg'),
    },
  },
};

/** Does this model come from another theme's files (no JSON in this theme's folder)? */
export function sharesModel(themeId: string): boolean {
  return themeId === 'walnut-kafeneio';
}

/** Does this theme have its own 3D board? */
export function has3DBoard(themeId: string): boolean {
  return themeId in THEMES_3D;
}

/** The 3D board of a theme, or the stand-in. */
export function theme3D(themeId: string): Theme3D {
  return THEMES_3D[themeId] ?? THEMES_3D[FALLBACK_3D_THEME]!;
}

/** The model of one board shape: the theme's own, or `null` when it has none for that shape. */
export function board3DFor(themeId: string, shape: ModelShape): Board3DAsset | null {
  const t = theme3D(themeId);
  if (shape === 'tall') return t;
  return t[shape] ?? null;
}
