import * as THREE from 'three';
import { FOGC_GLSL, shared } from '../core/materials';
import { WX } from '../game/weather';

export interface Sky { mesh: THREE.Mesh; update(cam: number[], t: number): void; }

/*
 * Obloha: farebný prechod (zenit → horizont = farba hmly), žiara okolo slnka, slnečný kotúč
 * a oblaky kreslené šumom na vodorovnej rovine vysoko nad jazerom (pomaly sa posúvajú).
 * Hodnoty sú v lineárnom HDR – na obrazovku idú cez ACES.
 */
const VS = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
  gl_Position = p.xyww; // vždy na zadnej rovine
}`;

const FS = /* glsl */ `
varying vec3 vDir;
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uFog; uniform float uT;
uniform vec3 uZen; uniform vec3 uSkyAmb; uniform float uCover; uniform float uDark;
${FOGC_GLSL}
float h21(vec2 p){ vec3 p3 = fract(vec3(mod(p.xyx, 289.0)) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 r = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = r * p; a *= 0.5; }
  return s;
}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 zen = uZen;
  float mu = max(dot(d, uL), 0.0);
  // pri obzore farba oparu ako hmla na teréne (k slnku teplejšia, od slnka modrejšia)
  vec3 fc = fogColor(uFog, uSun, dot(d, uL));
  vec3 col = mix(fc, zen + uSun * 0.06 * pow(mu, 6.0), pow(h, 0.45));
  col += uSun * 0.25 * pow(mu, 64.0);
  // pri obzore: žiara súmraku v smere slnka (teplý pás nízko nad obzorom, širší než okolie slnka)
  float low = 1.0 - smoothstep(0.03, 0.35, uL.y);
  vec2 dz = normalize(d.xz + 1e-4), lz = normalize(uL.xz + 1e-4);
  float az = max(dot(dz, lz), 0.0);
  col += uSun * low * (0.22 * pow(az, 4.0) + 0.03) * exp(-h * 7.0);
  // kotúč: nízko pri obzore ho svetlo prechádza hrubou vrstvou vzduchu → slabší, oranžový (nie biely)
  col += uSun * mix(40.0, 0.9, low) * smoothstep(0.99985, 0.99995, mu);
  // oblaky
  if (d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.06) * 1.4 + vec2(uT * 0.004, uT * 0.0015);
    float n = fbm(p);
    float c = smoothstep(0.62 - uCover * 0.5, 0.82 - uCover * 0.42, n);
    float shade = clamp((n - fbm(p + uL.xz * 0.12)) * 5.0 + 0.6, 0.25, 1.0);
    vec3 cc = (uSun * (0.38 * shade + 0.12 * pow(mu, 8.0)) + uSkyAmb * 0.82) * 1.05 * (1.0 - 0.6 * uDark * (1.0 - shade * 0.5));
    c *= smoothstep(0.0, 0.18, d.y);
    col = mix(col, cc, c * mix(0.92, 1.0, uCover));
    col = mix(col, fc, (1.0 - smoothstep(0.0, 0.12, d.y)) * 0.6);
  } else {
    col = fc;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildSky(scene: THREE.Scene): Sky {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    uniforms: { uL: shared.uL, uSun: shared.uSun, uFog: shared.uFog, uT: { value: 0 }, uZen: { value: WX.zen }, uSkyAmb: shared.uSkyAmb, uCover: { value: 0 }, uDark: { value: 0 } },
    side: THREE.DoubleSide, // odraz kreslíme zrkadlenou kamerou
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  return {
    mesh: sky,
    update(_cam, t) {
      mat.uniforms.uT.value = t;
      mat.uniforms.uCover.value = WX.cover;
      mat.uniforms.uDark.value = WX.dark;
    },
  };
}
