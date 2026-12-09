import { clamp, wrapA } from '../core/math';
import { depthAt, maskAt } from '../world/data';
import type { Boat, Moor } from './state';

/*
 * Prístavy a móla (polohy podľa ortofota 2021):
 *  - Zátoka pri Vtáčom ostrove: dlhé drevené mólo pri reštaurácii a menšie plávajúce mólo severnejšie,
 *  - Slanický ostrov: mólo na južnom brehu pri chodníku k múzeu (stopka a „T“ na konci),
 *  - Prístav č. 1 (južný breh): plávajúce mólo, pri ktorom kotví výletná loď MP Orava, a mólo pre člny.
 * Mólo = obdĺžnik okolo úsečky a → b so šírkou w; h = výška paluby nad hladinou; float = plávajúce (pontón).
 */

export interface Pier { a: [number, number]; b: [number, number]; w: number; h: number; float: boolean; harbor: number }
export interface Harbor { name: string; x: number; z: number }

export const HARBORS: Harbor[] = [
  { name: 'Zátoka pri Vtáčom ostrove', x: -3250, z: -280 },
  { name: 'Slanický ostrov', x: -2362, z: 405 },
  { name: 'Prístav č. 1', x: -905, z: 2800 },
];

export const PIERS: Pier[] = [
  { a: [-3294, -243], b: [-3228, -243], w: 2.4, h: 0.9, float: false, harbor: 0 },
  { a: [-3306, -317], b: [-3266, -317], w: 2.0, h: 0.5, float: true, harbor: 0 },
  { a: [-2362, 384], b: [-2362, 410.5], w: 2.2, h: 0.9, float: false, harbor: 1 },
  { a: [-2386, 412], b: [-2338, 412], w: 3.0, h: 0.6, float: true, harbor: 1 },
  { a: [-933, 2810], b: [-913, 2783.5], w: 2.6, h: 0.6, float: true, harbor: 2 },
  { a: [-897, 2823], b: [-869, 2808], w: 2.0, h: 0.5, float: true, harbor: 2 },
  // lávka z nábrežia na plávajúce mólo MP Orava (chodec)
  { a: [-940.2, 2819.6], b: [-933, 2810], w: 1.5, h: 0.75, float: false, harbor: 2 },
];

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
  const bp = at(s + fs * (lb * 0.9 + 1.2)), sp = at(s - fs * (lb * 0.9 + 1.2));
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
    const ox = om ? om.x : o.x, oz = om ? om.z : o.z, ol = (o.def.bow + o.def.stern) / 2;
    if (Math.hypot(ox - m.x, oz - m.z) < lb + ol * 0.9 + 0.8 && Math.abs(wrapA(o.hdg - m.hdg)) < 0.6) return false;
    if (Math.hypot(ox - m.x, oz - m.z) < Math.max(lb, ol) * 0.8 + 1) return false;
  }
  return true;
}

/** nájde miesto pri najbližšom móle pre loď b (do ~vzd. m od bočnej hrany); null = žiadne */
export function findBerth(b: Boat, others: Boat[], reach = 12): Moor | null {
  let best: Moor | null = null, bd = 1e9;
  const lb = (b.def.bow + b.def.stern) / 2;
  PIERS.forEach((p, pi) => {
    const { t, n, L } = pierFrame(p), rx = b.x - p.a[0], rz = b.z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1], side = q >= 0 ? 1 : -1;
    const gap = Math.abs(q) - p.w / 2 - b.def.beam;
    if (gap > reach || s < -lb * 0.6 || s > L + lb * 0.6) return;
    // smer lode pozdĺž mola, bližší k aktuálnemu kurzu
    const h1 = hdgOf(t[0], t[1]), hdg = Math.abs(wrapA(b.hdg - h1)) < Math.PI / 2 ? h1 : wrapA(h1 + Math.PI);
    const lo = Math.min(lb * 0.75, L / 2), hi = Math.max(L - lb * 0.75, L / 2);
    const s0 = clamp(s, lo, hi);
    // skús najbližšie voľné miesto pozdĺž mola
    for (const ds of [0, 2, -2, 4, -4, 7, -7, 10, -10, 14, -14, 19, -19, 25, -25]) {
      const ss = s0 + ds;
      if (ss < lo - 0.01 || ss > hi + 0.01) continue;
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
  const p = PIERS[pi], { t, L } = pierFrame(p), h1 = hdgOf(t[0], t[1]);
  for (const side of [prefSide, -prefSide])
    for (const ds of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) {
      const m = berthAt(b, pi, side, clamp(sFrac + ds, 0, 1) * L, flip ? wrapA(h1 + Math.PI) : h1);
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
