/*
 * Vlnové spektrum jazera (JONSWAP s ohraničeným rozbehom vetra) – počíta sa na CPU pri štarte
 * a pri zmene vetra. Výsledok h0(k) sa nahrá do textúry; časový vývoj a FFT bežia na GPU.
 * Súčasne vyberieme najsilnejšie zložky pre fyziku lode (výška hladiny na CPU).
 */

export const G_ACC = 9.81;

export interface Cascade {
  L: number; // veľkosť dlaždice [m]
  kMin: number; // rozsah vlnových čísel, ktoré táto vrstva obsahuje
  kMax: number;
}

/** tri vrstvy: dlhé vlny, stredné, vlnky (rozmery nesúdeliteľné, aby sa neopakovali spolu) */
export function makeCascades(): Cascade[] {
  const L = [137, 31.3, 7.1];
  const b1 = ((2 * Math.PI) / L[1]) * 6, b2 = ((2 * Math.PI) / L[2]) * 6;
  return [
    { L: L[0], kMin: 0.0001, kMax: b1 },
    { L: L[1], kMin: b1, kMax: b2 },
    { L: L[2], kMin: b2, kMax: 999 },
  ];
}

export interface SeaState {
  wind: number; // rýchlosť vetra [m/s]
  windDir: number; // smer, KAM fúka [rad] v rovine x,z (0 = +x)
  fetch: number; // rozbeh [m]
  choppy: number; // ostrosť hrebeňov
  scale: number; // zveličenie výšky vĺn
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** JONSWAP S(ω) */
function jonswap(w: number, s: SeaState): number {
  const U = Math.max(0.5, s.wind), F = s.fetch, g = G_ACC;
  const alpha = 0.076 * Math.pow((U * U) / (F * g), 0.22);
  const wp = 22 * Math.pow((g * g) / (U * F), 1 / 3);
  const sigma = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
  return ((alpha * g * g) / Math.pow(w, 5)) * Math.exp(-1.25 * Math.pow(wp / w, 4)) * Math.pow(3.3, r);
}

/** smerové rozloženie: vlny hlavne po vetre, trochu aj proti (krátke vlny sú rozptýlenejšie) */
function spreading(theta: number, w: number, wp: number): number {
  const s = w <= wp ? 6 * Math.pow(w / wp, 5) : 6 * Math.pow(w / wp, -2.5);
  const ss = Math.max(1, s * 2);
  const c = Math.abs(Math.cos(theta / 2));
  // normalizácia ∫ cos^(2s)(θ/2) dθ ≈ 2√π Γ(s+½)/Γ(s+1) – stačí aproximácia
  const norm = Math.sqrt(ss / Math.PI) * 0.5 * Math.sqrt(Math.PI);
  return (norm * Math.pow(c, 2 * ss)) / Math.sqrt(Math.PI) + 0.02;
}

export interface Component { kx: number; kz: number; w: number; re: number; im: number; }

/**
 * h0 pre jednu vrstvu ako RGBA float32: (h0(k).re, h0(k).im, conj(h0(-k)).re, conj(h0(-k)).im).
 * Poradie indexov ako pri FFT: index i → k = 2π/L · (i < N/2 ? i : i − N).
 */
export function buildH0(N: number, c: Cascade, s: SeaState, seed: number, strongest?: Component[]): Float32Array {
  const r = rng(seed);
  const gauss = () => {
    const u = Math.max(1e-7, r()), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const dk = (2 * Math.PI) / c.L;
  const wp = 22 * Math.pow((G_ACC * G_ACC) / (Math.max(0.5, s.wind) * s.fetch), 1 / 3);
  const H = new Float32Array(N * N * 2); // h0 (re, im)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const kx = dk * (i < N / 2 ? i : i - N), kz = dk * (j < N / 2 ? j : j - N);
      const k = Math.hypot(kx, kz);
      const g1 = gauss(), g2 = gauss();
      let amp = 0;
      // Nyquistov riadok/stĺpec vynecháme: porušil by symetriu potrebnú pre balenie dvoch polí do jedného
      if (k >= c.kMin && k < c.kMax && k > 1e-6 && i !== N / 2 && j !== N / 2) {
        const w = Math.sqrt(G_ACC * k);
        const dwdk = G_ACC / (2 * w);
        const theta = Math.atan2(kz, kx) - s.windDir;
        const S = jonswap(w, s) * spreading(theta, w, wp) * (dwdk / k);
        const damp = Math.exp(-k * k * 0.0004); // tlmenie veľmi krátkych vlniek
        // |h0|² v priemere = S·dk²/2 (pár k, −k spolu dáva rozptyl S·dk²)
        amp = Math.sqrt((S * dk * dk) / 2) * damp * s.scale;
      }
      H[(j * N + i) * 2] = (g1 * amp) / Math.SQRT2;
      H[(j * N + i) * 2 + 1] = (g2 * amp) / Math.SQRT2; // (g1 + i·g2)/√2 má E|·|² = 1
    }
  const out = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const mi = (N - i) % N, mj = (N - j) % N;
      const a = (j * N + i) * 2, b = (mj * N + mi) * 2, o = (j * N + i) * 4;
      out[o] = H[a];
      out[o + 1] = H[a + 1];
      out[o + 2] = H[b];
      out[o + 3] = -H[b + 1];
    }
  if (strongest) {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = (j * N + i) * 2, m = Math.hypot(H[a], H[a + 1]);
        if (m < 1e-4) continue;
        const kx = dk * (i < N / 2 ? i : i - N), kz = dk * (j < N / 2 ? j : j - N);
        strongest.push({ kx, kz, w: Math.sqrt(G_ACC * Math.hypot(kx, kz)), re: H[a], im: H[a + 1] });
      }
  }
  return out;
}

/** výber najsilnejších zložiek pre fyziku */
export function pickStrongest(all: Component[], n: number): Component[] {
  return all.sort((a, b) => Math.hypot(b.re, b.im) - Math.hypot(a.re, a.im)).slice(0, n);
}

/**
 * Výška hladiny z vybraných zložiek (pre fyziku lode).
 * Časový vývoj na GPU: h(k,t) = h0(k)·e^{−iωt} + conj(h0(−k))·e^{iωt}, hladina = Σ h(k,t)·e^{ik·x}.
 * Zložka k spolu so svojím párom z −k dáva 2·Re[h0(k)·e^{i(k·x − ωt)}] – vlna postupuje v smere k (po vetre).
 */
export function heightAt(comps: Component[], x: number, z: number, t: number): number {
  let h = 0;
  for (const c of comps) {
    const ph = c.kx * x + c.kz * z - c.w * t;
    h += c.re * Math.cos(ph) - c.im * Math.sin(ph);
  }
  return 2 * h;
}
