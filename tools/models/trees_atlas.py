# atlas.py <outdir> <variant dirs...>  -> trees_col.webp, trees_nrm.webp, trees.json
import OpenEXR, numpy as np, sys, json, os
from PIL import Image
out = sys.argv[1]; vds = sys.argv[2:]
def ld(p):
    ch = OpenEXR.File(p).parts[0].channels
    g = lambda k: ch['ViewLayer.' + k].pixels.astype(np.float32)
    C = g('Combined'); a = C[..., 3]
    col = g('Diffuse Color') + g('Transmission Color'); ao = g('Ambient Occlusion')[..., 0]
    n = np.stack([g('Normal.X'), g('Normal.Z'), -g('Normal.Y')], -1)  # Blender Z-up -> hra Y-up (z = -y)
    s = np.maximum(a, 1e-4)[..., None]
    col = col / s; ao = ao / s[..., 0]; n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
    col = col * np.clip(ao, 0, 1)[..., None] ** 0.8
    return col, n, a
def dilate(rgb, a, it=24):
    m = (a > 0.02).astype(np.float32); r = rgb * m[..., None]
    for _ in range(it):
        acc = np.zeros_like(r); cnt = np.zeros_like(m)
        for dy, dx in ((0,1),(0,-1),(1,0),(-1,0)):
            acc += np.roll(r, (dy, dx), (0, 1)); cnt += np.roll(m, (dy, dx), (0, 1))
        new = (m == 0) & (cnt > 0)
        r[new] = acc[new] / cnt[new][..., None]; m = np.maximum(m, new.astype(np.float32))
    return r
info = []; rows_c = []; rows_n = []
for vd in vds:
    inf = json.load(open(os.path.join(vd, 'info.json'))); nf = inf['nf']
    fc = []; fn = []
    for i in range(nf):
        col, n, a = ld(os.path.join(vd, 'f%d.exr' % i))
        col = np.clip(col, 0, 1) ** (1 / 2.2)  # sRGB-ish
        fc.append(np.concatenate([dilate(col, a), a[..., None]], -1))
        fn.append(np.concatenate([dilate(n * 0.5 + 0.5, a), a[..., None]], -1))
    rows_c.append(np.concatenate(fc, 1)); rows_n.append(np.concatenate(fn, 1))
    info.append({'name': os.path.basename(vd), 'H': inf['H'], 'R': inf['R'], 'scale': inf['scale']})
for nm, rows in (('trees_col', rows_c), ('trees_nrm', rows_n)):
    im = np.clip(np.concatenate(rows, 0) * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(im, 'RGBA').save(os.path.join(out, nm + '.webp'), quality=88, method=6)
    Image.fromarray(im, 'RGBA').save(os.path.join(out, nm + '.png'))
json.dump(info, open(os.path.join(out, 'trees.json'), 'w'), indent=1)
print(info)
