import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { shared } from '../core/materials';
import { SHADOW_LAYER, shadowU } from '../render/shadow';
import { LIGHT_GLSL } from './boatMaterials';

/*
 * Lode z modelov (Sketchfab, CC-BY – autori v MODELY_ZDROJE.md), prevedené nástrojom
 * tools/models/boats.py: trup a pohyblivé časti (ráhno, kormidlo, plachty Santa Maríe) sú
 * samostatné uzly s počiatkom v bode otáčania. Plachty plachetníc kreslí hra (tvar podľa vetra),
 * preto sú z modelov vyrezané. K .glb patrí .json s bodmi oplachtenia v herných súradniciach
 * (x pravobok, y hore, −z prova, y = 0 vodoryska).
 */
const URLS = import.meta.glob('../assets/models/boats/*.glb', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const INFOS = import.meta.glob('../assets/models/boats/*.json', { eager: true, import: 'default' }) as Record<string, Record<string, number[] | number>>;
const id = (k: string) => k.replace(/^.*\/|\.(glb|json)$/g, '');

export interface BoatModel {
  parts: Map<string, THREE.Object3D>;
  /** body (goose, main_head, jib_tack, …, pivot_<časť>) a dĺžky (boom_len) */
  p: (n: string) => number[];
  v: (n: string) => number;
  has: (n: string) => boolean;
}
const MODELS = new Map<string, BoatModel>();

const VS = /* glsl */ `
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vW = w.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FS = /* glsl */ `
uniform sampler2D map; uniform vec3 uColor; uniform float uAlphaT; uniform float uRough; uniform float uMetal; uniform float uHasMap; uniform float uGlass;
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
${LIGHT_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec4 t = uHasMap > 0.5 ? texture2D(map, vUv) : vec4(1.0);
  if (t.a < uAlphaT) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  float sh = shadowAt(vW + n * 0.03, 0.0015);
  vec3 col = shade(t.rgb * uColor, uRough, uMetal, n, v, sh);
  col = applyFog(col, vW);
  // sklo: priehľadné podľa textúry, pri šikmom pohľade viac odráža
  float a = uGlass > 0.0 ? clamp(t.a * uGlass + pow(1.0 - abs(dot(n, v)), 4.0) * 0.5, 0.0, 1.0) : 1.0;
  gl_FragColor = vec4(col, a);
}`;

function toOurMaterial(m: THREE.MeshStandardMaterial): THREE.ShaderMaterial {
  // priehľadné (BLEND) = sklo s miešaním, alphaTest = výrez
  const glass = m.transparent, cut = m.alphaTest > 0;
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    side: THREE.DoubleSide,
    transparent: glass,
    depthWrite: !glass,
    uniforms: {
      ...shared, ...shadowU,
      map: { value: m.map }, uHasMap: { value: m.map ? 1 : 0 }, uColor: { value: m.color.clone() },
      uAlphaT: { value: cut ? 0.5 : -1 }, uRough: { value: glass ? 0.08 : m.roughness ?? 0.7 }, uMetal: { value: Math.min(m.metalness ?? 0, 0.6) },
      uGlass: { value: glass ? m.opacity : 0 },
    },
  });
}

/** načíta modely lodí (volá main.ts pri štarte); bez nich ostanú pôvodné lode z kódu */
export async function loadBoatModels(): Promise<void> {
  const ld = new GLTFLoader();
  await Promise.all(Object.entries(URLS).map(async ([k, u]) => {
    try {
      const g = await ld.loadAsync(u);
      const info = Object.entries(INFOS).find(([j]) => id(j) === id(k))?.[1] ?? {};
      const mats = new Map<THREE.Material, THREE.ShaderMaterial>();
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const om = m.material as THREE.MeshStandardMaterial;
        if (!mats.has(om)) mats.set(om, toOurMaterial(om));
        m.material = mats.get(om)!;
      });
      const parts = new Map<string, THREE.Object3D>();
      for (const c of g.scene.children) parts.set(c.name.replace(/\.\d+$/, ''), c);
      MODELS.set(id(k), {
        parts,
        p: (n) => info[n] as number[],
        v: (n) => info[n] as number,
        has: (n) => n in info,
      });
    } catch (e) {
      console.warn('model lode sa nenačítal', k, e);
    }
  }));
}

export const boatModel = (type: string) => MODELS.get(type);

/** inštancia časti modelu (spoločná geometria aj materiál); polohu nastavuje setMatrix */
export function modelPart(m: BoatModel, name: string): THREE.Object3D | null {
  const src = m.parts.get(name);
  if (!src) return null;
  const root = new THREE.Object3D();
  root.matrixAutoUpdate = false;
  const c = src.clone(true);
  c.position.set(0, 0, 0);
  c.quaternion.identity();
  c.scale.set(1, 1, 1);
  root.add(c);
  c.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.layers.enable(SHADOW_LAYER);
  });
  return root;
}
