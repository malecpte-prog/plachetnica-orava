import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial, manualMesh, SUN } from '../core/materials';
import { add, cross, hx, mulS, norm, srnd, type V3 } from '../core/math';

export interface Sky { dome: THREE.Mesh; clouds: THREE.Mesh; update(cam: number[]): void; }

/** obloha (farebný prechod), slnko a oblaky */
export function buildSky(scene: THREE.Scene): Sky {
  const dome = new MeshBuilder();
  const ring: [number, string][] = [[-15, '#b4cbe0'], [0, '#cfe0ec'], [6, '#b6d3ec'], [16, '#96c0e6'], [36, '#72a8de'], [62, '#5893d6'], [90, '#4a85cc']];
  const S = 32, Rd = 30000;
  for (let i = 0; i < ring.length - 1; i++) {
    const e0 = (ring[i][0] * Math.PI) / 180, e1 = (ring[i + 1][0] * Math.PI) / 180, c0 = hx(ring[i][1]), c1 = hx(ring[i + 1][1]);
    for (let s = 0; s < S; s++) {
      const a0 = (s / S) * Math.PI * 2, a1 = ((s + 1) / S) * Math.PI * 2;
      const P = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e) * Rd, Math.sin(e) * Rd, Math.sin(a) * Math.cos(e) * Rd];
      dome.triC(P(a0, e0), P(a1, e0), P(a1, e1), c0, c0, c1);
      dome.triC(P(a0, e0), P(a1, e1), P(a0, e1), c0, c1, c1);
    }
  }
  const sun = SUN.toArray();
  const c = mulS(sun, 28000), u = norm(cross(sun, [0, 1, 0])), w = norm(cross(u, sun));
  for (const [s, col] of [[2200, '#eef0e0'], [1000, '#fffbe6']] as const) {
    const k = hx(col), q = (a: number, b: number) => add(c, add(mulS(u, a * s), mulS(w, b * s)));
    dome.triC(q(-1, -1), q(1, -1), q(1, 1), k, k, k);
    dome.triC(q(-1, -1), q(1, 1), q(-1, 1), k, k, k);
  }
  const cl = new MeshBuilder();
  for (let i = 0; i < 40; i++) {
    const a = srnd(0, 6.28), r = srnd(6000, 16000), cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = srnd(2200, 3000);
    for (let k = 0; k < 5; k++)
      cl.box(cx + srnd(-300, 300), cy + srnd(-40, 60), cz + srnd(-300, 300), srnd(250, 600), srnd(80, 160), srnd(250, 500), hx('#e9eff4'), hx('#ffffff'));
  }
  const domeMat = flatMaterial({ emis: true, noFog: true });
  domeMat.depthWrite = false;
  domeMat.uniforms.uClipY = { value: -1e9 }; // obloha sa v odraze neorezáva
  const domeM = manualMesh(dome.geometry(), domeMat);
  domeM.renderOrder = -10;
  domeM.frustumCulled = false;
  const clouds = manualMesh(cl.geometry(), flatMaterial({ noFog: true }));
  clouds.frustumCulled = false;
  scene.add(domeM, clouds);
  return {
    dome: domeM, clouds,
    update(cam) {
      domeM.matrix.makeTranslation(cam[0], cam[1], cam[2]);
      domeM.matrixWorldNeedsUpdate = true;
      clouds.matrix.makeTranslation(cam[0], 0, cam[2]);
      clouds.matrixWorldNeedsUpdate = true;
    },
  };
}
