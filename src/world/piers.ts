import * as THREE from 'three';
import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { manualMesh, setMatrix } from '../core/materials';
import { hx } from '../core/math';
import { PIERS, pierFrame } from '../game/harbors';
import { SHADOW_LAYER } from '../render/shadow';
import { boatMat } from './boat';
import { WL, depthAt } from './data';

/*
 * Móla: drevená paluba z dosiek, pod ňou buď pilóty zarazené do dna (pevné mólo),
 * alebo plaváky (pontón) s vodiacimi kolmi. Na hranách úväzníky pre laná.
 * Každé mólo sa stavia v miestnych súradniciach (x pozdĺž mola, z naprieč) a otočí sa maticou.
 */
const C = {
  plank: { c: hx('#8c6a46'), r: 0.85 } as Mat,
  plank2: { c: hx('#7d5d3c'), r: 0.85 } as Mat,
  beam: { c: hx('#5e4630'), r: 0.85 } as Mat,
  pile: { c: hx('#4a3b2c'), r: 0.9 } as Mat,
  float: { c: hx('#b8bcbf'), r: 0.6, band: 1 } as Mat,
  cleat: { c: hx('#202224'), r: 0.4 } as Mat,
  steel: { c: hx('#c9ccd0'), r: 0.3, m: 1 } as Mat,
  blue: { c: hx('#1f5fae'), r: 0.45 } as Mat,
  rail: { c: hx('#9aa0a6'), r: 0.35, m: 1 } as Mat,
};

export function buildPiers(scene: THREE.Scene): void {
  for (const p of PIERS) {
    const { t, n, L } = pierFrame(p), m = new SmoothBuilder(), w = p.w, h = p.h;
    const hx = (x: number) => (p.hb === undefined ? h : h + ((p.hb - h) * Math.max(0, Math.min(L, x))) / L); // výška paluby (šikmá lávka)
    const world = (x: number, z: number) => [p.a[0] + t[0] * x + n[0] * z, p.a[1] + t[1] * x + n[1] * z];
    // dosky
    let k = 0;
    for (let x = 0; x < L - 0.05; x += 0.62, k++) { const px = Math.min(x + 0.3, L - 0.3); m.box(px, hx(px), 0, 0.56, 0.06, w, k % 3 ? C.plank : C.plank2); }
    // nosníky a lem (pri šikmej lávke ako šikmé hranoly)
    for (const s of [-1, 1]) {
      if (p.hb === undefined) {
        m.box(L / 2, h - 0.14, s * w * 0.38, L, 0.2, 0.16, C.beam);
        m.box(L / 2, h - 0.06, s * (w / 2 + 0.04), L, 0.22, 0.08, C.beam);
      } else {
        m.tube([[0, hx(0) - 0.14, s * w * 0.38], [L, hx(L) - 0.14, s * w * 0.38]], 0.1, 6, C.beam, true);
        m.tube([[0, hx(0) - 0.06, s * (w / 2 + 0.04)], [L, hx(L) - 0.06, s * (w / 2 + 0.04)]], 0.09, 6, C.beam, true);
      }
    }
    if (p.float) {
      // plaváky po segmentoch a vodiace koly
      for (let x = 0; x < L - 0.5; x += 6) m.box(x + Math.min(3, (L - x) / 2), h - 0.42, 0, Math.min(5.7, L - x - 0.3), 0.55, w * 0.92, C.float);
      for (let x = 2; x < L; x += 12)
        for (const s of [-1, 1]) {
          const [wx, wz] = world(x, s * (w / 2 + 0.25)), d = Math.max(1, depthAt(wx, wz));
          m.tube([[x, -d - 0.3, s * (w / 2 + 0.25)], [x, h + 1.3, s * (w / 2 + 0.25)]], 0.14, 8, C.steel, true);
        }
    } else {
      // pilóty v dvoch radoch
      for (let x = 0.4; x < L; x += 3)
        for (const s of [-1, 1]) {
          const z = s * (w / 2 - 0.15), [wx, wz] = world(x, z), d = Math.max(0.5, depthAt(wx, wz));
          m.tube([[x, -d - 0.3, z], [x, hx(x) - 0.05, z]], 0.13, 7, C.pile, true);
        }
    }
    if (p.rail) {
      // zábradlie lávky: stĺpiky a dve madlá
      for (const s of [-1, 1]) {
        const z = s * (w / 2 - 0.05);
        for (let x = 0.3; x < L; x += 2) m.tube([[x, hx(x), z], [x, hx(x) + 1.0, z]], 0.03, 5, C.rail, false);
        for (const y of [0.5, 1.0]) m.tube([[0.3, hx(0.3) + y, z], [L - 0.3, hx(L - 0.3) + y, z]], y > 0.9 ? 0.03 : 0.02, 5, C.rail, false);
      }
    } else if (p.reserved) {
      // pontón dopravných lodí: veľké modré úväzníky (pacholy) na oboch hranách
      for (let x = 2; x < L - 1; x += 6)
        for (const s of [-1, 1]) {
          m.tube([[x, h, s * (w / 2 - 0.3)], [x, h + 0.45, s * (w / 2 - 0.3)]], 0.13, 10, C.blue, true);
          m.tube([[x, h + 0.45, s * (w / 2 - 0.3)], [x, h + 0.52, s * (w / 2 - 0.3)]], 0.18, 10, C.blue, true);
        }
    } else
    // úväzníky
    for (let x = 1.5; x < L - 0.5; x += 5)
      for (const s of [-1, 1]) {
        m.tube([[x, h + 0.02, s * (w / 2 - 0.15)], [x, h + 0.22, s * (w / 2 - 0.15)]], 0.07, 6, C.cleat, true);
        m.box(x, h + 0.24, s * (w / 2 - 0.15), 0.32, 0.05, 0.07, C.cleat);
      }
    const mesh = manualMesh(m.geometry(), boatMat());
    mesh.layers.enable(SHADOW_LAYER);
    setMatrix(mesh, [p.a[0], WL, p.a[1]], [t[0], 0, n[0], 0, 1, 0, t[1], 0, n[1]]);
    scene.add(mesh);
  }
}
