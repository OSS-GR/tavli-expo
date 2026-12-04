/**
 * Preview of 3D dice throws from several angles on Carved Walnut, with the
 * Blender sprites (`SpriteDieStill`): fast throws that hop the bar, slow ones
 * that bounce off it, and throws across and down the board. Each panel is the
 * whole board with a trail of ghosts. Writes to `docs/design/dice-throw/`:
 *
 * - `angles-trails.png`: six throws side by side, at 2x.
 * - `angles.gif`: the six throws played together, only if `ffmpeg` is installed.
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
import { getLayout, getTheme } from '@tavli/themes';
import type { ReactElement } from 'react';
import { expect, it } from 'vitest';

import { layoutBoard } from '@/features/board/boardModel';
import { checkerRadius, fitBoardWithShadow } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import { BoardScene } from '@/features/board/skia/BoardScene';
import { spinAt, spinPlan, type DieSpin } from '@/features/dice-throw/dieOrientation';
import { CARVED_WALNUT_SHEET, SpriteDieStill } from '@/features/dice-throw/SpriteDieArt';
import { boardThrowBox, throwBar, throwDieSize } from '@/features/dice-throw/throwField';
import { planThrow, sampleAt, swipeToThrow, type ThrowPlan } from '@/features/dice-throw/throwPath';

import { loadFont, loadSkia, loadThemeImages } from './render';

const OUT = path.resolve(__dirname, '../../../../docs/design/dice-throw');
const MAX_BYTES = 2500 * 1024;
const BOARD = { width: 280, height: 459 };
const LABEL_H = 34;
const GAP = 4;
const COLUMNS = 3;

/** A throw: the swipe direction and the finger speed (pt/s), with no touch point. */
interface Throw {
  name: string;
  swipe: { x: number; y: number };
  speed: number;
  seed: number;
}

const THROWS: Throw[] = [
  { name: 'Up and right', swipe: { x: 0.6, y: -1 }, speed: 900, seed: 184 },
  { name: 'Straight up, fast', swipe: { x: 0.05, y: -1 }, speed: 1200, seed: 7 },
  { name: 'Shallow, up and right', swipe: { x: 2.5, y: -1 }, speed: 825, seed: 11 },
  { name: 'Almost across, to the left', swipe: { x: -3.5, y: -1 }, speed: 825, seed: 33 },
  { name: 'Steep, up and left', swipe: { x: -0.35, y: -1 }, speed: 1150, seed: 52 },
  { name: 'Down the board', swipe: { x: 0.4, y: 1 }, speed: 1000, seed: 90 },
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

it('renders dice throws from several angles', async () => {
  await loadSkia();
  const theme = getTheme('carved-walnut');
  const layout = getLayout(theme, 'portrait-rotated');
  const geo = fitBoardWithShadow(layout, BOARD);
  const box = boardThrowBox(geo);
  const bar = throwBar(geo);
  const dieSize = throwDieSize(geo);
  const images = loadThemeImages(theme, 2);
  const font = loadFont(theme.checkers.badge.fontSize * checkerRadius(geo));
  const label = loadFont(11) ?? labelFont(11);
  const sprite = loadSprite();
  expect(sprite).not.toBeNull();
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
    const spins = spinPlan(plan, dieSize, values);
    // What each die did at the bar: hopped it, bounced off it, or never met it.
    const start0 = plan.dice.map((tr) => sampleAt(tr, plan.sampleMs, 0).y);
    const did = plan.dice.map((tr, i) => {
      if (!bar) return 'stayed';
      const below = (start0[i] ?? 0) > bar.to;
      let crossed = false;
      let touched = false;
      for (let ms = 0; ms <= plan.durationMs; ms += plan.sampleMs) {
        const y = sampleAt(tr, plan.sampleMs, ms).y;
        if (below ? y < bar.from : y > bar.to) crossed = true;
        if (below ? y - dieSize / 2 <= bar.to + 1 : y + dieSize / 2 >= bar.from - 1) touched = true;
      }
      return crossed ? 'hopped' : touched ? 'bounced off the bar' : 'stayed';
    });
    const note =
      did[0] === did[1]
        ? `Both ${did[0]} · ${values.join('-')}`
        : `One ${did[0]}, one ${did[1]} · ${values.join('-')}`;
    console.log(`${t.name}: ${note}, ${Math.round(plan.durationMs)} ms`);
    return { ...t, plan, spins, note };
  });

  const dice = (plan: ThrowPlan, spins: readonly DieSpin[], ms: number, opacity = 1) =>
    plan.dice.map((track, i) => {
      const p = sampleAt(track, plan.sampleMs, ms);
      return (
        <Group
          key={`${i}-${ms}`}
          opacity={opacity}
          transform={[{ translateX: p.x }, { translateY: p.y }, { scale: p.scale }]}>
          <SpriteDieStill
            sheet={CARVED_WALNUT_SHEET}
            image={sprite as SkImage}
            style={theme.dice}
            size={dieSize}
            faces={spins[i]?.faces ?? []}
            pipTurns={spins[i]?.pipTurns ?? []}
            q={spinAt(spins[i] as DieSpin, plan.sampleMs, ms)}
          />
        </Group>
      );
    });

  /** One panel: the board, the dice at `ms`, ghosts along the way if `trail`. */
  const panel = (run: (typeof runs)[number], ms: number, trail: boolean): ReactElement => {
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
          color={theme.palette['ui.bg'] ?? '#000000'}
        />
        <BoardScene theme={theme} geo={geo} images={images} picture={picture} font={font}>
          {ghosts.map((t) => (
            <Group key={t}>{dice(plan, spins, t, 0.28)}</Group>
          ))}
          {dice(plan, spins, ms)}
        </BoardScene>
        <Rect x={0} y={BOARD.height} width={BOARD.width} height={LABEL_H} color="#1b120c" />
        {label ? (
          <>
            <Text x={8} y={BOARD.height + 14} text={run.name} font={label} color="#f2e6d0" />
            <Text x={8} y={BOARD.height + 28} text={run.note} font={label} color="#bfa987" />
          </>
        ) : null}
      </Group>
    );
  };

  const rows = Math.ceil(runs.length / COLUMNS);
  const W = COLUMNS * BOARD.width + (COLUMNS - 1) * GAP;
  const H = rows * (BOARD.height + LABEL_H) + (rows - 1) * GAP;
  const grid = (at: (run: (typeof runs)[number]) => number, trail: boolean) => (
    <>
      <Fill color="#1b120c" />
      {runs.map((run, i) => (
        <Group
          key={run.name}
          transform={[
            { translateX: (i % COLUMNS) * (BOARD.width + GAP) },
            { translateY: Math.floor(i / COLUMNS) * (BOARD.height + LABEL_H + GAP) },
          ]}>
          {panel(run, at(run), trail)}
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
  const trails = await png(
    2,
    grid((run) => run.plan.durationMs, true),
  );
  const trailsFile = path.join(OUT, 'angles-trails.png');
  fs.writeFileSync(trailsFile, trails);
  console.log(`${trailsFile}: ${Math.round(trails.length / 1024)} KB`);
  expect(trails.length).toBeLessThan(MAX_BYTES * 2);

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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tavli-angles-'));
  for (const [i, ms] of times.entries()) {
    const bytes = await png(
      1,
      grid((run) => Math.min(ms, run.plan.durationMs), false),
    );
    fs.writeFileSync(path.join(tmp, `f${String(i).padStart(4, '0')}.png`), bytes);
  }
  const gifFile = path.join(OUT, 'angles.gif');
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
  expect(gifBytes).toBeLessThan(MAX_BYTES * 2);
});
