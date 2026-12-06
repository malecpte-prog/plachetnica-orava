import { clamp, wrapA } from '../core/math';
import { B, G, KN, fleet } from '../game/state';
import { fmtT, reg } from '../game/regatta';
import { CL, DK, GS, GX0, GZ0, HT, MK, MS, MX, MZ, NX, NZ, PLACES, WL } from '../world/data';
import { LX0, LX1, LZ0, LZ1, UI, mmRect } from './layout';
import { WHEEL_TURN } from './input';

// Prístroje v kokpite, šoty, kormidlo, regata a minimapa – kreslené na 2D plátno nad 3D scénou.
let c2: CanvasRenderingContext2D;
const mmImg = document.createElement('canvas');

export function initHud(ov: HTMLCanvasElement): void {
  c2 = ov.getContext('2d')!;
  // podklad minimapy: voda podľa hĺbky, krajina podľa pokrývky s tieňovaním svahov
  mmImg.width = MX;
  mmImg.height = MZ;
  const g = mmImg.getContext('2d')!, id = g.createImageData(MX, MZ);
  for (let j = 0; j < MZ; j++)
    for (let i = 0; i < MX; i++) {
      const k = j * MX + i, x = GX0 + i * MS, z = GZ0 + j * MS;
      const ti = Math.min(NX - 1, Math.round((x - GX0) / GS)), tj = Math.min(NZ - 1, Math.round((z - GZ0) / GS)), tk = tj * NX + ti;
      let c: number[];
      if (MK[k] > 127) {
        const d = DK[k] / 255;
        c = [60 - d * 30, 130 - d * 40, 170 - d * 20];
      } else {
        const cc = CL[tk];
        c = cc === 0 ? [44, 84, 46] : cc === 3 ? [200, 180, 160] : cc === 2 ? [170, 160, 105] : [110, 150, 85];
        const hh = HT[tk], hr = HT[Math.min(NX * NZ - 1, tk + 1)], hd = HT[Math.min(NX * NZ - 1, tk + NX)];
        const sh = clamp(1 + ((hh - hr + hh - hd) / GS) * 1.2, 0.6, 1.4);
        c = c.map((v) => v * sh);
      }
      id.data[k * 4] = c[0]; id.data[k * 4 + 1] = c[1]; id.data[k * 4 + 2] = c[2]; id.data[k * 4 + 3] = 255;
    }
  g.putImageData(id, 0, 0);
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

function minimap() {
  const R = mmRect(), sx = (x: number) => R.x + ((x - LX0) / (LX1 - LX0)) * R.w, sy = (z: number) => R.y + ((z - LZ0) / (LZ1 - LZ0)) * R.h;
  const big = UI.mapBig, fs = big ? 13 : 9;
  c2.save();
  c2.beginPath();
  c2.rect(R.x, R.y, R.w, R.h);
  c2.clip();
  const ix = (LX0 - GX0) / MS, iz = (LZ0 - GZ0) / MS;
  c2.globalAlpha = 0.92;
  c2.drawImage(mmImg, ix, iz, (LX1 - LX0) / MS, (LZ1 - LZ0) / MS, R.x, R.y, R.w, R.h);
  c2.globalAlpha = 1;
  for (const [n, p] of PLACES) {
    const x = sx(p[0]), y = sy(p[1]);
    c2.fillStyle = '#fff';
    c2.fillRect(x - 2, y - 2, 4, 4);
    c2.font = '600 ' + fs + 'px system-ui,sans-serif';
    c2.textAlign = 'center';
    c2.textBaseline = 'bottom';
    c2.lineWidth = 3;
    c2.strokeStyle = 'rgba(0,0,0,.7)';
    c2.strokeText(n, x, y - 4);
    c2.fillStyle = '#fff';
    c2.fillText(n, x, y - 4);
  }
  if (reg.on)
    reg.marks.forEach((m, i) => {
      c2.fillStyle = i === reg.idx ? '#ffd23f' : '#ff7a1a';
      c2.beginPath();
      c2.arc(sx(m[0]), sy(m[1]), big ? 5 : 3, 0, 7);
      c2.fill();
    });
  // ostatné lode
  c2.fillStyle = '#ffd23f';
  for (const b of fleet) if (b !== B) { c2.beginPath(); c2.arc(sx(b.x), sy(b.z), big ? 3.5 : 2.2, 0, 7); c2.fill(); }
  const px = sx(B.x), py = sy(B.z), s = big ? 11 : 7;
  c2.translate(px, py);
  c2.rotate(B.hdg);
  c2.fillStyle = '#ffffff';
  c2.strokeStyle = '#000';
  c2.lineWidth = 1.5;
  c2.beginPath();
  c2.moveTo(0, -s);
  c2.lineTo(s * 0.55, s * 0.7);
  c2.lineTo(-s * 0.55, s * 0.7);
  c2.closePath();
  c2.fill();
  c2.stroke();
  c2.restore();
  c2.strokeStyle = 'rgba(255,255,255,.7)';
  c2.lineWidth = 1.5;
  c2.strokeRect(R.x, R.y, R.w, R.h);
  // šípka vetra
  const wa = (G.TW.dir * Math.PI) / 180, wx = R.x + R.w - 16, wy = R.y + R.h - 16;
  c2.save();
  c2.translate(wx, wy);
  c2.rotate(wa + Math.PI);
  c2.strokeStyle = '#bfe6ff';
  c2.lineWidth = 2;
  c2.beginPath();
  c2.moveTo(0, -10); c2.lineTo(0, 10);
  c2.moveTo(-4, 4); c2.lineTo(0, 10); c2.lineTo(4, 4);
  c2.stroke();
  c2.restore();
  if (big) txt('Ťukni pre zatvorenie', R.x + R.w / 2, R.y + R.h + 12, 12, '#fff');
}

/** project: svet → obrazovka (null = za kamerou) */
export function hud(project: (p: number[]) => [number, number] | null): void {
  const { W, H, dprO } = UI;
  c2.setTransform(dprO, 0, 0, dprO, 0, 0);
  c2.clearRect(0, 0, W, H);
  if (G.state === 'title') { minimap(); return; }
  const y0 = H - UI.panelH, d = UI.d, r = d / 2, cy = y0 + UI.panelH / 2;
  const g = c2.createLinearGradient(0, y0, 0, H);
  g.addColorStop(0, 'rgba(10,16,20,0)');
  g.addColorStop(0.35, 'rgba(10,16,20,.55)');
  g.addColorStop(1, 'rgba(10,16,20,.8)');
  c2.fillStyle = g;
  c2.fillRect(UI.px0 - 20, y0, UI.px1 - UI.px0 + 40, UI.panelH);
  const gap = (UI.px1 - UI.px0 - 4.3 * d) / 5;
  const xs = [UI.px0 + gap + r, UI.px0 + gap * 2 + d + r, UI.px0 + gap * 3 + d * 2 + r, UI.px0 + gap * 4 + d * 3 + d * 0.65];

  // rýchlomer
  {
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
    txt(kn.toFixed(1), x, cy + r * 0.36, Math.max(11, r * 0.3), '#fff', 'center', 800);
    txt('kn', x, cy + r * 0.62, Math.max(8, r * 0.14), '#9aa6ad');
  }
  // ukazovateľ vetra
  {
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
    const twa = wrapA((G.TW.dir * Math.PI) / 180 - B.hdg);
    arrow(twa, 'rgba(255,255,255,.55)', 0.3);
    arrow(B.AW.a, '#ffd23f', 0.42);
    txt(Math.round((Math.abs(B.AW.a) * 180) / Math.PI) + '°', x, cy + r * 0.58, Math.max(9, r * 0.17), '#ffd23f', 'center', 700);
    txt('vietor ' + (G.TW.spd * KN).toFixed(0) + ' kn', x, y0 + 8, Math.max(9, r * 0.15), '#cfe6f5');
  }
  // kurz, náklon, VMG
  {
    const x = xs[2];
    dialBg(x, cy, r);
    const hd = (((B.hdg * 180) / Math.PI) % 360 + 360) % 360;
    txt(String(Math.round(hd)).padStart(3, '0') + '°', x, cy - r * 0.32, Math.max(11, r * 0.27), '#fff', 'center', 800);
    txt('kurz', x, cy - r * 0.62, Math.max(8, r * 0.13), '#9aa6ad');
    const hdeg = ((B.heel + B.rollW) * 180) / Math.PI;
    c2.strokeStyle = 'rgba(255,255,255,.35)';
    c2.lineWidth = 2;
    c2.beginPath();
    c2.arc(x, cy + r * 0.05, r * 0.62, Math.PI * 0.15, Math.PI * 0.85);
    c2.stroke();
    const ha = Math.PI / 2 - (clamp(hdeg, -45, 45) * Math.PI) / 180;
    c2.strokeStyle = Math.abs(hdeg) > 28 ? '#ff5a46' : '#7dff9a';
    c2.lineWidth = 3;
    c2.beginPath();
    c2.moveTo(x, cy + r * 0.05);
    c2.lineTo(x + Math.cos(ha) * r * 0.62, cy + r * 0.05 + Math.sin(ha) * r * 0.62);
    c2.stroke();
    txt('náklon ' + Math.abs(Math.round(hdeg)) + '°', x, cy + r * 0.45, Math.max(8, r * 0.14), Math.abs(hdeg) > 28 ? '#ff8a78' : '#cfd6da');
    txt('VMG ' + (G.vmg < 0 ? '↓' : '↑') + Math.abs(G.vmg * KN).toFixed(1), x, cy + r * 0.7, Math.max(8, r * 0.14), '#9fd8ff');
  }
  // motorový čln: plyn, smer chodu, kĺzanie
  if (!B.def.sails) {
    const x0 = xs[3] - d * 0.65, w = d * 1.3, rowH = Math.min(r * 0.62, 26);
    c2.fillStyle = 'rgba(8,14,18,.85)';
    c2.fillRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    c2.strokeStyle = '#4a545c';
    c2.lineWidth = 2;
    c2.strokeRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    const bx = x0 + 8, bw = w - 16, yy = cy - rowH * 0.8;
    const gear = B.anchored ? 'KOTVA' : B.thr < -0.02 ? 'SPÄŤ' : B.thr > 0.02 ? 'VPRED' : 'NEUTRÁL';
    txt('PLYN', bx, yy - rowH * 0.38, Math.max(8, rowH * 0.36), '#cfd6da', 'left', 700);
    txt(gear, bx + bw, yy - rowH * 0.38, Math.max(8, rowH * 0.34), B.thr < -0.02 ? '#ffb0a0' : '#7dff9a', 'right', 700);
    c2.fillStyle = '#22292e';
    c2.fillRect(bx, yy, bw, rowH * 0.32);
    c2.fillStyle = B.thr < 0 ? '#ff8a78' : '#ffd23f';
    c2.fillRect(bx, yy, bw * Math.abs(B.thr), rowH * 0.32);
    const kn = B.u * KN, pl = kn > 16 ? 'KĹŽE PO HLADINE' : kn > 8 ? 'PRECHOD DO KĹZANIA' : 'VÝTLAK';
    txt(pl, bx, yy + rowH * 1.05, Math.max(8, rowH * 0.36), kn > 16 ? '#7dff9a' : kn > 8 ? '#ffd23f' : '#cfd6da', 'left', 700);
    txt('provou ' + Math.round((B.trim * 180) / Math.PI) + '°', bx + bw, yy + rowH * 1.05, Math.max(8, rowH * 0.32), '#9aa6ad', 'right', 600);
  }
  // indikátory trimu
  if (B.def.sails) {
    const x0 = xs[3] - d * 0.65, w = d * 1.3, rowH = Math.min(r * 0.62, 26), hd = B.headsail === 'spi' ? 'SPINAKER' : 'KOSATKA';
    const al = B.alphas;
    const rows: [string, number, boolean][] = [['HLAVNÁ', al.m, al.mLuff], [B.change > 0 ? 'VÝMENA…' : hd, al.h, al.hLuff && al.hs > 0.2]];
    c2.fillStyle = 'rgba(8,14,18,.85)';
    c2.fillRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    c2.strokeStyle = '#4a545c';
    c2.lineWidth = 2;
    c2.strokeRect(x0, cy - rowH * 1.6, w, rowH * 3.2);
    rows.forEach(([n, a, lf], i) => {
      const yy = cy - rowH * 0.8 + i * rowH * 1.55, bx = x0 + 8, bw = w - 16;
      txt(n, bx, yy - rowH * 0.38, Math.max(8, rowH * 0.36), '#cfd6da', 'left', 700);
      c2.fillStyle = '#22292e';
      c2.fillRect(bx, yy, bw, rowH * 0.32);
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
    if (s.k === 'thr') { thrSlider(s); continue; }
    const v = s.k === 'main' ? B.main : B.head, yy = s.y1 - (s.y1 - s.y0) * v;
    c2.fillStyle = 'rgba(0,0,0,.4)';
    c2.fillRect(s.x - s.w / 2, s.y0, s.w, s.y1 - s.y0);
    c2.fillStyle = 'rgba(220,230,235,.35)';
    c2.fillRect(s.x - s.w / 2, yy, s.w, s.y1 - yy);
    c2.fillStyle = '#e8eef1';
    c2.fillRect(s.x - s.w / 2 - 4, yy - 5, s.w + 8, 10);
    const lb = s.k === 'main' ? 'HLAVNÁ' : B.headsail === 'spi' ? 'SPI' : 'KOSAT.';
    txt(lb, s.x, s.y0 - 26, 11, '#e8eef1', 'center', 700);
    txt(Math.round(v * 100) + '%', s.x, s.y0 - 12, 10, '#b8c4ca');
  }
  const s0 = UI.sliders[0];
  if (B.def.sails) txt('povoľ ↑', s0.x - s0.w * 0.6, s0.y0 + 8, 10, 'rgba(255,255,255,.55)', 'right');
  if (B.def.sails) txt('pritiahni ↓', s0.x - s0.w * 0.6, s0.y1 - 8, 10, 'rgba(255,255,255,.55)', 'right');
  // koleso kormidla (drží polohu) + rýchly prehľad motora a plachiet
  {
    const { x, y, r } = UI.wheel, ang = B.rudTarget * WHEEL_TURN;
    c2.save();
    c2.translate(x, y);
    c2.beginPath(); c2.arc(0, 0, r * 1.08, 0, 7); c2.fillStyle = 'rgba(8,14,18,.55)'; c2.fill();
    c2.rotate(ang);
    c2.lineCap = 'round';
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
    c2.restore();
    // ručička polohy kormidla
    const deg = Math.round((B.rud * 180) / Math.PI);
    txt(deg === 0 ? 'kormidlo 0°' : (deg < 0 ? '◀ ' : '') + Math.abs(deg) + '°' + (deg > 0 ? ' ▶' : ''), x, y - r * 1.08 - 10, 11, 'rgba(255,255,255,.8)');
    let info = '';
    if (B.anchored) info = 'na kotve';
    else if (B.def.motor === 'aux' && (B.motor !== 0 || Math.abs(B.thr) > 0.02)) info += B.motor > 0 ? 'motor ' + '▲'.repeat(B.motor) : B.motor < 0 ? 'motor ▼' : 'motor dobieha';
    if (B.def.sails && !B.anchored && (!B.sailsUp || B.sailUp < 1)) info += (info ? ' · ' : '') + (B.sailsUp ? 'plachty hore…' : B.sailUp > 0 ? 'plachty dole…' : 'plachty stiahnuté');
    if (info) txt(info, x, y - r * 1.08 - 26, 11, '#ffd23f', 'center', 700);
  }
  // regata
  if (reg.on) {
    const m = reg.marks[reg.idx], dd = Math.hypot(m[0] - B.x, m[1] - B.z);
    if (reg.cd > 0) txt('Štart za ' + Math.ceil(reg.cd) + ' s', W / 2, H * 0.42, 26, '#ffd23f', 'center', 800);
    else txt(fmtT(reg.t) + '  ·  ' + reg.names[reg.idx] + ' ' + Math.round(dd) + ' m', W / 2, 96, 16, '#fff', 'center', 700);
    const pp = project([m[0], WL + 5, m[1]]);
    if (pp && pp[1] < H - UI.panelH) {
      c2.strokeStyle = '#ffd23f';
      c2.lineWidth = 2;
      c2.beginPath();
      c2.arc(pp[0], pp[1], 10, 0, 7);
      c2.stroke();
      txt(Math.round(dd) + ' m', pp[0], pp[1] - 18, 12, '#ffd23f');
    }
  }
  if (B.knock > 0 || B.aground > 0) txt(B.knock > 0 ? 'PREVRÁTENIE' : 'NA BREHU', W / 2, 92, 18, '#ff5a46', 'center', 800);
  if (B.headsail === 'spi' && B.change === 0 && Math.abs(B.AW.a) < 1.1 && Math.floor(G.simT * 3) % 2)
    txt('Spinaker kolabuje – odpadni z vetra', W / 2, y0 - 16, 14, '#ffb0a0', 'center', 700);
  minimap();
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
