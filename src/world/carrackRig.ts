import * as THREE from 'three';
import { manualMesh, setMatrix } from '../core/materials';
import { add, dirR, mulR, mv3, sub, len, type M3, type V3 } from '../core/math';
import { SHADOW_LAYER } from '../render/shadow';
import { sailMaterial } from './boatMaterials';
import { nearCam } from './people';

/*
 * Oplachtenie Santa Márie: štyri ráhnové plachty a latinská mezana, každá ako simulovaná látka.
 * Súradnice lode: x = pravobok, y = hore (od hladiny), z = dozadu. Polohy stožiarov a ráhien sú zmerané na modeli.
 *
 * Látka = mriežka bodov s hmotnosťou (Verletova integrácia) spojených väzbami (vodorovné, zvislé, uhlopriečne):
 *  - horný rad je priviazaný k ráhnu (ráhno sa točí okolo stožiara, visí pred ním na objímke),
 *  - spodné rohy držia šoty / halsy (lano: nedovolí väčšiu vzdialenosť od bodu na palube, ale môže povoliť),
 *  - pôsobí gravitácia (v súradniciach lode – pri náklone plachta visí kolmo k zemi) a tlak vetra
 *    kolmo na látku podľa zložky zdanlivého vetra (slabý vietor = ovisnutá, silný = napnutá, vietor pozdĺž = trepotá),
 *  - stožiare sú valce – zapretá plachta sa o ne oprie, neprejde nimi.
 * Sťahovanie: zvislé väzby sa skracujú a rohy sa vyťahujú k ráhnu (ako pri skasaní) → plachta sa zriasí pod ráhnom.
 * Mezana: trojuholník priviazaný k šikmému ráhnu (ráhno ostáva na pravej strane stožiara), zadný roh drží šota.
 */

/** poradie plachiet v celej hre: cevadera, trinquete (predná), hlavná, gavia (horná), mezana */
export const SAIL_NAMES = ['Cevadera', 'Trinquete', 'Hlavná', 'Gavia', 'Mezana'] as const;
export const N_SAILS = 5;

interface Sq { z: number; y: number; yard: number; head: number; foot: number; drop: number; r: number; kind: number }
/** ráhnové plachty: stožiar z, výška ráhna y, polovica dĺžky ráhna, polovica šírky plachty hore/dole, výška plachty, hrúbka ráhna, druh (4 = s krížom) */
export const SQ: Sq[] = [
  { z: -14.8, y: 6.95, yard: 4.9, head: 4.55, foot: 4.7, drop: 4.2, r: 0.09, kind: 3 }, // cevadera pod čelenom
  { z: -8.7, y: 12.4, yard: 5.25, head: 4.45, foot: 4.6, drop: 6.0, r: 0.12, kind: 4 }, // trinquete
  { z: 0.94, y: 13.0, yard: 7.15, head: 6.4, foot: 6.6, drop: 9.3, r: 0.16, kind: 4 }, // hlavná
  { z: 0.84, y: 18.7, yard: 3.35, head: 3.0, foot: 3.2, drop: 4.0, r: 0.09, kind: 3 }, // gavia
];
/** mezana: stožiar, dolný predný koniec ráhna A, horný zadný H, zadný dolný roh C ([y, z voči stožiaru]), odsadenie od stožiara */
export const LAT = { z: 9.91, A: [5.6, -4.3], H: [18.5, 4.0], C: [5.6, 3.7], side: 0.3 };
/** stožiare (valce): z, výška spodku a vrchu, polomer; ráhno visí pred stožiarom vo vzdialenosti YOFF */
const MASTS = [
  { z: -8.7, y0: 3, y1: 16.5, r: 0.26 },
  { z: 0.94, y0: 2, y1: 14.5, r: 0.32 },
  { z: 0.86, y0: 14.5, y1: 22.5, r: 0.2 },
  { z: 9.91, y0: 4, y1: 17, r: 0.2 },
];
const YOFF = 0.42;
/** pohyblivé lanovie po ráhnach (súradnice lode, x pre pravobok – ľavobok zrkadlovo): kam vedú brasy, ťahy a šoty; gavia má šoty k ramenám hlavného ráhna */
const ROPES: { brace: number[]; lift?: number[]; sheet?: number[] }[] = [
  { brace: [1.5, 5.6, -11.0], sheet: [1.9, 4.4, -9.2] },
  { brace: [0.4, 11.4, 0.6], lift: [0, 16.2, -8.7], sheet: [3.1, 4.2, -3.2] },
  { brace: [3.0, 5.4, 8.8], lift: [0, 14.3, 0.94], sheet: [3.3, 4.1, 5.6] },
  { brace: [0.3, 15.6, 9.91], lift: [0, 22.2, 0.86] },
];
const LAT_SHEET = [0, 5.5, 11.2];
const N_ROPES = 2 * (3 + 3 + 3 + 3) + 1, ROPE_R = 0.022;

/** stav na kreslenie: vytiahnutie 0..1, uhol ráhna (ráhnové: od priečnej polohy, + = pravé rameno dozadu; mezana: od osi lode, + = na pravobok) */
export interface RigView { up: number[]; ang: number[] }

const NU = 12, NV = 10, NP = (NU + 1) * (NV + 1);
const H = 1 / 60; // krok simulácie
const DAMP = 0.985, ITER = 6, RHO = 0.55; // útlm, počet opakovaní väzieb, plošná hmotnosť plátna [kg/m²]
const PRESS = (0.5 * 1.2 * 1.2) / RHO; // tlak vetra → zrýchlenie: ½ ρ_vzduch C_n / plošná hmotnosť

/** jedna plachta: body, väzby, sieť na kreslenie */
class Cloth {
  readonly geo = new THREE.BufferGeometry();
  readonly mesh: THREE.Mesh;
  readonly p = new Float32Array(NP * 3);
  readonly o = new Float32Array(NP * 3);
  readonly nrm = new Float32Array(NP * 3);
  /** väzby: dvojice bodov, druh 0 vodorovná, 1 zvislá, 2 uhlopriečna; pokojová dĺžka sa počíta každý krok */
  readonly ca: Int32Array; readonly cb: Int32Array; readonly ck: Uint8Array; readonly cr: Float32Array;
  live = false;
  constructor(mat: THREE.Material) {
    const uv = new Float32Array(NP * 2), idx: number[] = [], a: number[] = [], b: number[] = [], k: number[] = [];
    const id = (i: number, j: number) => j * (NU + 1) + i;
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const q = id(i, j);
        uv[q * 2] = i / NU;
        uv[q * 2 + 1] = j / NV;
        if (i < NU && j < NV) idx.push(q, q + 1, q + NU + 1, q + 1, q + NU + 2, q + NU + 1);
        if (i < NU) { a.push(q); b.push(id(i + 1, j)); k.push(0); }
        if (j < NV) { a.push(q); b.push(id(i, j + 1)); k.push(1); }
        if (i < NU && j < NV) { a.push(q); b.push(id(i + 1, j + 1)); k.push(2); a.push(id(i + 1, j)); b.push(id(i, j + 1)); k.push(2); }
      }
    this.ca = Int32Array.from(a); this.cb = Int32Array.from(b); this.ck = Uint8Array.from(k); this.cr = new Float32Array(a.length);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NP * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    this.mesh = manualMesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(SHADOW_LAYER);
  }
  /** pokojové dĺžky: vodorovná dh(j) v rade j, zvislá dv */
  rest(dh: (j: number) => number, dv: number) {
    const { ca, cb, ck, cr } = this;
    for (let c = 0; c < ca.length; c++) {
      const j = Math.floor(Math.min(ca[c], cb[c]) / (NU + 1));
      const h = ck[c] === 1 ? 0 : dh(j), v = ck[c] === 0 ? 0 : dv;
      cr[c] = Math.hypot(h, v);
    }
  }
  /** normály bodov z mriežky (na tlak vetra); smerujú dozadu ako geometria */
  normals() {
    const p = this.p, n = this.nrm;
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const q = j * (NU + 1) + i;
        const r = j * (NU + 1) + Math.min(NU, i + 1), l = j * (NU + 1) + Math.max(0, i - 1);
        const u = Math.min(NV, j + 1) * (NU + 1) + i, d = Math.max(0, j - 1) * (NU + 1) + i;
        const ax = p[r * 3] - p[l * 3], ay = p[r * 3 + 1] - p[l * 3 + 1], az = p[r * 3 + 2] - p[l * 3 + 2];
        const bx = p[u * 3] - p[d * 3], by = p[u * 3 + 1] - p[d * 3 + 1], bz = p[u * 3 + 2] - p[d * 3 + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const L = Math.hypot(nx, ny, nz) || 1;
        nx /= L; ny /= L; nz /= L;
        n[q * 3] = nx; n[q * 3 + 1] = ny; n[q * 3 + 2] = nz;
      }
  }
  /** jeden krok: gravitácia g, vietor W (m/s, súradnice lode), poryv k */
  step(g: number[], W: number[], t: number) {
    const p = this.p, o = this.o, n = this.nrm;
    this.normals();
    for (let q = 0; q < NP; q++) {
      const x = q * 3;
      const vx = (p[x] - o[x]) * DAMP, vy = (p[x + 1] - o[x + 1]) * DAMP, vz = (p[x + 2] - o[x + 2]) * DAMP;
      // vietor voči látke (pohyb látky tlak zmenšuje – prirodzený útlm), drobné víry pre živší povrch
      const tur = 1 + 0.12 * Math.sin(t * 5.3 + q * 0.37) * Math.sin(t * 3.1 + q * 0.11);
      const rx = W[0] * tur - vx / H, ry = W[1] * tur - vy / H, rz = W[2] * tur - vz / H;
      const vn = rx * n[x] + ry * n[x + 1] + rz * n[x + 2];
      let f = PRESS * vn * Math.abs(vn);
      f = Math.max(-80, Math.min(80, f));
      o[x] = p[x]; o[x + 1] = p[x + 1]; o[x + 2] = p[x + 2];
      p[x] += vx + (g[0] + f * n[x]) * H * H;
      p[x + 1] += vy + (g[1] + f * n[x + 1]) * H * H;
      p[x + 2] += vz + (g[2] + f * n[x + 2]) * H * H;
    }
  }
  /** väzby (jedno opakovanie) */
  relax() {
    const p = this.p, { ca, cb, cr } = this;
    for (let c = 0; c < ca.length; c++) {
      const a = ca[c] * 3, b = cb[c] * 3;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
      const L = Math.hypot(dx, dy, dz);
      if (L < 1e-6) continue;
      // látka sa naťahuje len málo, stláča sa ľahko (krčí sa)
      const e = (L - cr[c]) / L;
      const k = (e > 0 ? 0.5 : 0.12) * e;
      p[a] += dx * k; p[a + 1] += dy * k; p[a + 2] += dz * k;
      p[b] -= dx * k; p[b + 1] -= dy * k; p[b + 2] -= dz * k;
    }
  }
  /** bod q pevne v (x, y, z) */
  pin(q: number, x: number, y: number, z: number) {
    const i = q * 3;
    this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z;
    this.o[i] = x; this.o[i + 1] = y; this.o[i + 2] = z;
  }
  /** lano: bod q najviac L od (x, y, z) */
  rope(q: number, x: number, y: number, z: number, L: number) {
    const i = q * 3, p = this.p;
    const dx = p[i] - x, dy = p[i + 1] - y, dz = p[i + 2] - z, d = Math.hypot(dx, dy, dz);
    if (d > L) { const k = L / d; p[i] = x + dx * k; p[i + 1] = y + dy * k; p[i + 2] = z + dz * k; }
  }
  /** stožiare: body sa nedostanú do valca */
  masts(pad: number) {
    const p = this.p;
    for (let q = 0; q < NP; q++) {
      const i = q * 3, y = p[i + 1];
      for (const m of MASTS) {
        if (y < m.y0 || y > m.y1) continue;
        const dx = p[i], dz = p[i + 2] - m.z, r = m.r + pad, d2 = dx * dx + dz * dz;
        if (d2 < r * r) { const d = Math.sqrt(d2) || 1e-3; p[i] = (dx / d) * r; p[i + 2] = m.z + (dz / d) * r; }
      }
    }
  }
  /** nastaví všetky body do tvaru fn (bez rýchlosti) */
  shape(fn: (u: number, v: number, out: number[]) => void) {
    const t = [0, 0, 0];
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        fn(i / NU, j / NV, t);
        this.pin(j * (NU + 1) + i, t[0], t[1], t[2]);
      }
    this.live = true;
  }
  draw() {
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

/** ráhno: kužeľovité drevo (hrubšie v strede), os z, dĺžka 1 */
function yardGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.55 + 0.45 * Math.sin(Math.PI * t), t - 0.5)); }
  const g = new THREE.LatheGeometry(pts, 8);
  g.rotateX(Math.PI / 2);
  return g;
}

const TOP = NV * (NU + 1); // prvý bod horného radu (pri ráhne)
/** ladenie: posledné vytvorené plachty (window.orava.rig) */
export const RIG_DBG: { cloth: Cloth[] } = { cloth: [] };

/**
 * vytvorí plachty a ráhna; yardMat = materiál dreva z modelu. Vráti funkciu na každý snímok:
 * (poloha a otočenie lode, stav plachiet, zdanlivý vietor v súradniciach lode [m/s], viditeľnosť, dt)
 */
export function buildCarrackRig(scene: THREE.Object3D, yardMat: THREE.Material, ropeMesh: () => THREE.Mesh) {
  const sails = SQ.map((s) => new Cloth(sailMaterial(s.kind, s.drop, s.head * 2)));
  const lat = new Cloth(sailMaterial(5, LAT.H[0] - LAT.C[0], LAT.C[1] - LAT.A[1]));
  const yg = yardGeometry();
  const yards = [...SQ.map(() => manualMesh(yg, yardMat)), manualMesh(yg, yardMat)];
  for (const y of yards) y.layers.enable(SHADOW_LAYER);
  const all = [...sails, lat];
  RIG_DBG.cloth = all;
  scene.add(...all.map((s) => s.mesh), ...yards);
  // pohyblivé lanovie: brasy (ramená ráhien → paluba / stožiar), ťahy (ramená → vrch stožiara), šoty (rohy plachiet → paluba)
  const lines = Array.from({ length: N_ROPES }, ropeMesh);
  for (const l of lines) l.layers.enable(SHADOW_LAYER);
  scene.add(...lines);
  let t = 0, acc = 0;
  const g = [0, -9.81, 0];

  const yardAt = (m: THREE.Mesh, bp: V3, BR: M3, a: number[], b: number[], r: number) => {
    const d = sub(b, a), L = len(d);
    setMatrix(m, add(bp, mv3(BR, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])), mulR(BR, dirR([d[0] / L, d[1] / L, d[2] / L])), r, r, L);
  };

  // --- geometria ráhnových plachiet podľa natočenia ---
  const frame = (s: Sq, b: number) => {
    const X = [Math.cos(b), 0, Math.sin(b)], N = [Math.sin(b), 0, -Math.cos(b)]; // ráhno, „dopredu“ kolmo na plachtu
    return { X, N, c: [N[0] * YOFF, s.y, s.z + N[2] * YOFF] }; // ráhno na objímke pred stožiarom
  };
  /** bod plachty (u naprieč 0..1, v od spodku k ráhnu) v rovine ráhna; up = vytiahnutie */
  const sqFlat = (s: Sq, f: ReturnType<typeof frame>, up: number, u: number, v: number, out: number[]) => {
    const half = s.foot + (s.head - s.foot) * v, x = (u * 2 - 1) * half, y = s.y - 0.12 - s.drop * Math.max(0.04, up) * (1 - v);
    out[0] = f.c[0] + f.X[0] * x; out[1] = y; out[2] = f.c[2] + f.X[2] * x;
  };

  // --- mezana: rovina plachty natočená okolo stožiara o uhol šoty ---
  const latPt = (gA: number, sx: number, y: number, zr: number, out: number[]) => {
    const cg = Math.cos(gA), sg = Math.sin(gA);
    out[0] = sx * cg + zr * sg; out[1] = y; out[2] = LAT.z + zr * cg - sx * sg;
  };
  /** bod mezany: u pozdĺž ráhna A→H, v od rohu C (0) k ráhnu (1); w = podiel k rohu (posledný rad tesne pri C) */
  const latFlat = (gA: number, up: number, u: number, v: number, out: number[]) => {
    const { A, H: Hh, C } = LAT;
    const yA = A[0] + (Hh[0] - A[0]) * u, zA = A[1] + (Hh[1] - A[1]) * u;
    const w = (1 - v) * 0.97 * Math.max(0.04, up);
    latPt(gA, LAT.side, yA + (C[0] - yA) * w, zA + (C[1] - zA) * w, out);
  };

  const tmp = [0, 0, 0];
  let near = false;

  const arm = [0, 0, 0], clew = (c: Cloth, q: number) => [c.p[q * 3], c.p[q * 3 + 1], c.p[q * 3 + 2]];
  let nl = 0;
  const line = (bp: V3, BR: M3, a: number[], b: number[]) => { const m = lines[nl++]; m.visible = true; yardAt(m, bp, BR, a, b, ROPE_R); };
  const drawRopes = (bp: V3, BR: M3, st: RigView) => {
    nl = 0;
    SQ.forEach((s, i) => {
      const f = frame(s, st.ang[i]), R2 = ROPES[i];
      for (const sd of [-1, 1]) {
        for (let k = 0; k < 3; k++) arm[k] = f.c[k] + f.X[k] * s.yard * 0.96 * sd;
        line(bp, BR, arm, [R2.brace[0] * sd, R2.brace[1], R2.brace[2]]);
        if (R2.lift) line(bp, BR, arm, R2.lift);
        // šota: gavia do ramien hlavného ráhna, ostatné na palubu
        let to: number[];
        if (R2.sheet) to = [R2.sheet[0] * sd, R2.sheet[1], R2.sheet[2]];
        else { const m = frame(SQ[2], st.ang[2]); to = [0, 1, 2].map((k) => m.c[k] + m.X[k] * SQ[2].yard * 0.9 * sd); }
        line(bp, BR, clew(sails[i], sd < 0 ? 0 : NU), to);
      }
    });
    line(bp, BR, clew(lat, NU >> 1), LAT_SHEET);
    for (let k = nl; k < lines.length; k++) lines[k].visible = false;
  };

  return (bp: V3, BR: M3, st: RigView, wind: number[], vis: boolean, dt: number) => {
    for (const m of [...all.map((s) => s.mesh), ...yards]) m.visible = vis;
    if (!vis) { for (const l of lines) l.visible = false; return; }
    // ráhna
    SQ.forEach((s, i) => {
      const f = frame(s, st.ang[i]);
      yardAt(yards[i], bp, BR, add(f.c, f.X.map((q) => q * -s.yard)), add(f.c, f.X.map((q) => q * s.yard)), s.r);
    });
    {
      const a = [0, 0, 0], h = [0, 0, 0];
      latPt(st.ang[4], LAT.side, LAT.A[0], LAT.A[1], a);
      latPt(st.ang[4], LAT.side, LAT.H[0], LAT.H[1], h);
      yardAt(yards[4], bp, BR, a, h, 0.1);
    }
    // ďaleko od kamery sa látka nepočíta (ukáže sa zjednodušene v pokoji)
    const wasNear = near;
    near = nearCam(bp, 700);
    if (near && !wasNear) for (const c of all) c.live = false;
    // gravitácia v súradniciach lode (pri náklone visí plachta kolmo k zemi): BRᵀ·(0, −g, 0)
    g[0] = -9.81 * BR[3]; g[1] = -9.81 * BR[4]; g[2] = -9.81 * BR[5];
    // inicializácia: rovný tvar
    SQ.forEach((s, i) => {
      if (sails[i].live) return;
      const f = frame(s, st.ang[i]), up = st.up[i];
      sails[i].shape((u, v, out) => sqFlat(s, f, up, u, v, out));
    });
    if (!lat.live) lat.shape((u, v, out) => latFlat(st.ang[4], st.up[4], u, v, out));
    if (near) {
      acc = Math.min(acc + dt, 4 * H);
      while (acc >= H) {
        acc -= H;
        t += H;
        stepAll(st, wind);
      }
    }
    for (const c of all) { c.draw(); setMatrix(c.mesh, bp, BR); }
    // laná len zblízka (z diaľky sú tenšie ako pixel)
    if (near) drawRopes(bp, BR, st);
    else for (const l of lines) l.visible = false;
  };

  function stepAll(st: RigView, wind: number[]) {
    // ráhnové plachty
    SQ.forEach((s, i) => {
      const c = sails[i], f = frame(s, st.ang[i]), up = Math.max(0.04, Math.min(1, st.up[i]));
      // pokojové dĺžky: o pár % väčšie ako rám (plachta je trochu voľná – vydutie), zvislé sa pri sťahovaní skracujú
      c.rest((j) => ((s.foot + (s.head - s.foot) * (j / NV)) * 2 / NU) * 1.02, (s.drop / NV) * up * 1.05);
      c.step(g, wind, t);
      for (let k = 0; k < ITER; k++) {
        c.relax();
        // horný rad na ráhne
        for (let q = 0; q <= NU; q++) { sqFlat(s, f, 1, q / NU, 1, tmp); c.pin(TOP + q, tmp[0], tmp[1], tmp[2]); }
        // spodné rohy: šota / hals k bodu pod ramenom ráhna (pri sťahovaní ich laná vyťahujú k ráhnu)
        for (const q of [0, NU]) {
          sqFlat(s, f, up, q / NU, 0, tmp);
          c.rope(q, tmp[0], tmp[1], tmp[2], 0.25 + 0.6 * up);
        }
        c.masts(0.12);
      }
    });
    // mezana
    {
      const c = lat, up = Math.max(0.04, Math.min(1, st.up[4])), gA = st.ang[4];
      const { A, H: Hh, C } = LAT;
      const luff = Math.hypot(Hh[0] - A[0], Hh[1] - A[1]);
      c.rest((j) => {
        // šírka radu j (od rohu C): trojuholník sa zužuje k rohu
        const w = (1 - j / NV) * 0.97;
        return (luff * (1 - w) / NU) * 1.02;
      }, (Math.hypot(C[0] - (A[0] + Hh[0]) / 2, C[1] - (A[1] + Hh[1]) / 2) * 0.97 / NV) * up * 1.04);
      c.step(g, wind, t);
      for (let k = 0; k < ITER; k++) {
        c.relax();
        for (let q = 0; q <= NU; q++) { latFlat(gA, 1, q / NU, 1, tmp); c.pin(TOP + q, tmp[0], tmp[1], tmp[2]); }
        // zadný roh: šota k rohu C (pri sťahovaní k ráhnu)
        latFlat(gA, up, 0.5, 0, tmp);
        c.rope(NU >> 1, tmp[0], tmp[1], tmp[2], 0.2 + 0.5 * up);
        c.masts(0.06);
      }
    }
  }
}
