import { $ } from './dom';

let msgT = 0;

/** správa na obrazovke; box = rámček s nadpisom (prvý riadok tučne) */
export function say(t: string, dur = 0, box = false): void {
  const el = $('msg');
  el.className = box ? 'box' : '';
  el.innerHTML = '';
  const p = t.split('\n');
  p.forEach((s, i) => {
    if (i === 0 && box) {
      const b = document.createElement('b');
      b.textContent = s;
      el.appendChild(b);
    } else el.appendChild(document.createTextNode(s));
    if (i < p.length - 1) el.appendChild(document.createTextNode('\n'));
  });
  msgT = dur;
}

export function msgUpdate(dt: number): void {
  if (msgT > 0) {
    msgT -= dt;
    if (msgT <= 0) say('');
  }
}

export function titleMsg(): void {
  say(
    'Plachetnica: Oravská priehrada\nSkutočný terén, budovy a stromy z leteckého skenovania. Lode stoja v prístave pri Vtáčom ostrove, MP Orava v Prístave č. 1.\n\nVyber režim a loď. Pri móle alebo na kotve môžeš prestúpiť na inú loď v blízkosti (tlačidlo „Prestúpiť“).',
    0,
    true,
  );
}
