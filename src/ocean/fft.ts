import * as THREE from 'three';
import { buildH0, makeCascades, pickStrongest, type Cascade, type Component, type SeaState } from './spectrum';

/*
 * FFT oceán na GPU (WebGL2). Pre každú vrstvu:
 *  1. spektrum v čase t (8 polí zabalených do 4 komplexných čísel → 2 textúry RGBA, MRT)
 *  2. inverzná FFT: log2(N) vodorovných + log2(N) zvislých prechodov (Stockham, prirodzené poradie)
 *  3. zostavenie: posun hladiny (dx, dy, dz) + pena z „lámania“ vlny (Jacobián) a sklony pre normály
 */

const VS = /* glsl */ `
in vec3 position;
void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 mulI(vec2 a){ return vec2(-a.y, a.x); }
`;

const SPECTRUM_FS = HEAD + /* glsl */ `
uniform sampler2D uH0;
uniform sampler2D uH0Prev;
uniform float uMix;
uniform float uT;
uniform float uL;
uniform int uN;
uniform float uChoppy;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  int hn = uN / 2;
  float dk = 6.28318530718 / uL;
  vec2 k = dk * vec2(c.x < hn ? c.x : c.x - uN, c.y < hn ? c.y : c.y - uN);
  float kl = length(k);
  if (kl < 1e-6) { o0 = vec4(0.0); o1 = vec4(0.0); return; }
  vec4 h0 = mix(texelFetch(uH0Prev, c, 0), texelFetch(uH0, c, 0), uMix);
  float w = sqrt(9.81 * kl);
  float cs = cos(w * uT), sn = sin(w * uT);
  vec2 h = cmul(h0.xy, vec2(cs, -sn)) + cmul(h0.zw, vec2(cs, sn));
  vec2 kn = k / kl;
  vec2 dx = mulI(h) * kn.x * uChoppy;        // posun x (ostré hrebene)
  vec2 dz = mulI(h) * kn.y * uChoppy;
  vec2 dyx = mulI(h) * k.x;                   // sklon
  vec2 dyz = mulI(h) * k.y;
  vec2 dxx = -h * (k.x * k.x / kl) * uChoppy;
  vec2 dzz = -h * (k.y * k.y / kl) * uChoppy;
  vec2 dxz = -h * (k.x * k.y / kl) * uChoppy;
  // dve reálne polia A, B → spektrum A + i·B (po IFFT: reálna časť A, imaginárna B)
  o0 = vec4(dx + mulI(dz), h + mulI(dxz));
  o1 = vec4(dyx + mulI(dyz), dxx + mulI(dzz));
}`;

const BUTTERFLY_FS = HEAD + /* glsl */ `
uniform sampler2D uSrc0;
uniform sampler2D uSrc1;
uniform int uStage;      // L = 2, 4, …, N
uniform int uHoriz;
uniform int uN;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  int idx = uHoriz == 1 ? c.x : c.y;
  int L = uStage, Ls = L / 2;
  int j = idx / L, r = idx - j * L, k = r - (r / Ls) * Ls;
  float sg = r < Ls ? 1.0 : -1.0;
  int ia = j * Ls + k, ib = ia + uN / 2;
  ivec2 pa = uHoriz == 1 ? ivec2(ia, c.y) : ivec2(c.x, ia);
  ivec2 pb = uHoriz == 1 ? ivec2(ib, c.y) : ivec2(c.x, ib);
  float ang = 6.28318530718 * float(k) / float(L);
  vec2 w = vec2(cos(ang), sin(ang));
  vec4 a0 = texelFetch(uSrc0, pa, 0), b0 = texelFetch(uSrc0, pb, 0);
  vec4 a1 = texelFetch(uSrc1, pa, 0), b1 = texelFetch(uSrc1, pb, 0);
  o0 = vec4(a0.xy + sg * cmul(w, b0.xy), a0.zw + sg * cmul(w, b0.zw));
  o1 = vec4(a1.xy + sg * cmul(w, b1.xy), a1.zw + sg * cmul(w, b1.zw));
}`;

const ASSEMBLE_FS = HEAD + /* glsl */ `
uniform sampler2D uSrc0;
uniform sampler2D uSrc1;
uniform sampler2D uPrevDisp;
uniform float uDt;
uniform float uFoamBias;
uniform float uFoamDecay;
layout(location = 0) out vec4 oDisp;
layout(location = 1) out vec4 oDeriv;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uSrc0, c, 0), b = texelFetch(uSrc1, c, 0);
  float dx = a.x, dz = a.y, dy = a.z, dxz = a.w;
  float dyx = b.x, dyz = b.y, dxx = b.z, dzz = b.w;
  float J = (1.0 + dxx) * (1.0 + dzz) - dxz * dxz;   // < 1: voda sa stláča, pri < ~0 sa vlna láme
  float prev = texelFetch(uPrevDisp, c, 0).a;
  float inj = clamp((uFoamBias - J) * 1.6, 0.0, 1.0);
  float foam = max(prev * exp(-uDt * uFoamDecay), inj);
  oDisp = vec4(dx, dy, dz, foam);
  oDeriv = vec4(dyx, dyz, dxx, dzz);
}`;

interface CascadeGPU {
  c: Cascade;
  h0: THREE.DataTexture;
  h0Prev: THREE.DataTexture;
  out: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; // ping-pong (pena sa hromadí)
  cur: number;
}

export interface OceanFFT {
  cascades: Cascade[];
  N: number;
  /** textúry posunu (x,y,z,pena) a sklonov pre každú vrstvu */
  disp(i: number): THREE.Texture;
  deriv(i: number): THREE.Texture;
  components: Component[];
  /** len pre testy */
  _gpu?: unknown;
  setSea(s: SeaState): void;
  update(renderer: THREE.WebGLRenderer, t: number, dt: number): void;
}

export function createOceanFFT(renderer: THREE.WebGLRenderer, N: number, sea: SeaState): OceanFFT {
  const fullFloat = renderer.extensions.has('EXT_color_buffer_float');
  const workType = fullFloat ? THREE.FloatType : THREE.HalfFloatType;
  const work = () =>
    new THREE.WebGLRenderTarget(N, N, {
      count: 2, type: workType, format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: false, generateMipmaps: false,
    });
  const pp = [work(), work()];
  const outRT = () => {
    const rt = new THREE.WebGLRenderTarget(N, N, {
      count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      depthBuffer: false, generateMipmaps: true,
    });
    for (const t of rt.textures) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
    }
    return rt;
  };
  const h0Tex = (data: Float32Array) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };

  const cascades = makeCascades();
  let components: Component[] = [];
  const gpu: CascadeGPU[] = cascades.map((c) => {
    const empty = new Float32Array(N * N * 4);
    return { c, h0: h0Tex(empty), h0Prev: h0Tex(empty.slice()), out: [outRT(), outRT()], cur: 0 };
  });
  let mix = 1;

  const raw = (fs: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.RawShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false });
  const specMat = raw(SPECTRUM_FS, {
    uH0: { value: null }, uH0Prev: { value: null }, uMix: { value: 1 }, uT: { value: 0 }, uL: { value: 1 }, uN: { value: N }, uChoppy: { value: 0.9 },
  });
  const bflyMat = raw(BUTTERFLY_FS, { uSrc0: { value: null }, uSrc1: { value: null }, uStage: { value: 2 }, uHoriz: { value: 1 }, uN: { value: N } });
  const asmMat = raw(ASSEMBLE_FS, {
    uSrc0: { value: null }, uSrc1: { value: null }, uPrevDisp: { value: null }, uDt: { value: 0 }, uFoamBias: { value: 0.3 }, uFoamDecay: { value: 0.9 },
  });
  const quad = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), specMat);
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.Camera();
  const pass = (mat: THREE.Material, target: THREE.WebGLRenderTarget) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(scene, cam);
  };

  function setSea(s: SeaState) {
    const all: Component[] = [];
    gpu.forEach((g, i) => {
      // pôvodné spektrum si necháme na plynulý prechod (rovnaké náhodné fázy → mení sa len výška)
      (g.h0Prev.image.data as Float32Array).set(g.h0.image.data as Float32Array);
      g.h0Prev.needsUpdate = true;
      const data = buildH0(N, g.c, s, 101 + i * 7919, i < 2 ? all : undefined);
      (g.h0.image.data as Float32Array).set(data);
      g.h0.needsUpdate = true;
    });
    components = pickStrongest(all, 128);
    mix = 0;
    specMat.uniforms.uChoppy.value = s.choppy;
    asmMat.uniforms.uFoamBias.value = 0.3 + 0.55 * Math.min(1, Math.max(0, (s.wind - 3) / 6));
  }
  setSea(sea);
  mix = 1;

  return {
    cascades, N,
    _gpu: gpu,
    disp: (i) => gpu[i].out[gpu[i].cur].textures[0],
    deriv: (i) => gpu[i].out[gpu[i].cur].textures[1],
    get components() { return components; },
    setSea,
    update(renderer, t, dt) {
      const prevTarget = renderer.getRenderTarget();
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      mix = Math.min(1, mix + dt / 6);
      for (const g of gpu) {
        const u = specMat.uniforms;
        u.uH0.value = g.h0; u.uH0Prev.value = g.h0Prev; u.uMix.value = mix;
        u.uT.value = t; u.uL.value = g.c.L;
        pass(specMat, pp[0]);
        let src = 0;
        for (const horiz of [1, 0])
          for (let L = 2; L <= N; L *= 2) {
            const b = bflyMat.uniforms;
            b.uSrc0.value = pp[src].textures[0]; b.uSrc1.value = pp[src].textures[1];
            b.uStage.value = L; b.uHoriz.value = horiz;
            pass(bflyMat, pp[1 - src]);
            src = 1 - src;
          }
        const a = asmMat.uniforms;
        a.uSrc0.value = pp[src].textures[0]; a.uSrc1.value = pp[src].textures[1];
        a.uPrevDisp.value = g.out[g.cur].textures[0];
        a.uDt.value = dt;
        g.cur = 1 - g.cur;
        pass(asmMat, g.out[g.cur]);
      }
      renderer.autoClear = ac;
      renderer.setRenderTarget(prevTarget);
    },
  };
}
