import * as THREE from 'three';
import { FOG_GLSL, shared } from '../core/materials';
import { MeshBuilder } from '../core/meshBuilder';
import { hash, hx } from '../core/math';
import { groundH } from './data';
import treesUrl from '../assets/terrain/trees.bin?url';

/*
 * Stromy na skutočných miestach: vrcholy korún z výšky povrchu nad terénom (DMP 1.0 − DMR 5.0),
 * pripravuje tools/terrain/trees.py. Záznam 6 B: x, z (int16, pol metra), výška (×4), druh (0 ihličnatý, 1 listnatý).
 * Poradie je náhodne premiešané, takže prvých N stromov v dlaždici je rovnomerná vzorka – ďaleko kreslíme len časť.
 */
const CHUNK = 800;

const VS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN;
void main(){
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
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

/** jednotkový strom: výška 1, šírka ~1 (mierka v matici inštancie) */
function conifer(seg: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const tr = hx('#4a3a2a'), c1 = hx('#2f5233'), c2 = hx('#284a2d');
  m.cyl(0, 0, 0, 0.035, 0.2, 5, tr);
  // tri kužele nad sebou
  const lv: [number, number, number][] = [[0.12, 0.5, 0.48], [0.38, 0.38, 0.36], [0.62, 0.38, 0.24]];
  for (const [y, h, r] of lv) m.pyr(0, y, 0, r, h, seg, c1, c2, 0);
  return m.geometry();
}
function broadleaf(seg: number): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const tr = hx('#5a4a38'), c1 = hx('#4f7a3a'), c2 = hx('#456f33');
  m.cyl(0, 0, 0, 0.04, 0.35, 5, tr);
  // koruna: zrezaný „guľovitý“ útvar z dvoch kužeľov
  m.pyr(0, 0.55, 0, 0.42, 0.45, seg, c1, c2, 0);
  m.pyr(0, 0.6, 0, 0.42, -0.35, seg, c2, c1, 0);
  return m.geometry();
}

/** ďaleký strom: jeden–dva kužele so 4 stenami, celý vnútri podrobného modelu (blízko sa kreslia oba) */
function coniferLo(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.pyr(0, 0.05, 0, 0.42, 0.95, 4, hx('#2f5233'), hx('#284a2d'), 0.4);
  return m.geometry();
}
function broadleafLo(): THREE.BufferGeometry {
  const m = new MeshBuilder();
  m.pyr(0, 0.55, 0, 0.37, 0.43, 4, hx('#4f7a3a'), hx('#456f33'), 0.4);
  m.pyr(0, 0.6, 0, 0.37, -0.33, 4, hx('#456f33'), hx('#4f7a3a'), 0.4);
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

  static async load(scene: THREE.Scene, mobile: boolean): Promise<Trees> {
    const t = new Trees();
    if (mobile) { t.near = 350; t.mid = 1000; t.far = 2000; t.hiDist = 150; }
    const buf = await (await fetch(treesUrl)).arrayBuffer();
    const dv = new DataView(buf), n = buf.byteLength / 6;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, vertexColors: true,
      uniforms: { uL: shared.uL, uSun: shared.uSun, uSkyAmb: shared.uSkyAmb, uGroundAmb: shared.uGroundAmb, uFog: shared.uFog, uFogD: shared.uFogD, uClipY: shared.uClipY },
    });
    const geos = [conifer(mobile ? 5 : 7), broadleaf(mobile ? 5 : 7)], geosLo = [coniferLo(), broadleafLo()];
    // roztriediť do dlaždíc (zachová náhodné poradie)
    const groups = new Map<string, number[][]>(), groupsN = new Map<string, number[][]>();
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < n; k++) {
      const x = dv.getInt16(k * 6, true) / 2, z = dv.getInt16(k * 6 + 2, true) / 2, h = dv.getUint8(k * 6 + 4) / 4, kind = dv.getUint8(k * 6 + 5) & 1;
      for (const [map, size] of [[groups, CHUNK], [groupsN, NEAR]] as [Map<string, number[][]>, number][]) {
        const key = Math.floor(x / size) + '_' + Math.floor(z / size);
        let g = map.get(key);
        if (!g) map.set(key, (g = [[], []]));
        g[kind].push(x, z, h, k);
      }
    }
    const mk = (a: number[], geo: THREE.BufferGeometry, kind: number) => {
      const cnt = a.length / 4, im = new THREE.InstancedMesh(geo, mat, cnt);
      for (let q = 0; q < cnt; q++) {
        const x = a[q * 4], z = a[q * 4 + 1], h = Math.max(4, a[q * 4 + 2]), id = a[q * 4 + 3], r = hash(id, 17);
        const w = h * (kind ? 0.62 : 0.4) * (0.85 + r * 0.3);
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
      for (let kind = 0; kind < 2; kind++) if (g[kind].length) ch.meshes.push(mk(g[kind], geosLo[kind], kind));
      t.chunks.push(ch);
    }
    for (const [key, g] of groupsN) {
      const [i, j] = key.split('_').map(Number);
      const ch: NearChunk = { cx: (i + 0.5) * NEAR, cz: (j + 0.5) * NEAR, meshes: [] };
      for (let kind = 0; kind < 2; kind++) if (g[kind].length) ch.meshes.push(mk(g[kind], geos[kind], kind));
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
    for (const ch of this.near_) {
      const on = Math.hypot(ch.cx - cam[0], ch.cz - cam[2]) - NEAR * 0.71 < hd;
      for (const m of ch.meshes) m.visible = on;
    }
    this.apply(false);
  }

  /** refl = kreslí sa odraz na hladine: bez podrobných modelov, ďaleko polovica stromov */
  apply(refl: boolean): void {
    for (const ch of this.chunks) {
      const f = refl && ch.d > 300 ? ch.f * 0.5 : ch.f;
      for (const m of ch.meshes) { m.visible = f > 0; m.count = Math.ceil(m.userData.total * f); }
    }
    if (refl) for (const ch of this.near_) for (const m of ch.meshes) m.userData.vis = m.visible, (m.visible = false);
    else for (const ch of this.near_) for (const m of ch.meshes) if (m.userData.vis !== undefined) { m.visible = m.userData.vis; m.userData.vis = undefined; }
  }
}
