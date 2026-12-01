"""
Carved Walnut: 3D checkers (prototype). A turned tavli checker (a disc about
a quarter as thick as it is wide, a rounded edge, two rings cut in the top
and a dished middle) in bone and in ebony, lit by the board's own sun
(build_board.py `light_and_camera`), seen straight down, with its shadow on a
shadow catcher. A checker is round and the light does not move, so one image
per side draws every checker.

Run:

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/build_checkers.py -- [--samples 128]

It writes `.render/checkers/checker-{light,dark}.png` (not shipped): TILE px
square, the checker's radius is TILE / EXTENT / 2 * 2 px (EXTENT radii across).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_board as bb  # noqa: E402

TILE = 320
EXTENT = 3.2  # radii across the image: room for the shadow
THICK = 0.38  # height, in radii (a real checker: about 7 mm on 37 mm)
# The checker's shadow, as a share of a full shadow. Under the board's 42°
# sun a full one reads as part of the checker: it looks bigger and seems to
# run into the next one.
SHADOW = 0.5
SUN_ANGLE = 28  # degrees: softer shadow edges than the board's 12°
OUT = os.path.join(HERE, '.render', 'checkers')


def profile():
    """The half section, (radius, height) from the middle of the top round to
    the middle of the bottom, in radii."""
    t = THICK
    # A dish in the middle, a raised lip around it that catches the light,
    # then the outer ring cut in.
    pts = []
    for k in range(9):
        r = 0.5 * k / 8
        pts.append((r, t - 0.11 + 0.11 * (r / 0.5) ** 2))  # a round hollow
    pts += [(0.515, t + 0.012), (0.545, t + 0.018), (0.575, t + 0.012), (0.6, t)]  # the lip
    for g in (0.68, 0.86):  # V-cut rings
        pts += [(g - 0.022, t), (g, t - 0.05), (g + 0.022, t)]
    pts.append((0.9, t))
    # The rounded edge: a quarter round at the top, a straight side, a
    # smaller round at the bottom.
    for k in range(1, 9):
        a = math.pi / 2 * k / 8
        pts.append((0.9 + 0.1 * math.sin(a), t - 0.1 + 0.1 * math.cos(a)))
    for k in range(1, 5):
        a = math.pi / 2 * k / 4
        pts.append((0.96 + 0.04 * math.cos(a), 0.04 - 0.04 * math.sin(a)))
    pts.append((0.0, 0.0))
    return pts


def checker(material):
    mesh = bpy.data.meshes.new('checker')
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile()]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=128, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('checker', mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    obj.data.materials.append(material)
    return obj


def bone():
    m = bpy.data.materials.new('bone')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes['Principled BSDF']
    # The board's light checker (#ECE2CB), with a faint ivory mottle.
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 6
    noise.inputs['Detail'].default_value = 6
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*bb.srgb('#E2D5B6'), 1)
    ramp.color_ramp.elements[1].color = (*bb.srgb('#F2EAD6'), 1)
    links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.32
    b.inputs['Subsurface Weight'].default_value = 0.15
    b.inputs['Coat Weight'].default_value = 0.35
    return m


def ebony():
    m = bpy.data.materials.new('ebony')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes['Principled BSDF']
    # The board's dark checker (#1E1A17), with a little grain.
    wave = nodes.new('ShaderNodeTexWave')
    wave.inputs['Scale'].default_value = 9
    wave.inputs['Distortion'].default_value = 12
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*bb.srgb('#181413'), 1)
    ramp.color_ramp.elements[1].color = (*bb.srgb('#241E1B'), 1)
    links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.34
    # Little sheen: a glossy coat mirrors the bright room over the flat top
    # and turns the ebony grey; the curves still catch the sun.
    b.inputs['Specular IOR Level'].default_value = 0.3
    b.inputs['Coat Weight'].default_value = 0.25
    b.inputs['Coat Roughness'].default_value = 0.2
    return m


def soften(full, alone, out):
    import numpy as np

    a = bpy.data.images.load(full)
    b = bpy.data.images.load(alone)
    n = a.size[0] * a.size[1] * 4
    fa, fb = np.empty(n, np.float32), np.empty(n, np.float32)
    a.pixels.foreach_get(fa)
    b.pixels.foreach_get(fb)
    fa, fb = fa.reshape(-1, 4), fb.reshape(-1, 4)
    # The shadow: the full pass's darkening where the checker is not.
    shadow_a = np.clip(fa[:, 3:] - fb[:, 3:], 0, 1) * SHADOW
    ca = fb[:, 3:]
    alpha = ca + shadow_a * (1 - ca)
    rgb = (fb[:, :3] * ca) / np.maximum(alpha, 1e-6)  # the shadow is black
    a.pixels.foreach_set(np.concatenate([rgb, alpha], axis=1).ravel())
    a.filepath_raw = out
    a.file_format = 'PNG'
    a.save()


def main():
    samples = 128
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if '--samples' in argv:
        samples = int(argv[argv.index('--samples') + 1])
    os.makedirs(OUT, exist_ok=True)
    for side, make in (('light', bone), ('dark', ebony)):
        scene = bb.reset()
        scene.cycles.samples = samples
        bb.light_and_camera(1, 1)  # the board's sun and room
        cam = scene.camera
        cam.data.ortho_scale = EXTENT
        cam.location = (0, 0, 10)
        checker(make())
        bpy.data.lights['lamp'].angle = math.radians(SUN_ANGLE)
        bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
        catcher = bpy.context.active_object
        catcher.is_shadow_catcher = True
        scene.render.resolution_x = scene.render.resolution_y = TILE
        scene.render.resolution_percentage = 100
        # Two passes: with the shadow, and the checker alone; then the shadow
        # is laid under the checker at SHADOW strength.
        full = os.path.join(OUT, f'.full-{side}.png')
        alone = os.path.join(OUT, f'.alone-{side}.png')
        scene.render.filepath = full
        bpy.ops.render.render(write_still=True)
        catcher.hide_render = True
        scene.render.filepath = alone
        bpy.ops.render.render(write_still=True)
        soften(full, alone, os.path.join(OUT, f'checker-{side}.png'))
        os.remove(full)
        os.remove(alone)
    print('CHECKERS', OUT)


main()
