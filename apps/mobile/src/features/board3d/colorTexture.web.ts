/**
 * The web twin of `colorTexture.ts`: a browser's WebGL takes an image, not
 * an Expo asset, so the color map loads as an image texture. A canvas keeps
 * its context through a size change.
 */
import { Asset } from 'expo-asset';
import * as THREE from 'three';

import type { BoardModel } from './model';

export const KEEPS_CONTEXT = true;

export async function colorTexture(colorMap: number, _model: BoardModel): Promise<THREE.Texture> {
  const asset = Asset.fromModule(colorMap);
  await asset.downloadAsync();
  const texture = await new THREE.TextureLoader().loadAsync(asset.localUri ?? asset.uri);
  texture.needsUpdate = true;
  return texture;
}

export async function imageTexture(
  module: number,
  _width: number,
  _height: number,
): Promise<THREE.Texture> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  const texture = await new THREE.TextureLoader().loadAsync(asset.localUri ?? asset.uri);
  texture.needsUpdate = true;
  return texture;
}
