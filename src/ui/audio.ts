import { B, G } from '../game/state';

// Zvuk: šum vetra, vody a trepotanie plachiet (generované, bez súborov)
let AC: AudioContext | null = null;
let master: GainNode, windG: GainNode, waterG: GainNode, flapG: GainNode;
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
    const nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = nbuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, f: number, q: number) => {
      const s = ac.createBufferSource();
      s.buffer = nbuf;
      s.loop = true;
      const b = ac.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      const g = ac.createGain();
      g.gain.value = 0;
      s.connect(b); b.connect(g); g.connect(master);
      s.start();
      return g;
    };
    windG = loop('bandpass', 520, 0.5);
    waterG = loop('lowpass', 700, 0.7);
    flapG = loop('bandpass', 260, 2);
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

export function soundUpd(): void {
  if (!AC) return;
  const t = AC.currentTime;
  windG.gain.setTargetAtTime(Math.min(0.25, B.AW.s * B.AW.s * 0.0025), t, 0.2);
  waterG.gain.setTargetAtTime(Math.min(0.3, Math.abs(B.u) * 0.05), t, 0.2);
  // motorový čln: silnejší motor beží stále (na kotve stojí), otáčky stúpajú s plynom
  const big = B.def.motor === 'main', th = Math.abs(B.thr);
  const on = big ? !B.anchored : B.motor !== 0 || th > 0.02, k = big ? 2.4 : 1;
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
