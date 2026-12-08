import * as THREE from 'three';
import { SUN, shared } from '../core/materials';
const envShadowU = shared;

/*
 * Tieň lode: hĺbková mapa z pohľadu slnka okolo lode (trup, plachty, lanovie).
 * Používa ju materiál lode, plachiet aj vody – plachty tak vrhajú tieň na palubu a na hladinu.
 */
export const SHADOW_LAYER = 2;
let R = 16; // polovičná šírka oblasti tieňa [m]

export const shadowU = {
  uShadow: { value: null as THREE.Texture | null },
  uShadowM: { value: new THREE.Matrix4() },
  uShadowOn: { value: 0 },
  uShadowTexel: { value: 1 / 1024 },
};

export const SHADOW_GLSL = /* glsl */ `
uniform sampler2D uShadow; uniform mat4 uShadowM; uniform float uShadowOn; uniform float uShadowTexel;
float shadowAt(vec3 w, float bias){
  if (uShadowOn < 0.5) return 1.0;
  vec4 s = uShadowM * vec4(w, 1.0);
  vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float sh = 0.0;
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++) {
      float d = texture2D(uShadow, c.xy + vec2(float(i), float(j)) * uShadowTexel * 1.2).r;
      sh += c.z - bias > d ? 0.0 : 1.0;
    }
  // okraj oblasti plynulo bez tieňa
  vec2 e = min(c.xy, 1.0 - c.xy);
  return mix(1.0, sh / 9.0, smoothstep(0.0, 0.08, min(e.x, e.y)));
}`;

export class BoatShadow {
  private rt: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera(-R, R, R, -R, 0.5, 90);
  private depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });

  constructor(size: number) {
    this.rt = new THREE.WebGLRenderTarget(size, size, {
      depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType),
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
    });
    this.rt.depthTexture!.minFilter = this.rt.depthTexture!.magFilter = THREE.NearestFilter;
    this.cam.layers.set(SHADOW_LAYER);
    shadowU.uShadow.value = this.rt.depthTexture;
    shadowU.uShadowTexel.value = 1 / size;
    shadowU.uShadowOn.value = 1;
  }

  /** veľkosť oblasti tieňa podľa lode (TP52 potrebuje viac) */
  setRadius(r: number) {
    if (r === R) return;
    R = r;
    const c = this.cam;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r;
    c.updateProjectionMatrix();
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, center: number[]) {
    const c = this.cam;
    // zarovnanie na texely, aby tieň pri pohybe „neblikal“
    const tex = (2 * R) / this.rt.width;
    const cx = Math.round(center[0] / tex) * tex, cz = Math.round(center[2] / tex) * tex;
    c.position.set(cx + SUN.x * 45, center[1] + SUN.y * 45, cz + SUN.z * 45);
    c.up.set(0, 1, 0);
    c.lookAt(cx, center[1], cz);
    c.updateMatrixWorld(true);
    shadowU.uShadowM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const prevOver = scene.overrideMaterial, prevTarget = renderer.getRenderTarget(), prevBg = scene.background;
    scene.overrideMaterial = this.depthMat;
    scene.background = null;
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, c);
    renderer.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOver;
    scene.background = prevBg;
  }
}

/*
 * Tiene budov, hrádze a pomníkov (vrstva 3) na terén, steny a strechy: hĺbková mapa z pohľadu slnka okolo kamery.
 * Statické objekty → mapa sa prekreslí len pri posune kamery o štvrtinu oblasti alebo pri pohybe slnka.
 * Stromy sem nepatria (tiene stromov kreslí terén z mapy korún CANOPY).
 */
export const ENV_SHADOW_LAYER = 3;
export { ENV_SHADOW_GLSL } from '../core/materials';

export class EnvShadow {
  private rt: THREE.WebGLRenderTarget;
  private cam: THREE.OrthographicCamera;
  private depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  private last = [1e9, 0, 1e9];
  private lastSun = new THREE.Vector3();
  on = true;

  constructor(size: number, private R: number) {
    this.rt = new THREE.WebGLRenderTarget(size, size, {
      depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType),
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
    });
    this.rt.depthTexture!.minFilter = this.rt.depthTexture!.magFilter = THREE.NearestFilter;
    this.cam = new THREE.OrthographicCamera(-R, R, R, -R, 1, 900);
    this.cam.layers.set(ENV_SHADOW_LAYER);
    envShadowU.uEnvSh.value = this.rt.depthTexture;
    envShadowU.uEnvShTexel.value = 1 / size;
  }

  /** prekreslí mapu, keď sa kamera posunula alebo sa pohlo slnko; vypnuté pri nízkom slnku a v noci */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: number[], ground: number) {
    const on = this.on && SUN.y > 0.03;
    envShadowU.uEnvShOn.value = on ? 1 : 0;
    if (!on) { this.last[0] = 1e9; return; }
    const R = this.R;
    if (Math.hypot(cam[0] - this.last[0], cam[2] - this.last[2]) < R * 0.25 && SUN.angleTo(this.lastSun) < 0.004) return;
    // stred oblasti trochu pred kamerou nie je potrebný – kamera sa točí; zarovnanie na texely proti blikaniu
    const tex = (2 * R) / this.rt.width, cx = Math.round(cam[0] / tex) * tex, cz = Math.round(cam[2] / tex) * tex;
    this.last = [cx, 0, cz];
    this.lastSun.copy(SUN);
    const c = this.cam;
    c.position.set(cx + SUN.x * 450, ground + SUN.y * 450, cz + SUN.z * 450);
    c.up.set(0, 1, 0);
    c.lookAt(cx, ground, cz);
    c.updateMatrixWorld(true);
    envShadowU.uEnvShM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const prevOver = scene.overrideMaterial, prevTarget = renderer.getRenderTarget(), prevBg = scene.background;
    scene.overrideMaterial = this.depthMat;
    scene.background = null;
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, c);
    renderer.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOver;
    scene.background = prevBg;
  }
}
