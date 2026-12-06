import * as THREE from 'three';
import { cross, len, norm, sub, type V3 } from './math';

/*
 * Stavebnica hladkých modelov (loď): mriežky s plynulými normálami, rúrky (laná, stožiar,
 * zábradlie), kvádre. Každý vrchol nesie farbu (sRGB) a „materiál“: drsnosť, kovovosť a príznak
 * pásov na trupe (pás pri čiare ponoru a protihniloba sa kreslia v shaderi podľa výšky).
 */
export interface Mat { c: number[]; r?: number; m?: number; band?: number }

export class SmoothBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  pbr: number[] = [];
  idx: number[] = [];

  /** voliteľné pretvarovanie bodov (napr. iná mierka lode); normály sa prepočítajú podľa miestnej mierky */
  map: ((p: number[]) => number[]) | null = null;

  private vert(p: number[], n: number[], mt: Mat): number {
    if (this.map) {
      const q = this.map(p), e = 1e-3;
      const d = [0, 1, 2].map((i) => { const pp = [p[0], p[1], p[2]]; pp[i] += e; return (this.map!(pp)[i] - q[i]) / e || 1; });
      n = norm([n[0] / d[0], n[1] / d[1], n[2] / d[2]]);
      p = q;
    }
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(mt.c[0], mt.c[1], mt.c[2]);
    this.pbr.push(mt.r ?? 0.5, mt.m ?? 0, mt.band ?? 0);
    return this.pos.length / 3 - 1;
  }

  /**
   * Mriežka bodov P[j][i]. Normály z rozdielov susedov; `out(p)` udáva približný smer „von“,
   * podľa ktorého sa normála otočí. wrapI = mriežka je v smere i uzavretá (rúrka).
   */
  grid(P: number[][][], mt: Mat | ((i: number, j: number) => Mat), out: (p: number[]) => number[], wrapI = false) {
    const nj = P.length, ni = P[0].length, base = this.pos.length / 3;
    const at = (j: number, i: number) => {
      if (wrapI) i = (i + ni) % ni;
      else i = Math.max(0, Math.min(ni - 1, i));
      j = Math.max(0, Math.min(nj - 1, j));
      return P[j][i];
    };
    for (let j = 0; j < nj; j++)
      for (let i = 0; i < ni; i++) {
        const p = P[j][i];
        let du = sub(at(j, i + 1), at(j, i - 1));
        let dv = sub(at(j + 1, i), at(j - 1, i));
        // zdegenerované miesto (napr. špička provy): skúsime susedný riadok/stĺpec
        if (len(du) < 1e-7) du = sub(at(j + (j > 0 ? -1 : 1), i + 1), at(j + (j > 0 ? -1 : 1), i - 1));
        if (len(dv) < 1e-7) dv = sub(at(j + 1, i + (i > 0 ? -1 : 1)), at(j - 1, i + (i > 0 ? -1 : 1)));
        let n: number[] = cross(du, dv);
        if (len(n) < 1e-12) n = out(p);
        n = norm(n);
        const o = out(p);
        if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = [-n[0], -n[1], -n[2]];
        this.vert(p, n, typeof mt === 'function' ? mt(i, j) : mt);
      }
    const iMax = wrapI ? ni : ni - 1;
    for (let j = 0; j < nj - 1; j++)
      for (let i = 0; i < iMax; i++) {
        const i1 = (i + 1) % ni;
        const a = base + j * ni + i, b = base + j * ni + i1, c = a + ni, d = b + ni;
        this.idx.push(a, c, b, b, c, d);
      }
  }

  /** mnohouholník s rovnou normálou (vyplnenie zo stredu) */
  fan(ring: number[][], mt: Mat, out: number[]) {
    const c = [0, 0, 0];
    for (const p of ring) { c[0] += p[0] / ring.length; c[1] += p[1] / ring.length; c[2] += p[2] / ring.length; }
    let n: number[] = [0, 0, 0];
    for (let i = 0; i < ring.length; i++) {
      const x = cross(sub(ring[i], c), sub(ring[(i + 1) % ring.length], c));
      n = [n[0] + x[0], n[1] + x[1], n[2] + x[2]];
    }
    n = norm(n);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
    const ci = this.vert(c, n, mt);
    const first = this.pos.length / 3;
    for (const p of ring) this.vert(p, n, mt);
    for (let i = 0; i < ring.length; i++) this.idx.push(ci, first + i, first + ((i + 1) % ring.length));
  }

  quad(a: number[], b: number[], c: number[], d: number[], mt: Mat, out: number[]) {
    let n: number[] = cross(sub(b, a), sub(d, a));
    if (len(n) < 1e-10) n = cross(sub(c, b), sub(a, b));
    if (len(n) < 1e-10) return; // zdegenerovaný (bod alebo čiara)
    n = norm(n);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
    const i = this.vert(a, n, mt);
    this.vert(b, n, mt); this.vert(c, n, mt); this.vert(d, n, mt);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, mt: Mat) {
    const X0 = x - sx / 2, X1 = x + sx / 2, Y0 = y - sy / 2, Y1 = y + sy / 2, Z0 = z - sz / 2, Z1 = z + sz / 2;
    this.quad([X0, Y1, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [X0, Y1, Z1], mt, [0, 1, 0]);
    this.quad([X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1], mt, [0, -1, 0]);
    this.quad([X0, Y0, Z0], [X0, Y1, Z0], [X0, Y1, Z1], [X0, Y0, Z1], mt, [-1, 0, 0]);
    this.quad([X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [X1, Y0, Z1], mt, [1, 0, 0]);
    this.quad([X0, Y0, Z0], [X1, Y0, Z0], [X1, Y1, Z0], [X0, Y1, Z0], mt, [0, 0, -1]);
    this.quad([X0, Y0, Z1], [X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1], mt, [0, 0, 1]);
  }

  /** rúrka po lomenej čiare (polomer môže byť pre každý bod iný); caps = uzavrieť konce */
  tube(pts: number[][], r: number | number[], seg: number, mt: Mat, caps = false) {
    const R = (k: number) => (typeof r === 'number' ? r : r[k]);
    const rings: number[][][] = [];
    // rovina kolmá na smer: posúvaný (paralelný) rám, aby sa rúrka neskrúcala
    let t0 = norm(sub(pts[1], pts[0]));
    let nrm: number[] = Math.abs(t0[1]) < 0.9 ? norm(cross(t0, [0, 1, 0])) : norm(cross(t0, [1, 0, 0]));
    for (let k = 0; k < pts.length; k++) {
      const t = norm(k === 0 ? sub(pts[1], pts[0]) : k === pts.length - 1 ? sub(pts[k], pts[k - 1]) : sub(pts[k + 1], pts[k - 1]));
      // premietnutie predošlej normály do novej roviny
      const d = nrm[0] * t[0] + nrm[1] * t[1] + nrm[2] * t[2];
      nrm = norm([nrm[0] - t[0] * d, nrm[1] - t[1] * d, nrm[2] - t[2] * d]);
      const bin = cross(t, nrm);
      const ring: number[][] = [];
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), rr = R(k);
        ring.push([pts[k][0] + (nrm[0] * ca + bin[0] * sa) * rr, pts[k][1] + (nrm[1] * ca + bin[1] * sa) * rr, pts[k][2] + (nrm[2] * ca + bin[2] * sa) * rr]);
      }
      rings.push(ring);
      t0 = t;
    }
    const center = (j: number) => pts[Math.max(0, Math.min(pts.length - 1, j))];
    // normála von = od osi
    let jj = 0;
    this.grid(rings, mt, (p) => {
      // nájdi najbližší bod osi
      let best = 0, bd = 1e9;
      for (let k = 0; k < pts.length; k++) {
        const q = pts[k], dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
        if (dd < bd) { bd = dd; best = k; }
      }
      jj = best;
      const q = center(jj);
      return [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    }, true);
    if (caps) {
      this.fan(rings[0], mt, sub(pts[0], pts[1]));
      this.fan(rings[rings.length - 1], mt, sub(pts[pts.length - 1], pts[pts.length - 2]));
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.pbr, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export type { V3 };
