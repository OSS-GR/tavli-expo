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
const GOLD = '#C9A24A';

/**
 * The cup and saucer as turned profiles: (radius, height) pairs, from the
 * middle of the floor out, up the outside, over the rim and down the inside.
 * A Greek coffee cup is about 6 cm across (12 pt to the cm).
 */
const CUP: readonly (readonly [number, number])[] = [
  [0, 3],
  [18, 3],
  [20, 0],
  [23.5, 0],
  [24.5, 3],
  [27, 11],
  [30.5, 27],
  [32.6, 44],
  [33.4, 54],
  [33.6, 57.4],
  [33, 58],
  [32.2, 57.4],
  [31.8, 52],
  [30.6, 38],
  [27.6, 22],
  [23, 11],
  [16, 8],
  [0, 7.6],
];
const CUP_HEIGHT = 58;
const CUP_RIM = 33.3;
/** The coffee stands this high in the cup, and is this wide there. */
const COFFEE_LEVEL = 50;
const COFFEE_RADIUS = 32.2;
const SAUCER: readonly (readonly [number, number])[] = [
  [0, 1.6],
  [38, 1.6],
  [40, 0],
  [44.5, 0],
  [46.5, 1.8],
  [62, 5.2],
  [69.6, 9.2],
  [70.2, 10.2],
  [69, 10.8],
  [60, 7.6],
  [40, 4.8],
  [27.5, 4.2],
  [26, 3.4],
  [0, 3.4],
];
/** The cup's foot stands in the saucer's well, this high. */
const SAUCER_WELL = 3.4;

/** The coffee's red, green and blue: the coffee, the kaimaki, its paler patches. */
const COFFEE_CHANNELS: readonly (readonly [number, number, number])[] = [
  [26, 62, 98],
  [13, 34, 60],
  [7, 17, 32],
];
/** The komboloi's beads with no theme color: amber. */
export const KOMBOLOI_AMBER = '#A8420C';
/** Each bead a little darker or lighter than the color (HSL lightness). */
const BEAD_SHADES = [-0.05, 0, 0.04, -0.08, 0.02, -0.03];
const KOMBOLOI_BEADS = 21;

export interface IntroPictures {
  /** The room from the chair (`intro-room.jpg`). */
  readonly room: THREE.Texture;
  /** The table's marble from above (`intro-marble.jpg`). */
  readonly marble: THREE.Texture;
  /** The box's inlaid outside, on the closed lid (`box-outside.jpg`, `export_3d.py`). */
  readonly outside: THREE.Texture;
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
  /** The screen's width over its height (1 when not given). */
  readonly aspect?: number;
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
  /** The komboloi's beads: the theme board's color (`board.field`). */
  beadColor: string = KOMBOLOI_AMBER,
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
  const textures: THREE.Texture[] = [];
  const standard = (color: string, roughness: number, map: THREE.Texture | null = null) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, map });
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

  // A Greek coffee on its saucer, on the far side: turned porcelain with a
  // gold line, dark coffee under its kaimaki.
  const porcelain = standard(PORCELAIN, 0.25);
  porcelain.side = THREE.DoubleSide;
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.35, roughness: 0.3 });
  looks.push(gold);
  const cx = width + 10;
  const cz = -170;
  const saucer = mesh(new THREE.LatheGeometry(profile(SAUCER), 64), porcelain);
  saucer.position.set(cx, 0, cz);
  const cup = mesh(new THREE.LatheGeometry(profile(CUP), 64), porcelain);
  cup.position.set(cx, SAUCER_WELL, cz);
  const ring = (radius: number, tube: number, y: number) => {
    const m = mesh(new THREE.TorusGeometry(radius, tube, 6, 96), gold);
    m.position.set(cx, y, cz);
    m.rotation.x = Math.PI / 2;
  };
  ring(CUP_RIM, 0.9, SAUCER_WELL + CUP_HEIGHT);
  ring(68.8, 0.7, 10.3);
  const kaimaki = coffeeTop();
  textures.push(kaimaki);
  const coffee = mesh(
    new THREE.CircleGeometry(COFFEE_RADIUS, 48),
    standard('#FFFFFF', 0.35, kaimaki),
  );
  coffee.position.set(cx, SAUCER_WELL + COFFEE_LEVEL, cz);
  coffee.rotation.x = -Math.PI / 2;
  // The ear-shaped handle, on the right as the chair sees it.
  const handle = mesh(new THREE.TorusGeometry(13, 3.4, 10, 32, Math.PI * 1.15), porcelain);
  handle.position.set(cx + CUP_RIM - 2, SAUCER_WELL + 34, cz);
  handle.rotation.z = -Math.PI / 2 - 0.08 * Math.PI;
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
  const komboloi = komboloiOn(width - 120, -110, beadColor);
  group.add(komboloi.group);
  geometries.push(...komboloi.geometries);
  looks.push(...komboloi.looks);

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
  // A wide screen sees more across than the picture holds: the picture grows
  // until it covers the view's width.
  const cover = Math.max(1, (seat.aspect ?? 1) / (ROOM_ASPECT * ROOM_ZOOM));
  const room = mesh(
    new THREE.PlaneGeometry(2 * half * ROOM_ASPECT * cover, 2 * half * cover),
    roomLook,
  );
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
      for (const x of textures) x.dispose();
      komboloi.dispose();
    },
  };
}

const profile = (points: readonly (readonly [number, number])[]) =>
  points.map(([r, y]) => new THREE.Vector2(r, y));

/** A fixed pseudo-random number in [0, 1) for a pair of whole numbers. */
function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise on a grid of `cell` pixels. */
function noise(x: number, y: number, cell: number): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = hash(gx, gy) + (hash(gx + 1, gy) - hash(gx, gy)) * sx;
  const bottom = hash(gx, gy + 1) + (hash(gx + 1, gy + 1) - hash(gx, gy + 1)) * sx;
  return top + (bottom - top) * sy;
}

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * The top of a Greek coffee: dark coffee under a brown kaimaki with paler
 * patches and small bubbles, and the coffee showing dark at the cup's edge.
 */
function coffeeTop(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const d = Math.hypot(u, v) * 2;
      const n = 0.65 * noise(x, y, 14) + 0.35 * noise(x + 300, y, 5);
      const patch = smooth(0.48, 0.78, n);
      const edge = smooth(0.8, 0.97, d);
      const bubble = hash(x + 1000, y) < 0.05 ? 0.35 + 0.4 * hash(x, y + 1000) : 0;
      const at = (y * size + x) * 4;
      COFFEE_CHANNELS.forEach(([dark, brown, light], c) => {
        let value = brown + (light - brown) * patch;
        value += (light + 18 - value) * bubble * (1 - edge);
        value += (dark - value) * edge;
        data[at + c] = Math.round(value);
      });
      data[at + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A komboloi lying on the table at (`x`, `z`): polished barrel beads in
 * `beadColor` (the theme board's color) on a dark
 * red cord in a loose pear-shaped loop, the loop's point at the left. From
 * the point: the priest bead, the shield, a gold cap and a fanned tassel.
 */
function komboloiOn(x: number, z: number, beadColor: string) {
  const base = new THREE.Color(beadColor);
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const looks: THREE.Material[] = [];
  const instanced: THREE.InstancedMesh[] = [];
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    geometries.push(geometry);
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const radius = 7.6;
  const lift = radius;

  // The loop: a pear, its point at the left, a little uneven as it lies.
  const a = 60;
  const b = 58;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 18; i += 1) {
    const t = (2 * Math.PI * i) / 18;
    points.push(
      new THREE.Vector3(
        x - a * Math.cos(t) + 3 * Math.sin(2 * t),
        lift,
        z + b * Math.sin(t) * Math.sin(t / 2) + 4 * Math.sin(3 * t),
      ),
    );
  }
  const loop = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  const cord = new THREE.MeshStandardMaterial({ color: '#5E1813', roughness: 0.8 });
  looks.push(cord);
  add(new THREE.TubeGeometry(loop, 200, 1.2, 6, true), cord);

  // The beads, evenly along the loop, with the cord showing between them.
  const length = loop.getLength();
  const gap = 14 / length;
  const step = (1 - 2 * gap) / KOMBOLOI_BEADS;
  const beadLength = step * length - 2;
  const barrel = new THREE.LatheGeometry(
    profile([
      [0, -0.5],
      [0.55, -0.5],
      [0.85, -0.38],
      [1, -0.15],
      [1, 0.15],
      [0.85, 0.38],
      [0.55, 0.5],
      [0, 0.5],
    ]),
    20,
  );
  geometries.push(barrel);
  // Polished beads: a clear coat for the shine.
  const amber = new THREE.MeshPhysicalMaterial({
    color: '#FFFFFF',
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    // A glow from inside, in the beads' own color.
    emissive: base.clone().multiplyScalar(0.22),
  });
  looks.push(amber);
  const beads = new THREE.InstancedMesh(barrel, amber, KOMBOLOI_BEADS + 1);
  instanced.push(beads);
  const up = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Quaternion();
  const place = new THREE.Matrix4();
  const color = new THREE.Color();
  for (let i = 0; i < KOMBOLOI_BEADS; i += 1) {
    const u = gap + (i + 0.5) * step;
    turn.setFromUnitVectors(up, loop.getTangentAt(u));
    place.compose(loop.getPointAt(u), turn, new THREE.Vector3(radius, beadLength, radius));
    beads.setMatrixAt(i, place);
    beads.setColorAt(i, color.copy(base).offsetHSL(0, 0, BEAD_SHADES[i % BEAD_SHADES.length] ?? 0));
  }
  // The priest bead, longer, on the loop's point, along the tassel.
  const tip = loop.getPointAt(0);
  const out = new THREE.Vector3(-1, 0, 0);
  turn.setFromUnitVectors(up, out);
  place.compose(
    tip
      .clone()
      .addScaledVector(out, 10)
      .setY(radius + 1.5),
    turn,
    new THREE.Vector3(radius + 1.5, 18, radius + 1.5),
  );
  beads.setMatrixAt(KOMBOLOI_BEADS, place);
  beads.setColorAt(KOMBOLOI_BEADS, color.copy(base).offsetHSL(0, 0, -0.04));
  beads.castShadow = true;
  group.add(beads);

  // The shield: a flat amber disc standing across the cord.
  const shieldAmber = amber.clone();
  shieldAmber.color.copy(base).offsetHSL(0, 0, -0.06);
  looks.push(shieldAmber);
  const shield = add(new THREE.CylinderGeometry(9.5, 9.5, 3.4, 28), shieldAmber);
  shield.position.copy(tip).addScaledVector(out, 22.5).setY(9.5);
  shield.rotation.z = Math.PI / 2;
  // A gold cap where the tassel is bound.
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 0.4, roughness: 0.35 });
  looks.push(gold);
  const cap = add(new THREE.CylinderGeometry(3.6, 4.4, 8, 16), gold);
  cap.position.copy(tip).addScaledVector(out, 29).setY(4.4);
  cap.rotation.z = Math.PI / 2;

  // The tassel: thin threads fanned out on the table.
  const thread = new THREE.CylinderGeometry(0.75, 0.75, 1, 4);
  geometries.push(thread);
  const silk = new THREE.MeshStandardMaterial({ color: '#7E211C', roughness: 0.9 });
  looks.push(silk);
  const threads = 36;
  const tassel = new THREE.InstancedMesh(thread, silk, threads);
  instanced.push(tassel);
  const start = tip.clone().addScaledVector(out, 32);
  for (let i = 0; i < threads; i += 1) {
    const angle = Math.PI + (i / (threads - 1) - 0.5) * 0.55 + 0.05 * (hash(i, 7) - 0.5);
    const long = 40 + 9 * hash(i, 3);
    const way = new THREE.Vector3(Math.cos(angle), -0.06, Math.sin(angle)).normalize();
    turn.setFromUnitVectors(up, way);
    const middle = start
      .clone()
      .addScaledVector(way, long / 2)
      .setY(1.2 + 2.2 * hash(i, 5));
    place.compose(middle, turn, new THREE.Vector3(1, long, 1));
    tassel.setMatrixAt(i, place);
  }
  tassel.castShadow = true;
  group.add(tassel);

  return {
    group,
    geometries,
    looks,
    dispose() {
      for (const m of instanced) m.dispose();
    },
  };
}
