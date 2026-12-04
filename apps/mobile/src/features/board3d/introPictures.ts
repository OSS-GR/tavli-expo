/**
 * The pictures of the intro's kafeneio (`introScene3d.ts`), rendered in
 * Blender by `intro_scene.py -- --room packages/themes/carved-walnut/intro`,
 * and the box's inlaid outside (`export_3d.py`).
 * Loaded once per board shape, the first time an intro plays on it.
 */
import * as THREE from 'three';

import { imageTexture } from './colorTexture';
import type { IntroPictures } from './introScene3d';
import type { ModelShape } from './themes3d';

/** The box's outside for each board shape: its size in pixels. */
const OUTSIDES: Record<ModelShape, { file: number; width: number; height: number }> = {
  tall: {
    file: require('@tavli/themes/carved-walnut/intro/box-outside.jpg'),
    width: 566,
    height: 945,
  },
  wide: {
    file: require('@tavli/themes/carved-walnut/intro/box-outside-landscape-wide.jpg'),
    width: 1040,
    height: 566,
  },
  deep: {
    file: require('@tavli/themes/carved-walnut/intro/box-outside-landscape-deep.jpg'),
    width: 945,
    height: 638,
  },
};

const loading = new Map<ModelShape, Promise<IntroPictures | null>>();

/**
 * The room, the marble and the box's outside for a board of `shape`, or
 * `null` when they did not load (the box lands on the plain table).
 */
export function introPictures(shape: ModelShape = 'tall'): Promise<IntroPictures | null> {
  const known = loading.get(shape);
  if (known) return known;
  const outsidePicture = OUTSIDES[shape];
  const next = Promise.all([
    imageTexture(require('@tavli/themes/carved-walnut/intro/intro-room.jpg'), 1000, 1250),
    imageTexture(require('@tavli/themes/carved-walnut/intro/intro-marble.jpg'), 1024, 1024),
    imageTexture(outsidePicture.file, outsidePicture.width, outsidePicture.height),
  ]).then(
    ([room, marble, outside]) => {
      // As the board's color map: sRGB, the top row at v 0 (`export_3d.py`).
      outside.colorSpace = THREE.SRGBColorSpace;
      outside.flipY = false;
      outside.anisotropy = 4;
      return { room, marble, outside };
    },
    () => {
      loading.delete(shape);
      return null;
    },
  );
  loading.set(shape, next);
  return next;
}
