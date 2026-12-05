import { clamp, wrapA } from '../core/math';
import { maskAt } from '../world/data';
import { thud } from '../ui/audio';
import { say } from '../ui/messages';
import { B, G } from './state';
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

/** jeden krok fyziky lode */
export function physics(dt: number): void {
  const th = (G.TW.dir * Math.PI) / 180, tw = [-Math.sin(th) * G.TW.spd, Math.cos(th) * G.TW.spd];
  const f = [Math.sin(B.hdg), -Math.cos(B.hdg)], s = [Math.cos(B.hdg), Math.sin(B.hdg)];
  const bv = [f[0] * B.u + s[0] * B.v, f[1] * B.u + s[1] * B.v], aw = [tw[0] - bv[0], tw[1] - bv[1]];
  // zdanlivý vietor v súradniciach lode
  const awf = aw[0] * f[0] + aw[1] * f[1], aws_ = aw[0] * s[0] + aw[1] * s[1];
  const AWS = Math.hypot(awf, aws_) || 0.01, AWA = Math.atan2(-aws_, -awf), awd = [awf / AWS, aws_ / AWS];
  G.AW = { a: AWA, s: AWS };

  // automatický trim (alebo povolenie šôt pri prevrátení)
  if (G.autoTrim || G.knock > 0) {
    const opt = (d: SailDef) => clamp((Math.abs(AWA) - d.ao - d.bmin) / d.brng, 0, 1);
    const tm = opt(SAIL.main), th_ = opt(G.headsail === 'spi' ? SAIL.spi : SAIL.jib);
    const dep = G.knock > 0 ? 1 : clamp((Math.abs(B.heel) - 0.42) * 2, 0, 0.6);
    B.main += (clamp(tm + dep, 0, 1) - B.main) * Math.min(1, dt * 2);
    B.head += (th_ - B.head) * Math.min(1, dt * 2);
  }

  // plachty sa vyťahujú / sťahujú postupne
  G.sailUp = clamp(G.sailUp + (G.sailsUp ? 1 : -1) * dt / 6, 0, 1);
  const up = G.sailUp;
  const kh = Math.cos(B.heel) ** 1.5, hs = (G.change > 0 ? 0 : G.hoist) * up;
  const m = sailForce(SAIL.main, B.main, AWA, AWS, awd, SAIL.main.A * up, false);
  const isSpi = G.headsail === 'spi', hd = isSpi ? SAIL.spi : SAIL.jib;
  const h = sailForce(hd, B.head, AWA, AWS, awd, hd.A * hs, isSpi);
  G.alphas = { m: m.a - SAIL.main.ao, h: h.a - hd.ao, mLuff: m.luff, hLuff: h.luff, hs };
  G.flapAmt = (m.luff && up > 0.2 ? 1 : 0) + (h.luff && hs > 0.2 ? 1.2 : 0);

  // ráhno a kosatka sa otáčajú k rovnovážnemu uhlu; prehodenie ráhna = buchnutie
  const turn = (a: number, t: number) => a + clamp(wrapA(t - a), -2.2 * dt, 2.2 * dt);
  const ob = B.boomA;
  B.boomA = turn(B.boomA, m.beta);
  B.headA = turn(B.headA, h.beta);
  if (Math.sign(ob) !== Math.sign(B.boomA) && Math.abs(ob) > 0.5 && AWS > 4) {
    thud(0.4);
    B.hr += Math.sign(B.boomA) * 0.6;
  }

  let Fx = (m.f + h.f) * kh, Fy = (m.s + h.s) * kh;
  const wq = 0.5 * 1.2 * AWS * AWS * 2.2; // odpor trupu a lanoví vo vetre
  Fx += wq * awd[0];
  Fy += wq * awd[1];
  const R = 28 * B.u * Math.abs(B.u) + 950 * Math.max(0, B.u - 2.9) ** 2 * Math.sign(B.u) + Math.abs(B.heel) * 60 * B.u + W.A * B.u * 80;
  // motor: plyn plynulo k zvolenému stupňu; spätný chod ťahá slabšie
  const thrT = [-0.6, 0, 0.45, 1][G.motor + 1];
  G.thr += clamp(thrT - G.thr, -dt * 0.8, dt * 0.8);
  const T = G.thr * 360 * (G.thr < 0 ? 0.75 : 1);
  Fx += T;
  B.u += ((Fx - R) / 1900) * dt;
  B.v += ((Fy - 1500 * B.v * (Math.abs(B.u) + 0.5) - 500 * B.v * Math.abs(B.v)) / 2600) * dt;

  // kormidlo a návetrnosť pri náklone
  const wh = Math.sign(AWA) * 0.035 * Math.abs(B.heel) * Math.min(3, Math.abs(B.u));
  B.rud += clamp(G.rudTarget * 0.61 - B.rud, -1.6 * dt, 1.6 * dt);
  // prúd od vrtule obteká kormidlo – loď sa dá otáčať motorom aj z miesta
  const ue = B.u + Math.max(0, G.thr) * 1.6;
  B.r += ((0.5 * ue * Math.abs(ue) + 0.25 * ue) * B.rud + wh - 1.1 * B.r * (Math.abs(B.u) + 0.45)) * dt * 1.6;
  B.hdg = wrapA(B.hdg + B.r * dt);

  // náklon: bočná sila vs. vzpriamujúci moment
  const RM = 17000;
  const eq = clamp((Fy * 3.8) / RM, -1.2, 1.2);
  if (Math.abs(eq) > 0.97 && G.knock <= 0) {
    G.knock = 5;
    say('Loď sa prevrátila na bok!\nPlachty sa povoľujú…', 3);
    thud(0.6);
  }
  const heq = G.knock > 0 ? Math.sign(B.heel || eq) * 1.15 : Math.asin(clamp(eq, -0.97, 0.97));
  B.hr += ((heq - B.heel) * 5 - B.hr * 3) * dt;
  B.heel += B.hr * dt;
  if (G.knock > 0) {
    G.knock -= dt;
    B.u *= 1 - dt * 0.6;
  }

  // pohyb a náraz na breh
  let nx = B.x + (f[0] * B.u + s[0] * B.v) * dt, nz = B.z + (f[1] * B.u + s[1] * B.v) * dt;
  const pts = [[0, 4.1], [0, -3.9], [1.2, 0], [-1.2, 0]].map(([a, b]) => [nx + f[0] * b + s[0] * a, nz + f[1] * b + s[1] * a]);
  if (pts.some((p) => maskAt(p[0], p[1]) < 0.45)) {
    if (G.aground <= 0 && Math.abs(B.u) > 0.6) {
      thud(0.5);
      say('Narazil si na breh! Odraz sa kormidlom.', 2.5);
    }
    G.aground = 1;
    B.u = -B.u * 0.25;
    B.v *= -0.3;
    let gx = 0, gz = 0;
    for (const [a, b] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) {
      const mm = maskAt(B.x + a, B.z + b);
      gx += a * mm;
      gz += b * mm;
    }
    const gl_ = Math.hypot(gx, gz) || 1;
    nx = B.x + (gx / gl_) * 0.3;
    nz = B.z + (gz / gl_) * 0.3;
  } else G.aground = Math.max(0, G.aground - dt);
  B.x = nx;
  B.z = nz;

  G.vmg = B.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - B.hdg));
  if (reg.on && reg.cd <= 0) {
    const mk = reg.marks[reg.idx], br = Math.atan2(mk[0] - B.x, -(mk[1] - B.z));
    G.vmg = (f[0] * B.u + s[0] * B.v) * Math.sin(br) + (f[1] * B.u + s[1] * B.v) * -Math.cos(br);
  }

  // hojdanie na vlnách
  const hb = waveH(B.x + f[0] * 3.5, B.z + f[1] * 3.5), hs_ = waveH(B.x - f[0] * 3.5, B.z - f[1] * 3.5);
  const hp = waveH(B.x - s[0] * 1.2, B.z - s[1] * 1.2), hst = waveH(B.x + s[0] * 1.2, B.z + s[1] * 1.2);
  B.pitch += (Math.atan2(hb - hs_, 7) - B.pitch) * Math.min(1, dt * 4);
  B.rollW += (Math.atan2(hp - hst, 2.4) * 0.7 - B.rollW) * Math.min(1, dt * 4);
  B.bob += ((hb + hs_ + hp + hst) / 4 - B.bob) * Math.min(1, dt * 5);
}
