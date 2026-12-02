/**
 * Real 3D dice for the 3D board try-out: a rounded cube in the Carved Walnut
 * die style (`theme.json` `dice.*`), dark pips and a red ace. They cast and
 * take the sun's shadows like the checkers. Not the Blender sprites: those
 * are pictures for the Skia board; here the engine draws a real cube.
 *
 * A die is built in the axes of the game's throw plan (`dieOrientation.ts`:
 * `CUBE_FACES`), so `spinPlan`'s turn and face numbers apply as they are.
 */
import type { DiceStyle } from '@tavli/themes';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { PIP_LAYOUT } from '@/features/board/skia/DieShape';
import { CUBE_FACES, cross } from '@/features/dice-throw/dieOrientation';

import { upFace } from './diceMath';

/**
 * The die's look, from the theme (`theme.dice` in `theme.json`): the same
 * colors and sizes as the 2D die (`CubeDie`), as fractions of the edge.
 */
export type DieStyle = Pick<
  DiceStyle,
  'face' | 'pip' | 'acePip' | 'cornerRadius' | 'pipRadius' | 'pipSpacing'
>;

/** The rounded corner of a die of edge `size` (pt). */
export function dieCorner(size: number, style: DieStyle): number {
  return size * style.cornerRadius * 0.6;
}

export interface Die3D {
  /** Place and turn this; its children are in the plan's die axes. */
  readonly group: THREE.Group;
  /** Numbers the faces (by `CUBE_FACES` index) and turns their pips. */
  setFaces(faces: readonly number[], pipTurns: readonly number[]): void;
  /** Fades the die (1 = solid). A faded die casts no shadow. */
  setOpacity(opacity: number): void;
  /**
   * Draws a slash on the face that is up when the die is turned by `turn`,
   * from the face's bottom-left to its top-right as seen from above, like
   * the 2D die's (`DieSlash`). It does not fade. `false` takes it off.
   */
  setSlash(turn: THREE.Quaternion | false): void;
}

/** A die of edge `size` (pt), its centre at the origin. */
export function createDie(size: number, style: DieStyle): Die3D {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(size, size, size, 4, dieCorner(size, style)),
    new THREE.MeshStandardMaterial({ color: style.face, roughness: 0.38 }),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const pipGeometry = new THREE.CircleGeometry(size * style.pipRadius, 20);
  const pip = new THREE.MeshStandardMaterial({ color: style.pip, roughness: 0.6 });
  const ace = new THREE.MeshStandardMaterial({ color: style.acePip, roughness: 0.5 });
  const pips = new THREE.Group();
  group.add(pips);
  const h = size / 2 + 0.05; // just above the face
  const step = size * style.pipSpacing;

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

  // See-through needs an order: the body first, so the pips on the hidden
  // faces stay hidden behind its near faces, then the pips, then the slash.
  body.renderOrder = 1;
  pips.renderOrder = 2;
  const materials = [body.material, pip, ace];
  const setOpacity = (opacity: number) => {
    const faded = opacity < 0.999;
    for (const m of materials) {
      if (m.transparent !== faded) m.needsUpdate = true;
      m.transparent = faded;
      m.opacity = opacity;
    }
    body.castShadow = opacity > 0.9;
  };

  // The slash: a pip-colored bar over a wider face-colored one (`DieSlash`).
  const pad = 0.12 * size;
  const length = Math.SQRT2 * (size - 2 * pad);
  const width = size * 0.07;
  const slash = new THREE.Group();
  const bar = (w: number, color: string, lift: number, order: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(length, w),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true }),
    );
    mesh.position.z = lift;
    mesh.renderOrder = order;
    slash.add(mesh);
  };
  bar(width * 2.2, style.face, 0.08, 0);
  bar(width, style.pip, 0.12, 1);
  // A group's order sorts all its meshes (three's group order).
  slash.renderOrder = 3;
  slash.visible = false;
  group.add(slash);
  const setSlash = (turn: THREE.Quaternion | false) => {
    if (!turn) {
      slash.visible = false;
      return;
    }
    const { normal, along } = upFace(turn);
    const side = new THREE.Vector3().crossVectors(normal, along);
    slash.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, side, normal));
    slash.position.copy(normal).multiplyScalar(size / 2);
    slash.visible = true;
  };
  return { group, setFaces, setOpacity, setSlash };
}
