# Budovy z povrchového modelu: nDSM = DMP 1.0 − DMR 5.0, vegetáciu odlíšime podľa zelene v ortofote a drsnosti.
# Výstup: buildings.json v herných súradniciach.
import numpy as np, json, sys, pyproj, cv2
from scipy import ndimage
wd, zb, out = sys.argv[1], sys.argv[2], sys.argv[3]
meta = json.load(open(out + '/orava.json'))
KX, KZ, lat0, lon0 = meta['KX'], meta['KZ'], meta['lat0'], meta['lon0']
X0, Z0 = meta['x0'], meta['z0']
W = (meta['hnx'] - 1) * meta['hs']; H = (meta['hnz'] - 1) * meta['hs']
tj_ = pyproj.Transformer.from_crs(4326, 8353, always_xy=True)
tt_ = pyproj.Transformer.from_crs(4326, 3046, always_xy=True)
DSM = np.load(wd + '/dsm_mosaic.npy', mmap_mode='r'); dj = json.load(open(wd + '/dsm_mosaic.json'))
DMR = np.load(zb + '/dmr_mosaic.npy', mmap_mode='r'); mj = json.load(open(zb + '/dmr_mosaic.json'))
ORT = np.load(zb + '/orto_mosaic.npy', mmap_mode='r'); oj = json.load(open(zb + '/orto_mosaic.json'))
water = np.load(zb + '/game_water.npy'); HS = meta['hs']

def samp(img, row, col, order=1):
    r0 = max(0, int(np.nanmin(row)) - 2); r1 = min(img.shape[0], int(np.nanmax(row)) + 3)
    c0 = max(0, int(np.nanmin(col)) - 2); c1 = min(img.shape[1], int(np.nanmax(col)) + 3)
    if r1 <= r0 or c1 <= c0: return None
    win = np.asarray(img[r0:r1, c0:c1])
    if win.ndim == 2:
        return ndimage.map_coordinates(np.nan_to_num(win, nan=-999), [row - r0, col - c0], order=order, mode='nearest', cval=-999)
    return np.stack([ndimage.map_coordinates(win[..., k], [row - r0, col - c0], order=order, mode='nearest') for k in range(win.shape[2])], -1)

TILE, MARG = 640, 16
near = ndimage.distance_transform_edt(~water) * HS  # vzdialenosť od vody [m]
trees = []
for tz in range(int(np.ceil(H / TILE))):
    for tx in range(int(np.ceil(W / TILE))):
        ax, az = X0 + tx * TILE - MARG, Z0 + tz * TILE - MARG
        n = TILE + 2 * MARG
        xs = ax + np.arange(n) + 0.5; zs = az + np.arange(n) + 0.5
        XX, ZZ = np.meshgrid(xs, zs)
        lon = lon0 + XX / KX; lat = lat0 - ZZ / KZ
        E, N = tt_.transform(lon0 + (XX + 125.0) / KX, lat0 - (ZZ - 57.5) / KZ)
        dsm = samp(DSM, dj['N0'] - N - 0.5, E - dj['E0'] - 0.5)
        Es, Ns = tj_.transform(lon, lat)
        dmr = samp(DMR, mj['N0'] - Ns - 0.5, Es - mj['E0'] - 0.5)
        if dsm is None or dmr is None: continue
        ort = samp(ORT, oj['N1'] - Ns - 0.5, Es - oj['E0'] - 0.5)
        valid = (dsm > 0) & (dmr > 0)
        if valid.mean() < 0.05: continue
        dd = (dsm - dmr)[valid]
        hist, edges = np.histogram(dd, bins=np.arange(np.percentile(dd, 1) - 1, np.percentile(dd, 60) + 1, 0.1))
        geoid = edges[np.argmax(hist)] + 0.05
        nd = np.where(valid, dsm - dmr - geoid, 0)
        R, G, B = [ort[..., k].astype(np.float32) for k in range(3)]
        eg = (2 * G - R - B) / (R + G + B + 1)
        chm = ndimage.gaussian_filter(nd, 1.2)
        # vzdialenosť stredu dlaždice od vody → hustota (pri vode každý strom, ďalej redšie)
        ci, cj = int((ax + n / 2 - X0) / HS), int((az + n / 2 - Z0) / HS)
        dw = near[min(cj, near.shape[0] - 1), min(ci, near.shape[1] - 1)]
        r = 3 if dw < 1200 else 5 if dw < 3000 else 7
        mx = ndimage.maximum_filter(chm, size=2 * r + 1)
        veg = (nd > 3.5) & (eg > 0.02) & valid
        tops = (chm == mx) & veg & (chm > 4)
        jj, ii = np.nonzero(tops)
        for j, i in zip(jj, ii):
            x, z = ax + i + 0.5, az + j + 0.5
            if not (X0 + tx * TILE <= x < X0 + (tx + 1) * TILE and Z0 + tz * TILE <= z < Z0 + (tz + 1) * TILE): continue
            wi, wj = int((x - X0) / HS), int((z - Z0) / HS)
            if water[min(wj, water.shape[0] - 1), min(wi, water.shape[1] - 1)]: continue
            # listnatý (svetlejší, širší) vs ihličnatý (tmavší)
            lum = (R[j, i] + G[j, i] + B[j, i]) / 3
            kind = 1 if (lum > 95 and eg[j, i] > 0.12) else 0
            trees.append((x, z, min(40.0, float(nd[j, i])), kind))
    print('riadok', tz, 'stromov', len(trees), flush=True)
a = np.array(trees, np.float64)
rec = np.zeros(len(a), dtype=[('x', '<i2'), ('z', '<i2'), ('h', 'u1'), ('k', 'u1')])
rec['x'] = np.round(a[:, 0] * 2); rec['z'] = np.round(a[:, 1] * 2)
rec['h'] = np.clip(np.round(a[:, 2] * 4), 0, 255); rec['k'] = a[:, 3]
rng = np.random.default_rng(1); rec = rec[rng.permutation(len(rec))]
open(out + '/trees.bin', 'wb').write(rec.tobytes())
print('HOTOVO', len(rec))
