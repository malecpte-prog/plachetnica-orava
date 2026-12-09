import { clamp } from '../core/math';
import { B } from '../game/state';
import { crLayout } from './carrackUi';

// Rozloženie obrazovky a stav dotykov (zdieľané medzi vstupom a prístrojmi)
export interface Slider { k: 'main' | 'head' | 'thr' | 'gear' | 'sheet' | 'ptrim'; x: number; w: number; y0: number; y1: number; }
export const UI = {
  W: 0, H: 0, dprO: 1,
  panelH: 100,
  sliders: [] as Slider[],
  px0: 0, px1: 0, d: 0,
  mapBig: false,
  touchRud: null as number | null,
  touchCam: null as number | null,
  touchSh: {} as Record<string, number | null>,
  /** pešo: virtuálny joystick ľavým palcom (stred x0/y0, prst x/y) */
  joy: null as { id: number; x0: number; y0: number; x: number; y: number } | null,
  /** koleso kormidla: stred, polomer; pri ťahaní posledný uhol prsta */
  wheel: { x: 0, y: 0, r: 50, last: 0, tapT: 0 },
};

// výrez minimapy (svetové súradnice)
export const LX0 = -6900, LX1 = 7100, LZ0 = -5200, LZ1 = 4300;

export function mmRect(small = false) {
  const { W, H } = UI, asp = (LZ1 - LZ0) / (LX1 - LX0);
  if (UI.mapBig && !small) {
    // veľká mapa: celá plocha pod lištou tlačidiel
    const top = 50, w = W - 16, h = H - top - 8;
    return { x: 8, y: top, w, h };
  }
  const w = clamp(W * 0.24, 140, 260), h = w * asp;
  return { x: W - w - 8, y: 8, w, h };
}

/** druh kormidla: páka (malé plachetnice), volant (motorový čln), koleso (ostatné) */
export function steerKind(): 'tiller' | 'car' | 'wheel' {
  return B.type === 'dinghy' || B.type === 'cabin' || B.type === 'veslica' ? 'tiller' : B.type === 'runabout' ? 'car' : 'wheel';
}
/** kormidelná páka: otočná os pod stredom ovládača, výchylka páky = −kormidlo × TILLER */
export const TILLER = 0.6;

export function layout(): void {
  const { W, H } = UI;
  UI.panelH = Math.round(clamp(H * 0.28, 90, 170));
  const sw = clamp(W * 0.055, 38, 56);
  // šoty plachetnice, alebo páka plynu motorového člna
  // plachetnica s motorom: buď plachty (šoty), alebo motor (páky) – podľa toho, či sú plachty hore
  const motorMode = B.def.motor === 'aux' && !B.sailsUp;
  UI.sliders = B.type === 'santamaria'
    ? [] // Santa María: vlastné posúvníky plachiet (carrackUi.ts)
    : B.type === 'dinghy'
    ? [
        // jednoplachetnica: hlavná šota a vysedávanie
        { k: 'main', x: W - sw * 2.2, w: sw, y0: 0, y1: 0 },
        { k: 'head', x: W - sw * 0.9, w: sw, y0: 0, y1: 0 },
      ]
    : B.def.sails && !motorMode
      ? // viac plachiet: jeden ovládač šôt, druhú plachtu dolaďuje posádka
        [{ k: 'sheet', x: W - sw * 1.3, w: sw * 1.15, y0: 0, y1: 0 }]
    : B.type === 'orava' || motorMode
      ? [
          // MP Orava a plachetnica na motore: páka prevodovky (vpred / neutrál / späť) a páka výkonu
          { k: 'gear', x: W - sw * 2.2, w: sw, y0: 0, y1: 0 },
          { k: 'thr', x: W - sw * 0.9, w: sw, y0: 0, y1: 0 },
        ]
      : B.type === 'runabout'
        ? [
            // motorový čln: trim motora a plyn
            { k: 'ptrim', x: W - sw * 2.2, w: sw, y0: 0, y1: 0 },
            { k: 'thr', x: W - sw * 0.9, w: sw, y0: 0, y1: 0 },
          ]
        : [{ k: 'thr', x: W - sw * 1.3, w: sw * 1.15, y0: 0, y1: 0 }];
  const mm = mmRect(true); // vždy podľa malej mapy – layout sa volá aj pri otvorenej veľkej mape (presun lode ťuknutím)
  for (const s of UI.sliders) { s.y0 = mm.y + mm.h + 44; s.y1 = H - 26; }
  const wr = clamp(Math.min(W * 0.075, UI.panelH * 0.42), 34, 72);
  UI.wheel.r = wr;
  UI.wheel.x = Math.max(wr + 14, W * 0.1);
  UI.wheel.y = H - wr - 14;
  UI.px0 = W * 0.2;
  UI.px1 = B.type === 'santamaria' ? crLayout() - 10 : Math.min(...UI.sliders.map((s) => s.x - s.w / 2)) - sw * 0.5 - 10;
  UI.d = Math.min(UI.panelH * 0.86, (UI.px1 - UI.px0 - 30) / 4.3);
}
