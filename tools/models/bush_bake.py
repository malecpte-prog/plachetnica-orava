# bush_bake.py -- <blend> <object> <out.png> [res]   (potom bush_pack.py)
# Ker na breh (shore.ts): len listy koruny stromu (bez kmeňa a konárov), pohľad zboku, rovnomerné svetlo oblohy
# (farba listov × zatienenie vnútra), priehľadné pozadie. Výsledok: štvorcová snímka, spodok = zem.
import bpy, sys, math, bmesh
a = sys.argv[sys.argv.index('--')+1:]
blend, obj, out = a[0], a[1], a[2]
RX = int(a[3]) if len(a) > 3 else 512
bpy.ops.wm.open_mainfile(filepath=blend)
sc = bpy.context.scene
o = bpy.data.objects[obj]
for x in list(bpy.data.objects):
    if x != o: bpy.data.objects.remove(x)
if o.name not in sc.collection.objects:
    for c in list(o.users_collection): c.objects.unlink(o)
    sc.collection.objects.link(o)
me = o.data
leaf = {i for i, m in enumerate(me.materials) if m and 'leaves' in m.name}
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in leaf], context='FACES')
bm.to_mesh(me); bm.free()
vs = [o.matrix_world @ v.co for v in me.vertices]
x0, x1 = min(v.x for v in vs), max(v.x for v in vs)
z0, z1 = min(v.z for v in vs), max(v.z for v in vs)
W = max(x1 - x0, z1 - z0) * 1.02
cd = bpy.data.cameras.new('c'); cd.type = 'ORTHO'; cd.ortho_scale = W
cam = bpy.data.objects.new('c', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = ((x0 + x1) / 2, -60, z0 + W / 2 - 0.01 * W); cam.rotation_euler = (math.pi / 2, 0, 0)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1.0
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 64; sc.cycles.max_bounces = 3
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = True
sc.render.resolution_x = RX; sc.render.resolution_y = RX
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
# tri pohľady (otočenie 0°, 60°, 120°) – zložené cez seba dajú hustý ker (skladá bush_pack.py)
for i in range(3):
    o.rotation_euler = (o.rotation_euler.x, o.rotation_euler.y, i * math.pi / 3)
    sc.render.filepath = out.replace('.png', '_%d.png' % i)
    bpy.ops.render.render(write_still=True)
print('INFO bush', obj, 'W', W)
