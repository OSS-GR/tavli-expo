/**
 * The 3D board, loaded on first use in a browser (`gameBoard3D.web.ts`).
 * Until it is in, the Skia board draws with the same props, so the screen
 * never waits on an empty space.
 */
import { lazy, Suspense } from 'react';

import type { BoardRendererProps } from '@/features/board/boardRenderer';
import { InteractiveBoard } from '@/features/board/InteractiveBoard';

const Board3D = lazy(() =>
  import('./InteractiveBoard3D').then((m) => ({ default: m.InteractiveBoard3D })),
);

export function LazyBoard3D(props: BoardRendererProps) {
  const { dice: _dice, active: _active, onRendererFailed: _failed, ...skia } = props;
  return (
    <Suspense fallback={<InteractiveBoard {...skia} />}>
      <Board3D {...props} />
    </Suspense>
  );
}
