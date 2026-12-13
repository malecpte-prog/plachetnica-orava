# Postava hráča z MakeHuman (MPFB 2, CC0) bez okna Blendera: pip install bpy, zdroj MPFB 2 v /tmp/mpfb2,
# knižnica MakeHuman (system assets) v /tmp/mpfbhome/data. Telo, koža, vlasy, oblečenie, rig game_engine (mená kostí UE);
# rifle sa skrátia pod kolenom na kraťasy. Spustenie: python mh_gen.py -- vystup.glb  → potom node mh_pack.mjs
import sys, os, bpy, addon_utils
bpy.utils.extension_path_user = lambda *a, **k: '/tmp/mpfbhome'
sys.path.insert(0, '/tmp/mpfb2/src')
addon_utils.enable('mpfb', default_set=True)
from mpfb.services.humanservice import HumanService
from mpfb.services.assetservice import AssetService
from mpfb.services.targetservice import TargetService
from mpfb.services.exportservice import ExportService
from mpfb.services.objectservice import ObjectService
CUT = 0.07
out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/t/mh_player.glb'
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
macro = TargetService.get_default_macro_info_dict()
macro.update({'gender': 1.0, 'age': 0.55, 'muscle': 0.6, 'weight': 0.5, 'height': 0.55, 'proportions': 0.6,
              'race': {'caucasian': 0.9, 'asian': 0.05, 'african': 0.05}})
bm = HumanService.create_human(macro_detail_dict=macro)
skin = AssetService.find_asset_absolute_path('middleage_caucasian_male.mhmat', asset_subdir='skins')
HumanService.set_character_skin(skin, bm, skin_type='GAMEENGINE')
HumanService.add_builtin_rig(bm, 'game_engine')
for sub, f, t in [('eyes', 'low-poly.mhclo', 'Eyes'), ('eyebrows', 'eyebrow001.mhclo', 'Eyebrows'), ('eyelashes', 'eyelashes01.mhclo', 'Eyelashes'),
                  ('hair', 'short02.mhclo', 'Hair'), ('clothes', 'male_casualsuit06.mhclo', 'Clothes'), ('clothes', 'shoes06.mhclo', 'Clothes')]:
    p = AssetService.find_asset_absolute_path(f, asset_subdir=sub)
    print('asset', f, p)
    HumanService.add_mhclo_asset(p, bm, asset_type=t, material_type='GAMEENGINE')
# kraťasy: rifle odstrihnúť nad kolenom; telo pod nimi (maska) od tej výšky dolu znova viditeľné
import bmesh
rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
knee = max((rig.matrix_world @ rig.data.bones[n].head_local).z for n in ('calf_l', 'calf_r'))
cut = knee + CUT
jeans = [o for o in bpy.data.objects if o.type == 'MESH' and 'casualsuit' in o.name][0]
body = [o for o in bpy.data.objects if o.type == 'MESH' and o.name == 'Human'][0]
mw = jeans.matrix_world
bm2 = bmesh.new(); bm2.from_mesh(jeans.data)
uvl = bm2.loops.layers.uv.active
# nohavice = plochy s UV v oblasti nohavíc (dolná polovica textúry) a pod pásom; odstrániť tie pod čiarou strihu
kill = [f for f in bm2.faces if max((mw @ v.co).z for v in f.verts) < cut and min((mw @ v.co).z for v in f.verts) < cut - 0.002]
print('strih', round(knee, 3), round(cut, 3), 'plôch preč', len(kill), 'z', len(bm2.faces))
bmesh.ops.delete(bm2, geom=kill, context='FACES')
bm2.to_mesh(jeans.data); bm2.free()
g = body.vertex_groups.get('Delete.male_casualsuit06')
bw = body.matrix_world
ids = [v.index for v in body.data.vertices if (bw @ v.co).z < cut - 0.03]
g.remove(ids)
for o in bpy.data.objects:
    if o.type == 'MESH': print('mods', o.name, [(m.type, m.name) for m in o.modifiers], o.parent and o.parent.name, tuple(round(v,3) for v in o.location))
for o in bpy.data.objects:
    if o.type == 'MESH': print('mesh', o.name, len(o.data.vertices), len(o.data.polygons), [m.name for m in o.data.materials])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=False, export_yup=True,
                          export_image_format='WEBP', export_skins=True, export_morph=False, export_apply=True)
print('ok', out, os.path.getsize(out))
