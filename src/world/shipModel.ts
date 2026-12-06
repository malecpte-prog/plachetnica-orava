import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Výletná loď MP Orava (~26 m, 160 cestujúcich): oceľový trup, presklený salón na hlavnej palube,
 * otvorená horná paluba s lavicami a strieškou na zadnej časti, kormidlovňa vpredu hore.
 * Lokálne súradnice: x = pravobok, y = hore, −z = prova, hladina y ≈ 0,05.
 */
export const SZ_BOW = -13, SZ_STERN = 13;
const LEN = SZ_STERN - SZ_BOW;
const zOf = (u: number) => SZ_BOW + u * LEN;
const uOf = (z: number) => (z - SZ_BOW) / LEN;
const halfB = (u: number) => (u < 0.3 ? 3.0 * Math.pow(Math.max(0, 1 - (1 - u / 0.3) ** 2), 0.55) : 3.0 - 0.18 * ((u - 0.3) / 0.7) ** 4);
export const sheerS = (u: number) => 1.45 + 0.65 * (1 - u) ** 3;
const keel = (u: number) => -0.95 + 1.7 * Math.max(0, 1 - u / 0.2) ** 2;

const C = {
  white: { c: hx('#f4f5f3'), r: 0.25, band: 1 } as Mat,
  navy: { c: hx('#1d4f91'), r: 0.3 } as Mat,
  red: { c: hx('#7a2a22'), r: 0.6, band: 1 } as Mat,
  deck: { c: hx('#c9cdd0'), r: 0.8 } as Mat,
  wood: { c: hx('#9a7048'), r: 0.6 } as Mat,
  glass: { c: hx('#22313d'), r: 0.06 } as Mat,
  wall: { c: hx('#f2f3f1'), r: 0.35 } as Mat,
  blue: { c: hx('#2b5ea8'), r: 0.5 } as Mat,
  seat: { c: hx('#2f63b0'), r: 0.55 } as Mat,
  steel: { c: hx('#d3d6d9'), r: 0.2, m: 1 } as Mat,
  black: { c: hx('#1c1e21'), r: 0.5 } as Mat,
  orange: { c: hx('#ff6a1a'), r: 0.5 } as Mat,
  canopy: { c: hx('#eef1f3'), r: 0.5 } as Mat,
  flagR: { c: hx('#d22630'), r: 0.7 } as Mat,
};

function hullPt(u: number, k: number, s: number): number[] {
  const b = halfB(u), sh = sheerS(u), kl = keel(u);
  let x: number, y: number;
  if (k <= 0.5) {
    const t = k / 0.5;
    x = 0.9 * b * t;
    y = kl + 0.25 * t * t;
  } else {
    const t = (k - 0.5) / 0.5;
    x = 0.9 * b + 0.1 * b * Math.sin((t * Math.PI) / 2);
    y = kl + 0.25 + (sh - kl - 0.25) * t;
  }
  const yf = Math.max(0, Math.min(1, (y - kl) / Math.max(0.01, sh - kl)));
  return [s * x, y, zOf(u) + 1.4 * (1 - u) ** 4 * (1 - yf)];
}

export function buildShipHull() {
  const m = new SmoothBuilder();
  const st: number[] = [];
  for (let j = 0; j <= 40; j++) { const t = j / 40; st.push(t < 0.4 ? 0.4 * Math.pow(t / 0.4, 1.4) : t); }
  const NK = 12;
  const P = st.map((u) => {
    const row: number[][] = [];
    for (let i = NK; i >= 0; i--) row.push(hullPt(u, i / NK, -1));
    for (let i = 1; i <= NK; i++) row.push(hullPt(u, i / NK, 1));
    return row;
  });
  const N = P[0].length;
  // farby po stĺpcoch: dno červené, boky biele, modrý pás pod palubou
  m.grid(P, (i) => (i <= 1 || i >= N - 2 ? C.navy : i <= 5 || i >= N - 6 ? C.white : C.red), (p) => [p[0], (p[1] + 0.3) * 0.5, p[2] < -11 ? -1 : 0]);
  m.fan(P[P.length - 1], C.white, [0, 0, 1]);
  // hlavná paluba
  {
    const rows: number[][][] = [];
    for (const u of st) {
      const b = halfB(u) * 0.99, row: number[][] = [];
      for (let i = 0; i <= 6; i++) row.push([(-1 + i / 3) * b, sheerS(u), zOf(u)]);
      rows.push(row);
    }
    m.grid(rows, C.deck, () => [0, 1, 0]);
  }
  // lem a zábradlie hlavnej paluby (provová časť a korma)
  for (const s of [-1, 1]) {
    m.tube(st.map((u) => { const p = hullPt(u, 1, s); return [p[0], p[1] + 0.05, p[2]]; }), 0.06, 6, C.navy);
    const rail: number[][] = [];
    for (const u of st.filter((u) => u < uOf(-8) || u > uOf(10.8))) {
      const p = hullPt(u, 1, s);
      rail.push([p[0] * 0.97, p[1] + 0.95, p[2]]);
    }
    const fore = rail.filter((p) => p[2] < -7), aft = rail.filter((p) => p[2] > 10);
    for (const r of [fore, aft]) {
      if (r.length < 2) continue;
      m.tube(r, 0.03, 5, C.steel);
      for (let i = 0; i < r.length; i += 3) m.tube([[r[i][0], r[i][1] - 0.95, r[i][2]], r[i]], 0.022, 4, C.steel);
    }
  }
  // salón na hlavnej palube: presklený, modrý pás pod hornou palubou
  const z0 = -8, z1 = 10.6, zc = (z0 + z1) / 2, Ls = z1 - z0, y0 = 1.45, hw = 2.55;
  m.box(0, y0 + 0.45, zc, hw * 2, 0.9, Ls, C.wall);
  m.box(0, y0 + 1.4, zc, hw * 2 - 0.08, 1.0, Ls - 0.08, C.glass);
  for (let z = z0 + 0.6; z < z1; z += 1.45)
    for (const s of [-1, 1]) m.box(s * (hw - 0.02), y0 + 1.4, z, 0.08, 1.0, 0.14, C.wall);
  for (const x of [-2, -1, 0, 1, 2]) for (const z of [z0 + 0.02, z1 - 0.02]) m.box(x * 1.0, y0 + 1.4, z, 0.12, 1.0, 0.08, C.wall);
  m.box(0, y0 + 2.07, zc, hw * 2 + 0.05, 0.35, Ls + 0.05, C.navy);
  m.box(0, y0 + 0.9, z1 + 0.01, 1.0, 1.8, 0.04, C.glass); // dvere na korme
  // záchranné kruhy
  for (const [x, z] of [[hw + 0.03, -4], [-hw - 0.03, -4], [hw + 0.03, 7], [-hw - 0.03, 7]] as const) {
    const ring: number[][] = [];
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2; ring.push([x, y0 + 0.5 + Math.sin(a) * 0.3, z + Math.cos(a) * 0.3]); }
    m.tube(ring, 0.07, 6, C.orange);
  }
  // horná paluba
  const yu = y0 + 2.3;
  m.box(0, yu, zc, hw * 2 + 0.25, 0.12, Ls + 0.3, C.deck);
  // zábradlie hornej paluby
  {
    const xr = hw + 0.08, posts: number[][] = [];
    for (let z = z0 - 0.1; z <= z1 + 0.11; z += 1.55) posts.push([xr, z], [-xr, z]);
    for (let x = -xr; x <= xr + 0.01; x += xr / 2) posts.push([x, z1 + 0.1]);
    for (const [x, z] of posts) m.tube([[x, yu + 0.05, z], [x, yu + 1.05, z]], 0.025, 4, C.steel);
    const loop = [[xr, z0 - 0.1], [xr, z1 + 0.1], [-xr, z1 + 0.1], [-xr, z0 - 0.1]];
    for (const yy of [yu + 1.05, yu + 0.55]) m.tube(loop.map(([x, z]) => [x, yy, z]), 0.03, 5, C.steel);
    m.tube([[-xr, yu + 1.05, z0 - 0.1], [-1.5, yu + 1.05, z0 - 0.1]], 0.03, 5, C.steel);
    m.tube([[xr, yu + 1.05, z0 - 0.1], [1.5, yu + 1.05, z0 - 0.1]], 0.03, 5, C.steel);
  }
  // lavice na hornej palube (uličkou v strede)
  for (let z = -3.4; z <= 9.6; z += 1.3)
    for (const s of [-1, 1]) {
      m.box(s * 1.45, yu + 0.3, z, 1.9, 0.08, 0.45, C.seat);
      m.box(s * 1.45, yu + 0.16, z, 1.8, 0.28, 0.06, C.steel);
      m.box(s * 1.45, yu + 0.6, z + 0.24, 1.9, 0.45, 0.06, C.seat);
    }
  // kormidlovňa vpredu na hornej palube
  {
    const wz = -6.5, ww = 2.9, wl = 2.7;
    m.box(0, yu + 0.55, wz, ww, 1.0, wl, C.wall);
    m.box(0, yu + 1.4, wz, ww + 0.02, 0.7, wl + 0.02, C.glass);
    for (const s of [-1, 1]) m.box(s * (ww / 2 + 0.01), yu + 1.4, wz, 0.06, 0.7, 0.1, C.wall);
    m.box(0, yu + 1.85, wz, ww + 0.3, 0.14, wl + 0.4, C.navy);
    m.tube([[0, yu + 1.9, wz + 0.6], [0, yu + 3.3, wz + 0.6]], 0.045, 6, C.wall, true); // stožiar so svetlom
    m.box(0, yu + 3.0, wz + 0.6, 0.6, 0.05, 0.05, C.wall);
    m.box(0, yu + 3.35, wz + 0.6, 0.12, 0.12, 0.12, C.steel);
  }
  // strieška nad zadnou časťou hornej paluby
  {
    const cz0 = 1.2, cz1 = z1 - 0.1, yr = yu + 2.25;
    for (const z of [cz0, (cz0 + cz1) / 2, cz1]) for (const s of [-1, 1]) m.tube([[s * (hw - 0.05), yu + 0.05, z], [s * (hw - 0.05), yr, z]], 0.05, 6, C.steel);
    m.box(0, yr + 0.05, (cz0 + cz1) / 2, hw * 2 + 0.3, 0.1, cz1 - cz0 + 0.5, C.canopy);
    m.box(0, yr - 0.08, (cz0 + cz1) / 2, hw * 2 + 0.32, 0.18, cz1 - cz0 + 0.52, C.navy);
  }
  // schody z kormy na hornú palubu
  for (let i = 0; i < 7; i++) m.box(hw - 0.6, y0 + 0.15 + i * 0.32, z1 + 0.55 + (6 - i) * 0.27, 0.9, 0.06, 0.28, C.steel);
  // vlajka na korme (biela, modrá, červená)
  {
    const fz = SZ_STERN - 0.35, fy = sheerS(1) + 0.1;
    m.tube([[0, fy, fz], [0, fy + 2.4, fz]], 0.03, 5, C.steel, true);
    const q = (y: number, mt: Mat) => m.quad([0, y, fz + 0.05], [0, y, fz + 1.25], [0, y - 0.25, fz + 1.25], [0, y - 0.25, fz + 0.05], mt, [1, 0, 0]);
    q(fy + 2.35, C.wall); q(fy + 2.1, C.blue); q(fy + 1.85, C.flagR);
  }
  // úväzníky na prove a korme, odrazníky po bokoch
  for (const [x, z] of [[-1.2, -11.5], [1.2, -11.5], [-2.3, 11.8], [2.3, 11.8], [-2.6, 0], [2.6, 0]] as const) {
    const y = sheerS(uOf(z));
    m.tube([[x, y, z], [x, y + 0.35, z]], 0.1, 8, C.black, true);
  }
  for (let z = -9; z <= 11; z += 2.5)
    for (const s of [-1, 1]) {
      const b = halfB(uOf(z));
      m.tube([[s * (b + 0.12), 0.45, z], [s * (b + 0.12), 1.05, z]], 0.13, 8, C.navy, true);
    }
  // kotevný navijak na prove
  m.box(0, sheerS(uOf(-10.5)) + 0.25, -10.5, 0.8, 0.5, 0.7, C.black);
  return m.geometry();
}
