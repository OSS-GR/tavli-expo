/**
 * Dev only: the 3D board try-out (`features/board3d`). Not linked from the
 * app; open `tavlaki://dev/board3d`. Release builds go home, except a
 * production bundle made with `EXPO_PUBLIC_BOARD3D=1` to measure its speed
 * (`docs/design/board-3d-engine.md`, "Measuring on a phone").
 *
 * The screen is required only when the route may show it: Metro inlines
 * `__DEV__` and `EXPO_PUBLIC_*` and folds this condition away in a release
 * build, so three.js and expo-gl stay out of the store bundle.
 */
import { Redirect } from 'expo-router';
import type { ComponentType } from 'react';

type Board3DModule = typeof import('@/features/board3d/Board3DScreen');

// The condition stays written out here: Metro folds only literal expressions.
const Board3DScreen: ComponentType | null =
  __DEV__ || process.env.EXPO_PUBLIC_BOARD3D === '1'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('@/features/board3d/Board3DScreen') as Board3DModule).Board3DScreen
    : null;

export default function DevBoard3DRoute() {
  if (!Board3DScreen) return <Redirect href="/" />;
  return <Board3DScreen />;
}
