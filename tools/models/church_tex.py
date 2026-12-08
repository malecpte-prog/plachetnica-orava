# church_tex.py <roof_slates_02 diffuse> <worn_mossy_plasterwall diffuse> <out.webp>
# Detail kostola na Slanickom ostrove (Poly Haven, CC0): R = šindeľ, G = omietka – len jas okolo 0,5
# (farbu dáva shader), zmenšené na 512 px, opakovateľné.
import sys
import numpy as np
from PIL import Image
def lum(p):
    a = np.asarray(Image.open(p).convert('RGB').resize((512, 512), Image.LANCZOS), np.float32) / 255
    l = a @ np.array([0.3, 0.59, 0.11], np.float32)
    return np.clip(0.5 + (l - l.mean()) / (4 * l.std()), 0, 1)
r, g = lum(sys.argv[1]), lum(sys.argv[2])
im = np.stack([r, g, np.full_like(r, 0.5)], -1)
Image.fromarray((im * 255 + 0.5).astype(np.uint8), 'RGB').save(sys.argv[3], quality=90, method=6)
print('ok', r.std(), g.std())
