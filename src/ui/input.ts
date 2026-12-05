import { clamp } from '../core/math';
import { B, G, WINDS, WNAME } from '../game/state';
import { cancelRegatta, reg, startRegatta } from '../game/regatta';
import { audioInit, beep, setMuted } from './audio';
import { $ } from './dom';
import { UI, mmRect, type Slider } from './layout';
import { say } from './messages';

// Ovládanie: dotyk (ľavý palec kormidlo, pravý okraj šoty, ťahanie = kamera), myš a klávesnica.
export const keys: Record<string, boolean> = {};
let fsAuto = false, fsTried = false;

function sheetAt(x: number, y: number): Slider | null {
  for (const s of UI.sliders) if (x > s.x - s.w * 0.9 && x < s.x + s.w * 0.9 && y > s.y0 - 30 && y < s.y1 + 30) return s;
  return null;
}
function setSheet(s: Slider, y: number) {
  const v = clamp((s.y1 - y) / (s.y1 - s.y0), 0, 1);
  if (s.k === 'main') B.main = v;
  else B.head = v;
  if (G.autoTrim) {
    G.autoTrim = false;
    $('trim').textContent = 'Trim: ručne';
  }
}
function startTap() {
  audioInit();
  if (G.state === 'title') {
    G.state = 'sail';
    G.st = 0;
    say('Vietor fúka od západu. Odpadni z vetra a nastav šoty podľa indikátorov trimu.', 5);
    fsAuto = true;
  }
}
function inMap(x: number, y: number, pad: number) {
  const mm = mmRect();
  return x > mm.x - pad && y < mm.y + mm.h + pad && x < mm.x + mm.w + pad && y > mm.y - pad;
}

function isFS() {
  const d = document as Document & { webkitFullscreenElement?: Element };
  return !!(document.fullscreenElement || d.webkitFullscreenElement);
}
function goFS(explicit: boolean) {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: (o?: unknown) => Promise<void> | void };
  const rq = el.requestFullscreen || el.webkitRequestFullscreen;
  const fail = () => { if (explicit) say('Celá obrazovka tu nie je povolená.', 4); };
  if (!rq) { fail(); return; }
  if (isFS()) return;
  try {
    const p = rq.call(el, { navigationUI: 'hide' } as FullscreenOptions);
    const ok = () => {
      try {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        if (o && o.lock) o.lock('landscape').catch(() => {});
      } catch { /* nepodporované */ }
    };
    if (p && (p as Promise<void>).then) (p as Promise<void>).then(ok).catch(fail);
    else ok();
  } catch {
    fail();
  }
}

export function toggleSnd() {
  setMuted(!G.muted);
  $('snd').textContent = G.muted ? 'Zvuk: vyp' : 'Zvuk';
}
export function toggleTrim() {
  G.autoTrim = !G.autoTrim;
  $('trim').textContent = 'Trim: ' + (G.autoTrim ? 'auto' : 'ručne');
}
export function cycleCam() {
  G.camMode = (G.camMode + 1) % 3;
  G.camYaw = 0;
  G.camPitch = [0.22, 0, 0.9][G.camMode];
  say(['Kamera: za loďou', 'Kamera: z paluby', 'Kamera: zhora'][G.camMode], 1.5);
}
export function sailChange() {
  if (G.change > 0) return;
  G.change = 8;
  beep(700, 0.08, 0.08);
  say(G.headsail === 'jib' ? 'Posádka spúšťa kosatku a ťahá spinaker…' : 'Posádka sťahuje spinaker a vytiahne kosatku…', 3);
}

export function initInput(ov: HTMLCanvasElement): void {
  let camDrag = { x: 0, y: 0 };
  const onBtn = (e: Event) => !!(e.target as HTMLElement).closest?.('.btn');

  document.addEventListener('touchstart', (e) => {
    if (onBtn(e)) return;
    e.preventDefault();
    startTap();
    for (const t of Array.from(e.changedTouches)) {
      const x = t.clientX, y = t.clientY;
      if (inMap(x, y, 6)) { UI.mapBig = !UI.mapBig; continue; }
      if (UI.mapBig) { UI.mapBig = false; continue; }
      const s = sheetAt(x, y);
      if (s && UI.touchSh[s.k] == null) { UI.touchSh[s.k] = t.identifier; setSheet(s, y); continue; }
      if (x < UI.W * 0.45 && y > UI.H * 0.3 && UI.touchRud === null) { UI.touchRud = t.identifier; UI.rj.ox = x; UI.rj.x = 0; continue; }
      if (UI.touchCam === null) { UI.touchCam = t.identifier; camDrag = { x, y }; }
    }
  }, { passive: false });

  document.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === UI.touchRud) {
        UI.rj.x = clamp((t.clientX - UI.rj.ox) / 80, -1, 1);
        G.rudTarget = UI.rj.x;
      }
      for (const s of UI.sliders) if (UI.touchSh[s.k] === t.identifier) setSheet(s, t.clientY);
      if (t.identifier === UI.touchCam) {
        G.camYaw -= (t.clientX - camDrag.x) * 0.008;
        G.camPitch = clamp(G.camPitch + (t.clientY - camDrag.y) * 0.004, 0.02, 1.2);
        camDrag = { x: t.clientX, y: t.clientY };
      }
    }
  }, { passive: false });

  const tEnd = (e: TouchEvent) => {
    if (fsAuto && !fsTried && !isFS()) { fsTried = true; goFS(false); }
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === UI.touchRud) { UI.touchRud = null; G.rudTarget = 0; UI.rj.x = 0; }
      if (t.identifier === UI.touchCam) UI.touchCam = null;
      for (const k in UI.touchSh) if (UI.touchSh[k] === t.identifier) UI.touchSh[k] = null;
    }
  };
  document.addEventListener('touchend', tEnd);
  document.addEventListener('touchcancel', tEnd);

  let mdown: { s?: Slider; x?: number; y?: number } | null = null;
  ov.addEventListener('mousedown', (e) => {
    startTap();
    const mm = mmRect();
    if (e.clientX > mm.x && e.clientY < mm.y + mm.h && e.clientX < mm.x + mm.w) { UI.mapBig = !UI.mapBig; return; }
    if (UI.mapBig) { UI.mapBig = false; return; }
    const s = sheetAt(e.clientX, e.clientY);
    if (s) { mdown = { s }; setSheet(s, e.clientY); }
    else mdown = { x: e.clientX, y: e.clientY };
  });
  addEventListener('mousemove', (e) => {
    if (!mdown) return;
    if (mdown.s) setSheet(mdown.s, e.clientY);
    else {
      G.camYaw -= (e.clientX - mdown.x!) * 0.008;
      G.camPitch = clamp(G.camPitch + (e.clientY - mdown.y!) * 0.004, 0.02, 1.2);
      mdown.x = e.clientX;
      mdown.y = e.clientY;
    }
  });
  addEventListener('mouseup', () => { mdown = null; });

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys[e.code] = true;
    startTap();
    if (e.code === 'Space') { e.preventDefault(); sailChange(); }
    if (e.code === 'KeyT') toggleTrim();
    if (e.code === 'KeyC') cycleCam();
    if (e.code === 'KeyM') toggleSnd();
    if (e.code === 'F11') { e.preventDefault(); if (isFS()) document.exitFullscreen?.(); else goFS(true); }
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });

  const btn = (id: string, fn: () => void) => $(id).addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  btn('fs', () => { audioInit(); if (isFS()) document.exitFullscreen?.(); else goFS(true); });
  btn('snd', () => { audioInit(); toggleSnd(); });
  btn('sail', () => { startTap(); sailChange(); });
  btn('trim', () => { startTap(); toggleTrim(); });
  btn('cam', () => cycleCam());
  btn('wind', () => {
    G.windLvl = (G.windLvl + 1) % 3;
    G.windBase = WINDS[G.windLvl];
    $('wind').textContent = 'Vietor ' + WNAME[G.windLvl];
  });
  btn('reg', () => { startTap(); if (reg.on) cancelRegatta(); else startRegatta(); });
}

/** klávesnica počas plavby: A/D (←/→) kormidlo, W/S hlavná, ↑/↓ predná plachta */
export function keyControls(dt: number): void {
  let rt = G.rudTarget;
  if (keys.KeyA || keys.ArrowLeft) rt = -1;
  if (keys.KeyD || keys.ArrowRight) rt = 1;
  if (UI.touchRud === null && !keys.KeyA && !keys.KeyD && !keys.ArrowLeft && !keys.ArrowRight) rt = 0;
  G.rudTarget = rt;
  if (keys.KeyW) B.main = Math.min(1, B.main + dt * 0.35);
  if (keys.KeyS) B.main = Math.max(0, B.main - dt * 0.35);
  if (keys.ArrowUp) B.head = Math.min(1, B.head + dt * 0.35);
  if (keys.ArrowDown) B.head = Math.max(0, B.head - dt * 0.35);
}
