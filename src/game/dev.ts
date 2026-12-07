import { B, fleet, setActive, type Boat } from './state';
import type { BoatType } from './boats';
import { HARBORS } from './harbors';
import { BRIDGE } from './bridge';
import { EGG } from './egg';
import { MS, MX, MZ, GX0, GZ0, PLACES, depthAt } from '../world/data';

/*
 * Vývojársky režim (len voľná plavba, zapína sa v pauze): presun lode na vzdialené miesta priehrady
 * (predvoľby alebo ťuknutím do veľkej mapy) a prestup na skryté lode (Santa María, veslica)
 * bez cestovania. Santa María sa v ňom nepotápa. Stav sa pamätá v localStorage.
 * Je skrytý: odomkne ho dvojité ťuknutie na číslo verzie a heslo (`devUnlock`), v menu je až potom.
 */
const ls = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const KEY = ls('orava.devKey') === '1';
export const DEV = {
  /** odomknutý (heslom) – len vtedy je v pauze ponuka vývojárskeho režimu */
  key: KEY,
  on: KEY && ls('orava.dev') === '1',
  /** ťuknutie do veľkej mapy presunie loď (inak nastaví cieľ navigácie) */
  tp: false,
};

/** heslo k vývojárskemu režimu (malé/veľké písmená a medzery nevadia) */
export function devUnlock(pass: string): boolean {
  if (pass.trim().toLowerCase().replace(/\s+/g, '') !== 'santamaria') return false;
  DEV.key = true;
  try { localStorage.setItem('orava.devKey', '1'); } catch { /* bez úložiska */ }
  return true;
}
/** znova skryje vývojársky režim (a vypne ho) */
export function devLock(): void {
  DEV.key = false;
  setDev(false);
  try { localStorage.setItem('orava.devKey', '0'); } catch { /* bez úložiska */ }
}

export function setDev(on: boolean): void {
  DEV.on = on;
  if (!on) DEV.tp = false;
  try { localStorage.setItem('orava.dev', on ? '1' : '0'); } catch { /* bez úložiska */ }
}

/** najbližšie miesto s dostatočnou hĺbkou pre loď (hľadá po kruhoch do 1,5 km) */
function deepNear(x: number, z: number, need: number): [number, number] | null {
  if (depthAt(x, z) >= need) return [x, z];
  for (let r = 10; r <= 1500; r += 10) {
    const n = Math.max(8, Math.round((r * 6.283) / 10));
    let best: [number, number] | null = null, bd = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, d = depthAt(px, pz);
      if (d >= need && d > bd) { bd = d; best = [px, pz]; }
    }
    if (best) return best;
  }
  return null;
}

/** presunie loď (zastaví ju, odviaže, zdvihne kotvu); vráti false, ak blízko nie je voda */
export function teleport(b: Boat, x: number, z: number): boolean {
  const p = deepNear(x, z, b.def.draft + 0.6);
  if (!p) return false;
  b.x = p[0]; b.z = p[1];
  b.u = b.v = b.r = 0;
  b.moor = null;
  b.anchored = false;
  b.hidden = false;
  b.sink = 0;
  b.capsized = false;
  b.righting = false;
  b.heel = 0;
  return true;
}

/** prestup na loď daného typu; skrytá loď (Santa María, veslica) sa objaví – ak nie je na vode, vedľa hráča */
export function devBoard(t: BoatType): boolean {
  const b = fleet.find((q) => q.type === t);
  if (!b || b === B) return !!b;
  if (b.hidden) {
    const [x, z] = t === 'santamaria' ? [EGG.x, EGG.z] : [B.x + Math.cos(B.hdg) * 25, B.z + Math.sin(B.hdg) * 25];
    if (!teleport(b, x, z)) return false;
  }
  setActive(b);
  return true;
}

let extremes: [string, [number, number]][] | null = null;
/** koncové cípy priehrady (najďalej v 8 smeroch, kde je voda aspoň 2 m) */
function ends(): [string, [number, number]][] {
  if (extremes) return extremes;
  const DIRS: [string, number, number][] = [
    ['Severný cíp', 0, -1], ['Severovýchodný cíp', 0.707, -0.707], ['Východný cíp', 1, 0], ['Juhovýchodný cíp', 0.707, 0.707],
    ['Južný cíp', 0, 1], ['Juhozápadný cíp', -0.707, 0.707], ['Západný cíp', -1, 0], ['Severozápadný cíp', -0.707, -0.707],
  ];
  const best = DIRS.map(() => ({ v: -1e9, p: [0, 0] as [number, number] }));
  for (let j = 0; j < MZ; j += 2)
    for (let i = 0; i < MX; i += 2) {
      const x = GX0 + i * MS, z = GZ0 + j * MS;
      if (depthAt(x, z) < 2) continue;
      DIRS.forEach(([, dx, dz], k) => { const v = x * dx + z * dz; if (v > best[k].v) best[k] = { v, p: [x, z] }; });
    }
  extremes = DIRS.map(([n], k) => [n, best[k].p] as [string, [number, number]]).filter(([, p], k, a) => a.findIndex(([, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 300) === k);
  return extremes;
}

/** predvoľby miest pre presun */
export function devPlaces(): [string, [number, number]][] {
  return [
    ...HARBORS.map((h) => [h.name, [h.x, h.z]] as [string, [number, number]]),
    ...PLACES.filter(([n]) => n !== 'Slanický ostrov'),
    ['Most v Námestove', [(BRIDGE.a[0] + BRIDGE.b[0]) / 2, (BRIDGE.a[1] + BRIDGE.b[1]) / 2]],
    ['Santa María (kotvisko)', [EGG.x + 60, EGG.z]],
    ...ends(),
  ];
}

