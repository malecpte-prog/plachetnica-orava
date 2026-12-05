# Mozaiky v S-JTSK → herné súradnice (x východ, z juh), rovnaký prepočet ako geo() v hre.
import numpy as np, json, sys, pyproj, gzip
from scipy import ndimage
from PIL import Image
wd, out = sys.argv[1], sys.argv[2]
meta = json.load(open(out + '/orava.json'))
KX, KZ, lat0, lon0, WL = meta['KX'], meta['KZ'], meta['lat0'], meta['lon0'], meta['WL']
X0, Z0 = meta['x0'], meta['z0']
W = (meta['gx'] - 1) * meta['G']; H = (meta['gz'] - 1) * meta['G']
t = pyproj.Transformer.from_crs(4326, 8353, always_xy=True)

def grid(step):
    nx, nz = int(round(W / step)) + 1, int(round(H / step)) + 1
    xs = X0 + np.arange(nx) * step; zs = Z0 + np.arange(nz) * step
    XX, ZZ = np.meshgrid(xs, zs)
    E, N = t.transform(lon0 + XX / KX, lat0 - ZZ / KZ)
    return nx, nz, E, N

# --- výšky ---
HS = 5.0
M = np.load(wd + '/dmr_mosaic.npy'); mj = json.load(open(wd + '/dmr_mosaic.json'))
nanm = np.isnan(M)
Mf = np.where(nanm, 0, M)
Mb = ndimage.uniform_filter(Mf, 3)  # mierne vyhladenie (1 m → 5 m bez aliasu)
V = ndimage.uniform_filter((~nanm).astype(np.float32), 3)
del Mf, M
nx, nz, E, N = grid(HS)
col = E - mj['E0'] - 0.5; row = mj['N0'] - N - 0.5
hd = ndimage.map_coordinates(Mb, [row, col], order=1, mode='constant', cval=0).astype(np.float32)
vd = ndimage.map_coordinates(V, [row, col], order=1, mode='constant', cval=0)
del Mb, V
# mimo DMR (Poľsko) pôvodné výšky Copernicus 40 m, s plynulým prechodom
ti = np.array(Image.open(out + '/height.png').convert('RGB')).astype(np.float32)
HT = (ti[..., 0] * 256 + ti[..., 1]) / 8 + 500
hc = ndimage.map_coordinates(HT, [(np.arange(nz)[:, None] * HS) / meta['G'] + 0 * np.arange(nx)[None, :], 0 * np.arange(nz)[:, None] + (np.arange(nx)[None, :] * HS) / meta['G']], order=1, mode='nearest').astype(np.float32)
valid = vd > 0.999
hd = np.where(valid, hd / np.maximum(vd, 1e-6), 0)
wv = np.clip(ndimage.distance_transform_edt(valid) * HS / 150.0, 0, 1)
wv = wv * wv * (3 - 2 * wv)
h = hd * wv + hc * (1 - wv)
print('mimo DMR', (~valid).mean())
print('výšky', nx, nz, h.min(), h.max())
# hladina v čase skenovania (stred jazera)
_om = np.array(Image.open(out + '/mask.png'))
_k = np.unravel_index(np.argmax(np.where(_om[..., 0] > 200, _om[..., 1], 0)), _om.shape[:2])
lake = (int(_k[0] * meta['M'] / HS), int(_k[1] * meta['M'] / HS))
print('stred jazera', lake, X0 + lake[1] * HS, Z0 + lake[0] * HS)
scan = float(np.median(h[lake[0]-20:lake[0]+20, lake[1]-20:lake[1]+20]))
print('hladina pri skenovaní', scan)
# voda = súvislá oblasť pod úrovňou hladiny spojená so stredom jazera
thr = max(WL, scan + 0.15)
low = h < thr
lab, n = ndimage.label(low)
water = lab == lab[lake]
# DMR nemá priehradný múr (stavba je odfiltrovaná) – voda by pretiekla do údolia pod hrádzou
zz = Z0 + np.arange(nz)[:, None] * HS; xx = X0 + np.arange(nx)[None, :] * HS
water &= ~((zz > 3792) & (xx > 330) & (xx < 690))
om = np.array(Image.open(out + '/mask.png'))[..., 0] > 100
om = ndimage.binary_dilation(om, iterations=15)  # 300 m
omz = ndimage.zoom(om.astype(np.uint8), (nz / om.shape[0], nx / om.shape[1]), order=0)[:nz, :nx]
water &= omz.astype(bool)
lab, n = ndimage.label(water); water = lab == lab[lake]
print('voda km2', water.sum() * HS * HS / 1e6)
dist = ndimage.distance_transform_edt(water) * HS
# dno: plytko pri brehu, hlbšie ďalej (max ~35 m)
bath = WL - 0.3 - np.minimum(34, 0.075 * dist + 0.004 * dist ** 1.25)
hw = np.where(water, np.minimum(h, bath), h)
# tesne pri vode jemné zníženie, aby breh nekončil nad hladinou „schodom“
q = np.clip(np.round((hw - 400) * 20), 0, 65535).astype(np.uint16)
d = q.astype(np.int32)
d[:, 1:] = np.diff(d, axis=1)
open(out + '/dmr5.bin', 'wb').write(gzip.compress((d & 0xFFFF).astype('<u2').tobytes(), 9))
meta.update({'hs': HS, 'hnx': nx, 'hnz': nz, 'hbase': 400, 'hscale': 20})
# --- maska vody 10 m ---
MSt = 10.0
mnx, mnz = int(round(W / MSt)) + 1, int(round(H / MSt)) + 1
wsm = ndimage.zoom(water.astype(np.float32), (mnz / nz, mnx / nx), order=1)[:mnz, :mnx]
dsm = ndimage.zoom(dist, (mnz / nz, mnx / nx), order=1)[:mnz, :mnx]
img = np.zeros((mnz, mnx, 3), np.uint8)
img[..., 0] = np.clip(wsm * 255, 0, 255)
img[..., 1] = np.clip(dsm * 0.4, 0, 255)
Image.fromarray(img).save(out + '/mask.png', optimize=True)
meta.update({'mx': mnx, 'mz': mnz, 'M': MSt})
json.dump(meta, open(out + '/orava.json', 'w'))
np.save(wd + '/game_h.npy', hw); np.save(wd + '/game_water.npy', water)
print('hotovo')
