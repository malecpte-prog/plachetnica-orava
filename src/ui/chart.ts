import { DEV, teleport } from '../game/dev';
import { clamp, hash } from '../core/math';
import { B, FOOT, G, KN, fleet } from '../game/state';
import { reg } from '../game/regatta';
import { HARBORS, PIERS } from '../game/harbors';
import { CAR, bonusHarbor, hasLic, job, radio } from '../game/career';
import { canManual, layIn, navInfo, navTarget, setManual } from '../game/nav';
import { windAt, type WindPt } from '../game/wind';
import { DP, GX0, GZ0, MK, MS, MX, MZ, PLACES, depthAt, maskAt } from '../world/data';
import { LX0, LX1, LZ0, LZ1, UI, mmRect } from './layout';
import { say } from './messages';
import orthoUrl from '../assets/terrain/orto.webp';
import { BRIDGE } from '../game/bridge';
import { RADAR, RANGES, drawRadar, radarActive } from './radar';

/*
 * Mapa v štýle námornej mapy: súš z ortofota (zosvetlená), voda podľa hĺbky v pásmach
 * (plytko tmavšia modrá, hlboko takmer biela), izobaty 2/5/10/20/30 m a čísla hĺbok.
 * Minimapa má stupne priblíženia (+/−), veľká mapa sa zväčšuje dvoma prstami, kolieskom a posúva ťahaním.
 */
const chart = document.createElement('canvas');
const BANDS = [2, 5, 10, 20, 30];
const BAND_COL = [[120, 176, 218], [156, 202, 233], [192, 223, 243], [219, 236, 249], [234, 245, 252], [243, 249, 253]];
const band = (d: number) => { let k = 0; while (k < BANDS.length && d >= BANDS[k]) k++; return k; };

function paintChart(ortho: HTMLImageElement | null) {
  chart.width = MX;
  chart.height = MZ;
  const g = chart.getContext('2d')!;
  g.fillStyle = '#e6dcb4';
  g.fillRect(0, 0, MX, MZ);
  if (ortho) g.drawImage(ortho, 0, 0, MX, MZ);
  const id = g.getImageData(0, 0, MX, MZ), px = id.data;
  for (let j = 0; j < MZ; j++)
    for (let i = 0; i < MX; i++) {
      const k = j * MX + i, w = MK[k] / 255;
      // súš: zosvetliť a trochu do béžova (mapa, nie fotka)
      let r = px[k * 4] * 0.55 + 112, gg = px[k * 4 + 1] * 0.55 + 104, b = px[k * 4 + 2] * 0.5 + 80;
      if (w > 0.02) {
        const d = DP[k] / 5, bc = BAND_COL[band(d)];
        const t = clamp((w - 0.3) / 0.4, 0, 1);
        r = r * (1 - t) + bc[0] * t; gg = gg * (1 - t) + bc[1] * t; b = b * (1 - t) + bc[2] * t;
        // izobata: susedný bod v inom pásme
        if (w > 0.6) {
          const bn = band(d);
          const nb = (q: number) => MK[q] > 150 && band(DP[q] / 5) !== bn;
          if ((i < MX - 1 && nb(k + 1)) || (j < MZ - 1 && nb(k + MX))) { r = 70; gg = 120; b = 170; }
        }
        // pobrežná čiara
        if (w > 0.5 && ((i < MX - 1 && MK[k + 1] < 128) || (j < MZ - 1 && MK[k + MX] < 128) || (i > 0 && MK[k - 1] < 128) || (j > 0 && MK[k - MX] < 128))) { r = 60; gg = 60; b = 55; }
      }
      px[k * 4] = r; px[k * 4 + 1] = gg; px[k * 4 + 2] = b; px[k * 4 + 3] = 255;
    }
  g.putImageData(id, 0, 0);
}

export function initChart(): void {
  paintChart(null);
  const im = new Image();
  im.onload = () => paintChart(im);
  im.src = orthoUrl;
}

// --- výrez mapy ---
const ZOOMS = [1, 2, 4, 8, 16];
const FULL_W = LX1 - LX0;
export const MAP = { zi: 0, big: { cx: 0, cz: 0, w: FULL_W } };

/** výrez: stred a šírka vo svete pre minimapu alebo veľkú mapu */
function view() {
  const R = mmRect();
  if (UI.mapBig) {
    const v = MAP.big, h = (v.w * R.h) / R.w;
    return { R, x0: v.cx - v.w / 2, z0: v.cz - h / 2, w: v.w, h };
  }
  const z = ZOOMS[MAP.zi], w = FULL_W / z, h = (w * R.h) / R.w;
  let cx = (LX0 + LX1) / 2, cz = (LZ0 + LZ1) / 2;
  if (z > 1) {
    cx = clamp(FOOT.on ? FOOT.x : B.x, LX0 + w / 2, LX1 - w / 2);
    cz = clamp(FOOT.on ? FOOT.z : B.z, LZ0 + h / 2, LZ1 - h / 2);
  }
  return { R, x0: cx - w / 2, z0: cz - h / 2, w, h };
}

/** otvoriť veľkú mapu s rovnakým výrezom ako minimapa */
export function openBig(): void {
  const v = view();
  UI.mapBig = true;
  say('');
  MAP.big = { cx: v.x0 + v.w / 2, cz: v.z0 + v.h / 2, w: Math.min(FULL_W, v.w * 1.2) };
}
function clampBig() {
  const v = MAP.big;
  v.w = clamp(v.w, 250, FULL_W * 1.15);
  v.cx = clamp(v.cx, LX0, LX1);
  v.cz = clamp(v.cz, LZ0, LZ1);
}
/** zväčšenie okolo bodu obrazovky (f < 1 priblíži) */
export function zoomBigAt(px: number, py: number, f: number): void {
  const { R, x0, z0, w } = view(), k = R.w / w;
  const wx = x0 + (px - R.x) / k, wz = z0 + (py - R.y) / k;
  const v = MAP.big;
  v.w *= f;
  const k2 = R.w / clamp(v.w, 250, FULL_W * 1.15), h2 = R.h / k2;
  v.cx = wx - (px - R.x) / k2 + R.w / k2 / 2;
  v.cz = wz - (py - R.y) / k2 + h2 / 2;
  clampBig();
}
export function panBig(dx: number, dy: number): void {
  const { R, w } = view(), k = R.w / w;
  MAP.big.cx -= dx / k;
  MAP.big.cz -= dy / k;
  clampBig();
}

/** tlačidlá na mape: [id, x, y, veľkosť] */
export function mapButtons(): [string, number, number, number][] {
  const R = mmRect(), s = UI.mapBig ? 40 : 26, m = 4;
  if (UI.mapBig) return [['x', R.x + R.w - s - m, R.y + m, s], ['+', R.x + R.w - s - m, R.y + s + m * 3, s], ['-', R.x + R.w - s - m, R.y + 2 * s + m * 4, s], ['b', R.x + R.w - s - m, R.y + 3 * s + m * 5, s]];
  const small: [string, number, number, number][] = [['+', R.x + m, R.y + R.h - s - m, s], ['-', R.x + s + m * 2, R.y + R.h - s - m, s]];
  if (B.type === 'orava' && G.state !== 'title') small.push(['r', R.x + 2 * s + m * 3, R.y + R.h - s - m, s]); // radar ⇄ mapa
  return small;
}
/** ťuknutie na tlačidlo mapy; true = vybavené */
export function mapButton(x: number, y: number): boolean {
  for (const [id, bx, by, s] of mapButtons()) {
    if (x < bx - 4 || x > bx + s + 4 || y < by - 4 || y > by + s + 4) continue;
    const R = mmRect();
    if (id === 'r') RADAR.on = !RADAR.on;
    else if (radarActive(UI.mapBig) && (id === '+' || id === '-')) RADAR.ri = clamp(RADAR.ri + (id === '+' ? -1 : 1), 0, RANGES.length - 1);
    else if (id === 'x') UI.mapBig = false;
    else if (id === 'b') MAP.big = { cx: FOOT.on ? FOOT.x : B.x, cz: FOOT.on ? FOOT.z : B.z, w: MAP.big.w };
    else if (UI.mapBig) zoomBigAt(R.x + R.w / 2, R.y + R.h / 2, id === '+' ? 0.5 : 2);
    else MAP.zi = clamp(MAP.zi + (id === '+' ? 1 : -1), 0, ZOOMS.length - 1);
    return true;
  }
  return false;
}
export function zoomSmall(d: number): void { MAP.zi = clamp(MAP.zi + d, 0, ZOOMS.length - 1); }

// --- kreslenie ---
const wpt: WindPt = { dir: 0, spd: 0, gust: 0, shelter: 1 };
/**
 * ukazovateľ vetra v pravom dolnom rohu mapy: šípka (kam fúka, mapa je severom hore), rýchlosť v uzloch
 * a stupnica útlm – náraz (vietor pri lodi oproti základnému vetru; v závetrí ukazuje útlm)
 */
function windBox(c2: CanvasRenderingContext2D, R: { x: number; y: number; w: number; h: number }, big: boolean): void {
  const k = big ? 1.25 : clamp(R.w / 230, 0.62, 1), bw = 78 * k, bh = 54 * k, m = 4;
  const x = R.x + R.w - bw - m, y = R.y + R.h - bh - m;
  c2.save();
  c2.fillStyle = 'rgba(8,20,30,.72)';
  c2.beginPath(); c2.roundRect(x, y, bw, bh, 6 * k); c2.fill();
  // šípka v kruhu
  const r = 13 * k, cx = x + 5 * k + r, cy = y + 4 * k + r;
  c2.strokeStyle = 'rgba(255,255,255,.35)'; c2.lineWidth = 1;
  c2.beginPath(); c2.arc(cx, cy, r, 0, Math.PI * 2); c2.stroke();
  c2.fillStyle = 'rgba(255,255,255,.55)'; c2.font = '700 ' + Math.round(7 * k) + 'px system-ui,sans-serif';
  c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText('S', cx, cy - r + 4.5 * k);
  c2.translate(cx, cy);
  c2.rotate((G.TW.dir * Math.PI) / 180); // dir = odkiaľ fúka; šípka (dole) ukazuje po vetre
  c2.strokeStyle = '#7fd0ff'; c2.fillStyle = '#7fd0ff'; c2.lineWidth = 2.2 * k; c2.lineCap = 'round';
  c2.beginPath(); c2.moveTo(0, -r * 0.7); c2.lineTo(0, r * 0.35); c2.stroke();
  c2.beginPath(); c2.moveTo(-5 * k, r * 0.25); c2.lineTo(0, r * 0.8); c2.lineTo(5 * k, r * 0.25); c2.closePath(); c2.fill();
  c2.restore();
  c2.save();
  // rýchlosť
  const kn = Math.round(G.TW.spd * KN);
  c2.fillStyle = '#fff'; c2.textAlign = 'left'; c2.textBaseline = 'alphabetic';
  c2.font = '800 ' + Math.round(17 * k) + 'px system-ui,sans-serif';
  const tx = cx + r + 5 * k;
  c2.fillText(String(kn), tx, y + 20 * k);
  c2.font = '600 ' + Math.round(9 * k) + 'px system-ui,sans-serif';
  c2.fillStyle = '#a9c4d2';
  c2.fillText('kn', tx, y + 30 * k);
  // stupnica útlm – náraz
  const gx = x + 6 * k, gw = bw - 12 * k, gy = y + bh - 13 * k, gh = 4 * k;
  const gr = c2.createLinearGradient(gx, 0, gx + gw, 0);
  gr.addColorStop(0, '#4f8dff'); gr.addColorStop(0.5, '#9aa6ad'); gr.addColorStop(1, '#ff8a3d');
  c2.fillStyle = gr;
  c2.fillRect(gx, gy, gw, gh);
  c2.fillStyle = 'rgba(255,255,255,.6)'; c2.fillRect(gx + gw / 2 - 0.5, gy - 2 * k, 1, gh + 4 * k);
  const g = clamp((G.TW.spd / Math.max(0.3, G.windBase) - 1) / Math.max(0.15, G.gustK), -1, 1), mx = gx + gw / 2 + (g * gw) / 2;
  c2.fillStyle = '#fff'; c2.strokeStyle = '#08141e'; c2.lineWidth = 1;
  c2.beginPath(); c2.moveTo(mx, gy - 1); c2.lineTo(mx - 4 * k, gy - 6 * k); c2.lineTo(mx + 4 * k, gy - 6 * k); c2.closePath(); c2.fill(); c2.stroke();
  c2.font = '600 ' + Math.round(7.5 * k) + 'px system-ui,sans-serif';
  c2.fillStyle = '#9cc0ff'; c2.textAlign = 'left'; c2.textBaseline = 'top';
  c2.fillText('útlm', gx, gy + gh + 1);
  c2.fillStyle = '#ffb27a'; c2.textAlign = 'right';
  c2.fillText('náraz', gx + gw, gy + gh + 1);
  c2.restore();
}

export function drawMap(c2: CanvasRenderingContext2D): void {
  const { R, x0, z0, w, h } = view(), k = R.w / w, big = UI.mapBig;
  const sx = (x: number) => R.x + (x - x0) * k, sy = (z: number) => R.y + (z - z0) * k;
  if (radarActive(big)) {
    drawRadar(c2, R);
    windBox(c2, R, big);
    mapBtns(c2);
    c2.strokeStyle = 'rgba(255,255,255,.75)';
    c2.lineWidth = 1.5;
    c2.strokeRect(R.x, R.y, R.w, R.h);
    return;
  }
  c2.save();
  c2.beginPath();
  c2.rect(R.x, R.y, R.w, R.h);
  c2.clip();
  c2.fillStyle = '#e6dcb4';
  c2.fillRect(R.x, R.y, R.w, R.h);
  // podklad: orezať zdroj na rozsah obrázka (niektoré prehliadače nekreslia mimo)
  {
    let ix0 = (x0 - GX0) / MS + 0.5, iz0 = (z0 - GZ0) / MS + 0.5, ix1 = ix0 + w / MS, iz1 = iz0 + h / MS;
    const cx0 = Math.max(0, ix0), cz0 = Math.max(0, iz0), cx1 = Math.min(MX, ix1), cz1 = Math.min(MZ, iz1);
    if (cx1 > cx0 && cz1 > cz0) {
      const pk = k * MS;
      c2.imageSmoothingEnabled = pk < 7;
      c2.globalAlpha = big ? 1 : 0.93;
      c2.drawImage(chart, cx0, cz0, cx1 - cx0, cz1 - cz0, R.x + (cx0 - ix0) * pk, R.y + (cz0 - iz0) * pk, (cx1 - cx0) * pk, (cz1 - cz0) * pk);
      c2.globalAlpha = 1;
      c2.imageSmoothingEnabled = true;
    }
    ix0 = ix1 = iz0 = iz1 = 0;
  }
  // čísla hĺbok (ako na námornej mape): mriežka pevná vo svete, aby pri posúvaní neskákali
  const sp = [40, 60, 100, 150, 200, 300, 500, 1000].find((s) => s * k >= (big ? 62 : 48));
  if (sp) {
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    const fs = big ? 12 : 9;
    for (let gz = Math.floor(z0 / sp); gz <= Math.ceil((z0 + h) / sp); gz++)
      for (let gx = Math.floor(x0 / sp); gx <= Math.ceil((x0 + w) / sp); gx++) {
        const x = (gx + 0.2 + hash(gx, gz) * 0.6) * sp, z = (gz + 0.2 + hash(gz, gx + 7) * 0.6) * sp;
        if (maskAt(x, z) < 0.95) continue;
        const d = depthAt(x, z);
        if (d < 0.3) continue;
        const px = sx(x), py = sy(z);
        c2.fillStyle = d < 2 ? '#7a1f1f' : '#1d3b6a';
        if (d < 10) {
          const a = Math.floor(d), b = Math.floor((d - a) * 10);
          c2.font = 'italic 600 ' + fs + 'px system-ui,sans-serif';
          c2.fillText(String(a), px - fs * 0.15, py);
          c2.font = 'italic 600 ' + Math.round(fs * 0.7) + 'px system-ui,sans-serif';
          c2.fillText(String(b), px + fs * 0.4, py + fs * 0.3);
        } else {
          c2.font = 'italic 600 ' + fs + 'px system-ui,sans-serif';
          c2.fillText(String(Math.round(d)), px, py);
        }
      }
  }
  // miesta
  const fs = big ? 13 : 9;
  for (const [n, p] of PLACES) {
    const x = sx(p[0]), y = sy(p[1]);
    if (x < R.x - 50 || x > R.x + R.w + 50 || y < R.y - 20 || y > R.y + R.h + 20) continue;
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
  // móla (hnedé) a prístavy (kotva ⚓ + názov pri väčšom priblížení)
  c2.strokeStyle = '#6b4a2a';
  for (const p of PIERS) {
    c2.lineWidth = Math.max(1.5, p.w * k);
    c2.beginPath(); c2.moveTo(sx(p.a[0]), sy(p.a[1])); c2.lineTo(sx(p.b[0]), sy(p.b[1])); c2.stroke();
  }
  // most v Námestove
  c2.strokeStyle = '#5a5a5a';
  c2.lineWidth = Math.max(2, BRIDGE.w * k);
  c2.beginPath(); c2.moveTo(sx(BRIDGE.a[0]), sy(BRIDGE.a[1])); c2.lineTo(sx(BRIDGE.b[0]), sy(BRIDGE.b[1])); c2.stroke();
  c2.textAlign = 'left';
  c2.textBaseline = 'middle';
  for (const hb of HARBORS) {
    const x = sx(hb.x), y = sy(hb.z);
    if (x < R.x - 80 || x > R.x + R.w + 80 || y < R.y - 20 || y > R.y + R.h + 20) continue;
    c2.font = '700 ' + (fs + 2) + 'px system-ui,sans-serif';
    c2.lineWidth = 3;
    c2.strokeStyle = 'rgba(0,0,0,.7)';
    c2.strokeText('⚓', x - 6, y);
    c2.fillStyle = '#9fe0ff';
    c2.fillText('⚓', x - 6, y);
    if (big || k > 0.25) {
      c2.font = '600 ' + fs + 'px system-ui,sans-serif';
      c2.strokeText(hb.name, x + 9, y);
      c2.fillText(hb.name, x + 9, y);
    }
  }
  // kariéra: značky aktivít pri prístavoch (Ú úlohy, L lodenica, Š škola, ★ lepšia ponuka) a miesto volania o pomoc
  if (G.mode === 'career') {
    const badge = (x: number, y: number, t: string, col: string) => {
      const r = big ? 8 : 6;
      c2.fillStyle = col;
      c2.beginPath(); c2.arc(x, y, r, 0, 7); c2.fill();
      c2.lineWidth = 1.5; c2.strokeStyle = 'rgba(0,0,0,.7)'; c2.stroke();
      c2.fillStyle = '#10181c';
      c2.font = '800 ' + (big ? 10 : 8) + 'px system-ui,sans-serif';
      c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillText(t, x, y + 0.5);
    };
    HARBORS.forEach((hb, i) => {
      const x = sx(hb.x), y = sy(hb.z) - (big ? 16 : 11);
      if (x < R.x - 20 || x > R.x + R.w + 20 || y < R.y - 10 || y > R.y + R.h + 10) return;
      const tags: [string, string][] = [];
      if (hasLic('vodca') || i === 0) tags.push(['Ú', '#ffd23f']);
      if (i === 0) tags.push(['L', '#7dd3ff']);
      if (i === 0 && CAR.lessons < 3) tags.push(['Š', '#7dff9a']);
      if (i === bonusHarbor() && hasLic('vodca')) tags.push(['★', '#ffb347']);
      const st = big ? 18 : 13;
      tags.forEach(([t, c], j) => badge(x + (j - (tags.length - 1) / 2) * st, y, t, c));
    });
    if (radio.t > 0 && !job.cur) {
      const x = sx(radio.x), y = sy(radio.z), pr = (big ? 10 : 7) + 3 * Math.sin(G.simT * 6);
      c2.strokeStyle = '#ff5a46'; c2.lineWidth = 3;
      c2.beginPath(); c2.arc(x, y, pr, 0, 7); c2.stroke();
    }
    c2.textAlign = 'left'; c2.textBaseline = 'middle';
  }
  // výhliadková plavba / úloha: cieľ (žltý kruh) a čiara od lode
  const tg = reg.on ? null : navTarget();
  if (tg) {
    c2.strokeStyle = '#ffd23f';
    c2.lineWidth = 2;
    c2.setLineDash([5, 4]);
    c2.beginPath(); c2.moveTo(sx(B.x), sy(B.z)); c2.lineTo(sx(tg.x), sy(tg.z)); c2.stroke();
    c2.setLineDash([]);
    c2.lineWidth = 3;
    c2.beginPath(); c2.arc(sx(tg.x), sy(tg.z), big ? 12 : 8, 0, 7); c2.stroke();
    if (tg.kind === 'manual') { c2.fillStyle = '#ffd23f'; c2.beginPath(); c2.arc(sx(tg.x), sy(tg.z), big ? 4 : 3, 0, 7); c2.fill(); }
  }
  // layline k cieľu (zelená = pravobok, červená = ľavobok)
  const ni = G.state !== 'title' && layIn('map') ? navInfo() : null;
  if (ni && (ni.leg === 'beat' || ni.leg === 'run') && ni.t.kind !== 'line') {
    const L = Math.max(ni.dist * 1.5, 300);
    c2.lineWidth = big ? 2 : 1.5;
    c2.setLineDash([6, 4]);
    ni.hdgs.forEach((hh, i) => {
      c2.strokeStyle = i === 0 ? 'rgba(40,170,70,.95)' : 'rgba(220,60,50,.95)';
      c2.beginPath();
      c2.moveTo(sx(ni.t.x), sy(ni.t.z));
      c2.lineTo(sx(ni.t.x - Math.sin(hh) * L), sy(ni.t.z + Math.cos(hh) * L));
      c2.stroke();
    });
    c2.setLineDash([]);
  }
  if (big && G.state !== 'title' && canManual()) {
    c2.font = '700 13px system-ui,sans-serif';
    c2.textAlign = 'center';
    c2.lineWidth = 3;
    c2.strokeStyle = 'rgba(0,0,0,.7)';
    const ht = tg ? 'ťukni na cieľ = zrušiť · inde = nový cieľ' : 'ťukni na vodu alebo prístav = cieľ plavby';
    c2.strokeText(ht, R.x + R.w / 2, R.y + R.h - 36);
    c2.fillStyle = '#ffe48a';
    c2.fillText(ht, R.x + R.w / 2, R.y + R.h - 36);
    c2.textAlign = 'left';
  }
  if (reg.on) {
    const me = reg.me, nx = me ? reg.marks[me.idx] : null;
    // štartová / cieľová čiara
    const [p1, p2] = [reg.buoys[2], reg.buoys[3]];
    c2.strokeStyle = '#ff7a1a';
    c2.lineWidth = 1.5;
    c2.setLineDash([4, 3]);
    c2.beginPath(); c2.moveTo(sx(p1[0]), sy(p1[1])); c2.lineTo(sx(p2[0]), sy(p2[1])); c2.stroke();
    c2.setLineDash([]);
    reg.buoys.forEach((m) => {
      c2.fillStyle = nx && Math.hypot(nx[0] - m[0], nx[1] - m[1]) < 1 ? '#ffd23f' : '#ff7a1a';
      c2.strokeStyle = '#000';
      c2.lineWidth = 1;
      c2.beginPath();
      c2.arc(sx(m[0]), sy(m[1]), big ? 5 : 3.5, 0, 7);
      c2.fill();
      c2.stroke();
    });
  }
  // veľká mapa: šípky miestneho vetra (dlhšia a tmavšia = silnejší, nárazy sa posúvajú s vetrom)
  if (big) {
    const ws = [50, 100, 200, 300, 500, 1000].find((v) => v * k >= 56) ?? 1000;
    for (let gz = Math.floor(z0 / ws); gz <= Math.ceil((z0 + h) / ws); gz++)
      for (let gx = Math.floor(x0 / ws); gx <= Math.ceil((x0 + w) / ws); gx++) {
        const x = (gx + 0.5) * ws, z = (gz + 0.5) * ws;
        if (maskAt(x, z) < 0.6) continue;
        const wv = windAt(x, z, wpt), rel = wv.spd / Math.max(0.5, G.windBase);
        const a = (wv.dir * Math.PI) / 180, dx = -Math.sin(a), dz = Math.cos(a), L = 7 + rel * 13;
        const cx = sx(x), cy = sy(z), ex = cx + dx * L * 0.5, ey = cy + dz * L * 0.5;
        c2.strokeStyle = c2.fillStyle = rel > 1.12 ? 'rgba(10,40,110,.85)' : rel < 0.85 ? 'rgba(90,110,130,.55)' : 'rgba(30,70,140,.7)';
        c2.lineWidth = rel > 1.12 ? 2.2 : 1.4;
        c2.beginPath(); c2.moveTo(cx - dx * L * 0.5, cy - dz * L * 0.5); c2.lineTo(ex, ey); c2.stroke();
        c2.beginPath(); c2.moveTo(ex + dx * 4, ey + dz * 4); c2.lineTo(ex - dz * 3, ey + dx * 3); c2.lineTo(ex + dz * 3, ey - dx * 3); c2.fill();
      }
  }
  // ostatné lode (žlté), vlastná loď (biela šípka)
  const bs = Math.max(big ? 9 : 6, Math.min(16, 8 * k));
  const boat = (x: number, z: number, hdg: number, s: number, col: string) => {
    c2.save();
    c2.translate(sx(x), sy(z));
    c2.rotate(hdg);
    c2.fillStyle = col;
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
  };
  for (const b of fleet) if (b !== B && !b.secret && !b.hidden) boat(b.x, b.z, b.hdg, bs * 0.65, '#ffd23f');
  // súperi v regate (oranžové) s menami na veľkej mape
  if (reg.on)
    for (const r of reg.racers) {
      if (r.me) continue;
      boat(r.b.x, r.b.z, r.b.hdg, bs * 0.7, '#ff9a3a');
      if (big) {
        c2.font = '600 11px system-ui,sans-serif';
        c2.textAlign = 'left';
        c2.textBaseline = 'middle';
        c2.lineWidth = 3;
        c2.strokeStyle = 'rgba(0,0,0,.6)';
        c2.strokeText(r.name, sx(r.b.x) + 9, sy(r.b.z));
        c2.fillStyle = '#fff';
        c2.fillText(r.name, sx(r.b.x) + 9, sy(r.b.z));
      }
    }
  boat(B.x, B.z, B.hdg, bs, '#ffffff');
  if (FOOT.on) {
    // hráč pešo: žltá bodka so smerom
    const px = sx(FOOT.x), py = sy(FOOT.z), rr = big ? 6 : 4;
    c2.fillStyle = '#ffd23f'; c2.strokeStyle = '#111'; c2.lineWidth = 1.5;
    c2.beginPath(); c2.arc(px, py, rr, 0, Math.PI * 2); c2.fill(); c2.stroke();
    c2.beginPath(); c2.moveTo(px, py); c2.lineTo(px + Math.sin(FOOT.hdg) * rr * 2.2, py - Math.cos(FOOT.hdg) * rr * 2.2); c2.stroke();
  }
  // mierka
  if (big || MAP.zi > 0) {
    const L = [50, 100, 200, 500, 1000, 2000, 5000].find((l) => l * k > (big ? 70 : 40)) ?? 5000;
    const bx = R.x + 8, by = R.y + R.h - (big ? 14 : 38);
    c2.strokeStyle = '#111';
    c2.lineWidth = 2;
    c2.beginPath(); c2.moveTo(bx, by - 4); c2.lineTo(bx, by); c2.lineTo(bx + L * k, by); c2.lineTo(bx + L * k, by - 4); c2.stroke();
    c2.font = '600 ' + (big ? 11 : 9) + 'px system-ui,sans-serif';
    c2.fillStyle = '#111';
    c2.textAlign = 'left';
    c2.textBaseline = 'bottom';
    c2.fillText(L >= 1000 ? L / 1000 + ' km' : L + ' m', bx + 3, by - 3);
  }
  windBox(c2, R, big);
  mapBtns(c2);
  if (big) {
    c2.font = '500 11px system-ui,sans-serif';
    c2.fillStyle = 'rgba(20,30,40,.85)';
    c2.textAlign = 'right';
    c2.textBaseline = 'bottom';
    c2.fillText('hĺbky v metroch (odhad dna) · šípky = miestny vietor · dva prsty / koliesko = zväčšenie, ťahaj = posun', R.x + R.w - 112, R.y + R.h - 4);
  }
  c2.restore();
  c2.strokeStyle = 'rgba(255,255,255,.75)';
  c2.lineWidth = 1.5;
  c2.strokeRect(R.x, R.y, R.w, R.h);
  if (!big && MAP.zi > 0) {
    c2.font = '700 10px system-ui,sans-serif';
    c2.fillStyle = '#fff';
    c2.textAlign = 'left';
    c2.textBaseline = 'top';
    c2.fillText('×' + ZOOMS[MAP.zi], R.x + 4, R.y + 4);
  }
}

/** ťuknutie (bez posunu) do veľkej mapy: vlastný cieľ plavby */
export function mapTap(px: number, py: number): void {
  if (!UI.mapBig || G.state === 'title') return;
  const { R, x0, z0, w } = view(), k = R.w / w;
  if (DEV.on && DEV.tp && G.mode === 'free') {
    const x = x0 + (px - R.x) / k, z = z0 + (py - R.y) / k;
    say(teleport(B, x, z) ? 'Presun lode: ' + Math.round(x) + ', ' + Math.round(z) : 'Tam nie je voda.', 2);
    return;
  }
  setManual(x0 + (px - R.x) / k, z0 + (py - R.y) / k, 16 / k);
}

/** tlačidlá mapy (+, −, zavrieť, na loď, radar) */
function mapBtns(c2: CanvasRenderingContext2D): void {
  for (const [id, bx, by, s] of mapButtons()) {
    c2.fillStyle = 'rgba(8,14,18,.75)';
    c2.fillRect(bx, by, s, s);
    c2.strokeStyle = 'rgba(255,255,255,.6)';
    c2.lineWidth = 1;
    c2.strokeRect(bx + 0.5, by + 0.5, s - 1, s - 1);
    c2.fillStyle = '#fff';
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.font = '700 ' + Math.round(s * (id === 'b' || id === 'r' ? 0.5 : 0.6)) + 'px system-ui,sans-serif';
    c2.fillText(id === 'x' ? '✕' : id === '-' ? '−' : id === 'b' ? '⌖' : id === 'r' ? (radarActive(UI.mapBig) ? '🗺' : '📡') : '+', bx + s / 2, by + s / 2 + 1);
  }
}
