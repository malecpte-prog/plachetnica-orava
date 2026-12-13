/*
 * Prenos animácií Quaternius UAL1/UAL2 (CC0, kostra UE Mannequin v T-póze) na postavu MakeHuman (rig game_engine, A-póza).
 * Kosti majú rovnaké mená (až na Head/head, root/Root). Pre každú kosť sa kľudová póza cieľa „ohne“ tak, aby kosť mierila
 * rovnakým smerom ako v zdroji (len švih, bez krútenia), a potom platí: svet_cieľ(t) = svet_zdroj(t) · C, C = svet_zdroj0⁻¹ · svet_cieľ0'.
 * Lokálne otočenie = svet_rodiča⁻¹ · svet. Len otáčanie, 30 snímok/s.
 * Použitie: node mh_anims.mjs <postava.glb> <UAL1.glb> <UAL2.glb> <out.glb>
 */
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { resample, prune, dedup } from '@gltf-transform/functions';
import fs from 'fs';

const CLIPS = {
  idle: [1, 'Idle_Loop'], walk: [1, 'Walk_Loop'], run: [1, 'Jog_Fwd_Loop'], sprint: [1, 'Sprint_Loop'],
  swimIdle: [1, 'Swim_Idle_Loop'], swim: [1, 'Swim_Fwd_Loop'], jumpStart: [1, 'Jump_Start'], jumpAir: [1, 'Jump_Loop'], jumpLand: [1, 'Jump_Land'],
  sit: [1, 'Sitting_Idle_Loop'], drive: [1, 'Driving_Loop'], crouch: [1, 'Crouch_Idle_Loop'], climb: [2, 'ClimbUp_1m'],
  rail: [2, 'Idle_Rail_Loop'], wave: [2, 'Idle_Rail_Call'], look: [1, 'Idle_Talking_Loop'],
};
const CHILD = {
  pelvis: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'head',
  thigh: 'calf', calf: 'foot', foot: 'ball', clavicle: 'upperarm', upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01',
  thumb_01: 'thumb_02', thumb_02: 'thumb_03', index_01: 'index_02', index_02: 'index_03', middle_01: 'middle_02', middle_02: 'middle_03',
  ring_01: 'ring_02', ring_02: 'ring_03', pinky_01: 'pinky_02', pinky_02: 'pinky_03',
};
const childOf = (n) => { const m = /^(.*)_([lr])$/.exec(n); if (m && CHILD[m[1]]) return CHILD[m[1]] + '_' + m[2]; return CHILD[n] ?? null; };
const key = (n) => n.toLowerCase();

// --- kvaternióny [x,y,z,w] ---
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (a) => [-a[0], -a[1], -a[2], a[3]];
const qnorm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const qrot = (q, v) => { const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q)); return [p[0], p[1], p[2]]; };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const swing = (a, b) => { a = norm(a); b = norm(b); const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; return qnorm([c[0], c[1], c[2], 1 + d]); };
const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map((x) => -x); d = -d; } if (d > 0.9995) return qnorm(a.map((x, i) => x + (b[i] - x) * t)); const th = Math.acos(d), s = Math.sin(th); return a.map((x, i) => (x * Math.sin((1 - t) * th) + b[i] * Math.sin(t * th)) / s); };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [tgtF, s1F, s2F, out] = process.argv.slice(2);

/** kostra: uzly, rodič, kľudové lokálne otočenie a poloha, svetové v kľude */
function skel(doc) {
  const nodes = doc.getRoot().listNodes(), parent = new Map();
  for (const n of nodes) for (const c of n.listChildren()) parent.set(c, n);
  const byKey = new Map(nodes.map((n) => [key(n.getName()), n]));
  const W0 = new Map(), P0 = new Map();
  const world = (n) => {
    if (W0.has(n)) return W0.get(n);
    const p = parent.get(n), r = n.getRotation(), t = n.getTranslation(), s = n.getScale();
    let q = r, pos = t;
    if (p) { const [pq, pp, ps] = world(p); q = qmul(pq, r); const tr = qrot(pq, t.map((x, i) => x * ps[i])); pos = pp.map((x, i) => x + tr[i]); W0.set(n, [q, pos, ps.map((x, i) => x * s[i])]); }
    else W0.set(n, [q, pos, s]);
    return W0.get(n);
  };
  for (const n of nodes) world(n);
  return { nodes, parent, byKey, W0 };
}

const T = await io.read(tgtF), ts = skel(T);
const out1 = new Document(); // výsledok: kópia kostry cieľa bez sietí
const tbones = [...ts.byKey.entries()].filter(([, n]) => !n.getMesh() && !n.getSkin());
const nn = new Map();
const scene = out1.createScene();
const buf = out1.createBuffer();
for (const [k, n] of tbones) nn.set(n, out1.createNode(n.getName()).setRotation(n.getRotation()).setTranslation(n.getTranslation()).setScale(n.getScale()));
for (const [, n] of tbones) { const p = ts.parent.get(n); if (p && nn.has(p)) nn.get(p).addChild(nn.get(n)); else scene.addChild(nn.get(n)); }

for (const [fi, F] of [[1, s1F], [2, s2F]]) {
  const S = await io.read(F), ss = skel(S);
  // korekcie C pre kosti cieľa
  const C = new Map(), A = new Map();
  const order = tbones.map(([, n]) => n).filter((n) => ss.byKey.has(key(n.getName())));
  const depth = (n) => { let d = 0, p = ts.parent.get(n); while (p) { d++; p = ts.parent.get(p); } return d; };
  order.sort((a, b) => depth(a) - depth(b));
  for (const tn of order) {
    const sn = ss.byKey.get(key(tn.getName())), ch = childOf(tn.getName());
    const tc = ch && ts.byKey.get(key(ch)), sc = ch && ss.byKey.get(key(ch));
    let a;
    if (tc && sc) {
      const dt = ts.W0.get(tc)[1].map((x, i) => x - ts.W0.get(tn)[1][i]), ds = ss.W0.get(sc)[1].map((x, i) => x - ss.W0.get(sn)[1][i]);
      a = swing(dt, ds);
    } else { const p = ts.parent.get(tn); a = A.get(p) ?? [0, 0, 0, 1]; }
    A.set(tn, a);
    const wt0 = qmul(a, ts.W0.get(tn)[0]);
    C.set(tn, qmul(qinv(ss.W0.get(sn)[0]), wt0));
  }
  for (const an of S.getRoot().listAnimations()) {
    const name = Object.entries(CLIPS).find(([, [f, u]]) => f === fi && u === an.getName())?.[0];
    if (!name) continue;
    // otočenie kostí zdroja v čase t
    const ch = new Map();
    let dur = 0;
    for (const c of an.listChannels()) if (c.getTargetPath() === 'rotation') { const s = c.getSampler(); ch.set(c.getTargetNode(), s); dur = Math.max(dur, s.getInput().getMax([])[0]); }
    const localAt = (n, t) => {
      const s = ch.get(n); if (!s) return n.getRotation();
      const ti = s.getInput().getArray(), v = s.getOutput().getArray(), k = ti.length;
      if (t <= ti[0]) return [...v.slice(0, 4)]; if (t >= ti[k - 1]) return [...v.slice((k - 1) * 4, k * 4)];
      let i = 0; while (ti[i + 1] < t) i++;
      const u = (t - ti[i]) / (ti[i + 1] - ti[i]);
      return s.getInterpolation() === 'STEP' ? [...v.slice(i * 4, i * 4 + 4)] : slerp([...v.slice(i * 4, i * 4 + 4)], [...v.slice(i * 4 + 4, i * 4 + 8)], u);
    };
    const nf = Math.max(2, Math.round(dur * 30) + 1), times = new Float32Array(nf), data = new Map(order.map((n) => [n, new Float32Array(nf * 4)]));
    for (let f = 0; f < nf; f++) {
      const t = (f / (nf - 1)) * dur; times[f] = t;
      const Ws = new Map();
      const wsrc = (n) => { if (Ws.has(n)) return Ws.get(n); const p = ss.parent.get(n); const q = p ? qmul(wsrc(p), localAt(n, t)) : localAt(n, t); Ws.set(n, q); return q; };
      const Wt = new Map();
      for (const tn of order) {
        const w = qmul(wsrc(ss.byKey.get(key(tn.getName()))), C.get(tn));
        Wt.set(tn, w);
        const p = ts.parent.get(tn), pw = Wt.get(p) ?? (p ? ts.W0.get(p)[0] : [0, 0, 0, 1]);
        let l = qnorm(qmul(qinv(pw), w));
        const d = data.get(tn);
        if (f > 0 && l[0] * d[f * 4 - 4] + l[1] * d[f * 4 - 3] + l[2] * d[f * 4 - 2] + l[3] * d[f * 4 - 1] < 0) l = l.map((x) => -x);
        d.set(l, f * 4);
      }
    }
    const a2 = out1.createAnimation(name);
    const inp = out1.createAccessor().setType('SCALAR').setArray(times).setBuffer(buf);
    for (const tn of order) {
      const smp = out1.createAnimationSampler().setInput(inp).setOutput(out1.createAccessor().setType('VEC4').setArray(data.get(tn)).setBuffer(buf)).setInterpolation('LINEAR');
      a2.addSampler(smp).addChannel(out1.createAnimationChannel().setTargetNode(nn.get(tn)).setTargetPath('rotation').setSampler(smp));
    }
    console.log('klip', name, '←', an.getName(), nf, 'snímok');
  }
}
await out1.transform(resample({ tolerance: 0.0005 }), prune({ keepLeaves: true }), dedup());
await io.write(out, out1);
console.log('ok', out, fs.statSync(out).size);
