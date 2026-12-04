/**
 * The pictures of the intro's kafeneio (`introScene3d.ts`), rendered in
 * Blender by `intro_scene.py -- --room packages/themes/carved-walnut/intro`,
 * and the box's inlaid outside, one per theme and board shape
 * (`export_3d.py -- --theme <id>`: `packages/themes/<id>/intro/`).
 * The room and the marble are loaded once; an outside the first time an
 * intro plays on that theme's board of that shape.
 */
import * as THREE from 'three';

import { imageTexture } from './colorTexture';
import type { IntroPictures } from './introScene3d';
import { FALLBACK_3D_THEME, type ModelShape } from './themes3d';

/** One outside picture: the file and its size in pixels. */
interface Outside {
  readonly file: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The box's outside for each theme with its own board model and each shape.
 * Every theme's export makes the same sizes. Walnut Kafeneio shares Carved
 * Walnut's box, so it takes Carved Walnut's.
 */
const OUTSIDES: Readonly<Record<string, Record<ModelShape, Outside>>> = {
  'carved-walnut': {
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
  },
  'olive-inlay': {
    tall: {
      file: require('@tavli/themes/olive-inlay/intro/box-outside.jpg'),
      width: 566,
      height: 945,
    },
    wide: {
      file: require('@tavli/themes/olive-inlay/intro/box-outside-landscape-wide.jpg'),
      width: 1040,
      height: 566,
    },
    deep: {
      file: require('@tavli/themes/olive-inlay/intro/box-outside-landscape-deep.jpg'),
      width: 945,
      height: 638,
    },
  },
  'kafeneio-night': {
    tall: {
      file: require('@tavli/themes/kafeneio-night/intro/box-outside.jpg'),
      width: 566,
      height: 945,
    },
    wide: {
      file: require('@tavli/themes/kafeneio-night/intro/box-outside-landscape-wide.jpg'),
      width: 1040,
      height: 566,
    },
    deep: {
      file: require('@tavli/themes/kafeneio-night/intro/box-outside-landscape-deep.jpg'),
      width: 945,
      height: 638,
    },
  },
};

/** The theme whose box outside a board of `themeId` shows. */
export function outsideTheme(themeId: string): string {
  return themeId in OUTSIDES ? themeId : FALLBACK_3D_THEME;
}

/** The outside picture files of a theme (for the test that lists them). */
export function outsideFiles(themeId: string): readonly number[] {
  return Object.values(OUTSIDES[outsideTheme(themeId)]!).map((o) => o.file);
}

let room: Promise<Pick<IntroPictures, 'room' | 'marble'>> | null = null;
const outsides = new Map<string, Promise<THREE.Texture>>();

function roomPictures(): Promise<Pick<IntroPictures, 'room' | 'marble'>> {
  room ??= Promise.all([
    imageTexture(require('@tavli/themes/carved-walnut/intro/intro-room.jpg'), 1000, 1250),
    imageTexture(require('@tavli/themes/carved-walnut/intro/intro-marble.jpg'), 1024, 1024),
  ]).then(
    ([r, marble]) => ({ room: r, marble }),
    (e: unknown) => {
      room = null;
      throw e;
    },
  );
  return room;
}

function outsidePicture(themeId: string, shape: ModelShape): Promise<THREE.Texture> {
  const owner = outsideTheme(themeId);
  const key = `${owner}-${shape}`;
  const known = outsides.get(key);
  if (known) return known;
  const picture = OUTSIDES[owner]![shape];
  const next = imageTexture(picture.file, picture.width, picture.height).then(
    (outside) => {
      // As the board's color map: sRGB, the top row at v 0 (`export_3d.py`).
      outside.colorSpace = THREE.SRGBColorSpace;
      outside.flipY = false;
      outside.anisotropy = 4;
      return outside;
    },
    (e: unknown) => {
      outsides.delete(key);
      throw e;
    },
  );
  outsides.set(key, next);
  return next;
}

/**
 * The room, the marble and the box's outside for the board of `themeId` and
 * `shape`, or `null` when they did not load (the box lands on the plain table).
 */
export function introPictures(
  themeId: string = FALLBACK_3D_THEME,
  shape: ModelShape = 'tall',
): Promise<IntroPictures | null> {
  return Promise.all([roomPictures(), outsidePicture(themeId, shape)]).then(
    ([scene, outside]) => ({ ...scene, outside }),
    () => null,
  );
}
