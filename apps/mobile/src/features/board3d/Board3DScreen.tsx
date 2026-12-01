/**
 * Dev only: the 3D board try-out (owner, 2026-12-01). The Carved Walnut box
 * and 3D checkers in a real 3D engine (three.js on expo-gl) with a shadow
 * map: drag any checker to see it lift and cast its shadow live; change the
 * view; make the sun go round. See docs/design/board-3d-engine.md.
 */
import type { BoardState } from '@tavli/engine';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { ActionButton } from '@/components/ActionButton';
import { SegmentedControl } from '@/components/settings/SegmentedControl';
import { SAMPLE_DIRECTIONS, SAMPLE_POSITIONS } from '@/features/board/positions';

import type { CameraMode } from './board3d';
import { Board3DView } from './Board3DView';

const VIEW = { viewer: 'white', direction: SAMPLE_DIRECTIONS.start } as const;
type Sun = 'still' | 'moving';
type Quality = 'full' | 'light';

/** The Portes start. `sandboxMove` makes a new board each move, so the sample stays as it is. */
const start = (): BoardState => SAMPLE_POSITIONS.start;

export function Board3DScreen() {
  const { t } = useTranslation();
  const [board, setBoard] = useState<BoardState>(start);
  const [camera, setCamera] = useState<CameraMode>('top');
  const [sun, setSun] = useState<Sun>('still');
  const [quality, setQuality] = useState<Quality>('full');

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: true, title: t('dev.board3d.title') }} />
      <View style={styles.board}>
        <Board3DView
          board={board}
          view={VIEW}
          camera={camera}
          sunMoving={sun === 'moving'}
          lowPower={quality === 'light'}
          onMove={setBoard}
          testID="board3d"
        />
      </View>
      <View style={styles.controls}>
        <SegmentedControl
          testID="board3d-camera"
          label={t('dev.board3d.camera')}
          value={camera}
          onChange={setCamera}
          options={(['top', 'tilt', 'seat'] as const).map((value) => ({
            value,
            label: t(`dev.board3d.cameras.${value}`),
          }))}
        />
        <SegmentedControl
          testID="board3d-sun"
          label={t('dev.board3d.sun')}
          value={sun}
          onChange={setSun}
          options={(['still', 'moving'] as const).map((value) => ({
            value,
            label: t(`dev.board3d.suns.${value}`),
          }))}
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
          kind="secondary"
          size="small"
          label={t('dev.board3d.reset')}
          onPress={() => setBoard(start())}
        />
      </View>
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
  board: { flex: 1 },
  controls: { gap: 10, padding: 12 },
}));
