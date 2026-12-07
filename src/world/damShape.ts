/*
 * Tvar Oravskej priehrady (hrádza pri Ústí nad Priehradou) podľa ortofota a DMR 5.0.
 * Os = stred cesty na korune; n = vzdialenosť naprieč (záporná k jazeru, kladná po vode dolu).
 * Používa ho model (dam.ts), terén (data.ts – zníženie DMR pod vzdušným lícom) a voda (ocean.ts – jazero nesmie
 * presakovať cez hrádzu). Tento súbor nesmie importovať data.ts.
 */

/** body osi koruny [x, z, okraj k jazeru nL, okraj po vode nD] */
const AXIS: number[][] = [
  [348, 3780.6, -6.5, 5],
  [363, 3781.7, -6.5, 5],
  [420, 3787, -6.5, 5],
  [480, 3793, -6.5, 5],
  [492, 3794.4, -13, 5],
  [530, 3802, -13, 5],
  [566, 3810.3, -12, 5],
  [580, 3813.6, -6, 5],
  [600, 3818, -4.5, 5],
  [612, 3819.5, -4.5, 4.5],
  [621, 3814, -4.5, 4.5],
];
export const DAM = {
  road: 604.5, // vozovka na korune [m n. m.]
  top: 603, // horná hrana vzdušného líca
  toe: 581, // päta líca (dno pod hrádzou)
  spill: [492, 524] as number[], // x núdzových priepadov (dve polia)
  plat: [524, 590] as number[], // x plošiny rozvodne nad elektrárňou
  platY: 596,
  platZ: 3829,
  faceEnd: 600, // x – po vode koniec líca (ďalej už len cesta na brehu)
};

export interface DamPt { x: number; z: number; tx: number; tz: number; nx: number; nz: number; nL: number; nD: number; s: number }

/** os prevzorkovaná po 1 m (Catmull-Rom), s dotyčnicou a normálou (n smeruje po vode dolu, ~ +z) */
export const DAM_PTS: DamPt[] = (() => {
  const out: DamPt[] = [];
  const P = AXIS;
  let s = 0, prev: number[] | null = null;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.round(L));
    for (let k = 0; k < n + (i === P.length - 2 ? 1 : 0); k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      const x = cr(p0[0], p1[0], p2[0], p3[0]), z = cr(p0[1], p1[1], p2[1], p3[1]);
      const nL = p1[2] + (p2[2] - p1[2]) * (t * t * (3 - 2 * t)), nD = p1[3] + (p2[3] - p1[3]) * t;
      if (prev) s += Math.hypot(x - prev[0], z - prev[1]);
      out.push({ x, z, tx: 0, tz: 0, nx: 0, nz: 0, nL, nD, s });
      prev = [x, z];
    }
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    out[i].tx = (b.x - a.x) / l; out[i].tz = (b.z - a.z) / l;
    out[i].nx = -out[i].tz; out[i].nz = out[i].tx;
  }
  return out;
})();

/** vzdušné líce: vodorovný odstup od hrany koruny vo výške y (konkávny tvar – hore strmé, dolu sa rozširuje) */
export const faceD = (y: number) => 17 * Math.pow(Math.max(0, DAM.top - y) / 22, 1.8);
/** výška líca v odstupe d od hrany koruny */
export const faceY = (d: number) => DAM.top - 22 * Math.pow(Math.max(0, d) / 17, 1 / 1.8);

/** miestne súradnice bodu (najbližší bod osi): s, n a okraje koruny; null mimo hrádze */
export function damLocal(x: number, z: number): { s: number; n: number; p: DamPt } | null {
  if (x < 330 || x > 640 || z < 3750 || z > 3860) return null;
  let best = 1e9, bi = 0;
  for (let i = 0; i < DAM_PTS.length; i += 2) {
    const p = DAM_PTS[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  for (let i = Math.max(0, bi - 2); i <= Math.min(DAM_PTS.length - 1, bi + 2); i++) {
    const p = DAM_PTS[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  const p = DAM_PTS[bi], dx = x - p.x, dz = z - p.z;
  return { s: p.s + dx * p.tx + dz * p.tz, n: dx * p.nx + dz * p.nz, p };
}

/** okraj koruny k jazeru – lomená čiara pre shader vody (8 bodov, x rastie) */
export const DAM_LAKE_EDGE: number[][] = (() => {
  const xs = [330, 363, 420, 480, 492, 530, 566, 640];
  return xs.map((x) => {
    const xx = Math.min(Math.max(x, 349), 598);
    let p = DAM_PTS[0];
    for (const q of DAM_PTS) if (q.x <= xx) p = q;
    return [x, p.z + p.nz * (p.nL + 0.4)];
  });
})();

/** strom tu nemá stáť: hrádza, priepady, vývar, elektráreň, rozvodňa (stromy z laserového skenovania sú aj na objektoch) */
export function damFree(x: number, z: number): boolean {
  if (x > 474 && x < 582 && z > 3790 && z < 3910) return true;
  if (x > 585 && x < 630 && z > 3755 && z < 3825) return true; // vtokový objekt
  const L = damLocal(x, z);
  return !!L && L.n > L.p.nL - 2 && L.n < L.p.nD + 19;
}
