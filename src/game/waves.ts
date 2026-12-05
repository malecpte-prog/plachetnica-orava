// Vlny: rovnaké zložky ako v shaderi vody (musia sa zhodovať, aby loď sedela na hladine).
export const WV: [number, number, number, number][] = [
  [0, 7.0, 0.45, 0],
  [0.45, 4.6, 0.3, 1.7],
  [-0.6, 3.1, 0.18, 4.1],
  [0.95, 2.2, 0.1, 2.6],
];
export const W = { time: 0, A: 0.12, lam: 1, dir: [0, 1] as [number, number] };

export function waveH(x: number, z: number): number {
  let h = 0;
  for (const [an, lm, a, ph] of WV) {
    const c = Math.cos(an), s = Math.sin(an);
    const dx = c * W.dir[0] - s * W.dir[1], dz = s * W.dir[0] + c * W.dir[1];
    const k = 6.2831853 / (lm * W.lam), w = Math.sqrt(9.81 * k);
    h += W.A * a * Math.sin((dx * x + dz * z) * k - w * W.time + ph);
  }
  return h;
}

/** nárazy vetra (tmavšie škvrny na vode) */
export function gustAt(x: number, z: number, gx: number, gy: number): number {
  const s = x * W.dir[0] + z * W.dir[1] - gx, c = x * -W.dir[1] + z * W.dir[0];
  return 0.5 * Math.sin(s * 0.006 + Math.sin(c * 0.004) * 2) * Math.sin(c * 0.005 + 1.3) + 0.5 * Math.sin(s * 0.011 + c * 0.007 + gy);
}
