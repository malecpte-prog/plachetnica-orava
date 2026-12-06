import { clamp, wrapA } from '../core/math';
import { beep, horn, thud } from '../ui/audio';
import { say } from '../ui/messages';
import { depthAt, maskAt } from '../world/data';
import type { BoatType } from './boats';
import { B, G, makeBoat, type Boat } from './state';
import { windAt, type WindPt } from './wind';
import { careerRaceDone } from './career';
import { markSeq, type Course, type MarkKind } from './courses';

/*
 * Regata so súpermi: štartová čiara kolmo na vietor, odpočet, 2 okruhy návetrná – záveterná bója,
 * cieľ = prejazd štartovej čiary po vetre. Súperi jachtia podľa tej istej fyziky (stav lode, šoty, kormidlo).
 * Pravidlá: predčasný štart (vráť sa pod čiaru), prednosť pri dotyku (ľavobok ustupuje pravoboku,
 * návetrná loď ustupuje záveternej) – vinník sa musí otočiť o 360°.
 */

export interface Racer {
  b: Boat;
  name: string;
  me: boolean;
  idx: number; // ďalší cieľ: 0 návetrná, 1 záveterná, 2 návetrná, 3 cieľ
  ocs: boolean; // predčasný štart
  fin: number; // čas v cieli (0 = ešte nie)
  dnf?: boolean; // nedokončil (vzdal)
  est: boolean; // čas v cieli je odhad (preteky ukončené skôr, než dojazdil)
  pen: boolean; // nesplnená pokuta (otočka 360°)
  penAcc: number; // koľko sa už otočil [rad]
  hdgPrev: number;
  sdPrev: number;
  tack: number; // súper: strana (+1 / −1) pri križovaní a pri plavbe po vetre
  tackT: number; // čas od posledného obratu
  stuck: number; // ako dlho stojí (uviaznutie, „v protivetre“)
  slot: number; // miesto na štartovej čiare (bočná vzdialenosť od stredu)
  sk: { trim: number; steer: number; lay: number; go: number; ph: number }; // „povaha“ súpera
}

export const NAMES = ['Babia hora', 'Pilsko', 'Roháč', 'Choč', 'Rybárka'];

export const reg = {
  on: false,
  done: false, // hráč už je v cieli
  marks: [] as [number, number][], // ciele po poradí (pre mapu): bóje trate, posledný = stred cieľa
  names: [] as string[],
  buoys: [] as [number, number][], // návetrná, záveterná, koniec čiary (pin), koniec čiary (výbor), [bočná]
  course: null as Course | null, // pevná trať (režim Regata); null = trať pri hráčovi (klubové preteky v kariére)
  over: false, // všetci v cieli (režim Regata → výsledková obrazovka)
  idx: 0, t: 0, cd: 0, best: 0, len: 0,
  Lc: [0, 0] as [number, number], up: [0, -1], px: [1, 0], half: 50,
  racers: [] as Racer[],
  me: null as Racer | null,
  doneT: 0,
  record: false, // hráč zajazdil rekord trate
};
try { reg.best = +(localStorage.getItem('oravaRegBest') || 0) || 0; } catch { /* bez úložiska */ }

/** index cieľa (prejazd čiary) v reg.marks */
export const finIdx = () => reg.marks.length - 1;
let onOver: (() => void) | null = null;
/** režim Regata: zavolá sa, keď dôjde posledná loď */
export function setRaceOver(fn: () => void): void { onOver = fn; }
const bestKey = () => (reg.course ? 'orava.regBest.' + reg.course.id + '.' + (reg.me?.b.type ?? '') : 'oravaRegBest');
const loadBest = () => { try { reg.best = +(localStorage.getItem(bestKey()) || 0) || 0; } catch { reg.best = 0; } };

export const fmtT = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const COUNT = 30; // odpočet štartu [s]
const loa = (b: Boat) => b.def.bow + b.def.stern;
/** uhol voči vetru pri križovaní a najostrejší kurz po vetre (súperi majú len kosatku) */
export const BEAT: Record<string, number> = { yacht: 0.8, cabin: 0.84, tp52: 0.74, dinghy: 0.8 };
export const RUN = 2.55;
/** približná rýchlosť proti vetru pri 12 kn [m/s] – súperi podľa nej odhadujú čas k čiare */
const VUP: Record<string, number> = { yacht: 2.2, cabin: 1.9, tp52: 3.2, dinghy: 2.0 };

/** súperi sa používajú opakovane (ich 3D modely sa stavajú len raz) */
const pool = new Map<BoatType, Boat[]>();
function rival(t: BoatType, i: number): Boat {
  let p = pool.get(t);
  if (!p) pool.set(t, (p = []));
  while (p.length <= i) p.push(makeBoat(t, 0, 0, 0));
  return p[i];
}
/** všetky lode súperov, ktoré kedy jachtili (kvôli 3D modelom) */
export const allRivals = () => [...pool.values()].flat();

function waterOK(x: number, z: number, r = 30) {
  return depthAt(x, z) > B.def.draft + 1.2 && maskAt(x, z) > 0.75 && maskAt(x + r, z) > 0.6 && maskAt(x - r, z) > 0.6 && maskAt(x, z + r) > 0.6 && maskAt(x, z - r) > 0.6;
}

export const sdOf = (b: Boat) => (b.x - reg.Lc[0]) * reg.up[0] + (b.z - reg.Lc[1]) * reg.up[1];
const latOf = (b: Boat) => (b.x - reg.Lc[0]) * reg.px[0] + (b.z - reg.Lc[1]) * reg.px[1];
const at = (s: number, l: number): [number, number] => [reg.Lc[0] + reg.up[0] * s + reg.px[0] * l, reg.Lc[1] + reg.up[1] * s + reg.px[1] * l];

/** trať: návetrná bója tak ďaleko proti vetru, ako to voda dovolí (300–450 m) */
function planCourse(x: number, z: number, half: number, setup: number): number {
  const th = (G.windDirBase * Math.PI) / 180, up = [Math.sin(th), -Math.cos(th)], px = [-up[1], up[0]];
  const ok = (s: number, l: number) => waterOK(x + up[0] * s + px[0] * l, z + up[1] * s + px[1] * l);
  // čiara, priestor pod ňou a záveterná bója
  for (const l of [-half - 30, 0, half + 30]) for (const s of [0, -setup, -setup - 40]) if (!ok(s, l)) return 0;
  if (!ok(-80, 0)) return 0;
  for (let Ld = 450; Ld >= 300; Ld -= 50) {
    let good = true;
    for (let d = 40; d <= Ld + 60 && good; d += 25) for (const l of [-120, 0, 120]) if (!ok(d, l)) { good = false; break; }
    if (good) return Ld;
  }
  return 0;
}

/** hľadá miesto trate: čím dlhšia trať a bližšie k hráčovi, tým lepšie (mriežka 150 m po celej vode) */
function findCourse(half: number, setup: number): [number, number, number] | null {
  let best: [number, number, number] | null = null, bs = -1e9;
  for (let z = -6000; z <= 6000; z += 150)
    for (let x = -8000; x <= 8000; x += 150) {
      if (maskAt(x, z) < 0.9) continue;
      const Ld = planCourse(x, z, half, setup);
      if (!Ld) continue;
      const sc = Ld * 4 - Math.hypot(x - B.x, z - B.z) * 0.25;
      if (sc > bs) { bs = sc; best = [x, z, Ld]; }
    }
  return best;
}

/** postaví hráča a súperov pod štartovú čiaru a spustí odpočet */
/** počet súperov (telefón menej) */
export const rivalCount = () => (MOBILE ? 3 : 4);
export function regattaStart(course: Course | null = null, fixedNames: string[] | null = null): boolean {
  const n = MOBILE ? 3 : 4, all = n + 1, L = loa(B);
  const half = Math.round(25 + all * L * 0.8), setup = Math.round(50 + L * 3);
  let c: [number, number, number] | null;
  if (course) {
    G.windDirBase = course.wind;
    c = [course.x, course.z, course.len];
  } else c = findCourse(half, setup);
  if (!c) { say('Na regatu sa nenašlo dosť miesta.', 4); return false; }
  const [sx, sz, Ld] = c;
  reg.course = course;
  const th = (G.windDirBase * Math.PI) / 180;
  reg.up = [Math.sin(th), -Math.cos(th)];
  reg.px = [-reg.up[1], reg.up[0]];
  reg.Lc = [sx, sz];
  reg.half = half;
  reg.len = Ld;
  const Wm = at(Ld, 0), Lm = at(-80, 0), Rm = at(Ld * 0.5, -Ld * 0.55);
  const seq: MarkKind[] = course ? markSeq(course) : ['W', 'L', 'W'];
  const MK = { W: Wm, L: Lm, R: Rm }, NM = { W: 'návetrná bója', L: 'záveterná bója', R: 'bočná bója' };
  reg.marks = [...seq.map((k) => MK[k]), reg.Lc];
  reg.names = [...seq.map((k) => NM[k]), 'cieľ – prejdi čiaru'];
  reg.buoys = [Wm, Lm, at(0, -half), at(0, half)];
  if (seq.includes('R')) reg.buoys.push(Rm);
  Object.assign(reg, { on: true, done: false, over: false, record: false, idx: 0, t: 0, cd: COUNT, doneT: 0 });

  // miesta na čiare; hráč niekde v strede
  const slots: number[] = [];
  for (let i = 0; i < all; i++) slots.push(-half * 0.75 + (i * 1.5 * half) / (all - 1));
  const mine = slots.splice(Math.floor(all / 2) - (Math.random() < 0.5 ? 1 : 0), 1)[0];
  const names = fixedNames ?? NAMES.slice().sort(() => Math.random() - 0.5);
  reg.racers = [];
  const place = (b: Boat, slot: number, name: string, me: boolean) => {
    const [x, z] = at(-setup + (Math.random() - 0.5) * 20, slot);
    Object.assign(b, {
      x, z, hdg: th - 0.5, u: 0.6, v: 0, r: 0, heel: 0, hr: 0, rud: 0, rudTarget: 0,
      anchored: false, sailsUp: true, sailUp: 1, mainOn: true, headOn: true, mainUp: 1, headUp: 1, main: 1, head: b.type === 'dinghy' ? 0.3 : 1, headsail: 'jib', change: 0, hoist: 1,
      motor: 0, thr: 0, knock: 0, capsized: false, righting: false, aground: 0, side: -1,
      moor: null, towed: false, hidden: false, gear: 0, lever: 0,
    });
    const r: Racer = {
      b, name, me, idx: 0, ocs: false, fin: 0, est: false, pen: false, penAcc: 0, hdgPrev: b.hdg, sdPrev: sdOf(b), tack: -1, tackT: 0, stuck: 0, slot,
      sk: { trim: (Math.random() - 0.5) * 0.16, steer: Math.random(), lay: 0.45 + Math.random() * 0.5, go: -1.5 + Math.random() * 5, ph: Math.random() * 9 },
    };
    reg.racers.push(r);
    return r;
  };
  reg.me = place(B, mine, 'Ty', true);
  slots.forEach((s, i) => place(rival(B.type, i), s, names[i], false));
  loadBest();
  return true;
}

export function cancelRegatta(quiet = false): void {
  reg.on = false;
  reg.racers = [];
  reg.me = null;
  if (!quiet) say('Regata zrušená', 2);
}

/** poradie: v cieli podľa času, inak podľa počtu obídených bójí a vzdialenosti k ďalšej */
export function standings(): Racer[] {
  const score = (r: Racer) => {
    if (r.dnf) return -1e12;
    if (r.fin) return 1e9 - r.fin;
    const m = reg.marks[r.idx];
    return r.idx * 1e5 - Math.hypot(r.b.x - m[0], r.b.z - m[1]) - (r.ocs ? 5e4 : 0);
  };
  return reg.racers.slice().sort((a, b) => score(b) - score(a));
}

const wp: WindPt = { dir: 0, spd: 0, gust: 0, shelter: 1 };

/** riadenie súpera: kurz k cieľu (križovanie / plavba po vetre), šoty, štart */
function aiSail(r: Racer, dt: number): void {
  const b = r.b, P = b.type;
  r.tackT += dt;
  const w = windAt(b.x, b.z, wp), twd = (w.dir * Math.PI) / 180;
  const beat = BEAT[P] ?? 0.8;
  let target: [number, number];
  let luff = false;
  if (r.fin) {
    // v cieli: stiahne plachty a nechá sa unášať
    b.sailsUp = false;
    b.rudTarget = 0;
    return;
  }
  if (reg.cd > 0) {
    // pred štartom: čaká pod čiarou, potom sa rozbehne tak, aby čiaru prešiel po signále
    target = at(0, r.slot);
    const d = Math.hypot(target[0] - b.x, target[1] - b.z), tGo = d / (VUP[P] ?? 2) + 5 + r.sk.go;
    if (reg.cd > tGo || sdOf(b) > -loa(b)) luff = true;
  } else if (r.ocs) target = at(-30, latOf(b) * 0.8);
  else target = reg.marks[r.idx];

  const brg = Math.atan2(target[0] - b.x, -(target[1] - b.z)), rel = wrapA(brg - twd);
  let want: number;
  if (r.pen) want = b.hdg + 1.3 * r.tack;
  else if (luff) want = twd + r.tack * (beat * 0.55);
  else if (Math.abs(rel) < beat || Math.abs(rel) > RUN) {
    const upwind = Math.abs(rel) < beat, ang = upwind ? beat : RUN;
    const hc = twd + r.tack * ang, ho = twd - r.tack * ang;
    const dc = Math.abs(wrapA(brg - hc)), dOther = Math.abs(wrapA(brg - ho));
    const lim = 2 * (upwind ? beat : Math.PI - RUN) * r.sk.lay;
    // obrat pri dosiahnutí „svojej“ hranice, alebo keď je vpredu breh
    const L = 40 + loa(b) * 3, ax = b.x + Math.sin(b.hdg) * L, az = b.z - Math.cos(b.hdg) * L;
    if ((dc - dOther > lim && r.tackT > 12) || ((maskAt(ax, az) < 0.6 || depthAt(ax, az) < b.def.draft + 0.8) && r.tackT > 6)) {
      r.tack = -r.tack;
      r.tackT = 0;
    }
    want = twd + r.tack * ang;
  } else {
    want = brg;
    r.tack = rel >= 0 ? 1 : -1;
  }
  // uviaznutie alebo zastavenie v protivetre: posádka loď odtlačí / otočí (do hlbšej vody)
  r.stuck = Math.abs(b.u) < 0.35 && !b.capsized ? r.stuck + dt : 0;
  if (r.stuck > 5) {
    let h = want;
    if (b.aground > 0) {
      let bd = -1;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, d = depthAt(b.x + Math.sin(a) * 40, b.z - Math.cos(a) * 40) * maskAt(b.x + Math.sin(a) * 40, b.z - Math.cos(a) * 40);
        if (d > bd) { bd = d; h = a; }
      }
      // smer musí ísť plachtiť (nie priamo proti vetru)
      const rw = wrapA(h - twd);
      if (Math.abs(rw) < beat + 0.3) h = twd + (rw >= 0 ? 1 : -1) * (beat + 0.3);
    }
    const e = wrapA(h - b.hdg);
    b.hdg = wrapA(b.hdg + clamp(e, -0.5 * dt, 0.5 * dt));
    if (Math.abs(e) < 0.2) { b.u = 0.8; r.stuck = 0; r.tackT = 0; if (r.pen) r.penAcc += Math.PI; }
  }
  const err = wrapA(want - b.hdg) + Math.sin(G.simT * 0.37 + r.sk.ph) * 0.05 * r.sk.steer;
  b.rudTarget = r.pen ? r.tack : clamp(err * 1.9 - b.r * 1.4, -1, 1);

  // šoty: optimálny uhol k zdanlivému vetru, pri veľkom náklone povolí
  const A = Math.abs(b.AW.a), dep = clamp((Math.abs(b.heel) - 0.4) * 2, 0, 0.6);
  const opt = (ao: number, bmin: number, brng: number) => clamp((A - ao - bmin) / brng + r.sk.trim + dep, 0, 1);
  b.main = luff ? 1 : opt(0.29, 0.06, 1.5);
  if (b.type !== 'dinghy') b.head = luff ? 1 : opt(0.31, 0.12, 1.2);
  b.headsail = 'jib';
}

const contacts = new Map<string, number>();

/** dotyk dvoch lodí: odrazenie a pokuta tomu, kto mal ustúpiť */
function collide(a: Racer, c: Racer, dt: number): void {
  const A = a.b, C = c.b;
  const pts = (b: Boat) => { const q = loa(b) / 4, f = [Math.sin(b.hdg), -Math.cos(b.hdg)]; return [[b.x + f[0] * q, b.z + f[1] * q], [b.x - f[0] * q, b.z - f[1] * q]]; };
  const ra = Math.max(A.def.beam, loa(A) / 4) + 0.2, rc = Math.max(C.def.beam, loa(C) / 4) + 0.2;
  let hit = false;
  for (const p of pts(A))
    for (const q of pts(C)) {
      const dx = q[0] - p[0], dz = q[1] - p[1], d = Math.hypot(dx, dz);
      if (d < ra + rc && d > 1e-3) {
        const o = (ra + rc - d) / 2, nx = dx / d, nz = dz / d;
        A.x -= nx * o; A.z -= nz * o;
        C.x += nx * o; C.z += nz * o;
        hit = true;
      }
    }
  const key = a.name + '|' + c.name;
  const last = contacts.get(key) ?? -99;
  if (!hit) return;
  A.u *= 1 - Math.min(1, dt * 3);
  C.u *= 1 - Math.min(1, dt * 3);
  if (G.simT - last < 8) { contacts.set(key, G.simT); return; }
  contacts.set(key, G.simT);
  if (a.me || c.me) thud(0.5);
  // ktorá loď mala ustúpiť
  const twd = (windAt((A.x + C.x) / 2, (A.z + C.z) / 2, wp).dir * Math.PI) / 180;
  const tackOf = (b: Boat) => (wrapA(twd - b.hdg) >= 0 ? 1 : -1); // +1 pravobok (vietor sprava)
  let bad: Racer, why: string;
  if (tackOf(A) !== tackOf(C)) { bad = tackOf(A) < 0 ? a : c; why = 'loď na ľavoboku ustupuje lodi na pravoboku'; }
  else { bad = sdOf(A) > sdOf(C) ? a : c; why = 'návetrná loď ustupuje záveternej'; }
  const other = bad === a ? c : a;
  if (bad.pen) return;
  bad.pen = true;
  bad.penAcc = 0;
  if (bad.me) say('Dotyk s loďou ' + other.name + '! Mal si ustúpiť – ' + why + '.\nPokuta: otoč sa o 360°.', 5);
  else if (other.me) say(bad.name + ' porušila pravidlo (' + why + ') a musí sa otočiť o 360°.', 4);
}

export function regUpdate(dt: number): void {
  if (!reg.on) return;
  const me = reg.me!;
  for (const r of reg.racers) if (!r.me) aiSail(r, dt);
  // dotyky medzi loďami
  for (let i = 0; i < reg.racers.length; i++)
    for (let j = i + 1; j < reg.racers.length; j++) {
      const a = reg.racers[i], c = reg.racers[j];
      if (Math.abs(a.b.x - c.b.x) + Math.abs(a.b.z - c.b.z) < loa(a.b) + loa(c.b) + 4) collide(a, c, dt);
    }

  if (reg.cd > 0) {
    const p = Math.ceil(reg.cd);
    reg.cd -= dt;
    if (Math.ceil(reg.cd) !== p && (p <= 5 || p === 10 || p === 20)) beep(p <= 1 ? 1200 : 800, 0.15, 0.1);
    if (reg.cd <= 0) {
      horn(false);
      let early = 0;
      for (const r of reg.racers) if (sdOf(r.b) > 0) { r.ocs = true; early++; if (r.me) say('PREDČASNÝ ŠTART!\nVráť sa pod štartovú čiaru a štartuj znova.', 4); }
      if (!me.ocs) say('ŠTART!' + (early ? '\nPredčasne: ' + early + (early === 1 ? ' loď' : ' lode') : ''), 2);
    }
    for (const r of reg.racers) { r.sdPrev = sdOf(r.b); r.hdgPrev = r.b.hdg; }
    reg.idx = me.idx;
    return;
  }
  reg.t += dt;
  for (const r of reg.racers) {
    const b = r.b, sd = sdOf(b);
    // otočka 360° ako pokuta
    if (r.pen) {
      r.penAcc += wrapA(b.hdg - r.hdgPrev);
      if (Math.abs(r.penAcc) >= Math.PI * 2) {
        r.pen = false;
        if (r.me) { say('Pokuta splnená.', 2); beep(900, 0.12, 0.1); }
      }
    }
    r.hdgPrev = b.hdg;
    if (r.fin) { r.sdPrev = sd; continue; }
    if (r.ocs) {
      if (sd < -3) {
        r.ocs = false;
        if (r.me) say('Si späť pod čiarou – teraz štartuj.', 2.5);
      }
    } else if (r.idx < finIdx()) {
      const m = reg.marks[r.idx];
      if (Math.hypot(b.x - m[0], b.z - m[1]) < Math.max(25, loa(b) * 2.5)) {
        r.idx++;
        if (r.me) { beep(1000, 0.12, 0.1); say('Bója! Ďalej: ' + reg.names[r.idx] + '  ·  ' + place(r) + '. miesto', 2.5); }
      }
    } else if (r.sdPrev >= 0 && sd < 0 && Math.abs(latOf(b)) < reg.half + 25) {
      r.fin = reg.t + (r.pen ? 60 : 0);
      if (r.me) finishMe(r);
    }
    r.sdPrev = sd;
  }
  reg.idx = me.idx;
  if (reg.done) reg.doneT += dt;
  if (G.mode === 'regatta' && !reg.over && reg.racers.every((r) => r.fin || r.dnf)) { reg.over = true; onOver?.(); }
  // kariéra: po klubových pretekoch sa trať po chvíli zbalí
  if (G.mode === 'career' && reg.done && reg.doneT > 25) cancelRegatta(true);
}

const place = (r: Racer) => standings().indexOf(r) + 1;

function finishMe(r: Racer): void {
  reg.done = true;
  const pos = place(r), n = reg.racers.length;
  let nb = '';
  if (!reg.best || r.fin < reg.best) {
    reg.best = r.fin;
    reg.record = true;
    nb = '\nNový rekord trate!';
    try { localStorage.setItem(bestKey(), String(r.fin)); } catch { /* bez úložiska */ }
  }
  beep(pos === 1 ? 1500 : 1000, 0.5, 0.15);
  say('Cieľ! ' + pos + '. miesto z ' + n + '  ·  čas ' + fmtT(r.fin) + (r.pen ? ' (vrátane pokuty 60 s)' : '') + nb + (G.mode === 'career' ? careerRaceDone(pos, n) : reg.over ? '' : '\nČakáme na dojazd súperov…'), G.mode === 'career' ? 10 : 6);
}

/** zostávajúca dĺžka trate pre loď [m] (po priamkach cez zvyšné bóje) */
function remaining(r: Racer): number {
  let d = 0, px = r.b.x, pz = r.b.z;
  for (let i = r.idx; i < reg.marks.length; i++) { const m = reg.marks[i]; d += Math.hypot(m[0] - px, m[1] - pz); px = m[0]; pz = m[1]; }
  return d;
}
/** ukončí preteky: kto ešte nie je v cieli, dostane odhadnutý čas (alebo hráč „nedokončil“) */
export function finishAll(meDnf: boolean): void {
  if (!reg.on) return;
  const sp = (VUP[reg.me?.b.type ?? 'yacht'] ?? 2) * 1.15;
  for (const r of reg.racers) {
    if (r.fin) continue;
    if (r.me && meDnf) { r.dnf = true; continue; }
    r.fin = Math.max(reg.t + 1, reg.t + remaining(r) / sp + (r.pen ? 60 : 0) + (r.ocs ? 30 : 0));
    r.est = true;
  }
  reg.over = true;
}
