// Typy lodí: rozmery a vlastnosti, z ktorých berie fyzika, model aj ovládanie.

export type BoatType = 'yacht' | 'runabout' | 'tp52' | 'cabin' | 'dinghy' | 'orava' | 'santamaria' | 'veslica';

export interface BoatDef {
  type: BoatType;
  name: string; // názov v menu
  info: string; // krátky popis v menu
  ready: boolean; // false = pripravujeme
  /** body trupu pre náraz na breh: vzdialenosť provy, kormy (dozadu) a polovičná šírka [m] */
  bow: number; stern: number; beam: number;
  sails: boolean; // má plachty (šoty, výmena, sťahovanie)
  /** motor: 'aux' = pomocný (stupne), 'main' = hlavný pohon s plynom, null = bez motora */
  motor: 'aux' | 'main' | null;
  dialMax: number; // rozsah rýchlomera [kn]
  camDist: number; // vzdialenosť kamery za loďou
  eye: number[]; // kamera „z paluby“ (lokálne súradnice)
  rode: number; // dĺžka kotevného lana (polomer otáčania na kotve)
  draft: number; // ponor [m] – plytšie loď uviazne
  /** bočné dvere: o koľko m sú pred stredom lode – loď dlhšia než mólo priráža tak, aby dvere boli pri strede mola */
  door?: number;
}

export const DEFS: Record<BoatType, BoatDef> = {
  yacht: {
    type: 'yacht', name: 'J70', info: 'športová plachetnica 8 m, spinaker, pomocný motor', ready: true,
    bow: 4.1, stern: 3.9, beam: 1.2, sails: true, motor: 'aux', dialMax: 12, camDist: 24, eye: [0.4, 2.15, 3.3], rode: 14, draft: 1.95,
  },
  runabout: {
    type: 'runabout', name: 'Bolt 650', info: 'motorový čln 6,5 m, 115 koní, kĺže po hladine', ready: true,
    bow: 3.25, stern: 3.25, beam: 1.08, sails: false, motor: 'main', dialMax: 36, camDist: 16, eye: [0.61, 1.22, -0.25], rode: 10, draft: 0.45,
  },
  dinghy: {
    type: 'dinghy', name: 'Dinghy', info: 'okruhová jednoplachetnica 4,2 m, môže sa prevrátiť', ready: true,
    bow: 2.1, stern: 2.1, beam: 0.7, sails: true, motor: null, dialMax: 12, camDist: 11, eye: [0.25, 1.2, 1.4], rode: 8, draft: 0.9,
  },
  cabin: {
    type: 'cabin', name: 'Pocket Cruiser', info: 'kajutová plachetnica 6 m, prívesný motor', ready: true,
    bow: 3, stern: 3, beam: 1.0, sails: true, motor: 'aux', dialMax: 12, camDist: 18, eye: [0.3, 1.75, 2.4], rode: 12, draft: 1.1,
  },
  tp52: {
    type: 'tp52', name: 'TP52', info: 'pretekárska jachta 15,85 m, genaker, bez motora', ready: true,
    bow: 7.9, stern: 7.9, beam: 2.1, sails: true, motor: null, dialMax: 24, camDist: 38, eye: [0.7, 2.6, 6.6], rode: 22, draft: 3.3,
  },
  orava: {
    type: 'orava', name: 'MP Orava', info: 'výletná loď 32 m, 164 cestujúcich, Prístav č. 1', ready: true,
    bow: 16.05, stern: 16.05, beam: 2.7, sails: false, motor: 'main', dialMax: 12, camDist: 58, eye: [0.35, 4.27, -6.15], rode: 32, draft: 0.9, door: 1.95,
  },
  // skryté lode (nie sú v menu ani na mape)
  santamaria: {
    type: 'santamaria', name: 'Santa María', info: 'karaka Krištofa Kolumba, 1492', ready: true,
    bow: 12, stern: 11, beam: 3.4, sails: true, motor: null, dialMax: 12, camDist: 70, eye: [2.3, 7.4, 9.4], rode: 30, draft: 2.3,
  },
  veslica: {
    type: 'veslica', name: 'Venus', info: 'drevená veslica 5,4 m, čln karaky', ready: true,
    bow: 2.7, stern: 2.7, beam: 0.78, sails: false, motor: null, dialMax: 6, camDist: 10, eye: [0, 1.35, 0.45], rode: 6, draft: 0.3,
  },
};

/** poradie v menu */
export const MENU: BoatType[] = ['yacht', 'runabout', 'dinghy', 'cabin', 'tp52', 'orava'];

/** názov veľkej prednej plachty na vietor zozadu */
export const spiName = (t: BoatType) => (t === 'tp52' ? 'genaker' : 'spinaker');
/** má výmenu kosatka ⇄ spinaker/genaker */
export const hasSpi = (t: BoatType) => t === 'yacht' || t === 'tp52';
