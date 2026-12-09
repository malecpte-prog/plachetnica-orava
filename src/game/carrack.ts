import { clamp, wrapA } from '../core/math';
import { B, G, type Boat } from './state';
import { appWind, move, physOf, sailForce, waves } from './physics';
import { say } from '../ui/messages';
import type { RigView } from '../world/carrackRig';

/*
 * Santa María – päť plachiet, každá sa vyťahuje a nastavuje zvlášť, nič sa nedeje samo.
 *  0 cevadera (pod čelenom), 1 trinquete (predný stožiar), 2 hlavná, 3 gavia (nad hlavnou), 4 mezana (latinská, vzadu).
 * Ráhnové plachty (0–3): posúvník = natočenie ráhna brasami (−1..1 → ±BRACE rad; + = pravé rameno dozadu,
 * pri pohľade zhora v smere hodinových ručičiek). Ráhno sa vetrom neprehadzuje: keď vietor príde spredu
 * plachty, plachta sa oprie o stožiar a tlačí loď dozadu / otáča ňou.
 * Mezana (4): posúvník = šota 0 (pritiahnutá) … 1 (povolená); ráhno ostáva na svojej strane stožiara,
 * plachta (ako každá šotová plachta) sa prehodí na záveternú stranu.
 * Sila ráhnovej plachty mieri kolmo na plachtu (normálová sila ploskej plachty), uhol nábehu = uhol vetra k rovine
 * plachty. Do ~4° trepoce, potom sila rastie. Bočné sily vpredu a vzadu od ťažiska bočného odporu otáčajú loďou.
 */

/** plocha [m²], poloha pozdĺž lode z [m] (+ = dozadu, nula pri hlavnom stožiari), výška ťažiska nad vodou [m] */
const SAILS = [
  { A: 38, z: -14.8, y: 4.9 },
  { A: 54, z: -8.7, y: 9.4 },
  { A: 120, z: 0.94, y: 8.3 },
  { A: 25, z: 0.84, y: 16.6 },
  { A: 50, z: 10.8, y: 10.5 },
];
export const SAIL_N = 5;
/** najväčšie natočenie ráhna [rad] – ďalej ho nepustia vanty (plachta je potom ~33° od osi lode) */
export const BRACE = 1.0;
/** vytiahnutie / stiahnutie plachty [s] */
export const HOIST_S = 8;
/** rýchlosť brasovania [rad/s] – posádka ťahá ráhno postupne */
const BRACE_RATE = 0.22;
/** mezana: najmenší uhol ráhna, rozsah šoty, optimálny uhol nábehu */
const MIZ = { A: 50, bmin: 0.05, brng: 1.25, ao: 0.3 };
/** ťažisko bočného odporu trupu (z) */
const ZC = -1;
/** odpor vody: drag·u², bočný odpor, zotrvačnosť otáčania, kormidlo */
const DRAG = 1250, LAT = 140000, KL = 7000, KQ = 20000, IZ = 1.2e6, TURN = 0.16;

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let hintT = 0;

/** jeden krok fyziky Santa Márie pod plachtami */
export function carrack(b: Boat, dt: number): void {
  const P = physOf(b), c = b.cr;
  const { AWA, AWS, awd, f, s } = appWind(b);
  for (let i = 0; i < SAIL_N; i++) c.up[i] = clamp(c.up[i] + (c.set[i] ? dt : -dt) / HOIST_S, 0, 1);
  for (let i = 0; i < 4; i++) c.ang[i] += clamp(c.tgt[i] * BRACE - c.ang[i], -BRACE_RATE * dt, BRACE_RATE * dt);

  // vzduch v súradniciach lode (x = pravobok, z = dozadu), dynamický tlak ½ρv²
  const wx = awd[1], wz = -awd[0], q = 0.6 * AWS * AWS, kh = Math.cos(b.heel) ** 1.5 * b.sailK;
  let Fx = 0, Fz = 0, M = 0, Hm = 0, flap = 0;
  for (let i = 0; i < 4; i++) {
    const S = SAILS[i], up = c.up[i];
    if (up < 0.02) { c.st[i] = 2; continue; }
    const a = c.ang[i], Nx = Math.sin(a), Nz = -Math.cos(a); // normála prednej strany plachty
    const wn = wx * Nx + wz * Nz, inc = Math.asin(clamp(wn, -1, 1)); // > 0 = vietor do zadnej strany (ťahá)
    const k = smooth(0.07, 0.5, Math.abs(inc)), cn = 1.2 * k * Math.sign(inc), cd = 0.05 + 0.1 * (1 - k);
    const qa = q * S.A * up * kh;
    const fx = qa * (cn * Nx + cd * wx), fz = qa * (cn * Nz + cd * wz);
    Fx += fx; Fz += fz;
    M += fx * (ZC - S.z);
    Hm += fx * S.y;
    flap += (1 - k) * up;
    c.st[i] = k < 0.25 ? 0 : inc > 0 ? 1 : -1;
  }
  // mezana: šotová plachta, ráhno sa otáča k rovnovážnemu uhlu
  {
    const up = c.up[4];
    if (up < 0.02) { c.st[4] = 2; c.ang[4] += clamp(0 - c.ang[4], -dt, dt); }
    else {
      const m = sailForce(MIZ, c.tgt[4], AWA, AWS, awd, MIZ.A * up * kh, false);
      c.ang[4] = wrapA(c.ang[4] + clamp(wrapA(m.beta - c.ang[4]), -1.2 * dt, 1.2 * dt));
      Fx += m.s; Fz -= m.f;
      M += m.s * (ZC - SAILS[4].z);
      Hm += m.s * SAILS[4].y;
      if (m.luff) flap += up;
      c.st[4] = m.luff ? 0 : 1;
    }
  }
  // trup, kaštiele a lanovie vo vetre
  const wq = q * P.windage;
  Fx += wq * wx; Fz += wq * wz;
  M += wq * wx * (ZC - 1);

  const Ff = -Fz, Fs = Fx;
  const mk = P.mass / 1900;
  const R = DRAG * b.u * Math.abs(b.u) + P.kneeK * Math.max(0, Math.abs(b.u) - P.knee) ** 2 * Math.sign(b.u) + (Math.abs(b.heel) * 60 + 2) * b.u * mk;
  b.u += ((Ff - R) / P.mass) * dt;
  b.v += ((Fs - KL * b.v * (Math.abs(b.u) + 0.5) - KQ * b.v * Math.abs(b.v)) / LAT) * dt;

  // kormidlo: účinné len pri pohybe; pri cúvaní pôsobí opačne
  b.rud += clamp(b.rudTarget * 0.61 - b.rud, -1.6 * dt, 1.6 * dt);
  const ue = b.u;
  b.r += ((0.5 * ue * Math.abs(ue) + 0.25 * ue) * b.rud * TURN + M / IZ - 1.8 * b.r * (Math.abs(b.u) + 0.25)) * dt;
  b.hdg = wrapA(b.hdg + b.r * dt);

  // náklon: bočná sila plachiet vo výške ich ťažiska proti vzpriamujúcemu momentu
  const heq = Math.asin(clamp(Hm / P.RM, -0.6, 0.6));
  b.hr += ((heq - b.heel) * 4 - b.hr * 3) * dt;
  b.heel += b.hr * dt;

  move(b, f, s, dt);
  syncCarrack(b, flap);
  if (b === B) {
    G.vmg = b.u * Math.cos(wrapA((G.TW.dir * Math.PI) / 180 - b.hdg));
    carrackHints(b, dt);
  }
  waves(b, f, s, dt);
}

/** vonkajšia sila na Santa Máriu (vlečné lano, kotevné lano) [N, svet x/z] v bode zLocal (− = vpred) */
export function carrackPush(b: Boat, fx: number, fz: number, zLocal: number, dt: number): void {
  const P = physOf(b), f = [Math.sin(b.hdg), -Math.cos(b.hdg)], s = [Math.cos(b.hdg), Math.sin(b.hdg)];
  const Ff = fx * f[0] + fz * f[1], Fs = fx * s[0] + fz * s[1];
  b.u += (Ff / P.mass) * dt;
  b.v += (Fs / LAT) * dt;
  b.r += ((Fs * (ZC - zLocal)) / IZ) * dt;
}

/** kotva / mólo / potápanie: posádka plachty stiahne */
export function carrackFurl(b: Boat, dt: number): void {
  const c = b.cr;
  c.set.fill(false);
  for (let i = 0; i < SAIL_N; i++) { c.up[i] = clamp(c.up[i] - dt / HOIST_S, 0, 1); if (c.up[i] < 0.02) c.st[i] = 2; }
  syncCarrack(b, 0);
}

/** spoločné polia lode (zvuk, HUD, ostatný kód) podľa stavu piatich plachiet */
function syncCarrack(b: Boat, flap: number): void {
  const c = b.cr;
  b.sailsUp = c.set.some((x) => x);
  b.headUp = Math.max(c.up[0], c.up[1]);
  b.mainUp = Math.max(c.up[2], c.up[3], c.up[4]);
  b.sailUp = Math.max(b.headUp, b.mainUp);
  b.flapAmt = flap * 0.6;
  b.boomA = c.ang[4];
}

/** krátke rady v núdzi: loď stojí proti vetru, cúva */
function carrackHints(b: Boat, dt: number): void {
  hintT -= dt;
  if (hintT > 0 || !b.sailsUp) return;
  const back = b.cr.st.slice(0, 4).filter((x) => x === -1).length;
  if (b.aground > 0) {
    say('Santa María uviazla na plytčine.\nSpusti čln (O), naložte malú kotvu pri prove, odvez ju do hlbokej vody a hoď ju – posádka loď stiahne navijakom.', 7);
    hintT = 40;
  } else if (b.u < -0.25) {
    say('Loď cúva – plachty sú opreté o stožiare.\nPri cúvaní pôsobí kormidlo naopak. Pootoč predné ráhna (cevadera, trinquete) na jednu stranu – prova sa odkloní a plachty sa naplnia.\nV tesnom priestore spusti čln (O): odtiahne loď alebo odvezie kotvu.', 6);
    hintT = 40;
  } else if (Math.abs(b.AW.a) < 0.6 && Math.abs(b.u) < 0.3 && back >= 2) {
    say('Stojíš proti vetru. Ráhnovou loďou sa ostro proti vetru nedá.\nPrednými plachtami (cevadera, trinquete) natočenými na jednu stranu odtlač provu; mezanu povoľ alebo stiahni.\nAlebo spusti čln (O) – odtiahne loď na lane alebo odvezie kotvu, ku ktorej ju posádka pritiahne.', 6);
    hintT = 40;
  }
}

/** stav plachiet na kreslenie (carrackRig) */
const V: RigView = { up: [0, 0, 0, 0, 0], ang: [0, 0, 0, 0, 0] };
export function carrackView(b: Boat): RigView {
  const c = b.cr;
  for (let i = 0; i < SAIL_N; i++) { V.up[i] = c.up[i]; V.ang[i] = c.ang[i]; }
  return V;
}

/** názvy plachiet (posúvníky, správy) */
export const SAIL_SK = ['Cevadera', 'Trinquete', 'Hlavná', 'Gavia', 'Mezana'];

/** vytiahnuť / stiahnuť jednu plachtu */
export function toggleCarrackSail(i: number): void {
  const b = B, c = b.cr;
  if (b.anchored) { say('Najprv zdvihni kotvu.', 2); return; }
  if (b.moor) { say('Loď je pri móle – najprv „Odraziť“ (H).', 2); return; }
  c.set[i] = !c.set[i];
  c.sel = i;
  say((c.set[i] ? 'Posádka vyťahuje: ' : 'Posádka sťahuje: ') + SAIL_SK[i], 1.5);
}
