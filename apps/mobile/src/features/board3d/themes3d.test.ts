/**
 * Every file in a theme's `3d/` folder is bundled (`THEMES_3D`), and a theme
 * with no 3D board draws Carved Walnut's (ADR-0012).
 */
import fs from 'node:fs';
import path from 'node:path';

import { listThemeIds } from '@tavli/themes';

import { FALLBACK_3D_THEME, has3DBoard, theme3D, THEMES_3D } from './themes3d';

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
      expect(fs.readdirSync(path.join(THEMES_DIR, id, '3d')).sort()).toEqual([
        'color-portrait.jpg',
        'portrait.json',
      ]);
    }
  });

  it('draws Carved Walnut for a theme with none yet', () => {
    expect(theme3D('no-such-theme')).toBe(THEMES_3D[FALLBACK_3D_THEME]);
  });
});
