# Čítanie vybraných súborov z veľkého vzdialeného ZIP (HTTP Range) bez stiahnutia celého archívu.
import struct, sys, urllib.request, zlib, json, os

def get(url, start, end):
    req = urllib.request.Request(url, headers={'Range': f'bytes={start}-{end}'})
    for k in range(5):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.read()
        except Exception as e:
            err = e
    raise err

def size(url):
    req = urllib.request.Request(url, method='HEAD')
    with urllib.request.urlopen(req, timeout=60) as r:
        return int(r.headers['Content-Length'])

def listing(url):
    n = size(url)
    tail = get(url, n - 65536 - 22, n - 1)
    i = tail.rfind(b'PK\x05\x06')
    cd_size, cd_off = struct.unpack('<II', tail[i + 12:i + 20])
    total = struct.unpack('<H', tail[i + 10:i + 12])[0]
    if cd_off == 0xFFFFFFFF or cd_size == 0xFFFFFFFF or total == 0xFFFF:
        j = tail.rfind(b'PK\x06\x06')
        total, cd_size, cd_off = struct.unpack('<QQQ', tail[j + 32:j + 56])
    cd = get(url, cd_off, cd_off + cd_size - 1)
    out = []
    p = 0
    while p < len(cd) and cd[p:p + 4] == b'PK\x01\x02':
        meth, = struct.unpack('<H', cd[p + 10:p + 12])
        csize, usize = struct.unpack('<II', cd[p + 20:p + 28])
        nl, el, cl = struct.unpack('<HHH', cd[p + 28:p + 34])
        loff, = struct.unpack('<I', cd[p + 42:p + 46])
        name = cd[p + 46:p + 46 + nl].decode('utf-8', 'replace')
        ex = cd[p + 46 + nl:p + 46 + nl + el]
        q = 0
        while q + 4 <= len(ex):
            hid, hl = struct.unpack('<HH', ex[q:q + 4])
            if hid == 1:
                vals = []; r = q + 4
                if usize == 0xFFFFFFFF: usize, = struct.unpack('<Q', ex[r:r + 8]); r += 8
                if csize == 0xFFFFFFFF: csize, = struct.unpack('<Q', ex[r:r + 8]); r += 8
                if loff == 0xFFFFFFFF: loff, = struct.unpack('<Q', ex[r:r + 8]); r += 8
            q += 4 + hl
        out.append({'name': name, 'meth': meth, 'csize': csize, 'usize': usize, 'off': loff})
        p += 46 + nl + el + cl
    return out

def extract(url, e, dest):
    h = get(url, e['off'], e['off'] + 29)
    nl, el = struct.unpack('<HH', h[26:30])
    start = e['off'] + 30 + nl + el
    data = get(url, start, start + e['csize'] - 1)
    if e['meth'] == 8:
        data = zlib.decompress(data, -15)
    elif e['meth'] != 0:
        raise Exception('metóda %d' % e['meth'])
    with open(dest, 'wb') as f:
        f.write(data)

if __name__ == '__main__':
    cmd, url = sys.argv[1], sys.argv[2]
    if cmd == 'list':
        L = listing(url)
        json.dump(L, open(sys.argv[3], 'w'))
        print(len(L), 'súborov')
