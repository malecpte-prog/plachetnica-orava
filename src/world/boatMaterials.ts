import * as THREE from 'three';
import { FOG_GLSL, shared } from '../core/materials';
import { SHADOW_GLSL, shadowU } from '../render/shadow';

/*
 * Materiály lode:
 *  - trup a vybavenie: lesk gelcoatu, kov (stožiar, navijaky), drevo; pás pri ponore sa kreslí podľa výšky
 *  - plachty: dakron presvitajúci proti slnku, švy panelov, latky, pásik na vrchu, ukazovatele prúdenia
 * Všetko v lineárnom HDR, s tieňom lode a hmlou.
 */

const VS = /* glsl */ `
attribute vec3 pbr;
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec3 vP; varying vec3 vPbr;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vC = pow(color, vec3(2.2));
  vW = w.xyz; vP = position; vPbr = pbr;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const LIGHT_GLSL = /* glsl */ `
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform float uClipY;
uniform vec3 uZen; uniform float uCover;
${FOG_GLSL}
// odraz prostredia: obloha ako na oblohe (opar pri obzore podľa slnka, zenit, priemerne oblaky), pod obzorom tmavá zem
// a hladina; drsný povrch dostane rozmazanú verziu (len svetlo oblohy a zeme)
vec3 envAt(vec3 r, float rough){
  float hz = 0.03 + rough * 0.35;
  vec3 sky = mix(fogColor(uFog, uFogS, dot(r, uL)), uZen, pow(max(r.y, 0.0), 0.45));
  sky = mix(sky, uSkyAmb * 1.7, 0.25 + 0.45 * uCover);
  vec3 low = mix(uGroundAmb * 1.4, uFog * 0.55, exp(r.y * 6.0));
  vec3 sharp = mix(low, sky, smoothstep(-hz, hz, r.y));
  vec3 blur = mix(uGroundAmb * 1.4, uSkyAmb * 2.0, smoothstep(-0.25, 0.35, r.y));
  return mix(sharp, blur, smoothstep(0.15, 0.7, rough));
}
${SHADOW_GLSL}
// osvetlenie: Lambert + GGX odlesk + odraz oblohy (Fresnel)
vec3 shade(vec3 alb, float rough, float metal, vec3 n, vec3 v, float sh){
  rough = clamp(rough, 0.05, 1.0);
  float ndl = max(dot(n, uL), 0.0), ndv = max(dot(n, v), 0.001);
  vec3 h = normalize(uL + v);
  float nh = max(dot(n, h), 0.0), a = rough * rough, a2 = a * a;
  float D = a2 / (3.14159 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float vis = 1.0 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k));
  vec3 spec = min(D * vis * 0.25, 80.0) * F;
  vec3 diff = alb * (1.0 - metal);
  vec3 amb = mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5);
  vec3 col = (diff + spec) * uSun * ndl * sh + diff * amb;
  vec3 r = reflect(-v, n);
  vec3 env = envAt(r, rough);
  vec3 Fe = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);
  col += env * Fe * (1.0 - rough * 0.75) * (0.6 + 0.4 * sh);
  return col;
}`;

const BOAT_FS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec3 vP; varying vec3 vPbr;
${LIGHT_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  vec3 alb = vC; float rough = vPbr.x, metal = vPbr.y;
  if (vPbr.z > 0.5) {
    // trup: protihnilobný náter pod ponorom, modrý pás nad ním
    if (vP.y < 0.1) { alb = vec3(0.28, 0.05, 0.04); rough = 0.75; }
    else if (vP.y < 0.21) { alb = vec3(0.012, 0.055, 0.19); rough = 0.25; }
    else if (vP.y > 0.62 && vP.y < 0.67) { alb = vec3(0.012, 0.055, 0.19); }
  }
  float sh = shadowAt(vW + n * 0.03, 0.0015);
  vec3 col = shade(alb, rough, metal, n, v, sh);
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

export function boatMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: BOAT_FS,
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: { ...shared, ...shadowU },
  });
}

const SAIL_VS = /* glsl */ `
varying vec3 vW; varying vec3 vN; varying vec2 vUv;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vW = w.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SAIL_FS = /* glsl */ `
varying vec3 vW; varying vec3 vN; varying vec2 vUv;
uniform float uKind;   // 0 hlavná, 1 kosatka, 2 spinaker
uniform vec2 uSize;    // (výška, tetiva) [m] – švy a značky v metroch
${LIGHT_GLSL}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  vec2 m = vUv * uSize.yx; // metre: x pozdĺž tetivy, y po výške
  vec3 base = lin(vec3(0.95, 0.94, 0.9));
  float seamW = 0.018;
  // priečne panely (~0,9 m)
  float pf = fract(m.y / 0.9);
  float seam = 1.0 - smoothstep(0.0, seamW / 0.9, min(pf, 1.0 - pf));
  if (uKind > 1.5) {
    // spinaker: farebné pruhy (radiálne panely zjednodušene vodorovne)
    float k = floor(vUv.y * 6.0);
    base = k < 1.0 ? lin(vec3(0.85, 0.15, 0.17)) : k < 2.0 ? lin(vec3(0.96, 0.95, 0.92)) : k < 3.0 ? lin(vec3(0.11, 0.31, 0.55))
         : k < 4.0 ? lin(vec3(0.96, 0.95, 0.92)) : k < 5.0 ? lin(vec3(0.85, 0.15, 0.17)) : lin(vec3(0.95, 0.77, 0.1));
    float vf = fract(vUv.x * 7.0);
    seam = max(seam, 1.0 - smoothstep(0.0, 0.03, min(vf, 1.0 - vf)));
  }
  if (uKind < 0.5) {
    // hlavná: modrý pás pri vrchu, latky
    if (vUv.y > 0.84 && vUv.y < 0.875) base = lin(vec3(0.11, 0.31, 0.55));
    for (int i = 1; i <= 4; i++) {
      float bv = float(i) * 0.2;
      float b = (1.0 - smoothstep(0.0, 0.035, abs(m.y - bv * uSize.x))) * step(1.0 - (0.35 + 0.15 * (1.0 - bv)) * (1.0 - vUv.y * 0.4), vUv.x);
      base *= 1.0 - 0.18 * b;
    }
  }
  // lemy (zosilnené okraje)
  float edge = max(1.0 - smoothstep(0.0, 0.06, m.x), 1.0 - smoothstep(0.0, 0.06, uSize.y * (1.0 - vUv.x) * (1.0 - vUv.y * 0.9) + 0.0));
  edge = max(edge, 1.0 - smoothstep(0.0, 0.05, m.y));
  base *= 1.0 - 0.1 * edge;
  base *= 1.0 - 0.07 * seam;
  // ukazovatele prúdenia (červené/zelené pásiky pri nábežnej hrane)
  if (uKind < 1.5) {
    for (int i = 1; i <= 3; i++) {
      float tv = float(i) * 0.25;
      vec2 d = vec2(m.x - 0.55 - 0.1 * float(i), m.y - tv * uSize.x);
      if (abs(d.y) < 0.012 && d.x > 0.0 && d.x < 0.22) base = lin(vec3(0.8, 0.08, 0.06));
    }
  }
  float ndl = dot(n, uL);
  float sh = shadowAt(vW + n * 0.06, 0.002);
  // presvitanie: slnko z druhej strany plachty – teplé svetlo, švy tmavšie
  float back = max(-ndl, 0.0);
  vec3 trans = base * uSun * back * 0.55 * (1.0 - 0.45 * seam - 0.3 * edge) * sh;
  vec3 col = shade(base, 0.62, 0.0, n, v, sh) + trans;
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

export function sailMaterial(kind: number, height: number, chord: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SAIL_VS,
    fragmentShader: SAIL_FS,
    side: THREE.DoubleSide,
    uniforms: { ...shared, ...shadowU, uKind: { value: kind }, uSize: { value: new THREE.Vector2(height, chord) } },
  });
}
