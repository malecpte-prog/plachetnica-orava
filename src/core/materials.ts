import * as THREE from 'three';

// Spoločné uniformy osvetlenia a hmly (zdieľané všetkými materiálmi).
export const SUN = new THREE.Vector3(-0.35, 0.72, 0.6).normalize();
export const FOG_COLOR = new THREE.Vector3(0xcf / 255, 0xe0 / 255, 0xec / 255);
export const shared = {
  uL: { value: SUN },
  uFog: { value: FOG_COLOR },
  uFogR: { value: new THREE.Vector2(5000, 24000) },
  /** pri kreslení odrazu sa zahodí všetko pod hladinou */
  uClipY: { value: -1e9 },
};

export interface FlatOpts {
  tint?: number[];
  emis?: boolean;
  noFog?: boolean;
  two?: boolean;
  alpha?: number;
}

// Rovnaký jednoduchý model osvetlenia ako pôvodný shader (difúzne svetlo + lineárna hmla).
const VS = /* glsl */ `
uniform vec3 uL; uniform vec4 uTint; uniform float uMode; uniform float uTwo;
varying vec3 vC; varying vec3 vW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 n = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
  vec3 b = uTint.a > 0.5 ? uTint.rgb : color;
  float d = dot(n, uL);
  d = uTwo > 0.5 ? abs(d) * .85 + .1 : max(d, 0.0);
  float l = uMode > 0.5 ? 1.0 : 0.5 + 0.62 * d;
  vC = b * l; vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */ `
varying vec3 vC; varying vec3 vW;
uniform vec3 uFog; uniform vec2 uFogR; uniform float uNoFog; uniform float uAl; uniform float uClipY;
void main(){
  if (vW.y < uClipY) discard;
  float f = uNoFog > 0.5 ? 0.0 : clamp((distance(vW, cameraPosition) - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0);
  gl_FragColor = vec4(mix(vC, uFog, f), uAl);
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
