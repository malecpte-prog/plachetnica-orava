import * as THREE from 'three';
import { ENV_SHADOW_LAYER } from '../render/shadow';
import { AMB_GLSL, ENV_GLSL, ENV_SHADOW_GLSL, FOG_GLSL, FOG_U, shared } from '../core/materials';
import { cross, hash, hx, norm, sub } from '../core/math';
import { groundH } from './data';
import { DAM, DAM_PTS, faceD, type DamPt } from './damShape';

/*
 * Oravská priehrada – betónová gravitačná hrádza podľa fotiek a ortofota:
 * koruna s cestou, modré zábradlie, lampy (večer sa rozsvecujú postupne), konkávne vzdušné líce s tmavými šmuhami
 * a dilatačnými škárami, dva núdzové priepady s uzávermi pod mostom, z ktorých steká voda (pena, prúd do vývaru),
 * plošina rozvodne s transformátormi, červený portálový žeriav a kontajnery na strane jazera, múry vývaru
 * a koryto Oravy pod hrádzou. Budovy (elektráreň, vtokový objekt) kreslí buildings.ts.
 *
 * aK = (druh, s = poloha pozdĺž koruny [m] alebo −1, q = n − nD (odstup od vzdušného okraja) / naprieč priepadom,
 *       id: lampa č. / líce 1 návodné, 2 vzdušné / v = dĺžka toku vody)
 */
const CONC = 0, ROAD = 1, METAL = 2, LAMP = 3, CHUTE = 4, RIVER = 5, JET = 6;
const LAMP_S0 = 14, LAMP_DS = 30;
const RIVER_Y0 = 580.4;

class DB {
  p: number[] = []; n: number[] = []; c: number[] = []; k: number[] = [];
  tri(a: number[], b: number[], c: number[], col: number[], ka: number[], kb = ka, kc = ka) {
    const nn = norm(cross(sub(b, a), sub(c, a)));
    for (const [q, K] of [[a, ka], [b, kb], [c, kc]] as [number[], number[]][]) {
      this.p.push(q[0], q[1], q[2]); this.n.push(nn[0], nn[1], nn[2]); this.c.push(col[0], col[1], col[2]); this.k.push(K[0], K[1], K[2], K[3]);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: number[], ka: number[], kb = ka, kc = ka, kd = ka) {
    this.tri(a, b, c, col, ka, kb, kc); this.tri(a, c, d, col, ka, kc, kd);
  }
  /** kváder: stred spodku o, os u (jednotková, vo vodorovnej rovine), polovice dĺžky/šírky, výška */
  box(o: number[], u: number[], hu: number, hw: number, y0: number, y1: number, col: number[], K: number[], bottom = false) {
    const v = [-u[1], u[0]];
    const P = (a: number, b: number, y: number) => [o[0] + u[0] * a + v[0] * b, y, o[1] + u[1] * a + v[1] * b];
    const c = [[-hu, -hw], [hu, -hw], [hu, hw], [-hu, hw]];
    for (let i = 0; i < 4; i++) {
      const [a0, b0] = c[i], [a1, b1] = c[(i + 1) % 4];
      this.quad(P(a0, b0, y0), P(a1, b1, y0), P(a1, b1, y1), P(a0, b0, y1), col, K);
    }
    this.quad(P(-hu, -hw, y1), P(hu, -hw, y1), P(hu, hw, y1), P(-hu, hw, y1), col, K);
    if (bottom) this.quad(P(-hu, -hw, y0), P(hu, -hw, y0), P(hu, hw, y0), P(-hu, hw, y0), col, K);
  }
  /** múr pozdĺž lomenej čiary (x, z) s hrúbkou */
  wallLine(pts: number[][], th: number, y0: number, y1: number, col: number[]) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [(b[0] - a[0]) / L, (b[1] - a[1]) / L], L / 2 + th / 2, th / 2, y0, y1, col, [CONC, -1, 0, 0]);
    }
  }
}

const W = (p: DamPt, n: number, y: number) => [p.x + p.nx * n, y, p.z + p.nz * n];
const sAtX = (x: number) => { for (const p of DAM_PTS) if (p.x >= x) return p.s; return DAM_PTS[DAM_PTS.length - 1].s; };
const ptAtS = (s: number): DamPt => {
  let i = 0;
  while (i < DAM_PTS.length - 2 && DAM_PTS[i + 1].s < s) i++;
  const a = DAM_PTS[i], b = DAM_PTS[i + 1], t = Math.min(1, Math.max(0, (s - a.s) / Math.max(1e-6, b.s - a.s)));
  const L = (u: number, v: number) => u + (v - u) * t;
  const tx = L(a.tx, b.tx), tz = L(a.tz, b.tz), l = Math.hypot(tx, tz);
  return { x: L(a.x, b.x), z: L(a.z, b.z), tx: tx / l, tz: tz / l, nx: -tz / l, nz: tx / l, nL: L(a.nL, b.nL), nD: L(a.nD, b.nD), s };
};
/** výška vozovky (na koncoch pri svahu sleduje terén) */
const roadY = (p: DamPt, n = 0) => { const q = W(p, n, 0); return Math.max(DAM.road, groundH(q[0], q[2]) + 0.12); };

/** hladina Oravy pod hrádzou */
export const riverY = (z: number) => (z < 3890 ? RIVER_Y0 : z < 3950 ? RIVER_Y0 + (576.6 - RIVER_Y0) * ((z - 3890) / 60) : 576.6);

function build(): { geo: THREE.BufferGeometry; jets: number[][]; mist: number[][] } {
  const g = new DB();
  const conc = hx('#bdb9b0'), concD = hx('#a9a59b'), pave = hx('#9c998f'), blue = hx('#2f5fa8'), grey = hx('#5b6066');
  const red = hx('#b3352b'), dark = hx('#2c3236');
  const sEnd = DAM_PTS[DAM_PTS.length - 1].s;
  const sFace = sAtX(DAM.faceEnd), sS0 = sAtX(DAM.spill[0]), sS1 = sAtX(DAM.spill[1]);
  const step = 2;
  const inSpill = (s: number) => s > sS0 + 0.01 && s < sS1 - 0.01;
  // --- koruna: chodník k jazeru, vozovka, chodník po vode ---
  for (let s = 0; s < sEnd - 0.01; s += step) {
    const s1 = Math.min(sEnd, s + step), a = ptAtS(s), b = ptAtS(s1);
    const ya = roadY(a), yb = roadY(b);
    const cuts = (p: DamPt) => [p.nL, -3.6, 3.6, p.nD];
    const ca = cuts(a), cb = cuts(b);
    for (let j = 0; j < 3; j++) {
      const col = j === 1 ? dark : pave, kind = j === 1 ? ROAD : CONC, h = j === 1 ? 0 : 0.15;
      const K = (p: DamPt, n: number, ss: number) => [kind, ss, n - p.nD, 0];
      g.quad(W(a, ca[j], ya + h), W(b, cb[j], yb + h), W(b, cb[j + 1], yb + h), W(a, ca[j + 1], ya + h), col,
        K(a, ca[j], s), K(b, cb[j], s1), K(b, cb[j + 1], s1), K(a, ca[j + 1], s));
      if (h) for (const [na, nb] of [[ca[j], cb[j]], [ca[j + 1], cb[j + 1]]]) // obrubník
        g.quad(W(a, na, ya), W(b, nb, yb), W(b, nb, yb + h), W(a, na, ya + h), concD, K(a, na, s), K(b, nb, s1), K(b, nb, s1), K(a, na, s));
    }
    // cesta na brehu: bočné steny až do terénu (pod korunou nie je vzduch)
    if (s >= sFace - 2) for (const [na, nb] of [[a.nL, b.nL], [a.nD, b.nD]]) {
      const qa = W(a, na, 0), qb = W(b, nb, 0);
      g.quad(W(a, na, ya + 0.15), W(b, nb, yb + 0.15), W(b, nb, groundH(qb[0], qb[2]) - 1), W(a, na, groundH(qa[0], qa[2]) - 1), concD, [CONC, s, na - a.nD, 0]);
    }
    // návodné líce (zvislé, pod hladinou so zelenými riasami) – len na hrádzi, nie na ceste po brehu
    if (s < sFace) {
      const yb0 = 576;
      if (inSpill(s + 1)) {
        // pod mostom: mostovka, uzáver a prepadová hrana nižšie
        g.quad(W(a, a.nL, ya + 0.15), W(b, b.nL, yb + 0.15), W(b, b.nL, DAM.top), W(a, a.nL, DAM.top), conc, [CONC, s, a.nL - a.nD, 1]);
        g.quad(W(a, a.nL, DAM.top), W(b, b.nL, DAM.top), W(b, b.nD, DAM.top), W(a, a.nD, DAM.top), concD, [CONC, s, -4, 0]); // spodok mostovky
        g.quad(W(a, a.nL + 1.2, 597.7), W(b, b.nL + 1.2, 597.7), W(b, b.nL + 1.2, DAM.top), W(a, a.nL + 1.2, DAM.top), hx('#5e736c'), [METAL, -1, 0, 0]); // segmentový uzáver
        g.quad(W(a, a.nL, 597), W(b, b.nL, 597), W(b, b.nL, yb0), W(a, a.nL, yb0), conc, [CONC, s, a.nL - a.nD, 1]);
      } else {
        g.quad(W(a, a.nL, ya + 0.15), W(b, b.nL, yb + 0.15), W(b, b.nL, yb0), W(a, a.nL, yb0), conc, [CONC, s, a.nL - a.nD, 1], [CONC, s1, b.nL - b.nD, 1], [CONC, s1, b.nL - b.nD, 1], [CONC, s, a.nL - a.nD, 1]);
      }
      // vzdušná hrana koruny a konkávne líce
      g.quad(W(a, a.nD, ya + 0.15), W(b, b.nD, yb + 0.15), W(b, b.nD, DAM.top), W(a, a.nD, DAM.top), conc, [CONC, s, 0, 2], [CONC, s1, 0, 2], [CONC, s1, 0, 2], [CONC, s, 0, 2]);
      if (!inSpill(s + 1)) {
        const N = 12;
        for (let k = 0; k < N; k++) {
          const y0 = DAM.top - (k / N) * 27, y1 = DAM.top - ((k + 1) / N) * 27;
          g.quad(W(a, a.nD + faceD(y0), y0), W(b, b.nD + faceD(y0), y0), W(b, b.nD + faceD(y1), y1), W(a, a.nD + faceD(y1), y1), conc,
            [CONC, s, faceD(y0), 2], [CONC, s1, faceD(y0), 2], [CONC, s1, faceD(y1), 2], [CONC, s, faceD(y1), 2]);
        }
      }
    }
  }
  // --- núdzové priepady: dve polia, piliere, žľaby s lyžinou, voda ---
  const prof: number[][] = []; // [n − nD, y dna]
  prof.push([-12.9, 597], [-1.5, 597]);
  for (let y = 597; y > 584.2; y -= 1.2) prof.push([faceD(y), y]);
  const n1 = faceD(584);
  prof.push([n1, 584], [n1 + 1.6, 583.0], [n1 + 3.2, 582.7], [n1 + 4.6, 583.0], [n1 + 5.6, 583.6]);
  // dĺžka toku pozdĺž profilu
  const flowV: number[] = [0];
  for (let i = 1; i < prof.length; i++) flowV.push(flowV[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const sw = sS1 - sS0;
  const walls = [[0, 2], [sw / 2 - 1.1, sw / 2 + 1.1], [sw - 2, sw]].map(([a, b]) => [sS0 + a, sS0 + b]);
  const bays = [[sS0 + 2, sS0 + sw / 2 - 1.1], [sS0 + sw / 2 + 1.1, sS0 + sw - 2]];
  const jets: number[][] = [], mist: number[][] = [];
  const top = (i: number) => (prof[i][0] < 2 ? DAM.top : prof[i][1] + 2.6);
  for (const [wa, wb] of walls) {
    const A = ptAtS(wa), B = ptAtS(wb);
    for (let i = 0; i < prof.length - 1; i++) {
      const [na, ya] = prof[i], [nb, yb] = prof[i + 1];
      for (const P of [A, B]) g.quad(W(P, P.nD + na, 576), W(P, P.nD + nb, 576), W(P, P.nD + nb, top(i + 1)), W(P, P.nD + na, top(i)), conc, [CONC, P.s, na, 2]);
      g.quad(W(A, A.nD + na, top(i)), W(B, B.nD + na, top(i)), W(B, B.nD + nb, top(i + 1)), W(A, A.nD + nb, top(i + 1)), concD, [CONC, A.s, na, 0]);
      void ya; void yb;
    }
    const L = prof[prof.length - 1][0];
    g.quad(W(A, A.nD + L, 576), W(B, B.nD + L, 576), W(B, B.nD + L, top(prof.length - 1)), W(A, A.nD + L, top(prof.length - 1)), conc, [CONC, A.s, L, 2]);
  }
  bays.forEach(([ba, bb], bi) => {
    const A = ptAtS(ba), B = ptAtS(bb), wd = bb - ba;
    for (let i = 0; i < prof.length - 1; i++) {
      const [na, ya] = prof[i], [nb, yb] = prof[i + 1];
      g.quad(W(A, A.nD + na, ya), W(B, B.nD + na, ya), W(B, B.nD + nb, yb), W(A, A.nD + nb, yb), concD, [CONC, A.s, na, 0]);
      // voda: tenká vrstva nad dnom, od uzáveru po lyžinu
      const wa = i === 0 ? 0.6 : 0.35, wb = 0.35;
      const sA = 0.15, sB = wd - 0.15;
      const Pa = ptAtS(ba + sA), Pb = ptAtS(ba + sB);
      g.quad(W(Pa, Pa.nD + na, ya + wa), W(Pb, Pb.nD + na, ya + wa), W(Pb, Pb.nD + nb, yb + wb), W(Pa, Pa.nD + nb, yb + wb), [1, 1, 1],
        [CHUTE, sA, flowV[i], bi], [CHUTE, sB, flowV[i], bi], [CHUTE, sB, flowV[i + 1], bi], [CHUTE, sA, flowV[i + 1], bi]);
    }
    // koniec lyžiny (zvislá stena)
    const L = prof[prof.length - 1];
    g.quad(W(A, A.nD + L[0], L[1]), W(B, B.nD + L[0], L[1]), W(B, B.nD + L[0], 576), W(A, A.nD + L[0], 576), concD, [CONC, A.s, L[0], 2]);
    // prúd vody z lyžiny: balistická dráha, rozširuje sa a hrubne
    const M = ptAtS((ba + bb) / 2), v0 = 13.5, ang = 0.28;
    let vprev = flowV[flowV.length - 1];
    const ring = (t: number) => {
      const d = v0 * Math.cos(ang) * t, y = L[1] + 0.4 + v0 * Math.sin(ang) * t - 4.9 * t * t;
      const hw = (wd / 2 - 0.2) * (1 + 0.2 * t), th = 0.7 + 2.0 * t;
      return { d: L[0] + d, y, hw, th };
    };
    let prev = ring(0);
    for (let t = 0.12; ; t += 0.12) {
      const r = ring(t);
      const end = r.y < riverY(M.z) - 0.5;
      const P0 = (side: number, dy: number, q: typeof r) => { const P = ptAtS(M.s + side * q.hw); return W(P, P.nD + q.d, q.y + dy); };
      const vv = vprev + Math.hypot(r.d - prev.d, r.y - prev.y);
      const K = (u: number, v: number) => [JET, u, v, bi];
      g.quad(P0(-1, 0, prev), P0(1, 0, prev), P0(1, 0, r), P0(-1, 0, r), [1, 1, 1], K(0, vprev), K(wd, vprev), K(wd, vv), K(0, vv));
      g.quad(P0(-1, -prev.th, prev), P0(1, -prev.th, prev), P0(1, -r.th, r), P0(-1, -r.th, r), [1, 1, 1], K(0, vprev + 3), K(wd, vprev + 3), K(wd, vv + 3), K(0, vv + 3));
      for (const sd of [-1, 1]) g.quad(P0(sd, 0, prev), P0(sd, 0, r), P0(sd, -r.th, r), P0(sd, -prev.th, prev), [1, 1, 1], K(5, vprev), K(5, vv), K(9, vv), K(9, vprev));
      prev = r; vprev = vv;
      if (end) {
        const c = W(M, M.nD + r.d, 0);
        jets.push([c[0], c[2]]);
        mist.push([c[0], riverY(c[2]), c[2], wd]);
        break;
      }
    }
  });
  // --- plošina rozvodne (nad elektrárňou) s transformátormi a portálmi ---
  {
    const sa = sAtX(DAM.plat[0]), sb = sAtX(DAM.plat[1]);
    const edge: number[][] = [];
    for (let s = sa; s <= sb + 0.01; s += 3) { const p = ptAtS(s); const q = W(p, p.nD + faceD(589), 0); edge.push([q[0], q[2]]); }
    const zS = DAM.platZ, y = DAM.platY;
    for (let i = 0; i < edge.length - 1; i++) {
      const a = edge[i], b = edge[i + 1];
      g.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y, zS], [a[0], y, zS], concD, [CONC, -1, 0, 0]);
      g.quad([a[0], 576, zS], [b[0], 576, zS], [b[0], y, zS], [a[0], y, zS], conc, [CONC, -1, 0, 0]);
    }
    for (const a of [edge[0], edge[edge.length - 1]]) g.quad([a[0], 576, a[1]], [a[0], 576, zS], [a[0], y, zS], [a[0], y, a[1]], conc, [CONC, -1, 0, 0]);
    // transformátory s oranžovými izolátormi
    const tr = hx('#5d6266'), ins = hx('#d8662a'), steel = hx('#8d9296');
    const x0 = edge[0][0], x1 = edge[edge.length - 1][0];
    for (let i = 0; i < 4; i++) {
      const x = x0 + 9 + i * ((x1 - x0 - 18) / 3), z = zS - 5;
      g.box([x, z], [1, 0], 2.2, 1.6, y, y + 3.4, tr, [METAL, -1, 0, 0]);
      g.box([x, z + 1.75], [1, 0], 1.9, 0.12, y + 0.4, y + 3.0, hx('#4f5458'), [METAL, -1, 0, 0]); // rebrá chladiča
      for (let j = -1; j <= 1; j++) g.box([x + j * 1.2, z - 0.6], [1, 0], 0.18, 0.18, y + 3.4, y + 5.2, ins, [METAL, -1, 0, 0]);
    }
    // oceľové portály rozvodne
    for (const zz of [zS - 9, zS - 1.5]) {
      for (let x = x0 + 3; x <= x1 - 2; x += (x1 - x0 - 5) / 4) g.box([x, zz], [1, 0], 0.18, 0.18, y, y + 9, steel, [METAL, -1, 0, 0]);
      g.box([(x0 + x1) / 2, zz], [1, 0], (x1 - x0) / 2 - 2, 0.15, y + 8.6, y + 9, steel, [METAL, -1, 0, 0]);
    }
    for (let x = x0 + 3; x <= x1 - 2; x += (x1 - x0 - 5) / 4) g.box([x, zS - 5.25], [0, 1], 3.75, 0.12, y + 8.6, y + 8.9, steel, [METAL, -1, 0, 0]);
  }
  // --- zábradlie (modré) a lampy ---
  const rail = (nOf: (p: DamPt) => number, s0: number, s1: number) => {
    for (let s = s0; s < s1 - 0.01; s += 2.5) {
      const a = ptAtS(s), b = ptAtS(Math.min(s1, s + 2.5));
      const pa = W(a, nOf(a), 0), pb = W(b, nOf(b), 0), ya = roadY(a, nOf(a)) + 0.15, yb = roadY(b, nOf(b)) + 0.15;
      const L = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]), u = [(pb[0] - pa[0]) / L, (pb[2] - pa[2]) / L];
      g.box([pa[0], pa[2]], u, 0.05, 0.05, ya, ya + 1.15, blue, [METAL, s, nOf(a) - a.nD, 0]);
      for (const h of [1.1, 0.55]) {
        const c = [(pa[0] + pb[0]) / 2, (pa[2] + pb[2]) / 2];
        g.box(c, u, L / 2, 0.035, (ya + yb) / 2 + h - 0.04, (ya + yb) / 2 + h + 0.04, blue, [METAL, s, nOf(a) - a.nD, 0]);
      }
    }
  };
  rail((p) => p.nL + 0.25, 0, sEnd);
  rail((p) => p.nD - 0.25, 0, sEnd);
  let li = 0;
  for (let s = LAMP_S0; s < sEnd - 4; s += LAMP_DS, li++) {
    const p = ptAtS(s), y = roadY(p, p.nD), o = W(p, p.nD - 0.55, 0), h = y + 8;
    g.box([o[0], o[2]], [p.tx, p.tz], 0.09, 0.09, y, h + 0.2, grey, [METAL, s, -0.55, 0]);
    const arm = W(p, p.nD - 1.6, 0);
    g.box([arm[0], arm[2]], [p.nx, p.nz], 1.05, 0.05, h, h + 0.1, grey, [METAL, s, -1.6, 0]);
    const hd = W(p, p.nD - 2.5, 0);
    g.box([hd[0], hd[2]], [p.nx, p.nz], 0.42, 0.16, h - 0.12, h + 0.12, grey, [METAL, s, -2.5, 0]);
    // svietiaca spodná plocha hlavy
    const P = (a: number, b: number) => { const q = W(p, p.nD - 2.5 + a, 0); return [q[0] + p.tx * b, h - 0.125, q[2] + p.tz * b]; };
    g.quad(P(-0.38, -0.13), P(0.38, -0.13), P(0.38, 0.13), P(-0.38, 0.13), [1, 1, 1], [LAMP, s, -2.5, li]);
  }
  // --- strana jazera: koľajnice žeriavu, kontajnery, červený portálový žeriav ---
  {
    const sa = sAtX(494), sb = sAtX(566);
    for (const nn of [-11.2, -5.2]) {
      for (let s = sa; s < sb; s += 4) {
        const a = ptAtS(s), b = ptAtS(Math.min(sb, s + 4));
        g.quad(W(a, nn - 0.06, DAM.road + 0.17), W(b, nn - 0.06, DAM.road + 0.17), W(b, nn + 0.06, DAM.road + 0.17), W(a, nn + 0.06, DAM.road + 0.17), hx('#3a3a38'), [METAL, s, nn - a.nD, 0]);
      }
    }
    const cc = ['#a8322a', '#2d5b8c', '#d7d6cf', '#a8322a', '#7d8288', '#2d5b8c', '#c9c5b5', '#6f7a3c'].map(hx);
    let s = sa + 2, i = 0;
    while (s < sb - 18) {
      const len = hash(i, 3) < 0.6 ? 6.06 : 12.19, p = ptAtS(s + len / 2), c = W(p, -8.2, 0);
      g.box([c[0], c[2]], [p.tx, p.tz], len / 2, 1.22, DAM.road + 0.15, DAM.road + 2.74, cc[i % cc.length], [METAL, s, -8.2 - p.nD, 0]);
      s += len + 0.8 + hash(i, 5) * 3; i++;
    }
    // portálový žeriav nad vtokmi (červený), výložník nad vodou
    const cs = sb - 9, P = ptAtS(cs), yb = DAM.road + 0.15, yt = yb + 10.5;
    for (const ds of [-3.2, 3.2]) for (const nn of [-11.2, -5.2]) {
      const Q = ptAtS(cs + ds), o = W(Q, nn, 0);
      g.box([o[0], o[2]], [Q.tx, Q.tz], 0.35, 0.35, yb, yt, red, [METAL, cs, nn - Q.nD, 0]);
    }
    for (const ds of [-3.2, 3.2]) {
      const Q = ptAtS(cs + ds), o = W(Q, -11.5, 0);
      g.box([o[0], o[2]], [Q.nx, Q.nz], 7.5, 0.4, yt, yt + 1.1, red, [METAL, cs, -11.5 - Q.nD, 0]);
    }
    for (const nn of [-11.2, -5.2]) { const o = W(P, nn, 0); g.box([o[0], o[2]], [P.tx, P.tz], 3.6, 0.35, yt - 0.9, yt, red, [METAL, cs, nn - P.nD, 0]); }
    const m = W(P, -9, 0);
    g.box([m[0], m[2]], [P.tx, P.tz], 2.6, 2.2, yt + 1.1, yt + 3.6, red, [METAL, cs, -9 - P.nD, 0]);
    g.box([m[0], m[2]], [P.tx, P.tz], 2.75, 2.35, yt + 3.6, yt + 3.8, hx('#d9d6cc'), [METAL, cs, -9 - P.nD, 0]);
  }
  // --- vtokový objekt na východnom konci: betónový základ (dom kreslí buildings.ts) ---
  {
    const o = INTAKE;
    g.box([o.x, o.z], [Math.cos(o.a), Math.sin(o.a)], o.L / 2 + 0.6, o.W / 2 + 0.6, 584, o.g, concD, [CONC, -1, 0, 0]);
  }
  // --- múry vývaru a odpadu elektrárne ---
  g.wallLine([[489, 3814], [486, 3850], [481, 3896]], 1.3, 575, 583.6, conc);
  g.wallLine([[523, 3830], [516, 3860], [506, 3898]], 1.1, 575, 582.6, conc);
  g.wallLine([[556, 3866], [548, 3884], [540, 3904]], 1.2, 575, 582.4, conc);
  // --- koryto Oravy pod hrádzou: hladina tam, kde je terén pod ňou ---
  {
    const C = 5;
    for (let z = 3810; z < 4720; z += C) for (let x = 270; x < 650; x += C) {
      const cx = x + C / 2, cz = z + C / 2, wl = riverY(cz);
      if (cz < 3890 && (cx < 482 || cx > 552)) continue;
      if (cz < 3830 && cx > 522) continue;
      const lo = Math.min(groundH(cx, cz), groundH(x, z), groundH(x + C, z), groundH(x, z + C), groundH(x + C, z + C));
      if (lo > wl - 0.15) continue;
      g.quad([x, riverY(z), z], [x, riverY(z + C), z + C], [x + C, riverY(z + C), z + C], [x + C, riverY(z), z], [1, 1, 1], [RIVER, -1, 0, 0]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3));
  geo.setAttribute('aK', new THREE.Float32BufferAttribute(g.k, 4));
  geo.computeBoundingSphere();
  return { geo, jets, mist };
}

/** vtokový objekt (dom na brehu pri východnom konci) – spoločné pre dam.ts a buildings.ts */
export const INTAKE = { x: 607.5, z: 3789, L: 40, W: 13, a: -1.2, g: 603.3 };

const DARK_GLSL = /* glsl */ `
float darkness(){ float lum = dot(uSkyAmb, vec3(0.333)); return clamp((log(0.8) - log(max(lum, 1e-3))) / (log(0.8) - log(0.1)), 0.0, 1.0); }
`;
const NOISE_GLSL = /* glsl */ `
float hh(vec2 p){ vec3 p3 = fract(vec3(mod(p.xyx, 289.0)) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }
`;

const VS = /* glsl */ `
attribute vec4 aK;
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec4 vK;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normal; vC = pow(color, vec3(2.2)); vW = w.xyz; vK = aK;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec4 vK;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uZen; uniform float uClipY;
uniform vec4 uWindT; uniform vec4 uJet; uniform float uRoad;
${FOG_GLSL}
${AMB_GLSL}
${ENV_GLSL}
${ENV_SHADOW_GLSL}
${NOISE_GLSL}
${DARK_GLSL}
/** reliéf betónu [m]: dilatačné škáry po 15 m, pracovné škáry debnenia po 1,5 m (odsadenie), nerovnosti */
float concH(float s, float y, float face){
  float h = 0.006 * vn(vec2(s, y) * 1.7) + 0.003 * vn(vec2(s, y) * 6.0);
  if (face > 0.5) {
    float js = abs(fract(s / 15.0 + 0.5) - 0.5) * 15.0;
    h -= 0.035 * (1.0 - smoothstep(0.03, 0.09, js));
    h += 0.008 * smoothstep(0.0, 0.05, fract(y / 1.5));
  }
  return h;
}
/** lampa č. k sa zapne pri svojej tme (nie všetky naraz) */
float lampOn(float k, float dk){ float th = 0.22 + 0.22 * hh(vec2(k * 7.3, 2.1)); return smoothstep(th, th + 0.025, dk); }
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  float kind = floor(vK.x + 0.5), s = vK.y, q = vK.z, id = floor(vK.w + 0.5);
  float t = uWindT.w;
  vec3 base = vC, emis = vec3(0.0);
  float shin = 0.0, F = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 rd = reflect(-v, n);
  vec3 sky = envAt(rd, 0.0);
  float dk = darkness();
  float occl = 1.0;
  vec3 water = vec3(0.0); float wk = 0.0;
  float fw = fwidth(vW.y) + fwidth(s);
  float near = 1.0 - smoothstep(0.3, 1.2, fw);
  // smer rastu s na ploche (derivácie mimo podmienok)
  vec3 Tb = normalize(vec3(-n.z, 0.0, n.x) + vec3(1e-4, 0.0, 0.0));
  float sgnS = dot(Tb, dFdx(vW)) * dFdx(s) + dot(Tb, dFdy(vW)) * dFdy(s) < 0.0 ? -1.0 : 1.0;
  if (kind == 0.0) {
    // betón: škvrny, tmavé šmuhy od vody, dilatačné škáry po 15 m, pracovné škáry po 1,5 m
    float m = fbm(vec2(vW.x + vW.z, vW.y) * 0.35);
    base *= 0.85 + 0.25 * m;
    if (id == 2.0) {
      float streak = vn(vec2(s * 0.7, vW.y * 0.04)) * vn(vec2(s * 2.3, vW.y * 0.015 + s));
      base *= 1.0 - 0.45 * smoothstep(0.15, 0.55, streak);
      base *= mix(1.0, 0.6, near * (1.0 - smoothstep(0.04, 0.12, abs(fract(s / 15.0) - 0.5) * 15.0 - 7.38)));
      base *= mix(1.0, 0.93, near * (1.0 - smoothstep(0.02, 0.06, abs(fract(vW.y / 1.5) - 0.5) * 1.5 - 0.7)));
      // mach a vlhkosť pri päte
      base = mix(base, base * vec3(0.55, 0.62, 0.5), 1.0 - smoothstep(581.5, 586.0, vW.y + 2.0 * vn(vec2(s * 0.3, 0.0))));
    } else if (id == 1.0) {
      float wl = 599.0 + 0.12 * sin(t * 1.3 + s * 0.4);
      base *= mix(1.0, 0.82, smoothstep(wl, wl + 1.5, vW.y) * (1.0 - smoothstep(wl + 1.5, wl + 2.5, vW.y)));
      base = mix(base, vec3(0.08, 0.1, 0.06), 1.0 - smoothstep(wl - 0.1, wl + 0.2, vW.y));
      base *= mix(1.0, 0.6, near * (1.0 - smoothstep(0.04, 0.12, abs(fract(s / 15.0) - 0.5) * 15.0 - 7.38)));
    }
    if (n.y > 0.7) base *= 0.85 + 0.2 * vn(vW.xz * 1.3);
    // reliéf líc (zvislé a šikmé plochy): normála sa nakloní podľa sklonu concH
    if (near > 0.01 && abs(n.y) < 0.7 && s >= 0.0) {
      float e = 0.02, face = id > 0.5 ? 1.0 : 0.0, h0 = concH(s, vW.y, face);
      float gs = (concH(s + e, vW.y, face) - h0) / e, gy = (concH(s, vW.y + e, face) - h0) / e;
      vec3 U = normalize(vec3(0.0, 1.0, 0.0) - n * n.y);
      n = normalize(n - (gs * sgnS * Tb + gy * U.y * U) * near);
    }
  } else if (kind == 1.0) {
    // asfalt: zrno, okrajové čiary, prerušovaná stredová čiara
    base *= 0.8 + 0.4 * vn(vW.xz * 3.0) * vn(vW.xz * 0.4);
    float lw = 0.075;
    float line = (1.0 - step(lw, abs(q + 1.85))) + (1.0 - step(lw, abs(q + 8.15))) + (1.0 - step(lw, abs(q + 5.0))) * step(0.5, fract(s / 6.0));
    base = mix(base, vec3(0.55, 0.55, 0.52), min(line, 1.0) * near);
    shin = 0.08;
  } else if (kind == 2.0) {
    shin = 0.35;
  } else if (kind == 3.0) {
    float on = lampOn(id, dk);
    base = vec3(0.35);
    emis = vec3(1.0, 0.86, 0.66) * 26.0 * on;
  } else if (kind == 4.0 || kind == 6.0) {
    // tečúca voda v žľabe / prúd: na začiatku čistá, potom biela pena, pruhy sa posúvajú po prúde
    float u = s, fv = q;
    float sp = kind == 6.0 ? 11.0 : 9.0;
    // pruhy pretiahnuté po prúde (vlákna vody), posúvajú sa rýchlosťou toku
    float f1 = fbm(vec2(u * 0.9 + id * 13.0, (fv - t * sp) * 0.07));
    float f2 = vn(vec2(u * 3.5 + id * 3.0, (fv - t * (sp + 2.0)) * 0.05));
    float f3 = vn(vec2(u * 1.3, (fv - t * sp) * 0.35));
    float foam = kind == 6.0 ? 0.55 + 0.45 * f1 : smoothstep(2.0, 12.0, fv) * (0.25 + 0.75 * f1);
    foam = clamp(foam + 0.35 * (f2 - 0.5) + 0.15 * (f3 - 0.5), 0.0, 1.0);
    vec3 clear = vec3(0.045, 0.055, 0.03);
    base = mix(clear, vec3(0.7, 0.7, 0.66) * (0.7 + 0.3 * f2) * (0.85 + 0.15 * f3), foam);
    water = sky * (0.15 + 0.7 * F) * (1.0 - foam);
    wk = 1.0 - foam;
    shin = 0.2 * (1.0 - foam);
    n = normalize(n + vec3(f1 - 0.5, 0.0, f2 - 0.5) * 0.4);
  } else {
    // koryto Oravy: kalná zelenohnedá voda, vlnky, pena pod priepadmi a na prahu
    vec2 xz = vW.xz;
    vec2 fl = vec2(0.0, -t * 1.2);
    float r1 = vn(xz * 0.6 + fl), r2 = vn(xz * 1.7 + fl * 1.6 + 5.0);
    n = normalize(vec3((r1 - 0.5) * 0.12 + (r2 - 0.5) * 0.06, 1.0, (r2 - 0.5) * 0.12));
    F = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    rd = reflect(-v, n);
    sky = envAt(rd, 0.0);
    float foam = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 c = i == 0 ? uJet.xy : uJet.zw;
      vec2 d = xz - c;
      float plume = exp(-dot(d, d) / 60.0) + exp(-d.x * d.x / 70.0) * exp(-max(d.y, 0.0) / 28.0) * step(-4.0, d.y) * 0.8;
      foam += plume;
    }
    // šikmý prah vo vývare
    vec2 w0 = vec2(479.0, 3875.0), w1 = vec2(502.0, 3884.0), wd = w1 - w0;
    float tt = clamp(dot(xz - w0, wd) / dot(wd, wd), 0.0, 1.0);
    float dw = length(xz - w0 - wd * tt);
    foam += exp(-dw * dw / 3.0) * 0.8 + exp(-max(dw, 0.0) / 6.0) * step(0.0, dot(xz - w0 - wd * tt, vec2(-wd.y, wd.x))) * 0.25;
    // pena v pruhoch po prúde (koryto tečie zhruba na juh, +z)
    float fn = fbm(vec2(xz.x * 0.45, (xz.y - t * 2.5) * 0.12)) * 0.65 + 0.35 * vn(vec2(xz.x * 1.6, (xz.y - t * 3.5) * 0.4));
    foam = clamp(foam * (0.35 + 0.9 * smoothstep(0.25, 0.85, fn)), 0.0, 1.0);
    base = mix(vec3(0.028, 0.034, 0.016), vec3(0.75, 0.74, 0.68), foam);
    water = sky * F * (1.0 - foam) + uSun * pow(max(dot(rd, uL), 0.0), 300.0) * 20.0 * (1.0 - foam);
    wk = 1.0 - foam;
    shin = 0.0;
  }
  float dif = max(dot(n, uL), 0.0) * envShadow(vW + normalize(vN) * 0.2);
  vec3 amb = ambient(n);
  vec3 col = base * (uSun * dif + amb * 0.9) * occl;
  if (shin > 0.0) col += uSun * pow(max(dot(rd, uL), 0.0), mix(12.0, 80.0, shin)) * shin * (0.2 + F) * dif * 1.5 + sky * F * shin * 0.5;
  col += water * wk;
  // svetlo lámp na korune (kužeľ pod hlavou; lampa č. podľa polohy s)
  if (s >= 0.0 && kind < 3.5 && q > -16.0 && q < 3.0) {
    float k = floor((s - ${LAMP_S0.toFixed(1)}) / ${LAMP_DS.toFixed(1)} + 0.5);
    float ds = s - (${LAMP_S0.toFixed(1)} + k * ${LAMP_DS.toFixed(1)});
    float dy = max(uRoad + 8.0 - vW.y, 0.5);
    float r2 = ds * ds + (q + 2.5) * (q + 2.5);
    float li = lampOn(k, dk) * 140.0 * dy / pow(r2 + dy * dy, 1.5) * (0.35 + 0.65 * max(n.y, 0.0));
    col += base * vec3(1.0, 0.86, 0.66) * li * 1.4;
  }
  col += emis;
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

/** hmla a sprej pod priepadmi: priehľadné plochy natočené ku kamere */
const MIST_VS = /* glsl */ `
attribute vec4 aM; // posun x, výška, veľkosť, fáza
varying vec2 vUv; varying float vPh; varying vec3 vW;
uniform vec4 uWindT;
void main(){
  vUv = uv; vPh = aM.w;
  float t = uWindT.w * 0.25 + aM.w;
  float life = fract(t);
  vec3 c = position + vec3(aM.x * (0.6 + life), aM.y + life * 6.0, 1.5 * life);
  float sz = aM.z * (0.6 + life * 0.9);
  vec4 mv = viewMatrix * vec4(c, 1.0);
  mv.xy += (uv - 0.5) * sz;
  vW = c;
  gl_Position = projectionMatrix * mv;
}`;
const MIST_FS = /* glsl */ `
varying vec2 vUv; varying float vPh; varying vec3 vW;
uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec4 uWindT;
${FOG_GLSL}
${NOISE_GLSL}
void main(){
  float t = uWindT.w * 0.25 + vPh, life = fract(t);
  vec2 p = vUv - 0.5;
  float r = length(p);
  float a = (1.0 - smoothstep(0.15, 0.5, r)) * (0.55 + 0.45 * fbm(vUv * 3.0 + vPh * 10.0 + vec2(0.0, -life * 1.5)));
  a *= smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.55, 1.0, life)) * 0.5;
  vec3 col = vec3(0.85, 0.86, 0.85) * (uSun * 0.35 + uSkyAmb * 0.9);
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, a);
}`;

export function buildDam(scene: THREE.Scene): void {
  const { geo, jets, mist } = build();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, vertexColors: true, side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uJet: { value: new THREE.Vector4(jets[0]?.[0] ?? 0, jets[0]?.[1] ?? 0, jets[1]?.[0] ?? 0, jets[1]?.[1] ?? 0) },
      uRoad: { value: DAM.road },
    },
  });
  const dm = new THREE.Mesh(geo, mat);
  dm.layers.enable(ENV_SHADOW_LAYER); // vrhá tieň (EnvShadow)
  scene.add(dm);
  // hmla: niekoľko plôch na každý dopad prúdu
  const pos: number[] = [], uv: number[] = [], am: number[] = [], idx: number[] = [];
  let k = 0;
  for (const [x, y, z, wd] of mist) {
    for (let i = 0; i < 9; i++) {
      for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        pos.push(x + (hash(i, 31) - 0.5) * wd, y + 0.5, z + (hash(i, 37) - 0.3) * 8);
        uv.push(u, w);
        am.push((hash(i, 41) - 0.5) * 3, hash(i, 43) * 2, 7 + hash(i, 47) * 7, hash(i + x, 53));
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3); k += 4;
    }
  }
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mg.setAttribute('aM', new THREE.Float32BufferAttribute(am, 4));
  mg.setIndex(idx);
  mg.boundingSphere = new THREE.Sphere(new THREE.Vector3(500, 585, 3840), 60);
  const mm = new THREE.ShaderMaterial({
    vertexShader: MIST_VS, fragmentShader: MIST_FS, transparent: true, depthWrite: false,
    uniforms: { uSun: shared.uSun, uSkyAmb: shared.uSkyAmb, uWindT: shared.uWindT, ...FOG_U },
  });
  const me = new THREE.Mesh(mg, mm);
  me.renderOrder = 2;
  scene.add(me);
}
