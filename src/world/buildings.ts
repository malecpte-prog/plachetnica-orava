import * as THREE from 'three';
import { ENV_SHADOW_LAYER } from '../render/shadow';
import churchDetUrl from '../assets/terrain/church_detail.webp?url';
import { AMB_GLSL, ENV_GLSL, ENV_SHADOW_GLSL, FOG_GLSL, shared } from '../core/materials';
import { cross, dot, hash, hx, mulS, norm, sub } from '../core/math';
import { LM, groundH, maskAt } from './data';
import { INTAKE } from './dam';
import { solidPoly, solidRect } from '../game/solids';
import buildingsUrl from '../assets/terrain/buildings.json?url';

/*
 * Skutočné budovy: pôdorys a výšky z leteckého laserového skenovania (DMP 1.0 − DMR 5.0, ÚGKK SR),
 * farba strechy z ortofota. Súbor buildings.json pripravuje tools/terrain/buildings.py.
 *  e = výška odkvapu, r = výška hrebeňa [m n. m.], c = farba strechy (sRGB 0..255)
 *  b = obdĺžnik [stred x, stred z, dĺžka, šírka, uhol] – hrebeň pozdĺž dĺžky
 *  p = mnohouholník [[x, z], ...] – plochá strecha vo výške r
 */
interface Rec { e: number; r: number; c: number[]; b?: number[]; p?: number[][] }

/*
 * Fasády (sRGB): omietky rodinných domov v pastelových farbách (nie biele – skutočná omietka odráža ~50–70 % svetla),
 * drevenice (tmavé zrubové steny, biele okná – typické pre Oravu), paneláky (svetlé, s farebnými parapetmi a balkónmi).
 */
const PLASTER = ['#e2d3b0', '#e6c98f', '#d8c2a2', '#d7b39b', '#c9d0b4', '#c3cacd', '#ddcabd', '#ecdcb4', '#c6b59c', '#b8b0a4', '#e0c7a0', '#cdbfa8', '#d4a98c', '#bfc6b0'].map(hx);
const WOOD = ['#5e4130', '#6b4a33', '#55392a', '#73523a'].map(hx);
// dosky štítov a chát (morené smrekové drevo: medová, orechová, tmavá, sivozelená chata)
const BOARDC = ['#8a5c34', '#7a4e2c', '#5b3a24', '#94693e', '#4f4a3c'].map(hx);
const BLOCK = ['#d6cfc2', '#cdc6b8', '#ddd2bb', '#c9c9c4', '#d9cdb5'].map(hx);
const ACCENT = ['#c4674a', '#d9a23e', '#6f9a66', '#5d84a6', '#b4596c', '#d8be5a', '#8a6fa6', '#4f9a96'].map(hx);
const CHIMNEY = ['#8a4c3a', '#7a7470', '#a8a094'].map(hx);
const CHUNK = 800;
/** druh plochy pre shader (aA.x) */
const WALL = 0, TILE = 1, METAL = 2, FLAT = 3, PLAIN = 4, SHINGLE = 5; // SHINGLE = šindeľ (kostol na Slanickom ostrove)
/** štýl steny (aU.w = štýl·2 + štít) */
const HOUSE = 0, LOG = 1, BLOCKS = 2, CHURCH = 3, IND = 4, BOARD = 5; // BOARD = zvislé dosky
/** mriežka okien – rovnaká v shaderi (H, S) */
const FH = 2.85, WS = 3.2;

export interface BuildingChunk { mesh: THREE.Mesh; cx: number; cz: number; r: number }

const pick = <T>(a: T[], r: number): T => a[Math.min(a.length - 1, (r * a.length) | 0)];
/** má panelák balkóny a na ktorých stĺpcoch okien (rovnaký vzorec v shaderi) */
/** dĺžky a výšky pre mriežku okien zaokrúhlené na 1/16 m – v shaderi sa po interpolácii zaokrúhlia rovnako
 *  (inak počet okien na hranici preskakuje pixel od pixla) */
const q16 = (x: number) => Math.round(x * 16) / 16;
const hasBal = (seed: number) => seed % 10 >= 3;
const balPar = (seed: number) => Math.floor(seed / 10) % 2;

function roofCol(c: number[]): number[] {
  // ortofoto je tmavšie a menej sýte ako skutočná strecha na slnku
  const m = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.min(1, ((m + (v - m) * 1.25) / 255) * 1.05));
}
/** škridla (červenohnedá) alebo plech (sivý, zelený, modrý, tmavý) podľa farby strechy z ortofota */
const roofKind = (c: number[]) => (c[0] > c[1] * 1.12 && c[0] > c[2] * 1.2 ? TILE : METAL);

/**
 * Staviteľ geometrie budov: okrem polohy, normály a farby nesie každý vrchol
 * aA = (druh plochy, výška terénu pri dome, výška odkvapu, číslo domu 0..999) a
 * aU = (poloha pozdĺž steny od rohu, dĺžka steny, poloha dverí / výška štítu, štýl·2 + štít) – z nich shader kreslí okná.
 */
class BB {
  p: number[] = []; n: number[] = []; c: number[] = []; a: number[] = []; u: number[] = [];
  tri(p1: number[], p2: number[], p3: number[], col: number[], ctr: number[], A: number[], us = [0, 0, 0], U = [0, -1, 0]) {
    let n = norm(cross(sub(p2, p1), sub(p3, p1)));
    const m = [(p1[0] + p2[0] + p3[0]) / 3 - ctr[0], (p1[1] + p2[1] + p3[1]) / 3 - ctr[1], (p1[2] + p2[2] + p3[2]) / 3 - ctr[2]];
    if (dot(n, m) < 0) n = mulS(n, -1);
    [p1, p2, p3].forEach((q, i) => {
      this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]);
      this.a.push(A[0], A[1], A[2], A[3]); this.u.push(us[i], U[0], U[1], U[2]);
    });
  }
  /** stena a→b od spodku po odkvap; u ide od 0 po dĺžku steny; door = poloha dverí na stene (−1 = bez) */
  wall(a: number[], b: number[], bot: number, top: number, col: number[], ctr: number[], A: number[], style: number, door = -1) {
    const L = q16(Math.hypot(b[0] - a[0], b[2] - a[2]));
    const A0 = [a[0], bot, a[2]], B0 = [b[0], bot, b[2]], B1 = [b[0], top, b[2]], A1 = [a[0], top, a[2]];
    const U = [L, door, style * 2];
    this.tri(A0, B0, B1, col, ctr, A, [0, L, L], U);
    this.tri(A0, B1, A1, col, ctr, A, [0, L, 0], U);
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: number[], ctr: number[], A: number[]) {
    this.tri(a, b, c, col, ctr, A); this.tri(a, c, d, col, ctr, A);
  }
  /** kváder s osami u (pozdĺž), o (von), výška – balkóny, komíny */
  box(o: number[], du: number[], dn: number[], hu: number, hn: number, y0: number, y1: number, col: number[], A: number[], top = true) {
    const P = (s: number, t: number, y: number) => [o[0] + du[0] * s + dn[0] * t, y, o[2] + du[2] * s + dn[2] * t];
    const ctr = [o[0] + dn[0] * hn, (y0 + y1) / 2, o[2] + dn[2] * hn];
    const c = [[-hu, 0], [hu, 0], [hu, 2 * hn], [-hu, 2 * hn]];
    for (let k = 0; k < 4; k++) {
      const [s0, t0] = c[k], [s1, t1] = c[(k + 1) % 4];
      this.quad(P(s0, t0, y0), P(s1, t1, y0), P(s1, t1, y1), P(s0, t0, y1), col, ctr, A);
    }
    if (top) this.quad(P(-hu, 0, y1), P(hu, 0, y1), P(hu, 2 * hn, y1), P(-hu, 2 * hn, y1), col, ctr, A);
    this.quad(P(-hu, 0, y0), P(hu, 0, y0), P(hu, 2 * hn, y0), P(-hu, 2 * hn, y0), col, ctr, A);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(this.a, 4));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 4));
    return g;
  }
}

/** balkóny paneláka na stene a→b (vonkajšia strana = od stredu domu); rovnaká mriežka ako okná v shaderi */
function balconies(mb: BB, a: number[], b: number[], ctr: number[], g: number, e: number, seed: number) {
  const L = q16(Math.hypot(b[0] - a[0], b[2] - a[2]));
  if (L <= 12 || !hasBal(seed)) return;
  const du = [(b[0] - a[0]) / L, 0, (b[2] - a[2]) / L];
  let dn = [-du[2], 0, du[0]];
  const mx = (a[0] + b[0]) / 2 - ctr[0], mz = (a[2] + b[2]) / 2 - ctr[2];
  if (dn[0] * mx + dn[2] * mz < 0) dn = mulS(dn, -1);
  const nf = Math.floor((q16(e - g) - 0.4) / FH + 0.25), nw = Math.floor((L - 0.8) / WS), off = (L - nw * WS) / 2;
  const par = balPar(seed);
  const slab = [0.62, 0.61, 0.58], rail = pick(ACCENT, hash(seed, 5)), A = [PLAIN, g, e, seed];
  const railC = hash(seed, 9) < 0.5 ? rail : [0.82, 0.8, 0.76];
  for (let fi = 1; fi < nf; fi++) {
    const y0 = g + 0.3 + fi * FH - 0.12;
    for (let ci = 0; ci < nw; ci++) {
      if (ci % 2 !== par) continue;
      const uc = off + (ci + 0.5) * WS;
      const o = [a[0] + du[0] * uc + dn[0] * 0.02, 0, a[2] + du[2] * uc + dn[2] * 0.02];
      mb.box(o, du, dn, 1.35, 0.55, y0, y0 + 0.16, slab, A); // doska
      // zábradlie: predná a bočné steny (bez vrchu)
      const P = (s: number, t: number, y: number) => [o[0] + du[0] * s + dn[0] * t, y, o[2] + du[2] * s + dn[2] * t];
      const c2 = [o[0] + dn[0] * 0.5, y0 + 0.5, o[2] + dn[2] * 0.5];
      const yt = y0 + 1.15;
      mb.quad(P(-1.35, 1.1, y0 + 0.16), P(1.35, 1.1, y0 + 0.16), P(1.35, 1.1, yt), P(-1.35, 1.1, yt), railC, [c2[0] - dn[0] * 2, c2[1], c2[2] - dn[2] * 2], A);
      mb.quad(P(-1.35, 0, y0 + 0.16), P(-1.35, 1.1, y0 + 0.16), P(-1.35, 1.1, yt), P(-1.35, 0, yt), railC, [c2[0] + du[0] * 2, c2[1], c2[2] + du[2] * 2], A);
      mb.quad(P(1.35, 0, y0 + 0.16), P(1.35, 1.1, y0 + 0.16), P(1.35, 1.1, yt), P(1.35, 0, yt), railC, [c2[0] - du[0] * 2, c2[1], c2[2] - du[2] * 2], A);
    }
  }
}

/** je dom pri jazere (do ~350 m od vody)? */
function nearLake(x: number, z: number): boolean {
  for (const r of [40, 120, 220, 350])
    for (let k = 0; k < 8; k++) if (maskAt(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r) > 0.6) return true;
  return false;
}

interface Kit { chata?: boolean; halfHip?: boolean; boardGable?: boolean; balcony?: boolean; dormers?: boolean; porch?: boolean; posts?: boolean }
/**
 * Súprava oravských domov – typ podľa pôdorysu, výšky odkvapu a sklonu nameranej strechy (výšky a poloha ostávajú
 * skutočné): 1 drevenica s podlomenicou, 2 rekreačná chata z dosiek, 3 dom s dreveným štítom a balkónom,
 * 4 dom s vikiermi, 5 dom s polvalbou, 6 „kocka“ (valba) so stieškou nad vchodom, 7 bungalov, 8 dom s krytým vchodom na stĺpikoch.
 */
function houseKit(x: number, z: number, L: number, Wd: number, eh: number, rh: number, style: number, seed: number): Kit | null {
  if (!nearLake(x, z)) return null;
  const r = hash(seed, 20), area = L * Wd, steep = rh / (Wd / 2) > 0.75, hipped = L / Wd < 1.3;
  if (style === LOG) return { halfHip: true, boardGable: true, porch: r < 0.4 };                    // 1
  if (area < 80 && eh < 4.2 && steep && r < 0.6) return { chata: true, porch: r < 0.25 };          // 2
  if (hipped) return eh > 5 ? { porch: r < 0.7 } : { posts: r < 0.45, porch: r >= 0.45 && r < 0.8 }; // 6, 7
  if (r < 0.25) return { boardGable: true, balcony: true, porch: hash(seed, 24) < 0.4 };          // 3
  if (r < 0.5 && rh > 2.3) return { dormers: true, boardGable: hash(seed, 24) < 0.4 };              // 4
  if (r < 0.75) return { halfHip: true, boardGable: hash(seed, 24) < 0.35, porch: hash(seed, 25) < 0.5 }; // 5
  return { posts: true, boardGable: hash(seed, 24) < 0.5 };                                       // 8
}

type PFn = (s: number, t: number, y: number) => number[];
/** stieška nad vchodom (pultová strieška) – s posts kryté zápražie na dvoch stĺpikoch */
function porch(mb: BB, P: PFn, s: number, t: number, g: number, e: number, roof: number[], posts: boolean, seed: number) {
  const hw = posts ? 1.6 : 1.1, dp = posts ? 2.2 : 1.1, y0 = Math.min(g + 2.95, e - 0.15), y1 = y0 - (posts ? 0.55 : 0.3);
  const R = [PLAIN, g, e, seed], c0 = P(s, t + 3, y0 - 10);
  mb.quad(P(s - hw, t, y0), P(s + hw, t, y0), P(s + hw, t - dp, y1), P(s - hw, t - dp, y1), roof, c0, R);
  mb.quad(P(s - hw, t, y0 + 0.12), P(s + hw, t, y0 + 0.12), P(s + hw, t - dp, y1 + 0.12), P(s - hw, t - dp, y1 + 0.12), roof, P(s, t + 3, y0 + 10), R);
  const wd = pick(BOARDC, hash(seed, 26));
  mb.quad(P(s - hw, t - dp, y1), P(s + hw, t - dp, y1), P(s + hw, t - dp, y1 + 0.12), P(s - hw, t - dp, y1 + 0.12), wd, P(s, t + 3, y1), R);
  if (posts) for (const sg of [-1, 1]) {
    const o = P(s + sg * (hw - 0.15), t - dp + 0.15, 0), du = sub(P(1, 0, 0), P(0, 0, 0)), dn = sub(P(0, 1, 0), P(0, 0, 0));
    mb.box(o, du, dn, 0.07, 0.07, g - 0.2, y1, wd, R);
  }
}

/** balkón na štíte (+u strana) v úrovni podkrovia: doska a drevené zábradlie */
function gableBalcony(mb: BB, P: PFn, l: number, hw: number, e: number, g: number, wd: number[], seed: number) {
  const A = [PLAIN, g, e, seed], dp = 1.2, y0 = e - 0.1, y1 = y0 + 0.16, yt = y1 + 1.0;
  const c0 = P(l - 3, 0, y0);
  mb.quad(P(l, -hw, y1), P(l + dp, -hw, y1), P(l + dp, hw, y1), P(l, hw, y1), wd, P(l + dp / 2, 0, y1 - 5), A);
  mb.quad(P(l, -hw, y0), P(l + dp, -hw, y0), P(l + dp, hw, y0), P(l, hw, y0), wd, P(l + dp / 2, 0, y0 + 5), A);
  mb.quad(P(l + dp, -hw, y0), P(l + dp, hw, y0), P(l + dp, hw, yt), P(l + dp, -hw, yt), wd, c0, A);
  mb.quad(P(l, -hw, y0), P(l + dp, -hw, y0), P(l + dp, -hw, yt), P(l, -hw, yt), wd, P(l + dp / 2, 3, y0), A);
  mb.quad(P(l, hw, y0), P(l + dp, hw, y0), P(l + dp, hw, yt), P(l, hw, yt), wd, P(l + dp / 2, -3, y0), A);
}

/** pultové vikiere na prednej strane strechy (t = −w): čelo s oknom, bočnice, strieška */
function dormers(mb: BB, P: PFn, l: number, w: number, e: number, top: number, g: number, wallC: number[], wallS: number, roof: number[], R: number[], n: number, seed: number) {
  const ry = (t: number) => top - (top - e) * Math.abs(t) / w;   // výška strechy nad bodom t
  const t0 = -w + 0.5, yb = ry(t0), yt = yb + Math.min(1.75, top - 0.6 - yb);
  if (yt - yb < 1.5) return;
  const t1 = -w * (top - yt - 0.4) / (top - e);                   // kde strieška vikiera dosadne na strechu
  const dw = 4.0;
  for (let i = 0; i < n; i++) {
    const sc = n === 1 ? (hash(seed, 27) - 0.5) * Math.max(0, l - 2.5) : (i === 0 ? -1 : 1) * l * 0.45;
    const gd = yb - 1.12, A = [WALL, gd, gd + 2.9, seed], ctrD = P(sc, t0 + 3, yb);
    mb.wall(P(sc - dw / 2, t0, 0), P(sc + dw / 2, t0, 0), yb - 0.05, yt, wallC, ctrD, A, wallS);
    const Pl = [PLAIN, g, e, seed];
    for (const sg of [-1, 1]) {
      const x = sc + sg * dw / 2;
      mb.tri(P(x, t0, yb - 0.05), P(x, t0, yt), P(x, t1, yt + 0.4), wallC, P(sc, t0, yb), Pl);
    }
    const o = 0.25;
    mb.quad(P(sc - dw / 2 - o, t0 - o, yt - 0.05), P(sc + dw / 2 + o, t0 - o, yt - 0.05), P(sc + dw / 2 + o, t1, yt + 0.42), P(sc - dw / 2 - o, t1, yt + 0.42), roof, P(sc, t0 + 1, yt - 10), R);
  }
}

/** force = pevný štýl, farba steny a výška terénu (budovy pri hrádzi) */
function addRect(mb: BB, d: Rec, seed: number, force?: { style: number; wall: number[]; g?: number }) {
  const [cx, cz, L, Wd, a] = d.b!;
  const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  const P = (s: number, t: number, y: number) => [cx + ux * s + vx * t, y, cz + uz * s + vz * t];
  const l = L / 2, w = Wd / 2;
  let g = Infinity;
  for (const [s, t] of [[-l, -w], [l, -w], [l, w], [-l, w], [0, 0]]) g = Math.min(g, groundH(cx + ux * s + vx * t, cz + uz * s + vz * t));
  if (force?.g !== undefined) g = force.g;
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
  const tall = e - g >= 8.5 && area >= 150;
  const style = force ? force.style : tall ? BLOCKS : area < 140 && e - g < 6.5 && hash(seed, 3) < 0.12 ? LOG : HOUSE;
  const wall = force ? force.wall : style === BLOCKS ? pick(BLOCK, hash(seed, 1)) : style === LOG ? pick(WOOD, hash(seed, 1)) : pick(PLASTER, hash(seed, 1));
  const roof = roofCol(d.c);
  const ctr = [cx, (bot + e) / 2, cz];
  const A = [WALL, g, e, seed];
  const c = [[-l, -w], [l, -w], [l, w], [-l, w]];
  // súprava oravských domov (len malé domy pri vode – tie, ktoré je vidieť z lode)
  const kit = !force && style !== BLOCKS && rh >= 1.0 && area < 260 && e - g < 7.5 ? houseKit(cx, cz, L, Wd, e - g, rh, style, seed) : null;
  let wallC = wall, wallS = style;
  if (kit?.chata) { wallS = BOARD; wallC = pick(BOARDC, hash(seed, 22)); }
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = c[k], [s1, t1] = c[(k + 1) % 4];
    // dvere na prvej dlhej stene
    const door = k === 0 && L > 4 ? (style === BLOCKS ? L / 2 : L * (0.25 + 0.5 * hash(seed, 4))) : -1;
    mb.wall(P(s0, t0, 0), P(s1, t1, 0), bot, e, wallC, ctr, A, wallS, door);
    if (style === BLOCKS && (k === 0 || k === 2)) balconies(mb, P(s0, t0, 0), P(s1, t1, 0), ctr, g, e, seed);
    if (k === 0 && door >= 0 && kit && (kit.porch || kit.posts)) porch(mb, P, -l + door, -w, g, e, roof, !!kit.posts, seed);
  }
  if (rh < 1.0 || area > 1500) {
    mb.quad(P(-l, -w, e), P(l, -w, e), P(l, w, e), P(-l, w, e), roof, [cx, e - 10, cz], [FLAT, g, e, seed]);
    // atika plochej strechy
    if (style === BLOCKS) for (let k = 0; k < 4; k++) {
      const [s0, t0] = c[k], [s1, t1] = c[(k + 1) % 4];
      mb.quad(P(s0, t0, e), P(s1, t1, e), P(s1, t1, e + 0.6), P(s0, t0, e + 0.6), wall, [cx, e - 30, cz], [PLAIN, g, e, seed]);
    }
    return;
  }
  const R = [roofKind(d.c), g, e, seed];
  const top = e + Math.min(rh, w * 1.6), o = 0.45; // presah strechy
  const ol = l + o, ow = w + o, ey = e - o * (top - e) / w;
  // valbová strecha pri takmer štvorcovom pôdoryse, inak sedlová so štítmi
  const hip = L / Wd < 1.3 ? Math.min(l, w) : 0;
  const rl = Math.max(0, l - hip);
  const rc = [cx, e - 20, cz];
  // polvalba (podlomenica): štít končí vo výške fk, nad ním malá valba až po hrebeň
  const half = !hip && kit?.halfHip && top - e > 3.4;
  if (half) {
    const fk = 0.66, hw = w * (1 - fk), yk = e + (top - e) * fk, rr = ol - hw;
    for (const sg of [-1, 1]) {
      const E1 = P(-ol, sg * ow, ey), E2 = P(ol, sg * ow, ey), K1 = P(-ol, sg * hw, yk), K2 = P(ol, sg * hw, yk), R1 = P(-rr, 0, top), R2 = P(rr, 0, top);
      mb.tri(E1, E2, K2, roof, rc, R); mb.tri(E1, K2, K1, roof, rc, R); mb.tri(K1, K2, R2, roof, rc, R); mb.tri(K1, R2, R1, roof, rc, R);
      mb.tri(P(sg * ol, -hw, yk), P(sg * ol, hw, yk), P(sg * rr, 0, top), roof, rc, R);
    }
  } else {
    mb.quad(P(-ol, -ow, ey), P(ol, -ow, ey), P(rl + (hip ? 0 : o), 0, top), P(-rl - (hip ? 0 : o), 0, top), roof, rc, R);
    mb.quad(P(-ol, ow, ey), P(ol, ow, ey), P(rl + (hip ? 0 : o), 0, top), P(-rl - (hip ? 0 : o), 0, top), roof, rc, R);
  }
  if (hip) {
    mb.tri(P(-ol, -ow, ey), P(-ol, ow, ey), P(-rl, 0, top), roof, rc, R);
    mb.tri(P(ol, -ow, ey), P(ol, ow, ey), P(rl, 0, top), roof, rc, R);
  } else {
    // štíty: v shaderi podkrovné okno (aU.z = výška štítu); drevený štít = zvislé dosky
    const gS = kit?.boardGable || kit?.chata ? BOARD : style, gC = gS === BOARD ? (kit?.chata ? wallC : pick(BOARDC, hash(seed, 23))) : wall;
    const gU = [q16(Wd), top - e, gS * 2 + 1];
    for (const sg of [-1, 1]) {
      if (half) {
        const fk = 0.66, hw = w * (1 - fk), yk = e + (top - e) * fk;
        mb.tri(P(sg * l, -w, e), P(sg * l, w, e), P(sg * l, hw, yk), gC, ctr, A, [0, Wd, Wd / 2 + hw], gU);
        mb.tri(P(sg * l, -w, e), P(sg * l, hw, yk), P(sg * l, -hw, yk), gC, ctr, A, [0, Wd / 2 + hw, Wd / 2 - hw], gU);
      } else mb.tri(P(sg * l, -w, e), P(sg * l, w, e), P(sg * l, 0, top), gC, ctr, A, [0, Wd, Wd / 2], gU);
    }
    if (kit?.balcony && top - e > 2.6) gableBalcony(mb, P, l, Math.min(w * 0.62, 2.4), e, g, pick(BOARDC, hash(seed, 23)), seed);
    if (kit?.dormers && L >= 7.5) dormers(mb, P, l, w, e, top, g, wallC, wallS, roof, R, L >= 12 ? 2 : 1, seed);
  }
  // komín (pri hrebeni) – na menších domoch
  if (area < 400 && hash(seed, 6) < 0.8) {
    const s = (hash(seed, 7) - 0.5) * L * 0.6, t = (hash(seed, 8) < 0.5 ? -1 : 1) * Math.min(0.8, w * 0.3);
    const cc = pick(CHIMNEY, hash(seed, 10));
    mb.box(P(s, t, 0), [ux, 0, uz], [vx, 0, vz], 0.3, 0.3, top - 1.2, top + 0.7, cc, [PLAIN, g, e, seed]);
  }
}

function addPoly(mb: BB, d: Rec, seed: number) {
  const p = d.p!;
  let g = Infinity, sx = 0, sz = 0;
  for (const q of p) { g = Math.min(g, groundH(q[0], q[1])); sx += q[0] / p.length; sz += q[1] / p.length; }
  const bot = g - 1, top = Math.max(d.r, g + 2.8), ctr = [sx, (bot + top) / 2, sz];
  const style = top - g >= 8.5 ? BLOCKS : HOUSE;
  const wall = style === BLOCKS ? pick(BLOCK, hash(seed, 1)) : pick(PLASTER, hash(seed, 1));
  const roof = roofCol(d.c);
  const A = [WALL, g, top, seed];
  let longest = 0, li = 0;
  for (let k = 0; k < p.length; k++) {
    const a = p[k], b = p[(k + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > longest) { longest = L; li = k; }
  }
  for (let k = 0; k < p.length; k++) {
    const a = p[k], b = p[(k + 1) % p.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    mb.wall([a[0], 0, a[1]], [b[0], 0, b[1]], bot, top, wall, ctr, A, style, k === li ? L / 2 : -1);
    if (style === BLOCKS) balconies(mb, [a[0], 0, a[1]], [b[0], 0, b[1]], ctr, g, top, seed);
  }
  const tris = THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), []);
  const F = [FLAT, g, top, seed];
  for (const [i, j, k] of tris) mb.tri([p[i][0], top, p[i][1]], [p[j][0], top, p[j][1]], [p[k][0], top, p[k][1]], roof, [sx, top - 10, sz], F);
}

/** pravidelný ihlan / kužeľ (n strán) – strechy veží */
function pyr(mb: BB, cx: number, y0: number, cz: number, r: number, h: number, n: number, col: number[], rot: number, A: number[]) {
  const ctr = [cx, y0 - 20, cz], tp = [cx, y0 + h, cz];
  for (let i = 0; i < n; i++) {
    const a0 = rot + (i / n) * Math.PI * 2, a1 = rot + ((i + 1) / n) * Math.PI * 2;
    mb.tri([cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r], tp, col, ctr, A);
  }
}
/** hranol (n strán) – lucerna veže */
function prism(mb: BB, cx: number, y0: number, y1: number, cz: number, r: number, n: number, col: number[], A: number[]) {
  const ctr = [cx, (y0 + y1) / 2, cz];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * r, 0, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, 0, cz + Math.sin(a1) * r];
    mb.quad([p0[0], y0, p0[2]], [p1[0], y0, p1[2]], [p1[0], y1, p1[2]], [p0[0], y1, p0[2]], col, ctr, A);
  }
}
/** kváder kostola (loď / veža) s osou x; okná, hodiny a dvere kreslí shader (štýl CHURCH); door = stena 0..3 so vstupom */
function churchBlock(mb: BB, cx: number, cz: number, L: number, W: number, g: number, e: number, col: number[], seed: number, doorWall = -1) {
  solidRect(cx, cz, L, W);
  const l = L / 2, w = W / 2, ctr = [cx, (g + e) / 2, cz], A = [WALL, g, e, seed];
  const c = [[-l, -w], [l, -w], [l, w], [-l, w]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = c[k], [s1, t1] = c[(k + 1) % 4];
    const Lk = Math.hypot(s1 - s0, t1 - t0);
    mb.wall([cx + s0, 0, cz + t0], [cx + s1, 0, cz + t1], g - 1, e, col, ctr, A, CHURCH, k === doorWall ? Lk / 2 : -1);
  }
}
/** sedlová strecha lode so štítmi (os x) */
function churchRoof(mb: BB, cx: number, cz: number, L: number, W: number, g: number, e: number, rh: number, roof: number[], wall: number[], kind: number, seed: number) {
  const l = L / 2, w = W / 2, o = 0.4, top = e + rh, ey = e - o * rh / w;
  const P = (s: number, t: number, y: number) => [cx + s, y, cz + t];
  const rc = [cx, e - 20, cz], R = [kind, g, e, seed], A = [WALL, g, e, seed];
  mb.quad(P(-l - o, -w - o, ey), P(l + o, -w - o, ey), P(l + o, 0, top), P(-l - o, 0, top), roof, rc, R);
  mb.quad(P(-l - o, w + o, ey), P(l + o, w + o, ey), P(l + o, 0, top), P(-l - o, 0, top), roof, rc, R);
  const gU = [q16(W), rh, CHURCH * 2 + 1], ctr = [cx, e, cz];
  mb.tri(P(-l, -w, e), P(-l, w, e), P(-l, 0, top), wall, ctr, A, [0, W, W / 2], gU);
  mb.tri(P(l, -w, e), P(l, w, e), P(l, 0, top), wall, ctr, A, [0, W, W / 2], gU);
}
/** budovy pri hrádzi: elektráreň (žltá hala s radmi okien a vyššia schodisková časť), vtokový objekt, domček pod hrádzou */
function addDamBuildings(get: (x: number, z: number) => BB) {
  const yel = hx('#d9c06a');
  const mb = get(540, 3845);
  addRect(mb, { b: [536.5, 3843, 39, 28, 0], e: 597, r: 597, c: [150, 152, 150] }, 520, { style: IND, wall: yel });
  addRect(mb, { b: [561.5, 3845.5, 17, 44, 0], e: 601, r: 601, c: [78, 82, 86] }, 521, { style: IND, wall: yel });
  addRect(mb, { b: [INTAKE.x, INTAKE.z, INTAKE.L, INTAKE.W, INTAKE.a], e: INTAKE.g + 6.5, r: INTAKE.g + 10.5, c: [92, 95, 100] }, 522, { style: HOUSE, wall: hx('#e4ddcc'), g: INTAKE.g });
  addRect(get(410, 3818), { b: [410.5, 3818, 9, 7, 0.25], e: groundH(410.5, 3818) + 3.2, r: groundH(410.5, 3818) + 6.2, c: [120, 70, 55] }, 523);
}
/** kostoly: Námestovo (sv. Šimona a Júdu, veža s cibuľovitou strechou) a Slanický ostrov (dve veže) */
function addChurches(get: (x: number, z: number) => BB) {
  const gold = hx('#b89a48');
  {
    const [cx, cz] = LM.nam, g = groundH(cx, cz), mb = get(cx, cz);
    const W_ = hx('#d6cbb2'), R_ = hx('#5a3a2c'), T_ = hx('#2f5a4e'), S = 500;
    churchBlock(mb, cx + 6, cz, 28, 12, g, g + 12, W_, S);
    churchRoof(mb, cx + 6, cz, 28, 12, g, g + 12, 5, R_, W_, TILE, S);
    churchBlock(mb, cx - 10, cz, 7, 7, g, g + 28, W_, S + 1, 3);
    const P = [PLAIN, g, g + 28, S];
    mb.box([cx - 10, 0, cz - 3.8], [1, 0, 0], [0, 0, 1], 3.8, 3.8, g + 28, g + 29.2, hx('#c9bea4'), P);
    pyr(mb, cx - 10, g + 29.2, cz, 5.2, 3.6, 8, T_, Math.PI / 8, [METAL, g, g + 29.2, S]);
    prism(mb, cx - 10, g + 32.2, g + 34.6, cz, 1.7, 8, T_, P);
    pyr(mb, cx - 10, g + 34.6, cz, 2.2, 1.0, 8, T_, Math.PI / 8, [METAL, g, g + 34.6, S]);
    pyr(mb, cx - 10, g + 35.4, cz, 1.0, 4.8, 8, T_, Math.PI / 8, [METAL, g, g + 35.4, S]);
    mb.box([cx - 10, 0, cz - 0.15], [1, 0, 0], [0, 0, 1], 0.15, 0.15, g + 40, g + 42.6, gold, P);
    mb.box([cx - 10, 0, cz - 0.12], [1, 0, 0], [0, 0, 1], 0.7, 0.12, g + 41.6, g + 41.85, gold, P);
  }
  {
    const [cx, cz] = LM.church, g = groundH(cx, cz), mb = get(cx, cz);
    const W_ = hx('#d3cdbf'), R_ = hx('#4f4840'), T_ = hx('#4a443c'), S = 510;
    churchBlock(mb, cx + 4, cz, 22, 10, g, g + 11, W_, S);
    churchRoof(mb, cx + 4, cz, 22, 10, g, g + 11, 4.5, R_, W_, SHINGLE, S);
    churchBlock(mb, cx + 8, cz + 7.5, 8, 5, g, g + 7, W_, S + 2);
    churchRoof(mb, cx + 8, cz + 7.5, 8, 5, g, g + 7, 2.5, R_, W_, SHINGLE, S + 2);
    // priečelie medzi vežami so vstupom
    churchBlock(mb, cx - 9.2, cz, 4.4, 1.4, g, g + 13, W_, S + 3, 3);
    for (const s of [-1, 1]) {
      const tz = cz + s * 3;
      churchBlock(mb, cx - 9, tz, 4.6, 4.6, g, g + 23, W_, S + 4 + (s > 0 ? 1 : 0));
      const P = [PLAIN, g, g + 23, S];
      mb.box([cx - 9, 0, tz - 2.55], [1, 0, 0], [0, 0, 1], 2.55, 2.55, g + 23, g + 23.6, hx('#c4bdae'), P);
      pyr(mb, cx - 9, g + 23.6, tz, 3.4, 6, 4, T_, Math.PI / 4, [SHINGLE, g, g + 23.6, S]);
      mb.box([cx - 9, 0, tz - 0.12], [1, 0, 0], [0, 0, 1], 0.12, 0.12, g + 29.4, g + 31.6, gold, P);
      mb.box([cx - 9, 0, tz - 0.1], [1, 0, 0], [0, 0, 1], 0.5, 0.1, g + 30.7, g + 30.9, gold, P);
    }
  }
}

/*
 * Materiál budov. Steny: omietka so škvrnami, zrub (drevenice), panely s farebnými parapetmi; sokel, špina pri zemi,
 * tmavšie rohy a tieň pod strechou. Okná po podlažiach: rám, parapet s tieňom, zapustené sklo (tieň nadpražia),
 * odraz oblohy (Fresnel) a slnka, žalúzie; dvere; podkrovné okná v štítoch; pri balkónoch balkónové dvere.
 * Svetlá v oknách: každý dom sa „zapne“ pri inej tme (so západom pribúdajú domy), v ňom sa okná rozsvecujú a zhasínajú
 * po jednom (každé okno si v inom okamihu znova „hodí kockou“, podiel svietiacich podľa hodiny), časť okien svieti stálo.
 * Detaily sa s diaľkou plynulo menia na priemernú farbu (fwidth) – v diaľke nič nebliká.
 */
const VS = /* glsl */ `
attribute vec4 aA; attribute vec4 aU;
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec4 vA; varying vec4 vU;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vC = pow(color, vec3(2.2));
  vW = w.xyz; vA = aA; vU = aU;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec4 vA; varying vec4 vU;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uZen; uniform float uClipY;
uniform float uHour; uniform vec4 uWindT; uniform sampler2D uDet;
${FOG_GLSL}
${AMB_GLSL}
${ENV_GLSL}
${ENV_SHADOW_GLSL}
float hh(vec2 p){ vec3 p3 = fract(vec3(mod(p.xyx, 289.0)) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
vec3 accent(float r){
  return r < 0.125 ? vec3(0.56, 0.14, 0.07) : r < 0.25 ? vec3(0.69, 0.36, 0.05) : r < 0.375 ? vec3(0.16, 0.32, 0.13)
    : r < 0.5 ? vec3(0.11, 0.23, 0.38) : r < 0.625 ? vec3(0.46, 0.1, 0.14) : r < 0.75 ? vec3(0.69, 0.51, 0.1)
    : r < 0.875 ? vec3(0.25, 0.16, 0.38) : vec3(0.08, 0.32, 0.3);
}
// reliéf (bump) – výškové funkcie v metroch; normála sa nakloní podľa ich sklonu (bez textúr)
float tileH(float s, float t){
  float rr = s / 0.33, f = fract(rr), tt = t / 0.24 + 0.5 * mod(floor(rr), 2.0);
  float c = abs(fract(tt) - 0.5) * 2.0;
  return 0.03 * (1.0 - f) * smoothstep(0.0, 0.1, f) + 0.014 * (1.0 - c * c);   // hrana radu + oblá škridla
}
float metalH(float t){ float x = (fract(t / 0.5) - 0.5) / 0.035; return 0.03 * exp(-x * x); }
float wallH(float u, float y, float sd, float wood, float blk, float off, float S, float H){
  if (wood > 1.5) return 0.012 * smoothstep(0.0, 0.08, fract(u / 0.16)) * smoothstep(1.0, 0.92, fract(u / 0.16)); // dosky
  if (wood > 0.5) return 0.055 * sqrt(max(sin(3.1416 * fract(y / 0.24)), 0.0));          // guľatina zrubu
  float h = 0.007 * vn(vec2(u, y) * 2.3 + sd * 7.0) + 0.003 * vn(vec2(u, y) * 8.0);      // nerovná omietka
  if (blk > 0.5) {                                                                        // škáry medzi panelmi
    float jy = abs(fract((y - 0.3) / H + 0.5) - 0.5) * H, ju = abs(fract((u - off) / S + 0.5) - 0.5) * S;
    h -= 0.02 * (1.0 - smoothstep(0.0, 0.04, min(jy, ju)));
  }
  return h;
}
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  // číslo domu je celé – po interpolácii zaokrúhliť, inak sa hash mení pixel od pixla (zrnité sklo)
  float sd = floor(vA.w + 0.5), seed = sd * 0.001, kind = vA.x;
  vec3 base = vC, emis = vec3(0.0);
  float shin = 0.0, F = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 rd = reflect(-v, n);
  vec3 sky = envAt(rd, 0.0);
  float lum = dot(uSkyAmb, vec3(0.333));
  float glassK = 0.0; vec3 glass = vec3(0.0);
  float occl = 1.0;
  if (kind < 0.5) {
    float h = vW.y - vA.y, u = vU.x, dz = vU.z;
    float eh = floor((vA.z - vA.y) * 16.0 + 0.5) / 16.0, L = floor(vU.y * 16.0 + 0.5) / 16.0;
    float w4 = floor(vU.w + 0.5), gab = mod(w4, 2.0), st = floor(w4 * 0.5);   // celé číslo aj po interpolácii
    float wood = step(0.5, st) * step(st, 1.5), blk = step(1.5, st) * step(st, 2.5), ch = step(2.5, st) * step(st, 3.5), ind = step(3.5, st) * step(st, 4.5);
    float board = step(4.5, st);   // zvislé dosky (chaty, drevené štíty)
    float fw = max(fwidth(u), fwidth(h));
    float far = smoothstep(0.14, 0.45, fw), near = 1.0 - far;
    // povrch steny
    if (wood > 0.5) {
      float lg = fract(h / 0.24);
      base *= mix(1.0, (0.72 + 0.32 * smoothstep(0.0, 0.2, lg) * smoothstep(1.0, 0.8, lg)) * (0.85 + 0.3 * vn(vec2(u * 2.0, floor(h / 0.24) * 3.1))), near);
    } else if (board > 0.5) {
      // doskové obloženie: dosky 16 cm so škárou, každá trochu iného odtieňa, dolu zošednuté od dažďa
      float bc = u / 0.16, lg = fract(bc);
      base *= mix(1.0, (0.78 + 0.22 * smoothstep(0.0, 0.08, lg) * smoothstep(1.0, 0.92, lg)) * (0.82 + 0.3 * hh(vec2(floor(bc), seed * 31.0))) * (0.9 + 0.12 * vn(vec2(floor(bc) * 3.1, h * 1.5))), near);
      base = mix(base, vec3(dot(base, vec3(0.33))) * 0.9, 0.35 * smoothstep(0.9, 0.0, h));
    } else {
      base *= mix(1.0, 0.9 + 0.14 * vn(vec2(u * 0.7, h * 0.3) + seed * 91.0) - 0.06 * vn(vec2(u * 3.0, h * 0.25)), near);
      // skutočná omietka odráža ~45–55 % svetla (farby v palete sú „katalógové“, na slnku pôsobili ako biele krabice)
      base *= 0.72;
      // kostol: svetlejšie lizény na rohoch a tmavší pás rímsy pod strechou
      base *= 1.0 + ch * (0.12 * step(min(u, L - u), 0.7) - 0.25 * step(eh - 0.9, h) * step(h, eh - 0.45) * (1.0 - gab));
      // kostol: štruktúra a škvrny skutočnej omietky (Poly Haven), dolu zatečená a tmavšia
      float pl = texture2D(uDet, vec2(u, h) / 3.2 + seed * 7.0).g;
      base *= mix(1.0, 0.82 + 0.36 * pl - 0.12 * smoothstep(1.6, 0.0, h), ch * near);
    }
    occl *= mix(0.78, 1.0, smoothstep(0.0, 0.5, min(u, L - u)));
    occl *= mix(0.75, 1.0, smoothstep(0.3, 1.5, h));
    if (gab < 0.5) occl *= mix(0.68, 1.0, smoothstep(0.0, 0.9, eh - h));
    base = mix(base, vec3(0.06, 0.055, 0.05) * (0.8 + 0.4 * hh(vec2(seed * 50.0, 1.0))), (1.0 - smoothstep(0.42, 0.46, h)) * (1.0 - wood));
    // mriežka okien
    // priemyselná hala: vyššie podlažia, husté rady užších okien
    float H = mix(2.85, 3.6, ind), S = mix(3.2, 2.2, ind);
    float nf = floor((eh - 0.4) / H + 0.25);
    float nw = floor((L - 0.8) / S);
    float off = (L - nw * S) * 0.5;
    float cu = (u - off) / S, ci = floor(cu), lx = (fract(cu) - 0.5) * S;
    float fy = (h - 0.3) / H, fi = floor(fy), ly = fract(fy) * H;
    float band = step(0.0, ci) * step(ci, nw - 1.0) * step(1.0, nw) * step(0.0, fi) * step(fi, nf - 1.0) * step(h, eh - 0.3) * (1.0 - gab);
    float cy = mix(1.55, 1.9, ind), wx = mix(mix(0.6, 0.72, blk), 0.62, ind), wy = mix(0.68, 1.15, ind);
    // balkónové dvere (rovnaký vzorec ako balkóny v buildings.ts)
    float bal = blk * step(12.0, L) * step(1.0, fi) * step(fi, nf - 1.0) * step(3.0, mod(sd, 10.0))
      * step(abs(mod(ci, 2.0) - mod(floor(sd / 10.0), 2.0)), 0.1);
    if (bal > 0.5) { cy = 1.25; wy = 1.0; }
    // štít: podkrovné okno (jedno alebo dve)
    if (gab > 0.5) {
      float gh = h - eh, two = step(8.5, L);
      lx = two > 0.5 ? abs(u - L * 0.5) - 1.3 : u - L * 0.5;
      float half_ = L * 0.5 * (1.0 - 1.85 / max(dz, 0.1));   // polovica šírky štítu vo výške vrchu okna
      band = step(2.6, dz) * step(two > 0.5 ? 1.9 : 0.6, half_) * step(0.2, gh);
      ly = gh; cy = 1.1; wx = 0.45; wy = 0.55; ci = two > 0.5 ? step(L * 0.5, u) : 0.0; fi = 9.0;
    }
    // kostol: vysoké okná s oblúkom v lodi, na veži okno, hodiny a zvonica so žalúziami
    float tower = ch * step(15.0, eh) * step(L, 9.0);
    if (ch > 0.5) {
      if (gab > 0.5) band = 0.0;
      else if (tower > 0.5) {
        ci = 0.0; lx = u - L * 0.5; ly = h; fi = step(eh - 5.0, h);
        cy = fi > 0.5 ? eh - 3.2 : eh * 0.45; wy = fi > 0.5 ? 1.4 : 0.9; wx = fi > 0.5 ? min(0.75, L * 0.16) : 0.35;
        band = 1.0;
      } else {
        float nw2 = floor((L - 2.0) / 4.6), cu2 = (u - (L - nw2 * 4.6) * 0.5) / 4.6;
        ci = floor(cu2); lx = (fract(cu2) - 0.5) * 4.6; ly = h; fi = 0.0;
        cy = eh * 0.58; wy = min(eh * 0.3, 3.4); wx = 0.7;
        band = step(0.0, ci) * step(ci, nw2 - 1.0) * step(1.0, nw2);
      }
    }
    vec2 cid = vec2(ci + 37.0 * floor(L * 2.0 + 0.5) + 11.0 * gab, fi) + seed * 173.0;
    float cell = hh(cid);
    // dvere
    float door = 0.0;
    if (dz >= 0.0 && gab < 0.5) {
      float dw = mix(mix(0.55, 0.85, blk), 0.9, ch), ddx = abs(u - dz), dh = mix(2.5, 3.9, ch);
      door = step(ddx, dw) * step(0.4, h) * step(h, dh);
      door *= 1.0 - ch * step(dh - dw, h) * step(dw, length(vec2(ddx, h - dh + dw)));   // oblúk portálu
      if (fi < 0.5 && ddx < dw + 1.2 && ch < 0.5) band = 0.0;
      // rám a stieška nad dverami / kamenný portál kostola
      base = mix(base, base * 0.55, step(ddx, dw + 0.45) * step(2.5, h) * step(h, 2.75) * near * (1.0 - ch));
      base = mix(base, base * 1.25, ch * step(ddx, dw + 0.4) * step(h, dh + 0.4) * (1.0 - door) * near);
    }
    float has = ch + ind > 0.5 ? band : band * step(mix(0.1, 0.03, blk), cell);
    float ex = abs(lx), ey = abs(ly - cy);
    float ya = ly - (cy + wy - wx);          // nad stredom oblúka (len kostol)
    float win = has * step(ex, wx) * step(ey, wy) * (1.0 - ch * step(0.0, ya) * step(wx, length(vec2(ex, ya))));
    float pane = has * step(ex, wx - 0.07) * step(ey, wy - 0.07) * (1.0 - ch * step(0.0, ya) * step(wx - 0.07, length(vec2(ex, ya))));
    float mull = (1.0 - bal) * (1.0 - gab) * step(abs(lx), 0.035) * step(1.2, wx * 2.0);
    // olovené priečky vitráží
    mull = max(mull, ch * (1.0 - tower * fi) * max(step(fract(ly / 0.55), 0.07), step(fract(lx / 0.35 + 0.5), 0.1)));
    pane *= 1.0 - mull * near;
    float frame = win - pane;
    // parapet a tieň pod ním
    float sill = has * step(ex, wx + 0.07) * step(cy - wy - 0.07, ly) * step(ly, cy - wy) * (1.0 - bal);
    float sillSh = has * step(ex, wx + 0.07) * step(cy - wy - 0.2, ly) * step(ly, cy - wy - 0.07) * (1.0 - bal);
    // farebné parapetné panely paneláka
    float pt = floor(hh(vec2(seed * 19.0, 0.3)) * 3.0);
    float acc = blk * band * (pt < 0.5 ? step(ly, 0.82) : pt < 1.5 ? step(mod(ci, 3.0), 0.1) * (1.0 - win) : 0.0);
    base = mix(base, mix(accent(hh(vec2(seed * 23.0, 0.7))), vec3(0.62, 0.6, 0.55), 0.3), acc * mix(1.0, 0.6, far));
    base = mix(base, vec3(0.62, 0.6, 0.56), sill * near);
    occl *= 1.0 - 0.3 * sillSh * near;
    // rám: biely, pri časti domov hnedý
    vec3 frC = ch > 0.5 ? base * 0.7 : hh(vec2(seed * 31.0, 2.0)) < 0.25 && blk < 0.5 ? vec3(0.07, 0.035, 0.015) : vec3(0.75, 0.74, 0.72);
    // podiel okien v diaľke (aj s rámami a tieňom ostenia) – fasáda z diaľky tmavne ako skutočná
    float cov = (gab > 0.5 ? 0.0 : band) * mix(mix(0.22, 0.3, blk), 0.2, ch);
    float gk = mix(pane, cov, far), fk = mix(frame, cov * 0.25, far);
    base = mix(base, frC, fk);
    // dvere: drevo / sklo pri paneláku
    vec3 doorC = ch > 0.5 ? vec3(0.07, 0.035, 0.015) : blk > 0.5 ? vec3(0.03, 0.035, 0.04) : mix(vec3(0.09, 0.045, 0.02), vec3(0.2, 0.1, 0.04), hh(vec2(seed * 41.0, 5.0)));
    base = mix(base, doorC, door * mix(1.0, 0.5, far));
    // sklo: tmavý interiér + odraz oblohy (Fresnel) + odlesk slnka; tieň nadpražia (okno je zapustené)
    float rec = mix(0.45, 1.0, smoothstep(0.0, 0.2, cy + wy - 0.07 - ly));
    vec3 inside = vec3(0.012, 0.013, 0.016) * (1.0 + 3.0 * hh(cid + 5.3)) * (0.8 + 0.4 * cos(lx * 14.0));
    glass = (inside + sky * (0.1 + 0.85 * F)) * rec + uSun * F * pow(max(dot(rd, uL), 0.0), 400.0) * 40.0;
    // žalúzie stiahnuté zhora po rôznu výšku
    float bl = step(hh(cid + 2.2), 0.3) * (0.15 + 0.7 * hh(cid + 3.3));
    float blind = step(cy + wy - ly, bl * 2.0 * wy) * near;
    vec3 blindC = vec3(0.55, 0.52, 0.46) * (0.92 + 0.08 * cos(ly * 125.0) * (1.0 - smoothstep(0.01, 0.03, fwidth(ly)))) * (uSun * max(dot(n, uL), 0.0) * 0.6 + uSkyAmb);
    glass = mix(glass, blindC, blind);
    // zvonica: tmavý otvor s drevenými žalúziami
    if (tower * fi > 0.5) glass = vec3(0.02, 0.018, 0.015) + vec3(0.09, 0.06, 0.04) * step(0.5, fract(ly / 0.3)) * near * (uSkyAmb + uSun * 0.2);
    // svetlá: dom sa zapne pri svojej tme, okná sa zapínajú/vypínajú po jednom
    // tma podľa jasu oblohy v logaritme (deň ~3, západ ~0,5, noc ~0,08): 0 pred západom → 1 v noci
    float dk = clamp((log(0.8) - log(max(lum, 1e-3))) / (log(0.8) - log(0.1)), 0.0, 1.0);
    float bAct = step(0.1 + 0.85 * hh(vec2(seed * 311.0, 1.7)), dk) * step(0.1, hh(vec2(seed * 57.0, 3.1))) * (1.0 - ch);
    float hr = mod(uHour, 24.0);
    float p = hr < 5.0 ? 0.12 : hr < 8.0 ? 0.4 : hr < 16.0 ? 0.35 : hr < 21.5 ? 0.6 : mix(0.6, 0.2, clamp((hr - 21.5) / 2.5, 0.0, 1.0));
    float ph = hh(cid + 4.4), steady = step(0.55, hh(cid + 6.6));
    float ep = floor((hr * 2.0 + uWindT.w / 90.0) * mix(1.0, 0.2, steady) + ph);
    float on = bAct * step(hh(cid + ep * 1.37 + 8.8), p);
    float on_ = mix(on, bAct * p, far);
    float tint = hh(cid + 9.1);
    vec3 lc = tint < 0.62 ? vec3(1.0, 0.6, 0.28) : tint < 0.9 ? vec3(1.0, 0.82, 0.6) : vec3(0.45, 0.6, 1.0) * (0.75 + 0.25 * sin(uWindT.w * 6.0 + ph * 40.0));
    float curtain = 0.75 + 0.25 * cos(lx * 9.0);
    glass += lc * 1.5 * on_ * mix(curtain, 0.32, blind) * (0.75 + 0.5 * hh(cid + 7.7));
    // aj dvere paneláka svietia (vchod)
    emis += vec3(1.0, 0.75, 0.45) * 0.8 * door * blk * dk;
    // kostol je v noci nasvietený reflektormi zdola
    emis += base * vec3(1.0, 0.8, 0.55) * 0.45 * ch * smoothstep(0.3, 0.8, dk) * (1.0 - 0.6 * clamp(h / max(eh, 1.0), 0.0, 1.0)) * (1.0 - gk);
    // hodiny na veži: svetlý ciferník, tmavý okraj a ručičky podľa času hry
    if (tower > 0.5) {
      vec2 q = vec2(u - L * 0.5, h - (eh - 6.9));
      float rc = min(1.0, L * 0.2), dc = length(q);
      float ah = fract(uHour / 12.0) * 6.2832, am = fract(uHour) * 6.2832;
      vec2 dh_ = vec2(sin(ah), cos(ah)), dm = vec2(sin(am), cos(am));
      float hand = max(step(length(q - dh_ * clamp(dot(q, dh_), 0.0, rc * 0.55)), 0.07), step(length(q - dm * clamp(dot(q, dm), 0.0, rc * 0.85)), 0.045));
      float face = step(dc, rc);
      vec3 cc = mix(vec3(0.8, 0.78, 0.72), vec3(0.03), max(step(rc - 0.1, dc), hand * near));
      base = mix(base, cc, face);
      base = mix(base, base * 0.6, step(rc, dc) * step(dc, rc + 0.15));
    }
    glassK = gk;
    // reliéf steny: omietka, guľatina zrubu, škáry panelov; v diaľke vypnutý (tam by iba blikal)
    // smer u v priestore obrazovky (derivácie musia byť mimo podmienky)
    vec3 T = normalize(vec3(-n.z, 0.0, n.x));
    float su = dot(T, dFdx(vW)) * dFdx(u) + dot(T, dFdy(vW)) * dFdy(u);
    if (near > 0.01) {
      float e = 0.02;
      float wd = wood + board * 2.0;
      float h0 = wallH(u, h, sd, wd, blk, off, S, H);
      float gu = (wallH(u + e, h, sd, wd, blk, off, S, H) - h0) / e, gy = (wallH(u, h + e, sd, wd, blk, off, S, H) - h0) / e;
      n = normalize(n - (gu * (su < 0.0 ? -1.0 : 1.0) * T + gy * vec3(0.0, 1.0, 0.0)) * near * (1.0 - win) * (1.0 - door));
    }
  } else if (kind < 2.5 || kind > 4.5) {
    // šikmá strecha: súradnice po spáde (s) a naprieč (t)
    float nxz = max(length(n.xz), 0.05);
    vec2 dd = n.xz / nxz;
    float s = vW.y / nxz, t = dot(vW.xz, vec2(-dd.y, dd.x));
    float age = vn(vW.xz * 0.15 + seed * 40.0);
    float ey = vW.y - vA.z;
    occl *= mix(0.72, 1.0, smoothstep(-0.45, 0.05, ey));  // žľab a okraj pri odkvape
    if (kind > 4.5) {
      // šindeľ (Poly Haven roof_slates_02): textúra 2 m × 2 m po spáde, zvetraný sivohnedý, bez lesku
      vec2 su2 = vec2(t, -s) / 3.5;
      float d = 1.0 - smoothstep(0.04, 0.3, fwidth(su2.x));   // mipmapy zvládnu zmenšenie, v diaľke len priemer
      float sv = texture2D(uDet, su2).r;
      // zvetranie: tmavšie pruhy stekajúcej vody a machu po spáde, svetlejšie vybielené miesta
      float stk = vn(vec2(t * 1.3, s * 0.12) + seed * 17.0), blot = vn(vec2(t, s) * 0.35 + 9.0);
      base *= mix(1.0, 0.55 + 0.9 * sv, d) * (0.78 + 0.3 * age) * (0.75 + 0.45 * stk) * (0.9 + 0.2 * blot);
      shin = 0.02;
      if (d > 0.01) {
        vec3 Ur = normalize(vec3(0.0, 1.0, 0.0) - n * n.y + vec3(0.0, 1e-4, 0.0)), Tr = vec3(-dd.y, 0.0, dd.x);
        float e = 1.0 / 512.0;
        float gs = (texture2D(uDet, su2 - vec2(0.0, e)).r - sv), gt = (texture2D(uDet, su2 + vec2(e, 0.0)).r - sv);
        n = normalize(n - (gs * Ur + gt * Tr) * 0.35 * d);
      }
    } else if (kind < 1.5) {
      // škridla: rady po 0,33 m s tienistou hranou, škridly 0,24 m posunuté v každom rade
      float rr = s / 0.33, row = floor(rr);
      float tt = t / 0.24 + 0.5 * mod(row, 2.0);
      float d = 1.0 - smoothstep(0.35, 0.9, fwidth(rr));
      float edge = mix(1.0, 0.66 + 0.34 * smoothstep(0.0, 0.22, fract(rr)), d);
      float tone = mix(1.0, 0.86 + 0.28 * hh(vec2(row, floor(tt)) + seed * 31.0), d);
      base *= edge * tone * (0.8 + 0.3 * age);
      shin = 0.08;
      // reliéf škridly: svetlo zachytáva hrany radov a oblé škridly (pri nízkom slnku výrazné)
      if (d > 0.01) {
        vec3 Ur = normalize(vec3(0.0, 1.0, 0.0) - n * n.y + vec3(0.0, 1e-4, 0.0)), Tr = vec3(-dd.y, 0.0, dd.x);
        float e = 0.012, h0 = tileH(s, t);
        float gs = (tileH(s + e, t) - h0) / e, gt = (tileH(s, t + e) - h0) / e;
        n = normalize(n - (gs * Ur + gt * Tr) * d);
      }
    } else {
      // plech: drážky každých 0,5 m po spáde, lesk
      float tt = t / 0.5;
      float d = 1.0 - smoothstep(0.3, 0.8, fwidth(tt));
      float sm = 1.0 - smoothstep(0.0, 0.07, abs(fract(tt) - 0.5));
      base *= mix(1.0, 0.8 + 0.4 * sm, d) * (0.9 + 0.15 * age);
      shin = 0.5;
      if (d > 0.01) {
        vec3 Tr = vec3(-dd.y, 0.0, dd.x);
        float e = 0.01;
        n = normalize(n - (metalH(t + e) - metalH(t)) / e * Tr * d);
      }
    }
  } else if (kind < 3.5) {
    // plochá strecha: lepenka / štrk, škvrny od vody
    base *= mix(1.0, 0.85 + 0.25 * vn(vW.xz * 1.7) * vn(vW.xz * 0.21 + 3.0), 1.0 - smoothstep(0.3, 1.0, fwidth(vW.x)));
  } else {
    // balkóny, komíny, atika
    base *= 0.9 + 0.15 * vn(vW.xz * 2.0 + vW.y);
  }
  float dif = max(dot(n, uL), 0.0) * envShadow(vW + normalize(vN) * 0.15);
  vec3 amb = ambient(n);
  vec3 col = base * (uSun * dif + amb * 0.9) * occl;
  if (shin > 0.0) {
    float sp = pow(max(dot(rd, uL), 0.0), mix(12.0, 60.0, shin));
    col += uSun * sp * shin * (0.2 + F) * dif * 1.5 + sky * F * shin * 0.6;
  }
  col = mix(col, glass, glassK) + emis;
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

function buildingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: { ...shared, uDet: { value: churchDetail() } },
  });
}
/** detail kostola: R šindeľ, G omietka (tools/models/church_tex.py, Poly Haven CC0) */
function churchDetail(): THREE.Texture {
  const t = new THREE.TextureLoader().load(churchDetUrl);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

export async function buildBuildings(scene: THREE.Scene): Promise<BuildingChunk[]> {
  const data: Rec[] = await (await fetch(buildingsUrl)).json();
  const mat = buildingMaterial();
  const groups = new Map<string, BB>();
  const get = (x: number, z: number) => {
    const key = Math.floor(x / CHUNK) + '_' + Math.floor(z / CHUNK);
    let mb = groups.get(key);
    if (!mb) groups.set(key, (mb = new BB()));
    return mb;
  };
  for (let n = 0; n < data.length; n++) {
    const d = data[n];
    const mb = get(d.b ? d.b[0] : d.p![0][0], d.b ? d.b[1] : d.p![0][1]);
    const seed = Math.floor(hash(n, 13) * 1000); // celé číslo 0..999 – v shaderi presne rovnaké v každom pixeli
    if (d.b) addRect(mb, d, seed);
    else addPoly(mb, d, seed);
    // pôdorys = prekážka pre chodca
    if (d.b) solidRect(d.b[0], d.b[1], d.b[2], d.b[3], d.b[4]);
    else solidPoly(d.p!.flat());
  }
  addChurches(get);
  addDamBuildings(get);
  const out: BuildingChunk[] = [];
  for (const [key, mb] of groups) {
    const [i, j] = key.split('_').map(Number);
    const mesh = new THREE.Mesh(mb.geometry(), mat);
    mesh.layers.enable(ENV_SHADOW_LAYER); // vrhá tieň (EnvShadow)
    scene.add(mesh);
    out.push({ mesh, cx: (i + 0.5) * CHUNK, cz: (j + 0.5) * CHUNK, r: CHUNK * 0.71 });
  }
  return out;
}

export function updateBuildingsLod(ch: BuildingChunk[], cam: number[], qK: number): void {
  for (const c of ch) c.mesh.visible = Math.hypot(c.cx - cam[0], c.cz - cam[2]) - c.r < 9000 * qK;
}
