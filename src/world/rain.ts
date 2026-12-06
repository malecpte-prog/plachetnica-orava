import * as THREE from 'three';
import { WX } from '../game/weather';
import { WL } from './data';

/*
 * Dážď počas búrky: krátke šikmé čiary v kocke okolo kamery, padajú a posúvajú sa s vetrom.
 * Počet viditeľných kvapiek podľa WX.rain (drawRange), na telefóne menej.
 */
export function buildRain(scene: THREE.Scene, mobile: boolean): (cam: number[], dt: number, wind: [number, number]) => void {
  const N = mobile ? 1400 : 3000, R = 36, H = 26;
  const pos = new Float32Array(N * 6), seed = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { seed[i * 3] = Math.random(); seed[i * 3 + 1] = Math.random(); seed[i * 3 + 2] = Math.random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(0.75, 0.8, 0.86), transparent: true, opacity: 0.38, depthWrite: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);
  let t = 0;
  return (cam, dt, wind) => {
    const k = WX.rain;
    lines.visible = k > 0.02;
    if (!lines.visible) return;
    t += dt;
    const n = Math.floor(N * k), sp = 9, dx = wind[0] * 0.08, dz = wind[1] * 0.08, L = 0.9;
    for (let i = 0; i < n; i++) {
      const a = seed[i * 3], b = seed[i * 3 + 1], c = seed[i * 3 + 2];
      // poloha v kocke okolo kamery (opakuje sa po dĺžke kocky)
      const fall = (c * H + t * sp) % H;
      const y = cam[1] + H * 0.55 - fall;
      const x = cam[0] + (((a * 2 * R + dx * fall - cam[0]) % (2 * R)) + 2 * R) % (2 * R) - R;
      const z = cam[2] + (((b * 2 * R + dz * fall - cam[2]) % (2 * R)) + 2 * R) % (2 * R) - R;
      const o = i * 6, yy = Math.max(y, WL);
      pos[o] = x; pos[o + 1] = yy; pos[o + 2] = z;
      pos[o + 3] = x - dx * L * 0.12; pos[o + 4] = yy + L; pos[o + 5] = z - dz * L * 0.12;
    }
    geo.setDrawRange(0, n * 2);
    geo.attributes.position.needsUpdate = true;
  };
}
