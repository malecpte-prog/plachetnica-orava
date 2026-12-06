import { heightAt, type Component } from '../ocean/spectrum';

/*
 * Vlny pre fyziku: rovnaké spektrum ako vlny na GPU (ocean/fft.ts) – najsilnejšie zložky
 * sa sčítajú na CPU, aby loď a bóje sedeli na vykreslenej hladine.
 */
export const W = {
  time: 0,
  A: 0.12, // približná amplitúda (odpor vĺn vo fyzike)
  dir: [0, 1] as [number, number], // smer, kam fúka vietor (x, z)
  comps: [] as Component[],
};

export function waveH(x: number, z: number): number {
  return heightAt(W.comps, x, z, W.time);
}

/** významná výška vĺn Hs [m] zo zložiek */
export function sigHeight(comps: Component[]): number {
  let e = 0;
  for (const c of comps) e += 2 * (c.re * c.re + c.im * c.im);
  return 4 * Math.sqrt(e);
}
