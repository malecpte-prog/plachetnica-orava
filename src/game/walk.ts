import * as THREE from 'three';
import { clamp, lookR, wrapA, type M3, type V3 } from '../core/math';
import { WL, depthAt, groundH } from '../world/data';
import { PLAYER, Person, UE_KNEE, faceR, peopleReady } from '../world/people';
import { PIERS, pierFrame, type Pier } from './harbors';
import { solidAt } from './solids';
import { B, FOOT, G, fleet, setActive, type Boat } from './state';
import { reg } from './regatta';
import { tour } from './tour';
import { canUse } from './career';
import { waveH } from './waves';
import { shot } from '../ui/audio';

/*
 * Hráč pešo a vo vode.
 *  - walk: chôdza po móle, brehu a ostrove; povrch = paluba mola, terén nad hladinou, alebo dno v plytkej vode (brodenie);
 *    budovy, kmene stromov a príliš strmý svah zastavia. Postava (Rocketbox) prelína státie / chôdzu / beh,
 *    panva sa vyráta tak, aby nižšia noha stála na zemi.
 *  - jump: skok z mola alebo z lode do vody (odraz, let po parabole, šplech).
 *  - swim: plávanie (na mieste = šliapanie vody, dopredu = prsia); pri dne < 1 m sa postaví a brodí.
 *  - climb: vyliezanie na mólo alebo na loď: ruky na hranu (IK), vytiahnutie s kolenom na hranu, postavenie sa z podrepu.
 * Animácie plávania, skoku a skrčenia sú z Quaternius UAL (CC0), prenesené na kostru Rocketbox.
 */
// rýchlosti [m/s]; animácia Rocketbox ide pri rýchlosti prehrávania 1 chôdzou 1,05 m/s a behom 3,0 m/s (zmerané na chodidle)
// chôdza a beh: fáza krokov podľa prejdenej dráhy (CYC_W / CYC_R), nie podľa času – nohy sa nekĺžu
const WALK = 1.3, RUN = 4.4, R = 0.28;
/** dĺžka cyklu (2 kroky) v metroch podľa rýchlosti chodidla na zemi v UAL: Walk_Loop 1,3 m / 1,333 s, Jog_Fwd_Loop 5,48 m / 0,933 s (chodidlo na zemi 5,87 m/s – koreň v RM klipe ide len 5,36);
 *  ľavá noha vpredu je v oboch klipoch na začiatku (fáza 0) – chôdza a beh idú v spoločnej fáze, nohy sa nekĺžu ani neprekrížia */
const CYC_W = 1.3, CYC_R = 5.48;
const SWIM = 0.85, SWIM_FAST = 1.25, WADE = 0.8;
/** hĺbka, od ktorej sa pláva / do ktorej sa brodí */
const SWIM_D = 1.25, WADE_D = 1.05;
/** dopredu sa pozerá o LOOK m; najstrmší schodný svah (1 = 45°) */
const LOOK = 0.4, MAX_GRADE = 1.0;
// indexy v LOCO (people.ts)
const I_IDLE = 0, I_WALK = 1, I_RUN = 2, I_TREAD = 3, I_SWIM = 4, I_JUMP = 5, I_AIR = 6, I_UP = 7, I_CLIMB = 8;
let me: Person | null = null;
let scene: THREE.Scene | null = null;

type Mode = 'walk' | 'swim' | 'jump' | 'climb';
let mode: Mode = 'walk', mt = 0;
/** skok: začiatok (chodidlá), smer, výška paluby */
const J = { x: 0, z: 0, y: 0, dx: 0, dz: 0 };
/** vyliezanie: bod na hrane, smer von z hrany (do vody), výška paluby, loď (null = mólo) */
const C = { x: 0, z: 0, nx: 0, nz: 0, h: 0, boat: null as Boat | null };
let sink = 0; // ponorenie po skoku (plynulo sa vynorí)

export function initWalk(sc: THREE.Scene): void { scene = sc; }
export const footMode = () => mode;

/** výška paluby nad hladinou v polohe s pozdĺž mola (šikmá lávka: z h na hb) */
export const deckH = (p: Pier, s: number, L: number) => (p.hb === undefined ? p.h : p.h + (p.hb - p.h) * Math.max(0, Math.min(1, s / L)));
/** výška paluby mola v bode (x, z), alebo null */
function pierDeck(x: number, z: number, pad = 0): number | null {
  for (const p of PIERS) {
    const { t, n, L } = pierFrame(p), rx = x - p.a[0], rz = z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1];
    // konce trochu presahujú (spoj mól v tvare T, lávka), boky sú o kúsok užšie
    if (s > -0.4 - pad && s < L + 0.4 + pad && Math.abs(q) < p.w / 2 - 0.12 + pad) return WL + deckH(p, s, L) + 0.03;
  }
  return null;
}
/** hĺbka vody v bode (0 = súš) */
const depth = (x: number, z: number) => (groundH(x, z) > WL + 0.05 ? 0 : Math.max(0.05, depthAt(x, z)));
/** povrch pod nohami: výška, alebo null = hlboká voda */
export function surfaceAt(x: number, z: number): number | null {
  const d = pierDeck(x, z), g = groundH(x, z);
  if (d !== null) return Math.max(d, g);
  if (g > WL + 0.12) return g;
  const dp = depth(x, z);
  return dp <= WADE_D ? Math.max(g, WL - dp) : null; // plytčina: dno
}

/** je bod v trupe niektorej lode? (plávanie okolo lodí) */
function inBoat(x: number, z: number, pad: number): Boat | null {
  for (const b of fleet) {
    if (b.hidden) continue;
    const f = [Math.sin(b.hdg), -Math.cos(b.hdg)], dx = x - b.x, dz = z - b.z;
    const al = dx * f[0] + dz * f[1], lat = dx * f[1] - dz * f[0];
    const L = al >= 0 ? b.def.bow : b.def.stern;
    if ((al / (L + pad)) ** 2 + (lat / (b.def.beam + pad)) ** 2 < 1) return b;
  }
  return null;
}
/** výška paluby lode nad hladinou (odhad podľa výšky očí kormidelníka) */
const freeboard = (b: Boat) => clamp(b.def.eye[1] - 1.35, 0.3, 4);

// ---------- vystúpenie / nastúpenie ----------

/** dá sa vystúpiť na mólo? (loď priviazaná pri móle, nie v regate ani počas výhliadkovej plavby) */
export function canLeave(): boolean {
  return G.state !== 'title' && !FOOT.on && G.mode !== 'regatta' && !reg.on && !tour.on && !!B.moor?.tied && peopleReady();
}
/** dá sa skočiť z lode do vody? (loď stojí na kotve alebo pri móle) */
export function canJumpFromBoat(): boolean {
  return G.state !== 'title' && !FOOT.on && G.mode !== 'regatta' && !reg.on && !tour.on && peopleReady() && !B.capsized &&
    (B.anchored || !!B.moor?.tied) && Math.hypot(B.u, B.v) < 0.5 && freeboard(B) < 3;
}

function showMe() {
  if (!me && scene) {
    me = new Person(PLAYER, true).locomotion();
    scene.add(me.root);
  }
  if (me) me.root.visible = true;
  FOOT.on = true;
  FOOT.spd = 0;
}

/** loď, na ktorú sa dá nastúpiť (hráč stojí na móle vedľa nej) */
export function boardTarget(): Boat | null {
  if (!FOOT.on || mode !== 'walk') return null;
  let best: Boat | null = null, bd = 1e9;
  for (const b of fleet) {
    if (b.hidden || b.npc || !canUse(b) || !(b.moor?.tied || b === B)) continue;
    const f = [Math.sin(b.hdg), -Math.cos(b.hdg)], dx = FOOT.x - b.x, dz = FOOT.z - b.z;
    const al = dx * f[0] + dz * f[1], lat = Math.abs(dx * f[1] - dz * f[0]);
    if (al < -b.def.stern - 1 || al > b.def.bow + 1 || lat > b.def.beam + 2.2) continue;
    if (FOOT.y < WL) continue; // z vody sa nastupuje vyliezaním
    const d = Math.hypot(dx, dz);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export function leaveBoat(): string | null {
  if (!canLeave()) return 'Vystúpiť sa dá len z lode priviazanej pri móle.';
  const m = B.moor!, p = PIERS[m.pier], { t, n, L } = pierFrame(p);
  const s = clamp(m.s, 0.6, L - 0.6), q = m.side * (p.w / 2 - 0.5);
  FOOT.x = p.a[0] + t[0] * s + n[0] * q;
  FOOT.z = p.a[1] + t[1] * s + n[1] * q;
  FOOT.y = surfaceAt(FOOT.x, FOOT.z) ?? WL + p.h;
  // pozerá k brehu: na koniec mola bližšie k zemi
  const land = (k: number) => groundH(p.a[0] + t[0] * k, p.a[1] + t[1] * k);
  const sg = land(-3) >= land(L + 3) ? -1 : 1;
  FOOT.hdg = Math.atan2(t[0] * sg, -t[1] * sg);
  camH = FOOT.hdg;
  mode = 'walk';
  showMe();
  return null;
}

/** skok z lode do vody: z boku, ktorý nie je pri móle */
export function jumpFromBoat(): string | null {
  if (!canJumpFromBoat()) return 'Skočiť do vody sa dá z lode na kotve alebo pri móle.';
  const sd = [Math.cos(B.hdg), Math.sin(B.hdg)]; // pravobok
  let side = 1;
  if (B.moor) {
    const mx = (B.moor.bowP[0] + B.moor.sternP[0]) / 2 - B.x, mz = (B.moor.bowP[2] + B.moor.sternP[2]) / 2 - B.z;
    side = mx * sd[0] + mz * sd[1] > 0 ? -1 : 1;
  }
  const o = B.def.beam * 0.85;
  startJump(B.x + sd[0] * side * o, B.z + sd[1] * side * o, WL + freeboard(B), sd[0] * side, sd[1] * side);
  return null;
}

export function boardBoat(): string | null {
  const b = boardTarget();
  if (!b) return 'Nastúpiť sa dá, keď stojíš na móle pri lodi.';
  endWalk();
  if (b !== B) setActive(b);
  return null;
}

/** koniec chôdze (nastúpenie, zmena lode z menu) */
export function endWalk(): void {
  FOOT.on = false;
  FOOT.spd = 0;
  mode = 'walk';
  if (me) me.root.visible = false;
}

// ---------- skok z mola ----------

/** smer skoku z mola: k najbližšej hrane, ak je za ňou hlboká voda */
function pierJumpDir(): number[] | null {
  for (const p of PIERS) {
    if (p.rail) continue;
    const { t, n, L } = pierFrame(p), rx = FOOT.x - p.a[0], rz = FOOT.z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1];
    if (s < -0.5 || s > L + 0.5 || Math.abs(q) > p.w / 2) continue;
    const cand: [number, number[]][] = [[p.w / 2 - Math.abs(q), [n[0] * Math.sign(q || 1), n[1] * Math.sign(q || 1)]], [L - s, t], [s, [-t[0], -t[1]]]];
    cand.sort((a, b) => a[0] - b[0]);
    for (const [d, dir] of cand) {
      if (d > 1.2) break;
      const lx = FOOT.x + dir[0] * (d + 1.8), lz = FOOT.z + dir[1] * (d + 1.8);
      if (surfaceAt(lx, lz) === null && depth(lx, lz) > 1.6 && !inBoat(lx, lz, 0.6) && !pierDeck(lx, lz, 0.4)) return [dir[0], dir[1], d];
    }
  }
  return null;
}
export const canJumpHere = () => FOOT.on && mode === 'walk' && pierDeck(FOOT.x, FOOT.z) !== null && !!pierJumpDir();
export function jumpFromPier(): string | null {
  const d = FOOT.on && mode === 'walk' ? pierJumpDir() : null;
  if (!d) return 'Skočiť do vody sa dá z mola pri jeho okraji (nie k lodi ani na plytčinu).';
  startJump(FOOT.x + d[0] * Math.max(0, d[2] - 0.35), FOOT.z + d[1] * Math.max(0, d[2] - 0.35), FOOT.y, d[0], d[1]);
  return null;
}
function startJump(x: number, z: number, y: number, dx: number, dz: number) {
  Object.assign(J, { x, z, y, dx, dz });
  FOOT.x = x; FOOT.z = z; FOOT.y = y;
  FOOT.hdg = Math.atan2(dx, -dz);
  if (!FOOT.on) camH = FOOT.hdg;
  mode = 'jump';
  mt = 0;
  showMe();
}
// odraz (prípravná časť animácie), potom let: vodorovne 2 m/s, nahor 2,4 m/s
const J_PREP = 0.42, J_VX = 2.0, J_VY = 2.4, GRAV = 9.81, HIP = 0.95;
let jumpPelvis = 0;

// ---------- vyliezanie ----------

/** kam sa dá vyliezť z vody: hrana mola alebo bok lode (do ~1 m), paluba nie vyššie ako 1,3 m */
export function climbTarget(): typeof C | null {
  if (!FOOT.on || mode !== 'swim') return null;
  let best: typeof C | null = null, bd = 1.1;
  for (const p of PIERS) {
    if (p.h > 1.2 || p.rail) continue; // lávky majú zábradlie
    const { t, n, L } = pierFrame(p), rx = FOOT.x - p.a[0], rz = FOOT.z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1];
    const out = Math.abs(q) - p.w / 2;
    if (s > 0.5 && s < L - 0.5 && out > -0.2 && out < bd) {
      const sg = Math.sign(q || 1);
      bd = out;
      best = { x: p.a[0] + t[0] * s + n[0] * sg * p.w / 2, z: p.a[1] + t[1] * s + n[1] * sg * p.w / 2, nx: n[0] * sg, nz: n[1] * sg, h: WL + p.h + 0.03, boat: null };
    }
  }
  for (const b of fleet) {
    if (b.hidden || b.npc || !canUse(b) || !(b.anchored || b.moor || b === B) || freeboard(b) > 1.3) continue;
    const f = [Math.sin(b.hdg), -Math.cos(b.hdg)], sd = [Math.cos(b.hdg), Math.sin(b.hdg)], dx = FOOT.x - b.x, dz = FOOT.z - b.z;
    const al = dx * f[0] + dz * f[1], lat = dx * sd[0] + dz * sd[1];
    if (al < -b.def.stern * 0.6 || al > b.def.bow * 0.6) continue;
    const out = Math.abs(lat) - b.def.beam;
    if (out > -0.3 && out < bd) {
      const sg = Math.sign(lat || 1);
      bd = out;
      best = { x: b.x + f[0] * al + sd[0] * sg * b.def.beam, z: b.z + f[1] * al + sd[1] * sg * b.def.beam, nx: sd[0] * sg, nz: sd[1] * sg, h: WL + freeboard(b), boat: b };
    }
  }
  return best;
}
export function climbOut(): string | null {
  const c = climbTarget();
  if (!c) return 'Vyliezť sa dá pri hrane mola alebo pri boku nízkej lode.';
  Object.assign(C, c);
  FOOT.hdg = Math.atan2(-c.nx, c.nz);
  FOOT.spd = 0;
  mode = 'climb';
  mt = 0;
  return null;
}
const CL_PULL = 0.9, CL_KNEE = 0.75, CL_UP = 1.6;

// ---------- pohyb ----------

let camH = 0;
/**
 * pohyb: (mx, my) = smer z ovládača vzhľadom na kameru (my > 0 = od kamery), dĺžka 0..1; run = beh / rýchlejšie plávanie
 */
export function walkUpdate(dt: number, mx: number, my: number, run: boolean): void {
  if (!FOOT.on) return;
  mt += dt;
  if (mode === 'jump') { jumpUpdate(dt); return; }
  if (mode === 'climb') { climbUpdate(); return; }
  const mag = Math.min(1, Math.hypot(mx, my));
  const swim = mode === 'swim';
  let want = 0;
  if (mag > 0.12) {
    if (swim) want = run || mag > 0.92 ? SWIM_FAST : SWIM * clamp((mag - 0.12) / 0.6, 0.3, 1);
    else want = run || mag > 0.92 ? RUN : WALK * clamp((mag - 0.12) / 0.6, 0.35, 1);
  }
  // do kopca pomalšie, z prudkého kopca opatrnejšie
  if (!swim && want > 0) {
    const g = gradeAt([Math.sin(FOOT.hdg), -Math.cos(FOOT.hdg)]);
    want *= clamp(1 - 0.55 * Math.max(0, g) - 0.3 * Math.max(0, -g - 0.35), 0.45, 1);
  }
  // brodenie: vo vode nad kolená sa ide pomaly
  if (!swim && FOOT.y < WL - 0.3) want = Math.min(want, WADE);
  // smer pohybu vo svete: kamera pozerá v smere camH + camYaw
  const ya = camH + G.camYaw;
  let fwdIn = 0;
  if (want > 0) {
    fwdIn = my / Math.max(1e-6, Math.hypot(mx, my));
    const fx = Math.sin(ya), fz = -Math.cos(ya), rx = Math.cos(ya), rz = Math.sin(ya);
    const dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const h = Math.atan2(dx, -dz);
    // otáčanie: na mieste a pomaly rýchlejšie, v behu pomalší oblúk; pri otočke dozadu v behu najprv pribrzdí
    const dA = wrapA(h - FOOT.hdg), rate = swim ? 3 : FOOT.spd < 0.5 ? 6 : clamp(9 - FOOT.spd, 4.5, 8);
    if (!swim && Math.abs(dA) > 2 && FOOT.spd > WALK) want = Math.min(want, WALK);
    FOOT.hdg += clamp(dA, -dt * rate, dt * rate);
  }
  turnV += (wrapA(FOOT.hdg - prevHdg) / Math.max(dt, 1e-3) - turnV) * Math.min(1, dt * 10);
  prevHdg = FOOT.hdg;
  // rozbeh / zastavenie
  const acc = swim ? (want > FOOT.spd ? 1.2 : 1.5) : want > FOOT.spd ? 4 : 7;
  FOOT.spd += clamp(want - FOOT.spd, -acc * dt, acc * dt);
  if (FOOT.spd > 0.01) {
    const step = FOOT.spd * dt, f = [Math.sin(FOOT.hdg), -Math.cos(FOOT.hdg)];
    const mv = swim ? swimMove : tryMove;
    // skús priamo, inak kĺzanie pozdĺž prekážky (len x alebo len z)
    const ax = Math.abs(f[0]) > 0.25 ? f[0] * step : 0, az = Math.abs(f[1]) > 0.25 ? f[1] * step : 0;
    const moved = mv(f[0] * step, f[1] * step) || mv(ax, 0) || mv(0, az);
    if (!moved) {
      FOOT.spd = Math.min(FOOT.spd, swim ? 0.3 : 0.6);
      // z brehu / brodenia do hlbokej vody = plávanie (z mola sa skáče)
      if (!swim && FOOT.y < WL + 0.8 && pierDeck(FOOT.x, FOOT.z, 0.3) === null && deepAhead(f)) {
        mode = 'swim';
        sink = Math.min(0, FOOT.y - (WL - 1.2));
      }
    }
  }
  if (mode === 'swim') {
    sink += (0 - sink) * Math.min(1, dt * 1.2);
    FOOT.y = WL - 1.2 + sink;
    // plytčina: postaví sa na dno
    if (depth(FOOT.x, FOOT.z) < WADE_D - 0.1) { mode = 'walk'; FOOT.y = surfaceAt(FOOT.x, FOOT.z) ?? WL - 1; }
  } else {
    const s = surfaceAt(FOOT.x, FOOT.z);
    // po teréne presne (inak na svahu nohy v zemi / nad zemou), schody (mólo) plynulo
    if (s !== null) FOOT.y = Math.abs(s - FOOT.y) < 0.25 ? s : FOOT.y + (s - FOOT.y) * Math.min(1, dt * 14);
  }
  // fáza krokov podľa prejdenej dráhy (dĺžka cyklu sa mení s podielom behu)
  if (mode === 'walk') {
    const cyc = CYC_W + (CYC_R - CYC_W) * runK(FOOT.spd);
    let rate = FOOT.spd / cyc;
    if (FOOT.spd < 0.3 && Math.abs(turnV) > 0.1) rate = Math.max(rate, 0.7); // prešľapovanie na mieste
    phase = (phase + rate * dt) % 1;
  }
  // kamera sa pomaly stáča za chrbát postavy (jej skutočný smer = camH + camYaw), len keď ide hráč dopredu –
  // pri chôdzi bokom/dozadu ostáva stáť (inak by sa smer „rovno“ stále otáčal a postava chodila do kruhu)
  if (FOOT.spd > 0.3 && fwdIn > 0.5)
    camH += wrapA(FOOT.hdg - (camH + G.camYaw)) * Math.min(1, dt * 0.9 * (fwdIn - 0.5) * 2 * Math.min(1.5, FOOT.spd / WALK));
}

function deepAhead(f: number[]): boolean {
  const x = FOOT.x + f[0] * 0.6, z = FOOT.z + f[1] * 0.6;
  return pierDeck(x, z) === null && groundH(x, z) < WL && depth(x, z) > WADE_D && !solidAt(x, z, R) && !inBoat(x, z, 0.4);
}

function tryMove(dx: number, dz: number): boolean {
  if (dx === 0 && dz === 0) return false;
  const x = FOOT.x + dx, z = FOOT.z + dz, L = Math.hypot(dx, dz);
  const s = surfaceAt(x, z);
  if (s === null) return false; // hlboká voda
  const ahead = surfaceAt(x + (dx / L) * LOOK, z + (dz / L) * LOOK);
  if (ahead === null) return false;
  // výšky sa porovnávajú s povrchom pod nohami, nie s vyhladenou výškou postavy (tá na svahu zaostávala a malý
  // krok za snímku vyzeral ako stena – postava sa zasekla alebo išla pomaly)
  const here = surfaceAt(FOOT.x, FOOT.z) ?? FOOT.y;
  const onPier = pierDeck(FOOT.x, FOOT.z, 0.3) !== null;
  const stepOk = onPier && ahead - here < 0.7; // z mola na breh sa dá vystúpiť o schod
  if (s - here > 0.35 && !stepOk) return false; // schod / hrana
  if ((ahead - here) / (L + LOOK) > MAX_GRADE && !stepOk) return false; // príliš strmý svah hore
  // do plytkej vody: z mola sa neschádza (skáče sa), z brehu áno – len nie z vysokého zrázu
  const drop = here - s;
  if (s < WL && drop > 0.15 && (onPier || drop > 0.9)) return false;
  if (solidAt(x, z, R) || (s < WL && inBoat(x, z, 0.3))) return false;
  FOOT.x = x;
  FOOT.z = z;
  return true;
}

/** sklon povrchu v smere f (kladný = do kopca) */
function gradeAt(f: number[]): number {
  const a = surfaceAt(FOOT.x, FOOT.z), b = surfaceAt(FOOT.x + f[0] * 0.8, FOOT.z + f[1] * 0.8);
  return a === null || b === null ? 0 : (b - a) / 0.8;
}

function swimMove(dx: number, dz: number): boolean {
  if (dx === 0 && dz === 0) return false;
  const x = FOOT.x + dx, z = FOOT.z + dz;
  if (groundH(x, z) > WL + 0.12 && depth(x, z) === 0 && surfaceAt(x, z) !== null && surfaceAt(x, z)! > WL + 0.3) return false; // vysoký breh
  if (pierDeck(x, z, 0.35) !== null || inBoat(x, z, 0.35) || solidAt(x, z, R)) return false;
  FOOT.x = x;
  FOOT.z = z;
  return true;
}

function jumpUpdate(dt: number) {
  const t = mt - J_PREP;
  if (t < 0) { FOOT.y = J.y; jumpPelvis = 0; return; }
  // let po parabole (panva), dopad do vody = šplech, ponorenie a plávanie
  FOOT.x = J.x + J.dx * J_VX * t;
  FOOT.z = J.z + J.dz * J_VX * t;
  const py = J.y + HIP + J_VY * t - 0.5 * GRAV * t * t;
  jumpPelvis = py;
  FOOT.y = py - HIP;
  if (py < WL + 0.1 && t > 0.1) {
    shot('splash', 0.9, 0.85);
    mode = 'swim';
    sink = -0.9;
    FOOT.spd = 0.4;
    FOOT.y = WL - 1.2 + sink;
  }
  void dt;
}

function climbUpdate() {
  const T = mt;
  if (C.boat && T > CL_PULL + CL_KNEE) {
    // na loď: po vytiahnutí sa hráč ocitne na palube
    const b = C.boat;
    endWalk();
    if (b !== B) setActive(b);
    return;
  }
  if (T > CL_PULL + CL_KNEE + CL_UP) {
    mode = 'walk';
    FOOT.x = C.x - C.nx * 0.55; FOOT.z = C.z - C.nz * 0.55;
    FOOT.y = surfaceAt(FOOT.x, FOOT.z) ?? C.h;
  }
}

// ---------- póza postavy ----------

const _f = [0, 0, 0], _a = new THREE.Vector3(), _p = new THREE.Vector3();
/** spoločná fáza chôdze a behu 0..1 */
let phase = 0;
/** uhlová rýchlosť otáčania postavy [rad/s] (na mieste prešľapuje, v behu sa nakloní) a pokles panvy na svahu */
let turnV = 0, prevHdg = 0, pelvDrop = 0;
const _fw = new THREE.Vector3(), _ft = new THREE.Vector3(), _kn = new THREE.Vector3();
/** chodidlá na svahu: nižšia noha dosadne, panva klesne, vyššia sa pokrčí (IK na dvoch kostiach) */
function feetOnGround(hip: number, R3: number[]) {
  const m = me!;
  const fx = R3[2], fz = R3[8];
  const dh: number[] = [];
  for (const sd of ['L', 'R']) { m.world(sd + ' Foot', _ft); dh.push(clamp((surfaceAt(_ft.x, _ft.z) ?? FOOT.y) - FOOT.y, -0.25, 0.25)); }
  // panva klesne len o toľko, aby nižšia noha dosiahla zem (max. 15 cm)
  const want = clamp(Math.min(dh[0], dh[1], 0), -0.15, 0);
  pelvDrop += (want - pelvDrop) * 0.2;
  if (Math.abs(pelvDrop) < 0.005 && Math.abs(dh[0]) < 0.02 && Math.abs(dh[1]) < 0.02) return;
  m.place([FOOT.x, FOOT.y + hip + pelvDrop, FOOT.z], R3);
  ['L', 'R'].forEach((sd, i) => {
    m.world(sd + ' Foot', _ft);
    // len noha na zemi (v animácii nízko); noha vo vzduchu ostáva, ako ju animácia nesie
    const h = _ft.y - (FOOT.y + pelvDrop);
    const st = clamp((0.2 - h) / 0.1, 0, 1);
    const lift = (dh[i] - pelvDrop) * st;
    if (Math.abs(lift) < 0.01) return;
    _ft.y += lift;
    // koleno ostáva tam, kam ho ohýba animácia (mierne vpred)
    m.world(sd + ' Calf', _kn);
    _kn.x += fx * 0.4; _kn.z += fz * 0.4;
    m.reach((sd + ' leg') as 'L leg' | 'R leg', _ft, _kn);
  });
}
const W9 = () => [0, 0, 0, 0, 0, 0, 0, 0, 0];
/** podiel behu podľa rýchlosti (0 = chôdza, 1 = beh) */
function runK(v: number) { const k = clamp((v - WALK) / (RUN - WALK), 0, 1); return k * k * (3 - 2 * k); }
/** postava: poloha, smer a prelínanie animácií (volá main.ts pred kreslením) */
export function walkPose(): void {
  if (!me || !FOOT.on) return;
  _f[0] = Math.sin(FOOT.hdg); _f[2] = -Math.cos(FOOT.hdg);
  const R3 = faceR(_f), w = W9(), ts = [1, 1, 1, 1, 1, 1, 1, 1, 1];
  if (mode === 'walk') {
    const v = FOOT.spd;
    const wRun = runK(v), wWalk = 1 - wRun;
    const wIdle = clamp(1 - v / (WALK * 0.5), 0, 1);
    w[I_IDLE] = wIdle; w[I_WALK] = wWalk * (1 - wIdle); w[I_RUN] = wRun;
    // otáčanie na mieste: prešľapovanie (chôdza so slabou váhou)
    const tw = clamp(Math.abs(turnV) / 4, 0, 0.7) * wIdle;
    if (tw > 0.02) { w[I_WALK] = Math.max(w[I_WALK], tw); w[I_IDLE] *= 1 - tw * 0.6; }
    me.setLoco(w, ts);
    // chôdza aj beh v tej istej fáze, rýchlosť krokov = rýchlosť postavy
    me.locoAt(I_WALK, phase); me.locoAt(I_RUN, phase);
    const hip = me.hipHeight();
    me.place([FOOT.x, FOOT.y + hip + pelvDrop, FOOT.z], R3);
    feetOnGround(hip, R3);
    return;
  }
  const surf = WL + waveH(FOOT.x, FOOT.z);
  if (mode === 'swim') {
    // šliapanie vody (telo zvislo, hlava nad hladinou) ⇄ prsia (telo vodorovne tesne pod hladinou)
    const k = clamp(FOOT.spd / SWIM, 0, 1);
    w[I_TREAD] = 1 - k; w[I_SWIM] = k;
    ts[I_SWIM] = clamp(FOOT.spd / SWIM, 0.6, 1.4);
    me.setLoco(w, ts);
    me.place([FOOT.x, surf - 0.72 + k * 0.5 + sink, FOOT.z], R3);
    return;
  }
  if (mode === 'jump') {
    const t = mt;
    if (t < J_PREP) { w[I_JUMP] = 1; ts[I_JUMP] = 0; me.setLoco(w, ts); me.locoAt(I_JUMP, (t / J_PREP) * 0.45); me.place([FOOT.x, FOOT.y + me.hipHeight(), FOOT.z], R3); }
    else { w[I_AIR] = 1; me.setLoco(w, ts); me.place([FOOT.x, jumpPelvis, FOOT.z], R3); }
    return;
  }
  // vyliezanie
  const T = mt;
  if (T < CL_PULL + CL_KNEE) {
    const pull = T < CL_PULL, u = pull ? T / CL_PULL : (T - CL_PULL) / CL_KNEE, e = u * u * (3 - 2 * u);
    if (pull) { w[I_TREAD] = 1; ts[I_TREAD] = 0; me.setLoco(w, ts); me.locoAt(I_TREAD, 0.25); }
    else { w[I_CLIMB] = 1; ts[I_CLIMB] = 0; me.setLoco(w, ts); me.locoAt(I_CLIMB, me.ue ? UE_KNEE : 0.42); }
    // panva: z vody (hrudník pri hrane) → kľačanie na hrane
    const y0 = surf - 0.72, y1 = C.h - 0.55, y2 = C.h + 0.42;
    const off0 = 0.42, off1 = -0.3;
    const y = pull ? y0 + (y1 - y0) * e : y1 + (y2 - y1) * e, off = pull ? off0 : off0 + (off1 - off0) * e;
    FOOT.x = C.x + C.nx * off; FOOT.z = C.z + C.nz * off; FOOT.y = y - HIP;
    me.place([FOOT.x, y, FOOT.z], R3);
    // ruky na hrane (palce do strán), lakte von
    const sx = -C.nz, sz = C.nx; // doprava pri pohľade na hranu (pozerá proti C.n)
    for (const [limb, sg] of [['L arm', -1], ['R arm', 1]] as const) {
      _a.set(C.x - C.nx * 0.18 + sx * sg * 0.28, C.h + 0.04, C.z - C.nz * 0.18 + sz * sg * 0.28);
      _p.set(FOOT.x + sx * sg * 0.9 + C.nx * 0.4, y + 0.6, FOOT.z + sz * sg * 0.9 + C.nz * 0.4);
      if (pull || u < 0.7) me.reach(limb, _a, _p);
    }
    return;
  }
  // postavenie sa z podrepu na palube
  const u = clamp((T - CL_PULL - CL_KNEE) / CL_UP, 0, 1);
  w[I_UP] = 1; ts[I_UP] = 0;
  me.setLoco(w, ts);
  me.locoAt(I_UP, u * (me.ue ? 0.75 : 0.62));
  FOOT.x = C.x - C.nx * (0.3 + u * 0.25); FOOT.z = C.z - C.nz * (0.3 + u * 0.25); FOOT.y = C.h;
  me.place([FOOT.x, FOOT.y + me.hipHeight(), FOOT.z], R3);
}

/** kamera za chodcom / plavcom: vráti polohu a otočenie */
export function walkCam(dist0: number): { p: V3; R: M3; tgt: V3 } {
  const ya = camH + G.camYaw, pt = G.camPitch;
  const eye = G.camMode === 1, wet = mode === 'swim' || (mode === 'climb' && mt < CL_PULL);
  const tgt: V3 = [FOOT.x, wet ? WL + 0.35 : FOOT.y + (eye ? 1.62 : 1.45), FOOT.z];
  if (eye) {
    const f: V3 = [tgt[0] + Math.sin(ya) * 10, tgt[1] - Math.sin(pt) * 10, tgt[2] - Math.cos(ya) * 10];
    return { p: [tgt[0] + Math.sin(FOOT.hdg) * 0.15, Math.max(tgt[1], WL + 0.3), tgt[2] - Math.cos(FOOT.hdg) * 0.15], R: lookR(tgt, f), tgt };
  }
  const dist = G.camMode === 2 ? 40 * dist0 : (wet ? 4.5 : 5.5) * dist0;
  const p: V3 = [tgt[0] - Math.sin(ya) * Math.cos(pt) * dist, tgt[1] + Math.sin(pt) * dist, tgt[2] + Math.cos(ya) * Math.cos(pt) * dist];
  p[1] = Math.max(p[1], groundH(p[0], p[2]) + 0.6, WL + 0.7);
  return { p, R: lookR(p, tgt), tgt };
}

/** ladenie: postaviť chodca na miesto (window.orava.walk) */
export const walkDbg = {
  place(x: number, z: number, hdg: number, swim = false) {
    if (!FOOT.on) showMe();
    FOOT.x = x; FOOT.z = z; FOOT.y = surfaceAt(x, z) ?? WL - 1.2; FOOT.hdg = camH = hdg; FOOT.spd = 0;
    mode = swim ? 'swim' : 'walk'; sink = 0;
    G.camYaw = 0;
  },
  surfaceAt, boardTarget, climbTarget, pierJumpDir, jumpFromPier, climbOut, jumpFromBoat, step: walkUpdate, pose: walkPose,
  get mode() { return mode; },
  get me() { return me; },
};
