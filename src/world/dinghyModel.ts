import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import type * as THREE from 'three';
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
  return m.geometry();
}

/** predĺženie páky (jednotková tyčka pozdĺž z, kreslí sa od konca páky k ruke kormidelníka) */
export function buildDinghyExt() {
  const m = new SmoothBuilder();
  m.tube([[0, 0, -0.5], [0, 0, 0.5]], 1, 5, C.black, true);
  return m.geometry();
}
/** koniec páky v súradniciach kormidla a voľný koniec predĺženia (keď nikto nedrží) */
export const D_TILLER_END = [0, 0.46, -1.05], D_EXT_FREE = [0, 0.5, -1.6];

export function buildDinghyBoom() {
  const m = new SmoothBuilder();
  m.tube([[0, 0, -0.02], [0, 0, 2.8]], 0.03, 8, C.alu, true);
  m.tube([[0, -0.5, 0.0], [0, -0.03, 0.7]], 0.012, 5, C.black, true); // vang
  return m.geometry();
}

const SK = {
  vest: { c: hx('#ef5a1c'), r: 0.55 } as Mat,
  vestDk: { c: hx('#b8401a'), r: 0.6 } as Mat,
  shirt: { c: hx('#2d5e9a'), r: 0.75 } as Mat,
  pants: { c: hx('#232a35'), r: 0.85 } as Mat,
  skin: { c: hx('#d6a07c'), r: 0.65 } as Mat,
  hair: { c: hx('#4a3424'), r: 0.9 } as Mat,
  cap: { c: hx('#f2f2ee'), r: 0.6 } as Mat,
  shoe: { c: hx('#30343a'), r: 0.7 } as Mat,
  glass: { c: hx('#101418'), r: 0.15 } as Mat,
};

/**
 * Elipsoidné teleso po zvislej osi: rezy [y, polomer v smere x (pred–za), polomer v smere z (šírka), posun x].
 * Krajné rezy s polomerom 0 uzavrú tvar. mt môže byť podľa rezu.
 */
function loft(m: SmoothBuilder, z0: number, secs: number[][], mt: Mat | ((j: number) => Mat), n = 14) {
  const P = secs.map(([y, rx, rz, dx]) => {
    const row: number[][] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; row.push([dx + Math.cos(a) * rx, y, z0 + Math.sin(a) * rz]); }
    return row;
  });
  m.grid(P, typeof mt === 'function' ? (_i, j) => mt(j) : mt, (p) => {
    let best = secs[0], bd = 1e9;
    for (const q of secs) { const d = Math.abs(q[0] - p[1]); if (d < bd) { bd = d; best = q; } }
    return [p[0] - best[3], (p[1] - best[0]) * 0.3, p[2] - z0];
  }, true);
}
/** guľa / elipsoid so stredom c a polomermi r */
function ball(m: SmoothBuilder, c: number[], r: number[], mt: Mat, n = 10) {
  const secs: number[][] = [];
  for (let k = 0; k <= 6; k++) { const a = -Math.PI / 2 + (k / 6) * Math.PI, ca = Math.cos(a); secs.push([c[1] + Math.sin(a) * r[1], r[0] * ca, r[2] * ca, c[0]]); }
  loft(m, c[2], secs, mt, n);
}

/**
 * Kormidelník (pohľad dovnútra lode, −s·x). Dve časti, obe s bodom 0 v bokoch na hrane paluby:
 * nohy (pevne v lodi, chodidlá pod popruhom) a trup s hlavou a rukami (nakláňa sa von okolo osi z).
 * s = strana (+1 pravobok).
 */
export function buildSailor(s: number): { legs: THREE.BufferGeometry; body: THREE.BufferGeometry } {
  const X = (p: number[]) => [s * p[0], p[1], p[2]];
  // nohy: stehná po palube dovnútra, kolená nad kokpitom, lýtka dolu k popruhu, chodidlá pod popruhom
  const L = new SmoothBuilder();
  for (const z of [-0.1, 0.1]) {
    const hipJ = [0, 0.02, z], knee = [-0.43, 0.08, z * 1.15], ankle = [-0.55, -0.3, z * 1.2], toe = [-0.74, -0.31, z * 1.2];
    L.tube([hipJ, [-0.22, 0.06, z * 1.05], knee].map(X), [0.09, 0.08, 0.06], 10, SK.pants, true);
    ball(L, X(knee), [0.062, 0.062, 0.062], SK.pants, 8);
    L.tube([knee, [-0.5, -0.1, z * 1.18], ankle].map(X), [0.058, 0.055, 0.042], 10, SK.pants, true);
    L.tube([[-0.53, -0.33, z * 1.2], [-0.62, -0.33, z * 1.2], toe].map(X), [0.05, 0.048, 0.04], 8, SK.shoe, true);
  }
  ball(L, X([0.0, 0.03, 0]), [0.13, 0.08, 0.19], SK.pants, 12); // sedacia časť
  // trup: plávacia vesta, krk, hlava so šiltovkou a okuliarmi
  const T = new SmoothBuilder();
  const tor = [
    [-0.02, 0, 0, 0.02], [0.02, 0.11, 0.17, 0], [0.16, 0.1, 0.155, -0.01], [0.24, 0.135, 0.175, -0.02],
    [0.4, 0.145, 0.195, -0.03], [0.5, 0.12, 0.2, -0.02], [0.56, 0.08, 0.13, -0.01], [0.6, 0, 0, -0.01],
  ];
  loft(T, 0, tor.map((q) => [q[0], q[1], q[2], s * q[3]]), (j) => (j <= 1 ? SK.pants : j === 2 ? SK.vestDk : SK.vest), 16);
  T.tube([[0, 0.55, 0], [-0.01, 0.66, 0]].map(X), [0.05, 0.045], 8, SK.skin);
  // hlava (mierne pretiahnutá dopredu), vlasy vzadu, šiltovka so šiltom dopredu, slnečné okuliare
  const hc = X([-0.015, 0.74, 0]);
  ball(T, hc, [0.1, 0.115, 0.088], SK.skin, 14);
  ball(T, X([0.03, 0.75, 0]), [0.075, 0.1, 0.086], SK.hair, 12);
  loft(T, 0, [[0.785, 0.106, 0.095, 0], [0.83, 0.1, 0.09, 0], [0.86, 0.06, 0.055, 0], [0.865, 0, 0, 0]].map((q) => [q[0], q[1], q[2], s * (q[3] + 0.005)]), SK.cap, 14);
  T.quad(X([-0.06, 0.79, -0.08]), X([-0.06, 0.79, 0.08]), X([-0.19, 0.78, 0.065]), X([-0.19, 0.78, -0.065]), SK.cap, [0, 1, 0]);
  T.tube([[-0.095, 0.745, -0.07], [-0.11, 0.75, 0], [-0.095, 0.745, 0.07]].map(X), 0.018, 6, SK.glass);
  ball(T, X([-0.11, 0.71, 0]), [0.025, 0.03, 0.02], SK.skin, 6); // nos
  // ruky: krátky rukáv trička, predlaktie, ruka; predná drží šotu, zadná predĺženie páky
  const arm = (sh: number[], el: number[], hd: number[]) => {
    ball(T, X(sh), [0.075, 0.075, 0.075], SK.vest, 8);
    T.tube([sh, el].map(X), [0.058, 0.048], 8, SK.shirt);
    const mid = [sh[0] + (el[0] - sh[0]) * 0.5, sh[1] + (el[1] - sh[1]) * 0.5, sh[2] + (el[2] - sh[2]) * 0.5];
    T.tube([mid, el, hd].map(X), [0.044, 0.042, 0.032], 8, SK.skin, true);
    ball(T, X(hd), [0.045, 0.04, 0.035], SK.skin, 8);
  };
  arm([-0.01, 0.48, -0.2], [-0.1, 0.25, -0.3], [-0.31, 0.15, -0.36]);
  arm([-0.01, 0.48, 0.2], [-0.08, 0.24, 0.31], [-0.29, 0.1, 0.24]);
  return { legs: L.geometry(), body: T.geometry() };
}
