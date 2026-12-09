import { clamp } from '../core/math';
import { B } from '../game/state';
import { BRACE, SAIL_N, SAIL_SK, toggleCarrackSail } from '../game/carrack';
import { UI, mmRect } from './layout';
import { beep } from './audio';

/*
 * Santa María: vpravo dole 5 vodorovných posúvníkov (cevadera, trinquete, hlavná, gavia, mezana),
 * vedľa každého tlačidlo s ikonkou plachty (vytiahnutá / stiahnutá – ikonka ukazuje stav).
 * Ráhnové plachty: posúvník = natočenie ráhna (stred = naprieč loďou, doprava = pravé rameno dozadu,
 * t. j. ráhno sa otočí v smere hodinových ručičiek pri pohľade zhora). Mezana: vľavo pritiahnutá, vpravo povolená.
 * Vedľa riadkov je pohľad zhora: loď, ráhna zafarbené podľa toho, či plachta ťahá (zelená), trepoce (žltá),
 * alebo je opretá (červená), a šípka zdanlivého vetra.
 */

interface Row { y: number; h: number; bx: number; bs: number; sx: number; sw: number }
export const CR = { x: 0, y: 0, w: 0, rows: [] as Row[], top: { x: 0, y: 0, s: 0 } };
/** dotyk / myš ťahá posúvník: id prsta → plachta */
const drag = new Map<number, number>();

/** rozmiestnenie (volá layout); vracia ľavý okraj, po ktorý môžu siahať prístroje */
export function crLayout(): number {
  const { W, H } = UI, mm = mmRect(true);
  const w = clamp(W * 0.3, 210, 330), top = mm.y + mm.h + 10, bottom = H - 8;
  const rh = clamp((bottom - top) / SAIL_N, 30, 52);
  CR.x = W - w - 8; CR.w = w; CR.y = bottom - rh * SAIL_N;
  CR.rows = [];
  for (let i = 0; i < SAIL_N; i++) {
    const y = CR.y + i * rh, bs = rh - 6;
    CR.rows.push({ y, h: rh, bx: CR.x + 2, bs, sx: CR.x + bs + 16, sw: w - bs - 26 });
  }
  const s = clamp(Math.min(UI.panelH, rh * 3.2), 80, 150);
  CR.top = { x: CR.x - s - 8, y: H - s - 8, s };
  return CR.top.x;
}

const rowAt = (x: number, y: number) => CR.rows.findIndex((r) => y >= r.y && y < r.y + r.h && x >= CR.x - 4 && x <= CR.x + CR.w + 8);
const isMiz = (i: number) => i === 4;
function setFromX(i: number, x: number): void {
  const r = CR.rows[i], v = clamp((x - r.sx) / r.sw, 0, 1);
  B.cr.tgt[i] = isMiz(i) ? v : v * 2 - 1;
  B.cr.sel = i;
}

/** stlačenie (dotyk / myš): true = patrí ovládaču plachiet */
export function crDown(id: number, x: number, y: number): boolean {
  if (B.type !== 'santamaria') return false;
  const i = rowAt(x, y);
  if (i < 0) return false;
  const r = CR.rows[i];
  if (x < r.bx + r.bs + 6) { toggleCarrackSail(i); beep(560, 0.06, 0.06); return true; }
  drag.set(id, i);
  setFromX(i, x);
  return true;
}
export function crMove(id: number, x: number): void {
  const i = drag.get(id);
  if (i !== undefined) setFromX(i, x);
}
export function crUp(id: number): void { drag.delete(id); }
export const crHit = (x: number, y: number) => B.type === 'santamaria' && rowAt(x, y) >= 0;

/** klávesnica: posun vybraného posúvníka */
export function crNudge(d: number): void {
  const c = B.cr, i = c.sel;
  c.tgt[i] = clamp(c.tgt[i] + d * (isMiz(i) ? 0.5 : 1), isMiz(i) ? 0 : -1, 1);
}

const COL: Record<number, string> = { 1: '#5fd37a', 0: '#ffd23f', [-1]: '#ff5a46', 2: '#7d878d' };

function text(c2: CanvasRenderingContext2D, t: string, x: number, y: number, sz: number, col: string, al: CanvasTextAlign = 'left') {
  c2.font = '700 ' + sz + 'px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  c2.fillStyle = col;
  c2.textAlign = al;
  c2.textBaseline = 'middle';
  c2.fillText(t, x, y);
}

/** ikonka plachty: ráhno + plachta (vydutá podľa vytiahnutia) alebo zvinutý zväzok pod ráhnom */
function icon(c2: CanvasRenderingContext2D, i: number, x: number, y: number, s: number, up: number, on: boolean) {
  c2.fillStyle = on ? 'rgba(40,70,48,.85)' : 'rgba(8,14,18,.85)';
  c2.strokeStyle = on ? '#5fd37a' : '#4a545c';
  c2.lineWidth = 2;
  c2.beginPath(); c2.roundRect(x, y, s, s, 7); c2.fill(); c2.stroke();
  const cx = x + s / 2, t = y + s * 0.2, L = s * 0.36, drop = s * 0.6 * Math.max(0.12, up);
  c2.lineCap = 'round';
  if (isMiz(i)) {
    // latinská plachta: šikmé ráhno a trojuholník
    const a = [cx - L, t + s * 0.52], h = [cx + L * 0.9, t - s * 0.04];
    c2.strokeStyle = '#a9824f'; c2.lineWidth = Math.max(2, s * 0.07);
    c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(h[0], h[1]); c2.stroke();
    if (up > 0.08) {
      c2.fillStyle = '#e8dcc0';
      c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(h[0], h[1]);
      c2.quadraticCurveTo(cx + L * 0.5, t + s * 0.5 * up, cx + L * 0.55 * up, a[1] + s * 0.06 * up); c2.closePath(); c2.fill();
    } else {
      c2.strokeStyle = '#d8cbb0'; c2.lineWidth = Math.max(3, s * 0.11);
      c2.beginPath(); c2.moveTo(a[0] + L * 0.2, a[1] - s * 0.08); c2.lineTo(h[0] - L * 0.2, h[1] + s * 0.06); c2.stroke();
    }
  } else {
    c2.strokeStyle = '#a9824f'; c2.lineWidth = Math.max(2, s * 0.07);
    c2.beginPath(); c2.moveTo(cx - L, t); c2.lineTo(cx + L, t); c2.stroke();
    if (up > 0.08) {
      c2.fillStyle = '#e8dcc0';
      c2.beginPath(); c2.moveTo(cx - L * 0.92, t);
      c2.lineTo(cx + L * 0.92, t);
      c2.quadraticCurveTo(cx + L * 1.12, t + drop * 0.6, cx + L * 0.95, t + drop);
      c2.quadraticCurveTo(cx, t + drop * 1.12, cx - L * 0.95, t + drop);
      c2.quadraticCurveTo(cx - L * 1.12, t + drop * 0.6, cx - L * 0.92, t); c2.fill();
      // kríž na trinquete a hlavnej
      if ((i === 1 || i === 2) && up > 0.5) {
        c2.strokeStyle = '#b8392e'; c2.lineWidth = Math.max(1.5, s * 0.06);
        const my = t + drop * 0.5;
        c2.beginPath(); c2.moveTo(cx, my - drop * 0.3); c2.lineTo(cx, my + drop * 0.3); c2.moveTo(cx - L * 0.32, my); c2.lineTo(cx + L * 0.32, my); c2.stroke();
      }
    } else {
      // zvinutá plachta pod ráhnom
      c2.strokeStyle = '#d8cbb0'; c2.lineWidth = Math.max(3, s * 0.12);
      c2.beginPath(); c2.moveTo(cx - L * 0.85, t + s * 0.08); c2.lineTo(cx + L * 0.85, t + s * 0.08); c2.stroke();
    }
  }
  // šípka hore / dole počas vyťahovania
  if (on !== up > 0.98 && (on || up > 0.02)) {
    text(c2, on ? '▲' : '▼', x + s - 7, y + s - 8, Math.max(8, s * 0.26), on ? '#7dff9a' : '#ffb0a0', 'center');
  }
}

export function drawCarrack(c2: CanvasRenderingContext2D): void {
  const c = B.cr;
  c2.save();
  c2.fillStyle = 'rgba(8,14,18,.55)';
  c2.beginPath(); c2.roundRect(CR.x - 6, CR.y - 6, CR.w + 12, CR.rows.length * (CR.rows[0]?.h ?? 0) + 10, 10); c2.fill();
  CR.rows.forEach((r, i) => {
    const sel = c.sel === i, st = c.st[i];
    icon(c2, i, r.bx, r.y + 3, r.bs, c.up[i], c.set[i]);
    const ty = r.y + r.h * 0.64, fs = clamp(r.h * 0.27, 9, 13);
    text(c2, SAIL_SK[i], r.sx, r.y + r.h * 0.24, fs, sel ? '#ffe48a' : '#cfd6da');
    if (st !== 2) text(c2, st === 1 ? 'ťahá' : st === 0 ? 'trepoce' : 'opretá', r.sx + r.sw, r.y + r.h * 0.24, fs * 0.92, COL[st], 'right');
    // dráha
    c2.fillStyle = '#22292e';
    c2.fillRect(r.sx, ty - 3, r.sw, 6);
    if (!isMiz(i)) {
      c2.fillStyle = 'rgba(255,255,255,.35)';
      c2.fillRect(r.sx + r.sw / 2 - 1, ty - 7, 2, 14);
    }
    // skutočná poloha ráhna (posádka ho brasuje postupne)
    const act = isMiz(i) ? clamp((Math.abs(c.ang[4]) - 0.05) / 1.25, 0, 1) : (c.ang[i] / BRACE + 1) / 2;
    c2.fillStyle = 'rgba(232,238,241,.45)';
    c2.fillRect(r.sx + r.sw * act - 1.5, ty - 6, 3, 12);
    // jazdec = požadovaná poloha
    const v = isMiz(i) ? c.tgt[4] : (c.tgt[i] + 1) / 2, kx = r.sx + r.sw * v, kr = clamp(r.h * 0.2, 7, 11);
    c2.fillStyle = c.up[i] > 0.02 ? COL[st] : '#9aa6ad';
    c2.strokeStyle = sel ? '#ffe48a' : 'rgba(0,0,0,.6)';
    c2.lineWidth = sel ? 2.5 : 1.5;
    c2.beginPath(); c2.arc(kx, ty, kr, 0, 7); c2.fill(); c2.stroke();
  });
  if (CR.rows.length) {
    const r = CR.rows[4], fs = clamp(r.h * 0.22, 8, 11), y = r.y + r.h - 4;
    text(c2, 'pritiahnutá', r.sx, y, fs, 'rgba(255,255,255,.5)');
    text(c2, 'povolená', r.sx + r.sw, y, fs, 'rgba(255,255,255,.5)', 'right');
  }
  topView(c2);
  c2.restore();
}

/** pohľad zhora: prova hore, ráhna podľa natočenia a stavu plachty, šípka zdanlivého vetra */
function topView(c2: CanvasRenderingContext2D) {
  const { x, y, s } = CR.top, c = B.cr, cx = x + s / 2, cy = y + s / 2, k = s / 34; // 34 m na šírku
  c2.fillStyle = 'rgba(8,14,18,.8)';
  c2.strokeStyle = '#4a545c'; c2.lineWidth = 2;
  c2.beginPath(); c2.roundRect(x, y, s, s, 10); c2.fill(); c2.stroke();
  const P = (px: number, pz: number): [number, number] => [cx + px * k, cy + (pz - 0.5) * k];
  // trup
  c2.fillStyle = '#6b5033';
  c2.beginPath();
  const pts: [number, number][] = [[0, -12.5], [2.6, -8], [3.9, -1], [3.7, 7], [2.8, 11], [-2.8, 11], [-3.7, 7], [-3.9, -1], [-2.6, -8]];
  pts.forEach((p, n) => { const [a, b] = P(p[0], p[1]); if (n) c2.lineTo(a, b); else c2.moveTo(a, b); });
  c2.closePath(); c2.fill();
  // čelen
  c2.strokeStyle = '#8a6a44'; c2.lineWidth = 2;
  c2.beginPath(); c2.moveTo(...P(0, -12.5)); c2.lineTo(...P(0, -15.5)); c2.stroke();
  // ráhna: z, polovičná dĺžka
  const yards: [number, number][] = [[-14.8, 4.9], [-8.7, 5.25], [1.6, 7.15], [0.2, 3.35]];
  c2.lineCap = 'round';
  yards.forEach(([z, L], i) => {
    const a = c.ang[i], dx = Math.cos(a) * L, dz = Math.sin(a) * L;
    c2.strokeStyle = COL[c.st[i]];
    c2.lineWidth = c.up[i] > 0.02 ? Math.max(3, k * 0.9) : Math.max(1.5, k * 0.4);
    c2.globalAlpha = c.up[i] > 0.02 ? 1 : 0.6;
    c2.beginPath(); c2.moveTo(...P(-dx, z - dz)); c2.lineTo(...P(dx, z + dz)); c2.stroke();
  });
  // mezana: ráhno zo stožiara dozadu
  {
    const b = c.ang[4], L = 6.5;
    c2.strokeStyle = COL[c.st[4]];
    c2.globalAlpha = c.up[4] > 0.02 ? 1 : 0.6;
    c2.lineWidth = c.up[4] > 0.02 ? Math.max(3, k * 0.9) : Math.max(1.5, k * 0.4);
    c2.beginPath(); c2.moveTo(...P(0, 8.2)); c2.lineTo(...P(Math.sin(b) * L, 8.2 + Math.cos(b) * L)); c2.stroke();
  }
  c2.globalAlpha = 1;
  // zdanlivý vietor: šípka z jeho smeru do stredu
  const a = B.AW.a, R = s * 0.46, ax = cx + Math.sin(a) * R, ay = cy - Math.cos(a) * R, bx = cx + Math.sin(a) * R * 0.62, by = cy - Math.cos(a) * R * 0.62;
  c2.strokeStyle = '#7dd3ff'; c2.lineWidth = 3;
  c2.beginPath(); c2.moveTo(ax, ay); c2.lineTo(bx, by); c2.stroke();
  const h = Math.atan2(by - ay, bx - ax);
  c2.fillStyle = '#7dd3ff';
  c2.beginPath(); c2.moveTo(bx + Math.cos(h) * 4, by + Math.sin(h) * 4);
  c2.lineTo(bx - Math.cos(h - 0.5) * 9, by - Math.sin(h - 0.5) * 9); c2.lineTo(bx - Math.cos(h + 0.5) * 9, by - Math.sin(h + 0.5) * 9); c2.closePath(); c2.fill();
}
