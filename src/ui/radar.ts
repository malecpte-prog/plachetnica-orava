import { reg } from '../game/regatta';
import { jobBuoys } from '../game/career';
import { PIERS } from '../game/harbors';
import { BRIDGE } from '../game/bridge';
import { B, FOOT, G, fleet } from '../game/state';
import { maskAt } from '../world/data';

/*
 * Radar v kormidlovni MP Orava (namiesto minimapy): kurz hore, otáčajúci sa lúč (2,5 s na otáčku),
 * odrazy brehov (maska vody, za prvým brehom slabšie), lodí, bójí, mól a mosta; kruhy vzdialenosti.
 * Odraz je najjasnejší hneď po prechode lúča a potom dohasína.
 */
export const RADAR = { on: true, ri: 2 };
/** radar sa kreslí namiesto malej mapy na MP Orava */
export const radarActive = (big: boolean) => !big && B.type === 'orava' && RADAR.on && G.state !== 'title' && !FOOT.on;
export const RANGES = [250, 500, 1000, 2000, 4000];
const NA = 120, NR = 48;
let cells: { a: number; r: number; k: number }[] = [], cacheT = -1, cx0 = 0, cz0 = 0, cRange = 0;

/** odrazy brehov v polárnej mriežke (počítajú sa nanovo pri pohybe lode alebo zmene dosahu) */
function landCells(range: number) {
  if (cacheT >= 0 && Math.hypot(B.x - cx0, B.z - cz0) < range / NR && cRange === range && G.simT - cacheT < 1) return;
  cacheT = G.simT; cx0 = B.x; cz0 = B.z; cRange = range;
  cells = [];
  for (let i = 0; i < NA; i++) {
    const a = (i / NA) * Math.PI * 2, sx = Math.sin(a), sz = -Math.cos(a);
    let hits = 0;
    for (let j = 1; j <= NR; j++) {
      const d = (j / NR) * range;
      if (maskAt(B.x + sx * d, B.z + sz * d) < 0.5) { cells.push({ a, r: j / NR, k: hits < 3 ? 1 : 0.3 }); hits++; }
      else if (hits) hits = Math.max(hits, 3); // za brehom (ostrov, druhý breh) slabšie
    }
  }
}

export function drawRadar(c2: CanvasRenderingContext2D, R: { x: number; y: number; w: number; h: number }): void {
  const range = RANGES[RADAR.ri], cx = R.x + R.w / 2, cy = R.y + R.h / 2, rr = Math.min(R.w, R.h) / 2 - 3, k = rr / range;
  c2.fillStyle = '#050b08';
  c2.fillRect(R.x, R.y, R.w, R.h);
  c2.save();
  c2.beginPath(); c2.arc(cx, cy, rr, 0, Math.PI * 2); c2.clip();
  c2.fillStyle = '#06180e';
  c2.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
  const sw = ((G.simT / 2.5) % 1) * Math.PI * 2; // uhol lúča voči prove
  const glow = (rel: number) => { const age = (((sw - rel) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); return 0.25 + 0.75 * (1 - age / (Math.PI * 2)) ** 1.5; };
  // breh
  landCells(range);
  const da = (Math.PI * 2) / NA, dr = rr / NR;
  for (const c of cells) {
    const rel = c.a - B.hdg, g = glow(((rel % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    c2.fillStyle = `rgba(90,255,140,${(g * c.k * 0.85).toFixed(3)})`;
    const r0 = c.r * rr - dr;
    c2.beginPath();
    c2.arc(cx, cy, r0 + dr, rel - Math.PI / 2 - da / 2, rel - Math.PI / 2 + da / 2);
    c2.arc(cx, cy, Math.max(0, r0), rel - Math.PI / 2 + da / 2, rel - Math.PI / 2 - da / 2, true);
    c2.fill();
  }
  // bodové ciele: [x, z, veľkosť, farba]
  const pts: [number, number, number, string][] = [];
  for (const b of fleet) if (b !== B && !b.hidden) pts.push([b.x, b.z, b.def.bow + b.def.stern, '#c8ffd8']);
  if (reg.on) { for (const r of reg.racers) if (!r.me) pts.push([r.b.x, r.b.z, 6, '#c8ffd8']); for (const m of reg.buoys) pts.push([m[0], m[1], 3, '#ffe28a']); }
  for (const m of jobBuoys()) pts.push([m[0], m[1], 3, '#ffe28a']);
  for (const p of PIERS) for (let t = 0; t <= 1; t += 0.25) pts.push([p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t, 4, '#9dffbf']);
  for (let t = 0; t <= 1; t += 0.05) pts.push([BRIDGE.a[0] + (BRIDGE.b[0] - BRIDGE.a[0]) * t, BRIDGE.a[1] + (BRIDGE.b[1] - BRIDGE.a[1]) * t, 10, '#9dffbf']);
  for (const [x, z, sz, col] of pts) {
    const dx = x - B.x, dz = z - B.z, d = Math.hypot(dx, dz);
    if (d > range) continue;
    const rel = ((Math.atan2(dx, -dz) - B.hdg) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    c2.globalAlpha = glow(rel);
    c2.fillStyle = col;
    const px = cx + Math.sin(rel) * d * k, py = cy - Math.cos(rel) * d * k, s = Math.max(2.5, Math.min(7, sz * k * 1.2));
    c2.beginPath(); c2.arc(px, py, s, 0, Math.PI * 2); c2.fill();
  }
  c2.globalAlpha = 1;
  // lúč
  const grd = c2.createConicGradient ? c2.createConicGradient(sw - Math.PI / 2 - 0.6, cx, cy) : null;
  if (grd) {
    grd.addColorStop(0, 'rgba(90,255,140,0)');
    grd.addColorStop(0.095, 'rgba(90,255,140,.28)');
    grd.addColorStop(0.0955, 'rgba(90,255,140,0)');
    grd.addColorStop(1, 'rgba(90,255,140,0)');
    c2.fillStyle = grd;
    c2.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
  }
  c2.strokeStyle = 'rgba(150,255,190,.85)';
  c2.lineWidth = 1.5;
  c2.beginPath(); c2.moveTo(cx, cy); c2.lineTo(cx + Math.sin(sw) * rr, cy - Math.cos(sw) * rr); c2.stroke();
  // kruhy vzdialenosti a čiara kurzu
  c2.strokeStyle = 'rgba(120,220,160,.35)';
  c2.lineWidth = 1;
  for (let i = 1; i <= 4; i++) { c2.beginPath(); c2.arc(cx, cy, (rr * i) / 4, 0, Math.PI * 2); c2.stroke(); }
  c2.strokeStyle = 'rgba(255,255,255,.55)';
  c2.beginPath(); c2.moveTo(cx, cy); c2.lineTo(cx, cy - rr); c2.stroke();
  // vlastná loď
  c2.fillStyle = '#fff';
  c2.beginPath(); c2.moveTo(cx, cy - 6); c2.lineTo(cx + 3.5, cy + 4); c2.lineTo(cx - 3.5, cy + 4); c2.closePath(); c2.fill();
  // sever na okraji
  const na = -B.hdg, nx = cx + Math.sin(na) * (rr - 8), ny = cy - Math.cos(na) * (rr - 8);
  c2.font = '800 10px system-ui,sans-serif';
  c2.textAlign = 'center'; c2.textBaseline = 'middle';
  c2.fillStyle = '#ff8a78';
  c2.fillText('S', nx, ny);
  c2.restore();
  c2.strokeStyle = 'rgba(120,220,160,.6)';
  c2.lineWidth = 1.5;
  c2.beginPath(); c2.arc(cx, cy, rr, 0, Math.PI * 2); c2.stroke();
  c2.font = '700 10px system-ui,sans-serif';
  c2.textAlign = 'right'; c2.textBaseline = 'top';
  c2.fillStyle = '#7dff9a';
  c2.fillText('RADAR ' + (range >= 1000 ? range / 1000 + ' km' : range + ' m'), R.x + R.w - 5, R.y + 5);
  c2.fillStyle = 'rgba(160,230,190,.8)';
  c2.fillText('kruh ' + (range / 4 >= 1000 ? range / 4000 + ' km' : range / 4 + ' m'), R.x + R.w - 5, R.y + 17);
}
