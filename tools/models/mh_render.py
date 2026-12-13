# Náhľad postavy (.glb) v Cycles: python mh_render.py -- postava.glb obrazok.png
import bpy, sys, math, mathutils
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[sys.argv.index('--') + 1])
out = sys.argv[sys.argv.index('--') + 2]
sc = bpy.context.scene
for o in sc.objects:
    if o.type == 'MESH': print('mesh', o.name, len(o.data.vertices), len(o.data.polygons))
mins = [min((o.matrix_world @ mathutils.Vector(c)).z for c in o.bound_box) for o in sc.objects if o.type == 'MESH']
maxs = [max((o.matrix_world @ mathutils.Vector(c)).z for c in o.bound_box) for o in sc.objects if o.type == 'MESH']
H = max(maxs) - min(mins); print('výška', round(H, 3))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.65, 0.8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.rotation_euler = (math.radians(50), 0, math.radians(35)); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 50
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'; sc.render.resolution_x = 360; sc.render.resolution_y = 560
sc.view_settings.view_transform = 'AgX'
for i, ang in enumerate([0, 35, 180]):
    a = math.radians(ang); d = 4.2
    cam.location = (math.sin(a) * -d * -1, -math.cos(a) * d, H * 0.55)
    dirv = mathutils.Vector((0, 0, H * 0.5)) - cam.location
    cam.rotation_euler = dirv.to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out + f'_{i}.png'; bpy.ops.render.render(write_still=True)
