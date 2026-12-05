import * as THREE from 'three';
import { B } from '../game/state';

/*
 * Mapa peny za loďou: textúra okolo lode (SIZE × SIZE m), ktorá si pamätá penu z predošlých snímok.
 * Každý snímok: posun (loď sa hýbe), pomalé rozpíjanie do strán, slabnutie a „pečiatka“ peny
 * pozdĺž trupu – pri prove (vlna z provy), po bokoch a za kormou (vír). Vzniká tak brázda.
 */
export const FOAM_SIZE = 220; // metrov
const RES = 512;

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uShift;      // posun stredu v UV
uniform float uDt;
uniform vec2 uCenter;     // stred mapy vo svete (x,z)
uniform vec2 uBoat;       // poloha lode
uniform vec2 uFwd;        // smer provy
uniform float uSpeed;     // rýchlosť vpred [m/s]
uniform float uSide;      // bočný posun
uniform float uHeel;
uniform float uQuant;   // 1/255 pri 8-bitovej textúre, inak 0
uniform float uSeed;
const float SIZE = ${FOAM_SIZE.toFixed(1)};
const float TX = 1.0 / ${RES.toFixed(1)};

float hullHalfWidth(float z){ // z: -4.2 prova … +4.1 korma (m)
  float t = clamp((z + 4.2) / 8.3, 0.0, 1.0);
  return mix(0.05, 1.3, smoothstep(0.0, 0.45, t)) * (1.0 - 0.2 * smoothstep(0.7, 1.0, t));
}
void main(){
  vec2 uv = vUv + uShift;
  float inside = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
  float c = texture2D(uPrev, uv).r;
  float n = texture2D(uPrev, uv + vec2(TX, 0.0)).r + texture2D(uPrev, uv - vec2(TX, 0.0)).r
          + texture2D(uPrev, uv + vec2(0.0, TX)).r + texture2D(uPrev, uv - vec2(0.0, TX)).r;
  float v = mix(c, n * 0.25, clamp(uDt * 0.9, 0.0, 1.0)) * inside;   // rozpíjanie
  v = max(0.0, v * exp(-uDt / 9.0) - uDt * 0.012);                    // slabnutie

  // pečiatka v súradniciach lode: lx doprava, lz dozadu (prova -4,2 m, korma +4,1 m)
  vec2 p = uCenter + (vUv - 0.5) * SIZE - uBoat;
  vec2 rgt = vec2(-uFwd.y, uFwd.x);
  float lx = dot(p, rgt), lz = -dot(p, uFwd);
  float ax = abs(lx);
  float sp = clamp((abs(uSpeed) - 0.3) / 3.2, 0.0, 1.0);
  float lee = 1.0 + 0.5 * sign(lx) * sign(uHeel) * min(abs(uHeel) * 3.0, 1.0);
  // vlna pozdĺž bokov trupu, najsilnejšia pri prove
  float w = hullHalfWidth(lz);
  float side = smoothstep(0.45, 0.0, abs(ax - w - 0.12)) * step(-4.4, lz) * step(lz, 4.2) * mix(1.0, 0.35, smoothstep(-3.5, 3.0, lz));
  // ramená brázdy (klin ~20°) od provy dozadu, dĺžka rastie s rýchlosťou
  float s0 = lz + 4.0, L = 5.0 + 22.0 * sp;
  float arm = smoothstep(0.5, 0.0, abs(ax - (0.25 + s0 * 0.36))) * step(0.0, s0) * smoothstep(L, L * 0.3, s0);
  // úzky víriaci pás za kormou
  float stern = smoothstep(1.1, 0.2, length(vec2(lx * 1.1, lz - 4.6)));
  float s = sp * (side * 0.9 * lee + arm * 0.55 + stern * 0.8);
  v = min(1.0, v + s * uDt * 2.6);
  // náhodné zaokrúhlenie: aj pri 8-bitovej presnosti pena plynulo slabne
  float rn = fract(sin(dot(vUv * 913.7 + uSeed, vec2(12.9898, 78.233))) * 43758.5453);
  v = clamp(v + (rn - 0.5) * uQuant - uQuant * 0.5 * step(v, 0.999), 0.0, 1.0);
  gl_FragColor = vec4(v, 0.0, 0.0, 1.0);
}`;

export interface FoamMap {
  texture(): THREE.Texture;
  center: THREE.Vector2;
  update(renderer: THREE.WebGLRenderer, dt: number): void;
}

export function buildFoamMap(renderer: THREE.WebGLRenderer): FoamMap {
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const mk = () =>
    new THREE.WebGLRenderTarget(RES, RES, {
      type: half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
  let a = mk(), b = mk();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    uniforms: {
      uPrev: { value: a.texture },
      uShift: { value: new THREE.Vector2() },
      uDt: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uBoat: { value: new THREE.Vector2() },
      uFwd: { value: new THREE.Vector2(0, -1) },
      uSpeed: { value: 0 },
      uSide: { value: 0 },
      uHeel: { value: 0 },
      uQuant: { value: half ? 0 : 1 / 255 },
      uSeed: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const texel = FOAM_SIZE / RES;
  const center = new THREE.Vector2(Math.round(B.x / texel) * texel, Math.round(B.z / texel) * texel);
  // vyčistiť obe textúry
  const prevTarget = renderer.getRenderTarget();
  for (const t of [a, b]) { renderer.setRenderTarget(t); renderer.setClearColor(0x000000, 1); renderer.clear(); }
  renderer.setRenderTarget(prevTarget);

  return {
    texture: () => a.texture,
    center,
    update(renderer, dt) {
      const nx = Math.round(B.x / texel) * texel, nz = Math.round(B.z / texel) * texel;
      const u = mat.uniforms;
      u.uPrev.value = a.texture;
      u.uShift.value.set((nx - center.x) / FOAM_SIZE, (nz - center.y) / FOAM_SIZE);
      center.set(nx, nz);
      u.uCenter.value.copy(center);
      u.uDt.value = Math.min(dt, 0.05);
      u.uBoat.value.set(B.x, B.z);
      u.uFwd.value.set(Math.sin(B.hdg), -Math.cos(B.hdg));
      u.uSpeed.value = B.u;
      u.uSide.value = B.v;
      u.uHeel.value = B.heel;
      u.uSeed.value = (u.uSeed.value + 0.6180339) % 1;
      const prev = renderer.getRenderTarget();
      const cc = new THREE.Color();
      renderer.getClearColor(cc);
      const ca = renderer.getClearAlpha();
      renderer.setRenderTarget(b);
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev);
      renderer.setClearColor(cc, ca);
      [a, b] = [b, a];
    },
  };
}
