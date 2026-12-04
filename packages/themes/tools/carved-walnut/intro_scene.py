"""
A game-start intro (prototype): the Carved Walnut box drops onto a kafeneio
table, seen from the chair, the lid swings open, and the view rises to the
top-down board of the game screen.

It reuses the board model of build_board.py: the same halves, fields, trays
and brass. The upper half (fields 0..seam) is the lid: it turns about the
seam on the board's top, from closed (on the lower half) to flat. The tray
strip is cut off the lower half: the closed box is two halves of about the
same length, and the trays slide in from the chair and join the board's
bottom edge once the lid is open.

Run (a few minutes with a GPU):

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/intro_scene.py -- [--samples 24] [--frames 0-110] [--still 60]

It writes PNG frames into .render/intro/ (not shipped).

With `--room <folder>` it writes the two pictures the app's live intro
(`apps/mobile/src/features/board3d/intro3d.ts`) draws instead: `intro-room.jpg`,
the room seen from the chair with the box, our table and the props left out
(the app draws those), and `intro-marble.jpg`, the table's marble from above.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_board as bb  # noqa: E402

FPS = 30
SIZE = (540, 960)  # a phone, portrait
OUT = os.path.join(HERE, '.render', 'intro')

# Timeline, in frames.
DROP = 4  # the box comes in (after a beat of the empty table)
LAND = 16  # the box hits the table
OPEN_FROM, OPEN_TO = 33, 65  # the lid swings open
RISE_FROM, RISE_TO = 42, 92  # the view rises over the lid as it opens, to above the board
SLIDE_FROM, SLIDE_TO = 60, 78  # the trays slide in and join the board
SLIDE = 380  # pt toward the chair the trays start from (below the frame)
LAST = 113


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    opts = {'samples': 48, 'frames': (0, LAST), 'still': None, 'room': None}
    for i, a in enumerate(argv):
        if a == '--room':
            opts['room'] = argv[i + 1]
        if a == '--samples':
            opts['samples'] = int(argv[i + 1])
        elif a == '--frames':
            lo, hi = argv[i + 1].split('-')
            opts['frames'] = (int(lo), int(hi))
        elif a == '--still':
            opts['still'] = int(argv[i + 1])
    return opts


def ease(t):
    """Smooth in and out, 0..1."""
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def parent_keep(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def empty(name, location):
    e = bpy.data.objects.new(name, None)
    e.location = location
    bpy.context.scene.collection.objects.link(e)
    return e


def material(name, color, rough=0.5, metallic=0.0, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


def marble():
    """White kafeneio marble with soft grey veins (procedural)."""
    m = bpy.data.materials.new('marble')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1 / 260, 1 / 260, 1 / 260)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.9
    noise.inputs['Detail'].default_value = 12
    noise.inputs['Distortion'].default_value = 1.8
    links.new(mapping.outputs['Vector'], noise.inputs['Vector'])
    wave = nodes.new('ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = 0.45
    wave.inputs['Distortion'].default_value = 22
    wave.inputs['Detail'].default_value = 10
    wave.inputs['Detail Scale'].default_value = 3
    # The veins wander: the wave reads the noise-warped position.
    warp = nodes.new('ShaderNodeVectorMath')
    warp.operation = 'ADD'
    links.new(mapping.outputs['Vector'], warp.inputs[0])
    links.new(noise.outputs['Color'], warp.inputs[1])
    links.new(warp.outputs['Vector'], wave.inputs['Vector'])
    mix = nodes.new('ShaderNodeMath')
    mix.operation = 'MULTIPLY'
    links.new(wave.outputs['Fac'], mix.inputs[0])
    links.new(noise.outputs['Fac'], mix.inputs[1])
    ramp = nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.0, (0.55, 0.55, 0.56, 1)
    els[1].position, els[1].color = 0.06, (0.84, 0.83, 0.8, 1)
    e = els.new(0.6)
    e.color = (0.9, 0.89, 0.86, 1)
    links.new(mix.outputs['Value'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.28  # a polished top, worn by cups
    bsdf.inputs['Coat Weight'].default_value = 0.25
    bsdf.inputs['Coat Roughness'].default_value = 0.12
    return m


def bevelled(obj, width, segments=3):
    mod = obj.modifiers.new('soft', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.use_clamp_overlap = False
    return obj


def group(name, parts, x, y, turn):
    """Parents `parts` (built around the origin) to an empty at (x, y), turned."""
    holder = empty(name, (0, 0, 0))
    bpy.context.view_layer.update()
    for o in parts:
        parent_keep(o, holder)
    holder.location = (x, y, 0)
    holder.rotation_euler = (0, 0, turn)
    return holder


def straw_seat():
    """Woven rush: bands of straw, light and dark (procedural)."""
    m = bpy.data.materials.new('straw')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    coord = nodes.new('ShaderNodeTexCoord')
    wave = nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'RINGS'
    wave.rings_direction = 'Z'
    wave.inputs['Scale'].default_value = 0.0  # set below in object units
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1 / 9, 1 / 9, 1 / 9)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    links.new(mapping.outputs['Vector'], wave.inputs['Vector'])
    wave.inputs['Scale'].default_value = 1.0
    wave.inputs['Distortion'].default_value = 1.5
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.32, 0.22, 0.1, 1)
    ramp.color_ramp.elements[1].color = (0.68, 0.53, 0.3, 1)
    links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    b = nodes['Principled BSDF']
    links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.8
    return m


def chair(x, y, turn, wood, straw):
    """A kafeneio chair (the owner's photos): dark wood, a ladder back of three
    slats, a woven rush seat and stretchers low between the legs. Built at the
    origin with its back toward Blender -y (the sitter looks toward +y); a
    turn of t puts the back toward (sin t, -cos t)."""
    parts = []
    s = 250  # half the seat (about 40 cm)
    seat_z = FLOOR + 570
    for dx in (-s + 20, s - 20):
        for dy in (-s + 20, s - 20):
            back = dy > 0
            top = FLOOR + (1180 if back else 570)
            parts.append(bevelled(bb.box('leg', dx - 19, -dy - 19, dx + 19, -dy + 19, FLOOR, top, wood), 5))
    # The seat: a wood frame with the rush inside.
    for dy in (-s, s - 30):
        parts.append(bevelled(bb.box('seat-rail', -s, -dy - 30, s, -dy, seat_z - 40, seat_z, wood), 4))
    for dx in (-s, s - 30):
        parts.append(bevelled(bb.box('seat-rail', dx, -s, dx + 30, s, seat_z - 40, seat_z, wood), 4))
    parts.append(bevelled(bb.box('rush', -s + 25, -s + 25, s - 25, s - 25, seat_z - 32, seat_z + 6, straw), 10))
    # Three slats in the back.
    for z in (FLOOR + 820, FLOOR + 960, FLOOR + 1100):
        parts.append(bevelled(bb.box('slat', -s + 20, -(s - 20) - 10, s - 20, -(s - 20) + 10, z - 55, z, wood), 5))
    # Stretchers, low.
    for z in (FLOOR + 160, FLOOR + 260):
        parts.append(bb.box('stretcher', -s + 20, -(-s + 20) - 8, s - 20, -(-s + 20) + 8, z - 16, z, wood))
        for dx in (-s + 20, s - 20):
            parts.append(bb.box('stretcher', dx - 8, -s + 20, dx + 8, s - 20, z + 40, z + 56, wood))
    return group('chair', parts, x, y, turn)


FLOOR = -950  # the floor, under the table top (about 75 cm)
TABLE = 1000  # the square table (about 80 cm)


def kafeneio_table(x, y, turn, wood, top_mat):
    """The owner's photos: a white marble top set in a dark wood frame, an
    apron under it and four square legs. Built at the origin, then placed."""
    t, rim = TABLE / 2, 46
    parts = [
        bevelled(bb.box('marble', -t + rim, -t + rim, t - rim, t - rim, -30, -0.05, top_mat), 2),
        bevelled(bb.box('rim', -t, -t, t, -t + rim, -34, 0.5, wood), 6),
        bevelled(bb.box('rim', -t, t - rim, t, t, -34, 0.5, wood), 6),
        bevelled(bb.box('rim', -t, -t + rim, -t + rim, t - rim, -34, 0.5, wood), 6),
        bevelled(bb.box('rim', t - rim, -t + rim, t, t - rim, -34, 0.5, wood), 6),
    ]
    a = t - 40
    parts.append(bb.box('apron', -a, -a, a, -a + 20, -130, -34, wood))
    parts.append(bb.box('apron', -a, a - 20, a, a, -130, -34, wood))
    parts.append(bb.box('apron', -a, -a, -a + 20, a, -130, -34, wood))
    parts.append(bb.box('apron', a - 20, -a, a, a, -130, -34, wood))
    for dx in (-a + 30, a - 30):
        for dy in (-a + 30, a - 30):
            parts.append(bevelled(bb.box('leg', dx - 30, dy - 30, dx + 30, dy + 30, FLOOR, -34, wood), 4))
    return group('table', parts, x, y, turn)


def table(W, H):
    """The kafeneio, after the owner's photos: our square marble table with
    its chairs, a stone floor, a wall with dark wood panelling under warm
    ochre plaster, a row of old photos and a clock, a window, a bar with
    bottles, string lights and more tables. The camera's blur keeps it soft."""
    cx, cy = W / 2, -H / 2 + 90  # Blender y: the table's middle, a little past the board's
    wood = bb.wood('dark-wood', 'frame-worn-walnut.jpg', 300, 90, tint=(0.36, 0.25, 0.17), rough=0.45, coat=0.25, spec=0.3)
    kafeneio_table(cx, cy, 0, wood, marble())
    # Stone floor, big pale tiles.
    floor_mat = bpy.data.materials.new('stone')
    floor_mat.use_nodes = True
    nodes, links = floor_mat.node_tree.nodes, floor_mat.node_tree.links
    checker = nodes.new('ShaderNodeTexChecker')
    checker.inputs['Scale'].default_value = 1 / 400
    checker.inputs['Color1'].default_value = (0.5, 0.46, 0.41, 1)
    checker.inputs['Color2'].default_value = (0.42, 0.39, 0.35, 1)
    coord = nodes.new('ShaderNodeTexCoord')
    links.new(coord.outputs['Object'], checker.inputs['Vector'])
    links.new(checker.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55
    bb.box('floor', cx - 6000, -(cy + 6000), cx + 6000, -(cy - 6000), FLOOR - 20, FLOOR, floor_mat)
    # The back wall: panelling up to about 90 cm, ochre plaster above.
    wall_y = cy + 3000
    ochre = material('plaster', (0.82, 0.58, 0.28), rough=0.9)
    bb.box('wall', cx - 6000, -(wall_y + 40), cx + 6000, -wall_y, FLOOR, 2600, ochre)
    panel = bb.wood('panel', 'field-walnut.jpg', 500, 0, tint=(0.62, 0.45, 0.3), rough=0.5, coat=0.2, spec=0.3)
    bb.box('wainscot', cx - 6000, -(wall_y - 1), cx + 6000, -(wall_y - 24), FLOOR, FLOOR + 1150, panel)
    for k in range(-14, 15):  # board joints
        bb.box('joint', cx + k * 220 - 3, -(wall_y - 24), cx + k * 220 + 3, -(wall_y - 27), FLOOR, FLOOR + 1150, material('joint', (0.03, 0.02, 0.01), rough=0.8))
    bb.box('dado', cx - 6000, -(wall_y - 1), cx + 6000, -(wall_y - 40), FLOOR + 1150, FLOOR + 1190, wood)
    # A window of daylight in a wood frame.
    sky = material('window', (0.0, 0.0, 0.0), emission=(0.85, 0.9, 1.0), strength=5.0)
    wx, wz = cx - 500, 760
    bb.box('glass', wx - 360, -(wall_y - 1), wx + 360, -(wall_y - 2), wz - 420, wz + 420, sky)
    for dx in (-360, 0, 360):
        bb.box('mullion', wx + dx - 22, -(wall_y - 1), wx + dx + 22, -(wall_y - 10), wz - 440, wz + 440, wood)
    for dz in (-420, 0, 420):
        bb.box('transom', wx - 382, -(wall_y - 1), wx + 382, -(wall_y - 10), wz + dz - 22, wz + dz + 22, wood)
    # A row of small old photos and a clock.
    frame_wood = material('frame-wood', (0.08, 0.05, 0.03), rough=0.5)
    photo = material('photo', (0.5, 0.44, 0.34), rough=0.7)
    for k, px in enumerate(range(int(cx + 200), int(cx + 2400), 330)):
        pz = 560 + (k % 2) * 20
        bb.box('photo-frame', px - 110, -(wall_y - 1), px + 110, -(wall_y - 12), pz - 80, pz + 80, frame_wood)
        bb.box('photo', px - 90, -(wall_y - 12), px + 90, -(wall_y - 14), pz - 60, pz + 60, photo)
    face = material('clock-face', (0.9, 0.87, 0.8), rough=0.4)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=120, depth=20, location=(cx - 1300, wall_y - 12, 620), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(face)
    bpy.ops.mesh.primitive_torus_add(major_radius=120, minor_radius=12, location=(cx - 1300, wall_y - 22, 620), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(frame_wood)
    # String lights along the top of the wall: warm points that blur to bokeh.
    glow = material('bulb', (1.0, 0.8, 0.55), emission=(1.0, 0.7, 0.38), strength=60.0)
    for k in range(40):
        lx = cx - 2600 + k * 140
        lz = 940 - 60 * math.sin(math.pi * (k % 10) / 10)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=9, location=(lx, wall_y - 60, lz))
        bpy.context.active_object.data.materials.append(glow)
    # Wall lamps that light their patch of wall.
    for lx, lz in ((cx + 1000, 980), (cx - 1900, 980)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=50, location=(lx, wall_y - 110, lz))
        bpy.context.active_object.data.materials.append(material('lamp-glow', (1.0, 0.8, 0.55), emission=(1.0, 0.72, 0.42), strength=35.0))
        point = bpy.data.lights.new('sconce', 'POINT')
        point.energy = 1.1e6
        point.color = (1.0, 0.72, 0.45)
        point.shadow_soft_size = 60
        lamp = bpy.data.objects.new('sconce', point)
        lamp.location = (lx, wall_y - 220, lz)
        bpy.context.scene.collection.objects.link(lamp)
    # A warm wash on the back wall from the ceiling, as a room lit by lamps.
    wash = bpy.data.lights.new('wall-wash', 'AREA')
    wash.energy = 6.0e6
    wash.size = 3000
    wash.color = (1.0, 0.78, 0.55)
    wobj = bpy.data.objects.new('wall-wash', wash)
    wobj.location = (cx, wall_y - 1400, 1900)
    bpy.context.scene.collection.objects.link(wobj)
    wobj.rotation_euler = (Vector((cx, wall_y, 300)) - wobj.location).to_track_quat('-Z', 'Y').to_euler()
    # The bar, to the right at the back: a counter with a marble top, and
    # bottles on two shelves.
    bar_x0, bar_x1 = cx + 700, cx + 2600
    bb.box('counter', bar_x0, -(wall_y - 200), bar_x1, -(wall_y - 760), FLOOR, 120, wood)
    bb.box('counter-top', bar_x0 - 20, -(wall_y - 190), bar_x1 + 20, -(wall_y - 780), 120, 150, marble())
    bottle_cols = [(0.08, 0.3, 0.1), (0.45, 0.2, 0.04), (0.6, 0.55, 0.4), (0.1, 0.18, 0.1), (0.5, 0.1, 0.06)]
    for row, z in enumerate((320, 560)):
        bb.box('shelf', bar_x0, -(wall_y - 1), bar_x1, -(wall_y - 120), z - 16, z, wood)
        for k in range(16):
            bx = bar_x0 + 60 + k * 115 + (row * 40)
            col = bottle_cols[(k + row * 2) % len(bottle_cols)]
            m = bpy.data.materials.new('bottle')
            m.use_nodes = True
            bsdf = m.node_tree.nodes['Principled BSDF']
            bsdf.inputs['Base Color'].default_value = (*col, 1)
            bsdf.inputs['Roughness'].default_value = 0.08
            bsdf.inputs['Coat Weight'].default_value = 1.0
            solid('bottle', 24, 30, 200, (bx, wall_y - 60, z + 100), m, 4.0)
            solid('neck', 16, 11, 70, (bx, wall_y - 60, z + 235), m, 2.0)
    # Chairs and more tables.
    straw = straw_seat()
    chair(cx + 20, cy + 700, math.pi, wood, straw)  # the other player's, facing you
    for tx, ty, turn in ((cx + 1300, cy + 1700, 0.15), (cx - 1500, cy + 1400, -0.2)):
        kafeneio_table(tx, ty, turn, wood, marble())
        chair(tx, ty + 640, turn + math.pi, wood, straw)
        chair(tx - 640, ty, turn - math.pi / 2, wood, straw)
        chair(tx + 640, ty, turn + math.pi / 2, wood, straw)


def add_points(field_mat, W, H):
    """The game's points (intro-points.png, from introEnd.shot.tsx) on the field
    wood, so the board opens with its design."""
    path = os.path.join(HERE, '.render', 'intro-points.png')
    if not os.path.exists(path):
        raise SystemExit(f'{path} is missing: run the introEnd screenshot first')
    nodes, links = field_mat.node_tree.nodes, field_mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    wood_color = bsdf.inputs['Base Color'].links[0].from_socket
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    # Object space is board pt with y up: to 0..1 over the board.
    mapping.inputs['Scale'].default_value = (1 / W, 1 / H, 1)
    mapping.inputs['Location'].default_value = (0, 1, 0)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(path)
    tex.extension = 'CLIP'
    links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(tex.outputs['Alpha'], mix.inputs['Factor'])
    links.new(wood_color, mix.inputs['A'])
    links.new(tex.outputs['Color'], mix.inputs['B'])
    links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])


def porcelain():
    m = bpy.data.materials.new('porcelain')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.86, 0.84, 0.8, 1)
    b.inputs['Roughness'].default_value = 0.18
    b.inputs['Coat Weight'].default_value = 0.4
    return m


def solid(name, verts, radius, depth, location, material, bevel=1.0, ends='NGON'):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=location, end_fill_type=ends)
    obj = bpy.context.active_object
    obj.name = name
    mod = obj.modifiers.new('soft', 'BEVEL')
    mod.width = bevel
    mod.segments = 3
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj


def props(W, H):
    """A Greek coffee on its saucer, a plate of loukoumi and a komboloi, on
    the far side of the table (about 12.6 pt a cm), for scale and life."""
    white = porcelain()
    coffee = bpy.data.materials.new('coffee')
    coffee.use_nodes = True
    cb = coffee.node_tree.nodes['Principled BSDF']
    cb.inputs['Base Color'].default_value = (0.32, 0.2, 0.1, 1)  # the kaimaki foam
    cb.inputs['Roughness'].default_value = 0.45
    # Pt y down, Blender y up: the far side of the table is +y.
    cx, cy = W + 10, 170
    solid('saucer', 64, 70, 6, (cx, cy, 3), white, 2.5)
    cup = solid('cup', 64, 32, 62, (cx, cy, 37), white, 2.0)
    # Hollow the cup with a cut, then the coffee a little under the rim.
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=29, depth=60, location=(cx, cy, 70))
    hole = bpy.context.active_object
    cut = cup.modifiers.new('hollow', 'BOOLEAN')
    cut.operation = 'DIFFERENCE'
    cut.object = hole
    cup.modifiers.move(cup.modifiers.find('hollow'), 0)
    hole.hide_render = True
    hole.hide_viewport = True
    solid('coffee', 64, 29.2, 2, (cx, cy, 60), coffee, 0.2)
    bpy.ops.mesh.primitive_torus_add(major_radius=13, minor_radius=3.2, location=(cx + 40, cy, 42), rotation=(math.radians(90), 0, 0))
    handle = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    handle.data.materials.append(white)
    # A small plate of loukoumi, to the left (a glass of water read as metal:
    # it mirrors the bright window).
    gx, gy = 20, 200
    solid('plate', 64, 62, 5, (gx, gy, 2.5), white, 2.0)
    sugar = material('loukoumi', (0.92, 0.84, 0.82), rough=0.95)
    for k, (dx, dy, turn) in enumerate(((-16, -10, 0.2), (14, -12, -0.3), (-2, 14, 0.5), (22, 18, 0.1))):
        cube = bb.box(f'loukoumi{k}', -12, -12, 12, 12, 5, 27, sugar)
        bevelled(cube, 3)
        cube.location = (gx + dx, gy + dy, 0)
        cube.rotation_euler = (0, 0, turn)
    # A komboloi: amber beads in a loop, lying by the coffee, and its tassel.
    amber = bpy.data.materials.new('amber')
    amber.use_nodes = True
    ab = amber.node_tree.nodes['Principled BSDF']
    ab.inputs['Base Color'].default_value = (0.75, 0.32, 0.04, 1)
    ab.inputs['Transmission Weight'].default_value = 0.6
    ab.inputs['Roughness'].default_value = 0.15
    ab.inputs['Subsurface Weight'].default_value = 0.3
    kx, ky = W - 120, 110
    n = 21
    for i in range(n):
        a = 2 * math.pi * i / n
        # A drop shape: rounder at one end.
        r = 46 + 14 * math.cos(a)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=7.5, location=(kx + r * math.cos(a), ky + 0.7 * r * math.sin(a), 7.5))
        bpy.ops.object.shade_smooth()
        bpy.context.active_object.data.materials.append(amber)
    tassel = material('tassel', (0.35, 0.05, 0.04), rough=0.9)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=10, radius2=3, depth=34, location=(kx - 50, ky, 6), rotation=(0, math.radians(90), 0))
    bpy.context.active_object.data.materials.append(tassel)


def lights(W, H):
    scene = bpy.context.scene
    world = bpy.data.worlds.new('room')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    # A warm, dim room: shadows stay brown, never black.
    bg.inputs['Color'].default_value = (0.55, 0.4, 0.27, 1)
    bg.inputs['Strength'].default_value = 0.15
    scene.world = world
    target = Vector((W / 2, -H / 2, 0))

    def area(name, energy, size, color, location, spread=180, at=None):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy = energy
        data.spread = math.radians(spread)
        data.shape = 'DISK'
        data.size = size
        data.color = color
        obj = bpy.data.objects.new(name, data)
        obj.location = location
        scene.collection.objects.link(obj)
        obj.rotation_euler = ((at or target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
        return obj

    # The hanging lamp over the table, a little to the top left as in the
    # game's light: large and soft, so no hard edge on the table.
    # Its spread makes a pool of light that falls off toward the frame's edges.
    area('lamp', 8.0e6, 420, (1.0, 0.84, 0.62), (W / 2 - 260, -H / 2 + 300, 1000), spread=100, at=target + Vector((0, 220, 0)))
    # Window light from the far side: catches the box's edges and the brass.
    area('window', 3.0e6, 900, (0.85, 0.9, 1.0), (W / 2 - 250, -H / 2 + 2800, 520))
    # Fill from the player's side, so the near frame is not dark.
    area('fill', 1.4e6, 800, (1.0, 0.9, 0.8), (W / 2, -H - 900, 600))


def split(obj, y_pt):
    """Cuts `obj` across at layout y `y_pt`: it keeps the part above (toward
    the seam) and returns a new object with the part below, both closed."""
    import bmesh

    below = obj.copy()
    below.data = obj.data.copy()
    below.name = obj.name + '-trays'
    bpy.context.scene.collection.objects.link(below)
    # Blender y is -pt y: the plane's + side is the part above.
    for o, keep_above in ((obj, True), (below, False)):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(
            bm, geom=geom, plane_co=(0, -y_pt, 0), plane_no=(0, 1, 0),
            clear_inner=keep_above, clear_outer=not keep_above,
        )
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
    return below


def look(cam, eye, at):
    """Point the camera at `at`, with the far side of the table up in the image."""
    z = (Vector(eye) - Vector(at)).normalized()
    x = Vector((0, 1, 0)).cross(z).normalized()
    y = z.cross(x)
    cam.matrix_world = Matrix(
        (
            (x.x, y.x, z.x, eye[0]),
            (x.y, y.y, z.y, eye[1]),
            (x.z, y.z, z.z, eye[2]),
            (0, 0, 0, 1),
        )
    )


def tree(obj):
    """`obj` and everything parented under it."""
    out = {obj}
    for c in obj.children:
        out |= tree(c)
    return out


ROOM_ZOOM = 1.4  # the room picture shows this much more than the seat's view, for the lean and wide phones
ROOM_SIZE = (1000, 1250)
MARBLE_SIZE = 1024


def room_pictures(scene, cam, cam_data, W, H, ours, out):
    """The app's live intro draws the box, the table and the props; this
    renders what it does not: the room from the chair, and the marble."""
    os.makedirs(out, exist_ok=True)
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 82
    # The room, from the chair, at frame 0 (no lean): the app's seat camera.
    for o in ours:
        o.hide_render = True
    seat_eye = Vector((W / 2 + 20, -H - 460, 600))
    seat_at = Vector((W / 2, -H / 2 + 380, 0))
    look(cam, seat_eye, seat_at)
    cam_data.lens = 32 / ROOM_ZOOM
    cam_data.dof.focus_distance = (seat_eye - Vector((W / 2, -H / 2, bb.TOP))).length
    scene.render.resolution_x, scene.render.resolution_y = ROOM_SIZE
    scene.render.filepath = os.path.join(out, 'intro-room.jpg')
    bpy.ops.render.render(write_still=True)
    # The marble from above, as its plain color (no light), for the app's table top.
    for o in bpy.data.objects:
        o.hide_render = not (o.type == 'MESH' and o.name.startswith('marble') and o.parent and o.parent.name == 'table')
    mat = bpy.data.materials['marble']
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    ramp = next(n for n in nodes if n.type == 'VALTORGB')
    emit = nodes.new('ShaderNodeEmission')
    links.new(ramp.outputs['Color'], emit.inputs['Color'])
    links.new(emit.outputs['Emission'], nodes['Material Output'].inputs['Surface'])
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    for o in bpy.data.objects:
        if o.type == 'LIGHT':
            o.hide_render = True
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.use_motion_blur = False
    top = next(o for o in bpy.data.objects if o.name.startswith('marble') and o.parent and o.parent.name == 'table')
    centre = top.matrix_world.translation
    cam_data.type = 'ORTHO'
    cam_data.dof.use_dof = False
    cam_data.ortho_scale = bb_size(top)
    cam.matrix_world = Matrix.Translation(Vector((centre.x, centre.y, 2000))) @ Matrix.Identity(4)
    cam.rotation_euler = (0, 0, 0)
    cam.location = (centre.x, centre.y, 2000)
    cam_data.sensor_fit = 'AUTO'
    scene.render.resolution_x = scene.render.resolution_y = MARBLE_SIZE
    scene.render.filepath = os.path.join(out, 'intro-marble.jpg')
    bpy.ops.render.render(write_still=True)
    print('ROOM', out)


def bb_size(obj):
    xs = [(obj.matrix_world @ Vector(c)).x for c in obj.bound_box]
    return max(xs) - min(xs)


def main():
    opts = args()
    theme = json.load(open(os.path.join(bb.THEMES, 'walnut-kafeneio', 'theme.json')))
    layout = theme['layouts']['portrait-rotated']
    W, H = layout['referenceSize']['width'], layout['referenceSize']['height']
    scene = bb.reset()
    scene.render.film_transparent = False
    scene.cycles.samples = opts['samples']
    scene.render.fps = FPS
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'

    halves, floors, metal, seam = bb.build(layout, W, H)
    field = bpy.data.materials['field']
    add_points(field, W, H)
    # Less polish than the flat board art: a soft lamp over a glossy field
    # shows as a white blot.
    field.node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value = 0.1
    field.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55
    bx = layout['bar']['rect']
    mid = (bx['y'] + bx['h'] / 2) * H

    # Cut the tray strip off, in the middle of the rail between the field and
    # the trays. Its parts (the tray floors, the near corner caps and clasp)
    # go with it.
    f1 = layout['fields'][1]
    tr = layout['trays']['player']['rect']
    cut = ((f1['y'] + f1['h']) * H + tr['y'] * H) / 2
    low = next(o for o in halves if -min((o.matrix_world @ Vector(c)).y for c in o.bound_box) > mid + 50)
    strip = split(low, cut)
    trays = [strip]
    for o in floors + metal:
        ys = [-(o.matrix_world @ Vector(c)).y for c in o.bound_box]
        if (min(ys) + max(ys)) / 2 > cut:
            trays.append(o)
    floors = [o for o in floors if o not in trays]
    metal = [o for o in metal if o not in trays]

    # Sort the parts into the lid and the base. The lid is the far half: it
    # opens away from you, as a player opens a box (a lid that opens toward
    # the chair stands in front of the camera and hides the board). The bar is
    # not in the middle, so the closed lid leaves the trays showing: open.
    lid, base = [], [seam]
    for o in halves + floors + metal:
        ys = [-(o.matrix_world @ Vector(c)).y for c in o.bound_box]
        (lid if (min(ys) + max(ys)) / 2 < mid - 2 else base).append(o)

    root = empty('box', (W / 2, -H / 2, 0))
    hinge = empty('hinge', (0, -mid, bb.TOP))
    drawer = empty('trays', (W / 2, -cut, 0))
    # A new object has no world matrix until the scene updates.
    bpy.context.view_layer.update()
    for o in base + [hinge, drawer]:
        parent_keep(o, root)
    for o in trays:
        parent_keep(o, drawer)
    bpy.context.view_layer.update()
    for o in lid:
        parent_keep(o, hinge)

    box = set(bpy.data.objects)
    table(W, H)
    room = set(bpy.data.objects)
    props(W, H)
    ours = box | (set(bpy.data.objects) - room) | tree(bpy.data.objects['table'])
    lights(W, H)
    cam_data = bpy.data.cameras.new('chair')
    cam_data.lens = 40
    # The scene is in pt: the default far clip (1000) cut the table off in a hard line.
    cam_data.clip_start = 1
    cam_data.clip_end = 20000
    cam_data.sensor_fit = 'VERTICAL'
    cam_data.sensor_height = 36
    # A little depth of field while seated, like a photo of the table.
    cam_data.dof.use_dof = True
    # The scene is in pt (about 0.8 mm), so f/2.8 is 2.8 x 0.0008 here.
    cam_data.dof.aperture_fstop = 0.0011
    cam = bpy.data.objects.new('chair', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    if opts['room']:
        room_pictures(scene, cam, cam_data, W, H, ours, opts['room'])
        return

    centre = Vector((W / 2, -H / 2, 0))
    # Seated at the near (tray) end: about 50 cm up and back, at 12.6 pt a cm.
    # Looking ahead more than down, so the room shows past the table.
    seat_eye = Vector((W / 2 + 20, -H - 460, 600))
    seat_at = Vector((W / 2, -H / 2 + 380, 0))
    # Above: the board fills the width of the phone, as on the game screen.
    half_w = (W / 2) * SIZE[0] / (SIZE[0] - 20)
    # The end is framed on the board's top, not the table (TOP above it).

    def pose(f):
        # The drop: in from above the frame, set down from the far side, a small
        # bounce, then a rock that dies out.
        if f <= LAND:
            t = max(0.0, (f - DROP) / (LAND - DROP))
            # Not too high: from the chair, a box high up is close to the eye
            # and fills the frame.
            z = 210 * (1 - t * t)
            back = 60 * (1 - t) ** 1.5  # toward the far side, clear of the coffee
            tilt = math.radians(9) * (1 - t)
            if f < DROP:
                z = 2000  # out of sight: the empty table first
        else:
            u = (f - LAND) / FPS
            back = 0
            z = 7 * abs(math.sin(u * 14)) * math.exp(-u * 9)
            tilt = math.radians(1.6) * math.sin(u * 22) * math.exp(-u * 7)
        root.location = (W / 2, -H / 2 + back, z)
        root.rotation_euler = (-tilt, tilt * 0.4, math.radians(-5) * max(0, 1 - (f - DROP) / (LAND - DROP)))
        # The lid: closed (turned 180° about the seam) to flat, a small settle.
        t = (f - OPEN_FROM) / (OPEN_TO - OPEN_FROM)
        # Slow off the table, faster over the top, a small bounce when it lands.
        open_ = ease(t) ** 1.4 + (0.03 * math.sin(math.pi * (t - 1) / 0.25) if 1 < t < 1.25 else 0)
        hinge.rotation_euler = (math.pi * (1 - open_), 0, 0) if open_ <= 1 else (0, 0, 0)
        if open_ > 1:  # the back swing would go under the table: bounce instead
            hinge.rotation_euler = (math.pi * (open_ - 1), 0, 0)
        # The trays: in from the chair, a quick stop as they join the board.
        u = (f - SLIDE_FROM) / (SLIDE_TO - SLIDE_FROM)
        u = min(max(u, 0.0), 1.0)
        drawer.location = (W / 2, -cut - SLIDE * (1 - u) ** 3, 0)
        # The camera: a slow lean in while seated, then up over the board.
        r = ease((f - RISE_FROM) / (RISE_TO - RISE_FROM))
        lean = ease(f / RISE_FROM) * 0.08
        # A longer lens as the view rises: from above it is almost flat, so
        # the deep fields line up with the game board's checkers.
        # The path is planned for a 40 mm lens; the camera then backs away
        # along its line of sight by k while the lens grows by k (a dolly
        # zoom), so the board's top keeps its framing.
        top_z = half_w / (18 / 40 * SIZE[0] / SIZE[1])
        top_eye = Vector((W / 2, -H / 2, top_z + bb.TOP))
        at = seat_at.lerp(centre + Vector((0, 0, bb.TOP * r)), r)
        eye = seat_eye.lerp(centre + Vector((0, 0, 300)), lean).lerp(top_eye, r)
        k = 1 + 1.9 * r * r
        eye = at + (eye - at) * k
        # Wider while seated (32 mm), so the box and the room both fit.
        cam_data.lens = (32 + 8 * r) * k
        look(cam, eye, at)
        # Focus on the box, not the point the camera looks at.
        cam_data.dof.focus_distance = (eye - (centre + Vector((0, 0, bb.TOP)))).length
        # Sharp from above: the last frames match the flat game board.
        cam_data.dof.aperture_fstop = 0.0011 + 2 * r * r

    # Key every frame: Cycles blurs motion only between keys.
    for f in range(0, LAST + 1):
        # On the frame first, or the keys made so far overwrite the pose.
        scene.frame_set(f)
        pose(f)
        bpy.context.view_layer.update()
        for obj, paths in ((root, ('location', 'rotation_euler')), (hinge, ('rotation_euler',)), (drawer, ('location',)), (cam, ('location', 'rotation_euler'))):
            for path in paths:
                obj.keyframe_insert(path, frame=f)
        cam_data.dof.keyframe_insert('focus_distance', frame=f)
        cam_data.keyframe_insert('lens', frame=f)
        cam_data.dof.keyframe_insert('aperture_fstop', frame=f)
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5

    frames = [opts['still']] if opts['still'] is not None else range(opts['frames'][0], opts['frames'][1] + 1)
    os.makedirs(OUT, exist_ok=True)
    for f in frames:
        scene.frame_set(f)
        scene.render.filepath = os.path.join(OUT, f'f{f:04d}.png')
        bpy.ops.render.render(write_still=True)
    print('INTRO', len(frames), 'frames')


main()
