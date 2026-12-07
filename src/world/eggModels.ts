import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Skrytá loď (easter egg): karaka Santa María (1492, ~23 m) – vysoký drevený trup so zdvihnutou prednou
 * a zadnou nadstavbou (kastelmi), tri sťažne: predný a hlavný s ráhnovými plachtami (na hlavnej červený kríž),
 * zadný s trojuholníkovou latinskou plachtou, čeleň (bugšpriet), koš na hlavnom sťažni, lanovie.
 * A veslica, ktorá po nej ostane: malý drevený čln s veslárom a dvoma veslami.
 * Lokálne súradnice: x = pravobok, y = hore, −z = prova, hladina y ≈ 0.
 */
const C = {
  hull: { c: hx('#5a3a22'), r: 0.75 } as Mat,
  hullDark: { c: hx('#2f2118'), r: 0.8 } as Mat,
  plank: { c: hx('#6b4529'), r: 0.75 } as Mat,
  deck: { c: hx('#a37d50'), r: 0.85 } as Mat,
  band: { c: hx('#9a2a1e'), r: 0.6 } as Mat,
  gold: { c: hx('#c79a35'), r: 0.45, m: 0.6 } as Mat,
  mast: { c: hx('#7a5634'), r: 0.7 } as Mat,
  rope: { c: hx('#3b3127'), r: 0.9 } as Mat,
  dark: { c: hx('#1d1712'), r: 0.9 } as Mat,
  canvas: { c: hx('#e8dcc2'), r: 0.9 } as Mat,
  cross: { c: hx('#b3261e'), r: 0.85 } as Mat,
  lamp: { c: hx('#ffcf6a'), r: 0.3 } as Mat,
  shirt: { c: hx('#d9d2c0'), r: 0.9 } as Mat,
  vest: { c: hx('#7a2c22'), r: 0.9 } as Mat,
  skin: { c: hx('#d9a77f'), r: 0.7 } as Mat,
  hair: { c: hx('#3a2a1e'), r: 0.9 } as Mat,
  trousers: { c: hx('#3d4552'), r: 0.9 } as Mat,
};

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- karaka
export const CZ_BOW = -12, CZ_STERN = 11;
const CL = CZ_STERN - CZ_BOW, CB = 3.5;
const czOf = (u: number) => CZ_BOW + u * CL;
const cHalfB = (u: number) =>
  u < 0.25 ? CB * Math.pow(Math.max(0, 1 - (1 - u / 0.25) ** 2), 0.55)
  : u > 0.8 ? CB * (1 - 0.35 * ((u - 0.8) / 0.2) ** 2)
  : CB;
const cKeel = (u: number) => -2.1 + 1.3 * Math.max(0, 1 - u / 0.12) ** 2 + 0.3 * Math.max(0, (u - 0.93) / 0.07) ** 2;
/** horná hrana boku: nízko v strede, zdvihnutý predný kastel a vysoký zadný kastel */
export const cSheer = (u: number) => 2.7 + 1.9 * Math.max(0, 1 - u / 0.2) ** 1.4 + 2.6 * ss(0.64, 0.74, u) + 1.1 * ss(0.85, 0.9, u);
/** úroveň paluby (hlavná, predný kastel, zadný kastel, najvyššia paluba na korme) */
export const cDeck = (u: number) => (u < 0.18 ? 3.9 : u > 0.88 ? 5.5 : u > 0.7 ? 4.4 : 2.0);
const MAXY = 0.7;
/** bod trupu: oblé dno, najširšie nad hladinou, nad ním sa bok zužuje dovnútra */
function cPt(u: number, y: number, s: number, inset = 0): number[] {
  const b = cHalfB(u), kl = cKeel(u), sh = cSheer(u);
  let x: number;
  if (y <= kl + 1e-4) x = 0;
  else if (y < MAXY) { const t = (y - kl) / (MAXY - kl); x = b * (0.62 * Math.sqrt(t) + 0.38 * t); }
  else x = b * (1 - 0.14 * ((y - MAXY) / Math.max(0.5, sh - MAXY)) ** 1.3);
  x = Math.max(0, x - inset);
  const yf = Math.max(0, Math.min(1, (y - kl) / Math.max(0.01, sh - kl)));
  return [s * x, y, czOf(u) + 2.0 * (1 - u) ** 4 * (1 - yf) ** 1.3 + 0.9 * u ** 8 * yf];
}

export const MAST = { fore: -7.6, main: 0.3, mizzen: 6.6 };
/** ráhna a plachty: výška ráhna, šírka a výška plachty, poloha sťažňa */
export const YARDS = [
  { mast: MAST.main, y: 17.4, w: 14, h: 9, cross: true }, // hlavná ráhnová plachta s krížom
  { mast: MAST.main, y: 22.6, w: 7.2, h: 4.2, cross: false }, // hlavná horná (marsová)
  { mast: MAST.fore, y: 13.2, w: 9.5, h: 7, cross: false }, // predná
];

export function buildCarrackHull() {
  const m = new SmoothBuilder();
  const st: number[] = [];
  for (let j = 0; j <= 46; j++) st.push(j / 46);
  // vonkajší trup: tmavé dno pod hladinou, drevený bok nad ňou
  const grid = (ys: (u: number) => number[], mt: Mat, inset = 0, inward = false) => {
    const P = st.map((u) => {
      const row: number[][] = [];
      const y = ys(u);
      for (let i = y.length - 1; i >= 0; i--) row.push(cPt(u, y[i], -1, inset));
      for (let i = 1; i < y.length; i++) row.push(cPt(u, y[i], 1, inset));
      return row;
    });
    m.grid(P, mt, (p) => { const o = [p[0], (p[1] + 0.5) * 0.3, p[2] < CZ_BOW + 1 ? -1 : p[2] > CZ_STERN - 0.5 ? 1 : 0]; return inward ? [-o[0], -o[1], -o[2]] : o; });
    return P;
  };
  const lo = (u: number) => { const kl = cKeel(u), r: number[] = []; for (let i = 0; i <= 8; i++) r.push(kl + (0.15 - kl) * (i / 8) ** 1.3); return r; };
  const hi = (u: number) => { const sh = cSheer(u), r: number[] = []; for (let i = 0; i <= 8; i++) r.push(0.15 + (sh - 0.15) * (i / 8)); return r; };
  grid(lo, C.hullDark);
  const PH = grid(hi, C.hull);
  // zrkadlo kormy
  m.fan(PH[PH.length - 1], C.plank, [0, 0, 1]);
  {
    const row: number[][] = [];
    for (const y of lo(1).slice().reverse()) row.push(cPt(1, y, -1));
    for (const y of lo(1).slice(1)) row.push(cPt(1, y, 1));
    m.fan(row, C.hullDark, [0, 0, 1]);
  }
  // vnútorná strana boku (nad palubou)
  grid((u) => { const d = cDeck(u), sh = cSheer(u), r: number[] = []; for (let i = 0; i <= 3; i++) r.push(d + (sh - d) * (i / 3)); return r; }, C.plank, 0.14, true);
  // pásy dosiek, červený pás a zlatý lem pod hranou boku
  for (const s of [-1, 1]) {
    for (const y of [0.9, 1.6, 2.3]) m.tube(st.filter((u) => u > 0.02).map((u) => { const p = cPt(u, y, s); return [p[0] + s * 0.03, y, p[2]]; }), 0.05, 4, C.hullDark);
    m.tube(st.filter((u) => u > 0.03).map((u) => { const y = cSheer(u) - 0.45, p = cPt(u, y, s); return [p[0] + s * 0.02, y, p[2]]; }), 0.16, 5, C.band);
    m.tube(st.map((u) => { const p = cPt(u, cSheer(u), s); return [p[0], p[1] + 0.04, p[2]]; }), 0.1, 5, C.gold);
    // delové okienka na hlavnej palube
    for (let k = 0; k < 4; k++) {
      const z = -4 + k * 2.4, u = (z - CZ_BOW) / CL, p = cPt(u, 2.7, s);
      m.box(p[0] + s * 0.02, 2.7, z, 0.06, 0.45, 0.55, C.dark);
    }
  }
  // paluby: pás medzi bokmi v danej výške
  const deck = (u0: number, u1: number, y: number) => {
    const P: number[][][] = [];
    for (let j = 0; j <= 12; j++) {
      const u = u0 + (u1 - u0) * (j / 12), x = cPt(u, y, 1, 0.12)[0], z = cPt(u, y, 1)[2];
      P.push([[-x, y, z], [0, y + 0.06, z], [x, y, z]]);
    }
    m.grid(P, C.deck, () => [0, 1, 0]);
  };
  deck(0.04, 0.99, 2.0);
  deck(0.03, 0.18, 3.9);
  deck(0.7, 0.995, 4.4);
  deck(0.88, 0.997, 5.5);
  // čelné steny kastelov s dverami
  const wall = (u: number, y0: number, y1: number) => {
    const z = czOf(u) + 0.05, x = cPt(u, y1, 1, 0.12)[0];
    m.quad([-x, y0, z], [x, y0, z], [x, y1, z], [-x, y1, z], C.plank, [0, 0, u < 0.5 ? 1 : -1]);
    m.box(0, y0 + 0.75, z + (u < 0.5 ? 0.04 : -0.04), 1.0, 1.5, 0.06, C.dark);
    m.tube([[-x, y1 + 0.05, z], [x, y1 + 0.05, z]], 0.08, 5, C.gold);
  };
  wall(0.18, 2.0, 3.9);
  wall(0.7, 2.0, 4.4);
  wall(0.88, 4.4, 5.5);
  // sťažne, koš, čeleň, kormidlo, lucerna
  m.tube([[0, 1.8, MAST.main], [0, 27, MAST.main]], [0.36, 0.16], 10, C.mast, true);
  m.tube([[0, 3.6, MAST.fore], [0, 19.5, MAST.fore]], [0.27, 0.12], 10, C.mast, true);
  m.tube([[0, 4.2, MAST.mizzen], [0, 16, MAST.mizzen]], [0.2, 0.1], 8, C.mast, true);
  m.tube([[0, 19.8, MAST.main], [0, 21.2, MAST.main]], 0.95, 14, C.plank, true);
  m.tube([[0, 3.9, CZ_BOW + 1.2], [0, 7.6, CZ_BOW - 6.2]], [0.24, 0.1], 8, C.mast, true);
  m.box(0, -0.6, CZ_STERN + 0.25, 0.25, 3.4, 1.4, C.hull);
  m.tube([[0, 6.4, CZ_STERN + 0.1], [0, 7.6, CZ_STERN + 0.6]], 0.05, 4, C.dark);
  m.box(0, 7.9, CZ_STERN + 0.7, 0.45, 0.6, 0.45, C.lamp);
  m.box(0, 8.3, CZ_STERN + 0.7, 0.55, 0.12, 0.55, C.gold);
  // lanovie: vanty k bokom, štagy dopredu
  const rope = (a: number[], b: number[]) => m.tube([a, b], 0.035, 4, C.rope);
  for (const s of [-1, 1]) {
    for (const [mz, top, n] of [[MAST.main, 20, 4], [MAST.fore, 15.5, 3], [MAST.mizzen, 13, 2]] as [number, number, number][])
      for (let k = 0; k < n; k++) {
        const z = mz - 1 + k * 0.9, u = (z - CZ_BOW) / CL, p = cPt(u, cSheer(u), s);
        rope([0, top, mz], [p[0], p[1] + 0.1, z]);
      }
  }
  rope([0, 26.5, MAST.main], [0, 19, MAST.fore]);
  rope([0, 19.3, MAST.fore], [0, 7.4, CZ_BOW - 6]);
  rope([0, 15.5, MAST.mizzen], [0, 20, MAST.main]);
  // vlajka (dlhý červený plameň) na vrchole hlavného sťažňa
  m.quad([0, 27, MAST.main], [0, 27, MAST.main + 0.05], [0, 26.6, MAST.main + 4.5], [0, 26.2, MAST.main + 0.05], C.cross, [1, 0, 0]);
  return m.geometry();
}

/** ráhnová plachta: ráhno pozdĺž osi z (stred na sťažni), plachta visí dole (−y), vydutie do +x */
export function buildSquareSail(w: number, h: number, cross: boolean, nu = 22, nv = 14) {
  const m = new SmoothBuilder();
  const P: number[][][] = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv, row: number[][] = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, wd = w * (1 + 0.1 * v);
      row.push([Math.sin(Math.PI * u) * Math.sin(Math.PI * (0.12 + 0.8 * v)) * w * 0.11, -v * h, (u - 0.5) * wd]);
    }
    P.push(row);
  }
  const mt = (i: number, j: number) => {
    if (!cross) return C.canvas;
    const u = i / nu, v = j / nv;
    const onV = Math.abs(u - 0.5) < 0.065 && v > 0.12 && v < 0.9, onH = Math.abs(v - 0.42) < 0.08 && Math.abs(u - 0.5) < 0.3;
    return onV || onH ? C.cross : C.canvas;
  };
  m.grid(P, mt, () => [1, 0, 0]);
  // ráhno
  m.tube([[0, 0.15, -w * 0.55], [0, 0.15, w * 0.55]], 0.14, 6, C.mast, true);
  return m.geometry();
}

/** latinská (trojuholníková) plachta na zadnom sťažni: šikmé ráhno, plachta pod ním */
export function buildLateen() {
  const m = new SmoothBuilder();
  const top = [0, 15.5, 3.2], bot = [0, 5.2, -3.4], clew = [0, 5.0, 4.6];
  const P: number[][][] = [];
  for (let j = 0; j <= 10; j++) {
    const v = j / 10, row: number[][] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      // bod na ráhne (top→bot) a smerom ku clew
      const a = [top[0] + (bot[0] - top[0]) * u, top[1] + (bot[1] - top[1]) * u, top[2] + (bot[2] - top[2]) * u];
      const p = [a[0] + (clew[0] - a[0]) * v * (1 - u * 0.0), a[1] + (clew[1] - a[1]) * v, a[2] + (clew[2] - a[2]) * v];
      p[0] += Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.7;
      row.push(p);
    }
    P.push(row);
  }
  m.grid(P, C.canvas, () => [1, 0, 0]);
  m.tube([[0, 16.2, 3.9], [0, 4.6, -4.2]], [0.12, 0.08], 6, C.mast, true);
  return m.geometry();
}

// ---------------------------------------------------------------- veslica
const RL = 2.1, RB = 0.78;
const rHalfB = (u: number) => RB * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.12))), 0.6) * (u > 0.85 ? 1 - 0.25 * (u - 0.85) / 0.15 : 1);
const rSheer = (u: number) => 0.55 + 0.25 * Math.max(0, 1 - u / 0.25) ** 2 + 0.06 * u ** 4;
const rKeel = (u: number) => -0.28 + 0.2 * Math.max(0, 1 - u / 0.15) ** 2;
function rPt(u: number, y: number, s: number, inset = 0): number[] {
  const b = rHalfB(u), kl = rKeel(u), sh = rSheer(u), t = Math.max(0, Math.min(1, (y - kl) / (sh - kl)));
  const x = Math.max(0, b * (0.55 * Math.sqrt(t) + 0.45 * t) - inset);
  return [s * x, y, -RL + u * 2 * RL];
}
/** oarlock (čap vesla) v lokálnych súradniciach */
export const OARLOCK = { x: 0.74, y: 0.62, z: 0.05 };

export function buildRowboatHull() {
  const m = new SmoothBuilder();
  const st: number[] = [];
  for (let j = 0; j <= 20; j++) st.push(j / 20);
  const g = (inset: number, inward: boolean, mt: Mat) => {
    const P = st.map((u) => {
      const row: number[][] = [], kl = rKeel(u), sh = rSheer(u), ys: number[] = [];
      for (let i = 0; i <= 6; i++) ys.push(kl + (sh - kl) * (i / 6));
      for (let i = ys.length - 1; i >= 0; i--) row.push(rPt(u, ys[i], -1, inset));
      for (let i = 1; i < ys.length; i++) row.push(rPt(u, ys[i], 1, inset));
      return row;
    });
    m.grid(P, mt, (p) => (inward ? [-p[0], 1, 0] : [p[0], p[1] * 0.3, 0]));
    return P;
  };
  const P = g(0, false, C.plank);
  g(0.04, true, C.deck);
  m.fan(P[P.length - 1], C.plank, [0, 0, 1]);
  for (const s of [-1, 1]) m.tube(st.map((u) => { const p = rPt(u, rSheer(u), s); return [p[0], p[1] + 0.02, p[2]]; }), 0.035, 4, C.hullDark);
  // lavičky a čapy
  for (const [z, w] of [[OARLOCK.z, 1.4], [-1.3, 1.0], [1.5, 1.2]]) m.box(0, 0.32, z, w, 0.05, 0.3, C.deck);
  for (const s of [-1, 1]) m.box(s * OARLOCK.x, OARLOCK.y, OARLOCK.z, 0.05, 0.12, 0.05, C.dark);
  // veslár (sedí tvárou ku korme): nohy, trup, hlava
  m.box(0, 0.42, 0.55, 0.36, 0.14, 0.7, C.trousers);
  m.tube([[0, 0.36, OARLOCK.z], [0, 0.98, OARLOCK.z - 0.12]], [0.19, 0.16], 8, C.shirt, true);
  m.tube([[0, 0.7, OARLOCK.z - 0.02], [0, 0.98, OARLOCK.z - 0.1]], [0.2, 0.17], 8, C.vest, true);
  m.tube([[0, 1.0, OARLOCK.z - 0.12], [0, 1.08, OARLOCK.z - 0.13]], 0.06, 6, C.skin);
  m.tube([[0, 1.08, OARLOCK.z - 0.13], [0, 1.3, OARLOCK.z - 0.15]], [0.11, 0.1], 8, C.skin, true);
  m.tube([[0, 1.24, OARLOCK.z - 0.12], [0, 1.33, OARLOCK.z - 0.14]], [0.115, 0.08], 8, C.hair, true);
  return m.geometry();
}
/** veslo: čap v počiatku, rukoväť dovnútra (−x), list vonku (+x) */
export function buildOar(hands = true) {
  const m = new SmoothBuilder();
  m.tube([[-0.75, 0, 0], [2.0, 0, 0]], [0.03, 0.025], 6, C.mast, true);
  m.box(2.25, 0, 0, 0.55, 0.02, 0.16, C.mast);
  // ruky na rukoväti (keď v člne nesedí postava veslára)
  if (hands) m.tube([[-0.78, 0, 0], [-0.66, 0, 0]], 0.05, 6, C.skin, true);
  return m.geometry();
}
/** sedačka veslára (lavička naprieč člnom): stred z, vrch vo výške y, šírka w */
export function buildThwart(z: number, y: number, w: number) {
  const m = new SmoothBuilder();
  m.box(0, y - 0.025, z, w, 0.05, 0.24, C.deck);
  return m.geometry();
}
