/**
 * Dev only: the 3D board try-out (`features/board3d`). Not linked from the
 * app; open `tavlaki://dev/board3d`. Release builds go home, except a
 * production bundle made with `EXPO_PUBLIC_BOARD3D=1` to measure its speed
 * (`docs/design/board-3d-engine.md`, "Measuring on a phone").
 */
import { Redirect } from 'expo-router';

import { Board3DScreen } from '@/features/board3d/Board3DScreen';

const MEASURING = process.env.EXPO_PUBLIC_BOARD3D === '1';

export default function DevBoard3DRoute() {
  if (!__DEV__ && !MEASURING) return <Redirect href="/" />;
  return <Board3DScreen />;
}
