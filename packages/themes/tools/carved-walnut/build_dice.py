"""
Carved Walnut: the die sprites for the 3D dice (dice-throw-spike.md).

A die body with no pips is the same from 48 sides (the cube's turns and
mirrors), and a light straight down the view looks the same at any turn
about that view. So the body only needs one sprite per view direction in
one 48th of the sphere (x >= y >= z >= 0, in die space). The app turns or
mirrors the nearest sprite in 2D and draws the pips on top
(`SpriteDie.tsx`).

World axes are the app's: x right, y down, z into the board, the viewer
at -z. Blender's are x right, y up, z up, so a world matrix R is
F R F in Blender, with F = diag(1, -1, -1).

Run (a minute or two with a GPU):

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/build_dice.py -- [--samples 64]

It writes apps/mobile/assets/dice/carved-walnut.webp (the atlas) and
apps/mobile/src/features/dice-throw/carvedWalnutDice.json (where each sprite
is and the turn it was rendered at).
"""

import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
ATLAS = os.path.join(ROOT, 'apps', 'mobile', 'assets', 'dice', 'carved-walnut.webp')
INDEX = os.path.join(ROOT, 'apps', 'mobile', 'src', 'features', 'dice-throw', 'carvedWalnutDice.json')
TMP = os.path.join(HERE, '.render', 'dice')

TILE = 144  # px per sprite
EXTENT = 1.6  # die sizes across one sprite
STEP = 4.0  # degrees between view directions
FACE = '#F1E8D3'  # dice.face of walnut-kafeneio
BEVEL = 0.13  # die sizes
UP = Vector((0, 0, -1))
F = Matrix(((1, 0, 0), (0, -1, 0), (0, 0, -1)))


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    opts = {'samples': 64}
    for i, a in enumerate(argv):
        if a == '--samples':
            opts['samples'] = int(argv[i + 1])
    return opts


def directions():
    """View directions in die space, about STEP apart, with x >= y >= z >= 0."""
    out = []
    t = 0.0
    while t <= 55.0:
        theta = math.radians(t)
        # A ring at `theta` from the x axis; phi from y (0) to the y = z line (45°).
        count = max(1, math.ceil(math.sin(theta) * 45 / STEP) + 1)
        for k in range(count):
            phi = math.radians(45 * k / (count - 1)) if count > 1 else 0.0
            d = Vector((math.cos(theta), math.sin(theta) * math.cos(phi), math.sin(theta) * math.sin(phi)))
            if d.x + 1e-9 >= d.y >= d.z - 1e-9:
                out.append(d)
        t += STEP
    # The corner view, which the rings may miss.
    out.append(Vector((1, 1, 1)).normalized())
    return out


def srgb_to_linear(hex_color):
    c = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def reset(samples):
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
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.resolution_x = TILE
    scene.render.resolution_y = TILE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    return scene


def build():
    scene = bpy.context.scene
    mesh = bpy.data.meshes.new('die')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bm.to_mesh(mesh)
    bm.free()
    die = bpy.data.objects.new('die', mesh)
    scene.collection.objects.link(die)
    bev = die.modifiers.new('round', 'BEVEL')
    bev.width = BEVEL
    bev.segments = 8
    bev.profile = 0.5
    mesh.shade_smooth()
    die.rotation_mode = 'QUATERNION'

    m = bpy.data.materials.new('bone')
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*srgb_to_linear(FACE), 1)
    bsdf.inputs['Roughness'].default_value = 0.38
    bsdf.inputs['Subsurface Weight'].default_value = 0.08
    bsdf.inputs['Subsurface Radius'].default_value = (0.05, 0.04, 0.03)
    bsdf.inputs['Coat Weight'].default_value = 0.3
    bsdf.inputs['Coat Roughness'].default_value = 0.2
    mesh.materials.append(m)

    world = bpy.data.worlds.new('room')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (1.0, 0.96, 0.9, 1)
    bg.inputs['Strength'].default_value = 0.35
    scene.world = world

    # One round lamp straight above: the same light at any turn about the view.
    lamp_data = bpy.data.lights.new('lamp', 'AREA')
    lamp_data.shape = 'DISK'
    lamp_data.size = 3.0
    lamp_data.energy = 60
    lamp_data.color = (1.0, 0.95, 0.88)
    lamp = bpy.data.objects.new('lamp', lamp_data)
    lamp.location = (0, 0, 3)
    scene.collection.objects.link(lamp)

    cam_data = bpy.data.cameras.new('top')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = EXTENT
    cam = bpy.data.objects.new('top', cam_data)
    cam.location = (0, 0, 5)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return die


def main():
    opts = args()
    reset(opts['samples'])
    die = build()
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(os.path.dirname(ATLAS), exist_ok=True)
    dirs = directions()
    sprites = []
    for i, d in enumerate(dirs):
        # The turn R0 that brings view direction d (die space) up to the viewer.
        r0 = d.rotation_difference(UP).to_matrix()
        die.rotation_quaternion = (F @ r0 @ F).to_quaternion()
        path = os.path.join(TMP, f'die-{i:03d}.png')
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        sprites.append({'d': [round(c, 6) for c in d], 'r': [round(r0[a][b], 6) for a in range(3) for b in range(3)]})

    columns = math.ceil(math.sqrt(len(dirs)))
    rows = math.ceil(len(dirs) / columns)
    atlas = np.zeros((rows * TILE, columns * TILE, 4), dtype=np.float32)
    for i in range(len(dirs)):
        img = bpy.data.images.load(os.path.join(TMP, f'die-{i:03d}.png'))
        px = np.array(img.pixels[:], dtype=np.float32).reshape(TILE, TILE, 4)
        bpy.data.images.remove(img)
        r, c = divmod(i, columns)
        # Blender's pixel rows go up; the atlas rows go down.
        top = (rows - 1 - r) * TILE
        atlas[top : top + TILE, c * TILE : (c + 1) * TILE] = px
    out = bpy.data.images.new('atlas', columns * TILE, rows * TILE, alpha=True)
    out.pixels = atlas.ravel()
    # The tiles hold sRGB bytes already: save them as they are.
    out.file_format = 'WEBP'
    out.filepath_raw = ATLAS
    out.save(quality=88)
    with open(INDEX, 'w') as f:
        json.dump({'tile': TILE, 'extent': EXTENT, 'columns': columns, 'sprites': sprites}, f)
        f.write('\n')
    print('DICE', len(dirs), 'sprites', os.path.getsize(ATLAS), 'bytes')


main()
