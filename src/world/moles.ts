import * as THREE from 'three';
import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { manualMesh, setMatrix } from '../core/materials';
import { SHADOW_LAYER } from '../render/shadow';
import { boatMat } from './boat';
import { MOLE_SHAPES, WL, groundH } from './data';

/*
 * Sypané mólá s betónovým obkladom (podľa fotiek a leteckých snímok – tie sú pri veľmi nízkej hladine, preto
 * sa obklad kreslí len od ~1,2 m pod hladinou nahor; tvar hrádze je v teréne DMR).
 * Obklad = panely v pravidelnej mriežke natočenej pozdĺž osi mola; každý panel kopíruje terén (3×3 body),
 * pod ním tmavá škára. Panely sa kladú do vzdialenosti `half` od osi a vo výškach `bottom`…`top` nad hladinou.
 *  - Prístav č. 2 (Slanická Osada): veľké svetlé dosky po celej šírke mola (koruna = chodník),
 *  - Prístav č. 1: menšie tmavšie panely len na svahu k vode, na cípe rozhádzané betónové bloky.
 * Náhodnosť je z vlastného hashu (nie srnd – poradie generátora sa nesmie meniť).
 */
export interface Mole { axis: [number, number][]; half: number; top: number; bottom: number; panel: number; gap: number; style: 'slab' | 'grid'; blocks: number; seed: number }

export const MOLES: Mole[] = [
  { axis: MOLE_SHAPES[0].axis, half: 13, top: 9, bottom: -1.2, panel: 3, gap: 0.1, style: 'slab', blocks: 0, seed: 11 },
  { axis: [[-946, 2817], [-930, 2793], [-924, 2772], [-914, 2752], [-903, 2731]], half: 17, top: 3.2, bottom: -1.2, panel: 1.6, gap: 0.12, style: 'grid', blocks: 16, seed: 23 },
];

const hash = (a: number, b: number, s: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** vzdialenosť bodu od lomenej čiary */
function distAxis(m: Mole, x: number, z: number): number {
  let d = 1e9;
  for (let i = 1; i < m.axis.length; i++) {
    const [ax, az] = m.axis[i - 1], [bx, bz] = m.axis[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return d;
}

/** leží bod na obklade niektorého mola? (breh tam nekreslí trávu a kamene) */
export function onMole(x: number, z: number, pad = 1): boolean {
  for (const m of MOLES) {
    if (distAxis(m, x, z) > m.half + pad) continue;
    const h = groundH(x, z) - WL;
    if (h > m.bottom - pad && h < m.top + pad) return true;
  }
  return false;
}

/** otočený kváder (betónový blok) */
function block(sb: SmoothBuilder, c: number[], s: number[], yaw: number, tilt: number, mt: Mat) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const P = (x: number, y: number, z: number) => {
    const y2 = y * ct - z * st, z2 = y * st + z * ct;
    return [c[0] + x * cy - z2 * sy, c[1] + y2, c[2] + x * sy + z2 * cy];
  };
  const [a, b, d] = [s[0] / 2, s[1] / 2, s[2] / 2];
  const v = [P(-a, -b, -d), P(a, -b, -d), P(a, b, -d), P(-a, b, -d), P(-a, -b, d), P(a, -b, d), P(a, b, d), P(-a, b, d)];
  const F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  for (const f of F) {
    const q = f.map((i) => v[i]), mid = q.reduce((o, p) => [o[0] + p[0] / 4, o[1] + p[1] / 4, o[2] + p[2] / 4], [0, 0, 0]);
    sb.quad(q[0], q[1], q[2], q[3], mt, [mid[0] - c[0], mid[1] - c[1], mid[2] - c[2]]);
  }
}

export function buildMoles(scene: THREE.Scene): void {
  for (const m of MOLES) {
    const sb = new SmoothBuilder(), [ox, oz] = m.axis[0];
    const A = m.axis, e = A[A.length - 1], L0 = Math.hypot(e[0] - A[0][0], e[1] - A[0][1]);
    const t = [(e[0] - A[0][0]) / L0, (e[1] - A[0][1]) / L0], n = [-t[1], t[0]];
    const P = m.panel, joint: Mat = { c: m.style === 'slab' ? [0.36, 0.35, 0.33] : [0.22, 0.21, 0.2], r: 0.95 };
    const up = () => [0, 1, 0];
    const nu = Math.ceil((L0 + 2 * m.half) / P), nv = Math.ceil((2 * m.half) / P);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const u0 = -m.half + i * P, v0 = -m.half + j * P;
        const W = (u: number, v: number) => [A[0][0] + t[0] * u + n[0] * v, A[0][1] + t[1] * u + n[1] * v];
        const [cx, cz] = W(u0 + P / 2, v0 + P / 2);
        if (distAxis(m, cx, cz) > m.half) continue;
        const hc = groundH(cx, cz) - WL;
        if (hc < m.bottom || hc > m.top) continue;
        const r = hash(i, j, m.seed), r2 = hash(j, i, m.seed + 1);
        // panel: mierne vychýlený (sadnutý), farba betónu s odchýlkou, občas zelenkastý (mach) alebo tmavší
        const lift = m.style === 'grid' ? (r - 0.5) * 0.08 : (r - 0.5) * 0.03;
        const g0 = m.style === 'slab' ? 0.43 + r * 0.06 : 0.37 + r * 0.08;
        const moss = hc < 0.6 && r2 < 0.5 ? 0.06 : 0;
        const mt: Mat = { c: [g0 - moss * 0.6, g0 - 0.01, g0 - 0.04 - moss], r: 0.9 };
        const g = m.gap / 2;
        const grid = (a: number, b: number, off: number) => {
          const pts: number[][][] = [];
          for (let jj = 0; jj < 3; jj++) {
            const row: number[][] = [];
            for (let ii = 0; ii < 3; ii++) {
              const u = u0 + a + ((P - 2 * a) * ii) / 2, v = v0 + a + ((P - 2 * a) * jj) / 2, [x, z] = W(u, v);
              row.push([x - ox, groundH(x, z) - WL + off + b, z - oz]);
            }
            pts.push(row);
          }
          return pts;
        };
        sb.grid(grid(0, 0, 0.16), joint, up);
        sb.grid(grid(g, lift, 0.26), mt, up);
      }
    // rozhádzané bloky pri cípe (len okolo hladiny)
    for (let k = 0, placed = 0; k < m.blocks * 6 && placed < m.blocks; k++) {
      const a = hash(k, 3, m.seed) * Math.PI * 2, rr = 2 + hash(k, 5, m.seed) * 14;
      const x = e[0] + Math.cos(a) * rr, z = e[1] + Math.sin(a) * rr, h = groundH(x, z) - WL;
      if (h < -0.8 || h > 1.6) continue;
      const s = 0.9 + hash(k, 7, m.seed) * 0.7, g0 = 0.5 + hash(k, 9, m.seed) * 0.12;
      block(sb, [x - ox, h + s * 0.32, z - oz], [s * 1.3, s * 0.8, s], hash(k, 11, m.seed) * 3, (hash(k, 13, m.seed) - 0.5) * 0.5, { c: [g0, g0, g0 - 0.03], r: 0.9 });
      placed++;
    }
    const mesh = manualMesh(sb.geometry(), boatMat());
    mesh.layers.enable(SHADOW_LAYER);
    setMatrix(mesh, [ox, WL, oz], [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    scene.add(mesh);
  }
}
