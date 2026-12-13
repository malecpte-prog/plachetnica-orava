"""
Oblečenie pre postavu Quaternius Universal Base Characters (CC0): do farebnej textúry tela domaľuje
tričko s krátkym rukávom, kraťasy po kolená a topánky. Oblasti sa určia z váh kostí vrcholov
(trup/ramená → tričko, panva/stehná → kraťasy, chodidlá → topánky), hranica sa interpoluje po trojuholníkoch.
Tieňovanie (záhyby) sa berie z rozmazaného jasu pôvodnej textúry.
Použitie: python3 ubc_clothes.py <postava.gltf> <vstup_textura.png> <vystup.png> [velkost=1024]
"""
import json, struct, sys, os
import numpy as np
from PIL import Image, ImageFilter

src, tex_in, tex_out = sys.argv[1:4]
S = int(sys.argv[4]) if len(sys.argv) > 4 else 1024
g = json.load(open(src))
buf = open(os.path.join(os.path.dirname(src), g['buffers'][0]['uri']), 'rb').read()
CT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
    dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', dt.itemsize * n)
    raw = np.frombuffer(buf, np.uint8, count=st * (a['count'] - 1) + dt.itemsize * n, offset=off)
    out = np.lib.stride_tricks.as_strided(raw, (a['count'], dt.itemsize * n), (st, 1)).copy().view(dt).reshape(a['count'], n)
    if a.get('normalized'): out = out.astype(np.float32) / np.iinfo(dt).max
    return out

body = max(g['meshes'], key=lambda m: g['accessors'][m['primitives'][0]['attributes']['POSITION']]['count'])
P = body['primitives'][0]
uv = acc(P['attributes']['TEXCOORD_0']); J = acc(P['attributes']['JOINTS_0']); W = acc(P['attributes']['WEIGHTS_0']).astype(np.float32)
idx = acc(P['indices']).reshape(-1, 3)
names = [g['nodes'][j]['name'] for j in g['skins'][0]['joints']]

def wsum(pred):
    m = np.array([1.0 if pred(n) else 0.0 for n in names], np.float32)
    return (m[J] * W).sum(1)
arm = lambda n: n.startswith('upperarm')
shirt = wsum(lambda n: n.startswith('spine') or n.startswith('clavicle')) + 0.75 * wsum(arm)
shorts = wsum(lambda n: n == 'pelvis' or n.startswith('thigh')) - 1.4 * wsum(lambda n: n.startswith('calf'))
shoes = wsum(lambda n: n.startswith('foot') or n.startswith('ball'))
neck = wsum(lambda n: n.startswith('neck') or n == 'Head')
shirt = shirt - 1.2 * neck - 0.9 * wsum(lambda n: n.startswith('lowerarm'))
F = np.stack([shirt, shorts, shoes], 1)

# rasterizácia v UV: interpolované váhy oblastí
acc_v = np.zeros((S, S, 3), np.float32); cnt = np.zeros((S, S), np.float32)
U = uv * S
for t in idx:
    p = U[t]; f = F[t]
    x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int)
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, S - 1), min(y1, S - 1)
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
    if abs(d) < 1e-9: continue
    a = ((p[1, 1] - p[2, 1]) * (xs - p[2, 0]) + (p[2, 0] - p[1, 0]) * (ys - p[2, 1])) / d
    b = ((p[2, 1] - p[0, 1]) * (xs - p[2, 0]) + (p[0, 0] - p[2, 0]) * (ys - p[2, 1])) / d
    c = 1 - a - b
    m = (a > -0.02) & (b > -0.02) & (c > -0.02)
    val = a[..., None] * f[0] + b[..., None] * f[1] + c[..., None] * f[2]
    yy, xx = ys[m].astype(int), xs[m].astype(int)
    acc_v[yy, xx] += val[m]; cnt[yy, xx] += 1
reg = acc_v / np.maximum(cnt, 1)[..., None]
# rozšírenie cez švy UV (pixely mimo trojuholníkov dostanú hodnotu suseda)
cov = cnt > 0
for _ in range(6):
    sh = [np.roll(np.roll(reg, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
    sc = [np.roll(np.roll(cov, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
    num = sum(s * c[..., None] for s, c in zip(sh, sc)); den = sum(c.astype(np.float32) for c in sc)
    reg = np.where(cov[..., None], reg, num / np.maximum(den, 1)[..., None]); cov = cov | (den > 0)

img = Image.open(tex_in).convert('RGB').resize((S, S), Image.LANCZOS)
base = np.asarray(img, np.float32) / 255
lin = base ** 2.2
lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
blur = np.asarray(Image.fromarray((np.clip(lum, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 256)), np.float32) / 255
shade = np.clip(blur / max(np.median(blur[cnt > 0]), 1e-3), 0.55, 1.25) ** 0.6
rng = np.random.default_rng(7)
knit = 1 + 0.05 * (rng.random((S, S)) - 0.5)
def mask(k, lo=0.42, hi=0.58): return np.clip((reg[..., k] - lo) / (hi - lo), 0, 1)
# farby (lineárne): tmavomodré tričko, béžové kraťasy, tmavé topánky so svetlou podrážkou
cols = [np.array(c, np.float32) ** 2.2 for c in ([0.13, 0.2, 0.36], [0.62, 0.55, 0.42], [0.16, 0.15, 0.15])]
out = lin.copy()
for k in (1, 0, 2):  # kraťasy, potom tričko cez ne, topánky navrch
    m = mask(k)[..., None]
    out = out * (1 - m) + (cols[k] * (shade * knit)[..., None]) * m
res = (np.clip(out, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
Image.fromarray(res).save(tex_out)
print('ok', tex_out, 'pokrytie', round(float((cnt > 0).mean()), 3))
