/**
 * The move highlights of the 3D board, drawn like the game board's
 * (`board/skia/BoardScene.tsx`, layer 8) from the theme's `highlights`:
 *
 * - A target: a faint gold fill, a dark halo and a dashed gold ring. A
 *   target one checker reaches with several dice (#180) has no fill, a
 *   shorter dash, and one gold dot per die inside (`COMBINED_MARK`).
 * - The picked checker: a solid gold ring with a dark halo.
 *
 * Each mark lies flat: it is built in the xy plane and turned onto the
 * board. Sizes are in checker radii, as in the theme.
 */
import type { HighlightStyles } from '@tavli/themes';
import * as THREE from 'three';

import { COMBINED_MARK } from '@/features/board/skia/BoardScene';

/** The layers of one mark, lowest first, a little apart so they never fight. */
const LAYER = 0.04;

function flat(color: string, opacity: number, order: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    color,
    // All see-through: three draws solid things before see-through ones,
    // whatever their order, so a solid gold ring went under its dark halo.
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });
  // Marks draw after the board (`renderOrder` on the mesh) and in layer order.
  m.userData.order = order;
  return m;
}

function add(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material);
  const order = (material.userData.order as number | undefined) ?? 0;
  mesh.position.z = order * LAYER;
  mesh.renderOrder = 10 + order;
  group.add(mesh);
}

/** A ring of `width` around `radius`. */
const band = (radius: number, width: number, start = 0, length = Math.PI * 2) =>
  new THREE.RingGeometry(
    Math.max(0, radius - width / 2),
    radius + width / 2,
    Math.max(6, Math.round((48 * length) / (Math.PI * 2))),
    1,
    start,
    length,
  );

/**
 * A target mark for a checker of radius `r`, reached with `steps` dice.
 * Flat on the board once its group's `rotation.x` is −90° (set here).
 */
export function targetMark(style: HighlightStyles, r: number, steps: number): THREE.Group {
  const t = style.target;
  const group = new THREE.Group();
  const ring = t.radius * r;
  const combined = steps > 1;
  if (!combined) add(group, new THREE.CircleGeometry(ring, 48), flat(t.color, t.fillOpacity, 0));
  add(group, band(ring, t.halo.width * r), flat(t.halo.color, t.halo.opacity, 1));
  // The dashes: the theme's dash and gap, fitted to a whole number round the ring.
  const dash = (combined ? t.dash[0] * COMBINED_MARK.dash : t.dash[0]) * r;
  const gap = t.dash[1] * r;
  const count = Math.max(4, Math.round((Math.PI * 2 * ring) / (dash + gap)));
  const step = (Math.PI * 2) / count;
  const on = step * (dash / (dash + gap));
  const gold = flat(t.color, 1, 2);
  for (let i = 0; i < count; i += 1) add(group, band(ring, t.width * r, i * step, on), gold);
  if (combined) {
    const dot = COMBINED_MARK.dot * r;
    const outline = COMBINED_MARK.outline * r;
    const halo = flat(t.halo.color, t.halo.opacity, 3);
    const fill = flat(t.color, 1, 4);
    for (let i = 0; i < steps; i += 1) {
      const x = (i - (steps - 1) / 2) * COMBINED_MARK.gap * r;
      const under = new THREE.CircleGeometry(dot + outline, 24);
      under.translate(x, 0, 0);
      add(group, under, halo);
      const over = new THREE.CircleGeometry(dot, 24);
      over.translate(x, 0, 0);
      add(group, over, fill);
    }
  }
  group.rotation.x = -Math.PI / 2;
  return group;
}

/** The ring round the picked checker (radius `r`), flat. */
export function selectMark(style: HighlightStyles, r: number): THREE.Group {
  const s = style.select;
  const group = new THREE.Group();
  add(group, band(s.radius * r, s.halo.width * r), flat(s.halo.color, s.halo.opacity, 0));
  add(group, band(s.radius * r, s.width * r), flat(s.color, 1, 1));
  group.rotation.x = -Math.PI / 2;
  return group;
}

/** Frees a mark's geometry and materials. */
export function disposeMark(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
}
