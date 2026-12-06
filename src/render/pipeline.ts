import * as THREE from 'three';
import { shared } from '../core/materials';
import { WL } from '../world/data';

/*
 * Poradie kreslenia v každom snímku:
 *  1. odraz: scéna bez vody zrkadlená podľa hladiny → reflRT (polovičné rozlíšenie)
 *  2. scéna bez vody → sceneRT (HDR farba + hĺbka); voda z nich berie lom svetla a hĺbku
 *  3. na obrazovku: sceneRT s úpravou farieb (ACES, sRGB) + zápis hĺbky
 *  4. voda (vrstva 1) priamo na obrazovku, s rovnakou úpravou farieb
 */
export const WATER_LAYER = 1;

export interface Quality { pixelRatio: number; reflScale: number; msaa: number; }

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
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: this.sceneRT.texture }, tDepth: { value: this.sceneRT.depthTexture }, uTexel: { value: new THREE.Vector2(1, 1) }, uFxaa: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel; uniform float uFxaa; varying vec2 vUv;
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
          gl_FragColor = vec4(uFxaa > 0.5 ? fxaa(vUv) : texture2D(tColor, vUv).rgb, 1.0);
          gl_FragDepth = texture2D(tDepth, vUv).r;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: true,
      depthWrite: true,
      depthFunc: THREE.AlwaysDepth,
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const m = new THREE.Mesh(tri, this.copyMat);
    m.frustumCulled = false;
    this.copyScene.add(m);
  }

  setQuality(q: Quality) { this.q = q; }

  resize(w: number, h: number) {
    this.renderer.setPixelRatio(this.q.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.renderer.getDrawingBufferSize(this.bufSize);
    this.sceneRT.setSize(this.bufSize.x, this.bufSize.y);
    this.copyMat.uniforms.uTexel.value.set(1 / this.bufSize.x, 1 / this.bufSize.y);
    this.copyMat.uniforms.uFxaa.value = this.q.msaa > 0 ? 0 : 1;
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
    // 3. na obrazovku
    r.setRenderTarget(null);
    r.render(this.copyScene, this.copyCam);
    // 4. voda
    const ac = r.autoClear;
    r.autoClear = false;
    camera.layers.set(WATER_LAYER);
    r.render(scene, camera);
    camera.layers.set(0);
    r.autoClear = ac;
  }
}
