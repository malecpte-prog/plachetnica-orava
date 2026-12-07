import * as THREE from 'three';
import { shared } from '../core/materials';
import { WL } from '../world/data';

/*
 * Poradie kreslenia v každom snímku:
 *  1. odraz: scéna bez vody zrkadlená podľa hladiny → reflRT (polovičné rozlíšenie)
 *  2. scéna bez vody → sceneRT (HDR farba + hĺbka); voda z nich berie lom svetla a hĺbku
 *  3. bez žiary: sceneRT na obrazovku s úpravou farieb (ACES, sRGB) + zápis hĺbky, potom voda (vrstva 1) priamo na obrazovku
 *     so žiarou (bloom): sceneRT + hĺbka → finalRT (HDR), voda do finalRT; z jasných miest finalRT sa
 *     v zmenšených kópiách (1/2 … 1/32) urobí rozmazaná žiara (zmenšovanie a zväčšovanie „dual filter“)
 *     a na konci sa finalRT + žiara upraví farebne (ACES, sRGB) na obrazovku.
 */
export const WATER_LAYER = 1;

export interface Quality { pixelRatio: number; reflScale: number; msaa: number; bloom?: boolean }

const FS_VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** žiara: prah jasu (lineárne HDR; biela plachta na slnku ~2,5 ešte nežiari) a sila */
const BLOOM_T = 3.2, BLOOM_K = 0.09, BLOOM_N = 5;

export class Pipeline {
  readonly sceneRT: THREE.WebGLRenderTarget;
  readonly reflRT: THREE.WebGLRenderTarget;
  readonly bufSize = new THREE.Vector2(1, 1);
  reflect = true;
  private reflCam = new THREE.PerspectiveCamera();
  private mirror = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * WL, 0, 0, 1, 0, 0, 0, 0, 1);
  private copyScene = new THREE.Scene();
  private copyCam = new THREE.Camera();
  private copyMat: THREE.ShaderMaterial;
  /** so žiarou: scéna + voda v HDR, zmenšené kópie pre žiaru */
  readonly finalRT: THREE.WebGLRenderTarget;
  private bloomRT: THREE.WebGLRenderTarget[] = [];
  private rawMat: THREE.ShaderMaterial;
  private outMat: THREE.ShaderMaterial;
  private preMat: THREE.ShaderMaterial;
  private downMat: THREE.ShaderMaterial;
  private upMat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;

  constructor(private renderer: THREE.WebGLRenderer, private q: Quality) {
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: q.msaa,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    this.reflRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    this.reflCam.matrixAutoUpdate = false;
    this.reflCam.matrixWorldAutoUpdate = false;
    this.finalRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: q.msaa,
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    for (let i = 0; i < BLOOM_N; i++)
      this.bloomRT.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }));
    this.copyMat = this.makeCopy(this.sceneRT.texture, false);
    this.rawMat = this.makeCopy(this.sceneRT.texture, false);
    this.outMat = this.makeCopy(this.finalRT.texture, true);
    const blit = (fs: string, u: Record<string, THREE.IUniform>, add = false) => new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) }, ...u }, vertexShader: FS_VS, depthTest: false, depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NoBlending,
      fragmentShader: 'uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;\n' + fs,
    });
    // výber jasných miest (mäkké koleno) so zmenšením na polovicu; jas obmedzený, aby jeden pixel slnka neprežiaril všetko
    this.preMat = blit(`uniform float uT;
      vec3 pick(vec2 o){ vec3 c = min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(60.0)); float l = max(c.r, max(c.g, c.b));
        float k = clamp(l - uT * 0.7, 0.0, uT * 0.6); k = k * k / (uT * 2.4 + 1e-4); return c * max(k, l - uT) / max(l, 1e-4); }
      void main(){ gl_FragColor = vec4(0.25 * (pick(vec2(-0.5)) + pick(vec2(0.5)) + pick(vec2(-0.5, 0.5)) + pick(vec2(0.5, -0.5))), 1.0); }`, { uT: { value: BLOOM_T } });
    this.downMat = blit(`void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
      c += texture2D(tSrc, vUv + vec2(-1.0, -1.0) * uTexel).rgb + texture2D(tSrc, vUv + vec2(1.0, 1.0) * uTexel).rgb;
      c += texture2D(tSrc, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture2D(tSrc, vUv + vec2(1.0, -1.0) * uTexel).rgb;
      gl_FragColor = vec4(c / 8.0, 1.0); }`, {});
    this.upMat = blit(`void main(){ vec3 c = vec3(0.0);
      c += texture2D(tSrc, vUv + vec2(-2.0, 0.0) * uTexel).rgb + texture2D(tSrc, vUv + vec2(2.0, 0.0) * uTexel).rgb;
      c += texture2D(tSrc, vUv + vec2(0.0, -2.0) * uTexel).rgb + texture2D(tSrc, vUv + vec2(0.0, 2.0) * uTexel).rgb;
      c += 2.0 * (texture2D(tSrc, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture2D(tSrc, vUv + vec2(1.0, 1.0) * uTexel).rgb);
      c += 2.0 * (texture2D(tSrc, vUv + vec2(-1.0, -1.0) * uTexel).rgb + texture2D(tSrc, vUv + vec2(1.0, -1.0) * uTexel).rgb);
      gl_FragColor = vec4(c / 12.0, 1.0); }`, {}, true);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(tri, this.copyMat);
    this.quad.frustumCulled = false;
    this.copyScene.add(this.quad);
  }

  /** kópia celoobrazovkovej textúry: FXAA, voliteľne žiara; úpravu farieb (ACES, sRGB) robí three.js len pri kreslení na obrazovku */
  private makeCopy(src: THREE.Texture, bloom: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { tColor: { value: src }, tDepth: { value: this.sceneRT.depthTexture }, uTexel: { value: new THREE.Vector2(1, 1) }, uFxaa: { value: 0 }, tBloom: { value: null }, uBloom: { value: BLOOM_K } },
      vertexShader: FS_VS,
      defines: bloom ? { BLOOM: 1 } : {},
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel; uniform float uFxaa; varying vec2 vUv;
        uniform sampler2D tBloom; uniform float uBloom;
        // jas pre hľadanie hrán (HDR stlačené do 0..1)
        float lum(vec3 c){ c = c / (1.0 + c); return dot(c, vec3(0.299, 0.587, 0.114)); }
        // FXAA (zjednodušené): vyhladí zubaté hrany tam, kde nie je MSAA (telefóny)
        vec3 fxaa(vec2 uv){
          vec3 cM = texture2D(tColor, uv).rgb;
          float lM = lum(cM);
          float lNW = lum(texture2D(tColor, uv + vec2(-1.0, -1.0) * uTexel).rgb);
          float lNE = lum(texture2D(tColor, uv + vec2(1.0, -1.0) * uTexel).rgb);
          float lSW = lum(texture2D(tColor, uv + vec2(-1.0, 1.0) * uTexel).rgb);
          float lSE = lum(texture2D(tColor, uv + vec2(1.0, 1.0) * uTexel).rgb);
          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
          float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin < max(0.0312, lMax * 0.125)) return cM;
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
          float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
          dir = clamp(dir * rcp, -8.0, 8.0) * uTexel;
          vec3 a = 0.5 * (texture2D(tColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tColor, uv - dir * 0.5).rgb + texture2D(tColor, uv + dir * 0.5).rgb);
          float lB = lum(b);
          return (lB < lMin || lB > lMax) ? a : b;
        }
        void main(){
          vec3 c = uFxaa > 0.5 ? fxaa(vUv) : texture2D(tColor, vUv).rgb;
          #ifdef BLOOM
          c += texture2D(tBloom, vUv).rgb * uBloom;
          #else
          gl_FragDepth = texture2D(tDepth, vUv).r;
          #endif
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: true,
      depthWrite: !bloom,
      depthFunc: THREE.AlwaysDepth,
    });
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.copyScene, this.copyCam);
  }

  setQuality(q: Quality) { this.q = q; }

  resize(w: number, h: number) {
    this.renderer.setPixelRatio(this.q.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.renderer.getDrawingBufferSize(this.bufSize);
    this.sceneRT.setSize(this.bufSize.x, this.bufSize.y);
    for (const m of [this.copyMat, this.outMat]) {
      m.uniforms.uTexel.value.set(1 / this.bufSize.x, 1 / this.bufSize.y);
      m.uniforms.uFxaa.value = this.q.msaa > 0 ? 0 : 1;
    }
    // so žiarou HDR cieľ v plnej veľkosti a zmenšené kópie; bez nej najmenšie (šetrí pamäť)
    const on = !!this.q.bloom;
    this.finalRT.setSize(on ? this.bufSize.x : 1, on ? this.bufSize.y : 1);
    let bw = this.bufSize.x, bh = this.bufSize.y;
    for (const t of this.bloomRT) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); t.setSize(on ? bw : 1, on ? bh : 1); }
    this.outMat.uniforms.tBloom.value = this.bloomRT[0].texture;
    this.reflRT.setSize(Math.max(1, Math.round(this.bufSize.x * this.q.reflScale)), Math.max(1, Math.round(this.bufSize.y * this.q.reflScale)));
  }

  /** onReflect: pred/po kreslení odrazu (napr. posun oblohy) */
  render(scene: THREE.Scene, camera: THREE.Camera, beforeReflect: () => void, afterReflect: () => void) {
    const r = this.renderer;
    camera.layers.set(0);
    // 1. odraz
    if (this.reflect) {
      const rc = this.reflCam;
      rc.matrix.multiplyMatrices(this.mirror, camera.matrix);
      rc.matrixWorldNeedsUpdate = true;
      rc.projectionMatrix.copy(camera.projectionMatrix);
      rc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      // pozor: three.js pri kamere odstraňuje „mierku“ z matice pohľadu – zrkadlenie (y → −y) by zmizlo
      // a odraz by bol otočený naopak. Preto maticu nastavíme sami a automatickú aktualizáciu vypneme.
      rc.matrixWorld.copy(rc.matrix);
      rc.matrixWorldInverse.copy(rc.matrix).invert();
      rc.layers.set(0);
      beforeReflect();
      shared.uClipY.value = WL - 0.3;
      r.setRenderTarget(this.reflRT);
      r.render(scene, rc);
      shared.uClipY.value = -1e9;
      afterReflect();
    }
    // 2. scéna bez vody
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    const ac = r.autoClear;
    if (!this.q.bloom) {
      // 3. na obrazovku, 4. voda
      this.pass(this.copyMat, null);
      r.autoClear = false;
      camera.layers.set(WATER_LAYER);
      r.render(scene, camera);
      camera.layers.set(0);
      r.autoClear = ac;
      return;
    }
    // 3. scéna (s hĺbkou) a voda do HDR cieľa
    this.pass(this.rawMat, this.finalRT);
    r.autoClear = false;
    camera.layers.set(WATER_LAYER);
    r.render(scene, camera);
    camera.layers.set(0);
    r.autoClear = ac;
    // žiara: jasné miesta → 1/2, zmenšovanie po 1/32, späť zväčšovanie s pripočítaním
    const B = this.bloomRT, tex = (t: THREE.WebGLRenderTarget) => t.texture;
    this.preMat.uniforms.tSrc.value = tex(this.finalRT);
    this.preMat.uniforms.uTexel.value.set(1 / this.bufSize.x, 1 / this.bufSize.y);
    this.pass(this.preMat, B[0]);
    for (let i = 1; i < B.length; i++) {
      this.downMat.uniforms.tSrc.value = tex(B[i - 1]);
      this.downMat.uniforms.uTexel.value.set(1 / B[i - 1].width, 1 / B[i - 1].height);
      this.pass(this.downMat, B[i]);
    }
    r.autoClear = false;
    for (let i = B.length - 1; i > 0; i--) {
      this.upMat.uniforms.tSrc.value = tex(B[i]);
      this.upMat.uniforms.uTexel.value.set(0.5 / B[i].width, 0.5 / B[i].height);
      this.pass(this.upMat, B[i - 1]);
    }
    r.autoClear = ac;
    // 5. na obrazovku: HDR + žiara, úprava farieb
    this.pass(this.outMat, null);
  }
}
