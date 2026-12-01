/**
 * The bits of React Native the board scene reads (`Platform`, `PixelRatio`),
 * for the headless screenshots: Vite cannot load React Native itself (Flow).
 * The shots draw the phone board.
 */
export const Platform = {
  OS: 'ios',
  select: <T>(o: { ios?: T; default?: T }) => o.ios ?? o.default,
};
export const PixelRatio = { get: () => 2 };
