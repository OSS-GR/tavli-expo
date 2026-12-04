/**
 * The light dial of the 3D board try-out: the board seen from above, and the
 * sun as a dot on it. Drag the dot round to turn the sun; toward the middle
 * it climbs overhead, toward the rim it sinks low and the shadows grow long.
 */
import { useState } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { StyleSheet } from 'react-native-unistyles';

/** The sun's lowest and highest elevation on the dial (radians). */
export const MIN_ELEVATION = 0.15;
export const MAX_ELEVATION = 1.45;

export interface Sun {
  readonly azimuth: number;
  readonly elevation: number;
}

/** The dot's place for `sun`, as a fraction of the dial's radius (x right, y down). */
export function dialPoint(sun: Sun): { x: number; y: number } {
  const r = 1 - (sun.elevation - MIN_ELEVATION) / (MAX_ELEVATION - MIN_ELEVATION);
  return { x: Math.cos(sun.azimuth) * r, y: Math.sin(sun.azimuth) * r };
}

/** The sun for a touch at (`x`, `y`), a fraction of the radius from the centre. */
export function sunAt(x: number, y: number): Sun {
  const r = Math.min(1, Math.hypot(x, y));
  return {
    azimuth: Math.atan2(y, x),
    elevation: MAX_ELEVATION - r * (MAX_ELEVATION - MIN_ELEVATION),
  };
}

export function SunDial({
  sun,
  onChange,
  label,
  testID,
}: {
  sun: Sun;
  onChange: (sun: Sun) => void;
  label: string;
  testID?: string;
}) {
  const [size, setSize] = useState(1);
  const half = size / 2;
  const dot = dialPoint(sun);

  const set = (x: number, y: number) => onChange(sunAt((x - half) / half, (y - half) / half));

  // No spread in the config: the Worklets Babel plugin does not allow one (#174).
  const pan = usePanGesture({
    minDistance: 0,
    testID: testID ? `${testID}-pan` : 'sun-dial-pan',
    onActivate: (e) => {
      'worklet';
      scheduleOnRN(set, e.x, e.y);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(set, e.x, e.y);
    },
  });

  const degrees = Math.round((sun.elevation * 180) / Math.PI);
  return (
    <View style={styles.row}>
      <GestureDetector gesture={pan}>
        <View
          style={styles.dial}
          collapsable={false}
          testID={testID}
          accessibilityLabel={label}
          onLayout={(e: LayoutChangeEvent) => setSize(e.nativeEvent.layout.width)}>
          <View style={[styles.ring, styles.ringMid]} />
          <View style={[styles.ring, styles.ringInner]} />
          <View style={styles.board} />
          <View
            style={[
              styles.sun,
              { left: half + dot.x * half - SUN_DOT / 2, top: half + dot.y * half - SUN_DOT / 2 },
            ]}
          />
        </View>
      </GestureDetector>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{degrees}°</Text>
      </View>
    </View>
  );
}

const SUN_DOT = 22;
const DIAL = 112;

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  dial: {
    width: DIAL,
    height: DIAL,
    borderRadius: DIAL / 2,
    backgroundColor: theme.colors.surfaceSunken,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  ring: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: theme.colors.separator,
  },
  ringMid: {
    left: DIAL / 6,
    top: DIAL / 6,
    width: (DIAL * 2) / 3,
    height: (DIAL * 2) / 3,
    borderRadius: DIAL / 3,
  },
  ringInner: {
    left: DIAL / 3,
    top: DIAL / 3,
    width: DIAL / 3,
    height: DIAL / 3,
    borderRadius: DIAL / 6,
  },
  board: {
    position: 'absolute',
    left: DIAL / 2 - 14,
    top: DIAL / 2 - 22,
    width: 28,
    height: 44,
    borderRadius: 3,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sun: {
    position: 'absolute',
    width: SUN_DOT,
    height: SUN_DOT,
    borderRadius: SUN_DOT / 2,
    backgroundColor: theme.colors.accent,
    borderWidth: 2,
    borderColor: theme.colors.accentLight,
  },
  text: { flex: 1, gap: 4 },
  label: { color: theme.colors.textDim, fontSize: 15 },
  value: { color: theme.colors.text, fontSize: 22, fontWeight: '600' },
}));
