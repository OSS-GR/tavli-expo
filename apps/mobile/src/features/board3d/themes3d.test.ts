/**
 * Every file in a theme's `3d/` folder is bundled (`THEMES_3D`), and a theme
 * with no 3D board draws Carved Walnut's (ADR-0012).
 */
import fs from 'node:fs';
import path from 'node:path';

import { listThemeIds } from '@tavli/themes';

import {
  board3DFor,
  FALLBACK_3D_THEME,
  has3DBoard,
  sharesModel,
  theme3D,
  THEMES_3D,
} from './themes3d';

const THEMES_DIR = path.resolve(__dirname, '../../../../../packages/themes');

describe('the 3D boards of the themes', () => {
  it('lists every theme that has a 3d folder', () => {
    for (const id of listThemeIds()) {
      expect(has3DBoard(id)).toBe(fs.existsSync(path.join(THEMES_DIR, id, '3d')));
    }
  });

  it('gives each a model and a color map', () => {
    for (const [id, t] of Object.entries(THEMES_3D)) {
      expect(t.model.parts.length).toBeGreaterThan(0);
      expect(t.model.width).toBeGreaterThan(0);
      expect(t.colorMap).toBeDefined();
      // Each layout's model has its color map, and each file is listed.
      const files = fs.readdirSync(path.join(THEMES_DIR, id, '3d')).sort();
      const listed = [
        ['portrait', t],
        ['landscape-wide', t.wide],
        ['landscape-deep', t.deep],
      ].flatMap(([name, board]) =>
        board
          ? [`color-${String(name)}.jpg`, ...(sharesModel(id) ? [] : [`${String(name)}.json`])]
          : [],
      );
      expect(files).toEqual(listed.sort());
      expect(t.wide?.model.layout ?? 'landscape-wide').toBe('landscape-wide');
      expect(t.deep?.model.layout ?? 'landscape-deep').toBe('landscape-deep');
    }
  });

  it('gives the flat-art themes the shared board without its raised brass', () => {
    for (const id of ['walnut-kafeneio', 'olive-inlay', 'kafeneio-night']) {
      const t = theme3D(id);
      expect(t).not.toBe(THEMES_3D[FALLBACK_3D_THEME]);
      for (const board of [t, t.wide!, t.deep!]) {
        expect(board.model.parts.length).toBeGreaterThan(0);
        expect(board.model.parts.every((p) => p.kind === 'wood' || p.kind === 'outside')).toBe(
          true,
        );
      }
    }
  });

  it('draws Carved Walnut for a theme with none yet', () => {
    expect(theme3D('no-such-theme')).toBe(THEMES_3D[FALLBACK_3D_THEME]);
    expect(board3DFor('no-such-theme', 'wide')).toBe(THEMES_3D[FALLBACK_3D_THEME]!.wide);
  });
});
