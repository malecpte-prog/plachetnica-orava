import * as THREE from 'three';
import { B, type Boat } from '../game/state';

/*
 * Brázda: textúra okolo hráčovej lode (SIZE × SIZE m), ktorá si pamätá stav z predošlých snímok.
 *   R = pena (vlna z provy pri bokoch, ramená brázdy, víriaci pás za kormou), slabne ~9 s
 *   G = stopa za loďou (rozvírená, uhladená voda), pomaly sa rozširuje a slabne ~35 s
 *   B = výška vĺn brázdy (0,5 = pokoj; ±0,5 m): ramená v tvare V (Kelvinov klin, pri kĺzaní užší)
 *       a priečne vlny za kormou; v okolí lode sa prepisujú vzorcom, za ňou dobiehajú a tlmia sa
 * Brázdu robí každá idúca loď do MAXB v mape (hráč, súperi v regate, ďalšie lode flotily), podľa
 * svojich rozmerov (bow/stern/beam v DEFS) a Froudovho čísla (rýchlosť vzhľadom na dĺžku trupu).
 * Voda (ocean.ts) z R kreslí penu, z G hladšiu a svetlejšiu (prevzdušnenú) stopu, z B sklon hladiny.
 */
export const FOAM_SIZE = 220; // metrov
const RES = 512;
const MAXB = 8;

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uShift;      // posun stredu v UV
uniform float uDt;
uniform vec2 uCenter;     // stred mapy vo svete (x,z)
uniform int uN;
uniform vec4 uP[${MAXB}];   // x, z, smer provy (x, z)
uniform vec4 uQ[${MAXB}];   // rýchlosť vpred, prova, korma (od stredu), polovičná šírka
uniform vec4 uR[${MAXB}];   // predošlá poloha (x, z), náklon, —
uniform float uQuant;   // 1/255 pri 8-bitovej textúre, inak 0
uniform float uSeed;
const float SIZE = ${FOAM_SIZE.toFixed(1)};
const float TX = 1.0 / ${RES.toFixed(1)};
const float PI2 = 6.2831853;

float hullHalfWidth(float t){ // t: 0 prova … 1 korma
  return mix(0.04, 1.0, smoothstep(0.0, 0.45, t)) * (1.0 - 0.2 * smoothstep(0.7, 1.0, t));
}
// vzdialenosť bodu od úsečky a→b
float segD(vec2 p, vec2 a, vec2 b){ vec2 ab = b - a; float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0); return length(p - a - ab * h); }

void main(){
  vec2 uv = vUv + uShift;
  float inside = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
  vec4 c = texture2D(uPrev, uv);
  vec4 nb = texture2D(uPrev, uv + vec2(TX, 0.0)) + texture2D(uPrev, uv - vec2(TX, 0.0))
          + texture2D(uPrev, uv + vec2(0.0, TX)) + texture2D(uPrev, uv - vec2(0.0, TX));
  if (inside < 0.5) { c = vec4(0.0, 0.0, 0.5, 1.0); nb = vec4(0.0, 0.0, 2.0, 4.0); }
  float dt = uDt;
  // pena: rozpíjanie + slabnutie
  float f = mix(c.r, nb.r * 0.25, clamp(dt * 0.9, 0.0, 1.0));
  f = max(0.0, f * exp(-dt / 9.0) - dt * 0.012);
  // stopa: pomalé rozširovanie, dlhé slabnutie
  float g = mix(c.g, nb.g * 0.25, clamp(dt * 0.35, 0.0, 1.0));
  g = max(0.0, g * exp(-dt / 35.0) - dt * 0.002);
  // vlny: výška dobieha k susedom (šírenie) a tlmí sa k pokoju
  float h = mix(c.b, nb.b * 0.25, clamp(dt * 1.2, 0.0, 1.0)) - 0.5;
  h *= exp(-dt / 3.5);

  vec2 w = uCenter + (vUv - 0.5) * SIZE;
  float hSet = 0.0, hMask = 0.0;
  for (int i = 0; i < ${MAXB}; i++) {
    if (i >= uN) break;
    vec4 P = uP[i], Q = uQ[i], R = uR[i];
    vec2 p = w - P.xy, fwd = P.zw, rgt = vec2(-fwd.y, fwd.x);
    float bow = Q.y, stern = Q.z, beam = Q.w, U = abs(Q.x), Lw = bow + stern;
    float lx = dot(p, rgt), lz = -dot(p, fwd), ax = abs(lx);   // lz: dozadu od stredu lode
    if (lz < -bow - 6.0 || ax > 140.0) continue;
    float Fn = U / sqrt(9.81 * Lw);                            // Froudovo číslo
    float fk = smoothstep(0.12, 0.45, Fn);                     // lámanie vlny z provy
    float plane = smoothstep(0.7, 1.3, Fn);                    // kĺzanie (motorový čln)
    float tanA = Fn < 0.6 ? 0.354 : max(0.12, 0.354 * 0.6 / Fn); // polovičný uhol klinu (pri kĺzaní užší)
    float lee = 1.0 + 0.5 * sign(lx) * sign(R.z) * min(abs(R.z) * 3.0, 1.0);
    // vlna pozdĺž bokov trupu, najsilnejšia pri prove
    float t = (lz + bow) / Lw;
    float hw = hullHalfWidth(clamp(t, 0.0, 1.0)) * beam;
    float wb = 0.35 + beam * 0.12;
    float side = smoothstep(wb, 0.0, abs(ax - hw - 0.12)) * step(-0.05, t) * step(t, 1.03) * mix(1.0, 0.35, smoothstep(0.1, 0.9, t));
    // ramená brázdy od provy dozadu
    float s0 = lz + bow * 0.92, armX = beam * 0.25 + s0 * tanA;
    float L = Lw * (0.6 + 2.5 * fk) + 18.0 * plane;
    float arm = smoothstep(0.3 + beam * 0.3, 0.0, abs(ax - armX)) * step(0.0, s0) * smoothstep(L, L * 0.3, s0);
    // víriaci pás za kormou (úsečka od predošlej polohy → plynulý aj pri nízkom FPS)
    vec2 st = P.xy - fwd * stern, stPrev = R.xy - fwd * stern;
    float dS = segD(w, stPrev, st);
    float wake0 = smoothstep(beam * (0.9 + 0.6 * plane), beam * 0.15, dS) * step(stern - 0.5, lz);
    float sp = clamp((U - 0.25) / 2.0, 0.0, 1.0);
    f += sp * (side * (0.5 + 0.6 * fk) * lee + arm * 0.6 * fk + wake0 * (0.35 + 0.9 * max(fk, plane))) * dt * 2.6;
    // stopa: za kormou, širšia pri kĺzaní
    g += sp * smoothstep(beam * (1.1 + 0.5 * plane), beam * 0.3, dS) * step(stern - 1.0, lz) * clamp(Fn * 1.4, 0.0, 1.0) * dt * 1.2;

    // --- vlny brázdy (výška v metroch) ---
    float lt = PI2 * U * U / 9.81;                     // dĺžka priečnej vlny
    float ld = clamp(lt * 0.45, 0.7, 2.5 + 2.5 * beam); // rozostup hrebeňov ramien
    float A = clamp(0.06 * U * sqrt(beam), 0.0, 0.5) * smoothstep(0.08, 0.3, Fn);
    float Lk = Lw * 2.0 + 14.0 + 30.0 * plane;          // dosah prepisovania vzorcom
    float e = ax - armX;                                // + von z klinu
    float env = smoothstep(-2.5 * ld, -0.3 * ld, e) * smoothstep(0.8 * ld, 0.0, e);
    float hd = cos(PI2 * (e + s0 * 0.22) / ld) * env * mix(1.0, 0.55, smoothstep(0.0, Lk, s0));
    // priečne vlny vnútri klinu (pri pomalých výtlačných lodiach)
    float inV = smoothstep(0.0, -ld, e) * (1.0 - plane) * smoothstep(3.0 * lt + 4.0, lt, s0);
    float ht = cos(PI2 * s0 / max(lt, 0.5)) * inV * 0.5 * smoothstep(0.05, 0.3, Fn) * (1.0 - smoothstep(0.55, 0.8, Fn));
    float region = step(-0.5, s0) * smoothstep(Lk, Lk * 0.7, s0) * step(e, ld);
    hSet += A * (hd + ht) * region;
    hMask = max(hMask, region * smoothstep(0.05, 0.15, Fn));
  }
  h = mix(h, hSet, hMask);
  f = min(1.0, f); g = min(1.0, g);
  // náhodné zaokrúhlenie: aj pri 8-bitovej presnosti pena plynulo slabne
  float rn = fract(sin(dot(vUv * 913.7 + uSeed, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 o = vec3(f, g, clamp(h + 0.5, 0.0, 1.0));
  o.rg = clamp(o.rg + (rn - 0.5) * uQuant - uQuant * 0.5 * step(o.rg, vec2(0.999)), 0.0, 1.0);
  gl_FragColor = vec4(o, 1.0);
}`;

export interface FoamMap {
  texture(): THREE.Texture;
  center: THREE.Vector2;
  update(renderer: THREE.WebGLRenderer, dt: number, boats: Boat[]): void;
}

export function buildFoamMap(renderer: THREE.WebGLRenderer, maxBoats = MAXB): FoamMap {
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const mk = () =>
    new THREE.WebGLRenderTarget(RES, RES, {
      type: half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
  let a = mk(), b = mk();
  const v4 = () => Array.from({ length: MAXB }, () => new THREE.Vector4());
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    uniforms: {
      uPrev: { value: a.texture },
      uShift: { value: new THREE.Vector2() },
      uDt: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uN: { value: 0 },
      uP: { value: v4() },
      uQ: { value: v4() },
      uR: { value: v4() },
      uQuant: { value: half ? 0 : 1 / 255 },
      uSeed: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const texel = FOAM_SIZE / RES;
  const center = new THREE.Vector2(Math.round(B.x / texel) * texel, Math.round(B.z / texel) * texel);
  // vyčistiť obe textúry (pokoj: B = 0,5)
  const prevTarget = renderer.getRenderTarget();
  for (const t of [a, b]) { renderer.setRenderTarget(t); renderer.setClearColor(new THREE.Color(0, 0, 0.5), 1); renderer.clear(); }
  renderer.setRenderTarget(prevTarget);
  const prevPos = new WeakMap<Boat, [number, number]>();

  return {
    texture: () => a.texture,
    center,
    update(renderer, dt, boats) {
      const nx = Math.round(B.x / texel) * texel, nz = Math.round(B.z / texel) * texel;
      const u = mat.uniforms;
      u.uPrev.value = a.texture;
      u.uShift.value.set((nx - center.x) / FOAM_SIZE, (nz - center.y) / FOAM_SIZE);
      center.set(nx, nz);
      u.uCenter.value.copy(center);
      u.uDt.value = Math.min(dt, 0.1);
      // idúce lode v mape (hráč prvý, potom najbližšie)
      const list = boats
        .filter((o) => !o.hidden && Math.abs(o.u) > 0.25 && Math.max(Math.abs(o.x - nx), Math.abs(o.z - nz)) < FOAM_SIZE * 0.5 + 20)
        .sort((p, q) => (p === B ? -1 : q === B ? 1 : Math.hypot(p.x - B.x, p.z - B.z) - Math.hypot(q.x - B.x, q.z - B.z)))
        .slice(0, maxBoats);
      list.forEach((o, i) => {
        const fx = Math.sin(o.hdg), fz = -Math.cos(o.hdg);
        let pp = prevPos.get(o);
        if (!pp || Math.hypot(pp[0] - o.x, pp[1] - o.z) > 30) pp = [o.x, o.z]; // presun lode – bez čiary
        u.uP.value[i].set(o.x, o.z, fx, fz);
        u.uQ.value[i].set(o.u, o.def.bow, o.def.stern, o.def.beam);
        u.uR.value[i].set(pp[0], pp[1], o.heel, 0);
      });
      u.uN.value = list.length;
      for (const o of boats) prevPos.set(o, [o.x, o.z]);
      u.uSeed.value = (u.uSeed.value + 0.6180339) % 1;
      const prev = renderer.getRenderTarget();
      const cc = new THREE.Color();
      renderer.getClearColor(cc);
      const ca = renderer.getClearAlpha();
      renderer.setRenderTarget(b);
      renderer.render(scene, cam);
      renderer.setRenderTarget(prev);
      renderer.setClearColor(cc, ca);
      [a, b] = [b, a];
    },
  };
}
