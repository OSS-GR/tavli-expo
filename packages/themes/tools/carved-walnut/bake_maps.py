"""
Carved Walnut: material maps for live light (a test, not part of the theme).

It builds the same board as build_board.py and renders it top-down, as
build_board.py does, but keeps data passes instead of a lit picture. The app
can then light the board itself, every frame, from any side.

Maps (PNG, 8 bit, at 3x = 1131 x 1890 for the portrait layout):

- `albedo.png`: the base color only (sRGB), alpha = the board's cover.
- `normal.png`: the surface normal in top-down space (x right, y up the
  screen, z to the camera), each part as n * 0.5 + 0.5.
- `height.png`: the surface height, 0 at the box bottom, 1 at HEIGHT_MAX pt.
- `ao.png`: ambient occlusion (distance AO_DISTANCE pt), 1 = open.
- `material.png`: R roughness, G metallic, B specular level, A cover.
- `surface.png`: packed for the shader: R, G normal x and y, B height.
- `extra.png`: packed for the shader: R ambient occlusion, G metallic,
  B specular level (Blender's, 0.5 = plain).
- `cycles.png`: Cycles' own full render with the frame's shadows, as a
  reference for the live light.

Run (about half a minute with a GPU):

  /Applications/Blender.app/Contents/MacOS/Blender -b -P \
    packages/themes/tools/carved-walnut/bake_maps.py -- [--only portrait-rotated] [--samples 64] \
    [--theme olive-inlay]

It writes into packages/themes/tools/carved-walnut/.render/maps/<layout>/
(another theme: .render/<theme>/maps/<layout>/; ignored by git).
"""

import json
import os
import sys
import time

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_board as bb  # noqa: E402

import OpenImageIO as oiio  # noqa: E402  (Blender ships it)

MAPS = os.path.join(bb.RENDER, 'maps')
SCALE = 3
# The tallest part is a hinge knuckle: TOP + PLATE + KNUCKLE_R = 15.2 pt.
HEIGHT_MAX = 16.0
AO_DISTANCE = 10.0  # pt


def args():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    opts = {'only': 'portrait-rotated', 'samples': 64}
    for i, a in enumerate(argv):
        if a == '--only':
            opts['only'] = argv[i + 1]
        if a == '--samples':
            opts['samples'] = int(argv[i + 1])
    return opts


def source_of(socket):
    """What feeds a node input: the linked socket, or None for a plain value."""
    return socket.links[0].from_socket if socket.is_linked else None


def add_aovs(scene):
    """Each material writes its base color and its surface values to AOVs."""
    layer = scene.view_layers[0]
    for name, kind in (('albedo', 'COLOR'), ('surf', 'COLOR')):
        aov = layer.aovs.add()
        aov.name = name
        aov.type = kind
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        nodes, links = m.node_tree.nodes, m.node_tree.links
        bsdf = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is None:
            continue
        out = nodes.new('ShaderNodeOutputAOV')
        out.aov_name = 'albedo'
        base = bsdf.inputs['Base Color']
        src = source_of(base)
        if src is not None:
            links.new(src, out.inputs['Color'])
        else:
            out.inputs['Color'].default_value = base.default_value
        surf = nodes.new('ShaderNodeOutputAOV')
        surf.aov_name = 'surf'
        combine = nodes.new('ShaderNodeCombineColor')
        values = (
            bsdf.inputs['Roughness'].default_value,
            bsdf.inputs['Metallic'].default_value,
            bsdf.inputs['Specular IOR Level'].default_value,
        )
        for channel, v in zip(('Red', 'Green', 'Blue'), values):
            combine.inputs[channel].default_value = v
        links.new(combine.outputs['Color'], surf.inputs['Color'])


def to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def write_png(path, pixels):
    """Writes a float array (rows top down, 0..1) as an 8 bit PNG."""
    if pixels.ndim == 2:
        pixels = pixels[..., None]
    h, w, c = pixels.shape
    spec = oiio.ImageSpec(w, h, c, oiio.UINT8)
    out = oiio.ImageOutput.create(path)
    out.open(path, spec)
    out.write_image(np.ascontiguousarray(np.clip(pixels, 0, 1), dtype=np.float32))
    out.close()


def channels(exr):
    """The EXR's passes as {name: array (h, w, n)}, rows top down. Blender
    writes each pass as its own part (subimage)."""
    inp = oiio.ImageInput.open(exr)
    out = {}
    i = 0
    while inp.seek_subimage(i, 0):
        spec = inp.spec()
        name = spec.channelnames[0].split('.')[1]
        # Name the part: a bare read_image uses part 0's channel count.
        px = inp.read_image(i, 0, 0, spec.nchannels, oiio.FLOAT)
        out[name] = px.reshape(spec.height, spec.width, spec.nchannels)
        i += 1
    inp.close()
    return out, list(out)


def main():
    opts = args()
    theme = json.load(open(os.path.join(bb.THEMES, 'walnut-kafeneio', 'theme.json')))
    key = opts['only']
    layout = theme['layouts'][key]
    W, H = layout['referenceSize']['width'], layout['referenceSize']['height']
    out_dir = os.path.join(MAPS, bb.LAYOUT_FILES[key])
    os.makedirs(out_dir, exist_ok=True)

    scene = bb.reset()
    scene.cycles.samples = opts['samples']
    scene.cycles.use_denoising = False
    bb.build(layout, W, H, key=key)
    bb.light_and_camera(W, H)
    scene.world.light_settings.distance = AO_DISTANCE
    add_aovs(scene)
    layer = scene.view_layers[0]
    layer.use_pass_normal = True
    layer.use_pass_position = True
    layer.use_pass_ambient_occlusion = True
    # Data passes want one exact value per sample, not a blurred pixel filter.
    scene.cycles.pixel_filter_type = 'BOX'
    scene.cycles.filter_width = 1.0

    settings = scene.render.image_settings
    settings.media_type = 'MULTI_LAYER_IMAGE'
    settings.file_format = 'OPEN_EXR_MULTILAYER'
    settings.color_depth = '32'
    exr = os.path.join(out_dir, 'passes.exr')
    t0 = time.time()
    bb.render(exr, W, H, SCALE)
    print('BAKE render seconds', round(time.time() - t0, 1))

    p, names = channels(exr)
    print('BAKE channels', sorted(p.keys()))
    combined = p['Combined']
    cover = combined[..., 3]
    # A pixel half on the board holds half its values: divide the cover out.
    inv = np.where(cover > 1e-4, 1 / np.maximum(cover, 1e-4), 0)[..., None]
    albedo = p['albedo'][..., :3] * inv
    surf = p['surf'][..., :3] * inv
    normal = p['Normal'][..., :3] * inv
    n_len = np.linalg.norm(normal, axis=-1, keepdims=True)
    normal = np.where(n_len > 1e-4, normal / np.maximum(n_len, 1e-4), [0, 0, 1])
    height = np.clip(p['Position'][..., 2] * inv[..., 0] / HEIGHT_MAX, 0, 1)
    ao = np.clip(p['Ambient Occlusion'][..., 0] * inv[..., 0], 0, 1)
    # Off the board: open floor at height 0, facing up.
    off = cover < 1e-4
    ao[off] = 1
    height[off] = 0

    write_png(os.path.join(out_dir, 'albedo.png'), np.dstack([to_srgb(albedo), cover]))
    write_png(os.path.join(out_dir, 'normal.png'), normal * 0.5 + 0.5)
    write_png(os.path.join(out_dir, 'height.png'), height)
    write_png(os.path.join(out_dir, 'ao.png'), ao)
    write_png(os.path.join(out_dir, 'material.png'), np.dstack([surf, cover]))
    # The packed maps have no alpha: Skia premultiplies an image with alpha,
    # which would scale the data by it.
    packed = np.dstack([normal[..., 0] * 0.5 + 0.5, normal[..., 1] * 0.5 + 0.5, height])
    write_png(os.path.join(out_dir, 'surface.png'), packed)
    write_png(os.path.join(out_dir, 'extra.png'), np.dstack([ao, surf[..., 1], surf[..., 2]]))
    write_png(
        os.path.join(out_dir, 'cycles.png'),
        np.dstack([to_srgb(combined[..., :3] * inv), cover]),
    )
    os.remove(exr)
    print('BAKE wrote', out_dir, 'height range pt', float(height.min() * HEIGHT_MAX), float(height.max() * HEIGHT_MAX))


if __name__ == '__main__':
    main()
