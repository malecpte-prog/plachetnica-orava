import * as THREE from 'three';
import { shared } from '../core/materials';
import { G } from '../game/state';
import { W } from '../game/waves';
import { GX0, GX1, GZ0, GZ1, MS, MX, MZ, WL, maskImage } from './data';

// Vlnenie – musí sedieť s waveH() v game/waves.ts
const WAVE = /* glsl */ `
uniform float uT; uniform float uA; uniform float uLam; uniform vec2 uWd;
vec2 rot(vec2 d,float a){float c=cos(a),s=sin(a);return vec2(c*d.x-s*d.y,s*d.x+c*d.y);}
vec3 wv(vec2 p,vec2 d,float lam,float A,float ph){float k=6.2831853/lam;float w=sqrt(9.81*k);float a=dot(d,p)*k-w*uT+ph;return vec3(A*sin(a),A*k*cos(a)*d);}
vec3 waves(vec2 p){vec3 s=wv(p,uWd,7.0*uLam,uA*.45,0.0);s+=wv(p,rot(uWd,.45),4.6*uLam,uA*.3,1.7);s+=wv(p,rot(uWd,-.6),3.1*uLam,uA*.18,4.1);s+=wv(p,rot(uWd,.95),2.2*uLam,uA*.1,2.6);return s;}
`;
const VS = /* glsl */ `
uniform float uNear; uniform vec3 uCen; uniform float uR;
varying vec3 vW; varying float vF;
${WAVE}
void main(){
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  float f = 0.0;
  if (uNear > 0.5) { float r = max(abs(w.x-uCen.x), abs(w.z-uCen.z)); f = 1.0 - smoothstep(uR*.62, uR*.92, r); w.y += waves(w.xz).x * f; }
  vW = w; vF = f;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FS = /* glsl */ `
varying vec3 vW; varying float vF;
uniform vec3 uL; uniform vec3 uFog; uniform vec2 uFogR; uniform sampler2D uMask; uniform vec4 uMB;
uniform float uNear; uniform vec3 uCen; uniform float uR; uniform vec3 uGust; uniform vec2 uWp;
${WAVE}
float gust(vec2 p){float s=dot(p,uWd)-uGust.x;float c=dot(p,uWp);return .5*sin(s*.006+sin(c*.004)*2.0)*sin(c*.005+1.3)+.5*sin(s*.011+c*.007+uGust.y);}
void main(){
  vec2 uv=(vW.xz-uMB.xy)/uMB.zw; vec4 m=texture2D(uMask,uv);
  if(m.r<.5||uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) discard;
  if(uNear<.5&&max(abs(vW.x-uCen.x),abs(vW.z-uCen.z))<uR*.9) discard;
  float dist=distance(vW,cameraPosition); float fd=1.0/(1.0+dist/90.0);
  vec3 w=waves(vW.xz); vec2 g=w.yz; if(uNear<.5) g*=1.0/(1.0+dist/250.0);
  float fd2=1.0/(1.0+dist/35.0);
  g+=wv(vW.xz,rot(uWd,.3),1.1,(uA*.05+.005),.5).yz*fd+wv(vW.xz,rot(uWd,-.7),.7,(uA*.03+.003),2.1).yz*fd2+wv(vW.xz,rot(uWd,1.3),.45,(uA*.018+.002),3.3).yz*fd2;
  float gu=gust(vW.xz); g*=1.0+.5*max(gu,0.0);
  vec3 n=normalize(vec3(-g.x,1.0,-g.y)); vec3 v=normalize(cameraPosition-vW);
  float fr=.03+.97*pow(1.0-max(dot(n,v),0.0),5.0);
  vec3 r=reflect(-v,n); vec3 sky=mix(vec3(.78,.86,.92),vec3(.36,.58,.84),clamp(r.y*2.2,0.0,1.0));
  vec3 base=mix(vec3(.16,.36,.34),vec3(.05,.17,.24),smoothstep(0.0,.18,m.g)); base*=1.0-.22*max(gu,0.0);
  vec3 col=mix(base,sky,clamp(fr*.9,0.0,1.0)); col+=pow(max(dot(r,uL),0.0),180.0)*vec3(1.0,.95,.82)*1.1;
  float f=clamp((dist-uFogR.x)/(uFogR.y-uFogR.x),0.0,1.0);
  gl_FragColor=vec4(mix(col,uFog,f),1.0);
}`;

const NR = 110, WR = 420;

export interface Water { update(cam: number[]): void; }

/** hladina: veľká plocha na diaľku + jemná mriežka s vlnami okolo kamery */
export function buildWater(scene: THREE.Scene): Water {
  const tex = new THREE.Texture(maskImage);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  const u = {
    ...shared,
    uT: { value: 0 }, uA: { value: 0 }, uLam: { value: 1 },
    uWd: { value: new THREE.Vector2(0, 1) }, uWp: { value: new THREE.Vector2(-1, 0) },
    uMask: { value: tex },
    uMB: { value: new THREE.Vector4(GX0 - MS * 0.5, GZ0 - MS * 0.5, MX * MS, MZ * MS) },
    uGust: { value: new THREE.Vector3() },
    uCen: { value: new THREE.Vector3() },
    uR: { value: WR },
  };
  const mk = (near: number) =>
    new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { ...u, uNear: { value: near } }, side: THREE.DoubleSide });

  const farG = new THREE.BufferGeometry();
  farG.setAttribute('position', new THREE.Float32BufferAttribute([GX0, WL, GZ0, GX1, WL, GZ0, GX1, WL, GZ1, GX0, WL, GZ0, GX1, WL, GZ1, GX0, WL, GZ1], 3));
  const far = new THREE.Mesh(farG, mk(0));
  far.frustumCulled = false;

  // mriežka hustejšia v strede (kubické rozloženie), posúva sa s kamerou
  const v: number[] = [], ix: number[] = [];
  const s = (t: number) => WR * (0.32 * t + 0.68 * t * t * t);
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NR; i++) v.push(s((i / NR) * 2 - 1), 0, s((j / NR) * 2 - 1));
  for (let j = 0; j < NR; j++)
    for (let i = 0; i < NR; i++) {
      const a = j * (NR + 1) + i, b = a + 1, c = a + NR + 1, d = c + 1;
      ix.push(a, b, c, b, d, c);
    }
  const nearG = new THREE.BufferGeometry();
  nearG.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  nearG.setIndex(ix);
  const near = new THREE.Mesh(nearG, mk(1));
  near.frustumCulled = false;
  near.matrixAutoUpdate = false;
  scene.add(far, near);

  return {
    update(cam) {
      u.uT.value = W.time; u.uA.value = W.A; u.uLam.value = W.lam;
      u.uWd.value.set(W.dir[0], W.dir[1]);
      u.uWp.value.set(-W.dir[1], W.dir[0]);
      u.uGust.value.set(G.gustX, G.gustY, 0);
      const cs = ((WR * 2) / NR) * 0.5;
      const cx = Math.round(cam[0] / cs) * cs, cz = Math.round(cam[2] / cs) * cs;
      u.uCen.value.set(cx, WL, cz);
      near.matrix.makeTranslation(cx, WL, cz);
      near.matrixWorldNeedsUpdate = true;
    },
  };
}
