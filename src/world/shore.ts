import * as THREE from 'three';
import { FOG_GLSL, shared } from '../core/materials';
import { hash } from '../core/math';
import { WL, groundH, maskAt } from './data';
import { PIERS } from '../game/harbors';

/*
 * Breh zblízka: trsy trávy, trstina na čiare vody, kríky a kamene. Rozmiestnenie sa počíta
 * v dlaždiciach 64 m okolo kamery (deterministicky z polohy, výsledok sa pamätá) podľa výšky
 * terénu nad hladinou, masky vody, sklonu a šumu (trsy rastú v skupinách). Kreslí sa
 * inštanciami (jedna geometria na druh), s naším svetlom, hmlou a kývaním vo vetre (uWindT).
 * Ďaleko od kamery sa rastliny plynule zmenšia do stratena, aby neodskakovali.
 */
const CH = 64;
type Inst = number[]; // x, y, z, mierka, otočenie, náhoda, výška, (rezerva)
interface Chunk { g: Inst; b: Inst; s: Inst }

function vnoise(x: number, z: number, sc: number, seed: number): number {
  const fx = x / sc, fz = z / sc, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = hash(i * 7 + seed, j), b = hash(i * 7 + 7 + seed, j), c = hash(i * 7 + seed, j + 1), d = hash(i * 7 + 7 + seed, j + 1);
  return (a * (1 - su) + b * su) * (1 - sv) + (c * (1 - su) + d * su) * sv;
}

/** vzdialenosť bodu od móla (úsečka) mínus polovica šírky */
function nearPier(x: number, z: number): boolean {
  for (const p of PIERS) {
    const [ax, az] = p.a, [bx, bz] = p.b, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < p.w / 2 + 4) return true;
  }
  return false;
}

function genChunk(ci: number, cj: number): Chunk {
  const g: Inst = [], b: Inst = [], s: Inst = [];
  const x0 = ci * CH, z0 = cj * CH;
  // rýchla kontrola: je v dlaždici vôbec breh? (výšky v mriežke 8 m)
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= 8; j++) {
      const h = groundH(x0 + i * 8, z0 + j * 8);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
  if (lo > WL + 6 || hi < WL - 1) return { g, b, s };
  const slope = (x: number, z: number) => Math.hypot(groundH(x + 1, z) - groundH(x - 1, z), groundH(x, z + 1) - groundH(x, z - 1)) / 2;
  // tráva a trstina: mriežka 1,1 m s náhodným posunom
  for (let gx = 0, st = 1.1; gx < CH / st; gx++)
    for (let gz = 0; gz < CH / st; gz++) {
      const k1 = hash(ci * 1000 + gx, cj * 1000 + gz), k2 = hash(cj * 1000 + gz + 17, ci * 1000 + gx);
      const x = x0 + (gx + k1) * st, z = z0 + (gz + k2) * st, h = groundH(x, z), dh = h - WL;
      if (dh < -0.3 || dh > 3.2) continue;
      if (maskAt(x, z) > 0.6 && dh < 0.1) {
        // trstina: v plytkej vode a na čiare vody, v súvislých porastoch
        const rn = vnoise(x, z, 22, 5);
        if (dh > -0.3 && rn > 0.62 && k1 * k2 < 0.6 && !nearPier(x, z)) g.push(x, h - 0.1, z, 0.55 + k2 * 0.3, k1 * 6.28, k2, 2.2 + k1 * 1.2, 1);
        continue;
      }
      if (dh < 0.12) continue;
      const clump = vnoise(x, z, 9, 1) * 0.7 + vnoise(x, z, 3, 2) * 0.5;
      const keep = clump * (1.15 - dh / 3.6);
      if (keep < 0.55 + k1 * 0.25 || slope(x, z) > 1.1 || nearPier(x, z)) continue;
      g.push(x, h - 0.06, z, 0.5 + k2 * 0.45, k1 * 6.28, k2, 0.7 + k1 * 0.6, 0);
    }
  // kríky: mriežka 5 m
  for (let gx = 0, st = 5; gx < CH / st; gx++)
    for (let gz = 0; gz < CH / st; gz++) {
      const k1 = hash(ci * 300 + gx + 91, cj * 300 + gz), k2 = hash(cj * 300 + gz + 33, ci * 300 + gx + 5);
      const x = x0 + (gx + k1) * st, z = z0 + (gz + k2) * st, h = groundH(x, z), dh = h - WL;
      if (dh < 0.6 || dh > 6 || maskAt(x, z) > 0.4) continue;
      if (vnoise(x, z, 30, 3) + k1 * 0.4 < 0.85 || slope(x, z) > 0.9 || nearPier(x, z)) continue;
      b.push(x, h - 0.15, z, 1.3 + k2 * 1.6, k1 * 6.28, k2, 0.75 + k1 * 0.4, 0);
    }
  // kamene: na čiare vody, mriežka 1,6 m
  for (let gx = 0, st = 1.6; gx < CH / st; gx++)
    for (let gz = 0; gz < CH / st; gz++) {
      const k1 = hash(ci * 700 + gx + 3, cj * 700 + gz + 9), k2 = hash(cj * 700 + gz + 1, ci * 700 + gx + 13);
      const x = x0 + (gx + k1) * st, z = z0 + (gz + k2) * st, h = groundH(x, z), dh = h - WL;
      if (dh < -0.5 || dh > 0.9) continue;
      const sn = vnoise(x, z, 14, 4);
      if (sn + k2 * 0.35 < 0.8 || nearPier(x, z)) continue;
      const big = k1 < 0.12 ? 2.2 : 1;
      s.push(x, h - 0.05, z, (0.14 + k2 * 0.3) * big, k1 * 6.28, k2, 0.45 + k1 * 0.4, 0);
    }
  return { g, b, s };
}

// --- textúry z kódu (canvas) ---
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, r: () => number) => void): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  let sd = 12345;
  const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  draw(c, r);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const grassTex = () => canvasTex(128, 256, (c, r) => {
  for (let i = 0; i < 46; i++) {
    const x = 10 + r() * 108, lean = (r() - 0.5) * 70, top = 20 + r() * 150, w = 2 + r() * 3;
    const g = 80 + r() * 55, y = 95 + r() * 60;
    c.fillStyle = `rgb(${Math.round(y * 0.66)},${Math.round(g)},${Math.round(35 + r() * 25)})`;
    c.beginPath();
    c.moveTo(x - w, 256);
    c.quadraticCurveTo(x + lean * 0.3, (top + 256) / 2, x + lean, top);
    c.quadraticCurveTo(x + lean * 0.3 + w * 0.4, (top + 256) / 2, x + w, 256);
    c.fill();
  }
});
const bushTex = () => canvasTex(256, 256, (c, r) => {
  // niekoľko prekrývajúcich sa zhlukov listov (nepravidelný tvar), vnútri a dole tmavšie
  const blobs = [[128, 150, 100], [80 + r() * 30, 175, 65], [170 + r() * 30, 165, 70], [120 + r() * 30, 95, 60]];
  for (let i = 0; i < 1400; i++) {
    const [bx, by, br] = blobs[i % blobs.length];
    const a = r() * 6.283, rr = Math.sqrt(r()), x = bx + Math.cos(a) * rr * br, y = by + Math.sin(a) * rr * br * 0.85;
    if (y > 248 || x < 4 || x > 252 || y < 4) continue;
    const dark = (0.45 + 0.55 * rr * (0.5 + 0.5 * r())) * (1 - 0.35 * (y / 256));
    c.fillStyle = `rgb(${Math.round((45 + r() * 25) * dark)},${Math.round((70 + r() * 40) * dark)},${Math.round((30 + r() * 20) * dark)})`;
    c.beginPath();
    c.ellipse(x, y, 3 + r() * 5, 2 + r() * 3, r() * 3.14, 0, 6.283);
    c.fill();
  }
  c.fillStyle = 'rgb(55,42,30)';
  for (let i = 0; i < 6; i++) c.fillRect(118 + (r() - 0.5) * 40, 215, 3, 41);
});

/** tri skrížené zvislé plôšky (x −0.5…0.5, y 0…1) */
function crossGeo(): THREE.BufferGeometry {
  const P: number[] = [], U: number[] = [], N: number[] = [], I: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3, cx = Math.cos(a), sz = Math.sin(a), b = P.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      P.push((u - 0.5) * cx, v, (u - 0.5) * sz);
      U.push(u, v);
      N.push(-sz, 0, cx);
    }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  return g;
}
/** kameň: zdeformovaný dvadsaťsten, spodok rovný */
function stoneGeo(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.35 * hash(Math.round(x * 50) + 99, Math.round(z * 50) * 3 + Math.round(y * 50));
    p.setXYZ(i, x * k, Math.max(y * k, -0.25), z * k);
  }
  g.computeVertexNormals();
  return g;
}

const VS = /* glsl */ `
attribute vec4 aP; attribute vec4 aR;
uniform vec4 uWindT; uniform float uFar; uniform float uSway;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vRnd; varying float vH;
void main(){
  float d = distance(aP.xz, cameraPosition.xz);
  float s = aP.w * smoothstep(uFar, uFar * 0.7, d);
  if (s <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float c = cos(aR.x), sn = sin(aR.x);
  vec3 p = position * vec3(1.0, aR.z, 1.0);
  vec3 w = aP.xyz + vec3(c * p.x + sn * p.z, p.y, -sn * p.x + c * p.z) * s;
  float ph = aP.x * 0.31 + aP.z * 0.47;
  float sway = uSway * (0.004 * uWindT.z + 0.0007 * uWindT.z * uWindT.z) * (0.6 + 0.4 * sin(uWindT.w * (2.2 + aR.y) + ph));
  w.xz += uWindT.xy * sway * position.y * position.y * s * aR.z;
  vN = vec3(c * normal.x + sn * normal.z, normal.y, -sn * normal.x + c * normal.z);
  vW = w; vUv = uv; vRnd = aR.y; vH = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const FS = /* glsl */ `
uniform sampler2D map; uniform float uHasMap; uniform vec3 uTint; uniform float uFoliage; uniform float uClipY;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb;
varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vRnd; varying float vH;
${FOG_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec4 t = uHasMap > 0.5 ? texture2D(map, vUv) : vec4(1.0);
  if (t.a < 0.45) discard;
  vec3 alb = t.rgb * uTint * (0.8 + 0.4 * vRnd);
  vec3 n = normalize(vN);
  vec3 col;
  if (uFoliage > 0.5) {
    // rastliny: svetlo zhora a presvitanie, spodok tmavší (tieň vo vnútri trsu)
    float ndl = 0.55 + 0.45 * abs(dot(n, uL));
    float ao = 0.45 + 0.55 * vH;
    col = alb * (uSun * uL.y * ndl * 0.85 * ao + mix(uGroundAmb, uSkyAmb, 0.4 + 0.6 * vH) * ao);
  } else {
    float ndl = max(dot(n, uL), 0.0);
    col = alb * (uSun * ndl + mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5));
    col *= 0.75 + 0.25 * smoothstep(${(WL - 0.1).toFixed(2)}, ${(WL + 0.3).toFixed(2)}, vW.y); // mokrá spodná časť
  }
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`;

interface Kind { geo: THREE.InstancedBufferGeometry; mesh: THREE.Mesh; aP: THREE.InstancedBufferAttribute; aR: THREE.InstancedBufferAttribute; cap: number }

export class Shore {
  private cache = new Map<string, Chunk>();
  private key = '';
  private kinds: Kind[] = [];
  private far = { value: 200 };
  readonly root = new THREE.Group();

  constructor(scene: THREE.Scene, private mobile: boolean) {
    const mk = (base: THREE.BufferGeometry, tex: THREE.Texture | null, tint: number[], foliage: boolean, sway: number) => {
      const geo = new THREE.InstancedBufferGeometry().copy(base as THREE.InstancedBufferGeometry);
      const aP = new THREE.InstancedBufferAttribute(new Float32Array(4), 4), aR = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
      geo.setAttribute('aP', aP);
      geo.setAttribute('aR', aR);
      geo.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({
        vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide,
        uniforms: { ...shared, map: { value: tex }, uHasMap: { value: tex ? 1 : 0 }, uTint: { value: new THREE.Vector3(...tint) }, uFoliage: { value: foliage ? 1 : 0 }, uFar: this.far, uSway: { value: sway } },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.kinds.push({ geo, mesh, aP, aR, cap: 1 });
    };
    mk(crossGeo(), grassTex(), [0.85, 0.9, 0.8], true, 1);
    mk(crossGeo(), bushTex(), [0.85, 0.9, 0.85], true, 0.5);
    mk(stoneGeo(), null, [0.3, 0.28, 0.25], false, 0);
    scene.add(this.root);
  }

  /** každý snímok: pri zmene dlaždíc okolo kamery sa poskladajú inštancie */
  update(cam: number[], qK: number): void {
    const R = (this.mobile ? 120 : 210) * Math.max(0.6, qK);
    this.far.value = R;
    const i0 = Math.floor((cam[0] - R) / CH), i1 = Math.floor((cam[0] + R) / CH), j0 = Math.floor((cam[2] - R) / CH), j1 = Math.floor((cam[2] + R) / CH);
    // vysoko nad terénom (vysoký pohľad) sú drobnosti zbytočné
    const tooHigh = cam[1] - WL > R * 0.6;
    const key = tooHigh ? 'x' : [i0, i1, j0, j1].join();
    if (key === this.key) return;
    this.key = key;
    const list: Chunk[] = [];
    if (!tooHigh)
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const cx = Math.max(i * CH, Math.min(cam[0], (i + 1) * CH)), cz = Math.max(j * CH, Math.min(cam[2], (j + 1) * CH));
          if (Math.hypot(cx - cam[0], cz - cam[2]) > R) continue;
          const k = i + '_' + j;
          let c = this.cache.get(k);
          if (!c) {
            c = genChunk(i, j);
            this.cache.set(k, c);
            if (this.cache.size > 400) this.cache.delete(this.cache.keys().next().value!);
          }
          list.push(c);
        }
    (['g', 'b', 's'] as const).forEach((n, ki) => {
      const K = this.kinds[ki], cnt = list.reduce((a, c) => a + c[n].length / 8, 0);
      if (cnt > K.cap) {
        K.cap = Math.ceil(cnt * 1.3);
        K.aP = new THREE.InstancedBufferAttribute(new Float32Array(K.cap * 4), 4);
        K.aR = new THREE.InstancedBufferAttribute(new Float32Array(K.cap * 4), 4);
        K.geo.setAttribute('aP', K.aP);
        K.geo.setAttribute('aR', K.aR);
      }
      const P = K.aP.array as Float32Array, Q = K.aR.array as Float32Array;
      let o = 0;
      for (const c of list) {
        const a = c[n];
        for (let q = 0; q < a.length; q += 8, o += 4) {
          P[o] = a[q]; P[o + 1] = a[q + 1]; P[o + 2] = a[q + 2]; P[o + 3] = a[q + 3];
          Q[o] = a[q + 4]; Q[o + 1] = a[q + 5]; Q[o + 2] = a[q + 6]; Q[o + 3] = a[q + 7];
        }
      }
      K.aP.needsUpdate = K.aR.needsUpdate = true;
      K.geo.instanceCount = cnt;
      K.mesh.visible = cnt > 0;
    });
  }
}
