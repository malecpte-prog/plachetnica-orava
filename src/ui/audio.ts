import { B, G } from '../game/state';

// Zvuk: šum vetra, vody a trepotanie plachiet (generované, bez súborov)
let AC: AudioContext | null = null;
let master: GainNode, windG: GainNode, waterG: GainNode, flapG: GainNode;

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
  windG.gain.setTargetAtTime(Math.min(0.25, G.AW.s * G.AW.s * 0.0025), t, 0.2);
  waterG.gain.setTargetAtTime(Math.min(0.3, Math.abs(B.u) * 0.05), t, 0.2);
  flapG.gain.setTargetAtTime(Math.min(0.35, G.flapAmt * G.AW.s * 0.03) * (0.6 + 0.4 * Math.sin(G.simT * 40)), t, 0.03);
}

export function audioVisibility(hidden: boolean): void {
  if (!AC) return;
  if (hidden) AC.suspend().catch(() => {});
  else AC.resume().catch(() => {});
}
