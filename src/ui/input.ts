import { clamp } from '../core/math';
import { B, G, WINDS, WNAME, dropAnchor, fleet, setActive, type Boat, idleLever } from '../game/state';
import { DEFS, MENU, hasSpi, spiName, type BoatType } from '../game/boats';
import { cancelRegatta, finishAll, fmtT, reg, regattaStart, setRaceOver, standings } from '../game/regatta';
import { COURSES, courseById, courseKm, raceSel, saveRaceSel } from '../game/courses';
import { NAMES, rivalCount } from '../game/regatta';
import { SERIES, WIND_NAME, champ, champActive, champCourse, champIdx, champNew, champRecord, champSave, champTable, seriesName } from '../game/champ';
import { audioInit, beep, chain, horn, setMuted } from './audio';
import { $ } from './dom';
import { canExit, exitApp, keepAwake } from '../platform/system';
import { audioVisibility } from './audio';
import { APP_VERSION, checkUpdate, installUpdate } from '../platform/update';
import { TILLER, UI, layout, mmRect, steerKind, type Slider } from './layout';
import { say, titleMsg } from './messages';
import { findBerth } from '../game/harbors';
import { cancelTour, canStartTour, startTour, tour, tourDocking, tourHoldsBoat } from '../game/tour';
import { mapButton, mapTap, openBig, panBig, zoomBigAt, zoomSmall } from './chart';
import { fuelHelp } from '../game/fuel';
import { acceptRadio, radio, CAR, KAPITAN, LIC_NAME, PRICE, canUse, cancelJob, careerEnter, careerNew, careerSave, careerStatus, hasLic, hasSave, job, jobsHere, offers, owns, setCareerStarters, shop } from '../game/career';
import { HARBORS, harborOf } from '../game/harbors';
import { eggRestore } from '../game/egg';
import { TIMES, WX, WXSET_NAME, setTime, setWx, type WxSet } from '../game/weather';
import { BENCH } from '../game/bench';
import { exitButton, hideMainMenu, qualityButton, showMainMenu } from './mainMenu';
import { closeGuide, guideOpen, openGuide } from './guide';
import { LAY_NAME, cycleLay, navOpt } from '../game/nav';
import { devTap } from './devKey';
import { boatButton } from './boatIcons';
import { DEV, devBoard, devPlaces, setDev, teleport } from '../game/dev';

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
  else if (s.k === 'ptrim') { B.ptrim = v; return; }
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
  yacht: 'J70 – športová plachetnica 8 m\nStojíš pri móle. „Odraziť“ (H) odviaže loď. Pláva sa buď na motor, alebo pod plachtami – podľa toho sa zmení ovládanie.\nMotor: pravý okraj páka SMER (V / N / S, E/Q) a VÝKON (W/S). „Plachty ↑“ (L) ide len v neutráli – potom motor stojí a vpravo je jeden ovládač ŠOTY (druhú plachtu dolaďuje posádka). „Hlavná ↓“ / „Kosatka ↓“ stiahne jednu plachtu.\nVietor fúka od západu.',
  runabout: 'Bolt 650 – motorový čln\nStojíš pri móle. „Odraziť“ (H) odviaže čln.\nĽavý palec: volant (drží polohu). Pravý okraj: páka plynu – hore vpred, celkom dole spätný chod, N = neutrál (W/S).\nAž pri vyššom plyne sa čln dostane do kĺzania.\nVedľa plynu páka TRIM motora (E/Q): pri rozbehu dolu, v kĺzaní do zeleného pásma. Palivo natankuješ po priviazaní v prístave.',
  dinghy: 'Dinghy – okruhová jednoplachetnica 4,2 m\n„Odraziť“ (H) od mola a vytiahni plachtu (L). Vľavo dole kormidelná páka – ťahaj ju prstom (páka doľava = loď doprava).\nPravý okraj: HLAVNÁ šota a VYSEDÁVANIE – čím vyššie, tým viac sa kormidelník vykloní cez bok.\nUdržuj loď rovno: pri náraze vetra povoľ šotu alebo viac vysedávaj. Prevrátenú loď postavíš tlačidlom „Vzpriamiť“ (V).',
  cabin: 'Pocket Cruiser – kajutová plachetnica 6 m\n„Odraziť“ (H) od mola a vytiahni plachty (L). Má prívesný motor: so stiahnutými plachtami sa spustí do vody a pravý okraj je SMER (V / N / S) a VÝKON. Po vytiahnutí plachiet (L, len v neutráli) sa motor vyklopí z vody.\nĽavý palec: kormidelná páka (páka doľava = loď doprava), motor sa natáča s kormidlom. Pravý okraj pod plachtami: ŠOTY – druhú plachtu dolaďuje posádka.',
  santamaria: 'Santa María – karaka Krištofa Kolumba (1492)\nZdvihni kotvu (K) a vytiahni plachty (L). Ráhnové plachty neostria proti vetru – plávaj zboku a po vetre.\nPravý okraj: ŠOTY (ráhna sa natáčajú samé), ľavý palec kormidlo. Je ťažká a otáča sa pomaly.',
  veslica: 'Venus – veslica\nPravý okraj: páka VESLÁ – hore vpred, stred stoj, dole späť (W/S). Ľavý palec: kormidlo (veslár zaberie viac jedným veslom).',
  orava: 'MP Orava – výletná loď 26 m, jeden motor\nStojí priviazaná v Prístave č. 1. Tlačidlo „Výhliadková plavba“ (v menu aj na lište) spustí okruh na Slanický ostrov a späť.\n„Odraziť“ (H) odviaže loď. Pravý okraj: páka SMERU (prevodovka VPRED / N / SPÄŤ, E/Q) a páka VÝKONU (W/S). Prerádzaj len pri malom výkone. Ľavý palec: kormidlo.\nLoď je ťažká – rozbieha sa a zastavuje pomaly. Pristávanie: pod 1 uzol bokom k mólu a „Priraziť“ (H).\nV rohu namiesto mapy je radar (📡 / 🗺 prepína, + / − dosah).',
  tp52: 'TP52 – pretekárska plachetnica 15,85 m\nZdvihni kotvu (K) a vytiahni plachty (L). Motor nemá.\nKosatka ⇄ genaker (medzerník) – genaker len s vetrom zboku a zozadu. Je rýchla, ale otáča sa pomalšie.\nPonor 3,3 m – pozor na plytčiny pri brehu.',
};
/** výber lode v úvodnom menu: voľná plavba = nastúpi na loď na kotvisku, regata = loď na štarte */
export function chooseBoat(t: BoatType) {
  audioInit();
  keepAwake();
  const b = fleet.find((x) => x.type === t);
  if (!b || G.state !== 'title') return;
  if (G.mode === 'regatta') { raceSel.boat = t; saveRaceSel(); renderMenu(); return; }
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
  if (G.mode === 'career' && CAR.jobs === 0 && CAR.lessons === 0)
    say('Kariéra\nZačínaš s jednoplachetnicou a ' + CAR.money + ' €. Priviazaný v prístave otvoríš tlačidlom „Úlohy“ (U) ponuku práce.\nZačni jachtárskou školou v Zátoke pri Vtáčom ostrove – získaš preukaz a potom zarábaj dopravou, plavbami s hosťami a pretekmi.\nZa peniaze si v lodenici kúpiš ďalšie lode. Nárazy stoja peniaze (oprava).', 14, true);
  else say(HELP[t] ?? DEFS[t].name, 9, true);
  fsAuto = true;
  lastBtn = '';
}
/** loď z flotily, s ktorou hráč jachtí v režime Regata: po pretekoch sa vráti, kde stála */
let raceBoat: { b: Boat; st: Partial<Boat> } | null = null;
const KEEP = ['x', 'z', 'hdg', 'moor', 'anchored', 'sailsUp', 'mainOn', 'headOn', 'mainUp', 'headUp', 'sailUp', 'u', 'v', 'r', 'heel', 'hr', 'capsized', 'righting', 'gear', 'lever', 'headsail'] as const;
function restoreRaceBoat() {
  if (!raceBoat) return;
  Object.assign(raceBoat.b, raceBoat.st);
  raceBoat = null;
  G.windDirBase = 270;
  if (prevWind >= 0) { G.windLvl = prevWind; G.windBase = WINDS[prevWind]; prevWind = -1; }
}
/** šampionát: režim regaty s pevnou sériou tratí */
let champOn = false, champRec = false, prevWind = -1, champArm = false;
/** režim Regata: zvolená loď rovno na štarte zvolenej trate */
function startRace() {
  audioInit();
  keepAwake();
  closeResults();
  const cst = champOn && champActive() ? champ.st! : null;
  const t = (cst ? cst.boat : raceSel.boat) as BoatType, c = cst ? champCourse() : courseById(raceSel.course);
  const b = fleet.find((x) => x.type === t && DEFS[t].sails) ?? fleet.find((x) => x.type === 'yacht')!;
  if (reg.on) cancelRegatta(true);
  restoreRaceBoat();
  raceBoat = { b, st: Object.fromEntries(KEEP.map((k) => [k, b[k]])) as Partial<Boat> };
  playMode = 'regatta';
  G.mode = 'regatta';
  setActive(b);
  if (cst) {
    if (prevWind < 0) prevWind = G.windLvl;
    G.windLvl = cst.winds[champIdx()];
    G.windBase = WINDS[G.windLvl];
  }
  champRec = false;
  if (!regattaStart(c, cst ? cst.names : null)) { restoreRaceBoat(); return; }
  G.paused = false;
  G.state = 'sail';
  G.st = 0;
  audioVisibility(false);
  $('menu').style.display = 'none';
  const legs = reg.names.slice(0, -1).join(' → ');
  say((cst ? seriesName(cst) + ' · regata ' + (champIdx() + 1) + '/' + cst.races.length + ' · ' + WIND_NAME[G.windLvl] + '\n' : '') + 'Regata · ' + c.name + ' · ' + DEFS[b.type].name + ' · ' + reg.racers.length + ' lode\nŠtart o 30 s: drž sa pod štartovou čiarou (medzi dvoma bójami), prejdi ju až po signále.\nTrať: ' + legs + ' → cieľ (štartová čiara).\nPrednosť: ľavobok ustupuje pravoboku, návetrná loď záveternej. Kto spôsobí dotyk, otočí sa o 360°.', 12, true);
  fsAuto = true;
  lastBtn = '';
  refreshButtons();
}
/** výsledková obrazovka po dojazde poslednej lode */
function showResults() {
  G.state = 'title';
  G.paused = true;
  audioVisibility(true);
  UI.mapBig = false;
  say('', 0);
  let p = document.getElementById('raceRes');
  if (!p) { p = document.createElement('div'); p.id = 'raceRes'; document.body.appendChild(p); }
  const c = reg.course, st = standings(), win = st[0]?.fin || 0, me = reg.me!;
  const pos = st.indexOf(me) + 1;
  p.innerHTML = '';
  p.className = champOn && champ.st ? 'wide' : '';
  const cols = document.createElement('div');
  cols.className = 'rrCols';
  const col1 = document.createElement('div');
  col1.className = 'rrCol';
  cols.appendChild(col1);
  p.appendChild(cols);
  const h = document.createElement('div');
  h.className = 'rrHead';
  h.innerHTML = '<b></b><span></span>';
  h.querySelector('b')!.textContent = me.dnf ? 'Preteky nedokončené' : pos === 1 ? '🏆 Víťazstvo!' : pos + '. miesto';
  h.querySelector('span')!.textContent = (c ? c.name + ' · ' : '') + B.def.name + (reg.best ? ' · rekord trate ' + fmtT(reg.best) + (reg.record ? ' (nový!)' : '') : '');
  col1.appendChild(h);
  const tb = document.createElement('table');
  tb.innerHTML = '<tr><th>#</th><th>Loď</th><th>Čas</th><th>Strata</th><th></th></tr>';
  st.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (r.me) tr.className = 'me';
    const note = r.dnf ? 'nedokončil' : [r.est ? 'odhad' : '', r.pen ? 'pokuta +60 s' : ''].filter(Boolean).join(' · ');
    const cells = [String(i + 1), r.name, r.dnf ? '–' : (r.est ? '~' : '') + fmtT(r.fin), r.dnf || i === 0 ? '' : '+' + fmtT(r.fin - win), note];
    for (const t of cells) { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }
    tb.appendChild(tr);
  });
  col1.appendChild(tb);
  const row = document.createElement('div');
  row.className = 'rrRow';
  if (champOn && champ.st) {
    if (!champRec && champActive()) { champRecord(st.map((r) => ({ name: r.name, time: r.fin, dnf: !!r.dnf }))); champRec = true; }
    const cs = champ.st, tab = champTable(cs), mine = tab.findIndex((r) => r.name === 'Ty') + 1;
    const ch = document.createElement('div');
    ch.className = 'rrHead';
    ch.innerHTML = '<b></b><span></span>';
    ch.querySelector('b')!.textContent = cs.done ? (mine === 1 ? '🏆 Šampión – ' + seriesName(cs) + '!' : 'Celkovo ' + mine + '. miesto') : 'Priebežné poradie';
    ch.querySelector('span')!.textContent = seriesName(cs) + ' · po ' + cs.results.length + '. z ' + cs.races.length + ' regát · najmenej bodov vyhráva';
    const col2 = document.createElement('div');
    col2.className = 'rrCol';
    col2.appendChild(ch);
    col2.appendChild(champTableEl(cs));
    cols.appendChild(col2);
    if (!cs.done) {
      const nc = courseById(cs.races[cs.results.length]);
      row.appendChild(mbtn('Ďalšia regata ▶', (cs.results.length + 1) + '/' + cs.races.length + ' · ' + nc.name + ' · ' + WIND_NAME[cs.winds[cs.results.length]], () => startRace(), 'resume'));
      row.appendChild(mbtn('← Šampionát', 'pokračovať neskôr', () => raceToSetup(), 'quality'));
    } else {
      row.appendChild(mbtn('Nový šampionát', 'výber lode a série', () => raceToSetup(), 'resume'));
      row.appendChild(mbtn('Hlavné menu', 'iný režim', () => toMainMenu(), 'quality'));
    }
  } else {
    row.appendChild(mbtn('↺ Reštart', 'rovnaká trať a loď', () => startRace(), 'resume'));
    row.appendChild(mbtn('← Návrat', 'výber lode a trate', () => raceToSetup(), 'quality'));
  }
  p.appendChild(row);
  p.style.display = '';
  lastBtn = '';
  refreshButtons();
}
/** tabuľka bodov šampionátu */
function champTableEl(cs: NonNullable<typeof champ.st>): HTMLTableElement {
  const tb = document.createElement('table');
  const hdr = document.createElement('tr');
  for (const h of ['#', 'Loď', ...cs.races.map((_, i) => 'R' + (i + 1)), 'Body']) { const th = document.createElement('th'); th.textContent = h; hdr.appendChild(th); }
  tb.appendChild(hdr);
  champTable(cs).forEach((r, i) => {
    const tr = document.createElement('tr');
    if (r.name === 'Ty') tr.className = 'me';
    const cells = [String(i + 1), r.name, ...cs.races.map((_, k) => (k < r.per.length ? String(r.per[k]) : '·')), String(r.pts)];
    for (const c of cells) { const td = document.createElement('td'); td.textContent = c; tr.appendChild(td); }
    tb.appendChild(tr);
  });
  tb.className = 'champ';
  return tb;
}
function closeResults() { const p = document.getElementById('raceRes'); if (p) p.style.display = 'none'; }
/** z pretekov späť na výber lode a trate */
function raceToSetup() {
  closeResults();
  if (reg.on) cancelRegatta(true);
  restoreRaceBoat();
  playMode = null;
  openSetup(champOn ? 'champ' : 'regatta');
}
/** po dojazde hráča: súperov netreba čakať */
function skipRace() {
  if (!reg.on || !reg.done || reg.over) return;
  finishAll(false);
  showResults();
}
/** menu → výhliadková plavba: nastúpi na MP Orava (voľná plavba) a ak stojí v Prístave č. 1, plavba začne */
function menuTour() {
  if (G.state !== 'title') return;
  if (!(G.paused && B.type === 'orava')) chooseBoat('orava');
  else resumeGame();
  if (tour.on) return;
  if (canStartTour()) startTour();
  else say('Výhliadková plavba začína v Prístave č. 1.\nDopláv tam s MP Orava, priraz k mólu (H) a stlač tlačidlo „Výhliadková plavba“.', 7, true);
}
/** ukončí rozbehnutú plavbu: regata sa zruší, loď ostane zakotvená (alebo priviazaná) tam, kde je */
function endGame() {
  if (reg.on) cancelRegatta(true);
  closeResults();
  if (playMode === 'regatta') { restoreRaceBoat(); G.paused = false; audioVisibility(false); return; }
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
  view = 'pause';
  renderMenu();
  $('menu').style.display = '';
  say('', 0);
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
/** režim rozbehnutej plavby (pri prepnutí režimu v menu sa plavba ukončí) */
let playMode: typeof G.mode | null = null;
let newArm = false;
/** čo ukazuje menu: výber lode pred plavbou, pauza, alebo výber inej lode z pauzy */
let view: 'setup' | 'pause' | 'boats' = 'setup';
const MODE_NAME: Record<string, string> = { career: 'Kariéra', free: 'Voľná plavba', regatta: 'Regata' };
const MODE_INFO: Record<string, string> = {
  career: 'Vyber svoju loď. Priviazaný v prístave otvoríš „Úlohy“ (U). Počasie a čas plynú samy.',
  free: 'Vyber loď a nastav počasie, čas a vietor. Pri móle alebo na kotve môžeš prestúpiť na inú loď.',
  regatta: 'Vyber plachetnicu – štartuješ so súpermi pod štartovou čiarou.',
};

/** prvok menu: tlačidlo s nadpisom a popisom */
function mbtn(title: string, info: string, fn: () => void, cls = ''): HTMLButtonElement {
  const el = document.createElement('button');
  el.className = 'btn mb ' + cls;
  el.innerHTML = '<b></b><span></span>';
  el.querySelector('b')!.textContent = title;
  el.querySelector('span')!.textContent = info;
  el.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  return el;
}
function cycleWind() {
  G.windLvl = (G.windLvl + 1) % 3;
  G.windBase = WINDS[G.windLvl];
  $('wind').textContent = 'Vietor ' + WNAME[G.windLvl];
}
/** nastavenia voľnej plavby a regaty: počasie, čas, vietor (uložia sa) */
function settings(m: HTMLElement, wind = true) {
  const WXS: WxSet[] = ['auto', 'clear', 'cloudy', 'fog', 'storm'];
  const ti = () => Math.max(0, TIMES.findIndex((t) => t[0] === WX.timeSet));
  m.appendChild(mbtn('Počasie: ' + WXSET_NAME[WX.set], WX.set === 'auto' ? 'strieda sa, búrku ohlási rádio' : 'stále rovnaké', () => { setWx(WXS[(WXS.indexOf(WX.set) + 1) % WXS.length]); renderMenu(); }, 'quality'));
  m.appendChild(mbtn('Čas: ' + TIMES[ti()][1], WX.timeSet < 0 ? 'deň plynie (hodina = 2 min)' : 'slnko stojí', () => { setTime(TIMES[(ti() + 1) % TIMES.length][0]); renderMenu(); }, 'quality'));
  if (wind) m.appendChild(mbtn('Vietor: ' + WNAME[G.windLvl], 'základná sila vetra (búrka a hmla ju menia)', () => { cycleWind(); renderMenu(); }, 'quality'));
}
/** pauza: návod a zobrazenie layline */
function helpBtns(m: HTMLElement, ch: string) {
  m.appendChild(mbtn('📖 Návod', 'prístroje, plachtenie, preteky, kariéra', () => openGuide(ch), 'quality'));
  m.appendChild(mbtn('Layline: ' + LAY_NAME[navOpt.lay], 'čiary pre obrat k cieľu', () => { cycleLay(); renderMenu(); }, 'quality'));
}
/** tlačidlá lodí podľa režimu */
function boats(m: HTMLElement) {
  const car = G.mode === 'career';
  const list = car ? [...MENU, 'santamaria', 'veslica'] as BoatType[] : G.mode === 'regatta' ? MENU.filter((t) => DEFS[t].sails) : MENU;
  for (const t of list) {
    const d = DEFS[t];
    if (car && (t === 'santamaria' || t === 'veslica') && !owns(t)) continue;
    const ok = d.ready && (!car || canUse(t));
    const info = !d.ready ? 'pripravujeme'
      : car ? (t === 'orava' ? (ok ? 'kapitán výletnej lode' : 'treba kapitánsky preukaz (' + KAPITAN.price + ' €)') : ok ? 'tvoja loď · ' + d.info : 'v lodenici: ' + (PRICE[t] ?? '?') + ' €')
      : d.info;
    const el = boatButton(t, d.name, info, () => { if (!d.ready) say(d.name + ' – ' + d.info, 3); else chooseBoat(t); }, ok ? '' : 'off');
    if (G.paused && fleet.find((x) => x.type === t) === B) el.classList.add('cur');
    m.appendChild(el);
  }
}
/** vývojársky režim (pauza vo voľnej plavbe): presun lode a prestup na skryté lode */
function devMenu(m: HTMLElement, brk: () => void) {
  brk();
  m.appendChild(mbtn('🛠 Vývojársky režim: ' + (DEV.on ? 'zap' : 'vyp'), DEV.on ? 'presun lode bez cestovania' : 'presun na vzdialené miesta, Santa María', () => { setDev(!DEV.on); renderMenu(); }, 'quality'));
  if (!DEV.on) return;
  const sec = document.createElement('div');
  sec.className = 'msec';
  sec.textContent = 'Vývojár – presun lode (' + B.def.name + ')';
  m.appendChild(sec);
  const go = (msg: string) => { resumeGame(); say(msg, 4); };
  m.appendChild(mbtn('⛵ Na Santa Máriu', 'karaka pri severovýchodnom cípe (v tomto režime sa nepotopí)', () => { if (devBoard('santamaria')) go('Si na Santa Márii.\n' + (HELP.santamaria ?? '').split('\n').slice(1).join('\n')); }, 'quality'));
  m.appendChild(mbtn('🚣 Na veslicu', 'člnový čln Santa Maríe, objaví sa vedľa teba', () => { if (devBoard('veslica')) go('Si na veslici.\n' + (HELP.veslica ?? '').split('\n').slice(1).join('\n')); }, 'quality'));
  m.appendChild(mbtn('⏱ Test výkonu', 'kamera prejde vodu, Námestovo a hrádzu (~30 s) a zmeria plynulosť', () => { resumeGame(); BENCH.start?.(); }, 'quality'));
  m.appendChild(mbtn('🗺 Ťuknutie do mapy: ' + (DEV.tp ? 'presun lode' : 'cieľ'), DEV.tp ? 'ťukni do veľkej mapy a loď sa tam presunie' : 'zapni a ťukni do veľkej mapy', () => { DEV.tp = !DEV.tp; renderMenu(); }, 'quality'));
  for (const [n, [x, z]] of devPlaces())
    m.appendChild(mbtn('→ ' + n, Math.round(x) + ', ' + Math.round(z), () => { if (teleport(B, x, z)) go('Presun: ' + n); else say('Tam nie je voda.', 2); }, 'quality'));
}
/** zostaví obsah menu podľa stavu (výber lode / pauza) */
function renderMenu() {
  const m = $('menu');
  m.innerHTML = '';
  const car = G.mode === 'career';
  const head = document.createElement('div');
  head.className = 'mhead';
  head.innerHTML = '<b></b><span></span>';
  m.appendChild(head);
  const brk = () => { const d = document.createElement('div'); d.className = 'setrow'; m.appendChild(d); };
  const setHead = (t: string, i: string) => { head.querySelector('b')!.textContent = t; head.querySelector('span')!.textContent = i; };
  if (view === 'pause') {
    setHead('Pauza · ' + MODE_NAME[G.mode], car ? careerStatus() : 'Esc = späť do hry');
    m.appendChild(mbtn('▶ Pokračovať', 'späť do hry (Esc)', () => resumeGame(), 'resume'));
    if (G.mode === 'regatta') {
      setHead('Pauza · ' + (champOn && champ.st ? seriesName(champ.st) + ' ' + (champIdx() + 1) + '/' + champ.st.races.length : 'Regata'), (reg.course ? reg.course.name + ' · ' : '') + B.def.name + ' · ' + fmtT(reg.t));
      if (!champOn) m.appendChild(mbtn('↺ Reštart', 'znova od štartu', () => startRace()));
      m.appendChild(mbtn(reg.done ? 'Výsledky' : 'Vzdať preteky', reg.done ? 'súperov netreba čakať' : 'výsledky bez tvojho času', () => { if (reg.done) skipRace(); else { finishAll(true); showResults(); } }));
      m.appendChild(champOn ? mbtn('← Šampionát', 'táto regata sa nezapočíta – jazdí sa znova', () => raceToSetup()) : mbtn('← Výber trate', 'iná loď alebo trať', () => raceToSetup()));
      brk();
      helpBtns(m, 'preteky');
      m.appendChild(qualityButton());
      m.appendChild(mbtn('Hlavné menu', 'ukončí preteky', () => toMainMenu(), 'quality'));
      return;
    }
    m.appendChild(mbtn('Zmeniť loď', car ? 'tvoje lode' : 'prejsť na inú loď', () => { view = 'boats'; renderMenu(); }));
    if (G.mode === 'free') m.appendChild(mbtn('Výhliadková plavba', 'MP Orava · Prístav č. 1 → Slanický ostrov a späť', () => menuTour(), 'tourm'));
    brk();
    if (!car) settings(m);
    else { const d = document.createElement('div'); d.className = 'mnote'; d.textContent = 'V kariére sa počasie, čas a vietor menia samy (búrku ohlási rádio).'; m.appendChild(d); }
    brk();
    helpBtns(m, car ? 'kariera' : 'pristroje');
    m.appendChild(qualityButton());
    m.appendChild(mbtn('Hlavné menu', 'ukončí plavbu (kariéra sa uloží)', () => toMainMenu(), 'quality'));
    const ex = exitButton();
    if (ex) m.appendChild(ex);
    if (G.mode === 'free' && DEV.key) devMenu(m, brk);
    // číslo verzie (dvojité ťuknutie = skrytý vývojársky režim)
    const ver = document.createElement('div');
    ver.className = 'ver';
    ver.textContent = 'verzia ' + APP_VERSION;
    devTap(ver, renderMenu);
    m.appendChild(ver);
    return;
  }
  if (G.mode === 'regatta') { if (champOn) champSetup(m, setHead, brk); else raceSetup(m, setHead, brk); return; }
  setHead((view === 'boats' ? 'Zmeniť loď · ' : '') + MODE_NAME[G.mode], car ? (hasSave() ? careerStatus() : 'Nová kariéra: jednoplachetnica a ' + CAR.money + ' €') : MODE_INFO[G.mode]);
  if (view === 'boats') m.appendChild(mbtn('← Späť', 'do pauzy', () => { view = 'pause'; renderMenu(); }, 'quality'));
  boats(m);
  if (view === 'setup') {
    brk();
    if (G.mode === 'free') m.appendChild(mbtn('Výhliadková plavba', 'MP Orava · Prístav č. 1 → Slanický ostrov a späť', () => menuTour(), 'tourm'));
    if (!car) settings(m);
    if (car) {
      const nb = mbtn(newArm ? 'Naozaj? Klikni znova' : 'Nová kariéra', 'zmaže doterajší postup', () => {
        if (!newArm && hasSave()) { newArm = true; renderMenu(); return; }
        newArm = false;
        careerNew();
        renderMenu();
        say('Nová kariéra pripravená – vyber jednoplachetnicu.', 3, true);
      }, 'carnew');
      m.appendChild(nb);
    }
    m.appendChild(mbtn('← Hlavné menu', 'iný režim', () => toMainMenu(), 'quality'));
  }
}
/** menu regaty: loď, trať, počasie, štart */
function raceSetup(m: HTMLElement, setHead: (t: string, i: string) => void, brk: () => void) {
  const c = courseById(raceSel.course);
  setHead('Regata', 'Trať ' + c.name + ': ' + c.info + ' · ' + courseKm(c).toFixed(1) + ' km · štart rovno pod štartovou čiarou');
  const sec = (t: string) => { const d = document.createElement('div'); d.className = 'msec'; d.textContent = t; m.appendChild(d); };
  sec('Loď');
  for (const t of MENU.filter((x) => DEFS[x].sails)) {
    const d = DEFS[t];
    const el = mbtn(d.name, d.ready ? d.info : 'pripravujeme', () => chooseBoat(t), d.ready ? '' : 'off');
    if (raceSel.boat === t) el.classList.add('cur');
    m.appendChild(el);
  }
  brk();
  sec('Trať');
  for (const k of COURSES) {
    let best = 0;
    try { best = +(localStorage.getItem('orava.regBest.' + k.id + '.' + raceSel.boat) || 0); } catch { /* bez úložiska */ }
    const el = mbtn(k.name, k.info + ' · ' + courseKm(k).toFixed(1) + ' km' + (best ? ' · rekord ' + fmtT(best) : ''), () => { raceSel.course = k.id; saveRaceSel(); renderMenu(); }, 'course');
    if (k.id === c.id) el.classList.add('cur');
    m.appendChild(el);
  }
  brk();
  settings(m);
  brk();
  m.appendChild(mbtn('▶ Štart', c.name + ' · ' + DEFS[raceSel.boat as BoatType].name, () => startRace(), 'resume'));
  m.appendChild(mbtn('← Hlavné menu', 'iný režim', () => toMainMenu(), 'quality'));
}
/** menu šampionátu: pokračovať v rozbehnutom, alebo nový (loď, dĺžka série) */
function champSetup(m: HTMLElement, setHead: (t: string, i: string) => void, brk: () => void) {
  const cs = champ.st;
  const note = (t: string) => { const d = document.createElement('div'); d.className = 'mnote'; d.textContent = t; m.appendChild(d); };
  const sec = (t: string) => { const d = document.createElement('div'); d.className = 'msec'; d.textContent = t; m.appendChild(d); };
  if (cs && !cs.done) {
    const k = champIdx(), c = champCourse();
    setHead('Šampionát · ' + seriesName(cs), DEFS[cs.boat].name + ' · regata ' + (k + 1) + ' z ' + cs.races.length + ' · body za poradie, najmenej vyhráva');
    if (cs.results.length) { const w = document.createElement('div'); w.className = 'mtab'; w.appendChild(champTableEl(cs)); m.appendChild(w); }
    m.appendChild(mbtn('▶ Regata ' + (k + 1) + '/' + cs.races.length + ': ' + c.name, c.info + ' · ' + WIND_NAME[cs.winds[k]], () => startRace(), 'resume'));
    brk();
    settings(m, false);
    brk();
    m.appendChild(mbtn(champArm ? 'Naozaj? Klikni znova' : 'Zrušiť šampionát', 'body sa stratia', () => {
      if (!champArm) { champArm = true; renderMenu(); return; }
      champArm = false; champ.st = null; champSave(); renderMenu();
    }, 'carnew'));
    m.appendChild(mbtn('← Hlavné menu', 'pokračovať môžeš neskôr', () => toMainMenu(), 'quality'));
    return;
  }
  const S = SERIES[champ.len];
  setHead('Šampionát', 'Séria regát proti tým istým súperom · 1. miesto = 1 bod, najmenej bodov vyhráva' + (cs?.done ? ' · minule: ' + (champTable(cs).findIndex((r) => r.name === 'Ty') + 1) + '. miesto' : ''));
  sec('Loď');
  for (const t of MENU.filter((x) => DEFS[x].sails)) {
    const d = DEFS[t];
    const el = mbtn(d.name, d.ready ? d.info : 'pripravujeme', () => { raceSel.boat = t; saveRaceSel(); renderMenu(); }, d.ready ? '' : 'off');
    if (raceSel.boat === t) el.classList.add('cur');
    m.appendChild(el);
  }
  brk();
  sec('Séria');
  for (const n of [3, 5]) {
    const se = SERIES[n];
    const el = mbtn(se.name + ' · ' + n + ' regát' + (n === 3 ? 'y' : ''), se.races.map((r, i) => courseById(r).name + ' (' + WIND_NAME[se.winds[i]].split(' ')[0] + ')').join(' → '), () => { champ.len = n; champSave(); renderMenu(); }, 'course');
    if (champ.len === n) el.classList.add('cur');
    m.appendChild(el);
  }
  brk();
  settings(m, false);
  brk();
  m.appendChild(mbtn('▶ Štart šampionátu', S.name + ' · ' + DEFS[raceSel.boat as BoatType].name, () => {
    champNew(raceSel.boat as BoatType, champ.len, NAMES.slice().sort(() => Math.random() - 0.5).slice(0, rivalCount()));
    startRace();
  }, 'resume'));
  m.appendChild(mbtn('← Hlavné menu', 'iný režim', () => toMainMenu(), 'quality'));
}
/** menu režimu (výber lode a nastavenia) – po voľbe v hlavnom menu */
export function openSetup(mode: 'career' | 'free' | 'regatta' | 'champ') {
  hideMainMenu();
  champOn = mode === 'champ';
  champArm = false;
  G.mode = mode === 'champ' ? 'regatta' : mode;
  G.state = 'title';
  G.paused = false;
  view = 'setup';
  newArm = false;
  $('menu').style.display = '';
  say('', 0);
  renderMenu();
  lastBtn = '';
  refreshButtons();
}
/** späť do hlavného menu: rozbehnutá plavba sa ukončí */
function toMainMenu() {
  closeResults();
  if (playMode) endGame();
  playMode = null;
  G.paused = false;
  G.state = 'title';
  $('menu').style.display = 'none';
  audioVisibility(false);
  lastBtn = '';
  refreshButtons();
  showMainMenu(openSetup);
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
  if (G.mode === 'regatta' || !(B.anchored || B.moor?.tied) || Math.abs(B.u) > 0.8 || tour.on) return null;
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
  if (G.state === 'title' || G.mode === 'regatta') return;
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
  if (G.mode === 'regatta') return '';
  if (B.moor) return 'off';
  if (G.simT - moorT < 0.25 && G.simT >= moorT) return moorS;
  moorT = G.simT;
  moorS = !B.anchored && !B.capsized && Math.abs(B.u) < 1.5 && findBerth(B, fleet) ? 'on' : '';
  return moorS;
}
/** Priraziť: loď sa pomaly pritiahne bokom k mólu a priviaže. Odraziť: odviaže sa a odstrčí od mola. */
export function toggleMoor() {
  if (G.state === 'title' || G.mode === 'regatta') return;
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
  const key = [d.type, B.fuel <= 1, B.anchored, swap, mo, canStartTour(), tour.on, B.sailsUp, B.mainOn, B.headOn, B.headsail, G.state, reg.on, B.capsized, B.righting, jh, !!job.cur, radio.t > 0, reg.done, reg.over].join();
  if (key === lastBtn) return;
  lastBtn = key;
  layout(); // ovládače sa menia podľa režimu (plachty / motor)
  const play = G.state !== 'title';
  const show = (id: string, on: boolean) => { $(id).style.display = on ? '' : 'none'; };
  show('sail', play && hasSpi(d.type));
  show('right', play && B.capsized && !B.righting);
  $('sail').textContent = 'Kosatka ⇄ ' + (d.type === 'tp52' ? 'Genaker' : 'Spinaker');
  show('trim', play && d.sails);
  const race = G.mode === 'regatta';
  show('down', play && d.sails && !race);
  const multi = play && d.sails && d.type !== 'dinghy' && B.sailsUp;
  show('mainSail', multi);
  show('headSail', multi);
  $('mainSail').textContent = B.mainOn ? 'Hlavná ↓' : 'Hlavná ↑';
  $('headSail').textContent = (B.headsail === 'spi' ? spiName(d.type).replace(/^./, (c) => c.toUpperCase()) : 'Kosatka') + (B.headOn ? ' ↓' : ' ↑');
  show('motor', false);
  show('horn', play && (d.type === 'orava' || d.type === 'runabout'));
  show('fuel', play && d.type === 'runabout' && B.fuel <= 1);
  show('menuBtn', play);
  show('anchor', play && !B.moor && !race);
  show('skipRace', play && race && reg.on && reg.done && !reg.over);
  show('swap', swap);
  show('moor', !!mo);
  $('moor').textContent = mo === 'off' ? 'Odraziť' : 'Priraziť';
  $('moor').classList.toggle('hot', mo === 'on');
  show('tour', play && canStartTour() && G.mode === 'free');
  show('wind', G.mode === 'free');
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
/** zmena sklonu kamery: pohľad zhora ide od zenitu až po tesne nad hladinu */
const camTilt = (d: number) => { G.camPitch = clamp(G.camPitch + d, 0.02, G.camMode === 2 ? 1.55 : 1.2); };
/** priblíženie / oddialenie (k < 1 = bližšie) */
const camZoomBy = (k: number) => { if (G.camMode !== 1) G.camZoom[G.camMode] = clamp(G.camZoom[G.camMode] * k, G.camMode === 2 ? 0.2 : 0.35, G.camMode === 2 ? 2.5 : 3); };
export function cycleCam() {
  G.camMode = (G.camMode + 1) % 3;
  G.camYaw = 0;
  G.camPitch = [0.22, 0, 0.9][G.camMode];
  say(['Kamera: za loďou', 'Kamera: z paluby', 'Kamera: zhora'][G.camMode], 1.5);
}
export function toggleSails() {
  if (!B.def.sails) return;
  if (G.mode === 'regatta' && B.sailsUp) { say('Na pretekoch plachty ostávajú hore (jednu môžeš stiahnuť).', 2.5); return; }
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
  // koliesko myši nad mapou: zväčšenie
  ov.addEventListener('wheel', (e) => {
    if (!inMap(e.clientX, e.clientY, 0)) { e.preventDefault(); camZoomBy(e.deltaY > 0 ? 1.12 : 1 / 1.12); return; }
    e.preventDefault();
    if (UI.mapBig) zoomBigAt(e.clientX, e.clientY, e.deltaY > 0 ? 1.25 : 0.8);
    else zoomSmall(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  let camDrag = { x: 0, y: 0 };
  /** druhý prst na kamere = priblíženie (roztiahnutie / stiahnutie prstov) */
  let pinch: { id: number; x: number; y: number } | null = null;
  /** ťuknutie do veľkej mapy (prst sa nepohol) = cieľ plavby */
  let tap: { id: number; x: number; y: number; t: number } | null = null;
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
        tap = mapT.size === 1 ? { id: t.identifier, x, y, t: performance.now() } : null;
        continue;
      }
      if (UI.mapBig) { UI.mapBig = false; mapT.clear(); continue; }
      const s = sheetAt(x, y);
      if (s && UI.touchSh[s.k] == null) { UI.touchSh[s.k] = t.identifier; setSheet(s, y); continue; }
      if ((nearWheel(x, y) || (x < UI.W * 0.45 && y > UI.H * 0.3)) && UI.touchRud === null) { UI.touchRud = t.identifier; wheelGrab(x, y); continue; }
      if (UI.touchCam === null) { UI.touchCam = t.identifier; camDrag = { x, y }; }
      else if (!pinch) pinch = { id: t.identifier, x, y };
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
      for (const t of Array.from(e.changedTouches)) {
        if (!mapT.has(t.identifier)) continue;
        mapT.set(t.identifier, { x: t.clientX, y: t.clientY });
        if (tap && (tap.id !== t.identifier || Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10)) tap = null;
      }
      if (mapT.size > 1) tap = null;
      const p1 = pts(), m1 = mid(p1);
      panBig(m1[0] - m0[0], m1[1] - m0[1]);
      if (p1.length > 1 && d0 > 10) {
        const d1 = Math.hypot(p1[0].x - p1[1].x, p1[0].y - p1[1].y);
        if (d1 > 10) zoomBigAt(m1[0], m1[1], d0 / d1);
      }
    }
    const pd0 = pinch && UI.touchCam !== null ? Math.hypot(pinch.x - camDrag.x, pinch.y - camDrag.y) : 0;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === UI.touchRud) wheelDrag(t.clientX, t.clientY);
      for (const s of UI.sliders) if (UI.touchSh[s.k] === t.identifier) setSheet(s, t.clientY);
      if (pinch && t.identifier === pinch.id) { pinch.x = t.clientX; pinch.y = t.clientY; }
      if (t.identifier === UI.touchCam) {
        if (!pinch) {
          G.camYaw -= (t.clientX - camDrag.x) * 0.008;
          camTilt((t.clientY - camDrag.y) * 0.004);
        }
        camDrag = { x: t.clientX, y: t.clientY };
      }
    }
    if (pinch && pd0 > 20) {
      const pd1 = Math.hypot(pinch.x - camDrag.x, pinch.y - camDrag.y);
      if (pd1 > 20) camZoomBy(pd0 / pd1);
    }
  }, { passive: false });

  const tEnd = (e: TouchEvent) => {
    if (fsAuto && !fsTried && !isFS()) { fsTried = true; goFS(false); }
    keepAwake();
    for (const t of Array.from(e.changedTouches)) {
      if (tap && tap.id === t.identifier && e.type === 'touchend' && performance.now() - tap.t < 450 && UI.mapBig) mapTap(tap.x, tap.y);
      if (tap && tap.id === t.identifier) tap = null;
      mapT.delete(t.identifier);
      if (t.identifier === UI.touchRud) UI.touchRud = null; // koleso ostáva tam, kde ho prst nechal
      if (t.identifier === UI.touchCam) { UI.touchCam = null; pinch = null; }
      if (pinch && t.identifier === pinch.id) pinch = null;
      for (const k in UI.touchSh) if (UI.touchSh[k] === t.identifier) UI.touchSh[k] = null;
    }
  };
  document.addEventListener('touchend', tEnd);
  document.addEventListener('touchcancel', tEnd);

  let mdown: { s?: Slider; x?: number; y?: number; x0?: number; y0?: number; wheel?: boolean; map?: boolean } | null = null;
  ov.addEventListener('mousedown', (e) => {
    startTap();
    const mm = mmRect();
    if (e.clientX > mm.x && e.clientY < mm.y + mm.h && e.clientX < mm.x + mm.w && e.clientY > mm.y) {
      if (mapButton(e.clientX, e.clientY)) return;
      if (!UI.mapBig) { openBig(); return; }
      mdown = { map: true, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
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
      camTilt((e.clientY - mdown.y!) * 0.004);
      mdown.x = e.clientX;
      mdown.y = e.clientY;
    }
  });
  addEventListener('mouseup', (e) => {
    if (mdown?.wheel) UI.touchRud = null;
    if (mdown?.map && Math.hypot(e.clientX - mdown.x0!, e.clientY - mdown.y0!) < 6) mapTap(e.clientX, e.clientY);
    mdown = null;
  });

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (guideOpen()) { if (e.code === 'Escape') closeGuide(); return; }
    keys[e.code] = true;
    startTap();
    if (G.state === 'title') {
      if (e.code === 'Enter' || e.code === 'Digit1') chooseBoat('yacht');
      if (e.code === 'Digit2') chooseBoat('runabout');
      if (e.code === 'Digit3') chooseBoat('dinghy');
      if (e.code === 'Digit4') chooseBoat('cabin');
      if (e.code === 'Digit5') chooseBoat('tp52');
      if (e.code === 'Digit6') chooseBoat('orava');
      if (e.code === 'Escape' && document.getElementById('raceRes')?.style.display === '') { raceToSetup(); return; }
      if (e.code === 'Escape') { if (G.paused) { if (view === 'boats') { view = 'pause'; renderMenu(); } else resumeGame(); } else if ($('menu').style.display !== 'none') toMainMenu(); }
      return;
    }
    if (e.code === 'Escape') { if (UI.mapBig) UI.mapBig = false; else backToMenu(); return; }
    if (e.code === 'KeyK') toggleAnchor();
    if (e.code === 'KeyV') rightBoat();
    if (e.code === 'KeyP') swapBoat();
    if (e.code === 'KeyH') toggleMoor();
    if (e.code === 'KeyJ' && G.mode === 'free') startTour();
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
  btn('fuel', () => { fuelHelp(); refreshButtons(); });
  btn('cam', () => cycleCam());
  btn('wind', () => cycleWind());
  btn('menuBtn', () => backToMenu());
  btn('skipRace', () => skipRace());
  setRaceOver(() => setTimeout(() => { if (reg.on && reg.over && G.mode === 'regatta') showResults(); }, 2500));
}

/** klávesnica počas plavby: A/D (←/→) točia kolesom (drží polohu), X na stred, W/S hlavná, ↑/↓ predná plachta */
export function keyControls(dt: number): void {
  if (keys.KeyA || keys.ArrowLeft) B.rudTarget = Math.max(-1, B.rudTarget - dt * 0.9);
  if (keys.KeyD || keys.ArrowRight) B.rudTarget = Math.min(1, B.rudTarget + dt * 0.9);
  if (B.def.motor === 'main' || B.type === 'veslica') {
    if (keys.KeyW || keys.ArrowUp) B.lever = Math.min(1, B.lever + dt * 0.4);
    if (keys.KeyS || keys.ArrowDown) B.lever = Math.max(0, B.lever - dt * 0.4);
    // trim motora: E vyklopiť, Q sklopiť
    if (keys.KeyE) B.ptrim = Math.min(1, B.ptrim + dt * 0.35);
    if (keys.KeyQ) B.ptrim = Math.max(0, B.ptrim - dt * 0.35);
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
