/**
 * Online games, in pure TypeScript (#251): the game model the server runs
 * (`online-game.ts`), the checks around each call (`calls.ts`), the invite
 * checks and codes (`invites.ts`), the block and report checks
 * (`safety.ts`), the friends checks (`friends.ts`), the rating math (`ratings.ts`), Play ranked
 * matching (`matchmaking.ts`), the record of a game for the review
 * (`game-record.ts`), the "my games" summaries
 * (`summaries.ts`), moving a guest into an account (`guest-move.ts`),
 * and an in-memory server that gives a
 * `GameTransport` and an `Invites` per player (`memory-server.ts`).
 *
 * It depends only on `@tavli/engine` and `@tavli/contracts`. The Convex
 * functions in `apps/server` and the app both use it. See
 * `docs/architecture/online-game-service.md`.
 */

export {
  NEW_RATING,
  RatingsError,
  afterRatedMatch,
  checkRatingsSaved,
  experienceFactor,
  friendsBoardRows,
  globalBoardRows,
  isBoardable,
  matchStakes,
  pairOf,
  planRatedMatch,
  shownRating,
  utcDay,
  winChance,
  type BoardPlayer,
  type MatchStakes,
  type PairCount,
  type RatingRecord,
} from './ratings';
export {
  MatchmakingError,
  candidatePairs,
  checkRankedChoice,
  checkSeekSaved,
  checkSeekUsername,
  countLooking,
  inRange,
  isMatchedSeekDone,
  isSeekExpired,
  liveSince,
  matchedPlayers,
  matchedSeek,
  mayPair,
  PAIR_CHECKS_PER_RUN,
  pickPairs,
  planSeek,
  waitingSeek,
  type SeekRecord,
  type SeekState,
} from './matchmaking';
export { checkGameNumber, checkRecordCall, gameRecordLog, gamesOver } from './game-record';
export { NO_NAMES, nameFrom, namesOf, pickGuestNumber, type NameRecord } from './names';
export {
  checkUsername,
  isAllowedUsername,
  foldLetters,
  myUsernameOf,
  nextUsernameChange,
  planUsername,
  usernameKey,
  type PlanUsernameInput,
  type UsernameCheck,
  type UsernamePatch,
  type UsernamePlan,
  type UsernameProblem,
  type UsernameRecord,
} from './usernames';
export {
  NO_TIMEOUTS,
  OnlineGameError,
  advance,
  answerPrompt,
  checkDraft,
  createOnlineMatch,
  deadlineAfter,
  isTimedOut,
  loadFlow,
  loadStored,
  losesRankedMatch,
  matchEndReason,
  mayRollOpening,
  onlineGameRules,
  playTurn,
  resign,
  rollDice,
  sideOf,
  storeFlow,
  storeStep,
  timeOut,
  timeoutsAfter,
  toView,
  waitingFor,
} from './online-game';
export type {
  CreateOnlineMatchOptions,
  LoadedFlow,
  SavedDraft,
  SteppedFlow,
  StoredFlow,
  TimeOutOptions,
  ViewInput,
} from './online-game';
export {
  SERVER_ACTOR,
  TIMED_OUT_ERROR,
  callTimedOut,
  checkCall,
  checkNewGame,
  checkRankedGame,
  checkTurnTimeMinutes,
  checkViewer,
  eventActor,
  matchStatus,
  nextDeadline,
  nextDraft,
  rollCallVersion,
  rollDeadline,
  scheduledCheck,
} from './calls';
export type { SavedGame } from './calls';
export {
  InviteError,
  MAX_CODE_TRIES,
  MAX_OPEN_INVITES,
  TAVLI_MIN_TARGET_POINTS,
  checkAddressee,
  checkAnswer,
  checkCancel,
  checkInviteCap,
  checkNotBlocked,
  inviteSeenBy,
  countOpenInvites,
  inviteExpiresAt,
  inviteStatus,
  inviteVisibleTo,
  isInviteExpired,
  minTargetPoints,
  newInvite,
  newInviteCode,
  pickInviteCode,
  pickInviteCodeNow,
  randomCode,
  toInviteView,
} from './invites';
export type { InviteRecord, NewInviteOptions } from './invites';
export {
  FriendsError,
  NO_RECORD,
  checkFriendCaps,
  checkFriendTarget,
  checkFriendUsername,
  checkFriends,
  checkOpenRequest,
  checkSaved,
  checkSearchCap,
  friendStatusOf,
  newFriendToken,
  pickFriendToken,
  pickFriendTokenNow,
  planRequest,
  playerCardOf,
  recentOpponents,
  recordAfter,
  recordOf,
  searchWindowStart,
} from './friends';
export type {
  FriendRequestRecord,
  PlanRequestInput,
  PlayerCardInput,
  RecentGame,
  RecordGame,
  RequestPlan,
  RequestRoute,
} from './friends';
export {
  SafetyError,
  checkBlockCap,
  checkMet,
  checkReason,
  checkReportCap,
  checkTarget,
  namesSeenBy,
  reportWindowStart,
} from './safety';
export {
  CHAT_KEEP_MS,
  ChatError,
  NO_CHAT_PLAYER,
  chatBanned,
  chatExpired,
  chatGameNumber,
  chatSeenBy,
  chatStatus,
  cleanChatText,
  hasBadWord,
  hasLink,
  planChatMessage,
  reportedChat,
} from './chat';
export type {
  ChatPlan,
  ChatPlayer,
  ChatStatusInput,
  PlanChatInput,
  StoredChatMessage,
} from './chat';
export {
  guestGameMove,
  renamePlayerInEvent,
  renamePlayerInFlow,
  renamePlayers,
  type GuestGameMove,
} from './guest-move';
export { latestGames, newestFirst, summarizeGame } from './summaries';
export { makeMyData, myDataAccount, myDataGame, myDataInvite, myDataRating } from './my-data';
export type { SummaryInput } from './summaries';
export { createMemoryGameServer } from './memory-server';
export type {
  LoggedEvent,
  MemoryGameServer,
  MemoryGameServerOptions,
  MemoryReport,
} from './memory-server';
