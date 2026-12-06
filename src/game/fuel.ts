import { beep } from '../ui/audio';
import { say } from '../ui/messages';
import { CAR, money } from './career';
import { B, G, type Boat } from './state';

/*
 * Motorový čln: palivo a trim motora.
 * Nádrž 40 l, spotreba podľa plynu (voľnobeh ~1,5 l/h, plný plyn ~35 l/h). Po priviazaní v prístave sa
 * natankuje (v kariére 1,8 €/l). Keď palivo dôjde, motor stojí – tlačidlo „⛽ Pomoc“ privolá 10 l (v kariére 60 €).
 * Trim motora: sklopený (0) pomáha vyjsť do kĺzania, pri kĺzaní je najlepší podľa rýchlosti; priveľa hore =
 * čln „delfínuje“ (skáče provou), pri malej rýchlosti vrtuľa nasáva vzduch.
 */
export const TANK = 40;
export const PRICE = 1.8;
const me = (b: Boat) => b === B;
let warned = 0;

/** spotreba [l/h] podľa plynu */
export const fuelRate = (thr: number) => 1.5 + 33.5 * Math.abs(thr) ** 1.6;

/** optimálny trim motora pri rýchlosti u [m/s] */
export const trimOpt = (u: number) => 0.2 + 0.55 * Math.min(1, Math.max(0, (u - 8) / 11));

/** odčíta palivo; vracia false, keď je nádrž prázdna */
export function burnFuel(b: Boat, dt: number): boolean {
  if (b.fuel <= 0) return false;
  b.fuel = Math.max(0, b.fuel - (fuelRate(b.thr) / 3600) * dt);
  if (me(b)) {
    if (b.fuel < TANK * 0.15 && warned < 1) { warned = 1; beep(520, 0.2, 0.08); say('Dochádza palivo (' + b.fuel.toFixed(0) + ' l)! Natankuješ po priviazaní v prístave.', 3.5); }
    if (b.fuel <= 0) { warned = 2; beep(300, 0.4, 0.1); say('Došlo palivo – motor stojí.\nTlačidlo „⛽ Pomoc“ privolá kanister s 10 l' + (G.mode === 'career' ? ' (60 €).' : '.'), 5); }
  }
  return b.fuel > 0;
}

/** po priviazaní v prístave: natankovať */
export function fuelTied(b: Boat): void {
  if (b.type !== 'runabout' || !me(b)) return;
  const l = Math.round(TANK - b.fuel);
  if (l < 1) return;
  if (G.mode === 'career') {
    const cost = Math.round(l * PRICE);
    if (CAR.money < cost) { say('Na natankovanie nemáš dosť peňazí (' + cost + ' €).', 3); return; }
    money(-cost, 'palivo ' + l + ' l');
  }
  b.fuel = TANK;
  warned = 0;
  say('Natankované: ' + l + ' l' + (G.mode === 'career' ? ' (' + Math.round(l * PRICE) + ' €)' : '') + '. Nádrž je plná.', 3);
}

/** prázdna nádrž: privolať pomoc (kanister 10 l) */
export function fuelHelp(): void {
  if (B.type !== 'runabout' || B.fuel > 1) return;
  if (G.mode === 'career') {
    if (CAR.money < 60) { say('Na privolanie pomoci nemáš dosť peňazí (60 €). Skús prestúpiť na inú loď.', 3); return; }
    money(-60, 'pomoc s palivom');
  }
  B.fuel += 10;
  warned = 0;
  beep(880, 0.12, 0.08);
  say('Priniesli ti kanister – 10 l paliva. Doplav do prístavu a natankuj.', 3.5);
}
