import * as THREE from 'three';
import { FOG_GLSL, shared } from '../core/materials';
import { cross, dot, hash, hx, mulS, norm, sub } from '../core/math';
import { groundH } from './data';
import buildingsUrl from '../assets/terrain/buildings.json?url';

/*
 * Skutočné budovy: pôdorys a výšky z leteckého laserového skenovania (DMP 1.0 − DMR 5.0, ÚGKK SR),
 * farba strechy z ortofota. Súbor buildings.json pripravuje tools/terrain/buildings.py.
 *  e = výška odkvapu, r = výška hrebeňa [m n. m.], c = farba strechy (sRGB 0..255)
 *  b = obdĺžnik [stred x, stred z, dĺžka, šírka, uhol] – hrebeň pozdĺž dĺžky
 *  p = mnohouholník [[x, z], ...] – plochá strecha vo výške r
 */
interface Rec { e: number; r: number; c: number[]; b?: number[]; p?: number[][] }

const WALLS = ['#eee9df', '#e8e0cc', '#f1ead6', '#dcd7cf', '#e9dfc6', '#d9d2c4', '#efe6d2'].map(hx);
const CHUNK = 800;
/** druh plochy pre shader (aA.x) */
const WALL = 0, TILE = 1, METAL = 2, FLAT = 3;

export interface BuildingChunk { mesh: THREE.Mesh; cx: number; cz: number; r: number }

function roofCol(c: number[]): number[] {
  // ortofoto je tmavšie a menej sýte ako skutočná strecha na slnku
  const m = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.min(1, ((m + (v - m) * 1.25) / 255) * 1.12));
}
/** škridla (červenohnedá) alebo plech (sivý, zelený, modrý, tmavý) podľa farby strechy z ortofota */
const roofKind = (c: number[]) => (c[0] > c[1] * 1.12 && c[0] > c[2] * 1.2 ? TILE : METAL);

/**
 * Staviteľ geometrie budov: okrem polohy, normály a farby nesie každý vrchol
 * aA = (druh plochy, výška terénu pri dome, výška odkvapu, náhodné číslo domu) a
 * aU = (vzdialenosť pozdĺž steny od rohu, dĺžka steny) – z nich shader kreslí okná po podlažiach.
 */
class BB {
  p: number[] = []; n: number[] = []; c: number[] = []; a: number[] = []; u: number[] = [];
  tri(p1: number[], p2: number[], p3: number[], col: number[], ctr: number[], A: number[], us = [0, 0, 0], len = 0) {
    let n = norm(cross(sub(p2, p1), sub(p3, p1)));
    const m = [(p1[0] + p2[0] + p3[0]) / 3 - ctr[0], (p1[1] + p2[1] + p3[1]) / 3 - ctr[1], (p1[2] + p2[2] + p3[2]) / 3 - ctr[2]];
    if (dot(n, m) < 0) n = mulS(n, -1);
    [p1, p2, p3].forEach((q, i) => {
      this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]);
      this.a.push(A[0], A[1], A[2], A[3]); this.u.push(us[i], len);
    });
  }
  /** stena a→b od spodku po odkvap; u ide od 0 po dĺžku steny */
  wall(a: number[], b: number[], bot: number, top: number, col: number[], ctr: number[], A: number[]) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const A0 = [a[0], bot, a[2]], B0 = [b[0], bot, b[2]], B1 = [b[0], top, b[2]], A1 = [a[0], top, a[2]];
    this.tri(A0, B0, B1, col, ctr, A, [0, L, L], L);
    this.tri(A0, B1, A1, col, ctr, A, [0, L, 0], L);
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: number[], ctr: number[], A: number[]) {
    this.tri(a, b, c, col, ctr, A); this.tri(a, c, d, col, ctr, A);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(this.a, 4));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}

function addRect(mb: BB, d: Rec, wall: number[], roof: number[], seed: number) {
  const [cx, cz, L, Wd, a] = d.b!;
  const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  const P = (s: number, t: number, y: number) => [cx + ux * s + vx * t, y, cz + uz * s + vz * t];
  const l = L / 2, w = Wd / 2;
  let g = Infinity;
  for (const [s, t] of [[-l, -w], [l, -w], [l, w], [-l, w], [0, 0]]) g = Math.min(g, groundH(cx + ux * s + vx * t, cz + uz * s + vz * t));
  const bot = g - 1;
  let eD = d.e, rh = d.r - d.e;
  // malé domy, ktoré laser zachytil ako ploché (rovná strecha < 1 m), dostanú šikmú strechu – na Orave je ich väčšina;
  // hrebeň zostane približne v nameranej výške, odkvap klesne (garáže < 50 m² a veľké stavby ostanú ploché)
  const area = L * Wd;
  if (rh < 1.0 && area >= 50 && area < 200 && d.r - g < 9) {
    rh = Math.min(w * 0.9, 3.2);
    eD = d.r - rh * 0.7;
  }
  const e = Math.max(eD, g + 2.6);
  const ctr = [cx, (bot + e) / 2, cz];
  const A = [WALL, g, e, seed];
  const c = [[-l, -w], [l, -w], [l, w], [-l, w]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = c[k], [s1, t1] = c[(k + 1) % 4];
    mb.wall(P(s0, t0, 0), P(s1, t1, 0), bot, e, wall, ctr, A);
  }
  if (rh < 1.0 || area > 1500) {
    mb.quad(P(-l, -w, e), P(l, -w, e), P(l, w, e), P(-l, w, e), roof, [cx, e - 10, cz], [FLAT, g, e, seed]);
    return;
  }
  const R = [roofKind(d.c), g, e, seed];
  const top = e + Math.min(rh, w * 1.6), o = 0.45; // presah strechy
  const ol = l + o, ow = w + o, ey = e - o * (top - e) / w;
  // valbová strecha pri takmer štvorcovom pôdoryse, inak sedlová so štítmi
  const hip = L / Wd < 1.3 ? Math.min(l, w) : 0;
  const rl = Math.max(0, l - hip);
  const rc = [cx, e - 20, cz];
  mb.quad(P(-ol, -ow, ey), P(ol, -ow, ey), P(rl + (hip ? 0 : o), 0, top), P(-rl - (hip ? 0 : o), 0, top), roof, rc, R);
  mb.quad(P(-ol, ow, ey), P(ol, ow, ey), P(rl + (hip ? 0 : o), 0, top), P(-rl - (hip ? 0 : o), 0, top), roof, rc, R);
  if (hip) {
    mb.tri(P(-ol, -ow, ey), P(-ol, ow, ey), P(-rl, 0, top), roof, rc, R);
    mb.tri(P(ol, -ow, ey), P(ol, ow, ey), P(rl, 0, top), roof, rc, R);
  } else {
    // štíty: nad odkvapom shader okná nekreslí
    mb.tri(P(-l, -w, e), P(-l, w, e), P(-l, 0, top), wall, ctr, A, [0, Wd, Wd / 2], Wd);
    mb.tri(P(l, -w, e), P(l, w, e), P(l, 0, top), wall, ctr, A, [0, Wd, Wd / 2], Wd);
  }
}

function addPoly(mb: BB, d: Rec, wall: number[], roof: number[], seed: number) {
  const p = d.p!;
  let g = Infinity, sx = 0, sz = 0;
  for (const q of p) { g = Math.min(g, groundH(q[0], q[1])); sx += q[0] / p.length; sz += q[1] / p.length; }
  const bot = g - 1, top = Math.max(d.r, g + 2.8), ctr = [sx, (bot + top) / 2, sz];
  const A = [WALL, g, top, seed];
  for (let k = 0; k < p.length; k++) {
    const a = p[k], b = p[(k + 1) % p.length];
    mb.wall([a[0], 0, a[1]], [b[0], 0, b[1]], bot, top, wall, ctr, A);
  }
  const tris = THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), []);
  const F = [FLAT, g, top, seed];
  for (const [i, j, k] of tris) mb.tri([p[i][0], top, p[i][1]], [p[j][0], top, p[j][1]], [p[k][0], top, p[k][1]], roof, [sx, top - 10, sz], F);
}

/*
 * Materiál budov: fasáda s oknami po podlažiach (rám, sklo s odrazom oblohy a slnka, večer svetlo v časti okien),
 * sokel, špina pri zemi a tieň pod odkvapom; škridla v radoch, plech s drážkami a leskom, plochá strecha s nerovnosťami.
 * Detaily sa s diaľkou plynulo menia na priemernú farbu (fwidth) – v diaľke nič nebliká.
 */
const VS = /* glsl */ `
attribute vec4 aA; attribute vec2 aU;
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec4 vA; varying vec2 vU;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vC = pow(color, vec3(2.2));
  vW = w.xyz; vA = aA; vU = aU;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec4 vA; varying vec2 vU;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uZen; uniform float uClipY;
${FOG_GLSL}
float hh(vec2 p){ vec3 p3 = fract(vec3(mod(p.xyx, 289.0)) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  float kind = vA.x, seed = vA.w;
  vec3 base = vC, spec = vec3(0.0), emis = vec3(0.0);
  float shin = 0.0, F = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 rd = reflect(-v, n);
  vec3 sky = mix(uFog, uZen * 1.6 + uFog * 0.25, smoothstep(-0.05, 0.6, rd.y));
  float lum = dot(uSkyAmb, vec3(0.333));
  float nightK = smoothstep(0.24, 0.09, lum);          // súmrak, noc, tmavá búrka → svetlá v oknách
  float glassK = 0.0; vec3 glass = vec3(0.0);
  if (kind < 0.5) {
    float h = vW.y - vA.y, eh = vA.z - vA.y, u = vU.x, L = vU.y;
    float fw = max(fwidth(u), fwidth(h));
    float far = smoothstep(0.18, 0.5, fw);             // 0 = zblízka (detail), 1 = ďaleko (priemer)
    // omietka: škvrny a zatečenie, špina pri zemi, sokel, tieň pod presahom strechy
    base *= mix(1.0, 0.88 + 0.16 * vn(vec2(u * 0.6, h * 0.25) + seed * 91.0), 1.0 - far);
    base *= mix(0.8, 1.0, smoothstep(0.4, 1.6, h));
    base = mix(base, vec3(0.13, 0.12, 0.11), (1.0 - smoothstep(0.38, 0.45, h)) * (1.0 - far * 0.5));
    base *= mix(0.72, 1.0, smoothstep(0.0, 0.9, eh - h));
    // okná: podlažia po 2,85 m, okno 1,2 × 1,35 m s parapetom v 0,9 m, rozostup 3,2 m, vycentrované na stene
    const float H = 2.85, S = 3.2;
    float nf = floor((eh - 0.4) / H + 0.25);
    float nw = floor((L - 0.8) / S);
    float fy = (h - 0.3) / H, fi = floor(fy), ly = fract(fy) * H;
    float cu = (u - (L - nw * S) * 0.5) / S, ci = floor(cu), lx = (fract(cu) - 0.5) * S;
    float band = step(0.0, fi) * step(fi, nf - 1.0) * step(1.0, nw) * step(0.0, ci) * step(ci, nw - 1.0) * step(h, eh - 0.3);
    float cell = hh(vec2(ci, fi) + seed * 173.0 + floor(L * 7.0));
    float has = band * step(0.12, cell);
    float ex = abs(lx), ey = abs(ly - 1.55);
    float win = has * step(ex, 0.6) * step(ey, 0.68);
    float pane = has * step(ex, 0.53) * step(ey, 0.61) * step(0.035, abs(lx)) * step(0.035, abs(ly - 1.62));
    float frame = win - pane;
    // v diaľke priemer: ~16 % plochy fasády je sklo
    float cov = band * 0.16;
    float gk = mix(pane, cov, far), fk = mix(frame, cov * 0.25, far);
    base = mix(base, vec3(0.85), fk);
    // sklo: tmavý interiér + odraz oblohy podľa uhla (Fresnel) + odlesk slnka
    float lit = mix(step(cell, 0.5) * step(0.12, cell), 0.38, far) * nightK;
    vec3 inside = vec3(0.012, 0.013, 0.016) * (1.0 + 4.0 * hh(vec2(ci, fi) + 5.3));
    glass = inside + sky * (0.12 + 0.85 * F) + uSun * F * pow(max(dot(rd, uL), 0.0), 400.0) * 40.0;
    glass += vec3(1.0, 0.6, 0.28) * 1.4 * lit * (0.7 + 0.6 * hh(vec2(ci, fi) + 9.1));
    glassK = gk;
  } else if (kind < 2.5) {
    // šikmá strecha: súradnice po spáde (s) a naprieč (t)
    float nxz = max(length(n.xz), 0.05);
    vec2 dd = n.xz / nxz;
    float s = vW.y / nxz, t = dot(vW.xz, vec2(-dd.y, dd.x));
    float age = vn(vW.xz * 0.15 + seed * 40.0);
    if (kind < 1.5) {
      // škridla: rady po 0,33 m s tienistou hranou, škridly 0,24 m posunuté v každom rade
      float rr = s / 0.33, row = floor(rr);
      float tt = t / 0.24 + 0.5 * mod(row, 2.0);
      float fw = fwidth(rr);
      float d = 1.0 - smoothstep(0.35, 0.9, fw);
      float edge = mix(1.0, 0.68 + 0.32 * smoothstep(0.0, 0.22, fract(rr)), d);
      float tone = mix(1.0, 0.86 + 0.28 * hh(vec2(row, floor(tt)) + seed * 31.0), d);
      base *= edge * tone * (0.85 + 0.25 * age);
      shin = 0.08;
    } else {
      // plech: drážky každých 0,5 m po spáde, lesk
      float tt = t / 0.5, fw = fwidth(tt);
      float d = 1.0 - smoothstep(0.3, 0.8, fw);
      float sm = 1.0 - smoothstep(0.0, 0.07, abs(fract(tt) - 0.5) - 0.0);
      base *= mix(1.0, 0.8 + 0.4 * sm, d) * (0.9 + 0.15 * age);
      shin = 0.5;
    }
  } else {
    // plochá strecha: lepenka / štrk, škvrny od vody
    float fw = fwidth(vW.x);
    base *= mix(1.0, 0.85 + 0.25 * vn(vW.xz * 1.7) * vn(vW.xz * 0.21 + 3.0), 1.0 - smoothstep(0.3, 1.0, fw));
  }
  float dif = max(dot(n, uL), 0.0);
  vec3 amb = mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5);
  vec3 col = base * (uSun * dif + amb);
  if (shin > 0.0) {
    float sp = pow(max(dot(rd, uL), 0.0), mix(12.0, 60.0, shin));
    col += uSun * sp * shin * (0.2 + F) * dif * 1.5 + sky * F * shin * 0.6;
  }
  col = mix(col, glass, glassK);
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

function buildingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: { ...shared },
  });
}

export async function buildBuildings(scene: THREE.Scene): Promise<BuildingChunk[]> {
  const data: Rec[] = await (await fetch(buildingsUrl)).json();
  const mat = buildingMaterial();
  const groups = new Map<string, BB>();
  for (let n = 0; n < data.length; n++) {
    const d = data[n];
    const x = d.b ? d.b[0] : d.p![0][0], z = d.b ? d.b[1] : d.p![0][1];
    const key = Math.floor(x / CHUNK) + '_' + Math.floor(z / CHUNK);
    let mb = groups.get(key);
    if (!mb) groups.set(key, (mb = new BB()));
    const wall = WALLS[(hash(n, 7) * WALLS.length) | 0];
    const roof = roofCol(d.c);
    const seed = hash(n, 13);
    if (d.b) addRect(mb, d, wall, roof, seed);
    else addPoly(mb, d, wall, roof, seed);
  }
  const out: BuildingChunk[] = [];
  for (const [key, mb] of groups) {
    const [i, j] = key.split('_').map(Number);
    const mesh = new THREE.Mesh(mb.geometry(), mat);
    scene.add(mesh);
    out.push({ mesh, cx: (i + 0.5) * CHUNK, cz: (j + 0.5) * CHUNK, r: CHUNK * 0.71 });
  }
  return out;
}

export function updateBuildingsLod(ch: BuildingChunk[], cam: number[], qK: number): void {
  for (const c of ch) c.mesh.visible = Math.hypot(c.cx - cam[0], c.cz - cam[2]) - c.r < 9000 * qK;
}
