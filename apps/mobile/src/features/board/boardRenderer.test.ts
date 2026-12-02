import { BOARD_RENDERERS, boardRendererInUse } from './boardRenderer';

describe('boardRendererInUse', () => {
  it('follows the setting in a dev build', () => {
    expect(boardRendererInUse('3d', true)).toBe('3d');
    expect(boardRendererInUse('skia', true)).toBe('skia');
  });

  it('is always Skia in a store build until the switch', () => {
    for (const choice of BOARD_RENDERERS) expect(boardRendererInUse(choice, false)).toBe('skia');
  });
});
