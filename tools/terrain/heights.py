# Dlaždice DMR 5.0 (LZW, float32 128×128) → mozaika 1 m v S-JTSK → mriežka v herných súradniciach.
import numpy as np, imagecodecs, pyproj, json, sys
wd = sys.argv[1]; HS = float(sys.argv[2])  # krok výsledku [m]
r0, r1, c0, c1 = map(int, open(wd + '/need_rc.txt').read().split())
dest = np.load(wd + '/tiles_dest.npy'); cnt = np.load(wd + '/tiles_cnt.npy')
buf = open(wd + '/tiles.bin', 'rb').read()
nr, nc = dest.shape; TS = 128
M = np.full((nr * TS, nc * TS), np.nan, np.float32)
for r in range(nr):
    for c in range(nc):
        a = int(dest[r, c]); n = int(cnt[r, c])
        t = np.frombuffer(imagecodecs.lzw_decode(buf[a:a + n]), dtype='<f4')[:TS * TS].reshape(TS, TS)
        M[r * TS:(r + 1) * TS, c * TS:(c + 1) * TS] = t
M[M > 1e30] = np.nan
print('mozaika', M.shape, np.nanmin(M), np.nanmax(M), 'nan', np.isnan(M).mean())
X0, Y0 = -594413.0 + c0 * TS, -1132310.0 - r0 * TS  # ľavý horný roh mozaiky (E, N)
np.save(wd + '/dmr_mosaic.npy', M); json.dump({'E0': X0, 'N0': Y0}, open(wd + '/dmr_mosaic.json', 'w'))
