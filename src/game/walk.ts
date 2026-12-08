import * as THREE from 'three';
import { clamp, lookR, wrapA, type M3, type V3 } from '../core/math';
import { WL, groundH } from '../world/data';
import { Person, faceR, peopleReady, type Avatar } from '../world/people';
import { PIERS, pierFrame } from './harbors';
import { solidAt } from './solids';
import { B, FOOT, G, fleet, setActive, type Boat } from './state';
import { reg } from './regatta';
import { tour } from './tour';
import { canUse } from './career';

/*
 * Chôdza po pevnine: hráč vystúpi z priviazanej lode na mólo a chodí po móle, brehu a ostrove.
 * Povrch = paluba mola, alebo terén nad hladinou (DMR); voda, budovy, kmene stromov a príliš strmý svah zastavia.
 * Postava (Rocketbox) prelína státie / chôdzu / beh podľa rýchlosti, panva sa vyráta tak, aby nižšia noha stála na zemi.
 */
// rýchlosti [m/s]; animácia Rocketbox ide pri rýchlosti prehrávania 1 chôdzou 1,05 m/s a behom 3,0 m/s (zmerané na chodidle)
const WALK = 1.35, RUN = 3.6, R = 0.28, WALK_A = 1.05, RUN_A = 3.0;
let me: Person | null = null;
let scene: THREE.Scene | null = null;
const AVATAR: Avatar = 'Sports_Male_04';

export function initWalk(sc: THREE.Scene): void { scene = sc; }

/** výška paluby mola v bode (x, z), alebo null */
function pierDeck(x: number, z: number, pad = 0): number | null {
  for (const p of PIERS) {
    const { t, n, L } = pierFrame(p), rx = x - p.a[0], rz = z - p.a[1];
    const s = rx * t[0] + rz * t[1], q = rx * n[0] + rz * n[1];
    // konce trochu presahujú (spoj mól v tvare T, lávka), boky sú o kúsok užšie
    if (s > -0.4 - pad && s < L + 0.4 + pad && Math.abs(q) < p.w / 2 - 0.12 + pad) return WL + p.h + 0.03;
  }
  return null;
}
/** povrch pod nohami: výška, alebo null = voda */
export function surfaceAt(x: number, z: number): number | null {
  const d = pierDeck(x, z), g = groundH(x, z);
  if (d !== null) return Math.max(d, g);
  return g > WL + 0.12 ? g : null;
}

/** dá sa vystúpiť? (loď priviazaná pri móle, nie v regate ani počas výhliadkovej plavby) */
export function canLeave(): boolean {
  return G.state !== 'title' && !FOOT.on && G.mode !== 'regatta' && !reg.on && !tour.on && !!B.moor?.tied && peopleReady();
}

/** loď, na ktorú sa dá nastúpiť (hráč stojí na móle vedľa nej) */
export function boardTarget(): Boat | null {
  if (!FOOT.on) return null;
  let best: Boat | null = null, bd = 1e9;
  for (const b of fleet) {
    if (b.hidden || b.npc || !canUse(b) || !(b.moor?.tied || b === B)) continue;
    const f = [Math.sin(b.hdg), -Math.cos(b.hdg)], dx = FOOT.x - b.x, dz = FOOT.z - b.z;
    const al = dx * f[0] + dz * f[1], lat = Math.abs(dx * f[1] - dz * f[0]);
    if (al < -b.def.stern - 1 || al > b.def.bow + 1 || lat > b.def.beam + 2.2) continue;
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
  FOOT.spd = 0;
  FOOT.on = true;
  camH = FOOT.hdg;
  if (!me && scene) {
    me = new Person(AVATAR, true).locomotion();
    scene.add(me.root);
  }
  if (me) me.root.visible = true;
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
  if (me) me.root.visible = false;
}

let camH = 0;
/**
 * pohyb: (mx, my) = smer z ovládača vzhľadom na kameru (my > 0 = od kamery), dĺžka 0..1; run = beh
 */
export function walkUpdate(dt: number, mx: number, my: number, run: boolean): void {
  if (!FOOT.on) return;
  const mag = Math.min(1, Math.hypot(mx, my));
  let want = 0;
  if (mag > 0.12) want = run || mag > 0.92 ? RUN : WALK * clamp((mag - 0.12) / 0.6, 0.35, 1);
  // smer pohybu vo svete: kamera pozerá v smere camH + camYaw
  const ya = camH + G.camYaw;
  if (want > 0) {
    const fx = Math.sin(ya), fz = -Math.cos(ya), rx = Math.cos(ya), rz = Math.sin(ya);
    const dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const h = Math.atan2(dx, -dz);
    FOOT.hdg += clamp(wrapA(h - FOOT.hdg), -dt * 9, dt * 9);
  }
  // rozbeh / zastavenie
  const acc = want > FOOT.spd ? 4 : 7;
  FOOT.spd += clamp(want - FOOT.spd, -acc * dt, acc * dt);
  if (FOOT.spd > 0.01) {
    const step = FOOT.spd * dt, f = [Math.sin(FOOT.hdg), -Math.cos(FOOT.hdg)];
    // skús priamo, inak kĺzanie pozdĺž prekážky (len x alebo len z)
    const ax = Math.abs(f[0]) > 0.25 ? f[0] * step : 0, az = Math.abs(f[1]) > 0.25 ? f[1] * step : 0;
    const moved = tryMove(f[0] * step, f[1] * step) || tryMove(ax, 0) || tryMove(0, az);
    if (!moved) FOOT.spd = Math.min(FOOT.spd, 0.6);
  }
  const s = surfaceAt(FOOT.x, FOOT.z);
  if (s !== null) FOOT.y += (s - FOOT.y) * Math.min(1, dt * 14);
  // kamera sa pomaly stáča za chôdzou (ťahanie prstom ju otočí hneď)
  if (FOOT.spd > 0.3) camH += wrapA(FOOT.hdg - camH) * Math.min(1, dt * 0.9 * (FOOT.spd / WALK));
}

function tryMove(dx: number, dz: number): boolean {
  if (dx === 0 && dz === 0) return false;
  const x = FOOT.x + dx, z = FOOT.z + dz, L = Math.hypot(dx, dz);
  const s = surfaceAt(x, z);
  if (s === null) return false; // voda
  const ahead = surfaceAt(x + (dx / L) * 0.25, z + (dz / L) * 0.25);
  if (ahead === null) return false;
  // strmý svah hore (z mola na breh sa dá vystúpiť o schod)
  const rise = (s - FOOT.y) / L;
  if (rise > 1.1 && !(pierDeck(FOOT.x, FOOT.z, 0.3) !== null && s - FOOT.y < 0.7)) return false;
  if (solidAt(x, z, R)) return false;
  FOOT.x = x;
  FOOT.z = z;
  return true;
}

const _f = [0, 0, 0];
let prevRun = 0;
/** postava: poloha, smer a prelínanie animácií (volá main.ts pred kreslením) */
export function walkPose(): void {
  if (!me || !FOOT.on) return;
  const v = FOOT.spd;
  const wWalk = v < WALK ? clamp(v / WALK, 0, 1) : clamp(1 - (v - WALK) / (RUN - WALK), 0, 1);
  const wRun = v > WALK ? clamp((v - WALK) / (RUN - WALK), 0, 1) : 0;
  const wIdle = clamp(1 - v / (WALK * 0.6), 0, 1);
  // prechod chôdza ⇄ beh: druhá animácia začne v tej istej fáze kroku
  if (wRun > 0 && prevRun === 0) me.syncLoco(1, 2);
  if (wRun < 1 && prevRun === 1) me.syncLoco(2, 1);
  prevRun = wRun;
  // chôdza v pomere k rýchlosti (nohy sa nekĺžu), beh podobne
  me.setLoco([wIdle, wWalk * (1 - wIdle * 0.5), wRun], [1, clamp(v / WALK_A, 0.5, 1.35), clamp(v / RUN_A, 0.7, 1.25)]);
  _f[0] = Math.sin(FOOT.hdg); _f[2] = -Math.cos(FOOT.hdg);
  const hip = me.hipHeight();
  me.place([FOOT.x, FOOT.y + hip, FOOT.z], faceR(_f));
}

/** kamera za chodcom: vráti polohu a otočenie */
export function walkCam(dist0: number): { p: V3; R: M3; tgt: V3 } {
  const ya = camH + G.camYaw, pt = G.camPitch;
  const eye = G.camMode === 1;
  const tgt: V3 = [FOOT.x, FOOT.y + (eye ? 1.62 : 1.45), FOOT.z];
  if (eye) {
    const f: V3 = [tgt[0] + Math.sin(ya) * 10, tgt[1] - Math.sin(pt) * 10, tgt[2] - Math.cos(ya) * 10];
    return { p: [tgt[0] + Math.sin(FOOT.hdg) * 0.15, tgt[1], tgt[2] - Math.cos(FOOT.hdg) * 0.15], R: lookR(tgt, f), tgt };
  }
  const dist = G.camMode === 2 ? 40 * dist0 : 5.5 * dist0;
  const p: V3 = [tgt[0] - Math.sin(ya) * Math.cos(pt) * dist, tgt[1] + Math.sin(pt) * dist, tgt[2] + Math.cos(ya) * Math.cos(pt) * dist];
  p[1] = Math.max(p[1], groundH(p[0], p[2]) + 0.6, WL + 0.6);
  return { p, R: lookR(p, tgt), tgt };
}

/** ladenie: postaviť chodca na miesto (window.orava.walk) */
export const walkDbg = {
  place(x: number, z: number, hdg: number) {
    FOOT.x = x; FOOT.z = z; FOOT.y = surfaceAt(x, z) ?? WL; FOOT.hdg = camH = hdg; FOOT.spd = 0;
    G.camYaw = 0;
  },
  surfaceAt, boardTarget,
  get me() { return me; },
};
