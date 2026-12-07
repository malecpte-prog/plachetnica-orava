import * as THREE from 'three';
import { LIGHT, SUN, ZEN, shared } from '../core/materials';
import { clamp, lerp } from '../core/math';
import { G, WINDS } from './state';
import { say } from '../ui/messages';
import { beep, thud } from '../ui/audio';

/*
 * Denná doba a počasie.
 * Čas plynie (1 herná hodina = 2 minúty) od 5:30 do 21:30, potom začne nový deň; dá sa aj zastaviť na zvolenej hodine.
 * Počasie: jasno, oblačno, hmla (len ráno), búrka (silný nárazový vietor, dážď, blesky); „premenlivé“ sa samo strieda
 * a búrku vopred ohlási rádio. Svetlo sa mení cez spoločné uniformy (SUN, LIGHT) – platí pre terén, vodu, lode aj oblohu.
 */
export type Wx = 'clear' | 'cloudy' | 'fog' | 'storm';
export const WX_NAME: Record<Wx, string> = { clear: 'jasno', cloudy: 'oblačno', fog: 'hmla', storm: 'búrka' };
/** voľba v menu: 'auto' = premenlivé, inak stále rovnaké */
export type WxSet = 'auto' | Wx;
export const WXSET_NAME: Record<WxSet, string> = { auto: 'Premenlivé', clear: 'Jasno', cloudy: 'Oblačno', fog: 'Hmla', storm: 'Búrka' };
/** voľba času: -1 = plynie, inak pevná hodina */
export const TIMES: [number, string][] = [[-1, 'plynie'], [7, 'ráno'], [12, 'poludnie'], [16, 'popoludnie'], [20.2, 'západ slnka']];

const ls = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const WX = {
  set: ls('orava.wx', 'auto') as WxSet,
  timeSet: Number(ls('orava.time', '-1')),
  hour: 9.5, // aktuálna hodina
  cur: 'clear' as Wx, // aktuálne počasie
  next: null as Wx | null, // ohlásená zmena
  nextT: 0, // o koľko sekúnd príde ohlásená zmena
  stateT: 240, // ako dlho ešte vydrží aktuálne počasie (premenlivé)
  mix: { cloud: 0, fog: 0, storm: 0 }, // plynulý prechod 0..1
  rain: 0, // sila dažďa 0..1 (kreslí rain.ts)
  flash: 0, // blesk (jas)
  zen: ZEN, // farba zenitu oblohy (zdieľaná s materiálmi)
  cover: 0, // oblačnosť pre oblohu 0..1
  dark: 0, // tmavé oblaky
};
export function saveWx(): void {
  try { localStorage.setItem('orava.wx', WX.set); localStorage.setItem('orava.time', String(WX.timeSet)); } catch { /* bez úložiska */ }
}
export function setWx(s: WxSet): void {
  WX.set = s;
  WX.next = null;
  if (s !== 'auto') WX.cur = s;
  else WX.stateT = 120;
  saveWx();
}
export function setTime(h: number): void {
  WX.timeSet = h;
  if (h >= 0) WX.hour = h;
  saveWx();
}
if (WX.set !== 'auto') WX.cur = WX.set;
if (WX.timeSet >= 0) WX.hour = WX.timeSet;

const HOUR_S = 120; // reálnych sekúnd na hernú hodinu
const DAY0 = 5.5, DAY1 = 21.5;

function pick(): Wx {
  const r = Math.random();
  switch (WX.cur) {
    case 'clear': return r < 0.55 ? 'cloudy' : 'clear';
    case 'cloudy': return r < 0.4 ? 'clear' : r < 0.65 ? 'storm' : 'cloudy';
    case 'fog': return r < 0.7 ? 'clear' : 'cloudy';
    default: return 'cloudy';
  }
}
function announce(w: Wx): void {
  WX.next = w;
  WX.nextT = w === 'storm' ? 90 : 20;
  if (w === 'storm') { beep(440, 0.25, 0.08); say('Rádio: od západu sa blíži búrka – asi o 1,5 minúty.\nZrefuj, zmenši plachty alebo sa schovaj v prístave.', 7); }
}

/** v kariére sa počasie a čas nedajú nastaviť: vždy premenlivé, deň plynie, vietor podľa počasia */
const isCareer = () => G.mode === 'career';
export const wxSet = (): WxSet => (isCareer() ? 'auto' : WX.set);
export const timeSet = (): number => (isCareer() ? -1 : WX.timeSet);
/** sila vetra pre každé počasie (kariéra) – nová hodnota pri každej zmene počasia */
function careerWind(w: Wx): number {
  const r = Math.random();
  return w === 'storm' ? 10.5 : w === 'fog' ? 1.5 + r : w === 'cloudy' ? 5 + r * 3.5 : 3 + r * 4.5;
}
let cWind = 5;
let flashT = 8;
/** posun času a počasia; volá sa aj v pauze menu nie (iba počas hry) */
export function weatherUpdate(dt: number): void {
  // čas
  const ts = timeSet(), ws = wxSet();
  if (ts < 0) {
    WX.hour += dt / HOUR_S;
    if (WX.hour > DAY1) {
      WX.hour = DAY0;
      if (ws === 'auto' && Math.random() < 0.4) { WX.cur = 'fog'; WX.stateT = 200; WX.next = null; cWind = careerWind('fog'); }
      say('Nový deň – ' + (WX.cur === 'fog' ? 'ráno je hmlisté.' : 'svitá.'), 3);
    }
  } else WX.hour = ts;
  shared.uHour.value = WX.hour;
  // premenlivé počasie
  if (ws !== 'auto') { WX.cur = ws; WX.next = null; }
  else {
    if (WX.next) {
      WX.nextT -= dt;
      if (WX.nextT <= 0) {
        if (WX.cur === 'storm' && WX.next !== 'storm') say('Búrka prešla, vietor slabne.', 3);
        if (WX.next === 'storm') say('Búrka! Silné nárazy vetra.', 3);
        WX.cur = WX.next; WX.next = null; cWind = careerWind(WX.cur); WX.stateT = WX.cur === 'storm' ? 150 + Math.random() * 90 : 240 + Math.random() * 300;
      }
    } else {
      WX.stateT -= dt;
      if (WX.cur === 'fog' && WX.hour > 9.5) WX.stateT = Math.min(WX.stateT, 0);
      if (WX.stateT <= 0) { const w = pick(); if (w === WX.cur) WX.stateT = 200; else announce(w); }
    }
  }
  // plynulý prechod
  const k = Math.min(1, dt * 0.05), m = WX.mix, c = WX.cur;
  m.cloud = lerp(m.cloud, c === 'cloudy' ? 1 : c === 'storm' ? 1 : c === 'fog' ? 0.6 : 0, k);
  m.fog = lerp(m.fog, c === 'fog' ? 1 : 0, k);
  m.storm = lerp(m.storm, c === 'storm' ? 1 : 0, k);
  WX.rain = clamp((m.storm - 0.4) / 0.5, 0, 1);
  // vietor: búrka silnejšie a nárazovitejšie, hmla bezvetrie
  if (isCareer()) {
    // kariéra: vietor podľa počasia, mení sa pomaly
    G.windBase = Math.round(lerp(G.windBase, cWind, Math.min(1, dt * 0.03)) * 20) / 20;
  } else {
    const base = WINDS[G.windLvl];
    G.windBase = Math.round((lerp(lerp(base, 10.5, m.storm), Math.min(base, 2.5), m.fog)) * 4) / 4;
  }
  G.gustK = lerp(0.3, 0.55, m.storm);
  // blesky
  WX.flash = Math.max(0, WX.flash - dt * 6);
  if (m.storm > 0.7) {
    flashT -= dt;
    if (flashT <= 0) {
      flashT = 6 + Math.random() * 14;
      WX.flash = 1;
      const delay = 400 + Math.random() * 2500;
      setTimeout(() => thud(0.8), delay);
    }
  }
  light();
}

const C = (r: number, g: number, b: number) => new THREE.Vector3(r, g, b);
const DAY = { sun: C(3.1, 2.9, 2.6), amb: C(0.42, 0.55, 0.78), gnd: C(0.12, 0.13, 0.1), fog: C(0.52, 0.62, 0.78), zen: C(0.075, 0.22, 0.78) };
const DUSK = { sun: C(2.6, 1.25, 0.45), amb: C(0.3, 0.3, 0.42), gnd: C(0.1, 0.08, 0.06), fog: C(0.7, 0.47, 0.32), zen: C(0.05, 0.11, 0.36) };
const NIGHT = { sun: C(0.05, 0.06, 0.1), amb: C(0.05, 0.07, 0.13), gnd: C(0.02, 0.02, 0.02), fog: C(0.06, 0.08, 0.13), zen: C(0.01, 0.015, 0.05) };
const GREY = C(0.55, 0.58, 0.62);
const t3 = new THREE.Vector3();
const mix3 = (out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, t: number) => out.copy(a).lerp(b, t);

/** svetlo podľa výšky slnka a počasia (mení zdieľané vektory SUN/LIGHT) */
function light(): void {
  const h = WX.hour;
  // slnko: východ ~5:15 na SV, poludnie na juhu ~52°, západ ~21:00 na SZ
  const dayT = (h - 5.2) / (21.1 - 5.2); // 0..1
  const el = Math.sin(clamp(dayT, -0.1, 1.1) * Math.PI) * 0.92 - 0.04;
  const az = (55 + dayT * 250) * (Math.PI / 180);
  const ce = Math.cos(Math.max(el, 0.02));
  SUN.set(Math.sin(az) * ce, Math.max(Math.sin(el), 0.03), -Math.cos(az) * ce).normalize();
  const se = Math.sin(el);
  // deň → súmrak → noc
  // teplé svetlo pribúda už od ~35° nad obzorom (ráno a podvečer), naplno pri západe
  const dusk = Math.pow(1 - clamp((se - 0.02) / 0.55, 0, 1), 1.6), night = clamp((0.02 - se) / 0.12, 0, 1);
  const m = WX.mix, st = m.storm, cl = m.cloud, fg = m.fog;
  const blend = (key: 'sun' | 'amb' | 'gnd' | 'fog' | 'zen', out: THREE.Vector3) => {
    mix3(out, DAY[key], DUSK[key], dusk);
    return out.lerp(NIGHT[key], night);
  };
  blend('sun', LIGHT.sun).multiplyScalar(1 - 0.55 * cl - 0.3 * st - 0.25 * fg);
  blend('amb', LIGHT.skyAmb);
  // oblačno: šedšie, rozptýlené svetlo
  const lum = (LIGHT.skyAmb.x + LIGHT.skyAmb.y + LIGHT.skyAmb.z) / 3;
  LIGHT.skyAmb.lerp(t3.set(lum, lum * 1.02, lum * 1.06), cl * 0.6).multiplyScalar(1 + 0.15 * cl - 0.45 * st);
  blend('gnd', LIGHT.groundAmb).multiplyScalar(1 - 0.4 * st);
  blend('fog', LIGHT.fog);
  const dayK = 1 - 0.9 * night;
  LIGHT.fog.lerp(t3.copy(GREY).multiplyScalar(dayK), cl * 0.55 + fg * 0.4).multiplyScalar(1 - 0.5 * st);
  blend('zen', WX.zen).lerp(t3.copy(GREY).multiplyScalar(0.6 * dayK), cl * 0.6).multiplyScalar(1 - 0.6 * st);
  // zamračené: vlhký vzduch, vzdialené objekty strácajú kontrast skôr ako za jasného dňa
  LIGHT.fogDensity = 1 / lerp(lerp(lerp(14000, 8000, cl), 4500, st), 350, fg);
  shared.uFogD.value = LIGHT.fogDensity;
  // opar pri hladine: ráno (okolo 6:30) výrazný, cez deň slabý, večer mierny; v hmle je hmla všade rovnaká
  const morn = Math.exp(-(((h - 6.4) / 1.5) ** 2));
  shared.uFogH.value = (1.0 + 4.5 * morn + 1.2 * dusk * (1 - night)) * (1 - fg) * (1 - 0.5 * st);
  WX.cover = clamp(0.15 + cl * 0.75 + st * 0.2, 0, 1);
  shared.uCover.value = WX.cover;
  WX.dark = st;
  // blesk
  if (WX.flash > 0) {
    const f = WX.flash * 3;
    LIGHT.skyAmb.addScalar(f * 0.5);
    LIGHT.fog.addScalar(f * 0.25);
    WX.zen.addScalar(f * 0.2);
  }
}

export function clockText(): string {
  const h = Math.floor(WX.hour), mi = Math.floor((WX.hour - h) * 60);
  return h + ':' + String(mi).padStart(2, '0') + ' · ' + WX_NAME[WX.cur];
}
/** búrka: v kariére vyššie odmeny */
export const isStorm = () => WX.cur === 'storm';

/** kariéra: stav počasia na uloženie / obnovenie */
export function wxState(): { hour: number; cur: Wx; wind: number } { return { hour: WX.hour, cur: WX.cur, wind: cWind }; }
export function wxRestore(st: { hour: number; cur: Wx; wind: number } | undefined): void {
  if (!st) { cWind = careerWind(WX.cur); return; }
  WX.hour = st.hour; WX.cur = st.cur; WX.next = null; WX.stateT = 240; cWind = st.wind;
  const c = st.cur;
  Object.assign(WX.mix, { cloud: c === 'cloudy' || c === 'storm' ? 1 : c === 'fog' ? 0.6 : 0, fog: c === 'fog' ? 1 : 0, storm: c === 'storm' ? 1 : 0 });
  G.windBase = cWind;
}
