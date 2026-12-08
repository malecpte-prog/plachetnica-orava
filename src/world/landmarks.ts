import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial } from '../core/materials';
import { hash, hx, srnd } from '../core/math';
import { LM, groundH } from './data';
import { buildDam } from './dam';
import { ENV_SHADOW_LAYER } from '../render/shadow';

/** priehradný múr (dam.ts), lapidárium na Slanickom ostrove, socha Bernoláka (kostoly sú v buildings.ts) */
export function buildLandmarks(scene: THREE.Scene): void {
  const m = new MeshBuilder();
  // --- priehradný múr: dam.ts ---
  buildDam(scene);
  // --- Slanický ostrov: lapidárium – kamenné náhrobné kríže a pomníky zo zatopených obcí v radoch na tráve
  //     pri kostole (kostol je v buildings.ts). Volania srnd ostávajú (poradie generátora pre ďalšie objekty).
  {
    const [cx, cz] = LM.church;
    for (let i = 0; i < 16; i++) { srnd(0, 6.28); srnd(14, 26); }
    const stone = [hx('#6f6c64'), hx('#5f5d57'), hx('#7a776d'), hx('#56544f'), hx('#6a665a')];
    const moss = hx('#4c5039'), iron = hx('#2c2a28');
    let id = 0;
    for (let row = 0; row < 6; row++)
      for (let k = 0; k < 15; k++) {
        id++;
        const r1 = hash(id, 3), r2 = hash(id, 7), r3 = hash(id, 11);
        if (r3 < 0.12) continue; // medzery v radoch
        // rady južne od kostola (loď kostola je v smere x), rozostup ~1,9 m, rady po 3,2 m
        const x = cx - 14 + k * 1.9 + (r1 - 0.5) * 0.3, z = cz + 12 + row * 3.2 + (r2 - 0.5) * 0.3;
        const g = groundH(x, z), a = (r1 - 0.5) * 0.12, lean = (r2 - 0.5) * 0.06;
        const col = stone[Math.floor(r3 * 5) % 5], c2 = r2 < 0.4 ? moss : col;
        const t = hash(id, 19);
        if (t < 0.5) {
          // kamenný kríž na podstavci
          const ph = 0.45 + r1 * 0.25, sh = 1.0 + r2 * 0.5;
          obox(m, x, g + ph / 2 - 0.1, z, 0.62, ph + 0.2, 0.42, a, 0, c2);
          obox(m, x, g + ph + 0.08, z, 0.5, 0.16, 0.34, a, 0, col);
          obox(m, x, g + ph + 0.16 + sh / 2, z, 0.2, sh, 0.16, a, lean, col);
          obox(m, x, g + ph + 0.16 + sh * 0.72, z, 0.7 + r3 * 0.2, 0.17, 0.15, a, lean, col);
        } else if (t < 0.78) {
          // náhrobná doska so stieškou a malým krížom
          const hh = 0.8 + r1 * 0.5;
          obox(m, x, g + hh / 2 - 0.1, z, 0.66, hh + 0.2, 0.18, a, lean, c2);
          obox(m, x, g + hh + 0.04, z, 0.74, 0.1, 0.26, a, lean, col);
          obox(m, x, g + hh + 0.3, z, 0.07, 0.42, 0.07, a, lean, col);
          obox(m, x, g + hh + 0.38, z, 0.28, 0.06, 0.07, a, lean, col);
        } else if (t < 0.9) {
          // stĺpik (ihlan) s krížom
          const hh = 1.4 + r1 * 0.6;
          obox(m, x, g + 0.2, z, 0.55, 0.5, 0.55, a, 0, c2);
          obox(m, x, g + 0.45 + hh / 2, z, 0.32, hh, 0.32, a, lean, col);
          obox(m, x, g + 0.45 + hh + 0.3, z, 0.08, 0.6, 0.08, a, lean, iron);
          obox(m, x, g + 0.45 + hh + 0.42, z, 0.36, 0.06, 0.06, a, lean, iron);
        } else {
          // kovaný železný kríž na kameni
          obox(m, x, g + 0.15, z, 0.5, 0.4, 0.35, a, 0, c2);
          obox(m, x, g + 1.15, z, 0.06, 1.6, 0.05, a, lean, iron);
          obox(m, x, g + 1.5, z, 0.7, 0.05, 0.05, a, lean, iron);
        }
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
  const lm = new THREE.Mesh(m.geometry(), flatMaterial());
  lm.layers.enable(ENV_SHADOW_LAYER); // lapidárium a socha vrhajú tieň
  scene.add(lm);
}

/** kváder otočený o uhol a okolo zvislej osi a naklonený o lean okolo osi x (lapidárium) */
function obox(m: MeshBuilder, x: number, y: number, z: number, sx: number, sy: number, sz: number, a: number, lean: number, col: number[]) {
  const ca = Math.cos(a), sa = Math.sin(a), cl = Math.cos(lean), sl = Math.sin(lean), y0 = y - sy / 2;
  const P = (u: number, v: number, w: number) => {
    // náklon okolo spodku (päta stojí na mieste), potom otočenie
    const vy = v - y0, ry = y0 + vy * cl - w * sl, rw = vy * sl + w * cl;
    return [x + u * ca - rw * sa, ry, z + u * sa + rw * ca];
  };
  const hx2 = sx / 2, hz = sz / 2, ya = y - sy / 2, yb = y + sy / 2, ct = P(0, y, 0);
  const c = [P(-hx2, ya, -hz), P(hx2, ya, -hz), P(hx2, ya, hz), P(-hx2, ya, hz), P(-hx2, yb, -hz), P(hx2, yb, -hz), P(hx2, yb, hz), P(-hx2, yb, hz)];
  m.quad(c[4], c[5], c[6], c[7], col, ct);
  m.quad(c[0], c[1], c[5], c[4], col, ct);
  m.quad(c[1], c[2], c[6], c[5], col, ct);
  m.quad(c[2], c[3], c[7], c[6], col, ct);
  m.quad(c[3], c[0], c[4], c[7], col, ct);
}
