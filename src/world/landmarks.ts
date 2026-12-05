import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial } from '../core/materials';
import { hx, srnd } from '../core/math';
import { DAM, LM, WL, groundH } from './data';

/** priehradný múr s elektrárňou, kostol na Slanickom ostrove, socha Bernoláka, kostol v Námestove */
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
  // --- Slanický ostrov: kostol s dvoma vežami ---
  {
    const [cx, cz] = LM.church, g = groundH(cx, cz), W_ = hx('#efe9dc'), R_ = hx('#4a4e55'), T_ = hx('#3a3f46');
    m.box(cx + 4, g + 5, cz, 22, 12, 10, W_);
    m.gable(cx + 4, g + 11, cz, 22.6, 10.6, 4.5, R_, 'x');
    for (const s of [-1, 1]) {
      m.box(cx - 9, g + 11, cz + s * 3, 4.6, 24, 4.6, W_);
      m.pyr(cx - 9, g + 23, cz + s * 3, 3.4, 6, 4, T_, R_, Math.PI / 4);
      m.box(cx - 9, g + 30, cz + s * 3, 0.25, 2.2, 0.25, hx('#d8c070'));
      m.box(cx - 9, g + 30.4, cz + s * 3, 1, 0.2, 0.2, hx('#d8c070'));
    }
    m.box(cx - 11.4, g + 5, cz, 0.3, 5, 2.4, hx('#5a4632'));
    m.box(cx + 8, g + 3.5, cz + 7.5, 8, 7, 5, W_);
    m.gable(cx + 8, g + 7, cz + 7.5, 8.6, 5.6, 2.5, R_, 'x');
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
  // --- Námestovo: kostol sv. Šimona a Júdu ---
  {
    const [cx, cz] = LM.nam, g = groundH(cx, cz), W_ = hx('#f0e6cf'), R_ = hx('#5a3a2c');
    m.box(cx + 6, g + 6, cz, 28, 12, 12, W_);
    m.gable(cx + 6, g + 12, cz, 28.6, 12.6, 5, R_, 'x');
    m.box(cx - 10, g + 14, cz, 7, 28, 7, W_);
    m.box(cx - 10, g + 29, cz, 7.6, 2, 7.6, hx('#e2d6bc'));
    m.pyr(cx - 10, g + 30, cz, 4.4, 4, 8, hx('#2f5a4e'), hx('#386456'), 0);
    m.cyl(cx - 10, g + 34, cz, 1.6, 2.2, 8, hx('#2f5a4e'));
    m.pyr(cx - 10, g + 36.2, cz, 1.8, 4.5, 8, hx('#2f5a4e'), hx('#386456'), 0);
    m.box(cx - 10, g + 42, cz, 0.3, 2.6, 0.3, hx('#d8c070'));
  }
  scene.add(new THREE.Mesh(m.geometry(), flatMaterial()));
}
