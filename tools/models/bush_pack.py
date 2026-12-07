# bush_pack.py <out_0.png ...> <cieľ.webp> -- zloží pohľady kra cez seba, oreže, spodok na okraj, 256×256
import sys
from PIL import Image
ins, out = sys.argv[1:-1], sys.argv[-1]
im = Image.open(ins[0]).convert('RGBA')
for p in ins[1:]: im.alpha_composite(Image.open(p).convert('RGBA'))
x0, y0, x1, y1 = im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
im = im.crop((x0, y0, x1, y1))
S = max(im.size)
sq = Image.new('RGBA', (S, S), (0, 0, 0, 0))
sq.alpha_composite(im, ((S - im.size[0]) // 2, S - im.size[1]))
# farba aj pod priehľadnými okrajmi (mipmapy nezosvetlia/nezčernia hranu)
rgb = sq.convert('RGB').resize((8, 8)).resize((S, S))
bg = Image.composite(sq.convert('RGB'), rgb, sq.getchannel('A').point(lambda a: 255 if a > 0 else 0))
res = Image.merge('RGBA', (*bg.split(), sq.getchannel('A'))).resize((256, 256), Image.LANCZOS)
res.save(out, quality=90, method=6)
print('bush', im.size, '->', out)
