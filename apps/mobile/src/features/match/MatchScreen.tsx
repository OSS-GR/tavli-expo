/**
 * A local match on the board screen: the board (GameScreen), the bot vs
 * the human, the in-game menu and the resign dialogs. Both modes get the
 * Hint button (#209): the screen passes the bot's Analyzer. When the match is
 * over it calls `onMatchOver` (the match-end screen, wireframe 9).
 *
 * Navigation stays in the route (`app/game/[id].tsx`); this screen only
 * calls the `on…` props.
 */
import type { Analyzer } from '@tavli/bot';
import type { BotRunner } from '@tavli/contracts';
import { opponent, type PlayerId } from '@tavli/engine';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Sheet } from '@/components/Sheet';
import { BOT_SPEED_TIMING, type BotTiming } from '@/features/bot/botTurn';
import { useGameStore } from '@/features/game/gameStore';
import { GameScreen, type BotSeat } from '@/features/game/GameScreen';
import { winType } from '@/features/game/turnNotices';
import { sendHintShown } from '@/features/hint/hintAnalytics';
import { useSettings } from '@/features/settings/store';
import { analyzer as appAnalyzer, botLevels, botRunner, createLocalRng } from '@/services';

import { GameMenu } from './GameMenu';
import { canResignGame, previewResign, resignMatchText, resigningPlayer } from './resign';
import { seatsFor } from './seats';
import type { MatchSession } from './sessions';
import { BOT_SIDE } from './setup';
import { currentGameLabel, currentGameLine, nextGameLabel, variantName } from './summary';

export interface MatchScreenProps {
  session: MatchSession;
  /** Another screen is on top (Settings): the bot waits. */
  paused?: boolean;
  onExit: () => void;
  onSettings: () => void;
  onRules: () => void;
  /** The match is over: open the match-end screen. */
  onMatchOver: () => void;
  /** "Review" on the game-end sheet: the review of the game that just ended (#215). */
  onReview?: () => void;
  /**
   * Support Tavlaki (#590): opens the Support screen from the ask card,
   * which may show over a game-end sheet. Without it the games here are
   * not counted for the ask.
   */
  onSupport?: () => void;
  /** For tests: another runner, or bot timing on top of the Bot speed setting. */
  runner?: BotRunner;
  botTiming?: Partial<BotTiming>;
  /** For tests: timing on top of the fast forward timing. */
  fastForwardTiming?: Partial<BotTiming>;
  /** For tests: another Analyzer for the Hint button. */
  analyzer?: Analyzer;
}

type Overlay = 'none' | 'menu' | 'resignGame' | 'resignMatch';

export function MatchScreen({
  session,
  paused = false,
  onExit,
  onSettings,
  onRules,
  onMatchOver,
  onReview,
  onSupport,
  runner = botRunner,
  botTiming,
  fastForwardTiming,
  analyzer = appAnalyzer,
}: MatchScreenProps) {
  const { t } = useTranslation();
  const { setup, store } = session;
  const flow = useGameStore(store, (s) => s.flow);
  const dispatch = useGameStore(store, (s) => s.dispatch);
  const [overlay, setOverlay] = useState<Overlay>('none');
  // Dev builds: the menu's Replay intro plays the game-start intro again.
  const [introReplay, setIntroReplay] = useState(0);
  const [uiRng] = useState(() => createLocalRng());
  // A new speed applies from the bot's next turn.
  const botSpeed = useSettings((s) => s.botSpeed);

  const seats = seatsFor(setup, t);
  const name = (player: PlayerId) => seats[player].name;
  const bot: BotSeat | undefined =
    setup.mode === 'bot'
      ? {
          player: BOT_SIDE,
          difficulty: setup.botLevel,
          runner,
          rng: uiRng,
          timing: { ...BOT_SPEED_TIMING[botSpeed], ...botTiming },
          // Fast forward a race: your side plays at the strongest level of this game.
          fastForward: {
            difficulty: botLevels[setup.game].at(-1) ?? setup.botLevel,
            ...(fastForwardTiming ? { timing: fastForwardTiming } : {}),
            onAutoEvent: (logIndex) => store.getState().markAutoEvent(logIndex),
          },
        }
      : undefined;

  const game = t(`games.${setup.game}`);
  // The game on the board: the chosen game, or this game of the Tavli rotation.
  const playing = variantName(flow.game.state.variant, t);
  const gameLabel = currentGameLabel(flow, t);
  const gameLine = currentGameLine(flow, t);
  const nextLabel =
    flow.game.phase === 'game-over' && flow.match.status !== 'finished'
      ? nextGameLabel(flow.match, t)
      : undefined;
  // "Portes · vs Bot (Easy)": the menu adds the score and the target.
  const about =
    setup.mode === 'bot'
      ? t('home.continue.vsBot', { game, level: t(`bot.levels.${setup.botLevel}`) })
      : t('home.continue.local', { game });

  const resigner = resigningPlayer(flow, setup.mode);
  const gameResignable = canResignGame(flow, resigner);
  const close = () => setOverlay('none');

  let content = null;
  if (overlay === 'menu') {
    content = (
      <GameMenu
        gameLabel={gameLabel}
        {...(gameLine ? { gameLine } : {})}
        about={about}
        score={{
          names: { white: name('white'), black: name('black') },
          score: flow.match.score,
          target: flow.match.targetPoints,
        }}
        resignGameHint={
          gameResignable
            ? t('game.menu.resignGamePoints', {
                name: name(opponent(resigner)),
                // What the engine would score now: mono, diplo or per checker.
                count: previewResign(flow, resigner).result.points,
              })
            : null
        }
        resignMatchHint={
          resigner !== null
            ? t('game.menu.resignMatchHint', { name: name(opponent(resigner)) })
            : null
        }
        rulesLabel={t('game.menu.rules', { game: playing })}
        boardView={setup.mode !== 'bot'}
        onResignGame={() => setOverlay('resignGame')}
        onResignMatch={() => setOverlay('resignMatch')}
        onRules={() => {
          close();
          onRules();
        }}
        onSettings={() => {
          close();
          onSettings();
        }}
        {...(__DEV__
          ? {
              onReplayIntro: () => {
                close();
                setIntroReplay((n) => n + 1);
              },
            }
          : {})}
        exitHint={t('game.menu.exitHint')}
        onExit={() => {
          close();
          onExit();
        }}
        onResume={close}
      />
    );
  } else if (overlay === 'resignGame' && gameResignable) {
    const { result, score: after } = previewResign(flow, resigner);
    const winner = opponent(resigner);
    const you = seats[resigner].you;
    const vars = { winner: name(winner), loser: name(resigner), count: result.points };
    let body: string;
    switch (winType(result, flow.game.state.rules.scoring.method)) {
      case 'mono':
        body = you ? t('game.resign.mono_you', vars) : t('game.resign.mono', vars);
        break;
      case 'diplo':
        body = you ? t('game.resign.diplo_you', vars) : t('game.resign.diplo', vars);
        break;
      case 'points':
        body = t('game.resign.points', vars);
        break;
      case 'perChecker':
        // Acey-Deucey American (#245): the engine's points are the checkers
        // the resigning player has not borne off. The dialog says so.
        body = you ? t('game.resign.perCheckerYou', vars) : t('game.resign.perChecker', vars);
        break;
    }
    content = (
      <ConfirmDialog
        testID="resign-game-dialog"
        title={t('game.resign.gameTitle')}
        lines={[body]}
        note={t('game.resign.after', {
          score: t('game.end.score', {
            white: name('white'),
            black: name('black'),
            whiteScore: after.white,
            blackScore: after.black,
          }),
          target: flow.match.targetPoints,
        })}
        confirmLabel={t('game.resign.confirm')}
        cancelLabel={t('game.resign.keep')}
        onConfirm={() => {
          dispatch({ type: 'resign', player: resigner });
          close();
        }}
        onCancel={close}
      />
    );
  } else if (overlay === 'resignMatch' && resigner !== null) {
    const { lines, note } = resignMatchText(flow, resigner, name, t);
    content = (
      <ConfirmDialog
        testID="resign-match-dialog"
        title={t('game.resign.matchTitle')}
        lines={lines}
        {...(note === undefined ? {} : { note })}
        confirmLabel={t('game.resign.confirm')}
        cancelLabel={t('game.resign.keep')}
        onConfirm={() => {
          dispatch({ type: 'resignMatch', player: resigner });
          close();
        }}
        onCancel={close}
      />
    );
  }

  return (
    <>
      <GameScreen
        store={store}
        seats={seats}
        openingTaps={setup.mode === 'bot' ? 'one' : 'perPlayer'}
        {...(bot ? { bot } : {})}
        paused={paused || overlay !== 'none'}
        away={paused}
        // The menu or a dialog is open: screen readers skip the game under it.
        covered={content !== null}
        onOpenMenu={() => setOverlay('menu')}
        introReplay={introReplay}
        onHome={onExit}
        onMatchOver={onMatchOver}
        {...(onReview ? { onReview } : {})}
        {...(onSupport ? { supportAsk: { onSupport } } : {})}
        gameLabel={gameLabel}
        {...(nextLabel ? { nextGameLabel: nextLabel } : {})}
        analyzer={analyzer}
        onHintShown={() => sendHintShown(setup.game, flow.game.state.variant)}
      />
      <Sheet
        visible={content !== null}
        onClose={close}
        closeLabel={t('game.menu.resume')}
        look={overlay === 'menu' ? 'raised' : 'dialog'}
        // The game screen turns with the phone (#185); its menu and dialogs too.
        turns>
        {content}
      </Sheet>
    </>
  );
}
