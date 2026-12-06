// Typy lodí: rozmery a vlastnosti, z ktorých berie fyzika, model aj ovládanie.

export type BoatType = 'yacht' | 'runabout' | 'tp52' | 'cabin' | 'dinghy';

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
}

export const DEFS: Record<BoatType, BoatDef> = {
  yacht: {
    type: 'yacht', name: 'Plachetnica 8 m', info: 'kosatka, spinaker, pomocný motor', ready: true,
    bow: 4.1, stern: 3.9, beam: 1.2, sails: true, motor: 'aux', dialMax: 12, camDist: 24, eye: [0.4, 2.15, 3.3], rode: 14, draft: 1.95,
  },
  runabout: {
    type: 'runabout', name: 'Motorový čln', info: 'otvorený čln 5,6 m, 115 koní, kĺže po hladine', ready: true,
    bow: 2.8, stern: 2.6, beam: 1.0, sails: false, motor: 'main', dialMax: 36, camDist: 15, eye: [0.45, 1.55, 0.9], rode: 10, draft: 0.45,
  },
  dinghy: {
    type: 'dinghy', name: 'Okruhová jednoplachetnica', info: '4,2 m, jedna plachta, vysedávanie, môže sa prevrátiť', ready: true,
    bow: 2.1, stern: 2.1, beam: 0.7, sails: true, motor: null, dialMax: 12, camDist: 11, eye: [0.25, 1.2, 1.4], rode: 8, draft: 0.9,
  },
  cabin: {
    type: 'cabin', name: 'Malá kajutová plachetnica', info: '6 m, hlavná a kosatka, bez motora', ready: true,
    bow: 3, stern: 3, beam: 1.0, sails: true, motor: null, dialMax: 12, camDist: 18, eye: [0.3, 1.75, 2.4], rode: 12, draft: 1.1,
  },
  tp52: {
    type: 'tp52', name: 'TP52', info: 'pretekárska 15,85 m, genaker, bez motora', ready: true,
    bow: 7.9, stern: 7.9, beam: 2.1, sails: true, motor: null, dialMax: 24, camDist: 38, eye: [0.7, 2.6, 6.6], rode: 22, draft: 3.3,
  },
};

/** poradie v menu */
export const MENU: BoatType[] = ['yacht', 'runabout', 'dinghy', 'cabin', 'tp52'];

/** názov veľkej prednej plachty na vietor zozadu */
export const spiName = (t: BoatType) => (t === 'tp52' ? 'genaker' : 'spinaker');
/** má výmenu kosatka ⇄ spinaker/genaker */
export const hasSpi = (t: BoatType) => t === 'yacht' || t === 'tp52';
