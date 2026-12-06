import { B, G } from '../game/state';
import { W } from '../game/waves';

// Zvuk (generovaný, bez súborov): vietor podľa sily a nárazov, voda – šplechot o trup, šum pri prove
// a brázde, trepotanie plachiet, motor
let AC: AudioContext | null = null;
let master: GainNode, windG: GainNode, waterG: GainNode, flapG: GainNode, hissG: GainNode;
let windF: BiquadFilterNode, windF2: BiquadFilterNode, waterF: BiquadFilterNode;
let white: AudioBuffer, waterBus: GainNode;
let nextLap = 0, lastPitch = 0;
let engG: GainNode, engO: OscillatorNode, engO2: OscillatorNode;

export function audioInit(): void {
  if (AC) {
    if (AC.state === 'suspended') AC.resume().catch(() => {});
    return;
  }
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctor();
    AC = ac;
    master = ac.createGain();
    master.gain.value = G.muted ? 0 : 0.6;
    master.connect(ac.destination);
    // biely šum (šplechot, sykot) a hnedý šum (mäkký vietor bez syčania)
    white = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = white.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const brown = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
    const e = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < e.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; e[i] = last * 3.5; }
    const loop = (buf: AudioBuffer, ...filters: BiquadFilterNode[]) => {
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ac.createGain();
      g.gain.value = 0;
      let n: AudioNode = src;
      for (const f of filters) { n.connect(f); n = f; }
      n.connect(g); g.connect(master);
      src.start(0, Math.random() * buf.duration);
      return g;
    };
    const filt = (type: BiquadFilterType, f: number, q: number) => {
      const b = ac.createBiquadFilter();
      b.type = type; b.frequency.value = f; b.Q.value = q;
      return b;
    };
    // vietor: hnedý šum cez dve pásma (hučanie + jemné „vytie“ v lanoví pri silnom vetre)
    windF = filt('lowpass', 420, 0.7);
    windG = loop(brown, windF);
    windF2 = filt('bandpass', 900, 6);
    const howl = loop(brown, windF2);
    howl.gain.value = 0;
    (windG as GainNode & { howl?: GainNode }).howl = howl;
    // voda pri trupe: nízky šum (bublanie) a vyšší sykot brázdy pri rýchlosti
    waterF = filt('lowpass', 500, 0.8);
    waterG = loop(brown, waterF);
    hissG = loop(white, filt('bandpass', 2400, 0.6));
    flapG = loop(white, filt('bandpass', 260, 2));
    waterBus = ac.createGain();
    waterBus.gain.value = 1;
    waterBus.connect(master);
    // motor: dva pílovité tóny cez dolnú priepusť (bublanie lodného dieselu)
    engG = ac.createGain(); engG.gain.value = 0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 3;
    engO = ac.createOscillator(); engO.type = 'sawtooth'; engO.frequency.value = 38;
    engO2 = ac.createOscillator(); engO2.type = 'square'; engO2.frequency.value = 19;
    const g2 = ac.createGain(); g2.gain.value = 0.35;
    engO.connect(lp); engO2.connect(g2); g2.connect(lp); lp.connect(engG); engG.connect(master);
    engO.start(); engO2.start();
  } catch {
    AC = null;
  }
}

export function setMuted(m: boolean): void {
  G.muted = m;
  if (AC) master.gain.value = m ? 0 : 0.6;
}

export function thud(v: number): void {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.35);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + 0.45);
}

export function beep(f: number, d: number, v: number): void {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.frequency.value = f;
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + d + 0.02);
}

/** jeden šplechot vlny o trup: krátky šum cez pásmovú priepusť s rýchlym nábehom a doznievaním */
function splash(vol: number, f: number, dur: number, at = 0): void {
  if (!AC || vol < 0.003) return;
  const t = AC.currentTime + at, src = AC.createBufferSource(), bp = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = white;
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(f, t);
  bp.frequency.exponentialRampToValueAtTime(f * 0.55, t + dur);
  bp.Q.value = 0.9;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.025 + dur * 0.15);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp); bp.connect(g); g.connect(waterBus);
  src.start(t, Math.random() * 1.5, dur + 0.05);
}

export function soundUpd(): void {
  if (!AC) return;
  const t = AC.currentTime;
  // vietor: hlasitosť a výška podľa zdanlivého vetra; v nárazoch silnie, v závetrí tichne
  const aws = B.AW.s, gk = 1 + 0.35 * G.gust;
  windG.gain.setTargetAtTime(Math.min(0.5, aws * aws * 0.004 * gk), t, 0.35);
  windF.frequency.setTargetAtTime(220 + aws * 32 * gk, t, 0.5);
  const howl = (windG as GainNode & { howl?: GainNode }).howl!;
  howl.gain.setTargetAtTime(Math.max(0, aws - 6) * 0.006 * gk, t, 0.5);
  windF2.frequency.setTargetAtTime(600 + aws * 45 + 80 * Math.sin(G.simT * 0.7), t, 0.6);
  // voda: bublanie pri trupe a sykot pri rýchlosti
  const u = Math.abs(B.u), wav = Math.min(1, W.A * 3 + 0.25);
  waterG.gain.setTargetAtTime(Math.min(0.35, 0.03 * wav + u * 0.035), t, 0.25);
  waterF.frequency.setTargetAtTime(350 + u * 90, t, 0.3);
  hissG.gain.setTargetAtTime(Math.min(0.08, Math.max(0, u - 2) * 0.012), t, 0.3);
  // šplechot: vlny o trup (aj na kotve), pri jazde častejšie a hlasnejšie
  if (t >= nextLap) {
    const v = (0.03 + 0.07 * wav + Math.min(0.12, u * 0.022)) * (0.6 + Math.random() * 0.6);
    splash(v, 350 + Math.random() * 900, 0.18 + Math.random() * 0.35);
    if (Math.random() < 0.35) splash(v * 0.6, 600 + Math.random() * 1200, 0.12 + Math.random() * 0.2, 0.06 + Math.random() * 0.1);
    nextLap = t + (0.25 + Math.random() * 0.9) / (1 + u * 0.25);
  }
  // náraz provy do vlny (prudké klesnutie provy pri rýchlosti) = väčší šplech
  const dp = B.pitch - lastPitch;
  lastPitch = B.pitch;
  if (dp < -0.004 && u > 2) splash(Math.min(0.3, 0.06 + u * 0.02 - dp * 8), 300 + Math.random() * 300, 0.5 + Math.random() * 0.3);
  // motorový čln: silnejší motor beží stále (na kotve stojí), otáčky stúpajú s plynom
  const big = B.def.motor === 'main', th = Math.abs(B.thr);
  const ship = B.type === 'orava', on = big ? !B.anchored && !B.moor?.tied : B.motor !== 0 || th > 0.02, k = ship ? 0.75 : big ? 2.4 : 1;
  engG.gain.setTargetAtTime(on ? 0.1 + th * (big ? 0.16 : 0.12) : 0, t, 0.3);
  engO.frequency.setTargetAtTime((36 + th * 34) * k, t, 0.4);
  engO2.frequency.setTargetAtTime((18 + th * 17) * k, t, 0.4);
  flapG.gain.setTargetAtTime(Math.min(0.35, B.flapAmt * B.AW.s * 0.03) * (0.6 + 0.4 * Math.sin(G.simT * 40)), t, 0.03);
}

export function audioVisibility(hidden: boolean): void {
  if (!AC) return;
  if (hidden) AC.suspend().catch(() => {});
  else AC.resume().catch(() => {});
}
