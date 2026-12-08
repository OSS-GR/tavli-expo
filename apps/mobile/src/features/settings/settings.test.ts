import { DEFAULT_BOARD_RENDERER } from '@/features/board/boardRenderer';
import { createMemoryStorage } from '@tavli/contracts';
import { listThemeIds } from '@tavli/themes';
import { themeForBoard } from '@tavli/ui';

import {
  createSettingsStore,
  DEFAULT_SETTINGS,
  migrateSettings,
  sanitizeSettings,
  SETTINGS_STORAGE_KEY,
  SETTINGS_VERSION,
} from './settings';

function savedJson(storage: ReturnType<typeof createMemoryStorage>): unknown {
  const raw = storage.getString(SETTINGS_STORAGE_KEY);
  return raw === undefined ? undefined : JSON.parse(raw);
}

describe('settings store', () => {
  it('starts with the defaults', () => {
    const store = createSettingsStore(createMemoryStorage());
    const state = store.getState();

    expect(state.sound).toBe(true);
    expect(state.haptics).toBe(true);
    expect(state.language).toBe('system');
    expect(state.autoConfirmMoves).toBe(false);
    // Hints (#209) start on.
    expect(state.showHints).toBe(true);
    // The race card (fast forward a race) starts on.
    expect(state.offerFastForward).toBe(true);
    expect(state.boardFlipMode).toBe('flip');
    expect(state.homeBoardSide).toBe('right');
    // The move list follows the screen reader until the player picks On or Off.
    expect(state.moveList).toBe('auto');
    // App colors match the board (#528).
    expect(state.theme).toBe('match-board');
  });

  it('saves every change at once, with a version', () => {
    const storage = createMemoryStorage();
    const store = createSettingsStore(storage);

    store.getState().setSetting('sound', false);
    store.getState().setSetting('language', 'el');

    expect(savedJson(storage)).toEqual({
      version: SETTINGS_VERSION,
      state: { ...DEFAULT_SETTINGS, sound: false, language: 'el' },
    });
  });

  it('loads saved settings on the next start', () => {
    const storage = createMemoryStorage();
    const first = createSettingsStore(storage);
    first.getState().setSetting('autoConfirmMoves', true);
    first.getState().setSetting('boardFlipMode', 'fixed');
    first.getState().setSetting('showHints', false);
    first.getState().setSetting('offerFastForward', false);
    first.getState().setSetting('moveList', 'on');

    const second = createSettingsStore(storage);
    expect(second.getState()).toMatchObject({
      autoConfirmMoves: true,
      boardFlipMode: 'fixed',
      showHints: false,
      offerFastForward: false,
      moveList: 'on',
    });
  });

  it('does not save the actions', () => {
    const storage = createMemoryStorage();
    createSettingsStore(storage).getState().setSetting('haptics', false);

    const saved = savedJson(storage) as { state: Record<string, unknown> };
    expect(Object.keys(saved.state).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  it('resets to the defaults', () => {
    const store = createSettingsStore(createMemoryStorage());
    store.getState().setSetting('sound', false);
    store.getState().resetSettings();
    expect(store.getState().sound).toBe(true);
  });

  it('replaces bad saved values with defaults', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: SETTINGS_VERSION,
        state: {
          sound: 'yes',
          language: 'de',
          boardFlipMode: 'sideways',
          moveList: true,
          theme: 'neon',
        },
      }),
    });

    const store = createSettingsStore(storage);
    expect(store.getState()).toMatchObject(DEFAULT_SETTINGS);
  });

  it('loads Face-to-face as a pass-and-play view (#394)', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: SETTINGS_VERSION,
        state: { boardFlipMode: 'faceToFace' },
      }),
    });
    expect(createSettingsStore(storage).getState().boardFlipMode).toBe('faceToFace');
  });

  it('survives broken JSON', () => {
    const storage = createMemoryStorage({ [SETTINGS_STORAGE_KEY]: '{not json' });
    const store = createSettingsStore(storage);
    expect(store.getState()).toMatchObject(DEFAULT_SETTINGS);
  });

  it('loads a save with the removed pip count setting (#238) and drops it', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: SETTINGS_VERSION,
        state: { ...DEFAULT_SETTINGS, showPipCounts: false, autoConfirmMoves: true },
      }),
    });

    const store = createSettingsStore(storage);
    expect(store.getState()).not.toHaveProperty('showPipCounts');
    expect(store.getState()).toMatchObject({ ...DEFAULT_SETTINGS, autoConfirmMoves: true });

    // The next save leaves it out.
    store.getState().setSetting('sound', false);
    expect(savedJson(storage)).toEqual({
      version: SETTINGS_VERSION,
      state: { ...DEFAULT_SETTINGS, autoConfirmMoves: true, sound: false },
    });
  });

  it('migrates a save from an older version', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({ version: 0, state: { sound: false } }),
    });

    const store = createSettingsStore(storage);
    expect(store.getState().sound).toBe(false);
    expect(store.getState().haptics).toBe(true);
  });
});

describe('sanitizeSettings', () => {
  it('returns defaults for anything that is not an object', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings([])).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('x')).toEqual(DEFAULT_SETTINGS);
  });

  it('drops unknown keys', () => {
    expect(sanitizeSettings({ extra: 1, sound: false })).toEqual({
      ...DEFAULT_SETTINGS,
      sound: false,
    });
  });

  it('drops the removed pip count setting (#238), whatever its value', () => {
    expect(sanitizeSettings({ showPipCounts: false })).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ showPipCounts: 'yes', haptics: false })).toEqual({
      ...DEFAULT_SETTINGS,
      haptics: false,
    });
  });
});

describe('boardTheme', () => {
  it('starts with the default board and saves a bundled one', () => {
    const storage = createMemoryStorage();
    const store = createSettingsStore(storage);
    expect(store.getState().boardTheme).toBe('walnut-kafeneio');

    store.getState().setSetting('boardTheme', 'olive-inlay');
    expect(createSettingsStore(storage).getState().boardTheme).toBe('olive-inlay');
  });

  it('falls back to the default board for an unknown or missing id', () => {
    expect(sanitizeSettings({ boardTheme: 'no-such-board' }).boardTheme).toBe('walnut-kafeneio');
    expect(sanitizeSettings({ boardTheme: 7 }).boardTheme).toBe('walnut-kafeneio');
    // A save from before the board picker keeps its other values.
    expect(sanitizeSettings({ sound: false })).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });
});

describe('homeBoardSide', () => {
  it('saves bottom left and loads it on the next start', () => {
    const storage = createMemoryStorage();
    createSettingsStore(storage).getState().setSetting('homeBoardSide', 'left');
    expect((savedJson(storage) as { state: Record<string, unknown> }).state).toMatchObject({
      homeBoardSide: 'left',
    });
    expect(createSettingsStore(storage).getState().homeBoardSide).toBe('left');
  });

  it('loads a save from before the setting as bottom right, the board as it was', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: SETTINGS_VERSION,
        state: { sound: false, boardFlipMode: 'fixed' },
      }),
    });
    const state = createSettingsStore(storage).getState();
    expect(state.homeBoardSide).toBe('right');
    expect(state.sound).toBe(false);
    expect(state.boardFlipMode).toBe('fixed');
  });

  it('falls back to bottom right for a bad value', () => {
    expect(sanitizeSettings({ homeBoardSide: 'top' }).homeBoardSide).toBe('right');
    expect(sanitizeSettings({ homeBoardSide: true }).homeBoardSide).toBe('right');
  });
});

describe('boardLayout (#184)', () => {
  it('starts with the tall board', () => {
    expect(createSettingsStore(createMemoryStorage()).getState().boardLayout).toBe('tall');
  });

  it('saves the classic board and loads it on the next start', () => {
    const storage = createMemoryStorage();
    createSettingsStore(storage).getState().setSetting('boardLayout', 'classic');
    expect((savedJson(storage) as { state: Record<string, unknown> }).state).toMatchObject({
      boardLayout: 'classic',
    });
    expect(createSettingsStore(storage).getState().boardLayout).toBe('classic');
  });

  it('loads a save from before the setting as the tall board', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: SETTINGS_VERSION,
        state: { sound: false, homeBoardSide: 'left' },
      }),
    });
    const state = createSettingsStore(storage).getState();
    expect(state.boardLayout).toBe('tall');
    expect(state.homeBoardSide).toBe('left');
    expect(state.sound).toBe(false);
  });

  it('falls back to the tall board for a bad value', () => {
    expect(sanitizeSettings({ boardLayout: 'wide' }).boardLayout).toBe('tall');
    expect(sanitizeSettings({ boardLayout: 1 }).boardLayout).toBe('tall');
  });
});

describe('botSpeed (#172)', () => {
  it('starts at Normal and saves Slow or Fast', () => {
    const storage = createMemoryStorage();
    const store = createSettingsStore(storage);
    expect(store.getState().botSpeed).toBe('normal');

    store.getState().setSetting('botSpeed', 'slow');
    expect(createSettingsStore(storage).getState().botSpeed).toBe('slow');
    store.getState().setSetting('botSpeed', 'fast');
    expect(createSettingsStore(storage).getState().botSpeed).toBe('fast');
  });

  it('loads a save from before the setting as Normal, and keeps its other values', () => {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: SETTINGS_VERSION,
        state: { sound: false, moveList: 'on' },
      }),
    });
    expect(createSettingsStore(storage).getState()).toMatchObject({
      sound: false,
      moveList: 'on',
      botSpeed: 'normal',
    });
  });

  it('falls back to Normal for a bad value', () => {
    expect(sanitizeSettings({ botSpeed: 'turbo' }).botSpeed).toBe('normal');
    expect(sanitizeSettings({ botSpeed: 2 }).botSpeed).toBe('normal');
  });
});

describe('app colors (#528)', () => {
  function storeWith(version: number, theme: string, boardTheme = 'olive-inlay') {
    const storage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        version,
        state: { ...DEFAULT_SETTINGS, theme, boardTheme },
      }),
    });
    return createSettingsStore(storage);
  }

  it('reads Walnut from before #528 as Match the board', () => {
    // Walnut was the only app theme, so nobody picked it on purpose.
    expect(storeWith(1, 'walnut-kafeneio').getState().theme).toBe('match-board');
  });

  it('moves Walnut colors picked after #528 to Carved Walnut (version 3)', () => {
    expect(storeWith(2, 'walnut-kafeneio').getState().theme).toBe('carved-walnut');
  });

  it('keeps Match the board and each theme', () => {
    for (const theme of ['match-board', 'olive-inlay', 'kafeneio-night']) {
      expect(storeWith(SETTINGS_VERSION, theme).getState().theme).toBe(theme);
    }
  });

  it('has app colors made for every bundled board', () => {
    for (const board of listThemeIds()) {
      expect(themeForBoard(board)).toBe(board);
    }
  });
});

describe('migrateSettings', () => {
  it('moves a Walnut Kafeneio board and its colors to Carved Walnut (version 3)', () => {
    const old = migrateSettings({ boardTheme: 'walnut-kafeneio', theme: 'walnut-kafeneio' }, 2);
    expect(old.boardTheme).toBe('carved-walnut');
    expect(old.theme).toBe('carved-walnut');
    expect(
      migrateSettings({ boardTheme: 'olive-inlay', theme: 'kafeneio-night' }, 2),
    ).toMatchObject({ boardTheme: 'olive-inlay', theme: 'kafeneio-night' });
  });

  it('keeps valid values from any version', () => {
    expect(migrateSettings({ language: 'en' }, 0)).toEqual({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(migrateSettings({ language: 'en' }, SETTINGS_VERSION + 1)).toEqual({
      ...DEFAULT_SETTINGS,
      language: 'en',
    });
  });
});

describe('boardRenderer (ADR-0012)', () => {
  // The default is the 3D board (`boardRenderer.test.ts`); each Jest run
  // sets its own (`jest.setup.ts`).
  it('starts on the default board and keeps a choice', () => {
    const storage = createMemoryStorage();
    expect(createSettingsStore(storage).getState().boardRenderer).toBe(DEFAULT_BOARD_RENDERER);
    createSettingsStore(storage).getState().setSetting('boardRenderer', 'skia');
    expect(createSettingsStore(storage).getState().boardRenderer).toBe('skia');
    createSettingsStore(storage).getState().setSetting('boardRenderer', '3d');
    expect(createSettingsStore(storage).getState().boardRenderer).toBe('3d');
  });

  it('loads a bad or missing value as the default board', () => {
    expect(sanitizeSettings({}).boardRenderer).toBe(DEFAULT_BOARD_RENDERER);
    expect(sanitizeSettings({ boardRenderer: 'webgpu' }).boardRenderer).toBe(
      DEFAULT_BOARD_RENDERER,
    );
  });
});
