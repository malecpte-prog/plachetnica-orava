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

TILE, MARG = 640, 48
blds = []
skip = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else []  # [[x, z, r], ...] miesta s vlastnými modelmi
nt = 0
for tz in range(int(np.ceil(H / TILE))):
    for tx in range(int(np.ceil(W / TILE))):
        if len(sys.argv) > 5 and f'{tx},{tz}' not in sys.argv[5].split(';'): continue
        ax, az = X0 + tx * TILE - MARG, Z0 + tz * TILE - MARG
        n = TILE + 2 * MARG
        xs = ax + np.arange(n) + 0.5; zs = az + np.arange(n) + 0.5
        XX, ZZ = np.meshgrid(xs, zs)
        lon = lon0 + XX / KX; lat = lat0 - ZZ / KZ
        # DMP 1.0 je voči DMR 5.0 / ortofotu posunuté o ~(125, −57.5) m (zmerané fázovou koreláciou, tools dsm_reg.py)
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
        geoid = edges[np.argmax(hist)] + 0.05  # elipsoidické výšky DMP − normálne výšky DMR ≈ undulácia geoidu
        nd = np.where(valid, dsm - dmr - geoid, 0)
        R, G, B = [ort[..., k].astype(np.float32) for k in range(3)]
        exg = 2 * G - R - B
        # rovinnosť: rozptyl výšky okolo lokálnej roviny v okne 5×5 (strecha ~0, koruna stromu veľký)
        z = np.where(valid, dsm, 0).astype(np.float64)
        K = 5; uf = lambda a: ndimage.uniform_filter(a, K)
        yy, xx = np.mgrid[0:n, 0:n].astype(np.float64)
        mz = uf(z); mx = uf(xx); my = uf(yy)
        cxz = uf(xx * z) - mx * mz; cyz = uf(yy * z) - my * mz
        vx = (K * K - 1) / 12.0
        lap = np.maximum(0, uf(z * z) - mz * mz - (cxz ** 2 + cyz ** 2) / vx)
        ss = R + G + B + 1; eg = (2 * G - R - B) / ss
        b = (nd > 2.3) & valid & (((lap < 0.6) & (eg < 0.12)) | ((lap < 1.2) & (eg < 0.03)))
        b = ndimage.binary_opening(b, iterations=1)
        b = ndimage.binary_closing(b, iterations=1)
        b = ndimage.binary_fill_holes(b)
        b = ndimage.binary_opening(b, structure=np.ones((3, 3)), iterations=1)
        if 'DBG' in sys.argv:
            from PIL import Image
            Image.fromarray(ort).save(f'dbg_{tx}_{tz}_o.png'); np.save(f'dbg_{tx}_{tz}.npy', np.stack([nd, lap, eg]))
            Image.fromarray((np.clip(nd / 15, 0, 1) * 255).astype(np.uint8)).save(f'dbg_{tx}_{tz}_n.png')
            v = np.zeros(nd.shape + (3,), np.uint8); v[..., 0] = (nd > 2.3) * 255; v[..., 1] = (eg >= 0.1) * 255; v[..., 2] = np.clip(lap * 200, 0, 255)
            Image.fromarray(v).save(f'dbg_{tx}_{tz}_m.png'); Image.fromarray(b.astype(np.uint8) * 255).save(f'dbg_{tx}_{tz}_b.png')
        nl, lab, st, cen = cv2.connectedComponentsWithStats(b.astype(np.uint8), connectivity=4)
        for k in range(1, nl):
            area = st[k, cv2.CC_STAT_AREA]
            if area < 22 or area > 30000: continue
            cx, cz = ax + cen[k][0], az + cen[k][1]
            if not (X0 + tx * TILE <= cx < X0 + (tx + 1) * TILE and Z0 + tz * TILE <= cz < Z0 + (tz + 1) * TILE): continue
            wi, wj = int((cx - X0) / HS), int((cz - Z0) / HS)
            if 0 <= wj < water.shape[0] and 0 <= wi < water.shape[1] and water[wj, wi]: continue
            if any((cx - s[0]) ** 2 + (cz - s[1]) ** 2 < s[2] ** 2 for s in skip): continue
            x, y, w, h = st[k, 0], st[k, 1], st[k, 2], st[k, 3]
            m = (lab[y:y + h, x:x + w] == k).astype(np.uint8)
            cs, _ = cv2.findContours(np.pad(m, 1), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            c = (max(cs, key=cv2.contourArea) - 1 + np.array([x, y])).astype(np.float32)
            (rx, ry), (rw, rh), ang = cv2.minAreaRect(c)
            fill = area / max(1, rw * rh)
            ndv = nd[y:y + h, x:x + w][m > 0]
            # celý objekt: stromy majú v priemere zelenú farbu a hrboľatý povrch
            if np.median(eg[y:y + h, x:x + w][m > 0]) > 0.07 or np.median(lap[y:y + h, x:x + w][m > 0]) > 0.5: continue
            er = ndimage.binary_erosion(m, iterations=1)
            ring = (m > 0) & ~er
            eave = float(np.percentile(nd[y:y + h, x:x + w][ring], 30)) if ring.any() else float(np.percentile(ndv, 20))
            ridge = float(np.percentile(ndv, 96))
            eave = max(2.4, min(eave, ridge))
            if ridge > 70: continue
            base = float(np.median(dmr[y:y + h, x:x + w][m > 0]))
            inner = er if er.sum() > 6 else m > 0
            col = [int(np.median(ort[y:y + h, x:x + w, q][inner])) for q in range(3)]
            rec = {'e': round(base + eave, 1), 'r': round(base + ridge, 1), 'c': col}
            if fill > 0.78 or area < 60:
                rw += 1.4; rh += 1.4  # detekcia okraje strechy odreže
                # obdĺžnik; os hrebeňa pozdĺž dlhšej strany
                if rw < rh: rw, rh, ang = rh, rw, ang + 90
                a = np.radians(ang)
                rec['b'] = [round(ax + rx, 1), round(az + ry, 1), round(rw, 1), round(rh, 1), round(float(a), 3)]
            else:
                hull = cv2.contourArea(cv2.convexHull(c))
                if area / max(1, hull) < 0.6 or np.median(lap[y:y + h, x:x + w][m > 0]) > 0.35: continue
                c = c.reshape(-1, 2); cc = c.mean(0); c = (cc + (c - cc) * (1 + 0.7 / max(3, np.sqrt(area)))).astype(np.float32).reshape(-1, 1, 2)
                eps = 1.0 if len(c) < 200 else 1.5
                p = cv2.approxPolyDP(c, eps, True)[:, 0, :]
                if len(p) < 3: continue
                rec['p'] = [[round(ax + float(q[0]), 1), round(az + float(q[1]), 1)] for q in p]
                rec['r'] = round(base + float(np.percentile(ndv, 80)), 1)
            blds.append(rec)
        nt += 1
    print('riadok', tz, 'budov', len(blds), flush=True)
json.dump(blds, open(out + ('/buildings_test.json' if len(sys.argv) > 5 else '/buildings.json'), 'w'), separators=(',', ':'))
print('HOTOVO', len(blds))
