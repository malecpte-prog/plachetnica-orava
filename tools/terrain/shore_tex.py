"""
Textúra brehu (shore_detail.webp): tri CC0 textúry z Poly Haven zbalené do jedného obrázka –
R = gravel_ground_01 (sivý štrk), G = dry_river_pebbles (okruhliaky), B = brown_mud_rocks_01 (mokré bahno s kamienkami).
Každý kanál je jas delený priemerom (detail okolo 1,0) × 0,5 → shader ho násobí farbou materiálu × 2.
Vypíše priemerné farby (lineárne) – tie idú do shaderu terénu (ground.ts, SHORE_*).
Použitie: python tools/terrain/shore_tex.py <adresár s *.jpg (Diffuse 1k)> src/assets/terrain/shore_detail.webp
"""
import sys
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
names = ['gravel_ground_01', 'dry_river_pebbles', 'brown_mud_rocks_01']
S = 512
chans = []
for n in names:
    im = np.asarray(Image.open(f'{src}/{n}.jpg').convert('RGB').resize((S, S), Image.LANCZOS)).astype(np.float32) / 255
    lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
    mean = lin.reshape(-1, 3).mean(0)
    lum = lin @ np.array([0.2126, 0.7152, 0.0722])
    det = np.clip(lum / lum.mean() * 0.5, 0, 1)
    chans.append(det)
    print(n, 'lineárna priemerná farba', np.round(mean, 4))
img = np.stack(chans, -1)
Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(out, 'WEBP', quality=88)
print('uložené', out)
