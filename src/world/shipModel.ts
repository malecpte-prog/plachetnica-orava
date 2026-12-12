import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { hx } from '../core/math';

/*
 * Výletná loď MP Orava (BIFA III, projekt 1111.45, VEB Yachtwerft Berlin 1987, pôvodne „Banska Bystrica“):
 * 32,10 m × 5,39 m (trup 4,88 m + ochranný pás), ponor 0,90 m, 85 t, 164 miest (108 v salóne „pod palubou“ + 56 hore).
 * Podľa fotiek (loď na výťahu, z boku a spredu):
 *  - nízky trup: tmavomodré dno, krémovo-biele boky, plná zaoblená prova s výrazne zdvihnutou palubou, nápis „MP-ORAVA“,
 *  - salón je čiastočne zapustený v trupe (podlaha pod palubou) → nízka nadstavba v JEDNEJ výške po celej dĺžke:
 *    vpredu 4 okná + zalomené čelné presklenie, bočné dvere (tu loď priráža k mólu), za nimi 7 okien, všetko v modrom páse,
 *  - otvorená horná paluba (strecha salónu) so zábradlím, lavicami a záchrannými kruhmi, vzadu skrinka,
 *  - kormidlovňa na streche v prednej časti salónu, nízka otvorená paluba na prove a stupňovitá korma so schodmi hore.
 * Lokálne súradnice: x = pravobok, y = hore, −z = prova, hladina y ≈ 0,05.
 */
export const SHIP_L = 32.1;
export const SZ_BOW = -SHIP_L / 2, SZ_STERN = SHIP_L / 2;
const LEN = SZ_STERN - SZ_BOW, HB = 2.44;
const zOf = (u: number) => SZ_BOW + u * LEN;
export const uOf = (z: number) => (z - SZ_BOW) / LEN;
/** polšírka trupu: plná zaoblená prova, korma mierne zúžená */
export const halfB = (u: number) =>
  u < 0.2 ? HB * Math.pow(Math.max(0, 1 - (1 - u / 0.2) ** 2), 0.55)
  : u > 0.9 ? HB * (1 - 0.16 * ((u - 0.9) / 0.1) ** 2)
  : HB;
/** výška paluby nad hladinou: nízka v strede, výrazne zdvihnutá k prove */
export const sheerS = (u: number) => 0.85 + 1.15 * Math.max(0, 1 - u / 0.32) ** 2.2 + 0.1 * Math.max(0, (u - 0.88) / 0.12) ** 2;
const keel = (u: number) => -0.85 + 0.75 * Math.max(0, 1 - u / 0.15) ** 2;
const Y_BAND = 0.42; // hranica tmavomodrého dna a krémového boku

/** rozloženie nadstavby (aj pre posádku, kameru a priraziť dverami k mólu) */
const ZF = SZ_BOW + 4.6, ZA = SZ_BOW + 27.8;           // predná a zadná stena salónu
const YS = 1.2, YW = 2.3, YR = 2.62;                    // spodok a vrch okien, strecha (= horná paluba)
const DZ = SZ_BOW + 14.1;                               // stred bočných dverí
const WH0 = SZ_BOW + 8.2, WH1 = SZ_BOW + 11.2, WHW = 1.2; // kormidlovňa
export const SHIP = {
  /** výška hornej paluby */
  YU: YR,
  /** stred bočných dverí (z) – týmto miestom loď priráža ku krátkemu mólu */
  doorZ: DZ,
  /** kormidlovňa: predná a zadná stena, polšírka */
  wh: [WH0, WH1, WHW],
  /** rady lavíc na hornej palube (z od–do, krok) */
  bench: [WH1 + 1.3, ZA - 2.6, 0.95],
  /** kde stoja ľudia s fotoaparátom (pred kormidlovňou) */
  standZ: ZF + 1.2,
  zf: ZF, za: ZA,
};

const C = {
  cream: { c: hx('#f1efe6'), r: 0.3 } as Mat,
  navy: { c: hx('#1a3f8f'), r: 0.35 } as Mat,
  blue: { c: hx('#1d4ea6'), r: 0.35 } as Mat,
  deck: { c: hx('#b4b9bc'), r: 0.85 } as Mat,
  deckU: { c: hx('#a3a9ad'), r: 0.85 } as Mat,
  glass: { c: hx('#1d2a33'), r: 0.05 } as Mat,
  curtain: { c: hx('#b08a68'), r: 0.4 } as Mat,
  wall: { c: hx('#f2f2ee'), r: 0.35 } as Mat,
  inner: { c: hx('#5d6266'), r: 0.8 } as Mat,
  wood: { c: hx('#6e4a2e'), r: 0.65 } as Mat,
  seat: { c: hx('#3a4a5a'), r: 0.6 } as Mat,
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

/** bod prierezu trupu na výške y; s = strana */
function hullPt(u: number, y: number, s: number): number[] {
  const b = halfB(u), kl = keel(u), sh = sheerS(u);
  // ploché dno, oblé dno do zvislého boku, prova mierne rozšírená hore
  let x: number;
  const yb = kl + 0.4;
  if (y <= kl + 1e-4) x = 0;
  else if (y < yb) { const t = (y - kl) / 0.4; x = b * (0.6 * Math.sqrt(t) + 0.36 * t); }
  else x = b * (0.96 + 0.04 * Math.min(1, (y - yb) / Math.max(0.2, sh - yb)));
  const yf = Math.max(0, Math.min(1, (y - kl) / Math.max(0.01, sh - kl)));
  return [s * x, y, zOf(u) + 1.6 * (1 - u) ** 6 * (1 - yf) ** 1.4];
}

/** riadky prierezu od kýlu po hranicu y1 (stĺpce: ľavobok → pravobok) */
function hullGrid(m: SmoothBuilder, st: number[], ya: (u: number) => number[], mt: Mat) {
  const P = st.map((u) => {
    const ys = ya(u), row: number[][] = [];
    for (let i = ys.length - 1; i >= 0; i--) row.push(hullPt(u, ys[i], -1));
    for (let i = 1; i < ys.length; i++) row.push(hullPt(u, ys[i], 1));
    return row;
  });
  m.grid(P, mt, (p) => [p[0], (p[1] + 0.3) * 0.4, p[2] < SZ_BOW + 2 ? -1 : p[2] > SZ_STERN - 1 ? 1 : 0]);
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
  for (let j = 0; j <= 52; j++) { const t = j / 52; st.push(t < 0.3 ? 0.3 * Math.pow(t / 0.3, 1.5) : t); }
  // trup: tmavomodré dno po Y_BAND, nad ním krémový bok (oddelené, aby bola hranica ostrá)
  const lo = (u: number) => { const kl = keel(u), r: number[] = []; for (let i = 0; i <= 8; i++) r.push(kl + (Y_BAND - kl) * (i / 8) ** 1.4); return r; };
  const hi = (u: number) => { const sh = sheerS(u), r: number[] = []; for (let i = 0; i <= 4; i++) r.push(Y_BAND + (sh - Y_BAND) * (i / 4)); return r; };
  hullGrid(m, st, lo, C.navy);
  const PH = hullGrid(m, st, hi, C.cream);
  // zrkadlo kormy
  m.fan(PH[PH.length - 1], C.cream, [0, 0, 1]);
  {
    const row: number[][] = [];
    for (const y of lo(1).slice().reverse()) row.push(hullPt(1, y, -1));
    for (const y of lo(1).slice(1)) row.push(hullPt(1, y, 1));
    m.fan(row, C.navy, [0, 0, 1]);
  }
  // ochranný pás (tmavomodrý, ~0,25 m od boku → šírka 5,39 m) a modrý pás na okraji paluby
  for (const s of [-1, 1]) {
    m.tube(st.filter((u) => u > 0.02).map((u) => { const y = Y_BAND + 0.1, p = hullPt(u, y, s); return [p[0] + s * 0.16, y, p[2]]; }), 0.11, 6, C.navy);
    m.tube(st.map((u) => { const p = hullPt(u, sheerS(u), s); return [p[0] + s * 0.03, p[1] - 0.05, p[2]]; }), 0.065, 6, C.blue);
  }
  // nápis MP-ORAVA na oboch stranách provy (pod oknami prednej časti salónu)
  {
    const txt = 'MP-ORAVA', px = 0.05, y0 = 0.95, zA = SZ_BOW + 9.6, zB = SZ_BOW + 7.2;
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
            m.box(s * xb, y - px / 2, zc, 0.01, px, Math.abs(zb - za), C.black);
            c = e;
          }
        }
      });
    }
  }
  // kotvy v ozdobách pri prove, odrazníky (pneumatiky) na lanách
  for (const s of [-1, 1]) {
    const z = SZ_BOW + 0.9, x = halfB(uOf(z)) + 0.04, y = sheerS(uOf(z)) - 0.35;
    m.box(s * x, y, z, 0.08, 0.45, 0.4, C.black);
    m.box(s * x, y - 0.28, z, 0.1, 0.1, 0.56, C.black);
    for (const fz of [-9, -4, 1, 6, 11])
      m.tube([[s * (halfB(uOf(fz)) + 0.12), 0.62, fz - 0.24], [s * (halfB(uOf(fz)) + 0.12), 0.62, fz + 0.24]], 0.16, 10, C.black, true);
  }
  // hlavná paluba (prova, ulička popri salóne, korma)
  {
    const rows: number[][][] = [];
    for (const u of st) {
      const b = halfB(u) * 0.985, sh = sheerS(u), row: number[][] = [];
      for (let i = 0; i <= 6; i++) row.push([(-1 + i / 3) * b, sh, zOf(u)]);
      rows.push(row);
    }
    m.grid(rows, C.deck, () => [0, 1, 0]);
  }

  // ---- salón: steny zarovno s bokom, jedna výška po celej dĺžke ----
  const sw = (z: number) => halfB(uOf(z)) - 0.06;
  const yDeck = (z: number) => sheerS(uOf(z)) - 0.02;
  const yWin = (z: number) => Math.max(YS, yDeck(z) + 0.1);
  const side = (s: number, z0: number, z1: number, ya: number | ((z: number) => number), yb: number | ((z: number) => number), mt: Mat) => {
    const A = (z: number) => (typeof ya === 'number' ? ya : ya(z)), Bf = (z: number) => (typeof yb === 'number' ? yb : yb(z));
    m.quad([s * sw(z0), A(z0), z0], [s * sw(z1), A(z1), z1], [s * sw(z1), Bf(z1), z1], [s * sw(z0), Bf(z0), z0], mt, [s, 0, 0]);
  };
  // okná [z0, z1]; dvere [z0, z1]
  const wins: [number, number][] = [];
  for (let i = 0; i < 4; i++) { const a = ZF + 0.3 + i * 2.1; wins.push([a, a + 1.75]); }
  const door: [number, number] = [DZ - 0.45, DZ + 0.45];
  for (let i = 0; i < 7; i++) { const a = DZ + 0.55 + i * 1.89; wins.push([a, a + 1.5]); }
  for (const s of [-1, 1]) {
    for (let z = ZF; z < ZA - 1e-3; z += 0.5) {
      const z1 = Math.min(ZA, z + 0.5);
      // krémový parapet od paluby po okná, modrý pás s oknami, krémový okraj strechy
      if (z1 <= door[0] || z >= door[1]) side(s, z, z1, yDeck, (q) => yWin(q) - 0.06, C.wall);
      side(s, z, z1, YR - 0.18, YR, C.wall);
    }
    // modrý pás s oknami (aj medzi oknami), okná s rámom a záclonami
    let zc = ZF;
    const seg = (a: number, b: number) => { if (b > a + 1e-3) side(s, a, b, (q) => yWin(q) - 0.06, YR - 0.18, C.blue); };
    const all = [...wins, door].sort((p, q) => p[0] - q[0]);
    all.forEach(([a, b], i) => {
      seg(zc, a);
      if (a === door[0]) {
        // dvere: biele s okienkom, modrý rám
        side(s, a, b, yDeck, YW + 0.1, C.wall);
        side(s, a + 0.12, b - 0.12, 1.55, YW - 0.05, C.glass);
        side(s, a - 0.06, a, yDeck, YR - 0.18, C.blue);
        side(s, b, b + 0.06, yDeck, YR - 0.18, C.blue);
        side(s, a, b, YW + 0.1, YR - 0.18, C.blue);
      } else {
        side(s, a, b, yWin, YW, (i * 7 + (s > 0 ? 3 : 0)) % 6 === 1 ? C.curtain : C.glass);
        side(s, a, b, YW, YR - 0.18, C.blue);
      }
      zc = b;
    });
    seg(zc, ZA);
  }
  // predná stena salónu: oblúk so zalomeným presklením
  {
    const N = 8, arc: number[][] = [];
    for (let i = 0; i <= N; i++) { const t = -1 + (2 * i) / N, x = t * sw(ZF); arc.push([x, ZF - 0.7 * (1 - t * t)]); }
    const y0 = yDeck(ZF - 0.7);
    for (let i = 0; i < N; i++) {
      const [x0, z0] = arc[i], [x1, z1] = arc[i + 1], out = [((x0 + x1) / 2) * 0.3, 0, -1];
      const q = (ya: number, yb: number, mt: Mat) => m.quad([x0, ya, z0], [x1, ya, z1], [x1, yb, z1], [x0, yb, z0], mt, out);
      q(y0, y0 + 0.12, C.wall);
      q(y0 + 0.12, YW, C.glass);
      q(YW, YR - 0.18, C.blue);
      q(YR - 0.18, YR, C.wall);
      if (i > 0) m.box(x0, (y0 + 0.12 + YW) / 2, z0, 0.08, YW - y0 - 0.12, 0.08, C.blue);
    }
  }
  // zadná stena s dverami na korme
  {
    const w = sw(ZA), y0 = yDeck(ZA);
    m.quad([-w, y0, ZA], [w, y0, ZA], [w, YR, ZA], [-w, YR, ZA], C.wall, [0, 0, 1]);
    m.box(0, (y0 + YW) / 2, ZA + 0.02, 1.0, YW - y0, 0.03, C.glass);
    for (const s of [-1, 1]) m.box(s * 1.45, (YS + YW) / 2, ZA + 0.02, 0.9, YW - YS, 0.03, C.glass);
    m.box(0, (YW + YR - 0.18) / 2, ZA + 0.02, 2 * w, YR - 0.18 - YW, 0.03, C.blue);
  }
  // strecha salónu = horná paluba (mierne presahuje)
  const yu = YR;
  {
    const rows: number[][][] = [];
    for (let z = ZF; z <= ZA + 1e-3; z += 0.5) {
      const w = sw(z) + 0.08, row: number[][] = [];
      const zf = z === ZF ? 0.7 : 0;
      for (let i = 0; i <= 8; i++) { const t = -1 + i / 4; row.push([t * w, yu + 0.02, z - zf * (1 - t * t) - (z === ZF ? 0.08 : 0)]); }
      rows.push(row);
    }
    m.grid(rows, C.deckU, () => [0, 1, 0]);
  }
  // zábradlie hornej paluby so záchrannými kruhmi (otvor pre schody vzadu vpravo)
  {
    const perim: number[][] = [];
    for (let i = 0; i <= 8; i++) { const t = -1 + i / 4, w = sw(ZF) + 0.04; perim.push([t * w, ZF - 0.68 * (1 - t * t) - 0.04]); }
    for (let z = ZF + 0.5; z <= ZA; z += 0.5) perim.push([sw(z) + 0.04, z]);
    for (let k = 0; k <= 12; k++) { const t = 1 - k / 6; perim.push([t * (sw(ZA) + 0.04), ZA + 0.04]); }
    for (let z = ZA; z >= ZF + 0.5; z -= 0.5) perim.push([-(sw(z) + 0.04), z]);
    perim.push(perim[0]);
    const rail = (yy: number, r: number) => {
      let seg: number[][] = [];
      for (const [x, z] of perim) {
        const gap = z > ZA && Math.abs(x - (sw(ZA) - 0.45)) < 0.45;
        if (gap) { if (seg.length > 1) m.tube(seg, r, 5, C.steel); seg = []; continue; }
        seg.push([x, yy, z]);
      }
      if (seg.length > 1) m.tube(seg, r, 5, C.steel);
    };
    rail(yu + 1.0, 0.03);
    rail(yu + 0.5, 0.016);
    let acc = 0;
    for (let i = 1; i < perim.length; i++) {
      acc += Math.hypot(perim[i][0] - perim[i - 1][0], perim[i][1] - perim[i - 1][1]);
      if (acc < 1.4) continue;
      acc = 0;
      const [x, z] = perim[i];
      m.tube([[x, yu, z], [x, yu + 1.0, z]], 0.022, 4, C.steel);
    }
    for (const s of [-1, 1])
      for (let z = WH1 + 1.5; z <= ZA - 2; z += 3.4) {
        const x = s * (sw(z) + 0.09), y = yu + 0.6;
        for (let q = 0; q < 4; q++) {
          const arc: number[][] = [];
          for (let k = 0; k <= 5; k++) { const a = ((q + k / 5) / 4) * Math.PI * 2; arc.push([x, y + Math.sin(a) * 0.27, z + Math.cos(a) * 0.27]); }
          m.tube(arc, 0.065, 6, q % 2 ? C.ringW : C.ringR);
        }
      }
  }
  // sedadlá na hornej palube (rady naprieč, ulička v strede) a skrinka vzadu
  for (let z = SHIP.bench[0]; z <= SHIP.bench[1]; z += SHIP.bench[2])
    for (const s of [-1, 1]) {
      const w = sw(z) - 0.7, xc = s * (0.45 + w / 2);
      m.box(xc, yu + 0.44, z, w, 0.06, 0.42, C.seat);
      m.box(xc, yu + 0.72, z + 0.24, w, 0.36, 0.05, C.seat);
      for (const e of [-1, 1]) m.box(xc + e * (w / 2 - 0.1), yu + 0.22, z, 0.05, 0.42, 0.4, C.metal);
    }
  m.box(-0.5, yu + 0.47, ZA - 1.1, 2.6, 0.9, 1.6, C.wall);
  m.box(-0.5, yu + 0.95, ZA - 1.1, 2.7, 0.06, 1.7, C.wall);
  // lavice pred kormidlovňou
  for (const s of [-1, 1]) m.box(s * 1.05, yu + 0.44, ZF + 2.3, 1.3, 0.06, 0.42, C.seat);

  // ---- kormidlovňa na streche: okná otvorené (rámy), aby sa z vnútra dalo pozerať von ----
  {
    const z0 = WH0, z1 = WH1, w = WHW, yb = yu + 0.9, yt = yu + 1.8, yroof = yu + 1.95, lean = 0.22;
    // predná stena sa hore nakláňa dopredu (šikmé čelné okná)
    const zt = (z: number, y: number) => (z === z0 ? z0 - lean * Math.max(0, (y - yb) / (yroof - yb)) : z);
    const wall = (a: number[], b: number[], ya: number, yb2: number, mt: Mat, out: number[]) =>
      m.quad([a[0], ya, zt(a[1], ya)], [b[0], ya, zt(b[1], ya)], [b[0], yb2, zt(b[1], yb2)], [a[0], yb2, zt(a[1], yb2)], mt, out);
    const corners = [[-w, z0], [w, z0], [w, z1], [-w, z1]], outs = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      wall(a, b, yu, yb, C.wall, outs[i]);
      wall(a, b, yt, yroof - 0.08, C.wall, outs[i]);
      wall(a, b, yroof - 0.08, yroof, C.blue, outs[i]);
      const n = i % 2 ? 3 : 4;
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        m.tube([[x, yb, zt(z, yb)], [x, yt, zt(z, yt)]], 0.04, 4, C.wall);
      }
    }
    m.box(0, yu + 0.05, (z0 + z1) / 2, w * 2 - 0.05, 0.04, z1 - z0 - 0.05, C.inner);
    m.box(0, yroof + 0.04, (z0 + z1) / 2 - 0.15, w * 2 + 0.3, 0.08, z1 - z0 + 0.6, C.wall);
    // pult, kormidlo, sedadlo
    m.box(0, yu + 0.5, z0 + 0.35, w * 2 - 0.2, 0.9, 0.5, C.inner);
    m.box(0, yu + 0.97, z0 + 0.45, w * 2 - 0.3, 0.06, 0.6, C.black);
    {
      const ring: number[][] = [], cz = z0 + 0.95, cy = yu + 1.05;
      for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI * 2; ring.push([0.35 + Math.cos(a) * 0.28, cy + Math.sin(a) * 0.28 * 0.8, cz + Math.sin(a) * 0.28 * 0.6]); }
      m.tube(ring, 0.025, 5, C.wood);
      m.tube([[0.35, cy, cz], [0.35, yu + 0.7, z0 + 0.62]], 0.04, 5, C.black);
    }
    m.box(0.35, yu + 0.5, z1 - 0.8, 0.5, 0.08, 0.5, C.black);
    m.box(0.35, yu + 0.85, z1 - 0.55, 0.5, 0.6, 0.06, C.black);
    // stožiar so svetlami, radar, reflektor, zábradlie na streche
    const mz = (z0 + z1) / 2 + 0.7;
    m.tube([[0, yroof, mz], [0, yroof + 2.2, mz]], 0.06, 8, C.steel, true);
    m.box(0, yroof + 1.4, mz, 1.3, 0.06, 0.06, C.steel);
    for (const s of [-1, 1]) m.box(s * 0.6, yroof + 1.5, mz, 0.12, 0.14, 0.12, C.lamp);
    m.box(0, yroof + 2.25, mz, 0.14, 0.16, 0.14, C.lamp);
    m.box(0, yroof + 0.35, mz - 0.4, 1.1, 0.1, 0.22, C.black);
    m.tube([[0, yroof + 0.08, z0 + 0.25], [0, yroof + 0.35, z0 + 0.25]], 0.04, 6, C.metal);
    m.tube([[0, yroof + 0.45, z0 + 0.1], [0, yroof + 0.45, z0 + 0.4]], 0.14, 10, C.metal, true);
    m.tube([[-w, yroof + 0.45, z0], [w, yroof + 0.45, z0], [w, yroof + 0.45, z1], [-w, yroof + 0.45, z1], [-w, yroof + 0.45, z0]], 0.02, 4, C.steel);
  }

  // ---- otvorená prova a korma: zábradlie, úväzníky, navijak ----
  for (const s of [-1, 1]) {
    const fore: number[][] = [], aft: number[][] = [];
    for (const u of st) {
      const z = zOf(u);
      if (z < ZF - 0.8) fore.push([s * (halfB(u) - 0.05), sheerS(u) + 0.9, z]);
      if (z > ZA + 0.1) aft.push([s * (halfB(u) - 0.05), sheerS(u) + 0.9, z]);
    }
    for (const r of [fore, aft]) {
      if (r.length < 2) continue;
      m.tube(r, 0.03, 5, C.steel);
      m.tube(r.map((p) => [p[0], p[1] - 0.45, p[2]]), 0.018, 4, C.steel);
      for (let i = 0; i < r.length; i += 3) m.tube([[r[i][0], r[i][1] - 0.9, r[i][2]], r[i]], 0.022, 4, C.steel);
    }
  }
  {
    const r: number[][] = [];
    for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI, x = Math.cos(a) * (halfB(1) - 0.05); r.push([x, sheerS(1) + 0.9, SZ_STERN - 0.05 + Math.sin(a) * 0.05]); }
    m.tube(r, 0.03, 5, C.steel);
  }
  // úväzníky (čierne „H“) na prove, pri dverách a na korme
  for (const [x, z] of [[-0.9, SZ_BOW + 2.6], [0.9, SZ_BOW + 2.6], [-1.9, SZ_STERN - 1.2], [1.9, SZ_STERN - 1.2]] as const) {
    const y = sheerS(uOf(z));
    for (const dz of [-0.18, 0.18]) m.tube([[x, y, z + dz], [x, y + 0.35, z + dz]], 0.07, 8, C.black, true);
    m.box(x, y + 0.25, z, 0.06, 0.06, 0.42, C.black);
  }
  m.box(0, sheerS(uOf(SZ_BOW + 2)) + 0.22, SZ_BOW + 2, 0.8, 0.44, 0.6, C.black); // navijak kotvy
  m.tube([[0, sheerS(0.01), SZ_BOW + 0.35], [0, sheerS(0.01) + 1.5, SZ_BOW + 0.35]], 0.03, 5, C.steel, true); // stožiarik na prove
  // schody z kormy na hornú palubu (pravobok, pozdĺž boku)
  {
    const x = sw(ZA) - 0.45, yd = sheerS(uOf(ZA + 2.6)), za = ZA + 2.9, zb = ZA + 0.1;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / (n + 1);
      m.box(x, yd + (yu - yd) * t, za + (zb - za) * t, 0.75, 0.05, 0.3, C.metal);
    }
    for (const e of [-1, 1]) m.tube([[x + e * 0.4, yd + 0.9, za], [x + e * 0.4, yu + 1.0, zb]], 0.025, 5, C.steel);
  }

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
