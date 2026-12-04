/**
 * What the 3D board's GL setup needs from the platform (a phone here; the
 * web twin is `colorTexture.web.ts`).
 *
 * The color map: expo-gl reads the file itself. three hands a data
 * texture's `data` to `texImage2D` as it is, and expo-gl takes an Expo
 * asset there.
 */
import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import * as THREE from 'three';

import type { BoardModel } from './model';

/**
 * The GL view keeps its context through a size change (a turn, a fold):
 * iOS does; Android builds the context again, so its view remounts.
 */
export const KEEPS_CONTEXT = Platform.OS === 'ios';

export async function colorTexture(colorMap: number, model: BoardModel): Promise<THREE.Texture> {
  const asset = Asset.fromModule(colorMap);
  await asset.downloadAsync();
  const texture = new THREE.Texture();
  texture.image = {
    data: asset,
    width: asset.width ?? model.colorSize[0],
    height: asset.height ?? model.colorSize[1],
  };
  (texture as unknown as { isDataTexture: boolean }).isDataTexture = true;
  texture.needsUpdate = true;
  return texture;
}

/** A picture for the 3D scene (the intro's room and marble), `width` × `height` px. */
export async function imageTexture(
  module: number,
  width: number,
  height: number,
): Promise<THREE.Texture> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  const texture = new THREE.Texture();
  texture.image = { data: asset, width: asset.width ?? width, height: asset.height ?? height };
  (texture as unknown as { isDataTexture: boolean }).isDataTexture = true;
  texture.needsUpdate = true;
  return texture;
}
