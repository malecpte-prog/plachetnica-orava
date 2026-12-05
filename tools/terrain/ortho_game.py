# ortofoto (S-JTSK, 1 m) → textúry v herných súradniciach: orto.webp (5 m/px) + orto/t_i_j.webp (640 m, 1 m/px) pri vode
import numpy as np, json, sys, os, pyproj
from scipy import ndimage
from PIL import Image
wd, out = sys.argv[1], sys.argv[2]
meta = json.load(open(out + '/orava.json'))
KX, KZ, lat0, lon0 = meta['KX'], meta['KZ'], meta['lat0'], meta['lon0']
X0, Z0, HS = meta['x0'], meta['z0'], meta['hs']
W = (meta['hnx'] - 1) * HS; H = (meta['hnz'] - 1) * HS
t = pyproj.Transformer.from_crs(4326, 8353, always_xy=True)
O = np.load(wd + '/orto_mosaic.npy', mmap_mode='r'); oj = json.load(open(wd + '/orto_mosaic.json'))
E0, N1 = oj['E0'], oj['N1']
print('mozaika', O.shape)

def sample(img, step_m, xs, zs, res):
    XX, ZZ = np.meshgrid(xs, zs)
    E, N = t.transform(lon0 + XX / KX, lat0 - ZZ / KZ)
    col = (E - E0) / res - 0.5; row = (N1 - N) / res - 0.5
    o = np.zeros(XX.shape + (3,), np.uint8)
    r0 = max(0, int(row.min()) - 2); r1 = min(img.shape[0], int(row.max()) + 3)
    c0 = max(0, int(col.min()) - 2); c1 = min(img.shape[1], int(col.max()) + 3)
    win = np.asarray(img[r0:r1, c0:c1])
    for c in range(3):
        o[..., c] = np.clip(ndimage.map_coordinates(win[..., c], [row - r0, col - c0], order=1, mode='nearest'), 0, 255)
    return o

# základ 5 m/px: najprv priemer blokov 5×5
R = 5
h5, w5 = O.shape[0] // R, O.shape[1] // R
small = np.zeros((h5, w5, 3), np.float32)
for r0 in range(0, h5, 200):
    r1 = min(h5, r0 + 200)
    blk = np.asarray(O[r0 * R:r1 * R, :w5 * R]).astype(np.float32)
    small[r0:r1] = blk.reshape(r1 - r0, R, w5, R, 3).mean(axis=(1, 3))
nx, nz = int(W / HS), int(H / HS)
base = sample(small, HS, X0 + (np.arange(nx) + 0.5) * HS, Z0 + (np.arange(nz) + 0.5) * HS, R)
Image.fromarray(base).save(out + '/orto.webp', quality=82, method=6)
Image.fromarray(base).save(wd + '/orto_raw.png')
if 'base' in sys.argv: sys.exit()
print('základ', base.shape, os.path.getsize(out + '/orto.webp') / 1e6, 'MB')

# podrobné dlaždice pri vode
water = np.load(wd + '/game_water.npy')
near = ndimage.distance_transform_edt(~water) * HS < float(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] != 'base' else None
TILE, PX = 640, 640
os.makedirs(out + '/orto', exist_ok=True)
cnt, tot = 0, 0
Of = np.asarray(O) if False else O
for tj in range(int(np.ceil(H / TILE))):
    for ti in range(int(np.ceil(W / TILE))):
        i0, j0 = int(ti * TILE / HS), int(tj * TILE / HS)
        sub = near[j0:j0 + int(TILE / HS), i0:i0 + int(TILE / HS)]
        if not sub.any(): continue
        sw = water[j0:j0 + int(TILE / HS), i0:i0 + int(TILE / HS)]
        if sw.mean() > 0.995: continue  # celé pod vodou – podrobnosť netreba
        st = TILE / PX
        xs = X0 + ti * TILE + (np.arange(PX) + 0.5) * st; zs = Z0 + tj * TILE + (np.arange(PX) + 0.5) * st
        # okno z mozaiky (rýchlejšie ako celá)
        im = sample(O, st, xs, zs, 1.0)
        fn = out + f'/orto/t_{ti}_{tj}.webp'
        Image.fromarray(im).save(fn, quality=78, method=6)
        cnt += 1; tot += os.path.getsize(fn)
print('dlaždice', cnt, tot / 1e6, 'MB')
