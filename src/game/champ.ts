import type { BoatType } from './boats';
import { COURSES, courseById } from './courses';

/*
 * Šampionát: séria regát na pevných tratiach proti tým istým súperom. Body za poradie (1. = 1 bod, …),
 * nedokončené = počet lodí + 1, vyhráva najmenej bodov; pri rovnosti lepšie miesto v poslednej regate.
 * Priebeh sa ukladá (localStorage `orava.champ`), dá sa pokračovať neskôr.
 */
export interface ChampRes { name: string; pos: number; pts: number; time: number; dnf: boolean }
export interface ChampState {
  boat: BoatType;
  races: string[]; // id tratí
  winds: number[]; // G.windLvl pre každú regatu
  names: string[]; // mená súperov (bez hráča)
  results: ChampRes[][];
  done: boolean;
}

export const SERIES: Record<number, { name: string; races: string[]; winds: number[] }> = {
  3: { name: 'Oravský pohár', races: ['vtaci', 'hradza', 'slanicky'], winds: [1, 2, 0] },
  5: { name: 'Majstrovstvá Oravy', races: ['vtaci', 'hradza', 'slanicky', 'rameno', 'velka'], winds: [1, 0, 2, 1, 2] },
};
export const WIND_NAME = ['slabý vietor', 'stredný vietor', 'silný vietor'];

export const champ = { st: null as ChampState | null, len: 3 };
try {
  const s = localStorage.getItem('orava.champ');
  if (s) champ.st = JSON.parse(s) as ChampState;
  champ.len = +(localStorage.getItem('orava.champLen') || 3) === 5 ? 5 : 3;
  if (champ.st && !champ.st.races.every((r) => COURSES.some((c) => c.id === r))) champ.st = null;
} catch { champ.st = null; }

export function champSave(): void {
  try {
    if (champ.st) localStorage.setItem('orava.champ', JSON.stringify(champ.st)); else localStorage.removeItem('orava.champ');
    localStorage.setItem('orava.champLen', String(champ.len));
  } catch { /* bez úložiska */ }
}
/** nový šampionát: mená súperov sa vylosujú raz pre celú sériu */
export function champNew(boat: BoatType, n: number, rivals: string[]): void {
  const s = SERIES[n] ?? SERIES[3];
  champ.st = { boat, races: s.races.slice(), winds: s.winds.slice(), names: rivals, results: [], done: false };
  champSave();
}
export const champActive = () => !!champ.st && !champ.st.done;
export const champIdx = () => champ.st?.results.length ?? 0;
export const champCourse = () => courseById(champ.st!.races[champIdx()]);
export const seriesName = (st: ChampState) => SERIES[st.races.length]?.name ?? 'Šampionát';

/** zapíše výsledok regaty (poradie: mená v poradí, kto nedokončil, má dnf) */
export function champRecord(order: { name: string; time: number; dnf: boolean }[]): void {
  const st = champ.st;
  if (!st || st.done) return;
  const n = order.length;
  st.results.push(order.map((r, i) => ({ name: r.name, pos: i + 1, pts: r.dnf ? n + 1 : i + 1, time: r.time, dnf: r.dnf })));
  if (st.results.length >= st.races.length) st.done = true;
  champSave();
}
export interface ChampRow { name: string; pts: number; per: number[]; last: number }
/** priebežné / celkové poradie */
export function champTable(st: ChampState): ChampRow[] {
  const all = ['Ty', ...st.names];
  const rows = all.map((name) => {
    const per = st.results.map((r) => r.find((x) => x.name === name)?.pts ?? r.length + 1);
    return { name, pts: per.reduce((a, b) => a + b, 0), per, last: per.length ? per[per.length - 1] : 0 };
  });
  return rows.sort((a, b) => a.pts - b.pts || a.last - b.last);
}
