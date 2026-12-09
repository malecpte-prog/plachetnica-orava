import * as THREE from 'three';
import { hash } from '../core/math';
import { GX0, GZ0, LM, MS, MX, MZ, groundH, onMole } from './data';
import { damFree } from './damShape';
import { solidTrees } from '../game/solids';
import treesUrl from '../assets/terrain/trees.bin?url';
import { canopyMaterial, impostorGeometry, impostorMaterial, loadImpostors, variantIdx } from './treeImpostor';
import { CANOPY, FOREST } from './treeForest';

/*
 * Stromy na skutočných miestach: vrcholy korún z výšky povrchu nad terénom (DMP 1.0 − DMR 5.0),
 * pripravuje tools/terrain/trees.py. Záznam 6 B: x, z (int16, pol metra), výška (×4), druh (0 ihličnatý, 1 listnatý).
 * Z ihličnanov sa ~30 % kreslí ako borovica (podľa poradia).
 * Všetky stromy sú impostory skutočných 3D stromov (treeImpostor.ts) – blízko aj ďaleko ten istý model,
 * takže pri vzďaľovaní sa nič neprepína. Ďaleko sa les plynule riedi (shader podľa vzdialenosti a poradia
 * stromu aR) a zostávajúce stromy sú širšie. Poradie v dlaždici je náhodné, preto prvých N stromov je
 * rovnomerná vzorka – do GPU posielame len toľko, koľko dlaždica v danej vzdialenosti potrebuje.
 * Z polôh stromov sa robí aj mapa lesa (FOREST) – terén pod blízkym lesom kreslí lesnú pôdu namiesto ortofota.
 */
const CHUNK = 800;

export { FOREST, CANOPY } from './treeForest';

interface TreeChunk { cx: number; cz: number; mesh: THREE.InstancedMesh; can: THREE.InstancedMesh; d: number; f: number }
const CAN_RES = 512;

export class Trees {
  private chunks: TreeChunk[] = [];
  /** vzdialenosti [m]: všetky stromy / 40 % / 12 % a koniec */
  near = 900; mid = 2200; far = 3600;
  private dist = { value: new THREE.Vector4(900, 2200, 3600, 0) };
  // mapa korún okolo kamery (tiene stromov na teréne)
  private canScene = new THREE.Scene();
  private canCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  private canRT: THREE.WebGLRenderTarget | null = null;
  private canSize = 1024;

  static async load(scene: THREE.Scene, mobile: boolean): Promise<Trees> {
    const t = new Trees();
    if (mobile) { t.near = 380; t.mid = 1100; t.far = 2100; t.canSize = 640; }
    const buf = await (await fetch(treesUrl)).arrayBuffer();
    const dv = new DataView(buf), n = buf.byteLength / 6;
    await loadImpostors();
    const mat = impostorMaterial(t.dist), cmat = canopyMaterial();
    // druhy: 0 smrek → jedle a/b, 1 listnáč (lipa s nízkou korunou, menší listnáč), 2 borovica a/b
    const VAR = [[variantIdx('fa'), variantIdx('fb')], [variantIdx('la'), variantIdx('la'), variantIdx('ba')], [variantIdx('pa'), variantIdx('pb')]];
    const groups = new Map<string, number[]>();
    const fd = new Uint16Array(MX * MZ);
    const cell = (x: number, z: number) => Math.round((z - GZ0) / MS) * MX + Math.round((x - GX0) / MS);
    // 1. prechod: hustota stromov v bunkách 10 m (osamelé stromy vs. les)
    for (let k = 0; k < n; k++) {
      const x = dv.getInt16(k * 6, true) / 2, z = dv.getInt16(k * 6 + 2, true) / 2;
      if (damFree(x, z)) continue;
      const i = Math.round((x - GX0) / MS), j = Math.round((z - GZ0) / MS);
      if (i >= 0 && j >= 0 && i < MX && j < MZ) fd[j * MX + i]++;
    }
    const near9 = (x: number, z: number) => {
      const c = cell(x, z);
      let s = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += fd[c + dj * MX + di] ?? 0;
      return s;
    };
    const trunks = new Float32Array(n * 2);
    let nt = 0;
    const [icx, icz] = LM.church;
    for (let k = 0; k < n; k++) {
      const x = dv.getInt16(k * 6, true) / 2, z = dv.getInt16(k * 6 + 2, true) / 2, h = dv.getUint8(k * 6 + 4) / 4;
      let kind = dv.getUint8(k * 6 + 5) & 1;
      // laser rozlíši ihličnan/listnáč len hrubo: na Slanickom ostrove (park okolo kostola) a pri osamelých
      // stromoch na lúkach, v dedinách a na brehu sú prevažne listnáče s nízko rozvetvenou korunou
      if (!kind) {
        const isl = (x - icx) ** 2 + (z - icz) ** 2 < 235 * 235;
        if (isl ? hash(k, 41) < 0.85 : near9(x, z) <= 4 && hash(k, 41) < 0.6) kind = 1;
      }
      if (!kind && hash(k, 23) < 0.3) kind = 2;
      if (damFree(x, z) || onMole(x, z, 2)) continue;
      trunks[nt++] = x; trunks[nt++] = z; // kmeň = prekážka pre chodca
      const key = Math.floor(x / CHUNK) + '_' + Math.floor(z / CHUNK);
      let g = groups.get(key);
      if (!g) groups.set(key, (g = []));
      g.push(x, z, h, k, kind);
    }
    solidTrees(trunks.subarray(0, nt));
    FOREST.tex.value = forestTexture(fd);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    for (const [key, a] of groups) {
      const [ci, cj] = key.split('_').map(Number);
      const cnt = a.length / 5, geo = impostorGeometry(), av = new Float32Array(cnt), ar = new Float32Array(cnt);
      const im = new THREE.InstancedMesh(geo, mat, cnt);
      for (let q = 0; q < cnt; q++) {
        const x = a[q * 5], z = a[q * 5 + 1], h = Math.max(4, a[q * 5 + 2]), id = a[q * 5 + 3], kind = a[q * 5 + 4], r = hash(id, 17);
        const vs = VAR[kind];
        av[q] = vs[Math.floor(hash(id, 29) * vs.length) % vs.length];
        ar[q] = (q + 0.5) / cnt; // poradie = ktoré stromy zostanú pri riedení (zhodné s počtom kreslených)
        // šírka: ihličnany v prirodzenom pomere modelu; listnáče (modely sú nízke a široké) mierne natiahnuté
        // do výšky – koruna zostane široká a nízko nasadená, ako pri starých lipách a javoroch
        const w = (h + 0.6) * (kind === 1 ? 0.78 : 1) * (0.88 + r * 0.24);
        // koreň trochu pod zemou, aby na svahu „nevisel“
        P.set(x, groundH(x, z) - 0.6, z);
        Q.setFromAxisAngle(Y, r * 6.28);
        S.set(w, h + 0.6, w);
        im.setMatrixAt(q, M.compose(P, Q, S));
        const f = 0.85 + hash(id, 5) * 0.3;
        if (kind === 1) im.setColorAt(q, C.setRGB(f * (0.58 + r * 0.1), f * 0.86, f * (0.52 + (1 - r) * 0.08))); // sýtejšia zelená listnáčov
        else im.setColorAt(q, C.setRGB(f * (0.96 + r * 0.08), f, f * (0.96 + (1 - r) * 0.08)));
      }
      geo.setAttribute('aV', new THREE.InstancedBufferAttribute(av, 1));
      geo.setAttribute('aR', new THREE.InstancedBufferAttribute(ar, 1));
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor!.needsUpdate = true;
      // obal: plôška je ďaleko od počiatku geometrie → guľa podľa polôh stromov s rezervou na výšku a rozšírenie
      im.computeBoundingSphere();
      im.boundingSphere!.radius += 50;
      im.userData.total = cnt;
      scene.add(im);
      // tá istá sada stromov (spoločné polohy) pre mapu korún
      const can = new THREE.InstancedMesh(geo, cmat, cnt);
      can.instanceMatrix = im.instanceMatrix;
      can.boundingSphere = im.boundingSphere!.clone();
      can.frustumCulled = false;
      t.canScene.add(can);
      t.chunks.push({ cx: (ci + 0.5) * CHUNK, cz: (cj + 0.5) * CHUNK, mesh: im, can, d: 0, f: 0 });
    }
    return t;
  }

  /** hustota lesa vo vzdialenosti d (rovnaká ako v shaderi) */
  private dens(d: number): number {
    const [a, b, c] = [this.dist.value.x, this.dist.value.y, this.dist.value.z];
    if (d >= c) return 0;
    return d < a ? 1 : d < b ? 1 - 0.6 * ((d - a) / (b - a)) : 0.4 - 0.28 * ((d - b) / (c - b));
  }

  update(cam: number[], qK: number): void {
    const k = Math.max(0.6, qK), thin = qK < 0.5 ? 0.55 : 1;   // najnižšia kvalita: redší les
    this.dist.value.set(this.near * k, this.mid * k, this.far * k, 0);
    FOREST.near.value = this.near * k;
    for (const ch of this.chunks) {
      ch.d = Math.max(0, Math.hypot(ch.cx - cam[0], ch.cz - cam[2]) - CHUNK * 0.71);
      ch.f = Math.min(1, this.dens(ch.d) * 1.06) * thin;
    }
    this.apply(false);
  }

  /**
   * mapa korún zhora okolo kamery (CANOPY): prekreslí sa, keď sa kamera posunie o viac než 15 % veľkosti;
   * terén z nej kreslí tiene stromov podľa slnka a zatienenie pod korunami
   */
  canopy(renderer: THREE.WebGLRenderer, cam: number[]): void {
    const S = this.canSize, b = CANOPY.b.value, tx = S / CAN_RES;
    if (b.w > 0.5 && Math.abs(b.x + S / 2 - cam[0]) < S * 0.15 && Math.abs(b.y + S / 2 - cam[2]) < S * 0.15) return;
    if (!this.canRT) {
      this.canRT = new THREE.WebGLRenderTarget(CAN_RES, CAN_RES, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
      CANOPY.tex.value = this.canRT.texture;
    }
    const cx = Math.round(cam[0] / tx) * tx, cz = Math.round(cam[2] / tx) * tx;
    const c = this.canCam;
    c.left = -S / 2; c.right = S / 2; c.top = S / 2; c.bottom = -S / 2;
    c.position.set(cx, 3000, cz);
    c.up.set(0, 0, -1);
    c.lookAt(cx, 0, cz);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    for (const ch of this.chunks) {
      ch.can.visible = Math.abs(ch.cx - cx) < S / 2 + CHUNK * 0.6 && Math.abs(ch.cz - cz) < S / 2 + CHUNK * 0.6;
      ch.can.count = ch.mesh.userData.total;
    }
    const prev = renderer.getRenderTarget(), cc = new THREE.Color(), ca = renderer.getClearAlpha();
    renderer.getClearColor(cc);
    renderer.setRenderTarget(this.canRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(this.canScene, c);
    renderer.setRenderTarget(prev);
    renderer.setClearColor(cc, ca);
    b.set(cx - S / 2, cz - S / 2, S, 1);
  }

  /** refl = kreslí sa odraz na hladine: ďaleko polovica stromov */
  apply(refl: boolean): void {
    for (const ch of this.chunks) {
      const f = refl && ch.d > 300 ? ch.f * 0.5 : ch.f, m = ch.mesh;
      m.visible = f > 0;
      m.count = Math.ceil(m.userData.total * f);
    }
  }
}

/** hustota stromov v bunkách 10 m → textúra 0..1, rozmazaná (pôda lesa siaha aj pod okraj korún) */
function forestTexture(cnt: Uint16Array): THREE.Texture {
  const a = new Float32Array(MX * MZ);
  for (let i = 0; i < a.length; i++) a[i] = Math.min(1, cnt[i] / 2.5);
  const b = new Float32Array(MX * MZ), out = new Uint8Array(MX * MZ);
  // dvakrát 3×3 priemer (vodorovne, zvislo)
  for (let it = 0; it < 2; it++) {
    for (let j = 0; j < MZ; j++)
      for (let i = 0; i < MX; i++) {
        const r = j * MX;
        b[r + i] = (a[r + Math.max(0, i - 1)] + a[r + i] + a[r + Math.min(MX - 1, i + 1)]) / 3;
      }
    for (let j = 0; j < MZ; j++)
      for (let i = 0; i < MX; i++)
        a[j * MX + i] = (b[Math.max(0, j - 1) * MX + i] + b[j * MX + i] + b[Math.min(MZ - 1, j + 1) * MX + i]) / 3;
  }
  for (let i = 0; i < a.length; i++) out[i] = Math.round(Math.min(1, a[i] * 1.6) * 255);
  const t = new THREE.DataTexture(out, MX, MZ, THREE.RedFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}
