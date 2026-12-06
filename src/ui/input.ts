import { clamp } from '../core/math';
import { B, G, WINDS, WNAME, dropAnchor, fleet, setActive, type Boat, idleLever } from '../game/state';
import { DEFS, MENU, hasSpi, spiName, type BoatType } from '../game/boats';
import { cancelRegatta, reg, regattaStart } from '../game/regatta';
import { audioInit, beep, chain, horn, setMuted } from './audio';
import { $ } from './dom';
import { canExit, exitApp, keepAwake } from '../platform/system';
import { audioVisibility } from './audio';
import { APP_VERSION, checkUpdate, installUpdate } from '../platform/update';
import { TILLER, UI, layout, mmRect, steerKind, type Slider } from './layout';
import { say, titleMsg } from './messages';
import { findBerth } from '../game/harbors';
import { cancelTour, canStartTour, startTour, tour, tourDocking, tourHoldsBoat } from '../game/tour';
import { mapButton, openBig, panBig, zoomBigAt, zoomSmall } from './chart';
import { acceptRadio, radio, CAR, KAPITAN, LIC_NAME, PRICE, canUse, cancelJob, careerEnter, careerNew, careerSave, careerStatus, hasLic, hasSave, job, jobsHere, offers, owns, setCareerStarters, shop } from '../game/career';
import { HARBORS, harborOf } from '../game/harbors';
import { eggRestore } from '../game/egg';
import { TIMES, WX, WXSET_NAME, setTime, setWx, type WxSet } from '../game/weather';

/** koleso: celý rozsah kormidla zodpovedá 1,5 otáčky kolesa (±270°) */
export const WHEEL_TURN = Math.PI * 1.5;
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** kormidelná páka: uhol prsta okolo osi páky (0 = páka smeruje hore, kladný = doprava) */
const tillerAng = (x: number, y: number) => Math.atan2(x - UI.wheel.x, UI.wheel.y + UI.wheel.r * 0.65 - y);
function wheelGrab(x: number, y: number) {
  const w = UI.wheel, now = performance.now();
  // dvojité ťuknutie na koleso = kormidlo na stred
  if (Math.hypot(x - w.x, y - w.y) < w.r * 1.2 && now - w.tapT < 320) { B.rudTarget = 0; say('Kormidlo na stred', 1); }
  w.tapT = now;
  w.last = steerKind() === 'tiller' ? tillerAng(x, y) : Math.atan2(y - w.y, x - w.x);
}
function wheelDrag(x: number, y: number) {
  const w = UI.wheel;
  if (steerKind() === 'tiller') {
    // páka ide za prstom: posun páky doľava = loď zatáča doprava (ako na skutočnej lodi)
    if (Math.hypot(x - w.x, y - w.y - w.r * 0.65) < w.r * 0.3) return;
    const a = tillerAng(x, y);
    B.rudTarget = clamp(B.rudTarget - wrapPi(a - w.last) / TILLER, -1, 1);
    w.last = a;
    return;
  }
  if (Math.hypot(x - w.x, y - w.y) < w.r * 0.18) return; // príliš blízko stredu – uhol je nepresný
  const a = Math.atan2(y - w.y, x - w.x);
  B.rudTarget = clamp(B.rudTarget + wrapPi(a - w.last) / WHEEL_TURN, -1, 1);
  w.last = a;
}
const nearWheel = (x: number, y: number) => Math.hypot(x - UI.wheel.x, y - UI.wheel.y) < UI.wheel.r * 1.5;

// Ovládanie: dotyk (ľavý palec kormidlo, pravý okraj šoty, ťahanie = kamera), myš a klávesnica.
export const keys: Record<string, boolean> = {};
let fsAuto = false, fsTried = false;
let lastBtn = '';
const mapT = new Map<number, { x: number; y: number }>();

function sheetAt(x: number, y: number): Slider | null {
  for (const s of UI.sliders) if (x > s.x - s.w * 0.9 && x < s.x + s.w * 0.9 && y > s.y0 - 30 && y < s.y1 + 30) return s;
  return null;
}
function setSheet(s: Slider, y: number) {
  const v = clamp((s.y1 - y) / (s.y1 - s.y0), 0, 1);
  if (s.k === 'sheet') { if (B.mainOn) B.main = v; else B.head = v; }
  else if (s.k === 'main') B.main = v;
  else if (s.k === 'head') B.head = v;
  else if (s.k === 'gear') { const g = v > 0.67 ? 1 : v < 0.33 ? -1 : 0; if (g !== B.gear) setGear(g); return; }
  else { B.lever = v; return; }
  if (G.autoTrim) {
    G.autoTrim = false;
    $('trim').textContent = 'Trim: ručne';
  }
}
function startTap() {
  audioInit();
}

const HELP: Record<string, string> = {
  yacht: 'Plachetnica 8 m\nStojíš pri móle. „Odraziť“ (H) odviaže loď. Pláva sa buď na motor, alebo pod plachtami – podľa toho sa zmení ovládanie.\nMotor: pravý okraj páka SMER (V / N / S, E/Q) a VÝKON (W/S). „Plachty ↑“ (L) ide len v neutráli – potom motor stojí a vpravo je jeden ovládač ŠOTY (druhú plachtu dolaďuje posádka). „Hlavná ↓“ / „Kosatka ↓“ stiahne jednu plachtu.\nVietor fúka od západu.',
  runabout: 'Motorový čln\nStojíš pri móle. „Odraziť“ (H) odviaže čln.\nĽavý palec: volant (drží polohu). Pravý okraj: páka plynu – hore vpred, celkom dole spätný chod, N = neutrál (W/S).\nAž pri vyššom plyne sa čln dostane do kĺzania.',
  dinghy: 'Okruhová jednoplachetnica\n„Odraziť“ (H) od mola a vytiahni plachtu (L). Vľavo dole kormidelná páka – ťahaj ju prstom (páka doľava = loď doprava).\nPravý okraj: HLAVNÁ šota a VYSEDÁVANIE – čím vyššie, tým viac sa kormidelník vykloní cez bok.\nUdržuj loď rovno: pri náraze vetra povoľ šotu alebo viac vysedávaj. Prevrátenú loď postavíš tlačidlom „Vzpriamiť“ (V).',
  cabin: 'Malá kajutová plachetnica 6 m\n„Odraziť“ (H) od mola a vytiahni plachty (L). Motor nemá – z prístavu vyplávaš pod plachtami.\nĽavý palec: kormidelná páka (páka doľava = loď doprava). Pravý okraj: ŠOTY – druhú plachtu dolaďuje posádka.',
  santamaria: 'Santa María – karaka Krištofa Kolumba (1492)\nZdvihni kotvu (K) a vytiahni plachty (L). Ráhnové plachty neostria proti vetru – plávaj zboku a po vetre.\nPravý okraj: ŠOTY (ráhna sa natáčajú samé), ľavý palec kormidlo. Je ťažká a otáča sa pomaly.',
  veslica: 'Veslica\nPravý okraj: páka VESLÁ – hore vpred, stred stoj, dole späť (W/S). Ľavý palec: kormidlo (veslár zaberie viac jedným veslom).',
  orava: 'MP Orava – výletná loď 26 m, jeden motor\nStojí priviazaná v Prístave č. 1. Tlačidlo „Výhliadková plavba“ (v menu aj na lište) spustí okruh na Slanický ostrov a späť.\n„Odraziť“ (H) odviaže loď. Pravý okraj: páka SMERU (prevodovka VPRED / N / SPÄŤ, E/Q) a páka VÝKONU (W/S). Prerádzaj len pri malom výkone. Ľavý palec: kormidlo.\nLoď je ťažká – rozbieha sa a zastavuje pomaly. Pristávanie: pod 1 uzol bokom k mólu a „Priraziť“ (H).',
  tp52: 'TP52 – pretekárska plachetnica 15,85 m\nZdvihni kotvu (K) a vytiahni plachty (L). Motor nemá.\nKosatka ⇄ genaker (medzerník) – genaker len s vetrom zboku a zozadu. Je rýchla, ale otáča sa pomalšie.\nPonor 3,3 m – pozor na plytčiny pri brehu.',
};
/** výber lode v úvodnom menu: voľná plavba = nastúpi na loď na kotvisku, regata = loď na štarte */
export function chooseBoat(t: BoatType) {
  audioInit();
  keepAwake();
  const b = fleet.find((x) => x.type === t);
  if (!b || G.state !== 'title') return;
  if (G.mode === 'regatta' && !b.def.sails) { say('Regata je len pre plachetnice.', 2.5); return; }
  if (G.mode === 'career' && !canUse(b)) {
    say(t === 'orava' ? 'MP Orava – potrebuješ ' + LIC_NAME.kapitan + ' (lodenica v Zátoke pri Vtáčom ostrove).' : DEFS[t].name + ' ešte nie je tvoja – kúpiš ju v lodenici (Zátoka pri Vtáčom ostrove, „Úlohy“).', 4);
    return;
  }
  // z pauzy: tá istá loď v tom istom režime = pokračovať, inak sa doterajšia plavba ukončí
  if (G.paused) {
    if (b === B && G.mode === playMode && (G.mode === 'career' || (G.mode === 'free' && !reg.on))) { resumeGame(); return; }
    endGame();
  }
  playMode = G.mode;
  if (G.mode === 'career') { careerEnter(); eggRestore(); }
  setActive(b);
  G.state = 'sail';
  G.st = 0;
  $('menu').style.display = 'none';
  $('resume').style.display = 'none';
  if (G.mode === 'regatta') {
    if (regattaStart())
      say('Regata · ' + DEFS[t].name + ' · ' + reg.racers.length + ' lode\nŠtart o 30 s: drž sa pod štartovou čiarou (medzi dvoma bójami), prejdi ju až po signále.\n2 okruhy: návetrná bója proti vetru, záveterná, znova návetrná, cieľ = štartová čiara po vetre.\nPrednosť: ľavobok ustupuje pravoboku, návetrná loď záveternej. Kto spôsobí dotyk, otočí sa o 360°.', 12, true);
  } else if (G.mode === 'career' && CAR.jobs === 0 && CAR.lessons === 0)
    say('Kariéra\nZačínaš s jednoplachetnicou a ' + CAR.money + ' €. Priviazaný v prístave otvoríš tlačidlom „Úlohy“ (U) ponuku práce.\nZačni jachtárskou školou v Zátoke pri Vtáčom ostrove – získaš preukaz a potom zarábaj dopravou, plavbami s hosťami a pretekmi.\nZa peniaze si v lodenici kúpiš ďalšie lode. Nárazy stoja peniaze (oprava).', 14, true);
  else say(HELP[t] ?? DEFS[t].name, 9, true);
  fsAuto = true;
  lastBtn = '';
}
/** menu → výhliadková plavba: nastúpi na MP Orava (voľná plavba) a ak stojí v Prístave č. 1, plavba začne */
function menuTour() {
  if (G.state !== 'title') return;
  setMode('free');
  if (!(G.paused && B.type === 'orava')) chooseBoat('orava');
  else resumeGame();
  if (tour.on) return;
  if (canStartTour()) startTour();
  else say('Výhliadková plavba začína v Prístave č. 1.\nDopláv tam s MP Orava, priraz k mólu (H) a stlač tlačidlo „Výhliadková plavba“.', 7, true);
}
/** ukončí rozbehnutú plavbu: regata sa zruší, loď ostane zakotvená (alebo priviazaná) tam, kde je */
function endGame() {
  if (reg.on) cancelRegatta(true);
  cancelTour(false);
  if (!B.anchored && !B.moor) dropAnchor(B);
  if (playMode === 'career') { job.cur = null; careerSave(true); }
  G.paused = false;
  audioVisibility(false);
}
/** pauza: hra stojí, menu s tlačidlom „Pokračovať“ (Esc), výberom inej lode a režimu */
export function backToMenu() {
  if (G.state === 'title') return;
  G.state = 'title';
  G.paused = true;
  UI.mapBig = false;
  const jp = document.getElementById('jobPanel');
  if (jp) jp.style.display = 'none';
  audioVisibility(true);
  $('menu').style.display = '';
  $('resume').style.display = '';
  say('Pauza\n„▶ Pokračovať“ (Esc) ťa vráti späť do hry.\nVýber inej lode alebo režimu doterajšiu plavbu ukončí.', 0, true);
  lastBtn = '';
  refreshButtons();
}
export function resumeGame() {
  if (!G.paused) return;
  G.paused = false;
  G.state = 'sail';
  audioVisibility(false);
  $('menu').style.display = 'none';
  say('', 0);
  lastBtn = '';
  refreshButtons();
}
const modeBtns: Record<string, HTMLButtonElement> = {};
/** režim rozbehnutej plavby (pri prepnutí režimu v menu sa plavba ukončí) */
let playMode: typeof G.mode | null = null;
const boatBtns: [BoatType, HTMLButtonElement][] = [];
function setMode(m: 'free' | 'regatta' | 'career') {
  G.mode = m;
  for (const k in modeBtns) modeBtns[k].classList.toggle('hot', k === m);
  const car = m === 'career';
  for (const [t, el] of boatBtns) {
    const d = DEFS[t], ok = d.ready && (car ? canUse(t) : m === 'free' || d.sails);
    el.classList.toggle('off', !ok);
    el.style.display = t === 'santamaria' && !(car && owns(t)) ? 'none' : '';
    el.querySelector('span')!.textContent = !d.ready ? 'pripravujeme'
      : car ? (t === 'orava' ? (ok ? 'kapitán výletnej lode' : 'treba kapitánsky preukaz (' + KAPITAN.price + ' €)') : ok ? 'tvoja loď · ' + d.info : 'v lodenici: ' + (PRICE[t] ?? '?') + ' €')
      : ok ? d.info : 'len vo voľnej plavbe';
  }
  $('tourm').style.display = car ? 'none' : '';
  const ci = $('carInfo');
  ci.style.display = car ? '' : 'none';
  if (car) {
    ci.querySelector('b')!.textContent = hasSave() ? 'Kariéra: ' + careerStatus() : 'Nová kariéra: jednoplachetnica a ' + CAR.money + ' €';
    newArm = false;
    $('carNew').querySelector('b')!.textContent = 'Nová kariéra';
  }
}
let newArm = false;
function buildMenu() {
  const m = $('menu');
  const row = document.createElement('div');
  row.className = 'modes';
  for (const [k, n] of [['career', 'Kariéra'], ['free', 'Voľná plavba'], ['regatta', 'Regata'], ['champ', 'Šampionát']] as const) {
    const el = document.createElement('button');
    el.className = 'btn mode';
    el.textContent = n;
    if (k === 'champ') {
      // pripravujeme (návrh v NAPADY.md)
      el.classList.add('off');
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        say('Šampionát – pripravujeme\nSéria regát na rôznych tratiach s bodovaním a priebežným poradím; neskôr aj na ďalších jazerách.', 6, true);
      });
      row.appendChild(el);
      continue;
    }
    el.addEventListener('click', (e) => { e.stopPropagation(); setMode(k); });
    modeBtns[k] = el;
    row.appendChild(el);
  }
  const res = document.createElement('button');
  res.id = 'resume';
  res.className = 'btn mb resume';
  res.innerHTML = '<b>▶ Pokračovať</b><span>späť do hry (Esc)</span>';
  res.style.display = 'none';
  res.addEventListener('click', (e) => { e.stopPropagation(); resumeGame(); });
  m.appendChild(res);
  m.appendChild(row);
  // kariéra: stav (peniaze, reputácia, preukazy) a nová kariéra (dvojklik = potvrdenie)
  const ci = document.createElement('div');
  ci.id = 'carInfo';
  ci.className = 'carinfo';
  ci.innerHTML = '<b></b><span>vyber svoju loď</span>';
  const nb = document.createElement('button');
  nb.id = 'carNew';
  nb.className = 'btn mb carnew';
  nb.innerHTML = '<b>Nová kariéra</b><span>zmaže doterajší postup</span>';
  nb.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!newArm && hasSave()) { newArm = true; nb.querySelector('b')!.textContent = 'Naozaj? Klikni znova'; return; }
    if (G.paused && playMode === 'career') { endGame(); playMode = null; G.paused = true; }
    careerNew();
    setMode('career');
    say('Nová kariéra pripravená – vyber jednoplachetnicu.', 3, true);
  });
  ci.appendChild(nb);
  ci.style.display = 'none';
  m.appendChild(ci);
  for (const t of [...MENU, 'santamaria' as BoatType]) {
    const d = DEFS[t], el = document.createElement('button');
    el.className = 'btn mb';
    el.innerHTML = '<b></b><span></span>';
    el.querySelector('b')!.textContent = d.name;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!d.ready) say(d.name + ' – ' + d.info, 3);
      else chooseBoat(t);
    });
    boatBtns.push([t, el]);
    m.appendChild(el);
  }
  // výhliadková plavba ako samostatná voľba (na telefóne nie je klávesnica)
  const tb = document.createElement('button');
  tb.className = 'btn mb tourm';
  tb.id = 'tourm';
  tb.innerHTML = '<b>Výhliadková plavba</b><span>MP Orava · Prístav č. 1 → Slanický ostrov a späť</span>';
  tb.addEventListener('click', (e) => { e.stopPropagation(); menuTour(); });
  m.appendChild(tb);
  if (canExit()) {
    const ex = document.createElement('button');
    ex.className = 'btn mb exit';
    ex.innerHTML = '<b>Ukončiť hru</b>';
    ex.addEventListener('click', (e) => { e.stopPropagation(); exitApp(); });
    m.appendChild(ex);
  }
  // nastavenia (na telefóne v samostatnom riadku)
  const br = document.createElement('div');
  br.className = 'setrow';
  m.appendChild(br);
  // kvalita obrazu (uloží sa v zariadení)
  const QN: Record<string, string> = { sharp: 'Ostrosť', balanced: 'Vyvážená', smooth: 'Plynulosť' };
  const QI: Record<string, string> = { sharp: 'plné rozlíšenie, môže sa sekať', balanced: 'ostré, šetrí odraz a dohľad', smooth: 'pri sekaní zníži rozlíšenie' };
  const qb = document.createElement('button');
  qb.className = 'btn mb quality';
  qb.innerHTML = '<b></b><span></span>';
  const qShow = () => { qb.querySelector('b')!.textContent = 'Kvalita: ' + QN[G.quality]; qb.querySelector('span')!.textContent = QI[G.quality]; };
  qShow();
  qb.addEventListener('click', (e) => {
    e.stopPropagation();
    G.quality = G.quality === 'balanced' ? 'sharp' : G.quality === 'sharp' ? 'smooth' : 'balanced';
    try { localStorage.setItem('orava.quality', G.quality); } catch { /* bez úložiska */ }
    qShow();
  });
  m.appendChild(qb);
  // počasie a denná doba (uloží sa v zariadení)
  const mkSet = (cls: string, show: (b: HTMLButtonElement) => void, next: () => void) => {
    const b = document.createElement('button');
    b.className = 'btn mb quality ' + cls;
    b.innerHTML = '<b></b><span></span>';
    show(b);
    b.addEventListener('click', (e) => { e.stopPropagation(); next(); show(b); });
    m.appendChild(b);
  };
  const WXS: WxSet[] = ['auto', 'clear', 'cloudy', 'fog', 'storm'];
  mkSet('wx', (b) => {
    b.querySelector('b')!.textContent = 'Počasie: ' + WXSET_NAME[WX.set];
    b.querySelector('span')!.textContent = WX.set === 'auto' ? 'strieda sa, búrku ohlási rádio' : 'stále rovnaké';
  }, () => setWx(WXS[(WXS.indexOf(WX.set) + 1) % WXS.length]));
  mkSet('tod', (b) => {
    const i = Math.max(0, TIMES.findIndex((t) => t[0] === WX.timeSet));
    b.querySelector('b')!.textContent = 'Čas: ' + TIMES[i][1];
    b.querySelector('span')!.textContent = WX.timeSet < 0 ? 'deň plynie (hodina = 2 min)' : 'slnko stojí';
  }, () => {
    const i = Math.max(0, TIMES.findIndex((t) => t[0] === WX.timeSet));
    setTime(TIMES[(i + 1) % TIMES.length][0]);
  });
  // verzia a kontrola aktualizácie (aplikácia Android/Windows)
  const ver = document.createElement('div');
  ver.className = 'ver';
  ver.textContent = 'verzia ' + APP_VERSION;
  m.appendChild(ver);
  checkUpdate().then((u) => {
    if (!u) return;
    const up = document.createElement('button');
    up.className = 'btn mb update';
    up.innerHTML = '<b></b><span></span>';
    up.querySelector('b')!.textContent = '⬇ Aktualizovať na ' + u.ver;
    up.querySelector('span')!.textContent = 'nová verzia na GitHube (' + u.mb.toFixed(0) + ' MB)';
    let busy = false;
    up.addEventListener('click', (e) => {
      e.stopPropagation();
      if (busy) return;
      busy = true;
      installUpdate(u, (t) => say(t, 0, true)).finally(() => { busy = false; });
    });
    m.insertBefore(up, ver);
  });
  setMode('free');
}

/** kariéra: panel úloh a lodenice v prístave (hra medzitým stojí) */
function openJobs() {
  if (G.state === 'title' || G.mode !== 'career') return;
  const h = jobsHere();
  if (h < 0 && !job.cur) return;
  let p = document.getElementById('jobPanel');
  if (!p) { p = document.createElement('div'); p.id = 'jobPanel'; document.body.appendChild(p); }
  const panel = p;
  panel.innerHTML = '';
  const close = () => { panel.style.display = 'none'; if (G.paused && G.state === 'sail') G.paused = false; lastBtn = ''; };
  const head = document.createElement('div');
  head.className = 'jhead';
  head.innerHTML = '<b></b><span></span>';
  head.querySelector('b')!.textContent = h >= 0 ? HARBORS[h].name : 'Úloha';
  head.querySelector('span')!.textContent = careerStatus() + ' · ' + B.def.name;
  panel.appendChild(head);
  const item = (title: string, info: string, right: string, off: string | null, fn: () => void, cls = '') => {
    const el = document.createElement('button');
    el.className = 'btn mb job ' + cls + (off ? ' off' : '');
    el.innerHTML = '<b></b><span></span><i></i>';
    el.querySelector('b')!.textContent = title;
    el.querySelector('span')!.textContent = off ? info + ' · ' + off : info;
    el.querySelector('i')!.textContent = right;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (off) { say(off.replace(/^./, (c) => c.toUpperCase()) + '.', 2.5); return; }
      close();
      fn();
    });
    panel.appendChild(el);
  };
  const sec = (t: string) => { const d = document.createElement('div'); d.className = 'jsec'; d.textContent = t; panel.appendChild(d); };
  if (job.cur) {
    sec('Prebieha');
    item(job.cur.title, 'zrušenie úlohy: reputácia −1', 'zrušiť', null, () => cancelJob(), 'cancel');
  } else if (h >= 0) {
    sec('Úlohy');
    const of = offers(h);
    if (!of.length) { const d = document.createElement('div'); d.className = 'jsec'; d.textContent = 'Pre túto loď tu nie je práca.'; panel.appendChild(d); }
    for (const o of of) item(o.title, o.info, o.pay, o.ok, o.start);
  }
  if (h >= 0) {
    const sh = shop(h);
    if (sh.length) {
      sec('Lodenica');
      for (const it of sh) item(it.name, it.info, it.price + ' €', it.ok, () => { it.buy(); lastBtn = ''; });
    }
  }
  const cl = document.createElement('button');
  cl.className = 'btn mb job closej';
  cl.innerHTML = '<b>Zavrieť</b>';
  cl.addEventListener('click', (e) => { e.stopPropagation(); close(); });
  panel.appendChild(cl);
  panel.style.display = '';
  G.paused = true;
}

/** najbližšia iná loď (na kotve) v dosahu prestúpenia */
function swapTarget(): Boat | null {
  if (!(B.anchored || B.moor?.tied) || Math.abs(B.u) > 0.8 || tour.on) return null;
  let best: Boat | null = null, bd = 45;
  for (const b of fleet) {
    if (b === B || b.hidden || b.npc || !(b.anchored || b.moor) || !canUse(b)) continue;
    let d = Math.hypot(b.x - B.x, b.z - B.z);
    // v tom istom prístave (obe pri móle) sa dá prejsť po móle aj na vzdialenejšiu loď
    if (d >= 45 && d < 150 && b.moor && B.moor && harborOf(b.x, b.z) >= 0 && harborOf(b.x, b.z) === harborOf(B.x, B.z)) d = 44;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
export function toggleAnchor() {
  if (G.state === 'title') return;
  if (B.moor) { say('Loď je pri móle – najprv „Odraziť“ (H).', 2.5); return; }
  if (B.anchored) {
    B.anchored = false;
    B.u = B.v = 0;
    chain();
    say(B.def.sails ? 'Kotva je hore. Vytiahni plachty alebo naštartuj motor.' : 'Kotva je hore. Pridaj plyn.', 3);
  } else {
    if (B.capsized) { say('Najprv postav loď (Vzpriamiť).', 2.5); return; }
    if (Math.abs(B.u) > 1.1) { say('Príliš rýchlo – najprv spomaľ (pod 2 kn).', 2.5); return; }
    dropAnchor(B);
    chain();
    say(B.def.sails ? 'Kotvíš. Posádka sťahuje plachty, motor stojí.' : 'Kotvíš. Motor ide na voľnobeh.', 3);
  }
  refreshButtons();
}
/** jednoplachetnica: kormidelník sa postaví na mečovú dosku a loď vzpriami (zatiaľ automaticky, neskôr minihra) */
/** stav tlačidla mola: 'on' = dá sa priraziť, 'off' = dá sa odraziť, '' = skryté (zisťuje sa 4× za sekundu) */
let moorT = -1, moorS = '';
function moorState(): string {
  if (B.moor) return 'off';
  if (G.simT - moorT < 0.25 && G.simT >= moorT) return moorS;
  moorT = G.simT;
  moorS = !B.anchored && !B.capsized && Math.abs(B.u) < 1.5 && findBerth(B, fleet) ? 'on' : '';
  return moorS;
}
/** Priraziť: loď sa pomaly pritiahne bokom k mólu a priviaže. Odraziť: odviaže sa a odstrčí od mola. */
export function toggleMoor() {
  if (G.state === 'title') return;
  if (B.moor) {
    const hold = tourHoldsBoat();
    if (hold) { say(hold, 2.5); return; }
    const m = B.moor, sd = [Math.cos(B.hdg), Math.sin(B.hdg)];
    const p = m.side * (B.type === 'orava' ? 0.35 : 0.6);
    // smer od mola = od cieľa lane: stred lode − bod na hrane mola
    const ox = B.x - (m.bowP[0] + m.sternP[0]) / 2, oz = B.z - (m.bowP[2] + m.sternP[2]) / 2, ol = Math.hypot(ox, oz) || 1;
    B.moor = null;
    B.u = 0;
    B.v = Math.abs(p) * Math.sign((ox / ol) * sd[0] + (oz / ol) * sd[1]);
    B.lever = idleLever(B);
    if (B.type === 'orava') horn(); else beep(450, 0.1, 0.08);
    say('Laná sú dole, posádka odstrčila loď od mola.' + (B.def.sails ? ' Vytiahni plachty (L) alebo zaraď motor (páka SMER).' : ' Pridaj plyn.'), 3);
  } else {
    if (Math.abs(B.u) > 0.55) { say('Príliš rýchlo na prirazenie – spomaľ pod 1 uzol.', 2.5); return; }
    const m = findBerth(B, fleet);
    if (!m) { say('Tu sa nedá priraziť – priplávaj bokom bližšie k mólu.', 2.5); return; }
    m.v0 = Math.hypot(B.u, B.v);
    tourDocking(m.v0);
    B.moor = m;
    B.sailsUp = false;
    B.motor = 0;
    if (B.def.motor === 'aux') { B.gear = 0; B.lever = 0; }
    beep(380, 0.1, 0.08);
    say('Posádka hádže laná, loď sa pritiahne k mólu…', 3);
  }
  moorT = -1;
  refreshButtons();
}
export function rightBoat() {
  if (!B.capsized || B.righting) return;
  B.righting = true;
  B.rightT = 0;
  beep(500, 0.1, 0.08);
  say('Kormidelník stúpa na mečovú dosku a ťahá loď hore…', 3);
}
export function swapBoat() {
  const t = swapTarget();
  if (!t) { say('Prestúpiť sa dá len na kotve alebo pri móle, blízko inej stojacej lode.', 3); return; }
  setActive(t);
  beep(650, 0.08, 0.08);
  say('Prestúpil si na: ' + t.def.name + '.\n' + (HELP[t.type] ?? '').split('\n').slice(1, 3).join('\n'), 5);
}

/** tlačidlá podľa typu lode a situácie */
export function refreshButtons() {
  const d = B.def, swap = G.state !== 'title' && !!swapTarget();
  const mo = G.state !== 'title' ? moorState() : '';
  const jh = jobsHere();
  const key = [d.type, B.anchored, swap, mo, canStartTour(), tour.on, B.sailsUp, B.mainOn, B.headOn, B.headsail, G.state, reg.on, B.capsized, B.righting, jh, !!job.cur, radio.t > 0].join();
  if (key === lastBtn) return;
  lastBtn = key;
  layout(); // ovládače sa menia podľa režimu (plachty / motor)
  const play = G.state !== 'title';
  const show = (id: string, on: boolean) => { $(id).style.display = on ? '' : 'none'; };
  show('sail', play && hasSpi(d.type));
  show('right', play && B.capsized && !B.righting);
  $('sail').textContent = 'Kosatka ⇄ ' + (d.type === 'tp52' ? 'Genaker' : 'Spinaker');
  show('trim', play && d.sails);
  show('down', play && d.sails);
  const multi = play && d.sails && d.type !== 'dinghy' && B.sailsUp;
  show('mainSail', multi);
  show('headSail', multi);
  $('mainSail').textContent = B.mainOn ? 'Hlavná ↓' : 'Hlavná ↑';
  $('headSail').textContent = (B.headsail === 'spi' ? spiName(d.type).replace(/^./, (c) => c.toUpperCase()) : 'Kosatka') + (B.headOn ? ' ↓' : ' ↑');
  show('motor', false);
  show('horn', play && (d.type === 'orava' || d.type === 'runabout'));
  show('menuBtn', play);
  show('anchor', play && !B.moor);
  show('swap', swap);
  show('moor', !!mo);
  $('moor').textContent = mo === 'off' ? 'Odraziť' : 'Priraziť';
  $('moor').classList.toggle('hot', mo === 'on');
  show('tour', play && canStartTour() && G.mode !== 'career');
  show('jobs', play && (jh >= 0 || !!job.cur));
  show('radio', play && G.mode === 'career' && radio.t > 0 && !job.cur);
  $('jobs').classList.toggle('hot', jh >= 0);
  $('anchor').textContent = B.anchored ? 'Kotva ↑' : 'Kotva ↓';
  $('anchor').classList.toggle('hot', B.anchored);
  $('down').textContent = B.sailsUp ? 'Plachty ↓' : 'Plachty ↑';
}
function inMap(x: number, y: number, pad: number) {
  const mm = mmRect();
  return x > mm.x - pad && y < mm.y + mm.h + pad && x < mm.x + mm.w + pad && y > mm.y - pad;
}

function isFS() {
  const d = document as Document & { webkitFullscreenElement?: Element };
  return !!(document.fullscreenElement || d.webkitFullscreenElement);
}
function goFS(explicit: boolean) {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: (o?: unknown) => Promise<void> | void };
  const rq = el.requestFullscreen || el.webkitRequestFullscreen;
  const fail = () => { if (explicit) say('Celá obrazovka tu nie je povolená.', 4); };
  if (!rq) { fail(); return; }
  if (isFS()) return;
  try {
    const p = rq.call(el, { navigationUI: 'hide' } as FullscreenOptions);
    const ok = () => {
      try {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        if (o && o.lock) o.lock('landscape').catch(() => {});
      } catch { /* nepodporované */ }
    };
    if (p && (p as Promise<void>).then) (p as Promise<void>).then(ok).catch(fail);
    else ok();
  } catch {
    fail();
  }
}

export function toggleSnd() {
  setMuted(!G.muted);
  $('snd').textContent = G.muted ? 'Zvuk: vyp' : 'Zvuk';
}
export function toggleTrim() {
  G.autoTrim = !G.autoTrim;
  $('trim').textContent = 'Trim: ' + (G.autoTrim ? 'auto' : 'ručne');
}
export function cycleCam() {
  G.camMode = (G.camMode + 1) % 3;
  G.camYaw = 0;
  G.camPitch = [0.22, 0, 0.9][G.camMode];
  say(['Kamera: za loďou', 'Kamera: z paluby', 'Kamera: zhora'][G.camMode], 1.5);
}
export function toggleSails() {
  if (!B.def.sails) return;
  if (B.anchored && !B.sailsUp) { say('Najprv zdvihni kotvu.', 2); return; }
  const aux = B.def.motor === 'aux';
  // plachty sa vyťahujú len s motorom v neutráli; potom motor stojí a ovládajú sa šoty
  if (aux && !B.sailsUp && B.gear !== 0) { say('Najprv daj motor do neutrálu (páka SMER na N), potom vytiahni plachty.', 3); beep(220, 0.15, 0.08); return; }
  B.sailsUp = !B.sailsUp;
  if (B.sailsUp) { B.mainOn = B.headOn = true; if (aux) B.lever = 0; }
  beep(600, 0.08, 0.08);
  $('down').textContent = B.sailsUp ? 'Plachty ↓' : 'Plachty ↑';
  if (B.sailsUp) say('Posádka vyťahuje plachty…' + (aux ? '\nMotor stojí – pravý okraj: šoty.' : ''), 2.5);
  else say('Posádka sťahuje plachty…' + (aux ? '\nPlavba na motor: páka SMER (V / N / S) a páka VÝKON.' : ''), 3);
}
/** samostatné stiahnutie / vytiahnutie hlavnej alebo prednej plachty (plavba s jednou plachtou) */
export function toggleOne(which: 'main' | 'head') {
  if (!B.def.sails || B.type === 'dinghy' || !B.sailsUp) return;
  const k = which === 'main' ? 'mainOn' : 'headOn', other = which === 'main' ? 'headOn' : 'mainOn';
  const n = which === 'main' ? 'hlavnú plachtu' : B.headsail === 'spi' ? spiName(B.type) : 'kosatku';
  if (B[k] && !B[other]) { toggleSails(); return; } // posledná plachta dole = všetky dole
  if (which === 'head' && B.change > 0) return;
  B[k] = !B[k];
  beep(560, 0.07, 0.07);
  say(B[k] ? 'Posádka vyťahuje ' + n + '…' : 'Posádka sťahuje ' + n + '. Plávaš s jednou plachtou – šota ovláda tú, ktorá je hore.', 3);
}
/** páka prevodovky (MP Orava, pomocný motor plachetnice); preradiť sa dá len pri nízkom výkone (inak by trpela prevodovka) */
export function setGear(g: number) {
  g = clamp(g, -1, 1);
  if (g === B.gear || !(B.type === 'orava' || B.def.motor === 'aux')) return;
  if (B.anchored && g !== 0) { say('Najprv zdvihni kotvu.', 2); return; }
  if (B.moor?.tied && g !== 0) { say('Loď je priviazaná – najprv „Odraziť“ (H).', 2); return; }
  if (B.lever > 0.25) { say('Najprv uber výkon (pod 25 %), potom preraď.', 2.5); beep(220, 0.15, 0.08); return; }
  B.gear = g;
  beep(g === 0 ? 260 : 330, 0.07, 0.08);
  say('Prevodovka: ' + (g > 0 ? 'VPRED' : g < 0 ? 'SPÄŤ' : 'NEUTRÁL'), 1.5);
}
let hornT = 0;
/** siréna MP Orava / klaksón motorového člna */
export function sirena() {
  if (G.state === 'title' || !(B.type === 'orava' || B.type === 'runabout')) return;
  const t = performance.now();
  if (t - hornT < 1500) return;
  hornT = t;
  horn(B.type === 'orava');
}
export function sailChange() {
  if (B.change > 0 || !hasSpi(B.type)) return;
  if (!B.sailsUp || !B.headOn) { say('Najprv vytiahni plachty.', 2); return; }
  B.change = 8;
  beep(700, 0.08, 0.08);
  const sp = spiName(B.type);
  say(B.headsail === 'jib' ? 'Posádka spúšťa kosatku a ťahá ' + sp + '…' : 'Posádka sťahuje ' + sp + ' a vytiahne kosatku…', 3);
}

export function initInput(ov: HTMLCanvasElement): void {
  buildMenu();
  // koliesko myši nad mapou: zväčšenie
  ov.addEventListener('wheel', (e) => {
    if (!inMap(e.clientX, e.clientY, 0)) return;
    e.preventDefault();
    if (UI.mapBig) zoomBigAt(e.clientX, e.clientY, e.deltaY > 0 ? 1.25 : 0.8);
    else zoomSmall(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  let camDrag = { x: 0, y: 0 };
  const onBtn = (e: Event) => !!(e.target as HTMLElement).closest?.('.btn, #jobPanel');

  document.addEventListener('touchstart', (e) => {
    if (onBtn(e)) return;
    e.preventDefault();
    startTap();
    for (const t of Array.from(e.changedTouches)) {
      const x = t.clientX, y = t.clientY;
      if (inMap(x, y, 6)) {
        if (mapButton(x, y)) continue;
        if (!UI.mapBig) { openBig(); continue; }
        mapT.set(t.identifier, { x, y });
        continue;
      }
      if (UI.mapBig) { UI.mapBig = false; mapT.clear(); continue; }
      const s = sheetAt(x, y);
      if (s && UI.touchSh[s.k] == null) { UI.touchSh[s.k] = t.identifier; setSheet(s, y); continue; }
      if ((nearWheel(x, y) || (x < UI.W * 0.45 && y > UI.H * 0.3)) && UI.touchRud === null) { UI.touchRud = t.identifier; wheelGrab(x, y); continue; }
      if (UI.touchCam === null) { UI.touchCam = t.identifier; camDrag = { x, y }; }
    }
  }, { passive: false });

  document.addEventListener('touchmove', (e) => {
    if ((e.target as HTMLElement).closest?.('#jobPanel')) return; // panel úloh sa posúva prstom
    e.preventDefault();
    // veľká mapa: jeden prst posúva, dva prsty zväčšujú
    if (mapT.size && UI.mapBig) {
      const pts = () => [...mapT.values()];
      const mid = (p: { x: number; y: number }[]) => [p.reduce((a, q) => a + q.x, 0) / p.length, p.reduce((a, q) => a + q.y, 0) / p.length];
      const p0 = pts(), m0 = mid(p0), d0 = p0.length > 1 ? Math.hypot(p0[0].x - p0[1].x, p0[0].y - p0[1].y) : 0;
      for (const t of Array.from(e.changedTouches)) if (mapT.has(t.identifier)) mapT.set(t.identifier, { x: t.clientX, y: t.clientY });
      const p1 = pts(), m1 = mid(p1);
      panBig(m1[0] - m0[0], m1[1] - m0[1]);
      if (p1.length > 1 && d0 > 10) {
        const d1 = Math.hypot(p1[0].x - p1[1].x, p1[0].y - p1[1].y);
        if (d1 > 10) zoomBigAt(m1[0], m1[1], d0 / d1);
      }
    }
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === UI.touchRud) wheelDrag(t.clientX, t.clientY);
      for (const s of UI.sliders) if (UI.touchSh[s.k] === t.identifier) setSheet(s, t.clientY);
      if (t.identifier === UI.touchCam) {
        G.camYaw -= (t.clientX - camDrag.x) * 0.008;
        G.camPitch = clamp(G.camPitch + (t.clientY - camDrag.y) * 0.004, 0.02, 1.2);
        camDrag = { x: t.clientX, y: t.clientY };
      }
    }
  }, { passive: false });

  const tEnd = (e: TouchEvent) => {
    if (fsAuto && !fsTried && !isFS()) { fsTried = true; goFS(false); }
    keepAwake();
    for (const t of Array.from(e.changedTouches)) {
      mapT.delete(t.identifier);
      if (t.identifier === UI.touchRud) UI.touchRud = null; // koleso ostáva tam, kde ho prst nechal
      if (t.identifier === UI.touchCam) UI.touchCam = null;
      for (const k in UI.touchSh) if (UI.touchSh[k] === t.identifier) UI.touchSh[k] = null;
    }
  };
  document.addEventListener('touchend', tEnd);
  document.addEventListener('touchcancel', tEnd);

  let mdown: { s?: Slider; x?: number; y?: number; wheel?: boolean; map?: boolean } | null = null;
  ov.addEventListener('mousedown', (e) => {
    startTap();
    const mm = mmRect();
    if (e.clientX > mm.x && e.clientY < mm.y + mm.h && e.clientX < mm.x + mm.w && e.clientY > mm.y) {
      if (mapButton(e.clientX, e.clientY)) return;
      if (!UI.mapBig) { openBig(); return; }
      mdown = { map: true, x: e.clientX, y: e.clientY };
      return;
    }
    if (UI.mapBig) { UI.mapBig = false; return; }
    const s = sheetAt(e.clientX, e.clientY);
    if (s) { mdown = { s }; setSheet(s, e.clientY); }
    else if (nearWheel(e.clientX, e.clientY)) { mdown = { wheel: true }; UI.touchRud = -1; wheelGrab(e.clientX, e.clientY); }
    else mdown = { x: e.clientX, y: e.clientY };
  });
  addEventListener('mousemove', (e) => {
    if (!mdown) return;
    if (mdown.map) { panBig(e.clientX - mdown.x!, e.clientY - mdown.y!); mdown.x = e.clientX; mdown.y = e.clientY; }
    else if (mdown.s) setSheet(mdown.s, e.clientY);
    else if (mdown.wheel) wheelDrag(e.clientX, e.clientY);
    else {
      G.camYaw -= (e.clientX - mdown.x!) * 0.008;
      G.camPitch = clamp(G.camPitch + (e.clientY - mdown.y!) * 0.004, 0.02, 1.2);
      mdown.x = e.clientX;
      mdown.y = e.clientY;
    }
  });
  addEventListener('mouseup', () => { if (mdown?.wheel) UI.touchRud = null; mdown = null; });

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys[e.code] = true;
    startTap();
    if (G.state === 'title') {
      if (e.code === 'Enter' || e.code === 'Digit1') chooseBoat('yacht');
      if (e.code === 'Digit2') chooseBoat('runabout');
      if (e.code === 'Digit3') chooseBoat('dinghy');
      if (e.code === 'Digit4') chooseBoat('cabin');
      if (e.code === 'Digit5') chooseBoat('tp52');
      if (e.code === 'Digit6') chooseBoat('orava');
      if (e.code === 'KeyR') setMode(G.mode === 'free' ? 'regatta' : 'free');
      if (e.code === 'KeyU') setMode('career');
      if (e.code === 'Escape') resumeGame();
      return;
    }
    if (e.code === 'Escape') { if (UI.mapBig) UI.mapBig = false; else backToMenu(); return; }
    if (e.code === 'KeyK') toggleAnchor();
    if (e.code === 'KeyV') rightBoat();
    if (e.code === 'KeyP') swapBoat();
    if (e.code === 'KeyH') toggleMoor();
    if (e.code === 'KeyJ' && G.mode !== 'career') startTour();
    if (e.code === 'KeyU') openJobs();
    if (e.code === 'KeyR') { acceptRadio(); lastBtn = ''; }
    if (e.code === 'Space') { e.preventDefault(); sailChange(); }
    if (e.code === 'KeyT') toggleTrim();
    if (e.code === 'KeyL') toggleSails();
    if (e.code === 'KeyE') setGear(B.gear + 1);
    if (e.code === 'KeyQ') setGear(B.gear - 1);
    if (e.code === 'KeyB') sirena();
    if (e.code === 'KeyX') B.rudTarget = 0;
    if (e.code === 'KeyC') cycleCam();
    if (e.code === 'KeyM') toggleSnd();
    if (e.code === 'KeyN') { if (UI.mapBig) UI.mapBig = false; else openBig(); }
    if (e.code === 'F11') { e.preventDefault(); if (isFS()) document.exitFullscreen?.(); else goFS(true); }
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });

  const btn = (id: string, fn: () => void) => $(id).addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  btn('snd', () => { audioInit(); toggleSnd(); });
  btn('sail', () => { startTap(); sailChange(); });
  btn('trim', () => { startTap(); toggleTrim(); });
  btn('down', () => { startTap(); toggleSails(); });
  btn('mainSail', () => { startTap(); toggleOne('main'); });
  btn('headSail', () => { startTap(); toggleOne('head'); });
  btn('anchor', () => { startTap(); toggleAnchor(); });
  btn('right', () => { startTap(); rightBoat(); });
  btn('swap', () => { startTap(); swapBoat(); });
  btn('moor', () => { startTap(); toggleMoor(); });
  btn('tour', () => { startTap(); startTour(); });
  btn('jobs', () => { startTap(); openJobs(); });
  btn('radio', () => { startTap(); acceptRadio(); lastBtn = ''; });
  setCareerStarters(() => {
    if (!regattaStart()) return false;
    say('Klubové preteky · ' + reg.racers.length + ' lode · štartovné 30 €\nŠtart o 30 s: drž sa pod štartovou čiarou, prejdi ju až po signále.\n2 okruhy: návetrná bója, záveterná, návetrná, cieľ = štartová čiara.', 10, true);
    return true;
  }, () => startTour());
  btn('horn', () => { startTap(); sirena(); });
  btn('cam', () => cycleCam());
  btn('wind', () => {
    G.windLvl = (G.windLvl + 1) % 3;
    G.windBase = WINDS[G.windLvl];
    $('wind').textContent = 'Vietor ' + WNAME[G.windLvl];
  });
  btn('menuBtn', () => backToMenu());
}

/** klávesnica počas plavby: A/D (←/→) točia kolesom (drží polohu), X na stred, W/S hlavná, ↑/↓ predná plachta */
export function keyControls(dt: number): void {
  if (keys.KeyA || keys.ArrowLeft) B.rudTarget = Math.max(-1, B.rudTarget - dt * 0.9);
  if (keys.KeyD || keys.ArrowRight) B.rudTarget = Math.min(1, B.rudTarget + dt * 0.9);
  if (B.def.motor === 'main' || B.type === 'veslica') {
    if (keys.KeyW || keys.ArrowUp) B.lever = Math.min(1, B.lever + dt * 0.4);
    if (keys.KeyS || keys.ArrowDown) B.lever = Math.max(0, B.lever - dt * 0.4);
    return;
  }
  if (B.def.motor === 'aux' && !B.sailsUp) {
    // plachetnica na motore: W/S (+/−) výkon
    if (keys.KeyW || keys.ArrowUp || keys.Equal || keys.NumpadAdd || keys.PageUp) B.lever = Math.min(1, B.lever + dt * 0.4);
    if (keys.KeyS || keys.ArrowDown || keys.Minus || keys.NumpadSubtract || keys.PageDown) B.lever = Math.max(0, B.lever - dt * 0.4);
    return;
  }
  if (B.type !== 'dinghy' && B.def.sails) {
    // viac plachiet: jedna šota (vedúca plachta), druhú dolaďuje posádka
    const up = keys.KeyW || keys.ArrowUp, dn = keys.KeyS || keys.ArrowDown;
    if (up || dn) {
      const d = (up ? 1 : -1) * dt * 0.35;
      if (B.mainOn) B.main = clamp(B.main + d, 0, 1); else B.head = clamp(B.head + d, 0, 1);
      if (G.autoTrim) { G.autoTrim = false; $('trim').textContent = 'Trim: ručne'; }
    }
    return;
  }
  if (keys.KeyW) B.main = Math.min(1, B.main + dt * 0.35);
  if (keys.KeyS) B.main = Math.max(0, B.main - dt * 0.35);
  if (keys.ArrowUp) B.head = Math.min(1, B.head + dt * 0.35);
  if (keys.ArrowDown) B.head = Math.max(0, B.head - dt * 0.35);
}
