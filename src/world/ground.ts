import * as THREE from 'three';
import { AMB_GLSL, ENV_GLSL, ENV_SHADOW_GLSL, FOG_GLSL, FOG_U, shared } from '../core/materials';
import { GX0, GZ0, HNX, HNZ, HQ, HS, MS, MX, MZ, WL, maskImage } from './data';
import orthoUrl from '../assets/terrain/orto.webp';
import grassUrl from '../assets/terrain/detail_grass.webp';
import floorUrl from '../assets/terrain/floor_needles.webp';
import shoreUrl from '../assets/terrain/shore_detail.webp';
import pavedUrl from '../assets/terrain/ground_detail.webp';
import { CANOPY, FOREST } from './treeForest';

/*
 * Terén z DMR 5.0 (5 m mriežka) potiahnutý ortofotom ZBGIS.
 *  - výšky sú na GPU v textúre (RG8 = 16 bit), vrcholy si ich čítajú samy (texelFetch),
 *  - geometria je jedna mriežka 64×64 (mobil 32×32), ktorú kreslíme ako uzly štvorstromu: ďaleko 2560 m dlaždice
 *    po 40 m, blízko 320 m dlaždice po 5 m. Švy medzi úrovňami zakrýva „sukňa“ (okraj spustený nadol),
 *  - farba: celé územie 5 m/px (orto.webp) a pri vode podrobné dlaždice 640 m po 1 m/px (orto/*.webp),
 *    ktoré sa načítavajú a uvoľňujú podľa vzdialenosti kamery.
 */
const DETAIL = import.meta.glob('../assets/terrain/orto/*.webp', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const detailUrl = new Map<string, string>();
for (const [k, v] of Object.entries(DETAIL)) {
  const m = /t_(\d+)_(\d+)\.webp$/.exec(k);
  if (m) detailUrl.set(m[1] + '_' + m[2], v);
}

let N = 64; // buniek na stranu uzla (mobil 32)
const ROOT = 2560; // veľkosť koreňového uzla [m]
let MAXL = 3; // 2560 → 1280 → 640 → 320 m (krok 40 → 5 m); mobil ešte 160 m, aby aj pri mriežke 32 bol krok 5 m
// (rovnaká mriežka ako výšky HQ, z ktorých berie groundH postava, kamene, tráva – inak sa vznášali / boli v zemi)
const TILE = 640; // podrobná ortofoto dlaždica [m]

const VS = /* glsl */ `
uniform highp sampler2D uH;
uniform vec4 uHB;     // x0, z0, krok, —
uniform vec2 uHN;     // rozmery mriežky
uniform float uStep;  // krok vrcholov tohto uzla [m]
attribute float skirt;
varying vec3 vW;
float hAt(ivec2 t){
  t = clamp(t, ivec2(0), ivec2(uHN) - 1);
  vec2 rg = texelFetch(uH, t, 0).rg * 255.0;
  return 400.0 + (rg.x * 256.0 + rg.y) / 20.0;
}
void main(){
  vec4 w = modelMatrix * vec4(position.x, 0.0, position.z, 1.0);
  w.xz = clamp(w.xz, uHB.xy, uHB.xy + (uHN - 1.0) * uHB.z);
  ivec2 t = ivec2(floor((w.xz - uHB.xy) / uHB.z + 0.5));
  w.y = hAt(t) - skirt * (uStep * 1.5 + 2.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FS = /* glsl */ `
uniform sampler2D uOrtho; uniform sampler2D uNrm; uniform sampler2D uDet; uniform sampler2D uMask; uniform vec4 uMB;
uniform vec4 uOB;      // x0, z0, šírka, výška celého územia
uniform vec4 uDB;      // podrobná dlaždica: x0, z0, veľkosť, zapnutá
uniform vec3 uL; uniform vec3 uSun; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform float uClipY; uniform vec3 uZen;
uniform float uWL; uniform float uDF;
uniform sampler2D uForest; uniform float uFNear; uniform sampler2D uGrass; uniform sampler2D uFloor;
uniform sampler2D uShore; uniform sampler2D uNearW; uniform float uShoreD; uniform vec4 uWindT;
uniform sampler2D uCan; uniform vec4 uCanB; uniform sampler2D uPav;
varying vec3 vW;
// breh (lineárne farby materiálov; detail z shore_detail.webp: R štrk, G okruhliaky, B bahno)
const vec3 SH_GRAVEL = vec3(0.125, 0.112, 0.094);
const vec3 SH_PEBBLE = vec3(0.118, 0.098, 0.074);
const vec3 SH_MUD = vec3(0.058, 0.048, 0.036);
${FOG_GLSL}
${AMB_GLSL}
${ENV_GLSL}
${ENV_SHADOW_GLSL}
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
void main(){
  if (vW.y < uClipY) discard;
  vec2 uv = (vW.xz - uOB.xy) / uOB.zw;
  vec3 col = texture2D(uOrtho, uv).rgb;
  float dist = distance(vW, cameraPosition);
  if (uDB.w > 0.5) {
    vec2 du = (vW.xz - uDB.xy) / uDB.z;
    vec3 dc = texture2D(uDet, du).rgb;
    col = mix(dc, col, smoothstep(uDF * 0.6, uDF, dist));
  }
  // --- druh povrchu z farby ortofota: spevnené plochy (sivé, nie zelené) a holá zem / piesok (hnedé).
  //     Ortofoto je prejasnené – asfalt a dlažba by na slnku svietili bielo → jas spevnených plôch sa stlačí
  //     k skutočnému albedu (asfalt ~0,1, dlažba ~0,2); zblízka materiál z textúry a ostrejšie okraje (šum) ---
  float pav = 0.0, soilF = 0.0;
  {
    float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
    float sat = (mx - mn) / max(mx, 1e-4), Lo = dot(col, vec3(0.2126, 0.7152, 0.0722));
    // (snímka má zelenkastý nádych aj na cestách: asfalt ~ sýtosť 0,16, tráva a stromy 0,4–0,6)
    float green = clamp((col.g - max(col.r, col.b)) / max(mx, 1e-4) * 6.0, 0.0, 1.0) * smoothstep(0.2, 0.3, sat);
    pav = (1.0 - smoothstep(0.22, 0.34, sat)) * smoothstep(0.05, 0.12, Lo);
    // červené škridly striech (snímka je voči 3D domom trochu posunutá) → dvor pri dome, nie hlina
    float tileRed = smoothstep(1.45, 2.0, col.r / max(col.g, 1e-4)) * smoothstep(0.3, 0.45, sat);
    pav = max(pav, tileRed);
    // prejasnené miesta stlačiť k skutočnému albedu – inak na slnku žiaria bielo: nezelené (cesty, strechy, piesok)
    // nad ~0,2, tráva nad ~0,13 (pokosený trávnik má albedo 0,1–0,15)
    float kn = mix(0.2, 0.13, green), Lt = Lo > kn ? kn + (Lo - kn) * mix(0.4, 0.3, green) : Lo;
    col *= Lt / max(Lo, 1e-4);
    soilF = smoothstep(0.15, 0.3, (col.r - col.b) / max(mx, 1e-4)) * (1.0 - green) * (1.0 - smoothstep(-0.02, 0.03, col.g - col.r * 1.05)) * smoothstep(0.05, 0.1, Lo) * (1.0 - pav);
    if (dist < 450.0) {
      float sn = vnoise(vW.xz * 0.9) * 0.6 + vnoise(vW.xz * 3.7 + 2.3) * 0.4;
      float k = 1.0 - smoothstep(150.0, 450.0, dist);
      pav = mix(pav, smoothstep(0.24, 0.46, pav + (sn - 0.5) * 0.4), k);
      soilF = mix(soilF, smoothstep(0.35, 0.65, soilF + (sn - 0.5) * 0.5), k);
    }
    if (pav > 0.01) {
      // svetlé plochy (chodníky, námestia, parkoviská pri obchodoch) = dlažba, tmavšie = asfalt
      float tile = smoothstep(0.48, 0.6, Lo);
      vec3 pc = mix(vec3(0.085, 0.088, 0.092), vec3(0.15, 0.143, 0.132), tile) * mix(0.85, 1.15, clamp(Lo * 2.0, 0.0, 1.0));
      if (dist < 450.0) {
        float f = 1.0 - smoothstep(200.0, 450.0, dist);
        vec3 tx = texture2D(uPav, vW.xz / 3.0).rgb, tp = texture2D(uPav, vW.xz / 2.2 + 0.31).rgb;
        pc *= mix(1.0, mix(tx.r, tp.g, tile) * 2.0, f);
      }
      col = mix(col, pc, pav);
    }
    if (soilF > 0.01) {
      vec3 sc = col * clamp(0.28 / max(Lo, 1e-3), 0.4, 1.0);
      if (dist < 450.0) sc *= mix(1.0, texture2D(uPav, vW.xz / 1.4 + 0.53).b * 2.0, 1.0 - smoothstep(200.0, 450.0, dist));
      col = mix(col, sc, soilF);
    }
  }
  // --- farba ortofota: letecká snímka má modrozelený nádych a modré tiene → vegetácia k žltozelenej
  //     (sivé cesty, strechy a polia sa nemenia, veg ≈ 0) ---
  float veg = clamp((col.g - col.r) / max(col.g, 1e-4) * 3.0, 0.0, 1.0);
  col.b = mix(col.b, min(col.b, col.r * 0.6 + col.g * 0.12), veg * 0.7);
  col.g = max(col.g, mix(col.g, col.b * 1.15, veg));
  // zblízka: ortofoto má zapečené tiene korún a budov (tmavé škvrny pod stromami, ktoré už kreslíme v 3D) –
  // tmavé miesta sa zdvihnú k priemeru okolia (rozmazaná úroveň tej istej snímky), svetlé ostávajú
  if (dist < 700.0) {
    vec3 avg = texture2D(uOrtho, uv, 3.5).rgb;
    float L = dot(col, vec3(0.2126, 0.7152, 0.0722)), La = dot(avg, vec3(0.2126, 0.7152, 0.0722));
    col *= pow(clamp(La / max(L, 1e-4), 1.0, 3.0), 0.4 * (1.0 - smoothstep(250.0, 700.0, dist)) * (1.0 - pav) * (1.0 - soilF));
  }
  // zblízka je 1 m ortofoto rozmazané – textúra trávy (jas, farbu necháva ortofotu), dve mierky proti opakovaniu;
  // k tomu škvrny sviežej a suchšej trávy (veľké pomalé + menšie) a výška trávy pre jemný reliéf nižšie
  float gh = 0.5, nearF = 0.0;
  if (dist < 450.0) {
    float fade = 1.0 - smoothstep(180.0, 450.0, dist);
    float ga = texture2D(uGrass, vW.xz / 3.1).r, gb = texture2D(uGrass, vW.xz / 13.7 + 0.37).r;
    col *= mix(1.0, ga * gb * 4.0, 0.5 * fade * (1.0 - pav) * (1.0 - 0.6 * soilF));
    float pv = vnoise(vW.xz * 0.045) * 0.6 + vnoise(vW.xz * 0.21 + 1.7) * 0.4;
    col *= mix(vec3(1.0), mix(vec3(0.86, 1.0, 1.08), vec3(1.16, 1.05, 0.72), pv), veg * fade * 0.8);
    gh = mix(texture2D(uGrass, vW.xz / 3.1, 2.0).r * 0.5 + gb * 0.5, 0.5, pav);
    nearF = 1.0 - smoothstep(60.0, 160.0, dist);
  }
  // lesná pôda: kde sa kreslia všetky stromy, ortofoto by pod nimi ukazovalo koruny zhora →
  // ihličie a lístie v tieni korún (ďalej, kde sa les riedi, ostáva ortofoto – dopĺňa riedke stromy)
  float fo = texture2D(uForest, (vW.xz - uMB.xy) / uMB.zw).r * (1.0 - smoothstep(uFNear * 0.5, uFNear * 0.85, dist));
  if (fo > 0.01) {
    float v = texture2D(uGrass, vW.xz / 23.0 + 0.71).r * 2.0;
    // dve mierky (druhá pootočená) proti viditeľnému opakovaniu dlaždice
    vec2 q = vec2(vW.x * 0.8 - vW.z * 0.6, vW.x * 0.6 + vW.z * 0.8);
    vec3 fl = mix(texture2D(uFloor, vW.xz / 2.6).rgb, texture2D(uFloor, q / 6.1 + 0.29).rgb, 0.5) * mix(0.75, 1.25, v * 0.5);
    vec3 fc = mix(fl * 0.4, col * 0.55, 0.3);
    col = mix(col, fc, fo);
  }
  vec2 nn = texture2D(uNrm, uv).rg * 2.0 - 1.0;
  vec3 n = normalize(vec3(nn.x, sqrt(max(0.0, 1.0 - dot(nn, nn))), nn.y));
  // --- strmé svahy (nad ~30°): v tráve presvitá hlina a kamene, v škvrnách podľa šumu (len nad jazerom) ---
  if (vW.y > uWL + 1.5 && n.y < 0.9) {
    float st = 1.0 - smoothstep(0.7, 0.9, n.y);
    float pn = vnoise(vW.xz * 0.11) * 0.55 + vnoise(vW.xz * 0.53 + 4.2) * 0.3 + vnoise(vW.xz * 2.3) * 0.15;
    float soil = st * smoothstep(0.62, 0.35, pn - st * 0.35) * smoothstep(uWL + 1.5, uWL + 4.0, vW.y);
    if (soil > 0.01) {
      vec3 tx = vec3(1.0);
      if (dist < uShoreD) tx = mix(vec3(1.0), texture2D(uShore, vW.xz / 2.3 + 0.61).rgb * 2.0, 1.0 - smoothstep(uShoreD * 0.55, uShoreD, dist));
      vec3 sc = mix(SH_MUD * 1.25 * tx.b, SH_GRAVEL * tx.r, smoothstep(0.4, 0.7, pn));
      sc = mix(sc, sc * col / max(dot(col, vec3(0.33)), 0.02), 0.2) * (0.85 + 0.3 * vnoise(vW.xz * 0.9));
      col = mix(col, sc, soil * 0.85);
      gh = mix(gh, tx.r * 0.5, soil);
    }
  }
  // jemný reliéf zblízka: výška trávy/hliny → naklonená normála (derivácie na obrazovke, bez ďalších textúr)
  if (nearF > 0.01) {
    vec3 dpx = dFdx(vW), dpy = dFdy(vW);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 gr = sign(det) * (dFdx(gh) * r1 + dFdy(gh) * r2);
    n = normalize(abs(det) * n - gr * 0.25 * nearF);
  }
  float d = max(dot(n, uL), 0.0);
  // --- breh: pásmo štrku a okruhliakov 0 až ~2 m nad hladinou (len pri jazere), tmavý mokrý pás pri vode,
  //     pod hladinou bahno s kamienkami; hranice rozbíja šum, aby nekopírovali 5 m mriežku terénu ---
  vec2 mUV = (vW.xz - uMB.xy) / uMB.zw;
  float wm = texture2D(uMask, mUV).r;
  float hA = vW.y - uWL, wetness = 0.0;
  if (hA < 2.4) {
    float nearW = smoothstep(0.02, 0.18, texture2D(uNearW, mUV).r);
    float n1 = vnoise(vW.xz * 0.19), n2 = vnoise(vW.xz * 0.83 + 3.1), n3 = vnoise(vW.xz * 3.1 + 7.7);
    float top = 0.75 + 1.1 * n1 + 0.3 * n2;                       // horná hranica pásma 0,75–2,1 m
    float sh = nearW * smoothstep(top, top - 0.5 - 0.3 * n3, hA);
    float steep = 1.0 - smoothstep(0.8, 0.97, n.y);
    float peb = smoothstep(0.42, 0.68, n2 * 0.65 + n3 * 0.35 + steep * 0.35);
    // príboj: tenký pás, ktorý vlny pravidelne zmáčajú (posúva sa s časom)
    float swash = 0.07 + 0.06 * sin(uWindT.w * 0.8 + n1 * 9.0 + n2 * 3.0);
    float wet = max(smoothstep(0.42 + 0.25 * n2, 0.04, hA), smoothstep(swash + 0.03, swash - 0.02, hA));
    vec3 dryC, wetC;
    if (dist < uShoreD) {
      vec3 t1 = texture2D(uShore, vW.xz / 1.6).rgb;
      vec3 t2 = texture2D(uShore, vec2(vW.x * 0.8 - vW.z * 0.6, vW.x * 0.6 + vW.z * 0.8) / 4.7 + 0.37).rgb;
      vec3 t = mix(vec3(1.0), (t1 * 0.65 + t2 * 0.35) * 2.0, 1.0 - smoothstep(uShoreD * 0.55, uShoreD, dist));
      dryC = mix(SH_GRAVEL * t.r, SH_PEBBLE * t.g, peb);
      wetC = mix(SH_MUD * t.b, SH_PEBBLE * t.g * 0.5, peb * 0.6);
    } else {
      dryC = mix(SH_GRAVEL, SH_PEBBLE, peb);
      wetC = SH_MUD;
    }
    vec3 sc = mix(dryC, wetC, wet) * (0.78 + 0.44 * n1) * (0.9 + 0.2 * n3);
    // trochu farby ortofota (tráva, tiene) ostane v hornej časti pásma
    sc = mix(sc, sc * (col / max(dot(col, vec3(0.33)), 0.02)) * 0.33 + sc * 0.67, 0.25 * (1.0 - wet));
    col = mix(col, sc, sh);
    wetness = sh * wet;
    // pod hladinou: bahno s kamienkami (ortofoto tam ukazuje vodu)
    float uw = smoothstep(uWL + 0.3, uWL - 1.5, vW.y) * smoothstep(0.15, 0.6, wm);
    col = mix(col, wetC * mix(0.8, 1.0, n2), uw);
  } else {
    float uw = smoothstep(uWL + 0.4, uWL - 2.5, vW.y) * smoothstep(0.15, 0.6, wm);
    col = mix(col, SH_MUD, uw);
  }
  // ortofoto už obsahuje svetlo a tiene z dňa snímkovania, reliéf preto tieňujeme len jemne
  float flat_ = uL.y;
  float rel = mix(1.0, (d * 0.85 + 0.15) / (flat_ * 0.85 + 0.15), 0.65);
  vec3 amb = ambient(n);
  // tiene stromov (mapa korún zhora okolo kamery): pod korunou menej oblohy; slnečný tieň = koruna
  // v smere k slnku vo výške 3–18 m nad bodom (koruna siaha od ~1/4 výšky stromu po vrchol)
  float tsh = 1.0, tao = 1.0;
  if (uCanB.w > 0.5 && vW.y > uWL - 0.5) {
    vec2 cu = (vW.xz - uCanB.xy) / uCanB.z;
    cu.y = 1.0 - cu.y;
    float ce = smoothstep(0.5, 0.4, max(abs(cu.x - 0.5), abs(cu.y - 0.5)));
    if (ce > 0.0) {
      tao = 1.0 - 0.4 * texture2D(uCan, cu).r * ce;
      vec2 sd = uL.xz / max(uL.y, 0.12) / uCanB.z;
      sd.y = -sd.y;
      float s = 0.0;
      for (int i = 0; i < 5; i++) {
        float hs = 3.0 + float(i) * 3.6;
        vec4 q = texture2D(uCan, cu + sd * hs);
        float Ht = q.g * 40.0;
        s = max(s, q.r * smoothstep(Ht * 0.2, Ht * 0.3, hs) * smoothstep(Ht + 1.0, Ht - 1.0, hs));
      }
      tsh = 1.0 - 0.7 * s * ce * smoothstep(0.02, 0.12, uL.y);
    }
  }
  tsh *= envShadow(vW + n * 0.3);   // tiene budov, hrádze a pomníkov
  vec3 lit = col * (uSun * flat_ * rel * tsh + amb * 0.9 * tao);
  // mokrý breh sa leskne: odlesk slnka na mokrých kamienkoch a tenkej vrstve vody
  if (wetness > 0.01) {
    vec3 V = normalize(cameraPosition - vW), nw = normalize(n + vec3(vnoise(vW.xz * 7.0) - 0.5, 0.0, vnoise(vW.xz * 7.0 + 5.0) - 0.5) * 0.15);
    float fr = 0.04 + 0.96 * pow(1.0 - max(dot(nw, V), 0.0), 5.0);
    float sp = pow(max(dot(nw, normalize(uL + V)), 0.0), 60.0) * 0.6 * step(0.0, uL.y);
    lit = lit * (1.0 - 0.15 * wetness) + (uSun * sp + envAt(reflect(-V, nw), 0.25) * fr * 0.5) * wetness;
  }
  lit = applyFog(lit, vW);
  gl_FragColor = vec4(lit, 1.0);
}`;

/** opakovaná textúra detailu (tráva / lesná pôda) */
function rep(url: string, srgb: boolean): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

let maskTex: THREE.Texture | null = null;
/** maska vody ako textúra (spoločná pre terén a vodu) */
export function maskTexture(): THREE.Texture {
  if (maskTex) return maskTex;
  const t = new THREE.Texture(maskImage);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return (maskTex = t);
}

/** blízkosť vody pre breh: maska vody rozmazaná o ~40 m (na súši > 0 len pri jazere) */
function nearWaterTexture(): THREE.Texture {
  const W = maskImage.width, H = maskImage.height, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(maskImage, 0, 0);
  const src = cx.getImageData(0, 0, W, H).data;
  let a = new Float32Array(W * H), b = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = src[i * 4] / 255;
  // 2× posuvný priemer (riadky a stĺpce) s polomerom 4 bunky ≈ gaussovské rozmazanie
  const R = 4;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) {
      let acc = 0;
      for (let x = -R; x <= R; x++) acc += a[y * W + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) {
        b[y * W + x] = acc / (2 * R + 1);
        acc += a[y * W + Math.min(W - 1, x + R + 1)] - a[y * W + Math.max(0, x - R)];
      }
    }
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let y = -R; y <= R; y++) acc += b[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) {
        a[y * W + x] = acc / (2 * R + 1);
        acc += b[Math.min(H - 1, y + R + 1) * W + x] - b[Math.max(0, y - R) * W + x];
      }
    }
  }
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = Math.min(255, Math.round(a[i] * 255));
  const t = new THREE.DataTexture(out, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.flipY = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** mriežka n×n buniek jednotkového štvorca + sukňa po obvode */
function gridAttrs(N: number) {
    const pos: number[] = [], sk: number[] = [], idx: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { pos.push(i / N, 0, j / N); sk.push(0); }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const ring: number[] = [];
    for (let i = 0; i < N; i++) ring.push(i);
    for (let j = 0; j < N; j++) ring.push(j * (N + 1) + N);
    for (let i = N; i > 0; i--) ring.push(N * (N + 1) + i);
    for (let j = N; j > 0; j--) ring.push(j * (N + 1));
    const s0 = pos.length / 3;
    for (const r of ring) { pos.push(pos[r * 3], 0, pos[r * 3 + 2]); sk.push(1); }
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length], a2 = s0 + k, b2 = s0 + ((k + 1) % ring.length);
      idx.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2); // obojstranne
    }
    return {
      pos: new THREE.Float32BufferAttribute(pos, 3),
      skirt: new THREE.Float32BufferAttribute(sk, 1),
      index: new THREE.Uint16BufferAttribute(idx, 1),
    };
}

interface Node {
  key: string; level: number; x: number; z: number; size: number;
  hMin: number; hMax: number;
  mesh?: THREE.Mesh; mat?: THREE.ShaderMaterial; coarse?: boolean;
  kids?: Node[];
}

interface Tile { tex: THREE.Texture | null; loading: boolean; used: number; mats: Set<THREE.ShaderMaterial> }

export class Ground {
  private roots: Node[] = [];
  private attrs: { pos: THREE.BufferAttribute; skirt: THREE.BufferAttribute; index: THREE.BufferAttribute };
  /** hrubšia mriežka (polovica buniek) pre ďaleké uzly */
  private attrsC: { pos: THREE.BufferAttribute; skirt: THREE.BufferAttribute; index: THREE.BufferAttribute };
  /** ďalej ako coarse × veľkosť uzla sa kreslí hrubšia mriežka */
  coarse = 2;
  private base: THREE.ShaderMaterial;
  private group = new THREE.Group();
  private tiles = new Map<string, Tile>();
  private frame = 0;
  private visible: Node[] = [];
  private loader = new THREE.ImageBitmapLoader();
  /** koľko podrobných dlaždíc smie byť naraz v pamäti */
  maxTiles: number;
  /** násobok vzdialenosti, pri ktorej sa uzol delí (kvalita) */
  split = 1.5;
  /** do akej vzdialenosti sa používajú podrobné dlaždice ortofota */
  detailDist = 1400;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, mobile: boolean) {
    N = mobile ? 32 : 64;
    MAXL = mobile ? 4 : 3;
    this.maxTiles = mobile ? 24 : 64;
    if (mobile) { this.split = 1.25; this.detailDist = 600; }
    this.loader.setOptions({ imageOrientation: 'from-image' });
    // --- výšky na GPU ---
    const hd = new Uint8Array(HNX * HNZ * 2);
    for (let i = 0; i < HNX * HNZ; i++) { hd[i * 2] = HQ[i] >> 8; hd[i * 2 + 1] = HQ[i] & 255; }
    const ht = new THREE.DataTexture(hd, HNX, HNZ, THREE.RGFormat, THREE.UnsignedByteType);
    ht.minFilter = ht.magFilter = THREE.NearestFilter;
    ht.generateMipmaps = false;
    ht.unpackAlignment = 1;
    ht.needsUpdate = true;
    // --- normály (10 m) ---
    const NS = 2, nx = Math.floor((HNX - 1) / NS) + 1, nz = Math.floor((HNZ - 1) / NS) + 1;
    const nd = new Uint8Array(nx * nz * 2);
    const H = (i: number, j: number) => HQ[Math.min(HNZ - 1, Math.max(0, j)) * HNX + Math.min(HNX - 1, Math.max(0, i))] / 20;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const I = i * NS, J = j * NS;
        const dx = (H(I + NS, J) - H(I - NS, J)) / (2 * NS * HS), dz = (H(I, J + NS) - H(I, J - NS)) / (2 * NS * HS);
        const l = Math.hypot(dx, 1, dz);
        nd[(j * nx + i) * 2] = Math.round(((-dx / l) * 0.5 + 0.5) * 255);
        nd[(j * nx + i) * 2 + 1] = Math.round(((-dz / l) * 0.5 + 0.5) * 255);
      }
    const nt = new THREE.DataTexture(nd, nx, nz, THREE.RGFormat, THREE.UnsignedByteType);
    nt.minFilter = THREE.LinearMipmapLinearFilter; nt.magFilter = THREE.LinearFilter;
    nt.wrapS = nt.wrapT = THREE.ClampToEdgeWrapping;
    nt.generateMipmaps = true; nt.flipY = false;
    nt.unpackAlignment = 1;
    nt.needsUpdate = true;
    // --- ortofoto celého územia ---
    const ot = new THREE.TextureLoader().load(orthoUrl);
    ot.colorSpace = THREE.SRGBColorSpace;
    ot.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    ot.wrapS = ot.wrapT = THREE.ClampToEdgeWrapping;
    ot.flipY = false;
    const mk = maskTexture();
    const W = (HNX - 1) * HS, Hh = (HNZ - 1) * HS;
    this.base = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: {
        uL: shared.uL, uSun: shared.uSun, uSkyAmb: shared.uSkyAmb, uGroundAmb: shared.uGroundAmb,
        ...FOG_U, uClipY: shared.uClipY, uZen: shared.uZen, uCover: shared.uCover,
        uEnvSh: shared.uEnvSh, uEnvShM: shared.uEnvShM, uEnvShOn: shared.uEnvShOn, uEnvShTexel: shared.uEnvShTexel,
        uWL: { value: WL }, uDF: { value: 1400 },
        uMask: { value: mk }, uMB: { value: new THREE.Vector4(GX0 - MS * 0.5, GZ0 - MS * 0.5, MX * MS, MZ * MS) },
        uH: { value: ht }, uNrm: { value: nt }, uOrtho: { value: ot }, uDet: { value: ot },
        uHB: { value: new THREE.Vector4(GX0, GZ0, HS, 0) },
        uHN: { value: new THREE.Vector2(HNX, HNZ) },
        uOB: { value: new THREE.Vector4(GX0, GZ0, W, Hh) },
        uDB: { value: new THREE.Vector4(0, 0, 1, 0) },
        uStep: { value: 40 },
        uForest: FOREST.tex, uFNear: FOREST.near, uGrass: { value: rep(grassUrl, false) }, uFloor: { value: rep(floorUrl, true) },
        uShore: { value: rep(shoreUrl, false) }, uPav: { value: rep(pavedUrl, false) }, uNearW: { value: nearWaterTexture() }, uShoreD: { value: mobile ? 200 : 320 }, uWindT: shared.uWindT,
        uCan: CANOPY.tex, uCanB: CANOPY.b,
      },
    });
    // --- spoločná mriežka (jednotkový štvorec) so sukňou ---
    this.attrs = gridAttrs(N);
    this.attrsC = gridAttrs(N / 2);
    for (let z = 0; z < Hh; z += ROOT) for (let x = 0; x < W; x += ROOT) this.roots.push(this.node(0, GX0 + x, GZ0 + z));
    scene.add(this.group);
  }

  private node(level: number, x: number, z: number): Node {
    const size = ROOT / (1 << level);
    // rozsah výšok (na hrubej vzorke, s rezervou)
    let lo = 1e9, hi = -1e9;
    const st = Math.max(1, Math.round(size / HS / 32));
    const i0 = Math.round((x - GX0) / HS), j0 = Math.round((z - GZ0) / HS), n = Math.round(size / HS);
    for (let j = j0; j <= j0 + n; j += st)
      for (let i = i0; i <= i0 + n; i += st) {
        if (i >= HNX || j >= HNZ) continue;
        const h = HQ[j * HNX + i];
        if (h < lo) lo = h;
        if (h > hi) hi = h;
      }
    if (lo > hi) lo = hi = 0;
    const s = size / N;
    return { key: level + '_' + x + '_' + z, level, x, z, size, hMin: 400 + lo / 20 - s * 1.5 - 4, hMax: 400 + hi / 20 + 4 };
  }

  private meshOf(nd: Node, coarse: boolean): THREE.Mesh {
    if (nd.mesh) {
      if (nd.coarse !== coarse) {
        const at = coarse ? this.attrsC : this.attrs, g = nd.mesh.geometry;
        g.setAttribute('position', at.pos);
        g.setAttribute('skirt', at.skirt);
        g.setIndex(at.index);
        nd.mat!.uniforms.uStep.value = nd.size / (coarse ? N / 2 : N);
        nd.coarse = coarse;
      }
      return nd.mesh;
    }
    const at = coarse ? this.attrsC : this.attrs;
    nd.coarse = coarse;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', at.pos);
    g.setAttribute('skirt', at.skirt);
    g.setIndex(at.index);
    // obal v lokálnych súradniciach (mierka uzla je v matici)
    const hc = (nd.hMin + nd.hMax) / 2, hh = (nd.hMax - nd.hMin) / 2;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, hc / nd.size, 0.5), Math.hypot(0.5, 0.5, hh / nd.size));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, nd.hMin / nd.size, 0), new THREE.Vector3(1, nd.hMax / nd.size, 1));
    // vlastné len uStep, uDet a uDB; ostatné (textúry, svetlo) sú spoločné objekty – clone() by textúry skopíroval
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: {
        ...this.base.uniforms,
        uDet: { value: this.base.uniforms.uOrtho.value },
        uDB: { value: new THREE.Vector4(0, 0, 1, 0) },
        uStep: { value: nd.size / (coarse ? N / 2 : N) },
      },
    });
    const m = new THREE.Mesh(g, mat);
    m.position.set(nd.x, 0, nd.z);
    m.scale.set(nd.size, nd.size, nd.size);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    m.updateMatrixWorld();
    this.group.add(m);
    nd.mesh = m;
    nd.mat = mat;
    return m;
  }

  /** podrobná dlaždica pre uzol (len ak existuje a uzol je dosť blízko) */
  private detail(nd: Node, d: number) {
    const mat = nd.mat!;
    if (nd.level < 2 || d > this.detailDist) { mat.uniforms.uDB.value.w = 0; return; }
    const ti = Math.floor((nd.x - GX0 + 1) / TILE), tj = Math.floor((nd.z - GZ0 + 1) / TILE), key = ti + '_' + tj;
    const url = detailUrl.get(key);
    if (!url) { mat.uniforms.uDB.value.w = 0; return; }
    let t = this.tiles.get(key);
    if (!t) {
      t = { tex: null, loading: true, used: this.frame, mats: new Set() };
      this.tiles.set(key, t);
      const tt = t;
      this.loader.load(url, (bmp) => {
        const tex = new THREE.Texture(bmp as unknown as HTMLImageElement);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = 4;
        tex.flipY = false;
        tex.needsUpdate = true;
        tt.tex = tex; tt.loading = false;
      }, undefined, () => { tt.loading = false; });
    }
    t.used = this.frame;
    t.mats.add(mat);
    if (t.tex) {
      mat.uniforms.uDet.value = t.tex;
      mat.uniforms.uDB.value.set(GX0 + ti * TILE, GZ0 + tj * TILE, TILE, 1);
    } else mat.uniforms.uDB.value.w = 0;
  }

  update(cam: number[]): void {
    this.frame++;
    this.base.uniforms.uDF.value = this.detailDist;
    for (const nd of this.visible) nd.mesh!.visible = false;
    this.visible.length = 0;
    const walk = (nd: Node) => {
      const cx = Math.max(nd.x, Math.min(nd.x + nd.size, cam[0])), cz = Math.max(nd.z, Math.min(nd.z + nd.size, cam[2]));
      const cy = Math.max(nd.hMin, Math.min(nd.hMax, cam[1]));
      const d = Math.hypot(cx - cam[0], cy - cam[1], cz - cam[2]);
      // posledná úroveň (len mobil) iba blízko kamery
      if (nd.level < MAXL && d < nd.size * (nd.level < 3 ? this.split : 0.5)) {
        if (!nd.kids) {
          const h = nd.size / 2, l = nd.level + 1;
          nd.kids = [this.node(l, nd.x, nd.z), this.node(l, nd.x + h, nd.z), this.node(l, nd.x, nd.z + h), this.node(l, nd.x + h, nd.z + h)]
            .filter((k) => k.x < GX0 + (HNX - 1) * HS && k.z < GZ0 + (HNZ - 1) * HS);
        }
        for (const k of nd.kids) walk(k);
        return;
      }
      const m = this.meshOf(nd, d > nd.size * this.coarse);
      m.visible = true;
      this.detail(nd, d);
      this.visible.push(nd);
    };
    for (const r of this.roots) walk(r);
    // uvoľniť najdlhšie nepoužité dlaždice
    if (this.tiles.size > this.maxTiles) {
      const old = [...this.tiles.entries()].filter(([, t]) => t.used < this.frame && !t.loading).sort((a, b) => a[1].used - b[1].used);
      for (let k = 0; k < old.length && this.tiles.size > this.maxTiles; k++) {
        const [key, t] = old[k];
        for (const m of t.mats) if (m.uniforms.uDet.value === t.tex) { m.uniforms.uDet.value = this.base.uniforms.uOrtho.value; m.uniforms.uDB.value.w = 0; }
        if (t.tex) { (t.tex.image as ImageBitmap).close?.(); t.tex.dispose(); }
        this.tiles.delete(key);
      }
    }
  }
}
