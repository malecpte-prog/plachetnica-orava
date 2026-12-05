# Doplnenie stromov tam, kde DMP chýba (Poľsko): les podľa ESA WorldCover (height.png, modrý kanál = 0), mriežka 14 m s náhodným posunom.
import numpy as np, json, sys, pyproj
from PIL import Image
from scipy import ndimage
wd, zb, out = sys.argv[1], sys.argv[2], sys.argv[3]
meta = json.load(open(out + '/orava.json'))
KX, KZ, lat0, lon0, X0, Z0, G = meta['KX'], meta['KZ'], meta['lat0'], meta['lon0'], meta['x0'], meta['z0'], meta['G']
W = (meta['hnx'] - 1) * meta['hs']; H = (meta['hnz'] - 1) * meta['hs']
CL = np.array(Image.open(out + '/height.png').convert('RGB'))[..., 2]
DSM = np.load(wd + '/dsm_mosaic.npy', mmap_mode='r'); dj = json.load(open(wd + '/dsm_mosaic.json'))
tt = pyproj.Transformer.from_crs(4326, 3046, always_xy=True)
water = np.load(zb + '/game_water.npy'); HS = meta['hs']
S = 14.0
xs = X0 + np.arange(0, W, S); zs = Z0 + np.arange(0, H, S)
XX, ZZ = np.meshgrid(xs, zs)
rng = np.random.default_rng(5)
XX = XX + rng.uniform(-5, 5, XX.shape); ZZ = ZZ + rng.uniform(-5, 5, ZZ.shape)
E, N = tt.transform(lon0 + (XX + 125.0) / KX, lat0 - (ZZ - 57.5) / KZ)
r = np.clip((dj['N0'] - N).astype(int), 0, DSM.shape[0] - 1); c = np.clip((E - dj['E0']).astype(int), 0, DSM.shape[1] - 1)
inval = np.zeros(XX.shape, bool)
for k in range(XX.shape[0]):
    inval[k] = np.isnan(np.asarray(DSM[r[k], c[k]])) | (r[k] <= 0) | (c[k] <= 0) | (c[k] >= DSM.shape[1] - 1)
ci = np.clip(((XX - X0) / G).round().astype(int), 0, CL.shape[1] - 1); cj = np.clip(((ZZ - Z0) / G).round().astype(int), 0, CL.shape[0] - 1)
wi = np.clip(((XX - X0) / HS).astype(int), 0, water.shape[1] - 1); wj = np.clip(((ZZ - Z0) / HS).astype(int), 0, water.shape[0] - 1)
sel = inval & (CL[cj, ci] == 0) & ~water[wj, wi] & (XX > X0) & (ZZ > Z0) & (XX < X0 + W) & (ZZ < Z0 + H)
n = int(sel.sum()); print('doplnené stromy', n)
rec = np.zeros(n, dtype=[('x', '<i2'), ('z', '<i2'), ('h', 'u1'), ('k', 'u1')])
rec['x'] = np.round(XX[sel] * 2); rec['z'] = np.round(ZZ[sel] * 2); rec['h'] = np.round(rng.uniform(15, 26, n) * 4)
old = np.frombuffer(open(out + '/trees.bin', 'rb').read(), dtype=rec.dtype)
allr = np.concatenate([old, rec]); allr = allr[rng.permutation(len(allr))]
open(out + '/trees.bin', 'wb').write(allr.tobytes()); print('spolu', len(allr))
