# Prúdové rozbalenie začiatku archívu DMR 5.0 a uloženie len dlaždíc Oravy.
import numpy as np, zlib, urllib.request, sys, time, concurrent.futures as cf
url = 'https://opendata.skgeodesy.sk/static/LLS/DMR5/DMR5_0_sjtsk03_bpv.zip'
START = 211
wd = sys.argv[1]
off = np.load(wd + '/off.npy'); cnt = np.load(wd + '/cnt.npy')
r0, r1, c0, c1 = map(int, open(wd + '/need_rc.txt').read().split())
O = off[r0:r1 + 1, c0:c1 + 1].astype(np.int64).ravel(); C = cnt[r0:r1 + 1, c0:c1 + 1].astype(np.int64).ravel()
order = np.argsort(O); Os = O[order]; Cs = C[order]
dest = np.zeros_like(O); dest[order] = np.concatenate([[0], np.cumsum(Cs)[:-1]])
D = dest[order]
buf = bytearray(int(C.sum()))
END = int((Os + Cs).max())
CH = 32 * 1024 * 1024
def fetch(i):
    a = START + i * CH
    for k in range(8):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'Range': f'bytes={a}-{a + CH - 1}'}), timeout=600).read()
        except Exception as e:
            time.sleep(3 + k * 5); err = e
    raise err
d = zlib.decompressobj(-15)
pos = 0; t0 = time.time(); i = 0; done = False
with cf.ThreadPoolExecutor(6) as ex:
    futs = {j: ex.submit(fetch, j) for j in range(6)}
    nxt = 6
    while not done:
        data = futs.pop(i).result(); futs[nxt] = ex.submit(fetch, nxt); nxt += 1; i += 1
        out = d.decompress(data)
        a, b = pos, pos + len(out)
        k0 = max(0, np.searchsorted(Os, a, 'right') - 1); k1 = np.searchsorted(Os, b, 'left')
        for k in range(k0, k1):
            s = max(a, Os[k]); e = min(b, Os[k] + Cs[k])
            if e > s:
                buf[D[k] + (s - Os[k]):D[k] + (e - Os[k])] = out[s - a:e - a]
        pos = b
        if i % 10 == 0:
            el = time.time() - t0
            print(f'{i * CH / 1e9:.2f} GB stiahnuté, rozbalené {pos / 1e9:.2f}/{END / 1e9:.2f} GB, {i * CH / el / 1e6:.1f} MB/s', flush=True)
        if pos >= END:
            done = True
    for f in futs.values(): f.cancel()
open(wd + '/tiles.bin', 'wb').write(buf)
np.save(wd + '/tiles_dest.npy', dest.reshape(r1 - r0 + 1, c1 - c0 + 1)); np.save(wd + '/tiles_cnt.npy', C.reshape(r1 - r0 + 1, c1 - c0 + 1))
print('HOTOVO', time.time() - t0, flush=True)
