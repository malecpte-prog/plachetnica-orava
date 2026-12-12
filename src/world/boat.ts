import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial, manualMesh, setMatrix } from '../core/materials';
import { add, clamp, dirR, hx, len, lerp, mulR, mulS, mv3, norm, rot3, sub, wrapA, type M3, type V3 } from '../core/math';
import { G, type Boat } from '../game/state';
import { reg } from '../game/regatta';
import { jobBuoys } from '../game/career';
import { waveH } from '../game/waves';
import { SHADOW_LAYER } from '../render/shadow';
import { WATER_LAYER } from '../render/pipeline';
import { boatMaterial, sailMaterial } from './boatMaterials';
import { YACHT_SPEC, buildBoomGeometry, buildHempRope, buildHullGeometry, buildRopeGeometry, buildRudderGeometry, buildRigGeometry, hullMap, rigMap, type YachtSpec } from './boatModel';
import { DZ_STERN, D_MAST_Z, buildDinghyBoom, buildDinghyHull, buildDinghyRudder, buildSailor, buildDinghyExt, D_TILLER_END, D_EXT_FREE } from './dinghyModel';
import { RZ_STERN, buildOutboard, buildRunaboutHull } from './runaboutModel';
import { SZ_BOW, SZ_STERN, buildShipHull, sheerS } from './shipModel';
import { CZ_BOW, CZ_STERN, MAST, OARLOCK, YARDS, buildCarrackHull, buildLateen, buildOar, buildRowboatHull, buildThwart, buildSquareSail } from './eggModels';
import { WL } from './data';
import { dinghySailor, helmAvatar, rowerCrew, runaboutDriver, shipCrew, yachtCrew } from './crew';
import type { Avatar } from './people';
import { boatModel, modelPart, type BoatModel } from './boatModels';
import { buildCarrackRig } from './carrackRig';
import { carrackView } from '../game/carrack';

const DINGHY_CREW: Avatar[] = ['Male_Adult_14', 'Male_Adult_16', 'Female_Adult_17', 'Male_Adult_06', 'Female_Party_02', 'Male_Adult_09'];
const YACHT_CREW: Avatar[] = ['Male_Adult_01', 'Female_Adult_17', 'Male_Adult_06', 'Male_Adult_16', 'Female_Adult_01', 'Male_Adult_09', 'Male_Adult_14', 'Female_Party_02'];
let dinghyN = 0, yachtN = 0;

/*
 * Loď v scéne: pevný model (trup, kabína, lanovie), pohyblivé ráhno a kormidlo, šoty
 * a plachty ako jemná mriežka, ktorej tvar sa počíta každý snímok: vydutie podľa šoty a vetra,
 * skrútenie (twist), trepotanie zadnej hrany a „bublina“ pri nábežnej hrane, keď je plachta povolená.
 */

class SailMesh {
  readonly geo = new THREE.BufferGeometry();
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  constructor(readonly nu: number, readonly nv: number, mat: THREE.Material) {
    const n = (nu + 1) * (nv + 1);
    this.pos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2), idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const k = j * (nu + 1) + i;
        uv[k * 2] = i / nu;
        uv[k * 2 + 1] = j / nv;
        if (i < nu && j < nv) idx.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1);
      }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    this.mesh = manualMesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(SHADOW_LAYER);
  }
  set(fn: (u: number, v: number) => number[]) {
    const p = this.pos;
    for (let j = 0; j <= this.nv; j++)
      for (let i = 0; i <= this.nu; i++) {
        const q = fn(i / this.nu, j / this.nv), k = (j * (this.nu + 1) + i) * 3;
        p[k] = q[0]; p[k + 1] = q[1]; p[k + 2] = q[2];
      }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

interface SailShape {
  A: number[]; // spodný predný roh (tack)
  H: number[]; // vrchol
  C: number[]; // zadný spodný roh (clew)
  lee: number[]; // smer na záveternú stranu (vodorovne)
  dep: number; // hĺbka profilu (podiel tetivy)
  dp: number; // poloha najväčšej hĺbky (0..1 od nábežnej hrany)
  twist: number; // skrútenie pri vrchole [rad]
  roach: number; // vydutie zadnej hrany [m]
  footDep: number; // hĺbka pri spodku (ráhno ju drží plochú)
  luff: number; // 0..1 plachta sa trepoce pri nábežnej hrane
  flutter: number; // trepotanie zadnej hrany
  luffOut?: number[]; // vydutie nábežnej hrany (spinaker)
  leechOut?: number;
}

function shapeFn(s: SailShape, t: number) {
  const a = Math.log(0.5) / Math.log(s.dp);
  const foot = sub(s.C, s.A), fl = Math.hypot(foot[0], foot[2]) || 1, fdir = [foot[0] / fl, 0, foot[2] / fl];
  return (u: number, v: number): number[] => {
    const sv = Math.sin(Math.PI * v);
    let Lp = [lerp(s.A[0], s.H[0], v), lerp(s.A[1], s.H[1], v), lerp(s.A[2], s.H[2], v)];
    if (s.luffOut) Lp = add(Lp, mulS(s.luffOut, Math.pow(sv, 0.8)));
    let E0 = [lerp(s.C[0], s.H[0], v), lerp(s.C[1], s.H[1], v), lerp(s.C[2], s.H[2], v)];
    E0 = add(E0, mulS(fdir, s.roach * Math.pow(sv, 0.9) * (1 - v * 0.3)));
    if (s.leechOut) E0 = add(E0, mulS(s.lee, s.leechOut * sv));
    // skrútenie: zadná hrana sa vyššie otvára na záveternú stranu
    const d0 = sub(E0, Lp), ch0 = len(d0) || 1e-3;
    let E = add(E0, mulS(s.lee, ch0 * Math.sin(s.twist * Math.pow(v, 1.4))));
    E = add(Lp, mulS(norm(sub(E, Lp)), ch0));
    const c = sub(E, Lp), ch = len(c) || 1e-3;
    const dl = (s.lee[0] * c[0] + s.lee[1] * c[1] + s.lee[2] * c[2]) / (ch * ch);
    const l = norm([s.lee[0] - c[0] * dl, s.lee[1] - c[1] * dl, s.lee[2] - c[2] * dl]);
    const ff = s.footDep + (1 - s.footDep) * Math.min(1, v / 0.18);
    const dv = s.dep * ff * (0.85 + 0.3 * sv);
    let cam = Math.sin(Math.PI * Math.pow(u, a));
    // povolená plachta: predná časť sa prehýba na druhú stranu a trepoce
    if (s.luff > 0.01) {
      const wave = 0.65 + 0.35 * Math.sin(t * 15 + v * 7 - u * 9);
      const back = s.luff * Math.sin(Math.PI * Math.min(1, u / 0.55)) * wave * (1 - u * 0.6);
      cam = cam * (1 - 0.7 * s.luff) - back * 1.4;
      cam += s.luff * 0.35 * Math.sin(t * 23 + u * 10 + v * 8) * Math.sin(Math.PI * u);
    }
    const lch = s.flutter * Math.max(0, (u - 0.8) / 0.2) ** 2 * Math.sin(t * 29 + v * 23 - u * 6);
    const off = ch * (dv * cam) + lch;
    return [Lp[0] + c[0] * u + l[0] * off, Lp[1] + c[1] * u + l[1] * off, Lp[2] + c[2] * u + l[2] * off];
  };
}

export interface BoatView {
  boat: Boat;
  update(): void;
  boatPos(): V3;
  boatR(): M3;
}

// geometria je spoločná pre všetky lode rovnakého typu
type YGeo = { hull: THREE.BufferGeometry | null; rig?: THREE.BufferGeometry; rudder: THREE.BufferGeometry; boom: THREE.BufferGeometry; rope: THREE.BufferGeometry };
const yGeos = new Map<string, YGeo>();
let ropeGeo0: THREE.BufferGeometry | null = null;
const ropeGeoShared = () => (ropeGeo0 ??= buildRopeGeometry());
let hempGeo0: THREE.BufferGeometry | null = null;
const hempGeo = () => (hempGeo0 ??= buildHempRope());

/** odvodené plachetnice: kajutovka 6 m a TP52 z rovnakého trupu s inými rozmermi */
export const SPECS: Record<string, YachtSpec> = {
  yacht: YACHT_SPEC,
  cabin: { sx: 0.82, sy: 0.88, sz: 0.72, ry: 0.72, ky: 0.42, cabY: 1.1, hull: '#e8dcc0', deck: '#d9d4c4', trim: '#8a6238', bowsprit: false },
  tp52: { sx: 1.68, sy: 1.05, sz: 1.92, ry: 1.95, ky: 1.45, cabY: 0.35, hull: '#2e3238', deck: '#b9bcbe', trim: '#1b1c1e', bowsprit: true },
};
let bMat: THREE.ShaderMaterial | null = null;
export const boatMat = () => (bMat ??= boatMaterial());

/** poloha a natočenie trupu (náklon, vlny, pri motorovom člne zdvihnutie provy) */
export function placeBoat(b: Boat): [V3, M3] {
  const sk = b.sink;
  return [[b.x, WL + b.bob - 0.05 + b.lift - sk * sk * 14, b.z], rot3(-b.hdg, b.pitch + b.trim - sk * 0.35, -(b.heel + b.rollW + sk * 0.25))];
}

/** kotevné lano od provy šikmo do vody */
export function anchorRope(scene: THREE.Object3D, bowLocal: number[], sternLocal: number[] = [0, bowLocal[1], -bowLocal[2]]) {
  const m = manualMesh(ropeGeoShared(), boatMat());
  // úväzné laná k mólu (z provy a kormy)
  const lines = [0, 1].map(() => manualMesh(ropeGeoShared(), boatMat()));
  scene.add(m, ...lines);
  return (b: Boat, bp: V3, BR: M3) => {
    const mo = b.moor;
    lines.forEach((l, i) => {
      l.visible = !!mo;
      if (!mo) return;
      const a = add(bp, mv3(BR, i ? sternLocal : bowLocal)), q = i ? mo.sternP : mo.bowP;
      const e = [q[0], WL + q[1], q[2]], d = sub(e, a), sag = [0, -Math.min(0.6, len(d) * 0.06), 0];
      const mid = add(mulS(add(a, e), 0.5), sag);
      setMatrix(l, mid, dirR(norm(d)), 0.016, 0.016, len(d));
    });
    m.visible = b.anchored;
    if (!m.visible) return;
    const a = add(bp, mv3(BR, bowLocal));
    const L = 4.5, dx = b.ax - a[0], dz = b.az - a[2], dl = Math.hypot(dx, dz) || 1;
    const e = [a[0] + (dx / dl) * L, WL - 2.2, a[2] + (dz / dl) * L], d = sub(e, a);
    setMatrix(m, mulS(add(a, e), 0.5), dirR(norm(d)), 0.012, 0.012, len(d));
  };
}

/** body oplachtenia a trupu jednej lode (z kódu alebo z modelu) */
interface Rig {
  goose: number[]; mainTop: number[]; mainBot: number[]; mainA: number[]; mainFoot: number; mainSheet: (cx: number) => number[];
  jibA: number[]; jibTop: number[]; jibFoot: number; jibLift: number; jibLead: (s: number) => number[];
  spiA: number[]; spiTop: number[]; spiK: number; spiSy: number; spiSz: number; spiLead: (s: number) => number[];
  rudder: number[]; tillerEnd: number[]; bow: number[]; stern: number[];
  sizes: [number, number][];
}

/** miesta posádky na modeloch: x = vzdialenosť od osi (strana podľa vetra), podlaha kokpitu */
export const MODEL_SEATS: Record<string, { helm: number[]; crew: number[][]; floor: number; rail?: (z: number) => number[] }> = {
  cabin: { helm: [0.55, 0.3, 2.25], crew: [[0.55, 0.3, 1.2]], floor: 0.0 },
  yacht: { helm: [0.68, 0.77, 3.3], crew: [[0.68, 0.77, 2.6]], floor: 0.46 },
  // TP52: posádka na lavici kokpitu na návetrnej strane, pred kormidelníkom
  tp52: { helm: [1.0, 0.86, 5.7], crew: [[1.0, 0.86, 4.85], [1.0, 0.86, 4.15], [1.0, 0.86, 3.45], [-1.0, 0.86, 4.5]], floor: 0.54 },
};
/** modely bez vlastného stožiara a lanovia – kreslí ich kód */
const RIG_FROM_CODE = new Set(['yacht']);

function codeRig(S: YachtSpec): Rig {
  const R = rigMap(S), Hm = hullMap(S), k = (S.sz + S.ry) / 2;
  return {
    goose: R([0, 1.72, -0.93]), mainTop: R([0, 12.35, -0.97]), mainBot: R([0, 1.95, -0.93]), mainA: R([0, 1.8, -0.93]), mainFoot: 3.3 * S.sz,
    mainSheet: (cx) => [clamp(cx, -0.55 * S.sx, 0.55 * S.sx), 0.52 * S.sy, 1.68 * S.sz],
    jibA: R([0, 1.1, -4.02]), jibTop: R([0, 10.85, -1.07]), jibFoot: 3.3 * S.sz, jibLift: 0.35 * S.sy, jibLead: (s) => Hm([s * 0.8, 1.2, 1.85]),
    spiA: R([0, 1.02, -5.12]), spiTop: R([0, 11.65, -1.05]), spiK: k, spiSy: S.sy, spiSz: S.sz, spiLead: (s) => Hm([s * 1.0, 1.05, 3.9]),
    rudder: Hm([0, 0, 4.16]), tillerEnd: [0, 1.08 * S.sy, -1.3 * Math.min(S.sz, 1.3)],
    bow: Hm([0, 0.95, -4.05]), stern: Hm([0, 0.9, 3.85]),
    sizes: [[10.5 * S.ry, 3.3 * S.sz], [9.8 * S.ry, 3.3 * S.sz], [10.6 * S.ry, 6.5 * k]],
  };
}

function modelRig(M: BoatModel, S: YachtSpec): Rig {
  const P = M.p, g = P('goose'), mh = P('main_head'), jA = P('jib_tack'), jH = P('jib_head'), jC = P('jib_clew');
  const bow = P('bow'), stern = P('stern'), hb = Math.abs(P('deck')[0]), dy = P('deck')[1];
  const L = stern[2] - bow[2], sz = L / 8, ry = (mh[1] - g[1]) / (12.35 - 1.72), sy = dy / 0.9, k = (sz + ry) / 2;
  const foot = M.v('boom_len') * 0.97, jibFoot = Math.hypot(jC[0] - jA[0], jC[2] - jA[2]);
  const jibTop = add(jA, mulS(sub(jH, jA), 1 / 0.97));
  const spiTopY = Math.max(jH[1], mh[1] * 0.96);
  const hasRud = M.parts.has('rudder');
  const rudder = hasRud ? P('pivot_rudder') : [0, 0, stern[2] + 0.06 * sz];
  return {
    goose: g, mainTop: [0, mh[1], mh[2] - 0.04], mainBot: [0, g[1] + 0.23, g[2]], mainA: [0, g[1] + 0.08, g[2]], mainFoot: foot,
    mainSheet: (cx) => [clamp(cx, -0.45 * hb, 0.45 * hb), dy - 0.3, g[2] + 0.77 * foot],
    jibA: jA, jibTop, jibFoot, jibLift: jC[1] - jA[1], jibLead: (s) => [s * 0.62 * hb, dy + 0.2, jC[2] + 0.7 * jibFoot],
    spiA: [0, bow[1] + 0.15, bow[2] - 0.6 * sz], spiTop: [0, spiTopY, jH[2] + 0.1], spiK: k, spiSy: sy, spiSz: sz,
    spiLead: (s) => [s * 0.85 * hb, dy + 0.15, stern[2] - 0.1 * L],
    rudder, tillerEnd: hasRud ? sub(P('tiller_end'), rudder) : [0, 1.08 * S.sy, -1.3 * Math.min(S.sz, 1.3)],
    bow: [0, bow[1] + 0.1, bow[2] + 0.15], stern: [0, stern[1] + 0.1, stern[2] - 0.15],
    sizes: [[mh[1] - g[1], foot], [len(sub(jH, jA)), jibFoot], [10.6 * ry, 6.5 * k]],
  };
}

/*
 * „Veko“ proti vode v lodi: neviditeľná plocha vo výške okraja boku (len do hĺbkového bufferu, vrstva vody,
 * kreslí sa pred vodou). Voda pod ňou – v kokpite, v otvorenom člne – sa nevykreslí; voda nad ňou
 * (potápajúca sa loď) áno. Tvar z vrcholov trupu: v N rezoch po dĺžke najširšie miesto a výška okraja tam.
 */
const LID_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
export const lidDbg = { show: false };
/** lim = len body trupu (bez lanovia a ráhien, ktoré sú v modeli Santa Márie súčasťou trupu) */
function addLid(hull: THREE.Object3D, N = 48, lim?: { maxX: number; maxY: number; z0: number; z1: number }, skip?: (o: THREE.Object3D) => boolean): void {
  hull.updateMatrixWorld(true);
  const inv = hull.matrixWorld.clone().invert(), v = new THREE.Vector3(), pts: number[] = [];
  hull.traverse((o) => {
    const g = (o as THREE.Mesh).isMesh && !skip?.(o) ? (o as THREE.Mesh).geometry : null;
    const pos = g?.getAttribute('position');
    if (!pos) return;
    const M = inv.clone().multiply(o.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(M);
      if (lim && (Math.abs(v.x) > lim.maxX || v.y > lim.maxY || v.z < lim.z0 || v.z > lim.z1)) continue;
      pts.push(v.x, v.y, v.z);
    }
  });
  if (pts.length < 9) return;
  let z0 = 1e9, z1 = -1e9;
  for (let i = 2; i < pts.length; i += 3) { z0 = Math.min(z0, pts[i]); z1 = Math.max(z1, pts[i]); }
  const dz = (z1 - z0) / N, half = new Float32Array(N).fill(0), top = new Float32Array(N).fill(-1e9);
  const bin = (z: number) => Math.min(N - 1, Math.max(0, Math.floor((z - z0) / dz)));
  for (let i = 0; i < pts.length; i += 3) { const k = bin(pts[i + 2]); half[k] = Math.max(half[k], Math.abs(pts[i])); }
  // okraj boku = najvyšší bod pri najširšom mieste rezu (zábradlie a sklo sú ďalej dnu)
  for (let i = 0; i < pts.length; i += 3) { const k = bin(pts[i + 2]); if (Math.abs(pts[i]) > half[k] * 0.97) top[k] = Math.max(top[k], pts[i + 1]); }
  const pos: number[] = [], ix: number[] = [];
  for (let k = 0; k < N; k++) {
    if (top[k] < -1e8) continue;
    // s obmedzením (karaka: silne zúžená prova) = najmenšia šírka zo susedných rezov, inak by veko v strede rezu trčalo z boku
    const hw = lim ? Math.min(half[k], half[Math.max(0, k - 1)] || half[k], half[Math.min(N - 1, k + 1)] || half[k]) : half[k];
    const z = z0 + (k + 0.5) * dz, w = hw * 0.94, y = top[k] - 0.03, n = pos.length / 3;
    pos.push(-w, y, z, w, y, z);
    if (n >= 2) ix.push(n - 2, n - 1, n, n - 1, n + 1, n);
  }
  // konce ostávajú v strede krajných rezov – veko nesmie presahovať trup (pod ním by chýbala voda)
  if (pos.length < 12) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  const lid = new THREE.Mesh(g, lidDbg.show ? new THREE.MeshBasicMaterial({ color: 0xff00ff, side: THREE.DoubleSide }) : LID_MAT);
  lid.layers.set(lidDbg.show ? 0 : WATER_LAYER);
  lid.renderOrder = -1;
  lid.frustumCulled = false;
  hull.add(lid);
}

export function buildYacht(scene: THREE.Object3D, b0: Boat): BoatView {
  const mat = boatMat();
  const S = SPECS[b0.type] ?? YACHT_SPEC, Hm = hullMap(S);
  const M = boatModel(b0.type);
  let yachtGeo = yGeos.get(b0.type);
  if (!yachtGeo) yGeos.set(b0.type, (yachtGeo = { hull: M ? null : buildHullGeometry(S), rudder: buildRudderGeometry(S), boom: buildBoomGeometry(S), rope: ropeGeoShared() }));
  const shadowed = <T extends THREE.Object3D>(m: T) => { m.layers.enable(SHADOW_LAYER); return m; };
  const G0 = M ? modelRig(M, S) : codeRig(S);
  const hull: THREE.Object3D = (M && modelPart(M, 'hull')) || shadowed(manualMesh(yachtGeo.hull ?? buildHullGeometry(S), mat));
  addLid(hull);
  const rudder: THREE.Object3D = (M && modelPart(M, 'rudder')) || shadowed(manualMesh(yachtGeo.rudder, mat));
  const boom: THREE.Object3D = (M && modelPart(M, 'boom')) || shadowed(manualMesh(yachtGeo.boom, mat));
  const extra: THREE.Object3D[] = [];
  // prívesný motor (kajutová): v motorovom režime spustený do vody a natáča sa s kormidlom, pod plachtami vyklopený
  const outboard = M && modelPart(M, 'outboard'), obPiv = M?.has('pivot_outboard') ? M.p('pivot_outboard') : [0, 0, 0];
  const obOff = M?.has('outboard_shaft') ? sub(M.p('outboard_shaft'), obPiv) : [0, 0, 0];
  let obTilt = b0.sailsUp ? 1 : 0, obT = G.simT;
  if (outboard) scene.add(outboard);
  if (M && RIG_FROM_CODE.has(b0.type)) {
    const top = M.p('mast_top'), g = M.p('goose'), st = M.p('stern'), d = M.p('deck');
    yachtGeo.rig ??= buildRigGeometry({ foot: [0, d[1] + 0.25, g[2]], top: [0, top[1], g[2] - 0.03], fore: M.p('jib_tack'), back: [0, st[1] + 0.15, st[2] - 0.2], halfB: Math.abs(d[0]), deckY: d[1] });
    extra.push(shadowed(manualMesh(yachtGeo.rig, mat)));
  }
  const ropeGeo = yachtGeo.rope;
  const ropes = [0, 1, 2].map(() => shadowed(manualMesh(ropeGeo, mat)));

  const main = new SailMesh(16, 22, sailMaterial(0, ...G0.sizes[0]));
  const jib = new SailMesh(12, 18, sailMaterial(1, ...G0.sizes[1]));
  const spi = new SailMesh(16, 20, sailMaterial(2, ...G0.sizes[2]));

  scene.add(hull, rudder, boom, ...extra, ...ropes, main.mesh, jib.mesh, spi.mesh);
  const anchor = anchorRope(scene, G0.bow, G0.stern);
  const n0 = yachtN++ * 3, crew = yachtCrew(scene, b0.type, Hm, [helmAvatar(b0, YACHT_CREW[n0 % YACHT_CREW.length])], M ? MODEL_SEATS[b0.type] : undefined);
  // koniec kormidlovej páky v súradniciach kormidla
  const tillerEnd = G0.tillerEnd;

  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);
  let lastT = G.simT, mLuff = 0, hLuff = 0, spiTh = NaN;

  const rope = (m: THREE.Mesh, a: number[], b: number[], r = 0.011) => {
    const wa = add(bp, mv3(BR, a)), wb = add(bp, mv3(BR, b)), d = sub(wb, wa), l = len(d);
    m.visible = l > 0.05;
    if (m.visible) setMatrix(m, mulS(add(wa, wb), 0.5), dirR(norm(d)), r, r, l);
  };

  function buildSails() {
    const t = G.simT, dt = clamp(t - lastT, 0, 0.1);
    lastT = t;
    const al = b0.alphas;
    mLuff += ((al.mLuff ? 1 : 0) - mLuff) * Math.min(1, dt * 5);
    hLuff += ((al.hLuff ? 1 : 0) - hLuff) * Math.min(1, dt * 5);
    const aws = b0.AW.s, fill = clamp(aws / 3.5, 0.15, 1);
    const flut = (0.004 + 0.0022 * aws) * fill;

    { // hlavná plachta
      const b = b0.boomA, c = [Math.sin(b), 0, Math.cos(b)], sg = Math.sign(b || 1), lee = [Math.cos(b) * sg, 0, -Math.sin(b) * sg];
      // stiahnutá plachta: vrchol (hlava) klesá po stožiari k ráhnu
      const u = b0.mainUp, top = G0.mainTop, bot = G0.mainBot, F = G0.mainFoot;
      const A = G0.mainA, H = [0, lerp(bot[1], top[1], u), lerp(bot[2], top[2], u)], C = add(A, add(mulS(c, F), [0, 0.04, 0]));
      main.mesh.visible = u > 0.02;
      if (main.mesh.visible) main.set(shapeFn({
        A, H, C, lee, dep: (0.07 + 0.05 * b0.main) * (0.5 + 0.5 * fill) * u, dp: 0.45, twist: 0.1 + b0.main * 0.38,
        roach: 0.5, footDep: 0.35, luff: mLuff, flutter: flut,
      }, t));
      rope(ropes[0], add(G0.goose, mulS(c, 0.77 * F)), G0.mainSheet(c[0] * 0.77 * F));
    }
    // predná plachta: pri výmene sa jedna spúšťa a druhá vyťahuje
    const ch = b0.change;
    const hs = (ch > 0 ? (ch > 4 ? (ch - 4) / 4 : (4 - ch) / 4) : 1) * b0.headUp;
    // headsail sa prepne v polovici výmeny (main.ts): najprv sa spúšťa stará plachta, potom sa vyťahuje nová
    const showSpi = b0.headsail === 'spi';
    const b = wrapA(b0.headA), c = [Math.sin(b), 0, Math.cos(b)], sg = Math.sign(b || 1), lee = [Math.cos(b) * sg, 0, -Math.sin(b) * sg];
    jib.mesh.visible = !showSpi && hs > 0.03;
    spi.mesh.visible = showSpi && hs > 0.03;
    ropes[1].visible = ropes[2].visible = false;
    if (jib.mesh.visible) {
      const A = G0.jibA, top = G0.jibTop;
      const H = [lerp(A[0], top[0], 0.97 * hs), lerp(A[1], top[1], 0.97 * hs), lerp(A[2], top[2], 0.97 * hs)];
      const C = add(A, [c[0] * G0.jibFoot, G0.jibLift, c[2] * G0.jibFoot]);
      jib.set(shapeFn({
        A, H, C, lee, dep: (0.08 + 0.05 * b0.head) * (0.5 + 0.5 * fill) * hs, dp: 0.38, twist: 0.14 + b0.head * 0.32,
        roach: 0, footDep: 0.8, luff: hLuff, flutter: flut * 0.8,
      }, t));
      rope(ropes[1], C, G0.jibLead(Math.sign(C[0] || 1)));
    }
    if (spi.mesh.visible) {
      // spinaker pri prehadzovaní prechádza pred prednou hranou (okolo provy), nie cez stožiar:
      // uhol sa drží v (0, 2π), kde π = rovno pred loďou
      const tg = wrapA(b0.headA), tg2 = tg > 0 ? tg : tg + Math.PI * 2;
      spiTh = Number.isNaN(spiTh) ? tg2 : spiTh + clamp(tg2 - spiTh, -1.8 * dt, 1.8 * dt);
      const sth = Math.sin(spiTh), cth = Math.cos(spiTh), ss = sth >= 0 ? 1 : -1, reach = 0.55 + 0.45 * Math.min(1, Math.abs(sth) * 1.6);
      const sLee = [cth * ss, 0, -sth * ss], k = G0.spiK;
      const A = G0.spiA, top = G0.spiTop;
      const H = [lerp(A[0], top[0], hs), lerp(A[1], top[1], hs), lerp(A[2], top[2], hs)];
      const C = add(A, [sth * 7.0 * k * reach, 1.3 * hs * G0.spiSy, cth * 6.2 * k * reach - 2.0 * G0.spiSz * reach]);
      const lee = sLee;
      spi.set(shapeFn({
        A, H, C, lee, dep: 0.27 * (0.4 + 0.6 * fill) * hs, dp: 0.45, twist: 0.2, roach: 0, footDep: 0.75, luff: hLuff,
        flutter: flut * 1.5, luffOut: mulS(norm(add([0, 0, -1], mulS(lee, 0.7))), 1.1 * k * hs * fill), leechOut: 0.9 * k * hs * fill,
      }, t));
      rope(ropes[2], C, G0.spiLead(Math.sign(C[0] || 1)));
    }
  }

  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      for (const e of extra) setMatrix(e, bp, BR);
      setMatrix(boom, add(bp, mv3(BR, G0.goose)), mulR(BR, rot3(b0.boomA, 0, 0)));
      const rp = add(bp, mv3(BR, G0.rudder)), rR = mulR(BR, rot3(b0.rud, 0, 0));
      setMatrix(rudder, rp, rR);
      buildSails();
      for (const s of [main, jib, spi]) setMatrix(s.mesh, bp, BR);
      if (outboard) {
        const dt = clamp(G.simT - obT, 0, 0.1);
        obT = G.simT;
        obTilt = clamp(obTilt + (b0.sailsUp ? dt : -dt) * 0.7, 0, 1);
        const e = obTilt * obTilt * (3 - 2 * obTilt), th = -1.3 * e, c = Math.cos(th), s = Math.sin(th);
        const Rt: M3 = [1, 0, 0, 0, c, -s, 0, s, c];
        // natáčanie okolo hriadeľa (zvislá os v spustenej polohe), pri behu jemné chvenie
        const Rl = mulR(Rt, rot3(b0.rud * 1.3, 0, 0));
        const shake = b0.rpm > 100 ? Math.sin(G.simT * 95) * 0.0035 : 0;
        const pl = add(add(obPiv, sub(mv3(Rt, obOff), mv3(Rl, obOff))), [0, shake, 0]);
        setMatrix(outboard, add(bp, mv3(BR, pl)), mulR(BR, Rl));
      }
      crew?.(b0, bp, BR, add(rp, mv3(rR, tillerEnd)));
      anchor(b0, bp, BR);
    },
  };
}
/** bóje regaty */
export function buildBuoys(scene: THREE.Object3D): () => void {
  // bóje regaty
  const yb = new MeshBuilder();
  yb.cyl(0, -0.5, 0, 0.9, 1.4, 10, hx('#ff7a1a'), hx('#ff9a3a'));
  yb.pyr(0, 0.9, 0, 0.9, 1.2, 10, hx('#ff7a1a'), hx('#ff8f2c'));
  yb.box(0, 2.8, 0, 0.05, 2, 0.05, hx('#333333'));
  yb.box(0.45, 3.4, 0, 0.9, 0.6, 0.03, hx('#ffd23f'));
  const buoyGeo = yb.geometry();
  const fm = flatMaterial();
  const buoys = [0, 1, 2, 3, 4].map(() => manualMesh(buoyGeo, fm));

  scene.add(...buoys);
  return () => {
    for (let i = 0; i < buoys.length; i++) {
      const mk = reg.on ? reg.buoys[i] : jobBuoys()[i];
      buoys[i].visible = !!mk;
      if (mk) setMatrix(buoys[i], [mk[0], WL + waveH(mk[0], mk[1]), mk[1]], rot3(0, 0, 0), 1.6, 1.6, 1.6);
    }
  };
}

let runGeo: { hull: THREE.BufferGeometry; motor: THREE.BufferGeometry } | null = null;

/** motorový čln: trup s konzolou a prívesný motor, ktorý sa natáča volantom */
export function buildRunabout(scene: THREE.Object3D, b0: Boat): BoatView {
  const MD = boatModel('runabout');
  if (MD) return buildModelHull(scene, b0, MD, (bp, BR) => {
    const drv = runaboutDriver(scene, helmAvatar(b0, 'Male_Adult_06'), { hip: add(MD.p('seat'), [0, 0.1, 0]), wheel: MD.p('wheel'), floor: MD.p('floor')[1] });
    return () => drv?.(b0, bp(), BR());
  });
  runGeo ??= { hull: buildRunaboutHull(), motor: buildOutboard() };
  const mat = boatMat();
  const hull = manualMesh(runGeo.hull, mat), motor = manualMesh(runGeo.motor, mat);
  addLid(hull);
  hull.layers.enable(SHADOW_LAYER);
  motor.layers.enable(SHADOW_LAYER);
  scene.add(hull, motor);
  const anchor = anchorRope(scene, [0, 0.95, -2.75], [0, 0.95, 2.45]);
  const driver = runaboutDriver(scene, helmAvatar(b0, 'Male_Adult_06'));
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      // motor sa pri spätnom chode nenakláňa, pri kĺzaní mierne vyklopený
      setMatrix(motor, add(bp, mv3(BR, [0, 0.02, RZ_STERN + 0.04])), mulR(BR, mulR(rot3(b0.rud, 0, 0), rot3(0, -0.04 - b0.lift * 0.3, 0))));
      driver?.(b0, bp, BR);
      anchor(b0, bp, BR);
    },
  };
}

let carGeo: { hull: THREE.BufferGeometry; sails: THREE.BufferGeometry[]; lateen: THREE.BufferGeometry } | null = null;

/** karaka Santa María (skrytá loď): ráhnové plachty sa natáčajú s ráhnom (boomA), pri sťahovaní sa skracujú k ráhnu */
export function buildCarrack(scene: THREE.Object3D, b0: Boat): BoatView {
  const M = boatModel('santamaria');
  if (M) return buildCarrackModel(scene, b0, M);
  carGeo ??= { hull: buildCarrackHull(), sails: YARDS.map((y) => buildSquareSail(y.w, y.h, y.cross)), lateen: buildLateen() };
  const mat = boatMat();
  const sh = (m: THREE.Mesh) => { m.layers.enable(SHADOW_LAYER); return m; };
  const hull = sh(manualMesh(carGeo.hull, mat));
  addLid(hull);
  const sails = carGeo.sails.map((g) => sh(manualMesh(g, mat)));
  const lateen = sh(manualMesh(carGeo.lateen, mat));
  scene.add(hull, lateen, ...sails);
  const anchor = anchorRope(scene, [0, 3.6, CZ_BOW + 0.3], [0, 4.6, CZ_STERN - 0.3]);
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      const vis = !b0.hidden;
      hull.visible = vis;
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      // ráhno sa natáča ako ráhno plachetnice: boomA = uhol od osi lode; vydutie na závetrie
      const b = b0.boomA, sg = Math.sign(b || 1), R = mulR(BR, rot3(b, 0, 0));
      YARDS.forEach((y, i) => {
        const up = i === 2 ? b0.headUp : b0.mainUp;
        sails[i].visible = vis;
        setMatrix(sails[i], add(bp, mv3(BR, [0, y.y, y.mast])), R, sg * (0.25 + 0.75 * clamp(b0.AW.s / 3, 0, 1)), Math.max(0.04, up), 1);
      });
      lateen.visible = vis && b0.mainUp > 0.05;
      setMatrix(lateen, add(bp, mv3(BR, [0, 0, MAST.mizzen])), mulR(BR, rot3(b * 0.6, 0, 0)), sg, 1, 1);
      anchor(b0, bp, BR);
    },
  };
}

/**
 * Santa María: z lanovia v modeli (sieť s ~4500 vrcholmi) vyhodí laná, ktoré vedú k ramenám pôvodných ráhien
 * (brasy, šoty, ťahy – v hre sa ráhna točia inak, tieto by viseli vo vzduchu). Vanty, štagy a výbleňky ostávajú.
 * Súvislé kúsky siete sa nájdu cez spoločné vrcholy; kúsok sa vyhodí, keď má bod ďaleko od stožiara vysoko (na ráhne),
 * ďaleko za bokom alebo za kormou (mezana). Vráti sieť lanovia (bez nej sa počíta veko).
 */
function cutModelRopes(hull: THREE.Object3D): THREE.Object3D | null {
  let rope: THREE.Mesh | null = null;
  hull.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.getAttribute('position').count === 4495) rope = m; });
  if (!rope) return null;
  const g = (rope as THREE.Mesh).geometry, idx = g.getIndex();
  if (!idx || g.userData.cut) return rope;
  g.userData.cut = true;
  const pos = g.getAttribute('position'), n = pos.count, par = new Int32Array(n).map((_, i) => i);
  const f = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const join = (a: number, b: number) => { par[f(a)] = f(b); };
  for (let i = 0; i < idx.count; i += 3) { join(idx.getX(i), idx.getX(i + 1)); join(idx.getX(i), idx.getX(i + 2)); }
  const key = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 500) + ',' + Math.round(pos.getY(i) * 500) + ',' + Math.round(pos.getZ(i) * 500), j = key.get(k);
    if (j === undefined) key.set(k, i); else join(i, j);
  }
  const drop = new Set<number>();
  for (let i = 0; i < n; i++) {
    const x = Math.abs(pos.getX(i)), y = pos.getY(i), z = pos.getZ(i);
    if ((x > 2.5 && y > 8) || (x > 4 && y > 6.5) || x > 5 || z > 12.5 || (z < -12.3 && y < 4)) drop.add(f(i));
  }
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) if (!drop.has(f(idx.getX(i)))) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  g.setIndex(keep);
  return rope;
}

/** Santa María z modelu: ráhna s plachtami sa otáčajú okolo stožiarov, pri sťahovaní sa plachta zdvíha k ráhnu */
function buildCarrackModel(scene: THREE.Object3D, b0: Boat, M: BoatModel): BoatView {
  const hull = modelPart(M, 'hull')!;
  // veko len z trupu po palubu kaštieľov (lanovie a ráhna v modeli by z neho urobili obrovské plochy s vodou)
  // statické laná modelu vedú k pôvodným ráhnam – nahrádzajú ich pohyblivé laná v carrackRig.ts
  const ropes = cutModelRopes(hull);
  // veko len z obšívky trupu (sieť s 19032 vrcholmi): kotvy, ráhnové plošiny a laná trčia z boku a veko by bolo širšie ako trup
  void ropes;
  addLid(hull, 48, { maxX: b0.def.beam + 0.4, maxY: 6.2, z0: M.p('bow')[2], z1: M.p('stern')[2] }, (o) => (o as THREE.Mesh).geometry.getAttribute('position').count !== 19032);
  // plachty a ráhna z modelu sa nepoužívajú – vlastné oplachtenie (carrackRig.ts); drevo ráhien z modelu
  let yardMat: THREE.Material | null = null;
  modelPart(M, 'm_yards')?.traverse((o) => { if ((o as THREE.Mesh).isMesh && !yardMat) yardMat = (o as THREE.Mesh).material as THREE.Material; });
  const rig = buildCarrackRig(scene, yardMat ?? boatMat(), () => manualMesh(hempGeo(), boatMat()));
  scene.add(hull);
  const anchor = anchorRope(scene, M.p('bow'), M.p('stern'));
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0), lastT = G.simT;
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      const vis = !b0.hidden;
      hull.visible = vis;
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      const dt = clamp(G.simT - lastT, 0, 0.1);
      lastT = G.simT;
      // zdanlivý vietor v súradniciach lode [m/s]: kam fúka (AW.a > 0 = z pravoboku)
      const a = b0.AW.a, ws = b0.AW.s;
      rig(bp, BR, carrackView(b0), [-Math.sin(a) * ws, 0, Math.cos(a) * ws], vis, dt);
      anchor(b0, bp, BR);
    },
  };
}

/** loď z modelu bez pohyblivých častí (motorový čln): trup, kotva a posádka (extra dostane polohu lode) */
function buildModelHull(scene: THREE.Object3D, b0: Boat, M: BoatModel, extra: (bp: () => V3, BR: () => M3) => () => void): BoatView {
  const hull = modelPart(M, 'hull')!;
  addLid(hull);
  scene.add(hull);
  const anchor = anchorRope(scene, M.p('bow'), M.p('stern'));
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);
  const ex = extra(() => bp, () => BR);
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      ex();
      anchor(b0, bp, BR);
    },
  };
}

let rowGeo: { hull: THREE.BufferGeometry; oar: THREE.BufferGeometry; oarBare: THREE.BufferGeometry } | null = null;

/** veslica: dve veslá sa pri zábere otáčajú okolo čapov, list sa ponára */
export function buildRowboat(scene: THREE.Object3D, b0: Boat): BoatView {
  rowGeo ??= { hull: buildRowboatHull(), oar: buildOar(), oarBare: buildOar(false) };
  const mat = boatMat();
  const MD = boatModel('veslica');
  // čln z modelu (škótsky „fourareen“ – tradičný čln s kolíkmi na veslá, ako člny karák) alebo z kódu
  const hull: THREE.Object3D = MD ? modelPart(MD, 'hull')! : manualMesh(rowGeo.hull, mat);
  addLid(hull);
  const OL = MD ? { x: MD.p('thole')[0], y: MD.p('thole')[1] + 0.05, z: MD.p('thole')[2] } : OARLOCK;
  // veslár: model nemá lavičky – sedačka sa dopĺňa v kóde
  const TH = MD ? MD.p('thwart') : [0, 0.25, OARLOCK.z - 0.4];
  const thwart = MD ? manualMesh(buildThwart(TH[2], TH[1] + 0.07, 1.1), mat) : null;
  const rower = rowerCrew(scene, helmAvatar(b0, 'Male_Adult_16'), [0, TH[1] + 0.17, TH[2]], MD ? -0.03 : 0.05);
  const oars = [0, 1].map(() => manualMesh(rower ? rowGeo!.oarBare : rowGeo!.oar, mat));
  hull.layers.enable(SHADOW_LAYER);
  scene.add(hull, ...oars);
  if (thwart) scene.add(thwart);
  const anchor = MD ? anchorRope(scene, add(MD.p('bow'), [0, 0, 0.1]), add(MD.p('stern'), [0, 0, -0.1])) : anchorRope(scene, [0, 0.75, -2.0], [0, 0.6, 2.0]);
  const grip = new THREE.Vector3(-0.72, 0, 0);
  const handles: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      const vis = !b0.hidden;
      hull.visible = vis;
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      if (thwart) { thwart.visible = vis; setMatrix(thwart, bp, BR); }
      const ph = b0.oarPh, row = Math.abs(b0.thr) > 0.03 || Math.abs(b0.r) > 0.05;
      [-1, 1].forEach((s, i) => {
        oars[i].visible = vis;
        // záber: list ide od provy ku korme vo vode, späť nad vodou; pri zatáčaní jedno veslo viac
        const sw = row ? Math.sin(ph) * 0.55 : 0.35, dip = row ? (Math.cos(ph) > 0 ? -0.22 : 0.12) : -0.05;
        const R = mulR(BR, mulR(rot3(s > 0 ? -sw : sw, 0, 0), rot3(0, 0, s > 0 ? dip : -dip)));
        setMatrix(oars[i], add(bp, mv3(BR, [s * OL.x, OL.y, OL.z])), s > 0 ? R : mulR(R, rot3(Math.PI, 0, 0)));
        // rukoväť vo svete pre ruky veslára
        oars[i].updateMatrixWorld();
        handles[i].copy(grip).applyMatrix4(oars[i].matrixWorld);
      });
      rower?.(b0, bp, BR, handles);
      anchor(b0, bp, BR);
    },
  };
}

let shipGeo: THREE.BufferGeometry | null = null;

/** výletná loď MP Orava */
export function buildShip(scene: THREE.Object3D, b0: Boat): BoatView {
  shipGeo ??= buildShipHull();
  const hull = manualMesh(shipGeo, boatMat());
  hull.layers.enable(SHADOW_LAYER);
  scene.add(hull);
  const anchor = anchorRope(scene, [0, sheerS(0.02) + 0.3, SZ_BOW + 0.6], [0, sheerS(1) + 0.3, SZ_STERN - 0.5]);
  const crew = shipCrew(scene, b0);
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      crew?.(b0, bp, BR);
      anchor(b0, bp, BR);
    },
  };
}

export function buildBoatView(scene: THREE.Object3D, b: Boat): BoatView {
  if (b.type === 'orava') return buildShip(scene, b);
  if (b.type === 'santamaria') return buildCarrack(scene, b);
  if (b.type === 'veslica') return buildRowboat(scene, b);
  return b.type === 'runabout' ? buildRunabout(scene, b) : b.type === 'dinghy' ? buildDinghy(scene, b) : buildYacht(scene, b);
}

let dGeo: { hull: THREE.BufferGeometry; rudder: THREE.BufferGeometry; ext: THREE.BufferGeometry; boom: THREE.BufferGeometry; sailor: { legs: THREE.BufferGeometry; body: THREE.BufferGeometry }[] } | null = null;

/** okruhová jednoplachetnica: jedna plachta, kormidelník vysedáva na návetrnej strane */
export function buildDinghy(scene: THREE.Object3D, b0: Boat): BoatView {
  dGeo ??= { hull: buildDinghyHull(), rudder: buildDinghyRudder(), ext: buildDinghyExt(), boom: buildDinghyBoom(), sailor: [buildSailor(-1), buildSailor(1)] };
  const mat = boatMat();
  const sh = (m: THREE.Mesh) => { m.layers.enable(SHADOW_LAYER); return m; };
  const hull = sh(manualMesh(dGeo.hull, mat)), rudder = sh(manualMesh(dGeo.rudder, mat)), boom = sh(manualMesh(dGeo.boom, mat));
  addLid(hull);
  const sailors = dGeo.sailor.map((g) => sh(manualMesh(g.body, mat))), legs = dGeo.sailor.map((g) => sh(manualMesh(g.legs, mat)));
  const sheet = sh(manualMesh(ropeGeoShared(), mat)), tail = sh(manualMesh(ropeGeoShared(), mat)), ext = sh(manualMesh(dGeo.ext, mat));
  const main = new SailMesh(14, 20, sailMaterial(0, 5.4, 2.75));
  scene.add(hull, rudder, boom, ...sailors, ...legs, sheet, tail, ext, main.mesh);
  const anchor = anchorRope(scene, [0, 0.45, -2.05], [0, 0.4, 2.0]);
  const crew = dinghySailor(scene, helmAvatar(b0, DINGHY_CREW[dinghyN++ % DINGHY_CREW.length]));
  if (crew) for (const m of [...sailors, ...legs]) m.visible = false;
  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0), lastT = G.simT, mLuff = 0;
  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      [bp, BR] = placeBoat(b0);
      if (b0.capsized) bp = [bp[0], bp[1] - 0.15, bp[2]];
      setMatrix(hull, bp, BR);
      setMatrix(rudder, add(bp, mv3(BR, [0, 0, DZ_STERN + 0.02])), mulR(BR, rot3(b0.rud, 0, 0)));
      setMatrix(boom, add(bp, mv3(BR, [0, 0.95, D_MAST_Z])), mulR(BR, rot3(b0.boomA, 0, 0)));
      // kormidelník: pri obrate prelieza cez loď, vysedávanie = náklon von
      const rudR = mulR(BR, rot3(b0.rud, 0, 0)), rudP = add(bp, mv3(BR, [0, 0, DZ_STERN + 0.02]));
      const tEnd = add(rudP, mv3(rudR, D_TILLER_END));
      const hands = crew ? crew(b0, bp, BR, tEnd) : null;
      const rod = (m: THREE.Mesh, a: number[], c: number[], r: number) => { const d = sub(c, a); setMatrix(m, mulS(add(a, c), 0.5), dirR(norm(d)), r, r, len(d)); };
      rod(ext, tEnd, hands ? hands.aft : add(rudP, mv3(rudR, D_EXT_FREE)), 0.01);
      tail.visible = !!hands;
      if (hands) rod(tail, add(bp, mv3(BR, [0, 0.42, 1.85])), hands.fwd, 0.006);
      if (!crew) {
        const sd = b0.side, sg = sd >= 0 ? 1 : 0, lean = (b0.capsized ? 0.2 : 0.12 + 0.92 * b0.head) * Math.abs(sd);
        sailors[1 - sg].visible = legs[1 - sg].visible = false;
        const hip = [sd * 0.6, 0.42, 0.75];
        sailors[sg].visible = legs[sg].visible = true;
        setMatrix(legs[sg], add(bp, mv3(BR, hip)), BR);
        setMatrix(sailors[sg], add(bp, mv3(BR, hip)), mulR(BR, rot3(0, 0, -lean * (sd >= 0 ? 1 : -1))));
      }
      // plachta
      const t = G.simT, dt = clamp(t - lastT, 0, 0.1);
      lastT = t;
      mLuff += ((b0.alphas.mLuff ? 1 : 0) - mLuff) * Math.min(1, dt * 5);
      const aws = b0.AW.s, fill = clamp(aws / 3.5, 0.15, 1) * (b0.capsized ? 0.2 : 1);
      const b = b0.boomA, c = [Math.sin(b), 0, Math.cos(b)], sgn = Math.sign(b || 1), lee = [Math.cos(b) * sgn, 0, -Math.sin(b) * sgn];
      const u = b0.mainUp, A = [0, 0.97, D_MAST_Z], top = [0, 6.3, D_MAST_Z - 0.04];
      const H = [0, lerp(1.1, top[1], u), lerp(A[2], top[2], u)], C = add(A, add(mulS(c, 2.75), [0, 0.03, 0]));
      main.mesh.visible = u > 0.02;
      if (main.mesh.visible) main.set(shapeFn({
        A, H, C, lee, dep: (0.08 + 0.05 * b0.main) * (0.5 + 0.5 * fill) * u, dp: 0.45, twist: 0.12 + b0.main * 0.4,
        roach: 0.35, footDep: 0.5, luff: mLuff, flutter: (0.004 + 0.002 * aws) * fill,
      }, t));
      setMatrix(main.mesh, bp, BR);
      const wa = add(bp, mv3(BR, add(A, mulS(c, 2.6)))), wb = add(bp, mv3(BR, [0, 0.42, 1.85])), d = sub(wb, wa);
      setMatrix(sheet, mulS(add(wa, wb), 0.5), dirR(norm(d)), 0.008, 0.008, len(d));
      anchor(b0, bp, BR);
    },
  };
}
