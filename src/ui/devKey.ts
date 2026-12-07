import { DEV, devLock, devUnlock } from '../game/dev';
import { say } from './messages';

/*
 * Skrytý vstup do vývojárskeho režimu: dvojité ťuknutie na číslo verzie (hlavné menu, pauza)
 * otvorí okienko s heslom. Keď je odomknutý, dvojité ťuknutie ho znova skryje.
 */
export function devTap(el: HTMLElement, after: () => void): void {
  let last = 0;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = performance.now();
    if (t - last > 450) { last = t; return; }
    last = 0;
    if (DEV.key) { devLock(); say('Vývojársky režim je skrytý.', 2.5); after(); return; }
    askPass(after);
  });
}

function askPass(after: () => void): void {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)';
  box.innerHTML = '<form style="background:#1d2a36;padding:16px 18px;border-radius:12px;display:flex;flex-direction:column;gap:10px;min-width:240px;font:500 14px system-ui,sans-serif;color:#fff">'
    + '<label>Heslo</label><input type="password" autocomplete="off" style="user-select:text;-webkit-user-select:text;font-size:16px;padding:8px;border-radius:8px;border:0">'
    + '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn">Zrušiť</button><button type="submit" class="btn">OK</button></div></form>';
  const inp = box.querySelector('input')!, form = box.querySelector('form')!;
  const close = () => box.remove();
  // klávesy nesmú ísť do ovládania hry
  for (const ev of ['keydown', 'keyup', 'keypress']) box.addEventListener(ev, (e) => e.stopPropagation());
  box.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === box) close(); });
  box.querySelector('button[type=button]')!.addEventListener('click', close);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    close();
    if (devUnlock(inp.value)) { say('Vývojársky režim odomknutý – nájdeš ho v pauze voľnej plavby.', 4); after(); }
    else say('Nesprávne heslo.', 2);
  });
  document.body.appendChild(box);
  inp.focus();
}
