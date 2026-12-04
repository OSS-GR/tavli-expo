/**
 * The intro's closed box shows the theme's own outside: every theme with a
 * board model of its own has an outside picture per shape and a plain
 * outside color, and a theme that shares Carved Walnut's box takes its.
 */
import fs from 'node:fs';
import path from 'node:path';

import { outsideFiles, outsideTheme } from './introPictures';
import { FALLBACK_3D_THEME, sharesModel, THEMES_3D } from './themes3d';

const THEMES_DIR = path.resolve(__dirname, '../../../../../packages/themes');
const OWN = Object.keys(THEMES_3D).filter((id) => !sharesModel(id));

describe("the intro box's outside", () => {
  it.each(OWN)('%s has its own outside for each board shape', (id) => {
    expect(outsideTheme(id)).toBe(id);
    expect(outsideFiles(id)).toHaveLength(3);
    const files = fs
      .readdirSync(path.join(THEMES_DIR, id, 'intro'))
      .filter((f) => f.startsWith('box-outside'));
    expect(files.sort()).toEqual([
      'box-outside-landscape-deep.jpg',
      'box-outside-landscape-wide.jpg',
      'box-outside.jpg',
    ]);
  });

  it.each(OWN)("%s gives its box a plain outside of its veneer's color", (id) => {
    const t = THEMES_3D[id]!;
    for (const board of [t, t.wide, t.deep]) expect(board?.model.outside).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("gives a theme that shares Carved Walnut's box its outside", () => {
    expect(outsideTheme('walnut-kafeneio')).toBe(FALLBACK_3D_THEME);
    expect(outsideTheme('no-such-theme')).toBe(FALLBACK_3D_THEME);
  });

  it('differs between the themes', () => {
    const colors = OWN.map((id) => THEMES_3D[id]!.model.outside);
    expect(new Set(colors).size).toBe(OWN.length);
  });
});
