import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial } from '../core/materials';
import { hash, hx, norm, srnd, type V3 } from '../core/math';
import { CL, GS, GX0, GZ0, HT, LM, NX, NZ, WL, groundH, maskAt } from './data';

const PAL = {
  tree: ['#28502a', '#2e5a2e', '#264a26', '#33613a'].map(hx),
  grass: ['#7aa553', '#86b05c', '#6f9a4b'].map(hx),
  crop: ['#c3b26c', '#a8b05e', '#b69a60', '#cdbf82', '#93a453'].map(hx),
  built: ['#bfb2a2', '#b3a594', '#c9bcac'].map(hx),
};

function vcol(i: number, j: number): V3 {
  const k = j * NX + i, c = CL[k], x = GX0 + i * GS, z = GZ0 + j * GS, n = hash(i, j);
  let col: V3;
  if (c === 0) col = PAL.tree[(n * 4) | 0];
  else if (c === 1) col = PAL.grass[(n * 3) | 0];
  else if (c === 2) col = PAL.crop[(hash(Math.floor(x / 260), Math.floor(z / 180)) * 5) | 0];
  else if (c === 3) col = PAL.built[(n * 3) | 0];
  else {
    const h = HT[k];
    col = h < WL - 1 ? (h < WL - 6 ? hx('#3d4a3a') : hx('#8a8466')) : hx('#7e8a62');
  }
  const f = 0.93 + n * 0.12;
  return [col[0] * f, col[1] * f, col[2] * f];
}

export interface Chunk {
  ground: THREE.Mesh;
  trees: THREE.Mesh | null;
  houses: THREE.Mesh | null;
  cx: number; cz: number; r: number;
}

const CH = 40;

/** terénne dlaždice + stromy a domy podľa krajinnej pokrývky */
export function buildTerrain(scene: THREE.Scene): Chunk[] {
  const mat = flatMaterial();
  const chunks: (Chunk & { tb: MeshBuilder; hb: MeshBuilder })[] = [];
  for (let cj = 0; cj < NZ - 1; cj += CH)
    for (let ci = 0; ci < NX - 1; ci += CH) {
      const i1 = Math.min(ci + CH, NX - 1), j1 = Math.min(cj + CH, NZ - 1), w = i1 - ci + 1;
      const pos: number[] = [], nor: number[] = [], col: number[] = [], ix: number[] = [];
      for (let j = cj; j <= j1; j++)
        for (let i = ci; i <= i1; i++) {
          const k = j * NX + i, h = HT[k];
          const hl = HT[j * NX + Math.max(0, i - 1)], hr = HT[j * NX + Math.min(NX - 1, i + 1)];
          const hu = HT[Math.max(0, j - 1) * NX + i], hd = HT[Math.min(NZ - 1, j + 1) * NX + i];
          const nn = norm([-(hr - hl) / (2 * GS), 1, -(hd - hu) / (2 * GS)]), c = vcol(i, j);
          pos.push(GX0 + i * GS, h, GZ0 + j * GS);
          nor.push(...nn);
          col.push(...c);
        }
      for (let j = 0; j < j1 - cj; j++)
        for (let i = 0; i < i1 - ci; i++) {
          const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
          ix.push(a, b, c, b, d, c);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(ix);
      const ground = new THREE.Mesh(g, mat);
      scene.add(ground);
      chunks.push({
        ground, trees: null, houses: null,
        cx: GX0 + ((ci + i1) / 2) * GS, cz: GZ0 + ((cj + j1) / 2) * GS, r: (Math.hypot(i1 - ci, j1 - cj) * GS) / 2,
        tb: new MeshBuilder(), hb: new MeshBuilder(),
      });
    }

  const ncx = Math.ceil((NX - 1) / CH);
  const chunkOf = (x: number, z: number) => chunks[Math.floor((z - GZ0) / GS / CH) * ncx + Math.floor((x - GX0) / GS / CH)];
  const nearLM = (x: number, z: number) =>
    Math.hypot(x - LM.church[0], z - LM.church[1]) < 150 ||
    Math.hypot(x - LM.nam[0], z - LM.nam[1]) < 45 ||
    (x > 280 && x < 760 && z > 3690 && z < 3900);

  for (let j = 1; j < NZ - 1; j++)
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i, c = CL[k], x = GX0 + i * GS, z = GZ0 + j * GS, ch = chunkOf(x, z);
      if (!ch) continue;
      if (c === 0) {
        const n = hash(i * 3, j * 7) < 0.75 ? 2 : 1;
        for (let t = 0; t < n; t++) {
          const tx = x + (hash(i + t * 31, j) - 0.5) * 36, tz = z + (hash(i, j + t * 17) - 0.5) * 36;
          if (maskAt(tx, tz) > 0.3 || nearLM(tx, tz)) continue;
          const g = groundH(tx, tz), s = 0.75 + hash(t, i + j) * 0.6;
          ch.tb.pyr(tx, g - 1, tz, 3.6 * s, 17 * s, 5, hx(hash(i, j) < 0.5 ? '#1f4122' : '#24492a'), hx('#2c5532'), hash(i, t) * 6);
        }
      } else if (c === 3 && !nearLM(x, z)) {
        const n = 1 + (hash(i, j) < 0.5 ? 1 : 0);
        for (let t = 0; t < n; t++) {
          const hx_ = x + (hash(i * 7 + t, j) - 0.5) * 28, hz = z + (hash(i, j * 5 + t) - 0.5) * 28;
          if (maskAt(hx_, hz) > 0.2) continue;
          const g = groundH(hx_, hz), s = srnd(9, 13), hh = srnd(5, 7.5);
          ch.hb.box(hx_, g + hh / 2 - 1.5, hz, s, hh + 3, s * 0.8, hx(hash(i, t) < 0.5 ? '#e2dccb' : '#d3cab5'));
          ch.hb.gable(hx_, g + hh - 1.5, hz, s + 0.8, s * 0.8 + 0.8, 4, hx(hash(t, j) < 0.6 ? '#9b3f2c' : '#55524f'), hash(i, j) < 0.5 ? 'z' : 'x');
        }
      }
    }
  for (const ch of chunks) {
    if (!ch.tb.empty) { ch.trees = new THREE.Mesh(ch.tb.geometry(), mat); scene.add(ch.trees); }
    if (!ch.hb.empty) { ch.houses = new THREE.Mesh(ch.hb.geometry(), mat); scene.add(ch.houses); }
  }
  return chunks;
}

/** stromy a domy kreslíme len do určitej vzdialenosti (ako v pôvodnej verzii) */
export function updateTerrainLod(chunks: Chunk[], cam: number[], qK: number): void {
  for (const ch of chunks) {
    const d = Math.hypot(ch.cx - cam[0], ch.cz - cam[2]);
    ch.ground.visible = d - ch.r <= 26000;
    if (ch.trees) ch.trees.visible = d - ch.r < 3200 * qK;
    if (ch.houses) ch.houses.visible = d - ch.r < 9000 * qK;
  }
}
