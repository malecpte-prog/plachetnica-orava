import * as THREE from 'three';

/*
 * Osvetlenie scény (lineárne farby, HDR). Finálnu úpravu farieb (ACES) a sRGB robí render/pipeline.ts.
 * Slnko z juhozápadu, ~46° nad obzorom (rovnako ako v pôvodnej verzii).
 */
export const SUN = new THREE.Vector3(-0.35, 0.72, 0.6).normalize();
export const LIGHT = {
  sun: new THREE.Vector3(3.1, 2.9, 2.6), // farba a sila slnka
  skyAmb: new THREE.Vector3(0.42, 0.55, 0.78), // svetlo oblohy zhora
  groundAmb: new THREE.Vector3(0.12, 0.13, 0.1), // odrazené od zeme
  fog: new THREE.Vector3(0.52, 0.62, 0.78), // opar na obzore
  fogDensity: 1 / 14000,
};
/** farba zenitu oblohy (mení ju počasie, WX.zen je ten istý vektor) */
export const ZEN = new THREE.Vector3(0.075, 0.22, 0.78);
export const shared = {
  uL: { value: SUN },
  uSun: { value: LIGHT.sun },
  uSkyAmb: { value: LIGHT.skyAmb },
  uGroundAmb: { value: LIGHT.groundAmb },
  uFog: { value: LIGHT.fog },
  uFogD: { value: LIGHT.fogDensity },
  /** opar pri hladine (násobok hustoty hmly tesne nad vodou; ráno viac) */
  uFogH: { value: 1 },
  /** smer a farba slnka pre hmlu (tie isté vektory ako uL/uSun) */
  uFogL: { value: SUN },
  uFogS: { value: LIGHT.sun },
  /** obloha pre odrazy na lodiach: zenit a zamračenie 0..1 */
  uZen: { value: ZEN },
  uCover: { value: 0.15 },
  /** vietor pre stromy: smer po vetre (x, z), rýchlosť [m/s], čas [s] */
  uWindT: { value: new THREE.Vector4(1, 0, 5, 0) },
  /** nárazy vetra (GUST_GLSL v wind.ts): posun po vetre, fáza, smer (x, z) – voda aj stromy */
  uGust: { value: new THREE.Vector4() },
  /** herná hodina 0..24 (svetlá v oknách budov) */
  uHour: { value: 12 },
  /** pri kreslení odrazu sa zahodí všetko pod hladinou */
  uClipY: { value: -1e9 },
  /** tiene budov, hrádze a pomníkov okolo kamery (EnvShadow v render/shadow.ts, ENV_SHADOW_GLSL) */
  uEnvSh: { value: null as THREE.Texture | null },
  uEnvShM: { value: new THREE.Matrix4() },
  uEnvShOn: { value: 0 },
  uEnvShTexel: { value: 1 / 2048 },
};
export const ENV_SHADOW_GLSL = /* glsl */ `
uniform sampler2D uEnvSh; uniform mat4 uEnvShM; uniform float uEnvShOn; uniform float uEnvShTexel;
// w = bod sveta (už posunutý po normále), vracia 1 = slnko, 0 = tieň
float envShadow(vec3 w){
  if (uEnvShOn < 0.5) return 1.0;
  vec4 s = uEnvShM * vec4(w, 1.0);
  vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float sh = 0.0, b = 0.0006;
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++)
      sh += c.z - b > texture2D(uEnvSh, c.xy + vec2(float(i), float(j)) * uEnvShTexel).r ? 0.0 : 1.0;
  vec2 e = min(c.xy, 1.0 - c.xy);
  return mix(1.0, sh / 9.0, smoothstep(0.0, 0.1, min(e.x, e.y)));
}`;

/** farba oparu v smere pohľadu: k slnku teplejšia (rozptyl svetla), od slnka modrejšia – rovnaká pre oblohu aj hmlu */
export const FOGC_GLSL = /* glsl */ `
vec3 fogColor(vec3 fog, vec3 sun, float mu){
  return fog * mix(vec3(0.9, 0.96, 1.07), vec3(1.0), 0.5 + 0.5 * mu) + sun * (0.06 * pow(max(mu, 0.0), 6.0) + 0.025 * max(mu, 0.0));
}`;

/** uniformy hmly (pre materiály, ktoré nepreberajú celé shared) */
export const FOG_U = { uFog: shared.uFog, uFogD: shared.uFogD, uFogH: shared.uFogH, uFogL: shared.uFogL, uFogS: shared.uFogS };

/*
 * Vzdušná perspektíva – rovnaká pre všetko (terén, voda, stromy, lode, ľudia):
 * hmla = základná hustota po celej dĺžke lúča + opar pri hladine, ktorý s výškou ubúda (exp(−y/45 m)),
 * integrovaný presne pozdĺž lúča (kopce v diaľke sú jasnejšie než hladina pod nimi).
 * Farba oparu závisí od uhla k slnku (fogColor). Odraz: kamera je zrkadlená pod hladinu → výšky orezané na hladinu.
 */
export const FOG_GLSL = /* glsl */ `
uniform vec3 uFog; uniform float uFogD; uniform float uFogH; uniform vec3 uFogL; uniform vec3 uFogS;
${FOGC_GLSL}
vec3 applyFog(vec3 col, vec3 wp){
  vec3 r = wp - cameraPosition;
  float d = length(r);
  vec3 dir = r / max(d, 1e-3);
  float y0 = max(cameraPosition.y - 599.0, 0.0), y1 = max(wp.y - 599.0, 0.0), dy = y1 - y0;
  float e0 = exp(-y0 / 45.0);
  float hz = abs(dy) > 0.5 ? d * 45.0 * (e0 - exp(-y1 / 45.0)) / dy : d * e0;
  float f = 1.0 - exp(-uFogD * (d + uFogH * hz));
  return mix(col, fogColor(uFog, uFogS, dot(dir, uFogL)), f);
}`;

/*
 * Spoločné osvetlenie pre všetky materiály (terén, budovy, hrádza, breh, stromy, lode, ľudia).
 * AMB_GLSL: okolité svetlo z oblohy podľa smeru normály – zhora obloha, zboku jasnejšie zo strany slnka
 *   (opar okolo slnka, za jasna), zdola odraz od zeme osvetlenej slnkom. Mení sa s časom aj počasím,
 *   lebo všetko je odvodené od uSkyAmb / uGroundAmb / uSun, ktoré nastavuje weather.ts.
 *   Potrebuje deklarované uL, uSun, uSkyAmb, uGroundAmb (uCover deklaruje sám).
 * ENV_GLSL: odraz oblohy pre lesklé plochy (okná, plech, mokrý breh, lode, voda v koryte); rough 0 = zrkadlo.
 *   Potrebuje navyše uZen a FOG_GLSL (fogColor). Uniformy materiálu musia obsahovať uCover a uZen zo shared.
 */
export const AMB_GLSL = /* glsl */ `
uniform float uCover;
vec3 ambient(vec3 n){
  float up = n.y * 0.5 + 0.5;
  vec3 gnd = uGroundAmb * 0.6 + uSun * max(uL.y, 0.0) * 0.025;     // zem osvetlená slnkom (albedo ~0,15)
  vec3 hemi = mix(gnd, uSkyAmb, up * up * (3.0 - 2.0 * up));
  vec2 hs = uL.xz / max(length(uL.xz), 1e-3);
  float side = dot(n.xz, hs) * (1.0 - abs(n.y));                    // -1..1 len pre zvislé plochy
  return hemi * (1.0 + 0.22 * side * (1.0 - uCover));
}`;
export const ENV_GLSL = /* glsl */ `
vec3 envAt(vec3 r, float rough){
  float hz = 0.03 + rough * 0.35;
  vec3 sky = mix(fogColor(uFog, uFogS, dot(r, uL)), uZen, pow(max(r.y, 0.0), 0.45));
  sky = mix(sky, uSkyAmb * 1.7, 0.25 + 0.45 * uCover);
  vec3 low = mix(uGroundAmb * 1.4, uFog * 0.55, exp(min(r.y, 0.0) * 6.0));
  vec3 sharp = mix(low, sky, smoothstep(-hz, hz, r.y));
  vec3 blur = mix(uGroundAmb * 1.4, uSkyAmb * 2.0, smoothstep(-0.25, 0.35, r.y));
  return mix(sharp, blur, smoothstep(0.15, 0.7, rough));
}`;
/** jeden model povrchu: Lambert + GGX odlesk + odraz oblohy (Fresnel); sh = tieň 0..1, ao = zakrytie okolia */
export const SHADE_GLSL = /* glsl */ `
vec3 shadeAO(vec3 alb, float rough, float metal, vec3 n, vec3 v, float sh, float ao){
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
  vec3 col = (diff + spec) * uSun * ndl * sh + diff * ambient(n) * ao;
  vec3 Fe = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);
  col += envAt(reflect(-v, n), rough) * Fe * (1.0 - rough * 0.75) * (0.6 + 0.4 * sh) * ao;
  return col;
}
vec3 shade(vec3 alb, float rough, float metal, vec3 n, vec3 v, float sh){ return shadeAO(alb, rough, metal, n, v, sh, 1.0); }`;

export interface FlatOpts {
  tint?: number[];
  emis?: boolean;
  noFog?: boolean;
  two?: boolean;
  alpha?: number;
}

const VS = /* glsl */ `
uniform vec4 uTint;
varying vec3 vC; varying vec3 vW; varying vec3 vN;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vec3 b = uTint.a > 0.5 ? uTint.rgb : color;
  vC = pow(b, vec3(2.2));            // farby sú zadané v sRGB → lineárne
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
varying vec3 vC; varying vec3 vW; varying vec3 vN;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb;
uniform float uMode; uniform float uTwo; uniform float uNoFog; uniform float uAl; uniform float uClipY;
${FOG_GLSL}
${AMB_GLSL}
${ENV_SHADOW_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (uTwo > 0.5 && dot(n, v) < 0.0) n = -n;
  float d = max(dot(n, uL), 0.0);
  if (uTwo > 0.5) d = abs(dot(n, uL)) * 0.85 + 0.1;   // plachty presvitajú
  else d *= envShadow(vW + n * 0.06);
  vec3 amb = ambient(n);
  vec3 col = uMode > 0.5 ? vC : vC * (uSun * d + amb);
  if (uNoFog < 0.5) col = applyFog(col, vW);
  gl_FragColor = vec4(col, uAl);
}`;

export function flatMaterial(o: FlatOpts = {}): THREE.ShaderMaterial {
  const t = o.tint;
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: o.alpha != null && o.alpha < 1,
    uniforms: {
      ...shared,
      uTint: { value: t ? new THREE.Vector4(t[0], t[1], t[2], 1) : new THREE.Vector4(0, 0, 0, 0) },
      uMode: { value: o.emis ? 1 : 0 },
      uTwo: { value: o.two ? 1 : 0 },
      uNoFog: { value: o.noFog ? 1 : 0 },
      uAl: { value: o.alpha ?? 1 },
    },
  });
}

/** Mesh, ktorého maticu nastavujeme ručne (rovnako ako modelM v pôvodnej verzii). */
export function manualMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.matrixAutoUpdate = false;
  return m;
}

/** obj.matrix = translácia p · rotácia R (3×3 po riadkoch) · mierka */
export function setMatrix(obj: THREE.Object3D, p: number[], R: number[], sx = 1, sy = 1, sz = 1): void {
  obj.matrix.set(
    R[0] * sx, R[1] * sy, R[2] * sz, p[0],
    R[3] * sx, R[4] * sy, R[5] * sz, p[1],
    R[6] * sx, R[7] * sy, R[8] * sz, p[2],
    0, 0, 0, 1,
  );
  obj.matrixWorldNeedsUpdate = true;
}
