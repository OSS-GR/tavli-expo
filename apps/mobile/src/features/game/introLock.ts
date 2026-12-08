/**
 * The game-start intro holds the screen's orientation (owner, 2026-12-03):
 * while it plays, turning the phone does nothing, so the scene never jumps
 * to a new board mid-way. When it ends, the game route turns with the
 * phone again, and iOS turns the screen then if the phone was turned.
 *
 * The game screen says when its intro shows (`setIntroShowing`); the game
 * route, which owns the screen's `orientation` option, locks it
 * (`useIntroOrientationLock`).
 *
 * Face-to-face (#394) holds the screen upright for the whole game: the
 * phone lies flat between the players, so it must not turn when one of
 * them bumps it (`setFaceToFaceShowing`).
 */
import {
  getOrientationAsync,
  lockAsync,
  Orientation,
  OrientationLock as ExpoLock,
  unlockAsync,
} from 'expo-screen-orientation';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/** The route's `orientation` option that holds an interface orientation. */
export type OrientationLock =
  'portrait_up' | 'portrait_down' | 'landscape' | 'landscape_left' | 'landscape_right';

/**
 * The lock for the interface orientation now, or `null` when unknown (no
 * lock). iOS names both the same way (`UIInterfaceOrientation`). Android
 * gets `landscape`: its sides are not checked yet, and a half turn there
 * keeps the same board.
 */
export function lockFor(orientation: Orientation, os: string): OrientationLock | null {
  switch (orientation) {
    case Orientation.PORTRAIT_UP:
      return 'portrait_up';
    case Orientation.PORTRAIT_DOWN:
      return 'portrait_down';
    case Orientation.LANDSCAPE_LEFT:
      return os === 'ios' ? 'landscape_left' : 'landscape';
    case Orientation.LANDSCAPE_RIGHT:
      return os === 'ios' ? 'landscape_right' : 'landscape';
    default:
      return null;
  }
}

let showing = false;
const listeners = new Set<() => void>();

/** The game screen's intro shows (`true`) or ended (`false`). */
export function setIntroShowing(on: boolean): void {
  if (showing === on) return;
  showing = on;
  for (const l of [...listeners]) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a game screen's intro shows now. */
export function useIntroShowing(): boolean {
  return useSyncExternalStore(subscribe, () => showing);
}

let faceToFace = false;

/** A face-to-face game shows (`true`) or not any more (`false`). */
export function setFaceToFaceShowing(on: boolean): void {
  if (faceToFace === on) return;
  faceToFace = on;
  for (const l of [...listeners]) l();
}

/** Whether a face-to-face game shows now. */
export function useFaceToFaceShowing(): boolean {
  return useSyncExternalStore(subscribe, () => faceToFace);
}

const EXPO_LOCKS: Readonly<Record<OrientationLock, ExpoLock>> = {
  portrait_up: ExpoLock.PORTRAIT_UP,
  portrait_down: ExpoLock.PORTRAIT_DOWN,
  landscape: ExpoLock.LANDSCAPE,
  landscape_left: ExpoLock.LANDSCAPE_LEFT,
  landscape_right: ExpoLock.LANDSCAPE_RIGHT,
};

/**
 * How long after the route's option the screen tells iOS (ms): the option
 * reaches the native screen with the next commit.
 */
export const ORIENTATION_NUDGE_MS = 100;

/**
 * Tells iOS to read the allowed orientations again. react-native-screens
 * does so only when it must turn the screen, so a lock to the orientation
 * the screen is in already would never hold: iOS keeps the old list and
 * turns with the phone (owner, 2026-12-03). expo-screen-orientation's lock
 * (the same list) or unlock (the default list) makes iOS read it again;
 * the screen's own option stays what limits it.
 */
function nudgeIos(lock: OrientationLock | null): void {
  (lock === null ? unlockAsync() : lockAsync(EXPO_LOCKS[lock])).catch(() => {});
}

/** What the lock needs of the route: its options. */
export interface OrientationOptions {
  setOptions(options: { orientation: OrientationLock | 'default' }): void;
}

/**
 * Locks the route's orientation while the intro shows, then lets it turn
 * with the phone again (`default`, as `TURNS_WITH_PHONE` in the root layout).
 * A face-to-face game holds it upright, also after the intro.
 */
export function useIntroOrientationLock(navigation: OrientationOptions): void {
  const on = useIntroShowing();
  const upright = useFaceToFaceShowing();
  useEffect(() => {
    if (Platform.OS === 'web' || !upright) return;
    navigation.setOptions({ orientation: 'portrait_up' });
    if (Platform.OS !== 'ios') return;
    const nudge = setTimeout(() => nudgeIos('portrait_up'), ORIENTATION_NUDGE_MS);
    return () => clearTimeout(nudge);
  }, [upright, navigation]);
  useEffect(() => {
    if (upright) return;
    if (Platform.OS === 'web') return;
    let live = true;
    let nudge: ReturnType<typeof setTimeout> | undefined;
    const hold = (lock: OrientationLock | null) => {
      navigation.setOptions({ orientation: lock ?? 'default' });
      if (Platform.OS === 'ios') nudge = setTimeout(() => nudgeIos(lock), ORIENTATION_NUDGE_MS);
    };
    if (!on) hold(null);
    else
      getOrientationAsync()
        .then((orientation) => {
          const lock = lockFor(orientation, Platform.OS);
          if (live && lock !== null) hold(lock);
        })
        .catch(() => {});
    return () => {
      live = false;
      clearTimeout(nudge);
    };
  }, [on, upright, navigation]);
}
