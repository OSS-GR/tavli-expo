/**
 * The 3D board (a try-out): three.js on an expo-gl context. The Carved Walnut
 * model (`model.ts`) and 3D checkers (`checkerProfile.ts`) are lit by one sun
 * that casts real shadows (a shadow map), so the frame shades the fields and
 * a lifted checker throws a shadow that moves with it, across the board and
 * over other checkers.
 *
 * Imperative on purpose: `Board3DView` makes one, feeds it touches and the
 * board picture, and calls `frame()` from its render loop.
 */
import type { PlayerId } from '@tavli/engine';
import type { HighlightStyles } from '@tavli/themes';
import * as THREE from 'three';

import type { BoardPicture } from '@/features/board/boardModel';
import type { BoardGeometry } from '@/features/board/geometry';
import { PIN_RING_WIDTH } from '@/features/board/marks';

import { boardDiceBox, settleTargets } from '@/features/board/boardDice';

import { CHECKER_THICKNESS, checkerProfile } from './checkerProfile';
import { spinAt, spinPlan, type DieSpin } from '@/features/dice-throw/dieOrientation';
import { boardThrowBox, throwBar, throwDieSize } from '@/features/dice-throw/throwField';
import {
  buttonThrow,
  hitCues,
  planThrow,
  restPlan,
  sampleAt,
  settlePlan,
  type ThrowPlan,
  type ThrowStart,
} from '@/features/dice-throw/throwPath';

import { createDie, dieCorner, type Die3D, type DieStyle } from './dice3d';
import { flightHeight, glideTurn, lowestReach, REST_HOLD_MS, sceneTurn } from './diceMath';
import { disposeMark, selectMark, targetMark } from './marks3d';
import { arcHop, arcPeak, topKeyOf, towerPlaces } from './stacks3d';
import { chainAt, legEase, type Chain } from './flights3d';
import { clampOrbit, MAX_PITCH, orbitEye, orbitFrom, type Orbit } from './orbit';
import {
  introCamera,
  introDebug,
  introFrame,
  topCamera,
  TRAY_SLIDE,
  type IntroCamera,
} from './intro3d';
import {
  introScenery,
  KOMBOLOI_AMBER,
  type IntroPictures,
  type IntroScenery,
} from './introScene3d';
import { decodePart, restHeight, type BoardModel, type PartKind } from './model';
import { FrameStats, type FrameSummary } from './frameStats';
import { topFrame, type TopFrame } from './screenMap';
import { dieOpacity, isDouble, restDice, viewsByDie } from './restDice';
import type { DieView } from '@/features/game/gameStore';

export type CameraMode = 'top' | 'tilt' | 'seat' | 'free';

/**
 * How much the wood shines (owner, 2026-12-01: a low sun "reflects really
 * harshly"). The varnish of a real board is satin: a soft sheen, no mirror.
 */
export type WoodFinish = 'matte' | 'satin' | 'gloss';
const FINISH: Record<WoodFinish, { wood: number; brass: number }> = {
  matte: { wood: 0.92, brass: 0.55 },
  satin: { wood: 0.74, brass: 0.42 },
  gloss: { wood: 0.5, brass: 0.3 },
};

/** The move highlights: the picked checker, and where it may go (board points, slot kind). */
export interface BoardMarks3D {
  readonly selected: string | null;
  /** Where it may go: board points, the slot's kind, and how many dice it takes. */
  readonly targets: readonly {
    x: number;
    y: number;
    kind: 'point' | 'bar' | 'tray';
    steps: number;
  }[];
  /** Checkers to touch now (the tutorial's cue, the hint): board points of checkers, ringed like the selected one. */
  readonly cues?: readonly { x: number; y: number }[];
}

/** The sun of the board renders: from the top left, 42° up (build_board.py). */
export const BOARD_SUN = { azimuth: Math.atan2(-0.6, -0.55), elevation: 0.73 };

/**
 * How fast the moving sun goes round (radians a second): once in 5 minutes
 * (owner, 2026-12-01).
 */
export const SUN_TURN = (Math.PI * 2) / 300;

/** How high a picked-up checker floats above the board's top (pt). */
/** The box's plain outside for a model with none (Carved Walnut's walnut). */
const PLAIN_OUTSIDE = '#4A2D1A';

const LIFT = 34;
/** How far above the frame's top a flight that crosses it passes (pt). */
const FRAME_CLEAR = 10;
/** How far the picked checker rises (pt). */
const PICKED_LIFT = 10;
/** How fast a checker eases to its place (per second; bigger is quicker). */
const EASE = 16;

/** The gl context of expo-gl, as far as this file needs it. */
export interface GlContext extends WebGL2RenderingContext {
  endFrameEXP(): void;
}

interface Piece {
  /**
   * Its place, turn and size. Not in the scene: each frame copies it into its
   * color's instanced mesh (`syncCheckers`), so all checkers of a color are
   * one draw call.
   */
  readonly pose: THREE.Object3D;
  readonly owner: PlayerId;
  key: string | null;
  /** Where it eases to. */
  readonly target: THREE.Vector3;
  /** Where it is, without the hop: it eases to `target`; the hop goes on top. */
  readonly base: THREE.Vector3;
  /** Standing on its edge (borne off, in a tray). */
  standing: boolean;
  /**
   * Standing across the board's depth (`z`), not its width: in a tray that
   * runs down the board (the trays at the side of a board on its side).
   */
  across: boolean;
  /** The flight now under way: the target it set off for, its length and its peak. */
  readonly aim: THREE.Vector3;
  trip: number;
  peak: number;
  /** A flight the screen timed (`fly`): its legs in scene points, and when it began. */
  path: { legs: PathLeg[]; t0: number | null } | null;
}

/** One leg of a timed flight, in the scene's points (y up). */
interface PathLeg {
  readonly start: number;
  readonly ms: number;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  readonly peak: number;
}

function slotKindOf(key: string): 'point' | 'bar' | 'tray' {
  if (key.startsWith('bar')) return 'bar';
  if (key.startsWith('tray')) return 'tray';
  return 'point';
}

/** How much farther back the intro's chair sits on a wide (landscape) screen. */
const SIDE_SEAT_BACK = 1.5;

/** How much farther back the chair sits for the classic board on a tall screen (the shut box is deeper than wide). */
const TURNED_SEAT_BACK = 1.3;

/** A quarter turn about y (the classic board's turn), and back. */
const QUARTER = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const QUARTER_BACK = QUARTER.clone().invert();

/** A checker in a tray stands on its edge, thin along its tray's length. */
function standUp(p: Piece): void {
  p.pose.rotation.z = p.standing && !p.across ? Math.PI / 2 : 0;
  p.pose.rotation.x = p.standing && p.across ? Math.PI / 2 : 0;
}

/** How much farther the tray strip slides on a board on its side (from past the screen's edge). */
const SIDE_TRAY_SLIDE = 2;

/** How far above the board the intro ends (pt): far enough to look flat. */
const INTRO_END_DISTANCE = 12000;

/** The middle of a part along model x (`axis` 0) or z (`axis` 2). */
function middleOf(positions: Float32Array, axis: 0 | 2): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = axis; i < positions.length; i += 3) {
    lo = Math.min(lo, positions[i]!);
    hi = Math.max(hi, positions[i]!);
  }
  return (lo + hi) / 2;
}

/**
 * Where the box opens: along the bar's middle. A bar across the board (the
 * tall board) hinges along x and the far half is the lid; an upright bar (the
 * boards on their side) hinges along z and the left half is the lid.
 */
interface Hinge {
  /** The model axis the hinge's place is measured on: z (2) or x (0). */
  readonly axis: 0 | 2;
  /** The hinge's place on that axis (model pt). */
  readonly at: number;
}

/** expo-gl logs every `pixelStorei` it does not know; three sets several. Keep the two it has. */
function quietPixelStore(gl: GlContext) {
  const own = gl.pixelStorei.bind(gl);
  gl.pixelStorei = (pname: number, param: number | boolean) => {
    if (pname === gl.UNPACK_FLIP_Y_WEBGL || pname === gl.UNPACK_ALIGNMENT)
      own(pname, param as number);
  };
}

export class Board3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly top: THREE.OrthographicCamera;
  private readonly persp: THREE.PerspectiveCamera;
  private mode: CameraMode = 'top';
  /** The free view's camera (two fingers turn, tilt and pinch it). */
  private orbit: Orbit = { yaw: 0, pitch: MAX_PITCH, distance: 1000 };
  private readonly sun: THREE.DirectionalLight;
  private sunAngle = BOARD_SUN.azimuth;
  private sunElevation = BOARD_SUN.elevation;
  private sunMoving = false;
  /** How fast frames draw (`frameStats.ts`); counts from the first frame. */
  private stats = new FrameStats();
  /** Probe the GL queue (a sync GL call) every so often: only while the readout shows. */
  private probeQueue = false;
  private lastProbe = 0;
  /** The dice, once rolled: two, or four once a double splits. */
  private readonly dice: Die3D[] = [];
  /** The roll on the board, and how its dice look now (`setDice`). */
  private values: readonly [number, number] | null = null;
  private diceViews: readonly DieView[] = [];
  private split = false;
  /** Each die at rest, eased toward its place and fade. */
  private rest: { x: number; z: number; scale: number; opacity: number; lost: boolean }[] = [];
  /** The throw that plays: the game's plan and tumble (`features/dice-throw`). */
  private throw: { plan: ThrowPlan; spins: [DieSpin, DieSpin]; flightMs: number } | null = null;
  private throwStart = -1;
  private throwDone = true;
  /** The board's parts, and the lid among them (the far half), for the intro. */
  private readonly box = new THREE.Group();
  private readonly lid = new THREE.Group();
  /** Where the lid turns, or `null` when the board has none. */
  private readonly hinge: Hinge | null;
  /** The intro in play: when it started (frame time, -1 until the first frame). */
  private intro: {
    start: number;
    /** Where it starts (ms into the intro): not 0 when it goes on from another board. */
    from: number;
    /** How far it has played (ms), at the last frame. */
    at: number;
    /** Held where it is (the game menu is open): it goes on from there. */
    held: boolean;
    onDone: () => void;
    scenery: IntroScenery | null;
  } | null = null;
  /** The plain table under the box in play (the intro has its own). */
  private readonly ground: THREE.Mesh;
  /**
   * The box's outside (the halves' bottoms): plain wood, and the inlaid
   * veneer while the intro shows the closed lid (`IntroPictures.outside`).
   */
  private readonly outside: THREE.MeshStandardMaterial;
  /** The outside's plain color (`BoardModel.outside`). */
  private readonly outsideColor: string;
  /** The tray strip (`BoardModel.trayCut`): the intro slides it in. */
  private readonly drawer = new THREE.Group();
  private introBeads = KOMBOLOI_AMBER;
  /** The dice, kept out of sight while the intro plays. */
  private readonly diceLayer = new THREE.Group();
  /**
   * Called once the dice stop moving after a roll or a new look (a double's
   * split, a used die): the screen waits on it before the bot thinks.
   */
  onDiceStill: (() => void) | null = null;
  private diceStillDue = false;
  /** Button throws alternate their slight sideways angle, as in the game. */
  private buttonTurns = 0;
  private readonly pieces: Piece[] = [];
  /** One instanced mesh per checker color: two draw calls (and two shadow ones) for 30 checkers. */
  private readonly checkers: Record<PlayerId, THREE.InstancedMesh>;
  /** The brass ring on each pinned checker (Plakoto), as the Skia board draws it (M7). */
  private readonly pinRings: THREE.InstancedMesh;
  private readonly pinRing: THREE.MeshStandardMaterial;
  private readonly checkerLooks: Record<PlayerId, THREE.MeshStandardMaterial>;
  private readonly wood: THREE.MeshStandardMaterial;
  private readonly brass: THREE.MeshStandardMaterial;
  /** The target marks now shown, and the ring round the picked checker. */
  private targetMarks: THREE.Group[] = [];
  private selectRing: THREE.Group | null = null;
  /** One ring per cued checker (parity P14, P18), with the board point it rings. */
  private cueRings: { ring: THREE.Group; x: number; y: number }[] = [];
  private highlights: HighlightStyles | null = null;
  private selected: string | null = null;
  private readonly radius: number;
  private dragged: Piece | null = null;
  private readonly ray = new THREE.Raycaster();
  private size = { width: 1, height: 1 };
  /** The screen rect the top view frames the board on (`setFrame`). */
  private screenFrame: TopFrame | null = null;
  private last = 0;
  /** The camera place that perspective modes ease to. */
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly eyeTarget = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  /** Something changed since the last draw. Still frames are not drawn again. */
  private dirty = true;

  constructor(
    private readonly gl: GlContext,
    private readonly model: BoardModel,
    private readonly geo: BoardGeometry,
    color: THREE.Texture,
    background: string,
    /** The theme's die look (`theme.dice`). */
    private readonly dieStyle: DieStyle,
    /** The simulator draws on the CPU: a cheaper shadow map and plain materials. */
    lowPower = false,
  ) {
    quietPixelStore(gl);
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const canvas = {
      width,
      height,
      style: {},
      clientHeight: height,
      addEventListener: () => {},
      removeEventListener: () => {},
      getContext: () => gl,
    } as unknown as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(background);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = lowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const { width: W, height: H } = model;
    this.radius = geo.layout.checker.radius * geo.width;

    // The board: every part takes its color from the top-down map.
    color.colorSpace = THREE.SRGBColorSpace;
    color.flipY = false;
    color.anisotropy = 4;
    this.wood = new THREE.MeshStandardMaterial({ map: color, roughness: FINISH.matte.wood });
    this.brass = new THREE.MeshStandardMaterial({
      map: color,
      roughness: FINISH.matte.brass,
      metalness: 0.45,
    });
    this.outsideColor = model.outside ?? PLAIN_OUTSIDE;
    this.outside = new THREE.MeshStandardMaterial({ color: this.outsideColor, roughness: 0.45 });
    const materials: Record<PartKind, THREE.Material> = {
      wood: this.wood,
      outside: this.outside,
      brass: this.brass,
      brassDark: new THREE.MeshStandardMaterial({
        color: '#4A3212',
        roughness: 0.45,
        metalness: 0.6,
      }),
    };
    // The box turns about its middle in the intro; in play it sits still and
    // its parts are where the model has them. The lid is the half before the
    // bar: the far half of the tall board, the left half of a board on its
    // side (an upright bar). The tray strip past `trayCut` is the drawer.
    const bar = geo.layout.bar.rect;
    this.hinge =
      bar.w > bar.h
        ? { axis: 2, at: (bar.y + bar.h / 2) * H }
        : bar.h > bar.w
          ? { axis: 0, at: (bar.x + bar.w / 2) * W }
          : null;
    this.box.position.set(W / 2, 0, H / 2);
    this.scene.add(this.box);
    this.scene.add(this.diceLayer);
    const hinge = this.hinge;
    if (hinge?.axis === 2) this.lid.position.set(-W / 2, model.top, hinge.at - H / 2);
    if (hinge?.axis === 0) this.lid.position.set(hinge.at - W / 2, model.top, -H / 2);
    if (hinge) this.box.add(this.lid);
    this.box.add(this.drawer);
    const cut = model.trayCut;
    // The tray strip runs across the hinge: it sits past the far end of the
    // other axis.
    const cutAxis = hinge?.axis === 0 ? 0 : 2;
    for (const part of model.parts) {
      const d = decodePart(part);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(d.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(d.normals, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(d.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(d.indices, 1));
      const mesh = new THREE.Mesh(geometry, materials[d.kind]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (hinge && middleOf(d.positions, hinge.axis) < hinge.at - 2) {
        if (hinge.axis === 2) mesh.position.set(0, -model.top, -hinge.at);
        else mesh.position.set(-hinge.at, -model.top, 0);
        this.lid.add(mesh);
      } else if (cut !== undefined && middleOf(d.positions, cutAxis) > cut) {
        mesh.position.set(-W / 2, 0, -H / 2);
        this.drawer.add(mesh);
      } else {
        mesh.position.set(-W / 2, 0, -H / 2);
        this.box.add(mesh);
      }
    }
    // The table under it only catches the box's shadow: around the board the
    // screen shows the app theme's background (`setBackground`).
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 6, H * 6),
      new THREE.ShadowMaterial({ color: '#000000', opacity: 0.35 }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.set(W / 2, 0, H / 2);
    table.receiveShadow = true;
    this.scene.add(table);
    this.ground = table;

    // Checkers: a turned profile, bone and ebony.
    const r = this.radius;
    const lathe = new THREE.LatheGeometry(
      checkerProfile()
        .reverse()
        .map(([x, y]) => new THREE.Vector2(x * r, y * r)),
      64,
    );
    const looks: Record<PlayerId, THREE.MeshStandardMaterial> = lowPower
      ? {
          white: new THREE.MeshStandardMaterial({ color: '#E9DEC4', roughness: 0.32 }),
          black: new THREE.MeshStandardMaterial({ color: '#1E1916', roughness: 0.34 }),
        }
      : {
          white: new THREE.MeshPhysicalMaterial({
            color: '#E9DEC4',
            roughness: 0.32,
            clearcoat: 0.35,
            clearcoatRoughness: 0.2,
          }),
          black: new THREE.MeshPhysicalMaterial({
            color: '#1E1916',
            roughness: 0.34,
            clearcoat: 0.25,
            clearcoatRoughness: 0.2,
          }),
        };
    const instanced = (owner: PlayerId) => {
      const mesh = new THREE.InstancedMesh(lathe, looks[owner], 15);
      // Written again on every frame a checker moves.
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // The checkers spread over the board; the lathe's own bounds sit at the origin.
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    };
    this.checkers = { white: instanced('white'), black: instanced('black') };
    this.checkerLooks = looks;
    // A flat ring on the pinned checker's top: only its peek shows past the pinner.
    const ring = new THREE.RingGeometry(this.radius * (1 - PIN_RING_WIDTH), this.radius, 48);
    ring.rotateX(-Math.PI / 2);
    this.pinRing = new THREE.MeshStandardMaterial({
      color: '#B8913F',
      metalness: 0.6,
      roughness: 0.4,
    });
    this.pinRings = new THREE.InstancedMesh(ring, this.pinRing, 15);
    this.pinRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pinRings.frustumCulled = false;
    this.pinRings.count = 0;
    this.scene.add(this.pinRings);
    for (const owner of ['white', 'black'] as const) {
      for (let i = 0; i < 15; i += 1) {
        const pose = new THREE.Object3D();
        pose.visible = false;
        this.pieces.push({
          pose,
          owner,
          key: null,
          target: new THREE.Vector3(),
          base: new THREE.Vector3(),
          standing: false,
          across: false,
          aim: new THREE.Vector3(),
          trip: 0,
          peak: 0,
          path: null,
        });
      }
    }

    // Light: the board's sun, and a warm room light so shadows stay brown.
    this.scene.add(new THREE.HemisphereLight('#E8D2B0', '#3A281A', 1.1));
    this.sun = new THREE.DirectionalLight('#FFEBD0', 3.2);
    this.sun.castShadow = true;
    const map = lowPower ? 1024 : 2048;
    this.sun.shadow.mapSize.set(map, map);
    const reach = Math.max(W, H) * 0.75;
    const cam = this.sun.shadow.camera;
    cam.left = -reach;
    cam.right = reach;
    cam.top = reach;
    cam.bottom = -reach;
    cam.near = 1;
    cam.far = 4000;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.sun.target.position.set(W / 2, 0, H / 2);
    this.scene.add(this.sun, this.sun.target);
    this.placeSun();

    this.top = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this.persp = new THREE.PerspectiveCamera(38, 1, 1, 8000);
    this.resize(width, height);
    this.setCamera('top', true);
  }

  private placeSun() {
    const { width: W, height: H } = this.model;
    const e = this.sunElevation;
    const a = this.sunAngle;
    const d = 1600;
    // Azimuth in the table's plane: x right, z toward the player.
    this.sun.position.set(
      W / 2 + Math.cos(a) * Math.cos(e) * d,
      Math.sin(e) * d,
      H / 2 + Math.sin(a) * Math.cos(e) * d,
    );
  }

  /**
   * The view is `width` x `height` pt now. With `pixelRatio`, the GL context
   * stayed and its buffer took the new size (expo-gl on iOS resizes it on
   * layout, R2): the renderer draws to the new pixel size. Without, a new
   * context of the right size comes (the old way).
   */
  resize(width: number, height: number, pixelRatio?: number) {
    this.size = { width, height };
    this.dirty = true;
    if (pixelRatio !== undefined) {
      this.renderer.setSize(Math.round(width * pixelRatio), Math.round(height * pixelRatio), false);
    }
    const { width: W, height: H } = this.model;
    const aspect = width / height;
    const margin = 6;
    let halfW = W / 2 + margin;
    let halfH = halfW / aspect;
    if (halfH < H / 2 + margin) {
      halfH = H / 2 + margin;
      halfW = halfH * aspect;
    }
    if (this.screenFrame) {
      // The game's screen geometry: the model's board lands on its rect.
      const turned = this.screenFrame.turned === true;
      // Mirrored, the view flips the picture (`Board3DView`): frame the
      // rect where it is before the flip.
      const rect = this.screenFrame.mirrored
        ? { ...this.screenFrame, x: width - this.screenFrame.x - this.screenFrame.width }
        : this.screenFrame;
      Object.assign(this.top, topFrame(rect, this.model, { width, height }, turned));
      // Turned (a classic board): the model's x points up the screen.
      if (turned) this.top.up.set(1, 0, 0);
      else this.top.up.set(0, 0, -1);
    } else {
      Object.assign(this.top, { left: -halfW, right: halfW, top: halfH, bottom: -halfH });
      this.top.up.set(0, 0, -1);
    }
    this.top.position.set(W / 2, 1500, H / 2);
    this.top.lookAt(W / 2, 0, H / 2);
    // A touch may come before the next frame draws: pick with the new place.
    this.top.updateMatrixWorld();
    this.top.updateProjectionMatrix();
    this.persp.aspect = aspect;
    this.persp.updateProjectionMatrix();
  }

  /**
   * Frames the top view so the model's board lands on `frame` (view points):
   * the game screen's board rect, so touches, flights and overlays placed from
   * the screen geometry meet the 3D board (`screenMap.ts`). `null`: the board
   * fits the view with a small margin (the try-out).
   */
  setFrame(frame: TopFrame | null) {
    this.screenFrame = frame;
    this.resize(this.size.width, this.size.height);
  }

  /** The board's middle, on the table. */
  private get center(): [number, number, number] {
    return [this.model.width / 2, 0, this.model.height / 2];
  }

  /** How far a straight-down perspective camera must be to show the whole board. */
  private topDistance(): number {
    const half = Math.tan(((this.persp.fov / 2) * Math.PI) / 180);
    const aspect = this.size.width / this.size.height || 1;
    const margin = 6;
    return Math.max(
      (this.model.height / 2 + margin) / half,
      (this.model.width / 2 + margin) / (half * aspect),
    );
  }

  /** Where the free view starts from: the view that is showing now. */
  private orbitNow(): Orbit {
    if (this.mode === 'top') return { yaw: 0, pitch: MAX_PITCH, distance: this.topDistance() };
    return orbitFrom(this.center, [this.eye.x, this.eye.y, this.eye.z]);
  }

  /** The free view's camera, to keep or change. */
  getOrbit(): Orbit {
    return this.mode === 'free' ? this.orbit : this.orbitNow();
  }

  /** Moves the free view's camera there at once (it follows the fingers). */
  setOrbit(o: Orbit) {
    this.orbit = clampOrbit(o);
    if (this.mode !== 'free') return;
    const [x, y, z] = orbitEye(this.center, this.orbit);
    this.eyeTarget.set(x, y, z);
    this.lookTarget.set(...this.center);
    this.eye.copy(this.eyeTarget);
    this.look.copy(this.lookTarget);
    this.dirty = true;
  }

  /** Straight down (like the game board), tilted, from the chair, or free. */
  setCamera(mode: CameraMode, now = false) {
    if (mode === 'free' && this.mode !== 'free') this.orbit = this.orbitNow();
    this.mode = mode;
    this.dirty = true;
    const { width: W, height: H } = this.model;
    if (mode === 'free') {
      const [x, y, z] = orbitEye(this.center, this.orbit);
      this.eyeTarget.set(x, y, z);
      this.lookTarget.set(...this.center);
    } else if (mode === 'tilt') {
      this.eyeTarget.set(W / 2, 980, H / 2 + 620);
      this.lookTarget.set(W / 2, 0, H / 2 + 30);
    } else if (mode === 'seat') {
      this.eyeTarget.set(W / 2, 520, H + 470);
      this.lookTarget.set(W / 2, 0, H * 0.46);
    }
    if (now || mode === 'top') {
      this.eye.copy(this.eyeTarget);
      this.look.copy(this.lookTarget);
    }
  }

  /** The wood's sheen (`WoodFinish`). */
  setFinish(finish: WoodFinish) {
    this.wood.roughness = FINISH[finish].wood;
    this.brass.roughness = FINISH[finish].brass;
    this.dirty = true;
  }

  /**
   * The move highlights, as on the game board (`marks3d.ts`): the theme's
   * rings on each target, and a ring round the picked checker, which also
   * rises a little.
   */
  setMarks(marks: BoardMarks3D | null) {
    this.selected = marks?.selected ?? null;
    for (const m of this.targetMarks) {
      this.scene.remove(m);
      disposeMark(m);
    }
    this.targetMarks = [];
    if (this.highlights) {
      for (const t of marks?.targets ?? []) {
        const m = targetMark(this.highlights, this.radius, t.steps);
        // On the checkers already there, so a full point shows its mark too.
        m.position.set(t.x, restHeight(this.model, t.kind) + this.heightAt(t.x, t.y) + 0.6, t.y);
        this.scene.add(m);
        this.targetMarks.push(m);
      }
    }
    for (const c of this.cueRings) {
      this.scene.remove(c.ring);
      disposeMark(c.ring);
    }
    this.cueRings = [];
    if (this.highlights) {
      for (const c of marks?.cues ?? []) {
        const ring = selectMark(this.highlights, this.radius);
        ring.visible = false;
        this.scene.add(ring);
        this.cueRings.push({ ring, x: c.x, y: c.y });
      }
    }
    this.dirty = true;
  }

  /** How high the checkers resting at (x, y) stand (pt): 0 on bare wood. */
  private heightAt(x: number, y: number): number {
    let top = 0;
    for (const p of this.pieces) {
      if (!p.pose.visible || p.standing) continue;
      if (Math.hypot(p.target.x - x, p.target.z - y) > this.radius * 0.5) continue;
      const kind = slotKindOf(p.key ?? '');
      top = Math.max(top, p.target.y - restHeight(this.model, kind) + this.thickness);
    }
    return top;
  }

  /** The theme's highlight look (`theme.highlights`), for `setMarks`. */
  setHighlightStyle(style: HighlightStyles) {
    this.highlights = style;
    if (this.selectRing) {
      this.scene.remove(this.selectRing);
      disposeMark(this.selectRing);
    }
    this.selectRing = selectMark(style, this.radius);
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);
    this.dirty = true;
  }

  /** The color around the board: the app theme's background. */
  setBackground(color: string) {
    this.renderer.setClearColor(color);
    this.dirty = true;
  }

  /** Draws the next frame even if nothing moved (back from the background). */
  redraw() {
    this.dirty = true;
  }

  /** Reduce Motion (parity R8): checkers and dice at rest go to their place at once, no arc. */
  private still = false;
  setReduceMotion(on: boolean) {
    this.still = on;
    this.dirty = true;
  }

  setSunMoving(moving: boolean) {
    this.sunMoving = moving;
    this.dirty = true;
  }

  /** Puts the sun at `azimuth` (radians, in the table plane) and `elevation` above it. */
  setSun(azimuth: number, elevation: number) {
    this.sunAngle = azimuth;
    this.sunElevation = elevation;
    this.placeSun();
    this.dirty = true;
  }

  /** Where the sun is now (it moves while `setSunMoving(true)`). */
  getSun(): { azimuth: number; elevation: number } {
    return { azimuth: this.sunAngle, elevation: this.sunElevation };
  }

  /** The box the dice roll in, in board points (the game's `boardThrowBox`). */
  throwBox() {
    return {
      box: boardThrowBox(this.geo),
      dieSize: throwDieSize(this.geo),
      bar: throwBar(this.geo),
    };
  }

  /**
   * The warm-up (parity R10): makes the four dice and draws them once under
   * the board, out of sight, so their shaders and face textures are ready
   * before the first throw and it does not stutter. Then hides them.
   */
  warmUp() {
    const { dieSize } = this.throwBox();
    // A new die is hidden until a throw shows it.
    const shown = this.dice.map((d) => d.group.visible);
    while (this.dice.length < 4) {
      const die = createDie(dieSize, this.dieStyle);
      this.dice.push(die);
      this.diceLayer.add(die.group);
      shown.push(false);
    }
    for (const die of this.dice) {
      die.group.visible = true;
      die.group.position.set(
        this.model.width / 2,
        -this.model.top - dieSize * 2,
        this.model.height / 2,
      );
    }
    // The intro may be playing: the layer shows for this one draw.
    const layerShown = this.diceLayer.visible;
    this.diceLayer.visible = true;
    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.diceLayer.visible = layerShown;
    this.dice.forEach((d, i) => {
      d.group.visible = shown[i]!;
    });
    this.dirty = true;
  }

  /**
   * Throws the dice exactly as the game does (docs/design/dice-throw-spike.md):
   * the values come first; `planThrow` finds a path from `start` (a swipe, a
   * tap, or the button's throw when `null`) that bounces off the field walls
   * and hops the bar; `spinPlan` tumbles each die so it lands with its value on
   * top at the theme's tilt; `settlePlan` glides it into its dice slot. With
   * `still` (Reduce Motion) the dice show at rest. Returns when to play a knock
   * and when the dice are still (ms).
   */
  rollDice(
    values: readonly [number, number],
    start: ThrowStart | null,
    still = false,
  ): { cues: number[]; durationMs: number } {
    const { box, dieSize, bar } = this.throwBox();
    const tilt = this.geo.layout.dice.tilt;
    const input = {
      box,
      bar,
      start: start ?? buttonThrow(box, this.buttonTurns++),
      dieSize,
      values,
      tilts: [tilt[0], tilt[1]] as const,
    };
    const flight = still ? restPlan(input) : planThrow(input);
    const count = isDouble(values) ? 4 : 2;
    const plan = settlePlan(
      flight,
      settleTargets(boardDiceBox(this.geo, count), count, tilt),
      dieSize,
    );
    // The tumble runs over the throw alone, so each die lands flat on its
    // value before the glide; the glide only turns it in the flat.
    const spins = spinPlan(flight, dieSize, values);
    for (let i = 0; i < 2; i += 1) {
      let die = this.dice[i];
      if (!die) {
        die = createDie(dieSize, this.dieStyle);
        this.dice.push(die);
        this.diceLayer.add(die.group);
      }
      die.setFaces(spins[i]!.faces, spins[i]!.pipTurns);
      die.group.visible = true;
    }
    for (const [i, die] of this.dice.entries()) {
      die.setOpacity(1);
      die.setSlash(false);
      if (i >= 2) die.group.visible = false;
    }
    this.values = values;
    this.diceViews = [];
    this.split = false;
    this.rest = [];
    this.throw = { plan, spins, flightMs: flight.durationMs };
    this.throwStart = -1;
    this.throwDone = false;
    this.diceStillDue = true;
    this.dirty = true;
    return {
      cues: still ? [] : hitCues(flight.hits),
      durationMs: plan.durationMs + (still ? 0 : REST_HOLD_MS),
    };
  }

  /**
   * How the dice of the roll look as the turn goes on (the 2D row's rules,
   * `restDice.ts`): `dice` from the game's `diceView`, one per die (four for
   * a double), and `split` once a double shows its four.
   */
  setDice(dice: readonly DieView[], split: boolean) {
    this.diceViews = dice;
    this.split = split;
    this.diceStillDue = true;
    this.dirty = true;
  }

  /** Eases the dice at rest to their places and fades. Returns whether one still moves. */
  private settleDice(dt: number): boolean {
    const values = this.values;
    const spins = this.throw?.spins;
    if (!values || !spins || !this.throwDone) return false;
    const dieSize = throwDieSize(this.geo);
    const floor = restHeight(this.model, 'point');
    const places = restDice(this.geo, isDouble(values), this.split);
    const views = viewsByDie(values, this.diceViews);
    const k = this.still ? 1 : 1 - Math.exp(-14 * dt);
    let moving = false;
    places.forEach((place, i) => {
      let die = this.dice[i];
      const from = this.dice[i - 2];
      if (!die) {
        die = createDie(dieSize, this.dieStyle);
        this.dice.push(die);
        this.diceLayer.add(die.group);
      }
      let rest = this.rest[i];
      if (!rest) {
        // Dice 0 and 1 start where the throw left them; a double's copies
        // slide out from under the die they copy.
        const spin = spins[i % 2]!;
        if (i >= 2 && from) {
          die.setFaces(spin.faces, spin.pipTurns);
          die.group.quaternion.copy(from.group.quaternion);
        }
        const g = (i >= 2 && from ? from : die).group;
        rest = { x: g.position.x, z: g.position.z, scale: g.scale.x, opacity: 1, lost: false };
        this.rest[i] = rest;
        die.setOpacity(1);
        die.setSlash(false);
      }
      die.group.visible = true;
      const scale = place.size / dieSize;
      const opacity = dieOpacity(views[i]);
      const ease = (a: number, b: number) => (Math.abs(b - a) < 0.002 ? b : a + (b - a) * k);
      const was = rest.opacity;
      rest.x = ease(rest.x, place.x);
      rest.z = ease(rest.z, place.z);
      rest.scale = ease(rest.scale, scale);
      rest.opacity = ease(rest.opacity, opacity);
      if (rest.opacity !== was) die.setOpacity(rest.opacity);
      const lost = views[i]?.lost === true;
      if (lost !== rest.lost) {
        rest.lost = lost;
        die.setSlash(lost ? die.group.quaternion : false);
      }
      const q = die.group.quaternion;
      const edge = dieSize * rest.scale;
      die.group.scale.setScalar(rest.scale);
      die.group.position.set(
        rest.x,
        floor + lowestReach(q, edge, dieCorner(edge, this.dieStyle)),
        rest.z,
      );
      if (
        rest.x !== place.x ||
        rest.z !== place.z ||
        rest.scale !== scale ||
        rest.opacity !== opacity
      ) {
        moving = true;
      }
    });
    for (let i = places.length; i < this.dice.length; i += 1) {
      this.dice[i]!.group.visible = false;
      this.rest.length = Math.min(this.rest.length, places.length);
    }
    return moving;
  }

  /**
   * Plays the game-start intro (`intro3d.ts`): the box drops on the table,
   * the lid opens, the view rises to the top view, the checkers come in.
   * Calls `onDone` at the end, or at `skipIntro`. Returns `false` (and plays
   * nothing) for a board with no lid. A board on its side (landscape) opens
   * the same way, about its upright bar. A turned view (the classic board:
   * the tall model a quarter round) plays the tall board's intro turned with
   * it, the chair at the board's long side (`turnedIntro`).
   * With `pictures`, the box lands in the kafeneio (`introScene3d.ts`);
   * without, on the plain table.
   */
  playIntro(
    onDone: () => void,
    pictures: IntroPictures | null = null,
    /** Go on from here (ms into the intro): the phone turned and a new board took over. */
    from = 0,
  ): boolean {
    if (this.hinge === null) return false;
    let scenery: IntroScenery | null = null;
    if (pictures) {
      const { localSeat } = this.introCameras();
      const aspect = this.size.width / this.size.height || 1;
      const turned = this.turnedIntro;
      const { width: W, height: H } = this.model;
      // The kafeneio is built round the chair, in the chair's own frame.
      scenery = introScenery(
        turned ? H : W,
        turned ? W : H,
        { ...localSeat, aspect },
        pictures,
        this.introBeads,
      );
      if (turned) {
        scenery.group.rotation.y = -Math.PI / 2;
        scenery.group.position.x = W;
      }
      this.scene.add(scenery.group);
      this.ground.visible = false;
    }
    this.intro = { start: -1, from, at: from, held: false, onDone, scenery };
    // No dice on the table while the box comes in: the game shows its own
    // opening once the intro ends.
    this.diceLayer.visible = false;
    if (pictures) {
      this.outside.map = pictures.outside;
      this.outside.color.set('#FFFFFF');
      this.outside.needsUpdate = true;
    }
    this.dirty = true;
    return true;
  }

  /** Ends the intro now, on the game's top view. */
  skipIntro() {
    const intro = this.intro;
    if (!intro) return;
    this.endIntro();
    intro.onDone();
  }

  /**
   * Holds the intro on its frame (the game menu is over it), or lets it go
   * on from there. A hold ends nothing.
   */
  holdIntro(held: boolean) {
    if (this.intro) this.intro.held = held;
  }

  get introPlaying(): boolean {
    return this.intro !== null;
  }

  /** How far the intro in play has gone (ms), or `null` with none. */
  get introAt(): number | null {
    return this.intro?.at ?? null;
  }

  private endIntro() {
    const scenery = this.intro?.scenery;
    if (scenery) {
      this.scene.remove(scenery.group);
      scenery.dispose();
    }
    this.ground.visible = true;
    // The veneer is the intro's (cached for the next one): the box's bottom
    // never shows in play.
    this.outside.map = null;
    this.outside.color.set(this.outsideColor);
    this.outside.needsUpdate = true;
    this.drawer.position.set(0, 0, 0);
    this.drawer.visible = true;
    this.diceLayer.visible = true;
    this.intro = null;
    this.box.position.set(this.model.width / 2, 0, this.model.height / 2);
    this.box.rotation.set(0, 0, 0);
    this.lid.rotation.set(0, 0, 0);
    this.showCheckers(1);
    this.persp.near = 1;
    this.persp.far = 8000;
    this.persp.updateProjectionMatrix();
    this.dirty = true;
  }

  /** The checkers (and the pin rings) at `opacity`: hidden at 0. */
  private showCheckers(opacity: number) {
    const fading = opacity < 1;
    for (const look of Object.values(this.checkerLooks)) {
      if (look.transparent !== fading) {
        look.transparent = fading;
        look.needsUpdate = true;
      }
      look.opacity = opacity;
    }
    this.checkers.white.visible = opacity > 0;
    this.checkers.black.visible = opacity > 0;
    this.pinRings.visible = opacity > 0;
  }

  /**
   * Whether the intro plays turned a quarter (the classic board): the chair
   * sits at the model's left (-x) side, looking along +x, so its frame has x
   * along the model's z (`chairToModel`).
   */
  private get turnedIntro(): boolean {
    return this.screenFrame?.turned === true;
  }

  /** A point in the chair's frame (turned) in the model's. */
  private chairToModel(p: IntroCamera['eye']): IntroCamera['eye'] {
    return this.turnedIntro ? [this.model.width - p[2], p[1], p[0]] : p;
  }

  /**
   * The seat (in the model's frame, and in the chair's own frame) and the
   * end of the intro's camera path.
   */
  private introCameras(): { seat: IntroCamera; localSeat: IntroCamera; end: IntroCamera } {
    const { width: W, height: H, top } = this.model;
    const t = this.top;
    const turned = this.turnedIntro;
    // The top view's middle on the board's top: x is the view's right and
    // -z its up (`resize`); turned, z is its right and x its up.
    const cx = (t.left + t.right) / 2;
    const cy = (t.top + t.bottom) / 2;
    const flat = topCamera(
      turned ? [W / 2 + cy, top, H / 2 + cx] : [W / 2 + cx, top, H / 2 - cy],
      (t.top - t.bottom) / 2,
      INTRO_END_DISTANCE,
    );
    const end: IntroCamera = turned ? { ...flat, up: [1, 0, 0] } : flat;
    // Seated at the near side, about 50 cm up and back, looking ahead more
    // than down, so the room shows past the table: a 32 mm lens, with the
    // frame's long side along the screen's long side.
    // On a board on its side the shut box is its right half: the chair
    // faces that half, and sits back a little, since the wide screen sees
    // less from top to bottom.
    // Turned, the shut half lies to the chair's right too.
    const aspect = this.size.width / this.size.height || 1;
    const hinge = this.hinge;
    const across = turned ? H : W;
    const deep = turned ? W : H;
    const sideways = turned || hinge?.axis === 0;
    const x = sideways && hinge ? (hinge.at + across) / 2 : across / 2;
    const look: IntroCamera['look'] = [x, 0, deep / 2 - 380];
    const back = aspect > 1 ? SIDE_SEAT_BACK : turned ? TURNED_SEAT_BACK : 1;
    const localSeat: IntroCamera = {
      eye: [x + 20 * back, 600 * back, look[2] + (deep / 2 + 840) * back],
      look,
      up: [0, 1, 0],
      fov: (2 * Math.atan(18 / 32 / Math.max(1, aspect)) * 180) / Math.PI,
    };
    const seat: IntroCamera = {
      ...localSeat,
      eye: this.chairToModel(localSeat.eye),
      look: this.chairToModel(localSeat.look),
    };
    return { seat, localSeat, end };
  }

  /** One frame of the intro. */
  private introStep(time: number) {
    const intro = this.intro!;
    if (intro.start < 0) intro.start = time - intro.from;
    // A held intro stays on its frame: its start moves with the clock.
    if (intro.held) intro.start = time - intro.at;
    intro.at = time - intro.start;
    const frozen = introDebug.at;
    const pose = introFrame(frozen ?? time - intro.start);
    const { width: W, height: H } = this.model;
    this.box.rotation.set(pose.box.rotX, pose.box.rotY, pose.box.rotZ);
    if (this.turnedIntro) {
      // The drop as the chair sees it: away from the chair is +x.
      this.box.position.set(W / 2 + pose.box.back, pose.box.lift, H / 2);
      this.box.quaternion.premultiply(QUARTER_BACK).multiply(QUARTER);
    } else {
      this.box.position.set(W / 2, pose.box.lift, H / 2 - pose.box.back);
    }
    // The lid turns up over the hinge. The drawer slides in from out of
    // sight: from under the chair on the tall board, from past the screen's
    // right edge on a board on its side, where it shows only once it moves.
    if (this.hinge?.axis === 0) {
      this.lid.rotation.z = -pose.lid;
      this.drawer.position.x = pose.trays * SIDE_TRAY_SLIDE;
      this.drawer.visible = pose.trays < TRAY_SLIDE;
    } else if (this.turnedIntro) {
      // Turned, the tray end is the screen's right: in from past its edge.
      this.lid.rotation.x = pose.lid;
      this.drawer.position.z = pose.trays * SIDE_TRAY_SLIDE;
      this.drawer.visible = pose.trays < TRAY_SLIDE;
    } else {
      this.lid.rotation.x = pose.lid;
      this.drawer.position.z = pose.trays;
    }
    const { seat, end } = this.introCameras();
    const cam = introCamera(seat, end, pose.rise, pose.lean);
    const p = this.persp;
    p.position.set(...cam.eye);
    p.up.set(...cam.up);
    p.lookAt(...cam.look);
    p.fov = cam.fov;
    // A near plane far from the eye keeps the depth sharp from far away.
    const reach = Math.hypot(
      cam.eye[0] - cam.look[0],
      cam.eye[1] - cam.look[1],
      cam.eye[2] - cam.look[2],
    );
    p.near = Math.max(1, reach * 0.2);
    p.far = reach + 20000;
    p.updateProjectionMatrix();
    this.showCheckers(pose.checkers);
    intro.scenery?.setOpacity(pose.scenery);
    if (pose.done && frozen === null) {
      this.endIntro();
      intro.onDone();
    }
  }

  /** Takes the dice off the board. */
  clearDice() {
    for (const die of this.dice) die.group.visible = false;
    this.values = null;
    this.rest = [];
    this.throw = null;
    this.throwDone = true;
    this.diceStillDue = true;
    this.dirty = true;
  }

  private get camera(): THREE.Camera {
    if (this.intro) return this.persp;
    return this.mode === 'top' ? this.top : this.persp;
  }

  /** Places the checkers of `picture` (laid out on `geo`, in layout pt). */
  setPicture(picture: BoardPicture) {
    this.dirty = true;
    const wanted = new Map<
      string,
      {
        x: number;
        y: number;
        standing: boolean;
        across?: boolean;
        owner: PlayerId;
        layer: number;
      }
    >();
    // A pinned checker (Plakoto) lies on the wood, peeking out on the base
    // side; the pinner's first checker rests on it.
    const pinned = new Set<string>();
    for (const pin of picture.pins) {
      wanted.set(pin.key, { x: pin.x, y: pin.y, standing: false, owner: pin.owner, layer: 0 });
      pinned.add(`${pin.key.slice(0, -':pinned'.length)}:0`);
    }
    for (const c of picture.checkers) {
      const layer = pinned.has(c.key) ? 1 : 0;
      wanted.set(c.key, { x: c.x, y: c.y, standing: false, owner: c.owner, layer });
    }
    // Past the fifth, checkers stand on the fifth (the count badge is `BoardMarks3D`).
    for (const [key, place] of towerPlaces(picture)) {
      wanted.set(key, { ...place, standing: false });
    }
    for (const tray of picture.trays) {
      tray.rects.forEach((rect, i) => {
        wanted.set(`${tray.key}:${i}`, {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
          standing: true,
          // Each slice is thin along the tray's length: across the depth
          // when the tray runs down the board.
          across: rect.height < rect.width,
          owner: tray.owner,
          layer: 0,
        });
      });
    }
    // Keep each piece on its key; the rest take the keys left over.
    const free: Piece[] = [];
    for (const p of this.pieces) {
      if (p.key !== null && wanted.get(p.key)?.owner === p.owner) continue;
      p.key = null;
      free.push(p);
    }
    const taken = new Set(this.pieces.map((p) => p.key));
    for (const [key, place] of wanted) {
      if (taken.has(key)) continue;
      const i = free.findIndex((p) => p.owner === place.owner);
      if (i < 0) continue;
      const [p] = free.splice(i, 1);
      p!.key = key;
    }
    for (const p of this.pieces) {
      const place = p.key === null ? undefined : wanted.get(p.key);
      if (!place) {
        p.pose.visible = false;
        continue;
      }
      const wasHidden = !p.pose.visible;
      p.pose.visible = true;
      p.standing = place.standing;
      p.across = place.across ?? false;
      const y =
        restHeight(this.model, slotKindOf(p.key!)) +
        (place.standing ? this.radius : 0) +
        place.layer * this.thickness;
      p.target.set(place.x, y, place.y);
      if (wasHidden) {
        p.base.copy(p.target);
        p.aim.copy(p.target);
        p.trip = 0;
        p.pose.position.copy(p.target);
      }
    }
    this.keys = new Set(this.pieces.flatMap((p) => (p.pose.visible && p.key ? [p.key] : [])));
  }

  /** The checker's height (pt). */
  private get thickness(): number {
    return this.radius * CHECKER_THICKNESS;
  }

  /** The keys of the checkers on the board now. */
  private keys = new Set<string>();

  /**
   * Sets off a flight when `p`'s target moved: an arc over what stands
   * between, and over the frame when it changes halves or goes to a tray.
   */
  private aimFlight(p: Piece) {
    if (p.aim.distanceToSquared(p.target) < 1) return;
    p.aim.copy(p.target);
    p.trip = Math.hypot(p.target.x - p.base.x, p.target.z - p.base.z);
    const halves = this.crossesBar(p.base, p.target);
    // Changing halves passes the frame between them; a bear-off, the tray's wall.
    const walls = halves || p.standing;
    const floor = Math.min(p.base.y, p.target.y);
    const clear = walls ? this.model.top - floor + FRAME_CLEAR : 0;
    p.peak = arcPeak(p.trip, clear);
  }

  /** Does a flight from `a` to `b` (scene points) change halves, over the bar? */
  private crossesBar(a: THREE.Vector3, b: THREE.Vector3): boolean {
    // The bar splits the halves: across a tall board, down a landscape one.
    const bar = this.geo.layout.bar.rect;
    const across = bar.w * this.geo.width > bar.h * this.geo.height;
    const middle = across
      ? this.geo.y + (bar.y + bar.h / 2) * this.geo.height
      : this.geo.x + (bar.x + bar.w / 2) * this.geo.width;
    const [from, to] = across ? [a.z, b.z] : [a.x, b.x];
    return (from - middle) * (to - middle) < 0;
  }

  /** The ids of the flights under way (`fly` takes each once while it lasts). */
  private flown = new Set<string>();

  /**
   * Flies checkers on the screen's timing (`flights3d.ts`): each chain's
   * checker is the one that rests where it lands. It waits at the chain's
   * start, then flies leg by leg, each in an arc. Call after `setPicture`.
   * Reduce Motion: they stay where `setPicture` put them.
   */
  fly(chains: readonly Chain[]) {
    // An id no longer in the list is over: the same id may come again (an
    // online view starts its log anew, the tour after Undo).
    const now = new Set(chains.flatMap((c) => c.ids));
    for (const id of this.flown) if (!now.has(id)) this.flown.delete(id);
    for (const chain of chains) {
      if (chain.ids.every((id) => this.flown.has(id))) continue;
      for (const id of chain.ids) this.flown.add(id);
      if (this.still) continue;
      const p = this.pieces.find(
        (q) =>
          q.pose.visible &&
          q.owner === chain.owner &&
          q.path === null &&
          q !== this.dragged &&
          Math.hypot(q.target.x - chain.to.x, q.target.z - chain.to.y) < this.radius * 0.6,
      );
      if (!p) continue;
      const floor = restHeight(this.model, 'point');
      const legs = chain.legs.map((leg, i) => {
        const from = new THREE.Vector3(leg.from.x, floor, leg.from.y);
        // The first leg leaves from where the checker is, when it is there.
        if (i === 0 && Math.hypot(p.base.x - leg.from.x, p.base.z - leg.from.y) < this.radius) {
          from.y = p.base.y;
        }
        const last = i === chain.legs.length - 1;
        const to = last ? p.target.clone() : new THREE.Vector3(leg.to.x, floor, leg.to.y);
        const trip = Math.hypot(to.x - from.x, to.z - from.z);
        const walls = this.crossesBar(from, to) || (last && p.standing);
        const clear = walls ? this.model.top - Math.min(from.y, to.y) + FRAME_CLEAR : 0;
        return { start: leg.start, ms: leg.ms, from, to, peak: arcPeak(trip, clear) };
      });
      p.path = { legs, t0: null };
      p.base.copy(legs[0]!.from);
      p.aim.copy(p.target);
      p.trip = 0;
      this.dirty = true;
    }
  }

  /** Places a checker on its timed flight at `time`; `false` once it has landed. */
  private flyAlong(p: Piece, time: number): boolean {
    const path = p.path!;
    if (path.t0 === null) path.t0 = time;
    const at = chainAt(path.legs, time - path.t0);
    if ('done' in at) {
      p.path = null;
      p.base.copy(p.target);
      p.aim.copy(p.target);
      p.trip = 0;
      p.pose.position.copy(p.target);
      // One more frame draws it landed.
      this.dirty = true;
      return false;
    }
    const leg = path.legs[at.leg]!;
    const e = legEase(at.t);
    p.base.lerpVectors(leg.from, leg.to, e);
    p.pose.position.set(p.base.x, p.base.y + leg.peak * Math.sin(Math.PI * at.t), p.base.z);
    return true;
  }

  /** The board point (layout pt) under a touch on the view, on the plane at `height`. */
  pointAt(x: number, y: number, height: number): { x: number; y: number } | null {
    // The view flips a mirrored picture: the touch was on the flipped side.
    const seen = this.screenFrame?.mirrored ? this.size.width - x : x;
    const ndc = new THREE.Vector2(
      (seen / this.size.width) * 2 - 1,
      -(y / this.size.height) * 2 + 1,
    );
    this.ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  /** Picks up the piece with `key`; it lifts and follows the finger. */
  pickUp(key: string): boolean {
    // On a tower, the checker on top comes up.
    const on = topKeyOf(key, this.keys);
    const p = this.pieces.find((q) => q.key === on && q.pose.visible);
    if (!p) return false;
    this.dragged = p;
    this.dirty = true;
    return true;
  }

  /** Moves the picked-up piece over the board point (layout pt). */
  dragTo(point: { x: number; y: number }) {
    if (!this.dragged) return;
    this.dragged.target.set(point.x, this.model.top + LIFT, point.y);
    this.dirty = true;
  }

  /** Lets the piece go; the next `setPicture` puts it in its place. */
  drop() {
    this.dragged = null;
    this.dirty = true;
  }

  /** The height a touch should be read at: the lifted piece's, or the field floor. */
  touchHeight(): number {
    return this.dragged ? this.model.top + LIFT : restHeight(this.model, 'point');
  }

  /**
   * One frame: ease the pieces, the camera and the sun, and draw, but only
   * while something moves. A still board costs no GPU time (battery), and a
   * slow GPU (the simulator) does not hold up the JS thread.
   */
  frame(time: number) {
    if (this.disposed) return;
    const began = performance.now();
    const dt = this.last === 0 ? 0 : Math.min((time - this.last) / 1000, 0.1);
    this.last = time;
    const k = this.still ? 1 : 1 - Math.exp(-EASE * dt);
    let moving = this.dirty || this.sunMoving || this.dragged !== null;
    let ringAt = false;
    const top = this.selected === null ? null : topKeyOf(this.selected, this.keys);
    for (const p of this.pieces) {
      if (!p.pose.visible) continue;
      if (p.path !== null && p !== this.dragged) {
        if (this.flyAlong(p, time)) {
          p.pose.scale.setScalar(1);
          standUp(p);
          moving = true;
          continue;
        }
      }
      if (p === this.dragged) {
        p.aim.copy(p.target);
        p.trip = 0;
      } else {
        this.aimFlight(p);
        if (this.still) p.trip = 0;
      }
      p.base.lerp(p.target, p === this.dragged ? Math.min(1, k * 1.6) : k);
      // A checker that travels flies in an arc (not the one under the finger).
      const away = Math.hypot(p.target.x - p.base.x, p.target.z - p.base.z);
      const hop = arcHop(p.peak, p.trip, away);
      // The picked checker rises a little, so the eye finds it.
      const raised = p.key !== null && p.key === top && p !== this.dragged ? PICKED_LIFT : 0;
      p.pose.position.set(p.base.x, p.base.y + hop + raised, p.base.z);
      const lifted = p === this.dragged ? 1.08 : 1;
      const s = p.pose.scale.x + (lifted - p.pose.scale.x) * k;
      p.pose.scale.setScalar(s);
      standUp(p);
      if (this.selectRing && p.key !== null && p.key === top) {
        this.selectRing.position.set(
          p.pose.position.x,
          p.pose.position.y + this.radius * CHECKER_THICKNESS * s + 0.4,
          p.pose.position.z,
        );
        ringAt = true;
      }
      if (p.base.distanceToSquared(p.target) > 0.01 || Math.abs(s - lifted) > 0.001) {
        moving = true;
      }
    }
    if (this.selectRing) this.selectRing.visible = ringAt;
    // Each cue rides on the checker it rings, also while that one flies in.
    for (const c of this.cueRings) {
      let on: Piece | null = null;
      let best = this.radius * 0.6;
      for (const p of this.pieces) {
        if (!p.pose.visible) continue;
        const d = Math.hypot(p.target.x - c.x, p.target.z - c.y);
        if (d < best) {
          best = d;
          on = p;
        }
      }
      c.ring.visible = on !== null;
      if (on) {
        c.ring.position.set(
          on.pose.position.x,
          on.pose.position.y + this.radius * CHECKER_THICKNESS + 0.4,
          on.pose.position.z,
        );
      }
    }
    if (this.mode !== 'top') {
      this.eye.lerp(this.eyeTarget, 1 - Math.exp(-4 * dt));
      this.look.lerp(this.lookTarget, 1 - Math.exp(-4 * dt));
      this.persp.position.copy(this.eye);
      this.persp.up.set(0, 1, 0);
      this.persp.lookAt(this.look);
      if (this.eye.distanceToSquared(this.eyeTarget) > 0.25) moving = true;
    }
    if (this.intro) {
      this.introStep(time);
      moving = true;
    }
    let diceMoving = false;
    if (this.throw && !this.throwDone) {
      if (this.throwStart < 0) this.throwStart = time;
      const { plan, spins, flightMs } = this.throw;
      const hold = flightMs >= plan.durationMs ? 0 : REST_HOLD_MS;
      const total = plan.durationMs + hold;
      const elapsed = Math.min(total, time - this.throwStart);
      // The flight, then a still moment where the dice landed, then the glide.
      const flying = elapsed <= flightMs;
      const ms = flying ? elapsed : Math.max(flightMs, elapsed - hold);
      const dieSize = throwDieSize(this.geo);
      const floor = restHeight(this.model, 'point');
      plan.dice.forEach((track, i) => {
        const die = this.dice[i];
        const spin = spins[i];
        if (!die || !spin) return;
        const pose = sampleAt(track, plan.sampleMs, ms);
        const landed = spinAt(spin, plan.sampleMs, flightMs);
        const landedAngle = sampleAt(track, plan.sampleMs, flightMs).angle;
        const q = sceneTurn(
          flying ? spinAt(spin, plan.sampleMs, ms) : glideTurn(landed, pose.angle - landedAngle),
        );
        // In flight the 2D scale means "in the air": here it is height. In the
        // glide to the dice slot it is the slot's size.
        const size = flying ? 1 : pose.scale;
        const lift = flying ? flightHeight(pose.scale, dieSize) : 0;
        const edge = dieSize * size;
        die.group.scale.setScalar(size);
        die.group.quaternion.copy(q);
        // Sit on the lowest corner, so none goes into the wood.
        die.group.position.set(
          pose.x,
          floor + lowestReach(q, edge, dieCorner(edge, this.dieStyle)) + lift,
          pose.y,
        );
      });
      if (elapsed >= total) this.throwDone = true;
      moving = true;
      diceMoving = true;
    }
    if (this.settleDice(dt)) {
      moving = true;
      diceMoving = true;
    }
    if (!diceMoving && this.diceStillDue) {
      this.diceStillDue = false;
      this.onDiceStill?.();
    }
    if (this.sunMoving) {
      this.sunAngle += dt * SUN_TURN;
      this.placeSun();
    }
    if (!moving) {
      this.stats.idle();
      return;
    }
    this.dirty = false;
    this.syncCheckers();
    this.renderer.render(this.scene, this.camera);
    this.gl.endFrameEXP();
    this.stats.drawn(time, performance.now() - began);
    if (this.probeQueue && time - this.lastProbe > PROBE_EVERY_MS) {
      this.lastProbe = time;
      // A sync GL call returns once the GL thread has drawn what was sent.
      const waited = performance.now();
      this.gl.getError();
      this.stats.queued(performance.now() - waited);
    }
  }

  /**
   * The frame numbers for the dev readout, and what one frame draws
   * (three's draw calls, triangles and shader programs).
   */
  readStats(): Board3DStats {
    const { render, programs } = this.renderer.info;
    return {
      ...this.stats.summary(),
      calls: render.calls,
      triangles: render.triangles,
      programs: programs?.length ?? 0,
    };
  }

  /** Starts the frame numbers again, and probes the GL queue while `probe` is on. */
  resetStats(probe: boolean) {
    const first = this.stats.summary().firstFrameMs;
    this.stats = new FrameStats(first);
    this.probeQueue = probe;
  }

  /** The checkers' colors: the theme's light and dark fills (`theme.checkers`). */
  setCheckerColors(white: string, black: string) {
    this.checkerLooks.white.color.set(white);
    this.checkerLooks.black.color.set(black);
    this.dirty = true;
  }

  /** The intro komboloi's bead color: the theme board's color (`board.field`). */
  setIntroBeadColor(color: string) {
    this.introBeads = color;
  }

  /** The pinned checkers' ring color: the theme's badge fill, as on the Skia board. */
  setPinRingColor(color: string) {
    this.pinRing.color.set(color);
    this.dirty = true;
  }

  /** Copies each shown checker's pose into its color's instanced mesh. */
  private syncCheckers() {
    const count: Record<PlayerId, number> = { white: 0, black: 0 };
    for (const p of this.pieces) {
      if (!p.pose.visible) continue;
      p.pose.updateMatrix();
      this.checkers[p.owner].setMatrixAt(count[p.owner]++, p.pose.matrix);
    }
    for (const owner of ['white', 'black'] as const) {
      this.checkers[owner].count = count[owner];
      this.checkers[owner].instanceMatrix.needsUpdate = true;
    }
    // The rings: no ring while the pinner is still in the air (as on the Skia board).
    let rings = 0;
    const lift = new THREE.Matrix4();
    for (const p of this.pieces) {
      if (!p.pose.visible || !p.key?.endsWith(':pinned')) continue;
      const pinner = this.pieces.find(
        (q) => q.pose.visible && q.key === p.key!.replace(/:pinned$/, ':0'),
      );
      if (!pinner || pinner.pose.position.distanceTo(pinner.target) > 0.5) continue;
      lift.makeTranslation(
        p.pose.position.x,
        p.pose.position.y + this.thickness + 0.05,
        p.pose.position.z,
      );
      this.pinRings.setMatrixAt(rings++, lift);
    }
    this.pinRings.count = rings;
    this.pinRings.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.disposed = true;
    // The intro's pictures are cached for the next board: not this one's to free.
    this.outside.map = null;
    // The GPU memory goes too: geometries, materials and their textures.
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.renderer.dispose();
  }

  /** `dispose` ran: `frame` draws nothing more (its GL context may be gone). */
  private disposed = false;
}

/** The dev readout's numbers: frame times, and what one frame draws. */
export type Board3DStats = FrameSummary & {
  readonly calls: number;
  readonly triangles: number;
  readonly programs: number;
};

/** How often the readout probes the GL queue, ms. */
const PROBE_EVERY_MS = 500;

/** The checker's height in pt, for callers that place things on top of one. */
export function checkerHeight(geo: BoardGeometry): number {
  return geo.layout.checker.radius * geo.width * CHECKER_THICKNESS;
}
