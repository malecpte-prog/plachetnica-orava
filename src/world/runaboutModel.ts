import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Otvorený motorový čln (~5,6 m, hlboké V dno, konzola s čelným sklom, prívesný motor).
 * Lokálne súradnice ako pri plachetnici: x = pravobok, y = hore, −z = prova, +z = korma, hladina y ≈ 0,05.
 */

export const RZ_BOW = -2.8, RZ_STERN = 2.62;
const LEN = RZ_STERN - RZ_BOW;
const zOf = (u: number) => RZ_BOW + u * LEN;
const uOf = (z: number) => (z - RZ_BOW) / LEN;

const halfB = (u: number) => (u < 0.45 ? 1.08 * Math.pow(Math.max(0, 1 - (1 - u / 0.45) ** 2), 0.55) : 1.08 - 0.07 * ((u - 0.45) / 0.55) ** 2);
const sheer = (u: number) => 0.74 + 0.3 * (1 - u) ** 2.4;
const keel = (u: number) => -0.3 + 0.95 * Math.max(0, 1 - u / 0.42) ** 2.1;

const C = {
  white: { c: hx('#f6f6f3'), r: 0.2, band: 1 } as Mat,
  navy: { c: hx('#1c3557'), r: 0.25 } as Mat,
  bottom: { c: hx('#eceae4'), r: 0.3, band: 1 } as Mat,
  liner: { c: hx('#e9e7e0'), r: 0.5 } as Mat,
  floor: { c: hx('#cfcabb'), r: 0.85 } as Mat,
  cushion: { c: hx('#e8e3d6'), r: 0.7 } as Mat,
  cushion2: { c: hx('#2c4a6e'), r: 0.6 } as Mat,
  steel: { c: hx('#d8dadc'), r: 0.18, m: 1 } as Mat,
  glass: { c: hx('#24323f'), r: 0.05 } as Mat,
  black: { c: hx('#1d1f22'), r: 0.35 } as Mat,
  grey: { c: hx('#9aa0a6'), r: 0.4 } as Mat,
  cowl: { c: hx('#e9eaec'), r: 0.25 } as Mat,
};

/** bod trupu: u pozdĺž, k od kýlu (0) cez hranu dna (0,55) po palubu (1), s = strana */
function hullPt(u: number, k: number, s: number): number[] {
  const b = halfB(u), sh = sheer(u), kl = keel(u);
  const cw = b * 0.84, cy = Math.min(sh - 0.12, kl + cw * 0.42 + 0.06);
  let x: number, y: number;
  if (k <= 0.55) {
    const t = k / 0.55;
    x = cw * t;
    y = kl + (cy - kl) * Math.pow(t, 1.15);
  } else if (k <= 0.6) {
    // lišta na hrane dna (odstrekuje vodu do boku)
    const t = (k - 0.55) / 0.05;
    x = cw + 0.05 * Math.min(b, 1) * t;
    y = cy;
  } else {
    const t = (k - 0.6) / 0.4;
    x = cw + 0.05 * Math.min(b, 1) + (b - cw - 0.05 * Math.min(b, 1)) * Math.sin((t * Math.PI) / 2);
    y = cy + (sh - cy) * t;
  }
  const yf = Math.max(0, Math.min(1, (y - kl) / Math.max(0.01, sh - kl)));
  return [s * x, y, zOf(u) + 0.5 * (1 - u) ** 4 * (1 - yf)];
}

export function buildRunaboutHull() {
  const m = new SmoothBuilder();
  const st: number[] = [];
  for (let j = 0; j <= 40; j++) { const t = j / 40; st.push(t < 0.5 ? 0.5 * Math.pow(t / 0.5, 1.4) : t); }
  const ks: number[] = [];
  for (let i = 0; i <= 14; i++) ks.push(i / 14);
  const NK = ks.length;
  const P = st.map((u) => {
    const row: number[][] = [];
    for (let i = NK - 1; i >= 0; i--) row.push(hullPt(u, ks[i], -1));
    for (let i = 1; i < NK; i++) row.push(hullPt(u, ks[i], 1));
    return row;
  });
  // pruh pod palubou tmavomodrý, dno biele s pásom pri hladine
  const N = P[0].length;
  m.grid(P, (i) => (i <= 2 || i >= N - 3 ? C.navy : i <= 5 || i >= N - 6 ? C.white : C.bottom), (p) => [p[0], (p[1] - 0.3) * 0.7, p[2] < -2.4 ? -1 : 0]);
  // zrkadlo
  m.fan(P[P.length - 1], { c: hx('#f6f6f3'), r: 0.2 }, [0, 0, 1]);

  // horná hrana (lem) a vnútorné boky
  const zIn0 = -1.55, zIn1 = 2.45;
  for (const s of [-1, 1]) {
    m.tube(st.map((u) => { const p = hullPt(u, 1, s); return [p[0] * 0.99, p[1] + 0.02, p[2]]; }), 0.035, 6, C.liner);
    const rows: number[][][] = [];
    for (let j = 0; j <= 16; j++) {
      const z = zIn0 + ((zIn1 - zIn0) * j) / 16, u = uOf(z), b = halfB(u), sh = sheer(u);
      rows.push([[s * (b - 0.07), sh, z], [s * (b - 0.16), 0.3, z]]);
    }
    m.grid(rows, C.liner, () => [-s, 0.2, 0]);
  }
  // podlaha
  m.box(0, 0.28, (zIn0 + zIn1) / 2, 1.62, 0.04, zIn1 - zIn0, C.floor);
  // predná paluba (klenutá) od provy po čelo kokpitu
  {
    const rows: number[][][] = [];
    for (let j = 0; j <= 14; j++) {
      const u = (uOf(zIn0) * j) / 14, b = halfB(u), sh = sheer(u), z = zOf(u) + 0.02;
      const row: number[][] = [];
      for (let i = 0; i <= 8; i++) { const x = (-1 + i / 4) * b * 0.98; row.push([x, sh + 0.06 * (1 - (x / Math.max(b, 0.01)) ** 2), z]); }
      rows.push(row);
    }
    m.grid(rows, C.liner, () => [0, 1, 0]);
    const ub = uOf(zIn0), b = halfB(ub), sh = sheer(ub);
    m.quad([-b + 0.07, sh, zIn0], [b - 0.07, sh, zIn0], [b - 0.16, 0.3, zIn0], [-b + 0.16, 0.3, zIn0], C.liner, [0, 0, 1]);
    // poklop kotevnej schránky
    m.box(0, sheer(0.12) + 0.06, zOf(0.12), 0.4, 0.04, 0.45, C.grey);
  }
  // zadná lavica cez celú šírku a plocha nad motorovou šachtou
  m.box(0, 0.5, 2.15, 1.75, 0.42, 0.6, C.liner);
  m.box(0, 0.76, 2.12, 1.7, 0.1, 0.55, C.cushion);
  m.box(0, 1.0, 2.43, 1.7, 0.42, 0.1, C.cushion);
  // konzola s čelným sklom, volantom a plynovou pákou
  const cx = 0.38, cz = -0.35;
  m.box(cx, 0.66, cz, 0.62, 0.76, 0.6, C.liner);
  m.box(cx, 1.06, cz + 0.08, 0.6, 0.05, 0.4, C.black); // prístrojová doska
  m.quad([cx - 0.33, 1.04, cz - 0.3], [cx + 0.33, 1.04, cz - 0.3], [cx + 0.3, 1.38, cz - 0.08], [cx - 0.3, 1.38, cz - 0.08], C.glass, [0, 0.5, -1]);
  m.tube([[cx - 0.33, 1.04, cz - 0.3], [cx - 0.3, 1.39, cz - 0.08], [cx + 0.3, 1.39, cz - 0.08], [cx + 0.33, 1.04, cz - 0.3]], 0.012, 5, C.steel);
  {
    const ring: number[][] = [];
    for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2; ring.push([cx + Math.cos(a) * 0.17, 1.12 + Math.sin(a) * 0.17 * 0.6, cz + 0.32 + Math.sin(a) * 0.17 * 0.8]); }
    m.tube(ring, 0.014, 5, C.black);
    m.tube([[cx, 1.06, cz + 0.22], [cx, 1.12, cz + 0.32]], 0.025, 6, C.black, true);
  }
  m.tube([[cx + 0.33, 0.95, cz + 0.12], [cx + 0.37, 1.12, cz + 0.2]], 0.015, 5, C.steel, true);
  m.box(cx + 0.37, 1.13, cz + 0.2, 0.06, 0.05, 0.08, C.black);
  // druhé sklo pred sedadlom spolujazdca
  m.quad([-cx - 0.3, 0.98, cz - 0.28], [-cx + 0.3, 0.98, cz - 0.28], [-cx + 0.28, 1.25, cz - 0.1], [-cx - 0.28, 1.25, cz - 0.1], C.glass, [0, 0.5, -1]);
  m.box(-cx, 0.6, cz, 0.6, 0.64, 0.56, C.liner);
  // dve sedadlá
  for (const s of [-1, 1]) {
    const x = s * 0.4, z = 0.55;
    m.box(x, 0.45, z, 0.36, 0.3, 0.36, C.liner);
    m.box(x, 0.66, z, 0.5, 0.12, 0.5, C.cushion2);
    m.box(x, 0.98, z + 0.24, 0.5, 0.55, 0.1, C.cushion2);
  }
  // zábradlie na prove
  for (const s of [-1, 1]) {
    const pts: number[][] = [];
    for (const z of [-2.55, -2.2, -1.8, -1.35]) { const u = uOf(z), b = halfB(u); pts.push([s * (b - 0.08), sheer(u) + 0.28, z]); }
    m.tube(pts, 0.014, 5, C.steel);
    for (const p of pts.slice(1)) m.tube([[p[0], p[1] - 0.28, p[2]], p], 0.012, 5, C.steel);
  }
  // úchyty na prove a korme
  for (const [x, z] of [[0, -2.6], [-0.8, 2.4], [0.8, 2.4]]) m.box(x, sheer(uOf(z)) + 0.05, z, 0.05, 0.04, 0.2, C.steel);
  return m.geometry();
}

/** prívesný motor; otáča sa okolo zvislej osi v bode (0, 0, 0) na zrkadle */
export function buildOutboard() {
  const m = new SmoothBuilder();
  // kapota
  const cowl: number[][] = [], cr: number[] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; cowl.push([0, 0.42 + t * 0.62, 0.3]); cr.push(0.2 * Math.pow(Math.sin(Math.PI * (0.1 + 0.85 * t)), 0.5) + 0.04); }
  m.tube(cowl, cr, 14, C.cowl, true);
  m.box(0, 0.5, 0.3, 0.38, 0.14, 0.5, C.black);
  m.box(0, 0.7, 0.33, 0.405, 0.05, 0.52, C.cushion2);
  // noha a spodná časť s vrtuľou
  m.box(0, 0.05, 0.2, 0.1, 0.8, 0.22, C.black);
  m.box(0, 0.42, 0.05, 0.18, 0.3, 0.18, C.black); // úchyt na zrkadle
  m.tube([[0, -0.4, -0.05], [0, -0.4, 0.15], [0, -0.4, 0.42]], [0.05, 0.075, 0.04], 10, C.black, true);
  m.box(0, -0.3, 0.2, 0.03, 0.08, 0.5, C.black); // protikavitačná doska
  m.box(0, -0.52, 0.25, 0.025, 0.18, 0.12, C.black); // ostroha
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    m.quad([0, -0.4, 0.44], [Math.cos(a) * 0.15, -0.4 + Math.sin(a) * 0.15, 0.46], [Math.cos(a + 0.7) * 0.15, -0.4 + Math.sin(a + 0.7) * 0.15, 0.48], [0, -0.4, 0.46], C.grey, [0, 0, 1]);
  }
  return m.geometry();
}
