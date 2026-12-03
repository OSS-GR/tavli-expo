/**
 * The kafeneio around the box in the game-start intro (`intro3d.ts`): our
 * marble table with its wood frame and legs, a Greek coffee, a plate of
 * loukoumi and a komboloi, and the room behind, a picture rendered in
 * Blender from the chair (`intro_scene.py -- --room`). The sizes and places
 * are the Blender scene's, in model points: Blender's (x, y, z) is the
 * engine's (x, z, -y).
 *
 * The room is a flat picture that stands far away, square to the chair's
 * view: from the chair it is the Blender render to the pixel, and it is out
 * of sight before the view has risen far.
 */
import * as THREE from 'three';

import type { Vec3 } from './intro3d';

/** The square table (about 80 cm) and its wood frame. */
const TABLE = 1000;
const RIM = 46;
/** The floor, under the table top (about 75 cm). */
const FLOOR = -950;
/** The room picture shows this much more than the chair's view (`ROOM_ZOOM` in `intro_scene.py`). */
const ROOM_ZOOM = 1.4;
/** The room picture's width over its height (`ROOM_SIZE`). */
const ROOM_ASPECT = 1000 / 1250;
/** How far the room picture stands from the chair. */
const ROOM_DISTANCE = 3500;

const WOOD = '#3A2616';
const PORCELAIN = '#F2EEE6';

export interface IntroPictures {
  /** The room from the chair (`intro-room.jpg`). */
  readonly room: THREE.Texture;
  /** The table's marble from above (`intro-marble.jpg`). */
  readonly marble: THREE.Texture;
}

export interface IntroScenery {
  readonly group: THREE.Group;
  /** Fades the kafeneio out: 1 shows it, 0 hides it. */
  setOpacity(opacity: number): void;
  dispose(): void;
}

/** The chair's view, as the intro's seat camera has it. */
export interface Seat {
  readonly eye: Vec3;
  readonly look: Vec3;
  /** Vertical field, degrees. */
  readonly fov: number;
}

/**
 * Builds the kafeneio for a board `width` × `height` (model pt), seen from
 * `seat`.
 */
export function introScenery(
  width: number,
  height: number,
  seat: Seat,
  pictures: IntroPictures,
): IntroScenery {
  const group = new THREE.Group();
  const looks: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    geometries.push(geometry);
    const m = new THREE.Mesh(geometry, material);
    group.add(m);
    return m;
  };
  const standard = (color: string, roughness: number) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness });
    looks.push(m);
    return m;
  };

  // The table: its middle a little past the board's (Blender: -H/2 + 90).
  const table = new THREE.Group();
  table.position.set(width / 2, 0, height / 2 - 90);
  group.add(table);
  const onTable = (m: THREE.Mesh) => {
    group.remove(m);
    table.add(m);
    return m;
  };
  for (const tex of [pictures.marble, pictures.room]) tex.colorSpace = THREE.SRGBColorSpace;
  const marbleLook = new THREE.MeshStandardMaterial({ map: pictures.marble, roughness: 0.3 });
  looks.push(marbleLook);
  const inner = TABLE - 2 * RIM;
  // Just under the box's floor, so the two never fight for the same pixels.
  const top = onTable(mesh(new THREE.BoxGeometry(inner, 30, inner), marbleLook));
  top.position.y = -15.6;
  top.receiveShadow = true;
  const wood = standard(WOOD, 0.5);
  const t = TABLE / 2;
  for (const [x, z, w, d] of [
    [0, -t + RIM / 2, TABLE, RIM],
    [0, t - RIM / 2, TABLE, RIM],
    [-t + RIM / 2, 0, RIM, inner],
    [t - RIM / 2, 0, RIM, inner],
  ] as const) {
    const rim = onTable(mesh(new THREE.BoxGeometry(w, 34.5, d), wood));
    rim.position.set(x, -17, z);
    rim.receiveShadow = true;
  }
  const a = t - 40;
  for (const [x, z, w, d] of [
    [0, -a + 10, 2 * a, 20],
    [0, a - 10, 2 * a, 20],
    [-a + 10, 0, 20, 2 * a],
    [a - 10, 0, 20, 2 * a],
  ] as const) {
    onTable(mesh(new THREE.BoxGeometry(w, 96, d), wood)).position.set(x, -82, z);
  }
  for (const x of [-a + 30, a - 30]) {
    for (const z of [-a + 30, a - 30]) {
      onTable(mesh(new THREE.BoxGeometry(60, -34 - FLOOR, 60), wood)).position.set(
        x,
        (FLOOR - 34) / 2,
        z,
      );
    }
  }

  // A Greek coffee on its saucer, on the far side.
  const porcelain = standard(PORCELAIN, 0.3);
  porcelain.side = THREE.DoubleSide;
  const cx = width + 10;
  const cz = -170;
  mesh(new THREE.CylinderGeometry(70, 70, 6, 48), porcelain).position.set(cx, 3, cz);
  const cup = mesh(new THREE.CylinderGeometry(32, 30, 62, 48, 1, true), porcelain);
  cup.position.set(cx, 37, cz);
  mesh(new THREE.CylinderGeometry(29.2, 29.2, 1, 48), standard('#8A6440', 0.45)).position.set(
    cx,
    60,
    cz,
  );
  mesh(new THREE.TorusGeometry(13, 3.2, 12, 32), porcelain).position.set(cx + 40, 42, cz);
  // A small plate of loukoumi, to the left.
  mesh(new THREE.CylinderGeometry(62, 58, 5, 48), porcelain).position.set(20, 2.5, -200);
  const sugar = standard('#F6EDEA', 0.95);
  for (const [dx, dz, turn] of [
    [-16, 10, 0.2],
    [14, 12, -0.3],
    [-2, -14, 0.5],
    [22, -18, 0.1],
  ] as const) {
    const piece = mesh(new THREE.BoxGeometry(24, 22, 24), sugar);
    piece.position.set(20 + dx, 16, -200 + dz);
    piece.rotation.y = turn;
  }
  // A komboloi: amber beads in a drop-shaped loop, and its tassel.
  const amber = new THREE.MeshStandardMaterial({ color: '#E0993A', roughness: 0.2 });
  looks.push(amber);
  const bead = new THREE.SphereGeometry(7.5, 12, 8);
  geometries.push(bead);
  const beads = new THREE.InstancedMesh(bead, amber, 21);
  const kx = width - 120;
  const kz = -110;
  const place = new THREE.Matrix4();
  for (let i = 0; i < 21; i += 1) {
    const turn = (2 * Math.PI * i) / 21;
    const r = 46 + 14 * Math.cos(turn);
    place.makeTranslation(kx + r * Math.cos(turn), 7.5, kz - 0.7 * r * Math.sin(turn));
    beads.setMatrixAt(i, place);
  }
  group.add(beads);
  const tassel = mesh(new THREE.ConeGeometry(10, 34, 16), standard('#9E3F38', 0.9));
  tassel.position.set(kx - 50, 6, kz);
  tassel.rotation.z = Math.PI / 2;

  // The room: far away, square to the chair's view, drawn behind everything.
  const eye = new THREE.Vector3(...seat.eye);
  const dir = new THREE.Vector3(...seat.look).sub(eye).normalize();
  const half = ROOM_DISTANCE * Math.tan((seat.fov * Math.PI) / 360) * ROOM_ZOOM;
  const roomLook = new THREE.MeshBasicMaterial({
    map: pictures.room,
    depthWrite: false,
    toneMapped: false,
  });
  looks.push(roomLook);
  const room = mesh(new THREE.PlaneGeometry(2 * half * ROOM_ASPECT, 2 * half), roomLook);
  room.position.copy(eye).addScaledVector(dir, ROOM_DISTANCE);
  room.up.set(0, 1, 0);
  room.lookAt(eye);
  room.renderOrder = -1;

  for (const child of group.children) child.castShadow = child !== room && child !== table;
  for (const child of table.children) child.castShadow = true;

  let shown = 1;
  return {
    group,
    setOpacity(opacity: number) {
      if (opacity === shown) return;
      shown = opacity;
      group.visible = opacity > 0;
      for (const look of looks) {
        const fading = opacity < 1;
        if (look.transparent !== fading) {
          look.transparent = fading;
          look.needsUpdate = true;
        }
        look.opacity = opacity;
      }
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const l of looks) l.dispose();
      beads.dispose();
    },
  };
}
