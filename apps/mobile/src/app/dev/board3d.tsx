/**
 * Dev only: the 3D board try-out (`features/board3d`). Not linked from the
 * app; open `tavlaki://dev/board3d`. Release builds go home.
 */
import { Redirect } from 'expo-router';

import { Board3DScreen } from '@/features/board3d/Board3DScreen';

export default function DevBoard3DRoute() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Board3DScreen />;
}
