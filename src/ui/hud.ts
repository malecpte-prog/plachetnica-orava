import { clamp, wrapA } from '../core/math';
import { B, FOOT, G, KN } from '../game/state';
import { BEAT, RUN, finIdx, fmtT, reg, sdOf, standings } from '../game/regatta';
import { layIn, navInfo, navUpdate, type NavInfo } from '../game/nav';
import { BOARD_S, STOP_S, tour, tourTargetPos } from '../game/tour';
import { alarm, flash, job, radio } from '../game/career';
import { WX, clockText } from '../game/weather';
import { RPM, polarSpeed } from '../game/physics';
import { TANK, fuelRate, trimOpt } from '../game/fuel';
import { WL } from '../world/data';
import { drawMap, initChart } from './chart';
import { TILLER, UI, mmRect, steerKind } from './layout';
import { WHEEL_TURN, joyR } from './input';
import { drawCarrack } from './carrackUi';

// Prístroje v kokpite, šoty, kormidlo, regata a minimapa – kreslené na 2D plátno nad 3D scénou.
let c2: CanvasRenderingContext2D;

export function initHud(ov: HTMLCanvasElement): void {
  c2 = ov.getContext('2d')!;
  initChart();
}

function txt(t: string, x: number, y: number, sz: number, col: string, al: CanvasTextAlign = 'center', wt = 600) {
  c2.font = wt + ' ' + sz + 'px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  c2.fillStyle = col;
  c2.textAlign = al;
  c2.textBaseline = 'middle';
  c2.fillText(t, x, y);
}
function dialBg(x: number, y: number, r: number) {
  c2.beginPath();
  c2.arc(x, y, r, 0, 7);
  c2.fillStyle = 'rgba(8,14,18,.85)';
  c2.fill();
  c2.lineWidth = Math.max(2, r * 0.07);
  c2.strokeStyle = '#4a545c';
  c2.stroke();
}

const minimap = () => drawMap(c2);

/** project: svet → obrazovka (null = za kamerou) */
export function hud(project: (p: number[]) => [number, number] | null): void {
  const { W, H, dprO } = UI;
  c2.setTransform(dprO, 0, 0, dprO, 0, 0);
  c2.clearRect(0, 0, W, H);
  if (G.state === 'title') { minimap(); clock(); return; }
  if (FOOT.on) { minimap(); clock(); joystick(); return; }
  const y0 = H - UI.panelH, d = UI.d, r = d / 2, cy = y0 + UI.panelH / 2;
  const g = c2.createLinearGradient(0, y0, 0, H);
  g.addColorStop(0, 'rgba(10,16,20,0)');
  g.addColorStop(0.35, 'rgba(10,16,20,.55)');
  g.addColorStop(1, 'rgba(10,16,20,.8)');
  c2.fillStyle = g;
  c2.fillRect(UI.px0 - 20, y0, UI.px1 - UI.px0 + 40, UI.panelH);
  const gap = (UI.px1 - UI.px0 - 4.3 * d) / 5;
  navUpdate();
  const ni = navInfo();
  const xs = [UI.px0 + gap + r, UI.px0 + gap * 2 + d + r, UI.px0 + gap * 3 + d * 2 + r, UI.px0 + gap * 4 + d * 3 + d * 0.65];

  // Santa María: dobové prístroje (pohyb, vietor, kompas s cieľom), nie jachtárske
  if (B.type === 'santamaria') carrackInstr(xs, cy, r, y0, ni);
  // rýchlomer
  else {
    const x = xs[0];
    dialBg(x, cy, r);
    const kn = Math.abs(B.u) * KN, a0 = Math.PI * 0.75, sp = Math.PI * 1.5, vmax = B.def.dialMax;
    c2.strokeStyle = '#d8dde0';
    for (let v = 0; v <= 12; v++) {
      const a = a0 + (v / 12) * sp, bg = v % 2 === 0;
      c2.lineWidth = bg ? 2 : 1;
      c2.beginPath();
      c2.moveTo(x + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
      c2.lineTo(x + Math.cos(a) * r * (bg ? 0.7 : 0.78), cy + Math.sin(a) * r * (bg ? 0.7 : 0.78));
      c2.stroke();
      if (bg && v % 4 === 0) txt(String((v * vmax) / 12), x + Math.cos(a) * r * 0.52, cy + Math.sin(a) * r * 0.52, Math.max(8, r * 0.17), '#cfd6da');
    }
    const a = a0 + (clamp(kn, 0, vmax) / vmax) * sp;
    c2.strokeStyle = '#ffd23f';
    c2.lineWidth = Math.max(2, r * 0.06);
    c2.beginPath();
    c2.moveTo(x, cy);
    c2.lineTo(x + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    c2.stroke();
    // druhá ručička: rýchlosť k cieľu (VMC), bez cieľa VMG proti / po vetre
    const vk = (ni ? ni.vmc : Math.abs(G.vmg)) * KN, av = a0 + (clamp(vk, 0, vmax) / vmax) * sp;
    c2.strokeStyle = '#4fd2ff';
    c2.lineWidth = Math.max(2, r * 0.05);
    c2.beginPath();
    c2.moveTo(x + Math.cos(av) * r * 0.5, cy + Math.sin(av) * r * 0.5);
    c2.lineTo(x + Math.cos(av) * r * 0.86, cy + Math.sin(av) * r * 0.86);
    c2.stroke();
    // TP52: cieľová rýchlosť podľa poláry pri terajšom uhle a sile vetra (zelený trojuholník) a percentá
    if (B.type === 'tp52' && B.sailsUp) {
      const twa0 = wrapA((G.TW.dir * Math.PI) / 180 - B.hdg), spi = B.headsail === 'spi' && B.headUp > 0.5;
      const tk = polarSpeed(B.type, twa0, G.TW.spd, spi) * KN, at = a0 + (clamp(tk, 0, vmax) / vmax) * sp;
      if (tk > 0.5) {
        const pc = Math.round((kn / tk) * 100), col = pc >= 97 ? '#7dff9a' : pc >= 90 ? '#ffd23f' : '#ff8a78';
        const tx = x + Math.cos(at) * r * 0.9, ty = cy + Math.sin(at) * r * 0.9;
        c2.fillStyle = '#7dff9a';
        c2.beginPath();
        c2.moveTo(x + Math.cos(at) * r * 0.74, cy + Math.sin(at) * r * 0.74);
        c2.lineTo(tx + Math.cos(at + Math.PI / 2) * r * 0.08, ty + Math.sin(at + Math.PI / 2) * r * 0.08);
        c2.lineTo(tx - Math.cos(at + Math.PI / 2) * r * 0.08, ty - Math.sin(at + Math.PI / 2) * r * 0.08);
        c2.fill();
        txt('polára ' + tk.toFixed(1) + ' kn', x - r * 0.08, y0 + 8, Math.max(9, r * 0.15), '#7dff9a', 'right', 700);
        txt(' · ' + pc + ' %', x - r * 0.08, y0 + 8, Math.max(9, r * 0.15), col, 'left', 800);
      }
    }
    txt(kn.toFixed(1), x, cy + r * 0.36, Math.max(11, r * 0.3), '#fff', 'center', 800);
    txt((ni ? 'VMC ' : 'VMG ') + vk.toFixed(1), x, cy + r * 0.62, Math.max(8, r * 0.15), '#4fd2ff', 'center', 700);
  }
  // motorové lode: otáčkomer namiesto ukazovateľa vetra
  const motorMode = B.def.motor === 'aux' && !B.sailsUp;
  if (B.type === 'santamaria') { /* vyššie */ }
  else if ((!B.def.sails || motorMode) && B.type !== 'veslica') tacho(xs[1], cy, r, y0);
  // ukazovateľ vetra
  else {
    const x = xs[1];
    dialBg(x, cy, r);
    c2.lineWidth = r * 0.1;
    for (const [s, col] of [[1, '#3fbf55'], [-1, '#e0453a']] as const) {
      c2.strokeStyle = col;
      c2.beginPath();
      c2.arc(x, cy, r * 0.86, -Math.PI / 2 + s * 0.35, -Math.PI / 2 + s * 1.05, s < 0);
      c2.stroke();
    }
    c2.strokeStyle = 'rgba(255,255,255,.5)';
    c2.lineWidth = 1;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      c2.beginPath();
      c2.moveTo(x + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      c2.lineTo(x + Math.cos(a) * r * (i % 9 ? 0.88 : 0.8), cy + Math.sin(a) * r * (i % 9 ? 0.88 : 0.8));
      c2.stroke();
    }
    c2.fillStyle = '#d9dfe3';
    c2.beginPath();
    c2.moveTo(x, cy - r * 0.42);
    c2.quadraticCurveTo(x + r * 0.2, cy - r * 0.05, x + r * 0.13, cy + r * 0.36);
    c2.lineTo(x - r * 0.13, cy + r * 0.36);
    c2.quadraticCurveTo(x - r * 0.2, cy - r * 0.05, x, cy - r * 0.42);
    c2.fill();
    const arrow = (ang: number, col: string, l: number) => {
      const a = -Math.PI / 2 + ang, ex = x + Math.cos(a) * r * 0.92, ey = cy + Math.sin(a) * r * 0.92;
      const ix = x + Math.cos(a) * r * (0.92 - l), iy = cy + Math.sin(a) * r * (0.92 - l);
      c2.strokeStyle = col;
      c2.lineWidth = Math.max(2.5, r * 0.07);
      c2.beginPath(); c2.moveTo(ex, ey); c2.lineTo(ix, iy); c2.stroke();
      c2.fillStyle = col;
      c2.beginPath();
      c2.moveTo(ix, iy);
      c2.lineTo(ix + Math.cos(a + 2.6) * r * 0.14, iy + Math.sin(a + 2.6) * r * 0.14);
      c2.lineTo(ix + Math.cos(a - 2.6) * r * 0.14, iy + Math.sin(a - 2.6) * r * 0.14);
      c2.fill();
    };
    const twa = wrapA((G.TW.dir * Math.PI) / 180 - B.hdg), atwa = Math.abs(twa);
    windDialNav(x, cy, r, twa, ni);
    arrow(twa, 'rgba(255,255,255,.55)', 0.3);
    arrow(B.AW.a, '#ffd23f', 0.42);
    txt(Math.round((Math.abs(B.AW.a) * 180) / Math.PI) + '°', x, cy - r * 0.6, Math.max(8, r * 0.15), '#ffd23f', 'center', 700);
    // cieľový uhol k vetru: ostri / odpadni
    const tgt = ni && ni.tgtTwa ? ni.tgtTwa : !ni && atwa < 1.35 ? BEAT[B.type] ?? 0.8 : !ni && atwa > 2.1 && B.headsail === 'spi' ? RUN : 0;
    if (tgt) {
      const diff = Math.round(((atwa - tgt) * 180) / Math.PI);
      const hint = Math.abs(diff) <= 3 ? 'uhol ✓' : diff > 0 ? 'ostri ' + diff + '°' : 'odpadni ' + -diff + '°';
      txt(hint, x, cy + r * 0.5, Math.max(8, r * 0.15), Math.abs(diff) <= 3 ? '#7dff9a' : '#ffd23f', 'center', 800);
    } else txt(Math.round((atwa * 180) / Math.PI) + '° ' + (twa >= 0 ? 'PB' : 'ĽB'), x, cy + r * 0.5, Math.max(8, r * 0.14), '#cfd6da', 'center', 700);
    clinometer(x, cy, r);
    txt('vietor ' + (G.TW.spd * KN).toFixed(0) + ' kn', x, y0 + 8, Math.max(9, r * 0.15), '#cfe6f5');
    // miestny vietor: náraz / útlm / závetrie a smer
    const tag = G.shelter < 0.8 ? ['závetrie', '#9fb4c0'] : G.gust > 0.4 ? ['náraz ▲', '#7dff9a'] : G.gust < -0.4 ? ['útlm ▼', '#ffb0a0'] : null;
    if (tag) txt(tag[0], x, y0 - 6, Math.max(9, r * 0.15), tag[1], 'center', 700);
  }
  // kompas s cieľom, layline a vetrom; hĺbkomer nad ním
  if (B.type !== 'santamaria') {
    const x = xs[2];
    compass(x, cy, r, ni);
    const dp = B.depth, low = dp < B.def.draft + 1;
    txt('hĺbka ' + (dp < 10 ? dp.toFixed(1) : Math.round(dp)) + ' m', x, y0 + 8, Math.max(9, r * 0.15), low ? '#ff8a78' : '#cfe6f5', 'center', low ? 800 : 600);
  }
  // MP Orava: prevodovka, výkon, kormidlo
  if (B.type === 'orava' || motorMode) shipPanel(xs[3] - d * 0.65, cy, d * 1.3, Math.min(r * 0.62, 26));
  // motorový čln: plyn, smer chodu, kĺzanie
  else if (B.type === 'veslica') rowPanel(xs[3] - d * 0.65, cy, d * 1.3, Math.min(r * 0.62, 26));
  else if (!B.def.sails) {
    const x0 = xs[3] - d * 0.65, w = d * 1.3, rowH = Math.min(r * 0.62, 26);
    c2.fillStyle = 'rgba(8,14,18,.85)';
    c2.fillRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    c2.strokeStyle = '#4a545c';
    c2.lineWidth = 2;
    c2.strokeRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    const bx = x0 + 8, bw = w - 16, top = cy - rowH * 1.6, fs = Math.max(8, rowH * 0.34), bh = rowH * 0.24;
    const row = (i: number) => top + rowH * (0.42 + i * 1.02);
    const bar = (y: number, v: number, col: string) => { c2.fillStyle = '#22292e'; c2.fillRect(bx, y, bw, bh); c2.fillStyle = col; c2.fillRect(bx, y, bw * clamp(v, 0, 1), bh); };
    // plyn a smer chodu
    const gear = B.anchored ? 'KOTVA' : B.moor ? 'PRI MÓLE' : B.fuel <= 0 ? 'BEZ PALIVA' : B.thr < -0.02 ? 'SPÄŤ' : B.thr > 0.02 ? 'VPRED' : 'NEUTRÁL';
    txt('PLYN', bx, row(0), fs, '#cfd6da', 'left', 700);
    txt(gear, bx + bw, row(0), fs, B.thr < -0.02 || B.fuel <= 0 ? '#ffb0a0' : '#7dff9a', 'right', 700);
    bar(row(0) + rowH * 0.22, Math.abs(B.thr), B.thr < 0 ? '#ff8a78' : '#ffd23f');
    // kĺzanie a rada k trimu motora
    const kn = B.u * KN, pl = kn > 16 ? 'KĹZANIE' : kn > 8 ? 'PRECHOD' : 'VÝTLAK', dT = B.ptrim - trimOpt(B.u);
    const hint = kn < 10 ? (B.ptrim > 0.45 && B.thr > 0.3 ? 'trim ↓ na rozbeh' : 'trim ' + Math.round(B.ptrim * 100) + ' %') : Math.abs(dT) < 0.12 ? 'trim ✓' : dT > 0 ? 'trim ↓' : 'trim ↑';
    txt(pl, bx, row(1), fs, kn > 16 ? '#7dff9a' : kn > 8 ? '#ffd23f' : '#cfd6da', 'left', 700);
    txt(hint, bx + bw, row(1), fs, hint === 'trim ✓' ? '#7dff9a' : hint.includes('↓') || hint.includes('↑') ? '#ffd23f' : '#9aa6ad', 'right', 700);
    // palivo
    const fl = B.fuel / TANK;
    txt('PALIVO', bx, row(2), fs, '#cfd6da', 'left', 700);
    txt(B.fuel <= 0 ? 'prázdna nádrž' : B.fuel.toFixed(0) + ' l · ' + fuelRate(B.thr).toFixed(0) + ' l/h', bx + bw, row(2), fs, fl < 0.15 ? '#ff8a78' : '#9aa6ad', 'right', 700);
    bar(row(2) + rowH * 0.22, fl, fl < 0.15 ? '#ff5a46' : fl < 0.3 ? '#ffd23f' : '#7dd3ff');
  }
  // indikátory trimu
  if (B.type === 'santamaria') drawCarrack(c2);
  else if (B.def.sails && !motorMode) {
    const x0 = xs[3] - d * 0.65, w = d * 1.3, rowH = Math.min(r * 0.62, 26), hd = B.headsail === 'spi' ? (B.type === 'tp52' ? 'GENAKER' : 'SPINAKER') : 'KOSATKA', dg = B.type === 'dinghy';
    const al = B.alphas;
    const rows: [string, number, boolean][] = [['HLAVNÁ', al.m, al.mLuff], dg ? ['NÁKLON', 0, false] : [B.change > 0 ? 'VÝMENA…' : hd, al.h, al.hLuff && al.hs > 0.2]];
    const downRow = (i: number) => !dg && (i === 0 ? B.mainUp < 0.05 && !(B.sailsUp && B.mainOn) : B.headUp < 0.05 && !(B.sailsUp && B.headOn) && B.change === 0);
    c2.fillStyle = 'rgba(8,14,18,.85)';
    c2.fillRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    c2.strokeStyle = '#4a545c';
    c2.lineWidth = 2;
    c2.strokeRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    rows.forEach(([n, a, lf], i) => {
      const yy = cy - rowH * 0.8 + i * rowH * 1.55, bx = x0 + 8, bw = w - 16;
      if (dg && i === 1) {
        // jednoplachetnica: náklon na návetrnú (vysedáva priveľa) alebo závetrnú stranu (málo)
        const hl = (B.heel + B.rollW) * -B.side, p = clamp(0.5 + hl * 0.55, 0, 1), ok = Math.abs(hl) < 0.18, bad = Math.abs(hl) > 0.55;
        txt(n, bx, yy - rowH * 0.38, Math.max(8, rowH * 0.36), '#cfd6da', 'left', 700);
        c2.fillStyle = '#22292e';
        c2.fillRect(bx, yy, bw, rowH * 0.32);
        c2.fillStyle = 'rgba(63,191,85,.55)';
        c2.fillRect(bx + bw * 0.4, yy, bw * 0.2, rowH * 0.32);
        c2.fillStyle = bad ? '#ff5a46' : ok ? '#7dff9a' : '#ffd23f';
        c2.fillRect(bx + bw * p - 3, yy - 3, 6, rowH * 0.32 + 6);
        const t = B.capsized ? 'PREVRÁTENÁ' : ok ? 'rovno' : hl > 0 ? 'vysedávaj viac' : 'menej vysedávaj';
        txt(t, bx + bw, yy - rowH * 0.38, Math.max(8, rowH * 0.34), bad || B.capsized ? '#ff8a78' : ok ? '#7dff9a' : '#ffd23f', 'right', 600);
        return;
      }
      txt(n, bx, yy - rowH * 0.38, Math.max(8, rowH * 0.36), '#cfd6da', 'left', 700);
      c2.fillStyle = '#22292e';
      c2.fillRect(bx, yy, bw, rowH * 0.32);
      if (downRow(i)) { txt('stiahnutá', bx + bw, yy - rowH * 0.38, Math.max(8, rowH * 0.34), '#9aa6ad', 'right', 600); return; }
      c2.fillStyle = 'rgba(63,191,85,.55)';
      c2.fillRect(bx + bw * 0.42, yy, bw * 0.16, rowH * 0.32);
      const p = clamp(0.5 + (lf ? -0.5 : -a * 1.3), 0, 1);
      c2.fillStyle = lf ? '#ff5a46' : Math.abs(a) < 0.1 ? '#7dff9a' : '#ffd23f';
      c2.fillRect(bx + bw * p - 3, yy - 3, 6, rowH * 0.32 + 6);
      txt(lf ? 'trepoce – pritiahni' : a > 0.1 ? 'povoľ' : a < -0.1 ? 'pritiahni' : 'ok', bx + bw, yy - rowH * 0.38, Math.max(8, rowH * 0.34), lf ? '#ff8a78' : Math.abs(a) < 0.1 ? '#7dff9a' : '#ffd23f', 'right', 600);
    });
  }
  // posuvníky šôt
  for (const s of UI.sliders) {
    if (s.k === 'thr') { if (B.type === 'runabout') thrSlider(s); else if (B.type === 'veslica') rowSlider(s); else powerSlider(s); continue; }
    if (s.k === 'gear') { gearSlider(s); continue; }
    if (s.k === 'ptrim') { ptrimSlider(s); continue; }
    const v = s.k === 'main' || (s.k === 'sheet' && B.mainOn) ? B.main : B.head, yy = s.y1 - (s.y1 - s.y0) * v;
    c2.fillStyle = 'rgba(0,0,0,.4)';
    c2.fillRect(s.x - s.w / 2, s.y0, s.w, s.y1 - s.y0);
    c2.fillStyle = 'rgba(220,230,235,.35)';
    c2.fillRect(s.x - s.w / 2, yy, s.w, s.y1 - yy);
    c2.fillStyle = '#e8eef1';
    c2.fillRect(s.x - s.w / 2 - 4, yy - 5, s.w + 8, 10);
    const lb = s.k === 'sheet' ? 'ŠOTY' : s.k === 'main' ? 'HLAVNÁ' : B.type === 'dinghy' ? 'VYSED.' : B.headsail === 'spi' ? (B.type === 'tp52' ? 'GEN.' : 'SPI') : 'KOSAT.';
    txt(lb, s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
    txt(Math.round(v * 100) + '%', s.x, s.y0 - 12, 10, '#b8c4ca');
  }
  const s0 = UI.sliders[0];
  if (s0 && B.def.sails && !motorMode) txt('povoľ ↑', s0.x - s0.w * 0.6, s0.y0 + 8, 10, 'rgba(255,255,255,.55)', 'right');
  if (s0 && B.def.sails && !motorMode) txt('pritiahni ↓', s0.x - s0.w * 0.6, s0.y1 - 8, 10, 'rgba(255,255,255,.55)', 'right');
  // koleso kormidla (drží polohu) + rýchly prehľad motora a plachiet
  {
    const { x, y, r } = UI.wheel, ang = B.rudTarget * WHEEL_TURN;
    c2.save();
    c2.translate(x, y);
    c2.beginPath(); c2.arc(0, 0, r * 1.08, 0, 7); c2.fillStyle = 'rgba(8,14,18,.55)'; c2.fill();
    c2.lineCap = 'round';
    const steer = steerKind();
    if (steer === 'tiller') {
      // kormidelná páka: otočná os pri korme (dole), páka smeruje k prove; páka doľava = loď doprava
      c2.strokeStyle = 'rgba(255,255,255,.25)'; c2.lineWidth = 1;
      c2.beginPath(); c2.arc(0, r * 0.65, r * 1.35, -Math.PI / 2 - 0.75, -Math.PI / 2 + 0.75); c2.stroke();
      c2.translate(0, r * 0.65);
      c2.rotate(-B.rudTarget * TILLER);
      c2.strokeStyle = '#8a6438'; c2.lineWidth = Math.max(5, r * 0.16);
      c2.beginPath(); c2.moveTo(0, 0); c2.lineTo(0, -r * 1.45); c2.stroke();
      c2.strokeStyle = '#ffd23f'; c2.lineWidth = Math.max(5, r * 0.18);
      c2.beginPath(); c2.moveTo(0, -r * 1.2); c2.lineTo(0, -r * 1.48); c2.stroke();
      c2.fillStyle = '#c9ccd0'; c2.beginPath(); c2.arc(0, 0, r * 0.14, 0, 7); c2.fill();
    } else if (steer === 'car') {
      // volant motorového člna: tri ramená, hrubý veniec
      c2.rotate(ang);
      c2.strokeStyle = '#2a2e33'; c2.lineWidth = Math.max(6, r * 0.2);
      c2.beginPath(); c2.arc(0, 0, r * 0.82, 0, 7); c2.stroke();
      c2.strokeStyle = '#ffd23f'; c2.lineWidth = Math.max(6, r * 0.2);
      c2.beginPath(); c2.arc(0, 0, r * 0.82, -Math.PI / 2 - 0.12, -Math.PI / 2 + 0.12); c2.stroke();
      c2.strokeStyle = '#4a5058'; c2.lineWidth = Math.max(4, r * 0.13);
      for (const a of [Math.PI, 0, Math.PI / 2]) { c2.beginPath(); c2.moveTo(0, 0); c2.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78); c2.stroke(); }
      c2.fillStyle = '#1c1f22'; c2.beginPath(); c2.arc(0, 0, r * 0.24, 0, 7); c2.fill();
    } else {
      c2.rotate(ang);
      // lúče s držadlami
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
        c2.strokeStyle = k === 0 ? '#ffd23f' : '#c9a36b';
        c2.lineWidth = Math.max(3, r * 0.09);
        c2.beginPath(); c2.moveTo(ca * r * 0.16, sa * r * 0.16); c2.lineTo(ca * r * 1.0, sa * r * 1.0); c2.stroke();
      }
      c2.strokeStyle = '#8a6438'; c2.lineWidth = Math.max(4, r * 0.15);
      c2.beginPath(); c2.arc(0, 0, r * 0.78, 0, 7); c2.stroke();
      c2.fillStyle = '#5b4228'; c2.beginPath(); c2.arc(0, 0, r * 0.18, 0, 7); c2.fill();
    }
    c2.restore();
    // ručička polohy kormidla
    const deg = Math.round((B.rud * 180) / Math.PI);
    txt(deg === 0 ? 'kormidlo 0°' : (deg < 0 ? '◀ ' : '') + Math.abs(deg) + '°' + (deg > 0 ? ' ▶' : ''), x, y - r * 1.08 - 10, 11, 'rgba(255,255,255,.8)');
    let info = '';
    if (B.anchored) info = 'na kotve';
    else if (B.moor) info = B.moor.tied ? 'priviazaná pri móle' : 'priráža k mólu…';
    else if (B.def.motor === 'aux' && B.rpm > 100) info += 'motor ' + (B.gear > 0 ? 'vpred' : B.gear < 0 ? 'späť' : 'neutrál') + ' · ' + Math.round(B.rpm / 10) * 10 + ' ot/min';
    if (B.def.sails && !B.anchored && (!B.sailsUp || B.sailUp < 1)) info += (info ? ' · ' : '') + (B.sailsUp ? 'plachty hore…' : B.sailUp > 0 ? 'plachty dole…' : 'plachty stiahnuté');
    if (info) {
      c2.font = '700 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
      const hw = c2.measureText(info).width / 2;
      txt(info, Math.max(x, hw + 6), y - r * 1.08 - 26, 11, '#ffd23f', 'center', 700);
    }
  }
  // regata
  if (reg.on && reg.me) regattaHud(project, W, H);
  if (ni && !UI.mapBig) navHud(project, ni);
  if (tour.on) tourHud(project, W);
  if (G.mode === 'career') careerHud(project, W);
  if (B.knock > 0 || B.capsized || B.aground > 0) txt(B.knock > 0 || B.capsized ? 'PREVRÁTENIE' : B.depth < B.def.draft + 0.3 ? 'NA PLYTČINE' : 'NA BREHU', W / 2, reg.on ? 72 : 92, 18, '#ff5a46', 'center', 800);
  if (B.headsail === 'spi' && B.def.sails && B.change === 0 && Math.abs(B.AW.a) < 1.1 && Math.floor(G.simT * 3) % 2)
    txt((B.type === 'tp52' ? 'Genaker' : 'Spinaker') + ' kolabuje – odpadni z vetra', W / 2, y0 - 16, 14, '#ffb0a0', 'center', 700);
  minimap();
  clock();
}

/** otáčkomer: stupnica ×100 ot/min, červené pásmo pri maxime, digitálne otáčky; nad ním vietor */
/** pešo: joystick chôdze (ľavý palec); bez dotyku len slabý kruh, kde začať */
function joystick(): void {
  const r = joyR(), j = UI.joy;
  const x0 = j ? j.x0 : r * 1.6 + 12, y0 = j ? j.y0 : UI.H - r * 1.6 - 12;
  c2.lineWidth = 2;
  c2.strokeStyle = j ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.22)';
  c2.fillStyle = j ? 'rgba(10,16,20,.3)' : 'rgba(10,16,20,.12)';
  c2.beginPath(); c2.arc(x0, y0, r, 0, Math.PI * 2); c2.fill(); c2.stroke();
  let kx = x0, ky = y0;
  if (j) {
    const dx = j.x - x0, dy = j.y - y0, l = Math.hypot(dx, dy), k = l > r ? r / l : 1;
    kx = x0 + dx * k; ky = y0 + dy * k;
  }
  c2.fillStyle = j ? 'rgba(255,210,63,.85)' : 'rgba(255,255,255,.25)';
  c2.beginPath(); c2.arc(kx, ky, r * 0.38, 0, Math.PI * 2); c2.fill();
  if (!j) txt('chôdza', x0, y0 + r + 12, 11, 'rgba(255,255,255,.5)');
}

function tacho(x: number, cy: number, r: number, y0: number) {
  const k = B.type === 'orava' ? RPM.orava : B.def.motor === 'main' ? RPM.runabout : RPM.aux, mx = Math.ceil((k[0] + k[1]) / 500) * 500;
  dialBg(x, cy, r);
  const a0 = Math.PI * 0.75, sp = Math.PI * 1.5, step = mx > 3000 ? 1000 : 500;
  c2.strokeStyle = '#c0392b';
  c2.lineWidth = r * 0.1;
  c2.beginPath(); c2.arc(x, cy, r * 0.82, a0 + sp * ((k[0] + k[1]) * 0.92 / mx), a0 + sp); c2.stroke();
  c2.strokeStyle = '#d8dde0';
  for (let v = 0; v <= mx; v += step / 2) {
    const a = a0 + (v / mx) * sp, bg = v % step === 0;
    c2.lineWidth = bg ? 2 : 1;
    c2.beginPath();
    c2.moveTo(x + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    c2.lineTo(x + Math.cos(a) * r * (bg ? 0.7 : 0.78), cy + Math.sin(a) * r * (bg ? 0.7 : 0.78));
    c2.stroke();
    if (bg) txt(String(v / 100), x + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56 - (Math.sin(a) > 0.5 ? r * 0.06 : 0), Math.max(7, r * 0.13), '#cfd6da');
  }
  const a = a0 + (clamp(B.rpm, 0, mx) / mx) * sp;
  c2.strokeStyle = '#ff8a3a';
  c2.lineWidth = Math.max(2, r * 0.06);
  c2.beginPath(); c2.moveTo(x, cy); c2.lineTo(x + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); c2.stroke();
  txt(B.rpm < 50 ? 'STOJÍ' : String(Math.round(B.rpm / 10) * 10), x, cy + r * 0.34, Math.max(10, r * 0.2), B.rpm < 50 ? '#9aa6ad' : '#fff', 'center', 800);
  txt('ot/min ×100', x, cy + r * 0.62, Math.max(7, r * 0.12), '#9aa6ad');
  const wd = Math.round(((G.TW.dir % 360) + 360) % 360);
  txt('vietor ' + (G.TW.spd * KN).toFixed(0) + ' kn z ' + String(wd).padStart(3, '0') + '°', x, y0 + 8, Math.max(9, r * 0.15), '#cfe6f5');
}

/** MP Orava: prevodovka (VPRED / N / SPÄŤ), výkon, uhol kormidla */
function shipPanel(x0: number, cy: number, w: number, rowH: number) {
  c2.fillStyle = 'rgba(8,14,18,.85)';
  c2.fillRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
  c2.strokeStyle = '#4a545c';
  c2.lineWidth = 2;
  c2.strokeRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
  const bx = x0 + 8, bw = w - 16, fs = Math.max(8, rowH * 0.36);
  // prevodovka: tri polia, zvolené svieti
  const yg = cy - rowH * 1.15;
  txt('PREVODOVKA', bx, yg, fs, '#cfd6da', 'left', 700);
  const st = B.anchored ? 'KOTVA' : B.moor?.tied ? 'MÓLO' : '';
  if (st) txt(st, bx + bw, yg, fs * 0.95, '#ffd23f', 'right', 700);
  const cells: [number, string, string][] = [[1, 'VPRED', '#7dff9a'], [0, 'N', '#ffd23f'], [-1, 'SPÄŤ', '#ff8a78']];
  const cw = bw / 3, ry = yg + rowH * 0.32;
  cells.forEach(([g, n, col], i) => {
    const on = B.gear === g, cx = bx + cw * i;
    c2.fillStyle = on ? col : '#22292e';
    c2.globalAlpha = on ? 0.9 : 1;
    c2.fillRect(cx + 2, ry, cw - 4, rowH * 0.62);
    c2.globalAlpha = 1;
    txt(n, cx + cw / 2, ry + rowH * 0.31, fs, on ? '#0b1114' : '#9aa6ad', 'center', 800);
  });
  // výkon
  const yp = cy + rowH * 0.45;
  txt('VÝKON', bx, yp - rowH * 0.36, fs, '#cfd6da', 'left', 700);
  txt(Math.round(B.lever * 100) + ' %', bx + bw, yp - rowH * 0.36, fs, '#ffd23f', 'right', 700);
  c2.fillStyle = '#22292e';
  c2.fillRect(bx, yp, bw, rowH * 0.3);
  c2.fillStyle = '#ffd23f';
  c2.fillRect(bx, yp, bw * B.lever, rowH * 0.3);
  // kormidlo: −35° … +35°
  const yr = cy + rowH * 1.25, deg = (B.rud * 180) / Math.PI;
  c2.fillStyle = '#22292e';
  c2.fillRect(bx, yr - rowH * 0.12, bw, rowH * 0.24);
  c2.fillStyle = '#9fd8ff';
  const p = clamp(0.5 + deg / 70, 0, 1);
  c2.fillRect(bx + bw * Math.min(0.5, p), yr - rowH * 0.12, bw * Math.abs(p - 0.5), rowH * 0.24);
  c2.fillStyle = '#fff';
  c2.fillRect(bx + bw / 2 - 1, yr - rowH * 0.2, 2, rowH * 0.4);
}

/** veslica: sila a smer veslovania */
function rowPanel(x0: number, cy: number, w: number, rowH: number) {
  c2.fillStyle = 'rgba(8,14,18,.85)';
  c2.fillRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
  c2.strokeStyle = '#4a545c';
  c2.lineWidth = 2;
  c2.strokeRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
  const bx = x0 + 8, bw = w - 16, fs = Math.max(8, rowH * 0.36), yy = cy - rowH * 0.6;
  txt('VESLOVANIE', bx, yy - rowH * 0.4, fs, '#cfd6da', 'left', 700);
  txt(B.thr > 0.05 ? 'vpred' : B.thr < -0.05 ? 'späť' : 'vesla hore', bx + bw, yy - rowH * 0.4, fs, '#ffd23f', 'right', 700);
  c2.fillStyle = '#22292e';
  c2.fillRect(bx, yy, bw, rowH * 0.32);
  c2.fillStyle = B.thr < 0 ? '#ff8a78' : '#7dff9a';
  c2.fillRect(bx + bw / 2 + Math.min(0, B.thr) * bw / 2, yy, (Math.abs(B.thr) * bw) / 2, rowH * 0.32);
  c2.fillStyle = '#fff';
  c2.fillRect(bx + bw / 2 - 1, yy - 3, 2, rowH * 0.32 + 6);
  const spm = Math.abs(B.thr) > 0.03 ? Math.round(((2.2 + 1.8 * Math.abs(B.thr)) * 60) / (Math.PI * 2)) : 0;
  txt(spm ? spm + ' záberov/min' : 'stojíš', bx, cy + rowH * 0.9, fs * 0.95, '#9aa6ad', 'left', 600);
}
/** veslica: páka VESLÁ – stred = stoj, hore vpred, dole späť */
function rowSlider(s: { x: number; w: number; y0: number; y1: number }) {
  const H = s.y1 - s.y0, yy = s.y1 - H * B.lever, ym = s.y1 - H * 0.5;
  c2.fillStyle = 'rgba(0,0,0,.4)';
  c2.fillRect(s.x - s.w / 2, s.y0, s.w, H);
  c2.fillStyle = B.lever >= 0.5 ? 'rgba(125,255,154,.25)' : 'rgba(255,138,120,.25)';
  c2.fillRect(s.x - s.w / 2, Math.min(yy, ym), s.w, Math.abs(yy - ym));
  c2.fillStyle = 'rgba(255,255,255,.4)';
  c2.fillRect(s.x - s.w / 2, ym - 1, s.w, 2);
  c2.fillStyle = '#e8eef1';
  c2.fillRect(s.x - s.w / 2 - 4, yy - 5, s.w + 8, 10);
  txt('VESLÁ', s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
  txt('vpred ↑', s.x, s.y0 + 12, 10, 'rgba(255,255,255,.6)');
  txt('stoj', s.x - s.w / 2 - 6, ym, 10, 'rgba(255,255,255,.6)', 'right');
  txt('späť ↓', s.x, s.y1 - 10, 10, 'rgba(255,255,255,.6)');
}

/** MP Orava: páka výkonu 0–100 % */
function powerSlider(s: { x: number; w: number; y0: number; y1: number }) {
  const H = s.y1 - s.y0, yy = s.y1 - H * B.lever;
  c2.fillStyle = 'rgba(0,0,0,.4)';
  c2.fillRect(s.x - s.w / 2, s.y0, s.w, H);
  c2.fillStyle = 'rgba(255,210,63,.3)';
  c2.fillRect(s.x - s.w / 2, yy, s.w, s.y1 - yy);
  c2.fillStyle = '#e8eef1';
  c2.fillRect(s.x - s.w / 2 - 4, yy - 5, s.w + 8, 10);
  txt('VÝKON', s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
  txt(Math.round(B.lever * 100) + '%', s.x, s.y0 - 12, 10, '#b8c4ca');
}
/** MP Orava: páka prevodovky – tri polohy */
function gearSlider(s: { x: number; w: number; y0: number; y1: number }) {
  const H = s.y1 - s.y0;
  c2.fillStyle = 'rgba(0,0,0,.4)';
  c2.fillRect(s.x - s.w / 2, s.y0, s.w, H);
  const pos: [number, string, string][] = [[1, 'V', '#7dff9a'], [0, 'N', '#ffd23f'], [-1, 'S', '#ff8a78']];
  pos.forEach(([g, n, col], i) => {
    const yc = s.y0 + H * (i + 0.5) / 3, on = B.gear === g;
    if (on) { c2.fillStyle = col; c2.globalAlpha = 0.3; c2.fillRect(s.x - s.w / 2, s.y0 + (H * i) / 3, s.w, H / 3); c2.globalAlpha = 1; }
    txt(n, s.x, yc, on ? 16 : 13, on ? col : 'rgba(255,255,255,.5)', 'center', 800);
  });
  const yy = s.y0 + H * ([1, 0, -1].indexOf(B.gear) + 0.5) / 3;
  c2.strokeStyle = '#e8eef1';
  c2.lineWidth = 3;
  c2.strokeRect(s.x - s.w / 2 - 3, yy - H / 6 + 3, s.w + 6, H / 3 - 6);
  txt('SMER', s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
  txt(B.gear > 0 ? 'vpred' : B.gear < 0 ? 'späť' : 'neutrál', s.x, s.y0 - 12, 10, '#b8c4ca');
}

/** páka plynu: hore vpred, pásmo N = neutrál, celkom dole spätný chod */
function thrSlider(s: { x: number; w: number; y0: number; y1: number }) {
  const H = s.y1 - s.y0, Y = (v: number) => s.y1 - H * v, yy = Y(B.lever);
  c2.fillStyle = 'rgba(0,0,0,.4)';
  c2.fillRect(s.x - s.w / 2, s.y0, s.w, H);
  c2.fillStyle = 'rgba(255,90,70,.3)';
  c2.fillRect(s.x - s.w / 2, Y(0.1), s.w, Y(0) - Y(0.1));
  c2.fillStyle = 'rgba(125,255,154,.2)';
  c2.fillRect(s.x - s.w / 2, Y(0.28), s.w, Y(0.1) - Y(0.28));
  c2.fillStyle = 'rgba(255,210,63,.3)';
  if (B.lever > 0.28) c2.fillRect(s.x - s.w / 2, yy, s.w, Y(0.28) - yy);
  txt('N', s.x, (Y(0.1) + Y(0.28)) / 2, 11, '#7dff9a', 'center', 800);
  txt('R', s.x, (Y(0) + Y(0.1)) / 2, 11, '#ff8a78', 'center', 800);
  c2.fillStyle = '#e8eef1';
  c2.fillRect(s.x - s.w / 2 - 4, yy - 5, s.w + 8, 10);
  txt('PLYN', s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
  const p = Math.round(Math.abs(B.thr) * 100);
  txt(B.thr < -0.02 ? 'späť' : p + '%', s.x, s.y0 - 12, 10, '#b8c4ca');
  txt('vpred ↑', s.x - s.w * 0.6, s.y0 + 8, 10, 'rgba(255,255,255,.55)', 'right');
  txt('späť ↓', s.x - s.w * 0.6, s.y1 - 8, 10, 'rgba(255,255,255,.55)', 'right');
}

/** motorový čln: trim motora (hore vyklopený, dolu sklopený), zelené pásmo = vhodný trim pri tejto rýchlosti */
function ptrimSlider(s: { x: number; w: number; y0: number; y1: number }) {
  const H = s.y1 - s.y0, Y = (v: number) => s.y1 - H * v, yy = Y(B.ptrim), o = trimOpt(B.u);
  c2.fillStyle = 'rgba(0,0,0,.4)';
  c2.fillRect(s.x - s.w / 2, s.y0, s.w, H);
  c2.fillStyle = 'rgba(125,255,154,.25)';
  c2.fillRect(s.x - s.w / 2, Y(Math.min(1, o + 0.12)), s.w, Y(Math.max(0, o - 0.12)) - Y(Math.min(1, o + 0.12)));
  c2.fillStyle = '#e8eef1';
  c2.fillRect(s.x - s.w / 2 - 4, yy - 5, s.w + 8, 10);
  txt('TRIM', s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
  txt(Math.round(B.ptrim * 100) + '%', s.x, s.y0 - 12, 10, '#b8c4ca');
  txt('hore ↑', s.x - s.w * 0.6, s.y0 + 8, 10, 'rgba(255,255,255,.55)', 'right');
  txt('dolu ↓', s.x - s.w * 0.6, s.y1 - 8, 10, 'rgba(255,255,255,.55)', 'right');
}

/** regata: odpočet, poradie, ďalší cieľ, štartová čiara, predčasný štart, pokuta, mená súperov, výsledky */
/** výhliadková plavba: fáza, čas a vzdialenosť k cieľu, značka cieľa v scéne */
function tourHud(project: (p: number[]) => [number, number] | null, W: number): void {
  const tg = tourTargetPos(), dd = Math.hypot(tg.x - B.x, tg.z - B.z);
  const line =
    tour.phase === 'board' ? 'Nastupujú cestujúci… ' + Math.ceil(BOARD_S - tour.t) + ' s'
    : tour.phase === 'stop' ? 'Zastávka na ostrove… ' + Math.ceil(STOP_S - tour.t) + ' s'
    : (tour.phase === 'out' ? 'Do: ' : 'Späť do: ') + tg.name + ' · ' + (dd > 1000 ? (dd / 1000).toFixed(1) + ' km' : Math.round(dd) + ' m');
  txt('Výhliadková plavba · ' + fmtT(tour.total) + '  ·  ' + line, W / 2, 96, 16, '#fff', 'center', 700);
}
/** hodiny a počasie v rohu mapy */
function clock(): void {
  if (UI.mapBig) return;
  const mm = mmRect(), t = clockText() + (WX.next === 'storm' ? ' · blíži sa búrka' : '');
  c2.font = '700 11px system-ui,sans-serif';
  c2.lineWidth = 3;
  c2.strokeStyle = 'rgba(0,0,0,.75)';
  c2.textAlign = 'left';
  c2.textBaseline = 'middle';
  c2.strokeText(t, mm.x + 6, mm.y + 11);
  c2.fillStyle = WX.cur === 'storm' || WX.next === 'storm' ? '#ffb0a0' : '#fff';
  c2.fillText(t, mm.x + 6, mm.y + 11);
}
/** kariéra: peniaze a reputácia, zmena peňazí, aktuálna úloha a jej cieľ */
function careerHud(project: (p: number[]) => [number, number] | null, W: number): void {
  // peniaze, reputácia a text úlohy sú v menu (Pauza, Úlohy); tu len krátke hlásenia a stav, ktorý treba vidieť hneď
  void project;
  if (flash.t > 0) txt(flash.text, W / 2, reg.on ? 110 : 96, 14, flash.good ? '#7dff9a' : '#ff8a78', 'center', 800);
  if (alarm.on && Math.floor(G.simT * 3) % 3) txt('PLYTČINA · hĺbka ' + alarm.depth.toFixed(1) + ' m', W / 2, 136, 16, '#ff5a46', 'center', 800);
  if (radio.t > 0 && !job.cur) txt('📻 Volanie o pomoc · ' + Math.ceil(radio.t) + ' s', W / 2, 116, 15, '#ffb0a0', 'center', 800);
  const j = job.cur;
  if (j && j.kind === 'rescue' && j.phase === 'help') txt((j.sub === 'fuel' ? 'Uväzujú lano… ' : 'Staviate loď… ') + Math.max(0, Math.ceil((j.sub === 'fuel' ? 4 : 6) - (j.hold ?? 0))) + ' s', W / 2, 136, 15, '#7dff9a', 'center', 800);
}
function regattaHud(project: (p: number[]) => [number, number] | null, W: number, H: number): void {
  const me = reg.me!, st = standings(), pos = st.indexOf(me) + 1, n = st.length;
  const top = H - UI.panelH;
  // štartová / cieľová čiara: prerušovaná čiara medzi bójami
  const lineOn = reg.cd > 0 || me.ocs || me.idx === finIdx();
  if (lineOn) {
    const a = project([reg.buoys[2][0], WL + 1, reg.buoys[2][1]]), b = project([reg.buoys[3][0], WL + 1, reg.buoys[3][1]]);
    if (a && b) {
      c2.setLineDash([8, 6]);
      c2.strokeStyle = me.idx === finIdx() ? '#7dff9a' : '#ffd23f';
      c2.lineWidth = 2;
      c2.beginPath();
      c2.moveTo(a[0], a[1]);
      c2.lineTo(b[0], b[1]);
      c2.stroke();
      c2.setLineDash([]);
    }
  }
  if (reg.cd > 0) {
    const sd = sdOf(B);
    txt('Štart za ' + Math.ceil(reg.cd) + ' s', W / 2, H * 0.36, 26, '#ffd23f', 'center', 800);
    txt(sd < 0 ? 'pod čiarou · ' + Math.round(-sd) + ' m k čiare' : 'NAD ČIAROU – vráť sa pod ňu!', W / 2, H * 0.36 + 26, 14, sd < 0 ? '#fff' : '#ff8a78', 'center', 700);
  } else if (!me.fin) {
    const m = reg.marks[me.idx], dd = Math.hypot(m[0] - B.x, m[1] - B.z);
    txt(fmtT(reg.t) + '  ·  ' + (me.ocs ? 'späť pod čiaru' : reg.names[me.idx] + ' ' + Math.round(dd) + ' m') + '  ·  ' + pos + '. z ' + n, W / 2, 96, 16, '#fff', 'center', 700);
  }
  let y = 118;
  if (me.ocs && reg.cd <= 0) { txt('PREDČASNÝ ŠTART – vráť sa pod štartovú čiaru', W / 2, y, 15, '#ff5a46', 'center', 800); y += 20; }
  if (me.pen) txt('POKUTA: otoč sa o 360° (zostáva ' + Math.max(0, Math.round(360 - (Math.abs(me.penAcc) * 180) / Math.PI)) + '°)', W / 2, y, 15, '#ff5a46', 'center', 800);
  // mená súperov nad loďami
  for (const r of reg.racers) {
    if (r.me) continue;
    const d = Math.hypot(r.b.x - B.x, r.b.z - B.z);
    if (d > 900) continue;
    const pp = project([r.b.x, WL + (r.b.def.bow + r.b.def.stern) * 0.9 + 2, r.b.z]);
    if (!pp || pp[1] > top) continue;
    const p = st.indexOf(r) + 1;
    txt(p + '. ' + r.name + (r.pen ? ' ⟲' : '') + (r.ocs && reg.cd <= 0 ? ' (predčasne)' : ''), pp[0], pp[1], 11, r.pen || r.ocs ? '#ffb0a0' : '#e8eef1', 'center', 700);
  }
  // výsledky po dojazde
  if (reg.done && reg.doneT > 3 && G.mode !== 'regatta') {
    const w = 250, h = 34 + n * 20, x0 = W / 2 - w / 2, y0 = 130;
    c2.fillStyle = 'rgba(10,20,28,.78)';
    c2.fillRect(x0, y0, w, h);
    txt('Výsledky', W / 2, y0 + 16, 14, '#ffd23f', 'center', 800);
    st.forEach((r, i) => {
      const yy = y0 + 36 + i * 20;
      txt(i + 1 + '. ' + r.name, x0 + 14, yy, 13, r.me ? '#ffd23f' : '#fff', 'left', r.me ? 800 : 600);
      txt(r.fin ? fmtT(r.fin) : 'na trati', x0 + w - 14, yy, 13, r.fin ? '#fff' : '#9aa6ad', 'right', 600);
    });
  }
}

// ---------- navigačné prístroje ----------
const D2R = Math.PI / 180;
const fmtD = (d: number) => (d > 1000 ? (d / 1000).toFixed(d > 9950 ? 0 : 1) + ' km' : Math.round(d) + ' m');
/** malý trojuholník na obvode ciferníka (uhol a: 0 = hore, + v smere hodín), hrot dovnútra */
function bug(x: number, y: number, rr: number, a: number, sz: number, fill: string, stroke = 'rgba(0,0,0,.6)') {
  const e = a - Math.PI / 2, c = Math.cos(e), s = Math.sin(e), px = -s, py = c;
  const tx = x + c * (rr - sz), ty = y + s * (rr - sz), bx = x + c * rr, by = y + s * rr;
  c2.beginPath();
  c2.moveTo(tx, ty);
  c2.lineTo(bx + px * sz * 0.62, by + py * sz * 0.62);
  c2.lineTo(bx - px * sz * 0.62, by - py * sz * 0.62);
  c2.closePath();
  c2.fillStyle = fill;
  c2.fill();
  c2.strokeStyle = stroke;
  c2.lineWidth = 1;
  c2.stroke();
}
/** kosoštvorec cieľa na obvode */
function diamond(x: number, y: number, rr: number, a: number, sz: number, col: string) {
  const e = a - Math.PI / 2, cx = x + Math.cos(e) * rr, cy = y + Math.sin(e) * rr;
  c2.beginPath();
  c2.moveTo(cx, cy - sz); c2.lineTo(cx + sz * 0.75, cy); c2.lineTo(cx, cy + sz); c2.lineTo(cx - sz * 0.75, cy); c2.closePath();
  c2.fillStyle = col;
  c2.fill();
  c2.strokeStyle = '#000';
  c2.lineWidth = 1.2;
  c2.stroke();
}
/** ukazovateľ vetra: cieľové uhly (značky), oblúk opravy kurzu, smer k cieľu voči prove */
function windDialNav(x: number, cy: number, r: number, twa: number, ni: NavInfo | null) {
  const atwa = Math.abs(twa), side = twa >= 0 ? 1 : -1, sz = Math.max(5, r * 0.13);
  const showUp = ni ? ni.leg === 'beat' : atwa < 1.35, showDn = ni ? ni.leg === 'run' : atwa > 2.1 && B.headsail === 'spi';
  const beat = BEAT[B.type] ?? 0.8;
  for (const [on, ang] of [[showUp, beat], [showDn, RUN]] as const) {
    if (!on) continue;
    for (const sd of [1, -1]) bug(x, cy, r * 0.98, sd * ang, sz, sd === side ? '#7dff9a' : 'rgba(255,255,255,.55)');
    // oblúk od aktuálneho uhla k cieľovému na tejto strane
    const t0 = side * atwa, t1 = side * ang, ok = Math.abs(atwa - ang) < 3 * D2R;
    c2.strokeStyle = ok ? 'rgba(125,255,154,.9)' : 'rgba(255,210,63,.85)';
    c2.lineWidth = Math.max(3, r * 0.08);
    c2.beginPath();
    c2.arc(x, cy, r * 0.7, Math.min(t0, t1) - Math.PI / 2, Math.max(t0, t1) - Math.PI / 2 + (ok ? 0.04 : 0));
    c2.stroke();
  }
  if (ni) diamond(x, cy, r * 0.86, ni.rel, Math.max(5, r * 0.13), '#ffd23f');
}
/** náklonomer: oblúk dole s guľôčkou */
function clinometer(x: number, cy: number, r: number) {
  const hdeg = ((B.heel + B.rollW) * 180) / Math.PI, rr = r * 0.72, cy2 = cy - r * 0.05;
  c2.strokeStyle = 'rgba(255,255,255,.28)';
  c2.lineWidth = Math.max(4, r * 0.1);
  c2.beginPath();
  c2.arc(x, cy2, rr, Math.PI * 0.32, Math.PI * 0.68);
  c2.stroke();
  const bad = Math.abs(hdeg) > 28, a = Math.PI / 2 - (clamp(hdeg, -40, 40) * Math.PI) / 180 * 0.45;
  c2.fillStyle = bad ? '#ff5a46' : Math.abs(hdeg) > 18 ? '#ffd23f' : '#7dff9a';
  c2.beginPath();
  c2.arc(x + Math.cos(a) * rr, cy2 + Math.sin(a) * rr, Math.max(3, r * 0.07), 0, 7);
  c2.fill();
}
/** kompas s otočnou ružicou: kurz hore, vietor (modrá), cieľ (žltý), kurzy na oboch bokoch (zelená/červená) */
function compass(x: number, cy: number, r: number, ni: NavInfo | null) {
  dialBg(x, cy, r);
  const hd = B.hdg, scr = (b: number) => wrapA(b - hd); // smer na ružici voči hornej značke
  // ružica
  c2.strokeStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 36; i++) {
    const a = scr(i * 10 * D2R) - Math.PI / 2, big = i % 3 === 0;
    c2.lineWidth = big ? 1.6 : 1;
    c2.beginPath();
    c2.moveTo(x + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
    c2.lineTo(x + Math.cos(a) * r * (big ? 0.8 : 0.87), cy + Math.sin(a) * r * (big ? 0.8 : 0.87));
    c2.stroke();
  }
  ['S', 'V', 'J', 'Z'].forEach((n, i) => {
    const a = scr(i * 90 * D2R) - Math.PI / 2;
    txt(n, x + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68, Math.max(8, r * 0.16), i === 0 ? '#ff8a78' : '#cfd6da', 'center', 800);
  });
  // kurzy na oboch bokoch (kam budeš mieriť po obrate / prehodení)
  if (ni && (ni.leg === 'beat' || ni.leg === 'run')) {
    ni.hdgs.forEach((h, i) => {
      const a = scr(h) - Math.PI / 2;
      c2.strokeStyle = i === 0 ? '#3fbf55' : '#e0453a';
      c2.lineWidth = Math.max(3, r * 0.08);
      c2.beginPath();
      c2.moveTo(x + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
      c2.lineTo(x + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76);
      c2.stroke();
    });
  }
  // vietor: modrá šípka zvonku dovnútra (odkiaľ fúka)
  bug(x, cy, r * 0.99, scr((G.TW.dir * Math.PI) / 180), Math.max(6, r * 0.16), '#4fa3ff', '#0b2440');
  if (ni) diamond(x, cy, r * 0.86, scr(ni.brg), Math.max(5, r * 0.14), '#ffd23f');
  // horná značka (kurz lode)
  c2.fillStyle = '#fff';
  c2.beginPath();
  c2.moveTo(x, cy - r * 0.78); c2.lineTo(x - r * 0.08, cy - r * 1.0); c2.lineTo(x + r * 0.08, cy - r * 1.0); c2.closePath();
  c2.fill();
  // stred: kurz, vzdialenosť a čas, stav (layline / štart)
  const deg = (((hd * 180) / Math.PI) % 360 + 360) % 360;
  txt(String(Math.round(deg) % 360).padStart(3, '0') + '°', x, cy - r * 0.2, Math.max(10, r * 0.25), '#fff', 'center', 800);
  if (!ni) { txt('kurz', x, cy + r * 0.12, Math.max(8, r * 0.13), '#9aa6ad'); return; }
  const fs = Math.max(8, r * 0.15);
  let st = '', col = '#cfd6da';
  if (ni.start) {
    const s0 = ni.start;
    txt(Math.round(s0.left) + ' m' + (s0.ttl ? ' · ' + Math.round(s0.ttl) + ' s' : ''), x, cy + r * 0.1, fs, '#fff', 'center', 700);
    if (s0.over) { st = 'NAD ČIAROU'; col = '#ff8a78'; }
    else if (!s0.ttl) { st = 'štart ' + fmtT(Math.ceil(reg.cd)); col = '#ffd23f'; }
    else if (Math.abs(s0.burn) <= 3) { st = 'včas ✓'; col = '#7dff9a'; }
    else if (s0.burn > 0) { st = 'skoro ' + Math.round(s0.burn) + ' s'; col = '#ffd23f'; }
    else { st = 'neskoro ' + Math.round(-s0.burn) + ' s'; col = '#ff8a78'; }
  } else {
    txt(fmtD(ni.dist) + (ni.eta > 0 && ni.eta < 5400 ? ' · ' + fmtT(ni.eta) : ''), x, cy + r * 0.1, fs, '#ffd23f', 'center', 700);
    if (ni.leg === 'beat' || ni.leg === 'run') {
      const turn = ni.leg === 'beat' ? 'OBRAT' : 'PREHOĎ';
      if (ni.lay === 'fetch') { st = 'na dosah ✓'; col = '#7dff9a'; }
      else if (ni.lay === 'turn') { st = turn + '!'; col = Math.floor(G.simT * 3) % 2 ? '#ffd23f' : '#fff'; }
      else { st = ni.left ? turn.toLowerCase() + ' o ' + fmtD(ni.left) : turn.toLowerCase() + ' neskôr'; col = '#cfd6da'; }
    } else {
      const rb = Math.round((ni.rel * 180) / Math.PI);
      st = Math.abs(rb) <= 3 ? 'rovno ✓' : rb > 0 ? rb + '° ▶' : '◀ ' + -rb + '°';
      col = Math.abs(rb) <= 3 ? '#7dff9a' : '#ffd23f';
    }
  }
  txt(st, x, cy + r * 0.36, fs, col, 'center', 800);
}
/** Santa María: pohyb lode (kam sa naozaj hýbe voči trupu), vietor (s pásmom, kam sa nedá plávať), kompas (kurz, kurz po vode, cieľ) */
const NOGO = 67 * D2R; // karaka nevyplával ostrejšie ako ~67° k vetru (+ unášanie)
const BF = [1, 3, 6, 10, 16, 21, 27, 33, 40, 47, 55, 63]; // horné hranice Beaufortovej stupnice v uzloch
const BF_N = ['bezvetrie', 'vánok', 'slabý', 'mierny', 'dosť čerstvý', 'čerstvý', 'silný', 'prudký', 'búrlivý', 'víchrica', 'silná víchrica', 'mohutná víchrica', 'orkán'];
function carrackInstr(xs: number[], cy: number, r: number, y0: number, ni: NavInfo | null) {
  const fs = Math.max(8, r * 0.15), sog = Math.hypot(B.u, B.v), kn = sog * KN;
  const mov = Math.atan2(B.v, B.u); // smer pohybu voči prove (+ = na pravobok)
  const hull = (x: number, k: number) => {
    c2.fillStyle = 'rgba(217,223,227,.22)';
    c2.beginPath();
    c2.moveTo(x, cy - r * 0.5 * k);
    c2.quadraticCurveTo(x + r * 0.24 * k, cy - r * 0.1 * k, x + r * 0.16 * k, cy + r * 0.42 * k);
    c2.lineTo(x - r * 0.16 * k, cy + r * 0.42 * k);
    c2.quadraticCurveTo(x - r * 0.24 * k, cy - r * 0.1 * k, x, cy - r * 0.5 * k);
    c2.fill();
  };
  const ticks = (x: number, n: number) => {
    c2.strokeStyle = 'rgba(255,255,255,.45)';
    c2.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      c2.beginPath();
      c2.moveTo(x + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      c2.lineTo(x + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
      c2.stroke();
    }
  };
  const arrow = (x: number, a: number, l0: number, l1: number, col: string, w: number) => {
    const e = a - Math.PI / 2, x0 = x + Math.cos(e) * r * l0, y1 = cy + Math.sin(e) * r * l0, ex = x + Math.cos(e) * r * l1, ey = cy + Math.sin(e) * r * l1;
    c2.strokeStyle = col;
    c2.lineWidth = w;
    c2.beginPath(); c2.moveTo(x0, y1); c2.lineTo(ex, ey); c2.stroke();
    c2.fillStyle = col;
    const h = r * 0.15, dir = l1 > l0 ? 1 : -1;
    c2.beginPath();
    c2.moveTo(ex + Math.cos(e) * h * 0.4 * dir, ey + Math.sin(e) * h * 0.4 * dir);
    c2.lineTo(ex + Math.cos(e + 2.6 * dir) * h, ey + Math.sin(e + 2.6 * dir) * h);
    c2.lineTo(ex + Math.cos(e - 2.6 * dir) * h, ey + Math.sin(e - 2.6 * dir) * h);
    c2.fill();
  };
  // 1) pohyb lode: šípka = kam sa loď naozaj posúva voči trupu (unášanie, cúvanie)
  {
    const x = xs[0];
    dialBg(x, cy, r);
    ticks(x, 12);
    hull(x, 1);
    if (sog > 0.08) arrow(x, mov, 0.05, 0.3 + 0.55 * clamp(kn / 7, 0, 1), B.u < -0.05 ? '#ff8a78' : '#4fd2ff', Math.max(3, r * 0.08));
    txt(kn.toFixed(1) + ' kn', x, cy + r * 0.62, Math.max(10, r * 0.22), '#fff', 'center', 800);
    const ld = Math.round(Math.abs(mov) / D2R);
    const [t, col] = sog < 0.08 ? ['stojí', '#9aa6ad'] : B.u < -0.05 ? ['CÚVA', '#ff8a78'] : ld < 2 ? ['rovno', '#7dff9a'] : ['unáša ' + ld + '° ' + (mov > 0 ? '▶' : '◀'), ld > 20 ? '#ffd23f' : '#cfd6da'];
    txt(t, x, y0 + 8, Math.max(9, r * 0.15), col, 'center', 800);
  }
  // 2) vietor voči lodi: odkiaľ fúka, pásmo proti vetru, sila podľa Beauforta
  {
    const x = xs[1];
    dialBg(x, cy, r);
    const twa = wrapA((G.TW.dir * Math.PI) / 180 - B.hdg), atwa = Math.abs(twa);
    c2.strokeStyle = 'rgba(224,69,58,.55)';
    c2.lineWidth = r * 0.12;
    c2.beginPath();
    c2.arc(x, cy, r * 0.8, twa - NOGO - Math.PI / 2, twa + NOGO - Math.PI / 2);
    c2.stroke();
    ticks(x, 16);
    hull(x, 0.8);
    arrow(x, twa, 0.98, 0.25, '#4fa3ff', Math.max(3, r * 0.09));
    const wk = G.TW.spd * KN;
    let bf = 0;
    while (bf < BF.length && wk >= BF[bf]) bf++;
    txt(bf + ' Bf · ' + Math.round(wk) + ' kn', x, cy + r * 0.62, Math.max(9, r * 0.17), '#cfe6f5', 'center', 800);
    const side = twa >= 0 ? 'z pravoboku' : 'z ľavoboku';
    const [t, col] = atwa < NOGO ? ['PROTI VETRU', '#ff8a78'] : atwa < 82 * D2R ? ['ostro ' + side, '#ffd23f'] : atwa < 120 * D2R ? [side, '#cfd6da'] : atwa < 158 * D2R ? ['zozadu ' + side, '#7dff9a'] : ['od kormy', '#7dff9a'];
    txt(t, x, y0 + 8, Math.max(9, r * 0.15), col, 'center', 800);
    const tag = G.shelter < 0.8 ? ['závetrie', '#9fb4c0'] : G.gust > 0.4 ? ['náraz ▲', '#7dff9a'] : G.gust < -0.4 ? ['útlm ▼', '#ffb0a0'] : [BF_N[bf], '#9fb4c0'];
    txt(tag[0], x, y0 - 6, Math.max(9, r * 0.14), tag[1], 'center', 700);
  }
  // 3) kompas: kurz prove hore, azúrová = kurz, ktorým sa loď naozaj pohybuje, žltá = cieľ, modrá = vietor
  {
    const x = xs[2];
    dialBg(x, cy, r);
    const hd = B.hdg, scr = (b: number) => wrapA(b - hd), deg = (a: number) => String(Math.round(((a / D2R) % 360 + 360) % 360) % 360).padStart(3, '0') + '°';
    for (let i = 0; i < 32; i++) {
      const a = scr((i * 360 / 32) * D2R) - Math.PI / 2, big = i % 4 === 0;
      c2.strokeStyle = big ? 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.35)';
      c2.lineWidth = big ? 1.6 : 1;
      c2.beginPath();
      c2.moveTo(x + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      c2.lineTo(x + Math.cos(a) * r * (big ? 0.8 : 0.87), cy + Math.sin(a) * r * (big ? 0.8 : 0.87));
      c2.stroke();
    }
    ['S', 'V', 'J', 'Z'].forEach((n, i) => {
      const a = scr(i * 90 * D2R) - Math.PI / 2;
      txt(n, x + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68, Math.max(8, r * 0.16), i === 0 ? '#ff8a78' : '#cfd6da', 'center', 800);
    });
    bug(x, cy, r * 0.99, scr((G.TW.dir * Math.PI) / 180), Math.max(6, r * 0.16), '#4fa3ff', '#0b2440');
    const cog = hd + mov;
    if (sog > 0.15) arrow(x, scr(cog), 0.1, 0.78, '#4fd2ff', Math.max(2, r * 0.05));
    if (ni) diamond(x, cy, r * 0.86, scr(ni.brg), Math.max(5, r * 0.14), '#ffd23f');
    c2.fillStyle = '#fff';
    c2.beginPath();
    c2.moveTo(x, cy - r * 0.78); c2.lineTo(x - r * 0.08, cy - r * 1.0); c2.lineTo(x + r * 0.08, cy - r * 1.0); c2.closePath();
    c2.fill();
    txt(deg(hd), x, cy - r * 0.22, Math.max(10, r * 0.25), '#fff', 'center', 800);
    if (sog > 0.15) txt('ide ' + deg(cog), x, cy + r * 0.04, fs, '#4fd2ff', 'center', 700);
    if (ni) {
      txt('cieľ ' + deg(ni.brg), x, cy + r * 0.27, fs, '#ffd23f', 'center', 800);
      const eta = sog > 0.15 && ni.vmc > 0.1 ? ni.dist / ni.vmc : 0;
      txt(fmtD(ni.dist) + (eta > 0 && eta < 36000 ? ' · ' + fmtT(eta) : ''), x, cy + r * 0.5, fs, '#ffd23f', 'center', 700);
    }
    const dp = B.depth, low = dp < B.def.draft + 1;
    txt('hĺbka ' + (dp < 10 ? dp.toFixed(1) : Math.round(dp)) + ' m', x, y0 + 8, Math.max(9, r * 0.15), low ? '#ff8a78' : '#cfe6f5', 'center', low ? 800 : 600);
  }
}
/** cieľ v 3D: krúžok s názvom a vzdialenosťou, layline na vode pri križovaní / plavbe po vetre */
function navHud(project: (p: number[]) => [number, number] | null, ni: NavInfo) {
  const top = UI.H - UI.panelH, t = ni.t;
  if ((ni.leg === 'beat' || ni.leg === 'run') && t.kind !== 'line' && layIn('3d') && B.type !== 'santamaria') {
    const L = Math.min(Math.max(ni.dist * 1.4, 150), 1600);
    ni.hdgs.forEach((h, i) => {
      // layline: z cieľa proti kurzu, ktorým sa k nemu príde
      const dx = -Math.sin(h), dz = Math.cos(h);
      c2.strokeStyle = i === 0 ? 'rgba(63,191,85,.75)' : 'rgba(224,69,58,.75)';
      c2.lineWidth = 2;
      c2.setLineDash([10, 8]);
      c2.beginPath();
      let pen = false;
      for (let k = 0; k <= 24; k++) {
        const d = (k / 24) * L, pp = project([t.x + dx * d, WL + 0.3, t.z + dz * d]);
        if (!pp || pp[1] > top) { pen = false; continue; }
        if (pen) c2.lineTo(pp[0], pp[1]); else c2.moveTo(pp[0], pp[1]);
        pen = true;
      }
      c2.stroke();
      c2.setLineDash([]);
    });
  }
  const pp = project([t.x, WL + (t.kind === 'port' ? 6 : 4), t.z]);
  if (!pp || pp[1] > top) return;
  const col = t.kind === 'buoy' ? '#ff9a3a' : '#ffd23f';
  c2.strokeStyle = col;
  c2.lineWidth = 2;
  c2.beginPath();
  c2.arc(pp[0], pp[1], 10, 0, 7);
  c2.stroke();
  txt((t.kind === 'manual' ? '⚑ ' : '') + t.name + ' · ' + fmtD(ni.dist), pp[0], pp[1] - 18, 12, col, 'center', 700);
}
