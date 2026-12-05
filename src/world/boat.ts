import * as THREE from 'three';
import { DynMesh, MeshBuilder } from '../core/meshBuilder';
import { flatMaterial, manualMesh, setMatrix } from '../core/materials';
import { add, clamp, dirR, hx, len, lerp, mulR, mulS, mv3, norm, rot3, sub, type M3, type V3 } from '../core/math';
import { B, G, foam } from '../game/state';
import { reg } from '../game/regatta';
import { waveH } from '../game/waves';
import { WL } from './data';

/*
 * Model lode (cca 8,3 m) – trup zo sekcií, kýl, stožiar, ráhno, kormidlo, lanovie.
 * Lokálne súradnice: -z = prova, +z = korma, y = hore.
 */
function buildHull(): { geo: THREE.BufferGeometry; stays: { a: V3; b: V3 }[] } {
  const m = new MeshBuilder();
  // [z, polovičná šírka, výška paluby, výška dna]
  const st = [[-4.2, 0.02, 1.05, 0.15], [-3.4, 0.62, 0.98, 0.0], [-2.4, 1.0, 0.92, -0.25], [-1.2, 1.24, 0.88, -0.38], [0, 1.3, 0.85, -0.42], [1.2, 1.27, 0.84, -0.38], [2.4, 1.18, 0.84, -0.3], [3.6, 1.06, 0.86, -0.18], [4.1, 1.0, 0.88, -0.08]];
  const WH = hx('#f4f4f2'), ST = hx('#1d4f8c'), AF = hx('#7a2a24'), DK = hx('#d9d5c8'), ct = [0, 0.3, 0];
  for (let i = 0; i < st.length - 1; i++) {
    const [a, wa, da, ba] = st[i], [b, wb, db, bb] = st[i + 1];
    for (const s of [-1, 1]) {
      m.quad([s * wa, da, a], [s * wb, db, b], [s * wb, 0.55, b], [s * wa, 0.55, a], WH, ct);
      m.quad([s * wa, 0.55, a], [s * wb, 0.55, b], [s * wb, 0.38, b], [s * wa, 0.38, a], ST, ct);
      m.quad([s * wa, 0.38, a], [s * wb, 0.38, b], [s * wb * 0.7, bb, b], [s * wa * 0.7, ba, a], WH, ct);
      m.quad([s * wa * 0.7, ba, a], [s * wb * 0.7, bb, b], [0, bb - 0.12, b], [0, ba - 0.12, a], AF, ct);
      m.quad([0, da + 0.02, a], [0, db + 0.02, b], [s * wb, db, b], [s * wa, da, a], DK, [0, -3, 0]);
    }
  }
  const L = st[st.length - 1];
  for (const s of [-1, 1]) m.quad([0, L[2], L[0]], [s * L[1], L[2], L[0]], [s * L[1] * 0.7, L[3], L[0]], [0, L[3] - 0.12, L[0]], WH, [0, 0, 0]);
  m.box(0, 1.12, -0.6, 1.7, 0.5, 3.2, hx('#efece4'), hx('#dcd8cc')); // nadstavba
  m.box(0, 1.12, -2.2, 1.2, 0.48, 0.1, hx('#efece4'));
  m.box(0.86, 1.2, -0.6, 0.05, 0.18, 2.4, hx('#2b3e52')); // okná
  m.box(-0.86, 1.2, -0.6, 0.05, 0.18, 2.4, hx('#2b3e52'));
  m.box(0, -1.2, -0.4, 0.16, 1.5, 1.25, hx('#30302e')); // kýl
  m.box(0, -1.95, -0.25, 0.4, 0.35, 1.9, hx('#30302e'));
  m.box(0, 6.75, -1.0, 0.13, 11.8, 0.2, hx('#c9ccd0')); // stožiar
  m.box(0, 10.2, -1.0, 1.6, 0.06, 0.08, hx('#c9ccd0')); // saling
  for (const s of [-1, 1]) for (let z = -3.6; z <= 3.6; z += 1.2) m.box(s * (1.2 - Math.abs(z) * 0.05), 1.25, z, 0.05, 0.55, 0.05, hx('#c9ccd0'));
  const stays: { a: V3; b: V3 }[] = [
    { a: [0, 0.95, -4.05], b: [0, 10.9, -1.0] }, // predné lanko
    { a: [0, 0.95, 4.05], b: [0, 12.6, -1.0] }, // zadné lanko
    { a: [1.15, 0.9, -0.9], b: [0.8, 10.2, -1.0] }, // bočné
    { a: [-1.15, 0.9, -0.9], b: [-0.8, 10.2, -1.0] },
  ];
  return { geo: m.geometry(), stays };
}

export interface BoatView {
  update(cam: number[]): void;
  boatPos(): V3;
  boatR(): M3;
}

export function buildBoat(scene: THREE.Scene): BoatView {
  const mat = flatMaterial();
  const { geo: hullGeo, stays } = buildHull();
  const hull = manualMesh(hullGeo, mat);

  const rb = new MeshBuilder();
  rb.box(0, -0.7, 0.25, 0.08, 1.4, 0.55, hx('#efece4'));
  rb.box(0, 0.9, 0.0, 0.06, 0.12, 1.2, hx('#8a6a42'));
  const rudder = manualMesh(rb.geometry(), mat);

  const bb = new MeshBuilder();
  bb.box(0, 0, 1.7, 0.12, 0.16, 3.4, hx('#c9ccd0'));
  const boom = manualMesh(bb.geometry(), mat);

  const cb = new MeshBuilder();
  cb.box(0, 0, 0, 1, 1, 1, [1, 1, 1]);
  const cubeGeo = cb.geometry();
  const stayMat = flatMaterial({ tint: [0.25, 0.27, 0.3] });
  const stayMeshes = stays.map(() => manualMesh(cubeGeo, stayMat));

  const sails = new DynMesh(900);
  const sailMesh = manualMesh(sails.geo, flatMaterial({ two: true }));
  sailMesh.frustumCulled = false;

  // bóje regaty
  const yb = new MeshBuilder();
  yb.cyl(0, -0.5, 0, 0.9, 1.4, 10, hx('#ff7a1a'), hx('#ff9a3a'));
  yb.pyr(0, 0.9, 0, 0.9, 1.2, 10, hx('#ff7a1a'), hx('#ff8f2c'));
  yb.box(0, 2.8, 0, 0.05, 2, 0.05, hx('#333333'));
  yb.box(0.45, 3.4, 0, 0.9, 0.6, 0.03, hx('#ffd23f'));
  const buoyGeo = yb.geometry();
  const buoys = [0, 1, 2, 3].map(() => manualMesh(buoyGeo, mat));

  // pena za loďou: priesvitné plôšky, alfa podľa veku
  const MAXF = 240;
  const foamGeo = new THREE.BufferGeometry();
  const fPos = new Float32Array(MAXF * 6 * 3), fAl = new Float32Array(MAXF * 6);
  foamGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
  foamGeo.setAttribute('alpha', new THREE.BufferAttribute(fAl, 1).setUsage(THREE.DynamicDrawUsage));
  const foamMat = new THREE.ShaderMaterial({
    vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(.92,.96,.97, vA); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const foamMesh = new THREE.Mesh(foamGeo, foamMat);
  foamMesh.frustumCulled = false;

  scene.add(hull, rudder, boom, ...stayMeshes, sailMesh, ...buoys, foamMesh);

  let bp: V3 = [0, 0, 0], BR: M3 = rot3(0, 0, 0);

  function sailGrid(A: number[], Bp: number[], C: number[], lee: number[], depth: number, flap: boolean, colFn: (u: number, v: number) => number[], nu: number, nv: number, twist: number) {
    const P: V3[][] = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, row: V3[] = [];
      const Lp = [lerp(A[0], Bp[0], v), lerp(A[1], Bp[1], v), lerp(A[2], Bp[2], v)];
      const E = [lerp(C[0], Bp[0], v) + lee[0] * twist * v, lerp(C[1], Bp[1], v), lerp(C[2], Bp[2], v) + lee[2] * twist * v];
      const ch = len(sub(E, Lp));
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        let d = depth * ch * 4 * u * (1 - u) * (1 - 0.35 * v);
        if (flap) d = ch * (0.06 * Math.sin(G.simT * 23 + u * 7 + v * 5) + 0.04 * Math.sin(G.simT * 31 - v * 9)) * u * (1 - u) * 4;
        row.push([lerp(Lp[0], E[0], u) + lee[0] * d, lerp(Lp[1], E[1], u), lerp(Lp[2], E[2], u) + lee[2] * d]);
      }
      P.push(row);
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const c = colFn(i / nu, j / nv);
        sails.tri(P[j][i], P[j][i + 1], P[j + 1][i], c);
        sails.tri(P[j][i + 1], P[j + 1][i + 1], P[j + 1][i], c);
      }
  }

  const W_ = hx('#f6f4ee'), W2 = hx('#e9e6dd'), BLUE = hx('#1d4f8c');
  const SPI = [hx('#d8262b'), hx('#f7f5ef'), hx('#1d4f8c'), hx('#f7f5ef'), hx('#d8262b'), hx('#f2c418')];
  function buildSails() {
    sails.reset();
    const al = G.alphas;
    { // hlavná plachta
      const b = B.boomA, c = [Math.sin(b), 0, Math.cos(b)], sg = Math.sign(b || 1), lee = [Math.cos(b) * sg, 0, -Math.sin(b) * sg];
      const A = [0, 1.75, -0.92], Bp = [0, 12.1, -0.92], C = add(A, mulS(c, 3.35));
      sailGrid(A, Bp, C, lee, al.mLuff ? 0 : 0.09, al.mLuff, (u, v) => (v > 0.82 && v < 0.9 ? BLUE : u > 0.9 ? W2 : W_), 5, 7, 0.35 + B.main * 0.6);
    }
    // predná plachta: pri výmene sa jedna spúšťa a druhá vyťahuje
    const ch = G.change;
    const hs = ch > 0 ? (ch > 4 ? (ch - 4) / 4 : (4 - ch) / 4) : 1;
    const showSpi = ch > 4 ? G.headsail === 'spi' : ch > 0 ? G.headsail !== 'spi' : G.headsail === 'spi';
    if (hs > 0.03) {
      const b = B.headA, c = [Math.sin(b), 0, Math.cos(b)], sg = Math.sign(b || 1), lee = [Math.cos(b) * sg, 0, -Math.sin(b) * sg];
      if (!showSpi) {
        const A = [0, 1.0, -3.95], top = [0, 10.6, -1.0];
        const Bp = [lerp(A[0], top[0], 0.9 * hs), lerp(A[1], top[1], 0.9 * hs), lerp(A[2], top[2], 0.9 * hs)], C = add(A, [c[0] * 3.3, 0.35, c[2] * 3.3]);
        sailGrid(A, Bp, C, lee, al.hLuff ? 0 : 0.1, al.hLuff, () => W_, 4, 6, 0.25 + B.head * 0.4);
      } else {
        const A = [0, 0.95, -5.1], top = [0, 11.6, -1.05];
        const Bp = [lerp(A[0], top[0], hs), lerp(A[1], top[1], hs), lerp(A[2], top[2], hs)], C = add(A, [c[0] * 7.2, 1.4 * hs, c[2] * 6.4 - 2.2]);
        sailGrid(A, Bp, C, lee, al.hLuff ? 0 : 0.32, al.hLuff, (_u, v) => SPI[Math.min(5, (v * 6) | 0)], 6, 8, 0.5);
      }
    }
    sails.up();
  }

  return {
    boatPos: () => bp,
    boatR: () => BR,
    update() {
      bp = [B.x, WL + B.bob - 0.05, B.z];
      BR = rot3(-B.hdg, B.pitch, -(B.heel + B.rollW));
      setMatrix(hull, bp, BR);
      for (let i = 0; i < stays.length; i++) {
        const a = add(bp, mv3(BR, stays[i].a)), b = add(bp, mv3(BR, stays[i].b)), d = sub(b, a);
        setMatrix(stayMeshes[i], mulS(add(a, b), 0.5), dirR(norm(d)), 0.035, 0.035, len(d));
      }
      setMatrix(boom, add(bp, mv3(BR, [0, 1.72, -0.92])), mulR(BR, rot3(B.boomA, 0, 0)));
      setMatrix(rudder, add(bp, mv3(BR, [0, 0, 3.95])), mulR(BR, rot3(-B.rud, 0, 0)));
      buildSails();
      setMatrix(sailMesh, bp, BR);

      for (let i = 0; i < buoys.length; i++) {
        const mk = reg.on ? reg.marks[i] : null;
        buoys[i].visible = !!mk;
        if (mk) setMatrix(buoys[i], [mk[0], WL + waveH(mk[0], mk[1]), mk[1]], rot3(0, 0, 0), 1.6, 1.6, 1.6);
      }

      // pena: plochý štvorec natočený podľa p.R, mierka s × 1,4 s
      let k = 0, n = 0;
      for (const p of foam) {
        if (n >= MAXF) break;
        const a = clamp(p.l / p.L, 0, 1), al = 0.3 * a * a;
        const c = [p.x, WL + waveH(p.x, p.z) + 0.06, p.z], R = p.R;
        const ax = [R[0] * p.s * 0.5, R[3] * p.s * 0.5, R[6] * p.s * 0.5], az = [R[2] * p.s * 0.7, R[5] * p.s * 0.7, R[8] * p.s * 0.7];
        const q = (sx: number, sz: number) => [c[0] + ax[0] * sx + az[0] * sz, c[1] + ax[1] * sx + az[1] * sz, c[2] + ax[2] * sx + az[2] * sz];
        for (const v of [q(-1, -1), q(1, -1), q(1, 1), q(-1, -1), q(1, 1), q(-1, 1)]) {
          fPos.set(v, k * 3);
          fAl[k++] = al;
        }
        n++;
      }
      foamGeo.setDrawRange(0, k);
      foamGeo.attributes.position.needsUpdate = true;
      foamGeo.attributes.alpha.needsUpdate = true;
    },
  };
}
