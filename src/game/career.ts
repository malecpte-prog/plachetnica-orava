import { clamp } from '../core/math';
import { depthAt, maskAt } from '../world/data';
import { DEFS, type BoatType } from './boats';
import { HARBORS, PIERS, harborOf, moorNow, pierFrame } from './harbors';
import { B, G, dropAnchor, fleet, type Boat } from './state';
import { say } from '../ui/messages';
import { beep, horn } from '../ui/audio';

/*
 * Kariéra: otvorená priehrada ako vo voľnej plavbe, ale s peniazmi, reputáciou a vlastnenými loďami.
 * V prístavoch sa (po priviazaní) dajú prijať úlohy – jachtárska škola, doprava, plavba s hosťami, klubové preteky,
 * výhliadkové plavby MP Orava (s kapitánskym preukazom). V lodenici (Zátoka pri Vtáčom ostrove) sa kupujú lode.
 * Postup sa ukladá v zariadení (localStorage 'orava.career').
 */

export type Lic = 'vodca' | 'kapitan';
export const LIC_NAME: Record<Lic, string> = { vodca: 'Preukaz vodcu plavidla', kapitan: 'Kapitánsky preukaz (MP Orava)' };
/** ceny lodí v lodenici */
export const PRICE: Partial<Record<BoatType, number>> = { cabin: 1200, runabout: 2000, yacht: 3500, tp52: 12000 };
export const KAPITAN = { price: 800, rep: 25 };
const SHOP = 0; // lodenica = Zátoka pri Vtáčom ostrove
const KEY = 'orava.career';

interface SavedPos { x: number; z: number; hdg: number; pier?: number; s?: number; side?: number }
const fresh = () => ({
  money: 200,
  rep: 0,
  owned: ['dinghy'] as BoatType[],
  lic: [] as Lic[],
  lessons: 0, // absolvované lekcie školy (0..3)
  jobs: 0, // splnené úlohy (mení aj ponuku)
  races: 0, wins: 0,
  pos: {} as Record<string, SavedPos>,
});
export const CAR = fresh();
export function hasSave(): boolean {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}
export function careerLoad(): void {
  try {
    const s = localStorage.getItem(KEY);
    if (s) Object.assign(CAR, fresh(), JSON.parse(s));
  } catch { /* poškodené uloženie: nová kariéra */ }
}
export function careerSave(withPos = G.mode === 'career'): void {
  if (withPos) savePositions();
  try { localStorage.setItem(KEY, JSON.stringify(CAR)); } catch { /* bez úložiska */ }
}
export function careerNew(): void {
  Object.assign(CAR, fresh());
  job.cur = null;
  entered = false;
  careerSave();
}
export const hasLic = (l: Lic) => CAR.lic.includes(l);
export const owns = (t: BoatType) => CAR.owned.includes(t);

/** smie hráč v kariére nastúpiť na túto loď? (vlastná, nájdená Santa María, MP Orava s kapitánskym preukazom) */
export function canUse(b: Boat | BoatType): boolean {
  if (G.mode !== 'career') return true;
  const t = typeof b === 'string' ? b : b.type;
  return owns(t) || t === 'santamaria' || (t === 'orava' && hasLic('kapitan'));
}

// ---------- poloha vlastných lodí medzi spusteniami ----------
function savePositions(): void {
  for (const b of fleet) {
    if (!(owns(b.type) || (b.type === 'orava' && hasLic('kapitan'))) || b.hidden) continue;
    const m = b.moor;
    if (m?.tied) CAR.pos[b.type] = { x: b.x, z: b.z, hdg: b.hdg, pier: m.pier, s: m.s / pierFrame(PIERS[m.pier]).L, side: m.side };
    else CAR.pos[b.type] = { x: b.x, z: b.z, hdg: b.hdg };
  }
}
let entered = false;
/** vstup do kariéry (prvýkrát po spustení): vlastné lode tam, kde ostali; Santa María späť na svojom mieste */
export function careerEnter(): void {
  if (entered) return;
  entered = true;
  for (const b of fleet) {
    const p = CAR.pos[b.type];
    if (!p || b.hidden) continue;
    b.moor = null; b.anchored = false;
    b.x = p.x; b.z = p.z; b.hdg = p.hdg; b.u = b.v = b.r = 0;
    if (p.pier === undefined || !moorNow(b, p.pier, p.s ?? 0.5, fleet, p.side ?? 1)) dropAnchor(b);
    b.sailsUp = false; b.sailUp = b.mainUp = b.headUp = 0;
  }
}

// ---------- úlohy ----------
export type JobKind = 'school' | 'cargo' | 'guests' | 'race' | 'tour';
export interface Job {
  kind: JobKind;
  title: string;
  pts: [number, number][]; // bóje, ktoré treba obísť (prejsť blízko)
  idx: number;
  dest: number; // prístav, kde sa úloha končí (priviazať)
  t: number; limit: number; // čas; limit 0 = bez limitu
  pay: number; rep: number;
  bumps0: number;
  heel: number; // hostia: nepohodlie (náklon)
  lesson: number;
  boat: Boat;
}
export const job = { cur: null as Job | null };

/** ponuka v prístave */
export interface Offer { kind: JobKind; title: string; info: string; pay: string; ok: string | null; start: () => void }

const fmtD = (d: number) => (d > 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d) + ' m');
const fmtT = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
/** cestovná rýchlosť typu lode [m/s] (časový limit) */
const VREF: Partial<Record<BoatType, number>> = { dinghy: 2.0, cabin: 2.2, yacht: 2.6, runabout: 8, tp52: 3.6, orava: 4, santamaria: 1.8, veslica: 0.9 };

/** voľná voda pred každým prístavom: odtiaľ sa merajú bóje úloh (zátoky sú úzke a plytké) */
const OPEN: [number, number][] = [[-2850, -800], [-2250, 560], [-850, 2450]];
/** bod na vode v smere hdg od (x, z), ku ktorému vedie voľná voda; skúša aj blízke smery a kratšie vzdialenosti */
function waterPt(x: number, z: number, hdg: number, dist: number, draft: number): [number, number] | null {
  for (const k of [1, 0.8, 0.6, 0.45, 0.3])
    for (const da of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.1, -1.1]) {
      const a = hdg + da, d = dist * k, ex = x + Math.sin(a) * d, ez = z - Math.cos(a) * d;
      let ok = true;
      for (let s = 10; s <= d + 40 && ok; s += 10) {
        const px = x + Math.sin(a) * s, pz = z - Math.cos(a) * s;
        if (maskAt(px, pz) < 0.9 || depthAt(px, pz) < draft + 1) ok = false;
      }
      if (ok) return [ex, ez];
    }
  return null;
}
const windHdg = () => (G.windDirBase * Math.PI) / 180; // smer, odkiaľ fúka (ako kurz)

const LESSONS = [
  { title: 'Lekcia 1: Prvá plavba', info: 'Obopláv bóju s vetrom zboku a vráť sa k mólu.', ang: Math.PI / 2, dist: 320, pay: 60, rep: 2 },
  { title: 'Lekcia 2: Proti vetru', info: 'Bója je proti vetru – križuj (cik-cak) a vráť sa.', ang: 0, dist: 420, pay: 90, rep: 3 },
  { title: 'Lekcia 3: Po vetre a pristátie', info: 'Bója po vetre, späť a jemne priraziť (pod 0,8 kn, bez nárazu). Odmena: preukaz.', ang: Math.PI, dist: 380, pay: 120, rep: 5 },
];
const GOODS = ['náhradné diely do motora', 'čerstvé pečivo', 'poštu', 'lekárničku pre plavčíkov', 'objednávku pre reštauráciu', 'suveníry pre múzeum', 'záchranné vesty', 'súčiastky pre lodenicu'];

function begin(j: Omit<Job, 'idx' | 't' | 'bumps0' | 'heel' | 'boat'>): void {
  job.cur = { ...j, idx: 0, t: 0, bumps0: B.bumps, heel: 0, boat: B };
  beep(700, 0.12, 0.08);
}

/** ponuky v prístave h pre aktuálnu loď */
export function offers(h: number): Offer[] {
  const out: Offer[] = [];
  const t = B.type, sails = B.def.sails && t !== 'santamaria', vod = hasLic('vodca');
  const needV = vod ? null : 'najprv jachtárska škola (preukaz vodcu)';
  // jachtárska škola (len v Zátoke, na plachetnici)
  if (h === SHOP && CAR.lessons < 3) {
    const L = LESSONS[CAR.lessons];
    out.push({
      kind: 'school', title: 'Jachtárska škola · ' + L.title, info: L.info, pay: L.pay + ' € · +' + L.rep + ' rep.',
      ok: sails ? null : 'len na plachetnici',
      start: () => {
        const o = OPEN[h], p = waterPt(o[0], o[1], windHdg() + L.ang, L.dist, B.def.draft);
        if (!p) { say('Bója sa tu nedá postaviť – skús inde.', 3); return; }
        begin({ kind: 'school', title: L.title, pts: [o, p], dest: h, limit: 0, pay: L.pay, rep: L.rep, lesson: CAR.lessons });
        say(L.title + '\n' + L.info + '\n„Odraziť“ (H), vytiahni plachty (L) a vypláv zo zátoky k prvej oranžovej bóji, potom k druhej.', 9, true);
      },
    });
  }
  // doprava do iných prístavov
  HARBORS.forEach((hb, j) => {
    if (j === h) return;
    const d = Math.hypot(hb.x - HARBORS[h].x, hb.z - HARBORS[h].z);
    const what = GOODS[(CAR.jobs * 3 + h * 5 + j) % GOODS.length];
    const limit = Math.round((d * 1.9) / (VREF[t] ?? 2.5) + 120), pay = Math.round(25 + d * 0.035);
    out.push({
      kind: 'cargo', title: 'Doprava: ' + what + ' → ' + hb.name, info: fmtD(d) + ' vzdušnou čiarou · limit ' + fmtT(limit) + ' (neskoro = polovica)',
      pay: pay + ' € · +1 rep.', ok: needV,
      start: () => {
        begin({ kind: 'cargo', title: 'Doprava → ' + hb.name, pts: [], dest: j, limit, pay, rep: 1, lesson: 0 });
        say('Náklad je na palube: ' + what + '.\nDopláv do: ' + hb.name + ' a priraz k mólu do ' + fmtT(limit) + '.', 7, true);
      },
    });
  });
  // plavba s hosťami (nie na jednoplachetnici a veslici)
  if (t !== 'dinghy' && t !== 'veslica') {
    const ang = ((CAR.jobs * 2.39 + h) % 6.283), dist = t === 'runabout' ? 1400 : 700;
    const pay = Math.round((t === 'runabout' ? 110 : 90) + CAR.rep * 0.5);
    out.push({
      kind: 'guests', title: 'Plavba s hosťami', info: 'Hostia sa chcú povoziť: okolo bóje a späť. Platia za pohodlie – malý náklon, žiadne nárazy, jemné pristátie.',
      pay: 'do ' + pay * 2 + ' € · +1–4 rep.', ok: needV,
      start: () => {
        const o = OPEN[h], p = waterPt(o[0], o[1], ang, dist, B.def.draft);
        if (!p) { say('Hostia si to rozmysleli (nenašla sa trasa).', 3); return; }
        begin({ kind: 'guests', title: 'Plavba s hosťami', pts: [p], dest: h, limit: 0, pay, rep: 1, lesson: 0 });
        say('Hostia sú na palube.\nObopláv bóju a vráť sa sem. Nenakláňaj loď viac ako 20°, nenaraz a priraz jemne.', 7, true);
      },
    });
  }
  // klubové preteky
  if (sails) {
    out.push({
      kind: 'race', title: 'Klubové preteky', info: 'Regata so súpermi pri prístave. Štartovné 30 €. Ceny: 1. 250 €, 2. 150 €, 3. 80 €.',
      pay: 'až 250 € · +1–6 rep.', ok: needV ?? (CAR.money < 30 ? 'nemáš na štartovné' : null),
      start: () => startRace(),
    });
  }
  // výhliadková plavba MP Orava
  if (t === 'orava' && h === 2)
    out.push({ kind: 'tour', title: 'Výhliadková plavba', info: 'Okruh na Slanický ostrov a späť s cestujúcimi. Plat podľa hodnotenia (★).', pay: '150 – 400 € · +2–5 rep.', ok: null, start: () => startTourJob() });
  return out;
}
let raceStart: () => boolean = () => false, tourStart: () => void = () => {};
/** regata a výhliadková plavba sa spúšťajú z input.ts (aby sa moduly nezacyklili) */
export function setCareerStarters(r: () => boolean, t: () => void): void { raceStart = r; tourStart = t; }
function startRace(): void {
  B.moor = null;
  if (!raceStart()) return;
  CAR.money -= 30;
  job.cur = null;
  careerSave();
}
function startTourJob(): void { job.cur = null; tourStart(); }

/** výsledok klubových pretekov (volá regata) – vráti text do správy */
export function careerRaceDone(pos: number, n: number): string {
  if (G.mode !== 'career') return '';
  const pay = [250, 150, 80][pos - 1] ?? 0, rep = [6, 4, 2][pos - 1] ?? 1;
  CAR.money += pay; CAR.rep += rep; CAR.races++;
  if (pos === 1) CAR.wins++;
  careerSave();
  void n;
  return '\nCena: ' + pay + ' € · reputácia +' + rep + '. Vráť sa do prístavu.';
}
/** výsledok výhliadkovej plavby (volá tour.ts) */
export function careerTourDone(stars: number): string {
  if (G.mode !== 'career') return '';
  const pay = [150, 250, 400][stars - 1], rep = stars + 2;
  CAR.money += pay; CAR.rep += rep; CAR.jobs++;
  careerSave();
  return '\nPlat kapitána: ' + pay + ' € · reputácia +' + rep;
}

export function cancelJob(): void {
  if (!job.cur) return;
  job.cur = null;
  CAR.rep = Math.max(0, CAR.rep - 1);
  careerSave();
  say('Úloha zrušená (reputácia −1).', 2.5);
}

/** aktuálny cieľ úlohy (bója alebo prístav) */
export function jobTarget(): { x: number; z: number; name: string; buoy: boolean } | null {
  const j = job.cur;
  if (!j) return null;
  if (j.idx < j.pts.length) { const p = j.pts[j.idx]; return { x: p[0], z: p[1], name: 'bója', buoy: true }; }
  const h = HARBORS[j.dest];
  return { x: h.x, z: h.z, name: h.name, buoy: false };
}
/** bóje úlohy na vykreslenie */
export function jobBuoys(): [number, number][] { const j = job.cur; return j ? j.pts.slice(j.idx) : []; }

// ---------- priebeh ----------
const BUMP_COST: Partial<Record<BoatType, number>> = { dinghy: 10, cabin: 15, veslica: 5, yacht: 20, runabout: 20, tp52: 50, orava: 60, santamaria: 40 };
let bumpsSeen = -1, bumpBoat: Boat | null = null, saveT = 0;
/** krátke upozornenie na zmenu peňazí v HUD */
export const flash = { text: '', t: 0, good: true };
function money(d: number, why: string): void {
  CAR.money += d;
  flash.text = (d > 0 ? '+' : '−') + Math.abs(d) + ' € ' + why;
  flash.t = 3;
  flash.good = d > 0;
}

export function careerUpdate(dt: number): void {
  if (flash.t > 0) flash.t -= dt;
  if (G.mode !== 'career') { bumpsSeen = -1; return; }
  // nárazy stoja peniaze (oprava)
  if (bumpBoat !== B) { bumpBoat = B; bumpsSeen = B.bumps; }
  if (B.bumps > bumpsSeen) {
    money(-(BUMP_COST[B.type] ?? 20) * (B.bumps - bumpsSeen), 'oprava');
    bumpsSeen = B.bumps;
  }
  // Santa María: kto ju nájde, má ju
  if (B.type === 'santamaria' && !owns('santamaria')) {
    CAR.owned.push('santamaria');
    CAR.rep += 5;
    careerSave();
    setTimeout(() => say('Santa María je teraz tvoja!\nV kariére sa nepotopí. Nájdeš ju medzi svojimi loďami. Reputácia +5.', 7, true), 9000);
  }
  saveT += dt;
  if (saveT > 15) { saveT = 0; careerSave(); }
  const j = job.cur;
  if (!j) return;
  if (j.boat !== B) { job.cur = null; say('Úloha zrušená – prestúpil si na inú loď.', 3); return; }
  j.t += dt;
  if (j.kind === 'guests') j.heel += Math.max(0, Math.abs(B.heel) - 0.35) * dt;
  if (j.idx < j.pts.length) {
    const p = j.pts[j.idx], R = 14 + B.def.bow + B.def.stern;
    if (Math.hypot(p[0] - B.x, p[1] - B.z) < R) {
      j.idx++;
      beep(990, 0.15, 0.1);
      say(j.idx < j.pts.length ? 'Bója obídená! Ďalšia…' : 'Bója obídená! Vráť sa: ' + HARBORS[j.dest].name + ' a priraz k mólu (H).', 4);
    }
  }
}

/** loď sa priviazala: koniec úlohy? */
export function careerTied(b: Boat): void {
  const j = job.cur;
  if (G.mode !== 'career' || !j || b !== B || j.idx < j.pts.length || harborOf(b.x, b.z) !== j.dest) return;
  const bumps = B.bumps - j.bumps0, v0 = b.moor?.v0 ?? 0;
  let pay = j.pay, rep = j.rep, txt = '';
  if (j.kind === 'school') {
    if (j.lesson === 2 && (bumps > 0 || v0 > 0.42)) {
      job.cur = null;
      beep(300, 0.3, 0.1);
      say('Lekcia 3 nevyšla: ' + (bumps ? 'náraz (' + bumps + '×)' : 'prirazenie príliš rýchlo (' + (v0 * 1.944).toFixed(1) + ' kn)') + '.\nInštruktor: „Skúsime znova.“ Lekciu nájdeš v Úlohách.', 8, true);
      return;
    }
    CAR.lessons = j.lesson + 1;
    txt = 'Lekcia splnená!';
    if (CAR.lessons >= 3 && !hasLic('vodca')) { CAR.lic.push('vodca'); txt += '\nZískal si ' + LIC_NAME.vodca + '! Otvárajú sa ďalšie úlohy: doprava, hostia, klubové preteky.'; }
  } else if (j.kind === 'cargo') {
    const late = j.t > j.limit;
    if (late) { pay = Math.round(pay / 2); rep = 0; }
    txt = late ? 'Doručené, ale neskoro (' + fmtT(j.t) + ' z ' + fmtT(j.limit) + ').' : 'Doručené včas (' + fmtT(j.t) + ')!';
  } else if (j.kind === 'guests') {
    const stars = clamp(3 - bumps - (j.heel > 4 ? 2 : j.heel > 1 ? 1 : 0) - (v0 > 0.45 ? 1 : 0), 1, 3);
    pay = Math.round(j.pay * [0.6, 1.2, 2][stars - 1]);
    rep = [0, 2, 4][stars - 1];
    txt = 'Hostia vystupujú ' + '★'.repeat(stars) + '☆'.repeat(3 - stars) + '\n' + ['Hostia boli vystrašení a mokrí.', 'Pekná plavba, hostia sú spokojní.', 'Nádhera! Hostia ťa odporučia známym.'][stars - 1];
  }
  CAR.money += pay;
  CAR.rep += rep;
  CAR.jobs++;
  job.cur = null;
  careerSave();
  horn();
  say(txt + '\n+' + pay + ' €' + (rep ? ' · reputácia +' + rep : '') + '  ·  spolu ' + CAR.money + ' €', 9, true);
}

// ---------- lodenica ----------
export interface ShopItem { name: string; info: string; price: number; ok: string | null; buy: () => void }
export function shop(h: number): ShopItem[] {
  if (h !== SHOP) return [];
  const out: ShopItem[] = [];
  for (const [t, price] of Object.entries(PRICE) as [BoatType, number][]) {
    if (owns(t)) continue;
    out.push({
      name: DEFS[t].name, info: DEFS[t].info, price, ok: CAR.money < price ? 'chýba ' + (price - CAR.money) + ' €' : null,
      buy: () => { CAR.money -= price; CAR.owned.push(t); careerSave(); beep(880, 0.2, 0.1); say('Kúpil si: ' + DEFS[t].name + '!\nStojí tu v zátoke – prestúp na ňu tlačidlom „Prestúpiť“.', 6, true); },
    });
  }
  if (!hasLic('kapitan'))
    out.push({
      name: LIC_NAME.kapitan, info: 'kurz a skúška · môžeš viesť výletnú loď MP Orava (Prístav č. 1)', price: KAPITAN.price,
      ok: !hasLic('vodca') ? 'najprv preukaz vodcu' : CAR.rep < KAPITAN.rep ? 'treba reputáciu ' + KAPITAN.rep : CAR.money < KAPITAN.price ? 'chýba ' + (KAPITAN.price - CAR.money) + ' €' : null,
      buy: () => { CAR.money -= KAPITAN.price; CAR.lic.push('kapitan'); careerSave(); beep(880, 0.2, 0.1); say('Máš kapitánsky preukaz!\nMP Orava čaká v Prístave č. 1 – výhliadkové plavby nájdeš v Úlohách.', 7, true); },
    });
  return out;
}

/** dá sa otvoriť panel úloh? (kariéra, priviazaná loď v prístave) */
export function jobsHere(): number {
  if (G.mode !== 'career' || G.state === 'title' || !B.moor?.tied) return -1;
  return harborOf(B.x, B.z);
}
export function careerStatus(): string {
  return CAR.money + ' € · reputácia ' + CAR.rep + (hasLic('vodca') ? ' · preukaz ✓' : '') + (hasLic('kapitan') ? ' · kapitán ✓' : '');
}
