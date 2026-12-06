import * as THREE from 'three';
import { clamp } from '../core/math';
import { GX0, GZ0, MS, MX, MZ, WL, groundH, maskAt } from '../world/data';
import { G } from './state';

/*
 * Pole vetra nad jazerom:
 *  - celkové otáčanie smeru (pomalé, o niekoľko stupňov sem a tam),
 *  - nárazy a útlmy – škvrny, ktoré sa posúvajú po vode s vetrom (rovnaký vzorec kreslí voda v shaderi),
 *  - závetrie za kopcami a lesom na návetrnom brehu (mriežka 40 m, počíta sa pri štarte a pri zmene smeru).
 */

const CS = 40; // veľkosť bunky mriežky závetria [m]
export const SX0 = GX0, SZ0 = GZ0;
export const SNX = Math.ceil((MX * MS) / CS), SNZ = Math.ceil((MZ * MS) / CS);
const SH = new Uint8Array(SNX * SNZ).fill(255);
let shDir = NaN;
let tex: THREE.DataTexture | null = null;

/** smer, kam fúka základný vietor (x, z) – v ňom sa posúvajú nárazy */
export const gustFrame = { dx: 1, dz: 0 };

/** prepočet závetria pre smer vetra [°, odkiaľ fúka] */
function computeShelter(dirDeg: number): void {
  const th = (dirDeg * Math.PI) / 180, ux = Math.sin(th), uz = -Math.cos(th); // smerom proti vetru
  const raw = new Float32Array(SNX * SNZ).fill(1);
  for (let j = 0; j < SNZ; j++)
    for (let i = 0; i < SNX; i++) {
      const x = SX0 + (i + 0.5) * CS, z = SZ0 + (j + 0.5) * CS;
      if (maskAt(x, z) < 0.1) continue;
      let s = 0;
      for (let d = 30; d <= 1600; d += d < 300 ? 20 : 40) {
        const px = x + ux * d, pz = z + uz * d;
        if (maskAt(px, pz) > 0.5) continue;
        // terén nad hladinou + koruny stromov / domy (~10 m)
        const h = groundH(px, pz) - WL + 10;
        if (h > 0) s = Math.max(s, h / d);
      }
      raw[j * SNX + i] = 1 - clamp((s - 0.015) * 3.2, 0, 0.68);
    }
  // vyhladenie (vietor sa za prekážkou mení plynulo)
  const tmp = new Float32Array(raw.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < SNZ; j++)
      for (let i = 0; i < SNX; i++) {
        let a = 0, n = 0;
        for (let dj = -2; dj <= 2; dj++)
          for (let di = -2; di <= 2; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= SNX || jj >= SNZ) continue;
            a += raw[jj * SNX + ii];
            n++;
          }
        tmp[j * SNX + i] = a / n;
      }
    raw.set(tmp);
  }
  for (let k = 0; k < raw.length; k++) SH[k] = Math.round(clamp(raw[k], 0, 1) * 255);
  if (tex) tex.needsUpdate = true;
}

/** závetrie 0,3..1 (1 = plný vietor) */
export function shelterAt(x: number, z: number): number {
  const fx = (x - SX0) / CS - 0.5, fz = (z - SZ0) / CS - 0.5;
  if (fx < 0 || fz < 0 || fx >= SNX - 1 || fz >= SNZ - 1) return 1;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * SNX + i;
  return ((SH[k] * (1 - u) + SH[k + 1] * u) * (1 - v) + (SH[k + SNX] * (1 - u) + SH[k + SNX + 1] * u) * v) / 255;
}

/** textúra závetria pre vodu (shader) */
export function shelterTexture(): THREE.DataTexture {
  if (!tex) {
    tex = new THREE.DataTexture(SH, SNX, SNZ, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
  }
  return tex;
}
export const SHELTER_BOUNDS = [SX0, SZ0, SNX * CS, SNZ * CS];

/**
 * náraz/útlm v bode: −1 (útlm) … +1 (náraz). Rovnaký vzorec je v shaderi vody (GUST_GLSL).
 * s = poloha po vetre (posúva sa s nárazmi), c = poloha naprieč.
 */
export function gustAt(x: number, z: number): number {
  const dx = gustFrame.dx, dz = gustFrame.dz;
  const s = x * dx + z * dz - G.gustX, c = -x * dz + z * dx, gy = G.gustY;
  const g1 = Math.sin(s * 0.009 + 1.6 * Math.sin(c * 0.006 + gy * 0.4)) * Math.sin(c * 0.013 + 1.2 * Math.sin(s * 0.005 - gy * 0.3));
  const g2 = Math.sin(s * 0.017 + c * 0.011 + gy) * Math.sin(c * 0.019 - s * 0.007 + 2.1);
  return clamp((0.65 * g1 + 0.35 * g2) * 1.5, -1, 1);
}
export const GUST_GLSL = /* glsl */ `
uniform vec4 uGust; // posun po vetre, fáza, smer (x, z)
uniform sampler2D uShelter; uniform vec4 uSB;
float gustAt(vec2 p){
  float s = p.x * uGust.z + p.y * uGust.w - uGust.x, c = -p.x * uGust.w + p.y * uGust.z, gy = uGust.y;
  float g1 = sin(s * 0.009 + 1.6 * sin(c * 0.006 + gy * 0.4)) * sin(c * 0.013 + 1.2 * sin(s * 0.005 - gy * 0.3));
  float g2 = sin(s * 0.017 + c * 0.011 + gy) * sin(c * 0.019 - s * 0.007 + 2.1);
  return clamp((0.65 * g1 + 0.35 * g2) * 1.5, -1.0, 1.0);
}
float shelterAt(vec2 p){ return texture2D(uShelter, (p - uSB.xy) / uSB.zw).r; }
`;

/** celkové otáčanie vetra [°] v čase */
export const windShift = (t: number) => 9 * Math.sin(t / 113) + 5 * Math.sin(t / 47 + 1) + 2 * Math.sin(t / 19 + 2.3);

export interface WindPt { dir: number; spd: number; gust: number; shelter: number }
/** vietor v bode: smer odkiaľ fúka [°], rýchlosť [m/s], náraz −1..1, závetrie 0..1 */
export function windAt(x: number, z: number, out: WindPt = { dir: 0, spd: 0, gust: 0, shelter: 1 }): WindPt {
  const g = gustAt(x, z), sh = shelterAt(x, z);
  const c = -x * gustFrame.dz + z * gustFrame.dx, s = x * gustFrame.dx + z * gustFrame.dz - G.gustX;
  // v nárazoch sa vietor mierne stáča, v závetrí je nestálejší
  const veer = (6 * Math.sin(c * 0.007 + s * 0.004 + G.gustY * 0.6) + 3 * g) * (1 + 1.5 * (1 - sh));
  out.dir = G.windDirBase + windShift(G.simT) + veer;
  out.spd = G.windBase * sh * (1 + G.gustK * g);
  out.gust = g;
  out.shelter = sh;
  return out;
}

/** posun nárazov a prepočet závetria pri zmene smeru; volá sa raz za krok */
export function windUpdate(dt: number): void {
  if (G.windDirBase !== shDir) {
    shDir = G.windDirBase;
    const th = (shDir * Math.PI) / 180;
    gustFrame.dx = -Math.sin(th);
    gustFrame.dz = Math.cos(th);
    computeShelter(shDir);
  }
  G.gustX += G.windBase * 0.75 * dt;
  G.gustY += dt * 0.04;
}
