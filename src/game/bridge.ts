import type { Boat } from './state';
import type { BoatType } from './boats';

/*
 * Cestný most v Námestove cez Oravskú priehradu. Poloha podľa ortofota 2021 a DMR 5.0:
 * od Námestova vedie cesta ~450 m po úzkom zalesnenom násype (je v teréne), potom most ~301 m
 * nad pôvodným korytom Oravy (dno ~581 m n. m.) na južný breh. Mostovka ~606,9 m n. m. na koncoch,
 * mierne vyklenutá; 9 polí po ~33 m (rozpätie odhadnuté – skutočný projekt nie je k dispozícii).
 * Súradnice: s = pozdĺž mosta od severného konca A, q = naprieč (kladné na západ / ľavú stranu pri pohľade A→B).
 */
export const BRIDGE = {
  a: [-4708.0, 1012.9] as [number, number],
  b: [-4550.9, 1269.6] as [number, number],
  /** výška vrchu mostovky nad hladinou na koncoch a vyklenutie v strede [m] */
  top0: 7.9,
  arch: 0.6,
  /** hĺbka nosnej konštrukcie pod vozovkou [m] */
  depth: 1.7,
  /** šírka mostovky [m] */
  w: 11,
  spans: 9,
  /** pilier: hrúbka pozdĺž mosta, dĺžka naprieč */
  pierT: 1.3,
  pierL: 7.4,
};
const dx = BRIDGE.b[0] - BRIDGE.a[0], dz = BRIDGE.b[1] - BRIDGE.a[1];
export const BR_L = Math.hypot(dx, dz);
export const BR_T: [number, number] = [dx / BR_L, dz / BR_L];
export const BR_N: [number, number] = [-BR_T[1], BR_T[0]];

/** výška vrchu mostovky nad hladinou v mieste s */
export const deckTop = (s: number) => BRIDGE.top0 + BRIDGE.arch * Math.sin(Math.PI * Math.min(1, Math.max(0, s / BR_L)));
/** podjazdná výška (spodok nosníkov nad hladinou) */
export const clearance = (s: number) => deckTop(s) - BRIDGE.depth;
/** polohy pilierov (s) */
export const PIER_S = Array.from({ length: BRIDGE.spans - 1 }, (_, k) => ((k + 1) * BR_L) / BRIDGE.spans);

/** výška lode nad hladinou (stožiar / nadstavba) [m] */
export const AIR: Record<BoatType, number> = { yacht: 12.5, cabin: 9.2, tp52: 24, dinghy: 6.9, santamaria: 18, orava: 7.0, runabout: 1.6, veslica: 1.2 };

export const toBridge = (x: number, z: number) => {
  const rx = x - BRIDGE.a[0], rz = z - BRIDGE.a[1];
  return { s: rx * BR_T[0] + rz * BR_T[1], q: rx * BR_N[0] + rz * BR_N[1] };
};

/**
 * Narazí bod lode (x, z) do mosta? Piliere vždy; mostovka, ak je loď vyššia ako podjazdná výška.
 * Vráti smer odrazu (svet) a či ide o stožiar, inak null. bx, bz = stred lode (strana, z ktorej prišla).
 */
export function bridgeHit(b: Boat, x: number, z: number, pad = 0.15): { dir: number[]; mast: boolean } | null {
  const { s, q } = toBridge(x, z);
  if (s < -2 || s > BR_L + 2 || Math.abs(q) > BRIDGE.w) return null;
  for (const ps of PIER_S) {
    const ds = s - ps;
    if (Math.abs(ds) < BRIDGE.pierT / 2 + pad && Math.abs(q) < BRIDGE.pierL / 2 + pad) {
      // von bokom piliera (bližšia strana)
      const dS = BRIDGE.pierT / 2 + pad - Math.abs(ds), dQ = BRIDGE.pierL / 2 + pad - Math.abs(q);
      if (dS < dQ) { const g = ds >= 0 ? 1 : -1; return { dir: [BR_T[0] * g, BR_T[1] * g], mast: false }; }
      const g = q >= 0 ? 1 : -1;
      return { dir: [BR_N[0] * g, BR_N[1] * g], mast: false };
    }
  }
  if (Math.abs(q) < BRIDGE.w / 2 + 0.3 && s > 0 && s < BR_L && AIR[b.type] > clearance(s)) {
    const qc = toBridge(b.x, b.z).q, g = qc >= 0 ? 1 : -1;
    return { dir: [BR_N[0] * g, BR_N[1] * g], mast: true };
  }
  return null;
}
