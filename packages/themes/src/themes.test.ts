// Checks every bundled theme: manifest, layouts, files on disk and contrast.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { allSoundFiles, imageFileNames, imageFileName } from './assets';
import { contrastRatio } from './color';
import {
  diceCenters,
  getPoint,
  isMirrorSymmetric,
  mirrorLayout,
  rectInsideUnit,
  rectsOverlap,
  stackCenters,
  trayRects,
} from './geometry';
import { DEFAULT_THEME_ID, getTheme, listThemeIds } from './registry';
import type { BoardLayout, LayoutId, Rect, ThemeManifest, Vec } from './types';
import { LAYOUT_IDS, validateTheme } from './validate';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/**
 * All files of one theme on disk, every scale. The deep board for the open
 * iPhone Duo (#659) took it from 2 MB to 2.5 MB; a phone loads one scale.
 */
const MAX_THEME_BYTES = 2.5 * 1024 * 1024;
/**
 * The 3D board's files of one theme (`3d/`: a model and a color map per
 * layout, ADR-0012; `intro/`: the pictures of its game-start intro). The owner raised the cap for 3D themes (2026-12-02):
 * they count apart from the 2D files until the Skia board is removed.
 */
const MAX_3D_BYTES = 2 * 1024 * 1024;
/** The 3D board's folders in a theme. */
const DIRS_3D = ['3d/', 'intro/'];
const is3D = (f: string) => DIRS_3D.some((d) => f.startsWith(d));
/** All sounds of one theme together (issue #39). */
const MAX_SOUND_BYTES = 500 * 1024;
/** One sound file. Short effects only; nothing streams. */
const MAX_SOUND_FILE_BYTES = 48 * 1024;
const EPS = 1e-6;

/** Every file under `dir`, as paths relative to it, with `/` separators. */
function listFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
    .sort();
}

/** True for an MP4/M4A file (an `ftyp` box with an audio brand) or an MP3 file. */
function isAudioFile(buf: Buffer, file: string): boolean {
  if (file.endsWith('.m4a')) {
    const brand = buf.toString('ascii', 8, 12);
    return buf.toString('ascii', 4, 8) === 'ftyp' && ['M4A ', 'isom', 'mp42'].includes(brand);
  }
  return buf.toString('ascii', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0);
}

/** Width and height of a WebP file, read from its header. */
function webpSize(buf: Buffer): { width: number; height: number } {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('not a WebP file');
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
  if (chunk === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) };
  }
  if (chunk === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  throw new Error(`unknown WebP chunk ${chunk}`);
}

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x - EPS &&
  inner.y >= outer.y - EPS &&
  inner.x + inner.w <= outer.x + outer.w + EPS &&
  inner.y + inner.h <= outer.y + outer.h + EPS;

/** Distance between two normalized points, in width units. */
const dist = (layout: BoardLayout, a: Vec, b: Vec): number =>
  Math.hypot(a.x - b.x, (a.y - b.y) / layout.aspectRatio);

/** The checker colors that can separate a checker from what is under it. */
const outlineColors = (theme: ThemeManifest, side: 'light' | 'dark'): string[] => {
  const s = theme.checkers[side];
  return [s.fill, s.rim.color, ...(s.ring ? [s.ring.color] : [])];
};

describe('theme registry', () => {
  it('lists the bundled themes and has a valid default', () => {
    expect(listThemeIds()).toContain('walnut-kafeneio');
    expect(listThemeIds()).toContain('olive-inlay');
    expect(listThemeIds()).toContain('kafeneio-night');
    expect(listThemeIds()).toContain(DEFAULT_THEME_ID);
    // A new install gets the 3D board's own theme (ADR-0012, phase 8).
    expect(DEFAULT_THEME_ID).toBe('carved-walnut');
  });

  it('gives every theme the geometry contract of the default theme', () => {
    // The app, the hit test and the tutorial pictures rely on one board shape.
    // A theme changes the art, not where points, bar, trays and dice are.
    const base = getTheme(DEFAULT_THEME_ID);
    const contract = (l: BoardLayout) => ({
      orientation: l.orientation,
      aspectRatio: l.aspectRatio,
      referenceSize: l.referenceSize,
      fields: l.fields,
      points: l.points.map(({ index, rect, base: side }) => ({ index, rect, side })),
      bar: l.bar,
      trays: l.trays,
      diceArea: l.diceArea,
      checker: l.checker,
      dice: l.dice,
      depth: l.pointShape.depth,
      baseInset: l.pointShape.baseInset,
    });
    for (const id of listThemeIds()) {
      for (const layoutId of LAYOUT_IDS) {
        expect(contract(getTheme(id).layouts[layoutId]), `${id} ${layoutId}`).toEqual(
          contract(base.layouts[layoutId]),
        );
      }
    }
  });

  it('throws for an unknown theme', () => {
    expect(() => getTheme('no-such-theme')).toThrow(/Unknown theme/);
  });

  it('caches themes', () => {
    expect(getTheme(DEFAULT_THEME_ID)).toBe(getTheme(DEFAULT_THEME_ID));
  });
});

for (const id of listThemeIds()) {
  const dir = path.join(PKG, id);
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'));
  const theme = getTheme(id);

  describe(`theme ${id}: manifest`, () => {
    it('passes validation', () => {
      expect(validateTheme(raw).errors).toEqual([]);
    });

    it('has its folder name as id', () => {
      expect(theme.id).toBe(id);
    });

    it('resolves every palette token', () => {
      expect(JSON.stringify(theme)).not.toMatch(/"\{[^"]*\}"/);
    });

    it('names a license file that exists', () => {
      expect(fs.existsSync(path.join(PKG, theme.license.file))).toBe(true);
    });
  });

  describe(`theme ${id}: files`, () => {
    it('has every image file on disk, at the declared size', () => {
      for (const [key, asset] of Object.entries(theme.images)) {
        for (const s of asset.scales) {
          const file = path.join(dir, imageFileName(asset, s));
          expect(fs.existsSync(file), `${key} @${s}x: ${file}`).toBe(true);
          const size = webpSize(fs.readFileSync(file));
          expect(size, `${key} @${s}x`).toEqual({
            width: asset.width * s,
            height: asset.height * s,
          });
        }
      }
    });

    it('has every sound file on disk, as audio', () => {
      for (const f of allSoundFiles(theme)) {
        const file = path.join(dir, f);
        expect(fs.existsSync(file), f).toBe(true);
        expect(isAudioFile(fs.readFileSync(file), f), `${f} is not M4A/MP3`).toBe(true);
        expect(fs.statSync(file).size, f).toBeLessThan(MAX_SOUND_FILE_BYTES);
      }
    });

    it(`keeps its sounds under ${MAX_SOUND_BYTES / 1024} KB in total`, () => {
      const total = allSoundFiles(theme).reduce(
        (sum, f) => sum + fs.statSync(path.join(dir, f)).size,
        0,
      );
      expect(total).toBeLessThan(MAX_SOUND_BYTES);
    });

    it('has no files that the manifest does not use', () => {
      const used = new Set(['theme.json', ...allSoundFiles(theme)]);
      for (const asset of Object.values(theme.images)) {
        for (const f of imageFileNames(asset)) used.add(f);
      }
      expect(listFiles(dir).filter((f) => !used.has(f) && !is3D(f))).toEqual([]);
    });

    const bytes = (files: string[]) =>
      files.reduce((sum, f) => sum + fs.statSync(path.join(dir, f)).size, 0);

    it(`stays under ${MAX_THEME_BYTES / 1024 / 1024} MB`, () => {
      expect(bytes(listFiles(dir).filter((f) => !is3D(f)))).toBeLessThan(MAX_THEME_BYTES);
    });

    it(`keeps its 3D board under ${MAX_3D_BYTES / 1024 / 1024} MB`, () => {
      expect(bytes(listFiles(dir).filter(is3D))).toBeLessThan(MAX_3D_BYTES);
    });

    it('uses every image it lists', () => {
      const used = new Set<string>([theme.points.dark.texture, theme.points.light.texture]);
      for (const l of Object.values(theme.layouts))
        for (const layer of l.layers) used.add(layer.image);
      expect(Object.keys(theme.images).filter((k) => !used.has(k))).toEqual([]);
    });
  });

  describe(`theme ${id}: contrast`, () => {
    const p = theme.palette;

    it('checker colors differ by at least 7:1', () => {
      const ratio = contrastRatio(theme.checkers.light.fill, theme.checkers.dark.fill);
      expect(ratio).toBeGreaterThanOrEqual(7);
      expect(theme.accessibility.checkerContrast).toBeCloseTo(ratio, 2);
    });

    for (const side of ['light', 'dark'] as const) {
      for (const tone of ['light', 'dark'] as const) {
        it(`${side} checker vs ${tone} point is at least 3:1 (fill or outline)`, () => {
          const point = theme.points[tone].fill;
          const best = Math.max(...outlineColors(theme, side).map((c) => contrastRatio(c, point)));
          expect(best).toBeGreaterThanOrEqual(3);
        });
      }

      it(`${side} checker vs the field is at least 3:1 (fill or outline)`, () => {
        // A light field (Olive Inlay) and a cream checker are close in fill,
        // and so are a dark field (Kafeneio Night) and an ebony checker. Then
        // the rim or the ring carries the contrast, as on points (palette.md).
        const field = p['board.field'] as string;
        const best = Math.max(...outlineColors(theme, side).map((c) => contrastRatio(c, field)));
        expect(best).toBeGreaterThanOrEqual(3);
      });

      it(`${side} checker outline is wide enough to carry the contrast`, () => {
        // The rim and the ring are what you see when the fill is close to the wood.
        const s = theme.checkers[side];
        expect(s.rim.width).toBeGreaterThanOrEqual(0.05);
        if (s.ring) expect(s.ring.width).toBeGreaterThanOrEqual(0.05);
      });
    }

    it('has one checker fill at least 3:1 from the field', () => {
      // One of the two checkers must stand out by its fill alone.
      const field = p['board.field'] as string;
      const best = Math.max(
        contrastRatio(theme.checkers.light.fill, field),
        contrastRatio(theme.checkers.dark.fill, field),
      );
      expect(best).toBeGreaterThanOrEqual(3);
    });

    it('highlights stand out from their halo by at least 3:1', () => {
      const { select, target } = theme.highlights;
      expect(contrastRatio(select.color, select.halo.color)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(target.color, target.halo.color)).toBeGreaterThanOrEqual(3);
    });

    for (const kind of ['select', 'target'] as const) {
      it(`${kind} highlight stands out from the field and both points by at least 3:1 (ring or halo)`, () => {
        // On a dark field (Kafeneio Night) the gold ring carries the contrast;
        // on a light field or a pale point the dark halo does.
        const h = theme.highlights[kind];
        const grounds = {
          field: p['board.field'] as string,
          'dark point': theme.points.dark.fill,
          'light point': theme.points.light.fill,
        };
        for (const [name, ground] of Object.entries(grounds)) {
          const best = Math.max(
            contrastRatio(h.color, ground),
            contrastRatio(h.halo.color, ground),
          );
          expect(best, name).toBeGreaterThanOrEqual(3);
        }
      });
    }

    it('text colors are at least 4.5:1 on their background', () => {
      // The count badge number, and the UI text tokens on the UI background.
      const { badge } = theme.checkers;
      expect(contrastRatio(badge.text, badge.fill)).toBeGreaterThanOrEqual(4.5);
      const bg = p['ui.bg'] as string;
      for (const token of ['ui.text', 'ui.textDim']) {
        const color = p[token];
        if (color !== undefined)
          expect(contrastRatio(color, bg), token).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('dice pips stand out from the face by at least 3:1', () => {
      expect(contrastRatio(theme.dice.pip, theme.dice.face)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(theme.dice.acePip, theme.dice.face)).toBeGreaterThanOrEqual(3);
    });
  });

  for (const layoutId of LAYOUT_IDS) {
    const layout = theme.layouts[layoutId];
    describe(`theme ${id}: layout ${layoutId}`, () => {
      const rects: [string, Rect][] = [
        ...layout.fields.map((r, i): [string, Rect] => [`field ${i}`, r]),
        ...layout.points.map((pt): [string, Rect] => [`point ${pt.index}`, pt.rect]),
        ['bar', layout.bar.rect],
        ['bar.player', layout.bar.player.rect],
        ['bar.opponent', layout.bar.opponent.rect],
        ['trays.player', layout.trays.player.rect],
        ['trays.opponent', layout.trays.opponent.rect],
        ['diceArea', layout.diceArea],
      ];

      it('keeps every rect inside 0..1', () => {
        for (const [name, r] of rects) expect(rectInsideUnit(r), name).toBe(true);
      });

      it('has points 1 to 24, once each', () => {
        expect(layout.points.map((pt) => pt.index).sort((a, b) => a - b)).toEqual(
          Array.from({ length: 24 }, (_, i) => i + 1),
        );
      });

      it('has no overlapping points', () => {
        for (const a of layout.points) {
          for (const b of layout.points) {
            if (a.index < b.index) {
              expect(rectsOverlap(a.rect, b.rect, EPS), `${a.index} / ${b.index}`).toBe(false);
            }
          }
        }
      });

      it('puts every point inside a field, and nothing else on a point', () => {
        for (const pt of layout.points) {
          expect(
            layout.fields.some((f) => inside(pt.rect, f)),
            `point ${pt.index}`,
          ).toBe(true);
          for (const [name, r] of rects.filter(
            ([n]) => n.startsWith('tray') || n.startsWith('bar'),
          )) {
            expect(rectsOverlap(pt.rect, r, EPS), `point ${pt.index} / ${name}`).toBe(false);
          }
        }
      });

      it('keeps the bar halves on the bar and the dice on a field', () => {
        expect(inside(layout.bar.player.rect, layout.bar.rect)).toBe(true);
        expect(inside(layout.bar.opponent.rect, layout.bar.rect)).toBe(true);
        expect(layout.fields.some((f) => inside(layout.diceArea, f))).toBe(true);
        for (const c of [...diceCenters(layout, 2), ...diceCenters(layout, 4)]) {
          expect(c.x > layout.diceArea.x && c.x < layout.diceArea.x + layout.diceArea.w).toBe(true);
          expect(c.y > layout.diceArea.y && c.y < layout.diceArea.y + layout.diceArea.h).toBe(true);
        }
      });

      it('gives facing points different woods', () => {
        for (let n = 1; n <= 12; n++) {
          expect(getPoint(layout, n).tone).not.toBe(getPoint(layout, 25 - n).tone);
        }
      });

      it('fits a checker across a point', () => {
        for (const pt of layout.points) {
          const breadth =
            pt.base === 'left' || pt.base === 'right' ? pt.rect.h / layout.aspectRatio : pt.rect.w;
          expect(2 * layout.checker.radius).toBeLessThanOrEqual(breadth + EPS);
        }
      });

      it('keeps every stack inside its point, with a count badge above 5', () => {
        expect(layout.checker.maxVisible).toBe(5);
        for (const pt of layout.points) {
          for (let n = 1; n <= 15; n++) {
            const s = stackCenters(layout, pt, n);
            expect(s.centers.length).toBe(Math.min(n, 5));
            expect(s.badge).toBe(n > 5 ? n : null);
            const r = layout.checker.radius;
            for (const c of s.centers) {
              const box = {
                x: c.x - r,
                y: c.y - r * layout.aspectRatio,
                w: 2 * r,
                h: 2 * r * layout.aspectRatio,
              };
              const along =
                pt.base === 'left' || pt.base === 'right'
                  ? box.x >= pt.rect.x - EPS && box.x + box.w <= pt.rect.x + pt.rect.w + EPS
                  : box.y >= pt.rect.y - EPS && box.y + box.h <= pt.rect.y + pt.rect.h + EPS;
              expect(along, `point ${pt.index}, ${n} checkers`).toBe(true);
            }
          }
        }
      });

      it('keeps full stacks on facing points apart', () => {
        for (let n = 1; n <= 12; n++) {
          const a = stackCenters(layout, getPoint(layout, n), 5).centers.at(-1);
          const b = stackCenters(layout, getPoint(layout, 25 - n), 5).centers.at(-1);
          expect(a && b && dist(layout, a, b) >= 2 * layout.checker.radius).toBe(true);
        }
      });

      it('fits 15 borne-off checkers in each tray', () => {
        for (const side of ['player', 'opponent'] as const) {
          const slot = layout.trays[side];
          const slices = trayRects(layout, slot, 15);
          expect(slices).toHaveLength(15);
          for (const r of slices) expect(inside(r, slot.rect), side).toBe(true);
        }
      });
    });
  }

  describe(`theme ${id}: orientation`, () => {
    const home = (l: LayoutId) => [1, 2, 3, 4, 5, 6].map((n) => getPoint(theme.layouts[l], n).rect);

    it('portrait-rotated: your home and tray are at the bottom-left', () => {
      const l = theme.layouts['portrait-rotated'];
      expect(l.orientation).toBe('portrait');
      expect(l.aspectRatio).toBeLessThan(1);
      for (const r of home('portrait-rotated')) {
        expect(r.x + r.w).toBeLessThanOrEqual(0.5 + EPS);
        expect(r.y).toBeGreaterThan(l.bar.rect.y);
        expect(l.trays.player.rect.y).toBeGreaterThanOrEqual(r.y + r.h - EPS);
      }
      expect(l.trays.player.rect.x).toBeLessThan(l.trays.opponent.rect.x);
      // Point 1 is the lowest point of your home; 12 and 13 sit at the top.
      expect(getPoint(l, 1).rect.y).toBeGreaterThan(getPoint(l, 6).rect.y);
      expect(getPoint(l, 12).rect.y).toBeLessThan(getPoint(l, 7).rect.y);
      expect(getPoint(l, 13).rect.y).toBe(getPoint(l, 12).rect.y);
    });

    // Settings → Home board: bottom left (#175) mirrors the slots but not the
    // art. The frame, fields, bar and trays must fit both ways.
    it('portrait-rotated: the art fits the mirrored layout', () => {
      expect(isMirrorSymmetric(theme.layouts['portrait-rotated'])).toBe(true);
    });

    it('portrait-rotated, mirrored: your home and tray are at the bottom-right', () => {
      const l = mirrorLayout(theme.layouts['portrait-rotated']);
      for (const n of [1, 2, 3, 4, 5, 6]) {
        const r = getPoint(l, n).rect;
        expect(r.x).toBeGreaterThanOrEqual(0.5 - EPS);
        expect(r.y).toBeGreaterThan(l.bar.rect.y);
      }
      expect(l.trays.player.rect.x).toBeGreaterThan(l.trays.opponent.rect.x);
      // Your hit checkers wait next to where they enter (points 19 to 24).
      expect(l.bar.player.rect.x).toBeLessThan(0.5);
      expect(getPoint(l, 24).rect.x).toBeLessThan(0.5);
    });

    for (const id of ['landscape', 'landscape-wide', 'landscape-deep'] as const) {
      it(`${id}: your home is bottom-right, trays on the right edge`, () => {
        const l = theme.layouts[id];
        expect(l.orientation).toBe('landscape');
        expect(l.aspectRatio).toBeGreaterThan(1);
        for (const r of home(id)) {
          expect(r.x).toBeGreaterThan(l.bar.rect.x);
          expect(r.y).toBeGreaterThanOrEqual(0.5 - EPS);
          expect(l.trays.player.rect.x).toBeGreaterThanOrEqual(r.x + r.w - EPS);
        }
        expect(l.trays.player.rect.y).toBeGreaterThan(l.trays.opponent.rect.y);
        expect(getPoint(l, 1).rect.x).toBeGreaterThan(getPoint(l, 6).rect.x);
      });

      // The classic board (#184) with Settings → Your home on the bottom left.
      // Its trays sit on one side, so the art is mirrored with the slots.
      it(`${id}, mirrored: your home is bottom-left, trays on the left edge, art mirrored`, () => {
        const l = mirrorLayout(theme.layouts[id]);
        expect(isMirrorSymmetric(theme.layouts[id])).toBe(false);
        expect(l.artMirrored).toBe(true);
        for (const n of [1, 2, 3, 4, 5, 6]) {
          const r = getPoint(l, n).rect;
          expect(r.x + r.w).toBeLessThan(l.bar.rect.x + EPS);
          expect(r.y).toBeGreaterThanOrEqual(0.5 - EPS);
          expect(l.trays.player.rect.x + l.trays.player.rect.w).toBeLessThanOrEqual(r.x + EPS);
        }
        expect(getPoint(l, 1).rect.x).toBeLessThan(getPoint(l, 6).rect.x);
      });
    }

    // The board on a phone on its side (#611): 10% longer, the same height,
    // and the checkers, bar and trays keep their size; the points get wider.
    it('landscape-wide: 10% longer than landscape, same checkers', () => {
      const classic = theme.layouts.landscape;
      const wide = theme.layouts['landscape-wide'];
      expect(wide.referenceSize.height).toBe(classic.referenceSize.height);
      expect(wide.referenceSize.width / classic.referenceSize.width).toBeCloseTo(1.1, 2);
      const pt = (l: typeof wide, v: number) => v * l.referenceSize.width;
      expect(pt(wide, wide.checker.radius)).toBeCloseTo(pt(classic, classic.checker.radius), 1);
      expect(pt(wide, wide.bar.rect.w)).toBeCloseTo(pt(classic, classic.bar.rect.w), 1);
      expect(pt(wide, wide.trays.player.rect.w)).toBeCloseTo(
        pt(classic, classic.trays.player.rect.w),
        1,
      );
      expect(pt(wide, getPoint(wide, 1).rect.w)).toBeGreaterThan(
        pt(classic, getPoint(classic, 1).rect.w) * 1.1,
      );
    });

    // The board on the open iPhone Duo (#659): as long as the classic board
    // and deeper. Checkers, bar, trays and the points' breadth keep their
    // size; the points get longer.
    it('landscape-deep: deeper than landscape, same length and checkers', () => {
      const classic = theme.layouts.landscape;
      const deep = theme.layouts['landscape-deep'];
      expect(deep.referenceSize.width).toBe(classic.referenceSize.width);
      expect(deep.referenceSize.height).toBeGreaterThan(classic.referenceSize.height * 1.05);
      expect(deep.aspectRatio).toBeLessThan(1.6);
      const pt = (l: typeof deep, v: number) => v * l.referenceSize.width;
      const ptY = (l: typeof deep, v: number) => v * l.referenceSize.height;
      expect(pt(deep, deep.checker.radius)).toBeCloseTo(pt(classic, classic.checker.radius), 1);
      expect(pt(deep, deep.bar.rect.w)).toBeCloseTo(pt(classic, classic.bar.rect.w), 1);
      expect(pt(deep, getPoint(deep, 1).rect.w)).toBeCloseTo(
        pt(classic, getPoint(classic, 1).rect.w),
        1,
      );
      expect(ptY(deep, getPoint(deep, 1).rect.h)).toBeGreaterThan(
        ptY(classic, getPoint(classic, 1).rect.h) * 1.05,
      );
    });
  });
}
