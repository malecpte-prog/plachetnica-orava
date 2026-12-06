import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Okruhová jednoplachetnica (~4,2 m, jedna plachta na stožiari bez lanovia, mečová doska, kormidlo s pákou).
 * Lokálne súradnice ako pri ostatných lodiach: x = pravobok, y = hore, −z = prova, hladina y ≈ 0,05.
 */
export const DZ_BOW = -2.1, DZ_STERN = 2.1, D_MAST_Z = -1.25;
const LEN = DZ_STERN - DZ_BOW;
const zOf = (u: number) => DZ_BOW + u * LEN;
const uOf = (z: number) => (z - DZ_BOW) / LEN;
const halfB = (u: number) => (u < 0.5 ? 0.69 * Math.pow(Math.max(0, 1 - (1 - u / 0.5) ** 2), 0.6) : 0.69 - 0.09 * ((u - 0.5) / 0.5) ** 2);
const sheer = (u: number) => 0.33 + 0.12 * (1 - u) ** 2;
const bottom = (u: number) => -0.13 + 0.34 * Math.max(0, 1 - u / 0.33) ** 2;

const C = {
  hull: { c: hx('#f2f2ef'), r: 0.2, band: 1 } as Mat,
  deck: { c: hx('#e9e9e4'), r: 0.6 } as Mat,
  well: { c: hx('#cfd2d0'), r: 0.85 } as Mat,
  alu: { c: hx('#c9ccd0'), r: 0.32, m: 1 } as Mat,
  foil: { c: hx('#1e2a3a'), r: 0.4 } as Mat,
  wood: { c: hx('#8a6238'), r: 0.6 } as Mat,
  black: { c: hx('#202224'), r: 0.45 } as Mat,
  vest: { c: hx('#e8501e'), r: 0.6 } as Mat,
  pants: { c: hx('#24303f'), r: 0.8 } as Mat,
  skin: { c: hx('#d9a582'), r: 0.7 } as Mat,
  cap: { c: hx('#f4f4f1'), r: 0.6 } as Mat,
};

function hullPt(u: number, k: number, s: number): number[] {
  const b = halfB(u), sh = sheer(u), d = bottom(u), n = 2.4, a = (k * Math.PI) / 2;
  const x = s * b * Math.pow(Math.sin(a), 2 / n);
  const yf = 1 - Math.pow(Math.cos(a), 2 / n);
  return [x, d + (sh - d) * yf, zOf(u) - 0.12 * (1 - u) ** 5 * yf];
}

export function buildDinghyHull() {
  const m = new SmoothBuilder();
  const st: number[] = [];
  for (let j = 0; j <= 32; j++) { const t = j / 32; st.push(t < 0.5 ? 0.5 * Math.pow(t / 0.5, 1.3) : t); }
  const NK = 12;
  const P = st.map((u) => {
    const row: number[][] = [];
    for (let i = NK; i >= 0; i--) row.push(hullPt(u, i / NK, -1));
    for (let i = 1; i <= NK; i++) row.push(hullPt(u, i / NK, 1));
    return row;
  });
  m.grid(P, C.hull, (p) => [p[0], (p[1] - 0.15) * 0.8, p[2] < -1.9 ? -1 : 0]);
  m.fan(P[P.length - 1], { c: hx('#f2f2ef'), r: 0.2 }, [0, 0, 1]);
  // paluba s vybraním kokpitu
  const zc0 = 0.05, zc1 = 1.55, wc = 0.36;
  const cols = [-1, -wc, wc, 1];
  for (let j = 0; j < st.length - 1; j++) {
    const u0 = st[j], u1 = st[j + 1];
    const inC = zOf(u0) >= zc0 - 1e-6 && zOf(u1) <= zc1 + 0.06;
    for (let i = 0; i < 3; i++) {
      if (inC && i === 1) continue;
      const pt = (u: number, c: number) => { const b = halfB(u) * 0.99, x = Math.max(-b, Math.min(b, c)); return [x, sheer(u) + 0.02 * (1 - (x / Math.max(b, 0.01)) ** 2), zOf(u)]; };
      m.quad(pt(u0, cols[i]), pt(u0, cols[i + 1]), pt(u1, cols[i + 1]), pt(u1, cols[i]), C.deck, [0, 1, 0]);
    }
  }
  const ym = sheer(uOf((zc0 + zc1) / 2));
  m.box(0, 0.06, (zc0 + zc1) / 2, wc * 2, 0.03, zc1 - zc0, C.well);
  for (const s of [-1, 1]) m.box(s * wc, (ym + 0.06) / 2, (zc0 + zc1) / 2, 0.02, ym - 0.06, zc1 - zc0, C.well);
  m.box(0, (sheer(uOf(zc0)) + 0.06) / 2, zc0, wc * 2, sheer(uOf(zc0)) - 0.06, 0.02, C.well);
  // lem paluby
  for (const s of [-1, 1]) m.tube(st.map((u) => { const p = hullPt(u, 1, s); return [p[0] * 0.995, p[1] + 0.015, p[2]]; }), 0.02, 5, C.deck);
  // mečová doska
  const foil = (y0: number, y1: number, c: number, le: number, mt: Mat) => {
    const rows: number[][][] = [];
    for (const y of [y0, y1]) {
      const row: number[][] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i <= 10 ? 1 - i / 10 : (i - 10) / 10, s = i <= 10 ? -1 : 1, xx = t * t;
        row.push([s * 5 * 0.1 * c * (0.2969 * Math.sqrt(xx) - 0.126 * xx - 0.3516 * xx * xx + 0.2843 * xx ** 3 - 0.1036 * xx ** 4), y, le + xx * c]);
      }
      rows.push(row);
    }
    m.grid(rows, mt, (p) => [p[0], 0, 0]);
    m.fan(rows[1], mt, [0, -1, 0]);
  };
  foil(0.25, -0.88, 0.32, -0.62, C.foil);
  // stožiar (bez lanovia), dvojdielny so zúžením
  m.tube([[0, 0.38, D_MAST_Z], [0, 3.2, D_MAST_Z], [0, 6.45, D_MAST_Z - 0.04]], [0.032, 0.03, 0.017], 10, C.alu, true);
  // úchyt šoty na korme a poistný popruh na vysedávanie
  m.tube([[-0.45, sheer(uOf(1.85)) + 0.02, 1.85], [0, sheer(uOf(1.85)) + 0.14, 1.85], [0.45, sheer(uOf(1.85)) + 0.02, 1.85]], 0.008, 4, C.black);
  m.tube([[0, 0.08, 0.2], [0, 0.1, 1.45]], 0.02, 4, C.foil);
  return m.geometry();
}

export function buildDinghyRudder() {
  // otáča sa okolo zvislej osi v bode 0 (na zrkadle)
  const m = new SmoothBuilder();
  const rows: number[][][] = [];
  for (const [y, c] of [[0.38, 0.3], [0, 0.3], [-0.72, 0.22]] as [number, number][]) {
    const row: number[][] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i <= 8 ? 1 - i / 8 : (i - 8) / 8, s = i <= 8 ? -1 : 1, xx = t * t;
      row.push([s * 0.06 * c * 5 * (0.2969 * Math.sqrt(xx) - 0.126 * xx - 0.3516 * xx * xx + 0.2843 * xx ** 3), y, 0.03 + xx * c]);
    }
    rows.push(row);
  }
  m.grid(rows, C.foil, (p) => [p[0], 0, 0]);
  m.fan(rows[2], C.foil, [0, -1, 0]);
  m.tube([[0, 0.42, 0.08], [0, 0.44, -0.4], [0, 0.46, -1.05]], [0.022, 0.02, 0.016], 6, C.wood, true); // páka
  m.tube([[0, 0.46, -1.05], [0, 0.5, -1.6]], 0.01, 5, C.black, true); // predĺženie páky
  return m.geometry();
}

export function buildDinghyBoom() {
  const m = new SmoothBuilder();
  m.tube([[0, 0, -0.02], [0, 0, 2.8]], 0.03, 8, C.alu, true);
  m.tube([[0, -0.5, 0.0], [0, -0.03, 0.7]], 0.012, 5, C.black, true); // vang
  return m.geometry();
}

/**
 * Kormidelník: bod 0 = boky na hrane paluby; trup sa nakláňa von (otáčanie okolo osi z).
 * s = strana (+1 pravobok): nohy smerujú dovnútra lode.
 */
export function buildSailor(s: number) {
  const m = new SmoothBuilder();
  m.tube([[0, 0, 0], [s * 0.02, 0.3, 0], [s * 0.03, 0.55, 0.02]], [0.13, 0.16, 0.15], 10, C.vest, true); // trup s vestou
  m.tube([[s * 0.03, 0.6, 0.02], [s * 0.03, 0.66, 0.02]], 0.05, 6, C.skin, true); // krk
  m.tube([[s * 0.03, 0.66, 0.02], [s * 0.03, 0.74, 0.03], [s * 0.03, 0.85, 0.02]], [0.08, 0.1, 0.06], 10, C.skin, true); // hlava
  m.tube([[s * 0.03, 0.8, 0.0], [s * 0.03, 0.84, -0.12]], [0.1, 0.07], 8, C.cap, true); // šiltovka
  for (const z of [-0.09, 0.09]) {
    m.tube([[0, 0, z], [-s * 0.42, 0.06, z - 0.05], [-s * 0.5, -0.32, z - 0.08]], [0.075, 0.065, 0.055], 6, C.pants, true); // nohy pod popruh
    m.tube([[-s * 0.5, -0.32, z - 0.08], [-s * 0.62, -0.33, z - 0.08]], 0.045, 5, C.black, true);
  }
  // ruky: jedna drží predĺženie páky, druhá šotu
  m.tube([[s * 0.03, 0.5, -0.1], [-s * 0.12, 0.35, -0.35], [-s * 0.3, 0.25, -0.55]], 0.04, 5, C.vest, true);
  m.tube([[s * 0.03, 0.5, 0.12], [-s * 0.1, 0.35, 0.35], [-s * 0.25, 0.25, 0.55]], 0.04, 5, C.vest, true);
  return m.geometry();
}
