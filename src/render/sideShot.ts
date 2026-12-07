import * as THREE from 'three';
import { makeBoat } from '../game/state';
import type { BoatType } from '../game/boats';
import { buildBoatView } from '../world/boat';
import { VIEW } from '../world/people';
import { shared } from '../core/materials';
import { WL } from '../world/data';

/*
 * Nástroj pre vývoj (window.orava.dev.side): bočný pohľad lode hernou grafikou (plachty hore, posádka)
 * na priehľadnom pozadí → obrázky na tlačidlá výberu lode (src/assets/boats/side/<typ>.webp).
 * Loď sa postaví ďaleko od hráča (mimo tieňa), kreslí sa bez hmly ortografickou kamerou z pravoboku… z juhu,
 * prova vpravo; farby: rovnaké ACES + sRGB ako hra.
 */
const ACES = /* glsl */ `
vec3 rrt(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){
  const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c *= uExp / 0.6; c = I * c; c = rrt(c); c = O * c; return clamp(c, 0.0, 1.0);
}
vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }`;

export async function sideShot(renderer: THREE.WebGLRenderer, type: BoatType, outW = 400, outH = 200, set?: (b: ReturnType<typeof makeBoat>) => void): Promise<string> {
  const X = 40000, Z = 40000; // ďaleko od priehrady
  const b = makeBoat(type, X, Z, Math.PI / 2); // kurz na východ → prova vpravo pri pohľade od juhu
  b.hidden = false;
  // ostro proti vetru zo severu (zľava pri pohľade z boku): plachty takmer v osi, napnuté
  b.AW = { a: -0.7, s: 5 };
  b.boomA = 0.12; b.headA = 0.14; b.spiA = 0;
  b.alphas = { m: 0.3, h: 0.3, mLuff: false, hLuff: false, hs: 1 };
  b.main = 0.15; b.head = 0.15; b.side = -1; b.lever = 0; b.thr = 0;
  // Santa María: ráhna natočené silno, aby boli z boku vidieť ráhnové plachty
  if (type === 'santamaria') b.boomA = 1.15;
  set?.(b);
  const scene = new THREE.Scene(), g = new THREE.Group();
  scene.add(g);
  const camSave = VIEW.cam.clone(), fogD = shared.uFogD.value, fogH = shared.uFogH.value;
  VIEW.cam.set(X, WL + 2, Z + 30); // posádka sa kreslí len pri kamere
  const view = buildBoatView(g, b);
  for (let i = 0; i < 3; i++) view.update(); // plachty a posádka sa ustália
  g.updateMatrixWorld(true);
  const box = new THREE.Box3();
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || !o.layers.test(new THREE.Layers())) return;
    let vis = true;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) vis = false;
    if (vis) box.expandByObject(o, true);
  });
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), asp = outW / outH;
  const w = Math.max(sz.x, sz.y * asp) * 1.04, h = w / asp;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 500);
  cam.position.set(c.x, c.y, Z + 200);
  cam.lookAt(c.x, c.y, Z);
  cam.updateMatrixWorld(true);
  shared.uFogD.value = 0; shared.uFogH.value = 0;
  // 1) HDR s MSAA, 2) tónovanie do 8 bitov, 3) zmenšenie na plátne (vyhladenie)
  const S = 4, W = outW * S, H = outH * S;
  const hdr = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const ldr = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType });
  const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  renderer.setRenderTarget(hdr);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: hdr.texture }, uExp: { value: renderer.toneMappingExposure } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D t; uniform float uExp; varying vec2 vUv; ${ACES}
      void main(){ vec4 c = texture2D(t, vUv); vec3 col = c.a > 0.0 ? c.rgb / c.a : vec3(0.0); gl_FragColor = vec4(srgb(aces(col)), c.a); }`,
    depthTest: false, depthWrite: false, transparent: false,
  }));
  q.frustumCulled = false;
  const qs = new THREE.Scene();
  qs.add(q);
  renderer.setRenderTarget(ldr);
  renderer.clear();
  renderer.render(qs, cam);
  const px = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(ldr, 0, 0, W, H, px);
  renderer.setRenderTarget(prevT);
  renderer.setClearColor(prevC, prevA);
  shared.uFogD.value = fogD; shared.uFogH.value = fogH;
  VIEW.cam.copy(camSave);
  // upratanie (loď, postavy, render targety)
  g.traverse((o) => { o.visible = false; });
  scene.remove(g);
  hdr.dispose(); ldr.dispose();
  // obrátenie riadkov a zmenšenie
  const big = document.createElement('canvas');
  big.width = W; big.height = H;
  const bc = big.getContext('2d')!, id = bc.createImageData(W, H);
  for (let y = 0; y < H; y++) id.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  bc.putImageData(id, 0, 0);
  const out = document.createElement('canvas');
  out.width = outW; out.height = outH;
  const oc = out.getContext('2d')!;
  oc.imageSmoothingEnabled = true; oc.imageSmoothingQuality = 'high';
  // postupné zmenšovanie (2× naraz) kvôli kvalite
  let src: HTMLCanvasElement = big;
  while (src.width / 2 >= outW) {
    const t = document.createElement('canvas');
    t.width = src.width / 2; t.height = src.height / 2;
    const tc = t.getContext('2d')!;
    tc.imageSmoothingQuality = 'high';
    tc.drawImage(src, 0, 0, t.width, t.height);
    src = t;
  }
  oc.drawImage(src, 0, 0, outW, outH);
  return out.toDataURL('image/webp', 0.9);
}
