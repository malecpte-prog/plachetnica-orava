import { G } from '../game/state';
import { canExit, exitApp } from '../platform/system';
import { APP_VERSION, checkUpdate, installUpdate } from '../platform/update';
import { say } from './messages';

/*
 * Hlavné menu: zobrazí sa hneď po spustení (svet sa ešte nenačítava) a po voľbe „Hlavné menu“ v pauze.
 * Voľba režimu → pri prvom spustení sa načíta priehrada, potom menu daného režimu (výber lode a nastavenia).
 */
export type Mode = 'career' | 'free' | 'regatta';

const QN: Record<string, string> = { sharp: 'Ostrosť', balanced: 'Vyvážená', smooth: 'Plynulosť' };
const QI: Record<string, string> = { sharp: 'plné rozlíšenie, môže sa sekať', balanced: 'ostré, šetrí odraz a dohľad', smooth: 'pri sekaní zníži rozlíšenie' };

/** tlačidlo kvality obrazu (hlavné menu aj pauza) */
export function qualityButton(): HTMLButtonElement {
  const qb = document.createElement('button');
  qb.className = 'btn mb quality';
  qb.innerHTML = '<b></b><span></span>';
  const show = () => { qb.querySelector('b')!.textContent = 'Kvalita: ' + QN[G.quality]; qb.querySelector('span')!.textContent = QI[G.quality]; };
  show();
  qb.addEventListener('click', (e) => {
    e.stopPropagation();
    G.quality = G.quality === 'balanced' ? 'sharp' : G.quality === 'sharp' ? 'smooth' : 'balanced';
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

let root: HTMLDivElement | null = null, onPick: ((m: Mode) => void) | null = null, busy = false;
function build(): HTMLDivElement {
  const d = document.createElement('div');
  d.id = 'mainMenu';
  d.innerHTML = '<div class="mmBox"><h1>Plachetnica: Orava</h1><p class="mmSub">Oravská priehrada · skutočný terén, budovy a stromy z leteckého skenovania</p><div class="mmModes"></div><div class="mmLoad"></div><div class="mmRow"></div><div class="ver"></div></div>';
  const modes = d.querySelector('.mmModes')!;
  const items: [Mode | 'champ', string, () => string][] = [
    ['career', 'Kariéra', careerLine],
    ['free', 'Voľná plavba', () => 'všetky lode, výhliadková plavba, vlastné počasie'],
    ['regatta', 'Regata', () => 'preteky so súpermi okolo bójí'],
    ['champ', 'Šampionát', () => 'pripravujeme – séria regát s bodovaním'],
  ];
  for (const [k, n, info] of items) {
    const b = document.createElement('button');
    b.className = 'btn mb mmMode' + (k === 'champ' ? ' off' : '');
    b.dataset.mode = k;
    b.innerHTML = '<b></b><span></span>';
    b.querySelector('b')!.textContent = n;
    b.querySelector('span')!.textContent = info();
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (k === 'champ') { say('Šampionát – pripravujeme\nSéria regát na rôznych tratiach s bodovaním a priebežným poradím; neskôr aj na ďalších jazerách.', 5, true); return; }
      if (busy || !onPick) return;
      onPick(k);
    });
    modes.appendChild(b);
  }
  const row = d.querySelector('.mmRow')!;
  row.appendChild(qualityButton());
  const ex = exitButton();
  if (ex) row.appendChild(ex);
  d.querySelector('.ver')!.textContent = 'verzia ' + APP_VERSION;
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
