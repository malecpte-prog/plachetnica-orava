import { clamp, wrapA } from '../core/math';
import { depthAt, maskAt } from '../world/data';
import { thud } from '../ui/audio';
import { say } from '../ui/messages';
import { B, G, type Boat } from './state';
import { reg } from './regatta';
import { W, waveH } from './waves';

// Plachty: plocha [m²], min. uhol ráhna, rozsah šoty, optimálny uhol nábehu
export const SAIL = {
  main: { A: 15, bmin: 0.06, brng: 1.5, ao: 0.29 },
  jib: { A: 11, bmin: 0.12, brng: 1.2, ao: 0.31 },
  spi: { A: 36, bmin: 0.35, brng: 1.4, ao: 0.6 },
};
type SailDef = (typeof SAIL)['main'];

/** súčinitele vztlaku a odporu podľa uhla nábehu */
function clCd(a: number, spi: boolean): [number, number] {
  if (a > 1.75) return [0, spi ? 1.5 : 1.3];
  const cm = spi ? 1.25 : 1.5, ap = spi ? 0.6 : 0.35;
  let cl = a < ap ? cm * Math.sin(((a / ap) * Math.PI) / 2) : cm * Math.cos((Math.min(1, (a - ap) / (1.6 - ap)) * Math.PI) / 2);
  if (a < 0.04) cl *= a / 0.04;
  return [cl, (spi ? 0.1 : 0.05) + (spi ? 1.4 : 1.25) * Math.sin(a) ** 2];
}

function sailForce(def: SailDef, sheet: number, awa: number, aws: number, awd: number[], area: number, spi: boolean) {
  const bmax = def.bmin + sheet * def.brng, sg = awa >= 0 ? 1 : -1;
  const beta = -sg * Math.min(Math.abs(awa), bmax), a = Math.abs(awa) - Math.abs(beta);
  let [cl, cd] = clCd(a, spi);
  if (spi && Math.abs(awa) < 1.1) {
    const k = clamp((Math.abs(awa) - 0.85) / 0.25, 0, 1);
    cl *= k * 0.5;
    cd *= 0.3 + 0.7 * k;
  }
  const q = 0.5 * 1.2 * aws * aws * area, pa = [-awd[1], awd[0]], pb = [awd[1], -awd[0]], lp = sg > 0 ? pa : pb;
  return { f: q * (cl * lp[0] + cd * awd[0]), s: q * (cl * lp[1] + cd * awd[1]), beta, a, luff: a < 0.05 || (spi && Math.abs(awa) < 1.1) };
}

/** zdanlivý vietor v súradniciach lode: uhol, rýchlosť, jednotkový smer (vpred, bok) */
function appWind(b: Boat) {
  const th = (G.TW.dir * Math.PI) / 180, tw = [-Math.sin(th) * G.TW.spd, Math.cos(th) * G.TW.spd];
  const f = [Math.sin(b.hdg), -Math.cos(b.hdg)], s = [Math.cos(b.hdg), Math.sin(b.hdg)];
  const bv = [f[0] * b.u + s[0] * b.v, f[1] * b.u + s[1] * b.v], aw = [tw[0] - bv[0], tw[1] - bv[1]];
  const awf = aw[0] * f[0] + aw[1] * f[1], aws_ = aw[0] * s[0] + aw[1] * s[1];
  const AWS = Math.hypot(awf, aws_) || 0.01, AWA = Math.atan2(-aws_, -awf);
  b.AW = { a: AWA, s: AWS };
  return { AWA, AWS, awd: [awf / AWS, aws_ / AWS], f, s };
}

/** jeden krok fyziky lode, na ktorej je hráč */
export function physics(dt: number): void {
  if (B.anchored) anchorPhysics(B, dt);
  else if (B.def.type === 'runabout') motorboat(dt);
  else sailing(dt);
}

/** fyzikálne vlastnosti plachetníc: plachty, hmotnosť, odpor, vzpriamujúci moment */
interface Phys {
  main: SailDef; jib?: SailDef; spi?: SailDef;
  mass: number; lat: number; // hmotnosť a bočná zotrvačnosť [kg]
  drag: number; knee: number; kneeK: number; // odpor: drag·u², nad rýchlosťou trupu knee prudko rastie (kneeK)
  RM: number; ce: number; // vzpriamujúci moment [N·m na rad] a výška ťažiska plachiet [m]
  turn: number; windage: number; // ovládateľnosť kormidla, odpor nadstavby vo vetre [m²]
  dinghy?: boolean; // náklon vyrovnáva kormidelník vysedávaním, môže sa prevrátiť
}
export const PHYS: Record<string, Phys> = {
  yacht: { main: SAIL.main, jib: SAIL.jib, spi: SAIL.spi, mass: 1900, lat: 2600, drag: 28, knee: 2.9, kneeK: 950, RM: 17000, ce: 3.8, turn: 1, windage: 2.2 },
  cabin: {
    main: { A: 10, bmin: 0.06, brng: 1.5, ao: 0.29 }, jib: { A: 7, bmin: 0.12, brng: 1.2, ao: 0.31 },
    mass: 1000, lat: 1400, drag: 17, knee: 2.7, kneeK: 650, RM: 7600, ce: 2.9, turn: 1.15, windage: 1.4,
  },
  tp52: {
    main: { A: 95, bmin: 0.05, brng: 1.5, ao: 0.27 }, jib: { A: 70, bmin: 0.1, brng: 1.2, ao: 0.29 }, spi: { A: 200, bmin: 0.3, brng: 1.35, ao: 0.55 },
    mass: 7400, lat: 10000, drag: 85, knee: 4.8, kneeK: 1500, RM: 260000, ce: 8.5, turn: 0.62, windage: 6,
  },
  dinghy: { main: { A: 7.1, bmin: 0.05, brng: 1.5, ao: 0.28 }, mass: 140, lat: 190, drag: 6.5, knee: 2.3, kneeK: 110, RM: 1500, ce: 2.5, turn: 1.6, windage: 0.5, dinghy: true },
};
export const physOf = (b: Boat) => PHYS[b.type] ?? PHYS.yacht;
const NOFORCE = { f: 0, s: 0, beta: 0, a: 0, luff: false };
/** váha kormidelníka jednoplachetnice [N] */
const SAILOR = 80 * 9.81;

/** plachetnica */
function sailing(dt: number): void {
  const P = physOf(B);
  const { AWA, AWS, awd, f, s } = appWind(B);
  const mk = P.mass / 1900;

  // prevrátená jednoplachetnica: leží na boku, kým ju kormidelník nevzpriami
  if (B.capsized) { capsized(P, dt, f, s); return; }

  // automatický trim (alebo povolenie šôt pri prevrátení)
  if (G.autoTrim || B.knock > 0) {
    const opt = (d: SailDef) => clamp((Math.abs(AWA) - d.ao - d.bmin) / d.brng, 0, 1);
    const tm = opt(P.main);
    const dep = B.knock > 0 ? 1 : clamp((Math.abs(B.heel) - 0.42) * 2, 0, 0.6);
    B.main += (clamp(tm + dep, 0, 1) - B.main) * Math.min(1, dt * 2);
    const hd0 = B.headsail === 'spi' ? P.spi : P.jib;
    if (hd0) B.head += (opt(hd0) - B.head) * Math.min(1, dt * 2);
  }

  // plachty sa vyťahujú / sťahujú postupne
  B.sailUp = clamp(B.sailUp + (B.sailsUp ? 1 : -1) * dt / (P.dinghy ? 3 : 6), 0, 1);
  const up = B.sailUp;
  const kh = Math.cos(B.heel) ** 1.5, hs = (B.change > 0 ? 0 : B.hoist) * up;
  const m = sailForce(P.main, B.main, AWA, AWS, awd, P.main.A * up, false);
  const isSpi = B.headsail === 'spi' && !!P.spi, hd = isSpi ? P.spi : P.jib;
  const h = hd ? sailForce(hd, B.head, AWA, AWS, awd, hd.A * hs, isSpi) : NOFORCE;
  B.alphas = { m: m.a - P.main.ao, h: hd ? h.a - hd.ao : 0, mLuff: m.luff, hLuff: h.luff, hs: hd ? hs : 0 };
  B.flapAmt = (m.luff && up > 0.2 ? 1 : 0) + (h.luff && hs > 0.2 ? 1.2 : 0);

  // ráhno a kosatka sa otáčajú k rovnovážnemu uhlu; prehodenie ráhna = buchnutie
  const turn = (a: number, t: number) => a + clamp(wrapA(t - a), -2.2 * dt, 2.2 * dt);
  const ob = B.boomA;
  B.boomA = turn(B.boomA, m.beta);
  B.headA = turn(B.headA, h.beta);
  if (Math.sign(ob) !== Math.sign(B.boomA) && Math.abs(ob) > 0.5 && AWS > 4) {
    thud(0.4);
    B.hr += Math.sign(B.boomA) * (P.dinghy ? 0.9 : 0.6 / Math.sqrt(mk));
  }

  let Fx = (m.f + h.f) * kh, Fy = (m.s + h.s) * kh;
  const wq = 0.5 * 1.2 * AWS * AWS * P.windage; // odpor trupu a lanoví vo vetre
  Fx += wq * awd[0];
  Fy += wq * awd[1];
  const R = P.drag * B.u * Math.abs(B.u) + P.kneeK * Math.max(0, B.u - P.knee) ** 2 * Math.sign(B.u) + (Math.abs(B.heel) * 60 * B.u + W.A * B.u * 80) * mk;
  // motor: plyn plynulo k zvolenému stupňu; spätný chod ťahá slabšie
  if (B.def.motor === 'aux') {
    const thrT = [-0.6, 0, 0.45, 1][B.motor + 1];
    B.thr += clamp(thrT - B.thr, -dt * 0.8, dt * 0.8);
    Fx += B.thr * 360 * (B.thr < 0 ? 0.75 : 1);
  }
  B.u += ((Fx - R) / P.mass) * dt;
  const lk = P.lat / 2600;
  B.v += ((Fy - 1500 * lk * B.v * (Math.abs(B.u) + 0.5) - 500 * lk * B.v * Math.abs(B.v)) / P.lat) * dt;

  // kormidlo a návetrnosť pri náklone
  const wh = Math.sign(AWA) * 0.035 * Math.abs(B.heel) * Math.min(3, Math.abs(B.u));
  B.rud += clamp(B.rudTarget * 0.61 - B.rud, -1.6 * dt, 1.6 * dt);
  // prúd od vrtule obteká kormidlo – loď sa dá otáčať motorom aj z miesta
  const ue = B.u + Math.max(0, B.thr) * 1.6;
  B.r += ((0.5 * ue * Math.abs(ue) + 0.25 * ue) * B.rud * P.turn + wh - 1.1 * B.r * (Math.abs(B.u) + 0.45)) * dt * 1.6;
  B.hdg = wrapA(B.hdg + B.r * dt);

  if (P.dinghy) dinghyHeel(P, Fy, AWS, dt);
  else {
    // náklon: bočná sila vs. vzpriamujúci moment
    const eq = clamp((Fy * P.ce) / P.RM, -1.2, 1.2);
    if (Math.abs(eq) > 0.97 && B.knock <= 0) {
      B.knock = 5;
      say('Loď sa prevrátila na bok!\nPlachty sa povoľujú…', 3);
      thud(0.6);
    }
    const heq = B.knock > 0 ? Math.sign(B.heel || eq) * 1.15 : Math.asin(clamp(eq, -0.97, 0.97));
    B.hr += ((heq - B.heel) * 5 - B.hr * 3) * dt;
    B.heel += B.hr * dt;
    if (B.knock > 0) {
      B.knock -= dt;
      B.u *= 1 - dt * 0.6;
    }
  }

  move(B, f, s, dt);

  G.vmg = B.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - B.hdg));
  if (reg.on && reg.cd <= 0) {
    const mk2 = reg.marks[reg.idx], br = Math.atan2(mk2[0] - B.x, -(mk2[1] - B.z));
    G.vmg = (f[0] * B.u + s[0] * B.v) * Math.sin(br) + (f[1] * B.u + s[1] * B.v) * -Math.cos(br);
  }

  waves(B, f, s, dt);
}

/**
 * Jednoplachetnica: náklon = moment plachty proti váhe kormidelníka na návetrnej strane.
 * B.head je tu vysedávanie 0..1 (0 = sedí v strede, 1 = úplne vyklonený cez bok). Pri náklone
 * nad ~57° sa loď prevráti.
 */
function dinghyHeel(P: Phys, Fy: number, AWS: number, dt: number): void {
  // kormidelník sedí na návetrnej strane; pri obrate prelieza (~1,5 s)
  if (Math.abs(Fy) > 15) B.side += clamp(-Math.sign(Fy) - B.side, -dt * 1.3, dt * 1.3);
  if (G.autoTrim) {
    const need = (Math.abs(Fy) * P.ce) / SAILOR; // potrebné rameno [m]
    B.head += (clamp((need + 0.15) / 1.3, 0, 1) - B.head) * Math.min(1, dt * 1.5);
  }
  const arm = -0.15 + 1.3 * B.head;
  const torque = Fy * P.ce * Math.cos(B.heel) + B.side * SAILOR * arm * Math.cos(B.heel);
  const heq = clamp(torque / P.RM, -1.6, 1.6);
  B.hr += ((heq - B.heel) * 8 - B.hr * 4) * dt;
  B.heel += B.hr * dt;
  if (Math.abs(B.heel) > 1.0) {
    B.capsized = true;
    B.rightT = 0;
    B.main = 1;
    thud(0.7);
    say(Math.sign(B.heel) === Math.sign(B.side) ? 'Prevrátil si sa na návetrnú stranu – priveľa vysedávania!\nTlačidlo „Vzpriamiť“ (V) loď postaví.' : 'Prevrátil si sa! Priveľa vetra v plachte.\nNabudúce povoľ šotu alebo viac vysedávaj. „Vzpriamiť“ (V) loď postaví.', 5);
  }
  void AWS;
}

/** prevrátená jednoplachetnica: leží na boku, plachta na vode; vzpriamenie trvá pár sekúnd */
function capsized(P: Phys, dt: number, f: number[], s: number[]): void {
  void P;
  const side = Math.sign(B.heel) || 1;
  B.u *= Math.max(0, 1 - dt * 1.5);
  B.v *= Math.max(0, 1 - dt * 1.5);
  B.r *= Math.max(0, 1 - dt * 2);
  B.main = 1;
  B.alphas = { m: 0, h: 0, mLuff: true, hLuff: false, hs: 0 };
  B.flapAmt = 0;
  if (B.righting) {
    B.rightT += dt / 4;
    if (B.rightT >= 1) {
      B.capsized = false;
      B.righting = false;
      B.heel = side * 0.9;
      B.hr = -side * 1.2;
      B.side = -side;
      B.head = 0.3;
      say('Loď je opäť hore. Povoľ šotu a nabehni.', 2.5);
      return;
    }
  }
  // pri vzpriamovaní sa loď postupne dvíha
  const target = side * (1.5 - 0.6 * (B.righting ? B.rightT : 0));
  B.hr += ((target - B.heel) * 4 - B.hr * 3) * dt;
  B.heel += B.hr * dt;
  move(B, f, s, dt);
  waves(B, f, s, dt);
}

/** pohyb a náraz na breh (body na prove, korme a bokoch podľa typu lode) */
function move(b: Boat, f: number[], s: number[], dt: number): void {
  const d = b.def;
  let nx = b.x + (f[0] * b.u + s[0] * b.v) * dt, nz = b.z + (f[1] * b.u + s[1] * b.v) * dt;
  const pts = [[0, d.bow], [0, -d.stern], [d.beam, 0], [-d.beam, 0]].map(([a, c]) => [nx + f[0] * c + s[0] * a, nz + f[1] * c + s[1] * a]);
  // plytčina: kýl (stred lode) alebo prova by sa dotkli dna
  const dHere = Math.min(depthAt(b.x, b.z), depthAt(b.x + f[0] * d.bow * 0.6, b.z + f[1] * d.bow * 0.6));
  const dNew = Math.min(depthAt(nx, nz), depthAt(nx + f[0] * d.bow * 0.6, nz + f[1] * d.bow * 0.6));
  const shoal = dNew < d.draft && dNew <= dHere + 0.01;
  b.depth = depthAt(b.x, b.z);
  if (shoal && !pts.some((p) => maskAt(p[0], p[1]) < 0.45)) {
    if (b.aground <= 0 && Math.abs(b.u) > 0.4) {
      thud(Math.min(0.8, 0.2 + Math.abs(b.u) * 0.05));
      say('Uviazol si na plytčine! Hĺbka ' + dNew.toFixed(1) + ' m, ponor ' + d.draft.toFixed(1) + ' m.\nVycúvaj alebo otoč do hlbšej vody.', 3);
    }
    b.aground = 1;
    // dno brzdí; pohyb do hlbšej vody je voľný
    b.u *= Math.max(0, 1 - dt * 4);
    b.v *= Math.max(0, 1 - dt * 4);
    return;
  }
  if (pts.some((p) => maskAt(p[0], p[1]) < 0.45)) {
    if (b.aground <= 0 && Math.abs(b.u) > 0.6) {
      thud(Math.min(1, 0.3 + Math.abs(b.u) * 0.05));
      say('Narazil si na breh! Odraz sa kormidlom' + (d.motor ? ' alebo spätným chodom.' : '.'), 2.5);
    }
    b.aground = 1;
    b.u = -b.u * 0.25;
    b.v *= -0.3;
    let gx = 0, gz = 0;
    for (const [a, c] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) {
      const mm = maskAt(b.x + a, b.z + c);
      gx += a * mm;
      gz += c * mm;
    }
    const gl_ = Math.hypot(gx, gz) || 1;
    nx = b.x + (gx / gl_) * 0.3;
    nz = b.z + (gz / gl_) * 0.3;
  } else b.aground = Math.max(0, b.aground - dt);
  b.x = nx;
  b.z = nz;
}

/** hojdanie na vlnách: výška a sklon z hladiny pod provou, kormou a bokmi */
function waves(b: Boat, f: number[], s: number[], dt: number): void {
  const L = (b.def.bow + b.def.stern) * 0.42, Wd = b.def.beam;
  const hb = waveH(b.x + f[0] * L, b.z + f[1] * L), hs_ = waveH(b.x - f[0] * L, b.z - f[1] * L);
  const hp = waveH(b.x - s[0] * Wd, b.z - s[1] * Wd), hst = waveH(b.x + s[0] * Wd, b.z + s[1] * Wd);
  b.pitch += (Math.atan2(hb - hs_, 2 * L) - b.pitch) * Math.min(1, dt * 4);
  b.rollW += (Math.atan2(hp - hst, 2 * Wd) * 0.7 - b.rollW) * Math.min(1, dt * 4);
  b.bob += ((hb + hs_ + hp + hst) / 4 - b.bob) * Math.min(1, dt * 5);
}

/**
 * Motorový čln: ťah prívesného motora, odpor s „hrbom“ pred kĺzaním (pri malom plyne loď
 * neprekoná vlastnú vlnu), zatáčanie natočením motora, náklon do zákruty a zdvihnutie provy.
 */
function motorboat(dt: number): void {
  const { f, s } = appWind(B);
  const lv = B.lever;
  const thrT = lv < 0.1 ? -0.45 : lv < 0.28 ? 0 : (lv - 0.28) / 0.72;
  B.thr += clamp(thrT - B.thr, -dt * 1.5, dt * 1.2);
  const T = B.thr * 4300 * (B.thr < 0 ? 0.6 : 1);
  const u = B.u;
  const hump = 1700 * Math.exp(-(((u - 5.6) / 2.3) ** 2));
  const R = 13.5 * u * Math.abs(u) + 70 * u + hump * Math.sign(u) + W.A * u * 40;
  B.u += ((T - R) / 1150) * dt;
  // natočený motor: ťah do boku zatáča aj na mieste, za jazdy zatáča hlavne prúdenie okolo trupu
  B.rud += clamp(B.rudTarget * 0.5 - B.rud, -2.2 * dt, 2.2 * dt);
  const st = B.rud / 0.5;
  // pri rýchlosti obmedzené na ~0,6 g, aby čln nezatočil „na mieste“ ani v kĺzaní
  const rT = st * (Math.sign(u) * Math.min(0.55, 0.075 * Math.abs(u), 6 / Math.max(1, Math.abs(u))) + 0.35 * B.thr * Math.max(0, 1 - Math.abs(u) / 5));
  B.r += (rT - B.r) * Math.min(1, dt * 2.2);
  B.hdg = wrapA(B.hdg + B.r * dt);
  // šmyk kormy v zákrute, inak bočný pohyb rýchlo tlmí trup
  B.v += (-B.r * u * 0.06 - B.v) * Math.min(1, dt * (2 + Math.abs(u) * 0.2));
  // náklon do zákruty, nárazy vetra ho trochu kolíšu
  const heq = clamp(B.r * u * 0.04, -0.26, 0.26);
  B.hr += ((heq - B.heel) * 9 - B.hr * 5) * dt;
  B.heel += B.hr * dt;
  // prova sa dvíha pri prechode do kĺzania, pri plnom kĺzaní sa loď vynorí
  const trimT = 0.1 * Math.exp(-(((u - 6) / 2.6) ** 2)) + 0.03 * clamp(u / 12, 0, 1) + (B.thr < 0 ? -0.01 : 0);
  B.trim += (trimT - B.trim) * Math.min(1, dt * 1.6);
  B.lift += (0.14 * clamp((u - 6) / 6, 0, 1) - B.lift) * Math.min(1, dt * 1.5);
  move(B, f, s, dt);
  G.vmg = B.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - B.hdg));
  waves(B, f, s, dt);
  // pri kĺzaní loď vlny „preskakuje“ – menšie hojdanie
  const k = 1 - clamp((u - 5) / 10, 0, 0.6);
  B.pitch *= k + (1 - k) * 0.9;
  B.rollW *= k + (1 - k) * 0.9;
}

/**
 * Loď na kotve: otočí sa provou proti vetru a pomaly sa kýve po kruhu okolo kotvy.
 * Plachty dole, motor stojí. Rovnako sa správajú všetky lode, na ktorých hráč práve nie je.
 */
export function anchorPhysics(b: Boat, dt: number): void {
  const { f, s } = appWind(b);
  b.swayT += dt;
  b.depth = depthAt(b.x, b.z);
  const tgt = (G.TW.dir * Math.PI) / 180 + 0.28 * Math.sin(b.swayT * 0.11) + 0.1 * Math.sin(b.swayT * 0.37);
  b.r += (clamp(wrapA(tgt - b.hdg) * 0.25, -0.12, 0.12) - b.r) * Math.min(1, dt * 0.8);
  b.hdg = wrapA(b.hdg + b.r * dt);
  // loď leží po vetre od kotvy vo vzdialenosti lana
  const L = b.def.rode * 0.92, tx = b.ax - Math.sin(b.hdg) * L, tz = b.az + Math.cos(b.hdg) * L;
  const vx = clamp((tx - b.x) * 0.25, -1.5, 1.5), vz = clamp((tz - b.z) * 0.25, -1.5, 1.5);
  const k = Math.min(1, dt * 0.7);
  b.u += (vx * f[0] + vz * f[1] - b.u) * k;
  b.v += (vx * s[0] + vz * s[1] - b.v) * k;
  b.x += (f[0] * b.u + s[0] * b.v) * dt;
  b.z += (f[1] * b.u + s[1] * b.v) * dt;
  b.sailUp = clamp(b.sailUp - dt / 6, 0, 1);
  b.thr += clamp(0 - b.thr, -dt, dt);
  b.rud += clamp(b.rudTarget * 0.61 - b.rud, -1.6 * dt, 1.6 * dt);
  b.hr += ((0 - b.heel) * 5 - b.hr * 3) * dt;
  b.heel += b.hr * dt;
  b.trim += (0 - b.trim) * Math.min(1, dt);
  b.lift += (0 - b.lift) * Math.min(1, dt);
  b.knock = 0;
  b.aground = 0;
  b.capsized = b.righting = false;
  const al = b.alphas;
  al.hs = 0; al.mLuff = al.hLuff = false;
  b.flapAmt = 0;
  waves(b, f, s, dt);
}
