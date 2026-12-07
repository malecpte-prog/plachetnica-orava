"""
Prevod modelov lodí (Sketchfab, CC-BY) do hry: Blender (pip install bpy), spúšťa sa
  python boats.py -- <config.json> <model-id> <vstup.glb|.gltf> <výstupný priečinok>
Kroky: ostrovy siete (súvislé časti) sa podľa pravidiel z configu rozdelia na trup / pohyblivé časti
(ráhno, kormidlo, plachty Santa Maríe) / zahodené (plachty, ktoré kreslí hra). Model sa natočí provou
do −z hry, zmenší, hladina = y 0. Pohyblivé časti majú počiatok v bode otáčania. Body oplachtenia
(stožiar, ráhno, kosatka...) sa zapíšu do <id>.json v súradniciach hry (x pravobok, y hore, −z prova).
"""
import re
import bpy, bmesh, sys, json, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
CFG = json.load(open(a[0]))[a[1]]
SRC, OUT, ID = a[2], a[3], a[1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
if SRC.endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=SRC)
else: bpy.ops.import_scene.gltf(filepath=SRC)

cx, cy, wl = CFG['center']; k = CFG['scale']; bx = CFG.get('beam', 1.0)
ROT = {'+y': lambda x, y: (x, y), '-y': lambda x, y: (-x, -y), '+x': lambda x, y: (-y, x), '-x': lambda x, y: (y, -x)}[CFG['bow']]
ST = CFG.get('stretch')  # [od výšky z, faktor] – predĺženie stožiara (len ostrovy s pravidlom stretch)

def xf(p, stretch=False):
    x, y, z = p
    if stretch and ST and z > ST[0]: z = ST[0] + (z - ST[0]) * ST[1]
    X, Y = ROT(x - cx, y - cy)
    return Vector((X * k * bx, Y * k, (z - wl) * k))

def game(p, stretch=False):
    v = xf(p, stretch); return [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]

rules = CFG['rules']
parts = {}  # názov -> list (bmesh) kúskov
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
# zjednodušenie ťažkých zdrojových objektov (laná, ráhna) ešte pred delením
for o in meshes:
    r = CFG.get('predecimate', {}).get(o.name)
    if r:
        bpy.context.view_layer.objects.active = o
        md = o.modifiers.new('d', 'DECIMATE'); md.ratio = r; md.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='d')
for o in meshes:
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    seen = set(); label = {}
    for v in bm.verts:
        if v.index in seen: continue
        st = [v]; seen.add(v.index); vs = []
        while st:
            q = st.pop(); vs.append(q)
            for e in q.link_edges:
                w = e.other_vert(q)
                if w.index not in seen: seen.add(w.index); st.append(w)
        cs = [q.co for q in vs]
        x0, y0, z0 = [min(c[i] for c in cs) for i in range(3)]; x1, y1, z1 = [max(c[i] for c in cs) for i in range(3)]
        dx, dy, dz, n = x1 - x0, y1 - y0, z1 - z0, len(vs); name = o.name
        lab, strt = 'hull', False
        for r in rules:
            if 'obj' in r and not re.search(re.escape(r['obj']) + r'(?!\d)', name): continue
            if eval(r.get('when', 'True')):
                lab = r['part']; strt = r.get('stretch', False); break
        for q in vs: label[q.index] = (lab, strt)
    for lab in set(l for l, _ in label.values()):
        if lab == 'drop': continue
        b2 = bm.copy(); b2.verts.ensure_lookup_table()
        kill = [v for v in b2.verts if label[v.index][0] != lab]
        for v in b2.verts:
            if label[v.index][0] == lab:
                v.co = xf(v.co, label[v.index][1])
        bmesh.ops.delete(b2, geom=kill, context='VERTS')
        parts.setdefault(lab, []).append((b2, o.data.materials))
    bm.free()

for o in meshes: bpy.data.objects.remove(o)
piv = {n: xf(p) for n, p in CFG.get('pivots', {}).items()}
dec = CFG.get('decimate', {})
outobjs = []
for lab, lst in parts.items():
    objs = []
    for i, (b2, mats) in enumerate(lst):
        me = bpy.data.meshes.new(f'{lab}_{i}')
        b2.to_mesh(me); b2.free()
        for m in mats: me.materials.append(m)
        ob = bpy.data.objects.new(f'{lab}_{i}', me); bpy.context.scene.collection.objects.link(ob); objs.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs: ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = lab; ob.data.name = lab
    p = piv.get(lab)
    if p is not None:
        ob.data.transform(__import__('mathutils').Matrix.Translation(-p))
    r = dec.get(lab, dec.get('*', 1.0))
    t0 = sum(len(f.vertices) - 2 for f in ob.data.polygons)
    if r < 1:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = r
        bpy.ops.object.modifier_apply(modifier='d')
    t1 = sum(len(f.vertices) - 2 for f in ob.data.polygons)
    print('PART', lab, t0, '->', t1)
    outobjs.append(ob)

# len prvé UV (hra druhé nepoužíva, fotogrametrické modely ho mávajú navyše)
for ob in outobjs:
    while len(ob.data.uv_layers) > 1: ob.data.uv_layers.remove(ob.data.uv_layers[-1])
# textúry: najviac TEX px
TEX = CFG.get('tex', 1024)
for im in bpy.data.images:
    if im.size[0] > TEX or im.size[1] > TEX:
        s = TEX / max(im.size[0], im.size[1]); im.scale(max(1, int(im.size[0] * s)), max(1, int(im.size[1] * s)))
for m in bpy.data.materials:
    if not m.node_tree: continue
    # bez normálových a ďalších máp – hra berie farbu (+ drsnosť/kov ako čísla)
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE' and not any(l.to_socket.name in ('Base Color', 'Color') for l in n.outputs[0].links) and not any(l.to_socket.name == 'Alpha' for l in n.outputs[1].links):
            m.node_tree.nodes.remove(n)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, ID + '.glb'), export_format='GLB', export_yup=True, export_apply=True,
                          export_image_format='WEBP', export_image_quality=85, export_animations=False, export_cameras=False, export_lights=False)
info = {n: game(p[:3], len(p) > 3) for n, p in CFG.get('points', {}).items()}
info.update({'pivot_' + n: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)] for n, v in piv.items()})
for n, v in CFG.get('values', {}).items(): info[n] = round(v * k, 4)
json.dump(info, open(os.path.join(OUT, ID + '.json'), 'w'), indent=1)
print('INFO', json.dumps(info))
