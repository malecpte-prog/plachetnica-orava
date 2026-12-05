import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder';
import { flatMaterial } from '../core/materials';
import { hash, hx } from '../core/math';
import { groundH } from './data';
import buildingsUrl from '../assets/terrain/buildings.json?url';

/*
 * Skutočné budovy: pôdorys a výšky z leteckého laserového skenovania (DMP 1.0 − DMR 5.0, ÚGKK SR),
 * farba strechy z ortofota. Súbor buildings.json pripravuje tools/terrain/buildings.py.
 *  e = výška odkvapu, r = výška hrebeňa [m n. m.], c = farba strechy (sRGB 0..255)
 *  b = obdĺžnik [stred x, stred z, dĺžka, šírka, uhol] – hrebeň pozdĺž dĺžky
 *  p = mnohouholník [[x, z], ...] – plochá strecha vo výške r
 */
interface Rec { e: number; r: number; c: number[]; b?: number[]; p?: number[][] }

const WALLS = ['#eee9df', '#e8e0cc', '#f1ead6', '#dcd7cf', '#e9dfc6', '#d9d2c4', '#efe6d2'].map(hx);
const CHUNK = 800;

export interface BuildingChunk { mesh: THREE.Mesh; cx: number; cz: number; r: number }

function roofCol(c: number[]): number[] {
  // ortofoto je tmavšie a menej sýte ako skutočná strecha na slnku
  const m = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.min(1, ((m + (v - m) * 1.25) / 255) * 1.12));
}

function addRect(mb: MeshBuilder, d: Rec, wall: number[], roof: number[]) {
  const [cx, cz, L, Wd, a] = d.b!;
  const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  const P = (s: number, t: number, y: number) => [cx + ux * s + vx * t, y, cz + uz * s + vz * t];
  const l = L / 2, w = Wd / 2;
  let g = Infinity;
  for (const [s, t] of [[-l, -w], [l, -w], [l, w], [-l, w], [0, 0]]) g = Math.min(g, groundH(cx + ux * s + vx * t, cz + uz * s + vz * t));
  const bot = g - 1;
  const e = Math.max(d.e, g + 2.6);
  const ctr = [cx, (bot + e) / 2, cz];
  const c = [[-l, -w], [l, -w], [l, w], [-l, w]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = c[k], [s1, t1] = c[(k + 1) % 4];
    mb.quad(P(s0, t0, bot), P(s1, t1, bot), P(s1, t1, e), P(s0, t0, e), wall, ctr);
  }
  const rh = d.r - d.e;
  if (rh < 1.0 || L * Wd > 1500) {
    mb.quad(P(-l, -w, e), P(l, -w, e), P(l, w, e), P(-l, w, e), roof, [cx, e - 10, cz]);
    return;
  }
  const top = e + Math.min(rh, w * 1.6), o = 0.45; // presah strechy
  const ol = l + o, ow = w + o, ey = e - o * (top - e) / w;
  // valbová strecha pri takmer štvorcovom pôdoryse, inak sedlová so štítmi
  const hip = L / Wd < 1.3 ? Math.min(l, w) : 0;
  const rl = Math.max(0, l - hip);
  const rc = [cx, e - 20, cz];
  mb.quad(P(-ol, -ow, ey), P(ol, -ow, ey), P(rl + (hip ? 0 : o), 0, top), P(-rl - (hip ? 0 : o), 0, top), roof, rc);
  mb.quad(P(-ol, ow, ey), P(ol, ow, ey), P(rl + (hip ? 0 : o), 0, top), P(-rl - (hip ? 0 : o), 0, top), roof, rc);
  if (hip) {
    mb.tri(P(-ol, -ow, ey), P(-ol, ow, ey), P(-rl, 0, top), roof, rc);
    mb.tri(P(ol, -ow, ey), P(ol, ow, ey), P(rl, 0, top), roof, rc);
  } else {
    mb.tri(P(-l, -w, e), P(-l, w, e), P(-l, 0, top), wall, ctr);
    mb.tri(P(l, -w, e), P(l, w, e), P(l, 0, top), wall, ctr);
  }
}

function addPoly(mb: MeshBuilder, d: Rec, wall: number[], roof: number[]) {
  const p = d.p!;
  let g = Infinity, sx = 0, sz = 0;
  for (const q of p) { g = Math.min(g, groundH(q[0], q[1])); sx += q[0] / p.length; sz += q[1] / p.length; }
  const bot = g - 1, top = Math.max(d.r, g + 2.8), ctr = [sx, (bot + top) / 2, sz];
  for (let k = 0; k < p.length; k++) {
    const a = p[k], b = p[(k + 1) % p.length];
    mb.quad([a[0], bot, a[1]], [b[0], bot, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], wall, ctr);
  }
  const tris = THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), []);
  for (const [i, j, k] of tris) mb.tri([p[i][0], top, p[i][1]], [p[j][0], top, p[j][1]], [p[k][0], top, p[k][1]], roof, [sx, top - 10, sz]);
}

export async function buildBuildings(scene: THREE.Scene): Promise<BuildingChunk[]> {
  const data: Rec[] = await (await fetch(buildingsUrl)).json();
  const mat = flatMaterial();
  const groups = new Map<string, MeshBuilder>();
  for (let n = 0; n < data.length; n++) {
    const d = data[n];
    const x = d.b ? d.b[0] : d.p![0][0], z = d.b ? d.b[1] : d.p![0][1];
    const key = Math.floor(x / CHUNK) + '_' + Math.floor(z / CHUNK);
    let mb = groups.get(key);
    if (!mb) groups.set(key, (mb = new MeshBuilder()));
    const wall = WALLS[(hash(n, 7) * WALLS.length) | 0];
    const roof = roofCol(d.c);
    if (d.b) addRect(mb, d, wall, roof);
    else addPoly(mb, d, wall, roof);
  }
  const out: BuildingChunk[] = [];
  for (const [key, mb] of groups) {
    const [i, j] = key.split('_').map(Number);
    const mesh = new THREE.Mesh(mb.geometry(), mat);
    scene.add(mesh);
    out.push({ mesh, cx: (i + 0.5) * CHUNK, cz: (j + 0.5) * CHUNK, r: CHUNK * 0.71 });
  }
  return out;
}

export function updateBuildingsLod(ch: BuildingChunk[], cam: number[], qK: number): void {
  for (const c of ch) c.mesh.visible = Math.hypot(c.cx - cam[0], c.cz - cam[2]) - c.r < 9000 * qK;
}
