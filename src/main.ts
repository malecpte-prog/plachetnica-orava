import { DEV, devBoard, devPlaces, teleport } from './game/dev';
import * as THREE from 'three';
import type { BoatType } from './game/boats';
import { sideShot } from './render/sideShot';
import { LIGHT, shared } from './core/materials';
import { add, clamp, lookR, mv3, wrapA, rot3, type M3, type V3 } from './core/math';
import { fleetCollide, idlePhysics, physics, setOnTied, polarSpeed } from './game/physics';
import { tour, tourTied, tourUpdate } from './game/tour';
import { PIERS, findBerth, moorNow } from './game/harbors';
import { allRivals, reg, regUpdate } from './game/regatta';
import { B, FOOT, G, KOTVISKO, dropAnchor, fleet, makeBoat, onBoatSwitch, setActive, type Boat } from './game/state';
import { W, sigHeight } from './game/waves';
import { windAt, windUpdate, type WindPt } from './game/wind';
import { createOceanFFT } from './ocean/fft';
import { buildOcean } from './ocean/ocean';
import type { SeaState } from './ocean/spectrum';
import { Pipeline, type Quality } from './render/pipeline';
import { BoatShadow, EnvShadow } from './render/shadow';
import { audioVisibility, soundDebug, soundUpd } from './ui/audio';
import { $ } from './ui/dom';
import { hud, initHud } from './ui/hud';
import { initInput, keyControls, refreshButtons, walkInput } from './ui/input';
import { endWalk, initWalk, walkCam, walkDbg, walkPose, walkUpdate } from './game/walk';
import { chooseBoat, openSetup } from './ui/menu';
import { UI, layout } from './ui/layout';
import { msgUpdate, say } from './ui/messages';
import { mainMenuLoading, pickFirstMode } from './ui/mainMenu';
import { buildBoatView, buildBuoys, type BoatView } from './world/boat';
import { LM, WL, depthAt, groundH, loadData, maskAt } from './world/data';
import { buildLandmarks } from './world/landmarks';
import { buildPiers } from './world/piers';
import { buildMoles } from './world/moles';
import { Shore } from './world/shore';
import { VIEW, loadPeople, peopleDbg, updatePeople } from './world/people';
import { loadBoatModels } from './world/boatModels';
import { pierPeople } from './world/crew';
import { RIG_DBG } from './world/carrackRig';
import { buildBridge } from './world/bridgeModel';
import { fuelTied } from './game/fuel';
import { buildSky } from './world/sky';
import { buildBuildings, updateBuildingsLod } from './world/buildings';
import { Trees } from './world/trees';
import { Ground } from './world/ground';
import { buildFoamMap } from './world/foamMap';
import { eggSink, eggUpdate } from './game/egg';
import { shipBoatFree, shipBoatInit, shipBoatLines, shipBoatUpdate, SB } from './game/shipBoat';
import { WX, weatherUpdate } from './game/weather';
import { BENCH, benchStats, benchText, type BenchResult, type BenchSeg } from './game/bench';
import { APP_VERSION } from './platform/update';
import { buildRain } from './world/rain';
import { CAR, careerLoad, careerSave, careerTied, careerUpdate, job, radio, towLine } from './game/career';
import { nav, setManual } from './game/nav';

// Lineárne HDR svetlo, na obrazovku cez ACES a sRGB.
THREE.ColorManagement.enabled = true;
const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

const cv = $<HTMLCanvasElement>('gl');
const ov = $<HTMLCanvasElement>('ov');

async function main() {
  // hlavné menu: svet sa načíta až po voľbe režimu
  const first = await pickFirstMode();
  await new Promise((r) => setTimeout(r, 30)); // nech sa ukáže „Načítavam…“
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: !MOBILE, powerPreference: 'high-performance' });
  } catch {
    say('Toto zariadenie nepodporuje 3D grafiku (WebGL).', 0, true);
    return;
  }
  renderer.setClearColor(new THREE.Color().setRGB(LIGHT.fog.x, LIGHT.fog.y, LIGHT.fog.z, THREE.LinearSRGBColorSpace), 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.55;

  try {
    await loadData();
  } catch (e) {
    say('Chyba pri načítaní mapy.');
    console.error(e);
    return;
  }

  const scene = new THREE.Scene();
  // poradie stavby je dôležité: náhodné rozmiestnenie krížov/oblakov ide z jedného generátora
  const ground = new Ground(scene, renderer, MOBILE);
  const [houses, trees] = await Promise.all([buildBuildings(scene), Trees.load(scene, MOBILE), loadPeople(), loadBoatModels()]);
  buildLandmarks(scene);
  const sky = buildSky(scene);
  const foamMap = buildFoamMap(renderer, MOBILE ? 4 : 8);
  const q: Quality = MOBILE ? { pixelRatio: Math.min(devicePixelRatio || 1, 1.5), reflScale: 0.4, msaa: 0 } : { pixelRatio: Math.min(devicePixelRatio || 1, 1.5), reflScale: 0.5, msaa: 4 };
  const pipe = new Pipeline(renderer, q);
  const sea = (): SeaState => {
    const th = (G.windDirBase * Math.PI) / 180;
    return { wind: G.windBase, windDir: Math.atan2(Math.cos(th), -Math.sin(th)), fetch: 6000, choppy: 0.9, scale: 1.2 };
  };
  const fft = createOceanFFT(renderer, MOBILE ? 128 : 256, sea());
  let seaWind = G.windBase, seaDir = G.windDirBase;
  W.comps = fft.components;
  W.A = sigHeight(W.comps) * 0.33;
  const ocean = buildOcean(scene, fft, foamMap, pipe);
  // štart: väčšina lodí priviazaná pri mólach, TP52 (veľký ponor) na kotve v zátoke, MP Orava v Prístave č. 1
  const views: BoatView[] = [];
  KOTVISKO.forEach((k, i) => {
    const hdg = (G.TW.dir * Math.PI) / 180 + (i % 2 ? 0.15 : -0.1);
    const b = i === 0 ? B : makeBoat(k.type, k.x, k.z, hdg);
    b.x = k.x; b.z = k.z; b.hdg = hdg;
    if (k.pier === undefined || !moorNow(b, k.pier, k.s ?? 0.5, fleet, k.side ?? 1)) dropAnchor(b);
    b.sailUp = b.mainUp = b.headUp = 0;
    b.secret = !!k.secret;
    b.hidden = !!k.hidden;
    b.npc = !!k.npc;
    fleet.push(b);
    views.push(buildBoatView(scene, b));
  });
  const buoys = buildBuoys(scene);
  const rain = buildRain(scene, MOBILE);
  const clear = new THREE.Color();
  // vlečné lano (záchrana v kariére)
  // + laná člna Santa Márie (vlečné, kotevné)
  const ropeMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0.9, 0.75, 0.3) });
  const ropes = [0, 1, 2].map(() => {
    const l = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3)), ropeMat);
    l.frustumCulled = false;
    scene.add(l);
    return l;
  });
  shipBoatInit();
  buildPiers(scene);
  buildMoles(scene);
  const shore = new Shore(scene, MOBILE);
  const pierFolk = pierPeople(scene);
  initWalk(scene);
  onBoatSwitch(endWalk);
  buildBridge(scene);
  setOnTied(tourTied);
  setOnTied(careerTied);
  setOnTied(fuelTied);
  careerLoad();
  const activeView = () => views.find((v) => v.boat === B)!;
  const shadow = new BoatShadow(MOBILE ? 1024 : 2048);
  // tiene budov, hrádze a pomníkov okolo kamery (prekresľuje sa len pri posune kamery / pohybe slnka)
  const envSh = MOBILE ? new EnvShadow(1024, 110) : new EnvShadow(2048, 180);
  initHud(ov);
  initInput(ov);
  mainMenuLoading('Hotovo');

  const camera = new THREE.PerspectiveCamera(60, 1, 0.4, 32000);
  camera.matrixAutoUpdate = false;
  const VP = new THREE.Matrix4();
  let cam: V3 = [0, 0, 0], camS: { x: number; z: number; y: number; h: number } | null = null;

  const project = (p: number[]): [number, number] | null => {
    const e = VP.elements, [x, y, z] = p;
    const cx = e[0] * x + e[4] * y + e[8] * z + e[12], cy = e[1] * x + e[5] * y + e[9] * z + e[13], cw = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (cw <= 0.1) return null;
    return [((cx / cw) * 0.5 + 0.5) * UI.W, (1 - ((cy / cw) * 0.5 + 0.5)) * UI.H];
  };

  function resize() {
    UI.W = innerWidth;
    UI.H = innerHeight;
    pipe.resize(UI.W, UI.H);
    UI.dprO = Math.min(devicePixelRatio || 1, 2);
    ov.width = Math.round(UI.W * UI.dprO);
    ov.height = Math.round(UI.H * UI.dprO);
    layout();
  }
  addEventListener('resize', resize);
  onBoatSwitch(layout);
  resize();
  document.addEventListener('visibilitychange', () => { audioVisibility(document.hidden); if (document.hidden) saveNow(); });
  // kariéra: uložiť polohu pri zavretí / prepnutí aplikácie (pokračuje sa tam, kde hráč skončil)
  function saveNow() { if (G.mode === 'career' && (G.state === 'sail' || G.paused)) careerSave(); }
  addEventListener('pagehide', saveNow);
  addEventListener('beforeunload', saveNow);

  const wpt: WindPt = { dir: 0, spd: 0, gust: 0, shelter: 1 };
  function update(dt: number) {
    G.st += dt;
    G.simT += dt;
    msgUpdate(dt);
    weatherUpdate(dt);
    // vietor: otáčanie, nárazy a závetrie; G.TW = vietor pri hráčovej lodi (prístroje, zvuk, pena)
    windUpdate(dt);
    const wp = windAt(B.x, B.z, wpt);
    {
      // stromy sa kývu podľa vetra pri lodi (smer po vetre, rýchlosť aspoň ~70 % základného vetra)
      const wr = (G.TW.dir * Math.PI) / 180, wu = shared.uWindT.value;
      wu.set(-Math.sin(wr), Math.cos(wr), Math.max(G.TW.spd, G.windBase * 0.7), W.time);
    }
    G.TW.dir += wrapA(((wp.dir - G.TW.dir) * Math.PI) / 180) * (180 / Math.PI) * Math.min(1, dt * 2);
    G.TW.spd += (wp.spd - G.TW.spd) * Math.min(1, dt * 2);
    G.gust = wp.gust;
    G.shelter = wp.shelter;
    const th = (G.TW.dir * Math.PI) / 180;
    W.dir = [-Math.sin(th), Math.cos(th)];
    // zmena sily/smeru vetra → nové spektrum vĺn (na GPU sa plynulo prelína)
    if (G.windBase !== seaWind || G.windDirBase !== seaDir) {
      seaWind = G.windBase;
      seaDir = G.windDirBase;
      fft.setSea(sea());
      W.comps = fft.components;
    }
    W.A += (sigHeight(W.comps) * 0.33 - W.A) * Math.min(1, dt * 0.3);
    W.time += dt;
    if (B.change > 0) {
      const p = B.change;
      B.change -= dt;
      if (p > 4 && B.change <= 4) B.headsail = B.headsail === 'jib' ? 'spi' : 'jib';
      if (B.change <= 0) {
        B.change = 0;
        say(B.headsail === 'spi' ? (B.type === 'tp52' ? 'Genaker je hore.' : 'Spinaker je hore.') : 'Kosatka je hore.', 2);
      }
    }
    const play = G.state !== 'title';
    if (play) { regUpdate(dt); tourUpdate(dt); careerUpdate(dt); }
    for (const b of fleet) {
      if (b === B && play) {
        if (!FOOT.on) keyControls(dt);
        physics(B, dt);
      } else if (!b.hidden && !b.npc && !b.carried) {
        // Santa María na lane / kotve z člna a čln pri nej sa hýbu aj bez hráča
        if (shipBoatFree(b)) physics(b, dt); else idlePhysics(b, dt);
      }
    }
    if (play) { shipBoatUpdate(dt); fleetCollide(dt); eggUpdate(dt); }
    // hráč pešo (vystúpil na mólo)
    if (play && FOOT.on) { const w = walkInput(); walkUpdate(dt, w.x, w.y, w.run); }
    // súperi v regate
    if (play && reg.on) for (const r of reg.racers) if (!r.me) physics(r.b, dt);
    soundUpd();
    refreshButtons();
  }

  /** ladenie: vzdialenosť kamery (window.orava.dbg.dist) */
  /** ladenie: dbg.cam = { p: poloha kamery, t: bod, kam sa pozerá } – voľná kamera pre zábery */
  const dbg: { dist?: number; level?: (l: number) => void; sim?: (s: number) => void; cam?: { p: V3; t: V3 }; bench?: () => void } = {};
  let frameDt = 0;
  // 3D modely súperov: stavajú sa pri prvej regate, mimo regaty sú skryté
  const rivalViews = new Map<Boat, { g: THREE.Group; v: BoatView }>();
  function rivals() {
    for (const b of allRivals()) {
      let rv = rivalViews.get(b);
      if (!rv) {
        const g = new THREE.Group();
        scene.add(g);
        rivalViews.set(b, (rv = { g, v: buildBoatView(g, b) }));
      }
      rv.g.visible = reg.on && reg.racers.some((r) => r.b === b);
      if (rv.g.visible) rv.v.update();
    }
  }
  function render() {
    VIEW.cam.set(cam[0], cam[1], cam[2]);
    for (const v of views) v.update();
    pierFolk();
    updatePeople(frameDt);
    walkPose();
    rivals();
    buoys();
    const boat = activeView(), bp = boat.boatPos();
    let Rc: M3;
    if (FOOT.on) {
      // pešo: kamera za postavou (alebo z očí / zhora)
      const wc = walkCam(G.camZoom[G.camMode]);
      cam = wc.p;
      Rc = wc.R;
      camS = null;
    } else if (G.camMode === 1) {
      // z paluby
      const BR = boat.boatR();
      cam = add(bp, mv3(BR, B.def.eye));
      Rc = rot3(-B.hdg + G.camYaw, -0.05 + (B.pitch + B.trim) * 0.8, -(B.heel + B.rollW) * 0.8);
    } else {
      // kamera za loďou: vodorovne ide presne s loďou (bez oneskorenia, ktoré pri rýchlej jazde trhalo obraz),
      // výška a smer sa vyhladzujú – krajina stojí, loď sa v zábere mierne hojdá a stáča
      const dist = dbg.dist ?? (G.camMode === 2 ? 70 : B.def.camDist) * G.camZoom[G.camMode], pt = G.camPitch;
      const kd = (tau: number) => 1 - Math.exp(-frameDt / tau);
      if (!camS || Math.hypot(camS.x - bp[0], camS.z - bp[2]) > 300) camS = { x: bp[0], z: bp[2], y: bp[1], h: B.hdg }; // po presune lode kamera skočí
      camS.x = bp[0]; camS.z = bp[2];
      camS.y += (bp[1] - camS.y) * kd(1.5);
      camS.h += wrapA(B.hdg - camS.h) * kd(0.45);
      const ya = camS.h + G.camYaw;
      const tgt: V3 = [bp[0], camS.y + (G.camMode === 2 ? 0 : B.def.camDist * 0.13), bp[2]];
      const p: V3 = [tgt[0] - Math.sin(ya) * Math.cos(pt) * dist, tgt[1] + Math.sin(pt) * dist, tgt[2] + Math.cos(ya) * Math.cos(pt) * dist];
      p[1] = Math.max(p[1], WL + 1.2, groundH(p[0], p[2]) + 2);
      cam = p;
      Rc = lookR(p, tgt);
    }
    if (dbg.cam) { cam = dbg.cam.p; Rc = lookR(cam, dbg.cam.t); }
    // kamera: rotácia Rc + poloha cam
    camera.matrix.set(Rc[0], Rc[1], Rc[2], cam[0], Rc[3], Rc[4], Rc[5], cam[1], Rc[6], Rc[7], Rc[8], cam[2], 0, 0, 0, 1);
    camera.matrixWorldNeedsUpdate = true;
    camera.fov = ((UI.W > UI.H ? 0.95 : 1.2) * 180) / Math.PI;
    camera.aspect = UI.W / UI.H;
    camera.updateProjectionMatrix();
    // horizont posunutý nahor, aby loď nebola schovaná za prístrojmi
    camera.projectionMatrix.elements[9] = FOOT.on ? 0 : -((UI.panelH * 0.45) / UI.H);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    updateBuildingsLod(houses, cam, G.qK);
    trees.update(cam, G.qK);
    trees.canopy(renderer, cam);
    shore.update(cam, G.qK);
    ground.update(cam);
    foamMap.update(renderer, frameDt, reg.on ? [...fleet, ...reg.racers.map((r) => r.b).filter((b) => !fleet.includes(b))] : fleet);
    fft.update(renderer, W.time, frameDt);
    ocean.update(cam, camera, W.time);
    const big = FOOT.on ? 0 : B.type === 'orava' ? 2 : B.type === 'tp52' ? 1 : 0;
    shadow.setRadius([16, 27, 32][big]);
    // tieň lode / pešo tieň postavy (a blízkych lodí pri móle)
    shadow.render(renderer, scene, FOOT.on ? [FOOT.x, FOOT.y + 3, FOOT.z] : [bp[0], bp[1] + [4, 8, 6][big], bp[2]]);
    envSh.on = LEVELS[qLvl].refl > 0;
    envSh.update(renderer, scene, cam, WL);
    pipe.reflect = G.reflect && LEVELS[qLvl].refl > 0;
    const tl = towLine(), lines = tl ? [tl, ...shipBoatLines()] : shipBoatLines();
    ropes.forEach((r, k) => {
      const ln = lines[k];
      r.visible = !!ln;
      if (!ln) return;
      const a = r.geometry.attributes.position as THREE.BufferAttribute, [p0, p1] = ln, L = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        a.setXYZ(i, p0[0] + (p1[0] - p0[0]) * t, WL + p0[1] + (p1[1] - p0[1]) * t - Math.sin(t * Math.PI) * Math.min(0.8, L * 0.05), p0[2] + (p1[2] - p0[2]) * t);
      }
      a.needsUpdate = true;
    });
    rain(cam, frameDt, [W.dir[0] * G.TW.spd, W.dir[1] * G.TW.spd]);
    renderer.setClearColor(clear.setRGB(LIGHT.fog.x, LIGHT.fog.y, LIGHT.fog.z, THREE.LinearSRGBColorSpace), 1);
    sky.update(cam, W.time);
    pipe.render(
      scene,
      camera,
      () => { sky.update([cam[0], 2 * WL - cam[1], cam[2]], W.time); trees.apply(true); },
      () => { sky.update(cam, W.time); trees.apply(false); },
    );
    hud(project);
  }

  // ladenie: ?debug v adrese sprístupní stav hry v konzole (window.orava)
  if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { orava: unknown }).orava = { get B() { return B; }, fleet, setActive, G, FOOT, walk: walkDbg, rig: RIG_DBG, sb: SB, ocean: ocean.uniforms, renderer, ground, dbg, trees, reg, tour, car: CAR, job, radio, wx: WX, nav, setManual, snd: soundDebug, eggSink, depthAt, maskAt, groundH, harb: { findBerth, moorNow, PIERS }, polarSpeed, people: peopleDbg, choose: chooseBoat, dev: { DEV, teleport, devBoard, devPlaces, side: (t: BoatType, w?: number, h?: number) => sideShot(renderer, t, w, h) }, scene };

  openSetup(first);
  let last = performance.now(), pA = 0, pN = 0, wasP = false;
  // automatická kvalita: keď snímky trvajú dlho, postupne znižujeme rozlíšenie, odraz a dohľad
  const dpr = devicePixelRatio || 1;
  // rozlíšenie podľa voľby kvality v menu (G.quality): pri „Ostrosť“ sa rozlíšenie nikdy neznižuje (šetrí sa na odraze a dohľade),
  // pri „Vyvážená“ nikdy pod rozlíšenie obrazovky, pri „Plynulosť“ až na 0,7×
  const BASE = [
    { pr: 1.5, refl: 0.5, qK: 1, split: 1.5 },
    { pr: 1.25, refl: 0.45, qK: 0.85, split: 1.4 },
    { pr: 1, refl: 0.4, qK: 0.7, split: 1.3 },
    { pr: 0.85, refl: 0.33, qK: 0.6, split: 1.15 },
    { pr: 0.7, refl: 0.28, qK: 0.5, split: 1.05 },
    // slabý tablet: nízke rozlíšenie, bez odrazovej textúry (voda odráža len oblohu), bez žiary, redší les
    { pr: 0.6, refl: 0, qK: 0.4, split: 1 },
  ];
  const prOf = (pr: number) => {
    if (G.quality === 'sharp') return Math.min(dpr, 2);
    if (G.quality === 'low') return Math.min(dpr, pr);
    const p = Math.min(dpr, MOBILE ? Math.min(pr, 1.5) : pr);
    return G.quality === 'balanced' ? Math.max(p, Math.min(dpr, 1)) : p;
  };
  let qLvl = 0, qMode = G.quality;
  const setLevel = (l: number) => {
    qLvl = l;
    const L = BASE[l];
    G.qK = L.qK;
    ground.split = MOBILE ? Math.min(1.25, L.split) : L.split;
    pipe.setQuality({ pixelRatio: prOf(L.pr), reflScale: Math.max(L.refl, 0.1), msaa: q.msaa, bloom: l <= 2 });
    resize();
  };
  const LEVELS = BASE;
  const startLvl = () => (G.quality === 'low' ? BASE.length - 1 : MOBILE && G.quality !== 'sharp' ? 1 : 0);
  // najnižšiu úroveň (bez odrazov) zapne automatika len na mobile a pri „Plynulosť“; „Slabé zariadenie“ ňou začína
  const maxAuto = () => LEVELS.length - (MOBILE || G.quality === 'smooth' || G.quality === 'low' ? 1 : 2);
  setLevel(startLvl());
  dbg.level = (l: number) => setLevel(l);
  /** ladenie: preskoč čas simulácie (bez kreslenia) */
  dbg.sim = (s: number) => { for (let i = 0; i < s * 30; i++) update(1 / 30); };
  // --- test výkonu (bench.ts): pevná trasa kamery, jasné poludnie, meranie času snímky ---
  type Seg = { name: string; at: (t: number) => { p: V3; t: V3 } };
  let bench: { segs: Seg[]; i: number; t: number; ft: number[]; out: BenchSeg[]; save: { set: typeof WX.set; cur: typeof WX.cur; timeSet: number; hour: number; cloud: number } } | null = null;
  const SEG_T = 7, WARM = 1.5;
  const waterNear = (x: number, z: number, r0: number): [number, number] => {
    for (let r = r0; r < 2500; r += 40)
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (maskAt(px, pz) > 0.9 && depthAt(px, pz) > 2) return [px, pz];
      }
    return [x, z];
  };
  BENCH.start = () => {
    if (bench) return;
    const [nx, nz] = LM.namTown, [ox, oz] = waterNear(nx, nz, 300);
    const [cx, cz] = LM.church, [wx, wz] = waterNear(cx, cz, 450);
    const y = WL + 3;
    const segs: Seg[] = [
      // otvorená voda: kamera sa otočí dookola (jazero, ostrov, brehy s lesom)
      { name: 'Otvorená voda', at: (t) => { const a = t * Math.PI * 2; return { p: [wx, y, wz], t: [wx + Math.cos(a) * 100, y - 2, wz + Math.sin(a) * 100] }; } },
      // Námestovo: pohľad z vody na mesto, pomalý posun pozdĺž brehu
      { name: 'Námestovo', at: (t) => { const dx = nx - ox, dz = nz - oz, L = Math.hypot(dx, dz) || 1, s = (t - 0.5) * 160; return { p: [ox - (dz / L) * s, y + 4, oz + (dx / L) * s], t: [nx, groundH(nx, nz) + 15, nz] }; } },
      // hrádza z jazera: priblíženie ku korune
      { name: 'Hrádza', at: (t) => ({ p: [500 + t * 10, y + 2, 3700 + t * 50], t: [512, 600, 3805] }) },
      // pod hrádzou: líce, priepady s vodou, elektráreň
      { name: 'Pod hrádzou', at: (t) => ({ p: [470 + t * 80, 598, 3905], t: [520, 592, 3815] }) },
    ];
    bench = { segs, i: 0, t: 0, ft: [], out: [], save: { set: WX.set, cur: WX.cur, timeSet: WX.timeSet, hour: WX.hour, cloud: WX.mix.cloud } };
    WX.set = 'clear'; WX.cur = 'clear'; WX.mix.cloud = 0; WX.mix.fog = 0; WX.mix.storm = 0; WX.timeSet = 12; WX.hour = 12;
    BENCH.running = true;
    say('Test výkonu beží (~' + segs.length * SEG_T + ' s)…', 3);
  };
  dbg.bench = () => BENCH.start?.();
  const benchStep = (rdt: number) => {
    const b = bench!;
    b.t += Math.min(rdt, 2);   // skutočný čas (aj na pomalom zariadení trvá test ~30 s)
    if (b.t > WARM && rdt < 2) b.ft.push(rdt * 1000);
    if (b.t >= SEG_T) {
      b.out.push(benchStats(b.segs[b.i].name, b.ft));
      b.i++; b.t = 0; b.ft = [];
    }
    if (b.i >= b.segs.length) {
      const s = b.save;
      WX.set = s.set; WX.cur = s.cur; WX.timeSet = s.timeSet; WX.hour = s.hour; WX.mix.cloud = s.cloud;
      dbg.cam = undefined;
      const r: BenchResult = { ver: APP_VERSION, level: qLvl, w: renderer.domElement.width, h: renderer.domElement.height, segs: b.out, avg: b.out.reduce((a, q) => a + q.avg, 0) / b.out.length, date: new Date().toISOString() };
      let prev: BenchResult | null = null;
      try { prev = JSON.parse(localStorage.getItem('orava.bench') ?? 'null'); localStorage.setItem('orava.bench', JSON.stringify(r)); } catch { /* bez úložiska */ }
      const txt = benchText(r, prev);
      console.log(txt);
      say(txt, 25, true);
      (dbg as { lastBench?: BenchResult }).lastBench = r;
      bench = null;
      BENCH.running = false;
      return;
    }
    dbg.cam = b.segs[b.i].at(b.t / SEG_T);
  };
  renderer.setAnimationLoop((now: number) => {
    const rdt = (now - last) / 1000, dt = Math.min(0.05, rdt);
    last = now;
    if (bench) { benchStep(rdt); pA = pN = 0; }
    // automatické zníženie kvality: priemer 2 s snímkov nad 21 ms (menej ako ~48 snímkov/s)
    if (rdt < 0.25 && !bench) {
      pA += rdt;
      pN++;
      if (pN >= 120) {
        if (pA / pN > 0.021 && qLvl < maxAuto() && G.st > 3) setLevel(qLvl + 1);
        pA = 0;
        pN = 0;
      }
    }
    // zmena kvality v menu: začni znova od najvyššej úrovne
    if (G.quality !== qMode) { qMode = G.quality; setLevel(startLvl()); pA = pN = 0; }
    const portrait = UI.H > UI.W * 1.05;
    if (portrait) {
      if (!wasP) { wasP = true; say('Otoč telefón na šírku', 0); }
    } else {
      if (wasP) { wasP = false; say(''); }
      if (!G.paused) update(dt);
    }
    frameDt = dt;
    render();
  });
}

main();
