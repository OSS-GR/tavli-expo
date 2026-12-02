/**
 * The 3D board run of the screen suites (ADR-0012, parity E2):
 * `TEST_BOARD_RENDERER=3d` picks the 3D board (`test/afterEnv.ts`).
 *
 * `skiaOnly` marks a test that cannot run on the 3D board yet, with the
 * parity row that brings it: it reads the Skia dice tree (Q2), or it needs a
 * layout the 3D board does not draw yet (P2, phase 3). Remove the mark when
 * the row is done.
 */
export const ON_3D_BOARD = process.env.TEST_BOARD_RENDERER === '3d';

export function skiaOnly(_row: 'Q2' | 'P2'): jest.It {
  return ON_3D_BOARD ? it.skip : it;
}
