"""
Carved Walnut: the board, built and rendered in Blender (art-pipeline.md 4.2).

The board is real 3D: two box halves hinged at the bar, recessed fields and
trays, brass hinges and clasps, lit from the top left. It is built from the
shared board geometry (the `layouts` block of walnut-kafeneio/theme.json), so
every point, bar and tray lines up with the hit test, as on every theme.

Two passes per layout, with an orthographic top-down camera (1 Blender unit =
1 pt, so the image maps to the layout exactly):

- `board-*`: the board. The frame casts no shadow on the fields here.
- `shade-*`: only the shadows that the frame, the bar and the hinges cast on
  the fields and trays (a shadow catcher). The app draws it over the points,
  so the points sit inside the recess.

Run (about a minute with a GPU), after `node field_wear.mjs` (the field wear
of Walnut Kafeneio, which goes under the shadows in `shade-*`):

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/build_board.py -- [--only portrait-rotated] [--samples 96]

It writes the WebP images (@1x, @2x, @3x) into packages/themes/carved-walnut/.

`-- --theme olive-inlay` (or `kafeneio-night`) renders that theme's flat
board and shade images from its 3D board, with its inlay
(`node packages/themes/tools/inlay3d.mjs <id>` first) laid over the board,
into packages/themes/<id>/. Those themes have no field wear.
"""

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
THEMES = os.path.normpath(os.path.join(HERE, '..', '..'))


def theme_arg():
    """The theme whose 3D board to build (`--theme`, Carved Walnut by
    default). Only Carved Walnut has flat art from this script; the others
    get their 3D board only (bake_maps.py, export_3d.py)."""
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    return argv[argv.index('--theme') + 1] if '--theme' in argv else 'carved-walnut'


THEME = theme_arg()
# Each theme's woods (texture, pt a repeat, tint, and the finish), from its
# flat art (`tools/<id>/design.mjs`), and its raised metal: `carved` (Walnut
# Kafeneio's hinges, clasps and corner caps), `night` (the hinges and clasps,
# with Kafeneio Night's corner plates and nails) or none (Olive Inlay: an
# inlaid box shows no brass). `wear`: Walnut Kafeneio's worn frame.
STYLES = {
    'carved-walnut': {
        'textures': 'walnut-kafeneio',
        # Tints match the colors of Walnut Kafeneio's board (measured on its images).
        'frame': ('frame-worn-walnut.jpg', 230, (0.92, 0.72, 0.22), dict(coat=0.12, spec=0.15)),
        'field': ('field-walnut.jpg', 330, (1.0, 1.0, 0.85), dict(rough=0.42, coat=0.35, bump=0.06)),
        'tray': ('frame-worn-walnut.jpg', 200, (0.82, 0.48, 0.09), dict(rough=0.7, coat=0.05, spec=0.15)),
        'metal': 'carved',
        'wear': True,
        # The box's outside (export_3d.py): veneer (texture, tile, tint), the
        # light and dark inlay woods, the rose's shaded side (texture, tint), and
        # the JPEG quality (the 3D files of a theme have a 2 MB cap).
        'outside': dict(
            veneer=('frame-worn-walnut.jpg', 230, (0.92, 0.72, 0.22)),
            light='point-bone.jpg',
            dark='point-ebony.jpg',
            rose=('point-bone.jpg', (0.62, 0.36, 0.14)),
            quality=82,
        ),
    },
    'olive-inlay': {
        'textures': 'olive-inlay',
        'frame': ('frame-olive-streak.jpg', 260, (1, 1, 1), dict(rough=0.5, coat=0.2, spec=0.35)),
        'field': ('field-olive.jpg', 230, (1, 1, 1), dict(rough=0.45, coat=0.3, bump=0.06)),
        'tray': ('frame-olive-streak.jpg', 220, (0.8, 0.72, 0.62), dict(rough=0.6, coat=0.1, spec=0.25)),
        'metal': None,
        'wear': False,
        # Light olive veneer with mahogany and wenge lines, as the board's points.
        'outside': dict(
            veneer=('frame-olive-streak.jpg', 260, (1, 1, 1)),
            light='point-mahogany.jpg',
            dark='point-wenge.jpg',
            rose=('point-mahogany.jpg', (0.55, 0.5, 0.45)),
            quality=78,
        ),
    },
    'kafeneio-night': {
        'textures': 'kafeneio-night',
        'frame': ('frame-black-walnut.jpg', 260, (1, 1, 1), dict(rough=0.4, coat=0.3, spec=0.3)),
        'field': ('field-mahogany.jpg', 260, (1, 1, 1), dict(rough=0.4, coat=0.35, bump=0.06)),
        'tray': ('frame-black-walnut.jpg', 220, (0.85, 0.85, 0.85), dict(rough=0.55, coat=0.1, spec=0.2)),
        'metal': 'night',
        'wear': False,
        # Black walnut with ash and rosewood lines, the rose's shade a brass honey.
        'outside': dict(
            veneer=('frame-black-walnut.jpg', 260, (1, 1, 1)),
            light='point-ash.jpg',
            dark='point-rosewood.jpg',
            rose=('point-ash.jpg', (0.78, 0.58, 0.26)),
            quality=70,
        ),
    },
}
STYLE = STYLES[THEME]
# The flat board and shade images go into the theme's own folder.
OUT = os.path.join(THEMES, THEME)
TEX = os.path.join(THEMES, 'tools', STYLE['textures'], 'textures')
# What the tools make for the theme and keep (ignored by git): Carved
# Walnut's own at the top, another theme's in a folder of its own.
RENDER = os.path.join(HERE, '.render') if THEME == 'carved-walnut' else os.path.join(HERE, '.render', THEME)

LAYOUT_FILES = {
    'portrait-rotated': 'portrait',
    'landscape': 'landscape',
    'landscape-wide': 'landscape-wide',
    'landscape-deep': 'landscape-deep',
}

# Heights, in pt.
# A real tavli box (owner, 2026-12-01): each half about 3 cm tall (12.6 pt a
# cm), the fields about 2 cm deep. The intro (intro_scene.py) uses the same box.
TOP = 36.0  # the frame's top
FIELD_DEPTH = 25.0
TRAY_DEPTH = 21.0
GAP = 1.1  # the seam between the two halves
SCALES = (1, 2, 3)
QUALITY = {1: 86, 2: 82, 3: 78}
# The render leaves a fine grain in the shade's soft shadows, which costs a
# lot in WebP; a light blur takes it out and keeps the theme under 2.5 MB.
SHADE_BLUR = 2  # px at 3x, each way, two box passes


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    opts = {'only': None, 'samples': 96}
    for i, a in enumerate(argv):
        if a == '--only':
            opts['only'] = argv[i + 1]
        if a == '--samples':
            opts['samples'] = int(argv[i + 1])
    return opts


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('METAL', 'OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = True
                scene.cycles.device = 'GPU'
                break
        except TypeError:
            continue
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.cycles.use_denoising = True
    return scene


# ---------------------------------------------------------------- materials


def image_node(nodes, name, path):
    node = nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(path, check_existing=True)
    node.image.colorspace_settings.name = 'sRGB'
    node.name = name
    return node


def wood(name, texture, tile, rotate, tint=(1, 1, 1), rough=0.48, coat=0.25, bump=0.12, spec=0.5):
    """A wood with its grain from `texture`, `tile` pt across."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1 / tile, 1 / tile, 1 / tile)
    mapping.inputs['Rotation'].default_value = (0, 0, math.radians(rotate))
    img = image_node(nodes, 'grain', os.path.join(TEX, texture))
    img.extension = 'REPEAT'
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    links.new(mapping.outputs['Vector'], img.inputs['Vector'])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    mix.inputs['B'].default_value = (*tint, 1)
    links.new(img.outputs['Color'], mix.inputs['A'])
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    # A softer sheen keeps a dark wood from turning grey.
    bsdf.inputs['Specular IOR Level'].default_value = spec
    bsdf.inputs['Coat Weight'].default_value = coat
    bsdf.inputs['Coat Roughness'].default_value = 0.18
    b = nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = bump
    b.inputs['Distance'].default_value = 0.4
    links.new(img.outputs['Color'], b.inputs['Height'])
    links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    return m


# Walnut Kafeneio's worn frame (its design.mjs `frameWear`): a soft lighter
# line just inside the outer edge, and rubbed spots at the four corners and
# the seam ends. Here they lighten the frame wood itself, through a mask.
WEAR_PX = 4  # mask pixels per pt
EDGE_WEAR = ('#D9B98A', 0.22)  # color, strength of the edge line
RUB_WEAR = ('#F0D9AE', 0.2)  # color, strength at a rub's middle (lit 3D wood shows it more than flat art)
RUB_R = 9


def wear_mask(W, H, rubs):
    """R: the edge line, G: the rubs, as a Blender image over the board."""
    import numpy as np

    w, h = int(W * WEAR_PX), int(H * WEAR_PX)
    xs = (np.arange(w) + 0.5) / WEAR_PX
    ys = H - (np.arange(h) + 0.5) / WEAR_PX  # image rows run from the bottom
    x, y = np.meshgrid(xs, ys)
    # Signed distance to the line's middle: a rectangle 0.8 pt in, corners rounded.
    inset, r = 0.8, CORNER_R
    qx = np.abs(x - W / 2) - (W / 2 - inset - r)
    qy = np.abs(y - H / 2) - (H / 2 - inset - r)
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))
    sd = outside + np.minimum(np.maximum(qx, qy), 0) - r
    # A line 1.6 pt wide, blurred like the SVG's 0.8 pt Gaussian.
    def erf(v):
        return np.tanh(1.128 * v + 0.1 * v**3)

    sigma = 0.8 * math.sqrt(2)
    edge = 0.5 * (erf((0.8 - sd) / sigma) + erf((0.8 + sd) / sigma))
    rub = np.zeros_like(x)
    for cx, cy in rubs:
        rub = np.maximum(rub, np.clip(1 - np.hypot(x - cx, y - cy) / RUB_R, 0, 1))
    px = np.stack([edge, rub, np.zeros_like(x), np.ones_like(x)], axis=-1).astype(np.float32)
    img = bpy.data.images.new('wear', w, h, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def add_wear(m, mask, W, H):
    """Lighten the wood of material `m` where the wear mask says."""
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    wood_color = bsdf.inputs['Base Color'].links[0].from_socket
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    # Object space is board pt with y up (all at the origin): to 0..1 over the board.
    mapping.inputs['Scale'].default_value = (1 / W, 1 / H, 1)
    mapping.inputs['Location'].default_value = (0, 1, 0)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = mask
    tex.extension = 'EXTEND'
    links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    split = nodes.new('ShaderNodeSeparateColor')
    links.new(tex.outputs['Color'], split.inputs['Color'])
    color = wood_color
    for channel, (hex_color, strength) in (('Red', EDGE_WEAR), ('Green', RUB_WEAR)):
        amount = nodes.new('ShaderNodeMath')
        amount.operation = 'MULTIPLY'
        amount.inputs[1].default_value = strength
        links.new(split.outputs[channel], amount.inputs[0])
        mix = nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.inputs['B'].default_value = (*srgb(hex_color), 1)
        links.new(amount.outputs['Value'], mix.inputs['Factor'])
        links.new(color, mix.inputs['A'])
        color = mix.outputs['Result']
    links.new(color, bsdf.inputs['Base Color'])


def srgb(hex_color):
    c = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# Walnut Kafeneio's brass gradient (its design.mjs `#brass`), top to bottom.
BRASS_STOPS = [(0, '#F3D58A'), (0.35, '#C99A3E'), (0.55, '#9A6E22'), (0.8, '#D8B25E'), (1, '#7A531A')]


def brass_material():
    """Brass that shines like the old board's: its gradient, top to bottom of
    each part, as color and a soft glow (the room is too dim for a mirror)."""
    m = bpy.data.materials.new('brass')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Generated'], sep.inputs['Vector'])
    flip = nodes.new('ShaderNodeMath')  # Blender's y goes up; the gradient goes down
    flip.operation = 'SUBTRACT'
    flip.inputs[0].default_value = 1.0
    links.new(sep.outputs['Y'], flip.inputs[1])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = BRASS_STOPS[0][0]
    ramp.color_ramp.elements[0].color = (*srgb(BRASS_STOPS[0][1]), 1)
    ramp.color_ramp.elements[1].position = BRASS_STOPS[-1][0]
    ramp.color_ramp.elements[1].color = (*srgb(BRASS_STOPS[-1][1]), 1)
    for pos, color in BRASS_STOPS[1:-1]:
        e = ramp.color_ramp.elements.new(pos)
        e.color = (*srgb(color), 1)
    links.new(flip.outputs['Value'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 0.35
    bsdf.inputs['Metallic'].default_value = 0.6
    bsdf.inputs['Roughness'].default_value = 0.3
    return m


def plain(name, color, metallic=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    return m


# ---------------------------------------------------------------- geometry


def box(name, x0, y0, x1, y1, z0, z1, material=None):
    """A box in layout pt (y down), as a Blender object (y up)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = -(y0 + (v.co.y + 0.5) * (y1 - y0))
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)
    # Flipping y mirrors the box, which turns it inside out; turn it back,
    # or a boolean cuts nothing.
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if material:
        obj.data.materials.append(material)
    return obj


def rect_pt(r, W, H):
    return r['x'] * W, r['y'] * H, (r['x'] + r['w']) * W, (r['y'] + r['h']) * H


CORNER_R = 5  # the board's outer corners, as Walnut Kafeneio's clip (`corner`)
DRAWER_R = 2  # the tray strip's corners where it joins the near half (3D export)
ARC = 10  # segments per rounded corner


def slab(name, outline, z0, z1, material=None):
    """A flat outline (layout pt, y down) pushed up from z0 to z1."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    low = [bm.verts.new((x, -y, z0)) for x, y in outline]
    high = [bm.verts.new((x, -y, z1)) for x, y in outline]
    n = len(outline)
    bm.faces.new(low)
    bm.faces.new(high)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((low[i], low[j], high[j], high[i]))
    # Face the normals out whichever way the outline runs: a slab inside out
    # cuts nothing in a boolean.
    bm.normal_update()
    volume = sum(f.calc_center_median().dot(f.normal) * f.calc_area() for f in bm.faces)
    if volume < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if material:
        obj.data.materials.append(material)
    return obj


def rounded_rect(x0, y0, x1, y1, radii):
    """The outline of a rectangle; `radii` for the corners top-left, top-right,
    bottom-right, bottom-left (0 keeps a corner square)."""
    corners = [(x0, y0, 1, 1), (x1, y0, -1, 1), (x1, y1, -1, -1), (x0, y1, 1, -1)]
    starts = [math.pi, 1.5 * math.pi, 0.0, 0.5 * math.pi]
    out = []
    for (cx, cy, sx, sy), r, a0 in zip(corners, radii, starts):
        if r <= 0:
            out.append((cx, cy))
            continue
        ox, oy = cx + sx * r, cy + sy * r
        for k in range(ARC + 1):
            a = a0 + 0.5 * math.pi * k / ARC
            out.append((ox + r * math.cos(a), oy + r * math.sin(a)))
    return out


def half(name, x0, y0, x1, y1, W, H, cutters, material, inner_r=0, far_r=None, far_x=False):
    """One box half with the fields and trays cut in, the board's outer
    corners rounded, edges softened. `inner_r` rounds its other corners (at
    the seam), as a real box's half is a box of its own (the 3D board);
    `far_r`, when given, its corners at y1 (at x1 with `far_x`) that are not
    the board's."""
    corners = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
    radii = [
        CORNER_R
        if (x in (0, W) and y in (0, H))
        else (far_r if far_r is not None and (x == x1 if far_x else y == y1) else inner_r)
        for x, y in corners
    ]
    obj = slab(name, rounded_rect(x0, y0, x1, y1, radii), 0, TOP, material)
    # Only the cutters over this half: one that misses it spoils the cut.
    def over(c):
        xs = [v.co.x for v in c.data.vertices]
        ys = [-v.co.y for v in c.data.vertices]
        return min(xs) < x1 and max(xs) > x0 and min(ys) < y1 and max(ys) > y0

    mine = [c for c in cutters if over(c)]
    for i, c in enumerate(mine):
        mod = obj.modifiers.new(f'cut{i}', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.object = c
    # The cuts leave doubled points on shared edges; a bevel fails on them.
    obj.modifiers.new('weld', 'WELD').merge_threshold = 0.01
    bev = obj.modifiers.new('soft', 'BEVEL')
    bev.width = 1.4
    bev.segments = 4
    bev.limit_method = 'ANGLE'
    bev.harden_normals = False
    # The rounded corners have edges under 1 pt: with the clamp on, the bevel
    # shrinks to fit them everywhere (to nothing on the lower half).
    bev.use_clamp_overlap = False
    obj.data.shade_smooth() if hasattr(obj.data, 'shade_smooth') else None
    return obj


# The brass work of Walnut Kafeneio (its design.mjs `hinges`, `clasps` and
# `corners`), at the same places and sizes, in 3D.
HINGE_FROM_END = 36  # pt from each end of the seam
HINGE = (34, 18)  # plate: along the seam, across it
KNUCKLE_R = 2.4
CLASP = (22, 7)
CORNER = (11, 3)  # an arm of a corner cap: length, width
PLATE = 0.8  # brass thickness


def cylinder(name, x, y, z, radius, depth, material, axis='z'):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=depth, location=(x, -y, z))
    obj = bpy.context.active_object
    obj.name = name
    if axis == 'x':
        obj.rotation_euler = (0, math.radians(90), 0)
    elif axis == 'y':
        obj.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj


def brass_work(W, H, mid, vertical, brass, dark, corners=True):
    """Hinges on the seam, a clasp at each end, caps on the four corners
    (with `corners`)."""
    # Seam space: `a` along the seam, `c` across it; back to board x, y.
    def at(a, c):
        return (c, a) if vertical else (a, c)

    def plate(name, a0, c0, a1, c1, z0, z1, material, bevel=0.35):
        (x0, y0), (x1, y1) = at(a0, c0), at(a1, c1)
        obj = box(name, min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1), z0, z1, material)
        obj.modifiers.new('soft', 'BEVEL').width = bevel
        return obj

    length = H if vertical else W  # along the seam
    across = W if vertical else H
    metal = []
    hw, hh = HINGE
    top = TOP + PLATE
    for k, a in enumerate([HINGE_FROM_END, length - HINGE_FROM_END]):
        metal.append(plate(f'hinge{k}', a - hw / 2, mid - hh / 2, a + hw / 2, mid + hh / 2, TOP, top, brass))
        # The knuckle over the seam, in three parts.
        part = (hw - 1.0) / 3
        for n in range(3):
            ca = a - hw / 2 + n * (part + 0.5) + part / 2
            x, y = at(ca, mid)
            metal.append(cylinder(f'knuckle{k}{n}', x, y, top, KNUCKLE_R, part, brass, 'y' if vertical else 'x'))
        # Four screws, each with its slot.
        for da in (-11, 11):
            for dc in (-5.4, 5.4):
                x, y = at(a + da, mid + dc)
                metal.append(cylinder(f'screw{k}{da}{dc}', x, y, top + 0.15, 1.9, 0.3, dark))
                metal.append(plate(f'slot{k}{da}{dc}', a + da - 1.3, mid + dc - 0.25, a + da + 1.3, mid + dc + 0.25, top + 0.2, top + 0.4, dark, 0.05))
    cw, ch = CLASP
    for k, c0 in enumerate([0.0, across - ch]):
        metal.append(plate(f'clasp{k}', length / 2 - cw / 2, c0, length / 2 + cw / 2, c0 + ch, TOP, TOP + 0.7, brass))
        x, y = at(length / 2, c0 + ch / 2)
        metal.append(cylinder(f'claspscrew{k}', x, y, TOP + 0.85, 1.6, 0.3, dark))
    arm, width = CORNER
    r = CORNER_R
    for k, (x, y) in enumerate([(0, 0), (W, 0), (0, H), (W, H)] if corners else []):
        sx = 1 if x == 0 else -1
        sy = 1 if y == 0 else -1
        # An L whose outer corner follows the board's rounded corner.
        local = [(0, arm)]
        for n in range(ARC + 1):
            a = math.pi - 0.5 * math.pi * n / ARC
            local.append((r + r * math.cos(a), r - r * math.sin(a)))
        local += [(arm, 0), (arm, width), (width, width), (width, arm)]
        outline = [(x + sx * u, y + sy * v) for u, v in local]
        obj = slab(f'corner{k}', outline, TOP - 0.2, TOP + 0.6, brass)
        obj.modifiers.new('soft', 'BEVEL').width = 0.3
        metal.append(obj)
    return metal


NAIL_HIGH = 0.55  # a nail head over the wood (pt)


def nail(name, x, y, z, r, material):
    """A domed brass nail head."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=3, radius=1, location=(x, -y, z))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (r, r, NAIL_HIGH)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj


def night_brass(W, H, brass, plan):
    """Kafeneio Night's corner plates and frame nails (`brass3d` in its
    design.mjs, written by inlay3d.mjs): each plate an L whose arms end in a
    chamfer, round at the board's corner, held by three nails."""
    metal = []
    r = CORNER_R
    for k, c in enumerate(plan['corners']):
        (ox, oy), (ux, _), (_, vy) = c['at'], c['u'], c['v']
        a, t = c['arm'], c['width']
        local = [(0, a)]
        for n in range(ARC + 1):
            ang = math.pi - 0.5 * math.pi * n / ARC
            local.append((r + r * math.cos(ang), r - r * math.sin(ang)))
        local += [(a, 0), (a - t * 0.7, t), (t, t), (t, a - t * 0.7)]
        obj = slab(f'cornerplate{k}', [(ox + ux * u, oy + vy * v) for u, v in local], TOP - 0.2, TOP + 0.6, brass)
        obj.modifiers.new('soft', 'BEVEL').width = 0.3
        metal.append(obj)
        for n, (u, v) in enumerate([(t * 0.5, t * 0.5), (a - t * 1.15, t * 0.5), (t * 0.5, a - t * 1.15)]):
            metal.append(nail(f'nailc{k}{n}', ox + ux * u, oy + vy * v, TOP + 0.6, plan['nail'] * 0.9, brass))
    for k, (x, y) in enumerate(plan['nails']):
        metal.append(nail(f'nail{k}', x, y, TOP, plan['nail'], brass))
    return metal


def join_plated(metal, region):
    """Kafeneio Night's plates and nails as one part for each piece the intro
    moves (`region(obj)`: the lid, the box or the tray strip), not a draw
    call each. Only for the export: the brass color runs top to bottom of
    each object (`brass_material`), so the maps are baked from the parts apart."""
    plated = [o for o in metal if o.name.startswith(('nail', 'cornerplate'))]
    groups = {}
    for o in plated:
        groups.setdefault(region(o), []).append(o)
    for name, group in sorted(groups.items()):
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        bpy.ops.object.join()
        group[0].name = f'nails-{name}'
    kept = {id(g[0]) for g in groups.values()}
    return [o for o in metal if o not in plated or id(o) in kept]


def brass_plan(key):
    """The theme's raised brass for one layout (inlay3d.mjs), or None."""
    path = os.path.join(RENDER, f'brass-{LAYOUT_FILES[key]}.json')
    if STYLE['metal'] != 'night':
        return None
    if not os.path.exists(path):
        raise SystemExit(f'{path} is missing: run node packages/themes/tools/inlay3d.mjs {THEME}')
    return json.load(open(path))


def build(layout, W, H, seam_r=0, tray_cut=None, key=None):
    """The board. The 3D export asks for more than the flat art: `seam_r`
    rounds the halves' corners at the seam, and `tray_cut` (layout y on the
    tall board, x on a board with an upright bar) builds the tray strip as a
    piece of its own, `drawer`, which the intro slides in once the lid is
    open."""
    vertical = layout['bar']['rect']['h'] > layout['bar']['rect']['w']
    bx0, by0, bx1, by1 = rect_pt(layout['bar']['rect'], W, H)
    rotate = 0 if vertical else 90  # the grain runs along the board, as on Walnut Kafeneio

    def styled(name):
        texture, tile, tint, finish = STYLE[name]
        return wood(name, texture, tile, rotate, tint=tint, **finish)

    frame_mat, field_mat, tray_mat = styled('frame'), styled('field'), styled('tray')
    brass = brass_material()
    brass_dark = plain('brass-dark', (0.3, 0.2, 0.06), metallic=1.0, rough=0.45)
    seam_mat = plain('seam', (0.03, 0.02, 0.015), rough=0.9)

    cutters, floors = [], []
    for i, f in enumerate(layout['fields']):
        x0, y0, x1, y1 = rect_pt(f, W, H)
        cutters.append(box(f'fieldcut{i}', x0, y0, x1, y1, TOP - FIELD_DEPTH, TOP + 5))
        floors.append(box(f'field{i}', x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5, TOP - FIELD_DEPTH - 1, TOP - FIELD_DEPTH + 0.02, field_mat))
    for side in ('player', 'opponent'):
        x0, y0, x1, y1 = rect_pt(layout['trays'][side]['rect'], W, H)
        cutters.append(box(f'traycut{side}', x0, y0, x1, y1, TOP - TRAY_DEPTH, TOP + 5))
        floors.append(box(f'tray{side}', x0 - 0.5, y0 - 0.5, x1 + 0.5, y1 + 0.5, TOP - TRAY_DEPTH - 1, TOP - TRAY_DEPTH + 0.02, tray_mat))

    if vertical:
        mid = (bx0 + bx1) / 2
        if tray_cut is None:
            halves = [
                half('halfA', 0, 0, mid - GAP / 2, H, W, H, cutters, frame_mat, seam_r),
                half('halfB', mid + GAP / 2, 0, W, H, W, H, cutters, frame_mat, seam_r),
            ]
        else:
            # The trays at the right: the strip is cut off at a width.
            halves = [
                half('halfA', 0, 0, mid - GAP / 2, H, W, H, cutters, frame_mat, seam_r),
                half('halfB', mid + GAP / 2, 0, tray_cut, H, W, H, cutters, frame_mat, seam_r, DRAWER_R, True),
                half('drawer', tray_cut, 0, W, H, W, H, cutters, frame_mat, DRAWER_R),
            ]
        seam = box('seam', mid - 3, 2, mid + 3, H - 2, 0, 2, seam_mat)
    else:
        mid = (by0 + by1) / 2
        if tray_cut is None:
            halves = [
                half('halfA', 0, 0, W, mid - GAP / 2, W, H, cutters, frame_mat, seam_r),
                half('halfB', 0, mid + GAP / 2, W, H, W, H, cutters, frame_mat, seam_r),
            ]
        else:
            halves = [
                half('halfA', 0, 0, W, mid - GAP / 2, W, H, cutters, frame_mat, seam_r),
                half('halfB', 0, mid + GAP / 2, W, tray_cut, W, H, cutters, frame_mat, seam_r, DRAWER_R),
                half('drawer', 0, tray_cut, W, H, W, H, cutters, frame_mat, DRAWER_R),
            ]
        seam = box('seam', 2, mid - 3, W - 2, mid + 3, 0, 2, seam_mat)

    seam_ends = [(mid, 0), (mid, H)] if vertical else [(0, mid), (W, mid)]
    if STYLE['wear']:
        add_wear(frame_mat, wear_mask(W, H, [(0, 0), (W, 0), (0, H), (W, H), *seam_ends]), W, H)
    metal = []
    if STYLE['metal'] == 'carved':
        metal = brass_work(W, H, mid, vertical, brass, brass_dark)
    elif STYLE['metal'] == 'night':
        metal = brass_work(W, H, mid, vertical, brass, brass_dark, corners=False)
        metal += night_brass(W, H, brass, brass_plan(key))
    # Bake the cuts in, then drop the cutters: a render never evaluates an
    # object hidden from it, so a live boolean would cut nothing there.
    dg = bpy.context.evaluated_depsgraph_get()
    for o in halves + metal:
        mesh = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear()
        o.data = mesh
    # A cut inside a half's top leaves one face that wraps around the hole.
    # Blender's own triangles for such a face (ear clipping) may cover the
    # hole again: the near half of the 3D export kept its field closed and
    # hid the checkers. The beauty method keeps every hole open.
    for o in halves:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
        bm.to_mesh(o.data)
        bm.free()
    for c in cutters:
        bpy.data.objects.remove(c)
    for o in halves:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
        o.select_set(False)
    return halves, floors, metal, seam


def light_and_camera(W, H):
    scene = bpy.context.scene
    world = bpy.data.worlds.new('room')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.42, 0.36, 0.3, 1)
    bg.inputs['Strength'].default_value = 0.95
    scene.world = world

    sun = bpy.data.lights.new('lamp', 'SUN')
    sun.energy = 2.6
    sun.angle = math.radians(12)
    sun.color = (1.0, 0.92, 0.8)
    lamp = bpy.data.objects.new('lamp', sun)
    scene.collection.objects.link(lamp)
    # From the top left of the screen (Blender: -x, +y), 42° up.
    to_light = Vector((-0.55, 0.6, 0.75)).normalized()
    lamp.rotation_euler = to_light.to_track_quat('Z', 'Y').to_euler()

    cam_data = bpy.data.cameras.new('top')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(W, H)
    cam = bpy.data.objects.new('top', cam_data)
    cam.location = (W / 2, -H / 2, 200)
    scene.collection.objects.link(cam)
    scene.camera = cam


def render(path, W, H, scale):
    scene = bpy.context.scene
    scene.render.resolution_x = W * scale
    scene.render.resolution_y = H * scale
    scene.render.resolution_percentage = 100
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def lay_wear_under(shade_png, wear_png):
    """The field wear (field_wear.mjs) under the 3D shadows: shadow over wear."""
    import numpy as np

    if wear_png is not None and not os.path.exists(wear_png):
        raise SystemExit(f'{wear_png} is missing: run field_wear.mjs first')
    shade = bpy.data.images.load(shade_png)
    n = shade.size[0] * shade.size[1] * 4
    s = np.empty(n, np.float32)
    w = np.zeros(n, np.float32)  # no wear: a clear layer
    shade.pixels.foreach_get(s)
    wear = None
    if wear_png is not None:
        wear = bpy.data.images.load(wear_png)
        if tuple(shade.size) != tuple(wear.size):
            raise SystemExit(f'{wear_png} is {tuple(wear.size)}, the shade {tuple(shade.size)}')
        wear.pixels.foreach_get(w)
    width, height = shade.size
    # Soften the render's leftover grain in the shadow (the shadows are soft
    # anyway): it costs bytes in WebP. Blur premultiplied, then undo it.
    img = s.reshape(height, width, 4)
    pre = np.concatenate([img[..., :3] * img[..., 3:], img[..., 3:]], axis=-1)
    for axis in (0, 1):
        for _ in range(2):
            pre = sum(np.roll(pre, k, axis=axis) for k in range(-SHADE_BLUR, SHADE_BLUR + 1)) / (2 * SHADE_BLUR + 1)
    alpha = pre[..., 3:]
    img = np.concatenate([pre[..., :3] / np.maximum(alpha, 1e-6), alpha], axis=-1)
    s, w = img.reshape(-1, 4), w.reshape(-1, 4)
    sa, wa = s[:, 3:], w[:, 3:]
    a = sa + wa * (1 - sa)
    rgb = (s[:, :3] * sa + w[:, :3] * wa * (1 - sa)) / np.maximum(a, 1e-6)
    shade.pixels.foreach_set(np.concatenate([rgb, a], axis=1).ravel())
    shade.filepath_raw = shade_png
    shade.file_format = 'PNG'
    shade.save()
    bpy.data.images.remove(shade)
    if wear is not None:
        bpy.data.images.remove(wear)


def lay_over(board_png, layer_png):
    """`layer_png` (straight alpha, the same size) over the opaque board render."""
    import numpy as np

    if not os.path.exists(layer_png):
        raise SystemExit(f'{layer_png} is missing: run node packages/themes/tools/inlay3d.mjs {THEME}')
    board = bpy.data.images.load(board_png)
    layer = bpy.data.images.load(layer_png)
    if tuple(board.size) != tuple(layer.size):
        raise SystemExit(f'{layer_png} is {tuple(layer.size)}, the board {tuple(board.size)}')
    n = board.size[0] * board.size[1] * 4
    b = np.empty(n, np.float32)
    top = np.empty(n, np.float32)
    board.pixels.foreach_get(b)
    layer.pixels.foreach_get(top)
    b, top = b.reshape(-1, 4), top.reshape(-1, 4)
    a = top[:, 3:]
    b[:, :3] = top[:, :3] * a + b[:, :3] * (1 - a)
    board.pixels.foreach_set(b.ravel())
    board.filepath_raw = board_png
    board.file_format = 'PNG'
    board.save()
    bpy.data.images.remove(board)
    bpy.data.images.remove(layer)


def to_webp(png, stem, W, H):
    """@1x, @2x and @3x WebP files from the @3x master."""
    scene = bpy.context.scene
    settings = scene.render.image_settings
    settings.file_format = 'WEBP'
    settings.color_mode = 'RGBA'
    sizes = {}
    for s in SCALES:
        img = bpy.data.images.load(png)
        if s != 3:
            img.scale(W * s, H * s)
        settings.quality = QUALITY[s]
        name = f'{stem}.webp' if s == 1 else f'{stem}@{s}x.webp'
        img.save_render(os.path.join(OUT, name), scene=scene)
        sizes[name] = os.path.getsize(os.path.join(OUT, name))
        bpy.data.images.remove(img)
    settings.file_format = 'PNG'
    return sizes


def main():
    opts = args()
    theme = json.load(open(os.path.join(THEMES, 'walnut-kafeneio', 'theme.json')))
    os.makedirs(OUT, exist_ok=True)
    tmp = RENDER  # the PNG masters; not shipped
    os.makedirs(tmp, exist_ok=True)
    report = {}
    for key, suffix in LAYOUT_FILES.items():
        if opts['only'] and opts['only'] != key:
            continue
        layout = theme['layouts'][key]
        W, H = layout['referenceSize']['width'], layout['referenceSize']['height']
        scene = reset()
        scene.cycles.samples = opts['samples']
        halves, floors, metal, seam = build(layout, W, H, key=key)
        light_and_camera(W, H)

        # Pass 1, the board: the frame casts no shadow (pass 2 draws it).
        for o in halves:
            o.visible_shadow = False
        board_png = os.path.join(tmp, f'board-{suffix}.png')
        render(board_png, W, H, 3)
        if not STYLE['wear']:
            # The theme's inlay (inlay3d.mjs) lies flush in the wood: over the board.
            lay_over(board_png, os.path.join(tmp, f'inlay-{suffix}.png'))

        # Pass 2, the shade: only the shadows on the fields and trays.
        for o in halves:
            o.visible_shadow = True
            o.visible_camera = False
        for o in metal:
            o.visible_camera = False
        seam.hide_render = True
        for f in floors:
            f.is_shadow_catcher = True
        shade_png = os.path.join(tmp, f'shade-{suffix}.png')
        render(shade_png, W, H, 3)
        lay_wear_under(shade_png, os.path.join(tmp, f'wear-{suffix}.png') if STYLE['wear'] else None)

        report.update(to_webp(board_png, f'board-{suffix}', W, H))
        report.update(to_webp(shade_png, f'shade-{suffix}', W, H))
    print(THEME.upper().replace('-', '_'), json.dumps(report))


# Blender runs a -P script as __main__; intro_scene.py imports it for the model.
if __name__ == '__main__':
    main()
