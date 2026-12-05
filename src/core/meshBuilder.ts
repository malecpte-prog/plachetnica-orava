import * as THREE from 'three';
import { cross, dot, mulS, norm, sub, type V3 } from './math';

/**
 * Staviteľ jednoduchej geometrie (trojuholníky s normálou a farbou vrcholu).
 * Rovnaké primitíva ako v pôvodnej verzii: quad, box, pyramída, valec, sedlová strecha.
 */
export class MeshBuilder {
  a: number[] = [];
  get empty() { return this.a.length === 0; }
  v(p: number[], n: number[], c: number[]) {
    this.a.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]);
  }
  tri(p1: number[], p2: number[], p3: number[], c: number[], ctr?: number[]) {
    let n = norm(cross(sub(p2, p1), sub(p3, p1)));
    if (ctr) {
      const m = [
        (p1[0] + p2[0] + p3[0]) / 3 - ctr[0],
        (p1[1] + p2[1] + p3[1]) / 3 - ctr[1],
        (p1[2] + p2[2] + p3[2]) / 3 - ctr[2],
      ];
      if (dot(n, m) < 0) n = mulS(n, -1);
    }
    this.v(p1, n, c); this.v(p2, n, c); this.v(p3, n, c);
  }
  triC(p1: number[], p2: number[], p3: number[], c1: number[], c2: number[], c3: number[]) {
    const n = [0, 1, 0];
    this.v(p1, n, c1); this.v(p2, n, c2); this.v(p3, n, c3);
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: number[], ctr?: number[]) {
    this.tri(a, b, c, col, ctr); this.tri(a, c, d, col, ctr);
  }
  flat(x0: number, z0: number, x1: number, z1: number, y: number, col: number[]) {
    const ct = [(x0 + x1) / 2, y - 50, (z0 + z1) / 2];
    this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], col, ct);
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number[], top?: number[]) {
    const a = x - sx / 2, b = x + sx / 2, c = y - sy / 2, d = y + sy / 2, e = z - sz / 2, f = z + sz / 2, ct = [x, y, z], t = top || col;
    this.quad([a, d, e], [b, d, e], [b, d, f], [a, d, f], t, ct);
    this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f], col, ct);
    this.quad([a, c, e], [b, c, e], [b, d, e], [a, d, e], col, ct);
    this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f], col, ct);
    this.quad([a, c, e], [a, c, f], [a, d, f], [a, d, e], col, ct);
    this.quad([b, c, e], [b, c, f], [b, d, f], [b, d, e], col, ct);
  }
  pyr(x: number, y: number, z: number, r: number, h: number, seg: number, c1: number[], c2: number[], off = 0) {
    const ap = [x, y + h, z], ct = [x, y + h * 0.3, z];
    for (let i = 0; i < seg; i++) {
      const a0 = off + (i / seg) * Math.PI * 2, a1 = off + ((i + 1) / seg) * Math.PI * 2;
      this.tri(ap, [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], i % 2 ? c1 : c2, ct);
    }
  }
  cyl(x: number, y: number, z: number, r: number, h: number, seg: number, col: number[], top?: number[]) {
    const ct = [x, y + h / 2, z];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a: number, yy: number): V3 => [x + Math.cos(a) * r, yy, z + Math.sin(a) * r];
      this.quad(p(a0, y), p(a1, y), p(a1, y + h), p(a0, y + h), col, ct);
      this.tri([x, y + h, z], p(a0, y + h), p(a1, y + h), top || col, [x, y, z]);
    }
  }
  gable(x: number, y: number, z: number, sx: number, sz: number, h: number, col: number[], ax: 'x' | 'z') {
    const a = x - sx / 2, b = x + sx / 2, e = z - sz / 2, f = z + sz / 2, ct = [x, y, z];
    if (ax === 'z') {
      const r0 = [x, y + h, e], r1 = [x, y + h, f];
      this.quad([a, y, e], [a, y, f], r1, r0, col, ct);
      this.quad([b, y, e], [b, y, f], r1, r0, col, ct);
      this.tri([a, y, e], [b, y, e], r0, col, ct);
      this.tri([a, y, f], [b, y, f], r1, col, ct);
    } else {
      const r0 = [a, y + h, z], r1 = [b, y + h, z];
      this.quad([a, y, e], [b, y, e], r1, r0, col, ct);
      this.quad([a, y, f], [b, y, f], r1, r0, col, ct);
      this.tri([a, y, e], [a, y, f], r0, col, ct);
      this.tri([b, y, e], [b, y, f], r1, col, ct);
    }
  }
  /** vytvorí THREE.BufferGeometry (pozícia, normála, farba) */
  geometry(): THREE.BufferGeometry {
    const n = this.a.length / 9;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = this.a[i * 9 + k];
        nor[i * 3 + k] = this.a[i * 9 + 3 + k];
        col[i * 3 + k] = this.a[i * 9 + 6 + k];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.a = [];
    return g;
  }
}

/** Dynamická geometria prepisovaná každý snímok (plachty). */
export class DynMesh {
  geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private nor: Float32Array;
  private col: Float32Array;
  private k = 0;
  constructor(maxTri: number) {
    this.pos = new Float32Array(maxTri * 9);
    this.nor = new Float32Array(maxTri * 9);
    this.col = new Float32Array(maxTri * 9);
    for (const [name, arr] of [['position', this.pos], ['normal', this.nor], ['color', this.col]] as const) {
      const at = new THREE.BufferAttribute(arr, 3);
      at.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, at);
    }
  }
  reset() { this.k = 0; }
  tri(p1: number[], p2: number[], p3: number[], c: number[]) {
    const n = norm(cross(sub(p2, p1), sub(p3, p1)));
    for (const p of [p1, p2, p3]) {
      this.pos.set(p, this.k); this.nor.set(n, this.k); this.col.set(c, this.k);
      this.k += 3;
    }
  }
  up() {
    this.geo.setDrawRange(0, this.k / 3);
    for (const name of ['position', 'normal', 'color']) {
      const at = this.geo.getAttribute(name) as THREE.BufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, this.k);
      at.needsUpdate = true;
    }
  }
}
