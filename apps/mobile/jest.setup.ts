// Runs before each test file, after the Unistyles mocks.
// babel-jest hoists the jest.mock calls below above these imports.

// Same order as the app entry (index.ts): themes first, then i18n.
import './src/theme/unistyles';
import './src/i18n';

// Adapters: in-memory fakes instead of MMKV, expo-haptics, expo-audio,
// Sentry and PostHog. `feedback` records every haptic, `sound` every sound,
// `crashReporter` every report and `analytics` every event it would send
// (it follows the opt-in rules); dice come from a fixed seed, so tests are
// repeatable. The bot is the real inline runner and the real Analyzer (both
// are pure TypeScript). Online play (`auth` with Apple's sheet `appleSheet`, `games`, `invites`, and the turn
// notifications `notifications` and `pushTokens`, the update policy
// `appUpdates` with this build `appBuild()`) and the dev games
// (`onlineServer`, `gameTransportFor`, `invitesFor`, `devSafetyFor`) share one in-memory sign-in and game
// server, new for each test (test/onlineFake.ts).
jest.mock('@/services', () => {
  const {
    createMemoryStorage,
    createRecordingAnalytics,
    createRecordingCrashReporter,
    createRecordingFeedback,
    createRecordingSoundPlayer,
  } = jest.requireActual('@tavli/contracts');
  const { createSeededRng } = jest.requireActual('@tavli/engine');
  const { InlineBotRunner, createAnalyzer, createBot } = jest.requireActual('@tavli/bot');
  const { botLevelsByGame } = jest.requireActual('@/features/bot/levels');
  const { onlineFake } = jest.requireActual('./test/onlineFake');
  const bot = createBot();
  // Apple's own button is native: a plain button with its words stands in.
  const React = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');
  const AppleSignInButton = ({ onPress, testID }: { onPress: () => void; testID?: string }) =>
    React.createElement(
      Pressable,
      { onPress, testID, accessibilityRole: 'button' },
      React.createElement(Text, null, 'Continue with Apple'),
    );
  return {
    storage: createMemoryStorage(),
    feedback: createRecordingFeedback(),
    sound: createRecordingSoundPlayer(),
    crashReporter: createRecordingCrashReporter(),
    analytics: createRecordingAnalytics(),
    createLocalRng: () => createSeededRng(7),
    botRunner: new InlineBotRunner(bot),
    botLevels: botLevelsByGame(bot),
    analyzer: createAnalyzer(),
    auth: onlineFake.auth,
    appleSheet: onlineFake.appleSheet,
    AppleSignInButton,
    games: onlineFake.games,
    invites: onlineFake.invites,
    notifications: onlineFake.notifications,
    pushTokens: onlineFake.pushTokens,
    onlineData: onlineFake.onlineData,
    appUpdates: onlineFake.appUpdates,
    usernames: onlineFake.usernames,
    safety: onlineFake.safety,
    friends: onlineFake.friends,
    ratings: onlineFake.ratings,
    matchmaking: onlineFake.matchmaking,
    chat: onlineFake.chat,
    appBuild: onlineFake.appBuild,
    onlineServer: onlineFake.server,
    onlinePlayerId: 'me',
    gameTransportFor: onlineFake.transportFor,
    invitesFor: onlineFake.invitesFor,
    devSafetyFor: onlineFake.devSafetyFor,
    devFriendsFor: onlineFake.devFriendsFor,
    devChatFor: onlineFake.devChatFor,
  };
});

// A fixed phone language, so tests do not depend on the machine.
jest.mock('expo-localization', () => {
  const locales = [{ languageCode: 'en', languageTag: 'en-US' }];
  return {
    getLocales: () => locales,
    useLocales: () => locales,
  };
});

// Skia draws with native code. The mock turns every Skia component into a
// plain element, so tests can count what the board draws.
jest.mock('@shopify/react-native-skia', () => jest.requireActual('./test/skiaMock'));

// Reanimated and worklets: small fakes (see test/reanimatedMock.ts).
// Animations finish at once; `scheduleOnRN` calls the function right away.
jest.mock('react-native-reanimated', () => jest.requireActual('./test/reanimatedMock'));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  runOnJS:
    (fn: (...args: unknown[]) => void) =>
    (...args: unknown[]) =>
      fn(...args),
}));

// Gesture Handler: a fake that lets tests drive the board's pan gesture
// (`touch()` in test/gestureHandlerMock.tsx).
jest.mock('react-native-gesture-handler', () => jest.requireActual('./test/gestureHandlerMock'));

// The 3D board (ADR-0012): no WebGL in Jest. GLView hands the board a fake
// context and three's renderer draws nothing; the rest of three is real.
jest.mock('expo-gl', () => jest.requireActual('./test/glViewMock'));
jest.mock('three', () => jest.requireActual('./test/threeMock'));

// The interface orientation, which a test can turn (#611, the island side).
// A new install gets Carved Walnut (ADR-0012, phase 8; the packages' own
// tests check it). The app's screen tests were written on Walnut Kafeneio:
// they count its Skia marks (dashed target rings) and place its dice area,
// so their default board stays Walnut Kafeneio. A test of another board
// picks it in Settings, as before.
jest.mock('@tavli/themes', () => ({
  ...jest.requireActual<typeof import('@tavli/themes')>('@tavli/themes'),
  DEFAULT_THEME_ID: 'walnut-kafeneio',
}));
jest.mock('@tavli/ui', () => ({
  ...jest.requireActual<typeof import('@tavli/ui')>('@tavli/ui'),
  DEFAULT_THEME_ID: 'walnut-kafeneio',
}));
// The renderer runs (ADR-0012, parity E2): the default run draws the Skia
// board (the web build and a failed 3D board still draw it), and
// `TEST_BOARD_RENDERER=3d` (`test:board3d`) the 3D board, the app's board.
jest.mock('@/features/board/boardRenderer', () => ({
  ...jest.requireActual<typeof import('@/features/board/boardRenderer')>(
    '@/features/board/boardRenderer',
  ),
  DEFAULT_BOARD_RENDERER: process.env.TEST_BOARD_RENDERER === '3d' ? '3d' : 'skia',
}));
jest.mock('expo-screen-orientation', () => jest.requireActual('./test/screenOrientationMock'));

// React Native's Jest setup makes `performance.now` a `jest.fn`. React calls
// it several times per render, and a mock keeps every call. A test that
// plays a whole game renders thousands of times, so the list grows to
// millions of entries and the garbage collector slows the test down a lot.
// A plain function reads the same clock (and fake timers still replace it).
globalThis.performance.now = () => Date.now();
