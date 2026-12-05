import meta from '../assets/terrain/orava.json';
import heightUrl from '../assets/terrain/height.png';
import maskUrl from '../assets/terrain/mask.png';

/*
 * Mapové dáta Oravskej priehrady.
 *  height.png (40 m mriežka, Copernicus DEM 30 m): R,G = výška (16 bit, /8 + 500 m), B = trieda krajiny (ESA WorldCover)
 *    trieda: 0 les, 1 tráva, 2 pole, 3 zástavba, inak holá zem/breh
 *  mask.png (20 m mriežka): R = voda (0..255), G = vzdialenosť od brehu (hĺbka pre farbu vody)
 * Súradnice: x na východ, z na juh, v metroch; y = nadmorská výška.
 */
export const D = meta;
export const NX = D.gx, NZ = D.gz, GS = D.G, GX0 = D.x0, GZ0 = D.z0;
export const GX1 = GX0 + (NX - 1) * GS, GZ1 = GZ0 + (NZ - 1) * GS;
export const WL = D.WL;
export const MX = D.mx, MZ = D.mz, MS = D.M;

export const HT = new Float32Array(NX * NZ);
export const CL = new Uint8Array(NX * NZ);
export const MK = new Uint8Array(MX * MZ);
export const DK = new Uint8Array(MX * MZ);
export let maskImage: HTMLImageElement;

/** zemepisné súradnice → [x, z] v metroch */
export const geo = (lat: number, lon: number): [number, number] => [(lon - D.lon0) * D.KX, -(lat - D.lat0) * D.KZ];

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}
function pix(i: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = i.width; c.height = i.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(i, 0, 0);
  return g.getImageData(0, 0, i.width, i.height).data;
}

export async function loadData(): Promise<void> {
  const [tpi, mpi] = await Promise.all([loadImg(heightUrl), loadImg(maskUrl)]);
  const TP = pix(tpi), MP = pix(mpi);
  for (let i = 0; i < NX * NZ; i++) {
    HT[i] = ((TP[i * 4] << 8) | TP[i * 4 + 1]) / 8 + 500;
    CL[i] = TP[i * 4 + 2];
  }
  for (let i = 0; i < MX * MZ; i++) {
    MK[i] = MP[i * 4];
    DK[i] = MP[i * 4 + 1];
  }
  maskImage = mpi;
}

/** výška terénu [m n. m.] */
export function groundH(x: number, z: number): number {
  const fx = (x - GX0) / GS, fz = (z - GZ0) / GS;
  if (fx < 0 || fz < 0 || fx >= NX - 1 || fz >= NZ - 1) return 700;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
  const h00 = HT[k], h10 = HT[k + 1], h01 = HT[k + NX], h11 = HT[k + NX + 1];
  return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}

/** 0 = súš, 1 = voda */
export function maskAt(x: number, z: number): number {
  const fx = (x - GX0) / MS, fz = (z - GZ0) / MS;
  if (fx < 0 || fz < 0 || fx >= MX - 1 || fz >= MZ - 1) return 0;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * MX + i;
  return ((MK[k] * (1 - u) + MK[k + 1] * u) * (1 - v) + (MK[k + MX] * (1 - u) + MK[k + MX + 1] * u) * v) / 255;
}

// Pamiatky (skutočné polohy)
export const LM = {
  church: geo(49.40749, 19.51586), // Slanický ostrov – kostol
  bern: geo(49.40722, 19.51667), // socha A. Bernoláka
  nam: geo(49.40556, 19.48389), // Námestovo – kostol sv. Šimona a Júdu
  namTown: geo(49.4028, 19.4814),
};
/** priehradný múr: koruna 605 m n. m., 26 blokov.
 *  POZOR: v pôvodnej verzii má múr 370 m (x 330..700); skutočnosť je 291,5 m (19,555–19,559 E ≈ x 362..652). Opraví sa pri úprave pamiatok. */
export const DAM = { x0: 330, x1: 700, z: 3733, crest: 605, toe: 574 };
export const PLACES: [string, [number, number]][] = [
  ['Námestovo', LM.namTown],
  ['Slanický ostrov', LM.church],
  ['Hrádza', [515, 3736]],
];
