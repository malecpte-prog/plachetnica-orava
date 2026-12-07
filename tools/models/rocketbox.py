"""
Prevod postáv a animácií Microsoft Rocketbox (MIT) z FBX na .glb pre hru (src/assets/models/people).
Potrebuje Blender ako modul pre Python:  pip install bpy   (overené s bpy 5.3, Python 3.13)

  python rocketbox.py avatar <Avatar.fbx> <výstup.glb> [512]    – postava, textúry zmenšené na WebP
  python rocketbox.py anim <výstupný priečinok> <anim.fbx> ...  – každá animácia z vlastnej kostry
                                                                  (anim_<názov>.glb, 10 snímok/s)
Animácie sa NESMÚ prenášať na kostru inej postavy v Blenderi (iná základná póza = zlé ruky);
hra ich aplikuje podľa mien kostí (spoločná kostra Bip01).
"""
import bpy, sys, os


def avatar(src, dst, tex=512):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=src)
    tdir = os.path.join(os.path.dirname(src), '..', 'Textures')
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY': bpy.data.objects.remove(o)
    mesh = [o for o in bpy.data.objects if o.type == 'MESH'][0]
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    arm.animation_data_clear()

    def img(name, size):
        im = bpy.data.images.load(os.path.join(tdir, name))
        if im.size[0] > size: im.scale(size, size)
        return im
    # materiály: len farebná textúra (vlasy/mihalnice s priehľadnosťou), osvetlenie robí hra
    for m in mesh.data.materials:
        base, kind = m.name.split('_')[0], m.name.split('_')[-1]
        m.use_nodes = True
        nt = m.node_tree; nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial'); bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(bs.outputs[0], out.inputs[0])
        t = nt.nodes.new('ShaderNodeTexImage')
        fn = [f for f in os.listdir(tdir) if f.lower() == ('%s_%s_color.tga' % (base, kind)).lower()]
        t.image = img(fn[0], tex if kind != 'opacity' else tex // 2)
        nt.links.new(t.outputs['Color'], bs.inputs['Base Color'])
        if kind == 'opacity':
            nt.links.new(t.outputs['Alpha'], bs.inputs['Alpha'])
            try: m.blend_method = 'CLIP'
            except Exception: pass
    bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=False, export_image_format='WEBP',
                              export_image_quality=82, export_skins=True, export_morph=False, export_yup=True)
    print('ok', dst, os.path.getsize(dst))


def anims(outdir, files):
    for f in files:
        name = os.path.basename(f).split('.')[0]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=f)
        for o in list(bpy.data.objects):
            if o.type != 'ARMATURE': bpy.data.objects.remove(o)
        act = bpy.data.objects[0].animation_data.action
        act.name = name
        f0, f1 = act.frame_range
        # sedenie stačí krátke (hra z neho berie pózu), ostatné max. 15 s
        end = f0 + 90 if 'sit' in name else min(f1, f0 + 450)
        bpy.context.scene.frame_start, bpy.context.scene.frame_end = int(f0), int(end)
        dst = os.path.join(outdir, 'anim_' + name + '.glb')
        bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_animation_mode='ACTIVE_ACTIONS',
                                  export_frame_step=3, export_force_sampling=True, export_skins=True, export_yup=True,
                                  export_frame_range=True, export_optimize_animation_size=True)
        print('ok', dst, os.path.getsize(dst))


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'avatar': avatar(a[1], a[2], int(a[3]) if len(a) > 3 else 512)
    elif a[0] == 'anim': anims(a[1], a[2:])
