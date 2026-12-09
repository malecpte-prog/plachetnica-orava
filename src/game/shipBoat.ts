import { clamp } from '../core/math';
import { B, FOOT, G, fleet, setActive, type Boat } from './state';
import { carrackPush } from './carrack';
import { say } from '../ui/messages';
import { beep, chain } from '../ui/audio';

/*
 * Čln Santa Márie (veslica): leží na palube, dá sa spustiť na vodu. Historicky sa karaka v úzkom priestore
 * alebo proti vetru vliekla člnom (posádka veslovala a ťahala loď na lane) alebo sa „vyťahovala na kotve“:
 * čln odviezol malú kotvu dopredu, hodil ju a posádka loď navijakom pritiahla ku kotve. Obidve možnosti sú tu:
 *  - „Spustiť čln“ (na Santa Márii, pod ~2 kn): čln na vodu, hráč prejde do neho, lano od provy je uviazané;
 *  - v člne: „Lano“ (pri prove uviazať / kedykoľvek odviazať), „Kotva“ (pri prove naložiť, na mieste hodiť),
 *    „Na palubu“ (pri boku lode: posádka čln vytiahne, hráč je späť pri kormidle).
 */

/** poloha člna na palube (súradnice lode: x pravobok, y hore, z dozadu) */
/** kde leží čln na palube: na hlavnej palube vedľa hlavného sťažňa (pravobok), prova pri stožiari */
const DECK = { x: 1.6, y: 3.6, z: 2.7 };
/** dĺžka vlečného lana a najdlhšie kotevné lano [m] */
export const TOW_L = 22, CABLE_L = 180;
/** sila navijaka pri vyťahovaní na kotve [N] a najväčšia rýchlosť [m/s] */
const CAPSTAN = 9000, HAUL_V = 0.45;
/** v člne pri vlečení veslujú štyria (sila ×4) */
const TOW_CREW = 4;

export const SB = {
  tow: false,
  /** malá kotva: 'ship' na lodi, 'boat' v člne (lano z lode), 'set' leží na dne, loď sa k nej ťahá */
  kedge: 'ship' as 'ship' | 'boat' | 'set',
  kx: 0, kz: 0,
};

const ship = () => fleet.find((b) => b.type === 'santamaria' && !b.npc);
const boat = () => fleet.find((b) => b.type === 'veslica' && !b.npc);
const fwd = (b: Boat) => [Math.sin(b.hdg), -Math.cos(b.hdg)];
const side = (b: Boat) => [Math.cos(b.hdg), Math.sin(b.hdg)];
/** bod lode v súradniciach lode (x pravobok, z dozadu) → svet */
const at = (b: Boat, x: number, z: number) => { const f = fwd(b), s = side(b); return [b.x + s[0] * x - f[0] * z, b.z + s[1] * x - f[1] * z]; };
const bowPt = (s: Boat) => at(s, 0, -s.def.bow);
const sternPt = (v: Boat) => at(v, 0, v.def.stern);

/** čln opúšťa palubu inak (potápanie lode): späť na vodu */
export function unstow(v: Boat): void { v.carried = false; v.lift = 0; v.secret = false; v.crewK = 1; }
/** na začiatku hry leží čln na palube Santa Márie */
export function shipBoatInit(): void {
  const v = boat();
  if (v && v.hidden) stow(v);
}
/** čln späť na palubu (obnovenie Santa Márie) */
export function stowBoat(): void { const v = boat(); if (v && B !== v) stow(v); }
function stow(v: Boat): void {
  Object.assign(v, { carried: true, hidden: false, secret: true, anchored: false, moor: null, u: 0, v: 0, r: 0, lever: 0.5, thr: 0, crewK: 1 });
  SB.tow = false;
  if (SB.kedge === 'boat') SB.kedge = 'ship';
}

/** spravuje túto loď modul člna (voľne na vode s lanom / pri Santa Márii) – fyzika aj keď na nej hráč nie je */
export function shipBoatFree(b: Boat): boolean {
  if (b.hidden || b.carried || b.anchored || b.moor || b.sink > 0) return false;
  if (b.type === 'veslica') return SB.tow;
  return b.type === 'santamaria' && (SB.tow || SB.kedge === 'set' || !!boat() && !boat()!.carried);
}

// ---------- stav pre tlačidlá ----------
/** Santa María: dá sa spustiť čln? */
export const canLaunch = () => { const s = ship(), v = boat(); return !!s && !!v && B === s && v.carried && !FOOT.on && !s.moor && Math.abs(s.u) < 1.1 && G.mode !== 'regatta'; };
/** čln na vode pri Santa Márii (hráč je v ňom) */
const inBoat = () => { const v = boat(); return !!v && B === v && !v.carried && !FOOT.on && !!ship() && !ship()!.hidden; };
const nearBow = () => { const s = ship()!, v = boat()!, p = bowPt(s), q = sternPt(v); return Math.hypot(p[0] - q[0], p[1] - q[1]) < 14 || Math.hypot(p[0] - v.x, p[1] - v.z) < 14; };
const nearSide = () => { const s = ship()!, v = boat()!, f = fwd(s), dx = v.x - s.x, dz = v.z - s.z, a = dx * f[0] + dz * f[1]; return Math.abs(a) < 12 && Math.hypot(dx, dz) < 13; };
/** tlačidlo lana: 'on' uviazať, 'off' odviazať, '' skryté */
export function towBtn(): string { if (!inBoat()) return ''; return SB.tow ? 'off' : nearBow() ? 'on' : ''; }
/** tlačidlo kotvy: 'load' naložiť, 'drop' hodiť, '' skryté */
export function kedgeBtn(): string {
  if (!inBoat()) return '';
  if (SB.kedge === 'boat') return 'drop';
  if (SB.kedge === 'ship' && nearBow()) return 'load';
  return '';
}
export const canRecover = () => inBoat() && Math.abs(boat()!.u) < 1.2 && nearSide();

// ---------- akcie ----------
export function launchBoat(): void {
  const s = ship(), v = boat();
  if (!s || !v || !canLaunch()) return;
  const [x, z] = at(s, s.def.beam + 2.2, -3);
  Object.assign(v, { carried: false, hidden: false, secret: false, x, z, hdg: s.hdg, u: Math.max(0, s.u), v: 0, r: 0, lift: 0, lever: 0.5, thr: 0, rudTarget: 0, anchored: false, moor: null });
  SB.tow = true;
  v.crewK = TOW_CREW;
  setActive(v);
  chain();
  say('Posádka spustila čln a uviazala lano k prove.\nVesluj (páka VESLÁ hore) – keď sa lano napne, Santa María pôjde za tebou. V člne veslujú aj štyria námorníci.\n„Kotva“ pri prove naloží malú kotvu: odvez ju, kam treba, a hoď ju – posádka loď k nej pritiahne navijakom.', 9, true);
}
export function toggleTow(): void {
  const t = towBtn(), v = boat()!;
  if (!t) return;
  SB.tow = t === 'on';
  v.crewK = SB.tow ? TOW_CREW : 1;
  beep(SB.tow ? 600 : 420, 0.08, 0.07);
  say(SB.tow ? 'Lano je uviazané k prove.' : 'Lano je odviazané.', 2);
}
export function kedgeAct(): void {
  const k = kedgeBtn(), v = boat()!, s = ship()!;
  if (k === 'load') {
    SB.kedge = 'boat';
    beep(500, 0.1, 0.07);
    say('Malá kotva je v člne, lano vedie od provy lode (najviac ' + CABLE_L + ' m).\nOdves ju tam, kam má loď ísť, a hoď ju (tlačidlo „Hodiť kotvu“).', 6);
  } else if (k === 'drop') {
    if (v.depth < 0.6) { say('Tu je priplytko na kotvu.', 2); return; }
    SB.kedge = 'set';
    SB.kx = v.x; SB.kz = v.z;
    chain();
    if (s.anchored) { s.anchored = false; say('Kotva leží na dne. Posádka zdvihla hlavnú kotvu a navijakom ťahá loď ku kotve…', 5); }
    else say('Kotva leží na dne. Posádka navijakom ťahá loď ku kotve…', 4);
  }
}
export function recoverBoat(): void {
  const s = ship(), v = boat();
  if (!s || !v || !canRecover()) return;
  stow(v);
  setActive(s);
  chain();
  say('Posádka vytiahla čln na palubu. Si späť pri kormidle Santa Márie.', 4);
}

// ---------- každý krok ----------
export function shipBoatUpdate(dt: number): void {
  const s = ship(), v = boat();
  if (!s || !v) return;
  if (s.hidden || s.sink > 0) { SB.tow = false; SB.kedge = 'ship'; v.crewK = 1; if (!v.carried) return; }
  if (v.carried) {
    if (B === v) { stow(v); setActive(s); return; } // čln sa nedá vybrať priamo z paluby
    // leží na palube: kopíruje pohyb lode
    const [x, z] = at(s, DECK.x, DECK.z);
    Object.assign(v, { x, z, hdg: s.hdg, bob: s.bob, lift: DECK.y + s.lift - s.sink * s.sink * 14, pitch: s.pitch, heel: s.heel, rollW: s.rollW, trim: 0, secret: true });
    return;
  }
  if (B !== v) v.lever = 0.5;
  // námorníci veslujú naplno, keď ťahajú loď na napnutom lane; inak len pomáhajú
  if (SB.tow) { const p = bowPt(s), q = sternPt(v); v.crewK = Math.hypot(q[0] - p[0], q[1] - p[1]) > TOW_L - 1.5 ? TOW_CREW : 1.5; }
  else v.crewK = 1;
  // vlečné lano: pružina, keď je napnuté
  if (SB.tow) {
    const p = bowPt(s), q = sternPt(v), dx = q[0] - p[0], dz = q[1] - p[1], d = Math.hypot(dx, dz) || 1;
    if (d > TOW_L * 1.8) { SB.tow = false; v.crewK = 1; if (B === v) say('Lano sa vyšmyklo – loď je priďaleko.', 3); }
    else if (d > TOW_L) {
      const n = [dx / d, dz / d];
      // rýchlosť rozťahovania lana (čln proti prove lode)
      const vb = [fwd(v)[0] * v.u + side(v)[0] * v.v, fwd(v)[1] * v.u + side(v)[1] * v.v];
      const vs = [fwd(s)[0] * s.u + side(s)[0] * s.v, fwd(s)[1] * s.u + side(s)[1] * s.v];
      const sep = (vb[0] - vs[0]) * n[0] + (vb[1] - vs[1]) * n[1];
      const T = clamp(2500 * (d - TOW_L) + 900 * sep, 0, 4000);
      if (s.anchored) { s.anchored = false; if (B === v) say('Posádka zdvihla kotvu – loď ide na lane za člnom.', 3); }
      carrackPush(s, n[0] * T, n[1] * T, -s.def.bow, dt);
      // čln: sila späť pozdĺž lana
      const fv = fwd(v), sv = side(v), m = 320 + 80 * TOW_CREW;
      v.u -= ((n[0] * fv[0] + n[1] * fv[1]) * T / m) * dt;
      v.v -= ((n[0] * sv[0] + n[1] * sv[1]) * T / m) * dt;
    }
  }
  // kotevné lano z člna: čln ho nedotiahne ďalej ako CABLE_L
  if (SB.kedge === 'boat') {
    const p = bowPt(s), d = Math.hypot(v.x - p[0], v.z - p[1]);
    if (d > CABLE_L) {
      const k = CABLE_L / d;
      v.x = p[0] + (v.x - p[0]) * k; v.z = p[1] + (v.z - p[1]) * k;
      v.u *= 0.9;
      if (B === v && Math.floor(G.simT) % 5 === 0 && Math.abs(G.simT % 1) < dt) say('Kotevné lano je celé vytiahnuté – hoď kotvu tu.', 2);
    }
  }
  // navijak: loď sa ťahá ku kotve
  if (SB.kedge === 'set') {
    const p = bowPt(s), dx = SB.kx - p[0], dz = SB.kz - p[1], d = Math.hypot(dx, dz) || 1;
    if (d < 6) {
      SB.kedge = 'ship';
      chain();
      say('Loď je pri kotve – posádka ju vytiahla na palubu.\nPri prove ju môžeš znova naložiť do člna.', 4);
    } else {
      const n = [dx / d, dz / d], vs = [fwd(s)[0] * s.u + side(s)[0] * s.v, fwd(s)[1] * s.u + side(s)[1] * s.v];
      const sp = vs[0] * n[0] + vs[1] * n[1];
      const T = CAPSTAN * clamp((HAUL_V - sp) / HAUL_V, 0, 1.5);
      if (s.anchored) s.anchored = false;
      carrackPush(s, n[0] * T, n[1] * T, -s.def.bow, dt);
    }
  }
}

/** laná na kreslenie: vlečné a kotevné (body vo svete, y nad hladinou) */
export function shipBoatLines(): [number[], number[]][] {
  const s = ship(), v = boat(), out: [number[], number[]][] = [];
  if (!s || !v || s.hidden || v.carried) return out;
  const p = bowPt(s);
  if (SB.tow) { const q = sternPt(v); out.push([[p[0], 2.2, p[1]], [q[0], 0.5, q[1]]]); }
  if (SB.kedge === 'boat') out.push([[p[0], 2.2, p[1]], [v.x, 0.4, v.z]]);
  if (SB.kedge === 'set') out.push([[p[0], 2.2, p[1]], [SB.kx, -0.5, SB.kz]]);
  return out;
}
