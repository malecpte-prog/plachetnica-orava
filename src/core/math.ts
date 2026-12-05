// Pomocné matematické funkcie (prenesené 1:1 z pôvodnej HTML verzie).
export type V3 = [number, number, number];
export type V2 = [number, number];
/** 3×3 rotačná matica, po riadkoch */
export type M3 = number[];

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrapA = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
export const sub = (a: number[], b: number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: number[], b: number[]): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mulS = (a: number[], s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: number[], b: number[]): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: number[]) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: number[]): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** '#rrggbb' → [r,g,b] v 0..1 */
export const hx = (h: string): V3 => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

// deterministický generátor (mulberry32) – rovnaké rozmiestnenie domov ako v pôvodnej verzii
let seed = 1953;
export const srnd = (a: number, b: number) => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
};
export const hash = (a: number, b: number) => {
  let h = (a * 374761393 + b * 668265263) | 0;
  // pozor: zámerne obyčajné násobenie (nie Math.imul) – zhodné s pôvodnou verziou
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** rotácia yaw/pitch/roll → matica 3×3 (po riadkoch) */
export function rot3(y: number, p: number, r: number): M3 {
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
  const A = [cy, sy * sp, sy * cp, 0, cp, -sp, -sy, cy * sp, cy * cp];
  return [
    A[0] * cr + A[1] * sr, -A[0] * sr + A[1] * cr, A[2],
    A[3] * cr + A[4] * sr, -A[3] * sr + A[4] * cr, A[5],
    A[6] * cr + A[7] * sr, -A[6] * sr + A[7] * cr, A[8],
  ];
}
export const mv3 = (R: M3, v: number[]): V3 => [
  R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
  R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
  R[6] * v[0] + R[7] * v[1] + R[8] * v[2],
];
export function mulR(a: M3, b: M3): M3 {
  const o: number[] = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
/** matica, ktorej os Z smeruje proti d (ako kamera) */
export function dirR(d: number[]): M3 {
  const z = [-d[0], -d[1], -d[2]];
  let x = cross([0, 1, 0], z);
  if (len(x) < 1e-4) x = [1, 0, 0];
  x = norm(x);
  const y = cross(z, x);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
export function lookR(from: number[], to: number[]): M3 {
  const d = sub(to, from), h = Math.hypot(d[0], d[2]);
  return rot3(Math.atan2(-d[0], -d[2]), Math.atan2(d[1], h), 0);
}
export const RI: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
