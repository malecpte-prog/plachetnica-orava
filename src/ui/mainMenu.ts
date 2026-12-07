import { G } from '../game/state';
import { canExit, exitApp } from '../platform/system';
import { devTap } from './devKey';
import { APP_VERSION, checkUpdate, installUpdate } from '../platform/update';
import { say } from './messages';
import { openGuide } from './guide';
import { champ, seriesName } from '../game/champ';

/*
 * Hlavné menu: zobrazí sa hneď po spustení (svet sa ešte nenačítava) a po voľbe „Hlavné menu“ v pauze.
 * Voľba režimu → pri prvom spustení sa načíta priehrada, potom menu daného režimu (výber lode a nastavenia).
 */
export type Mode = 'career' | 'free' | 'regatta' | 'champ';

const QN: Record<string, string> = { sharp: 'Ostrosť', balanced: 'Vyvážená', smooth: 'Plynulosť', low: 'Slabé zariadenie' };
const QI: Record<string, string> = { sharp: 'plné rozlíšenie, môže sa sekať', balanced: 'ostré, šetrí odraz a dohľad', smooth: 'pri sekaní zníži rozlíšenie', low: 'nízke rozlíšenie, bez odrazov a žiary, redší les' };

/** tlačidlo kvality obrazu (hlavné menu aj pauza) */
export function qualityButton(): HTMLButtonElement {
  const qb = document.createElement('button');
  qb.className = 'btn mb quality';
  qb.innerHTML = '<b></b><span></span>';
  const show = () => { qb.querySelector('b')!.textContent = 'Kvalita: ' + QN[G.quality]; qb.querySelector('span')!.textContent = QI[G.quality]; };
  show();
  qb.addEventListener('click', (e) => {
    e.stopPropagation();
    G.quality = G.quality === 'balanced' ? 'sharp' : G.quality === 'sharp' ? 'smooth' : G.quality === 'smooth' ? 'low' : 'balanced';
    try { localStorage.setItem('orava.quality', G.quality); } catch { /* bez úložiska */ }
    show();
  });
  return qb;
}
export function exitButton(): HTMLButtonElement | null {
  if (!canExit()) return null;
  const ex = document.createElement('button');
  ex.className = 'btn mb exit';
  ex.innerHTML = '<b>Ukončiť hru</b>';
  ex.addEventListener('click', (e) => { e.stopPropagation(); exitApp(); });
  return ex;
}

function careerLine(): string {
  try {
    const s = localStorage.getItem('orava.career');
    if (!s) return 'začni s jednoplachetnicou a 200 €';
    const c = JSON.parse(s) as { money?: number; rep?: number; owned?: string[] };
    return 'pokračovať · ' + (c.money ?? 0) + ' € · reputácia ' + (c.rep ?? 0) + ' · lodí: ' + (c.owned?.length ?? 1);
  } catch { return 'peniaze, úlohy, vlastné lode'; }
}

function champLine(): string {
  const st = champ.st;
  if (st && !st.done) return 'pokračovať · ' + seriesName(st) + ' · regata ' + (st.results.length + 1) + '/' + st.races.length;
  return 'séria regát s bodmi · 3 alebo 5 tratí';
}

let root: HTMLDivElement | null = null, onPick: ((m: Mode) => void) | null = null, busy = false;
function build(): HTMLDivElement {
  const d = document.createElement('div');
  d.id = 'mainMenu';
  d.innerHTML = '<div class="mmBox"><h1>Plachetnica: Orava</h1><p class="mmSub">Oravská priehrada · skutočný terén, budovy a stromy z leteckého skenovania</p><div class="mmModes"></div><div class="mmLoad"></div><div class="mmRow"></div><div class="ver"></div></div>';
  const modes = d.querySelector('.mmModes')!;
  const items: [Mode, string, () => string][] = [
    ['career', 'Kariéra', careerLine],
    ['free', 'Voľná plavba', () => 'všetky lode, výhliadková plavba, vlastné počasie'],
    ['regatta', 'Regata', () => 'preteky so súpermi okolo bójí'],
    ['champ', 'Šampionát', champLine],
  ];
  for (const [k, n, info] of items) {
    const b = document.createElement('button');
    b.className = 'btn mb mmMode';
    b.dataset.mode = k;
    b.innerHTML = '<b></b><span></span>';
    b.querySelector('b')!.textContent = n;
    b.querySelector('span')!.textContent = info();
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (busy || !onPick) return;
      onPick(k);
    });
    modes.appendChild(b);
  }
  const row = d.querySelector('.mmRow')!;
  const gb = document.createElement('button');
  gb.className = 'btn mb quality';
  gb.innerHTML = '<b>📖 Návod</b><span>prístroje, plachtenie, preteky, kariéra</span>';
  gb.addEventListener('click', (e) => { e.stopPropagation(); openGuide(); });
  row.appendChild(gb);
  row.appendChild(qualityButton());
  const ex = exitButton();
  if (ex) row.appendChild(ex);
  const ver = d.querySelector('.ver') as HTMLElement;
  ver.textContent = 'verzia ' + APP_VERSION;
  devTap(ver, () => {});
  checkUpdate().then((u) => {
    if (!u) return;
    const up = document.createElement('button');
    up.className = 'btn mb update';
    up.innerHTML = '<b></b><span></span>';
    up.querySelector('b')!.textContent = '⬇ Aktualizovať na ' + u.ver;
    up.querySelector('span')!.textContent = 'nová verzia na GitHube (' + u.mb.toFixed(0) + ' MB)';
    let wait = false;
    up.addEventListener('click', (e) => {
      e.stopPropagation();
      if (wait) return;
      wait = true;
      installUpdate(u, (t) => say(t, 0, true)).finally(() => { wait = false; });
    });
    row.insertBefore(up, row.firstChild);
  });
  document.body.appendChild(d);
  return d;
}

/** zobrazí hlavné menu; pick sa zavolá po voľbe režimu */
export function showMainMenu(pick: (m: Mode) => void): void {
  root ??= build();
  onPick = pick;
  busy = false;
  root.classList.remove('loading');
  (root.querySelector('.mmLoad') as HTMLElement).textContent = '';
  const c = root.querySelector('[data-mode="career"] span');
  if (c) c.textContent = careerLine();
  const ch = root.querySelector('[data-mode="champ"] span');
  if (ch) ch.textContent = champLine();
  root.style.display = '';
  say('', 0);
}
export function hideMainMenu(): void { if (root) root.style.display = 'none'; }
/** prvé spustenie: čaká na voľbu režimu, potom ukazuje priebeh načítania */
export function pickFirstMode(): Promise<Mode> {
  return new Promise((res) => showMainMenu((m) => {
    busy = true;
    root!.classList.add('loading');
    (root!.querySelector('.mmLoad') as HTMLElement).textContent = 'Načítavam Oravskú priehradu…';
    res(m);
  }));
}
export function mainMenuLoading(t: string): void { if (root) (root.querySelector('.mmLoad') as HTMLElement).textContent = t; }
