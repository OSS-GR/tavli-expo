/**
 * What a screen reader hears for the dice on the board: the values, how many
 * are left to play, and why a die cannot be played. Both renderers use it
 * (the Skia `DiceRow`, the 3D board), so they read the same words.
 */
import type { TFunction } from 'i18next';

import type { DieView } from '@/features/game/gameStore';

export function diceLabel(t: TFunction, dice: readonly DieView[], lostReason?: string): string {
  const lost = dice.filter((d) => d.lost === true);
  const rolled = t('game.dice.label', {
    values: dice.map((d) => String(d.value)).join('-'),
    left: dice.filter((d) => !d.used && d.lost !== true).length,
  });
  return lost.length === 0
    ? rolled
    : `${rolled}. ${t('game.dice.lost', { count: lost.length, value: lost[0]?.value })}` +
        (lostReason === undefined ? '' : `. ${lostReason}`);
}
