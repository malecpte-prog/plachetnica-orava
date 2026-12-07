import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Výletná loď MP Orava podľa fotografií (typ postavený v rokoch 1977–1986, ~26 m, 160 cestujúcich):
 *  - trup: modré dno a pás nad čiarou ponoru, biele boky s nápisom „MP-ORAVA“ pri prove, prova so strmou zdvihnutou palubou,
 *  - salón na hlavnej palube takmer po celej dĺžke: steny zarovno s bokom, modrý pás s radom okien (vpredu veľké okná),
 *  - horná otvorená paluba: biele zábradlie so záchrannými kruhmi, rady lavíc, kormidlovňa v prednej tretine so stožiarom,
 *  - otvorená prova s kotvami a korma so schodmi hore a slovenskou vlajkou.
 * Lokálne súradnice: x = pravobok, y = hore, −z = prova, hladina y ≈ 0,05.
 */
export const SZ_BOW = -13, SZ_STERN = 13;
const LEN = SZ_STERN - SZ_BOW, HB = 2.6;
const zOf = (u: number) => SZ_BOW + u * LEN;
export const uOf = (z: number) => (z - SZ_BOW) / LEN;
/** polšírka trupu: ostrejšia prova, zaoblená užšia korma */
export const halfB = (u: number) =>
  u < 0.32 ? HB * Math.pow(Math.max(0, 1 - (1 - u / 0.32) ** 2), 0.62)
  : u > 0.86 ? HB * (1 - 0.32 * ((u - 0.86) / 0.14) ** 2)
  : HB;
/** výška paluby nad hladinou: nízka v strede, zdvihnutá k prove */
export const sheerS = (u: number) => 1.25 + 0.75 * Math.max(0, 1 - u / 0.45) ** 2.2 + 0.12 * Math.max(0, (u - 0.8) / 0.2) ** 2;
const keel = (u: number) => -0.9 + 0.8 * Math.max(0, 1 - u / 0.18) ** 2;
const Y_BAND = 0.62; // hranica modrého dna a bieleho boku

const C = {
  white: { c: hx('#f3f4f2'), r: 0.3, band: 1 } as Mat,
  navy: { c: hx('#1d4596'), r: 0.35, band: 1 } as Mat,
  blue: { c: hx('#2556b0'), r: 0.4 } as Mat,
  deck: { c: hx('#b9bfc3'), r: 0.85 } as Mat,
  deckU: { c: hx('#9fa7ad'), r: 0.85 } as Mat,
  glass: { c: hx('#1b2630'), r: 0.05 } as Mat,
  curtain: { c: hx('#8a5a32'), r: 0.35 } as Mat,
  wall: { c: hx('#f2f3f1'), r: 0.35 } as Mat,
  inner: { c: hx('#5d6266'), r: 0.8 } as Mat,
  wood: { c: hx('#6e4a2e'), r: 0.65 } as Mat,
  steel: { c: hx('#e8eaec'), r: 0.3 } as Mat,
  metal: { c: hx('#c9ccd0'), r: 0.25, m: 1 } as Mat,
  black: { c: hx('#1a1c1e'), r: 0.55 } as Mat,
  ringR: { c: hx('#d8302a'), r: 0.55 } as Mat,
  ringW: { c: hx('#f4f4f2'), r: 0.55 } as Mat,
  flagW: { c: hx('#f6f6f6'), r: 0.75 } as Mat,
  flagB: { c: hx('#0b4ea2'), r: 0.75 } as Mat,
  flagR: { c: hx('#ee1c25'), r: 0.75 } as Mat,
  lamp: { c: hx('#ffcf6a'), r: 0.3 } as Mat,
};

/** bod prierezu trupu: k = 0 kýl v strede … 1 okraj paluby; s = strana */
function hullPt(u: number, y: number, s: number): number[] {
  const b = halfB(u), kl = keel(u), sh = sheerS(u);
  // dno takmer ploché, oblé dno do zvislého boku
  let x: number;
  const yb = kl + 0.45;
  if (y <= kl + 1e-4) x = 0;
  else if (y < yb) { const t = (y - kl) / 0.45; x = b * (0.55 * Math.sqrt(t) + 0.4 * t); }
  else x = b * (0.95 + 0.05 * Math.min(1, (y - yb) / Math.max(0.2, sh - yb)));
  const yf = Math.max(0, Math.min(1, (y - kl) / Math.max(0.01, sh - kl)));
  return [s * x, y, zOf(u) + 1.7 * (1 - u) ** 4 * (1 - yf) ** 1.5];
}

/** riadky prierezu od kýlu po hranicu y1 (stĺpce: ľavobok → pravobok) */
function hullGrid(m: SmoothBuilder, st: number[], ya: (u: number) => number[], mt: Mat) {
  const P = st.map((u) => {
    const ys = ya(u), row: number[][] = [];
    for (let i = ys.length - 1; i >= 0; i--) row.push(hullPt(u, ys[i], -1));
    for (let i = 1; i < ys.length; i++) row.push(hullPt(u, ys[i], 1));
    return row;
  });
  m.grid(P, mt, (p) => [p[0], (p[1] + 0.3) * 0.4, p[2] < -11 ? -1 : p[2] > 12 ? 1 : 0]);
  return P;
}

/** jednoduché písmo 5×7 pre nápis na prove */
const FONT: Record<string, string[]> = {
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
};

export function buildShipHull() {
  const m = new SmoothBuilder();
  const st: number[] = [];
  for (let j = 0; j <= 44; j++) { const t = j / 44; st.push(t < 0.4 ? 0.4 * Math.pow(t / 0.4, 1.5) : t); }
  // trup: modré dno po Y_BAND, nad ním biely bok (oddelené, aby bola hranica ostrá)
  const lo = (u: number) => { const kl = keel(u), r: number[] = []; for (let i = 0; i <= 8; i++) r.push(kl + (Y_BAND - kl) * (i / 8) ** 1.4); return r; };
  const hi = (u: number) => { const sh = sheerS(u), r: number[] = []; for (let i = 0; i <= 4; i++) r.push(Y_BAND + (sh - Y_BAND) * (i / 4)); return r; };
  hullGrid(m, st, lo, C.navy);
  const PH = hullGrid(m, st, hi, C.white);
  // zrkadlo kormy
  const last = PH[PH.length - 1];
  m.fan(last, C.white, [0, 0, 1]);
  {
    const u = 1, row: number[][] = [];
    for (const y of lo(u).slice().reverse()) row.push(hullPt(u, y, -1));
    for (const y of lo(u).slice(1)) row.push(hullPt(u, y, 1));
    m.fan(row, C.navy, [0, 0, 1]);
  }
  // odrazový lem na okraji paluby a tenký modrý pás pod ním
  for (const s of [-1, 1]) {
    m.tube(st.map((u) => { const p = hullPt(u, sheerS(u), s); return [p[0] + s * 0.03, p[1] - 0.04, p[2]]; }), 0.07, 6, C.navy);
    m.tube(st.filter((u) => u > 0.05).map((u) => { const y = sheerS(u) - 0.32, p = hullPt(u, y, s); return [p[0] + s * 0.012, y, p[2]]; }), 0.035, 5, C.navy);
  }
  // nápis MP-ORAVA na oboch stranách provy
  {
    const txt = 'MP-ORAVA', px = 0.05, y0 = 1.32, zA = -7.6, zB = -10.0;
    for (const s of [-1, 1]) {
      txt.split('').forEach((ch, li) => {
        const g = FONT[ch];
        for (let r = 0; r < 7; r++) {
          const row = g[r];
          for (let c = 0; c < 5; ) {
            if (row[c] !== '1') { c++; continue; }
            let e = c;
            while (e < 5 && row[e] === '1') e++;
            const col0 = li * 6 + c, col1 = li * 6 + e;
            // pravobok: čítanie od kormy k prove, ľavobok od provy ku korme
            const za = s > 0 ? zA - col0 * px : zB + col0 * px, zb = s > 0 ? zA - col1 * px : zB + col1 * px;
            const y = y0 - r * px, zc = (za + zb) / 2, xb = halfB(uOf(zc)) + 0.015;
            m.box(s * xb, y - px / 2, zc, 0.01, px, Math.abs(zb - za), C.navy);
            c = e;
          }
        }
      });
    }
  }
  // kotvy po bokoch provy, odrazníky (pneumatiky)
  for (const s of [-1, 1]) {
    const z = -11.3, x = halfB(uOf(z)) + 0.05, y = sheerS(uOf(z)) - 0.45;
    m.box(s * x, y, z, 0.08, 0.5, 0.42, C.black);
    m.box(s * x, y - 0.32, z, 0.1, 0.12, 0.62, C.black);
    for (const fz of [-9.5, -3, 3, 9])
      m.tube([[s * (halfB(uOf(fz)) + 0.1), 0.75, fz - 0.25], [s * (halfB(uOf(fz)) + 0.1), 0.75, fz + 0.25]], 0.17, 10, C.black, true);
  }
  // hlavná paluba
  {
    const rows: number[][][] = [];
    for (const u of st) {
      const b = halfB(u) * 0.985, sh = sheerS(u), row: number[][] = [];
      for (let i = 0; i <= 6; i++) row.push([(-1 + i / 3) * b, sh, zOf(u)]);
      rows.push(row);
    }
    m.grid(rows, C.deck, () => [0, 1, 0]);
  }

  // ---- salón na hlavnej palube ----
  const ZF = -8.4, ZA = 10.5, YF = 1.22, YS = 2.02, YW = 2.95, YR = 3.3;
  const sw = (z: number) => halfB(uOf(z)) - 0.07;
  const yFloor = (z: number) => Math.min(YF, sheerS(uOf(z)) - 0.02);
  const side = (s: number, z0: number, z1: number, ya: number, yb: number, mt: Mat) =>
    m.quad([s * sw(z0), ya, z0], [s * sw(z1), ya, z1], [s * sw(z1), yb, z1], [s * sw(z0), yb, z0], mt, [s, 0, 0]);
  // bočné steny: biely parapet, modrý pás s oknami, biely pás pod strechou
  for (const s of [-1, 1]) {
    for (let z = ZF; z < ZA - 1e-3; z += 0.5) {
      const z1 = Math.min(ZA, z + 0.5);
      side(s, z, z1, yFloor(z), YS, C.wall);
      side(s, z, z1, YW, YR - 0.12, C.wall);
      side(s, z, z1, YR - 0.12, YR, C.navy);
    }
    // okná: vpredu dve veľké (vyšší rám), ďalej rad 13 okien
    const wins: [number, number, number][] = [[ZF + 0.25, ZF + 1.15, 1.72], [ZF + 1.4, ZF + 2.3, 1.72]];
    for (let i = 0; i < 13; i++) { const a = -5.9 + i * 1.22; wins.push([a, a + 0.95, YS]); }
    let zc = ZF;
    wins.forEach(([a, b, ys], i) => {
      if (a > zc) side(s, zc, a, YS, YW, C.blue);
      side(s, a, b, ys, YW, (i * 7 + (s > 0 ? 3 : 0)) % 5 === 1 ? C.curtain : C.glass);
      if (ys < YS) side(s, a, b, yFloor(a), ys, C.wall);
      // rám okna
      side(s, a, b, YW - 0.05, YW, C.blue);
      zc = b;
    });
    side(s, zc, ZA, YS, YW, C.blue);
  }
  // predná stena salónu: oblúk s veľkými oknami
  {
    const N = 8, arc: number[][] = [];
    for (let i = 0; i <= N; i++) { const t = -1 + (2 * i) / N, x = t * sw(ZF); arc.push([x, ZF - 0.45 * (1 - t * t)]); }
    for (let i = 0; i < N; i++) {
      const [x0, z0] = arc[i], [x1, z1] = arc[i + 1], out = [(x0 + x1) / 2 * 0.3, 0, -1];
      const q = (ya: number, yb: number, mt: Mat) => m.quad([x0, ya, z0], [x1, ya, z1], [x1, yb, z1], [x0, yb, z0], mt, out);
      q(YF, 1.72, C.wall);
      q(1.72, YW, i === 0 || i === N - 1 ? C.blue : C.glass);
      q(YW, YR - 0.12, C.wall);
      q(YR - 0.12, YR, C.navy);
      if (i > 0) m.box(x0, (1.72 + YW) / 2, z0, 0.07, YW - 1.72, 0.07, C.blue);
    }
  }
  // zadná stena s dverami
  {
    const w = sw(ZA);
    m.quad([-w, YF, ZA], [w, YF, ZA], [w, YR, ZA], [-w, YR, ZA], C.wall, [0, 0, 1]);
    m.box(0, (YF + YW) / 2, ZA + 0.02, 1.1, YW - YF, 0.03, C.glass);
    for (const s of [-1, 1]) m.box(s * 1.5, (YS + YW) / 2, ZA + 0.02, 0.9, YW - YS, 0.03, C.glass);
  }
  // strecha salónu = horná paluba (mierne presahuje)
  const yu = YR;
  {
    const rows: number[][][] = [];
    const zs: number[] = [];
    for (let z = ZF; z <= ZA + 1e-3; z += 0.5) zs.push(z);
    for (const z of zs) {
      const w = sw(z) + 0.1, row: number[][] = [];
      const zf = z === ZF ? 0.45 : 0;
      for (let i = 0; i <= 8; i++) { const t = -1 + i / 4; row.push([t * w, yu + 0.02, z - zf * (1 - t * t) - (z === ZF ? 0.1 : 0)]); }
      rows.push(row);
    }
    m.grid(rows, C.deckU, () => [0, 1, 0]);
  }
  // zábradlie hornej paluby so záchrannými kruhmi
  const perim: number[][] = [];
  {
    for (let i = 0; i <= 8; i++) { const t = -1 + i / 4, w = sw(ZF) + 0.05; perim.push([t * w, ZF - 0.42 * (1 - t * t) - 0.05]); }
    for (let z = ZF + 0.5; z <= ZA; z += 0.5) perim.push([sw(z) + 0.05, z]);
    perim.push([sw(ZA) + 0.05, ZA + 0.05], [-(sw(ZA) + 0.05), ZA + 0.05]);
    for (let z = ZA; z >= ZF + 0.5; z -= 0.5) perim.push([-(sw(z) + 0.05), z]);
    perim.push(perim[0]);
    // otvor pre schody na korme vpravo
    const rail = (yy: number, r: number) => {
      let seg: number[][] = [];
      for (const [x, z] of perim) {
        const gap = z > ZA - 0.01 && x > 0.9 && x < 2.3;
        if (gap) { if (seg.length > 1) m.tube(seg, r, 5, C.steel); seg = []; continue; }
        seg.push([x, yy, z]);
      }
      if (seg.length > 1) m.tube(seg, r, 5, C.steel);
    };
    rail(yu + 1.05, 0.03);
    rail(yu + 0.7, 0.018);
    rail(yu + 0.35, 0.018);
    let acc = 0;
    for (let i = 1; i < perim.length; i++) {
      acc += Math.hypot(perim[i][0] - perim[i - 1][0], perim[i][1] - perim[i - 1][1]);
      if (acc < 1.25) continue;
      acc = 0;
      const [x, z] = perim[i];
      m.tube([[x, yu, z], [x, yu + 1.05, z]], 0.022, 4, C.steel);
    }
    // záchranné kruhy (červeno-biele) zvonka na zábradlí
    for (const s of [-1, 1])
      for (let z = -7; z <= 9.5; z += 2.75) {
        const x = s * (sw(z) + 0.1), y = yu + 0.62;
        for (let q = 0; q < 4; q++) {
          const arc: number[][] = [];
          for (let k = 0; k <= 5; k++) { const a = ((q + k / 5) / 4) * Math.PI * 2; arc.push([x, y + Math.sin(a) * 0.27, z + Math.cos(a) * 0.27]); }
          m.tube(arc, 0.065, 6, q % 2 ? C.ringW : C.ringR);
        }
      }
  }
  // lavice na hornej palube (rady naprieč, ulička v strede)
  for (let z = -2.6; z <= 9.8; z += 0.95)
    for (const s of [-1, 1]) {
      const w = sw(z) - 0.75, xc = s * (0.45 + w / 2);
      m.box(xc, yu + 0.44, z, w, 0.06, 0.42, C.wood);
      m.box(xc, yu + 0.72, z + 0.24, w, 0.36, 0.05, C.wood);
      for (const e of [-1, 1]) m.box(xc + e * (w / 2 - 0.1), yu + 0.22, z, 0.05, 0.42, 0.4, C.metal);
    }
  // lavice pred kormidlovňou
  for (const z of [-7.6]) for (const s of [-1, 1]) m.box(s * 1.05, yu + 0.44, z, 1.3, 0.06, 0.42, C.wood);

  // ---- kormidlovňa: okná sú otvorené (rámy), aby sa z vnútra dalo pozerať von ----
  {
    const z0 = -6.4, z1 = -3.8, w = 1.35, yb = yu + 0.95, yt = yu + 1.95, yroof = yu + 2.08;
    const wall = (a: number[], b: number[], ya: number, yb2: number, mt: Mat, out: number[]) =>
      m.quad([a[0], ya, a[1]], [b[0], ya, b[1]], [b[0], yb2, b[1]], [a[0], yb2, a[1]], mt, out);
    const corners = [[-w, z0], [w, z0], [w, z1], [-w, z1]], outs = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      wall(a, b, yu, yb, C.wall, outs[i]);
      wall(a, b, yt, yroof - 0.1, C.wall, outs[i]);
      wall(a, b, yroof - 0.1, yroof, C.navy, outs[i]);
      // stĺpiky medzi oknami
      const n = 3;
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        m.box(x, (yb + yt) / 2, z, 0.07, yt - yb, 0.07, C.wall);
      }
    }
    // vnútorná strana stien tmavšia (pri pohľade z kormidla), podlaha
    m.box(0, yu + 0.05, (z0 + z1) / 2, w * 2 - 0.05, 0.04, z1 - z0 - 0.05, C.inner);
    // strecha s presahom vpredu
    m.box(0, yroof + 0.04, (z0 + z1) / 2 - 0.1, w * 2 + 0.25, 0.08, z1 - z0 + 0.45, C.wall);
    // pult, kormidlo, sedadlo
    m.box(0, yu + 0.5, z0 + 0.35, w * 2 - 0.2, 0.9, 0.5, C.inner);
    m.box(0, yu + 0.97, z0 + 0.45, w * 2 - 0.3, 0.06, 0.6, C.black);
    {
      const ring: number[][] = [], cz = z0 + 0.95, cy = yu + 1.05;
      for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI * 2; ring.push([0.35 + Math.cos(a) * 0.28, cy + Math.sin(a) * 0.28 * 0.8, cz + Math.sin(a) * 0.28 * 0.6]); }
      m.tube(ring, 0.025, 5, C.wood);
      m.tube([[0.35, cy, cz], [0.35, yu + 0.7, z0 + 0.62]], 0.04, 5, C.black);
    }
    m.box(0.35, yu + 0.5, z1 - 0.7, 0.5, 0.08, 0.5, C.black);
    m.box(0.35, yu + 0.85, z1 - 0.45, 0.5, 0.6, 0.06, C.black);
    // stožiar so svetlami, radarom a reflektorom
    const mz = (z0 + z1) / 2 + 0.6;
    m.tube([[0, yroof, mz], [0, yroof + 2.6, mz]], 0.06, 8, C.steel, true);
    m.box(0, yroof + 1.7, mz, 1.3, 0.06, 0.06, C.steel);
    for (const s of [-1, 1]) m.box(s * 0.6, yroof + 1.8, mz, 0.12, 0.14, 0.12, C.lamp);
    m.box(0, yroof + 2.65, mz, 0.14, 0.16, 0.14, C.lamp);
    m.box(0, yroof + 0.35, mz - 0.3, 1.1, 0.1, 0.22, C.black); // radar
    m.tube([[0, yroof + 0.08, z0 + 0.25], [0, yroof + 0.35, z0 + 0.25]], 0.04, 6, C.metal);
    m.tube([[0, yroof + 0.45, z0 + 0.1], [0, yroof + 0.45, z0 + 0.4]], 0.14, 10, C.metal, true); // reflektor
    // zábradlie na streche kormidlovne
    m.tube([[-w, yroof + 0.5, z0], [w, yroof + 0.5, z0], [w, yroof + 0.5, z1], [-w, yroof + 0.5, z1], [-w, yroof + 0.5, z0]], 0.02, 4, C.steel);
  }

  // ---- otvorená prova a korma: zábradlie, úväzníky, navijak ----
  for (const s of [-1, 1]) {
    const fore: number[][] = [], aft: number[][] = [];
    for (const u of st) {
      const z = zOf(u);
      if (z < ZF - 0.4) fore.push([s * (halfB(u) - 0.05), sheerS(u) + 0.95, z]);
      if (z > ZA + 0.1) aft.push([s * (halfB(u) - 0.05), sheerS(u) + 0.95, z]);
    }
    for (const r of [fore, aft]) {
      if (r.length < 2) continue;
      m.tube(r, 0.03, 5, C.steel);
      m.tube(r.map((p) => [p[0], p[1] - 0.45, p[2]]), 0.018, 4, C.steel);
      for (let i = 0; i < r.length; i += 3) m.tube([[r[i][0], r[i][1] - 0.95, r[i][2]], r[i]], 0.022, 4, C.steel);
    }
  }
  {
    const r: number[][] = [];
    for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI, x = Math.cos(a) * (halfB(1) - 0.05); r.push([x, sheerS(1) + 0.95, SZ_STERN - 0.05 + Math.sin(a) * 0.05]); }
    m.tube(r, 0.03, 5, C.steel);
  }
  for (const [x, z] of [[-0.9, -11.7], [0.9, -11.7], [-1.9, 12.2], [1.9, 12.2], [-2.35, 0.5], [2.35, 0.5]] as const) {
    const y = sheerS(uOf(z));
    m.tube([[x, y, z], [x, y + 0.32, z]], 0.09, 8, C.black, true);
  }
  m.box(0, sheerS(uOf(-10.6)) + 0.25, -10.6, 0.9, 0.5, 0.7, C.black);
  m.tube([[0, sheerS(0.02), -12.6], [0, sheerS(0.02) + 1.6, -12.6]], 0.03, 5, C.steel, true); // stožiarik na prove
  // schody z kormy na hornú palubu (pravobok)
  for (let i = 0; i < 7; i++) m.box(1.6, YF + 0.28 + i * 0.29, ZA + 1.85 - i * 0.27, 1.0, 0.06, 0.3, C.metal);
  for (const s of [-1, 1]) m.tube([[1.6 + s * 0.52, YF + 1.2, ZA + 2.0], [1.6 + s * 0.52, yu + 1.05, ZA + 0.15]], 0.025, 5, C.steel);

  // ---- slovenská vlajka na korme (biela, modrá, červená + štátny znak) ----
  {
    const fz = SZ_STERN - 0.25, fy = sheerS(1) + 0.1, top = fy + 2.6, L = 1.2, H = 0.8, hS = H / 3;
    m.tube([[0, fy, fz], [0, top + 0.05, fz]], 0.03, 5, C.metal, true);
    const q = (y: number, mt: Mat) => m.quad([0, y, fz + 0.04], [0, y, fz + 0.04 + L], [0, y - hS, fz + 0.04 + L], [0, y - hS, fz + 0.04], mt, [1, 0, 0]);
    q(top, C.flagW); q(top - hS, C.flagB); q(top - 2 * hS, C.flagR);
    // štátny znak: červený štít s bielym lemom, biely dvojkríž, modré trojvršie
    const cz = fz + 0.04 + L * 0.36, cy = top - H * 0.5, sw2 = 0.15, sh2 = 0.42;
    for (const s of [-1, 1]) {
      const x = s * 0.006, shield = (w: number, h: number, dx: number, mt: Mat) => {
        const ring: number[][] = [];
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, a = t * Math.PI; // spodný oblúk štítu
          ring.push([x + dx, cy - h * 0.2 - Math.sin(a) * h * 0.3, cz - w + 2 * w * t]);
        }
        ring.push([x + dx, cy + h * 0.5, cz + w], [x + dx, cy + h * 0.5, cz - w]);
        m.fan(ring, mt, [s, 0, 0]);
      };
      shield(sw2 + 0.015, sh2 + 0.03, 0, C.flagW);
      shield(sw2, sh2, s * 0.003, C.flagR);
      const xx = x + s * 0.006, box = (y: number, z: number, h: number, w: number, mt: Mat) =>
        m.quad([xx, y - h / 2, z - w / 2], [xx, y - h / 2, z + w / 2], [xx, y + h / 2, z + w / 2], [xx, y + h / 2, z - w / 2], mt, [s, 0, 0]);
      box(cy + 0.02, cz, 0.3, 0.035, C.flagW);
      box(cy + 0.1, cz, 0.03, 0.13, C.flagW);
      box(cy + 0.01, cz, 0.03, 0.19, C.flagW);
      // trojvršie
      for (const [dz, r, dy] of [[0, 0.07, -0.13], [-0.085, 0.055, -0.155], [0.085, 0.055, -0.155]] as const) {
        const ring: number[][] = [];
        for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI; ring.push([xx + s * 0.002, cy + dy + Math.sin(a) * r, cz + dz + Math.cos(a) * r]); }
        ring.push([xx + s * 0.002, cy - 0.2, cz + dz - r], [xx + s * 0.002, cy - 0.2, cz + dz + r]);
        m.fan(ring, C.flagB, [s, 0, 0]);
      }
    }
  }
  return m.geometry();
}
