import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { shared } from '../core/materials';
import { SHADOW_LAYER, shadowU } from '../render/shadow';
import { LIGHT_GLSL } from './boatMaterials';

/*
 * Hráč: telo Quaternius Universal Base Characters + oblečenie MakeHuman + animácie UAL1/UAL2 (všetko CC0, kostra ako UE Mannequin; tools/models/qc_build.py),
 * jeden súbor animácií anim_ue.glb (mená klipov = Clip). Ostatní ľudia: postavy z knižnice Microsoft Rocketbox (licencia MIT, zdroj v MODELY_ZDROJE.md),
 * prevedené na .glb (tools/models/rocketbox.py). Kostra je spoločná pre všetky postavy, takže
 * pózy a animácie (anims.glb) sedia na každú. Pózu v lodi dolaďuje kód: náklon trupu a ruky/nohy
 * cez jednoduchú IK (dve kosti), aby ruka naozaj držala páku kormidla alebo šotu.
 * Súradnice postavy: pozerá do +z, hore +y, bod 0 = panva (stred bokov).
 */
const URLS = import.meta.glob('../assets/models/people/*.glb', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const url = (n: string) => Object.entries(URLS).find(([k]) => k.endsWith('/' + n + '.glb'))?.[1];

export type Avatar =
  | 'Male_Adult_01' | 'Male_Adult_06' | 'Male_Adult_09' | 'Male_Adult_14' | 'Male_Adult_16'
  | 'Female_Adult_01' | 'Female_Adult_02' | 'Female_Adult_13' | 'Female_Adult_17' | 'Female_Party_02' | 'Pilot_Male_03' | 'Player_Male';
/** postava hráča: chodí pešo, pláva a kormidluje každú loď flotily, na ktorej je */
export const PLAYER: Avatar = 'Player_Male';
export type Clip = 'sit' | 'idle' | 'look' | 'photo' | 'wave' | 'walk' | 'run' | 'swimIdle' | 'swim' | 'jumpStart' | 'jumpAir' | 'crouchOut' | 'climb' | 'sprint' | 'jumpLand';
// Rocketbox: hráč (kostra UE) berie klipy z anim_ue.glb; swim/jump/climb/crouchOut majú len hráč
const CLIP_FILE: Record<Clip, string> = {
  sit: 'sit_chair_idle_neutral_01', idle: 'idle_neutral_01', look: 'idle_look_around_01', photo: 'take_picture', wave: 'wave_01', walk: 'walk_neutral_01', run: 'run_neutral_01',
  swimIdle: 'swim_idle', swim: 'swim', jumpStart: 'jump_start', jumpAir: 'jump_air', crouchOut: 'crouch_out', climb: 'climb', sprint: '', jumpLand: '',
};
/** poradie animácií hráča (Person.locomotion / setLoco) */
export const LOCO: Clip[] = ['idle', 'walk', 'run', 'swimIdle', 'swim', 'jumpStart', 'jumpAir', 'crouchOut', 'climb', 'sprint', 'jumpLand'];
/** kostra UE (Quaternius): mená kostí Rocketbox, ktoré používa kód → mená UE */
const UE_BONE: Record<string, string> = {
  Pelvis: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'Head',
  Clavicle: 'clavicle', UpperArm: 'upperarm', Forearm: 'lowerarm', Hand: 'hand', Thigh: 'thigh', Calf: 'calf', Foot: 'foot', Toe0: 'ball',
};
const ueName = (n: string) => { const m = /^([LR]) (\w+)$/.exec(n); return m ? UE_BONE[m[2]] + '_' + m[1].toLowerCase() : UE_BONE[n] ?? n; };
const isUE = (a: string) => a === 'Player_Male';

const VS = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
void main(){
  vec3 transformed = position;
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.0);
  vN = normalize(mat3(modelMatrix) * objectNormal);
  vW = w.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FS = /* glsl */ `
uniform sampler2D map; uniform float uAlphaT; uniform vec3 uTint;
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
${LIGHT_GLSL}
void main(){
  if (vW.y < uClipY) discard;
  vec4 t = texture2D(map, vUv);
  if (t.a < uAlphaT) discard;
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  float sh = shadowAt(vW + n * 0.03, 0.0015);
  vec3 col = shade(t.rgb * uTint, 0.72, 0.0, n, v, sh);
  col = applyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
}`;

interface Src { scene: THREE.Object3D; turn: number }
const SRC = new Map<string, Src>();
const CLIPS = new Map<string, THREE.AnimationClip>();
let ready = false;

function toOurMaterial(m: THREE.MeshStandardMaterial): THREE.ShaderMaterial {
  const cut = m.alphaTest > 0 || m.transparent;
  if (m.map) m.map.anisotropy = 4;
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    side: cut ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      ...shared, ...shadowU, map: { value: m.map }, uAlphaT: { value: cut ? 0.5 : -1 },
      // vlasy Quaternius sú v textúre sivé – farbí ich materiál (tmavohnedé)
      uTint: { value: m.name.startsWith('MI_Hair') ? new THREE.Color(0.2, 0.12, 0.07) : new THREE.Color(1, 1, 1) },
    },
  });
}

/** načíta všetky postavy a animácie (volá main.ts pri štarte) */
export async function loadPeople(): Promise<void> {
  const ld = new GLTFLoader();
  const all = Object.keys(URLS).map((k) => k.replace(/^.*\/|\.glb$/g, ''));
  const names = all.filter((n) => !n.startsWith('anim_')), anims = all.filter((n) => n.startsWith('anim_'));
  try {
    const [ag, avs] = await Promise.all([Promise.all(anims.map((n) => ld.loadAsync(url(n)!))), Promise.all(names.map((n) => ld.loadAsync(url(n)!)))]);
    ag.forEach((g, i) => {
      if (anims[i] === 'anim_ue') {
        for (const c of g.animations) CLIPS.set('ue_' + c.name, c);
        // vstávanie z kľaku po vyliezaní = koniec klipu vyliezania
        const cl = CLIPS.get('ue_climb');
        if (cl) { const n = Math.round(cl.duration * 30); CLIPS.set('ue_crouchOut', THREE.AnimationUtils.subclip(cl, 'crouchOut', Math.round(n * UE_KNEE), n, 30)); }
        return;
      }
      // každá animácia je z vlastnej kostry; berieme len otáčanie kostí (posun panvy riadi hra)
      const c = g.animations[0];
      c.tracks = c.tracks.filter((t) => t.name.endsWith('.quaternion'));
      CLIPS.set(anims[i].slice(5), c);
    });
    avs.forEach((g, i) => {
      const mats = new Map<THREE.Material, THREE.ShaderMaterial>();
      g.scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh) return;
        const om = m.material as THREE.MeshStandardMaterial;
        if (!mats.has(om)) mats.set(om, toOurMaterial(om));
        m.material = mats.get(om)!;
      });
      // smer pohľadu: od päty k špičke v základnej póze
      g.scene.updateMatrixWorld(true);
      const p = (n: string) => g.scene.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
      const ue = isUE(names[i]);
      const f = p(ue ? 'ball_l' : 'Bip01_L_Toe0').sub(p(ue ? 'foot_l' : 'Bip01_L_Foot'));
      SRC.set(names[i], { scene: g.scene, turn: Math.atan2(f.x, f.z) });
    });
    ready = true;
  } catch (e) {
    console.warn('postavy sa nenačítali', e);
  }
}

export const peopleReady = () => ready;

/** kamera (nastavuje main.ts) – ďaleko od kamery sa postavy nekreslia ani nepočítajú */
export const VIEW = { cam: new THREE.Vector3(), far: 260 };
export const nearCam = (p: number[], far = VIEW.far) => (p[0] - VIEW.cam.x) ** 2 + (p[1] - VIEW.cam.y) ** 2 + (p[2] - VIEW.cam.z) ** 2 < far * far;
const ANIM = new Set<Person>();
/** posun animácií viditeľných postáv (volá main.ts každý snímok) */
export function updatePeople(dt: number) {
  for (const p of ANIM) if (p.root.visible) p.update(dt);
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

export class Person {
  readonly root = new THREE.Object3D();
  private bones = new Map<string, THREE.Object3D>();
  private base = new Map<THREE.Object3D, THREE.Quaternion>();
  private mixer: THREE.AnimationMixer | null = null;
  private inner: THREE.Object3D;
  readonly female: boolean;
  /** kostra UE (hráč Quaternius) */
  readonly ue: boolean;

  constructor(readonly avatar: Avatar, shadow = false) {
    const s = SRC.get(avatar)!;
    this.female = avatar.startsWith('Female');
    this.ue = isUE(avatar);
    this.inner = skClone(s.scene);
    this.inner.rotation.y = -s.turn;
    this.root.matrixAutoUpdate = false;
    this.root.add(this.inner);
    this.inner.traverse((o) => {
      if ((o as THREE.Bone).isBone || o.name.startsWith('Bip01')) this.bones.set(o.name, o);
      if ((o as THREE.Mesh).isMesh) {
        o.frustumCulled = false;
        if (shadow) o.layers.enable(SHADOW_LAYER);
      }
    });
    // bod 0 postavy = panva (v základnej póze je koreň kostry pri chodidlách)
    this.root.updateMatrixWorld(true);
    this.inner.position.sub(this.bone('Pelvis').getWorldPosition(new THREE.Vector3()));
    this.root.updateMatrixWorld(true);
  }

  /** výška panvy nad chodidlami v aktuálnej póze (na postavenie na zem) */
  hipHeight(): number {
    this.root.matrix.identity();
    this.root.updateMatrixWorld(true);
    return -Math.min(this.world('L Toe0').y, this.world('R Toe0').y, this.world('L Foot').y - 0.08, this.world('R Foot').y - 0.08);
  }

  bone(n: string): THREE.Object3D { return this.bones.get(this.ue ? ueName(n) : 'Bip01_' + n.replace(/ /g, '_'))!; }

  private clip(c: Clip) {
    if (this.ue) return CLIPS.get('ue_' + c)!;
    return CLIPS.get((this.female ? 'f_' : 'm_') + CLIP_FILE[c]) ?? CLIPS.get('m_' + CLIP_FILE[c])!;
  }
  /** má postava tento klip? */
  has(c: Clip) { return !!this.clip(c); }

  /** pevná póza z animácie v čase t [s]; zapamätá sa ako základ pre ďalšie úpravy */
  pose(c: Clip, t = 0.5): this {
    const mx = new THREE.AnimationMixer(this.inner);
    mx.clipAction(this.clip(c)).play();
    mx.setTime(t);
    mx.stopAllAction();
    this.base.clear();
    for (const b of this.bones.values()) this.base.set(b, b.quaternion.clone());
    return this;
  }

  /** opakovaná animácia (ľudia na móle, cestujúci); offset = posun, aby sa nehýbali všetci naraz */
  play(c: Clip, offset = 0, speed = 1): this {
    this.mixer = new THREE.AnimationMixer(this.inner);
    const a = this.mixer.clipAction(this.clip(c));
    a.play();
    a.timeScale = speed;
    this.mixer.setTime(offset);
    ANIM.add(this);
    return this;
  }

  update(dt: number) { this.mixer?.update(dt); }

  /** hráč: všetky animácie LOCO naraz, prelínajú sa váhami (setLoco) */
  private loco: THREE.AnimationAction[] = [];
  locomotion(): this {
    this.mixer = new THREE.AnimationMixer(this.inner);
    this.loco = LOCO.map((c) => {
      const cl = this.clip(c);
      if (!cl) return null as unknown as THREE.AnimationAction;
      const a = this.mixer!.clipAction(cl);
      a.play();
      return a;
    });
    this.setLoco([1, 0, 0], [1, 1, 1]);
    ANIM.add(this);
    return this;
  }
  /** váhy a rýchlosti prehrávania v poradí LOCO (chýbajúce = 0 / 1) */
  setLoco(w: number[], ts: number[]) {
    this.loco.forEach((a, i) => { if (a) { a.setEffectiveWeight(w[i] ?? 0); a.timeScale = ts[i] ?? 1; } });
  }
  /** pevný čas animácie i (podiel 0..1 jej dĺžky) – jednorazové pohyby riadi hra */
  locoAt(i: number, f: number) { const a = this.loco[i]; if (a) { a.time = clamp01(f) * a.getClip().duration; a.timeScale = 0; } }
  /** fáza chôdze/behu 0..1 (aby sa po prechode z chôdze do behu nohy neprehodili) */
  locoPhase(i: number): number { const a = this.loco[i]; return a ? a.time / a.getClip().duration : 0; }
  syncLoco(from: number, to: number) { const a = this.loco[from], b = this.loco[to]; if (a && b) b.time = (a.time / a.getClip().duration) * b.getClip().duration; }

  /** vráti kosti do základnej pózy (pred náklonom a IK v každom snímku) */
  reset() { for (const [b, q] of this.base) b.quaternion.copy(q); }

  /** umiestnenie: panva v bode p, otočenie R (3×3 po riadkoch, postava pozerá do +z) */
  place(p: number[], R: number[]) {
    this.root.matrix.set(R[0], R[1], R[2], p[0], R[3], R[4], R[5], p[1], R[6], R[7], R[8], p[2], 0, 0, 0, 1);
    this.root.matrixWorldNeedsUpdate = true;
    this.root.updateMatrixWorld(true);
  }

  /** otočenie kosti okolo osi vo svete (napr. náklon trupu); kids = deti, ktoré majú ostať na mieste */
  turn(n: string, axis: THREE.Vector3, ang: number, kids: string[] = []) {
    const b = this.bone(n);
    _q.setFromAxisAngle(axis, ang);
    worldRotate(b, _q);
    _q.invert();
    // deti, ktoré sa s kosťou otočili, vrátiť späť (v kostre UE sú stehná na panve, nie na chrbtici)
    for (const k of kids) { const kb = this.bone(k); let o = kb.parent; while (o && o !== b) o = o.parent; if (o) worldRotate(kb, _q); }
    b.updateWorldMatrix(false, true);
  }

  /** IK ruky/nohy: koniec reťaze (ruka/chodidlo) do bodu t, lakeť/koleno smerom k bodu pole (svet) */
  reach(limb: 'L arm' | 'R arm' | 'L leg' | 'R leg', t: THREE.Vector3, pole: THREE.Vector3) {
    const sd = limb[0];
    const [a, b, c] = limb.endsWith('arm') ? [sd + ' UpperArm', sd + ' Forearm', sd + ' Hand'] : [sd + ' Thigh', sd + ' Calf', sd + ' Foot'];
    ik2(this.bone(a), this.bone(b), this.bone(c), t, pole);
  }

  world(n: string, out = new THREE.Vector3()) { return this.bone(n).getWorldPosition(out); }
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** kostra UE: v ktorom podiele klipu vyliezania je postava na kolene na hrane */
export const UE_KNEE = 0.42;

function worldRotate(b: THREE.Object3D, q: THREE.Quaternion) {
  b.getWorldQuaternion(_q2);
  _q2.premultiply(q);
  const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
  b.quaternion.copy(pq.multiply(_q2));
  b.updateWorldMatrix(false, true);
}

/** otočí kosť b tak, aby bod `from` (svet, napr. jej dieťa) mieril do `to` */
function aim(b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  const o = b.getWorldPosition(new THREE.Vector3());
  _v.subVectors(from, o).normalize();
  _w.subVectors(to, o).normalize();
  worldRotate(b, new THREE.Quaternion().setFromUnitVectors(_v, _w));
}

function ik2(a: THREE.Object3D, b: THREE.Object3D, c: THREE.Object3D, T: THREE.Vector3, pole: THREE.Vector3) {
  const A = a.getWorldPosition(new THREE.Vector3()), B = b.getWorldPosition(new THREE.Vector3()), C = c.getWorldPosition(new THREE.Vector3());
  const la = A.distanceTo(B), lb = B.distanceTo(C);
  const dir = new THREE.Vector3().subVectors(T, A);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(la - lb) + 1e-3, la + lb - 1e-3);
  dir.normalize();
  const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
  const pn = new THREE.Vector3().subVectors(pole, A);
  pn.addScaledVector(dir, -pn.dot(dir)).normalize();
  const E = A.clone().addScaledVector(dir, x).addScaledVector(pn, h);
  aim(a, B, E);
  aim(b, c.getWorldPosition(new THREE.Vector3()), A.clone().addScaledVector(dir, d));
}

/** otočenie postavy, ktorá pozerá smerom f (vodorovne), ako 3×3 po riadkoch: stĺpce x = hore × f, y = hore, z = f */
export function faceR(f: number[]): number[] {
  const l = Math.hypot(f[0], f[2]) || 1, zx = f[0] / l, zz = f[2] / l;
  return [zz, 0, zx, 0, 1, 0, -zx, 0, zz];
}
export const peopleDbg = { SRC, CLIPS, ANIM };
