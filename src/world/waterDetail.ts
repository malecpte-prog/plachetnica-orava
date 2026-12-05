import * as THREE from 'three';

/*
 * Opakovateľná (bezšvová) detailná textúra hladiny, generovaná pri štarte:
 *   R,G = sklon jemných vlniek (normála), B = štruktúra peny, A = výška vlniek.
 * Bezšvovosť: vlnky sú súčet sínusov s celočíselnými frekvenciami, pena je periodický šum.
 */
const N = 256;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** periodický hodnotový šum s periódou p buniek */
function valueNoise(p: number, r: () => number): (x: number, y: number) => number {
  const g = new Float32Array(p * p).map(() => r());
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = s(x - xi), fy = s(y - yi);
    const i0 = ((xi % p) + p) % p, j0 = ((yi % p) + p) % p, i1 = (i0 + 1) % p, j1 = (j0 + 1) % p;
    const a = g[j0 * p + i0], b = g[j0 * p + i1], c = g[j1 * p + i0], d = g[j1 * p + i1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

export function makeWaterDetail(): THREE.DataTexture {
  const r = rng(599);
  // vlnky: ~40 sínusov, smer prevažne po vetre (os +y textúry), kratšie vlny slabšie
  const waves: [number, number, number, number][] = [];
  while (waves.length < 40) {
    const kx = Math.round((r() - 0.5) * 24), ky = Math.round((r() - 0.5) * 24);
    const k = Math.hypot(kx, ky);
    if (k < 2) continue;
    const align = Math.abs(ky) / k;
    waves.push([kx, ky, (0.35 + 0.65 * align) / Math.pow(k, 1.1), r() * Math.PI * 2]);
  }
  const H = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let h = 0;
      for (const [kx, ky, a, ph] of waves) h += a * Math.sin(((kx * x + ky * y) / N) * Math.PI * 2 + ph);
      H[y * N + x] = h;
    }
  let hMax = 0;
  for (const h of H) hMax = Math.max(hMax, Math.abs(h));

  // pena: fbm z periodického šumu, zvýraznené „bunky“ (pena tvorí siete a fliačiky)
  const octs = [valueNoise(8, r), valueNoise(16, r), valueNoise(32, r), valueNoise(64, r)];
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const hx = (H[y * N + ((x + 1) % N)] - H[y * N + ((x - 1 + N) % N)]) / hMax;
      const hy = (H[((y + 1) % N) * N + x] - H[((y - 1 + N) % N) * N + x]) / hMax;
      let f = 0, amp = 0.5, tot = 0;
      for (let o = 0; o < 4; o++) {
        const per = 8 << o;
        f += amp * octs[o]((x / N) * per, (y / N) * per);
        tot += amp;
        amp *= 0.55;
      }
      f /= tot;
      const cells = 1 - Math.abs(f * 2 - 1); // hrebene šumu → sieťka
      const foam = Math.min(1, Math.max(0, cells * 0.75 + f * 0.45 - 0.1));
      data[i * 4] = Math.round(128 + 127 * Math.max(-1, Math.min(1, hx * 2.5)));
      data[i * 4 + 1] = Math.round(128 + 127 * Math.max(-1, Math.min(1, hy * 2.5)));
      data[i * 4 + 2] = Math.round(255 * foam);
      data[i * 4 + 3] = Math.round(128 + 127 * (H[i] / hMax));
    }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
