/**
 * The speed readout of the 3D board try-out (owner, 2026-12-02: measure on
 * a phone before the 3D board goes into the game). It shows what
 * `Board3D.readStats` reports; a tap starts the numbers again.
 */
import { useTranslation } from 'react-i18next';
import { Pressable, Text } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { Board3DStats } from './board3d';

const ms = (value: number) => value.toFixed(1);

export function SpeedReadout({
  stats,
  onReset,
}: {
  stats: Board3DStats | null;
  onReset: () => void;
}) {
  const { t } = useTranslation();
  if (!stats) return null;
  const lines = [
    t('dev.board3d.stats.fps', {
      fps: Math.round(stats.fps),
      median: ms(stats.gapMedianMs),
      p95: ms(stats.gapP95Ms),
      worst: ms(stats.gapWorstMs),
    }),
    t('dev.board3d.stats.long', { share: Math.round(stats.longShare * 100) }),
    t('dev.board3d.stats.js', {
      median: ms(stats.jsMedianMs),
      p95: ms(stats.jsP95Ms),
      first: stats.firstFrameMs === null ? '–' : Math.round(stats.firstFrameMs),
    }),
    t('dev.board3d.stats.queue', { now: ms(stats.queueMs), worst: ms(stats.queueWorstMs) }),
    t('dev.board3d.stats.draw', {
      calls: stats.calls,
      triangles: stats.triangles,
      programs: stats.programs,
    }),
    t('dev.board3d.stats.frames', { count: stats.drawn }),
  ];
  return (
    <Pressable
      style={styles.box}
      onPress={onReset}
      accessibilityRole="button"
      testID="board3d-speed">
      {lines.map((line) => (
        <Text key={line} style={styles.line}>
          {line}
        </Text>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  box: {
    position: 'absolute',
    top: 8,
    right: 8,
    left: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.background,
    opacity: 0.88,
  },
  line: {
    color: theme.colors.text,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
}));
