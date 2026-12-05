# Stiahne vybrané listy ortofota, zmenší 0,2 m → 1 m a poskladá mozaiku v S-JTSK.
import json, sys, numpy as np, tifffile, io, concurrent.futures as cf
sys.path.insert(0, sys.argv[1])
from rzip import get
import struct, zlib
wd = sys.argv[2]
url = 'https://opendata.skgeodesy.sk/static/Ortofotomozaika_SR/2_cyklus_2020-2022/Ortofoto_2021_stred_jtsk_rgb_1.zip'
L = {e['name']: e for e in json.load(open(wd + '/orto1.json'))}
R = json.load(open(wd + '/tfw.json'))
sel = json.load(open(wd + '/orto_sel.json'))
E0, E1, N0, N1 = -392200, -373000, -1163100, -1148500  # 1 m mozaika
W, H = E1 - E0, N1 - N0
mos = np.zeros((H, W, 3), np.uint8)
def fetch(name):
    e = L[name]
    h = get(url, e['off'], e['off'] + 29); nl, el = struct.unpack('<HH', h[26:30])
    s = e['off'] + 30 + nl + el
    parts = []
    CH = 16 * 1024 * 1024
    for a in range(0, e['csize'], CH):
        parts.append(get(url, s + a, s + min(e['csize'], a + CH) - 1))
    raw = b''.join(parts)
    return name, zlib.decompress(raw, -15) if e['meth'] == 8 else raw
with cf.ThreadPoolExecutor(4) as ex:
    for k, (name, data) in enumerate(ex.map(fetch, sel)):
        img = tifffile.imread(io.BytesIO(data))
        h, w = img.shape[:2]
        h5, w5 = h // 5, w // 5
        small = img[:h5 * 5, :w5 * 5].reshape(h5, 5, w5, 5, 3).mean(axis=(1, 3)).astype(np.uint8)
        t = R[name.replace('.tif', '.tfw')]
        ex0, ny0 = t[4] - t[0] / 2, t[5] - t[3] / 2  # roh (tfw je stred pixla)
        c = int(round(ex0 - E0)); r = int(round(N1 - ny0))
        a0, b0 = max(0, r), max(0, c); a1, b1 = min(H, r + h5), min(W, c + w5)
        if a1 > a0 and b1 > b0:
            sub = small[a0 - r:a1 - r, b0 - c:b1 - c]
            m = sub.sum(axis=2) > 0
            mos[a0:a1, b0:b1][m] = sub[m]
        print(k + 1, '/', len(sel), name, flush=True)
np.save(wd + '/orto_mosaic.npy', mos)
json.dump({'E0': E0, 'N1': N1}, open(wd + '/orto_mosaic.json', 'w'))
print('HOTOVO', flush=True)
