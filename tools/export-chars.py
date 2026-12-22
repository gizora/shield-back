# Quaternius「Ultimate Animated Character Pack」（CC0）の FBX を、ゲームで使う GLB に変える
# 使い方（Blender を画面なしで動かす）:
#   blender -b --python tools/export-chars.py -- <FBX のフォルダー> <書き出し先フォルダー>
# - 使う動きだけ残す（立つ・歩く・倒れる・殴る・喜ぶ・当たる）
# - 大きさと向きは GLB の書き出しで整える（ゲーム側で背の高さを合わせる）
import bpy, sys, os

argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
os.makedirs(out, exist_ok=True)
CHARS = {'knight': 'Knight_Male.fbx', 'soldier': 'Soldier_Male.fbx'}
KEEP = ('Idle', 'Walk', 'Defeat', 'Punch', 'Victory', 'RecieveHit')

for key, fbx in CHARS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(src, fbx))
    for a in list(bpy.data.actions):
        short = a.name.split('|')[-1]
        if short not in KEEP:
            bpy.data.actions.remove(a)
        else:
            a.name = short
            a.use_fake_user = True
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    if arm.animation_data:
        arm.animation_data.action = None
    path = os.path.join(out, key + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                              export_yup=True, export_apply=False, export_texcoords=False, export_normals=True,
                              export_skins=True, export_morph=False, export_def_bones=False, export_force_sampling=True, export_optimize_animation_size=True, export_frame_step=2)
    print('EXPORTED', key, os.path.getsize(path))
