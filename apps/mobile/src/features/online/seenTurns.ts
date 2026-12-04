/**
 * The last turn this phone showed for each online game (#764), so the
 * catch-up flight (`catchUpTurn`) plays a turn only once: never again
 * after the screen opens a second time, or after the app starts again.
 *
 * Saved through the `Storage` port under `SEEN_TURNS_STORAGE_KEY`: a JSON
 * list of `[match key, turn mark]`, newest last, at most `MAX_SEEN_GAMES`.
 * A mark is a hash of the turn and its board (`shownTurnMark`); it holds
 * no name and no player id. It never leaves the phone and never goes to
 * analytics. A storage error is no problem: at worst a turn flies again.
 */
import type { Storage } from '@tavli/contracts';

import { storage as appStorage } from '@/services';

/** Storage key. */
export const SEEN_TURNS_STORAGE_KEY = 'onlineSeenTurns';

/** Games kept. An older game opened again may show its last turn once more. */
export const MAX_SEEN_GAMES = 50;

export interface SeenTurns {
  /** True when `mark` is the last turn this phone showed for the game. */
  seen(matchKey: string, mark: string): boolean;
  /** Keeps `mark` as the last turn shown for the game. */
  mark(matchKey: string, mark: string): void;
}

type Entry = readonly [string, string];

function parse(text: string | undefined): Entry[] {
  if (text === undefined) return [];
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is Entry =>
        Array.isArray(item) &&
        item.length === 2 &&
        typeof item[0] === 'string' &&
        typeof item[1] === 'string',
    );
  } catch {
    return [];
  }
}

export function createSeenTurns(storage: Storage): SeenTurns {
  let entries: Entry[] | null = null;
  const load = (): Entry[] => {
    if (entries === null) {
      try {
        entries = parse(storage.getString(SEEN_TURNS_STORAGE_KEY));
      } catch {
        entries = [];
      }
    }
    return entries;
  };
  return {
    seen: (matchKey, mark) => load().some(([key, value]) => key === matchKey && value === mark),
    mark: (matchKey, mark) => {
      const now = load();
      const last = now[now.length - 1];
      if (last !== undefined && last[0] === matchKey && last[1] === mark) return;
      entries = [...now.filter(([key]) => key !== matchKey), [matchKey, mark] as const].slice(
        -MAX_SEEN_GAMES,
      );
      try {
        storage.setString(SEEN_TURNS_STORAGE_KEY, JSON.stringify(entries));
      } catch {
        // Kept in memory for this app run.
      }
    },
  };
}

let shared: SeenTurns | null = null;

/** The app's one list. */
export function seenTurns(): SeenTurns {
  shared ??= createSeenTurns(appStorage);
  return shared;
}

/** Tests: start with no turn seen. */
export function resetSeenTurnsForTest(): void {
  shared = null;
  try {
    appStorage.remove(SEEN_TURNS_STORAGE_KEY);
  } catch {
    // Nothing saved.
  }
}

/** Tests: a new app run, with what the last run saved. */
export function newAppRunForTest(): void {
  shared = null;
}
