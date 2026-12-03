/**
 * The choices of the new-game screen (wireframes 4 and 5) and how a local
 * match is set up from them. Pure.
 *
 * Vs bot: the human plays White (at the bottom), the bot plays Black.
 */
import {
  BOT_DIFFICULTIES,
  type Difficulty,
  type OpeningRollRule,
  type TutorialGame,
} from '@tavli/contracts';
import {
  DEFAULT_PRESET_BY_GAME,
  VARIANT_REGISTRY,
  getPreset,
  resolveRules,
  type MatchRules,
  type PerPlayer,
  type PlayerId,
  type PresetId,
  type RuleSet,
  type StandardVariantId,
  type VariantRegistry,
} from '@tavli/engine';
import { TAVLI_MIN_TARGET_POINTS } from '@tavli/online';

/** `bot`: vs the bot. `local`: pass-and-play on one phone. */
export type MatchMode = 'bot' | 'local';

export const MATCH_MODES: readonly MatchMode[] = ['bot', 'local'];

export function isMatchMode(value: unknown): value is MatchMode {
  return value === 'bot' || value === 'local';
}

/** Match lengths on the new-game screen. The owner's default is 3. */
export const MATCH_LENGTHS = [1, 3, 5, 7] as const;

export type MatchLength = (typeof MATCH_LENGTHS)[number];

export function isMatchLength(value: unknown): value is MatchLength {
  return (MATCH_LENGTHS as readonly unknown[]).includes(value);
}

/**
 * The match lengths `game` offers. A full Tavli match has 3, 5 and 7 only
 * (owner, 2026-12-03): with 1 point it would end after the first Portes
 * game. The single games keep every length. The servers refuse a Tavli
 * invite under 3 too (`TAVLI_MIN_TARGET_POINTS`, `@tavli/online`).
 */
export function matchLengthsFor(game: GameChoice): readonly MatchLength[] {
  return game === 'tavli'
    ? MATCH_LENGTHS.filter((n) => n >= TAVLI_MIN_TARGET_POINTS)
    : MATCH_LENGTHS;
}

/**
 * `length` when `game` offers it, else the game's shortest length (3 for
 * Tavli). The pick moves when the player switches to Tavli with 1 picked,
 * and a saved Tavli + 1 choice loads as Tavli + 3.
 */
export function fitMatchLength(game: GameChoice, length: MatchLength): MatchLength {
  const lengths = matchLengthsFor(game);
  return lengths.includes(length) ? length : (lengths[0] ?? length);
}

/**
 * The games of the picker (#109). `tavli` is a full Tavli match: Portes →
 * Plakoto → Fevga in rotation (`docs/rules/tavli-match.md`). A game is
 * open when the engine has every game of its rotation and the board can
 * draw it (`isGameBuilt`). Asodio (#115, #124) is a one-game match of the
 * owner version (`asodio.kafeneio`); it is not in the Tavli rotation.
 */
export const GAME_CHOICES = ['portes', 'plakoto', 'fevga', 'tavli', 'asodio'] as const;

export type GameChoice = (typeof GAME_CHOICES)[number];

export function isGameChoice(value: unknown): value is GameChoice {
  return (GAME_CHOICES as readonly unknown[]).includes(value);
}

/**
 * The rules versions (#241, a part of Kafeneio mode #58): the engine
 * presets a game can start from, the default (`DEFAULT_PRESET_BY_GAME`)
 * first. Only Asodio has more than one. Plakoto plays the federation rules
 * only (owner, 2026-11-13, #514), so a Tavli match has no choice either.
 */
export const RULES_VERSIONS = {
  asodio: ['asodio.kafeneio', 'asodio.aceyDeuceyGreek', 'asodio.aceyDeuceyAmerican'],
} as const satisfies { readonly [G in GameChoice]?: readonly [PresetId, ...PresetId[]] };

/** A game with a rules version choice. */
export type VersionedGame = keyof typeof RULES_VERSIONS;

/** A rules version (an engine preset id) of `G`. */
export type RulesVersion<G extends VersionedGame = VersionedGame> =
  (typeof RULES_VERSIONS)[G][number];

/** The chosen rules version of each game that has a choice. */
export type RulesVersions = { readonly [G in VersionedGame]: RulesVersion<G> };

export const DEFAULT_RULES_VERSIONS: RulesVersions = {
  asodio: RULES_VERSIONS.asodio[0],
};

export function isVersionedGame(game: unknown): game is VersionedGame {
  return game === 'asodio';
}

/**
 * The game whose rules version a match of `game` plays: Asodio for an
 * Asodio match, else `null` (the other games have one preset).
 */
export function versionedGameOf(game: GameChoice): VersionedGame | null {
  return isVersionedGame(game) ? game : null;
}

/**
 * Presets that matches of `game` played before #514, when Plakoto had a
 * rules version choice: the old Plakoto default (`plakoto`, resign or play
 * on), and a Tavli match with the federation Plakoto (#247). A saved match
 * of such a preset still loads and plays on with its own rules, and
 * history still reads its record. No new match starts with one.
 */
export function legacyPresets(game: GameChoice): readonly PresetId[] {
  if (game === 'plakoto') return ['plakoto'];
  if (game === 'tavli') return ['plakoto.federation'];
  return [];
}

/** True when `value` is a rules version of `game`. */
export function isRulesVersion<G extends VersionedGame>(
  game: G,
  value: unknown,
): value is RulesVersion<G> {
  return (RULES_VERSIONS[game] as readonly unknown[]).includes(value);
}

/**
 * Any saved value as rules versions: a missing or wrong one is the default
 * (#241). A Plakoto version from before #514 is dropped.
 */
export function sanitizeVersions(raw: unknown): RulesVersions {
  const input = isRecord(raw) ? raw : {};
  const asodio = input['asodio'];
  return {
    asodio: isRulesVersion('asodio', asodio) ? asodio : DEFAULT_RULES_VERSIONS.asodio,
  };
}

/** The default engine preset of each game. */
const GAME_PRESETS: { readonly [G in GameChoice]: PresetId } = {
  portes: DEFAULT_PRESET_BY_GAME.portes,
  plakoto: DEFAULT_PRESET_BY_GAME.plakoto,
  fevga: DEFAULT_PRESET_BY_GAME.fevga,
  tavli: 'tavli',
  asodio: DEFAULT_PRESET_BY_GAME.asodio,
};

/**
 * The engine preset of a match of `game`: its chosen rules version, if it
 * has a choice. A Tavli match is the `tavli` preset: each game plays its
 * default preset (`gameRules`, `docs/rules/tavli-match.md`).
 */
export function gamePreset(
  game: GameChoice,
  versions: RulesVersions = DEFAULT_RULES_VERSIONS,
): PresetId {
  return isVersionedGame(game) ? versions[game] : GAME_PRESETS[game];
}

/**
 * The rules versions that `preset`, the match preset of a match of `game`,
 * stands for, on top of `base` (the reverse of `gamePreset`): a version of
 * the game's versioned game (`versionedGameOf`) is that version, the
 * game's default preset (`tavli` for a Tavli match) is the default
 * version. Any other preset leaves `base` as it is.
 */
export function versionsOfPreset(
  game: GameChoice,
  preset: unknown,
  base: RulesVersions = DEFAULT_RULES_VERSIONS,
): RulesVersions {
  const versioned = versionedGameOf(game);
  if (versioned === null) return base;
  if (isRulesVersion(versioned, preset)) return { ...base, [versioned]: preset };
  const standard = { ...base, [versioned]: DEFAULT_RULES_VERSIONS[versioned] };
  return preset === gamePreset(game) ? standard : base;
}

/**
 * How a match of `game` scores a game (`scoring.method` of its preset): the
 * New game hint names mono and diplo only when they exist (#245). Acey-Deucey
 * American is `perChecker`. A Tavli match scores like its three games.
 */
export function gameScoring(
  game: GameChoice,
  versions: RulesVersions = DEFAULT_RULES_VERSIONS,
): RuleSet['scoring']['method'] {
  return getPreset(gamePreset(game, versions)).scoring.method;
}

type DefaultVersion = { [G in VersionedGame]: (typeof RULES_VERSIONS)[G][0] }[VersionedGame];

/** A rules version that is not its game's default (#241). */
export type OtherVersion = Exclude<RulesVersion, DefaultVersion>;

/**
 * The rules version of a preset when it is not its game's default, else
 * `null` (a default preset, `tavli`, or a game with no choice). History and
 * the rules page name only such a version.
 */
export function otherVersion(presetId: PresetId): OtherVersion | null {
  for (const versions of Object.values(RULES_VERSIONS)) {
    if ((versions as readonly PresetId[]).indexOf(presetId) > 0) return presetId as OtherVersion;
  }
  return null;
}

/**
 * The text key of each rules version (`newGame.rulesVersion.<key>`): an
 * engine id has a dot, and a dot nests keys in i18next.
 */
export const VERSION_KEYS = {
  'asodio.kafeneio': 'asodioKafeneio',
  'asodio.aceyDeuceyGreek': 'asodioGreek',
  'asodio.aceyDeuceyAmerican': 'asodioAmerican',
} as const satisfies { readonly [V in RulesVersion]: string };

/** The game itself for a one-game match; `null` for the Tavli rotation. */
function singleGame(game: GameChoice): StandardVariantId | null {
  return game === 'tavli' ? null : game;
}

/**
 * The house rule for the opening roll (#207): the engine flag
 * `match.openingRoll` (`docs/rules/tavli-match.md`, "Who starts the first
 * game"). `useOpeningDice` is the federation rule and the default.
 */
export type { OpeningRollRule };

// `OpeningRollRule` lives in contracts (it is an analytics value id too);
// it must name exactly the engine's values. A type error here says they differ.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const SAME_AS_ENGINE: Same<OpeningRollRule, MatchRules['openingRoll']> = true;
void SAME_AS_ENGINE;

/** The choices on the new-game screen, default first. */
export const OPENING_ROLL_RULES = [
  'useOpeningDice',
  'rerollBoth',
  'chosenStarterRolls',
] as const satisfies readonly OpeningRollRule[];

export const DEFAULT_OPENING_ROLL: OpeningRollRule = 'useOpeningDice';

export function isOpeningRollRule(value: unknown): value is OpeningRollRule {
  return (OPENING_ROLL_RULES as readonly unknown[]).includes(value);
}

/**
 * The rules of a new match of `game`: its preset (`resolveRules`). A
 * one-game match plays only that game: the Plakoto and Fevga presets keep
 * the shared rotation Portes → Plakoto → Fevga (`NEUTRAL` in the engine), so
 * we set `match.rotation` to the game ("single game" in `tavli-match.md`).
 * Tavli keeps its rotation Portes → Plakoto → Fevga. `openingRoll` is the
 * house rule (#207); the preset's own value (the federation rule) is the
 * default. `versions` picks the preset of Asodio (#241, `gamePreset`).
 */
export function gameRuleSet(
  game: GameChoice,
  openingRoll: OpeningRollRule = DEFAULT_OPENING_ROLL,
  versions: RulesVersions = DEFAULT_RULES_VERSIONS,
): RuleSet {
  return resolveRules(gamePreset(game, versions), {
    match: { openingRoll, rotation: gameRotation(game) },
  });
}

/** The games one match of `game` plays, in order: one entry, or three for Tavli. */
export function gameRotation(game: GameChoice): readonly StandardVariantId[] {
  const only = singleGame(game);
  return only === null ? getPreset(gamePreset(game)).match.rotation : [only];
}

/**
 * The games the board can draw and play (#108, #124). Add a game here once
 * the board supports it.
 */
export const BOARD_GAMES: ReadonlySet<StandardVariantId> = new Set([
  'portes',
  'plakoto',
  'fevga',
  'asodio',
]);

/** True when the engine can play every game of the rotation and the board can draw it. */
export function isGameBuilt(
  game: GameChoice,
  registry: VariantRegistry = VARIANT_REGISTRY,
): boolean {
  return gameRotation(game).every((variant) => registry.has(variant) && BOARD_GAMES.has(variant));
}

/**
 * The bot levels this build can play, per game. A game with no level is
 * locked vs the bot. Tavli needs a level for each game of its rotation.
 * See `features/bot/levels.ts`.
 */
export type GameLevels = { readonly [G in GameChoice]: readonly Difficulty[] };

/**
 * `levels` for every built game, then `overrides` per game. A game that
 * is not built gets none. Handy for tests and fakes.
 */
export function gameLevels(
  levels: readonly Difficulty[],
  overrides: { readonly [G in GameChoice]?: readonly Difficulty[] } = {},
): GameLevels {
  const entries = GAME_CHOICES.map((game) => [
    game,
    overrides[game] ?? (isGameBuilt(game) ? levels : []),
  ]);
  return Object.fromEntries(entries) as GameLevels;
}

/** Every built game at every level (the default). */
export const ALL_GAME_LEVELS: GameLevels = gameLevels(BOT_DIFFICULTIES);

/**
 * Can the player start `game` in this mode? Pass-and-play needs only the
 * engine. Vs bot also needs a bot level for the game.
 */
export function isGameOpen(game: GameChoice, mode: MatchMode, levels: GameLevels): boolean {
  if (!isGameBuilt(game)) return false;
  return mode === 'local' || levels[game].length > 0;
}

/** Names longer than this are cut (wireframe 5). */
export const MAX_NAME_LENGTH = 16;

export const HUMAN_SIDE: PlayerId = 'white';
export const BOT_SIDE: PlayerId = 'black';

export interface MatchSetup {
  readonly mode: MatchMode;
  /** The game (#109). Default: Portes. */
  readonly game: GameChoice;
  readonly targetPoints: MatchLength;
  /** Used vs bot only. */
  readonly botLevel: Difficulty;
  /** Pass-and-play names as typed (trimmed). Empty = "Player 1" / "Player 2". */
  readonly names: PerPlayer<string>;
  /** The house rule for the opening roll (#207). Default: the federation rule. */
  readonly openingRoll: OpeningRollRule;
  /**
   * The rules version of Asodio (#241). It stays when another game is
   * picked; only an Asodio match plays it. Default: `DEFAULT_PRESET_BY_GAME`.
   * Plakoto had one too before #514; `sanitizeSetup` drops it.
   */
  readonly rulesVersions: RulesVersions;
}

export function defaultSetup(mode: MatchMode): MatchSetup {
  return {
    mode,
    game: 'portes',
    targetPoints: 1,
    botLevel: 'easy',
    names: { white: '', black: '' },
    openingRoll: DEFAULT_OPENING_ROLL,
    rulesVersions: DEFAULT_RULES_VERSIONS,
  };
}

/**
 * The setup of the first game after the tutorial (#128): the game of the
 * lessons (Portes, or Plakoto, Fevga or Asodio after their lessons, #149,
 * #159) vs the
 * Easy bot (or the easiest level this build has), with the standard
 * opening roll and the default rules version of the game: the tutorial
 * teaches no house rule (#207, #241). The match length and the versions of
 * the other games come from `base` (the last choices).
 */
export function firstGameSetup(
  base: MatchSetup,
  levels: GameLevels = ALL_GAME_LEVELS,
  game: TutorialGame = 'portes',
): MatchSetup {
  const rulesVersions = isVersionedGame(game)
    ? { ...base.rulesVersions, [game]: DEFAULT_RULES_VERSIONS[game] }
    : base.rulesVersions;
  return sanitizeSetup(
    {
      ...base,
      mode: 'bot',
      game,
      botLevel: 'easy',
      openingRoll: DEFAULT_OPENING_ROLL,
      rulesVersions,
    },
    'bot',
    levels,
  );
}

/** Trims a typed name and cuts it to `MAX_NAME_LENGTH` characters. */
export function cleanName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return [...value.trim()].slice(0, MAX_NAME_LENGTH).join('').trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface SanitizeOptions {
  /**
   * Keep any built game, even one the bot cannot play now (a saved match:
   * its log already holds the game), and its match length (a Tavli match
   * of 1 point from before 2026-12-03). Default: a locked game becomes
   * Portes, and a length the game does not offer becomes its shortest
   * (`fitMatchLength`).
   */
  readonly keepBuiltGame?: boolean;
}

/**
 * Turns any saved value into a valid setup for `mode`. Bad fields fall
 * back to the defaults (an unknown opening roll rule or rules version
 * too). A game that is locked in this mode becomes Portes. A Tavli match
 * of 1 point becomes 3. A bot level this build cannot play for the game
 * becomes the easiest one it can (`levels`).
 */
export function sanitizeSetup(
  raw: unknown,
  mode: MatchMode,
  levels: GameLevels = ALL_GAME_LEVELS,
  options: SanitizeOptions = {},
): MatchSetup {
  const d = defaultSetup(mode);
  const input = isRecord(raw) ? raw : {};
  const names = isRecord(input['names']) ? input['names'] : {};
  const level = input['botLevel'];
  const wanted = input['game'];
  const game =
    isGameChoice(wanted) &&
    (options.keepBuiltGame ? isGameBuilt(wanted) : isGameOpen(wanted, mode, levels))
      ? wanted
      : d.game;
  const gameLevels = levels[game];
  const targetPoints = isMatchLength(input['targetPoints'])
    ? input['targetPoints']
    : d.targetPoints;
  return {
    mode,
    game,
    targetPoints: options.keepBuiltGame ? targetPoints : fitMatchLength(game, targetPoints),
    botLevel: gameLevels.includes(level as Difficulty)
      ? (level as Difficulty)
      : (gameLevels[0] ?? d.botLevel),
    names: { white: cleanName(names['white']), black: cleanName(names['black']) },
    // Saves and last choices before #207 have none: the federation rule.
    openingRoll: isOpeningRollRule(input['openingRoll']) ? input['openingRoll'] : d.openingRoll,
    // Saves and last choices before #241 have none: the default presets.
    rulesVersions: sanitizeVersions(input['rulesVersions']),
  };
}

/**
 * The player names inside the engine match. The screen shows names from
 * the setup (in the app language), so these are only labels for the log.
 */
export function enginePlayers(setup: MatchSetup): PerPlayer<string> {
  if (setup.mode === 'bot') return { white: 'you', black: 'bot' };
  return {
    white: setup.names.white || 'player-1',
    black: setup.names.black || 'player-2',
  };
}
