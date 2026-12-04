/**
 * Where a count badge draws its number. Skia rounds text bounds and
 * advances to whole units of the font's own size, so a small font (the game
 * review's board, a 9 pt badge) put the number up to a point off its
 * middle. The number is drawn with a font made at a large size
 * (`NUMBER_FONT_SIZE`) and scaled down, and its ink, not its advance, is put
 * on the badge's middle: the rounding is then a fraction of a point.
 */

/** The size the badge font is made at, before it is scaled to the badge. */
export const NUMBER_FONT_SIZE = 48;

/** The number's ink bounds in the font's units, as `SkFont.measureText` gives them. */
export interface InkBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The scale to draw the text at, and its origin in the scaled frame. */
export interface BadgeText {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/**
 * The number with ink `ink` (font size `fontSize`) drawn `size` tall, its
 * ink centered on (`cx`, `cy`). Draw it in a group scaled by `scale`.
 */
export function badgeText(
  ink: InkBounds,
  fontSize: number,
  size: number,
  cx: number,
  cy: number,
): BadgeText {
  const scale = size / fontSize;
  return {
    scale,
    x: cx / scale - (ink.x + ink.width / 2),
    y: cy / scale - (ink.y + ink.height / 2),
  };
}
