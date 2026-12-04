/**
 * The app goes away and comes back in Jest (#764). React Native's Jest
 * setup makes `AppState` a mock: `currentState` is no state, and
 * `addEventListener` is a `jest.fn`. This sets the state and calls every
 * `change` listener the code under test added.
 */
import { AppState, type AppStateStatus } from 'react-native';

export function sendAppState(state: AppStateStatus): void {
  (AppState as { currentState: unknown }).currentState = state;
  const addListener = jest.mocked(AppState.addEventListener);
  for (const [type, fn] of addListener.mock.calls) {
    if (type === 'change') (fn as (next: AppStateStatus) => void)(state);
  }
}

/** Tests: the app is in front again, as React Native's mock starts. */
export function resetAppStateForTest(): void {
  (AppState as { currentState: unknown }).currentState = 'active';
}
