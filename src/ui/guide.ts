/*
 * Návod (nie hrateľný tutoriál): kapitoly s obrázkami (SVG) – lode, prístroje, plachtenie, preteky, šampionát, kariéra, ovládanie.
 * Otvára sa z hlavného menu aj z pauzy. PRI ZMENÁCH PRÍSTROJOV, OVLÁDANIA, PRAVIDIEL ALEBO KARIÉRY TREBA NÁVOD AKTUALIZOVAŤ.
 */
import { DEFS, type BoatType } from '../game/boats';
import { boatRow, featLegend } from './boatIcons';

type Chapter = { id: string; name: string; html: () => string };

// ---------- pomôcky pre SVG ----------
const Y = '#ffd23f', G = '#3fbf55', RD = '#e0453a', BL = '#4fa3ff', CY = '#4fd2ff', WH = '#e8eef1', GR = '#9aa6ad';
const svg = (w: number, h: number, body: string) => `<svg viewBox="0 0 ${w} ${h}" class="gsvg" style="max-width:${Math.round(w * 1.35)}px" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const t = (x: number, y: number, s: string, size = 13, col = WH, anchor = 'middle', w = 600) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${col}" text-anchor="${anchor}" font-weight="${w}" font-family="system-ui,sans-serif">${s}</text>`;
const pol = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
const arcP = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const [x0, y0] = pol(cx, cy, r, a0), [x1, y1] = pol(cx, cy, r, a1);
  return `M${x0} ${y0} A${r} ${r} 0 ${Math.abs(a1 - a0) > Math.PI ? 1 : 0} ${a1 > a0 ? 1 : 0} ${x1} ${y1}`;
};
const D = Math.PI / 180;
/** číslo v krúžku (popis) */
const num = (x: number, y: number, n: number) => `<circle cx="${x}" cy="${y}" r="9" fill="${Y}"/>${t(x, y + 4.5, String(n), 12, '#000', 'middle', 800)}`;
const line = (x1: number, y1: number, x2: number, y2: number, col = GR, w = 1.2, dash = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
const tri = (cx: number, cy: number, r: number, a: number, sz: number, col: string) => {
  const [tx, ty] = pol(cx, cy, r - sz, a), [bx, by] = pol(cx, cy, r, a), px = Math.cos(a), py = Math.sin(a);
  return `<polygon points="${tx},${ty} ${bx + px * sz * 0.6},${by + py * sz * 0.6} ${bx - px * sz * 0.6},${by - py * sz * 0.6}" fill="${col}" stroke="#000" stroke-width=".8"/>`;
};
const dia = (cx: number, cy: number, r: number, a: number, sz: number) => {
  const [x, y] = pol(cx, cy, r, a);
  return `<polygon points="${x},${y - sz} ${x + sz * 0.75},${y} ${x},${y + sz} ${x - sz * 0.75},${y}" fill="${Y}" stroke="#000" stroke-width="1"/>`;
};
const dial = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#0b1318" stroke="#4a545c" stroke-width="4"/>`;
/** loď zhora (prova smeruje podľa uhla a) */
const boat = (x: number, y: number, a: number, s = 1, col = '#dfe6ea', sail = true) =>
  `<g transform="translate(${x} ${y}) rotate(${a / D}) scale(${s})"><path d="M0 -16 C7 -6 7 8 4 14 L-4 14 C-7 8 -7 -6 0 -16Z" fill="${col}" stroke="#000" stroke-width=".8"/>${sail ? '<line x1="0" y1="-4" x2="0" y2="12" stroke="#444" stroke-width="2"/>' : ''}</g>`;
const windArrow = (x: number, y: number, a: number, L = 40, lab = 'vietor') => {
  const dx = -Math.sin(a), dy = Math.cos(a); // šípka ide v smere, kam vietor fúka (a = odkiaľ)
  const x0 = x - dx * L / 2, y0 = y - dy * L / 2, x1 = x + dx * L / 2, y1 = y + dy * L / 2;
  return `${line(x0, y0, x1, y1, BL, 3)}<polygon points="${x1 + dx * 8},${y1 + dy * 8} ${x1 - dy * 6},${y1 + dx * 6} ${x1 + dy * 6},${y1 - dx * 6}" fill="${BL}"/>${t(x0 - dx * 10, y0 - dy * 10 - 4, lab, 12, BL)}`;
};
const legend = (items: string[]) => '<ol class="glist">' + items.map((s) => `<li>${s}</li>`).join('') + '</ol>';

// ---------- obrázky ----------
function instrumentsSvg(): string {
  let s = '';
  // rýchlomer
  const c1 = [90, 100], r = 62;
  s += dial(c1[0], c1[1], r);
  for (let v = 0; v <= 12; v++) { const a = (-135 + v * 22.5) * D, [x0, y0] = pol(c1[0], c1[1], r * 0.86, a), [x1, y1] = pol(c1[0], c1[1], r * (v % 2 ? 0.78 : 0.7), a); s += line(x0, y0, x1, y1, '#d8dde0', v % 2 ? 1 : 2); }
  { const [x, y] = pol(c1[0], c1[1], r * 0.8, -40 * D); s += line(c1[0], c1[1], x, y, Y, 3.5); }
  { const [x0, y0] = pol(c1[0], c1[1], r * 0.5, -80 * D), [x1, y1] = pol(c1[0], c1[1], r * 0.86, -80 * D); s += line(x0, y0, x1, y1, CY, 3); }
  s += t(c1[0], c1[1] + 24, '5.0', 18, '#fff', 'middle', 800) + t(c1[0], c1[1] + 42, 'VMC 3.2', 11, CY, 'middle', 700);
  s += num(c1[0] + 30, c1[1] - 70, 1) + num(c1[0] - 58, c1[1] - 52, 2);
  s += t(c1[0], 190, 'RÝCHLOMER', 12, GR, 'middle', 800);
  // ukazovateľ vetra
  const c2 = [250, 100];
  s += dial(c2[0], c2[1], r);
  s += `<path d="${arcP(c2[0], c2[1], r * 0.86, 20 * D, 60 * D)}" stroke="${G}" stroke-width="6" fill="none"/>`;
  s += `<path d="${arcP(c2[0], c2[1], r * 0.86, -60 * D, -20 * D)}" stroke="${RD}" stroke-width="6" fill="none"/>`;
  s += `<path d="M${c2[0]} ${c2[1] - 26} Q${c2[0] + 13} ${c2[1] - 3} ${c2[0] + 8} ${c2[1] + 22} L${c2[0] - 8} ${c2[1] + 22} Q${c2[0] - 13} ${c2[1] - 3} ${c2[0]} ${c2[1] - 26}Z" fill="#d9dfe3"/>`;
  s += `<path d="${arcP(c2[0], c2[1], r * 0.7, 46 * D, 58 * D)}" stroke="${Y}" stroke-width="5" fill="none"/>`;
  s += tri(c2[0], c2[1], r * 0.98, 46 * D, 8, G) + tri(c2[0], c2[1], r * 0.98, -46 * D, 8, 'rgba(255,255,255,.6)');
  { const [x0, y0] = pol(c2[0], c2[1], r * 0.92, 58 * D), [x1, y1] = pol(c2[0], c2[1], r * 0.5, 58 * D); s += line(x0, y0, x1, y1, Y, 3.5); }
  s += dia(c2[0], c2[1], r * 0.86, 100 * D, 7);
  s += t(c2[0], c2[1] - 36, '34°', 11, Y, 'middle', 700) + t(c2[0], c2[1] + 32, 'ostri 12°', 11, Y, 'middle', 800);
  s += `<path d="${arcP(c2[0], c2[1], r * 0.72, 148 * D, 212 * D)}" stroke="rgba(255,255,255,.3)" stroke-width="6" fill="none"/>`;
  { const [x, y] = pol(c2[0], c2[1], r * 0.72, 172 * D); s += `<circle cx="${x}" cy="${y}" r="4.5" fill="${G}"/>`; }
  s += num(c2[0] + 62, c2[1] - 52, 3) + num(c2[0] + 70, c2[1] + 6, 4) + num(c2[0] + 66, c2[1] + 56, 5) + num(c2[0] - 66, c2[1] - 50, 6) + num(c2[0] - 52, c2[1] + 62, 7);
  s += t(c2[0], 190, 'VIETOR', 12, GR, 'middle', 800);
  // kompas
  const c3 = [430, 100], hd = 220 * D;
  s += dial(c3[0], c3[1], r);
  for (let i = 0; i < 36; i++) { const a = i * 10 * D - hd, [x0, y0] = pol(c3[0], c3[1], r * 0.93, a), [x1, y1] = pol(c3[0], c3[1], r * (i % 3 ? 0.87 : 0.8), a); s += line(x0, y0, x1, y1, 'rgba(255,255,255,.55)', i % 3 ? 1 : 1.6); }
  ['S', 'V', 'J', 'Z'].forEach((n, i) => { const [x, y] = pol(c3[0], c3[1], r * 0.68, i * 90 * D - hd); s += t(x, y + 4, n, 11, i ? '#cfd6da' : '#ff8a78', 'middle', 800); });
  for (const [h, col] of [[224, G], [316, RD]] as const) { const [x0, y0] = pol(c3[0], c3[1], r * 0.95, h * D - hd), [x1, y1] = pol(c3[0], c3[1], r * 0.76, h * D - hd); s += line(x0, y0, x1, y1, col, 4); }
  s += tri(c3[0], c3[1], r * 0.99, 270 * D - hd, 10, BL) + dia(c3[0], c3[1], r * 0.86, 290 * D - hd, 8);
  s += `<polygon points="${c3[0]},${c3[1] - r * 0.78} ${c3[0] - 5},${c3[1] - r} ${c3[0] + 5},${c3[1] - r}" fill="#fff"/>`;
  s += t(c3[0], c3[1] - 8, '220°', 16, '#fff', 'middle', 800) + t(c3[0], c3[1] + 12, '420 m · 3:15', 10, Y, 'middle', 700) + t(c3[0], c3[1] + 28, 'obrat o 180 m', 10, '#cfd6da', 'middle', 800);
  { const n = (a: number, k: number) => { const [x, y] = pol(c3[0], c3[1], 80, a * D); return num(x, y, k); }; s += num(c3[0] - 16, c3[1] - 76, 8) + n(45, 9) + n(72, 10) + n(100, 11) + n(150, 12); }
  s += t(c3[0], 190, 'KOMPAS', 12, GR, 'middle', 800);
  // trim
  const tx = 530, ty = 60, tw = 120;
  s += `<rect x="${tx}" y="${ty - 20}" width="${tw}" height="90" fill="#0b1318" stroke="#4a545c" stroke-width="2"/>`;
  s += t(tx + 6, ty - 6, 'HLAVNÁ', 10, '#cfd6da', 'start', 700) + t(tx + tw - 6, ty - 6, 'pritiahni', 10, Y, 'end', 600);
  s += `<rect x="${tx + 6}" y="${ty}" width="${tw - 12}" height="8" fill="#22292e"/><rect x="${tx + 6 + (tw - 12) * 0.42}" y="${ty}" width="${(tw - 12) * 0.16}" height="8" fill="rgba(63,191,85,.6)"/><rect x="${tx + 6 + (tw - 12) * 0.75}" y="${ty - 3}" width="5" height="14" fill="${Y}"/>`;
  s += t(tx + 6, ty + 34, 'KOSATKA', 10, '#cfd6da', 'start', 700) + t(tx + tw - 6, ty + 34, 'ok', 10, '#7dff9a', 'end', 600);
  s += `<rect x="${tx + 6}" y="${ty + 40}" width="${tw - 12}" height="8" fill="#22292e"/><rect x="${tx + 6 + (tw - 12) * 0.42}" y="${ty + 40}" width="${(tw - 12) * 0.16}" height="8" fill="rgba(63,191,85,.6)"/><rect x="${tx + 6 + (tw - 12) * 0.49}" y="${ty + 37}" width="5" height="14" fill="#7dff9a"/>`;
  s += num(tx + tw / 2, ty + 88, 13) + t(tx + tw / 2, 190, 'TRIM PLACHIET', 12, GR, 'middle', 800);
  return svg(670, 200, s);
}

function pointsOfSailSvg(): string {
  const cx = 210, cy = 160;
  let s = `<circle cx="${cx}" cy="${cy}" r="120" fill="none" stroke="rgba(255,255,255,.12)"/>`;
  s += `<path d="M${cx} ${cy} L${pol(cx, cy, 125, -42 * D).join(' ')} A125 125 0 0 1 ${pol(cx, cy, 125, 42 * D).join(' ')} Z" fill="rgba(224,69,58,.25)"/>`;
  s += t(cx, cy - 92, 'mŕtvy uhol', 12, '#ff8a78', 'middle', 800) + t(cx, cy - 78, '(plachty trepocú)', 10, '#ff8a78');
  s += windArrow(cx, 18, 0, 34, '') + t(cx + 30, 18, 'VIETOR', 12, BL, 'start', 800);
  const pts: [number, string, string][] = [[46, 'proti vetru (na vetre)', 'šoty pritiahnuté'], [90, 'zboku', 'šoty do polovice'], [135, 'zadobočný', 'povoľ'], [180, 'po vetre', 'povoľ úplne · spinaker']];
  for (const sd of [1, -1])
    for (const [a, n, h] of pts) {
      const [x, y] = pol(cx, cy, 120, sd * a * D);
      s += boat(x, y, sd * a * D + (sd > 0 ? 0 : 0), 1);
      if (sd > 0) {
        const [lx, ly] = pol(cx, cy, 150, a * D);
        s += t(lx + 6, ly - 2, n, 12, WH, 'start', 700) + t(lx + 6, ly + 12, h, 10, GR, 'start');
      }
    }
  s += t(cx - 150, cy + 175, 'vľavo pravobok: vietor sprava', 11, G, 'middle', 700) + t(cx + 150, cy + 175, 'vpravo ľavobok: vietor zľava', 11, RD, 'middle', 700);
  s += boat(cx, cy, 0, 1.2, '#ffd23f', false);
  return svg(520, 345, s);
}

function tackGybeSvg(): string {
  let s = windArrow(60, 40, 0, 30, '') + t(84, 40, 'vietor', 11, BL, 'start', 700);
  // obrat: cik-cak proti vetru
  const p = [[110, 230], [70, 160], [130, 100], [90, 40]];
  s += `<polyline points="${p.map((q) => q.join(',')).join(' ')}" fill="none" stroke="${Y}" stroke-width="2" stroke-dasharray="5 4"/>`;
  s += boat(70, 160, -40 * D, 0.9) + boat(130, 100, 40 * D, 0.9);
  s += t(100, 262, 'OBRAT (proti vetru)', 12, Y, 'middle', 800) + t(100, 278, 'prova prechádza cez vietor', 10, GR);
  // prehodenie: po vetre
  const q = [[260, 40], [300, 110], [250, 170], [290, 240]];
  s += `<polyline points="${q.map((v) => v.join(',')).join(' ')}" fill="none" stroke="${CY}" stroke-width="2" stroke-dasharray="5 4"/>`;
  s += boat(300, 110, 150 * D, 0.9) + boat(250, 170, 210 * D, 0.9);
  s += t(275, 262, 'PREHODENIE (po vetre)', 12, CY, 'middle', 800) + t(275, 278, 'korma prechádza cez vietor', 10, GR);
  return svg(360, 290, s);
}

function laylineSvg(): string {
  const mx = 260, my = 40;
  let s = windArrow(60, 50, 0, 30, '') + t(84, 50, 'vietor', 11, BL, 'start', 700);
  s += `<circle cx="${mx}" cy="${my}" r="8" fill="#ff7a1a" stroke="#000"/>` + t(mx + 14, my + 4, 'návetrná bója', 11, '#ff9a3a', 'start', 700);
  const L = 230, a = 46 * D;
  s += line(mx, my, mx - Math.sin(a) * L, my + Math.cos(a) * L, RD, 2, '8 6') + line(mx, my, mx + Math.sin(a) * L, my + Math.cos(a) * L, G, 2, '8 6');
  s += t(mx - 150, my + 190, 'layline ľavobok', 10, RD, 'middle', 700) + t(mx + 150, my + 190, 'layline pravobok', 10, G, 'middle', 700);
  // dráha: loď ide ľavobokom (vietor zľava) k pravobokovej layline, tam obrat a pravobokom k bóji
  const lx = mx + Math.sin(a) * 120, ly = my + Math.cos(a) * 120, bx = lx - Math.sin(a) * 170, by = ly + Math.cos(a) * 170;
  s += `<polyline points="${bx},${by} ${lx},${ly} ${mx},${my + 6}" fill="none" stroke="${Y}" stroke-width="2"/>`;
  s += boat(bx + Math.sin(a) * 40, by - Math.cos(a) * 40, 46 * D, 0.9) + `<circle cx="${lx}" cy="${ly}" r="10" fill="none" stroke="${Y}" stroke-width="2.5"/>`;
  s += t(lx + 16, ly + 4, 'OBRAT!', 13, Y, 'start', 800) + t(lx + 16, ly + 18, 'potom „na dosah ✓“', 10, '#7dff9a', 'start', 700);
  s += t(bx, by + 22, 'ľavobok · „obrat o 180 m“', 10, '#cfd6da', 'middle', 700);
  return svg(500, 320, s);
}

function startSvg(): string {
  let s = windArrow(250, 22, 0, 30, '') + t(274, 22, 'vietor', 11, BL, 'start', 700);
  const y = 110;
  s += `<circle cx="80" cy="${y}" r="7" fill="#ff7a1a" stroke="#000"/><circle cx="420" cy="${y}" r="7" fill="#ff7a1a" stroke="#000"/>`;
  s += line(88, y, 412, y, Y, 2, '8 6') + t(250, y - 10, 'štartová čiara', 11, Y, 'middle', 700);
  s += t(250, y - 60, 'NAD ČIAROU pred signálom = predčasný štart → vráť sa pod čiaru', 10, '#ff8a78', 'middle', 700);
  [[130, 150], [200, 165], [270, 150], [340, 160]].forEach(([x, yy], i) => (s += boat(x, yy, (i % 2 ? 1 : -1) * 40 * D, 0.9, i === 2 ? Y : '#dfe6ea')));
  s += t(270, 190, 'ty', 11, Y, 'middle', 800);
  s += t(250, 218, 'Odpočet 30 s. Kompas ukazuje vzdialenosť a čas k čiare:', 11, WH) + t(250, 234, '„skoro 5 s“ = spomaľ (povoľ šoty), „neskoro“ = pridaj, „včas ✓“ = ideš dobre', 10, GR);
  return svg(500, 245, s);
}

function courseSvg(): string {
  let s = windArrow(40, 30, 0, 30, '') + t(62, 30, 'vietor', 11, BL, 'start', 700);
  const B0 = (x: number, y: number, n: string) => `<circle cx="${x}" cy="${y}" r="7" fill="#ff7a1a" stroke="#000"/>${t(x + 12, y + 4, n, 10, '#ff9a3a', 'start', 700)}`;
  // návetrná–záveterná
  s += B0(140, 50, 'návetrná') + B0(140, 230, 'záveterná') + line(100, 200, 180, 200, Y, 2, '6 5') + t(140, 216, 'štart / cieľ', 9, Y);
  s += `<polyline points="140,195 120,130 150,70 140,58" fill="none" stroke="${WH}" stroke-width="1.5" stroke-dasharray="4 4"/>`;
  s += t(140, 268, 'NÁVETRNÁ–ZÁVETERNÁ', 11, WH, 'middle', 800) + t(140, 282, 'okruhy hore a dole, cieľ po vetre', 9, GR);
  // trojuholník
  s += B0(360, 50, 'návetrná') + B0(290, 140, 'bočná') + B0(360, 230, 'záveterná') + line(320, 200, 400, 200, Y, 2, '6 5');
  s += `<polyline points="360,58 296,134 352,224" fill="none" stroke="${WH}" stroke-width="1.5" stroke-dasharray="4 4"/>`;
  s += t(360, 268, 'TROJUHOLNÍK', 11, WH, 'middle', 800) + t(360, 282, 'návetrná → bočná → záveterná → návetrná → cieľ', 9, GR);
  return svg(480, 290, s);
}

function rightOfWaySvg(): string {
  let s = windArrow(240, 22, 0, 30, '') + t(264, 22, 'vietor', 11, BL, 'start', 700);
  s += boat(80, 120, 46 * D, 1.2, '#ff8a78') + boat(150, 120, -46 * D, 1.2, '#7dff9a');
  s += t(70, 160, 'ľavobok ustupuje', 10, '#ff8a78', 'middle', 800) + t(160, 160, 'pravobok', 10, G, 'middle', 800);
  s += t(115, 190, 'Opačné boky: ľavobok ustupuje pravoboku', 11, WH);
  s += boat(330, 100, 46 * D, 1.2, '#ff8a78') + boat(360, 140, 46 * D, 1.2, '#7dff9a');
  s += t(300, 80, 'návetrná ustupuje', 10, '#ff8a78', 'middle', 800) + t(395, 170, 'záveterná', 10, G, 'middle', 800);
  s += t(350, 190, 'Rovnaký bok: návetrná ustupuje záveternej', 11, WH);
  s += t(240, 220, 'Kto spôsobí dotyk, musí sa otočiť o 360° (nesplnená pokuta = +60 s).', 11, Y, 'middle', 700);
  return svg(480, 232, s);
}

function careerSvg(): string {
  const box = (x: number, y: number, w: number, h: string, i: string, col = Y) =>
    `<rect x="${x}" y="${y}" width="${w}" height="46" rx="8" fill="#0b1318" stroke="${col}" stroke-width="1.5"/>${t(x + w / 2, y + 19, h, 12, col, 'middle', 800)}${t(x + w / 2, y + 35, i, 9.5, GR)}`;
  const arr = (x1: number, y1: number, x2: number, y2: number) => `${line(x1, y1, x2, y2, WH, 1.5)}<circle cx="${x2}" cy="${y2}" r="3" fill="${WH}"/>`;
  let s = '';
  s += box(10, 20, 150, 'Štart', 'jednoplachetnica + 200 €', '#7dff9a');
  s += box(190, 20, 170, 'Jachtárska škola', '3 lekcie → preukaz vodcu', '#7dff9a');
  s += box(390, 20, 170, 'Úlohy v prístavoch', 'tlačidlo „Úlohy“ (U)');
  s += arr(160, 43, 188, 43) + arr(360, 43, 388, 43);
  s += box(390, 90, 170, 'Doprava · Hostia', 'časový limit · hodnotenie ★');
  s += box(190, 90, 170, 'Klubové preteky', 'štartovné 30 € · ceny 80–250 €');
  s += box(10, 90, 150, 'Záchrana 📻', 'rádio (R) · 140–220 €', '#ff8a78');
  s += arr(475, 66, 475, 88) + arr(390, 113, 362, 113) + arr(190, 113, 162, 113);
  s += box(10, 160, 150, 'Peniaze + reputácia', 'nárazy stoja opravy', '#ffe48a');
  s += box(190, 160, 170, 'Lodenica (L)', 'lode · vylepšenia', '#7dd3ff');
  s += box(390, 160, 170, 'Kapitánsky preukaz', '800 € · reputácia 25 → MP Orava', '#7dd3ff');
  s += arr(85, 136, 85, 158) + arr(160, 183, 188, 183) + arr(360, 183, 388, 183);
  return svg(570, 216, s);
}

function mapBadgesSvg(): string {
  const b = (x: number, c: string, col: string, d: string) => `<rect x="${x}" y="8" width="18" height="18" rx="4" fill="${col}" stroke="#000"/>${t(x + 9, 22, c, 12, '#000', 'middle', 800)}${t(x + 24, 22, d, 11, WH, 'start', 600)}`;
  return svg(560, 34, b(4, 'Ú', Y, 'úlohy') + b(84, 'L', '#7dd3ff', 'lodenica') + b(184, 'Š', '#7dff9a', 'škola') + b(264, '★', '#ffb347', 'lepšie platy (+50 %)') + `<circle cx="452" cy="17" r="8" fill="none" stroke="#ff5a46" stroke-width="3"/>` + t(466, 22, 'volanie o pomoc', 11, WH, 'start', 600));
}

// ---------- kapitoly ----------

/** Santa María zhora: prova hore, ráhna (natočenie [rad], + = pravé rameno dozadu), farba = stav plachty */
function carrackTop(x: number, y: number, yards: number[], cols: string[], miz: number, wind: number, title: string, mizOn = true): string {
  const k = 3.2, P = (px: number, pz: number) => [x + px * k, y + pz * k];
  const hull = [[0, -12.5], [2.6, -8], [3.9, -1], [3.7, 7], [2.8, 11], [-2.8, 11], [-3.7, 7], [-3.9, -1], [-2.6, -8]].map(([a, b]) => P(a, b).join(',')).join(' ');
  let g = `<polygon points="${hull}" fill="#6b5033" stroke="#000" stroke-width=".8"/>`;
  [[-14.8, 4.9], [-8.7, 5.25], [1.6, 7.15], [-0.2, 3.35]].forEach(([z, L], i) => {
    const a = yards[i], dx = Math.cos(a) * L, dz = Math.sin(a) * L, [x0, y0] = P(-dx, z - dz), [x1, y1] = P(dx, z + dz);
    g += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${cols[i]}" stroke-width="4" stroke-linecap="round"/>`;
  });
  if (mizOn) { const [x0, y0] = P(0, 8.2), [x1, y1] = P(Math.sin(miz) * 6.5, 8.2 + Math.cos(miz) * 6.5); g += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${cols[4]}" stroke-width="4" stroke-linecap="round"/>`; }
  const R = 62, [ax, ay] = pol(x, y, R, wind), [bx, by] = pol(x, y, 40, wind);
  g += line(ax, ay, bx, by, BL, 3);
  const h = Math.atan2(by - ay, bx - ax);
  g += `<polygon points="${bx + Math.cos(h) * 5},${by + Math.sin(h) * 5} ${bx - Math.cos(h - 0.5) * 10},${by - Math.sin(h - 0.5) * 10} ${bx - Math.cos(h + 0.5) * 10},${by - Math.sin(h + 0.5) * 10}" fill="${BL}"/>`;
  return g + t(x, y + 76, title, 12, WH);
}
function carrackSvg(): string {
  const gr = '#5fd37a', ye = '#ffd23f', rd = '#ff5a46';
  return svg(640, 190,
    carrackTop(80, 80, [0, 0, 0, 0], [gr, gr, gr, gr, gr], 0, Math.PI, 'po vetre', false) +
    carrackTop(240, 80, [0.7, 0.7, 0.7, 0.7], [gr, gr, gr, gr, gr], 0.7, -Math.PI / 2, 'zboku (vietor zľava)') +
    carrackTop(400, 80, [1, 1, 1, 1], [gr, gr, gr, gr, gr], 0.25, -65 * D, 'najostrejšie (~65°)') +
    carrackTop(560, 80, [1, 1, -1, -1], [rd, rd, rd, rd, ye], 0, 0, 'proti vetru: odtlačiť provu', false));
}

const CH: Chapter[] = [
  {
    id: 'lode', name: 'Lode', html: () => `
<p>Na tlačidlách výberu lode je loď z boku a v spodnom riadku ikonky toho, čo loď má (žltou je vyznačená plachta alebo časť, o ktorú ide).</p>
<p>${featLegend()}</p>
${(['dinghy', 'cabin', 'yacht', 'tp52', 'runabout', 'orava'] as BoatType[]).map((k) => boatRow(k, DEFS[k].name, DEFS[k].info)).join('')}
<p class="gnote">Na priehrade sú ukryté ešte dve lode – nájdeš ich?</p>`,
  },
  {
    id: 'pristroje', name: 'Prístroje', html: () => `
<p>Prístroje dole na obrazovke ukazujú rýchlosť, vietor, kurz a cieľ. Keď je nastavený <b>cieľ</b> (bója regaty, úloha, výhliadková plavba alebo vlastný cieľ z mapy), radia ti, kam plávať a kedy urobiť obrat.</p>
${instrumentsSvg()}
${legend([
  '<b>Žltá ručička</b> – rýchlosť lode v uzloch (kn).',
  '<b>Modrá ručička VMC</b> – ako rýchlo sa približuješ k cieľu. Bez cieľa VMG – postup proti vetru / po vetre. Proti vetru nie je najlepšie mieriť rovno: rýchla loď pod uhlom má často vyššie VMC.',
  '<b>Cieľový uhol</b> – trojuholníky ukazujú najlepší uhol k vetru (proti vetru, so spinakrom aj po vetre). Zelený je na tvojom boku.',
  '<b>Oblúk opravy</b> – od tvojho uhla k cieľovému; v strede „ostri 12°“ (natoč sa k vetru) alebo „odpadni“ (od vetra). Zelený = uhol ✓.',
  '<b>Žltý kosoštvorec</b> – smer k cieľu voči prove (hore = rovno pred tebou).',
  '<b>Zdanlivý vietor</b> – žltá šípka a jej uhol hore; biela šípka = skutočný vietor. Zelený oblúk = vietor sprava (pravobok), červený = zľava (ľavobok).',
  '<b>Náklonomer</b> – guľôčka zelená / žltá / červená. Veľký náklon spomaľuje – povoľ šoty alebo vysedávaj.',
  '<b>Kurz</b> – ružica sa otáča, tvoj kurz je vždy hore pod bielou značkou. S = sever, V = východ, J = juh, Z = západ.',
  '<b>Modrá šípka</b> – odkiaľ fúka vietor.',
  '<b>Žltý kosoštvorec</b> – smer k cieľu.',
  '<b>Zelená a červená čiarka</b> – kurz na pravoboku a na ľavoboku. Keď sa žltý cieľ dostane na čiarku druhého boku, si na layline – urob obrat.',
  '<b>Stred kompasu</b> – vzdialenosť a čas k cieľu a pomocník: „obrat o 180 m“ → <b>OBRAT!</b> → „na dosah ✓“. Po vetre so spinakrom „PREHOĎ“. Pri plavbe zboku „◀ 15°“ = otoč sa doľava. Pred štartom: vzdialenosť a čas k čiare, skoro / neskoro.',
  '<b>Trim plachiet</b> – značka v zelenom pásme = plachta nastavená dobre. „pritiahni“ / „povoľ“ radí, čo urobiť so šotami (pravý okraj obrazovky). Červené „trepoce“ = plachta je povolená priveľa alebo si príliš proti vetru.',
])}
<p class="gnote">Hore nad prístrojmi: sila vetra (náraz ▲, útlm ▼, závetrie) a hĺbka vody (červená = plytčina pod kýlom).</p>
<h3>Prístroje podľa lode</h3>
<ul class="glist">
<li><b>TP52 – polára:</b> zelený trojuholník na rýchlomere = cieľová rýchlosť, ktorú loď dosiahne pri tvojom uhle k vetru a terajšom vetre (s dobre nastavenými plachtami). Nad rýchlomerom „polára 11.2 kn · 96 %“ – zelené od 97 %, žlté od 90 %, inak červené. Pod 90 %: dolaď šoty, zmenši náklon alebo si príliš ostro.</li>
<li><b>Motorový čln – trim motora:</b> páka TRIM vedľa plynu (alebo E / Q). Pri rozbehu motor sklop (dolu) – čln ľahšie vyjde do kĺzania. V kĺzaní ho vyklop do zeleného pásma, „trim ✓“ = najmenší odpor a najvyššia rýchlosť. Priveľa hore = čln skáče provou (delfínuje), pri malej rýchlosti vrtuľa nasáva vzduch.</li>
<li><b>Motorový čln – palivo:</b> nádrž 40 l, spotreba podľa plynu (plný plyn ~35 l/h). Po priviazaní v prístave sa natankuje (v kariére 1,8 €/l). Keď palivo dôjde, „⛽ Pomoc“ privolá kanister s 10 l (v kariére 60 €).</li>
<li><b>MP Orava – radar:</b> namiesto mapy v rohu (prepínač 📡 / 🗺, dosah + / −). Kurz je hore, lúč sa otáča a ukazuje brehy, lode, bóje, móla a most; kruhy = štvrtiny dosahu, S = sever.</li>
<li><b>Santa María – dobové prístroje</b> (na karake nie sú jachtárske údaje VMG, layline ani trim): kapitola Santa María → „Prístroje“.</li>
<li><b>Vietor na mape</b> (pravý dolný roh mapy): modrá šípka ukazuje, kam vietor fúka (mapa je severom hore), číslo = rýchlosť vetra pri lodi v uzloch. Stupnica pod ním: ukazovateľ vpravo k <b>nárazu</b> (oranžová) = práve fúka silnejšie ako zvyčajne, vľavo k <b>útlmu</b> (modrá) = slabšie (aj v závetrí za kopcom). Pred nárazom povoľ šoty alebo viac vysedávaj.</li>
</ul>`,
  },
  {
    id: 'plachtenie', name: 'Plachtenie', html: () => `
<p>Loď nevie plávať priamo proti vetru – asi 45° na každú stranu je <b>mŕtvy uhol</b>. Čím viac fúka zozadu, tým viac šoty povoľ.</p>
${pointsOfSailSvg()}
<h4>Ako na to</h4>
${legend([
  'Vytiahni plachty (L, tlačidlo „Plachty ↑“), zdvihni kotvu (K) alebo sa odraz od mola (H).',
  'Kormidlo: ľavý palec (koleso alebo páka), klávesy A/D. Pri páke: páka doľava = loď doprava.',
  'Šoty: pravý okraj obrazovky (hore povoliť, dole pritiahnuť), klávesy W/S. Sleduj trim – značka má byť v zelenom.',
  'Trim „automaticky“ nastavuje šoty za teba, „ručne“ je presnejší.',
  'Spinaker / genaker (medzerník) – len s vetrom zboku a zozadu; proti vetru kolabuje.',
  'Jednoplachetnica: vysedávaním drž loď rovno, pri prevrátení „Vzpriamiť“.',
])}
${tackGybeSvg()}
${legend([
  '<b>Obrat</b> – proti vetru: točíš sa provou cez vietor, loď na chvíľu stratí rýchlosť. Ostri až do mŕtveho uhla a pokračuj na druhú stranu.',
  '<b>Prehodenie (halza)</b> – po vetre: korma prechádza cez vietor, ráhno preletí na druhú stranu. S automatickým trimom posádka hlavnú plachtu včas pritiahne.',
])}
<p class="gnote"><b>Most v Námestove</b> má podjazdnú výšku len asi 6–7 m: so stožiarom pod ním neprejdeš (ani jednoplachetnica), popod most sa dostaneš motorovým člnom alebo veslicou. Pozor na piliere.</p>`,
  },
  {
    id: 'santa', name: 'Santa María', html: () => `
<p>Karaka z roku 1492 má podľa Kolumbovho denníka (24. 10. 1492) päť plachiet: <b>cevadera</b> (pod čelenom vpredu), <b>trinquete</b> (predný stožiar),
<b>hlavná</b> (veľká plachta s krížom), <b>gavia</b> (malá nad hlavnou) a <b>mezana</b> (latinská – trojuholníková – vzadu). Bonety (prídavné pásy plátna) hra vynecháva.
Nič sa nedeje samo: každú plachtu vytiahneš, stiahneš a natočíš ty. Pláva sa skutočným časom – je pomalá a ťažká.</p>
<h4>Ovládanie</h4>
${legend([
  '<b>Tlačidlo s ikonkou</b> vľavo od posúvníka vytiahne / stiahne plachtu (ikonka ukazuje stav: plachta dole = zvinutá pod ráhnom). Vytiahnutie trvá asi 8 s. Klávesy: 1–5 vyberú plachtu, L ju vytiahne / stiahne.',
  '<b>Posúvník ráhnovej plachty</b> (cevadera, trinquete, hlavná, gavia) natáča ráhno brasami: stred = ráhno naprieč loďou, doprava = pravé rameno ide dozadu (ráhno sa otočí v smere hodinových ručičiek pri pohľade zhora). Posádka ťahá ráhno postupne – svetlá značka na dráhe ukazuje, kde ráhno práve je. Klávesy Q / E.',
  '<b>Pravidlo:</b> posúvník ráhna posuň na tú stranu, <b>kam vietor fúka</b> (na záveternú stranu). Vietor zľava → doprava. Čím viac fúka spredu, tým ďalej (až na doraz – ďalej ráhno nepustia vanty).',
  '<b>Mezana</b>: posúvník je šota – vľavo pritiahnutá, vpravo povolená. Plachta sa vetrom sama prehodí na závetrie (jej ráhno ostáva na svojej strane stožiara).',
  '<b>Pohľad zhora</b> vedľa posúvníkov: zelené ráhno = plachta ťahá, žlté = trepoce, červené = vietor fúka do prednej strany, plachta je <b>opretá</b> o stožiar a tlačí loď dozadu. Modrá šípka je zdanlivý vietor. Ráhna sa vetrom neprehadzujú – kríž je len na prednej strane plachty.',
])}
${carrackSvg()}
<h4>Kurzy</h4>
${legend([
  '<b>Po vetre</b> (vietor zozadu): všetky ráhna naprieč (posúvníky v strede), mezanu stiahni – pri vetre zozadu len zavadzia a stáča kormu.',
  '<b>Zboku</b> (vietor 90°): ráhna asi do troch štvrtín na záveternú stranu, mezana do polovice. Najrýchlejší kurz – v strednom vetre 5–7 uzlov.',
  '<b>Ostro</b> (vietor 60–70° od provy): ráhna na doraz na záveternú stranu, mezanu takmer pritiahni. Bližšie k vetru plachty trepocú. Loď sa navyše unáša bokom (asi 10–15°).',
  '<b>Proti vetru</b> sa nedá: pláva sa cikcak ~65° na jednu a potom na druhú stranu. Ak sa dá, radšej počkaj na vietor zboku – aj Kolumbus volil trasu podľa vetra.',
])}
<h4>Obrat cez vietor (prova cez vietor)</h4>
${legend([
  'Naber rýchlosť na ostrom kurze (aspoň 2 uzly) – bez rýchlosti kormidlo nezaberá.',
  'Pritiahni mezanu a otoč kormidlo k vetru – mezana tlačí kormu do závetria a provu k vetru.',
  'Keď vietor príde rovno spredu, prehoď <b>hlavnú a gaviu</b> na druhú stranu a <b>mezanu stiahni</b>. <b>Cevaderu a trinquete nechaj</b> – opreté tlačia provu ďalej cez vietor.',
  'Loď pritom stratí rýchlosť a začne cúvať – vtedy otoč kormidlo naopak (pri cúvaní pôsobí opačne).',
  'Keď vietor príde z druhého boku asi 60° od provy, prehoď aj cevaderu a trinquete, vytiahni mezanu a kormidlo vyrovnaj. V strednom vetre trvá obrat 1–2 minúty, v slabom aj viac – preto sa častejšie otáča po vetre.',
])}
<h4>Prehodenie po vetre (bezpečnejší obrat)</h4>
${legend([
  'Mezanu stiahni alebo povoľ, kormidlo otoč <b>od vetra</b>: loď odpadá, až má vietor zozadu.',
  'Ako vietor prechádza cez kormu, daj ráhna naprieč (stred) a potom postupne na novú záveternú stranu.',
  'Je to dlhšia dráha, ale rýchlejšie (asi pol minúty) a loď nezastaví – ráhnové lode sa takto otáčali najčastejšie.',
])}
<h4>Stojíš proti vetru (alebo loď cúva)</h4>
${legend([
  'Mezanu stiahni. Rozhodni sa, kam má ísť prova – napr. <b>doľava</b>:',
  '<b>Cevadera a trinquete doprava</b>, <b>hlavná a gavia doľava</b>. Opreté predné plachty odtláčajú provu doľava, zadné tlačia kormu doprava – loď sa otáča na mieste (v strednom vetre asi pol minúty, v slabom dlhšie).',
  'Loď pritom cúva: <b>pri cúvaní pôsobí kormidlo naopak</b> – na otočenie provy doľava otoč koleso doprava.',
  'Keď vietor príde zboku sprava (asi 70° a viac), prehoď cevaderu a trinquete tiež doľava – všetko ťahá, loď sa rozbehne. Na druhú stranu všetko zrkadlovo.',
])}
<h4>Čln: vlečenie a vyťahovanie na kotve</h4>
<p>V úzkej zátoke, proti vetru alebo na plytčine sa karaka nedá vymanévrovať plachtami. Námorníci vtedy spustili čln – presne takto
sa ťahala Santa María z prístavu. Na palube leží veslica (čln lode).</p>
${legend([
  '<b>Spustiť čln</b> (tlačidlo, klávesa O; loď pomalšia ako ~2 kn): čln je na vode, si v ňom a lano od provy je uviazané. Vesluj (páka VESLÁ) – na napnutom lane veslujú s tebou aj štyria námorníci. Loď ide za člnom asi 1–1,5 uzla v slabom vetre, proti silnému vetru len pomaly. Kotvu lode posádka zdvihne, keď sa lano napne. Člnom hlavne otočíš provu, kam treba.',
  '<b>Uviazať / Odviazať lano</b>: lano sa uväzuje pri prove (čln musí byť pri nej), odviazať sa dá kedykoľvek.',
  '<b>Vyťahovanie na kotve</b> (najspoľahlivejšie, aj proti silnému vetru a z plytčiny): priveslu k prove, „Naložiť kotvu“, odvez ju (lano má najviac ' + 180 + ' m) do hlbokej vody tam, kam má loď ísť, a „Hodiť kotvu“. Posádka loď navijakom pritiahne ku kotve (~0,8 uzla) a pri nej kotvu vytiahne na palubu. Postup opakuj.',
  '<b>Čln na palubu</b>: priveslu k boku lode (do ~12 m, pomaly) – posádka čln vytiahne a ty si späť pri kormidle. Ťahanie na kotve medzitým pokračuje.',
])}
<h4>Prístroje</h4>
${legend([
  '<b>Pohyb lode</b> (vľavo): loď zhora, prova hore. Azúrová šípka ukazuje, <b>kam sa loď naozaj hýbe</b> – pri plavbe ostro je odklonená na závetrie (unášanie), pri cúvaní je červená a mieri dozadu. Dole rýchlosť v uzloch, hore „unáša 12° ▶“, „rovno“, „CÚVA“ alebo „stojí“.',
  '<b>Vietor</b> (v strede): modrá šípka ukazuje, <b>odkiaľ fúka</b> voči lodi. Červený oblúk je pásmo, do ktorého sa nedá plávať (~67° na každú stranu od vetra) – keď je v ňom prova (hore), loď stojí proti vetru. Dole sila vetra v stupňoch Beauforta a v uzloch, hore „ostro z pravoboku“, „z ľavoboku“, „zozadu …“, „od kormy“ alebo „PROTI VETRU“; nad tým náraz / útlm / závetrie alebo slovný opis vetra.',
  '<b>Kompas</b> (vpravo): ružica sa otáča, kurz prove je hore (veľké číslo). Azúrová šípka a „ide 214°“ = kurz, ktorým sa loď <b>skutočne pohybuje</b> (s unášaním). Žltý kosoštvorec a „cieľ 230°“ = azimut k cieľu (úloha, Slanický ostrov alebo vlastný cieľ z mapy), pod ním vzdialenosť a odhad času. Modrá značka na okraji = odkiaľ fúka vietor. Nad kompasom hĺbka vody (červená = plytčina).',
  'Ak sa azúrová šípka kompasu kryje so žltým kosoštvorcom, loď ide rovno k cieľu – aj keď prova mieri inam.',
])}
<h4>Zastavenie a kotva</h4>
${legend([
  'Stiahni plachty (alebo daj vietor do prednej strany plachiet – opreté plachty brzdia). Kotvu (K) spustíš pod 2 uzly; posádka potom stiahne všetky plachty.',
  'K mólu sa priráža ako s inou loďou: pomaly (pod 1 kn) bokom k mólu, „Priraziť“ (H).',
])}
<p class="gnote">V kariére treba Santa Máriu doplaviť na <b>Slanický ostrov</b> a zakotviť alebo priraziť (do 400 m od prístavu) – potom je tvoja. Cesta je dlhá: hra polohu lode, plachty aj čln ukladá a po novom spustení „Pokračovať“ v menu kariéry pokračuje tam, kde si skončil. Na Santa Márii neprichádzajú ponuky úloh ani rádiové volania. Vo voľnej plavbe sa po čase potopí (vo vývojárskom režime nie).</p>`,
  },
  {
    id: 'preteky', name: 'Preteky', html: () => `
<h4>Štart</h4>${startSvg()}
<h4>Trate</h4>${courseSvg()}
<p>Bóje obopláv po poradí, ktoré ukazujú prístroje, mapa a horný riadok. Cieľ je štartová čiara prejdená po vetre.</p>
<h4>Layline a obrat</h4>${laylineSvg()}
<p>Layline je čiara, z ktorej doplávaš k bóji bez ďalšieho obratu. Kreslí sa na vode (zelená = pravobok, červená = ľavobok) aj do mapy – nastavíš v pauze („Layline“). Keď ju pretneš, kompas zabliká <b>OBRAT!</b>. Ak obrátiš priskoro, nedoplávaš; neskoro – plávaš zbytočne ďaleko.</p>
<h4>Prednosť</h4>${rightOfWaySvg()}
${legend([
  'Pauza (☰ Menu): Reštart, Vzdať preteky, Výber trate.',
  'Po tvojom dojazde „⏩ Výsledky“ preskočí čakanie na súperov (ich čas sa odhadne).',
  'Na pretekoch sa neprestupuje, nekotví ani nepláva na motor.',
])}`,
  },
  {
    id: 'sampionat', name: 'Šampionát', html: () => `
<p><b>Šampionát</b> je séria regát na rôznych tratiach Oravskej priehrady proti tým istým súperom.</p>
${legend([
  'V hlavnom menu vyber „Šampionát“, loď a dĺžku série (3 alebo 5 regát) a stlač Štart.',
  'Body za poradie: 1. miesto = 1 bod, 2. = 2 body… Nedokončené preteky = počet lodí + 1. <b>Vyhráva najmenej bodov.</b> Pri rovnosti rozhoduje lepšie umiestnenie v poslednej regate.',
  'Po každej regate: výsledky a priebežná tabuľka. „Ďalšia regata ▶“ pokračuje, priebeh sa ukladá – v menu šampionátu môžeš pokračovať aj neskôr.',
  'Každá regata má iný vietor (slabý / stredný / silný) podľa rozpisu.',
  'V šampionáte sa regata nedá reštartovať. „Vzdať preteky“ = nedokončené (body: počet lodí + 1). Odchod cez „← Šampionát“ regatu nezapočíta – pojazdí sa znova.',
  'Počasie a dennú dobu si zvolíš v menu šampionátu, silu vetra určuje rozpis.',
])}`,
  },
  {
    id: 'kariera', name: 'Kariéra', html: () => `
<p>Kariéra začína s jednoplachetnicou a 200 €. Postup sa ukladá v zariadení – aj poloha lodí, aj keď sa práve plavíš (každých 15 s a pri zavretí aplikácie). Tlačidlo <b>„▶ Pokračovať“</b> v menu kariéry ťa vráti na loď, kde si skončil (s rýchlosťou a plachtami). Počasie a čas plynú samy, sila vetra je podľa počasia.
Peniaze, reputáciu a prebiehajúcu úlohu nájdeš v menu („Úlohy“, U) – na obrazovke počas plavby nie sú; úloha sa ukáže len pri prijatí.</p>
${careerSvg()}
<h4>Značky na mape</h4>${mapBadgesSvg()}
${legend([
  '<b>Úlohy</b>: priviaž loď v prístave (H) a stlač „Úlohy“ (U). Ponuka sa líši podľa prístavu a lode. Cieľ úlohy ukazujú prístroje, mapa a žltý krúžok; zadanie, cieľ a zostávajúci čas sú v „Úlohy“ (U) pod „Prebieha“. Santa María úlohy neberie.',
  '<b>Jachtárska škola</b> (Zátoka pri Vtáčom ostrove): 3 lekcie – vietor zboku, proti vetru, po vetre a jemné pristátie (pod 0,8 kn, bez nárazu). Odmena: preukaz vodcu → ďalšie úlohy.',
  '<b>Doprava</b>: dopláv do iného prístavu v časovom limite. <b>Hostia</b>: hodnotí sa náklon, nárazy a pristátie (★). <b>Klubové preteky</b>: štartovné 30 €, ceny 250 / 150 / 80 €.',
  '<b>Záchrana</b>: počas plavby príde rádiové volanie (📻 Prijať, R). Prevrátenú loď zastav pri nej a pomôž ju postaviť; čln bez paliva odtiahni do najbližšieho prístavu.',
  '<b>Lodenica</b> (Zátoka pri Vtáčom ostrove): kajutová 1 200 €, motorový čln 2 000 €, J70 3 500 €, TP52 12 000 €; vylepšenia (plachty +8 %, motor +25 %, spevnený trup – opravy −60 %, hĺbkomer s alarmom).',
  '<b>Kapitánsky preukaz</b> (800 €, reputácia 25): výhliadkové plavby s MP Orava z Prístavu č. 1 (150–400 € podľa ★).',
  'Bonusový prístav (★) platí o 50 % viac, v búrke všetky úlohy +50 %. Nárazy stoja peniaze (oprava).',
  'Prestupuje sa len na vlastné lode (na kotve alebo pri móle, tlačidlo „Prestúpiť“, P).',
  '<b>Tajomstvo</b>: niekde na priehrade kotví stará karaka… Dopláv ju na Slanický ostrov (skutočným časom, bez zrýchlenia) a zakotvi alebo priraz – bude tvoja aj s jej člnom (veslicou). Zo zátoky, kde kotví, pomôže čln (kapitola Santa María).',
  'Bez úlohy si môžeš nastaviť <b>vlastný cieľ</b>: veľká mapa (N) → ťukni na vodu alebo prístav.',
])}`,
  },
  {
    id: 'ovladanie', name: 'Ovládanie', html: () => `
<table class="gtab">
<tr><th>Čo</th><th>Dotyk</th><th>Klávesnica</th></tr>
<tr><td>Kormidlo</td><td>ľavý palec (koleso / páka)</td><td>A / D, X = stred</td></tr>
<tr><td>Šoty</td><td>pravý okraj (ŠOTY)</td><td>W / S (↑ / ↓ predná plachta)</td></tr>
<tr><td>Plachty hore / dole</td><td>„Plachty ↑/↓“, „Hlavná“, „Kosatka“</td><td>L</td></tr>
<tr><td>Santa María: plachta hore / dole · natočenie ráhna (šota mezany)</td><td>tlačidlo s ikonkou · vodorovný posúvník vpravo dole</td><td>1–5 výber, L · Q / E</td></tr>
<tr><td>Santa María: čln (spustiť / na palubu) · lano · kotva z člna</td><td>„Spustiť čln“ · „Uviazať / Odviazať lano“ · „Naložiť / Hodiť kotvu“</td><td>O · – · –</td></tr>
<tr><td>Kosatka ⇄ spinaker</td><td>tlačidlo</td><td>medzerník</td></tr>
<tr><td>Trim ručne / automaticky</td><td>„Trim“</td><td>T</td></tr>
<tr><td>Vzpriamiť jednoplachetnicu</td><td>„Vzpriamiť“</td><td>V</td></tr>
<tr><td>Kotva</td><td>„Kotva“</td><td>K</td></tr>
<tr><td>Priraziť / odraziť</td><td>„Priraziť“ (pod 1 kn bokom k mólu)</td><td>H</td></tr>
<tr><td>Prestúpiť</td><td>„Prestúpiť“</td><td>P</td></tr>
<tr><td>Vystúpiť na mólo · nastúpiť</td><td>„Vystúpiť“ (loď priviazaná pri móle) · „Nastúpiť“ (stojíš pri lodi)</td><td>F</td></tr>
<tr><td>Chôdza pešo · beh</td><td>ľavý palec (joystick), až po okraj = beh; kamera ťahaním vpravo</td><td>W A S D (šípky), Shift = beh</td></tr>
<tr><td>Skok do vody</td><td>„Skok do vody“ (na kraji mola alebo z lode na kotve či pri móle)</td><td>G (pešo aj medzerník)</td></tr>
<tr><td>Plávanie · rýchlejšie</td><td>ľavý palec ako pri chôdzi; v plytčine sa postava postaví a vybrodí na breh</td><td>W A S D, Shift</td></tr>
<tr><td>Vyliezť z vody</td><td>„Vyliezť“ pri hrane nízkeho mola alebo pri boku nízkej lode (tá, čo je na kotve či pri móle) – na lodi rovno preberieš kormidlo</td><td>F</td></tr>
<tr><td>Motor (8 m, MP Orava)</td><td>páky SMER a VÝKON</td><td>E / Q, W / S</td></tr>
<tr><td>Motorový čln: plyn · trim motora</td><td>páky PLYN a TRIM</td><td>W / S · E / Q</td></tr>
<tr><td>MP Orava: radar ⇄ mapa · dosah</td><td>📡 / 🗺 · + / − v rohu</td><td>–</td></tr>
<tr><td>Mapa · vlastný cieľ</td><td>ťukni na mapu, potom na vodu</td><td>N</td></tr>
<tr><td>Kariéra: úlohy · rádio</td><td>„Úlohy“ · „📻 Prijať“</td><td>U · R</td></tr>
<tr><td>Výhliadková plavba · siréna</td><td>tlačidlá</td><td>J · B</td></tr>
<tr><td>Zvuk</td><td>„Zvuk“</td><td>M</td></tr>
<tr><td>Kamera</td><td>ťahaj prstom (otáčanie, sklon; pešo sa kamera otáča za prstom), dva prsty = priblíženie, „Kamera“ = za loďou / z paluby / zhora (pešo: za postavou / z očí / zhora); zhora sa sklon mení od kolmého pohľadu až po tesne nad hladinu</td><td>C, myš ťahaním, koliesko = priblíženie</td></tr>
<tr><td>Pauza · návod</td><td>„☰ Menu“ → Návod</td><td>Esc</td></tr>
</table>
<p class="gnote"><b>Móla a sloty:</b> mólo je rozdelené na sloty po 2,5 m. Pri „Priraziť“ loď zaberie toľko slotov, koľko je dlhá, a zarovná sa ku kraju voľného úseku – k susednej lodi alebo ku koncu mola –, aby pred ňou alebo za ňou ostalo celé voľné miesto. Keď je strana mola plná, priraziť sa nedá.
<b>MP Orava</b> (BIFA III z lodenice VEB Yachtwerft Berlin, 1987) má 32 m a 85 t: ku krátkemu mólu (Prístav č. 2) priráža bočnými dverami k lávke, prova a korma presahujú mólo; pri dlhom pontóne stojí v jeho strede.
<b>Prístav č. 1:</b> široký pontón s modrými pachoľmi je vyhradený pre MP Oravu (iná loď k nemu nepriráža); člny a jachty kotvia pri plávajúcom móle pred južným brehom. Zátoka je prehĺbená na ~4,5 m, takže sem bezpečne vpláva aj TP52. Na obe móla vedie z brehu lávka so zábradlím.
<b>Slanický ostrov:</b> pontón západne od mola v tvare „T“ je vyhradený pre dopravné lode; ostatné lode priražajú k „T“. Dno pri oboch mólach je prehĺbené na ~4 m.
<b>Prístav č. 2 (Slanická Osada):</b> veľké sypané mólo – zemný násyp s rovnou korunou ~1,2 m nad hladinou, po korune vedie cesta, svahy sú spevnené pravidelne kladenými betónovými panelmi až pod hladinu, koniec je zaoblený. Pri jeho východnom líci je pontón pre dopravné lode (domov lode OG Slanica), z koruny k nemu vedie krátka lávka so zábradlím. Iné lode tu zatiaľ nepriražajú. Hrádza zátoky v Prístave č. 1 je podobné mólo s menšími tmavšími panelmi; na jej konci sú rozhádzané uvoľnené panely.</p>`,
  },
  {
    id: 'autori', name: 'O hre', html: () => `
<p>Ty sám (za kormidlom, pešo aj vo vode) si postava z balíka <b>Universal Base Characters</b> od <b>Quaternius</b> (CC0) v skutočnom oblečení
z programu <b>MakeHuman</b> (CC0) – tričko, rifľové kraťasy a tenisky; všetky tvoje pohyby (státie, chôdza, beh, sedenie, plávanie, skok do vody a vyliezanie)
sú z balíkov <b>Universal Animation Library</b> a <b>Universal Animation Library 2</b> (Quaternius, CC0), nahraté priamo na kostru tvojej postavy. Kormidelníci súperov v regate,
cestujúci MP Orava a ľudia na mólach sú postavy z knižnice <b>Microsoft Rocketbox</b> (licencia MIT, © 2020 Microsoft). Ruky na kormidle, šote
a volante a nohy pod popruhom dolaďuje hra podľa toho, čo loď práve robí – kormidelník jednoplachetnice sa pri
vysedávaní skutočne vykláňa a ruka drží predĺženie páky. Lode pri móle a na kotve sú prázdne – na palube je len ten, kto sa na nich plaví.
Pešo chodíš po mólach, brehu a Slanickom ostrove; na mieste sa otáčaš prešľapovaním a na svahu dosadne každá noha na zem.
Budovy, kmene stromov, voda a príliš strmý svah (nad 45°) ťa zastavia.</p>
<p>Stromy zblízka sú snímky skutočných 3D stromov z knižnice <b>Poly Haven</b> (CC0) – jedle, borovice a listnáče (aj staré stromy s nízkou korunou na Slanickom ostrove; z ich listov sú aj kríky na brehu)
„odfotené“ z ôsmich strán; hra podľa uhla pohľadu ukáže tú správnu a nasvieti ju podľa slnka. Rovnaké stromy sú
blízko aj ďaleko, v diaľke sa les len plynulo riedi. Lesná pôda, tráva zblízka a štrk, okruhliaky a bahno na brehu sú textúry z Poly Haven (CC0).</p>
<p>Pocket Cruiser, J70, TP52 a Santa María sú upravené 3D modely zo Sketchfabu (licencia CC-BY 4.0):
„Pocket Cruiser Sailboat“ – <b>parsonsben</b>, „Velero J70“ – <b>elidiaz_4</b>, „Sailboat 1“ – <b>masterjack20</b>,
„St Maria“ – <b>gogiart</b>, motorový čln „Boat power“ – <b>Leaf_dev</b> (zväčšený na 6,5 m podľa proporcií modelu). Veslica je fotogrametrický model tradičného
šetlandského člna „Venus“ zo <b>Scottish Maritime Museum</b> (CC0) – čln s kolíkmi na veslá, aké vozili aj karaky
ako Santa María; lavičku a veslára s rukami na rukovätiach vesiel dopĺňa hra. Plachty plachetníc kreslí hra, aby sa vydúvali a trepotali podľa vetra; ráhna, kormidlo
a plachty Santa Maríe sa hýbu s ovládaním (jej plachty z ľanového plátna s červeným krížom a ráhna kreslí hra – každé ráhno sa točí okolo svojho stožiara).</p>
<p>Svetlo: hmla s rozptylom slnka (k slnku teplejšia, od slnka modrejšia) a ranný opar pri hladine, jemná žiara
(odlesk slnka na vode iskrí), lode odrážajú oblohu, stromy, tráva a kríky na brehu sa kývu vo vetre. Budovy majú skutočné pôdorysy a výšky; rodinné domy farebné omietky alebo zrub, paneláky balkóny a farebné panely, strechy škridlové alebo plechové podľa farby z leteckých snímok. Hrádza je podľa skutočnej: z núdzových priepadov steká voda, večer sa na korune postupne rozsvecujú lampy a svieti elektráreň. Kostoly majú vysoké okná s oblúkom, zvonicu a hodiny, ktoré ukazujú čas v hre; v noci sú nasvietené. Kostol na Slanickom ostrove má šindľovú strechu a omietku podľa textúr z Poly Haven (CC0). Budovy, hrádza a kríže lapidária vrhajú tiene podľa slnka. Rodinné domy pri jazere sú podľa typických oravských domov: drevenice s podlomenicou, chaty z dosiek, domy s dreveným štítom, vikiermi, polvalbou či stieškou nad vchodom. Cesty, chodníky a parkoviská rozpoznané z leteckej snímky majú zblízka asfalt alebo dlažbu a holá zem a piesok vlastnú štruktúru (textúry Poly Haven, CC0). So západom slnka sa postupne rozsvecuje stále viac domov a okná sa zapínajú a zhasínajú jednotlivo. Všetky povrchy
osvetľuje tá istá obloha – steny k slnku sú za jasna svetlejšie, okná, plech, mokrý breh a lode odrážajú rovnakú oblohu. Na slabších
zariadeniach sa žiara pri automatickom znížení kvality vypne; voľba kvality <b>Slabé zariadenie</b> navyše zníži rozlíšenie,
vypne zrkadlový odraz na vode (voda odráža len oblohu) a zriedi les.</p>
<p>Terén, budovy a polohy stromov: výškové modely DMR 5.0 / DMP 1.0 a ortofoto (ÚGKK SR, ZBGIS). Zvuky: Freesound (CC0).</p>`,
  },
];

let root: HTMLDivElement | null = null, onClose: (() => void) | null = null;
/** otvorí návod na kapitole (id) */
export function openGuide(ch = 'pristroje', close: (() => void) | null = null): void {
  onClose = close;
  if (!root) {
    root = document.createElement('div');
    root.id = 'guide';
    root.addEventListener('click', (e) => e.stopPropagation());
    root.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    root.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });
    document.body.appendChild(root);
  }
  const r = root;
  r.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'ghead';
  const tabs = document.createElement('div');
  tabs.className = 'gtabs';
  const body = document.createElement('div');
  body.className = 'gbody';
  const show = (id: string) => {
    const c = CH.find((x) => x.id === id) ?? CH[0];
    body.innerHTML = '<h3>' + c.name + '</h3>' + c.html();
    body.scrollTop = 0;
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('cur', b.dataset.id === c.id));
  };
  for (const c of CH) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.dataset.id = c.id;
    b.textContent = c.name;
    b.addEventListener('click', () => show(c.id));
    tabs.appendChild(b);
  }
  const x = document.createElement('button');
  x.className = 'btn gclose';
  x.textContent = '✕ Zavrieť';
  x.addEventListener('click', () => closeGuide());
  head.appendChild(tabs);
  head.appendChild(x);
  r.appendChild(head);
  r.appendChild(body);
  r.style.display = '';
  show(ch);
}
export function closeGuide(): void {
  if (!root || root.style.display === 'none') return;
  root.style.display = 'none';
  const f = onClose;
  onClose = null;
  f?.();
}
export const guideOpen = () => !!root && root.style.display !== 'none';
