# Hľadanie začiatku deflate bloku uprostred prúdu (bez znalosti predošlých 32 kB).
import zlib, numpy as np

def shifted(buf, s):
    a = np.frombuffer(buf, dtype=np.uint8).astype(np.uint16)
    if s == 0:
        return bytes(buf)
    b = (a[:-1] >> s) | ((a[1:] << (8 - s)) & 0xFF)
    return b.astype(np.uint8).tobytes()

DICT = b'\0' * 32768

def try_at(sh, p, probe=400_000):
    d = zlib.decompressobj(-15, zdict=DICT)
    try:
        out = d.decompress(sh[p:p + probe], 4_000_000)
    except zlib.error:
        return 0
    return len(out)

def find_block(buf, start=0, span=200_000, need=600_000):
    """vráti (bajt, bit) prvého miesta, odkiaľ sa dá dekódovať aspoň `need` bajtov"""
    win = buf[start:start + span + 500_000]
    shs = [shifted(win, s) for s in range(8)]
    for p in range(0, span):
        for s in range(8):
            # rýchly filter: BFINAL=0 a BTYPE=10 (dynamický Huffman) → bity 1..2 = 0b10 → (x>>1)&3 == 2
            x = shs[s][p]
            if (x & 1) != 0 or ((x >> 1) & 3) != 2:
                continue
            n = try_at(shs[s], p)
            if n >= need:
                return start + p, s
    return None

def inflate_from(buf, pos, s, limit=None):
    sh = shifted(buf[pos:], s)
    d = zlib.decompressobj(-15, zdict=DICT)
    out = d.decompress(sh) if limit is None else d.decompress(sh, limit)
    return out, d

# Presné zarovnanie: pred prúd vložíme malé „pevné“ bloky tak, aby hranice bajtov
# pôvodného prúdu zostali na hraniciach bajtov (kvôli nekomprimovaným blokom).
A_BITS = [0, 1, 0] + [0] * 7                      # prázdny pevný blok (10 b)
B_BITS = [0, 1, 0] + [1, 1, 0, 0, 1, 0, 0, 0, 0] + [0] * 7  # blok s 1 literálom (19 b, 1 bajt výstupu)

def prefix_for(s):
    for b in range(0, 8):
        for a in range(0, 8):
            if (a * 10 + b * 19) % 8 == s and a + b > 0:
                return A_BITS * a + B_BITS * b, b
    raise ValueError

def aligned_stream(buf, p, s):
    bits, extra = prefix_for(s)
    m = (len(bits) - s) // 8
    out = bytearray()
    for i in range(m):
        v = 0
        for k in range(8):
            v |= bits[i * 8 + k] << k
        out.append(v)
    v = buf[p] & (0xFF << s) & 0xFF
    for k in range(s):
        v |= bits[m * 8 + k] << k
    out.append(v)
    out += buf[p + 1:]
    return bytes(out), extra

def inflate_aligned(buf, p, s, limit=0):
    st, extra = aligned_stream(buf, p, s)
    d = zlib.decompressobj(-15, zdict=DICT)
    out = d.decompress(st, limit) if limit else d.decompress(st)
    return out[extra:], d
