/*
 * Prekážky pre chodca (pôdorysy budov, kmene stromov) v mriežke 25 m.
 * Plní ich buildings.ts (obdĺžniky, mnohouholníky, kostoly) a trees.ts (kmene); pýta sa walk.ts.
 */
import { GX0, GZ0, MS, MX, MZ } from '../world/data';

const CELL = 25;
type Solid = { poly: number[] } | { cx: number; cz: number; r: number };
const GRID = new Map<number, Solid[]>();
const key = (i: number, j: number) => (j + 4096) * 8192 + (i + 4096);

function put(s: Solid, x0: number, z0: number, x1: number, z1: number) {
  for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++)
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      const k = key(i, j);
      let a = GRID.get(k);
      if (!a) GRID.set(k, (a = []));
      a.push(s);
    }
}

/** obdĺžnik so stredom (cx, cz), dĺžkou L pozdĺž uhla a, šírkou W */
export function solidRect(cx: number, cz: number, L: number, W: number, a = 0): void {
  const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux, l = L / 2, w = W / 2;
  const poly: number[] = [];
  for (const [s, t] of [[-l, -w], [l, -w], [l, w], [-l, w]]) poly.push(cx + ux * s + vx * t, cz + uz * s + vz * t);
  solidPoly(poly);
}

/** mnohouholník [x0, z0, x1, z1, …] */
export function solidPoly(poly: number[]): void {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < poly.length; k += 2) {
    x0 = Math.min(x0, poly[k]); x1 = Math.max(x1, poly[k]);
    z0 = Math.min(z0, poly[k + 1]); z1 = Math.max(z1, poly[k + 1]);
  }
  put({ poly }, x0 - 1, z0 - 1, x1 + 1, z1 + 1);
}

/** kruh (kmeň stromu) */
export function solidCircle(cx: number, cz: number, r: number): void {
  put({ cx, cz, r }, cx - r - 1, cz - r - 1, cx + r + 1, cz + r + 1);
}

function inPoly(p: number[], x: number, z: number, r: number): boolean {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    // vzdialenosť od hrany (polomer chodca)
    const ex = xj - xi, ez = zj - zi, L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - xi) * ex + (z - zi) * ez) / L2));
    if ((x - xi - ex * t) ** 2 + (z - zi - ez * t) ** 2 < r * r) return true;
  }
  return inside;
}

/** je v bode (x, z) prekážka (s polomerom chodca r)? */
export function solidAt(x: number, z: number, r: number): boolean {
  if (treeAt(x, z, r)) return true;
  const a = GRID.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!a) return false;
  for (const s of a) {
    if ('poly' in s) { if (inPoly(s.poly, x, z, r)) return true; }
    else if ((x - s.cx) ** 2 + (z - s.cz) ** 2 < (s.r + r) ** 2) return true;
  }
  return false;
}

// kmene stromov (~385 tis.): úsporne v typových poliach zoradených podľa buniek mriežky 25 m
const TNX = Math.ceil((MX * MS) / CELL) + 1, TNZ = Math.ceil((MZ * MS) / CELL) + 1;
let TOFF = new Int32Array(0), TXZ = new Float32Array(0);
const tcell = (x: number, z: number) => {
  const i = Math.floor((x - GX0) / CELL), j = Math.floor((z - GZ0) / CELL);
  return i < 0 || j < 0 || i >= TNX || j >= TNZ ? -1 : j * TNX + i;
};
/** kmene stromov: xz = [x0, z0, x1, z1, …] */
export function solidTrees(xz: Float32Array): void {
  const n = xz.length / 2, cnt = new Int32Array(TNX * TNZ + 1);
  for (let k = 0; k < n; k++) { const c = tcell(xz[k * 2], xz[k * 2 + 1]); if (c >= 0) cnt[c + 1]++; }
  for (let c = 0; c < TNX * TNZ; c++) cnt[c + 1] += cnt[c];
  const fill = cnt.slice(), out = new Float32Array(cnt[TNX * TNZ] * 2);
  for (let k = 0; k < n; k++) {
    const c = tcell(xz[k * 2], xz[k * 2 + 1]);
    if (c < 0) continue;
    const o = fill[c]++;
    out[o * 2] = xz[k * 2]; out[o * 2 + 1] = xz[k * 2 + 1];
  }
  TOFF = cnt; TXZ = out;
}
const TREE_R = 0.3;
function treeAt(x: number, z: number, r: number): boolean {
  if (!TOFF.length) return false;
  const rr = (r + TREE_R) ** 2;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const c = tcell(x + di * CELL, z + dj * CELL);
      if (c < 0) continue;
      for (let o = TOFF[c]; o < TOFF[c + 1]; o++) if ((TXZ[o * 2] - x) ** 2 + (TXZ[o * 2 + 1] - z) ** 2 < rr) return true;
    }
  return false;
}
