import { B, G, dropAnchor, fleet, setActive, type Boat } from './state';
import { say } from '../ui/messages';
import { beep, horn, thud } from '../ui/audio';
import { clamp } from '../core/math';
import { owns } from './career';
import { stowBoat, unstow } from './shipBoat';
import { DEV } from './dev';

/*
 * Easter egg: v severovýchodnom cípe priehrady kotví karaka Santa María (nie je v menu ani na mape).
 * Kto k nej dopláva a prestúpi, môže ňou plachtiť – vo voľnej plavbe však po pár minútach plavby
 * začne naberať vodu a potopí sa; na hladine ostane veslica s posádkou (hráč pokračuje na nej).
 * V kariére sa Santa María nepotopí – pridá sa medzi vlastnené lode (career.ts).
 */
export const EGG = { x: 5780, z: -4350 };
/** koľko sekúnd plavby vydrží, kým sa začne potápať */
const LEAK_S = 150, SINK_S = 28;
let sailT = 0, sinkT = -1, found = false, warned = 0;

const sm = () => fleet.find((b) => b.type === 'santamaria');
const boat = () => fleet.find((b) => b.type === 'veslica');

export function eggUpdate(dt: number): void {
  const s = sm();
  if (!s || s.hidden) return;
  if (B === s && !found) {
    found = true;
    beep(660, 0.15, 0.08);
    say('Santa María!\nKaraka Krištofa Kolumba z roku 1492 – na Oravskej priehrade? Posádka ťa víta na palube.\nZdvihni kotvu (K). Každú z 5 plachiet vytiahneš tlačidlom s ikonkou a ráhno natočíš posúvníkom. Proti vetru najviac ~65° – postup je v Návode.' + (G.mode === 'career' ? '\nDovez ju na Slanický ostrov a zakotvi alebo priraz tam – potom bude tvoja.' : ''), 10, true);
  }
  if (G.mode !== 'free' || DEV.on) return;
  if (B === s && sinkT < 0 && !s.anchored && !s.moor && Math.abs(s.u) > 0.3) {
    sailT += dt;
    if (warned < 1 && sailT > LEAK_S * 0.45) { warned = 1; say('Z podpalubia hlásia: loď naberá vodu. Päťsto rokov je predsa len veľa…', 4); }
    if (warned < 2 && sailT > LEAK_S * 0.8) { warned = 2; beep(300, 0.3, 0.08); say('Voda stúpa! Pumpy nestíhajú.', 3); }
    if (sailT > LEAK_S) {
      sinkT = 0;
      horn(true);
      say('Santa María sa potápa!\nPosádka spúšťa veslicu…', 6, true);
    }
  }
  if (sinkT >= 0) {
    sinkT += dt;
    const k = clamp(sinkT / SINK_S, 0, 1);
    s.sink = k;
    s.sailsUp = false;
    s.u *= 1 - Math.min(1, dt * 0.6);
    s.v *= 1 - Math.min(1, dt * 0.6);
    if (sinkT > 4 && B === s) launchBoat(s);
    if (k >= 1) {
      s.hidden = true;
      thud(0.4);
    }
  }
}

/** veslica sa spustí na vodu vedľa karaky a hráč na ňu prejde */
function launchBoat(s: Boat): void {
  const v = boat();
  if (!v) return;
  const sx = Math.cos(s.hdg), sz = Math.sin(s.hdg); // pravobok
  v.x = s.x + sx * 12; v.z = s.z + sz * 12; v.hdg = s.hdg + 0.6;
  v.u = v.v = v.r = 0;
  unstow(v);
  v.hidden = false;
  v.anchored = false;
  v.lever = 0.5;
  setActive(v);
  beep(520, 0.2, 0.08);
  say('Ostala len veslica.\nPravý okraj: páka VESLÁ (hore vpred, stred stoj, dole späť), ľavý palec kormidlo.\nNajbližší prístav je ďaleko – dobrú plavbu!', 9, true);
}

/** ladenie: okamžite začne potápanie */
export function eggSink(): void { sailT = LEAK_S + 1; }

/** kariéra: potopená Santa María je späť na svojom mieste, veslica zmizne (ak na nej hráč nie je) */
export function eggRestore(): void {
  const s = sm(), v = boat();
  if (s && s.hidden && B !== s) {
    s.hidden = false; s.sink = 0;
    s.x = EGG.x; s.z = EGG.z; s.u = s.v = s.r = 0; s.moor = null;
    dropAnchor(s);
  }
  sinkT = -1; sailT = 0; warned = 0;
  // čln je opäť na palube (ak na ňom hráč nie je a v kariére nie je samostatnou loďou hráča mimo karaky)
  if (v && B !== v && !(G.mode === 'career' && owns('veslica'))) stowBoat();
}
