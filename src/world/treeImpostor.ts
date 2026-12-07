import * as THREE from 'three';
import { AMB_GLSL, FOG_GLSL, FOG_U, shared } from '../core/materials';
import { GX0, GZ0, MS, MX, MZ } from './data';
import { FOREST } from './treeForest';
import colUrl from '../assets/models/trees/trees_col.webp?url';
import nrmUrl from '../assets/models/trees/trees_nrm.webp?url';
import INFO from '../assets/models/trees/trees.json';

/*
 * Impostory stromov: skutočné 3D modely (Poly Haven, CC0) odfotené v Blenderi z 8 strán
 * (tools/models/trees_bake.py). V hre je strom jedna plôška otočená ku kamere; podľa uhla pohľadu
 * sa vyberú dve najbližšie snímky a prelnú. Atlas: stĺpce = snímky, riadky = varianty stromov.
 * Normály sú v súradniciach stromu → svetlo slnka sedí aj pri otočení stromu.
 */
export interface TreeVariant { name: string; H: number; R: number; scale: number }
export const VARIANTS = INFO as TreeVariant[];
export const NF = 8;
const NV = VARIANTS.length;
export const variantIdx = (name: string) => VARIANTS.findIndex((v) => v.name === name);

const VS = /* glsl */ `
attribute float aV; attribute float aR;
uniform vec4 uD; uniform float uScale[${NV}]; uniform vec4 uWindT; uniform vec4 uGust;
uniform sampler2D uForest; uniform vec4 uMB;
varying vec2 vUv0; varying vec2 vUv1; varying float vF; varying vec3 vW; varying vec3 vTint; varying mat3 vRot;
varying vec2 vAo; // výška v korune 0..1, hustota lesa okolo
float gustAt(vec2 p){
  float s = p.x * uGust.z + p.y * uGust.w - uGust.x, c = -p.x * uGust.w + p.y * uGust.z, gy = uGust.y;
  float g1 = sin(s * 0.009 + 1.6 * sin(c * 0.006 + gy * 0.4)) * sin(c * 0.013 + 1.2 * sin(s * 0.005 - gy * 0.3));
  float g2 = sin(s * 0.017 + c * 0.011 + gy) * sin(c * 0.019 - s * 0.007 + 2.1);
  return clamp((0.65 * g1 + 0.35 * g2) * 1.5, -1.0, 1.0);
}
void main(){
  mat4 M = modelMatrix * instanceMatrix;
  vec3 o = M[3].xyz;
  float k = length(M[1].xyz), kw = length(M[0].xyz);   // výška stromu, šírka (mierka do strán)
  vec3 toC = cameraPosition - o;
  float d = length(toC.xz);
  // hustota lesa podľa vzdialenosti (uD: všetky stromy do x, 40 % pri y, 12 % pri z, nič za z);
  // strom s poradím aR sa pri prechode hranice plynulo zväčšuje / zmenšuje, vzdialené sú širšie, aby les neriedol
  float dens = d < uD.x ? 1.0 : d < uD.y ? mix(1.0, 0.4, (d - uD.x) / (uD.y - uD.x)) : mix(0.4, 0.12, clamp((d - uD.y) / (uD.z - uD.y), 0.0, 1.0));
  dens *= 1.0 - smoothstep(uD.z * 0.85, uD.z, d);
  float grow = clamp((dens * 1.06 - aR) / 0.06, 0.0, 1.0);
  if (grow <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float widen = pow(max(dens, 0.1), -0.3) * grow;
  vec2 dw = toC.xz / max(d, 1e-3);
  // smer ku kamere v súradniciach stromu → uhol → snímka
  vec3 ax = M[0].xyz / kw, az = M[2].xyz / kw;
  vec2 dl = vec2(dot(vec3(dw.x, 0.0, dw.y), ax), dot(vec3(dw.x, 0.0, dw.y), az));
  float a = atan(dl.x, dl.y) / 6.2831853 * ${NF}.0;
  a = mod(a + ${NF}.0, ${NF}.0);
  float f0 = floor(a); vF = a - f0; float f1 = mod(f0 + 1.0, ${NF}.0);
  float sc = uScale[int(aV + 0.5)];        // výška snímky / výška modelu (šírka snímky = polovica)
  float H = k * sc * grow;
  vec3 right = vec3(dw.y, 0.0, -dw.x);
  vec3 w = o + right * (position.x * kw * sc * 0.5 * widen) + vec3(0.0, position.y * H, 0.0);
  // vietor: koruna sa nakláňa po vetre (viac pri silnom vetre), kýve sa vlastným tempom; nárazy sú tie isté
  // škvrny ako na vode (gustAt) – v náraze sa les ohne a rozkýve, v útlme stíchne
  float ws = uWindT.z, ph = o.x * 0.051 + o.z * 0.073;
  float gu = gustAt(o.xz);
  float wave = (0.7 + 0.5 * gu) * (0.85 + 0.15 * sin(uWindT.w * 0.45 - dot(o.xz, uWindT.xy) * 0.018));
  float lean = H * (0.0025 * ws + 0.0004 * ws * ws) * max(wave, 0.15) * (0.75 + (0.25 + 0.2 * max(gu, 0.0)) * sin(uWindT.w * (1.1 + fract(ph) * 0.6 + 0.4 * max(gu, 0.0)) + ph * 9.0));
  w.xz += uWindT.xy * lean * position.y * position.y;
  float row = 1.0 - (aV + 1.0) / ${NV}.0;
  vec2 uv = vec2(position.x + 0.5, position.y);
  vUv0 = vec2((f0 + uv.x) / ${NF}.0, row + uv.y / ${NV}.0);
  vUv1 = vec2((f1 + uv.x) / ${NF}.0, row + uv.y / ${NV}.0);
  vRot = mat3(ax, M[1].xyz / k, az);
  vTint = instanceColor;
  vAo = vec2(position.y, texture2D(uForest, (o.xz - uMB.xy) / uMB.zw).r);
  vW = w;
  vec4 cp = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * cp;
}`;
const FS = /* glsl */ `
uniform sampler2D uCol; uniform sampler2D uNrm;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform float uClipY;
varying vec2 vUv0; varying vec2 vUv1; varying float vF; varying vec3 vW; varying vec3 vTint; varying mat3 vRot;
varying vec2 vAo;
${FOG_GLSL}
${AMB_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec4 c0 = texture2D(uCol, vUv0), c1 = texture2D(uCol, vUv1);
  vec4 c = mix(c0, c1, vF);
  // mipmapy priemerujú priehľadnosť → v diaľke nižší prah, aby koruny neriedli
  float lod = log2(max(length(dFdx(vUv0 * vec2(${NF * 256}.0, ${NV * 512}.0))), length(dFdy(vUv0 * vec2(${NF * 256}.0, ${NV * 512}.0)))));
  float th = mix(0.5, 0.18, clamp(lod / 3.0, 0.0, 1.0));
  if (c.a < th) discard;
  vec3 nl = mix(texture2D(uNrm, vUv0).xyz, texture2D(uNrm, vUv1).xyz, vF) * 2.0 - 1.0;
  vec3 n = normalize(vRot * nl);
  vec3 alb = pow(c.rgb, vec3(2.2)) * vTint;
  float ndl = dot(n, uL);
  float dif = max(ndl, 0.0) * 0.8 + 0.2;
  // ihličie prepúšťa svetlo: protisvetlo jemne presvieti okraje
  vec3 vd = normalize(cameraPosition - vW);
  float tr = pow(max(dot(-vd, uL), 0.0), 4.0) * 0.35;
  vec3 amb = ambient(n);
  // zatienenie: spodok koruny a vnútro (normála od slnka aj od oblohy) tmavšie; v hustom lese susedné stromy
  // zakrývajú oblohu aj slnko pri spodku korún, osamelý strom je presvetlený
  float y = vAo.x, fd = clamp(vAo.y, 0.0, 1.0);
  float ao = mix(0.68, 1.0, smoothstep(0.05, 0.7, y)) * mix(0.85, 1.0, n.y * 0.5 + 0.5);
  ao *= mix(1.0, mix(0.62, 1.0, smoothstep(0.2, 0.85, y)), fd);
  float sunOcc = mix(1.0, smoothstep(0.1, 0.7, y), fd * 0.55);
  vec3 col = alb * (uSun * (dif + tr) * 0.85 * sunOcc + amb * 1.1 * ao);
  gl_FragColor = vec4(applyFog(col, vW), 1.0);
}`;

let tex: [THREE.Texture, THREE.Texture] | null = null;
export async function loadImpostors(): Promise<void> {
  const L = new THREE.TextureLoader();
  const [c, n] = await Promise.all([L.loadAsync(colUrl), L.loadAsync(nrmUrl)]);
  for (const t of [c, n]) { t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace; }
  tex = [c, n];
}

export function impostorMaterial(dist: { value: THREE.Vector4 }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS,
    uniforms: {
      uCol: { value: tex![0] }, uNrm: { value: tex![1] },
      uScale: { value: VARIANTS.map((v) => v.scale / v.H) },
      uL: shared.uL, uSun: shared.uSun, uSkyAmb: shared.uSkyAmb, uGroundAmb: shared.uGroundAmb, uCover: shared.uCover, ...FOG_U, uClipY: shared.uClipY,
      uD: dist, uWindT: shared.uWindT, uGust: shared.uGust,
      uForest: FOREST.tex, uMB: { value: new THREE.Vector4(GX0 - MS * 0.5, GZ0 - MS * 0.5, MX * MS, MZ * MS) },
    },
    side: THREE.DoubleSide,
  });
}

/** plôška x ∈ [−0.5, 0.5], y ∈ [0, 1] (otáča ju shader) */
export function impostorGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/**
 * Materiál mapy korún (pohľad zhora, Trees.canopy): každý strom = kruh s polomerom koruny,
 * R = pokrytie (mäkký okraj), G = výška stromu / 40 m; miešanie MAX (prekryv korún, najvyšší strom).
 */
export function canopyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute float aV;
      uniform float uScale[${NV}];
      varying vec2 vL; varying float vH;
      void main(){
        mat4 M = modelMatrix * instanceMatrix;
        vec3 o = M[3].xyz;
        float k = length(M[1].xyz), kw = length(M[0].xyz);
        float sc = uScale[int(aV + 0.5)];
        float rc = kw * sc * 0.25 * 0.85;
        vL = vec2(position.x * 2.0, position.y * 2.0 - 1.0);
        vH = k;
        gl_Position = projectionMatrix * viewMatrix * vec4(o.x + vL.x * rc, o.y, o.z + vL.y * rc, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vL; varying float vH;
      void main(){
        float r = length(vL);
        if (r > 1.0) discard;
        gl_FragColor = vec4(smoothstep(1.0, 0.5, r), min(vH / 40.0, 1.0), 0.0, 1.0);
      }`,
    uniforms: { uScale: { value: VARIANTS.map((v) => v.scale / v.H) } },
    side: THREE.DoubleSide,
    depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
}
