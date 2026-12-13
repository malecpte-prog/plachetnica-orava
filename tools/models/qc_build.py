# Postava hráča: telo Quaternius UBC (CC0, kostra UE) + skutočné oblečenie MakeHuman (CC0) navlečené na telo.
# Spustenie: python qc_build.py -- <mh_player.glb z mh_gen.py> <out.glb>   → potom node mh_pack.mjs out.glb Player_Male.glb
# Postup: póza MH končatín do T-pózy UBC (smer + dĺžka kostí), zapečenie, posun bokov, shrinkwrap von z tela + vyhladenie,
# váhy kostí z tela (Data Transfer), telo pod oblečením sa vymaže (lúč z tela po normále zasiahne oblečenie do 8 cm).
import bpy, bmesh, sys, os, mathutils
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:]
MH, OUT = A[0], A[1]
UBC = os.environ.get('UBC', '/tmp/ubc/Universal Base Characters[Standard]')
bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(f):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f)
    return [o for o in bpy.data.objects if o not in before]
U = imp(UBC + "/Base Characters/Godot - UE/Superhero_Male_FullBody.gltf")
ua = [o for o in U if o.type == 'ARMATURE'][0]
body = [o for o in U if o.name.startswith('SuperHero')][0]
for o in U:
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
# vlasy naviazané na kosti hlavy → na kostru tela
H = imp(UBC + "/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/Hair_SimpleParted.gltf")
for o in H:
    if o.type == 'MESH' and not o.name.startswith('Icosphere'):
        mw = o.matrix_world.copy(); o.parent = ua; o.matrix_world = mw
        for m in o.modifiers:
            if m.type == 'ARMATURE': m.object = ua
for o in H:
    if o.type == 'ARMATURE' or o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
# MakeHuman
M = imp(MH)
ma = [o for o in M if o.type == 'ARMATURE'][0]
clothes = [o for o in M if o.type == 'MESH' and ('casualsuit' in o.name or 'shoes' in o.name)]
for o in M:
    if o.type == 'MESH' and o not in clothes: bpy.data.objects.remove(o)
# 1) póza MH: končatiny do smeru a dĺžky kostí UBC (T-póza)
for b in ma.data.bones: b.inherit_scale = 'NONE'
LIMBS = []
for s in ('l', 'r'):
    LIMBS += [f'clavicle_{s}', f'upperarm_{s}', f'lowerarm_{s}', f'hand_{s}', f'thigh_{s}', f'calf_{s}', f'foot_{s}', f'ball_{s}']
bpy.context.view_layer.objects.active = ma
bpy.ops.object.mode_set(mode='POSE')
uw = ua.matrix_world; mw = ma.matrix_world
for n in LIMBS:
    ub = ua.data.bones[n]; pb = ma.pose.bones[n]
    bpy.context.view_layer.update()
    h = mw @ pb.head; t = mw @ pb.tail
    uh = uw @ ub.head_local; ut = uw @ ub.tail_local
    cur = (t - h); want = (ut - uh)
    q = cur.normalized().rotation_difference(want.normalized())
    # otočenie vo svete okolo hlavy kosti
    Mw = mw @ pb.matrix
    R = mathutils.Matrix.Translation(h) @ q.to_matrix().to_4x4() @ mathutils.Matrix.Translation(-h)
    pb.matrix = mw.inverted() @ R @ Mw
    bpy.context.view_layer.update()
    if n.startswith(('thigh', 'calf', 'upperarm', 'lowerarm')):
        pb.scale.y *= want.length / cur.length
bpy.context.view_layer.update()
bpy.ops.object.mode_set(mode='OBJECT')
for n in ('thigh_l', 'calf_l', 'foot_l', 'hand_l'):
    print(n, 'MH', [round(x, 3) for x in (mw @ ma.pose.bones[n].head)], 'UBC', [round(x, 3) for x in (uw @ ua.data.bones[n].head_local)])
# 2) zapiecť pózu do oblečenia
for o in clothes:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        if m.type == 'ARMATURE': bpy.ops.object.modifier_apply(modifier=m.name)
    mwo = o.matrix_world.copy(); o.parent = None; o.matrix_world = mwo
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# posun celého oblečenia: stred bokov MH → UBC
sh = sum(((uw @ ua.data.bones[n].head_local) - (mw @ ma.pose.bones[n].head) for n in ('thigh_l', 'thigh_r')), mathutils.Vector()) / 2
print('posun', [round(x, 3) for x in sh])
for o in clothes:
    o.data.transform(mathutils.Matrix.Translation(sh))
bpy.data.objects.remove(ma)
# 3) oblečenie von z tela (nič nepreniká) + jemné vyhladenie
bpy.context.view_layer.objects.active = body
for m in list(body.modifiers): m.show_viewport = False   # telo v kľudovej póze
for o in clothes:
    bpy.context.view_layer.objects.active = o
    sw = o.modifiers.new('sw', 'SHRINKWRAP'); sw.target = body; sw.wrap_mode = 'OUTSIDE_SURFACE'
    sw.wrap_method = 'NEAREST_SURFACEPOINT'; sw.offset = 0.007 if 'shoes' not in o.name else 0.004
    bpy.ops.object.modifier_apply(modifier='sw')
    cs = o.modifiers.new('cs', 'CORRECTIVE_SMOOTH'); cs.factor = 0.5; cs.iterations = 4
    bpy.ops.object.modifier_apply(modifier='cs')
# 4) váhy kostí z tela (najbližšia plocha)
for o in clothes:
    o.vertex_groups.clear()
    bpy.context.view_layer.objects.active = o
    dt = o.modifiers.new('dt', 'DATA_TRANSFER'); dt.object = body; dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.datalayout_transfer(modifier='dt')
    bpy.ops.object.modifier_apply(modifier='dt')
    o.parent = ua
    am = o.modifiers.new('arm', 'ARMATURE'); am.object = ua
    print(o.name, 'skupín', len(o.vertex_groups))
# 5) telo pod oblečením preč (inak preniká pri pohybe)
deps = bpy.context.evaluated_depsgraph_get()
cl_bvh = []
for o in clothes:
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    cl_bvh.append(BVHTree.FromBMesh(bm)); bm.free()
bm = bmesh.new(); bm.from_mesh(body.data); bm.transform(body.matrix_world); bm.verts.ensure_lookup_table()
hid = set()
for v in bm.verts:
    for T in cl_bvh:
        hit = T.ray_cast(v.co + v.normal * 0.001, v.normal, 0.08)
        if hit[0] is not None:
            hid.add(v.index); break
bm.free()
bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
kill = [f for f in bm.faces if all(v.index in hid for v in f.verts)]
# ponechať okraj: plochy, ktorých susedia nie sú všetci skrytí, ostanú
bmesh.ops.delete(bm, geom=kill, context='FACES')
print('telo plôch preč', len(kill))
bm.to_mesh(body.data); bm.free()
for m in body.modifiers: m.show_viewport = True
# farba tela: svetlá pleť
img = bpy.data.images.load(UBC + "/Base Characters/Textures/T_Superhero_Male_Ligh.png")
for s in body.material_slots:
    for nd in s.material.node_tree.nodes:
        if nd.type == 'TEX_IMAGE' and nd.image and 'Dark' in nd.image.name: nd.image = img
# export
bpy.ops.object.select_all(action='DESELECT')
ua.select_set(True)
for o in ua.children: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_yup=True,
                          export_image_format='WEBP', export_skins=True, export_morph=False)
print('ok', OUT, [o.name for o in ua.children])
