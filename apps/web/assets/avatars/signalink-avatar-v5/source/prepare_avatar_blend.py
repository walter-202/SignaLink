"""Import the runtime GLB into an editable Blender scene with rig, morphs and studio views.
Usage: blender -b --python prepare_avatar_blend.py -- model.glb model.blend
"""
import sys
import bmesh
import math
from pathlib import Path
import bpy
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
src,dest=map(lambda p:Path(p).resolve(),args[:2])
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(src))
scene=bpy.context.scene
scene['source_glb']=src.name
scene['scope']='Editable articulated avatar; no runtime cloth/hair dynamics; LSB clips require linguistic review'
for obj in scene.objects:
    if obj.type=='ARMATURE':obj.show_in_front=True
    if obj.type=='MESH' and obj.name in ('HeadFaceSculpted','Neck_SkinnedMesh'):
        # glTF stores triangles, but neighbouring triangle pairs can be
        # reconstructed as editable quads in Blender without changing vertex
        # order, skin weights, or facial shape keys. This exposes the face
        # annuli and the neck's horizontal cross-section loops for inspection.
        bm=bmesh.new();bm.from_mesh(obj.data)
        result=bmesh.ops.join_triangles(
            bm,faces=list(bm.faces),cmp_seam=True,cmp_sharp=True,
            angle_face_threshold=math.radians(12),
            angle_shape_threshold=math.radians(12),
        )
        joined=len(result.get('faces',[]))
        bm.to_mesh(obj.data);bm.free();obj.data.update()
        obj['topology_note']='Triangle pairs reconstructed as quads for editable facial/neck edge-flow review; runtime GLB remains triangulated.'
        obj['reconstructed_quad_count']=joined
# Runtime uses standard glTF skinning; retain that same deformation in the source.
for name,position in [('Frontal',(0,-3,1.55)),('Portrait',(0,-1.3,1.86)),('ThreeQuarter',(1,-1.6,1.86)),('Profile',(1.7,0,1.86))]:
    bpy.ops.object.camera_add(location=position)
    cam=bpy.context.object;cam.name='Camera_'+name
    target=Vector((0,0,1.55 if name=='Frontal' else 1.86))
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=65
    if name=='Frontal':scene.camera=cam
for name,position,power,size in [('Key',(-3,-4,4),500,4),('Fill',(3,-2,2.5),220,3),('Rim',(0,2,3.5),350,3)]:
    bpy.ops.object.light_add(type='AREA',location=position);light=bpy.context.object;light.name='Studio_'+name;light.data.energy=power;light.data.shape='DISK';light.data.size=size
    light.rotation_euler=(Vector((0,0,1.5))-light.location).to_track_quat('-Z','Y').to_euler()
scene.render.engine='CYCLES';scene.cycles.samples=32
scene.render.resolution_x=1200;scene.render.resolution_y=1200
bpy.ops.wm.save_as_mainfile(filepath=str(dest),compress=True)
print('Editable scene saved:',dest)
