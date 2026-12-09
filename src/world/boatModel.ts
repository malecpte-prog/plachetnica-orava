import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Model plachetnice (~8,3 m, kýl s bulbom, frakcionálne oplachtenie, bowsprit pre asymetrický spinaker).
 * Lokálne súradnice: x = pravobok, y = hore, −z = prova, +z = korma. Ponor (hladina) je na y ≈ 0,05.
 * Geometria trupu je daná funkciami (šírka, výška paluby, dno, sklon provy) – paluba, kabína aj
 * zábradlie z nich berú rovnaké hrany, takže do seba presne zapadajú.
 */

export const Z_BOW = -4.15, Z_STERN = 4.1;
const LEN = Z_STERN - Z_BOW;
const uOf = (z: number) => (z - Z_BOW) / LEN;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** polovičná šírka trupu na palube */
export function halfB(u: number): number {
  if (u < 0.55) return 1.3 * Math.pow(Math.max(0, 1 - (1 - u / 0.55) ** 2), 0.72);
  return 1.3 * (1 - 0.2 * ((u - 0.55) / 0.45) ** 2);
}
/** výška paluby na boku (šír) */
export const sheer = (u: number) => 0.86 + 0.2 * (1 - u) ** 3 + 0.05 * u * u;
/** dno trupu (bez kýlu) */
const bottom = (u: number) => (u < 0.5 ? -0.42 + 0.64 * (1 - u / 0.5) ** 2.2 : -0.42 + 0.36 * ((u - 0.5) / 0.5) ** 2);
/** sklon provy: vrch provy je vpredu */
const rake = (u: number, yf: number) => -0.28 * (1 - u) ** 6 * yf;
/** tvar prierezu: pri prove do V, v strede okrúhly */
const expo = (u: number) => 1.35 + 1.3 * smooth(0.0, 0.45, u);

/** bod trupu: u pozdĺž (0 prova, 1 korma), k od kýlu (0) po palubu (1), s = strana (±1) */
export function hullPt(u: number, k: number, s: number): number[] {
  const b = halfB(u), sh = sheer(u), d = bottom(u), n = expo(u), a = (k * Math.PI) / 2;
  const x = s * b * Math.pow(Math.sin(a), 2 / n);
  const yf = 1 - Math.pow(Math.cos(a), 2 / n);
  const y = d + (sh - d) * yf;
  return [x, y, Z_BOW + u * LEN + rake(u, yf)];
}

/** výška paluby v bode (x, u) – mierne klenutá */
export function deckY(u: number, x: number): number {
  const b = halfB(u);
  const t = b > 1e-4 ? Math.min(1, Math.abs(x) / b) : 1;
  return sheer(u) + 0.05 * (1 - t * t);
}

const C0 = {
  white: { c: hx('#f4f4f1'), r: 0.22, band: 1 } as Mat,
  deck: { c: hx('#d6d3c8'), r: 0.8 } as Mat,
  deckLight: { c: hx('#ecebe4'), r: 0.35 } as Mat,
  teak: { c: hx('#8a6238'), r: 0.65 } as Mat,
  glass: { c: hx('#1b2733'), r: 0.08 } as Mat,
  alu: { c: hx('#c9ccd0'), r: 0.32, m: 1 } as Mat,
  steel: { c: hx('#d8dadc'), r: 0.18, m: 1 } as Mat,
  wire: { c: hx('#9aa0a6'), r: 0.35, m: 1 } as Mat,
  black: { c: hx('#202224'), r: 0.45 } as Mat,
  keel: { c: hx('#2a2d33'), r: 0.6 } as Mat,
  carbon: { c: hx('#18191b'), r: 0.3 } as Mat,
  blue: { c: hx('#1d4f8c'), r: 0.4 } as Mat,
  rope: { c: hx('#e8e2d0'), r: 0.85 } as Mat,
  hemp: { c: hx('#8a7454'), r: 0.9 } as Mat, // konopné lano (Santa María)
};

const U_COCK0 = uOf(1.3), U_COCK1 = uOf(3.7);
const COCK_X = 0.72;

/** stanice pozdĺž trupu (spoločné pre trup a palubu) */
function stations(): number[] {
  const s: number[] = [];
  const N = 46;
  for (let j = 0; j <= N; j++) {
    const t = j / N;
    s.push(t < 0.5 ? 0.5 * Math.pow(t / 0.5, 1.35) : t); // hustejšie pri prove
  }
  s.push(U_COCK0, U_COCK1);
  return [...new Set(s.map((x) => +x.toFixed(5)))].sort((a, b) => a - b);
}

/**
 * Rozmery odvodených lodí: mierka trupu (sx šírka, sy výška, sz dĺžka), výška oplachtenia ry (nad 1,5 m),
 * hĺbka kýlu ky, výška kabíny cabY a farby. Plachetnica 8 m má všetko 1.
 */
export interface YachtSpec { sx: number; sy: number; sz: number; ry: number; ky: number; cabY: number; hull: string; deck: string; trim: string; bowsprit: boolean }
export const YACHT_SPEC: YachtSpec = { sx: 1, sy: 1, sz: 1, ry: 1, ky: 1, cabY: 1, hull: '#f4f4f1', deck: '#d6d3c8', trim: '#8a6238', bowsprit: true };

/** body oplachtenia: pod 1,5 m sa mení s trupom, vyššie s výškou stožiara */
export const rigMap = (S: YachtSpec) => (p: number[]) => [p[0] * S.sx, p[1] <= 1.5 ? p[1] * S.sy : 1.5 * S.sy + (p[1] - 1.5) * S.ry, p[2] * S.sz];
export const hullMap = (S: YachtSpec) => (p: number[]) => [p[0] * S.sx, p[1] * S.sy, p[2] * S.sz];
const keelMap = (S: YachtSpec) => {
  const kz = Math.min(S.sz, 1.15);
  return (p: number[]) => [p[0] * Math.min(S.sx, 1.2), p[1] > -0.3 ? p[1] * S.sy : -0.3 * S.sy + (p[1] + 0.3) * S.ky, (p[2] + 0.2) * kz - 0.2 * S.sz];
};

export function buildHullGeometry(S: YachtSpec = YACHT_SPEC) {
  const m = new SmoothBuilder();
  const C = { ...C0, white: { ...C0.white, c: hx(S.hull) }, deck: { ...C0.deck, c: hx(S.deck) }, teak: { ...C0.teak, c: hx(S.trim) } };
  m.map = hullMap(S);
  const st = stations();
  // --- trup ---
  const NK = 16;
  const ks: number[] = [];
  for (let i = 0; i <= NK; i++) ks.push(i / NK);
  const P: number[][][] = st.map((u) => {
    const row: number[][] = [];
    for (let i = NK; i >= 0; i--) row.push(hullPt(u, ks[i], -1));
    for (let i = 1; i <= NK; i++) row.push(hullPt(u, ks[i], 1));
    return row;
  });
  m.grid(P, C.white, (p) => [p[0], (p[1] - 0.35) * 0.8, p[2] < -3.2 ? -1 : p[2] > 3.9 ? 1 : 0]);
  // zrkadlo (korma)
  const tr = P[P.length - 1];
  m.fan(tr, { c: hx(S.hull), r: 0.22 }, [0, 0, 1]);
  // lišta na hrane paluby (teak)
  for (const s of [-1, 1]) m.tube(st.map((u) => { const p = hullPt(u, 1, s); return [p[0] * 0.985, p[1] + 0.025, p[2]]; }), 0.028, 5, C.teak);

  // --- paluba (bez kokpitu) ---
  const cols = [-9, -0.98, COCK_X * -1, -0.4, 0, 0.4, COCK_X, 0.98, 9];
  const D: number[][][] = st.map((u) => {
    const b = halfB(u), z = Z_BOW + u * LEN + rake(u, 1);
    return cols.map((c) => {
      const x = Math.max(-b, Math.min(b, c)) * 0.985;
      return [x, deckY(u, x), z];
    });
  });
  // mriežka po bunkách, vynechať kokpit
  for (let j = 0; j < st.length - 1; j++) {
    const inCock = st[j] >= U_COCK0 - 1e-6 && st[j + 1] <= U_COCK1 + 1e-6;
    for (let i = 0; i < cols.length - 1; i++) {
      if (inCock && cols[i] >= -COCK_X - 1e-6 && cols[i + 1] <= COCK_X + 1e-6) continue;
      m.quad(D[j][i], D[j][i + 1], D[j + 1][i + 1], D[j + 1][i], C.deck, [0, 1, 0]);
    }
  }

  // --- kokpit ---
  const zc0 = Z_BOW + U_COCK0 * LEN, zc1 = Z_BOW + U_COCK1 * LEN, zcm = (zc0 + zc1) / 2, lc = zc1 - zc0;
  m.box(0, 0.47, zcm, COCK_X * 2, 0.06, lc, C.deckLight); // podlaha
  for (const s of [-1, 1]) {
    m.box(s * 0.53, 0.76, zcm + 0.05, 0.38, 0.06, lc - 0.25, C.teak); // lavice
    m.box(s * 0.345, 0.62, zcm + 0.05, 0.03, 0.28, lc - 0.25, C.deckLight); // čelo lavice
    m.box(s * 0.73, 0.68, zcm, 0.03, 0.42, lc, C.deckLight); // bok kokpitu
    m.box(s * 0.76, 0.97, zc0 + 1.0, 0.05, 0.2, 2.0, C.deckLight); // obrubník
  }
  m.box(0, 0.68, zc1, COCK_X * 2, 0.42, 0.03, C.deckLight); // zadná stena
  // navijaky
  for (const s of [-1, 1]) {
    m.tube([[s * 0.8, 1.06, zc0 + 0.55], [s * 0.8, 1.2, zc0 + 0.55]], [0.085, 0.07], 14, C.steel, true);
    m.tube([[s * 0.42, 1.4, 0.95], [s * 0.42, 1.52, 0.95]], [0.07, 0.055], 12, C.steel, true);
  }
  // koľajnica hlavnej šoty
  m.box(0, 0.5, 1.68, 1.2, 0.03, 0.06, C.alu);

  // --- nadstavba (kabína) ---
  const CAB_Z0 = -2.6, CAB_Z1 = 1.3, ROOF = 1.38;
  const cy = (y: number) => (y < 0.9 ? y : 0.9 + (y - 0.9) * S.cabY);
  m.map = (p) => [p[0] * S.sx, cy(p[1]) * S.sy, p[2] * S.sz];
  const NS = 12;
  const secs: number[][][] = [];
  for (let j = 0; j <= NS; j++) {
    const s = j / NS;
    const zb = CAB_Z0 + (CAB_Z1 - CAB_Z0) * s, zt = -2.28 + (CAB_Z1 + 2.28) * s;
    const w = 0.6 + 0.26 * smooth(-2.6, -1.0, zb);
    const yb = deckY(uOf(zb), w) - 0.01;
    const sec: number[][] = [];
    const outline: [number, number, number][] = [
      [-w, yb, zb], [-(w - 0.07), ROOF - 0.03, zt], [-(w - 0.15), ROOF + 0.015, zt], [-w * 0.45, ROOF + 0.04, zt], [0, ROOF + 0.05, zt],
      [w * 0.45, ROOF + 0.04, zt], [w - 0.15, ROOF + 0.015, zt], [w - 0.07, ROOF - 0.03, zt], [w, yb, zb],
    ];
    for (const p of outline) sec.push(p);
    secs.push(sec);
  }
  m.grid(secs, C.deckLight, (p) => [p[0], p[1] - 1.0, 0]);
  // čelo a zadná stena kabíny
  m.fan(secs[0], C.deckLight, [0, 0.4, -1]);
  m.fan(secs[NS], C.deckLight, [0, 0, 1]);
  // vchod do kabíny (tmavý) a posuvný poklop
  m.quad([-0.3, 0.9, CAB_Z1 + 0.006], [0.3, 0.9, CAB_Z1 + 0.006], [0.3, 1.36, CAB_Z1 + 0.006], [-0.3, 1.36, CAB_Z1 + 0.006], { c: hx('#5a3e26'), r: 0.5 }, [0, 0, 1]);
  m.box(0, ROOF + 0.09, CAB_Z1 - 0.45, 0.68, 0.07, 0.9, C.deckLight);
  // predný poklop
  m.box(0, deckY(uOf(-3.0), 0) + 0.04, -3.05, 0.5, 0.07, 0.5, { c: hx('#2a3440'), r: 0.1 });
  // okná po bokoch (na šikmej stene – rovina medzi spodnou a hornou hranou)
  for (const s of [-1, 1]) {
    const pt = (z: number, f: number) => {
      const w = 0.6 + 0.26 * smooth(-2.6, -1.0, z);
      const yb = deckY(uOf(z), w);
      return [s * (w - 0.07 * f + 0.012), yb + (ROOF - 0.03 - yb) * f, z];
    };
    m.quad(pt(-0.95, 0.35), pt(0.6, 0.35), pt(0.5, 0.78), pt(-0.85, 0.78), C.glass, [s, 0.2, 0]);
    // madlo na streche
    m.tube([[s * 0.32, ROOF + 0.05, -1.7], [s * 0.32, ROOF + 0.11, -1.6], [s * 0.32, ROOF + 0.11, 0.4], [s * 0.32, ROOF + 0.05, 0.5]], 0.018, 6, C.teak);
  }

  // --- kýl s bulbom ---
  m.map = keelMap(S);
  const foil = (y0: number, y1: number, c0: number, c1: number, le0: number, le1: number, th: number, mt: Mat) => {
    const rows: number[][][] = [];
    const NI = 14;
    for (const [y, c, le] of [[y0, c0, le0], [y1, c1, le1]] as [number, number, number][]) {
      const row: number[][] = [];
      for (let i = 0; i <= NI * 2; i++) {
        const t = i <= NI ? 1 - i / NI : (i - NI) / NI; // 1 → 0 → 1 (odtoková hrana, nábežná, odtoková)
        const s = i <= NI ? -1 : 1;
        const xx = t * t; // hustejšie pri nábežnej hrane
        const half = 5 * th * c * (0.2969 * Math.sqrt(xx) - 0.126 * xx - 0.3516 * xx * xx + 0.2843 * xx ** 3 - 0.1036 * xx ** 4);
        row.push([s * half, y, le + xx * c]);
      }
      rows.push(row);
    }
    m.grid(rows, mt, (p) => [p[0], 0, 0]);
  };
  foil(-0.3, -1.82, 1.05, 0.78, -0.95, -0.72, 0.12, C.keel);
  const bulb: number[][] = [], br: number[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    bulb.push([0, -1.93, -1.0 + t * 1.85]);
    br.push(0.21 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.65) + 0.001);
  }
  m.tube(bulb, br, 14, C.keel);

  // --- stožiar, rozpery, lanovie ---
  m.map = rigMap(S);
  const MZ = -1.0;
  m.tube([[0, cy(ROOF) + 0.03, MZ], [0, 8.0, MZ], [0, 12.65, MZ]], [0.072, 0.07, 0.045], 12, C.alu, true);
  m.tube([[-0.78, 6.3, MZ - 0.06], [0.78, 6.3, MZ - 0.06]], 0.022, 6, C.alu, true);
  m.box(0, 12.7, MZ - 0.02, 0.06, 0.06, 0.25, C.alu);
  const wire = (pts: number[][], r = 0.007) => m.tube(pts, r, 5, C.wire);
  const fs = (z: number) => sheer(uOf(z));
  wire([[0, fs(-4.05) + 0.03, -4.12], [0, 10.9, MZ - 0.05]]); // predné lanko
  wire([[0, fs(4.05) + 0.03, 4.05], [0, 12.62, MZ + 0.03]], 0.008); // zadné lanko
  for (const s of [-1, 1]) {
    const cp = [s * (halfB(uOf(-0.9)) - 0.06), fs(-0.9) + 0.02, -0.9];
    wire([cp, [s * 0.78, 6.3, MZ - 0.06], [s * 0.05, 10.9, MZ]]); // horné bočné
    wire([[cp[0] * 0.98, cp[1], -0.6], [s * 0.06, 6.25, MZ]]); // dolné bočné
    wire([[cp[0] * 0.98, cp[1], -1.4], [s * 0.06, 6.25, MZ]]);
  }
  // bowsprit pre spinaker
  if (S.bowsprit) m.tube([[0, fs(-3.9) + 0.06, -3.85], [0, 1.02, -5.15]], [0.045, 0.035], 8, C.carbon, true);

  // --- zábradlie: kôš na prove a korme, stĺpiky, lanká ---
  m.map = hullMap(S);
  const SH = 0.6;
  const edge = (z: number, s: number, inset = 0.07) => {
    const u = uOf(z), b = halfB(u);
    return [s * Math.max(0, b - inset), deckY(u, b) + 0.02, z];
  };
  const pulpitZ = -3.35;
  for (const s of [-1, 1]) {
    // stĺpiky
    const zs = [-2.3, -1.2, -0.1, 1.0, 2.1, 3.1];
    for (const z of zs) { const e = edge(z, s); wire([e, [e[0] * 0.98, e[1] + SH, z]], 0.014); }
    // lanká (dve výšky) od koša po kôš
    for (const hh of [0.3, SH]) {
      const pts = [pulpitZ, ...zs, 3.55].map((z) => { const e = edge(z, s); return [e[0] * (z === pulpitZ || z === 3.55 ? 1 : 0.98), e[1] + hh, z]; });
      wire(pts, 0.006);
    }
  }
  // kôš na prove
  {
    const pts: number[][] = [];
    for (let i = 0; i <= 10; i++) {
      const s = -1 + (2 * i) / 10;
      const z = pulpitZ - 0.75 * (1 - s * s) ** 0.6, e = edge(z, 1);
      pts.push([s * Math.max(0.12, Math.abs(edge(pulpitZ, 1)[0])) * Math.abs(s) ** 0.4 * Math.sign(s), e[1] + SH, z]);
    }
    m.tube(pts, 0.016, 6, C.steel);
    for (const s of [-1, 1]) { const e = edge(pulpitZ, s); wire([e, pts[s < 0 ? 0 : 10]], 0.016); }
    const tip = edge(-3.95, 1);
    wire([[0, tip[1], -3.95], pts[5]], 0.016);
  }
  // kôš na korme
  {
    const zr = 3.55, zt = 4.0;
    const pts: number[][] = [];
    for (let i = 0; i <= 10; i++) {
      const s = -1 + (2 * i) / 10;
      const z = zr + (zt - zr) * Math.min(1, (1 - Math.abs(s)) * 4);
      const e = edge(Math.min(z, 4.0), 1);
      pts.push([s * e[0], e[1] + SH, z]);
    }
    m.tube(pts, 0.016, 6, C.steel);
    for (const s of [-1, 1]) { const e = edge(zr, s); wire([e, [e[0], e[1] + SH, zr]], 0.016); const e2 = edge(3.95, s); wire([[e2[0] * 0.9, e2[1], 3.95], pts[s < 0 ? 1 : 9]], 0.016); }
  }
  return m.geometry();
}

export function buildRudderGeometry(S: YachtSpec = YACHT_SPEC) {
  // kormidlo zavesené na zrkadle + kormidlová páka (otáča sa okolo osi y v bode 0)
  const m = new SmoothBuilder();
  m.map = (p) => [p[0] * Math.min(S.sx, 1.2), p[1] > 0 ? p[1] * S.sy : p[1] * Math.min(S.ky, 1.6), p[2] * Math.min(S.sz, 1.3)];
  const NI = 12;
  const rows: number[][][] = [];
  for (const [y, c] of [[0.92, 0.42], [0.1, 0.5], [-1.25, 0.36]] as [number, number][]) {
    const row: number[][] = [];
    for (let i = 0; i <= NI * 2; i++) {
      const t = i <= NI ? 1 - i / NI : (i - NI) / NI, s = i <= NI ? -1 : 1, xx = t * t;
      const half = 5 * 0.12 * c * (0.2969 * Math.sqrt(xx) - 0.126 * xx - 0.3516 * xx * xx + 0.2843 * xx ** 3 - 0.1036 * xx ** 4);
      row.push([s * half, y, -0.05 + xx * c]);
    }
    rows.push(row);
  }
  m.grid(rows, { c: hx('#f4f4f1'), r: 0.3 }, (p) => [p[0], 0, 0]);
  m.fan(rows[2], { c: hx('#f4f4f1'), r: 0.3 }, [0, -1, 0]);
  m.fan(rows[0], { c: hx('#f4f4f1'), r: 0.3 }, [0, 1, 0]);
  m.tube([[0, 0.98, 0.1], [0, 1.02, -0.4], [0, 1.08, -1.3]], [0.03, 0.026, 0.02], 8, C0.teak, true);
  return m.geometry();
}

export function buildBoomGeometry(S: YachtSpec = YACHT_SPEC) {
  const m = new SmoothBuilder();
  m.map = (p) => [p[0], p[1], p[2] * S.sz];
  m.tube([[0, 0, -0.05], [0, 0, 3.4]], 0.06, 10, C0.alu, true);
  m.tube([[0, -0.32, -0.05], [0, -0.02, 0.85]], 0.022, 6, C0.alu, true); // vang
  m.tube([[0, 0.06, 0.0], [0, 0.07, 3.3]], 0.012, 4, C0.blue); // lazy-bag/ lano
  return m.geometry();
}

/** jednotkový valec (os z, dĺžka 1, polomer 1) – šoty */
export const buildHempRope = () => buildRopeGeometry(C0.hemp);
export function buildRopeGeometry(mat = C0.rope) {
  const m = new SmoothBuilder();
  m.tube([[0, 0, -0.5], [0, 0, 0.5]], 1, 5, mat);
  return m.geometry();
}

/** stožiar s krížom a lanovím pre model lode bez vlastného stožiara (J70): body v súradniciach lode */
export function buildRigGeometry(r: { foot: number[]; top: number[]; fore: number[]; back: number[]; halfB: number; deckY: number }) {
  const m = new SmoothBuilder();
  const { foot, top } = r, h = top[1] - foot[1];
  const at = (t: number) => [foot[0], foot[1] + h * t, foot[2] + (top[2] - foot[2]) * t];
  m.tube([foot, at(0.6), top], [0.075, 0.07, 0.045], 8, C0.alu, true);
  const sp = at(0.55), sw = r.halfB * 0.62;
  m.tube([[-sw, sp[1], sp[2] + 0.05], [sw, sp[1], sp[2] + 0.05]], 0.022, 5, C0.alu, true);
  const w = 0.008;
  const chain = (s: number) => [s * (r.halfB - 0.06), r.deckY, foot[2] + 0.25];
  for (const s of [-1, 1]) {
    m.tube([chain(s), [s * sw, sp[1], sp[2] + 0.05], at(0.97)], w, 4, C0.wire);
    m.tube([chain(s), at(0.55)], w, 4, C0.wire);
  }
  m.tube([r.fore, at(0.92)], w, 4, C0.wire);
  m.tube([r.back, top], w, 4, C0.wire);
  return m.geometry();
}
