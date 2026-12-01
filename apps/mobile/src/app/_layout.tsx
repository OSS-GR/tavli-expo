import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useUnistyles } from 'react-native-unistyles';

import { useAppAnalytics } from '@/features/analytics/useAppAnalytics';
import { CrashBoundary } from '@/features/crash/CrashBoundary';
import { usePendingInvite } from '@/features/invites/pendingInvite';
import { matchSessions } from '@/features/match/appSessions';
import { inviteHref } from '@/features/match/routes';
import { useSaveOnBackground } from '@/features/match/useSaveOnBackground';
import { turnPushes } from '@/features/notifications/appTurnPushes';
import { tapTargetHref, usePushTaps } from '@/features/notifications/pushTaps';
import { TurnPushPrompt } from '@/features/notifications/TurnPushPrompt';
import { needsWelcome } from '@/features/privacy/consent';
import { useConsent } from '@/features/privacy/consentStore';
import { UpdateGate } from '@/features/update/UpdateGate';
import { useBoardStep } from '@/features/welcome/boardStepStore';
import { useLanguageSync } from '@/i18n/useLanguageSync';
import { crashReporter, notifications } from '@/services';

/**
 * The game board and the tutorial board follow the phone (#185): portrait
 * or landscape, never upside down on an iPhone. The phone's own rotation
 * lock still wins.
 */
const TURNS_WITH_PHONE = { orientation: 'default' } as const;

function RootStack() {
  const { theme } = useUnistyles();
  useLanguageSync();
  useAppAnalytics();
  useSaveOnBackground(matchSessions.saveNow);
  // First launch (#61): language, then usage data consent, then the board
  // (#350), until the user is through. The gate lives here, not on Home, so
  // a deep link or a restored route cannot skip it. The app routes are
  // guarded until then; the welcome routes after it. When the guard flips,
  // the router drops the routes that are now guarded, so Back cannot return
  // to the welcome flow.
  const consentDue = needsWelcome(useConsent((s) => s.status));
  // The board step comes after the first consent answer (`boardStep.ts`).
  const boardDue = useBoardStep((s) => s.status) === 'due';
  const welcome = consentDue || boardDue;
  // Answered, but the app closed before the board step: start there.
  const welcomeStart = consentDue ? '/welcome/language' : '/welcome/board';
  // An invite link that opened the app before the answer (#256): after the
  // welcome flow, the invite opens instead of Home.
  const pendingInvite = usePendingInvite(welcome);
  // A tap on a turn push (#285) opens its game, a tap on a friend invite
  // push (#406) its invite; before the answer, after the welcome flow (an
  // invite link first).
  const pendingTap = usePushTaps(welcome, notifications);
  const pushes = turnPushes();
  const afterWelcome =
    pendingInvite !== null
      ? inviteHref(pendingInvite)
      : pendingTap !== null
        ? tapTargetHref(pendingTap)
        : '/';

  return (
    // Gesture Handler needs a root view (the board's drag gesture).
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerShown: false,
          // Every screen stays upright (#185). Only the game board and the
          // tutorial board turn with the phone (`TURNS_WITH_PHONE`). The app
          // config allows every orientation (`orientation: "default"`), so
          // these screens can turn; react-native-screens applies the lock.
          orientation: 'portrait_up',
          contentStyle: { backgroundColor: theme.colors.background },
          headerStyle: { backgroundColor: theme.colors.background },
          headerTintColor: theme.colors.text,
          headerShadowVisible: false,
        }}>
        {/* Every app route is listed here, so the welcome gate covers it. */}
        <Stack.Protected guard={!welcome} redirectTo={welcomeStart}>
          <Stack.Screen name="index" />
          <Stack.Screen name="new-game" />
          {/* Settings and its pages (#501). */}
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="settings/gameplay" />
          <Stack.Screen name="settings/board" />
          <Stack.Screen name="settings/sound" />
          <Stack.Screen name="settings/language" />
          <Stack.Screen name="settings/move-list" />
          <Stack.Screen name="settings/notifications" />
          <Stack.Screen name="settings/usage-data" />
          <Stack.Screen name="account" />
          <Stack.Screen name="username" />
          <Stack.Screen name="blocked" />
          <Stack.Screen name="history" />
          <Stack.Screen name="rules/index" />
          <Stack.Screen name="rules/[variant]" options={{ headerShown: true }} />
          {/* The tutorial board: no swipe back either (Skip is on screen). */}
          <Stack.Screen name="tutorial" options={{ gestureEnabled: false, ...TURNS_WITH_PHONE }} />
          {/* The app tour (#573): no swipe back (Skip is on screen, and the move page drags). */}
          <Stack.Screen name="tour" options={{ gestureEnabled: false }} />
          {/* No swipe back on the board: it would fight the checker drag. */}
          <Stack.Screen
            name="game/[id]/index"
            options={{ gestureEnabled: false, ...TURNS_WITH_PHONE }}
          />
          <Stack.Screen name="game/[id]/match-end" />
          <Stack.Screen name="game/[id]/review" options={{ headerShown: true }} />
          <Stack.Screen name="dev/board" />
          {/* The 3D board try-out (three.js, a shadow map): drag a checker, turn the view. */}
          <Stack.Screen name="dev/board3d" options={{ gestureEnabled: false }} />
          <Stack.Screen name="dev/online" />
          {/* A match that is a race, for Fast forward and the Maestro flows. */}
          <Stack.Screen name="dev/race" />
          {/* An invite link (#256): `tavlaki://invite/<code>`. */}
          <Stack.Screen name="invite/[code]" />
          {/* The share link (#332): `https://tavlaki.com/i/<code>` goes on to the route above. */}
          <Stack.Screen name="i/[code]" />
          {/* Play a friend online (#281): the setup, then the waiting screen. */}
          <Stack.Screen name="friend/index" />
          <Stack.Screen name="friend/[code]" />
          {/* Play ranked (#532): the setup, the search and the match found. */}
          <Stack.Screen name="ranked" />
          {/* Join with a code (#333): opens the invite route above. */}
          <Stack.Screen name="join" />
          {/* Friends (#406): the list, Add a friend, a friend invite, a friend link. */}
          <Stack.Screen name="friends/index" />
          <Stack.Screen name="friends/add" />
          <Stack.Screen name="friends/invite/[id]" />
          {/* The friend page (#644). */}
          <Stack.Screen name="friends/[id]" />
          <Stack.Screen name="add/[token]" />
          {/* Leaderboards (#407). */}
          <Stack.Screen name="ratings" />
          {/* What's new (#471). */}
          <Stack.Screen name="whats-new" />
          {/* Support Tavlaki (#590): Settings → Help and the ask card. */}
          <Stack.Screen name="support" />
          {/* Your online games (#297): "See all" on Home. */}
          <Stack.Screen name="online-games" options={{ headerShown: true }} />
        </Stack.Protected>
        <Stack.Protected guard={welcome} redirectTo={afterWelcome}>
          {/* No swipe back out of the first step before the user answers. */}
          <Stack.Screen name="welcome/language" options={{ gestureEnabled: false }} />
          <Stack.Screen name="welcome/privacy" />
          {/* The board (#350): after the first consent answer. */}
          <Stack.Screen name="welcome/board" />
        </Stack.Protected>
      </Stack>
      {/* Turn notifications (#285): offered after an async invite, over any screen. */}
      {pushes === undefined ? null : <TurnPushPrompt pushes={pushes} />}
      {/* Update needed (#390): over everything, also the offer above. */}
      <UpdateGate />
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  // Top-level error boundary: reports render errors and shows a Restart screen.
  return (
    <CrashBoundary reporter={crashReporter}>
      <RootStack />
    </CrashBoundary>
  );
}
