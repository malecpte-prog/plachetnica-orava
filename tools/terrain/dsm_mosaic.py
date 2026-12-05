# Dlaždice DMP 1.0 (ETRS89-TM34, LZW float32 128×128) → mozaika 1 m
import numpy as np, imagecodecs, json, sys
wd = sys.argv[1]
r0, r1, c0, c1 = map(int, open(wd + '/need_rc.txt').read().split())
g = json.load(open(wd + '/geo.json'))
dest = np.load(wd + '/tiles_dest.npy'); cnt = np.load(wd + '/tiles_cnt.npy')
buf = open(wd + '/tiles.bin', 'rb').read()
nr, nc = dest.shape; TS = 128
M = np.full((nr * TS, nc * TS), np.nan, np.float32)
for r in range(nr):
    for c in range(nc):
        a = int(dest[r, c]); n = int(cnt[r, c])
        if n == 0: continue
        t = np.frombuffer(imagecodecs.lzw_decode(buf[a:a + n]), dtype='<f4')[:TS * TS].reshape(TS, TS)
        M[r * TS:(r + 1) * TS, c * TS:(c + 1) * TS] = t
M[M > 1e30] = np.nan
print('mozaika', M.shape, np.nanmin(M), np.nanmax(M), 'nan', np.isnan(M).mean())
E0 = g['tp'][3] + c0 * TS; N0 = g['tp'][4] - r0 * TS
np.save(wd + '/dsm_mosaic.npy', M); json.dump({'E0': E0, 'N0': N0}, open(wd + '/dsm_mosaic.json', 'w'))
