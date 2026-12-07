import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial, manualMesh, setMatrix } from '../core/materials';
import { add, clamp, dirR, hx, len, lerp, mulR, mulS, mv3, norm, rot3, sub, wrapA, type M3, type V3 } from '../core/math';
import { G, type Boat } from '../game/state';
import { reg } from '../game/regatta';
import { jobBuoys } from '../game/career';
import { waveH } from '../game/waves';
import { SHADOW_LAYER } from '../render/shadow';
import { boatMaterial, sailMaterial } from './boatMaterials';
import { YACHT_SPEC, buildBoomGeometry, buildHullGeometry, buildRopeGeometry, buildRudderGeometry, hullMap, rigMap, type YachtSpec } from './boatModel';
import { DZ_STERN, D_MAST_Z, buildDinghyBoom, buildDinghyHull, buildDinghyRudder, buildSailor, buildDinghyExt, D_TILLER_END, D_EXT_FREE } from './dinghyModel';
import { RZ_STERN, buildOutboard, buildRunaboutHull } from './runaboutModel';
import { buildShipHull, sheerS } from './shipModel';
import { CZ_BOW, CZ_STERN, MAST, OARLOCK, YARDS, buildCarrackHull, buildLateen, buildOar, buildRowboatHull, buildSquareSail } from './eggModels';
import { WL } from './data';
import { dinghySailor, runaboutDriver, shipCrew, yachtCrew } from './crew';
import type { Avatar } from './people';

const DINGHY_CREW: Avatar[] = ['Sports_Male_04', 'Male_Adult_16', 'Female_Adult_17', 'Male_Adult_06', 'Female_Party_02', 'Male_Adult_09'];
const YACHT_CREW: Avatar[] = ['Male_Adult_01', 'Female_Adult_17', 'Male_Adult_06', 'Male_Adult_16', 'Female_Adult_01', 'Male_Adult_09', 'Sports_Male_04', 'Female_Party_02'];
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
type YGeo = { hull: THREE.BufferGeometry; rudder: THREE.BufferGeometry; boom: THREE.BufferGeometry; rope: THREE.BufferGeometry };
const yGeos = new Map<string, YGeo>();
let ropeGeo0: THREE.BufferGeometry | null = null;
const ropeGeoShared = () => (ropeGeo0 ??= buildRopeGeometry());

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

export function buildYacht(scene: THREE.Object3D, b0: Boat): BoatView {
  const mat = boatMat();
  const S = SPECS[b0.type] ?? YACHT_SPEC, R = rigMap(S), Hm = hullMap(S), k = (S.sz + S.ry) / 2;
  let yachtGeo = yGeos.get(b0.type);
  if (!yachtGeo) yGeos.set(b0.type, (yachtGeo = { hull: buildHullGeometry(S), rudder: buildRudderGeometry(S), boom: buildBoomGeometry(S), rope: ropeGeoShared() }));
  const shadowed = (m: THREE.Mesh) => { m.layers.enable(SHADOW_LAYER); return m; };
  const hull = shadowed(manualMesh(yachtGeo.hull, mat));
  const rudder = shadowed(manualMesh(yachtGeo.rudder, mat));
  const boom = shadowed(manualMesh(yachtGeo.boom, mat));
  const ropeGeo = yachtGeo.rope;
  const ropes = [0, 1, 2].map(() => shadowed(manualMesh(ropeGeo, mat)));

  const main = new SailMesh(16, 22, sailMaterial(0, 10.5 * S.ry, 3.3 * S.sz));
  const jib = new SailMesh(12, 18, sailMaterial(1, 9.8 * S.ry, 3.3 * S.sz));
  const spi = new SailMesh(16, 20, sailMaterial(2, 10.6 * S.ry, 6.5 * k));

  scene.add(hull, rudder, boom, ...ropes, main.mesh, jib.mesh, spi.mesh);
  const anchor = anchorRope(scene, Hm([0, 0.95, -4.05]), Hm([0, 0.9, 3.85]));
  const n0 = yachtN++ * 3, crew = yachtCrew(scene, b0.type, Hm, YACHT_CREW.map((_, i) => YACHT_CREW[(n0 + i) % YACHT_CREW.length]));
  // koniec kormidlovej páky v súradniciach kormidla (rovnaká mierka ako buildRudderGeometry)
  const tillerEnd = [0, 1.08 * S.sy, -1.3 * Math.min(S.sz, 1.3)];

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
      const u = b0.mainUp, top = R([0, 12.35, -0.97]), bot = R([0, 1.95, -0.93]);
      const A = R([0, 1.8, -0.93]), H = [0, lerp(bot[1], top[1], u), lerp(bot[2], top[2], u)], C = add(A, add(mulS(c, 3.3 * S.sz), [0, 0.04, 0]));
      main.mesh.visible = u > 0.02;
      if (main.mesh.visible) main.set(shapeFn({
        A, H, C, lee, dep: (0.07 + 0.05 * b0.main) * (0.5 + 0.5 * fill) * u, dp: 0.45, twist: 0.1 + b0.main * 0.38,
        roach: 0.5, footDep: 0.35, luff: mLuff, flutter: flut,
      }, t));
      rope(ropes[0], add(A, mulS(c, 2.55 * S.sz)), [clamp(c[0] * 2.55 * S.sz, -0.55 * S.sx, 0.55 * S.sx), 0.52 * S.sy, 1.68 * S.sz]);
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
      const A = R([0, 1.1, -4.02]), top = R([0, 10.85, -1.07]);
      const H = [lerp(A[0], top[0], 0.97 * hs), lerp(A[1], top[1], 0.97 * hs), lerp(A[2], top[2], 0.97 * hs)];
      const C = add(A, [c[0] * 3.3 * S.sz, 0.35 * S.sy, c[2] * 3.3 * S.sz]);
      jib.set(shapeFn({
        A, H, C, lee, dep: (0.08 + 0.05 * b0.head) * (0.5 + 0.5 * fill) * hs, dp: 0.38, twist: 0.14 + b0.head * 0.32,
        roach: 0, footDep: 0.8, luff: hLuff, flutter: flut * 0.8,
      }, t));
      const side = Math.sign(C[0] || 1);
      rope(ropes[1], C, Hm([side * 0.8, 1.2, 1.85]));
    }
    if (spi.mesh.visible) {
      // spinaker pri prehadzovaní prechádza pred prednou hranou (okolo provy), nie cez stožiar:
      // uhol sa drží v (0, 2π), kde π = rovno pred loďou
      const tg = wrapA(b0.headA), tg2 = tg > 0 ? tg : tg + Math.PI * 2;
      spiTh = Number.isNaN(spiTh) ? tg2 : spiTh + clamp(tg2 - spiTh, -1.8 * dt, 1.8 * dt);
      const sth = Math.sin(spiTh), cth = Math.cos(spiTh), ss = sth >= 0 ? 1 : -1, reach = 0.55 + 0.45 * Math.min(1, Math.abs(sth) * 1.6);
      const sLee = [cth * ss, 0, -sth * ss];
      const A = R([0, 1.02, -5.12]), top = R([0, 11.65, -1.05]);
      const H = [lerp(A[0], top[0], hs), lerp(A[1], top[1], hs), lerp(A[2], top[2], hs)];
      const C = add(A, [sth * 7.0 * k * reach, 1.3 * hs * S.sy, cth * 6.2 * k * reach - 2.0 * S.sz * reach]);
      const lee = sLee;
      spi.set(shapeFn({
        A, H, C, lee, dep: 0.27 * (0.4 + 0.6 * fill) * hs, dp: 0.45, twist: 0.2, roach: 0, footDep: 0.75, luff: hLuff,
        flutter: flut * 1.5, luffOut: mulS(norm(add([0, 0, -1], mulS(lee, 0.7))), 1.1 * k * hs * fill), leechOut: 0.9 * k * hs * fill,
      }, t));
      const side = Math.sign(C[0] || 1);
      rope(ropes[2], C, Hm([side * 1.0, 1.05, 3.9]));
    }
  }

  return {
    boat: b0,
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      [bp, BR] = placeBoat(b0);
      setMatrix(hull, bp, BR);
      setMatrix(boom, add(bp, mv3(BR, R([0, 1.72, -0.93]))), mulR(BR, rot3(b0.boomA, 0, 0)));
      setMatrix(rudder, add(bp, mv3(BR, Hm([0, 0, 4.16]))), mulR(BR, rot3(b0.rud, 0, 0)));
      buildSails();
      for (const s of [main, jib, spi]) setMatrix(s.mesh, bp, BR);
      crew?.(b0, bp, BR, add(add(bp, mv3(BR, Hm([0, 0, 4.16]))), mv3(mulR(BR, rot3(b0.rud, 0, 0)), tillerEnd)));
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
  runGeo ??= { hull: buildRunaboutHull(), motor: buildOutboard() };
  const mat = boatMat();
  const hull = manualMesh(runGeo.hull, mat), motor = manualMesh(runGeo.motor, mat);
  hull.layers.enable(SHADOW_LAYER);
  motor.layers.enable(SHADOW_LAYER);
  scene.add(hull, motor);
  const anchor = anchorRope(scene, [0, 0.95, -2.75], [0, 0.95, 2.45]);
  const driver = runaboutDriver(scene, 'Male_Adult_06');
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
  carGeo ??= { hull: buildCarrackHull(), sails: YARDS.map((y) => buildSquareSail(y.w, y.h, y.cross)), lateen: buildLateen() };
  const mat = boatMat();
  const sh = (m: THREE.Mesh) => { m.layers.enable(SHADOW_LAYER); return m; };
  const hull = sh(manualMesh(carGeo.hull, mat));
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

let rowGeo: { hull: THREE.BufferGeometry; oar: THREE.BufferGeometry } | null = null;

/** veslica: dve veslá sa pri zábere otáčajú okolo čapov, list sa ponára */
export function buildRowboat(scene: THREE.Object3D, b0: Boat): BoatView {
  rowGeo ??= { hull: buildRowboatHull(), oar: buildOar() };
  const mat = boatMat();
  const hull = manualMesh(rowGeo.hull, mat);
  const oars = [0, 1].map(() => manualMesh(rowGeo!.oar, mat));
  hull.layers.enable(SHADOW_LAYER);
  scene.add(hull, ...oars);
  const anchor = anchorRope(scene, [0, 0.75, -2.0], [0, 0.6, 2.0]);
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
      const ph = b0.oarPh, row = Math.abs(b0.thr) > 0.03 || Math.abs(b0.r) > 0.05;
      [-1, 1].forEach((s, i) => {
        oars[i].visible = vis;
        // záber: list ide od provy ku korme vo vode, späť nad vodou; pri zatáčaní jedno veslo viac
        const sw = row ? Math.sin(ph) * 0.55 : 0.35, dip = row ? (Math.cos(ph) > 0 ? -0.22 : 0.12) : -0.05;
        const R = mulR(BR, mulR(rot3(s > 0 ? -sw : sw, 0, 0), rot3(0, 0, s > 0 ? dip : -dip)));
        setMatrix(oars[i], add(bp, mv3(BR, [s * OARLOCK.x, OARLOCK.y, OARLOCK.z])), s > 0 ? R : mulR(R, rot3(Math.PI, 0, 0)));
      });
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
  const anchor = anchorRope(scene, [0, sheerS(0.04) + 0.3, -12.4], [0, sheerS(1) + 0.3, 12.5]);
  const crew = shipCrew(scene);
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
  const sailors = dGeo.sailor.map((g) => sh(manualMesh(g.body, mat))), legs = dGeo.sailor.map((g) => sh(manualMesh(g.legs, mat)));
  const sheet = sh(manualMesh(ropeGeoShared(), mat)), tail = sh(manualMesh(ropeGeoShared(), mat)), ext = sh(manualMesh(dGeo.ext, mat));
  const main = new SailMesh(14, 20, sailMaterial(0, 5.4, 2.75));
  scene.add(hull, rudder, boom, ...sailors, ...legs, sheet, tail, ext, main.mesh);
  const anchor = anchorRope(scene, [0, 0.45, -2.05], [0, 0.4, 2.0]);
  const crew = dinghySailor(scene, DINGHY_CREW[dinghyN++ % DINGHY_CREW.length]);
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
