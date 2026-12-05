# doplnenie miest bez ortofota (Poľsko) farbou podľa krajinnej pokrývky (ESA WorldCover z height.png)
import numpy as np, json, sys, glob, os
from scipy import ndimage
from PIL import Image
out = sys.argv[1]
meta = json.load(open(out + '/orava.json'))
HS, G = meta['hs'], meta['G']
import os.path
b = np.array(Image.open(sys.argv[2] if len(sys.argv) > 2 else out + '/orto.webp').convert('RGB')).astype(np.float32)
nd = (b.max(-1) < 25) | (b.min(-1) > 230)
nd = ndimage.binary_opening(nd, iterations=2)
nd = ndimage.binary_dilation(nd, iterations=9)
CL = np.array(Image.open(out + '/height.png').convert('RGB'))[..., 2]
nz, nx = b.shape[:2]
ci = np.clip(((np.arange(nx) + 0.5) * HS / G).round().astype(int), 0, CL.shape[1] - 1)
cj = np.clip(((np.arange(nz) + 0.5) * HS / G).round().astype(int), 0, CL.shape[0] - 1)
cl = CL[cj[:, None], ci[None, :]]
rng = np.random.default_rng(3)
def noise(sc):
    n = rng.standard_normal((nz // sc + 2, nx // sc + 2)).astype(np.float32)
    return ndimage.zoom(n, sc, order=1)[:nz, :nx]
nn = noise(4) * 0.5 + noise(16) * 0.35 + noise(48) * 0.25
fill = np.zeros_like(b)
for c in np.unique(cl):
    sel = (cl == c) & ~nd
    med = np.median(b[sel], axis=0) if sel.sum() > 1000 else np.median(b[~nd], axis=0)
    fill[cl == c] = med
fill = ndimage.gaussian_filter(fill, (4, 4, 0))
fill *= (1 + 0.09 * nn)[..., None]
d = ndimage.distance_transform_edt(nd) * HS
w = np.clip(d / 15, 0, 1)[..., None]
res = b * (1 - w) + fill * w
# na prechode trochu rozmazať
Image.fromarray(np.clip(res, 0, 255).astype(np.uint8)).save(out + '/orto.webp', quality=82, method=6)
print('doplnené', nd.mean())
# podrobné dlaždice: chýbajúce miesta zo základu
up = Image.fromarray(np.clip(res, 0, 255).astype(np.uint8))
fx = 0
for fn in glob.glob(out + '/orto/t_*.webp'):
    ti, tj = map(int, os.path.basename(fn)[2:-5].split('_'))
    im = np.array(Image.open(fn).convert('RGB')).astype(np.float32)
    m = (im.max(-1) < 25) | (im.min(-1) > 230)
    m = ndimage.binary_opening(m, iterations=3)
    if m.mean() < 0.002: continue
    m = ndimage.binary_dilation(m, iterations=45)
    px = int(640 / HS)
    crop = up.crop((ti * px, tj * px, ti * px + px, tj * px + px)).resize((im.shape[1], im.shape[0]), Image.BILINEAR)
    cw = np.clip(ndimage.distance_transform_edt(m) / 40, 0, 1)[..., None]
    im = im * (1 - cw) + np.array(crop).astype(np.float32) * cw
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(fn, quality=78, method=6); fx += 1
print('dlaždice opravené', fx)
