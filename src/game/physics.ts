import { clamp, wrapA } from '../core/math';
import { depthAt, maskAt } from '../world/data';
import { thud } from '../ui/audio';
import { say } from '../ui/messages';
import { B, G, fleet, idleLever, type Boat } from './state';
import { reg } from './regatta';
import { W, waveH } from './waves';
import { windAt, type WindPt } from './wind';
import { pierHit } from './harbors';
import { burnFuel, trimOpt } from './fuel';
import { AIR, bridgeHit, clearance, toBridge } from './bridge';
import { carrack, carrackFurl } from './carrack';

/** správy a zvuky len pre hráčovu loď */
const me = (b: Boat) => b === B;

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

export function sailForce(def: SailDef, sheet: number, awa: number, aws: number, awd: number[], area: number, spi: boolean) {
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
const wp: WindPt = { dir: 0, spd: 0, gust: 0, shelter: 1 };
export function appWind(b: Boat) {
  // hráčova loď berie vyhladený vietor z prístrojov, ostatné miestny vietor
  const w = b === B ? G.TW : windAt(b.x, b.z, wp);
  const th = (w.dir * Math.PI) / 180, tw = [-Math.sin(th) * w.spd, Math.cos(th) * w.spd];
  const f = [Math.sin(b.hdg), -Math.cos(b.hdg)], s = [Math.cos(b.hdg), Math.sin(b.hdg)];
  const bv = [f[0] * b.u + s[0] * b.v, f[1] * b.u + s[1] * b.v], aw = [tw[0] - bv[0], tw[1] - bv[1]];
  const awf = aw[0] * f[0] + aw[1] * f[1], aws_ = aw[0] * s[0] + aw[1] * s[1];
  const AWS = Math.hypot(awf, aws_) || 0.01, AWA = Math.atan2(-aws_, -awf);
  b.AW = { a: AWA, s: AWS };
  return { AWA, AWS, awd: [awf / AWS, aws_ / AWS], f, s };
}

/** jeden krok fyziky lode (hráčovej alebo súpera) */
/** otáčky motorov: voľnobeh a rozsah [ot/min] */
export const RPM: Record<string, [number, number]> = { orava: [650, 1450], runabout: [900, 5100], aux: [850, 2400] };
/** otáčky plynulo sledujú páku / stupeň; motor stojí na kotve a pri móle (MP Orava a čln), pomocný motor podľa stupňa */
function engine(b: Boat, dt: number): void {
  const d = b.def;
  let on = false, load = 0, k: [number, number] | null = null;
  if (b.type === 'orava') { on = !b.anchored && !b.moor?.tied; load = b.lever; k = RPM.orava; }
  else if (d.motor === 'main') { on = !b.anchored && !b.moor?.tied && b.fuel > 0; load = Math.abs(b.thr); k = RPM.runabout; }
  else if (d.motor === 'aux') { on = !b.anchored && !b.moor?.tied && (b.gear !== 0 || b.lever > 0.03); load = b.lever; k = RPM.aux; }
  const tgt = on && k ? k[0] + k[1] * load : 0;
  b.rpm += (tgt - b.rpm) * Math.min(1, dt * (tgt > b.rpm ? 1.6 : 2.5));
}

export function physics(b: Boat, dt: number): void {
  engine(b, dt);
  if (b.type === 'santamaria' && (b.moor || b.anchored || b.sink > 0)) carrackFurl(b, dt);
  if (b.moor) mooredPhysics(b, dt);
  else if (b.anchored) anchorPhysics(b, dt);
  else if (b.def.type === 'santamaria') carrack(b, dt);
  else if (b.def.type === 'runabout') motorboat(b, dt);
  else if (b.def.type === 'orava') ship(b, dt);
  else if (b.def.type === 'veslica') rowing(b, dt);
  else sailing(b, dt);
}

/** loď, na ktorej hráč nie je: na kotve alebo priviazaná pri móle */
export function idlePhysics(b: Boat, dt: number): void {
  if (b.type === 'santamaria') carrackFurl(b, dt);
  if (b.moor) mooredPhysics(b, dt);
  else anchorPhysics(b, dt);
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
  yacht: { main: SAIL.main, jib: SAIL.jib, spi: SAIL.spi, mass: 1900, lat: 2600, drag: 28, knee: 2.9, kneeK: 950, RM: 17000, ce: 3.8, turn: 0.8, windage: 2.2 },
  cabin: {
    main: { A: 10, bmin: 0.06, brng: 1.5, ao: 0.29 }, jib: { A: 7, bmin: 0.12, brng: 1.2, ao: 0.31 },
    mass: 1000, lat: 1400, drag: 17, knee: 2.7, kneeK: 650, RM: 7600, ce: 2.9, turn: 1.15, windage: 1.4,
  },
  tp52: {
    main: { A: 95, bmin: 0.05, brng: 1.5, ao: 0.27 }, jib: { A: 70, bmin: 0.1, brng: 1.2, ao: 0.29 }, spi: { A: 200, bmin: 0.3, brng: 1.35, ao: 0.55 },
    mass: 7400, lat: 10000, drag: 85, knee: 4.8, kneeK: 1500, RM: 260000, ce: 8.5, turn: 0.62, windage: 6,
  },
  // karaka: ráhnové plachty neostria viac ako ~65° k vetru (veľké bmin), ťažká, pomaly zatáča
  santamaria: {
    main: { A: 150, bmin: 0.8, brng: 0.85, ao: 0.4 }, jib: { A: 70, bmin: 0.8, brng: 0.85, ao: 0.4 },
    mass: 100000, lat: 140000, drag: 300, knee: 4.2, kneeK: 60000, RM: 2500000, ce: 11, turn: 0.12, windage: 25,
  },
  dinghy: { main: { A: 7.1, bmin: 0.05, brng: 1.5, ao: 0.28 }, mass: 140, lat: 190, drag: 6.5, knee: 2.3, kneeK: 110, RM: 1500, ce: 2.5, turn: 1.6, windage: 0.5, dinghy: true },
};
export const physOf = (b: Boat) => PHYS[b.type] ?? PHYS.yacht;
const NOFORCE = { f: 0, s: 0, beta: 0, a: 0, luff: false };
/** váha kormidelníka jednoplachetnice [N] */
const SAILOR = 80 * 9.81;

/**
 * Automatický trim pri halze: keď sa loď otáča zádí cez vietor (do 2 s by vietor prešiel na druhý bok)
 * alebo vietor už fúka z tej istej strany ako ráhno, posádka pritiahne hlavnú k stredu – ráhno sa prehodí
 * len o malý uhol a nepreletí cez loď; po halze sa šota zase povolí (plynulo, rýchlosťou trimu).
 */
function gybeTrim(b: Boat, AWA: number, tm: number): number {
  const byLee = Math.sign(b.boomA) === Math.sign(AWA) && Math.abs(b.boomA) > 0.08 && Math.abs(AWA) > 1.6;
  const soon = Math.abs(AWA) > 2.3 && Math.abs(AWA - b.r * 2) > Math.PI;
  return byLee || soon ? Math.min(tm, 0.08) : tm;
}

/** plachetnica */
function sailing(b: Boat, dt: number): void {
  const P = physOf(b);
  const { AWA, AWS, awd, f, s } = appWind(b);
  const mk = P.mass / 1900;

  // prevrátená jednoplachetnica: leží na boku, kým ju kormidelník nevzpriami
  if (b.capsized) { capsized(b, P, dt, f, s); return; }

  // automatický trim (alebo povolenie šôt pri prevrátení)
  const opt = (d: SailDef) => clamp((Math.abs(AWA) - d.ao - d.bmin) / d.brng, 0, 1);
  const hd0 = b.headsail === 'spi' ? P.spi : P.jib;
  if ((me(b) && G.autoTrim) || b.knock > 0) {
    const tm = opt(P.main);
    const dep = b.knock > 0 ? 1 : clamp((Math.abs(b.heel) - 0.42) * 2, 0, 0.6);
    const tgM = clamp(gybeTrim(b, AWA, tm) + dep, 0, 1);
    b.main += (tgM - b.main) * Math.min(1, dt * (tgM < b.main ? 3.5 : 2)); // pritiahnuť rýchlo, povoliť plynulo
    if (hd0) b.head += (opt(hd0) - b.head) * Math.min(1, dt * 2);
  } else if (me(b) && hd0 && !P.dinghy) {
    // ručný trim viacplachtovej lode: hráč ovláda jednu (vedúcu) plachtu, druhú dolaďuje posádka podľa nej
    if (b.mainOn) {
      const off = b.main - opt(P.main); // ako veľmi hráč povolil/pritiahol oproti ideálu – posádka to kopíruje
      b.head += (clamp(opt(hd0) + off * 0.6, 0, 1) - b.head) * Math.min(1, dt * 2);
    } else b.main += (opt(P.main) - b.main) * Math.min(1, dt * 2);
  }

  // plachty sa vyťahujú / sťahujú postupne, každá zvlášť
  const rate = dt / (P.dinghy ? 3 : 6);
  b.mainUp = clamp(b.mainUp + (b.sailsUp && b.mainOn ? rate : -rate), 0, 1);
  b.headUp = clamp(b.headUp + (b.sailsUp && b.headOn && hd0 ? rate : -rate), 0, 1);
  b.sailUp = Math.max(b.mainUp, b.headUp);
  const up = b.mainUp;
  const kh = Math.cos(b.heel) ** 1.5, hs = (b.change > 0 ? 0 : b.hoist) * b.headUp;
  const m = sailForce(P.main, b.main, AWA, AWS, awd, P.main.A * up, false);
  const isSpi = b.headsail === 'spi' && !!P.spi, hd = isSpi ? P.spi : P.jib;
  const h = hd ? sailForce(hd, b.head, AWA, AWS, awd, hd.A * hs, isSpi) : NOFORCE;
  b.alphas = { m: m.a - P.main.ao, h: hd ? h.a - hd.ao : 0, mLuff: m.luff, hLuff: h.luff, hs: hd ? hs : 0 };
  b.flapAmt = (m.luff && up > 0.2 ? 1 : 0) + (h.luff && hs > 0.2 ? 1.2 : 0);

  // ráhno a kosatka sa otáčajú k rovnovážnemu uhlu; prehodenie ráhna = buchnutie
  const turn = (a: number, t: number) => a + clamp(wrapA(t - a), -2.2 * dt, 2.2 * dt);
  const ob = b.boomA;
  // stiahnutá hlavná plachta (napr. plavba na motor): posádka pritiahne ráhno do osi lode
  b.boomA = wrapA(turn(b.boomA, b.mainUp < 0.05 ? 0 : m.beta));
  b.headA = wrapA(turn(b.headA, h.beta));
  if (Math.sign(ob) !== Math.sign(b.boomA) && Math.abs(ob) > 0.5 && AWS > 4) {
    me(b) && thud(0.4);
    b.hr += Math.sign(b.boomA) * (P.dinghy ? 0.9 : 0.6 / Math.sqrt(mk));
  }

  let Fx = (m.f + h.f) * kh * b.sailK, Fy = (m.s + h.s) * kh * b.sailK;
  const wq = 0.5 * 1.2 * AWS * AWS * P.windage; // odpor trupu a lanoví vo vetre
  Fx += wq * awd[0];
  Fy += wq * awd[1];
  const R = P.drag * b.u * Math.abs(b.u) + P.kneeK * Math.max(0, b.u - P.knee) ** 2 * Math.sign(b.u) + (Math.abs(b.heel) * 60 * b.u + W.A * b.u * 80) * mk;
  // pomocný motor: ako MP Orava – páka výkonu (otáčky) a prevodovka; ťah podľa otáčok nad voľnobehom
  if (b.def.motor === 'aux') {
    const thrT = b.gear * clamp((b.rpm - RPM.aux[0]) / RPM.aux[1], 0, 1);
    b.thr += clamp(thrT - b.thr, -dt * 0.8, dt * 0.8);
    Fx += b.thr * 360 * Math.min(1, P.mass / 1900) * b.motorK * (b.thr < 0 ? 0.75 : 1); // ľahšia loď = slabší motor
  }
  b.u += ((Fx - R) / P.mass) * dt;
  const lk = P.lat / 2600;
  b.v += ((Fy - 1500 * lk * b.v * (Math.abs(b.u) + 0.5) - 500 * lk * b.v * Math.abs(b.v)) / P.lat) * dt;

  // kormidlo a návetrnosť pri náklone
  const wh = Math.sign(AWA) * 0.035 * Math.abs(b.heel) * Math.min(3, Math.abs(b.u));
  b.rud += clamp(b.rudTarget * 0.61 - b.rud, -1.6 * dt, 1.6 * dt);
  // prúd od vrtule obteká kormidlo – loď sa dá otáčať motorom aj z miesta
  // (prúd od vrtuly pomáha hlavne pri malej rýchlosti; v plavbe už kormidlo obteká voda od pohybu lode)
  const ue = b.u + Math.max(0, b.thr) * 0.9 * clamp(1 - Math.abs(b.u) / 2.5, 0, 1);
  b.r += ((0.5 * ue * Math.abs(ue) + 0.25 * ue) * b.rud * P.turn + wh - 1.1 * b.r * (Math.abs(b.u) + 0.45)) * dt * 1.6;
  b.hdg = wrapA(b.hdg + b.r * dt);

  if (P.dinghy) dinghyHeel(b, P, Fy, AWS, dt);
  else {
    // náklon: bočná sila vs. vzpriamujúci moment
    const eq = clamp((Fy * P.ce) / P.RM, -1.2, 1.2);
    if (Math.abs(eq) > 0.97 && b.knock <= 0) {
      b.knock = 5;
      me(b) && say('Loď sa prevrátila na bok!\nPlachty sa povoľujú…', 3);
      me(b) && thud(0.6);
    }
    const heq = b.knock > 0 ? Math.sign(b.heel || eq) * 1.15 : Math.asin(clamp(eq, -0.97, 0.97));
    b.hr += ((heq - b.heel) * 5 - b.hr * 3) * dt;
    b.heel += b.hr * dt;
    if (b.knock > 0) {
      b.knock -= dt;
      b.u *= 1 - dt * 0.6;
    }
  }

  move(b, f, s, dt);

  if (me(b)) G.vmg = b.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - b.hdg));
  if (me(b) && reg.on && reg.cd <= 0) {
    const mk2 = reg.marks[reg.idx], br = Math.atan2(mk2[0] - b.x, -(mk2[1] - b.z));
    G.vmg = (f[0] * b.u + s[0] * b.v) * Math.sin(br) + (f[1] * b.u + s[1] * b.v) * -Math.cos(br);
  }

  waves(b, f, s, dt);
}

/**
 * Jednoplachetnica: náklon = moment plachty proti váhe kormidelníka na návetrnej strane.
 * B.head je tu vysedávanie 0..1 (0 = sedí v strede, 1 = úplne vyklonený cez bok). Pri náklone
 * nad ~57° sa loď prevráti.
 */
function dinghyHeel(b: Boat, P: Phys, Fy: number, AWS: number, dt: number): void {
  // kormidelník sedí na návetrnej strane; pri obrate prelieza (~1,5 s)
  if (Math.abs(Fy) > 15) b.side += clamp(-Math.sign(Fy) - b.side, -dt * 1.3, dt * 1.3);
  if (G.autoTrim || !me(b)) {
    const need = (Math.abs(Fy) * P.ce) / SAILOR; // potrebné rameno [m]
    b.head += (clamp((need + 0.15) / 1.3, 0, 1) - b.head) * Math.min(1, dt * 1.5);
  }
  const arm = -0.15 + 1.3 * b.head;
  const torque = Fy * P.ce * Math.cos(b.heel) + b.side * SAILOR * arm * Math.cos(b.heel);
  const heq = clamp(torque / P.RM, -1.6, 1.6);
  b.hr += ((heq - b.heel) * 8 - b.hr * 4) * dt;
  b.heel += b.hr * dt;
  if (Math.abs(b.heel) > 1.0) {
    b.capsized = true;
    b.rightT = 0;
    b.main = 1;
    me(b) && thud(0.7);
    me(b) && say(Math.sign(b.heel) === Math.sign(b.side) ? 'Prevrátil si sa na návetrnú stranu – priveľa vysedávania!\nTlačidlo „Vzpriamiť“ (V) loď postaví.' : 'Prevrátil si sa! Priveľa vetra v plachte.\nNabudúce povoľ šotu alebo viac vysedávaj. „Vzpriamiť“ (V) loď postaví.', 5);
  }
  void AWS;
}

/** prevrátená jednoplachetnica: leží na boku, plachta na vode; vzpriamenie trvá pár sekúnd */
function capsized(b: Boat, P: Phys, dt: number, f: number[], s: number[]): void {
  void P;
  const side = Math.sign(b.heel) || 1;
  b.u *= Math.max(0, 1 - dt * 1.5);
  b.v *= Math.max(0, 1 - dt * 1.5);
  b.r *= Math.max(0, 1 - dt * 2);
  b.main = 1;
  b.alphas = { m: 0, h: 0, mLuff: true, hLuff: false, hs: 0 };
  b.flapAmt = 0;
  if (!me(b)) b.righting = true; // súper sa postaví sám
  if (b.righting) {
    b.rightT += dt / 4;
    if (b.rightT >= 1) {
      b.capsized = false;
      b.righting = false;
      b.heel = side * 0.9;
      b.hr = -side * 1.2;
      b.side = -side;
      b.head = 0.3;
      me(b) && say('Loď je opäť hore. Povoľ šotu a nabehni.', 2.5);
      return;
    }
  }
  // pri vzpriamovaní sa loď postupne dvíha
  const target = side * (1.5 - 0.6 * (b.righting ? b.rightT : 0));
  b.hr += ((target - b.heel) * 4 - b.hr * 3) * dt;
  b.heel += b.hr * dt;
  move(b, f, s, dt);
  waves(b, f, s, dt);
}

/**
 * Zrážka hráčovej lode so stojacimi loďami flotily (na kotve, pri móle): trup = dva kruhy pozdĺž lode.
 * Stojaca loď sa trochu pohne (kotva/laná ju vrátia), hráčova sa odrazí; náraz sa počíta ako pri móle.
 */
let bumpT = 0;
export function fleetCollide(dt: number): void {
  bumpT -= dt;
  const loa = (b: Boat) => b.def.bow + b.def.stern;
  const pts = (b: Boat) => {
    const q = loa(b) / 4, f = [Math.sin(b.hdg), -Math.cos(b.hdg)];
    return [[b.x + f[0] * q, b.z + f[1] * q], [b.x - f[0] * q, b.z - f[1] * q]];
  };
  const rad = (b: Boat) => Math.max(b.def.beam, loa(b) / 4) + 0.15;
  for (const o of fleet) {
    if (o === B || o.hidden || o.towed || o.carried) continue;
    if (Math.abs(o.x - B.x) + Math.abs(o.z - B.z) > loa(o) + loa(B) + 4) continue;
    const ra = rad(B), ro = rad(o);
    let hit = false, nx = 0, nz = 0;
    for (const p of pts(B))
      for (const q of pts(o)) {
        const dx = p[0] - q[0], dz = p[1] - q[1], d = Math.hypot(dx, dz);
        if (d < ra + ro && d > 1e-3) {
          const pen = ra + ro - d, wB = loa(o) / (loa(o) + loa(B)); // menšia loď ustúpi viac
          B.x += (dx / d) * pen * wB; B.z += (dz / d) * pen * wB;
          o.x -= (dx / d) * pen * (1 - wB); o.z -= (dz / d) * pen * (1 - wB);
          nx += dx / d; nz += dz / d;
          hit = true;
        }
      }
    if (!hit) continue;
    // rýchlosť proti druhej lodi sa odrazí
    const f = [Math.sin(B.hdg), -Math.cos(B.hdg)], s = [Math.cos(B.hdg), Math.sin(B.hdg)];
    const nl = Math.hypot(nx, nz) || 1, n = [nx / nl, nz / nl];
    const vx = f[0] * B.u + s[0] * B.v, vz = f[1] * B.u + s[1] * B.v, vn = vx * n[0] + vz * n[1];
    if (vn < 0) {
      const rx = vx - 1.3 * vn * n[0], rz = vz - 1.3 * vn * n[1];
      B.u = (rx * f[0] + rz * f[1]) * 0.6;
      B.v = (rx * s[0] + rz * s[1]) * 0.6;
      if (-vn > 0.3 && bumpT <= 0) {
        bumpT = 1.5;
        B.bumps++;
        thud(Math.min(1, 0.3 + -vn * 0.25));
        say('Náraz do lode ' + o.def.name + '!', 2);
      }
    }
  }
}

/** pohyb a náraz na breh (body na prove, korme a bokoch podľa typu lode) */
export function move(b: Boat, f: number[], s: number[], dt: number): void {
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
      me(b) && thud(Math.min(0.8, 0.2 + Math.abs(b.u) * 0.05));
      me(b) && say('Uviazol si na plytčine! Hĺbka ' + dNew.toFixed(1) + ' m, ponor ' + d.draft.toFixed(1) + ' m.\nVycúvaj alebo otoč do hlbšej vody.', 3);
    }
    b.aground = 1;
    // dno brzdí; pohyb do hlbšej vody je voľný
    b.u *= Math.max(0, 1 - dt * 4);
    b.v *= Math.max(0, 1 - dt * 4);
    return;
  }
  // most v Námestove: piliere, a pre vysoké lode (stožiar) aj mostovka
  let bh: { dir: number[]; mast: boolean } | null = null;
  for (const p of pts) if ((bh = bridgeHit(b, p[0], p[1]))) break;
  if (bh) {
    if (b.aground <= 0 && Math.abs(b.u) > 0.3) {
      me(b) && thud(Math.min(1, 0.25 + Math.abs(b.u) * 0.12));
      if (me(b)) {
        if (bh.mast) say('Stožiar sa pod most nezmestí! Podjazdná výška je tu ' + clearance(toBridge(b.x, b.z).s).toFixed(1) + ' m, tvoja loď má ' + AIR[b.type].toFixed(1) + ' m.\nPod mostom prejde len motorový čln alebo veslica.', 3.5);
        else say('Náraz do piliera mosta!', 2.5);
      }
      b.bumps++;
    }
    b.aground = 1;
    b.u = -b.u * 0.2;
    b.v *= -0.2;
    b.x += bh.dir[0] * 0.25;
    b.z += bh.dir[1] * 0.25;
    return;
  }
  // mólo: rovnako ako breh, loď sa odrazí od jeho hrany
  let ph: number[] | null = null;
  for (const p of pts) if ((ph = pierHit(p[0], p[1]))) break;
  if (ph) {
    if (b.aground <= 0 && Math.abs(b.u) > 0.3) {
      me(b) && thud(Math.min(1, 0.25 + Math.abs(b.u) * 0.12));
      me(b) && say('Náraz do mola! Pristávaj pomaly a potom „Priraziť“ (H).', 2.5);
      b.bumps++;
    }
    b.aground = 1;
    b.u = -b.u * 0.2;
    b.v *= -0.2;
    nx = b.x + ph[0] * 0.25;
    nz = b.z + ph[1] * 0.25;
    b.x = nx;
    b.z = nz;
    return;
  }
  if (pts.some((p) => maskAt(p[0], p[1]) < 0.45)) {
    if (b.aground <= 0 && Math.abs(b.u) > 0.6) {
      me(b) && thud(Math.min(1, 0.3 + Math.abs(b.u) * 0.05));
      me(b) && say('Narazil si na breh! Odraz sa kormidlom' + (d.motor ? ' alebo spätným chodom.' : '.'), 2.5);
      b.bumps++;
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
/** loď bez vlastného pohybu (v núdzi, na lane): len hojdanie na vlnách */
export function floatPhysics(b: Boat, dt: number): void {
  const { f, s } = appWind(b);
  b.depth = depthAt(b.x, b.z);
  b.thr = 0; b.knock = 0; b.aground = 0;
  waves(b, f, s, dt);
}
export function waves(b: Boat, f: number[], s: number[], dt: number): void {
  const L = (b.def.bow + b.def.stern) * 0.42, Wd = b.def.beam;
  const hb = waveH(b.x + f[0] * L, b.z + f[1] * L), hs_ = waveH(b.x - f[0] * L, b.z - f[1] * L);
  const hp = waveH(b.x - s[0] * Wd, b.z - s[1] * Wd), hst = waveH(b.x + s[0] * Wd, b.z + s[1] * Wd);
  b.pitch += (Math.atan2(hb - hs_, 2 * L) - b.pitch) * Math.min(1, dt * 4);
  b.rollW += (Math.atan2(hp - hst, 2 * Wd) * 0.7 - b.rollW) * Math.min(1, dt * 4);
  b.bob += ((hb + hs_ + hp + hst) / 4 - b.bob) * Math.min(1, dt * 5);
}

/**
 * Veslica: páka VESLÁ 0..1 (0,5 = stoj, hore vpred, dole späť). Zatáča sa kormidlom (veslár ťahá jedným veslom viac),
 * aj na mieste. Záber vesiel (oarPh) beží rýchlosťou podľa sily.
 */
function rowing(b: Boat, dt: number): void {
  const { f, s } = appWind(b);
  const lv = b.lever - 0.5, thrT = Math.abs(lv) < 0.06 ? 0 : clamp((lv - Math.sign(lv) * 0.06) / 0.44, -1, 1);
  b.thr += clamp(thrT - b.thr, -dt * 1.2, dt * 1.2);
  const st = clamp(b.rudTarget, -1, 1);
  b.rud += clamp(st * 0.5 - b.rud, -2 * dt, 2 * dt);
  const pw = Math.abs(b.thr) + Math.abs(st) * 0.4;
  b.oarPh += dt * (pw > 0.03 ? 2.2 + 1.8 * pw : 0);
  // ťah v záberoch (silnejší, keď je list vo vode), spätný chod slabší
  const stroke = 0.65 + 0.7 * Math.max(0, Math.cos(b.oarPh));
  const T = b.thr * 260 * b.crewK * stroke * (b.thr < 0 ? 0.7 : 1);
  const R = 55 * b.u * Math.abs(b.u) + 25 * b.u + W.A * b.u * 20 + b.AW.s * b.AW.s * 0.4 * Math.cos(b.AW.a) * -1;
  b.u += ((T - R) / 320) * dt;
  const rT = (b.rud / 0.5) * (0.45 + 0.15 * Math.abs(b.u));
  b.r += (rT - b.r) * Math.min(1, dt * 1.5);
  b.hdg = wrapA(b.hdg + b.r * dt);
  b.v += (-b.v) * Math.min(1, dt * 3);
  b.heel += (0 - b.heel) * Math.min(1, dt * 3);
  move(b, f, s, dt);
  if (me(b)) G.vmg = b.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - b.hdg));
  waves(b, f, s, dt);
}

/**
 * Motorový čln: ťah prívesného motora, odpor s „hrbom“ pred kĺzaním (pri malom plyne loď
 * neprekoná vlastnú vlnu), zatáčanie natočením motora, náklon do zákruty a zdvihnutie provy.
 */
function motorboat(b: Boat, dt: number): void {
  const { f, s } = appWind(b);
  const lv = b.lever, hasFuel = burnFuel(b, dt);
  const thrT = !hasFuel ? 0 : lv < 0.1 ? -0.45 : lv < 0.28 ? 0 : (lv - 0.28) / 0.72;
  b.thr += clamp(thrT - b.thr, -dt * 1.5, dt * 1.2);
  const u = b.u, pt = b.ptrim;
  // trim motora: vyklopený pri malej rýchlosti → vrtuľa nasáva vzduch (menší ťah)
  const vent = pt > 0.8 && u < 8 ? 1 - (pt - 0.8) : 1;
  const T = b.thr * 4300 * b.motorK * (b.thr < 0 ? 0.6 : 1) * vent;
  // sklopený motor tlačí provu dolu – ľahší prechod cez „kopec“ do kĺzania; pri kĺzaní najmenší odpor pri optimálnom trime
  const plane = clamp((u - 8.5) / 5, 0, 1), dOpt = pt - trimOpt(u);
  const hump = 1700 * Math.exp(-(((u - 5.6) / 2.3) ** 2)) * (0.6 + 0.9 * pt);
  const kT = 1 + plane * (1.6 * dOpt * dOpt - 0.07);
  const R = 13.5 * u * Math.abs(u) * kT + 70 * u + hump * Math.sign(u) + W.A * u * 40;
  b.u += ((T - R) / 1150) * dt;
  // natočený motor: ťah do boku zatáča aj na mieste, za jazdy zatáča hlavne prúdenie okolo trupu
  b.rud += clamp(b.rudTarget * 0.5 - b.rud, -2.2 * dt, 2.2 * dt);
  const st = b.rud / 0.5;
  // pri rýchlosti obmedzené na ~0,6 g, aby čln nezatočil „na mieste“ ani v kĺzaní
  const rT = st * (Math.sign(u) * Math.min(0.55, 0.075 * Math.abs(u), 6 / Math.max(1, Math.abs(u))) + 0.35 * b.thr * Math.max(0, 1 - Math.abs(u) / 5));
  b.r += (rT - b.r) * Math.min(1, dt * 2.2);
  b.hdg = wrapA(b.hdg + b.r * dt);
  // šmyk kormy v zákrute, inak bočný pohyb rýchlo tlmí trup
  b.v += (-b.r * u * 0.06 - b.v) * Math.min(1, dt * (2 + Math.abs(u) * 0.2));
  // náklon do zákruty, nárazy vetra ho trochu kolíšu
  const heq = clamp(b.r * u * 0.04, -0.26, 0.26);
  b.hr += ((heq - b.heel) * 9 - b.hr * 5) * dt;
  b.heel += b.hr * dt;
  // prova sa dvíha pri prechode do kĺzania, pri plnom kĺzaní sa loď vynorí
  // delfínovanie: priveľa vyklopený motor pri kĺzaní – prova sa kolíše hore-dolu
  const porp = plane > 0.5 && dOpt > 0.28 ? (dOpt - 0.28) * 0.12 * Math.sin(G.simT * 7.5) : 0;
  if (porp && me(b) && !b.porpWarn) { b.porpWarn = true; say('Čln skáče provou (delfínuje) – sklop motor (trim dolu).', 3); }
  if (!porp) b.porpWarn = false;
  const trimT = 0.1 * Math.exp(-(((u - 6) / 2.6) ** 2)) * (1.25 - 0.5 * (1 - pt)) + 0.03 * clamp(u / 12, 0, 1) + plane * (pt - 0.3) * 0.06 + porp + (b.thr < 0 ? -0.01 : 0);
  b.trim += (trimT - b.trim) * Math.min(1, dt * (porp ? 6 : 1.6));
  b.lift += (0.14 * clamp((u - 6) / 6, 0, 1) - b.lift) * Math.min(1, dt * 1.5);
  move(b, f, s, dt);
  if (me(b)) G.vmg = b.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - b.hdg));
  waves(b, f, s, dt);
  // pri kĺzaní loď vlny „preskakuje“ – menšie hojdanie
  const k = 1 - clamp((u - 5) / 10, 0, 0.6);
  b.pitch *= k + (1 - k) * 0.9;
  b.rollW *= k + (1 - k) * 0.9;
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

/**
 * Pri móle: najprv sa loď pomaly pritiahne bokom k mólu (posádka s lanami), potom je priviazaná –
 * drží polohu, len sa hojdá na vlnách. Plachty dole, motor na voľnobeh.
 */
export function mooredPhysics(b: Boat, dt: number): void {
  const m = b.moor!;
  const { f, s } = appWind(b);
  b.depth = depthAt(b.x, b.z);
  if (!m.tied) {
    const dx = m.x - b.x, dz = m.z - b.z, d = Math.hypot(dx, dz), dh = wrapA(m.hdg - b.hdg);
    const sp = Math.min(0.7, d * 0.3) / Math.max(d, 1e-3);
    b.x += dx * sp * dt;
    b.z += dz * sp * dt;
    b.hdg = wrapA(b.hdg + clamp(dh * 0.35, -0.12, 0.12) * dt);
    b.u *= Math.max(0, 1 - dt * 2);
    b.v *= Math.max(0, 1 - dt * 2);
    if (d < 0.12 && Math.abs(dh) < 0.02) {
      m.tied = true;
      if (me(b)) { say('Loď je priviazaná. „Odraziť“ (H) ju odviaže a odstrčí od mola.', 3); thud(0.15); }
      onTied(b);
    }
  } else {
    b.u = b.v = b.r = 0;
    b.x += (m.x - b.x) * Math.min(1, dt * 2);
    b.z += (m.z - b.z) * Math.min(1, dt * 2);
    b.hdg = wrapA(b.hdg + wrapA(m.hdg - b.hdg) * Math.min(1, dt * 2));
  }
  b.sailsUp = false;
  b.sailUp = clamp(b.sailUp - dt / 6, 0, 1);
  b.mainUp = Math.min(b.mainUp, b.sailUp); b.headUp = Math.min(b.headUp, b.sailUp);
  b.mainUp = Math.min(b.mainUp, b.sailUp); b.headUp = Math.min(b.headUp, b.sailUp);
  b.motor = 0;
  if (b.def.motor === 'aux') b.gear = 0;
  b.lever += (idleLever(b) - b.lever) * Math.min(1, dt * 3);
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
  if (me(b)) G.vmg = 0;
  waves(b, f, s, dt);
}

/** volá sa, keď sa loď priviaže (výhliadková plavba) */
const tiedFns: ((b: Boat) => void)[] = [];
const onTied = (b: Boat) => { for (const f of tiedFns) f(b); };
/** zavolá fn vždy, keď sa niektorá loď priviaže k mólu (výhliadková plavba, úlohy kariéry) */
export function setOnTied(fn: (b: Boat) => void): void { tiedFns.push(fn); }

/**
 * Výletná loď MP Orava: ťažký výtlačný trup (85 t), diesel 90 kW, typová rýchlosť 15 km/h (~8 kn), plyn pákou ako pri člne.
 * Kormidlo účinkuje aj pri malej rýchlosti (prúd od lodných skrutiek), vietor ju tlačí do boku – pristávanie chce cit.
 */
function ship(b: Boat, dt: number): void {
  const { AWS, awd, f, s } = appWind(b);
  // jeden motor: páka výkonu (otáčky) a páka prevodovky (vpred / neutrál / späť); ťah podľa otáčok nad voľnobehom
  const thrT = b.gear * clamp((b.rpm - RPM.orava[0]) / RPM.orava[1], 0, 1);
  b.thr += clamp(thrT - b.thr, -dt * 0.6, dt * 0.6);
  const M = 95000, u = b.u; // 85 t + pridaná hmota vody
  const T = b.thr * 12000 * (b.thr < 0 ? 0.7 : 1);
  const R = 560 * u * Math.abs(u) + 500 * u + W.A * u * 300;
  b.u += ((T - R) / M) * dt;
  b.rud += clamp(b.rudTarget * 0.6 - b.rud, -0.5 * dt, 0.5 * dt);
  const st = b.rud / 0.6;
  const rT = st * (0.024 * u + 0.035 * Math.max(0, b.thr) * (1 - clamp(Math.abs(u) / 4, 0, 0.7)));
  b.r += (rT - b.r) * Math.min(1, dt * 0.45);
  b.hdg = wrapA(b.hdg + b.r * dt);
  // bočný posun: vietor do boku nadstavby (~70 m²) a šmyk v zákrute
  const Fw = 0.5 * 1.2 * AWS * AWS * 75 * awd[1];
  const vT = Fw / 15000 - b.r * u * 0.12;
  b.v += (vT - b.v) * Math.min(1, dt * 0.35);
  const heq = clamp(b.r * u * 0.02 + Fw / 900000, -0.06, 0.06);
  b.hr += ((heq - b.heel) * 3 - b.hr * 2.5) * dt;
  b.heel += b.hr * dt;
  b.trim += (-0.01 * clamp(u / 4, 0, 1) - b.trim) * Math.min(1, dt);
  move(b, f, s, dt);
  if (me(b)) G.vmg = b.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - b.hdg));
  waves(b, f, s, dt);
  b.pitch *= 0.35;
  b.rollW *= 0.4;
}

/**
 * Polára: ustálená rýchlosť plachetnice [m/s] pri skutočnom uhle k vetru twa [rad] a sile vetra tws [m/s],
 * s plachtami nastavenými ideálne (rovnaké vzorce ako `sailing`; bez vĺn, bez snosu). Výsledky sa ukladajú.
 */
const polarCache = new Map<string, number>();
export function polarSpeed(type: string, twa: number, tws: number, spi: boolean): number {
  const a = Math.round((Math.abs(wrapA(twa)) * 180) / Math.PI / 2) * 2, w = Math.round(tws * 4) / 4;
  const key = type + (spi ? 's' : 'j') + a + '_' + w;
  const c = polarCache.get(key);
  if (c !== undefined) return c;
  const P = physOf({ type } as Boat), hd = spi ? P.spi : P.jib, mk = P.mass / 1900, ta = (a * Math.PI) / 180;
  const opt = (d: SailDef, awa: number) => clamp((Math.abs(awa) - d.ao - d.bmin) / d.brng, 0, 1);
  let u = 0.5, heel = 0;
  for (let i = 0; i < 400; i++) {
    // zdanlivý vietor v súradniciach lode (vpred, bok); vietor zľava = kladný uhol
    const awf = w * Math.cos(ta) + u, aws_ = w * Math.sin(ta);
    const AWS = Math.hypot(awf, aws_) || 0.01, AWA = Math.atan2(aws_, awf), awd = [-awf / AWS, -aws_ / AWS];
    const kh = Math.cos(heel) ** 1.5;
    const m = sailForce(P.main, opt(P.main, AWA), AWA, AWS, awd, P.main.A, false);
    const h = hd ? sailForce(hd, opt(hd, AWA), AWA, AWS, awd, hd.A, spi) : NOFORCE;
    const Fx = (m.f + h.f) * kh + 0.5 * 1.2 * AWS * AWS * P.windage * awd[0], Fy = (m.s + h.s) * kh;
    // náklon: pri jednoplachetnici ho vyrovná kormidelník (rameno do 1,15 m)
    heel = P.dinghy ? clamp((Math.abs(Fy) * P.ce - SAILOR * 1.15) / P.RM, 0, 1) : Math.asin(clamp((Math.abs(Fy) * P.ce) / P.RM, 0, 0.97));
    const R = P.drag * u * Math.abs(u) + P.kneeK * Math.max(0, u - P.knee) ** 2 + Math.abs(heel) * 60 * u * mk;
    u = Math.max(0, u + ((Fx - R) / P.mass) * 0.25 * Math.max(1, P.mass / 2000));
  }
  polarCache.set(key, u);
  return u;
}
