import * as THREE from 'three';
import { FOG_GLSL, shared } from '../core/materials';
import { MeshBuilder } from '../core/meshBuilder';
import { hash, hx } from '../core/math';
import { groundH } from './data';
import treesUrl from '../assets/terrain/trees.bin?url';

/*
 * Stromy na skutočných miestach: vrcholy korún z výšky povrchu nad terénom (DMP 1.0 − DMR 5.0),
 * pripravuje tools/terrain/trees.py. Záznam 6 B: x, z (int16, pol metra), výška (×4), druh (0 ihličnatý, 1 listnatý).
 * Z ihličnanov sa ~30 % kreslí ako borovica (podľa poradia). Podrobné modely blízko, jednoduché ďalej – hranicu
 * (uCut) strážia shadery inštancií, takže sa oba modely nekreslia naraz.
 * Poradie je náhodne premiešané, takže prvých N stromov v dlaždici je rovnomerná vzorka – ďaleko kreslíme len časť.
 */
const CHUNK = 800;

const VS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN;
uniform float uCut; uniform float uSide;
void main(){
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // podrobný model len bližšie ako uCut, jednoduchý len ďalej (uSide = +1 / −1, 0 = vždy)
  vec3 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float d = length(o.xz - cameraPosition.xz);
  if (uSide * (uCut - d) < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vN = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
  vC = pow(color * instanceColor, vec3(2.2));
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform float uClipY;
${FOG_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  float d = max(dot(n, uL), 0.0) * 0.75 + 0.25;   // koruna prepúšťa svetlo – mäkšie tieňovanie
  vec3 amb = mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5);
  vec3 col = vC * (uSun * d * 0.8 + amb);
  gl_FragColor = vec4(applyFog(col, distance(vW, cameraPosition), vec3(0.0)), 1.0);
}`;

/*
 * Modely stromov: jednotková výška 1, šírka ~1 (mierka v matici inštancie). Normály koruny sú „zaoblené“
 * (zmes normály plochy a smeru od osi stromu), takže koruna pôsobí ako objem, nie ako hranatý kužeľ.
 */
type P3 = number[];
const mix3 = (a: P3, b: P3, t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const nrm3 = (v: P3) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const fnorm = (a: P3, b: P3, c: P3) => nrm3([(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]);
/** trojuholník s normálami vrcholov = zmes normály plochy (otočenej von od `ctr`) a smeru od stredu `sc` */
function softTri(m: MeshBuilder, p: P3[], c: P3[], ctr: P3, sc: P3, k: number) {
  let f = fnorm(p[0], p[1], p[2]);
  const mid = [(p[0][0] + p[1][0] + p[2][0]) / 3 - ctr[0], (p[0][1] + p[1][1] + p[2][1]) / 3 - ctr[1], (p[0][2] + p[1][2] + p[2][2]) / 3 - ctr[2]];
  if (f[0] * mid[0] + f[1] * mid[1] + f[2] * mid[2] < 0) f = [-f[0], -f[1], -f[2]];
  for (let i = 0; i < 3; i++) {
    const r = nrm3([p[i][0] - sc[0], (p[i][1] - sc[1]) * 0.8, p[i][2] - sc[2]]);
    m.v(p[i], nrm3(mix3(f, r, k)), c[i]);
  }
}
/** kmeň: zúžený valec */
function trunk(m: MeshBuilder, y1: number, r0: number, r1: number, seg: number, c0: P3, c1: P3) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const p = (a: number, y: number, r: number) => [Math.cos(a) * r, y, Math.sin(a) * r];
    const A = p(a0, 0, r0), B = p(a1, 0, r0), C = p(a1, y1, r1), D = p(a0, y1, r1);
    const n = (a: number) => [Math.cos(a), 0.15, Math.sin(a)];
    m.v(A, n(a0), c0); m.v(B, n(a1), c0); m.v(C, n(a1), c1);
    m.v(A, n(a0), c0); m.v(C, n(a1), c1); m.v(D, n(a0), c1);
  }
}
/** zhluk lístia / ihličia: nízkopolygónový elipsoid s posunutými vrcholmi */
function clump(m: MeshBuilder, c: P3, r: P3, nLon: number, cTop: P3, cBot: P3, sc: P3, seed: number) {
  const L = 3, pts: P3[][] = [];
  for (let k = 0; k <= L; k++) {
    const t = -Math.PI / 2 + (k / L) * Math.PI, ring: P3[] = [];
    for (let i = 0; i < nLon; i++) {
      const a = ((i + (k % 2) * 0.5) / nLon) * Math.PI * 2 + seed, j = 0.85 + 0.3 * hash(seed * 31 + k * 7 + i, 3);
      ring.push([c[0] + Math.cos(a) * Math.cos(t) * r[0] * j, c[1] + Math.sin(t) * r[1] * (k === 0 || k === L ? 1 : j), c[2] + Math.sin(a) * Math.cos(t) * r[2] * j]);
    }
    pts.push(ring);
  }
  const col = (p: P3) => mix3(cBot, cTop, Math.max(0, Math.min(1, (p[1] - (c[1] - r[1])) / (2 * r[1]))));
  for (let k = 0; k < L; k++)
    for (let i = 0; i < nLon; i++) {
      const i1 = (i + 1) % nLon, a = pts[k][i], b = pts[k][i1], d = pts[k + 1][i], e = pts[k + 1][i1];
      if (k > 0) softTri(m, [a, b, d], [col(a), col(b), col(d)], c, sc, 0.55);
      if (k < L - 1) softTri(m, [b, e, d], [col(b), col(e), col(d)], c, sc, 0.55);
    }
}

/** smrek: poschodia ovisnutých vetiev so zubatým okrajom */
function spruce(seg: number, tiers: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  trunk(m, 0.3, 0.035, 0.02, 5, hx('#4a3a2a'), hx('#3c2f22'));
  const tip = hx('#47784a'), mid = hx('#2e5532'), dark = hx('#1b3520');
  const y0 = 0.1, sc = [0, 0.45, 0];
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, yb = y0 + (1 - y0) * Math.pow(f, 0.9) * 0.93;
    const R = 0.5 * Math.pow(1 - f, 0.95) + 0.05, h = (1 - yb) * (t === tiers - 1 ? 1 : 0.42) + 0.06;
    const ap = [0, yb + h, 0], inner = [0, yb + h * 0.25, 0], off = t * 1.7;
    const shade = 0.75 + 0.25 * f;
    const ring: P3[] = [];
    for (let i = 0; i < seg * 2; i++) {
      const a = off + (i / (seg * 2)) * Math.PI * 2, rr = R * (i % 2 ? 0.72 : 1) * (0.9 + 0.2 * hash(t * 13 + i, 9));
      ring.push([Math.cos(a) * rr, yb - (i % 2 ? 0 : 0.035 * (1 - f)), Math.sin(a) * rr]);
    }
    const cTip = mix3(mid, tip, shade), cAp = mix3(dark, mid, shade);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      softTri(m, [ap, a, b], [cAp, i % 2 ? mid : cTip, i % 2 ? cTip : mid], inner, sc, 0.6);
      if (t < 3) softTri(m, [inner, b, a], [dark, dark, dark], [0, yb + h, 0], [0, yb + h * 2, 0], 0.2); // spodok dolných poschodí
    }
  }
  return m.geometry();
}
/** borovica: vysoký holý kmeň, koruna z niekoľkých plochých chumáčov hore */
function pine(nLon: number, n: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  trunk(m, 0.8, 0.045, 0.022, 5, hx('#4e3a2c'), hx('#8a5e40'));
  const cT = hx('#4f7542'), cB = hx('#223b26'), sc = [0, 0.78, 0];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + 0.3, rr = i === 0 ? 0 : 0.17 + 0.06 * hash(i, 4), y = i === 0 ? 0.86 : 0.6 + 0.18 * hash(i, 7);
    const c = [Math.cos(a) * rr, y, Math.sin(a) * rr], s = i === 0 ? 0.36 : 0.28;
    clump(m, c, [s, s * 0.55, s], nLon, cT, cB, sc, i * 1.3);
    if (i > 0) { // vetva ku chumáču
      const b0 = [0, y - 0.1, 0], b1 = [c[0] * 0.8, y - 0.03, c[2] * 0.8], nb = [Math.cos(a), 0.3, Math.sin(a)], w = [-Math.sin(a) * 0.012, 0, Math.cos(a) * 0.012];
      const br = hx('#6b4630');
      m.v(mix3(b0, w, 1), nb, br); m.v(mix3(b0, w, -1), nb, br); m.v(b1, nb, br);
    }
  }
  return m.geometry();
}
/** listnáč: kmeň s vetvami a koruna zo zhlukov */
function broadleaf(nLon: number, n: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  trunk(m, 0.45, 0.045, 0.025, 5, hx('#5a4a38'), hx('#4c3e30'));
  const cT = hx('#6f9a48'), cB = hx('#2f5226'), sc = [0, 0.62, 0];
  clump(m, [0, 0.63, 0], [0.34, 0.3, 0.34], nLon + 1, cT, cB, sc, 0.2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4, up = i % 2 ? 0.12 : -0.04, rr = 0.24 + 0.05 * hash(i, 2);
    clump(m, [Math.cos(a) * rr, 0.6 + up, Math.sin(a) * rr], [0.22, 0.19, 0.22], nLon, cT, cB, sc, i * 2.1);
  }
  clump(m, [0.03, 0.85, -0.02], [0.2, 0.15, 0.2], nLon, cT, mix3(cB, cT, 0.5), sc, 5.5);
  return m.geometry();
}

/** ďaleké modely (kreslia sa až za hranicou podrobných) */
function spruceLo(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.pyr(0, 0.05, 0, 0.5, 0.95, 4, hx('#2f5533'), hx('#284a2d'), 0.4);
  return m.geometry();
}
function pineLo(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.pyr(0, 0.62, 0, 0.45, 0.4, 4, hx('#34573a'), hx('#2d4d31'), 0.4);
  m.pyr(0, 0.62, 0, 0.45, -0.14, 4, hx('#22392a'), hx('#22392a'), 0.4);
  m.pyr(0, 0.0, 0, 0.05, 0.62, 3, hx('#5e4434'), hx('#5e4434'), 0);
  return m.geometry();
}
function broadleafLo(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.pyr(0, 0.5, 0, 0.42, 0.48, 4, hx('#5a8a42'), hx('#4a7a37'), 0.4);
  m.pyr(0, 0.55, 0, 0.42, -0.35, 4, hx('#3d6630'), hx('#4a7a37'), 0.4);
  return m.geometry();
}

interface TreeChunk { cx: number; cz: number; meshes: THREE.InstancedMesh[]; d: number; f: number }
interface NearChunk { cx: number; cz: number; meshes: THREE.InstancedMesh[] }
const NEAR = 160;

export class Trees {
  private chunks: TreeChunk[] = [];
  private near_: NearChunk[] = [];
  /** vzdialenosti [m]: všetky stromy / 40 % / 15 % / nič */
  near = 900; mid = 2200; far = 3600;
  /** do tejto vzdialenosti sa pridávajú podrobné modely */
  hiDist = 300;
  /** hranica podrobný / jednoduchý model (shader) a strana pre jednoduché modely (v odraze 0 = kresli všetky) */
  private cut = { value: 300 };
  private loSide: { value: number } = { value: -1 };

  static async load(scene: THREE.Scene, mobile: boolean): Promise<Trees> {
    const t = new Trees();
    if (mobile) { t.near = 350; t.mid = 1000; t.far = 2000; t.hiDist = 150; }
    const buf = await (await fetch(treesUrl)).arrayBuffer();
    const dv = new DataView(buf), n = buf.byteLength / 6;
    const mkMat = (side: number) => new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, vertexColors: true,
      uniforms: { uL: shared.uL, uSun: shared.uSun, uSkyAmb: shared.uSkyAmb, uGroundAmb: shared.uGroundAmb, uFog: shared.uFog, uFogD: shared.uFogD, uClipY: shared.uClipY, uCut: t.cut, uSide: { value: side } },
    });
    const matHi = mkMat(1), matLo = mkMat(-1);
    t.loSide = matLo.uniforms.uSide;
    // druhy: 0 smrek, 1 listnáč, 2 borovica (časť ihličnanov, náhodne podľa poradia)
    const geos = mobile ? [spruce(4, 5), broadleaf(5, 4), pine(5, 3)] : [spruce(5, 6), broadleaf(6, 5), pine(6, 4)];
    const geosLo = [spruceLo(), broadleafLo(), pineLo()];
    // roztriediť do dlaždíc (zachová náhodné poradie)
    const groups = new Map<string, number[][]>(), groupsN = new Map<string, number[][]>();
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < n; k++) {
      const x = dv.getInt16(k * 6, true) / 2, z = dv.getInt16(k * 6 + 2, true) / 2, h = dv.getUint8(k * 6 + 4) / 4;
      let kind = dv.getUint8(k * 6 + 5) & 1;
      if (!kind && hash(k, 23) < 0.3) kind = 2;
      for (const [map, size] of [[groups, CHUNK], [groupsN, NEAR]] as [Map<string, number[][]>, number][]) {
        const key = Math.floor(x / size) + '_' + Math.floor(z / size);
        let g = map.get(key);
        if (!g) map.set(key, (g = [[], [], []]));
        g[kind].push(x, z, h, k);
      }
    }
    const mk = (a: number[], geo: THREE.BufferGeometry, kind: number, mat: THREE.Material) => {
      const cnt = a.length / 4, im = new THREE.InstancedMesh(geo, mat, cnt);
      for (let q = 0; q < cnt; q++) {
        const x = a[q * 4], z = a[q * 4 + 1], h = Math.max(4, a[q * 4 + 2]), id = a[q * 4 + 3], r = hash(id, 17);
        const w = h * (kind === 1 ? 0.62 : kind === 2 ? 0.48 : 0.4) * (0.85 + r * 0.3);
        // koreň trochu pod zemou, aby na svahu „nevisel“
        P.set(x, groundH(x, z) - 0.6, z);
        Q.setFromAxisAngle(Y, r * 6.28);
        S.set(w, h + 0.6, w);
        im.setMatrixAt(q, M.compose(P, Q, S));
        const f = 0.82 + hash(id, 5) * 0.36;
        im.setColorAt(q, C.setRGB(f * (0.95 + r * 0.1), f, f * (0.95 + (1 - r) * 0.1)));
      }
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor!.needsUpdate = true;
      im.computeBoundingSphere();
      im.userData.total = cnt;
      scene.add(im);
      return im;
    };
    for (const [key, g] of groups) {
      const [i, j] = key.split('_').map(Number);
      const ch: TreeChunk = { cx: (i + 0.5) * CHUNK, cz: (j + 0.5) * CHUNK, meshes: [], d: 0, f: 0 };
      for (let kind = 0; kind < 3; kind++) if (g[kind].length) ch.meshes.push(mk(g[kind], geosLo[kind], kind, matLo));
      t.chunks.push(ch);
    }
    for (const [key, g] of groupsN) {
      const [i, j] = key.split('_').map(Number);
      const ch: NearChunk = { cx: (i + 0.5) * NEAR, cz: (j + 0.5) * NEAR, meshes: [] };
      for (let kind = 0; kind < 3; kind++) if (g[kind].length) ch.meshes.push(mk(g[kind], geos[kind], kind, matHi));
      for (const m of ch.meshes) m.visible = false;
      t.near_.push(ch);
    }
    return t;
  }

  update(cam: number[], qK: number): void {
    for (const ch of this.chunks) {
      ch.d = Math.max(0, Math.hypot(ch.cx - cam[0], ch.cz - cam[2]) - CHUNK * 0.71);
      ch.f = ch.d < this.near * qK ? 1 : ch.d < this.mid * qK ? 0.4 : ch.d < this.far * qK ? 0.15 : 0;
    }
    const hd = this.hiDist * Math.max(0.6, qK);
    this.cut.value = hd;
    for (const ch of this.near_) {
      const on = Math.hypot(ch.cx - cam[0], ch.cz - cam[2]) - NEAR * 0.71 < hd;
      for (const m of ch.meshes) m.visible = on;
    }
    this.apply(false);
  }

  /** refl = kreslí sa odraz na hladine: bez podrobných modelov, ďaleko polovica stromov */
  apply(refl: boolean): void {
    this.loSide.value = refl ? 0 : -1;
    for (const ch of this.chunks) {
      const f = refl && ch.d > 300 ? ch.f * 0.5 : ch.f;
      for (const m of ch.meshes) { m.visible = f > 0; m.count = Math.ceil(m.userData.total * f); }
    }
    if (refl) for (const ch of this.near_) for (const m of ch.meshes) m.userData.vis = m.visible, (m.visible = false);
    else for (const ch of this.near_) for (const m of ch.meshes) if (m.userData.vis !== undefined) { m.visible = m.userData.vis; m.userData.vis = undefined; }
  }
}
