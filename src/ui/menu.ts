import { $ } from './dom';
import { endWalk } from '../game/walk';
import { B, G, WINDS, WNAME, dropAnchor, fleet, setActive, type Boat } from '../game/state';
import { DEFS, MENU, type BoatType } from '../game/boats';
import { cancelRegatta, finishAll, fmtT, reg, regattaStart, standings, NAMES, rivalCount } from '../game/regatta';
import { COURSES, courseById, courseKm, raceSel, saveRaceSel } from '../game/courses';
import { SERIES, WIND_NAME, champ, champActive, champCourse, champIdx, champNew, champRecord, champSave, champTable, seriesName } from '../game/champ';
import { audioInit, audioVisibility } from './audio';
import { keepAwake } from '../platform/system';
import { APP_VERSION } from '../platform/update';
import { UI } from './layout';
import { say } from './messages';
import { cancelTour, canStartTour, startTour, tour } from '../game/tour';
import { CAR, KAPITAN, LIC_NAME, PRICE, canUse, cancelJob, jobTarget, careerEnter, careerNew, careerSave, careerStatus, hasSave, job, jobsHere, lastBoat, offers, owns, shop } from '../game/career';
import { HARBORS } from '../game/harbors';
import { eggRestore } from '../game/egg';
import { TIMES, WX, WXSET_NAME, setTime, setWx, type WxSet } from '../game/weather';
import { BENCH } from '../game/bench';
import { exitButton, hideMainMenu, qualityButton, showMainMenu } from './mainMenu';
import { openGuide } from './guide';
import { LAY_NAME, cycleLay, navOpt } from '../game/nav';
import { devTap } from './devKey';
import { boatButton } from './boatIcons';
import { DEV, devBoard, devPlaces, setDev, teleport } from '../game/dev';
import { HELP, armFS, btnDirty, refreshButtons } from './input';

/*
 * Menu a priebeh hry: výber režimu a lode, regata a šampionát (štart, výsledky, tabuľka), pauza,
 * vývojárske menu, kariérny panel úloh a lodenice. Ovládanie počas plavby je v input.ts.
 */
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
  armFS();
  btnDirty();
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
  armFS();
  btnDirty();
  refreshButtons();
}
/** výsledková obrazovka po dojazde poslednej lode */
export function showResults() {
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
  btnDirty();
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
export function raceToSetup() {
  closeResults();
  if (reg.on) cancelRegatta(true);
  restoreRaceBoat();
  playMode = null;
  openSetup(champOn ? 'champ' : 'regatta');
}
/** po dojazde hráča: súperov netreba čakať */
export function skipRace() {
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
  btnDirty();
  refreshButtons();
}
export function resumeGame() {
  if (!G.paused) return;
  G.paused = false;
  G.state = 'sail';
  audioVisibility(false);
  $('menu').style.display = 'none';
  say('', 0);
  btnDirty();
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
export function cycleWind() {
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
export function boats(m: HTMLElement) {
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
export function renderMenu() {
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
    // kariéra: prebiehajúca úloha je len v menu (na obrazovke počas plavby nie je)
    if (car && job.cur) m.appendChild(mbtn('Úloha: ' + job.cur.title, 'zadanie, cieľ a čas · Úlohy (U)', () => { resumeGame(); openJobs(); }));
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
  const lb = car && view === 'setup' && hasSave() ? lastBoat() : null;
  if (lb) { m.appendChild(mbtn('▶ Pokračovať', DEFS[lb].name + ' · tam, kde si skončil', () => chooseBoat(lb), 'resume')); brk(); }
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
  btnDirty();
  refreshButtons();
}
/** späť do hlavného menu: rozbehnutá plavba sa ukončí */
export function toMainMenu() {
  endWalk();
  closeResults();
  if (playMode) endGame();
  playMode = null;
  G.paused = false;
  G.state = 'title';
  $('menu').style.display = 'none';
  audioVisibility(false);
  btnDirty();
  refreshButtons();
  showMainMenu(openSetup);
}

/** kariéra: panel úloh a lodenice v prístave (hra medzitým stojí) */
export function openJobs() {
  if (G.state === 'title' || G.mode !== 'career') return;
  const h = jobsHere();
  if (h < 0 && !job.cur) return;
  let p = document.getElementById('jobPanel');
  if (!p) { p = document.createElement('div'); p.id = 'jobPanel'; document.body.appendChild(p); }
  const panel = p;
  panel.innerHTML = '';
  const close = () => { panel.style.display = 'none'; if (G.paused && G.state === 'sail') G.paused = false; btnDirty(); };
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
    // text úlohy je len tu (na obrazovke počas plavby nezavadzia)
    const j = job.cur, tg = jobTarget(), dd = tg ? Math.hypot(tg.x - B.x, tg.z - B.z) : 0;
    const tl = j.limit ? 'zostáva ' + fmtT(Math.max(0, j.limit - j.t)) + (j.t > j.limit ? ' (neskoro)' : '') : 'čas ' + fmtT(j.t);
    const where = tg ? (tg.buoy ? 'k bóji' : 'do: ' + tg.name) + ' ' + (dd > 1000 ? (dd / 1000).toFixed(1) + ' km' : Math.round(dd) + ' m') : '';
    item(j.title, [where, tl].filter(Boolean).join(' · '), '', null, () => {}, 'info');
    item('Zrušiť úlohu', 'reputácia −1', 'zrušiť', null, () => cancelJob(), 'cancel');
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
      for (const it of sh) item(it.name, it.info, it.price + ' €', it.ok, () => { it.buy(); btnDirty(); });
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

/** Esc: z výberu lode späť do pauzy, z pauzy do hry, z menu režimu do hlavného menu */
export function menuEsc(): void {
  if (G.paused) { if (view === 'boats') { view = 'pause'; renderMenu(); } else resumeGame(); } else if ($('menu').style.display !== 'none') toMainMenu();
}
