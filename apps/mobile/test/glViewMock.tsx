/**
 * expo-gl's `GLView` in Jest (ADR-0012, parity Q4): a plain view that hands
 * `onContextCreate` a fake GL context once it mounts, so the 3D board builds
 * its real scene (three's renderer is faked in `test/threeMock.ts`) and
 * touches go through its real raycasts. Nothing is drawn.
 */
import { useEffect } from 'react';
import { View, type ViewStyle } from 'react-native';

/** The fake context: the calls the board makes outside three's renderer. */
export function fakeGlContext(width = 390, height = 700) {
  return {
    drawingBufferWidth: width,
    drawingBufferHeight: height,
    endFrameEXP() {},
    pixelStorei() {},
    getError: () => 0,
  };
}

export interface GLViewProps {
  onContextCreate?: (gl: ReturnType<typeof fakeGlContext>) => void;
  style?: ViewStyle;
  msaaSamples?: number;
  testID?: string;
}

export function GLView({ onContextCreate, style, testID = 'gl-view' }: GLViewProps) {
  useEffect(() => {
    // expo-gl makes the context on the native side and calls back later,
    // after the effects of this render (the board's too) have run.
    void Promise.resolve().then(() => onContextCreate?.(fakeGlContext()));
    // One context per mount, as expo-gl.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <View style={style} testID={testID} />;
}
