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
};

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
void main(){
  if (vW.y < uClipY) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (uTwo > 0.5 && dot(n, v) < 0.0) n = -n;
  float d = max(dot(n, uL), 0.0);
  if (uTwo > 0.5) d = abs(dot(n, uL)) * 0.85 + 0.1;   // plachty presvitajú
  vec3 amb = mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5);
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
