import meta from '../assets/terrain/orava.json';
import heightUrl from '../assets/terrain/height.png';
import maskUrl from '../assets/terrain/mask.png';
import dmrUrl from '../assets/terrain/dmr5.bin?url';
import { DAM, DAM_PTS, damLocal, faceY } from './damShape';

/*
 * Mapové dáta Oravskej priehrady.
 *  height.png (40 m mriežka, Copernicus DEM 30 m): R,G = výška (16 bit, /8 + 500 m), B = trieda krajiny (ESA WorldCover)
 *    trieda: 0 les, 1 tráva, 2 pole, 3 zástavba, inak holá zem/breh
 *  dmr5.bin (5 m mriežka, DMR 5.0 z leteckého laserového skenovania, ÚGKK SR): gzip, Uint16 po riadkoch,
 *    v riadku rozdiely susedov; výška = 400 + hodnota / 20. Pod hladinou je dopočítané dno.
 *  mask.png (10 m mriežka): R = voda (0..255), G = vzdialenosť od brehu (hĺbka pre farbu vody)
 * Súradnice: x na východ, z na juh, v metroch; y = nadmorská výška.
 */
export const D = meta;
export const NX = D.gx, NZ = D.gz, GS = D.G, GX0 = D.x0, GZ0 = D.z0;
export const GX1 = GX0 + (NX - 1) * GS, GZ1 = GZ0 + (NZ - 1) * GS;
export const WL = D.WL;
export const MX = D.mx, MZ = D.mz, MS = D.M;

export const HT = new Float32Array(NX * NZ);
export const CL = new Uint8Array(NX * NZ);
export const MK = new Uint8Array(MX * MZ);
export const DK = new Uint8Array(MX * MZ);
/** odhadnutá hĺbka vody × 5 (tools/terrain/bathy.py) */
export const DP = new Uint8Array(MX * MZ);
export let maskImage: HTMLImageElement | HTMLCanvasElement;

/** jemné výšky (DMR 5.0) */
export const HNX: number = (D as any).hnx, HNZ: number = (D as any).hnz, HS: number = (D as any).hs;
export let HQ = new Uint16Array(0);
const HB: number = (D as any).hbase, HK: number = (D as any).hscale;
export const hq = (v: number) => HB + v / HK;

async function loadDmr(): Promise<void> {
  const r = await fetch(dmrUrl);
  if (!r.ok || !r.body) throw new Error('dmr5.bin ' + r.status);
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const a = new Uint16Array(buf);
  for (let j = 0; j < HNZ; j++) {
    const o = j * HNX;
    for (let i = 1; i < HNX; i++) a[o + i] = (a[o + i] + a[o + i - 1]) & 0xffff;
  }
  HQ = a;
  carveDam();
  shapeMoles();
}

/*
 * Sypané mólá (Prístav č. 2, Prístav č. 1): zemný násyp s rovnou korunou a svahmi obloženými betónovými panelmi.
 * Tvar je presný (nie z mriežky DMR 5 m – tá by dala zubatú hranu): os sa vyhladí, koruna má výšku `crest`
 * nad hladinou (alebo `null` = podľa DMR pozdĺž osi), pri koreni plynulo stúpa na výšku brehu (`ramp` m),
 * polšírka koruny `cw`, svahy 1 : `slope` až do hĺbky `toe` pod hladinou, koniec zaoblený.
 * Model kreslí moles.ts; terén pod ním sa zníži (aby nepresvital), `groundH` vracia povrch mola (chôdza, breh, maska).
 */
export interface MoleDef { axis: [number, number][]; crest: number | null; cw: number; slope: number; toe: number; ramp: number; pw: number }
export const MOLE_DEFS: MoleDef[] = [
  // Prístav č. 2 (Slanická Osada) – od cesty na severovýchod; koruna s cestou ~1,2 m nad hladinou
  { axis: [[-2573, 1080], [-2556, 1060], [-2546, 1042], [-2538, 1028], [-2531, 1016]], crest: 1.2, cw: 3.6, slope: 2, toe: 3, ramp: 30, pw: 2.6 },
  // Prístav č. 1 – hrádza zátoky (od brehu klesá ku korune ~1 m nad hladinou)
  { axis: [[-952, 2774], [-936, 2758], [-924, 2748], [-912, 2737], [-902, 2729]], crest: 1.0, cw: 2.6, slope: 2, toe: 2.5, ramp: 26, pw: 0 },
];
export interface Mole { def: MoleDef; P: [number, number][]; S: number[]; H: number[]; L: number; bb: number[]; i0: number }
export const MOLES: Mole[] = [];

function initMoles(): void {
  for (const def of MOLE_DEFS) {
    // vyhladenie osi (Chaikin) a prevzorkovanie po ~1 m
    let A = def.axis.map((q) => [q[0], q[1]] as [number, number]);
    for (let it = 0; it < 3; it++) {
      const B: [number, number][] = [A[0]];
      for (let i = 0; i < A.length - 1; i++) {
        const [ax, az] = A[i], [bx, bz] = A[i + 1];
        B.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
      }
      B.push(A[A.length - 1]);
      A = B;
    }
    const P: [number, number][] = [A[0]], S = [0];
    let acc = 0;
    for (let i = 1; i < A.length; i++) {
      const [ax, az] = A[i - 1], [bx, bz] = A[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l));
      for (let k = 1; k <= n; k++) { P.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); S.push(acc + (l * k) / n); }
      acc += l;
    }
    // výška koruny pozdĺž osi
    const raw = P.map(([x, z]) => groundH(x, z) - WL), hr = raw[0] - 0.6;
    let H: number[];
    if (def.crest === null) {
      const R = 6;
      H = raw.map((_, i) => {
        let m = -9;
        for (let k = Math.max(0, i - R); k <= Math.min(raw.length - 1, i + R); k++) m = Math.max(m, raw[k]);
        return m;
      });
      H = H.map((_, i) => {
        let a = 0, n = 0;
        for (let k = Math.max(0, i - R); k <= Math.min(H.length - 1, i + R); k++) { a += H[k]; n++; }
        return Math.max(0.5, a / n);
      });
    } else {
      const c = def.crest;
      H = S.map((s) => { const u = Math.max(0, 1 - s / def.ramp); return c + Math.max(0, hr - c) * u * u * (3 - 2 * u); });
    }
    // pri koreni je koruna zakopaná v brehu – mólo sa začína až tam, kde vychádza nad terén
    let i0 = 0;
    while (i0 < P.length - 1 && S[i0] < def.ramp * 0.35 && raw[i0] > H[i0] + 0.25) i0++;
    i0 = Math.max(0, i0 - 2);
    const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]), R = def.cw + (Math.max(...H) + def.toe) * def.slope + 1;
    MOLES.push({ def, P, S, H: H.map((h) => WL + h), L: acc, bb: [Math.min(...xs) - R, Math.min(...zs) - R, Math.max(...xs) + R, Math.max(...zs) + R], i0 });
  }
}
/** najbližšie miesto na osi: s = staničenie, d = vzdialenosť, i = index bodu (pred začiatkom osi → null) */
export function moleNear(m: Mole, x: number, z: number): { s: number; d: number; i: number } | null {
  let best = 1e18, bs = 0, bi = 0;
  const P = m.P;
  for (let i = 1; i < P.length; i++) {
    const [ax, az] = P[i - 1], [bx, bz] = P[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / l2;
    if (i === 1 && t < 0) { if (t * Math.sqrt(l2) < -0.01) continue; t = 0; }
    t = Math.max(0, Math.min(1, t));
    const ex = x - ax - dx * t, ez = z - az - dz * t, q = ex * ex + ez * ez;
    if (q < best) { best = q; bs = m.S[i - 1] + (m.S[i] - m.S[i - 1]) * t; bi = t < 0.5 ? i - 1 : i; }
  }
  return best < 1e17 ? { s: bs, d: Math.sqrt(best), i: bi } : null;
}
/** leží bod na móle (aj pod hladinou po pätu svahu)? (breh tam nekreslí trávu a kamene, nerastú tam stromy) */
export function onMole(x: number, z: number, pad = 1): boolean {
  for (const m of MOLES) {
    if (x < m.bb[0] - pad || x > m.bb[2] + pad || z < m.bb[1] - pad || z > m.bb[3] + pad) continue;
    const q = moleNear(m, x, z);
    if (q && q.i >= m.i0 && q.d < m.def.cw + (m.H[q.i] - WL + m.def.toe) * m.def.slope + pad) return true;
  }
  return false;
}
/** výška povrchu mola [m n. m.] alebo null (mimo mola / pod pätou svahu) */
export function moleSurf(m: Mole, x: number, z: number): number | null {
  if (x < m.bb[0] || x > m.bb[2] || z < m.bb[1] || z > m.bb[3]) return null;
  const q = moleNear(m, x, z);
  if (!q || q.i < m.i0) return null;
  const H = m.H[q.i], D = m.def, h = q.d <= D.cw ? H : H - (q.d - D.cw) / D.slope;
  return h < WL - D.toe ? null : h;
}
function shapeMoles(): void {
  initMoles();
  for (const m of MOLES) {
    const D = m.def;
    for (let j = Math.floor((m.bb[1] - 12 - GZ0) / HS); j <= Math.ceil((m.bb[3] + 12 - GZ0) / HS); j++)
      for (let i = Math.floor((m.bb[0] - 12 - GX0) / HS); i <= Math.ceil((m.bb[2] + 12 - GX0) / HS); i++) {
        const x = GX0 + i * HS, z = GZ0 + j * HS, q = moleNear(m, x, z);
        if (!q) continue;
        const k = j * HNX + i, h = hq(HQ[k]), H = m.H[q.i];
        // pri koreni ostáva breh (násyp do neho prechádza), ďalej sa terén zníži pod povrch mola
        const w = Math.min(1, Math.max(0, (q.s - D.ramp * 0.35) / (D.ramp * 0.5)));
        const sf = q.d <= D.cw ? H : H - (q.d - D.cw) / D.slope;
        let lim: number;
        if (sf >= WL - D.toe) lim = sf - (q.d < D.cw - 0.6 ? 0.25 : 0.6);
        else lim = WL - D.toe - 0.3 - (q.d - D.cw - (H - WL + D.toe) * D.slope) * 0.3;
        if (h <= lim) continue;
        HQ[k] = Math.round((h - (h - lim) * w - HB) * HK);
      }
  }
}

/** DMR pod vzdušným lícom hrádze obsahuje časti objektov (priepady, rozvodňa) – terén znížiť pod model (dam.ts) */
function carveDam(): void {
  const i0 = Math.floor((340 - GX0) / HS), i1 = Math.ceil((640 - GX0) / HS), j0 = Math.floor((3755 - GZ0) / HS), j1 = Math.ceil((3840 - GZ0) / HS);
  const xa = DAM_PTS[0].x + 12, xb = DAM.faceEnd;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = GX0 + i * HS, z = GZ0 + j * HS;
    if (x < xa || x > xb) continue;
    const L = damLocal(x, z);
    if (!L || L.n < L.p.nL - 1) continue;
    let lim = L.n < L.p.nD ? 595 : faceY(L.n - L.p.nD) - 1.2;
    if (x > DAM.plat[0] - 2 && x < DAM.plat[1] + 2 && z < DAM.platZ + 1) lim = Math.min(lim, DAM.platY - 1);
    if (lim < DAM.toe - 0.5) continue;
    const k = j * HNX + i, h = hq(HQ[k]);
    if (h > lim) HQ[k] = Math.round((lim - HB) * HK);
  }
}

/** zemepisné súradnice → [x, z] v metroch */
export const geo = (lat: number, lon: number): [number, number] => [(lon - D.lon0) * D.KX, -(lat - D.lat0) * D.KZ];

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}
function pix(i: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = i.width; c.height = i.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(i, 0, 0);
  return g.getImageData(0, 0, i.width, i.height).data;
}

export async function loadData(): Promise<void> {
  const [tpi, mpi] = await Promise.all([loadImg(heightUrl), loadImg(maskUrl), loadDmr()]);
  const TP = pix(tpi), MP = pix(mpi);
  for (let i = 0; i < NX * NZ; i++) {
    HT[i] = ((TP[i * 4] << 8) | TP[i * 4 + 1]) / 8 + 500;
    CL[i] = TP[i * 4 + 2];
  }
  for (let i = 0; i < MX * MZ; i++) {
    MK[i] = MP[i * 4];
    DK[i] = MP[i * 4 + 1];
    DP[i] = MP[i * 4 + 2];
  }
  maskImage = carveBasin(MP, mpi);
}

/*
 * Vybagrované prístavy. DMR aj ortofoto sú zo snímok pri nízkej hladine, dno pri mólach je často len 1–3 m pod plnou
 * hladinou. Dno v mnohouholníku sa zníži na d (aj pre TP52 s ponorom 3,3 m), okolo neho plynulo (f m) prechádza
 * do pôvodného. Mení sa len dno pod vodou (nie breh), potom sa prepočíta maska a hĺbky (10 m) v okolí.
 *  - Prístav č. 1: celá zátoka + vjazd zo severu do hlbokej vody,
 *  - Slanický ostrov: pás pred južným brehom pri oboch mólach.
 */
const BASINS: { p: [number, number][]; d: number; f: number }[] = [
  { p: [[-926, 2774], [-913, 2735], [-850, 2735], [-846, 2796], [-872, 2808], [-917, 2827], [-933, 2814]], d: 4.5, f: 20 },
  { p: [[-2470, 392], [-2400, 394], [-2330, 402], [-2318, 412], [-2318, 432], [-2470, 432]], d: 4.2, f: 20 },
];
function basinF(P: [number, number][], F: number, x: number, z: number): number {
  let inside = false, d = 1e9;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  if (inside) return 1;
  const u = Math.max(0, 1 - d / F);
  return u * u * (3 - 2 * u);
}
function carveBasin(MP: Uint8ClampedArray, img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  let changed = false;
  for (const B of BASINS) {
    const xs = B.p.map((q) => q[0]), zs = B.p.map((q) => q[1]);
    const X0 = Math.min(...xs) - B.f, X1 = Math.max(...xs) + B.f, Z0 = Math.min(...zs) - B.f, Z1 = Math.max(...zs) + B.f;
    if (HQ.length)
      for (let j = Math.floor((Z0 - GZ0) / HS); j <= Math.ceil((Z1 - GZ0) / HS); j++)
        for (let i = Math.floor((X0 - GX0) / HS); i <= Math.ceil((X1 - GX0) / HS); i++) {
          const f = basinF(B.p, B.f, GX0 + i * HS, GZ0 + j * HS), k = j * HNX + i, h = hq(HQ[k]);
          if (f <= 0 || h > WL - 0.2) continue;
          const d = Math.max(WL - h, B.d * f);
          HQ[k] = Math.round((WL - d - HB) * HK);
        }
    for (let j = Math.floor((Z0 - GZ0) / MS); j <= Math.ceil((Z1 - GZ0) / MS); j++)
      for (let i = Math.floor((X0 - GX0) / MS); i <= Math.ceil((X1 - GX0) / MS); i++) {
        const x = GX0 + i * MS, z = GZ0 + j * MS, f = basinF(B.p, B.f, x, z), k = j * MX + i;
        if (f <= 0) continue;
        const g = groundH(x, z);
        if (g > WL - 0.3) continue;
        const dp = Math.min(255, Math.round(Math.max(DP[k] / 5, B.d * f, MK[k] ? 0 : WL - g) * 5));
        if (f > 0.5 && MK[k] < 255) { MK[k] = MP[k * 4] = 255; changed = true; }
        if (MK[k] && dp > DP[k]) { DP[k] = MP[k * 4 + 2] = dp; changed = true; }
      }
  }
  // mólá: bunky masky podľa povrchu mola a zníženého terénu
  for (const m of MOLES)
    for (let j = Math.floor((m.bb[1] - 12 - GZ0) / MS); j <= Math.ceil((m.bb[3] + 12 - GZ0) / MS); j++)
      for (let i = Math.floor((m.bb[0] - 12 - GX0) / MS); i <= Math.ceil((m.bb[2] + 12 - GX0) / MS); i++) {
        const k = j * MX + i, g = groundH(GX0 + i * MS, GZ0 + j * MS);
        if (g > WL + 0.3) { if (MK[k] || DP[k]) { MK[k] = MP[k * 4] = 0; DP[k] = MP[k * 4 + 2] = 0; changed = true; } }
        else if (g < WL - 0.3 && !MK[k]) { MK[k] = MP[k * 4] = 255; DP[k] = MP[k * 4 + 2] = Math.min(255, Math.round((WL - g) * 5)); changed = true; }
      }
  if (!changed) return img;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(MP), img.width, img.height), 0, 0);
  return c;
}

/** výška terénu [m n. m.] */
export function groundH(x: number, z: number): number {
  const g = terrainH(x, z);
  for (let i = 0; i < MOLES.length; i++) {
    const h = moleSurf(MOLES[i], x, z);
    if (h !== null && h > g) return h;
  }
  return g;
}
function terrainH(x: number, z: number): number {
  if (HQ.length) {
    const fx = (x - GX0) / HS, fz = (z - GZ0) / HS;
    if (fx >= 0 && fz >= 0 && fx < HNX - 1 && fz < HNZ - 1) {
      const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * HNX + i;
      const h00 = HQ[k], h10 = HQ[k + 1], h01 = HQ[k + HNX], h11 = HQ[k + HNX + 1];
      return hq(u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v));
    }
  }
  const fx = (x - GX0) / GS, fz = (z - GZ0) / GS;
  if (fx < 0 || fz < 0 || fx >= NX - 1 || fz >= NZ - 1) return 700;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  const h00 = HT[k], h10 = HT[k + 1], h01 = HT[k + NX], h11 = HT[k + NX + 1];
  return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}

/** 0 = súš, 1 = voda */
export function maskAt(x: number, z: number): number {
  const fx = (x - GX0) / MS, fz = (z - GZ0) / MS;
  if (fx < 0 || fz < 0 || fx >= MX - 1 || fz >= MZ - 1) return 0;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * MX + i;
  return ((MK[k] * (1 - u) + MK[k + 1] * u) * (1 - v) + (MK[k + MX] * (1 - u) + MK[k + MX + 1] * u) * v) / 255;
}

// Pamiatky (skutočné polohy)
export const LM = {
  church: geo(49.40749, 19.51586), // Slanický ostrov – kostol
  bern: geo(49.40722, 19.51667), // socha A. Bernoláka
  nam: geo(49.40556, 19.48389), // Námestovo – kostol sv. Šimona a Júdu
  namTown: geo(49.4028, 19.4814),
};
/** priehradný múr: koruna 605 m n. m., dĺžka 291,5 m. Poloha podľa DMR 5.0 (v ňom samotný múr chýba,
 *  vidno len koniec hladiny pri z ≈ 3786 a terén pod hrádzou ≈ 581 m). */
export const PLACES: [string, [number, number]][] = [
  ['Námestovo', LM.namTown],
  ['Slanický ostrov', LM.church],
  ['Hrádza', [507, 3789]],
];

/** hĺbka vody [m] (odhad dna – skutočná batymetria priehrady nie je verejná) */
export function depthAt(x: number, z: number): number {
  const fx = (x - GX0) / MS, fz = (z - GZ0) / MS;
  if (fx < 0 || fz < 0 || fx >= MX - 1 || fz >= MZ - 1) return 0;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * MX + i;
  return ((DP[k] * (1 - u) + DP[k + 1] * u) * (1 - v) + (DP[k + MX] * (1 - u) + DP[k + MX + 1] * u) * v) / 5;
}
