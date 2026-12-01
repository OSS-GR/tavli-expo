/**
 * Real 3D dice for the 3D board try-out: a rounded cube in the Carved Walnut
 * die style (`theme.json` `dice.*`), dark pips and a red ace. They cast and
 * take the sun's shadows like the checkers. Not the Blender sprites: those
 * are pictures for the Skia board; here the engine draws a real cube.
 *
 * A die is built in the axes of the game's throw plan (`dieOrientation.ts`:
 * `CUBE_FACES`), so `spinPlan`'s turn and face numbers apply as they are.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { PIP_LAYOUT } from '@/features/board/skia/DieShape';
import { CUBE_FACES, cross } from '@/features/dice-throw/dieOrientation';

/** The Carved Walnut die (`packages/themes/carved-walnut/theme.json`). */
export const DIE_STYLE = {
  face: '#F1E8D3',
  pip: '#151210',
  ace: '#A3241C',
  cornerRadius: 0.197,
  pipRadius: 0.1,
  pipSpacing: 0.245,
} as const;

/** The rounded corner of a die of edge `size` (pt). */
export function dieCorner(size: number): number {
  return size * DIE_STYLE.cornerRadius * 0.6;
}

export interface Die3D {
  /** Place and turn this; its children are in the plan's die axes. */
  readonly group: THREE.Group;
  /** Numbers the faces (by `CUBE_FACES` index) and turns their pips. */
  setFaces(faces: readonly number[], pipTurns: readonly number[]): void;
}

/** A die of edge `size` (pt), its centre at the origin. */
export function createDie(size: number): Die3D {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(size, size, size, 4, dieCorner(size)),
    new THREE.MeshStandardMaterial({ color: DIE_STYLE.face, roughness: 0.38 }),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const pipGeometry = new THREE.CircleGeometry(size * DIE_STYLE.pipRadius, 20);
  const pip = new THREE.MeshStandardMaterial({ color: DIE_STYLE.pip, roughness: 0.6 });
  const ace = new THREE.MeshStandardMaterial({ color: DIE_STYLE.ace, roughness: 0.5 });
  const pips = new THREE.Group();
  group.add(pips);
  const h = size / 2 + 0.05; // just above the face
  const step = size * DIE_STYLE.pipSpacing;

  const setFaces = (faces: readonly number[], pipTurns: readonly number[]) => {
    pips.clear();
    CUBE_FACES.forEach((face, k) => {
      const value = faces[k] ?? 1;
      const n = new THREE.Vector3(...face.normal);
      const u = new THREE.Vector3(...face.u);
      // The pips' "down", as the 2D die reads it (`dieOrientation.ts`).
      const v = new THREE.Vector3(...cross(face.u, face.normal));
      const facing = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      const turn = ((((pipTurns[k] ?? 0) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
      for (const [a, b] of PIP_LAYOUT[value] ?? []) {
        // The same quarter turns as `CubeDieArt`.
        const [pu, pv] =
          turn === 0 ? [a, b] : turn === 1 ? [-b, a] : turn === 2 ? [-a, -b] : [b, -a];
        const dot = new THREE.Mesh(pipGeometry, value === 1 ? ace : pip);
        dot.position
          .copy(n)
          .multiplyScalar(h)
          .addScaledVector(u, pu * step)
          .addScaledVector(v, pv * step);
        dot.quaternion.copy(facing);
        pips.add(dot);
      }
    });
  };
  setFaces([1, 6, 2, 5, 3, 4], [0, 0, 0, 0, 0, 0]);
  return { group, setFaces };
}
