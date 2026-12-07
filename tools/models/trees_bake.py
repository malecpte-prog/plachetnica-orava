# bake.py -- <blend> <object> <outdir> [frames] [res] [samples] [thin]
# thin < 1: kmeň pod korunou sa zúži (malý model zväčšený na veľký strom by mal príliš hrubý kmeň)
import bpy, sys, math, json, os
from mathutils import Vector
a = sys.argv[sys.argv.index('--')+1:]
blend, obj, out = a[0], a[1], a[2]
NF = int(a[3]) if len(a) > 3 else 8
RX = int(a[4]) if len(a) > 4 else 256
SMP = int(a[5]) if len(a) > 5 else 64
os.makedirs(out, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend)
sc = bpy.context.scene
o = bpy.data.objects[obj]
for x in list(bpy.data.objects):
    if x != o: bpy.data.objects.remove(x)
if o.name not in sc.collection.objects:
    for c in list(o.users_collection): c.objects.unlink(o)
    sc.collection.objects.link(o)
o.parent = None
# kmeň v strede: počiatok objektu v x,y, spodok z = 0
vs = [o.matrix_world @ v.co for v in o.data.vertices]
ox, oy = o.matrix_world.translation.x, o.matrix_world.translation.y
zmin = min(v.z for v in vs); zmax = max(v.z for v in vs)
R = max(math.hypot(v.x - ox, v.y - oy) for v in vs)
THIN = float(a[6]) if len(a) > 6 else 1.0
if THIN < 1.0:
    me = o.data
    leaf = {i for i, m in enumerate(me.materials) if m and 'leaves' in m.name}
    lv = set()
    for pl in me.polygons:
        if pl.material_index in leaf: lv.update(pl.vertices)
    lz = sorted((o.matrix_world @ me.vertices[i].co).z for i in lv)
    zc = lz[int(len(lz) * 0.12)] if lz else zmin + 0.4 * (zmax - zmin)  # spodok koruny (12 % listov je nižšie)
    # stred kmeňa po vrstvách 5 cm (kôra = vrcholy mimo listov)
    bins = {}
    for v in me.vertices:
        if v.index in lv: continue
        w = o.matrix_world @ v.co
        k = int((w.z - zmin) / 0.05)
        b = bins.setdefault(k, [0.0, 0.0, 0])
        b[0] += w.x; b[1] += w.y; b[2] += 1
    inv = o.matrix_world.inverted()
    for v in me.vertices:
        if v.index in lv: continue
        w = o.matrix_world @ v.co
        b = bins[int((w.z - zmin) / 0.05)]
        cxv, cyv = b[0] / b[2], b[1] / b[2]
        t = min(1.0, max(0.0, (w.z - zc) / 1.2))  # pod korunou plné zúženie, nad ňou postupne nič
        f = THIN + (1.0 - THIN) * t
        w.x = cxv + (w.x - cxv) * f; w.y = cyv + (w.y - cyv) * f
        v.co = inv @ w
    print('INFO thin', THIN, 'crown base', zc - zmin)
o.location = (o.location.x - ox, o.location.y - oy, o.location.z - zmin)
H = zmax - zmin
scale = max(H, 4 * R) * 1.02  # ortho_scale = výška snímku (512), šírka = polovica
print('INFO', obj, 'H', H, 'R', R, 'scale', scale)
cam_d = bpy.data.cameras.new('c'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = scale
cam_d.clip_start = 0.1; cam_d.clip_end = 200
cam = bpy.data.objects.new('c', cam_d); sc.collection.objects.link(cam); sc.camera = cam
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[1].default_value = 0
w.light_settings.distance = 2.0
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SMP
sc.cycles.use_denoising = False; sc.cycles.max_bounces = 2
sc.render.film_transparent = True
sc.render.resolution_x = RX; sc.render.resolution_y = RX * 2; sc.render.resolution_percentage = 100
sc.render.filter_size = 1.0
vl = sc.view_layers[0]
vl.use_pass_diffuse_color = True; vl.use_pass_normal = True; vl.use_pass_ambient_occlusion = True
vl.use_pass_transmission_color = True
sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER' if False else sc.render.image_settings.file_format
sc.render.image_settings.color_depth = '16'
cy = scale / 2
for i in range(NF):
    az = i / NF * 2 * math.pi
    # kamera v smere az od osi (pohľad z az), Blender Z hore
    d = Vector((math.sin(az), -math.cos(az), 0))
    cam.location = d * 60 + Vector((0, 0, cy))
    cam.rotation_euler = (math.pi / 2, 0, az)
    sc.render.filepath = os.path.join(out, 'f%d.exr' % i)
    bpy.ops.render.render(write_still=True)
json.dump({'H': H, 'R': R, 'scale': scale, 'nf': NF}, open(os.path.join(out, 'info.json'), 'w'))
