/**
 * The board (wireframe 6). `id` is a local match id (`local-…`) or an
 * online game id (#255).
 *
 * - A local match comes from memory, or after an app restart from the
 *   save slot (`MatchScreen`).
 * - Any other id is an online game on the server (`OnlineMatchScreen`).
 *   `OnlineConnect` picks the server: the in-memory one for a dev game,
 *   else Convex, signed in as a guest (#266). Online games stay out of the
 *   save slot and History.
 *
 * An unknown id or a broken save shows "This game could not be opened."
 * Both screens sit at the same place in the tree, so the board keeps its
 * place (#185).
 *
 * When the match is over, the match-end screen replaces this one
 * (`router.replace`), so "back" does not return to a finished board.
 */
import { router, useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { useIntroOrientationLock, type OrientationOptions } from '@/features/game/introLock';
import { matchSessions } from '@/features/match/appSessions';
import { MatchScreen } from '@/features/match/MatchScreen';
import { MissingGame } from '@/features/match/MissingGame';
import {
  isLocalGameId,
  matchEndHref,
  parseIdParam,
  reviewHref,
  rulesHref,
  supportHref,
} from '@/features/match/routes';
import { useTurnPushOffering } from '@/features/notifications/appTurnPushes';
import { stopDevGame } from '@/features/online/devGame';
import { isDevGame } from '@/features/online/devGameIds';
import { OnlineConnect } from '@/features/online/OnlineConnect';
import { OnlineMatchScreen } from '@/features/online/OnlineMatchScreen';
import { useOnlineGameShowing } from '@/features/update/updateCheck';
import { usernames } from '@/services';

/** Back to Home: pops to it, or opens it when the board was the first screen. */
function goHome() {
  router.dismissTo('/');
}

export default function GameRoute() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = parseIdParam(params.id);
  const focused = useIsFocused();
  // The game-start intro holds the screen's orientation while it plays.
  useIntroOrientationLock(useNavigation() as unknown as OrientationOptions);
  // The turn notifications offer (#285) may show over an online game.
  const offering = useTurnPushOffering();
  const online = id !== null && !isLocalGameId(id);
  // Update needed (#390) waits while an online game is open: from the
  // first render, before the game loads, until the board closes (the
  // match end replaces it).
  useOnlineGameShowing(online);
  // A dev game vs the bot (#255) stops when its board closes: nobody can
  // open it again. Other games go on, also when this board has no id.
  useEffect(
    () => () => {
      if (id !== null) stopDevGame(id);
    },
    [id],
  );

  if (online) {
    return (
      <View style={styles.screen}>
        <OnlineConnect gameId={id} onHome={goHome}>
          {({ transport, safety, friends, chat, me }) => (
            <OnlineMatchScreen
              gameId={id}
              transport={transport}
              safety={safety}
              {...(friends ? { friends } : {})}
              {...(chat ? { chat } : {})}
              // The terms are accepted on the real server, never for a dev game.
              {...(usernames && !isDevGame(id) ? { usernames } : {})}
              onChatFix={(status) =>
                router.push(status === 'needs-account' ? '/account' : '/username')
              }
              me={me}
              paused={!focused}
              covered={offering}
              onExit={goHome}
              onSettings={() => router.push('/settings')}
              onRules={(variant, preset) => router.push(rulesHref(variant, preset))}
              onMatchOver={() => router.replace(matchEndHref(id))}
              onReview={(game) => router.push(reviewHref(id, game))}
            />
          )}
        </OnlineConnect>
      </View>
    );
  }

  const session = id === null ? null : matchSessions.get(id);
  if (session === null) return <MissingGame onHome={goHome} />;

  return (
    <View style={styles.screen}>
      <MatchScreen
        session={session}
        paused={!focused}
        onExit={() => {
          matchSessions.saveNow();
          goHome();
        }}
        onSettings={() => router.push('/settings')}
        // The rules of the game on the board (in Tavli, this game of the
        // rotation), in its rules version (#241).
        onRules={() => {
          const { state } = session.store.getState().flow.game;
          router.push(rulesHref(state.variant, state.rules.presetId));
        }}
        onMatchOver={() => router.replace(matchEndHref(session.id))}
        // The review of the game that just ended (#215); Back returns to the sheet.
        onReview={() => router.push(reviewHref(session.id))}
        // Support Tavlaki (#590): the ask card's button; Back returns to the sheet.
        onSupport={() => router.push(supportHref('ask'))}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    // The sides are `GameScreen`'s job (it trims the side away from the
    // island, #611): padding them here too would count them twice.
    paddingTop: rt.insets.top,
  },
}));
