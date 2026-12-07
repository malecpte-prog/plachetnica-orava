import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial } from '../core/materials';
import { hx, srnd } from '../core/math';
import { DAM, LM, WL, groundH } from './data';

/** priehradný múr s elektrárňou, lapidárium na Slanickom ostrove, socha Bernoláka (kostoly sú v buildings.ts) */
export function buildLandmarks(scene: THREE.Scene): void {
  const m = new MeshBuilder();
  // --- priehradný múr ---
  {
    const C1 = hx('#b9b6ac'), C2 = hx('#a7a49b'), C3 = hx('#8e8b84'), CR = hx('#c8c5bb');
    const { x0, x1, z, crest, toe } = DAM, dz = z - 3733, nb = 26, bw = (x1 - x0) / nb;
    for (let b = 0; b < nb; b++) {
      const a = x0 + b * bw, e = a + bw - 0.25, col = b % 2 ? C1 : C2, top = crest, zz = z + 6.6;
      m.quad([a, crest, z], [e, crest, z], [e, WL - 12, z], [a, WL - 12, z], col, [a, crest - 10, z + 5]);
      m.quad([a, top, z], [e, top, z], [e, top, zz], [a, top, zz], CR, [a, top - 5, z + 3]);
      m.quad([a, top, zz], [e, top, zz], [e, toe, zz + 26], [a, toe, zz + 26], col, [a, toe + 10, z]);
      m.quad([e, top, zz], [e + 0.25, top, zz], [e + 0.25, toe, zz + 26], [e, toe, zz + 26], C3, [e, toe + 10, z]);
    }
    for (let b = 0; b < 5; b++) {
      const cx = 470 + b * 14;
      m.box(cx, crest + 3.5, z + 3.3, 2.2, 7, 7, CR);
      if (b < 4) m.box(cx + 7, crest - 1.5, z + 3.3, 11.5, 3, 2, hx('#2f3a44'));
    }
    m.box(512, crest + 7.5, z + 3.3, 60, 1.2, 7.5, hx('#7c7a74'));
    for (let x = x0; x <= x1; x += 6) {
      m.box(x, crest + 0.6, z + 0.2, 0.15, 1.2, 0.15, hx('#d7d4cc'));
      m.box(x, crest + 0.6, z + 6.4, 0.15, 1.2, 0.15, hx('#d7d4cc'));
    }
    m.box((x0 + x1) / 2, crest + 1.15, z + 0.2, x1 - x0, 0.1, 0.12, hx('#d7d4cc'));
    m.box((x0 + x1) / 2, crest + 1.15, z + 6.4, x1 - x0, 0.1, 0.12, hx('#d7d4cc'));
    for (let x = x0 + 20; x < x1; x += 40) m.box(x, crest + 3, z + 6.2, 0.25, 6, 0.25, hx('#5b5f63'));
    m.box(515, toe + 8, 3815 + dz, 46, 16, 22, hx('#d9d2c0'), hx('#5d6266'));
    m.box(515, toe + 6, 3803.8 + dz, 40, 3, 0.3, hx('#2c3742'));
    m.box(515, toe + 11, 3803.8 + dz, 40, 2, 0.3, hx('#2c3742'));
    m.box(485, toe + 3, 3850 + dz, 30, 6, 14, hx('#cfc8b6'), hx('#5d6266'));
    m.flat(420, 3826 + dz, 462, 4000 + dz, toe + 0.4, hx('#2f5566'));
    m.flat(470, 3790 + dz, 560, 3804 + dz, toe + 0.3, hx('#36505a'));
  }
  // --- Slanický ostrov: lapidárium (kostol je v buildings.ts – rovnaký materiál ako budovy) ---
  {
    const [cx, cz] = LM.church;
    // lapidárium – náhrobné kríže
    for (let i = 0; i < 16; i++) {
      const a = srnd(0, 6.28), r = srnd(14, 26), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, gg = groundH(x, z);
      m.box(x, gg + 0.7, z, 0.18, 1.4, 0.18, hx('#6d6a64'));
      m.box(x, gg + 1.1, z, 0.7, 0.15, 0.15, hx('#6d6a64'));
    }
  }
  // --- socha Antona Bernoláka ---
  {
    const [x, z] = LM.bern, g = groundH(x, z);
    m.box(x, g + 1.2, z, 2.6, 2.4, 2.6, hx('#9d9a92'));
    m.pyr(x, g + 2.4, z, 1.3, 4.4, 8, hx('#3f3a30'), hx('#4a4438'));
    m.box(x, g + 6.2, z, 0.9, 1, 0.9, hx('#4a4438'));
    m.box(x, g + 6.85, z, 0.7, 0.5, 0.75, hx('#3f3a30'));
  }
  scene.add(new THREE.Mesh(m.geometry(), flatMaterial()));
}
