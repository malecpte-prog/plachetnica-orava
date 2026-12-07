import * as THREE from 'three';
import { ENV_GLSL, FOG_GLSL, FOG_U, shared } from '../core/materials';
import { G } from '../game/state';
import { W } from '../game/waves';
import { WATER_LAYER, type Pipeline } from '../render/pipeline';
import { SHADOW_GLSL, shadowU } from '../render/shadow';
import { GX0, GX1, GZ0, GZ1, MS, MX, MZ, WL } from '../world/data';
import { DAM_LAKE_EDGE } from '../world/damShape';
import { maskTexture } from '../world/ground';
import { GUST_GLSL, SHELTER_BOUNDS, gustFrame, shelterTexture } from '../game/wind';
import { FOAM_SIZE, type FoamMap } from '../world/foamMap';
import { makeWaterDetail } from '../world/waterDetail';
import type { OceanFFT } from './fft';

const WR = 1500; // polovičná šírka jemnej siete okolo kamery [m]
const NG = 255; // počet políčok siete

const COMMON = /* glsl */ `
uniform sampler2D uDisp0; uniform sampler2D uDisp1; uniform sampler2D uDisp2;
uniform sampler2D uDeriv0; uniform sampler2D uDeriv1; uniform sampler2D uDeriv2;
uniform vec3 uLs; uniform float uNear; uniform vec3 uCen; uniform float uR; uniform float uN;
`;

const VS = COMMON + /* glsl */ `
varying vec2 vX0; varying vec3 vW; varying float vH; varying float vF0;
void main(){
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 x0 = p.xz;
  float f0 = 0.0;
  vec3 d = vec3(0.0);
  if (uNear > 0.5) {
    float r = max(abs(x0.x - uCen.x), abs(x0.y - uCen.z));
    float dist = length(x0 - cameraPosition.xz);
    f0 = 1.0 - smoothstep(uR * 0.55, uR * 0.92, r);
    float f1 = f0 * (1.0 - smoothstep(350.0, 700.0, dist));
    float f2 = f0 * (1.0 - smoothstep(70.0, 160.0, dist));
    // rozostup vrcholov rastie so vzdialenosťou → hrubšia mip úroveň, aby vlny „neblikali“
    float sp = 0.9 + dist * 0.022;
    vec3 lod = max(vec3(0.0), log2(sp * uN / uLs));
    d = textureLod(uDisp0, x0 / uLs.x, lod.x).xyz * f0
      + textureLod(uDisp1, x0 / uLs.y, lod.y).xyz * f1
      + textureLod(uDisp2, x0 / uLs.z, lod.z).xyz * f2;
  }
  vec3 w = vec3(x0.x + d.x, ${WL.toFixed(1)} + d.y, x0.y + d.z);
  vX0 = x0; vW = w; vH = d.y; vF0 = f0;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const FS = COMMON + /* glsl */ `
#include <packing>
varying vec2 vX0; varying vec3 vW; varying float vH; varying float vF0;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uZen; uniform float uCover;
uniform sampler2D uMask; uniform vec4 uMB; uniform vec2 uDamE[8];
uniform sampler2D uRefl; uniform float uReflOn; uniform vec2 uRes;
uniform sampler2D uSceneColor; uniform sampler2D uSceneDepth; uniform float uCamNear; uniform float uCamFar;
uniform sampler2D uDetail; uniform sampler2D uFoam; uniform vec2 uFoamC;
uniform float uDbg; uniform float uT; uniform vec2 uWd; uniform float uWind;
${GUST_GLSL}
${FOG_GLSL}
${ENV_GLSL}
${SHADOW_GLSL}

const vec3 DEEP = vec3(0.0035, 0.022, 0.028);     // farba hlbokej vody (lineárne)
const vec3 SCATTER = vec3(0.025, 0.17, 0.15);     // rozptyl vo vode – zelenomodrý nádych jazera
const vec3 ABSORB = vec3(0.45, 0.11, 0.085);      // pohlcovanie svetla na meter (červená najviac)

float viewZ(float depth){ return perspectiveDepthToViewZ(depth, uCamNear, uCamFar); }

void main(){
  vec2 muv = (vW.xz - uMB.xy) / uMB.zw;
  vec4 m = texture2D(uMask, muv);
  if (m.r < 0.12 || muv.x < 0.0 || muv.y < 0.0 || muv.x > 1.0 || muv.y > 1.0) discard;
  if (uNear < 0.5 && max(abs(vW.x - uCen.x), abs(vW.z - uCen.z)) < uR * 0.97) discard;
  // hrádza: maska vody (10 m) presahuje cez korunu – za návodným lícom voda nie je
  if (vW.x > uDamE[0].x && vW.x < uDamE[7].x && vW.z > 3760.0 && vW.z < 3850.0) {
    for (int i = 0; i < 7; i++) {
      vec2 a = uDamE[i], b = uDamE[i + 1];
      if (vW.x >= a.x && vW.x <= b.x && vW.z > mix(a.y, b.y, (vW.x - a.x) / (b.x - a.x))) discard;
    }
  }

  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  vec3 v = toCam / dist;
  vec2 x0 = vX0;

  // --- normála zo sklonov troch vrstiev ---
  // miestny vietor: nárazy zdrsnia hladinu (tmavšie škvrny), v závetrí je hladká
  float gu = gustAt(x0), shl = shelterAt(vW.xz);
  float wl = shl * (1.0 + 0.3 * gu);
  float kr = clamp(wl * wl, 0.12, 1.7);
  // brázda (foamMap.ts): R pena, G stopa za loďou, B výška vĺn brázdy (0,5 = pokoj)
  vec2 fuv = (vW.xz - uFoamC) / ${FOAM_SIZE.toFixed(1)} + 0.5;
  vec4 fmv = vec4(0.0, 0.0, 0.5, 0.0);
  vec2 wg = vec2(0.0);
  if (fuv.x > 0.004 && fuv.y > 0.004 && fuv.x < 0.996 && fuv.y < 0.996) {
    fmv = texture2D(uFoam, fuv);
    const float FT = 1.5 / 512.0;
    wg = vec2(texture2D(uFoam, fuv + vec2(FT, 0.0)).b - texture2D(uFoam, fuv - vec2(FT, 0.0)).b,
              texture2D(uFoam, fuv + vec2(0.0, FT)).b - texture2D(uFoam, fuv - vec2(0.0, FT)).b) / (2.0 * FT * ${FOAM_SIZE.toFixed(1)});
    wg *= smoothstep(0.996, 0.9, max(abs(fuv.x - 0.5), abs(fuv.y - 0.5)) * 2.0);
  }
  float scar = fmv.g;
  kr *= 1.0 - 0.55 * scar;  // v stope za loďou je hladina uhladená (drobné vlnky potlačené)
  vec4 d0 = texture2D(uDeriv0, x0 / uLs.x);
  vec4 d1 = texture2D(uDeriv1, x0 / uLs.y) * mix(1.0, kr, 0.6);
  vec4 d2 = texture2D(uDeriv2, x0 / uLs.z) * kr;
  vec4 d = d0 + d1 + d2;
  vec2 slope = vec2(d.x / (1.0 + d.z), d.y / (1.0 + d.w)) + wg;
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(1500.0, 9000.0, dist) * 0.7));
  float ndv = dot(n, v);
  if (ndv < 0.02) { n = normalize(n + v * (0.02 - ndv)); ndv = 0.02; }

  // --- odraz ---
  vec2 suv = gl_FragCoord.xy / uRes;
  // sklon hladiny v súradniciach obrazovky (doprava / k divákovi) – posun odrazu a lomu musí byť vzhľadom na kameru, nie na svet
  vec3 nv = (viewMatrix * vec4(n.x, 0.0, n.z, 0.0)).xyz;
  vec2 ns = vec2(nv.x, -nv.z);
  vec3 r = reflect(-v, n);
  vec3 refl;
  if (uReflOn > 0.5) {
    vec2 ruv = clamp(suv + ns * (0.08 / (1.0 + dist * 0.02)), vec2(0.001), vec2(0.999));
    refl = texture2D(uRefl, ruv).rgb;
  } else {
    refl = envAt(r, 0.04);   // bez odrazovej textúry (slabé zariadenia): spoločná obloha
  }
  if (uDbg == 5.0) { gl_FragColor = vec4(texture2D(uRefl, suv).rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return; }
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  F *= 1.0 - 0.35 * smoothstep(300.0, 4000.0, dist); // drsnejšia hladina v diaľke
  F *= clamp(1.25 - 0.32 * wl, 0.75, 1.3); // náraz menej odráža oblohu (tmavší), závetrie viac

  // --- lom svetla a hĺbka (pri brehu a pod loďou vidno dno) ---
  float waterVZ = viewZ(gl_FragCoord.z);
  vec2 ruv2 = suv - ns * 0.02 / (1.0 + dist * 0.01);
  float sd = texture2D(uSceneDepth, ruv2).r;
  if (viewZ(sd) > waterVZ) { ruv2 = suv; sd = texture2D(uSceneDepth, suv).r; } // predmet pred hladinou → bez posunu
  float thick = sd >= 0.9999 ? 1e4 : max(0.0, waterVZ - viewZ(sd));
  vec3 behind = texture2D(uSceneColor, ruv2).rgb;
  vec3 trans = exp(-ABSORB * thick);
  float vis = exp(-thick * 0.6); // Orava je kalnejšia – dno vidno do ~2 m
  vec3 under = behind * trans * vis + DEEP * (1.0 - vis);

  // --- presvitanie hrebeňov (svetlo prechádza vlnou) ---
  float peak = max(vH + 0.05, 0.0);
  float back = pow(max(dot(uL, -v) * 0.5 + 0.5, 0.0), 3.0);
  float sss = (1.6 * peak * back * pow(0.5 - 0.5 * dot(uL, n), 2.0) + 0.35 * pow(ndv, 2.0) * 0.25) ;
  float shd = shadowAt(vW, 0.003);
  vec3 scat = SCATTER * (uSun * (0.12 + sss) * (0.35 + 0.65 * shd) + uSkyAmb * 0.35) * (1.0 - vis * 0.85);

  vec3 col = mix(under + scat, refl, F);

  // --- odlesk slnka (GGX) ---
  vec3 h = normalize(uL + v);
  float rough = mix(0.15, 0.36, smoothstep(20.0, 1000.0, dist));
  float a2 = rough * rough * rough * rough;
  float nh = max(dot(n, h), 0.0);
  float Dg = a2 / (3.14159 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  float Fs = 0.02 + 0.98 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  float spec = Dg * Fs * max(dot(n, uL), 0.0) / (4.0 * ndv + 0.05);
  if (uDbg != 2.0) col += uSun * min(spec, 25.0) * shd;
  // iskry: drobné plôšky vlniek (bunky ~30 cm, menia sa 8× za sekundu) s veľmi ostrým odleskom – so žiarou sa trblietajú
  vec2 cel = floor(vW.xz * 3.0);
  float hs = fract(sin(dot(cel, vec2(12.9898, 78.233)) + floor(uT * 8.0 + fract(cel.x * 0.37) * 8.0) * 0.371) * 43758.5453);
  vec3 nj = normalize(n + vec3(hs - 0.5, 0.0, fract(hs * 7.13) - 0.5) * 0.12);
  float spk = pow(max(dot(nj, h), 0.0), 900.0) * step(0.55, hs) * smoothstep(350.0, 25.0, dist);
  if (uDbg != 2.0) col += uSun * spk * 6.0 * shd;

  // --- pena ---
  vec2 flow = uWd * uT * 0.25;
  float fp = texture2D(uDetail, (x0 + flow) / 7.0).b * 0.55 + texture2D(uDetail, (x0 - flow * 0.6) / 2.4).b * 0.45;
  float fj = texture2D(uDisp0, x0 / uLs.x).a + texture2D(uDisp1, x0 / uLs.y).a * 0.8 + texture2D(uDisp2, x0 / uLs.z).a * 0.4;
  // pena na lámajúcich sa hrebeňoch: vzor peny, ktorého pokrytie rastie s „lámaním“ vlny
  float cov = clamp(fj * 2.3, 0.0, 1.0) * smoothstep(3.0, 7.0, uWind);
  float whitecap = smoothstep(1.0 - cov * 0.75, 1.3 - cov * 0.75, fp) * (0.55 + 0.4 * cov) * step(0.03, cov) / (1.0 + dist / 600.0);
  float fm = fmv.r;
  // pena brázdy: hustá pri lodi, ďalej sa trhá na pásy a ostrovčeky (vzor peny posúvaný prúdom)
  float wake = smoothstep(1.0 - fm * 0.72, 1.2 - fm * 0.72, fp) * (0.45 + 0.45 * fm);
  float nearShore = 1.0 - smoothstep(0.05, 0.12, m.g);
  float shoreBand = (1.0 - smoothstep(0.0, 0.9, thick)) * nearShore;
  float lap = 0.6 + 0.4 * sin(uT * 1.3 - thick * 6.0 + fp * 3.0);
  float shore = clamp((shoreBand * lap * 1.2 - (1.0 - fp)) * 2.5, 0.0, 1.0) * (thick < 9000.0 ? 1.0 : 0.0);
  // pena pri brehu v škvrnách (nie súvislá biela čiara)
  shore *= smoothstep(0.3, 0.7, texture2D(uDetail, x0 / 17.0 + vec2(0.31, 0.17) + flow * 0.3).b);
  float foam = clamp(max(max(whitecap, wake), shore), 0.0, 1.0);
  vec3 foamCol = vec3(0.82) * (uSun * (max(dot(n, uL), 0.0) * 0.8 + 0.15) * (0.3 + 0.7 * shd) + uSkyAmb * 0.9);
  if (uDbg == 1.0) foam = 0.0;
  if (uDbg == 3.0) { gl_FragColor = vec4(vec3(whitecap, wake, shore), 1.0); return; }
  if (uDbg == 6.0) { gl_FragColor = vec4(fmv.r, fmv.g, clamp(0.5 + (fmv.b - 0.5) * 4.0, 0.0, 1.0), 1.0); return; }
  if (uDbg == 4.0) { gl_FragColor = vec4(vec3(min(thick, 10.0) / 10.0), 1.0); return; }
  // prevzdušnená voda v stope: bublinky rozptyľujú svetlo → svetlejšia tyrkysová
  col += SCATTER * (uSun * (0.3 + 0.7 * shd) * 0.55 + uSkyAmb * 0.6) * smoothstep(0.05, 0.8, scar) * 0.9 * (1.0 - vis * 0.5);
  col = mix(col, foamCol, foam);
  // mäkký prechod na brehu: tenká vrstva vody je priesvitná (vidno mokré dno), oblohu však odráža ďalej;
  // hranica vody tak nekopíruje trojuholníky terénu
  float edge = max(smoothstep(0.0, 0.45, thick), 1.0 - nearShore);
  col = mix(mix(behind * 0.9, refl, F * 0.7), col, edge);

  // nárazy vetra: tmavšie zvlnené škvrny; útlm a závetrie: hladšia, lesklejšia hladina
  float gD = smoothstep(0.1, 0.85, gu) * shl, gL = max(smoothstep(0.15, 0.9, -gu), smoothstep(0.85, 0.55, shl));
  col *= 1.0 - 0.32 * gD;
  col = mix(col, refl, 0.22 * gL * (1.0 - foam));

  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Ocean {
  update(cam: number[], camera: THREE.PerspectiveCamera, t: number): void;
  uniforms: Record<string, THREE.IUniform>;
}

export function buildOcean(scene: THREE.Scene, fft: OceanFFT, foam: FoamMap, pipe: Pipeline): Ocean {
  const mask = maskTexture();

  const u = {
    ...shadowU,
    uL: shared.uL, uSun: shared.uSun, uSkyAmb: shared.uSkyAmb, uGroundAmb: shared.uGroundAmb, uZen: shared.uZen, uCover: shared.uCover, ...FOG_U,
    uDisp0: { value: fft.disp(0) }, uDisp1: { value: fft.disp(1) }, uDisp2: { value: fft.disp(2) },
    uDeriv0: { value: fft.deriv(0) }, uDeriv1: { value: fft.deriv(1) }, uDeriv2: { value: fft.deriv(2) },
    uLs: { value: new THREE.Vector3(...fft.cascades.map((c) => c.L)) },
    uN: { value: fft.N },
    uCen: { value: new THREE.Vector3() },
    uR: { value: WR },
    uMask: { value: mask },
    uDamE: { value: DAM_LAKE_EDGE.map((p) => new THREE.Vector2(p[0], p[1])) },
    uMB: { value: new THREE.Vector4(GX0 - MS * 0.5, GZ0 - MS * 0.5, MX * MS, MZ * MS) },
    uRefl: { value: pipe.reflRT.texture },
    uReflOn: { value: 1 },
    uRes: { value: pipe.bufSize },
    uSceneColor: { value: pipe.sceneRT.texture },
    uSceneDepth: { value: pipe.sceneRT.depthTexture },
    uCamNear: { value: 0.4 }, uCamFar: { value: 32000 },
    uDetail: { value: makeWaterDetail() },
    uFoam: { value: foam.texture() },
    uFoamC: { value: foam.center },
    uT: { value: 0 },
    uDbg: { value: 0 },
    uWd: { value: new THREE.Vector2(1, 0) },
    uWind: { value: 6 },
    uGust: shared.uGust,
    uShelter: { value: shelterTexture() },
    uSB: { value: new THREE.Vector4(...SHELTER_BOUNDS) },
  };
  const mk = (near: number) =>
    new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { ...u, uNear: { value: near } }, side: THREE.DoubleSide });

  // jemná sieť okolo kamery: hustá v strede (~0,9 m), riedka na okraji
  const v: number[] = [], ix: number[] = [];
  const s = (t: number) => WR * (0.08 * t + 0.92 * t * t * t);
  for (let j = 0; j <= NG; j++) for (let i = 0; i <= NG; i++) v.push(s((i / NG) * 2 - 1), 0, s((j / NG) * 2 - 1));
  for (let j = 0; j < NG; j++)
    for (let i = 0; i < NG; i++) {
      const a = j * (NG + 1) + i, b = a + 1, c = a + NG + 1, d = c + 1;
      ix.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(ix);
  const near = new THREE.Mesh(g, mk(1));
  near.frustumCulled = false;
  near.matrixAutoUpdate = false;
  near.layers.set(WATER_LAYER);

  const farG = new THREE.BufferGeometry();
  farG.setAttribute('position', new THREE.Float32BufferAttribute([GX0, 0, GZ0, GX0, 0, GZ1, GX1, 0, GZ0, GX1, 0, GZ0, GX0, 0, GZ1, GX1, 0, GZ1], 3));
  const far = new THREE.Mesh(farG, mk(0));
  far.frustumCulled = false;
  far.layers.set(WATER_LAYER);
  far.renderOrder = 1;
  scene.add(near, far);

  const step = (WR * 0.08 * 2) / NG;
  return {
    uniforms: u,
    update(cam, camera, t) {
      for (let i = 0; i < 3; i++) {
        (u as Record<string, THREE.IUniform>)['uDisp' + i].value = fft.disp(i);
        (u as Record<string, THREE.IUniform>)['uDeriv' + i].value = fft.deriv(i);
      }
      const cx = Math.round(cam[0] / step) * step, cz = Math.round(cam[2] / step) * step;
      u.uCen.value.set(cx, WL, cz);
      near.matrix.makeTranslation(cx, 0, cz);
      near.matrixWorldNeedsUpdate = true;
      u.uReflOn.value = pipe.reflect ? 1 : 0;
      u.uCamNear.value = camera.near;
      u.uCamFar.value = camera.far;
      u.uFoam.value = foam.texture();
      u.uT.value = t;
      u.uWd.value.set(W.dir[0], W.dir[1]);
      u.uWind.value = G.TW.spd;
      u.uGust.value.set(G.gustX, G.gustY, gustFrame.dx, gustFrame.dz);
    },
  };
}
