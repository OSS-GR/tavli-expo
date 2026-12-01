/**
 * Dev only: the 3D board try-out (owner, 2026-12-01). The Carved Walnut box,
 * 3D checkers and 3D dice in a real 3D engine (three.js on expo-gl) with a
 * shadow map: drag any checker to see it lift and cast its shadow live, roll
 * the dice, set the sun with the dial or let it go round, and see the board
 * alone as in a game (Full view). See docs/design/board-3d-engine.md.
 */
import { rollDice, type BoardState } from '@tavli/engine';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { ActionButton } from '@/components/ActionButton';
import { SegmentedControl } from '@/components/settings/SegmentedControl';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';
import type { ThrowStart } from '@/features/dice-throw/throwPath';
import { useAnnouncement } from '@/features/game/useAnnouncement';
import { createLocalRng } from '@/services';

import { BOARD_SUN, type CameraMode } from './board3d';
import { Board3DView } from './Board3DView';
import { SunDial, type Sun } from './SunDial';

const VIEW = { viewer: 'white', direction: SAMPLE_DIRECTIONS.start } as const;
type Quality = 'full' | 'light';
type Roll = { key: number; values: readonly [number, number]; start: ThrowStart | null };

/** The Portes start. `sandboxMove` makes a new board each move, so the sample stays as it is. */
const start = (): BoardState => SAMPLE_POSITIONS.start;

export function Board3DScreen() {
  const { t } = useTranslation();
  const [board, setBoard] = useState<BoardState>(start);
  const [camera, setCamera] = useState<CameraMode>('top');
  const [sun, setSun] = useState<Sun>(BOARD_SUN);
  const [playing, setPlaying] = useState(false);
  const [quality, setQuality] = useState<Quality>('full');
  const [roll, setRoll] = useState<Roll | null>(null);
  const [full, setFull] = useState(false);
  // The game's dice: the injected RNG rolls first, the throw only shows it.
  const [rng] = useState(createLocalRng);
  const [rolled, setRolled] = useState<Roll | null>(null);
  useAnnouncement(
    rolled
      ? t('dev.board.throw.result', { first: rolled.values[0], second: rolled.values[1] })
      : null,
    rolled ? `board3d-roll-${rolled.key}` : undefined,
  );

  const throwDice = (start: ThrowStart | null = null) => {
    const dice = rollDice(rng);
    setRoll((r) => ({ key: (r?.key ?? 0) + 1, values: [dice[0], dice[1]], start }));
  };
  const rollNow = useRef(roll);
  useEffect(() => {
    rollNow.current = roll;
  }, [roll]);
  const onRolled = useCallback((key: number) => {
    if (rollNow.current?.key === key) setRolled(rollNow.current);
  }, []);
  const onSunMoved = useCallback((s: Sun) => setSun(s), []);
  const onFreeView = useCallback(() => setCamera('free'), []);
  const reset = () => {
    setBoard(start());
    setRoll(null);
    setRolled(null);
  };

  return (
    <View style={[styles.root, full && styles.rootFull]}>
      <Stack.Screen options={{ headerShown: !full, title: t('dev.board3d.title') }} />
      <View style={styles.board}>
        <Board3DView
          board={board}
          view={VIEW}
          camera={camera}
          sun={sun}
          sunPlaying={playing}
          onSunMoved={onSunMoved}
          roll={roll}
          onThrowAsked={throwDice}
          onRolled={onRolled}
          onFreeView={onFreeView}
          lowPower={quality === 'light'}
          onMove={setBoard}
          testID="board3d"
        />
      </View>
      {full ? (
        <View style={styles.fullBar}>
          <View style={styles.grow}>
            <ActionButton
              testID="board3d-roll"
              label={t('dev.board3d.roll')}
              onPress={() => throwDice()}
            />
          </View>
          <ActionButton
            testID="board3d-exit-full"
            kind="secondary"
            label={t('dev.board3d.exitFull')}
            onPress={() => setFull(false)}
          />
        </View>
      ) : (
        <View style={styles.controls}>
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
            </View>
          </View>
          <View style={styles.buttons}>
            <View style={styles.grow}>
              <ActionButton
                testID="board3d-roll"
                size="small"
                label={t('dev.board3d.roll')}
                onPress={() => throwDice()}
              />
            </View>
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
                label={t('dev.board3d.reset')}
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
  controls: { gap: 10, padding: 12 },
  sunRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sunButtons: { width: 150, gap: 8 },
  buttons: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  hint: { color: theme.colors.textDim, fontSize: 14, textAlign: 'center' },
  fullBar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
}));
