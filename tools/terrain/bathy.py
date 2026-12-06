# Odhad dna priehrady (skutočná batymetria nie je verejne dostupná).
#  - pri brehu dno pokračuje sklonom okolitého svahu,
#  - ďalej od brehu ho obmedzuje dno zatopeného údolia, ktoré sa prehlbuje smerom k hrádzi,
#  - celé je prispôsobené priemernej hĺbke ~15 m (údaj o priehrade).
# Vstup: game_h.npy, game_water.npy (5 m mriežka z to_game.py). Výstup: dmr5.bin (dno), modrý kanál mask.png = hĺbka × 5.
import numpy as np, json, sys, gzip
from scipy import ndimage
from PIL import Image
wd, out = sys.argv[1], sys.argv[2]
meta = json.load(open(out + '/orava.json'))
WL, X0, Z0, HS = meta['WL'], meta['x0'], meta['z0'], meta['hs']
h = np.load(wd + '/game_h.npy'); water = np.load(wd + '/game_water.npy')
nz, nx = h.shape
# sklon súše (priemer v okolí ~60 m)
gz, gx = np.gradient(h, HS)
sl = np.hypot(gx, gz)
land = ~water
sl_l = ndimage.uniform_filter(np.where(land, sl, 0), 13) / np.maximum(ndimage.uniform_filter(land.astype(np.float32), 13), 1e-3)
dist, (ii, jj) = ndimage.distance_transform_edt(water, return_indices=True)
dist *= HS
s = np.clip(sl_l[ii, jj], 0.04, 0.5)
d1 = s * dist * 0.85
# geodetická vzdialenosť od hrádze po vode (hrubšia mriežka 25 m)
k = 5
wc = water[::k, ::k]
xs = X0 + np.arange(0, nx, k) * HS; zs = Z0 + np.arange(0, nz, k) * HS
dam = wc & (np.abs(zs[:, None] - 3760) < 60) & (xs[None, :] > 362) & (xs[None, :] < 652)
g = np.full(wc.shape, np.inf); g[dam] = 0
from heapq import heappush, heappop
pq = [(0.0, int(a), int(b)) for a, b in zip(*np.nonzero(dam))]
step = HS * k
while pq:
    d, a, b = heappop(pq)
    if d > g[a, b]: continue
    for da, db, c in ((1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
        A, Bb = a + da, b + db
        if 0 <= A < wc.shape[0] and 0 <= Bb < wc.shape[1] and wc[A, Bb]:
            nd = d + c * step
            if nd < g[A, Bb]: g[A, Bb] = nd; heappush(pq, (nd, A, Bb))
g[~np.isfinite(g)] = g[np.isfinite(g)].max()
g = ndimage.zoom(g, (nz / g.shape[0], nx / g.shape[1]), order=1)[:nz, :nx]
print('najďalej od hrádze [m]', g[water].max())
T = 42 - 30 * np.clip(g / 11000, 0, 1) ** 0.75
dep = np.minimum(d1, T)
# vyhladiť (len cez vodu)
w = water.astype(np.float32)
dep = ndimage.gaussian_filter(dep * w, 6) / np.maximum(ndimage.gaussian_filter(w, 6), 1e-3)
dep = np.where(water, np.maximum(dep, 0.3), 0)
m0 = dep[water].mean()
for _ in range(20):  # mierka tak, aby priemer bol 15 m (max ostáva obmedzený údolím)
    dep2 = np.where(water, np.minimum(dep * 15 / m0, T + 2), 0)
    f = 15 / dep2[water].mean(); m0 /= f
print('priemer', dep2[water].mean(), 'max', dep2.max(), 'plytšie ako 2 m [%]', (dep2[water] < 2).mean() * 100)
dep = dep2
hw = np.where(water, WL - dep, h)
q = np.clip(np.round((hw - 400) * 20), 0, 65535).astype(np.uint16)
d = q.astype(np.int32); d[:, 1:] = np.diff(d, axis=1)
open(out + '/dmr5.bin', 'wb').write(gzip.compress((d & 0xFFFF).astype('<u2').tobytes(), 9))
mk = np.array(Image.open(out + '/mask.png').convert('RGB'))
mz, mx = mk.shape[:2]
dm = ndimage.zoom(dep, (mz / nz, mx / nx), order=1)[:mz, :mx]
mk[..., 2] = np.clip(np.round(dm * 5), 0, 255)
Image.fromarray(mk).save(out + '/mask.png', optimize=True)
np.save(wd + '/game_depth.npy', dep)
print('hotovo')
