/**
 * The content of the What's new page (#471): what each app update added.
 *
 * Add an entry when a feature lands, in the release of the next store
 * build (add a release at the top when there is none yet). Each entry
 * needs a `title`, a `body` and a `where` in `en.json` and `el.json`,
 * under `whatsNew.entries.<id>` (a test checks all three). The body says
 * what the feature is in one or two plain sentences; `where` says where
 * to find it. List only built features: never
 * "coming soon".
 *
 * A new release at the top puts a dot on Home's What's new button for
 * players who update (`seen.ts`). Never change the id of a release that shipped: the
 * phone saves it.
 */
import type { IconName } from '@/components/icons';

/** The entries the page can show. Each one has its strings in `whatsNew.entries`. */
export type WhatsNewEntryId =
  | 'home'
  | 'boardStart'
  | 'playFriend'
  | 'joinCode'
  | 'turnPushes'
  | 'signIn'
  | 'usernames'
  | 'friends'
  | 'leaderboards'
  | 'reportBlock'
  | 'fastForward'
  | 'quickInvites'
  | 'newLook'
  | 'grabAChair'
  | 'plakotoFederation'
  | 'matchingColors'
  | 'turnClock'
  | 'playRanked'
  | 'homeHero'
  | 'gameLayout'
  | 'howToPlay'
  | 'appTour'
  | 'lostDice'
  | 'support'
  | 'signOutEverywhere'
  | 'downloadData'
  | 'onlineReview'
  | 'widerBoard'
  | 'passInlay'
  | 'swipeRoll'
  | 'takeBack'
  | 'betterPushes'
  | 'quickFriends'
  | 'foldable'
  | 'friendPage'
  | 'opponentCard'
  | 'chat'
  | 'blockedTurns'
  | 'pickFriend'
  | 'boards3d'
  | 'catchUpTurn'
  | 'faceToFace';

export interface WhatsNewEntry {
  readonly id: WhatsNewEntryId;
  /** A Lucide icon from `components/icons.ts`. */
  readonly icon: IconName;
}

export interface WhatsNewRelease {
  /** The day of the store build, `YYYY-MM-DD`. It is also the id the phone saves. */
  readonly date: string;
  readonly entries: readonly WhatsNewEntry[];
}

/** Every release, newest first. */
export const RELEASES: readonly WhatsNewRelease[] = [
  {
    date: '2026-12-08',
    entries: [{ id: 'faceToFace', icon: 'users' }],
  },
  {
    date: '2026-12-05',
    entries: [{ id: 'catchUpTurn', icon: 'history' }],
  },
  {
    date: '2026-12-04',
    entries: [{ id: 'boards3d', icon: 'layers' }],
  },
  {
    date: '2026-11-28',
    entries: [
      { id: 'blockedTurns', icon: 'lock' },
      { id: 'pickFriend', icon: 'users' },
    ],
  },
  {
    date: '2026-11-25',
    entries: [{ id: 'chat', icon: 'messageCircle' }],
  },
  {
    date: '2026-11-21',
    entries: [
      { id: 'betterPushes', icon: 'bell' },
      { id: 'quickFriends', icon: 'userPlus' },
      { id: 'foldable', icon: 'smartphone' },
      { id: 'friendPage', icon: 'users' },
      { id: 'opponentCard', icon: 'user' },
    ],
  },
  {
    date: '2026-11-20',
    entries: [
      { id: 'swipeRoll', icon: 'dices' },
      { id: 'takeBack', icon: 'undo' },
    ],
  },
  {
    date: '2026-11-19',
    entries: [{ id: 'boardStart', icon: 'smartphone' }],
  },
  {
    date: '2026-11-18',
    entries: [
      { id: 'signOutEverywhere', icon: 'logOut' },
      { id: 'downloadData', icon: 'share' },
      { id: 'onlineReview', icon: 'chart' },
      { id: 'widerBoard', icon: 'smartphone' },
      { id: 'passInlay', icon: 'dices' },
    ],
  },
  {
    date: '2026-11-17',
    entries: [{ id: 'support', icon: 'heart' }],
  },
  {
    date: '2026-11-15',
    entries: [
      { id: 'homeHero', icon: 'house' },
      { id: 'gameLayout', icon: 'smartphone' },
      { id: 'howToPlay', icon: 'book' },
      { id: 'appTour', icon: 'compass' },
      { id: 'lostDice', icon: 'dices' },
    ],
  },
  {
    date: '2026-11-13',
    entries: [
      { id: 'playRanked', icon: 'trophy' },
      { id: 'turnClock', icon: 'clock' },
      { id: 'matchingColors', icon: 'palette' },
      { id: 'plakotoFederation', icon: 'book' },
    ],
  },
  {
    date: '2026-11-12',
    entries: [{ id: 'grabAChair', icon: 'sparkles' }],
  },
  {
    date: '2026-11-11',
    entries: [
      { id: 'newLook', icon: 'palette' },
      { id: 'quickInvites', icon: 'handshake' },
    ],
  },
  {
    date: '2026-11-10',
    entries: [
      { id: 'signIn', icon: 'keyRound' },
      { id: 'usernames', icon: 'user' },
      { id: 'friends', icon: 'users' },
      { id: 'leaderboards', icon: 'trophy' },
      { id: 'reportBlock', icon: 'flag' },
      { id: 'fastForward', icon: 'fastForward' },
    ],
  },
  {
    date: '2026-11-02',
    entries: [
      { id: 'home', icon: 'house' },
      { id: 'playFriend', icon: 'globe' },
      { id: 'joinCode', icon: 'keyboard' },
      { id: 'turnPushes', icon: 'bell' },
    ],
  },
];

/** Noon UTC of a release day, so the date is the same day in every time zone. */
export function releaseTime(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, 12);
}
