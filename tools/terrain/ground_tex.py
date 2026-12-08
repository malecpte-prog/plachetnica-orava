# ground_tex.py <asphalt_02 diffuse> <concrete_pavers diffuse> <brown_mud_dry diffuse> <out.webp>
# Detail spevnených plôch a holej zeme pri vode (Poly Haven, CC0): R = asfalt, G = zámková dlažba,
# B = suchá hlina – len jas okolo 0,5 (farbu dáva ortofoto v shaderi terénu), 512 px, opakovateľné.
import sys
import numpy as np
from PIL import Image
def lum(p, k):
    a = np.asarray(Image.open(p).convert('RGB').resize((512, 512), Image.LANCZOS), np.float32) / 255
    l = a @ np.array([0.3, 0.59, 0.11], np.float32)
    return np.clip(0.5 + (l - l.mean()) / (k * l.std()), 0, 1)
r, g, b = lum(sys.argv[1], 5), lum(sys.argv[2], 3.5), lum(sys.argv[3], 3.5)
im = np.stack([r, g, b], -1)
Image.fromarray((im * 255 + 0.5).astype(np.uint8), 'RGB').save(sys.argv[4], quality=90, method=6)
print('ok', r.std(), g.std(), b.std())
