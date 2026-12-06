"""
Zvuky hry z nahrávok Freesound s licenciou CC0 (voľné dielo, bez povinného uvedenia autora – zdroje sú aj tak
zapísané v src/assets/sound/ZDROJE.md). Skript z nahrávok vyrobí:
  - slučky (loop): úsek nahrávky, koniec plynule prelnutý do začiatku, vyrovnaná hlasitosť,
  - krátke zvuky (one-shot): jednotlivé údery/šplechy nájdené podľa nábehu hlasitosti, uložené za sebou v jednom súbore
    a ich polohy v sounds.json.
Výstup: src/assets/sound/*.ogg (Vorbis mono 44,1 kHz – bez medzery na začiatku ako pri mp3, takže slučky neklikajú).
Použitie: python3 tools/sound/build.py <priečinok so stiahnutými náhľadmi <id>.mp3>
"""
import json, os, subprocess, sys
import numpy as np

SR = 44100
SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'assets', 'sound')

# názov: (freesound id, začiatok s, dĺžka s, cieľová hlasitosť RMS dBFS, popis)
LOOPS = {
    'lap':     (637206, 4, 30, -20, 'šplechot vĺn o trup lode, ťukanie (stojaca loď)'),
    'lap2':    (528067, 0, 20, -22, 'šplechot vody na jazere'),
    'bow':     (360631, 2, 36, -20, 'vlna pri prove 8 m plachetnice'),
    'sail':    (460061, 20, 40, -22, 'plachetnica v plavbe: plachty, laná, vŕzganie'),
    'wind':    (321412, 2, 50, -20, 'vietor na otvorenej pláni, nárazy'),
    'windHi':  (405601, 0, 40, -20, 'silný vietor, vytie'),
    'rig':     (360633, 2, 44, -20, 'silnejší vietor v prístave, hrkotanie lanovia a stožiarov'),
    'flap':    (448975, 0, 21, -18, 'trepotanie látky (plachta vo vetre)'),
    'outIdle': (454201, 8, 28, -18, 'motorový čln, nízke otáčky, bublanie'),
    'outHi':   (637744, 10, 36, -18, 'prívesný motor, plná rýchlosť (na palube)'),
    'diesel':  (264864, 4, 20, -20, 'lodný diesel Volvo Penta MD22 (pomocný motor plachetnice)'),
    'ferry':   (344948, 2, 30, -20, 'motor a vibrácie trajektu (MP Orava)'),
    'creak':   (145721, 2, 40, -26, 'vŕzganie úväzného lana'),
}
# názov: (id, začiatok, dĺžka úseku na hľadanie, max. počet, dĺžka jedného s, hlasitosť dBFS špičky, popis)
SHOTS = {
    'splash': (637974, 0, 13.5, 6, 0.9, -3, 'šplechy a údery vody'),
    'bump':   (506688, 0, 10, 4, 1.0, -3, 'loď narazí o mólo'),
    'knock':  (637206, 0, 41, 6, 0.5, -6, 'ťuknutie vlny o trup'),
}
# jednotlivé zvuky: (id, začiatok, dĺžka, špička dBFS, popis)
SINGLE = {
    'chain':   (347837, 0.3, 4.5, -4, 'kotevná reťaz'),
    'horn':    (441223, 0, 6, -3, 'lodná siréna (MP Orava)'),
    'airhorn': (414208, 0, 1.6, -4, 'klaksón (štart regaty)'),
}

def load(sid):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', os.path.join(SRC, f'{sid}.mp3'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)

def save(name, x, q=3):
    x = np.clip(x, -1, 1).astype(np.float32)
    p = os.path.join(OUT, name + '.ogg')
    subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', str(q), p], input=x.tobytes(), check=True)
    return os.path.getsize(p)

def hp(x, f=30):
    # jednoduchá horná priepusť (odstráni jednosmernú zložku a dunenie)
    a = np.exp(-2 * np.pi * f / SR); y = np.empty_like(x); prev_x = prev_y = 0.0
    for i in range(len(x)):
        prev_y = a * (prev_y + x[i] - prev_x); prev_x = x[i]; y[i] = prev_y
    return y

def make_loop(x, start, length, xf=1.5):
    s, n, m = int(start * SR), int(length * SR), int(xf * SR)
    seg = x[s:s + n + m].copy()
    if len(seg) < n + m: raise SystemExit('krátka nahrávka')
    t = np.linspace(0, np.pi / 2, m)
    out = seg[:n].copy()
    out[:m] = seg[:m] * np.sin(t) + seg[n:n + m] * np.cos(t)  # koniec plynule prechádza do začiatku
    return out

def rms_db(x): return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)

def onsets(x, maxn, mind):
    w = int(0.01 * SR); e = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, 'same'))
    thr = np.percentile(e, 60) * 3
    idx, last = [], -1e9
    order = np.argsort(-e[::w]) * w
    for i in order:
        if e[i] < thr: break
        if all(abs(i - j) > mind * SR for j in idx):
            idx.append(i)
        if len(idx) >= maxn: break
    # nábeh: posun späť na začiatok úderu
    res = []
    for i in sorted(idx):
        j = i
        while j > 0 and e[j] > e[i] * 0.15 and i - j < 0.15 * SR: j -= w
        res.append(max(0, j))
    return res

os.makedirs(OUT, exist_ok=True)
meta, total = {'loops': {}, 'shots': {}}, 0
for name, (sid, st, ln, db, _) in LOOPS.items():
    y = make_loop(hp(load(sid)), st, ln)
    y *= 10 ** ((db - rms_db(y)) / 20)
    pk = np.abs(y).max()
    if pk > 0.98: y *= 0.98 / pk
    total += save(name, y)
    meta['loops'][name] = round(len(y) / SR, 3)
for name, (sid, st, ln, mx, d, db, _) in SHOTS.items():
    x = hp(load(sid))[int(st * SR):int((st + ln) * SR)]
    parts, offs, pos = [], [], 0.0
    for o in onsets(x, mx, d * 0.9):
        p = x[o:o + int(d * SR)].copy()
        fo = int(0.15 * SR); p[-fo:] *= np.linspace(1, 0, fo); p[:64] *= np.linspace(0, 1, 64)
        p *= 10 ** (db / 20) / (np.abs(p).max() + 1e-9)
        parts.append(np.concatenate([p, np.zeros(int(0.05 * SR))]))
        offs.append([round(pos, 3), round(len(p) / SR, 3)])
        pos += len(parts[-1]) / SR
    total += save(name, np.concatenate(parts), 4)
    meta['shots'][name] = offs
for name, (sid, st, ln, db, _) in SINGLE.items():
    x = hp(load(sid))[int(st * SR):int((st + ln) * SR)].copy()
    fo = int(0.3 * SR); x[-fo:] *= np.linspace(1, 0, fo); x[:64] *= np.linspace(0, 1, 64)
    x *= 10 ** (db / 20) / (np.abs(x).max() + 1e-9)
    total += save(name, x, 4)
    meta['shots'][name] = [[0, round(len(x) / SR, 3)]]
json.dump(meta, open(os.path.join(OUT, 'sounds.json'), 'w'), indent=1)
# zdroje
lines = ['# Zdroje zvukov', '', 'Všetky nahrávky sú z [Freesound](https://freesound.org) s licenciou **CC0 1.0** (voľné dielo). Upravené skriptom `tools/sound/build.py`.', '', '| súbor | Freesound | popis |', '|---|---|---|']
for name, v in {**LOOPS, **SHOTS, **SINGLE}.items():
    lines.append(f'| {name}.ogg | [{v[0]}](https://freesound.org/s/{v[0]}/) | {v[-1]} |')
open(os.path.join(OUT, 'ZDROJE.md'), 'w').write('\n'.join(lines) + '\n')
print('spolu', round(total / 1024), 'kB')
