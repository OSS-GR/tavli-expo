"""
Carved Walnut for the 3D board (a try-out, `apps/mobile/src/features/board3d`):
the model of build_board.py as plain triangles, and its color with no light
in it. The app's 3D engine lights it and casts the shadows itself.

- `apps/mobile/src/features/board3d/carvedWalnutModel.json`: the portrait
  board in layout pt, in the engine's axes (x right, y up from the table,
  z toward the player: z = layout y). Each part: a material kind, and
  base64 arrays: positions (Int16, 1/16 pt), normals (Int8, /127), uvs
  (Uint16, /65535: the top-down color map), indices (Uint16 or Uint32).
- `apps/mobile/assets/board3d/carved-walnut-color.jpg`: the color map, seen
  from above at 3x: bake_maps.py's albedo, with the game's points
  (`.render/intro-points.png`) and the field wear (`.render/wear-portrait.png`)
  laid in.

Run after bake_maps.py (`--only portrait-rotated`), field_wear.mjs and the
introEnd screenshot (which draws intro-points.png):

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/export_3d.py
"""

import base64
import json
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_board as bb  # noqa: E402

REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
MODEL = os.path.join(REPO, 'apps', 'mobile', 'src', 'features', 'board3d', 'carvedWalnutModel.json')
COLOR = os.path.join(REPO, 'apps', 'mobile', 'assets', 'board3d', 'carved-walnut-color.jpg')
RENDER = os.path.join(HERE, '.render')


def kind_of(name):
    """The material kind of a part, by its name in build_board.py."""
    if name.startswith(('screw', 'slot', 'claspscrew')):
        return 'brassDark'
    if name.startswith(('hinge', 'knuckle', 'clasp', 'corner')):
        return 'brass'
    return 'wood'


def b64(array):
    return base64.b64encode(array.tobytes()).decode('ascii')


def part(obj, W, H):
    """One object as indexed triangles with its corner normals."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    mesh = ev.to_mesh()
    mesh.calc_loop_triangles()
    m = obj.matrix_world
    rot = m.to_3x3()
    corner = mesh.corner_normals
    index = {}
    pos, nor, uv, tris = [], [], [], []
    for tri in mesh.loop_triangles:
        for loop in tri.loops:
            co = m @ mesh.vertices[mesh.loops[loop].vertex_index].co
            n = (rot @ corner[loop].vector).normalized()
            # Blender (x, y, z), y = -layout y, z up  ->  engine (x, z, layout y).
            p = (round(co.x * 16), round(co.z * 16), round(-co.y * 16))
            q = (round(n.x * 127), round(n.z * 127), round(-n.y * 127))
            t = (round(co.x / W * 65535), round(-co.y / H * 65535))
            key = (p, q)
            k = index.get(key)
            if k is None:
                k = len(pos)
                index[key] = k
                pos.append(p)
                nor.append(q)
                uv.append(tuple(min(max(c, 0), 65535) for c in t))
            tris.append(k)
    ev.to_mesh_clear()
    idx_type = np.uint16 if len(pos) < 65536 else np.uint32
    return {
        'name': obj.name,
        'kind': kind_of(obj.name),
        'count': len(pos),
        'indexType': 'uint16' if idx_type is np.uint16 else 'uint32',
        'positions': b64(np.array(pos, dtype=np.int16)),
        'normals': b64(np.array(nor, dtype=np.int8)),
        'uvs': b64(np.array(uv, dtype=np.uint16)),
        'indices': b64(np.array(tris, dtype=idx_type)),
    }


def read_png(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[::-1]  # top row first


def color_map():
    """bake_maps.py's albedo with the points and the field wear over it."""
    base = read_png(os.path.join(RENDER, 'maps', 'portrait', 'albedo.png'))
    out = base[..., :3].copy()
    for layer in ('intro-points.png', 'wear-portrait.png'):
        top = read_png(os.path.join(RENDER, layer))
        if top.shape != base.shape:
            raise SystemExit(f'{layer} is {top.shape[:2]}, the albedo {base.shape[:2]}')
        a = top[..., 3:]
        out = top[..., :3] * a + out * (1 - a)
    h, w = out.shape[:2]
    img = bpy.data.images.new('color', w, h)
    rgba = np.concatenate([out, np.ones((h, w, 1), np.float32)], axis=-1)[::-1]
    img.pixels.foreach_set(rgba.ravel())
    os.makedirs(os.path.dirname(COLOR), exist_ok=True)
    scene = bpy.context.scene
    settings = scene.render.image_settings
    settings.file_format = 'JPEG'
    settings.color_mode = 'RGB'
    settings.quality = 86
    img.save_render(COLOR, scene=scene)
    return w, h


def main():
    theme = json.load(open(os.path.join(bb.THEMES, 'walnut-kafeneio', 'theme.json')))
    layout = theme['layouts']['portrait-rotated']
    W, H = layout['referenceSize']['width'], layout['referenceSize']['height']
    bb.reset()
    halves, floors, metal, seam = bb.build(layout, W, H)
    parts = [part(o, W, H) for o in halves + floors + [seam] + metal]
    cw, ch = color_map()
    model = {
        'width': W,
        'height': H,
        'top': bb.TOP,
        'fieldDepth': bb.FIELD_DEPTH,
        'trayDepth': bb.TRAY_DEPTH,
        'colorSize': [cw, ch],
        'parts': parts,
    }
    os.makedirs(os.path.dirname(MODEL), exist_ok=True)
    with open(MODEL, 'w') as f:
        json.dump(model, f, separators=(',', ':'))
    verts = sum(p['count'] for p in parts)
    print('EXPORT', len(parts), 'parts', verts, 'vertices', os.path.getsize(MODEL) // 1024, 'KB', os.path.getsize(COLOR) // 1024, 'KB color')


main()
