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
    'Plachetnica: Oravská priehrada\nSkutočný tvar priehrady a okolité kopce, priehradný múr, Slanický ostrov s kostolom a sochou Bernoláka, kostol v Námestove.\n\nĽavý palec: koleso kormidla – otáčaj ho, drží polohu; dvojité ťuknutie = na stred.\nPravý okraj: šoty. HLAVNÁ a KOSATKA/SPINAKER, hore povoľ, dole pritiahni.\nIndikátory trimu dole ukážu, či plachty treba pritiahnuť alebo povoliť.\nSpinaker funguje len s vetrom zboku a zozadu.\n\nTlačidlá: „Plachty ↓/↑“ stiahne/vytiahne plachty, „Motor“ prepína vyp → ▲ pomaly → ▲▲ vpred → ▼ späť.\n\nKlávesnica: A/D koleso, X na stred, W/S hlavná, ↑/↓ predná plachta, medzera výmena, L plachty, E/Q motor, T trim, C kamera, M zvuk.\n\nŤukni kamkoľvek a vypláva sa',
    0,
    true,
  );
}
