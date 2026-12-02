/**
 * The 3D board run of the screen suites (ADR-0012, parity E2):
 * `TEST_BOARD_RENDERER=3d` picks the 3D board (`test/afterEnv.ts`).
 *
 * `skiaOnly` marks a test that cannot run on the 3D board yet, with the
 * parity row that brings it: it reads the Skia dice tree (Q2), or it counts
 * the Skia board's own drawing (dashed target rings, the dice row, the Skia
 * throw: Q5). The 3D board is checked for the same behavior in
 * `features/board3d` tests; a Q5 test needs a 3D twin that reads the engine. Remove the mark when
 * the row is done.
 */
export const ON_3D_BOARD = process.env.TEST_BOARD_RENDERER === '3d';

export function skiaOnly(_row: 'Q2' | 'Q5'): jest.It {
  return ON_3D_BOARD ? it.skip : it;
}
