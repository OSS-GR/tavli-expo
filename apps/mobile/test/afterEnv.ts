// Runs in each test file after the test framework is set up
// (`setupFilesAfterEnv` in jest.config.js).

import { forgetAccountForTest } from '../src/features/account/accountMemory';
import { takeInviteSent } from '../src/features/friends/inviteSent';
import { resetConfirmHintForTest } from '../src/features/game/confirmHint';
import { resetRaceOffersForTest } from '../src/features/game/raceOffer';
import { forgetLastModesForTest } from '../src/features/home/lastModes';
import { resetIntrosForTest } from '../src/features/intro/introRuns';
import { resetAnnouncements } from '../src/features/game/useAnnouncement';
import { resetTurnPushesForTest } from '../src/features/notifications/appTurnPushes';
import { forgetPushTapsForTest } from '../src/features/notifications/pushTaps';
import { forgetOnlineAccount } from '../src/features/online/accountHint';
import { resetSeenTurnsForTest } from '../src/features/online/seenTurns';
import { resetShownCacheForTest } from '../src/features/online/shownCache';
import { forgetDevGamesForTest } from '../src/features/online/devGameIds';
import { forgetRankedRulesForTest } from '../src/features/ranked/rankedRules';
import { forgetRankedStartsForTest } from '../src/features/ranked/rankedStarts';
import { resetRemindersForTest } from '../src/features/reminders/reminders';
import { resetSupportAskForTest } from '../src/features/support/supportAsk';
import { resetTourForTest } from '../src/features/tour/tourStore';
import { resetUpdateCheckForTest } from '../src/features/update/updateCheck';
import { markWhatsNewSeenForTest } from '../src/features/whats-new/seen';

import { DEFAULT_SETTINGS } from '@/features/settings/settings';
import { settingsStore } from '../src/features/settings/store';

import { resetAppStateForTest } from './appState';
import { ON_3D_BOARD, recordBoard3D } from './boardRenderer';
import { resetOnlineFake } from './onlineFake';
import { Orientation, setOrientation } from './screenOrientationMock';

// `useAnnouncement` reads a keyed game event once per app run (#216). In
// tests one file is one app run, so each test starts with nothing read.
// The race card is answered once per game for the app run too.
beforeEach(() => {
  resetAnnouncements();
  resetRaceOffersForTest();
  // "All dice used" (#575): a phone that never showed the note.
  resetConfirmHintForTest();
  // A friend invite sent from the full setup (#507): no note left for Friends.
  takeInviteSent();
  // The table scene (#509): Home rests on its last frame, and game start
  // plays no intro (a test of it turns it on), so tests tap the opening card.
  resetIntrosForTest();
  resetShownCacheForTest();
  resetSeenTurnsForTest();
  resetAppStateForTest();
  // The phone starts upright (#611, the island side).
  setOrientation(Orientation.PORTRAIT_UP);
});

// Online play (`auth`, `games`, `onlineServer` of `@/services`): each test
// starts with a new in-memory server, nobody signed in, no dev games and
// no note of an online account on the phone (#297).
beforeEach(() => {
  resetOnlineFake();
  // The last loaded account (#567) is per app run.
  forgetAccountForTest();
  forgetDevGamesForTest();
  forgetOnlineAccount();
  // Turn notifications (#285): a new instance on the reset fakes, and no tap opened yet.
  resetTurnPushesForTest();
  forgetPushTapsForTest();
  // Update needed (#390): no answer and no online game screen yet.
  resetUpdateCheckForTest();
  // Save reminders (#404): no first choice yet.
  resetRemindersForTest();
  // What's new (#471): every release seen, so Home's button has no dot.
  markWhatsNewSeenForTest();
  // Play ranked (#532): the rules sheet not seen, no match start noted.
  forgetRankedRulesForTest();
  forgetRankedStartsForTest();
  // Home's hero (#517): no match mode noted.
  forgetLastModesForTest();
  // The app tour (#573): done, so Home never opens it. A test of it sets `new`.
  resetTourForTest('done');
  // Support Tavlaki (#590): "Don't ask again", so no end screen shows the
  // ask card. A test of it calls `resetSupportAskForTest('new')`.
  resetSupportAskForTest('never');
});

// The renderer runs (ADR-0012, parity E2): `jest.setup.ts` sets the
// default board per run (`TEST_BOARD_RENDERER=3d`: `test:board3d`).
beforeEach(() => {
  settingsStore.setState({ boardRenderer: DEFAULT_SETTINGS.boardRenderer });
});

// The 3D run: the board probes read what the screen told the 3D engine.
if (ON_3D_BOARD) recordBoard3D();
