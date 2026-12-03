/**
 * The pictures of the intro's kafeneio (`introScene3d.ts`), rendered in
 * Blender by `intro_scene.py -- --room packages/themes/carved-walnut/intro`.
 * Loaded once, the first time an intro plays.
 */
import { imageTexture } from './colorTexture';
import type { IntroPictures } from './introScene3d';

let loading: Promise<IntroPictures | null> | null = null;

/** The room and the marble, or `null` when they did not load (the box lands on the plain table). */
export function introPictures(): Promise<IntroPictures | null> {
  loading ??= Promise.all([
    imageTexture(require('@tavli/themes/carved-walnut/intro/intro-room.jpg'), 1000, 1250),
    imageTexture(require('@tavli/themes/carved-walnut/intro/intro-marble.jpg'), 1024, 1024),
  ]).then(
    ([room, marble]) => ({ room, marble }),
    () => {
      loading = null;
      return null;
    },
  );
  return loading;
}
