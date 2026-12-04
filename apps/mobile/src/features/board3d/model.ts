/**
 * A theme's 3D board model, as a Blender script exports it next to the
 * theme (`packages/themes/<id>/3d/`, e.g. `tools/carved-walnut/export_3d.py`):
 * plain triangles in layout pt, in the engine's axes (x right, y up from the
 * table, z toward the player: z = layout y). The models per theme are in
 * `themes3d.ts`. Pure: no engine code here.
 */
import type { LayoutId } from '@tavli/themes';

/** `outside`: the box's bottom faces, which the top-down color map does not cover. */
export type PartKind = 'wood' | 'brass' | 'brassDark' | 'outside';

export interface ModelPart {
  readonly name: string;
  readonly kind: PartKind;
  /** Vertices. */
  readonly count: number;
  readonly indexType: 'uint16' | 'uint32';
  /** Base64: Int16 x, y, z in 1/16 pt. */
  readonly positions: string;
  /** Base64: Int8 x, y, z, over 127. */
  readonly normals: string;
  /** Base64: Uint16 u, v over 65535 (the top-down color map, v down). */
  readonly uvs: string;
  /** Base64: three indices per triangle. */
  readonly indices: string;
}

export interface BoardModel {
  /** The theme layout it is built on (`portrait-rotated` when missing). */
  readonly layout?: LayoutId;
  /** The layout's reference size (pt): the board spans x 0..width, z 0..height. */
  readonly width: number;
  readonly height: number;
  /** Height of the frame's top above the table (pt). */
  readonly top: number;
  /** How far the fields and the trays sink below the top (pt). */
  readonly fieldDepth: number;
  readonly trayDepth: number;
  readonly colorSize: readonly number[];
  /**
   * The tall board: where the near tray strip is cut off (model z). Parts
   * past it are the strip, which the intro slides in once the lid is open.
   */
  readonly trayCut?: number;
  /**
   * The box's plain outside (sRGB hex): its veneer's mean color, seen while
   * the intro turns the box. Carved Walnut's walnut when missing.
   */
  readonly outside?: string;
  readonly parts: readonly ModelPart[];
}

export interface DecodedPart {
  readonly kind: PartKind;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
}

function bytesOf(base64: string): Uint8Array {
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i);
  return out;
}

function scaled(values: ArrayLike<number>, by: number): Float32Array {
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 1) out[i] = values[i]! / by;
  return out;
}

export function decodePart(part: ModelPart): DecodedPart {
  const pos = bytesOf(part.positions);
  const nor = bytesOf(part.normals);
  const uv = bytesOf(part.uvs);
  const idx = bytesOf(part.indices);
  return {
    kind: part.kind,
    positions: scaled(new Int16Array(pos.buffer, 0, pos.length / 2), 16),
    normals: scaled(new Int8Array(nor.buffer, 0, nor.length), 127),
    uvs: scaled(new Uint16Array(uv.buffer, 0, uv.length / 2), 65535),
    indices:
      part.indexType === 'uint16'
        ? new Uint16Array(idx.buffer, 0, idx.length / 2)
        : new Uint32Array(idx.buffer, 0, idx.length / 4),
  };
}

/** Where a checker rests, by its slot: the field floor, the bar top or a tray floor (pt). */
export function restHeight(model: BoardModel, slotKind: 'point' | 'bar' | 'tray'): number {
  if (slotKind === 'bar') return model.top;
  if (slotKind === 'tray') return model.top - model.trayDepth;
  return model.top - model.fieldDepth;
}
