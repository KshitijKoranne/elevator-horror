# Turns Microsoft Rocketbox (MIT) avatars and walk clips into small web files.
# Run: python build.py <rocketbox-folder> <out-folder>   (python with the bpy and pillow packages)
import bpy, sys, os, glob, json
from PIL import Image
SRC, OUT = sys.argv[-2], sys.argv[-1]
TEX = os.path.join(OUT, 'tex'); os.makedirs(TEX, exist_ok=True)
AV = ['Male_Adult_17', 'Male_Adult_15', 'Wood_Male_01', 'Female_Adult_06', 'Female_Adult_11', 'Security_Male_01',
      'Business_Female_01', 'Female_Adult_03', 'Male_Child_01', 'Female_Child_02', 'Male_Adult_03', 'Male_Adult_14',
      'Medical_Male_03', 'Medical_Male_01', 'Construction_Male_08', 'Male_Adult_12', 'Male_Adult_05', 'Female_Adult_09',
      'Medical_Male_04', 'Medical_Female_01', 'Male_Adult_04', 'Male_Adult_09', 'Sports_Female_02',
      'Female_Adult_02', 'Female_Party_02', 'Male_Adult_13', 'Gardener_Male_01', 'Business_Male_03']
man = {'avatars': {}, 'clips': {}}

def tex(path, name, normal=False):
    im = Image.open(path); alpha = im.mode == 'RGBA' and im.getextrema()[3][0] < 250
    im = im.convert('RGBA' if alpha else 'RGB')
    for sz, suf in ((1024, ''), (512, '-s')):
        if normal and suf: continue
        im.resize((sz, sz), Image.LANCZOS).save(os.path.join(TEX, name + suf + '.webp'), quality=80 if not normal else 85, method=6)
    return alpha

def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)

for av in AV:
    clean()
    fbx = glob.glob(f'{SRC}/Assets/Avatars/*/{av}/Export/{av}.fbx')[0]
    tdir = os.path.join(os.path.dirname(fbx), '..', 'Textures')
    bpy.ops.import_scene.fbx(filepath=fbx)
    mats = {}
    for m in bpy.data.materials:
        ims = {os.path.basename(n.image.filepath) for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}
        info = {}
        for f in ims:
            if f.endswith('_specular.tga'): continue
            kind = 'n' if f.endswith('_normal.tga') else 'c'
            a = tex(os.path.join(tdir, f), f[:-4].replace('_color', '').replace('_normal', '') + '_' + kind, kind == 'n')
            info[kind] = f[:-4].replace('_color', '').replace('_normal', '') + '_' + kind
            if a: info['alpha'] = 1
        mats[m.name] = info
        for n in list(m.node_tree.nodes):
            if n.type == 'TEX_IMAGE': m.node_tree.nodes.remove(n)
    for o in list(bpy.data.objects):
        if o.type not in ('MESH', 'ARMATURE'): bpy.data.objects.remove(o)
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    h = max(v.co.z for o in bpy.data.objects if o.type == 'MESH' for v in o.data.vertices) * 1
    mesh = [o for o in bpy.data.objects if o.type == 'MESH'][0]
    h = mesh.dimensions[1] if mesh.dimensions[1] > mesh.dimensions[2] else mesh.dimensions[2]
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, av + '.glb'), export_format='GLB', export_animations=False,
                              export_materials='EXPORT', export_image_format='NONE', export_morph=False)
    man['avatars'][av] = {'mats': mats, 'h': round(h, 3)}
    print('avatar', av, round(h, 3), mats)

for f in sorted(glob.glob(f'{SRC}/Assets/Animations/all_animations_max_motextr_*/*.max.fbx')):
    clean()
    name = os.path.basename(f).replace('.max.fbx', '')
    bpy.ops.import_scene.fbx(filepath=f)
    for o in list(bpy.data.objects):
        if o.type != 'ARMATURE': bpy.data.objects.remove(o)
    arm = bpy.data.objects[0]; arm.name = 'Bip01'
    act = arm.animation_data.action; act.name = name
    a, b = act.frame_range; sc = bpy.context.scene; fps = sc.render.fps
    sc.frame_start, sc.frame_end = int(a), int(b)
    sc.frame_set(int(a)); p0 = arm.location.copy(); sc.frame_set(int(b)); p1 = arm.location.copy()
    d = ((p1.x - p0.x) ** 2 + (p1.y - p0.y) ** 2) ** 0.5; dur = (b - a) / fps
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'clip-' + name + '.glb'), export_format='GLB', export_animations=True,
                              export_animation_mode='ACTIVE_ACTIONS', export_materials='NONE', export_skins=True)
    man['clips'][name] = {'speed': round(d / dur, 3), 'dur': round(dur, 3)}
    print('clip', name, man['clips'][name])

json.dump(man, open(os.path.join(OUT, 'people.json'), 'w'), indent=1)
