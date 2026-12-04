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
import { board3DGeometry } from './geometry3d';
import { decodePart } from './model';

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

  it('gives Walnut Kafeneio the shared board without its raised brass', () => {
    for (const id of ['walnut-kafeneio']) {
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

  it('gives Olive Inlay no brass and Kafeneio Night its own', () => {
    const kinds = (id: string) =>
      new Set(
        [theme3D(id), theme3D(id).wide!, theme3D(id).deep!].flatMap((b) =>
          b.model.parts.map((p) => p.kind),
        ),
      );
    expect([...kinds('olive-inlay')].sort()).toEqual(['outside', 'wood']);
    expect(kinds('kafeneio-night').has('brass')).toBe(true);
    for (const id of ['olive-inlay', 'kafeneio-night']) {
      expect(theme3D(id).model).not.toBe(THEMES_3D[FALLBACK_3D_THEME]!.model);
      expect(theme3D(id).model.trayCut).toBeDefined();
    }
  });

  // The intro folds the lid and slides the tray strip: a brass part across
  // the hinge or the cut would stay behind, floating where the open board was.
  it.each(Object.keys(THEMES_3D))('keeps each brass part of %s on one piece of the box', (id) => {
    const t = THEMES_3D[id]!;
    for (const board of [t, t.wide, t.deep]) {
      if (!board) continue;
      const { model } = board;
      const bar = board3DGeometry(model).layout.bar.rect;
      const upright = bar.h > bar.w;
      const axis = upright ? 0 : 2;
      const hinge = upright
        ? (bar.x + bar.w / 2) * model.width
        : (bar.y + bar.h / 2) * model.height;
      for (const part of model.parts.filter(
        // The hinges and their knuckles sit across the fold, as real ones.
        (p) => (p.kind === 'brass' || p.kind === 'brassDark') && !/^(hinge|knuckle)/.test(p.name),
      )) {
        const { positions } = decodePart(part);
        const span = (a: number) => {
          let lo = Infinity;
          let hi = -Infinity;
          for (let i = a; i < positions.length; i += 3) {
            lo = Math.min(lo, positions[i]!);
            hi = Math.max(hi, positions[i]!);
          }
          return [lo, hi] as const;
        };
        const [lo, hi] = span(axis);
        expect({ part: part.name, across: lo < hinge && hi > hinge }).toEqual({
          part: part.name,
          across: false,
        });
        if (model.trayCut !== undefined) {
          const [clo, chi] = span(axis);
          expect({ part: part.name, cut: clo < model.trayCut && chi > model.trayCut }).toEqual({
            part: part.name,
            cut: false,
          });
        }
      }
    }
  });

  it('draws Carved Walnut for a theme with none yet', () => {
    expect(theme3D('no-such-theme')).toBe(THEMES_3D[FALLBACK_3D_THEME]);
    expect(board3DFor('no-such-theme', 'wide')).toBe(THEMES_3D[FALLBACK_3D_THEME]!.wide);
  });
});
