/**
 * Before and after: the same throws on Walnut Kafeneio with today's flat
 * dice (`DieBody` + `DiePips`, turned in 2D) and on Carved Walnut with the
 * 3D dice drawn from the Blender sprites (`SpriteDieStill`). Both boards
 * share the geometry, so each throw is the same plan on both. Writes to
 * `docs/design/dice-throw/`:
 *
 * - `before-after.png`: each throw at rest with a trail of ghosts, at 2x.
 * - `before-after.gif`: the throws played side by side, only if `ffmpeg` is installed.
 *
 * Run: `pnpm --filter @tavli/mobile screenshots`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  Fill,
  Group,
  Rect,
  Text,
  drawOffscreen,
  getSkiaExports,
  makeOffscreenSurface,
} from '@shopify/react-native-skia/lib/commonjs/headless';
import type { SkFont, SkImage } from '@shopify/react-native-skia';
import { createSeededRng, rollDice } from '@tavli/engine';
import { getLayout, getTheme, type ThemeManifest } from '@tavli/themes';
import type { ReactElement } from 'react';
import { expect, it } from 'vitest';

import { layoutBoard } from '@/features/board/boardModel';
import { checkerRadius, fitBoardWithShadow } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import { BoardScene, type BoardImages } from '@/features/board/skia/BoardScene';
import { DieBody, DiePips } from '@/features/board/skia/DieShape';
import { spinAt, spinPlan, type DieSpin } from '@/features/dice-throw/dieOrientation';
import { CARVED_WALNUT_SHEET, SpriteDieStill } from '@/features/dice-throw/SpriteDieArt';
import { boardThrowBox, throwBar, throwDieSize } from '@/features/dice-throw/throwField';
import { planThrow, sampleAt, swipeToThrow, type ThrowPlan } from '@/features/dice-throw/throwPath';

import { loadFont, loadSkia, loadThemeImages } from './render';

const OUT = path.resolve(__dirname, '../../../../docs/design/dice-throw');
const MAX_BYTES = 5000 * 1024;
const BOARD = { width: 280, height: 459 };
const LABEL_H = 34;
const GAP = 4;
/** A wider gap between the two throws. */
const PAIR_GAP = 16;

const THROWS = [
  { name: 'Up and right', swipe: { x: 0.6, y: -1 }, speed: 900, seed: 184 },
  { name: 'Shallow: one die trips on the bar', swipe: { x: 2.5, y: -1 }, speed: 825, seed: 11 },
];

function loadSprite(): SkImage | null {
  const { Skia } = getSkiaExports();
  const file = path.resolve(__dirname, '../../assets/dice/carved-walnut.webp');
  return Skia.Image.MakeImageFromEncoded(
    Skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
}

/** The labels need a font; `loadFont` knows Linux paths only, so try the Mac's too. */
function labelFont(size: number): SkFont | null {
  const file = ['/System/Library/Fonts/Supplemental/Arial Bold.ttf'].find((f) => fs.existsSync(f));
  if (file === undefined) return null;
  const { Skia } = getSkiaExports();
  const face = Skia.Typeface.MakeFreeTypeFaceFromData(
    Skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
  return face ? Skia.Font(face, size) : null;
}

interface Look {
  title: string;
  theme: ThemeManifest;
  images: BoardImages;
  font: SkFont | null;
  /** The 3D sprite dice, or `null` for today's flat dice. */
  sprite: SkImage | null;
}

it('renders the before and after of the board and the throw', async () => {
  await loadSkia();
  const before = getTheme('walnut-kafeneio');
  const after = getTheme('carved-walnut');
  const layout = getLayout(after, 'portrait-rotated');
  const geo = fitBoardWithShadow(layout, BOARD);
  const box = boardThrowBox(geo);
  const bar = throwBar(geo);
  const dieSize = throwDieSize(geo);
  const badge = before.checkers.badge.fontSize * checkerRadius(geo);
  const label = loadFont(11) ?? labelFont(11);
  const sprite = loadSprite();
  expect(sprite).not.toBeNull();
  const looks: Look[] = [
    {
      title: 'Before: Walnut Kafeneio, flat dice',
      theme: before,
      images: loadThemeImages(before, 2),
      font: loadFont(badge),
      sprite: null,
    },
    {
      title: 'After: Carved Walnut, 3D dice',
      theme: after,
      images: loadThemeImages(after, 2),
      font: loadFont(badge),
      sprite,
    },
  ];
  const picture = layoutBoard(geo, SAMPLE_POSITIONS.midgame, {
    viewer: 'white',
    direction: SAMPLE_DIRECTIONS.midgame,
  });

  const runs = THROWS.map((t) => {
    const values = rollDice(createSeededRng(t.seed));
    const length = Math.hypot(t.swipe.x, t.swipe.y);
    const velocity = { x: (t.swipe.x / length) * t.speed, y: (t.swipe.y / length) * t.speed };
    const start = swipeToThrow(undefined, velocity, velocity, box, dieSize, bar);
    const tilt = layout.dice.tilt;
    const plan = planThrow({ box, bar, start, dieSize, values, tilts: [tilt[0], tilt[1]] });
    return { ...t, values, plan, spins: spinPlan(plan, dieSize, values) };
  });

  const dice = (
    look: Look,
    plan: ThrowPlan,
    spins: readonly DieSpin[],
    ms: number,
    opacity = 1,
  ): ReactElement[] =>
    plan.dice.map((track, i) => {
      const p = sampleAt(track, plan.sampleMs, ms);
      if (look.sprite === null) {
        return (
          <Group
            key={`${i}-${ms}`}
            opacity={opacity}
            transform={[
              { translateX: p.x },
              { translateY: p.y },
              { rotate: p.angle },
              { scale: p.scale },
            ]}>
            <DieBody style={look.theme.dice} size={dieSize} />
            <DiePips style={look.theme.dice} size={dieSize} value={p.face} />
          </Group>
        );
      }
      return (
        <Group
          key={`${i}-${ms}`}
          opacity={opacity}
          transform={[{ translateX: p.x }, { translateY: p.y }, { scale: p.scale }]}>
          <SpriteDieStill
            sheet={CARVED_WALNUT_SHEET}
            image={look.sprite}
            style={look.theme.dice}
            size={dieSize}
            faces={spins[i]?.faces ?? []}
            pipTurns={spins[i]?.pipTurns ?? []}
            q={spinAt(spins[i] as DieSpin, plan.sampleMs, ms)}
          />
        </Group>
      );
    });

  const panel = (
    look: Look,
    run: (typeof runs)[number],
    ms: number,
    trail: boolean,
  ): ReactElement => {
    const { plan, spins } = run;
    const ghosts: number[] = [];
    if (trail) for (let t = 0; t < ms - 1; t += plan.sampleMs * 7) ghosts.push(t);
    return (
      <Group clip={{ x: 0, y: 0, width: BOARD.width, height: BOARD.height + LABEL_H }}>
        <Rect
          x={0}
          y={0}
          width={BOARD.width}
          height={BOARD.height + LABEL_H}
          color={look.theme.palette['ui.bg'] ?? '#000000'}
        />
        <BoardScene
          theme={look.theme}
          geo={geo}
          images={look.images}
          picture={picture}
          font={look.font}>
          {ghosts.map((t) => (
            <Group key={t}>{dice(look, plan, spins, t, 0.28)}</Group>
          ))}
          {dice(look, plan, spins, ms)}
        </BoardScene>
        <Rect x={0} y={BOARD.height} width={BOARD.width} height={LABEL_H} color="#1b120c" />
        {label ? (
          <>
            <Text x={8} y={BOARD.height + 14} text={look.title} font={label} color="#f2e6d0" />
            <Text
              x={8}
              y={BOARD.height + 28}
              text={`${run.name} · ${run.values.join('-')}`}
              font={label}
              color="#bfa987"
            />
          </>
        ) : null}
      </Group>
    );
  };

  // One row: before | after for the first throw, then before | after for the second.
  const cells = runs.flatMap((run) => looks.map((look) => ({ run, look })));
  const xOf = (i: number) => i * (BOARD.width + GAP) + Math.floor(i / 2) * (PAIR_GAP - GAP);
  const W = xOf(cells.length - 1) + BOARD.width;
  const H = BOARD.height + LABEL_H;
  const row = (at: (run: (typeof runs)[number]) => number, trail: boolean) => (
    <>
      <Fill color="#1b120c" />
      {cells.map(({ run, look }, i) => (
        <Group key={i} transform={[{ translateX: xOf(i) }]}>
          {panel(look, run, at(run), trail)}
        </Group>
      ))}
    </>
  );

  async function png(scale: number, element: ReactElement): Promise<Buffer> {
    const surface = makeOffscreenSurface(W * scale, H * scale);
    const image = await drawOffscreen(surface, <Group transform={[{ scale }]}>{element}</Group>);
    return Buffer.from(image.encodeToBase64(), 'base64');
  }

  fs.mkdirSync(OUT, { recursive: true });
  const still = await png(
    2,
    row((run) => run.plan.durationMs, true),
  );
  const stillFile = path.join(OUT, 'before-after.png');
  fs.writeFileSync(stillFile, still);
  console.log(`${stillFile}: ${Math.round(still.length / 1024)} KB`);
  expect(still.length).toBeLessThan(MAX_BYTES);

  let ffmpeg = true;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    ffmpeg = false;
  }
  if (!ffmpeg) return;
  const sampleMs = runs[0]!.plan.sampleMs;
  const longest = Math.max(...runs.map((r) => r.plan.durationMs));
  const times: number[] = [];
  for (let ms = 0; ms < longest; ms += sampleMs * 2) times.push(ms);
  for (let k = 0; k < 40; k++) times.push(longest);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tavli-before-after-'));
  for (const [i, ms] of times.entries()) {
    const bytes = await png(
      1,
      row((run) => Math.min(ms, run.plan.durationMs), false),
    );
    fs.writeFileSync(path.join(tmp, `f${String(i).padStart(4, '0')}.png`), bytes);
  }
  const gifFile = path.join(OUT, 'before-after.gif');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-framerate',
      '30',
      '-i',
      path.join(tmp, 'f%04d.png'),
      '-vf',
      'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
      gifFile,
    ],
    { stdio: 'inherit' },
  );
  fs.rmSync(tmp, { recursive: true, force: true });
  const gifBytes = fs.statSync(gifFile).size;
  console.log(`${gifFile}: ${Math.round(gifBytes / 1024)} KB, ${times.length} frames`);
  expect(gifBytes).toBeLessThan(MAX_BYTES);
});
