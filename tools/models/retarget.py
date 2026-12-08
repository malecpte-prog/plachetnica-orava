"""
Prenos animácií Quaternius Universal Animation Library (CC0, kostra „DEF-…“) na kostru Microsoft Rocketbox (Bip01).
Bez Blendera, len numpy:  python retarget.py <zdroj.glb> <postava_rocketbox.glb> <výstupný priečinok> Klip[=meno] ...

Postup (s ohľadom na rozdielnu základnú pózu):
  1. Rg = otočenie sveta zdroja na svet cieľa (smer pohľadu podľa chodidla, hore podľa panva → hlava).
  2. Základná póza cieľa sa „ohne“ do základnej pózy zdroja: každá kosť s dieťaťom sa natočí tak, aby mierila
     rovnakým smerom ako zodpovedajúca kosť zdroja (len švih, bez krútenia) → Rw_t0.
  3. Pre každú kosť konštanta C = Rw_s0⁻¹ · Rg⁻¹ · Rw_t0, v každom snímku Rw_t = Rg · Rw_s(t) · C,
     miestne otočenie = (svetové otočenie rodiča)⁻¹ · Rw_t.
Výstup: anim_m_<meno>.glb – len otočenia namapovaných kostí (posun panvy riadi hra), 30 snímok/s.
"""
import json, struct, sys, os
import numpy as np

MAP = {
    'DEF-hips': 'Bip01 Pelvis', 'DEF-spine.001': 'Bip01 Spine', 'DEF-spine.002': 'Bip01 Spine1', 'DEF-spine.003': 'Bip01 Spine2',
    'DEF-neck': 'Bip01 Neck', 'DEF-head': 'Bip01 Head',
}
for s, t in (('L', 'L'), ('R', 'R')):
    MAP.update({f'DEF-shoulder.{s}': f'Bip01 {t} Clavicle', f'DEF-upper_arm.{s}': f'Bip01 {t} UpperArm', f'DEF-forearm.{s}': f'Bip01 {t} Forearm',
                f'DEF-hand.{s}': f'Bip01 {t} Hand', f'DEF-thigh.{s}': f'Bip01 {t} Thigh', f'DEF-shin.{s}': f'Bip01 {t} Calf',
                f'DEF-foot.{s}': f'Bip01 {t} Foot', f'DEF-toe.{s}': f'Bip01 {t} Toe0'})
# smer kosti: kosť → jej dieťa (na oboch kostrách)
CHILD = {'Bip01 Pelvis': 'Bip01 Spine', 'Bip01 Spine': 'Bip01 Spine1', 'Bip01 Spine1': 'Bip01 Spine2', 'Bip01 Spine2': 'Bip01 Neck',
         'Bip01 Neck': 'Bip01 Head'}
for t in 'LR':
    CHILD.update({f'Bip01 {t} Clavicle': f'Bip01 {t} UpperArm', f'Bip01 {t} UpperArm': f'Bip01 {t} Forearm', f'Bip01 {t} Forearm': f'Bip01 {t} Hand',
                  f'Bip01 {t} Thigh': f'Bip01 {t} Calf', f'Bip01 {t} Calf': f'Bip01 {t} Foot', f'Bip01 {t} Foot': f'Bip01 {t} Toe0'})
# Universal Animation Library 2 má kostru ako UE (pelvis, spine_01, upperarm_l …)
MAP2 = {'pelvis': 'Bip01 Pelvis', 'spine_01': 'Bip01 Spine', 'spine_02': 'Bip01 Spine1', 'spine_03': 'Bip01 Spine2', 'neck_01': 'Bip01 Neck', 'Head': 'Bip01 Head'}
for s_, t in (('l', 'L'), ('r', 'R')):
    MAP2.update({f'clavicle_{s_}': f'Bip01 {t} Clavicle', f'upperarm_{s_}': f'Bip01 {t} UpperArm', f'lowerarm_{s_}': f'Bip01 {t} Forearm',
                 f'hand_{s_}': f'Bip01 {t} Hand', f'thigh_{s_}': f'Bip01 {t} Thigh', f'calf_{s_}': f'Bip01 {t} Calf',
                 f'foot_{s_}': f'Bip01 {t} Foot', f'ball_{s_}': f'Bip01 {t} Toe0'})
INV = {v: k for k, v in MAP.items()}


def load(p):
    b = open(p, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    off = 20 + n
    bin_ = b''
    if off < len(b):
        ln = struct.unpack('<I', b[off:off + 4])[0]
        bin_ = b[off + 8:off + 8 + ln]
    return j, bin_


def acc(j, bin_, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    nc = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    assert a['componentType'] == 5126
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(bin_, dtype=np.float32, count=a['count'] * nc, offset=o).reshape(a['count'], nc)


# --- kvaternióny [x, y, z, w] ---
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])
def qinv(a): return np.array([-a[0], -a[1], -a[2], a[3]])
def qrot(q, v):
    p = qmul(qmul(q, np.array([v[0], v[1], v[2], 0.0])), qinv(q))
    return p[:3]
def qfrom(u, v):
    u = u / np.linalg.norm(u); v = v / np.linalg.norm(v)
    c = np.cross(u, v); d = np.dot(u, v)
    if d < -0.9999:
        ax = np.cross(u, [1, 0, 0])
        if np.linalg.norm(ax) < 1e-3: ax = np.cross(u, [0, 1, 0])
        ax /= np.linalg.norm(ax)
        return np.array([ax[0], ax[1], ax[2], 0.0])
    q = np.array([c[0], c[1], c[2], 1 + d])
    return q / np.linalg.norm(q)
def qmat(m):
    # rotácia z ortonormálnej matice 3×3
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, 0.25 * s]
    else:
        i = int(np.argmax([m[0, 0], m[1, 1], m[2, 2]]))
        if i == 0:
            s = np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
            q = [0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
        elif i == 1:
            s = np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
            q = [(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
        else:
            s = np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
            q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s]
    q = np.array(q)
    return q / np.linalg.norm(q)
def slerp(a, b, t):
    d = np.dot(a, b)
    if d < 0: b = -b; d = -d
    if d > 0.9995: q = a + (b - a) * t
    else:
        th = np.arccos(d); q = (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)
    return q / np.linalg.norm(q)


class Skel:
    def __init__(self, j):
        self.n = j['nodes']
        self.par = {}
        for i, n in enumerate(self.n):
            for c in n.get('children', []): self.par[c] = i
        self.idx = {n.get('name'): i for i, n in enumerate(self.n)}
        self.order = []
        roots = j['scenes'][0]['nodes']
        st = list(roots)
        while st:
            i = st.pop(0); self.order.append(i); st.extend(self.n[i].get('children', []))
        self.rest_q = [np.array(n.get('rotation', [0, 0, 0, 1]), float) for n in self.n]
        self.rest_t = [np.array(n.get('translation', [0, 0, 0]), float) for n in self.n]
        self.rest_s = [np.array(n.get('scale', [1, 1, 1]), float) for n in self.n]

    def fk(self, lq=None, lt=None):
        """svetové otočenia a polohy (mierka sa uplatní na polohy detí)"""
        lq = lq or self.rest_q; lt = lt or self.rest_t
        W = {}; P = {}; S = {}
        for i in self.order:
            p = self.par.get(i)
            if p is None:
                W[i] = lq[i]; P[i] = lt[i]; S[i] = self.rest_s[i]
            else:
                W[i] = qmul(W[p], lq[i]); P[i] = P[p] + qrot(W[p], S[p] * lt[i]); S[i] = S[p] * self.rest_s[i]
        return W, P


def basis(P, idx, hips, head, foot, toe):
    up = P[idx[head]] - P[idx[hips]]; up /= np.linalg.norm(up)
    f = P[idx[toe]] - P[idx[foot]]; f -= up * np.dot(f, up); f /= np.linalg.norm(f)
    r = np.cross(up, f)
    return np.stack([r, up, f], axis=1)


def sample(j, bin_, anim, sk, t):
    lq = list(sk.rest_q); lt = list(sk.rest_t)
    for ch in anim['channels']:
        path = ch['target']['path']
        if path not in ('rotation', 'translation'): continue
        smp = anim['samplers'][ch['sampler']]
        T = acc(j, bin_, smp['input'])[:, 0]; V = acc(j, bin_, smp['output'])
        k = int(np.searchsorted(T, t, side='right')) - 1
        k = max(0, min(k, len(T) - 2)) if len(T) > 1 else 0
        if len(T) == 1: v = V[0].astype(float)
        else:
            u = float(np.clip((t - T[k]) / max(T[k + 1] - T[k], 1e-6), 0, 1))
            v = slerp(V[k].astype(float), V[k + 1].astype(float), u) if path == 'rotation' else V[k] * (1 - u) + V[k + 1] * u
        (lq if path == 'rotation' else lt)[ch['target']['node']] = np.array(v, float)
    return lq, lt


def retarget(src, tgt, outdir, clips, fps=30):
    sj, sb = load(src); tj, _ = load(tgt)
    S = Skel(sj); T = Skel(tj)
    global INV
    ual2 = 'pelvis' in S.idx
    INV = {v: k for k, v in (MAP2 if ual2 else MAP).items()}
    Ws0, Ps0 = S.fk(); Wt0, Pt0 = T.fk()
    Bs = basis(Ps0, S.idx, INV['Bip01 Pelvis'], INV['Bip01 Head'], INV['Bip01 L Foot'], INV['Bip01 L Toe0'])
    Bt = basis(Pt0, T.idx, 'Bip01 Pelvis', 'Bip01 Head', 'Bip01 L Foot', 'Bip01 L Toe0')
    Rg = qmat(Bt @ Bs.T)
    # 2. základná póza cieľa ohnutá do pózy zdroja (len švih kostí s dieťaťom)
    Wm = {}
    for i in T.order:
        name = T.n[i].get('name'); p = T.par.get(i)
        w = T.rest_q[i] if p is None else qmul(Wm[p], T.rest_q[i])
        if name in INV and name in CHILD and CHILD[name] in T.idx:
            sname = INV[name]; sc = INV[CHILD[name]]
            want = qrot(Rg, Ps0[S.idx[sc]] - Ps0[S.idx[sname]])
            ci = T.idx[CHILD[name]]
            have = qrot(w, T.rest_s[ci] * 0 + T.rest_t[ci])  # smer k dieťaťu v súradniciach kosti → svet
            w = qmul(qfrom(have, want), w)
        Wm[i] = w
    C = {}
    for tn, sn in INV.items():
        if tn in T.idx and sn in S.idx:
            C[tn] = qmul(qmul(qinv(Ws0[S.idx[sn]]), qinv(Rg)), Wm[T.idx[tn]])
    names = [n for n in T.idx if n in C]
    names.sort(key=lambda n: T.order.index(T.idx[n]))
    anims = {a['name']: a for a in sj['animations']}
    for spec in clips:
        cname, oname = (spec.split('=') + [None])[:2]
        oname = oname or cname
        a = anims[cname]
        dur = max(float(acc(sj, sb, sm['input'])[-1, 0]) for sm in a['samplers'])
        nf = max(2, int(round(dur * fps)) + 1)
        times = np.linspace(0, dur, nf)
        out = {n: [] for n in names}
        for t in times:
            lq, lt = sample(sj, sb, a, S, t)
            Ws, _ = S.fk(lq, lt)
            Wt = {}
            for i in T.order:
                nm = T.n[i].get('name'); p = T.par.get(i)
                if nm in C:
                    w = qmul(qmul(Rg, Ws[S.idx[INV[nm]]]), C[nm])
                    loc = w if p is None else qmul(qinv(Wt[p]), w)
                    out[nm].append(loc / np.linalg.norm(loc))
                    Wt[i] = w
                else:
                    Wt[i] = T.rest_q[i] if p is None else qmul(Wt[p], T.rest_q[i])
        # kvaternióny bez skokov znamienka
        for n in names:
            for k in range(1, len(out[n])):
                if np.dot(out[n][k], out[n][k - 1]) < 0: out[n][k] = -out[n][k]
        write(os.path.join(outdir, 'anim_m_' + oname + '.glb'), oname, times, names, out)
        print('ok', oname, nf, 'snímok', round(dur, 2), 's')


def write(path, name, times, names, out):
    blob = bytearray(); views = []; accs = []
    def add(arr, typ, mn=None, mx=None):
        arr = np.ascontiguousarray(arr, dtype=np.float32)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': arr.nbytes})
        blob.extend(arr.tobytes())
        a = {'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(arr), 'type': typ}
        if mn is not None: a['min'] = mn; a['max'] = mx
        accs.append(a)
        return len(accs) - 1
    ti = add(np.array(times).reshape(-1), 'SCALAR', [float(times[0])], [float(times[-1])])
    nodes = [{'name': n} for n in names]
    samplers = []; channels = []
    for k, n in enumerate(names):
        oi = add(np.array(out[n]), 'VEC4')
        samplers.append({'input': ti, 'output': oi, 'interpolation': 'LINEAR'})
        channels.append({'sampler': k, 'target': {'node': k, 'path': 'rotation'}})
    while len(blob) % 4: blob.append(0)
    j = {'asset': {'version': '2.0', 'generator': 'plachetnica retarget.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
         'nodes': nodes, 'animations': [{'name': name, 'samplers': samplers, 'channels': channels}],
         'buffers': [{'byteLength': len(blob)}], 'bufferViews': views, 'accessors': accs}
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(bytes(blob))


if __name__ == '__main__':
    retarget(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:])
