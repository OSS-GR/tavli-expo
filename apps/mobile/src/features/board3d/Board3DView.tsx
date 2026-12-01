/**
 * The 3D board view (a try-out): an expo-gl surface that `Board3D` draws on,
 * and a pan gesture to pick up and move checkers. A move follows
 * `sandboxMove` (no turns or dice).
 */
import type { BoardState, PlayerId } from '@tavli/engine';
import { getLayout, getTheme } from '@tavli/themes';
import { Asset } from 'expo-asset';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useMemo, useRef } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { StyleSheet } from 'react-native-unistyles';
import * as THREE from 'three';

import { countIn, layoutBoard, topCheckerKey, type BoardView } from '@/features/board/boardModel';
import { fitBoard, hitAreas, hitTest, type Slot } from '@/features/board/geometry';

import { Board3D, type CameraMode, type GlContext } from './board3d';
import { CARVED_WALNUT_MODEL } from './model';
import { sandboxMove } from './sandbox';

const COLOR_MAP = require('../../../assets/board3d/carved-walnut-color.jpg');
const BACKGROUND = '#2A1D14';
/**
 * The iOS simulator has no phone GPU: it draws on the CPU, many seconds a
 * frame at full quality. It gets a cheaper scene; phones get the full one.
 */
const LOW_POWER = isSimulator();

/** True on a simulator. A build made before expo-device was added has no native module: a phone. */
function isSimulator(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Device = require('expo-device') as typeof import('expo-device');
    return Device.isDevice === false;
  } catch {
    return false;
  }
}

export interface Board3DViewProps {
  board: BoardState;
  view: BoardView;
  camera: CameraMode;
  sunMoving: boolean;
  onMove: (next: BoardState) => void;
  testID?: string;
}

/** Loads the color map as an expo-gl texture (expo-gl reads the file itself). */
async function colorTexture(): Promise<THREE.Texture> {
  const asset = Asset.fromModule(COLOR_MAP);
  await asset.downloadAsync();
  const texture = new THREE.Texture();
  texture.image = {
    data: asset,
    width: asset.width ?? CARVED_WALNUT_MODEL.colorSize[0],
    height: asset.height ?? CARVED_WALNUT_MODEL.colorSize[1],
  };
  // three hands a data texture's `data` to `texImage2D` as it is: expo-gl
  // takes an asset there.
  (texture as unknown as { isDataTexture: boolean }).isDataTexture = true;
  texture.needsUpdate = true;
  return texture;
}

export function Board3DView({ board, view, camera, sunMoving, onMove, testID }: Board3DViewProps) {
  const model = CARVED_WALNUT_MODEL;
  const geo = useMemo(
    () =>
      fitBoard(getLayout(getTheme('carved-walnut'), 'portrait-rotated'), {
        width: model.width,
        height: model.height,
      }),
    [model],
  );
  const areas = useMemo(() => hitAreas(geo), [geo]);
  const picture = useMemo(() => layoutBoard(geo, board, view), [geo, board, view]);

  const engine = useRef<Board3D | null>(null);
  const viewSize = useRef({ width: 1, height: 1 });
  const latest = useRef({ board, view, picture, onMove });
  const drag = useRef<{ from: Slot; owner: PlayerId } | null>(null);

  useEffect(() => {
    latest.current = { board, view, picture, onMove };
    engine.current?.setPicture(picture);
  }, [board, view, picture, onMove]);
  useEffect(() => {
    engine.current?.setCamera(camera);
  }, [camera]);
  useEffect(() => {
    engine.current?.setSunMoving(sunMoving);
  }, [sunMoving]);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    start(gl).catch((e: unknown) => console.error('[board3d] start failed', e));
  };
  const start = async (gl: ExpoWebGLRenderingContext) => {
    const texture = await colorTexture();
    if (!alive.current) return;
    const b = new Board3D(gl as unknown as GlContext, model, geo, texture, BACKGROUND, LOW_POWER);
    b.resize(viewSize.current.width, viewSize.current.height);
    b.setPicture(latest.current.picture);
    b.setCamera(camera, true);
    b.setSunMoving(sunMoving);
    engine.current = b;
    const loop = (time: number) => {
      if (!alive.current || engine.current !== b) return;
      b.frame(time);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    viewSize.current = { width, height };
    engine.current?.resize(width, height);
  };

  const down = (x: number, y: number) => {
    const b = engine.current;
    if (!b) return;
    const { board: now, view: v, picture: pic } = latest.current;
    const p = b.pointAt(x, y, b.touchHeight());
    const slot = p ? hitTest(areas, p.x, p.y) : null;
    if (!slot || slot.kind === 'tray') return;
    const key = topCheckerKey(geo, slot, countIn(now, slot, v));
    const owner = pic.checkers.find((c) => c.key === key)?.owner;
    if (!key || !owner || !b.pickUp(key)) return;
    drag.current = { from: slot, owner };
    if (p) b.dragTo(p);
  };
  const move = (x: number, y: number) => {
    const b = engine.current;
    if (!b || !drag.current) return;
    const p = b.pointAt(x, y, b.touchHeight());
    if (p) b.dragTo(p);
  };
  const up = (x: number, y: number) => {
    const b = engine.current;
    const d = drag.current;
    drag.current = null;
    if (!b || !d) return;
    const p = b.pointAt(x, y, b.touchHeight());
    b.drop();
    const { board: now, view: v, picture: pic } = latest.current;
    const to = p ? hitTest(areas, p.x, p.y) : null;
    const next = to ? sandboxMove(now, d.from, to, d.owner, v) : null;
    if (next) latest.current.onMove(next);
    else b.setPicture(pic); // back to where it was
  };

  // No spread in the config: the Worklets Babel plugin does not allow one (#174).
  const pan = usePanGesture({
    minDistance: 2,
    testID: testID ? `${testID}-pan` : 'board3d-pan',
    onActivate: (e) => {
      'worklet';
      // A pan activates after the finger moved: pick up where the touch began.
      scheduleOnRN(down, e.x - e.translationX, e.y - e.translationY);
      scheduleOnRN(move, e.x, e.y);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(move, e.x, e.y);
    },
    onDeactivate: (e) => {
      'worklet';
      scheduleOnRN(up, e.x, e.y);
    },
  });

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.fill} onLayout={onLayout} collapsable={false} testID={testID}>
        <GLView style={GL_FILL} onContextCreate={onContextCreate} msaaSamples={LOW_POWER ? 0 : 4} />
      </View>
    </GestureDetector>
  );
}

// GLView is not a React Native view: a Unistyles style does nothing on it,
// so it gets a plain style object (see CLAUDE.md, #708).
const GL_FILL = { flex: 1 } as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
