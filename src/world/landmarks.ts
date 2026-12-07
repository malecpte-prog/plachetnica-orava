import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial } from '../core/materials';
import { hx, srnd } from '../core/math';
import { LM, groundH } from './data';
import { buildDam } from './dam';

/** priehradný múr (dam.ts), lapidárium na Slanickom ostrove, socha Bernoláka (kostoly sú v buildings.ts) */
export function buildLandmarks(scene: THREE.Scene): void {
  const m = new MeshBuilder();
  // --- priehradný múr: dam.ts ---
  buildDam(scene);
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
