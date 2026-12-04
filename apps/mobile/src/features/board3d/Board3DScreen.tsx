/**
 * Dev only: the 3D board try-out (owner, 2026-12-01). The Carved Walnut box,
 * 3D checkers and 3D dice in a real 3D engine (three.js on expo-gl) with a
 * shadow map. Two modes:
 *
 * - Sandbox: drag any checker anywhere (`sandboxMove`), throw the dice.
 * - Play: a real Portes game, both sides on this phone (`useGame3D`): roll,
 *   tap a checker to light its moves, tap or drag it there, Undo, Confirm.
 *
 * Set the sun with the dial or let it go round, pick the wood's finish, look
 * from any angle (two fingers), and see the board alone as in a game (Full
 * view). See docs/design/board-3d-engine.md.
 */
import { rollDice, type BoardState, type PlayerId } from '@tavli/engine';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { ActionButton } from '@/components/ActionButton';
import { SegmentedControl } from '@/components/settings/SegmentedControl';
import { BOARD_RENDERERS } from '@/features/board/boardRenderer';
import { settingsStore, useSettings } from '@/features/settings/store';
import { countIn, layoutBoard, topCheckerKey, type BoardView } from '@/features/board/boardModel';
import { useBoardTheme } from '@/features/board/boardTheme';
import { hitAreas, hitTest, type Slot } from '@/features/board/geometry';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import type { ThrowStart } from '@/features/dice-throw/throwPath';
import { useAnnouncement } from '@/features/game/useAnnouncement';
import { createLocalRng } from '@/services';

import type { Board3DStats, CameraMode, WoodFinish } from './board3d';
import { Board3DView, type BoardPoint, type BoardTouch } from './Board3DView';
import { SpeedReadout } from './SpeedReadout';
import { BOARD3D_GEO } from './geometry3d';
import { landingFeel, playFeel } from './moveFeel';
import { sandboxMove } from './sandbox';
import { SunDial, type Sun } from './SunDial';
import { useGame3D } from './useGame3D';

const SANDBOX_VIEW: BoardView = { viewer: 'white', direction: SAMPLE_DIRECTIONS.start };
const SANDBOX_AREAS = hitAreas(BOARD3D_GEO);
type Mode = 'sandbox' | 'play';
type Quality = 'full' | 'light';
type Roll = { key: number; values: readonly [number, number]; start: ThrowStart | null };

/**
 * The owner's pick (2026-12-01): the sun starts at the bottom left, 51° up,
 * and goes round once in 5 minutes (`SUN_TURN`). The dial's bottom left is
 * the player's left.
 */
const DEFAULT_SUN: Sun = { azimuth: (3 * Math.PI) / 4, elevation: (51 * Math.PI) / 180 };

/** The Portes start. `sandboxMove` makes a new board each move, so the sample stays as it is. */
const start = (): BoardState => SAMPLE_POSITIONS.start;

export function Board3DScreen() {
  const { t } = useTranslation();
  // Which board the games draw (a dev build only, ADR-0012).
  const renderer = useSettings((st) => st.boardRenderer);
  const [mode, setMode] = useState<Mode>('play');
  const [board, setBoard] = useState<BoardState>(start);
  const [camera, setCamera] = useState<CameraMode>('top');
  const [sun, setSun] = useState<Sun>(DEFAULT_SUN);
  const [playing, setPlaying] = useState(true);
  const [quality, setQuality] = useState<Quality>('full');
  const [finish, setFinish] = useState<WoodFinish>('matte');
  const [roll, setRoll] = useState<Roll | null>(null);
  const [full, setFull] = useState(false);
  /** The speed readout: on, its numbers, and a key that starts them again. */
  const [speedOn, setSpeedOn] = useState(false);
  const [stats, setStats] = useState<Board3DStats | null>(null);
  const [statsKey, setStatsKey] = useState(0);
  const onStats = useCallback((s: Board3DStats) => setStats(s), []);
  // The game's dice: the injected RNG rolls first, the throw only shows it.
  const [rng] = useState(createLocalRng);
  const theme = useBoardTheme();
  const game = useGame3D(rng, theme);
  const [rolled, setRolled] = useState<Roll | null>(null);
  useAnnouncement(
    rolled
      ? t('dev.board.throw.result', { first: rolled.values[0], second: rolled.values[1] })
      : null,
    rolled ? `board3d-roll-${rolled.key}` : undefined,
  );

  const throwDice = (start: ThrowStart | null = null) => {
    const values = mode === 'play' ? game.roll() : rollDice(rng);
    if (!values) return;
    setRoll((r) => ({ key: (r?.key ?? 0) + 1, values: [values[0], values[1]], start }));
  };
  const rollNow = useRef(roll);
  useEffect(() => {
    rollNow.current = roll;
  }, [roll]);
  const { rolled: gameRolled } = game;
  const onRolled = useCallback(
    (key: number) => {
      if (rollNow.current?.key === key) setRolled(rollNow.current);
      gameRolled();
    },
    [gameRolled],
  );
  const onSunMoved = useCallback((s: Sun) => setSun(s), []);
  const onFreeView = useCallback(() => setCamera('free'), []);

  // The sandbox: any checker anywhere, a normal landing sound.
  const sandboxDrag = useRef<{ from: Slot; owner: PlayerId } | null>(null);
  const sandboxTouch = useMemo<BoardTouch>(() => {
    const slotAt = (at: BoardPoint) => hitTest(SANDBOX_AREAS, at.x, at.y);
    return {
      pick: (at) => {
        const from = slotAt(at);
        if (!from || from.kind === 'tray') return null;
        const key = topCheckerKey(BOARD3D_GEO, from, countIn(board, from, SANDBOX_VIEW));
        const owner = key
          ? layoutBoard(BOARD3D_GEO, board, SANDBOX_VIEW).checkers.find((c) => c.key === key)?.owner
          : undefined;
        if (!key || !owner) return null;
        sandboxDrag.current = { from, owner };
        return key;
      },
      drop: (at) => {
        const d = sandboxDrag.current;
        sandboxDrag.current = null;
        const to = at ? slotAt(at) : null;
        const next = d && to ? sandboxMove(board, d.from, to, d.owner, SANDBOX_VIEW) : null;
        if (!next) return false;
        playFeel(landingFeel(1));
        setBoard(next);
        return true;
      },
      cancel: () => {
        sandboxDrag.current = null;
      },
      tap: () => false,
      canThrow: () => true,
    };
  }, [board]);

  const reset = () => {
    if (mode === 'play') game.restart();
    else setBoard(start());
    setRoll(null);
    setRolled(null);
  };
  const switchMode = (next: Mode) => {
    setMode(next);
    setRoll(null);
    setRolled(null);
  };

  const side = (p: 'white' | 'black') => t(`dev.board3d.sides.${p}`);
  const status =
    mode !== 'play'
      ? null
      : game.flow.phase === 'game-over'
        ? t('dev.board3d.status.won', { side: side(game.flow.result?.winner ?? game.mover) })
        : game.flow.phase === 'awaiting-roll'
          ? t('dev.board3d.status.toRoll', { side: side(game.mover) })
          : game.canConfirm
            ? t('dev.board3d.status.toConfirm', { side: side(game.mover) })
            : t('dev.board3d.status.toMove', { side: side(game.mover) });
  // A finished game shows its last board.
  const shown = mode === 'play' ? game.board : board;
  const playDice = useMemo(
    () => (mode === 'play' ? { views: game.dice, split: game.split } : undefined),
    [mode, game.dice, game.split],
  );
  const borneOff = mode === 'play' && countIn(shown, { kind: 'tray', side: 'player' }, game.view);

  const playButtons = (
    <>
      {game.canConfirm ? (
        <View style={styles.grow}>
          <ActionButton
            testID="board3d-confirm"
            size="small"
            label={t('dev.board3d.confirm')}
            onPress={game.confirm}
          />
        </View>
      ) : (
        <View style={styles.grow}>
          <ActionButton
            testID="board3d-roll"
            size="small"
            disabled={!game.canRoll}
            label={t('dev.board3d.roll')}
            onPress={() => throwDice()}
          />
        </View>
      )}
      <View style={styles.grow}>
        <ActionButton
          testID="board3d-undo"
          kind="secondary"
          size="small"
          disabled={!game.canUndo}
          label={t('dev.board3d.undo')}
          onPress={game.undo}
        />
      </View>
    </>
  );

  return (
    <View style={[styles.root, full && styles.rootFull]}>
      <Stack.Screen options={{ headerShown: !full, title: t('dev.board3d.title') }} />
      <View style={styles.board}>
        <Board3DView
          theme={theme}
          board={shown}
          view={mode === 'play' ? game.view : SANDBOX_VIEW}
          camera={camera}
          sun={sun}
          sunPlaying={playing}
          onSunMoved={onSunMoved}
          roll={roll}
          onThrowAsked={throwDice}
          onRolled={onRolled}
          onFreeView={onFreeView}
          lowPower={quality === 'light'}
          finish={finish}
          touch={mode === 'play' ? game.touch : sandboxTouch}
          marks={mode === 'play' ? game.marks : undefined}
          dice={playDice}
          onStats={speedOn ? onStats : undefined}
          statsKey={statsKey}
          testID="board3d"
        />
        {speedOn ? (
          <SpeedReadout
            stats={stats}
            onReset={() => {
              setStats(null);
              setStatsKey((k) => k + 1);
            }}
          />
        ) : null}
      </View>
      {status ? (
        <Text style={styles.status} testID="board3d-status">
          {status}
          {borneOff ? ` · ${t('dev.board3d.status.off', { count: borneOff })}` : ''}
        </Text>
      ) : null}
      {full ? (
        <View style={styles.fullBar}>
          {mode === 'play' ? (
            playButtons
          ) : (
            <View style={styles.grow}>
              <ActionButton
                testID="board3d-roll"
                label={t('dev.board3d.roll')}
                onPress={() => throwDice()}
              />
            </View>
          )}
          <ActionButton
            testID="board3d-exit-full"
            kind="secondary"
            size="small"
            label={t('dev.board3d.exitFull')}
            onPress={() => setFull(false)}
          />
        </View>
      ) : (
        <View style={styles.controls}>
          <SegmentedControl
            testID="board3d-renderer"
            label={t('dev.board3d.renderer')}
            value={renderer}
            onChange={(value) => settingsStore.getState().setSetting('boardRenderer', value)}
            options={BOARD_RENDERERS.map((value) => ({
              value,
              label: t(`dev.board3d.renderers.${value}`),
            }))}
          />
          <SegmentedControl
            testID="board3d-mode"
            label={t('dev.board3d.mode')}
            value={mode}
            onChange={switchMode}
            options={(['play', 'sandbox'] as const).map((value) => ({
              value,
              label: t(`dev.board3d.modes.${value}`),
            }))}
          />
          <SegmentedControl
            testID="board3d-camera"
            label={t('dev.board3d.camera')}
            value={camera}
            onChange={setCamera}
            options={(['top', 'tilt', 'seat', 'free'] as const).map((value) => ({
              value,
              label: t(`dev.board3d.cameras.${value}`),
            }))}
          />
          {camera === 'free' ? <Text style={styles.hint}>{t('dev.board3d.freeHint')}</Text> : null}
          <View style={styles.sunRow}>
            <View style={styles.grow}>
              <SunDial
                testID="board3d-sun-dial"
                label={t('dev.board3d.light')}
                sun={sun}
                onChange={(s) => {
                  setPlaying(false);
                  setSun(s);
                }}
              />
            </View>
            <View style={styles.sunButtons}>
              <ActionButton
                testID="board3d-sun-play"
                kind="secondary"
                size="small"
                label={t(playing ? 'dev.board3d.pause' : 'dev.board3d.play')}
                onPress={() => setPlaying((p) => !p)}
              />
              <SegmentedControl
                testID="board3d-quality"
                label={t('dev.board3d.quality')}
                value={quality}
                onChange={setQuality}
                options={(['full', 'light'] as const).map((value) => ({
                  value,
                  label: t(`dev.board3d.qualities.${value}`),
                }))}
              />
              <ActionButton
                testID="board3d-speed-toggle"
                kind="secondary"
                size="small"
                label={t(speedOn ? 'dev.board3d.speedHide' : 'dev.board3d.speedShow')}
                onPress={() => {
                  setStats(null);
                  setSpeedOn((on) => !on);
                }}
              />
            </View>
          </View>
          <SegmentedControl
            testID="board3d-finish"
            label={t('dev.board3d.finish')}
            value={finish}
            onChange={setFinish}
            options={(['matte', 'satin', 'gloss'] as const).map((value) => ({
              value,
              label: t(`dev.board3d.finishes.${value}`),
            }))}
          />
          <View style={styles.buttons}>
            {mode === 'play' ? (
              playButtons
            ) : (
              <View style={styles.grow}>
                <ActionButton
                  testID="board3d-roll"
                  size="small"
                  label={t('dev.board3d.roll')}
                  onPress={() => throwDice()}
                />
              </View>
            )}
            <View style={styles.grow}>
              <ActionButton
                testID="board3d-full"
                kind="secondary"
                size="small"
                label={t('dev.board3d.fullView')}
                onPress={() => setFull(true)}
              />
            </View>
            <View style={styles.grow}>
              <ActionButton
                kind="secondary"
                size="small"
                label={t(mode === 'play' ? 'dev.board3d.newGame' : 'dev.board3d.reset')}
                onPress={reset}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingLeft: rt.insets.left,
    paddingRight: rt.insets.right,
    paddingBottom: rt.insets.bottom,
  },
  rootFull: { paddingTop: rt.insets.top },
  board: { flex: 1 },
  controls: { gap: 8, padding: 12 },
  sunRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sunButtons: { width: 150, gap: 8 },
  buttons: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  hint: { color: theme.colors.textDim, fontSize: 14, textAlign: 'center' },
  status: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    paddingTop: 6,
  },
  fullBar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
}));
