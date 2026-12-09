import * as THREE from 'three';
import { SmoothBuilder } from '../core/smoothBuilder';
import { ENV_SHADOW_GLSL, manualMesh, setMatrix, shared } from '../core/materials';
import { SHADOW_LAYER, shadowU } from '../render/shadow';
import { LIGHT_GLSL } from './boatMaterials';
import { boatMat } from './boat';
import { MOLES, WL, groundH, moleNear, type Mole } from './data';

/*
 * Sypané mólá – zemný násyp s rovnou korunou, svahy spevnené pravidelne kladenými betónovými panelmi
 * (prefabrikované dosky na štrkovom lôžku, ako na hrádzach a mólach Oravskej priehrady).
 * Tvar (os, koruna, svahy) je v data.ts (`MOLES`) – tu sa z neho vytiahne presná sieť:
 *  - koruna: v strede cesta (asfalt), po bokoch štrk s trávou, na hrane betónový obrubník,
 *  - svahy 1 : 2 až pod hladinu, panely sa kreslia v shaderi (škáry, odtieň každého panelu, mokrý pás pri vode,
 *    riasy pod vodou) – ostré zblízka aj zďaleka, bez textúry,
 *  - zaoblený koniec: panely do vejára.
 * Prístav č. 1: na konci hrádze rozhádzané uvoľnené panely (vlny a ľad ich časom vytrhli).
 * Náhodnosť je z vlastného hashu (nie srnd – poradie generátora sa nesmie meniť).
 */

const hash = (a: number, b: number, s: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

export { onMole } from './data';

const VS = /* glsl */ `
attribute float aZ;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vZ;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vW = w.xyz; vUv = uv; vZ = aZ;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FS = /* glsl */ `
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vZ;
uniform vec2 uPanel; uniform float uWL; uniform float uSeed; uniform vec3 uTone;
${LIGHT_GLSL}
${ENV_SHADOW_GLSL}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  float dist = length(cameraPosition - vW);
  float y = vW.y - uWL;
  float g1 = vn(vW.xz * 0.9), g2 = vn(vW.xz * 4.3 + 7.0), g3 = vn(vW.xz * 17.0);
  vec3 alb; float rough = 0.92;
  if (vZ < 0.5) {
    // cesta: asfalt s jemným zrnom a záplatami
    alb = lin(vec3(0.27, 0.27, 0.27)) * (0.85 + 0.15 * g1 + 0.12 * g3 * (1.0 - smoothstep(20.0, 60.0, dist)));
    alb *= 1.0 - 0.15 * smoothstep(0.55, 0.7, vn(vW.xz * 0.35 + 3.0));
  } else if (vZ < 1.5) {
    // okraj koruny: štrk a tráva
    vec3 gravel = lin(vec3(0.47, 0.45, 0.41)) * (0.8 + 0.3 * g3);
    vec3 grass = lin(vec3(0.27, 0.33, 0.13)) * (0.75 + 0.4 * g2);
    float gr = smoothstep(0.4, 0.6, g2 * 0.55 + g3 * 0.3 + g1 * 0.25 + (vUv.y - 1.5) * 0.1);
    alb = mix(gravel, grass, gr);
    rough = 0.95;
  } else if (vZ < 2.5) {
    // betónový obrubník (spára každé 2 m)
    alb = lin(vec3(0.6, 0.59, 0.56)) * (0.88 + 0.12 * g2);
    float f = fract(vUv.x / 2.0), fw = fwidth(vUv.x / 2.0);
    alb *= 1.0 - 0.45 * (1.0 - smoothstep(0.012, 0.012 + fw * 1.5, min(f, 1.0 - f)));
  } else {
    // svah: betónové panely v pravidelnej mriežke
    vec2 q = vUv / uPanel, id = floor(q), f = fract(q), fw = fwidth(q);
    vec2 jw = 0.022 / uPanel;
    vec2 e = min(f, 1.0 - f);
    float jx = 1.0 - smoothstep(jw.x, jw.x + fw.x * 1.5, e.x), jy = 1.0 - smoothstep(jw.y, jw.y + fw.y * 1.5, e.y);
    float joint = max(jx, jy) * (1.0 - smoothstep(0.25, 0.6, max(fw.x, fw.y)));
    float r = h21(id), r2 = h21(id + 17.3), r3 = h21(id + 41.9);
    // každý panel trochu sadnutý/naklonený → iný odtieň na slnku
    n = normalize(n + vec3(r3 - 0.5, 0.0, r2 - 0.5) * 0.09);
    vec3 conc = uTone * (0.8 + 0.26 * r) * (0.85 + 0.15 * g2 + 0.08 * g3) * (0.9 + 0.12 * vn(vUv * 1.7 + 11.0));
    // šmuhy stekajúce po svahu, tmavšie okraje panelov (sadnuté, zašpinené)
    conc *= 1.0 - 0.12 * smoothstep(0.6, 0.9, vn(vec2(vUv.x * 2.2, vUv.y * 0.25) + 5.0));
    float rim = smoothstep(0.0, 0.18, min(e.x * uPanel.x, e.y * uPanel.y));
    conc *= 0.9 + 0.1 * rim;
    if (r2 < 0.1) conc *= 0.82;                  // občas tmavší (vymenený) panel
    vec3 jc = conc * 0.45;
    if (y > 0.4) jc = mix(jc, lin(vec3(0.24, 0.31, 0.12)), smoothstep(0.35, 0.65, g2));   // tráva v škárach
    alb = mix(conc, jc, joint * 0.85);
    // lišajník/mach vyššie na svahu
    alb = mix(alb, lin(vec3(0.3, 0.33, 0.2)), 0.25 * smoothstep(0.6, 0.85, g1) * smoothstep(0.6, 1.5, y));
  }
  // mokrý pás pri hladine a riasy pod vodou (vlny)
  float wet = 1.0 - smoothstep(0.05, 0.45 + 0.15 * g2, y);
  alb = mix(alb, alb * lin(vec3(0.55, 0.55, 0.48)), wet * (vZ > 2.5 ? 1.0 : 0.6));
  alb = mix(alb, lin(vec3(0.16, 0.19, 0.1)), smoothstep(0.0, -0.5, y) * 0.6 * (0.6 + 0.4 * g1));
  if (y < 0.3 && vZ > 2.5) rough = mix(rough, 0.45, wet * 0.7);
  float sh = shadowAt(vW + n * 0.05, 0.0015) * envShadow(vW + n * 0.1);
  vec3 col = shade(alb, rough, 0.0, n, v, sh);
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

function moleMaterial(panel: [number, number], tone: number[], seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    side: THREE.DoubleSide,
    uniforms: {
      ...shared, ...shadowU,
      uPanel: { value: new THREE.Vector2(...panel) }, uWL: { value: WL }, uSeed: { value: seed },
      uTone: { value: new THREE.Vector3(...tone.map((c) => Math.pow(c, 2.2))) },
    },
  });
}

interface Look { panel: [number, number]; tone: number[]; loose: number; seed: number }
/** vzhľad mól: panely [pozdĺž, po svahu] v m, odtieň betónu, počet rozhádzaných panelov na konci */
const LOOK: Look[] = [
  { panel: [2.0, 1.5], tone: [0.53, 0.52, 0.49], loose: 0, seed: 3.1 },  // Prístav č. 2: veľké dosky
  { panel: [1.2, 0.8], tone: [0.47, 0.46, 0.42], loose: 12, seed: 7.7 }, // Prístav č. 1: menšie tmavšie panely
];

/** profil priečneho rezu: úseky [d0, h0, d1, h1, zóna] (d od osi, h nad korunou) */
function profile(m: Mole, H: number): number[][] {
  const D = m.def, dt = D.cw + (H - WL + D.toe) * D.slope, k = 0.07, cb = D.cw - 0.45;
  const P: number[][] = [];
  if (D.pw > 0) P.push([0, 0.02, D.pw / 2, 0.02, 0]);
  P.push([D.pw / 2, 0, cb, 0, 1], [cb, 0, cb, k, 2], [cb, k, D.cw, k, 2], [D.cw, k, dt, k - (dt - D.cw) / D.slope, 3]);
  return P;
}

interface Frame { c: [number, number]; o: number[]; u: number; H: number }

function buildMoleMesh(m: Mole, look: Look): THREE.Mesh {
  const D = m.def, P = m.P, N = P.length, [ox, oz] = P[0];
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], zn: number[] = [], idx: number[] = [];
  const sl = Math.sqrt(1 + 1 / (D.slope * D.slope));
  // jeden „pás“: rámce (stred, smer von, u, výška koruny) × úseky profilu
  const strip = (fr: Frame[]) => {
    const segs = profile(m, fr[0].H).length;
    for (let si = 0; si < segs; si++) {
      const base = pos.length / 3;
      for (const f of fr) {
        const sg = profile(m, f.H)[si];
        for (const e of [0, 1]) {
          const d = sg[e * 2], h = f.H - WL + sg[e * 2 + 1];
          pos.push(f.c[0] + f.o[0] * d - ox, h, f.c[1] + f.o[1] * d - oz);
          nrm.push(0, 0, 0);
          uv.push(f.u, sg[4] === 3 ? (d - D.cw) * sl : d);
          zn.push(sg[4]);
        }
      }
      for (let i = 0; i < fr.length - 1; i++) {
        const a = base + i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  };
  const tan = (i: number) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (const side of [1, -1]) {
    const fr: Frame[] = [];
    for (let i = m.i0; i < N; i++) {
      const t = tan(i);
      fr.push({ c: P[i], o: [-t[1] * side, t[0] * side], u: m.S[i], H: m.H[i] });
    }
    strip(fr);
  }
  // zaoblený koniec: vejár (panely do lichobežníka)
  const t = tan(N - 1), nL = [-t[1], t[0]], Rm = D.cw + 2, K = 18, fr: Frame[] = [];
  for (let k = 0; k <= K; k++) {
    const a = (Math.PI * k) / K;
    fr.push({ c: P[N - 1], o: [nL[0] * Math.cos(a) + t[0] * Math.sin(a), nL[1] * Math.cos(a) + t[1] * Math.sin(a)], u: m.L + a * Rm, H: m.H[N - 1] });
  }
  strip(fr);
  // normály (trojuholník smerom nahor, zvislá stena obrubníka von od osi), sčítané vo vrcholoch
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const A = pos.slice(a * 3, a * 3 + 3), B = pos.slice(b * 3, b * 3 + 3), C = pos.slice(c * 3, c * 3 + 3);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const ln = Math.hypot(n[0], n[1], n[2]);
    if (ln < 1e-9) continue;
    const mx = (A[0] + B[0] + C[0]) / 3 + ox, mz = (A[2] + B[2] + C[2]) / 3 + oz, q = moleNear(m, mx, mz);
    let out = [0, 0];
    if (q) { const p = P[q.i]; out = [mx - p[0], mz - p[1]]; }
    if (n[1] / ln < -1e-4 || (Math.abs(n[1] / ln) <= 1e-4 && n[0] * out[0] + n[2] * out[1] < 0)) { n = n.map((x) => -x); idx[i + 1] = c; idx[i + 2] = b; }
    for (const vi of [a, b, c]) for (let k = 0; k < 3; k++) nrm[vi * 3 + k] += n[k];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.normalizeNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aZ', new THREE.Float32BufferAttribute(zn, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = manualMesh(g, moleMaterial(look.panel, look.tone, look.seed));
  setMatrix(mesh, [ox, WL, oz], [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  mesh.layers.enable(SHADOW_LAYER);
  return mesh;
}

/** otočený kváder (uvoľnený panel) */
function slab(sb: SmoothBuilder, c: number[], s: number[], yaw: number, tilt: number, roll: number, col: number[]) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll);
  const Pt = (x: number, y: number, z: number) => {
    const x1 = x * cr - y * sr, y1 = x * sr + y * cr;
    const y2 = y1 * ct - z * st, z2 = y1 * st + z * ct;
    return [c[0] + x1 * cy - z2 * sy, c[1] + y2, c[2] + x1 * sy + z2 * cy];
  };
  const [a, b, d] = [s[0] / 2, s[1] / 2, s[2] / 2];
  const v = [Pt(-a, -b, -d), Pt(a, -b, -d), Pt(a, b, -d), Pt(-a, b, -d), Pt(-a, -b, d), Pt(a, -b, d), Pt(a, b, d), Pt(-a, b, d)];
  const F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  for (const f of F) {
    const q = f.map((i) => v[i]), mid = q.reduce((o, p) => [o[0] + p[0] / 4, o[1] + p[1] / 4, o[2] + p[2] / 4], [0, 0, 0]);
    sb.quad(q[0], q[1], q[2], q[3], { c: col, r: 0.9 }, [mid[0] - c[0], mid[1] - c[1], mid[2] - c[2]]);
  }
}

export function buildMoles(scene: THREE.Scene): void {
  MOLES.forEach((m, mi) => {
    const look = LOOK[mi] ?? LOOK[0];
    scene.add(buildMoleMesh(m, look));
    if (!look.loose) return;
    // rozhádzané panely okolo konca: ležia nakrivo na svahu a v plytčine, niektoré čiastočne pod vodou
    const sb = new SmoothBuilder(), e = m.P[m.P.length - 1], [ox, oz] = e;
    for (let k = 0, placed = 0; k < look.loose * 8 && placed < look.loose; k++) {
      const a = hash(k, 3, mi) * Math.PI * 2, rr = m.def.cw + hash(k, 5, mi) * 9;
      const x = e[0] + Math.cos(a) * rr, z = e[1] + Math.sin(a) * rr, h = groundH(x, z) - WL;
      const q = moleNear(m, x, z);
      if (h < -0.35 || h > 0.7 || !q || q.s < m.L - 12) continue;
      const w = look.panel[0] * (0.9 + hash(k, 7, mi) * 0.2), g0 = (h < 0.3 ? 0.3 : 0.38) + hash(k, 9, mi) * 0.08;
      slab(sb, [x - ox, h + 0.02, z - oz], [w, 0.16, look.panel[1] * (0.9 + hash(k, 8, mi) * 0.2)], hash(k, 11, mi) * 3,
        (hash(k, 13, mi) - 0.5) * 0.5, (hash(k, 15, mi) - 0.5) * 0.4, [g0, g0 - 0.01, g0 - 0.04]);
      placed++;
    }
    const mesh = manualMesh(sb.geometry(), boatMat());
    mesh.layers.enable(SHADOW_LAYER);
    setMatrix(mesh, [ox, WL, oz], [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    scene.add(mesh);
  });
}
