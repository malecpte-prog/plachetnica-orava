import { clamp, wrapA } from '../core/math';
import { depthAt, maskAt } from '../world/data';
import type { Boat, Moor } from './state';

/*
 * Prístavy a móla (polohy podľa ortofota 2021):
 *  - Zátoka pri Vtáčom ostrove: dlhé drevené mólo pri reštaurácii a menšie plávajúce mólo severnejšie,
 *  - Slanický ostrov: mólo na južnom brehu pri chodníku k múzeu (stopka a „T“ na konci) a západne od neho
 *    pontón pre dopravné lode (MP Orava, Slanica) s lávkou z brehu,
 *  - Prístav č. 2 (Slanická Osada, odtiaľ jazdí OG Slanica): sypané mólo s betónovým obkladom (moles.ts), pontón
 *    pre dopravné lode pri jeho východnom líci a šikmá lávka z koruny mola,
 *  - Prístav č. 1: široký pontón MP Orava pri polostrove (lávka zo zábradlím z nábrežia, modré úväzníky),
 *    vyhradený pre dopravné lode, a plávajúce mólo pre člny pred južným brehom (lávka z chodníka).
 *    Zátoka je vybagrovaná na ~4,5 m (data.ts, carveBasin).
 * Mólo = obdĺžnik okolo úsečky a → b so šírkou w; h = výška paluby nad hladinou; float = plávajúce (pontón);
 * hb = výška paluby na konci b (šikmá lávka), inak h; reserved = len pre dopravné lode; rail = lávka so zábradlím (len pre chodcov, nepriväzuje sa k nej).
 * Pozdĺž mola sú sloty po SLOT m: loď zaberie toľko slotov, koľko je dlhá, a zarovná sa ku kraju voľného úseku.
 */

export interface Pier { a: [number, number]; b: [number, number]; w: number; h: number; float: boolean; harbor: number; reserved?: boolean; rail?: boolean; hb?: number }
export interface Harbor { name: string; x: number; z: number }

export const HARBORS: Harbor[] = [
  { name: 'Zátoka pri Vtáčom ostrove', x: -3250, z: -280 },
  { name: 'Slanický ostrov', x: -2362, z: 405 },
  { name: 'Prístav č. 1', x: -905, z: 2800 },
  { name: 'Prístav č. 2', x: -2532, z: 1034 },
];

export const PIERS: Pier[] = [
  { a: [-3294, -243], b: [-3228, -243], w: 2.4, h: 0.9, float: false, harbor: 0 },
  { a: [-3306, -317], b: [-3266, -317], w: 2.0, h: 0.5, float: true, harbor: 0 },
  { a: [-2362, 384], b: [-2362, 410.5], w: 2.2, h: 0.9, float: false, harbor: 1 },
  { a: [-2386, 412], b: [-2338, 412], w: 3.0, h: 0.6, float: true, harbor: 1 },
  // pontón MP Orava (index 4 – drží ho KOTVISKO aj uložené hry)
  { a: [-931, 2810.5], b: [-911, 2784], w: 3.6, h: 0.6, float: true, harbor: 2, reserved: true },
  // plávajúce mólo pre člny a jachty pred južným brehom
  { a: [-921, 2821], b: [-881, 2808.5], w: 2.4, h: 0.5, float: true, harbor: 2 },
  // lávka z nábrežia na pontón MP Orava
  { a: [-942, 2821.4], b: [-930.4, 2809.9], w: 1.6, h: 0.75, float: false, harbor: 2, rail: true },
  // lávka z chodníka na južné mólo
  { a: [-891.6, 2824.8], b: [-895.1, 2813.4], w: 1.4, h: 0.7, float: false, harbor: 2, rail: true },
  // Slanický ostrov: druhé mólo (na západ od „T“) – vyhradené pre dopravné lode, s pevnou lávkou z brehu
  { a: [-2446, 403.4], b: [-2404, 403.4], w: 3.6, h: 0.6, float: true, harbor: 1, reserved: true },
  { a: [-2425, 381], b: [-2425, 401.8], w: 2.0, h: 0.62, float: false, harbor: 1, rail: true },
  // Prístav č. 2 (Slanická Osada): pontón pri východnom líci sypaného mola (OG Slanica), šikmá lávka z koruny mola
  { a: [-2531.7, 1037.1], b: [-2525.7, 1026.7], w: 3.0, h: 0.6, float: true, harbor: 3, reserved: true },
  { a: [-2534.6, 1028.5], b: [-2530.0, 1031.2], w: 1.5, h: 1.25, hb: 0.68, float: false, harbor: 3, rail: true },
];

/** dopravné lode (smú k vyhradenému mólu) */
export const isTransport = (b: { type: string }) => b.type === 'orava';
/** má prístav h mólo, ku ktorému smie loď b priraziť? */
export const canBerthAt = (h: number, b: { type: string }) => PIERS.some((p) => p.harbor === h && !p.rail && (!p.reserved || isTransport(b)));
/** dĺžka slotu pozdĺž mola [m] */
export const SLOT = 2.5;

/** smer mola (jednotkový), kolmica a dĺžka */
export function pierFrame(p: Pier) {
  const dx = p.b[0] - p.a[0], dz = p.b[1] - p.a[1], L = Math.hypot(dx, dz), t = [dx / L, dz / L], n = [-t[1], t[0]];
  return { t, n, L };
}

/** je bod (x, z) na móle? vráti smer von z mola (svet), inak null */
export function pierHit(x: number, z: number, pad = 0.15): number[] | null {
  for (const p of PIERS) {
    const { t, n, L } = pierFrame(p), rx = x - p.a[0], rz = z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1];
    if (s > -pad && s < L + pad && Math.abs(q) < p.w / 2 + pad) {
      // von bokom (alebo koncom, ak je bližšie)
      const dSide = p.w / 2 + pad - Math.abs(q), dEnd = L + pad - s;
      if (dEnd < dSide) return t;
      const sg = q >= 0 ? 1 : -1;
      return [n[0] * sg, n[1] * sg];
    }
  }
  return null;
}

const hdgOf = (dx: number, dz: number) => Math.atan2(dx, -dz);

/** poloha lode bokom k mólu pi na strane side, stred lode v polohe s pozdĺž mola */
function berthAt(b: Boat, pi: number, side: number, s: number, hdg: number): Moor {
  const p = PIERS[pi], { t, n } = pierFrame(p), off = p.w / 2 + b.def.beam + 0.35;
  const x = p.a[0] + t[0] * s + n[0] * side * off, z = p.a[1] + t[1] * s + n[1] * side * off;
  // laná: z provy a kormy šikmo na úchyty na hrane mola
  const fw = [Math.sin(hdg), -Math.cos(hdg)], fs = fw[0] * t[0] + fw[1] * t[1] >= 0 ? 1 : -1;
  const lb = (b.def.bow + b.def.stern) / 2, e = p.w / 2;
  const at = (ss: number) => [p.a[0] + t[0] * ss + n[0] * side * e, p.a[1] + t[1] * ss + n[1] * side * e];
  // úchyty na móle (pri lodi dlhšej než mólo na jeho koncoch)
  const cl = (v: number) => clamp(v, 0.3, Math.max(0.3, pierFrame(p).L - 0.3));
  const bp = at(cl(s + fs * (lb * 0.9 + 1.2))), sp = at(cl(s - fs * (lb * 0.9 + 1.2)));
  return { x, z, hdg, pier: pi, side, s, bowP: [bp[0], p.h, bp[1]], sternP: [sp[0], p.h, sp[1]], tied: false, v0: 0 };
}

/** dá sa loď na tomto mieste priviazať? (voda, hĺbka, iné móla a lode) */
function berthOK(b: Boat, m: Moor, others: Boat[]): boolean {
  const f = [Math.sin(m.hdg), -Math.cos(m.hdg)], sd = [Math.cos(m.hdg), Math.sin(m.hdg)], d = b.def;
  for (const [a, c] of [[0, d.bow * 0.95], [0, -d.stern * 0.95], [d.beam * 0.9, 0], [-d.beam * 0.9, 0], [d.beam * 0.8, d.bow * 0.6], [-d.beam * 0.8, d.bow * 0.6]]) {
    const x = m.x + f[0] * c + sd[0] * a, z = m.z + f[1] * c + sd[1] * a;
    if (maskAt(x, z) < 0.5 || depthAt(x, z) < d.draft * 0.75 || pierHit(x, z, 0.05)) return false;
  }
  const lb = (d.bow + d.stern) / 2;
  for (const o of others) {
    if (o === b || o.hidden || o.towed || o.carried) continue;
    const om = o.moor;
    if (om && om.pier === m.pier && om.side === m.side) continue; // na tej istej strane mola rozhodujú sloty
    const ox = om ? om.x : o.x, oz = om ? om.z : o.z, ol = (o.def.bow + o.def.stern) / 2;
    if (Math.hypot(ox - m.x, oz - m.z) < lb + ol * 0.9 + 0.8 && Math.abs(wrapA(o.hdg - m.hdg)) < 0.6) return false;
    if (Math.hypot(ox - m.x, oz - m.z) < Math.max(lb, ol) * 0.8 + 1) return false;
  }
  return true;
}

/** stredy lode pozdĺž mola pi: na krátkom móle tak, aby boli bočné dvere pri mieste, kde na mólo dosadá lávka
 *  z brehu, inak pri strede mola; na dlhom móle je loď v strede (fs = smer provy pozdĺž mola ±1) */
function doorS(b: Boat, pi: number, fs: number): number[] {
  const p = PIERS[pi], { t, n, L } = pierFrame(p), at: number[] = [];
  // na móle aspoň také dlhom ako loď stačí stred (loď celá pri móle)
  if (L >= b.def.bow + b.def.stern) return [L / 2];
  for (const r of PIERS) {
    if (!r.rail || r.harbor !== p.harbor) continue;
    for (const e of [r.a, r.b]) {
      const rx = e[0] - p.a[0], rz = e[1] - p.a[1], ss = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1];
      if (ss > -0.5 && ss < L + 0.5 && Math.abs(q) < p.w / 2 + 2) at.push(clamp(ss, 0.6, L - 0.6));
    }
  }
  at.push(L / 2);
  return at.map((ss) => ss - fs * (b.def.door ?? 0));
}

/** kde na móle (vzdialenosť stredu lode s pozdĺž mola) sa loď môže postaviť: najprv k okrajom voľných úsekov slotov
 *  (k susednej lodi alebo ku koncu mola), potom ostatné sloty; všetko podľa vzdialenosti od s0 */
function slotCands(b: Boat, pi: number, side: number, fs: number, s0: number, others: Boat[]): number[] {
  const p = PIERS[pi], { t, L } = pierFrame(p), d = b.def, len = d.bow + d.stern;
  // loď s bočnými dverami (MP Orava): dvere pri strede mola, loď môže presahovať jeho konce
  const dc = d.door !== undefined ? doorS(b, pi, fs) : [];
  const n = Math.ceil((len + 0.8) / SLOT), NS = Math.floor(L / SLOT), o0 = (L - NS * SLOT) / 2;
  if (n >= NS) return [...dc, L / 2 + (fs > 0 ? d.stern - len / 2 : len / 2 - d.stern)];
  const occ: boolean[] = new Array(NS).fill(false);
  for (const o of others) {
    const m = o.moor;
    if (o === b || !m || m.pier !== pi || m.side !== side || o.hidden) continue;
    const of = Math.sin(m.hdg) * t[0] - Math.cos(m.hdg) * t[1] >= 0 ? 1 : -1;
    const lo = m.s - (of > 0 ? o.def.stern : o.def.bow), hi = m.s + (of > 0 ? o.def.bow : o.def.stern);
    for (let k = 0; k < NS; k++) if (o0 + (k + 1) * SLOT > lo + 0.3 && o0 + k * SLOT < hi - 0.3) occ[k] = true;
  }
  // stred lode pre úsek od slotu k
  const mid = (k: number) => o0 + k * SLOT + (n * SLOT - len) / 2 + (fs > 0 ? d.stern : d.bow);
  const edge: number[] = [], rest: number[] = [];
  for (let k = 0; k < NS; ) {
    if (occ[k]) { k++; continue; }
    let e = k;
    while (e < NS && !occ[e]) e++;
    if (e - k >= n) {
      edge.push(mid(k));
      if (e - n !== k) edge.push(mid(e - n));
      for (let i = k + 1; i < e - n; i++) rest.push(mid(i));
    }
    k = e;
  }
  const by = (a: number, c: number) => Math.abs(a - s0) - Math.abs(c - s0);
  return [...dc, ...edge.sort(by), ...rest.sort(by)];
}

/** nájde miesto pri najbližšom móle pre loď b (do ~vzd. m od bočnej hrany); null = žiadne */
export function findBerth(b: Boat, others: Boat[], reach = 12): Moor | null {
  let best: Moor | null = null, bd = 1e9;
  const lb = (b.def.bow + b.def.stern) / 2, tr = isTransport(b);
  PIERS.forEach((p, pi) => {
    if (p.rail || (p.reserved && !tr)) return;
    const { t, n, L } = pierFrame(p), rx = b.x - p.a[0], rz = b.z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1], side = q >= 0 ? 1 : -1;
    const gap = Math.abs(q) - p.w / 2 - b.def.beam;
    if (gap > reach || s < -lb * 0.6 || s > L + lb * 0.6) return;
    // smer lode pozdĺž mola, bližší k aktuálnemu kurzu
    const along = Math.abs(wrapA(b.hdg - hdgOf(t[0], t[1]))) < Math.PI / 2;
    const hdg = along ? hdgOf(t[0], t[1]) : wrapA(hdgOf(t[0], t[1]) + Math.PI);
    for (const ss of slotCands(b, pi, side, along ? 1 : -1, s, others)) {
      const m = berthAt(b, pi, side, ss, hdg);
      if (!berthOK(b, m, others)) continue;
      const dd = Math.hypot(m.x - b.x, m.z - b.z);
      if (dd < bd) { bd = dd; best = m; }
      break;
    }
  });
  return best;
}

/** loď hneď priviazaná pri móle (začiatok hry): skúsi obe strany a miesta pozdĺž mola */
export function moorNow(b: Boat, pi: number, sFrac: number, others: Boat[], prefSide = 1, flip = false): boolean {
  const p = PIERS[pi];
  if (!p || p.rail || (p.reserved && !isTransport(b))) return false;
  const { t, L } = pierFrame(p), h1 = hdgOf(t[0], t[1]);
  for (const side of [prefSide, -prefSide])
    for (const s of [...(b.def.door !== undefined ? doorS(b, pi, flip ? -1 : 1) : []), ...[0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3].map((ds) => clamp(sFrac + ds, 0, 1) * L)]) {
      const m = berthAt(b, pi, side, s, flip ? wrapA(h1 + Math.PI) : h1);
      if (!berthOK(b, m, others)) continue;
      m.tied = true;
      b.moor = m;
      b.x = m.x; b.z = m.z; b.hdg = m.hdg;
      b.anchored = false;
      b.sailsUp = false; b.sailUp = b.mainUp = b.headUp = 0;
      return true;
    }
  return false;
}

/** v ktorom prístave je loď (do 120 m), alebo −1 */
export function harborOf(x: number, z: number): number {
  let bi = -1, bd = 120;
  HARBORS.forEach((h, i) => { const d = Math.hypot(h.x - x, h.z - z); if (d < bd) { bd = d; bi = i; } });
  return bi;
}
