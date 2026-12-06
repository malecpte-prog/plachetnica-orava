import { wrapA } from '../core/math';
import { say } from '../ui/messages';
import { beep } from '../ui/audio';
import { maskAt } from '../world/data';
import { jobTarget, job } from './career';
import { HARBORS } from './harbors';
import { BEAT, RUN, finIdx, reg, sdOf } from './regatta';
import { B, G } from './state';
import { tour, tourTargetPos } from './tour';

/*
 * Navigačný pomocník: cieľ plavby (bója regaty, štartová čiara, cieľ úlohy, výhliadková plavba,
 * alebo ručne zvolený bod na mape) a výpočty pre prístroje – smer a vzdialenosť, rýchlosť k cieľu (VMC),
 * odhad času, typ úseku (proti vetru / po vetre / zboku) a layline: dá sa cieľ dosiahnuť na tomto boku,
 * alebo je čas na obrat (proti vetru) / prehodenie (po vetre).
 */
export type NavKind = 'mark' | 'line' | 'buoy' | 'port' | 'manual';
export interface NavTarget { x: number; z: number; name: string; kind: NavKind }

/** kde kresliť layline: v priestore (na vode), v mape, oboje, nikde */
export type LayShow = 'both' | '3d' | 'map' | 'off';
export const LAY_NAME: Record<LayShow, string> = { both: 'na vode aj v mape', '3d': 'na vode', map: 'v mape', off: 'vypnuté' };
let lay0: LayShow = 'both';
try { const v = localStorage.getItem('orava.lay') as LayShow | null; if (v && v in LAY_NAME) lay0 = v; } catch { /* bez úložiska */ }
export const navOpt = { lay: lay0 };
export function cycleLay(): void {
  const o: LayShow[] = ['both', '3d', 'map', 'off'];
  navOpt.lay = o[(o.indexOf(navOpt.lay) + 1) % o.length];
  try { localStorage.setItem('orava.lay', navOpt.lay); } catch { /* bez úložiska */ }
}
export const layIn = (w: '3d' | 'map') => navOpt.lay === 'both' || navOpt.lay === w;

/** ručne zvolený cieľ (voľná plavba, kariéra bez úlohy) */
export const nav = { manual: null as { x: number; z: number; name: string } | null };

/** dá sa teraz zvoliť vlastný cieľ? (nie počas pretekov, úlohy, výhliadkovej plavby) */
export function canManual(): boolean {
  return G.mode !== 'regatta' && !reg.on && !job.cur && !tour.on && !jobTarget();
}
/** ťuknutie na mapu: nastaví / zruší vlastný cieľ (prístav sa prichytí, súš nie) */
export function setManual(x: number, z: number, snapR: number): void {
  if (!canManual()) { say(reg.on ? 'Počas pretekov vedie prístroj k bójam trate.' : 'Počas úlohy vedie prístroj k cieľu úlohy.', 2.5); return; }
  const m = nav.manual;
  if (m && Math.hypot(m.x - x, m.z - z) < snapR) { nav.manual = null; say('Cieľ zrušený.', 1.5); return; }
  let best = -1, bd = Math.max(snapR, 120);
  HARBORS.forEach((h, i) => { const d = Math.hypot(h.x - x, h.z - z); if (d < bd) { bd = d; best = i; } });
  if (best >= 0) { const h = HARBORS[best]; nav.manual = { x: h.x, z: h.z, name: h.name }; }
  else if (maskAt(x, z) < 0.5) { say('Cieľ musí byť na vode (alebo ťukni na prístav).', 2); return; }
  else nav.manual = { x, z, name: 'vlastný cieľ' };
  beep(880, 0.08, 0.08);
  say('Cieľ: ' + nav.manual.name + '\nPrístroje ukazujú smer, vzdialenosť a kedy urobiť obrat. Zrušíš ho ťuknutím naň v mape.', 3.5);
}

/** aktuálny cieľ plavby (null = žiadny) */
export function navTarget(): NavTarget | null {
  if (reg.on && reg.me) {
    const me = reg.me;
    if (me.fin || me.dnf) return null;
    if (reg.cd > 0 || me.ocs) return { x: reg.Lc[0], z: reg.Lc[1], name: 'štartová čiara', kind: 'line' };
    const m = reg.marks[me.idx];
    return { x: m[0], z: m[1], name: reg.names[me.idx], kind: me.idx === finIdx() ? 'line' : 'mark' };
  }
  const jt = jobTarget();
  if (jt) return { x: jt.x, z: jt.z, name: jt.name, kind: jt.buoy ? 'buoy' : 'port' };
  if (tour.on && (tour.phase === 'out' || tour.phase === 'back')) { const t = tourTargetPos(); return { x: t.x, z: t.z, name: t.name, kind: 'port' }; }
  if (nav.manual && canManual()) return { ...nav.manual, kind: 'manual' };
  return null;
}

export interface NavInfo {
  t: NavTarget;
  dist: number;
  brg: number; // smer k cieľu (kurz) [rad]
  rel: number; // smer k cieľu voči prove [rad], + vpravo
  vmc: number; // rýchlosť k cieľu [m/s]
  eta: number; // odhad času [s] (0 = nevieme)
  leg: 'beat' | 'run' | 'reach' | 'motor';
  side: number; // +1 pravobok (vietor sprava), −1 ľavobok
  lay: 'fetch' | 'turn' | 'go'; // na dosah / obrat teraz / pokračuj
  left: number; // koľko metrov ešte po layline (pri 'go'; 0 = nevieme)
  hdgs: [number, number]; // kurzy na oboch bokoch (pravobok, ľavobok) pri križovaní / plavbe po vetre
  tgtTwa: number; // cieľový uhol k vetru na úseku (0 = zboku, nemá)
  start?: { left: number; ttl: number; burn: number; over: boolean }; // pred štartom
}

const TOL = 0.035;
/** výpočty pre prístroje; null = bez cieľa */
export function navInfo(): NavInfo | null {
  const t = navTarget();
  if (!t) return null;
  const dx = t.x - B.x, dz = t.z - B.z, dist = Math.hypot(dx, dz);
  const brg = Math.atan2(dx, -dz), rel = wrapA(brg - B.hdg);
  const f = [Math.sin(B.hdg), -Math.cos(B.hdg)], s = [Math.cos(B.hdg), Math.sin(B.hdg)];
  const vx = f[0] * B.u + s[0] * B.v, vz = f[1] * B.u + s[1] * B.v;
  const vmc = dist > 1 ? (vx * dx + vz * dz) / dist : 0;
  const twd = (G.TW.dir * Math.PI) / 180, side = wrapA(twd - B.hdg) >= 0 ? 1 : -1;
  const beat = BEAT[B.type] ?? 0.8, gRun = Math.PI - RUN;
  const relW = wrapA(brg - twd);
  let leg: NavInfo['leg'] = !B.def.sails || (B.def.motor === 'aux' && !B.sailsUp) || B.type === 'veslica' ? 'motor' : 'reach';
  let lay: NavInfo['lay'] = 'go', left = 0, tgtTwa = 0;
  let hdgs: [number, number] = [brg, brg];
  if (leg !== 'motor') {
    const up = Math.abs(relW) < beat, dn = Math.abs(relW) > RUN && (B.headsail === 'spi' || B.type === 'santamaria' || B.type === 'tp52');
    if (up || dn) {
      leg = up ? 'beat' : 'run';
      const axis = up ? twd : twd + Math.PI, g = up ? beat : gRun, k = up ? -1 : 1;
      const relA = wrapA(brg - axis);
      hdgs = [axis + k * g, axis - k * g];
      const m = k * side * relA; // > 0: cieľ je na strane, kam ideš
      if (m >= g - TOL) lay = 'fetch';
      else if (m <= -(g - TOL)) lay = 'turn';
      else {
        // vzdialenosť po terajšom boku k layline druhého boku: P + t·a = T − u·b
        const hc = hdgs[side > 0 ? 0 : 1], ho = hdgs[side > 0 ? 1 : 0];
        const ax = Math.sin(hc), az = -Math.cos(hc), bx = Math.sin(ho), bz = -Math.cos(ho);
        const det = ax * bz - az * bx;
        if (Math.abs(det) > 1e-3) { const tt = (dx * bz - dz * bx) / det; if (tt > 0) left = tt; }
      }
      tgtTwa = up ? beat : RUN;
    }
  }
  // odhad času: pri križovaní zložka rýchlosti po osi, inak VMC
  const sp = Math.hypot(vx, vz);
  let eta = 0;
  if (leg === 'beat' || leg === 'run') {
    const g = leg === 'beat' ? beat : gRun, vAx = sp * Math.cos(g), relA = wrapA(brg - (leg === 'beat' ? twd : twd + Math.PI));
    if (vAx > 0.2) eta = (dist * Math.cos(relA)) / vAx + (dist * Math.abs(Math.sin(relA))) / Math.max(0.3, sp * Math.sin(g)) * 0.5;
  } else if (vmc > 0.2) eta = dist / vmc;
  const out: NavInfo = { t, dist, brg, rel, vmc, eta, leg, side, lay, left, hdgs, tgtTwa };
  if (reg.on && reg.me && reg.cd > 0) {
    const sd = sdOf(B), lft = Math.max(0, -sd), vl = vx * reg.up[0] + vz * reg.up[1];
    const ttl = sd < 0 && vl > 0.3 ? lft / vl : 0;
    out.start = { left: lft, ttl, burn: ttl ? reg.cd - ttl : 0, over: sd >= 0 };
  }
  return out;
}

/** ručný cieľ dosiahnutý → zruší sa (volá sa raz za snímok) */
export function navUpdate(): void {
  const m = nav.manual;
  if (!m || !canManual() || G.state === 'title') return;
  if (Math.hypot(m.x - B.x, m.z - B.z) < (m.name === 'vlastný cieľ' ? 30 : 60)) {
    nav.manual = null;
    beep(1100, 0.15, 0.1);
    say('Cieľ dosiahnutý: ' + m.name, 2.5);
  }
}
