import { badgeText, NUMBER_FONT_SIZE } from './badgeText';

describe('the count badge number', () => {
  it('puts the middle of its ink on the badge, at the badge size', () => {
    // A "7" at 48: ink from x 3 to 27, from 35 above the baseline to it.
    const ink = { x: 3, y: -35, width: 24, height: 35 };
    const place = badgeText(ink, NUMBER_FONT_SIZE, 6, 100, 50);
    expect(place.scale).toBeCloseTo(6 / NUMBER_FONT_SIZE);
    // Back in board units, the ink's middle is the badge's middle.
    expect((place.x + ink.x + ink.width / 2) * place.scale).toBeCloseTo(100);
    expect((place.y + ink.y + ink.height / 2) * place.scale).toBeCloseTo(50);
  });

  it('keeps a font of the badge size where it is', () => {
    const place = badgeText({ x: 0, y: -4, width: 4, height: 4 }, 6, 6, 10, 10);
    expect(place).toEqual({ scale: 1, x: 8, y: 12 });
  });
});
