import { BOARD_RENDERERS, boardRendererInUse } from './boardRenderer';

describe('boardRendererInUse', () => {
  it('follows the setting in a dev build', () => {
    expect(boardRendererInUse('3d', true)).toBe('3d');
    expect(boardRendererInUse('skia', true)).toBe('skia');
  });

  it('is always the 3D board in a store build', () => {
    for (const choice of BOARD_RENDERERS) expect(boardRendererInUse(choice, false)).toBe('3d');
  });
});

describe('DEFAULT_BOARD_RENDERER', () => {
  it('is the 3D board (Jest runs set their own, jest.setup.ts)', () => {
    const actual = jest.requireActual<typeof import('./boardRenderer')>('./boardRenderer');
    expect(actual.DEFAULT_BOARD_RENDERER).toBe('3d');
  });
});
