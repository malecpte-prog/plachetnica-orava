import { clamp } from '../core/math';
import { B, G } from '../game/state';
import { W } from '../game/waves';
import data from '../assets/sound/sounds.json';

/*
 * Zvuk zo skutočných nahrávok (Freesound, CC0 – zdroje v src/assets/sound/ZDROJE.md, príprava tools/sound/build.py):
 *  - slučky, ktorých hlasitosť a rýchlosť prehrávania sledujú stav lode:
 *    šplechot o trup (stojaca loď), vlna pri prove (rýchlosť), plachetnica v plavbe (laná, plachty),
 *    vietor (slabý / silný podľa zdanlivého vetra a nárazov), hrkotanie lanovia, trepotanie plachiet,
 *    motory (prívesný motor člna, diesel plachetnice, motor MP Orava), vŕzganie lana pri móle,
 *  - krátke zvuky: šplechy pri jazde a nárazoch do vĺn, ťuknutia vĺn, náraz do mola, kotevná reťaz, sirény.
 * Pípania rozhrania ostávajú generované (beep).
 */
const URLS = import.meta.glob('../assets/sound/*.ogg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (n: string) => URLS['../assets/sound/' + n + '.ogg'];
const SHOTS = data.shots as Record<string, number[][]>;

type LoopName = keyof typeof data.loops;
interface Loop { g: GainNode; src: AudioBufferSourceNode | null; f?: BiquadFilterNode }

let AC: AudioContext | null = null;
let master: GainNode;
const buf: Record<string, AudioBuffer> = {};
const loops: Partial<Record<LoopName, Loop>> = {};
let nextSplash = 0, nextKnock = 0, lastPitch = 0, lastBoat = '', lastStroke = 0;

const VOL = 0.85;

export function audioInit(): void {
  if (AC) {
    if (AC.state === 'suspended') AC.resume().catch(() => {});
    return;
  }
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctor();
    AC = ac;
    // spoločná hlasitosť + kompresor (aby sa pri súčte vrstiev nič neskreslilo)
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    comp.connect(ac.destination);
    master = ac.createGain();
    master.gain.value = G.muted ? 0 : VOL;
    master.connect(comp);
    // slučky: vytvoria sa hneď (ticho), zvuk sa pripojí, keď sa súbor načíta
    for (const n of Object.keys(data.loops) as LoopName[]) {
      const g = ac.createGain();
      g.gain.value = 0;
      let out: AudioNode = g;
      let f: BiquadFilterNode | undefined;
      if (n === 'wind' || n === 'diesel' || n === 'bow') {
        f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 2000;
        f.Q.value = 0.5;
        g.connect(f);
        out = f;
      }
      out.connect(master);
      loops[n] = { g, src: null, f };
    }
    const names = [...Object.keys(data.loops), ...Object.keys(SHOTS)];
    for (const n of names) load(n);
  } catch {
    AC = null;
  }
}

async function load(n: string): Promise<void> {
  const ac = AC!;
  try {
    const r = await fetch(url(n));
    const b = await ac.decodeAudioData(await r.arrayBuffer());
    buf[n] = b;
    const l = loops[n as LoopName];
    if (l) {
      const s = ac.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.connect(l.g);
      s.start(0, Math.random() * b.duration); // každá slučka od iného miesta, aby sa vrstvy neopakovali spolu
      l.src = s;
    }
  } catch {
    /* zvuk chýba – hra pokračuje bez neho */
  }
}

export function setMuted(m: boolean): void {
  G.muted = m;
  if (AC) master.gain.value = m ? 0 : VOL;
}

/** krátky zvuk: náhodný (alebo i-tý) úsek z balíka, hlasitosť, rýchlosť prehrávania, poloha vľavo/vpravo */
export function shot(name: string, vol: number, rate = 1, pan = 0, i = -1): void {
  if (!AC || vol < 0.003) return;
  const b = buf[name], parts = SHOTS[name];
  if (!b || !parts) return;
  const [off, dur] = parts[i >= 0 ? i % parts.length : Math.floor(Math.random() * parts.length)];
  const t = AC.currentTime, s = AC.createBufferSource(), g = AC.createGain();
  s.buffer = b;
  s.playbackRate.value = rate;
  g.gain.value = vol;
  let n: AudioNode = g;
  if (pan && AC.createStereoPanner) {
    const p = AC.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    g.connect(p);
    n = p;
  }
  s.connect(g);
  n.connect(master);
  s.start(t, off, dur / rate + 0.02);
}

/** náraz (mólo, breh, iná loď) */
export function thud(v: number): void {
  if (!AC) return;
  if (buf.bump) shot('bump', clamp(v * 1.2, 0.1, 1.2), 0.85 + Math.random() * 0.2, (Math.random() - 0.5) * 0.6);
  else beep(70, 0.3, v * 0.5);
}
/** kotevná reťaz */
export function chain(): void { shot('chain', 0.7); }
/** siréna MP Orava / klaksón (štart regaty) */
export function horn(big = true): void { shot(big ? 'horn' : 'airhorn', big ? 0.8 : 0.6); }

export function beep(f: number, d: number, v: number): void {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.frequency.value = f;
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + d + 0.02);
}

const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function set(n: LoopName, gain: number, rate = 1, tc = 0.3, lp = 0): void {
  const l = loops[n];
  if (!l || !AC) return;
  const t = AC.currentTime;
  l.g.gain.setTargetAtTime(Math.max(0, gain), t, tc);
  if (l.src) l.src.playbackRate.setTargetAtTime(rate, t, 0.4);
  if (l.f && lp) l.f.frequency.setTargetAtTime(lp, t, 0.4);
}

export function soundUpd(): void {
  if (!AC) return;
  const t = AC.currentTime, d = B.def, type = B.type;
  if (type !== lastBoat) { lastBoat = type; lastPitch = B.pitch; }
  const u = Math.abs(B.u), aws = B.AW.s, gk = 1 + 0.4 * G.gust;
  const wav = clamp(W.A * 3 + 0.2, 0.2, 1.3);
  const still = B.anchored || !!B.moor;
  // veľkosť lode: väčšia loď = nižšie zvuky vody
  const size = type === 'santamaria' ? 0.65 : type === 'veslica' ? 1.2 : type === 'orava' ? 0.72 : type === 'tp52' ? 0.85 : type === 'dinghy' ? 1.15 : type === 'runabout' ? 1.05 : 1;

  // --- voda ---
  const slow = 1 - ss(0.5, 3.5, u);
  set('lap', (0.12 + 0.38 * wav) * (0.35 + 0.65 * slow), size, 0.5);
  set('lap2', 0.25 * wav * slow, 1, 0.6);
  const plane = type === 'runabout' ? ss(7, 13, u) : 0;
  set('bow', ss(0.4, 3, u) * Math.min(1, 0.3 + u / 7) * (type === 'orava' ? 1.1 : 0.9), size * (0.82 + Math.min(0.45, u * 0.035) + plane * 0.25), 0.3, 1400 + Math.min(1, u / 6) * 9000);
  set('sail', d.sails ? ss(0.6, 3.5, u) * B.sailUp * 0.55 * (type === 'dinghy' ? 0.6 : 1) : 0, 1, 0.6);

  // --- vietor (zdanlivý pri lodi; v nárazoch silnie, v závetrí tichne) ---
  set('wind', ss(0.8, 8, aws) * 0.75 * gk, 0.85 + Math.min(0.35, aws * 0.02), 0.5, 500 + aws * 220);
  set('windHi', ss(7, 15, aws) * 0.55 * gk, 0.9 + Math.min(0.2, aws * 0.01), 0.6);
  set('rig', ss(5, 12, aws) * (d.sails ? 0.45 : type === 'orava' ? 0.1 : 0) * gk, 1, 0.6);
  set('flap', Math.min(1, B.flapAmt * aws * 0.07) * (d.sails ? 1 : 0), (type === 'tp52' ? 0.72 : type === 'dinghy' ? 1.2 : 0.9) + Math.min(0.25, aws * 0.015), 0.08);
  set('creak', B.moor ? 0.35 * (0.4 + wav) : B.anchored ? 0.12 * wav : 0, 1, 1);

  // --- motory ---
  const th = Math.abs(B.thr);
  if (type === 'runabout') {
    const on = !still || th > 0.02;
    set('outIdle', on ? 0.55 * (1 - ss(0.15, 0.6, th)) + 0.12 : 0, 0.85 + th * 0.5, 0.25);
    set('outHi', on ? ss(0.1, 0.7, th) * 0.85 : 0, 0.7 + th * 0.4, 0.25);
  } else { set('outIdle', 0); set('outHi', 0); }
  if (d.motor === 'aux') {
    const ld = clamp((B.rpm - 850) / 2400, 0, 1);
    set('diesel', B.rpm > 100 ? Math.min(1, B.rpm / 850) * (0.4 + 0.35 * ld) : 0, 0.8 + ld * 0.4, 0.4, 900 + ld * 1500);
  } else set('diesel', 0);
  if (type === 'orava') {
    const on = !B.anchored && !B.moor?.tied;
    set('ferry', on ? 0.4 + 0.4 * th : 0, 0.82 + th * 0.32, 0.6);
  } else set('ferry', 0);

  // veslica: šplechnutie listov pri každom zábere
  if (type === 'veslica') {
    const k = Math.floor((B.oarPh + Math.PI / 2) / (Math.PI * 2));
    if (k !== lastStroke && Math.abs(B.thr) + Math.abs(B.rudTarget) > 0.08) {
      shot('splash', 0.1 + 0.12 * Math.abs(B.thr), 1.4 + Math.random() * 0.2, -0.4);
      shot('splash', 0.1 + 0.12 * Math.abs(B.thr), 1.4 + Math.random() * 0.2, 0.4);
    }
    lastStroke = k;
  }
  // --- krátke zvuky: šplechy pri jazde, ťuknutia vĺn o stojacu loď, náraz provy do vlny ---
  if (t >= nextSplash && u > 1.2) {
    shot('splash', clamp(0.05 + u * 0.018, 0, 0.35) * wav * (type === 'orava' ? 0.6 : 1), size * (0.85 + Math.random() * 0.3), (Math.random() - 0.5) * 1.2);
    nextSplash = t + (0.5 + Math.random() * 1.6) / (1 + u * 0.15);
  }
  if (t >= nextKnock) {
    if (u < 1.5) shot('knock', (0.06 + 0.16 * wav) * (still ? 1 : 0.6), size * (0.9 + Math.random() * 0.25), (Math.random() - 0.5) * 1.4);
    nextKnock = t + 1.2 + Math.random() * 3.5 / wav;
  }
  const dp = B.pitch - lastPitch;
  lastPitch = B.pitch;
  if (dp < -0.004 && u > 2) shot('splash', Math.min(0.8, 0.12 + u * 0.03 - dp * 10), size * 0.8, (Math.random() - 0.5) * 0.4);
}

export function audioVisibility(hidden: boolean): void {
  if (!AC) return;
  if (hidden) AC.suspend().catch(() => {});
  else AC.resume().catch(() => {});
}

/** ladenie: načítané zvuky a aktuálne hlasitosti slučiek (window.orava.snd()) */
export function soundDebug(): { loaded: string[]; gains: Record<string, number>; state: string } {
  const gains: Record<string, number> = {};
  for (const [n, l] of Object.entries(loops)) gains[n] = Math.round((l?.g.gain.value ?? 0) * 100) / 100;
  return { loaded: Object.keys(buf), gains, state: AC?.state ?? 'none' };
}
