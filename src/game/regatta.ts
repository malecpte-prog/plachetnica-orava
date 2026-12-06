import { beep } from '../ui/audio';
import { say } from '../ui/messages';
import { maskAt } from '../world/data';
import { B, G } from './state';

export const reg = {
  on: false,
  marks: [] as [number, number][],
  names: [] as string[],
  idx: 0, t: 0, cd: 0, best: 0, len: 0,
};
try { reg.best = +(localStorage.getItem('oravaRegBest') || 0) || 0; } catch { /* bez úložiska */ }

export const fmtT = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function waterOK(x: number, z: number) {
  return maskAt(x, z) > 0.75 && maskAt(x + 30, z) > 0.6 && maskAt(x - 30, z) > 0.6 && maskAt(x, z + 30) > 0.6 && maskAt(x, z - 30) > 0.6;
}

/** trať proti vetru: návetrná bója tak ďaleko, ako to voda dovolí (350–1000 m) */
export function startRegatta(quiet = false): void {
  const th = (G.TW.dir * Math.PI) / 180, up = [Math.sin(th), -Math.cos(th)];
  let Ld = 0;
  for (let Lx = 1000; Lx >= 350; Lx -= 50) {
    let ok = true;
    for (let d = 40; d <= Lx + 60; d += 25) if (!waterOK(B.x + up[0] * d, B.z + up[1] * d)) { ok = false; break; }
    if (ok) { Ld = Lx; break; }
  }
  if (!Ld) {
    if (!quiet) say('Na regatu tu nie je dosť miesta proti vetru.\nPreplávaj na otvorenú vodu.', 4);
    return;
  }
  const m1: [number, number] = [B.x + up[0] * Ld, B.z + up[1] * Ld], m0: [number, number] = [B.x - up[0] * 60, B.z - up[1] * 60];
  Object.assign(reg, {
    on: true, marks: [m1, m0, m1, m0],
    names: ['návetrná bója', 'záveterná bója', 'návetrná bója', 'cieľ'],
    idx: 0, t: 0, cd: 10, len: Ld,
  });
  say('Regata: 2 okruhy proti vetru a späť (' + Ld + ' m).\nŠtart o 10 s.', 4);
}

export function cancelRegatta(): void {
  reg.on = false;
  say('Regata zrušená', 2);
}

export function regUpdate(dt: number): void {
  if (!reg.on) return;
  if (reg.cd > 0) {
    const p = Math.ceil(reg.cd);
    reg.cd -= dt;
    if (Math.ceil(reg.cd) !== p && p <= 5) beep(p <= 1 ? 1200 : 800, 0.15, 0.1);
    if (reg.cd <= 0) { say('ŠTART!', 1.5); beep(1400, 0.4, 0.15); }
    return;
  }
  reg.t += dt;
  const m = reg.marks[reg.idx];
  if (Math.hypot(B.x - m[0], B.z - m[1]) < 32) {
    beep(1000, 0.12, 0.1);
    reg.idx++;
    if (reg.idx >= reg.marks.length) {
      const tt = reg.t;
      let nb = '';
      if (!reg.best || tt < reg.best) {
        reg.best = tt;
        nb = '\nNový rekord!';
        try { localStorage.setItem('oravaRegBest', String(tt)); } catch { /* bez úložiska */ }
      }
      reg.on = false;
          say('Cieľ! Čas ' + fmtT(tt) + nb + '\nNovú regatu spustíš tlačidlom „Menu“.', 8);
    } else say('Bója! Ďalej: ' + reg.names[reg.idx], 2);
  }
}

/** štartové miesta regaty na otvorenej vode (kúsok južne od kotviska, potom väčšie plochy) */
const STARTS: [number, number][] = [[-2700, 500], [-3000, 600], [300, 1400], [1500, 2000], [-1100, 1100]];

/** postaví loď na štart a pripraví trať; loď ide s vetrom zboku s vytiahnutými plachtami */
export function regattaStart(): void {
  for (const [x, z] of STARTS) {
    B.x = x; B.z = z;
    startRegatta(true);
    if (reg.on) break;
  }
  if (!reg.on) { startRegatta(); return; }
  const th = (G.TW.dir * Math.PI) / 180;
  B.hdg = th + Math.PI / 2;
  B.anchored = false;
  B.sailsUp = true; B.sailUp = 1;
  B.u = 2; B.v = 0; B.r = 0; B.rudTarget = 0; B.heel = 0;
  B.main = 0.5; B.head = 0.5;
}
