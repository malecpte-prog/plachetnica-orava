import sys, struct; sys.path.insert(0, sys.argv[1])
import rzip
from dfl import *
url = 'https://opendata.skgeodesy.sk/static/INSPIRE/Elevation/DSM1_0_etrs89-tm34_h.zip'
off, csize, usize = 136, 144463368687, 149281250652
h = rzip.get(url, off, off + 29)
nl, el = struct.unpack('<HH', h[26:30]); ds = off + 30 + nl + el
print('data start', ds)
head = rzip.get(url, ds, ds + 4_000_000)
import zlib
hd = zlib.decompressobj(-15).decompress(head, 200000)
open('head_out.bin', 'wb').write(hd)
print('hlavička', hd[:16].hex())
T = 100_000_000
tail = rzip.get(url, ds + csize - T, ds + csize - 1)
open('tail.bin', 'wb').write(tail)
r = find_block(tail, 0, 300000, need=150000); print('blok', r)
out, d = inflate_aligned(tail, *r)
print('rozbalené', len(out), 'eof', d.eof)
open('tail_out.bin', 'wb').write(out)
open('meta.txt', 'w').write(f'{ds} {csize} {usize} {len(out)}')
