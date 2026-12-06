/*
 * Pevné regatové trate (regata aj šampionát). Poloha stredu štartovej čiary a smer vetra sú vybrané tak,
 * aby sa celá trať aj s priestorom pod čiarou zmestila na hlbokú vodu aj pre TP52
 * (overené na mape vody a hĺbok – skript na hľadanie: rovnaké pravidlá ako waterOK v regatta.ts).
 *  wl  = návetrná–záveterná: návetrná, záveterná, … návetrná, cieľ po vetre cez štartovú čiaru
 *  tri = trojuholník: návetrná, bočná, záveterná, návetrná (+ ďalšie okruhy záveterná–návetrná), cieľ
 */
export interface Course {
  id: string;
  name: string;
  info: string;
  x: number; // stred štartovej čiary
  z: number;
  wind: number; // smer, odkiaľ fúka [°]
  len: number; // vzdialenosť návetrnej bóje od čiary [m]
  kind: 'wl' | 'tri';
  laps: number;
}

export const COURSES: Course[] = [
  { id: 'vtaci', name: 'Vtáčí ostrov', info: 'krátka návetrná–záveterná · 2 okruhy · západný vietor', x: -3000, z: 300, wind: 270, len: 350, kind: 'wl', laps: 2 },
  { id: 'hradza', name: 'Pri hrádzi', info: 'krátky trojuholník · južný vietor', x: 700, z: 2400, wind: 170, len: 400, kind: 'tri', laps: 1 },
  { id: 'slanicky', name: 'Slanický ostrov', info: 'trojuholník s bočnou bójou · vietor od juhozápadu', x: -1100, z: 950, wind: 250, len: 450, kind: 'tri', laps: 1 },
  { id: 'rameno', name: 'Severovýchodné rameno', info: 'dlhé stúpanie ramenom a späť po vetre · severovýchodný vietor', x: 3250, z: -2450, wind: 50, len: 850, kind: 'wl', laps: 1 },
  { id: 'velka', name: 'Veľká voda', info: 'dlhá návetrná–záveterná · 2 okruhy · juhozápadný vietor', x: 450, z: 1900, wind: 200, len: 600, kind: 'wl', laps: 2 },
];

export type MarkKind = 'W' | 'R' | 'L';
/** poradie bójí trate (bez cieľa) */
export function markSeq(c: Course): MarkKind[] {
  const s: MarkKind[] = c.kind === 'tri' ? ['W', 'R', 'L', 'W'] : ['W'];
  for (let i = 1; i < c.laps; i++) s.push('L', 'W');
  return s;
}
/** dĺžka trate [km] približne (po priamkach) */
export function courseKm(c: Course): number {
  const W = c.len, L = 80;
  let d = 0, prev: MarkKind | 'S' = 'S';
  const leg = (a: MarkKind | 'S', b: MarkKind | 'S') => {
    const p = (k: MarkKind | 'S'): [number, number] => (k === 'W' ? [W, 0] : k === 'L' ? [-L, 0] : k === 'R' ? [W * 0.5, -W * 0.55] : [0, 0]);
    const [s1, l1] = p(a), [s2, l2] = p(b);
    return Math.hypot(s2 - s1, l2 - l1);
  };
  for (const m of markSeq(c)) { d += leg(prev, m); prev = m; }
  d += leg(prev, 'S');
  return d / 1000;
}

let sel = { course: 'vtaci', boat: 'yacht' };
try { sel = { ...sel, ...JSON.parse(localStorage.getItem('orava.raceSel') || '{}') }; } catch { /* bez úložiska */ }
/** posledná voľba trate a lode v menu regaty */
export const raceSel = sel;
export function saveRaceSel(): void { try { localStorage.setItem('orava.raceSel', JSON.stringify(sel)); } catch { /* bez úložiska */ } }
export const courseById = (id: string) => COURSES.find((c) => c.id === id) ?? COURSES[0];
