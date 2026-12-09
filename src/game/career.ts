import { clamp } from '../core/math';
import { depthAt, maskAt } from '../world/data';
import { DEFS, type BoatType } from './boats';
import { HARBORS, PIERS, canBerthAt, harborOf, moorNow, pierFrame } from './harbors';
import { B, FOOT, G, dropAnchor, fleet, type Boat } from './state';
import { floatPhysics } from './physics';
import { SB, stowBoat, unstow } from './shipBoat';
import { reg } from './regatta';
import { tour } from './tour';
import { isStorm, wxRestore, wxState } from './weather';
import { say } from '../ui/messages';
import { beep, horn } from '../ui/audio';

/*
 * Kariéra: otvorená priehrada ako vo voľnej plavbe, ale s peniazmi, reputáciou a vlastnenými loďami.
 * V prístavoch sa (po priviazaní) dajú prijať úlohy – jachtárska škola, doprava, plavba s hosťami, klubové preteky,
 * výhliadkové plavby MP Orava (s kapitánskym preukazom). V lodenici (Zátoka pri Vtáčom ostrove) sa kupujú lode.
 * Postup sa ukladá v zariadení (localStorage 'orava.career').
 * Na vode občas príde rádiové volanie o pomoc (záchrana): prevrátená jednoplachetnica (pomôcť postaviť)
 * alebo čln bez paliva (odtiahnuť do prístavu). V lodenici sa dajú lode aj vylepšiť (`UPG`).
 */

export type Lic = 'vodca' | 'kapitan';
export const LIC_NAME: Record<Lic, string> = { vodca: 'Preukaz vodcu plavidla', kapitan: 'Kapitánsky preukaz (MP Orava)' };
/** ceny lodí v lodenici */
export const PRICE: Partial<Record<BoatType, number>> = { cabin: 1200, runabout: 2000, yacht: 3500, tp52: 12000 };
export const KAPITAN = { price: 800, rep: 25 };
const SHOP = 0; // lodenica = Zátoka pri Vtáčom ostrove
/** základňa Santa Márie = Slanický ostrov */
const SANTA_BASE = 1;
const KEY = 'orava.career';

/** go = loď sa plavila (rýchlosť a plachty), cr = plachty Santa Márie */
interface SavedPos { x: number; z: number; hdg: number; pier?: number; s?: number; side?: number; carried?: boolean; go?: Partial<Boat>; cr?: { set: boolean[]; up: number[]; tgt: number[]; ang: number[] } }
const GO = ['u', 'v', 'r', 'sailsUp', 'mainOn', 'headOn', 'mainUp', 'headUp', 'sailUp', 'gear', 'lever', 'headsail'] as const;
const fresh = () => ({
  money: 200,
  rep: 0,
  owned: ['dinghy'] as BoatType[],
  lic: [] as Lic[],
  lessons: 0, // absolvované lekcie školy (0..3)
  jobs: 0, // splnené úlohy (mení aj ponuku)
  races: 0, wins: 0,
  pos: {} as Record<string, SavedPos>,
  up: {} as Record<string, string[]>, // vylepšenia podľa typu lode
  rescues: 0,
  wx: undefined as ReturnType<typeof wxState> | undefined, // počasie a čas v kariére
  act: '' as BoatType | '', // loď, na ktorej bol hráč naposledy (Pokračovať)
  sb: undefined as typeof SB | undefined, // čln Santa Márie: vlečné lano, malá kotva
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
  if (withPos || G.mode === 'career') CAR.wx = wxState();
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
// (Santa María a jej čln sa ukladajú aj počas dlhej cesty domov, kým ešte nie sú hráčove)
function savePositions(): void {
  if (!entered) return; // ešte v menu: lode stoja na štartových miestach, uložené polohy neprepisovať
  for (const b of fleet) {
    const keep = owns(b.type) || (b.type === 'orava' && hasLic('kapitan')) || b.type === 'santamaria' || b.type === 'veslica';
    if (!keep || b.hidden || b.npc || b.sink > 0) continue;
    const m = b.moor;
    let p: SavedPos;
    if (b.carried) p = { x: b.x, z: b.z, hdg: b.hdg, carried: true };
    else if (m?.tied) p = { x: b.x, z: b.z, hdg: b.hdg, pier: m.pier, s: m.s / pierFrame(PIERS[m.pier]).L, side: m.side };
    else {
      p = { x: b.x, z: b.z, hdg: b.hdg };
      if (!b.anchored && !b.capsized) {
        const go: Record<string, unknown> = {};
        for (const k of GO) go[k] = b[k];
        p.go = go as Partial<Boat>;
        if (b.cr) p.cr = { set: [...b.cr.set], up: [...b.cr.up], tgt: [...b.cr.tgt], ang: [...b.cr.ang] };
      }
    }
    CAR.pos[b.type] = p;
  }
  if (!FOOT.on || B.moor?.tied) CAR.act = B.type;
  CAR.sb = { ...SB };
}
let entered = false;
/** vstup do kariéry (prvýkrát po spustení): vlastné lode tam, kde ostali; Santa María späť na svojom mieste */
export function careerEnter(): void {
  if (entered) return;
  entered = true;
  wxRestore(CAR.wx);
  // nájdené lode z easter eggu sú v kariére normálne lode
  for (const b of fleet) if (!b.npc && (b.type === 'santamaria' || b.type === 'veslica') && owns(b.type)) { b.secret = false; b.hidden = false; }
  for (const b of fleet) {
    const p = CAR.pos[b.type];
    if (!p || b.npc || (b.hidden && b.type !== 'veslica')) continue;
    if (p.carried) { stowBoat(); continue; } // čln na palube Santa Márie
    if (b.carried || b.hidden) { unstow(b); b.hidden = false; }
    b.moor = null; b.anchored = false;
    b.x = p.x; b.z = p.z; b.hdg = p.hdg; b.u = b.v = b.r = 0;
    b.sailsUp = false; b.sailUp = b.mainUp = b.headUp = 0;
    if (p.pier !== undefined && moorNow(b, p.pier, p.s ?? 0.5, fleet, p.side ?? 1)) continue;
    if (!p.go) { dropAnchor(b); continue; }
    // plavila sa: pokračuje rovnakou rýchlosťou a s rovnakými plachtami
    Object.assign(b, p.go);
    if (p.cr && b.cr) for (const k of ['set', 'up', 'tgt', 'ang'] as const) (b.cr[k] as unknown[]).splice(0, p.cr[k].length, ...p.cr[k]);
  }
  const v = fleet.find((b) => b.type === 'veslica' && !b.npc), sb = CAR.sb;
  if (sb && v) {
    SB.tow = sb.tow && !v.carried;
    SB.kedge = sb.kedge === 'boat' && v.carried ? 'ship' : sb.kedge;
    SB.kx = sb.kx; SB.kz = sb.kz;
  }
}
/** loď, na ktorej hráč skončil (tlačidlo Pokračovať v menu kariéry) */
export function lastBoat(): BoatType | null {
  const t = CAR.act;
  return t && fleet.some((b) => b.type === t && !b.npc) && canUse(t) ? t : null;
}

// ---------- úlohy ----------
export type JobKind = 'school' | 'cargo' | 'guests' | 'race' | 'tour' | 'rescue';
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
  // záchrana
  sub?: 'capsize' | 'fuel';
  npc?: Boat;
  phase?: 'go' | 'help' | 'tow';
  hold?: number;
}
export const job = { cur: null as Job | null };

/** ponuka v prístave */
export interface Offer { kind: JobKind; title: string; info: string; pay: string; ok: string | null; start: () => void }

const fmtD = (d: number) => (d > 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d) + ' m');
const fmtT = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
/** cestovná rýchlosť typu lode [m/s] (časový limit) */
const VREF: Partial<Record<BoatType, number>> = { dinghy: 2.0, cabin: 2.2, yacht: 2.6, runabout: 8, tp52: 3.6, orava: 4, santamaria: 1.8, veslica: 0.9 };

/** voľná voda pred každým prístavom: odtiaľ sa merajú bóje úloh (zátoky sú úzke a plytké) */
const OPEN: [number, number][] = [[-2850, -800], [-2250, 560], [-850, 2450], [-2460, 985]];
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

/** prístav s lepšou ponukou (★, +50 % za dopravu a hostí); mení sa po každej splnenej úlohe */
export const bonusHarbor = () => (CAR.jobs * 2 + 1) % HARBORS.length;
/** násobok odmeny: bonusový prístav, búrka */
const payK = (h: number) => (h === bonusHarbor() ? 1.5 : 1) * (isStorm() ? 1.5 : 1);
const tag = (h: number) => (h === bonusHarbor() ? ' ★' : '') + (isStorm() ? ' ⚡' : '');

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
    if (j === h || !canBerthAt(j, B)) return; // napr. Prístav č. 2 má zatiaľ len pontón pre dopravné lode
    const d = Math.hypot(hb.x - HARBORS[h].x, hb.z - HARBORS[h].z);
    const what = GOODS[(CAR.jobs * 3 + h * 5 + j) % GOODS.length];
    const limit = Math.round((d * 1.9) / (VREF[t] ?? 2.5) + 120), pay = Math.round((25 + d * 0.035) * payK(h));
    out.push({
      kind: 'cargo', title: 'Doprava: ' + what + ' → ' + hb.name + tag(h), info: fmtD(d) + ' vzdušnou čiarou · limit ' + fmtT(limit) + ' (neskoro = polovica)',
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
    const pay = Math.round(((t === 'runabout' ? 110 : 90) + CAR.rep * 0.5) * payK(h));
    out.push({
      kind: 'guests', title: 'Plavba s hosťami' + tag(h), info: 'Hostia sa chcú povoziť: okolo bóje a späť. Platia za pohodlie – malý náklon, žiadne nárazy, jemné pristátie.',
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

/** loď v núdzi zmizne (odovzdaná / úloha zrušená) */
function releaseNpc(j: Job | null, delay = 0): void {
  const n = j?.npc;
  if (!n) return;
  n.towed = false;
  if (delay > 0) { leaving = { b: n, t: delay }; return; }
  n.hidden = true; n.capsized = false;
}
let leaving: { b: Boat; t: number } | null = null;
export function cancelJob(): void {
  if (!job.cur) return;
  releaseNpc(job.cur);
  job.cur = null;
  CAR.rep = Math.max(0, CAR.rep - 1);
  careerSave();
  say('Úloha zrušená (reputácia −1).', 2.5);
}

/** aktuálny cieľ úlohy (bója alebo prístav) */
export function jobTarget(): { x: number; z: number; name: string; buoy: boolean } | null {
  const j = job.cur;
  if (!j && G.mode === 'career' && B.type === 'santamaria' && !owns('santamaria')) { const h = HARBORS[SANTA_BASE]; return { x: h.x, z: h.z, name: h.name, buoy: false }; }
  if (!j) return null;
  if (j.kind === 'rescue' && j.phase !== 'tow') return { x: j.npc!.x, z: j.npc!.z, name: j.sub === 'fuel' ? 'čln bez paliva' : 'prevrátená loď', buoy: false };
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
export function money(d: number, why: string): void {
  CAR.money += d;
  flash.text = (d > 0 ? '+' : '−') + Math.abs(d) + ' € ' + why;
  flash.t = 3;
  flash.good = d > 0;
}

export function careerUpdate(dt: number): void {
  if (flash.t > 0) flash.t -= dt;
  if (leaving) { leaving.t -= dt; floatPhysics(leaving.b, dt); leaving.b.heel *= 1 - Math.min(1, dt * 0.8); if (leaving.t <= 0) { leaving.b.hidden = true; leaving = null; } }
  if (G.mode !== 'career') { bumpsSeen = -1; B.sailK = B.motorK = 1; alarm.on = false; return; }
  // vylepšenia aktuálnej lode
  B.sailK = hasUp(B.type, 'plachty') ? 1.08 : 1;
  B.motorK = hasUp(B.type, 'motor') ? 1.25 : 1;
  depthAlarm(dt);
  radioUpdate(dt);
  // nárazy stoja peniaze (oprava)
  if (bumpBoat !== B) { bumpBoat = B; bumpsSeen = B.bumps; }
  if (B.bumps > bumpsSeen) {
    money(-Math.round((BUMP_COST[B.type] ?? 20) * (hasUp(B.type, 'trup') ? 0.4 : 1)) * (B.bumps - bumpsSeen), 'oprava');
    bumpsSeen = B.bumps;
  }
  // Santa María: kto ju dovezie do domáceho prístavu a zakotví (alebo priviaže), má ju – a k nej aj veslicu
  if (B.type === 'santamaria' && !owns('santamaria') && (B.anchored || B.moor?.tied) && Math.hypot(B.x - HARBORS[SANTA_BASE].x, B.z - HARBORS[SANTA_BASE].z) < 400) santaHome();
  saveT += dt;
  if (saveT > 15) { saveT = 0; careerSave(); }
  const j = job.cur;
  if (!j) return;
  if (j.boat !== B) { releaseNpc(j); job.cur = null; say('Úloha zrušená – prestúpil si na inú loď.', 3); return; }
  j.t += dt;
  if (j.kind === 'rescue') { rescueUpdate(j, dt); return; }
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
  if (j.kind === 'rescue' && j.phase !== 'tow') return;
  const bumps = B.bumps - j.bumps0, v0 = b.moor?.v0 ?? 0;
  let pay = j.pay, rep = j.rep, txt = '';
  if (j.kind === 'rescue') {
    releaseNpc(j);
    CAR.rescues++;
    txt = 'Čln je v prístave, posádka ďakuje!';
  } else if (j.kind === 'school') {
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
  // vylepšenia lode, na ktorej hráč práve je
  if (owns(B.type))
    for (const u of UPG) {
      if (!u.for(B.type) || hasUp(B.type, u.id)) continue;
      const price = Math.round(u.price(BASE[B.type] ?? 1000) / 10) * 10;
      out.push({
        name: u.name + ' · ' + DEFS[B.type].name, info: u.info, price, ok: CAR.money < price ? 'chýba ' + (price - CAR.money) + ' €' : null,
        buy: () => { CAR.money -= price; (CAR.up[B.type] ??= []).push(u.id); careerSave(); beep(880, 0.2, 0.1); say('Vylepšené: ' + u.name + ' (' + DEFS[B.type].name + ').', 4, true); },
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
  // Santa María úlohy neberie (plavba domov je sama osebe úloha)
  if (G.mode !== 'career' || G.state === 'title' || !B.moor?.tied || B.type === 'santamaria') return -1;
  return harborOf(B.x, B.z);
}
export function careerStatus(): string {
  return CAR.money + ' € · reputácia ' + CAR.rep + (hasLic('vodca') ? ' · preukaz ✓' : '') + (hasLic('kapitan') ? ' · kapitán ✓' : '');
}

// ---------- vylepšenia ----------
const BASE: Partial<Record<BoatType, number>> = { dinghy: 600, cabin: 1200, runabout: 2000, yacht: 3500, tp52: 12000, santamaria: 4000 };
const UPG: { id: string; name: string; info: string; for: (t: BoatType) => boolean; price: (base: number) => number }[] = [
  { id: 'plachty', name: 'Nové plachty', info: 'o 8 % viac sily – rýchlejšia loď', for: (t) => DEFS[t].sails, price: (b) => b * 0.25 },
  { id: 'motor', name: 'Silnejší motor', info: 'o 25 % viac ťahu', for: (t) => t === 'runabout' || t === 'yacht' || t === 'cabin', price: (b) => b * 0.3 },
  { id: 'trup', name: 'Spevnený trup', info: 'opravy po nárazoch o 60 % lacnejšie', for: () => true, price: (b) => b * 0.15 + 50 },
  { id: 'hlbkomer', name: 'Hĺbkomer s alarmom', info: 'pípa, keď je pod kýlom málo vody', for: () => true, price: () => 80 },
];
export const hasUp = (t: BoatType, id: string) => !!CAR.up[t]?.includes(id);
export const upgradesOf = (t: BoatType) => UPG.filter((u) => hasUp(t, u.id)).map((u) => u.name);

/** hĺbkomer s alarmom: varovanie pred plytčinou */
export const alarm = { on: false, depth: 0 };
let alarmT = 0;
function depthAlarm(dt: number): void {
  alarm.on = hasUp(B.type, 'hlbkomer') && !B.moor && !B.anchored && Math.abs(B.u) > 0.3 && B.depth < B.def.draft + 1.3;
  alarm.depth = B.depth;
  alarmT -= dt;
  if (alarm.on && alarmT <= 0) { alarmT = 1; beep(1300, 0.08, 0.06); }
}

// ---------- záchrana ----------
/** čakajúce rádiové volanie */
export const radio = { t: 0, sub: 'capsize' as 'capsize' | 'fuel', x: 0, z: 0, wait: 120, dist: 0 };
const npcOf = (t: BoatType) => fleet.find((b) => b.npc && b.type === t);
const DIRS = ['severe', 'severovýchode', 'východe', 'juhovýchode', 'juhu', 'juhozápade', 'západe', 'severozápade'];
function radioUpdate(dt: number): void {
  if (radio.t > 0) {
    radio.t -= dt;
    if (radio.t <= 0) { radio.wait = 120; say('Rádio: o pomoc sa už postaral niekto iný.', 2.5); }
    return;
  }
  if (job.cur || !hasLic('vodca') || B.moor || B.anchored || reg.on || tour.on || B.type === 'veslica' || B.type === 'santamaria' || B.capsized) return;
  radio.wait -= dt * (isStorm() ? 2 : 1);
  if (radio.wait > 0) return;
  radio.wait = 150 + Math.random() * 150;
  const tow = B.type !== 'dinghy' && Math.random() < 0.5;
  const p = waterPt(B.x, B.z, Math.random() * 6.283, 450 + Math.random() * 600, 1.5);
  if (!p) return;
  Object.assign(radio, { t: 35, sub: tow ? 'fuel' : 'capsize', x: p[0], z: p[1], dist: Math.hypot(p[0] - B.x, p[1] - B.z) });
  const a = Math.atan2(p[0] - B.x, -(p[1] - B.z)), dir = DIRS[Math.round(((a + 6.283) % 6.283) / 0.785) % 8];
  beep(520, 0.15, 0.08); setTimeout(() => beep(620, 0.15, 0.08), 200);
  say('Rádio: ' + (tow ? 'motorový čln bez paliva' : 'prevrátená jednoplachetnica, jachtár vo vode') + ' – ' + fmtD(radio.dist) + ' na ' + dir + '!\nPomôžeš? Tlačidlo „📻 Prijať“ (R).', 8, true);
}
/** prijať rádiové volanie */
export function acceptRadio(): void {
  if (radio.t <= 0 || job.cur) return;
  radio.t = 0;
  const n = npcOf(radio.sub === 'fuel' ? 'runabout' : 'dinghy');
  if (!n) return;
  Object.assign(n, { x: radio.x, z: radio.z, hdg: Math.random() * 6.283, u: 0, v: 0, r: 0, hidden: false, anchored: false, moor: null, towed: false, sink: 0 });
  if (radio.sub === 'capsize') Object.assign(n, { capsized: true, heel: 1.45, sailsUp: true, mainUp: 1, sailUp: 1, side: 1 });
  else Object.assign(n, { capsized: false, heel: 0, lever: 0.2 });
  const limit = Math.round(radio.dist / (VREF[B.type] ?? 2.5) * 1.6 + 90);
  const k = isStorm() ? 1.5 : 1;
  begin({ kind: 'rescue', title: radio.sub === 'fuel' ? 'Záchrana: čln bez paliva' : 'Záchrana: prevrátená loď', pts: [], dest: -1, limit, pay: Math.round((radio.sub === 'fuel' ? 220 : 140) * k), rep: radio.sub === 'fuel' ? 5 : 4, lesson: 0 });
  Object.assign(job.cur!, { sub: radio.sub, npc: n, phase: 'go', hold: 0 });
  say(radio.sub === 'fuel' ? 'Plav k člnu (značka na mape), spomaľ pri ňom – posádka chytí lano.' : 'Plav k prevrátenej lodi (značka na mape) a zastav pri nej – pomôžeš ju postaviť.', 6, true);
}
function rescueUpdate(j: Job, dt: number): void {
  const n = j.npc!;
  floatPhysics(n, dt);
  if (j.sub === 'capsize' && j.phase !== 'tow') n.heel = 1.45;
  const d = Math.hypot(n.x - B.x, n.z - B.z), near = d < 10 + B.def.bow + B.def.stern;
  if (j.phase === 'go') {
    if (near && Math.abs(B.u) < 0.7) { j.phase = 'help'; j.hold = 0; beep(700, 0.1, 0.08); say(j.sub === 'fuel' ? 'Posádka hádže lano… drž sa pri člne.' : 'Pomáhaš jachtárovi postaviť loď… drž sa pri nej.', 3); }
  } else if (j.phase === 'help') {
    if (!near || Math.abs(B.u) > 1.2) { j.phase = 'go'; say('Príliš ďaleko – vráť sa k lodi a spomaľ.', 2.5); return; }
    j.hold! += dt;
    if (j.sub === 'capsize' && j.hold! >= 6) {
      const late = j.t > j.limit, pay = late ? Math.round(j.pay * 0.6) : j.pay, rep = late ? 2 : j.rep;
      n.capsized = false;
      releaseNpc(j, 25);
      CAR.money += pay; CAR.rep += rep; CAR.jobs++; CAR.rescues++;
      job.cur = null;
      careerSave();
      horn(false);
      say('Loď stojí, jachtár je v poriadku a ďakuje!' + (late ? ' (prišiel si neskoro)' : '') + '\n+' + pay + ' € · reputácia +' + rep, 7, true);
    } else if (j.sub === 'fuel' && j.hold! >= 4) {
      j.phase = 'tow';
      n.towed = true;
      let bi = 0, bd = 1e9;
      HARBORS.forEach((hb, i) => { const dd = Math.hypot(hb.x - B.x, hb.z - B.z); if (dd < bd) { bd = dd; bi = i; } });
      j.dest = bi;
      j.limit = Math.round(j.t + (bd * 2) / Math.min(VREF[B.type] ?? 2.5, 4) + 120);
      beep(500, 0.15, 0.08);
      say('Lano je uviazané. Odtiahni čln do prístavu: ' + HARBORS[bi].name + ' a priraz k mólu (H).\nS člnom na lane plávaš pomalšie.', 7, true);
    }
  } else {
    // vlečenie: čln drží za kormou na lane
    const L = 8 + B.def.stern + n.def.bow, f = [Math.sin(B.hdg), -Math.cos(B.hdg)];
    const sx = B.x - f[0] * B.def.stern, sz = B.z - f[1] * B.def.stern;
    let dx = n.x - sx, dz = n.z - sz;
    const dd = Math.hypot(dx, dz) || 1;
    if (dd > L) { n.x = sx + (dx / dd) * L; n.z = sz + (dz / dd) * L; }
    dx = sx - n.x; dz = sz - n.z;
    n.hdg = Math.atan2(dx, -dz);
    n.u = Math.max(0, B.u);
    // odpor vlečeného člna
    B.u -= dt * 0.03 * B.u * Math.abs(B.u) + dt * 0.04 * B.u;
  }
}
/** lano medzi hráčom a vlečeným člnom (body v svete) alebo null */
export function towLine(): [number[], number[]] | null {
  const j = job.cur;
  if (!j || j.phase !== 'tow' || !j.npc) return null;
  const n = j.npc, f = [Math.sin(B.hdg), -Math.cos(B.hdg)], g = [Math.sin(n.hdg), -Math.cos(n.hdg)];
  return [[B.x - f[0] * B.def.stern, 0.6, B.z - f[1] * B.def.stern], [n.x + g[0] * n.def.bow, 0.6, n.z + g[1] * n.def.bow]];
}

// ---------- Santa María ----------
/** Santa María dovezená domov: patrí hráčovi, múzeum zaplatí odmenu, posádka daruje veslicu */
function santaHome(): void {
  CAR.owned.push('santamaria');
  CAR.money += 500;
  CAR.rep += 10;
  const s = fleet.find((b) => b.type === 'santamaria' && !b.npc);
  if (s) s.secret = false;
  if (!owns('veslica')) CAR.owned.push('veslica'); // čln lode (leží na palube alebo pri nej)
  careerSave();
  horn();
  say('Santa María je doma – a je tvoja!\nMúzeum ti za nález vyplatilo 500 €, reputácia +10.\nPatrí ti aj jej čln – veslica Venus (na palube; „Spustiť čln“).', 10, true);
}
