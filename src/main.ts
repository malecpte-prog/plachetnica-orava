import * as THREE from 'three';
import { FOG_COLOR, shared } from './core/materials';
import { add, clamp, lerp, lookR, mv3, rot3, type M3, type V3 } from './core/math';
import { physics } from './game/physics';
import { regUpdate } from './game/regatta';
import { B, G } from './game/state';
import { W, gustAt } from './game/waves';
import { audioVisibility, soundUpd } from './ui/audio';
import { $ } from './ui/dom';
import { hud, initHud } from './ui/hud';
import { initInput, keyControls } from './ui/input';
import { UI, layout } from './ui/layout';
import { msgUpdate, say, titleMsg } from './ui/messages';
import { buildBoat } from './world/boat';
import { WL, groundH, loadData } from './world/data';
import { buildLandmarks } from './world/landmarks';
import { buildSky } from './world/sky';
import { buildTerrain, updateTerrainLod } from './world/terrain';
import { buildFoamMap } from './world/foamMap';
import { buildWater } from './world/water';

// Zatiaľ zachovávame pôvodné farby 1:1 (vlastné shadery bez prevodu farebného priestoru).
THREE.ColorManagement.enabled = false;

const cv = $<HTMLCanvasElement>('gl');
const ov = $<HTMLCanvasElement>('ov');

async function main() {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  } catch {
    say('Toto zariadenie nepodporuje 3D grafiku (WebGL).', 0, true);
    return;
  }
  renderer.setClearColor(new THREE.Color(FOG_COLOR.x, FOG_COLOR.y, FOG_COLOR.z), 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  try {
    await loadData();
  } catch (e) {
    say('Chyba pri načítaní mapy.');
    console.error(e);
    return;
  }

  const scene = new THREE.Scene();
  // poradie stavby je dôležité: náhodné rozmiestnenie domov/krížov/oblakov ide z jedného generátora
  const chunks = buildTerrain(scene);
  buildLandmarks(scene);
  const sky = buildSky(scene);
  const foamMap = buildFoamMap(renderer);
  const water = buildWater(scene, foamMap);
  const boat = buildBoat(scene);
  initHud(ov);
  initInput(ov);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.4, 32000);
  camera.matrixAutoUpdate = false;
  const VP = new THREE.Matrix4();
  let cam: V3 = [0, 0, 0], camS: V3 | null = null;

  const project = (p: number[]): [number, number] | null => {
    const e = VP.elements, [x, y, z] = p;
    const cx = e[0] * x + e[4] * y + e[8] * z + e[12], cy = e[1] * x + e[5] * y + e[9] * z + e[13], cw = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (cw <= 0.1) return null;
    return [((cx / cw) * 0.5 + 0.5) * UI.W, (1 - ((cy / cw) * 0.5 + 0.5)) * UI.H];
  };

  // odraz: scéna zrkadlená podľa hladiny, kreslená do textúry v polovičnom rozlíšení
  const reflRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false });
  const reflCam = new THREE.PerspectiveCamera();
  reflCam.matrixAutoUpdate = false;
  const mirror = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * WL, 0, 0, 1, 0, 0, 0, 0, 1);
  const bufSize = new THREE.Vector2();
  let reflScale = 0.5;

  let dprMax = 1.5;
  function resize() {
    UI.W = innerWidth;
    UI.H = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprMax));
    renderer.setSize(UI.W, UI.H, false);
    renderer.getDrawingBufferSize(bufSize);
    reflRT.setSize(Math.max(1, Math.round(bufSize.x * reflScale)), Math.max(1, Math.round(bufSize.y * reflScale)));
    UI.dprO = Math.min(devicePixelRatio || 1, 2);
    ov.width = Math.round(UI.W * UI.dprO);
    ov.height = Math.round(UI.H * UI.dprO);
    layout();
  }
  addEventListener('resize', resize);
  resize();
  document.addEventListener('visibilitychange', () => audioVisibility(document.hidden));

  function update(dt: number) {
    G.st += dt;
    G.simT += dt;
    msgUpdate(dt);
    // vietor sa pomaly stáča a pulzuje v nárazoch
    G.TW.dir = G.windDirBase + 7 * Math.sin(G.simT / 97) + 4 * Math.sin(G.simT / 31 + 1);
    const th = (G.TW.dir * Math.PI) / 180;
    W.dir = [-Math.sin(th), Math.cos(th)];
    G.gustX += G.TW.spd * 0.7 * dt;
    G.gustY += dt * 0.05;
    const g = gustAt(B.x, B.z, G.gustX, G.gustY);
    G.TW.spd += (G.windBase * (1 + 0.22 * g) - G.TW.spd) * Math.min(1, dt * 0.8);
    W.A += (clamp(0.0034 * G.windBase * G.windBase, 0.025, 0.32) - W.A) * Math.min(1, dt * 0.3);
    W.lam = 0.65 + 0.07 * G.windBase;
    W.time += dt;
    if (G.change > 0) {
      const p = G.change;
      G.change -= dt;
      if (p > 4 && G.change <= 4) G.headsail = G.headsail === 'jib' ? 'spi' : 'jib';
      if (G.change <= 0) {
        G.change = 0;
        say(G.headsail === 'spi' ? 'Spinaker je hore.' : 'Kosatka je hore.', 2);
      }
    }
    if (G.state !== 'title') {
      keyControls(dt);
      physics(dt);
      regUpdate(dt);
    }
    soundUpd();
  }

  let frameDt = 0;
  function render() {
    boat.update();
    const bp = boat.boatPos();
    let Rc: M3;
    if (G.camMode === 1) {
      // z paluby
      const BR = boat.boatR();
      cam = add(bp, mv3(BR, [0.4, 2.15, 3.3]));
      Rc = rot3(-B.hdg + G.camYaw, -0.05 + B.pitch * 0.8, -(B.heel + B.rollW) * 0.8);
    } else {
      const dist = G.camMode === 2 ? 70 : 24, pt = G.camMode === 2 ? Math.max(0.6, G.camPitch) : G.camPitch, ya = B.hdg + G.camYaw;
      const tgt = add(bp, [0, G.camMode === 2 ? 0 : 3.2, 0]);
      let p: V3 = [tgt[0] - Math.sin(ya) * Math.cos(pt) * dist, tgt[1] + Math.sin(pt) * dist, tgt[2] + Math.cos(ya) * Math.cos(pt) * dist];
      if (!camS) camS = p;
      else camS = [lerp(camS[0], p[0], 0.12), lerp(camS[1], p[1], 0.12), lerp(camS[2], p[2], 0.12)];
      p = camS;
      p[1] = Math.max(p[1], WL + 1.2, groundH(p[0], p[2]) + 2);
      cam = p;
      Rc = lookR(p, tgt);
    }
    // kamera: rotácia Rc + poloha cam
    camera.matrix.set(Rc[0], Rc[1], Rc[2], cam[0], Rc[3], Rc[4], Rc[5], cam[1], Rc[6], Rc[7], Rc[8], cam[2], 0, 0, 0, 1);
    camera.matrixWorldNeedsUpdate = true;
    camera.fov = ((UI.W > UI.H ? 0.95 : 1.2) * 180) / Math.PI;
    camera.aspect = UI.W / UI.H;
    camera.updateProjectionMatrix();
    // horizont posunutý nahor, aby loď nebola schovaná za prístrojmi
    camera.projectionMatrix.elements[9] = -((UI.panelH * 0.45) / UI.H);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    updateTerrainLod(chunks, cam, G.qK);
    foamMap.update(renderer, frameDt);

    // 1) odraz
    if (G.reflect) {
      reflCam.matrix.multiplyMatrices(mirror, camera.matrix);
      reflCam.matrixWorldNeedsUpdate = true;
      reflCam.projectionMatrix.copy(camera.projectionMatrix);
      reflCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      reflCam.updateMatrixWorld(true);
      for (const m of water.meshes) m.visible = false;
      sky.update([cam[0], 2 * WL - cam[1], cam[2]]);
      shared.uClipY.value = WL - 0.05;
      renderer.setRenderTarget(reflRT);
      renderer.render(scene, reflCam);
      renderer.setRenderTarget(null);
      shared.uClipY.value = -1e9;
      for (const m of water.meshes) m.visible = true;
    }

    // 2) hlavný obraz
    sky.update(cam);
    water.update(cam, G.reflect ? reflRT.texture : null, bufSize);
    renderer.render(scene, camera);
    hud(project);
  }

  // ladenie: ?debug v adrese sprístupní stav hry v konzole (window.orava)
  if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { orava: unknown }).orava = { B, G };

  titleMsg();
  let last = performance.now(), pA = 0, pN = 0, lowQ = false, wasP = false;
  renderer.setAnimationLoop((now: number) => {
    const rdt = (now - last) / 1000, dt = Math.min(0.05, rdt);
    last = now;
    // automatické zníženie kvality na slabých zariadeniach
    if (!lowQ && rdt < 1) {
      pA += rdt;
      pN++;
      if (pN >= 90) {
        if (pA / pN > 0.04) { lowQ = true; G.qK = 0.6; dprMax = 1; reflScale = 0.35; resize(); }
        pA = 0;
        pN = 0;
      }
    }
    const portrait = UI.H > UI.W * 1.05;
    if (portrait) {
      if (!wasP) { wasP = true; say('Otoč telefón na šírku', 0); }
    } else {
      if (wasP) { wasP = false; if (G.state === 'title') titleMsg(); else say(''); }
      update(dt);
    }
    frameDt = dt;
    render();
  });
}

main();
