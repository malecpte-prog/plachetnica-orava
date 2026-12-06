import { HARBORS, harborOf } from './harbors';
import { B, G, type Boat } from './state';
import { say } from '../ui/messages';
import { careerTourDone, hasLic } from './career';
import { beep, horn } from '../ui/audio';

/*
 * Výhliadková plavba s MP Orava (skrátená verzia skutočnej trasy):
 * Prístav č. 1 → nástup cestujúcich (15 s) → Slanický ostrov, priviazať → krátka zastávka (45 s) → späť do Prístavu č. 1.
 * Hodnotí sa čas, nárazy do mola/brehu a rýchlosť pri prirážaní.
 */
export type TourPhase = 'board' | 'out' | 'stop' | 'back';
export const BOARD_S = 15, STOP_S = 45;
const HOME = 2, ISLAND = 1;

export const tour = {
  on: false,
  phase: 'board' as TourPhase,
  t: 0, // čas vo fáze
  total: 0, // čas plavby (bez nástupu)
  bumps0: 0,
  docks: [] as number[], // rýchlosti pri „Priraziť“ [m/s]
};

/** cieľový prístav v aktuálnej fáze */
export function tourTarget(): number { return tour.phase === 'out' ? ISLAND : HOME; }
export function tourTargetPos(): { x: number; z: number; name: string } { const h = HARBORS[tourTarget()]; return { x: h.x, z: h.z, name: h.name }; }

/** dá sa začať? loď MP Orava priviazaná v Prístave č. 1 */
export function canStartTour(): boolean {
  return !tour.on && B.type === 'orava' && !!B.moor?.tied && harborOf(B.x, B.z) === HOME && (G.mode === 'free' || (G.mode === 'career' && hasLic('kapitan')));
}
export function startTour(): void {
  if (!canStartTour()) return;
  Object.assign(tour, { on: true, phase: 'board', t: 0, total: 0, bumps0: B.bumps, docks: [] });
  beep(700, 0.12, 0.08);
  say('Výhliadková plavba\nNastupujú cestujúci (' + BOARD_S + ' s). Potom „Odraziť“ (H) a plav k Slanickému ostrovu.\nPri móle spomaľ pod 1 uzol a stlač „Priraziť“ (H).', 7, true);
}
export function cancelTour(msg = true): void {
  if (!tour.on) return;
  tour.on = false;
  if (msg) say('Výhliadková plavba zrušená.', 2.5);
}
/** smie loď odraziť od mola? (počas nástupu / zastávky nie) */
export function tourHoldsBoat(): string | null {
  if (!tour.on) return null;
  if (tour.phase === 'board') return 'Ešte nastupujú cestujúci – počkaj ' + Math.ceil(BOARD_S - tour.t) + ' s.';
  if (tour.phase === 'stop') return 'Cestujúci sú na ostrove – vrátia sa o ' + Math.ceil(STOP_S - tour.t) + ' s.';
  return null;
}
export function tourDocking(v: number): void { if (tour.on) tour.docks.push(v); }

export function tourUpdate(dt: number): void {
  if (!tour.on) return;
  if (B.type !== 'orava') { cancelTour(false); return; }
  tour.t += dt;
  if (tour.phase !== 'board') tour.total += dt;
  if (tour.phase === 'board' && tour.t >= BOARD_S) {
    tour.phase = 'out';
    tour.t = 0;
    beep(520, 0.4, 0.1);
    say('Všetci na palube! „Odraziť“ (H) a smer Slanický ostrov (žltá značka na mape).', 5);
  } else if (tour.phase === 'stop' && tour.t >= STOP_S) {
    tour.phase = 'back';
    tour.t = 0;
    beep(520, 0.4, 0.1);
    say('Cestujúci sú späť na palube. Odraz a vráť sa do Prístavu č. 1.', 5);
  }
}

/** volá fyzika, keď sa loď priviaže */
export function tourTied(b: Boat): void {
  if (!tour.on || b !== B) return;
  const h = harborOf(b.x, b.z);
  if (tour.phase === 'out' && h === ISLAND) {
    tour.phase = 'stop';
    tour.t = 0;
    say('Slanický ostrov! Cestujúci vystupujú na krátku prehliadku (' + STOP_S + ' s).', 5);
  } else if (tour.phase === 'back' && h === HOME) {
    tour.on = false;
    horn();
    const bumps = B.bumps - tour.bumps0, vmax = Math.max(0, ...tour.docks);
    const stars = bumps === 0 && vmax < 0.35 ? 3 : bumps <= 1 && vmax < 0.6 ? 2 : 1;
    const m = Math.floor(tour.total / 60), s = Math.round(tour.total % 60);
    say(
      'Plavba ukončená ' + '★'.repeat(stars) + '☆'.repeat(3 - stars) + '\nČas ' + m + ':' + String(s).padStart(2, '0') +
        ' · nárazy: ' + bumps + ' · najrýchlejšie prirazenie ' + (vmax * 1.944).toFixed(1) + ' kn\n' +
        (stars === 3 ? 'Cestujúci ani nezbadali, že ste pristáli.' : stars === 2 ? 'Slušné pristátie, nabudúce ešte jemnejšie.' : 'Cestujúcim sa rozliala káva. Pristávaj pomalšie.') + careerTourDone(stars),
      10,
      true,
    );
    beep(880, 0.2, 0.1);
  }
}
