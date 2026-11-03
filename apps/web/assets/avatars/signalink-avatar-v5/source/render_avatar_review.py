"""Render the same GLB from three fixed studio views for facial review.

Usage: blender -b --python render_avatar_review.py -- model.glb output_directory
This captures the actual mesh, materials and rest rig; it is not image generation.
"""
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def main():
    source, output = map(Path, sys.argv[sys.argv.index('--') + 1:][:2])
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=str(source.resolve()))
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    # Distribution builds may omit OpenImageDenoise; this works with the
    # session's existing Blender installation without additional binaries.
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 720
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get('Background')
    background.inputs['Color'].default_value = (.70, .78, .77, 1)
    background.inputs['Strength'].default_value = .5
    for position, energy, size in [((-3, -4, 4), 420, 3), ((3, -2, 2.5), 180, 3), ((0, 2, 3), 250, 2)]:
        bpy.ops.object.light_add(type='AREA', location=position)
        light = bpy.context.object
        light.data.energy = energy
        light.data.size = size
        light.rotation_euler = (Vector((0, 0, 1.8)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    target = Vector((0, -.015, 1.84))
    for name, position in [('front', (0, -2, 1.84)), ('three-quarter', (1.35, -2, 1.84)), ('profile', (2, 0, 1.84))]:
        bpy.ops.object.camera_add(location=position)
        camera = bpy.context.object
        camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = .69
        scene.camera = camera
        scene.render.filepath = str((output / f'{name}.png').resolve())
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(camera, do_unlink=True)


if __name__ == '__main__':
    main()
