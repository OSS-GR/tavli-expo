"""
Carved Walnut for the 3D board (a try-out, `apps/mobile/src/features/board3d`):
the model of build_board.py as plain triangles, and its color with no light
in it. The app's 3D engine lights it and casts the shadows itself.

- `packages/themes/carved-walnut/3d/<layout>.json` (`portrait`,
  `landscape-wide`, `landscape-deep`): the board of one theme layout, in
  layout pt, in the engine's axes (x right, y up from the table,
  z toward the player: z = layout y). Each part: a material kind, and
  base64 arrays: positions (Int16, 1/16 pt), normals (Int8, /127), uvs
  (Uint16, /65535: the top-down color map), indices (Uint16 or Uint32).
- `packages/themes/carved-walnut/3d/color-<layout>.jpg`: its color map, seen
  from above at 3x: bake_maps.py's albedo, with the game's points
  (`.render/intro-points.png` for the portrait, `.render/points-<layout>.png`
  for the others) and the field wear (`.render/wear-<layout>.png`) laid in.

The box is the flat art's, with what the 3D board needs on top: each half
has round corners at the seam too, the halves' bottoms are parts of their
own (kind `outside`: the color map is the top's, so they take the theme's
`<theme>/intro/box-outside.jpg`, or `box-outside-<layout file>.jpg` on the
landscape boards, the veneer the intro shows on the closed lid), and the
tray strip is its own part (`drawer`, cut at `trayCut`: a height on the tall
board, a width on the landscape ones), which the intro slides in once the
lid is open.

The classic board needs no model: the app turns the portrait one a quarter.
Run after bake_maps.py (`--only <layout id>`), field_wear.mjs and the
introEnd screenshot (which draws the points):

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/export_3d.py -- [--only portrait-rotated]
"""

import base64
import json
import os
import sys

import bpy
from mathutils import Vector
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_board as bb  # noqa: E402

REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
OUT = os.path.join(REPO, 'packages', 'themes', bb.THEME, '3d')
RENDER = bb.RENDER


def layout_key():
    """The theme layout to export (`--only`, the portrait by default)."""
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if '--only' in argv:
        return argv[argv.index('--only') + 1]
    return 'portrait-rotated'


KEY = layout_key()
FILE = bb.LAYOUT_FILES[KEY]
MODEL = os.path.join(OUT, f'{FILE}.json')
COLOR = os.path.join(OUT, f'color-{FILE}.jpg')
POINTS = 'intro-points.png' if FILE == 'portrait' and bb.THEME == 'carved-walnut' else f'points-{FILE}.png'
# Over the albedo, in this order: the points, the theme's inlay (inlay3d.mjs:
# Olive Inlay's point cores go over its points) and Carved Walnut's field wear.
LAYERS = [POINTS] + ([f'wear-{FILE}.png'] if bb.STYLE['wear'] else [f'inlay-{FILE}.png'])


def kind_of(name):
    """The material kind of a part, by its name in build_board.py."""
    if name.startswith(('screw', 'slot', 'claspscrew')):
        return 'brassDark'
    if name.startswith(('hinge', 'knuckle', 'clasp', 'corner', 'nail')):
        return 'brass'
    return 'wood'


def b64(array):
    return base64.b64encode(array.tobytes()).decode('ascii')


def part(obj, W, H, faces='all', name=None, kind=None):
    """One object as indexed triangles with its corner normals. `faces`:
    'all', 'bottom' (the faces on the table) or 'rest'. build_board.py's slab
    leaves its bottom face wound inside out (it never shows in the flat art):
    the bottom comes out turned, facing down."""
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
        on_table = all((m @ mesh.vertices[mesh.loops[lp].vertex_index].co).z < 0.01 for lp in tri.loops)
        if faces != 'all' and on_table != (faces == 'bottom'):
            continue
        loops = list(tri.loops)
        if on_table:
            loops.reverse()
        for loop in loops:
            co = m @ mesh.vertices[mesh.loops[loop].vertex_index].co
            n = (rot @ corner[loop].vector).normalized()
            if on_table:
                n = n.__class__((0, 0, -1))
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
        'name': name or obj.name,
        'kind': kind or kind_of(obj.name),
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
    base = read_png(os.path.join(RENDER, 'maps', FILE, 'albedo.png'))
    out = base[..., :3].copy()
    for layer in LAYERS:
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


INTRO = os.path.join(REPO, 'packages', 'themes', bb.THEME, 'intro')
# The tall board keeps the plain name; the others add their layout's file name.
OUTSIDE = os.path.join(INTRO, 'box-outside.jpg' if FILE == 'portrait' else f'box-outside-{FILE}.jpg')
OUTSIDE_SCALE = 1.5  # px per pt: the shut lid shows it only a moment, and the 3D files have a 2 MB cap


def linear(srgb):
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def to_srgb8(lin):
    lin = np.clip(lin, 0, 1)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)


def tiled(texture, w, h, tile_px, turn=False, tint=(1, 1, 1)):
    """A wood texture repeated over w x h px, `tile_px` px a repeat, in linear color."""
    img = read_png(os.path.join(bb.TEX, texture))[..., :3]
    if turn:
        img = np.rot90(img)
    th, tw = img.shape[:2]
    ys = (np.arange(h) * th / tile_px).astype(int) % th
    xs = (np.arange(w) * tw / tile_px).astype(int) % tw
    return linear(img[ys][:, xs]) * np.array(tint)


def cover(sd):
    """Signed distance (pt, < 0 inside) to a soft coverage at OUTSIDE_SCALE."""
    return np.clip(0.5 - sd * OUTSIDE_SCALE, 0, 1)[..., None]


def rect_sd(px, py, x0, y0, x1, y1, r):
    """Signed distance to a rounded rectangle."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    hx, hy = (x1 - x0) / 2 - r, (y1 - y0) / 2 - r
    qx, qy = np.abs(px - cx) - hx, np.abs(py - cy) - hy
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def band(px, py, rect, inset, width, r):
    """A line `width` pt wide, `inset` pt inside `rect`, round at the corners."""
    x0, y0, x1, y1 = rect
    outer = rect_sd(px, py, x0 + inset, y0 + inset, x1 - inset, y1 - inset, r)
    return np.maximum(outer, -(outer + width))


def star(px, py, cx, cy, long_r, short_r, inner_r, points=16):
    """A compass rose: `points` kites, long and short in turn, each split down
    the middle. Returns the signed distance and which side of each kite."""
    dx, dy = px - cx, py - cy
    theta = np.arctan2(dy, dx)
    r = np.hypot(dx, dy)
    step = 2 * np.pi / points
    k = np.round(theta / step)
    phi = theta - k * step  # -step/2 .. step/2
    apex = np.where(k.astype(int) % 2 == 0, long_r, short_r)
    # In the kite's frame: apex at (apex, 0), base corners at inner_r, +-step/2.
    x, y = r * np.cos(phi), np.abs(r * np.sin(phi))
    bx, by = inner_r * np.cos(step / 2), inner_r * np.sin(step / 2)
    ex, ey = apex - bx, -by  # edge from the base corner to the apex
    length = np.hypot(ex, ey)
    # Distance to the edge line, < 0 on the kite's side.
    sd = -((x - bx) * ey - (y - by) * ex) / length
    return sd, phi > 0


def outside_map(layout, W, H, cut):
    """The box's outside: the theme's veneer along the box, a light and dark
    line round each half, and a compass rose of the same woods in its middle,
    as the inlaid backs of old Greek tavli boxes (`STYLES[...]['outside']`:
    bone and ebony on Carved Walnut's walnut). Only the lid's shows (the
    intro's closed box); the other half has the same, under the box.
    Returns the veneer's mean color (sRGB hex): the box's plain outside."""
    s = OUTSIDE_SCALE
    w, h = round(W * s), round(H * s)
    bar = layout['bar']['rect']
    upright = bar['h'] > bar['w']
    mid = (bar['x'] + bar['w'] / 2) * W if upright else (bar['y'] + bar['h'] / 2) * H
    py, px = (np.mgrid[0:h, 0:w] + 0.5) / s
    style = bb.STYLE['outside']
    veneer, tile, tint = style['veneer']
    out = tiled(veneer, w, h, tile * s, turn=True, tint=tint)
    plain = '#' + ''.join(f'{round(float(c) * 255):02X}' for c in to_srgb8(out.reshape(-1, 3).mean(axis=0)))
    bone = tiled(style['light'], w, h, 120 * s)
    ebony = tiled(style['dark'], w, h, 120 * s)
    # The rose's shaded halves: a warmer or darker wood (Carved Walnut: the
    # bone's grain, warmed), so each kite has a light and a shaded side.
    rose = tiled(style['rose'][0], w, h, 120 * s, tint=style['rose'][1])
    halves = ((0, 0, mid, H), (mid, 0, cut, H)) if upright else ((0, 0, W, mid), (0, mid, W, cut))
    for rect in halves:
        x0, y0, x1, y1 = rect
        lay = lambda colour, sd: colour * cover(sd) + out * (1 - cover(sd))  # noqa: E731
        out = lay(ebony, band(px, py, rect, 11, 1.4, 6))
        out = lay(bone, band(px, py, rect, 12.4, 2.6, 5))
        out = lay(ebony, band(px, py, rect, 15, 1.4, 4))
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        ring = np.hypot(px - cx, py - cy)
        out = lay(ebony, np.maximum(ring - 86, 84.6 - ring))
        out = lay(bone, np.maximum(ring - 84.6, 82 - ring))
        out = lay(ebony, np.maximum(ring - 82, 80.6 - ring))
        sd, lit = star(px, py, cx, cy, 76, 50, 26)
        out = lay(ebony, sd - 0.7)  # a fine dark edge round the rose
        out = lay(np.where(lit[..., None], bone, rose), sd)
        out = lay(ebony, ring - 11)
        out = lay(bone, ring - 9.6)
        out = lay(rose, ring - 5)
    rgb = to_srgb8(out)
    img = bpy.data.images.new('outside', w, h)
    rgba = np.concatenate([rgb, np.ones((h, w, 1), np.float32)], axis=-1)[::-1]
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    os.makedirs(INTRO, exist_ok=True)
    scene = bpy.context.scene
    settings = scene.render.image_settings
    settings.file_format = 'JPEG'
    settings.color_mode = 'RGB'
    settings.quality = style['quality']
    img.save_render(OUTSIDE, scene=scene)
    return plain


SEAM_R = 4  # each half's corners at the seam (pt)


def tray_cut(layout, W, H):
    """In the middle of the rail between the near field and the trays (as
    intro_scene.py cuts it): a height on the tall board, a width on the
    boards with an upright bar (the trays at the right)."""
    bar = layout['bar']['rect']
    f1 = layout['fields'][1]
    tr = layout['trays']['player']['rect']
    if bar['h'] > bar['w']:
        return ((f1['x'] + f1['w']) * W + tr['x'] * W) / 2
    return ((f1['y'] + f1['h']) * H + tr['y'] * H) / 2


def piece_of(layout, W, H, cut):
    """Which piece the intro moves an object with, as the engine sorts the
    parts (`Board3D`): the lid (the half before the bar), the tray strip
    (past `cut`) or the box. Along the engine's axes: x, and z = layout y."""
    bar = layout['bar']['rect']
    if bar['w'] > bar['h']:
        hinge_axis, hinge = 'z', (bar['y'] + bar['h'] / 2) * H
    else:
        hinge_axis, hinge = 'x', (bar['x'] + bar['w'] / 2) * W
    cut_axis = 'x' if hinge_axis == 'x' else 'z'

    def middle(obj, axis):
        corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        values = [c.x if axis == 'x' else -c.y for c in corners]
        return (min(values) + max(values)) / 2

    def piece(obj):
        if middle(obj, hinge_axis) < hinge - 2:
            return 'lid'
        if middle(obj, cut_axis) > cut:
            return 'drawer'
        return 'box'

    return piece


def main():
    theme = json.load(open(os.path.join(bb.THEMES, 'walnut-kafeneio', 'theme.json')))
    layout = theme['layouts'][KEY]
    W, H = layout['referenceSize']['width'], layout['referenceSize']['height']
    bb.reset()
    cut = tray_cut(layout, W, H)
    halves, floors, metal, seam = bb.build(layout, W, H, seam_r=SEAM_R, tray_cut=cut, key=KEY)
    metal = bb.join_plated(metal, piece_of(layout, W, H, cut))
    parts = []
    for o in halves:
        parts.append(part(o, W, H, faces='rest'))
        parts.append(part(o, W, H, faces='bottom', name=f'{o.name}-outside', kind='outside'))
    parts += [part(o, W, H) for o in floors + [seam] + metal]
    cw, ch = color_map()
    plain = outside_map(layout, W, H, cut)
    model = {
        'layout': KEY,
        'width': W,
        'height': H,
        'top': bb.TOP,
        'fieldDepth': bb.FIELD_DEPTH,
        'trayDepth': bb.TRAY_DEPTH,
        'colorSize': [cw, ch],
        'parts': parts,
    }
    model['trayCut'] = cut
    model['outside'] = plain
    os.makedirs(os.path.dirname(MODEL), exist_ok=True)
    with open(MODEL, 'w') as f:
        json.dump(model, f, separators=(',', ':'))
    verts = sum(p['count'] for p in parts)
    print('EXPORT', len(parts), 'parts', verts, 'vertices', os.path.getsize(MODEL) // 1024, 'KB', os.path.getsize(COLOR) // 1024, 'KB color')


main()
