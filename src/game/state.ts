// Spoločný stav hry (v pôvodnej verzii to boli premenné v jednom veľkom bloku).

export type Headsail = 'jib' | 'spi';

import { DEFS, type BoatDef, type BoatType } from './boats';

/** prvé kotvisko: záliv západne od Vtáčieho ostrova, kúsok od brehu */
/** rozloženie lodí na začiatku: pri móle (pier = index mola, s = poloha pozdĺž mola 0..1), inak na kotve v (x, z) */
export const KOTVISKO: { type: BoatType; x: number; z: number; pier?: number; s?: number; side?: number; secret?: boolean; hidden?: boolean; npc?: boolean }[] = [
  { type: 'yacht', x: -3250, z: -250, pier: 0, s: 0.72, side: -1 },
  { type: 'runabout', x: -3285, z: -322, pier: 1, s: 0.45, side: -1 },
  { type: 'dinghy', x: -3285, z: -312, pier: 1, s: 0.8, side: 1 },
  { type: 'cabin', x: -3270, z: -250, pier: 0, s: 0.35, side: -1 },
  { type: 'tp52', x: -3190, z: -330 },
  { type: 'orava', x: -920, z: 2800, pier: 4, s: 0.5, side: 1 },
  // skryté: nie sú v menu ani na mape
  { type: 'santamaria', x: 5780, z: -4350, secret: true },
  { type: 'veslica', x: 5800, z: -4330, secret: true, hidden: true },
  // lode v núdzi pre záchranné úlohy kariéry (skryté, kým nepríde volanie)
  { type: 'dinghy', x: 0, z: 0, secret: true, hidden: true, npc: true },
  { type: 'runabout', x: 0, z: 0, secret: true, hidden: true, npc: true },
];

/** loď pri móle: cieľová poloha (bok k mólu), body na móle pre laná, priviazaná / ešte sa pritláča */
export interface Moor {
  x: number; z: number; hdg: number;
  pier: number; side: number; s: number; // ktoré mólo, strana a poloha pozdĺž mola
  bowP: number[]; sternP: number[]; // úchyty lán na móle (svet)
  tied: boolean;
  v0: number; // rýchlosť pri pristávaní (hodnotenie)
}

/** stav jednej lode: poloha, kurz, rýchlosti, náklon, kormidlo, šoty, plachty, motor, kotva */
export function makeBoat(type: BoatType, x: number, z: number, hdg: number) {
  return {
    type, def: DEFS[type] as BoatDef,
    x, z, hdg, // kurz [rad], 0 = sever
    u: 0, // rýchlosť vpred [m/s]
    v: 0, // bočný posun [m/s]
    r: 0, // uhlová rýchlosť zatáčania
    heel: 0, hr: 0, // náklon a jeho rýchlosť
    rud: 0, // kormidlo
    rudTarget: 0, // poloha kolesa kormidla −1..1 (drží sa, kým ho niekto neotočí)
    main: 0.45, head: 0.45, // šoty (0 = pritiahnutá, 1 = povolená)
    boomA: 0, headA: 0, spiA: 0,
    pitch: 0, bob: 0, rollW: 0, // pohyb na vlnách
    trim: 0, lift: 0, // motorový čln: zdvihnutie provy a vynorenie pri kĺzaní
    ptrim: 0.3, fuel: 40, porpWarn: false, // motorový čln: trim motora 0 (sklopený) … 1 (vyklopený), palivo [l]
    headsail: 'jib' as Headsail,
    hoist: 1,
    change: 0, // odpočítavanie výmeny kosatka ⇄ spinaker
    sailsUp: true, // plachty vytiahnuté / stiahnuté
    sailUp: 1, // priebeh vyťahovania 0..1 (väčšia z dvoch plachiet)
    mainOn: true, headOn: true, // ktoré plachty majú byť hore, keď sailsUp (dá sa plávať aj s jednou)
    mainUp: 1, headUp: 1, // priebeh vyťahovania hlavnej a prednej plachty 0..1
    motor: 0, // stupeň motora: 0 vyp, 1 pomaly vpred, 2 vpred, −1 spätný chod
    thr: 0, // plyn −1..1 (plynulo sleduje stupeň / páku)
    lever: idleLever({ type }), // páka plynu motorového člna 0..1 (dole spätný chod, 0,2 neutrál); MP Orava: páka výkonu 0..1
    gear: DEFS[type].motor === 'aux' ? 0 : 1, // páka prevodovky (MP Orava, pomocný motor): 1 vpred, 0 neutrál, −1 späť
    rpm: 0, // otáčky motora [ot/min]
    knock: 0, // prevrátenie na bok
    capsized: false, righting: false, rightT: 0, // jednoplachetnica: prevrátená, vzpriamuje sa
    side: 1, // jednoplachetnica: na ktorej strane sedí kormidelník (−1 ľavobok, +1 pravobok)
    aground: 0,
    bumps: 0, // nárazy do brehu / mola (hodnotenie plavby)
    depth: 10, // hĺbka pod loďou [m]
    anchored: false, ax: 0, az: 0, // kotva a miesto, kde leží na dne
    moor: null as Moor | null, // pri móle: cieľ priraziť a priviazanie
    AW: { a: 0, s: 0 }, // zdanlivý vietor (uhol voči prove, rýchlosť)
    alphas: { m: 0, h: 0, mLuff: false, hLuff: false, hs: 1 },
    flapAmt: 0,
    swayT: Math.random() * 100, // fáza pomalého kývania na kotve
    secret: false, // nie je na mape (skrytá loď)
    hidden: false, // loď nie je na vode (potopená, ešte neobjavená…)
    sink: 0, // potápanie 0..1
    oarPh: 0, // veslica: fáza záberu vesiel
    npc: false, // loď v núdzi (záchrana v kariére) – nedá sa na ňu prestúpiť
    towed: false, // ťahá ju hráč na lane
    carried: false, // veslica: leží na palube Santa Márie (game/shipBoat.ts)
    crewK: 1, // veslica: sila veslovania (pri vlečení vesluje aj posádka)
    sailK: 1, motorK: 1, // vylepšenia (kariéra): sila plachiet a motora
    // Santa María: 5 plachiet (cevadera, trinquete, hlavná, gavia, mezana) – game/carrack.ts
    cr: {
      set: [false, false, false, false, false], // má byť vytiahnutá
      up: [0, 0, 0, 0, 0], // priebeh vyťahovania 0..1
      tgt: [0, 0, 0, 0, 0.5], // posúvník: natočenie ráhna −1..1 (brasy), mezana šota 0..1
      ang: [0, 0, 0, 0, 0], // skutočné natočenie ráhna [rad] / uhol ráhna mezany
      st: [2, 2, 2, 2, 2], // stav: 1 ťahá, 0 trepoce, −1 opretá (proti stožiaru), 2 stiahnutá
      sel: 2, // vybraná plachta (klávesy 1–5)
    },
  };
}
export type Boat = ReturnType<typeof makeBoat>;

/** všetky lode na vode; B = tá, na ktorej je hráč */
export const fleet: Boat[] = [];
export let B: Boat = makeBoat('yacht', KOTVISKO[0].x, KOTVISKO[0].z, Math.PI * 1.5);

const onSwitch: (() => void)[] = [];
export function onBoatSwitch(fn: () => void): void { onSwitch.push(fn); }
export function setActive(b: Boat): void {
  B = b;
  for (const f of onSwitch) f();
}

/** poloha páky plynu pri voľnobehu: motorový čln 0,2 (neutrál), MP Orava 0 (páka výkonu dole) */
export function idleLever(b: { type: string }): number { return b.type === 'runabout' ? 0.2 : b.type === 'veslica' ? 0.5 : 0; }

/** spustí kotvu: leží pred provou vo vzdialenosti lana */
export function dropAnchor(b: Boat): void {
  b.anchored = true;
  b.ax = b.x + Math.sin(b.hdg) * b.def.rode;
  b.az = b.z - Math.cos(b.hdg) * b.def.rode;
  b.sailsUp = false;
  b.cr.set.fill(false);
  b.motor = 0;
  b.lever = idleLever(b);
  if (b.def.motor === 'aux') b.gear = 0;
}

export const G = {
  state: 'title' as 'title' | 'sail',
  paused: false,
  /** kvalita obrazu: 'sharp' = vždy plné rozlíšenie, 'balanced' = nikdy pod rozlíšenie obrazovky, 'smooth' = plynulosť pred ostrosťou */
  quality: ((typeof localStorage !== 'undefined' && localStorage.getItem('orava.quality')) || 'balanced') as 'sharp' | 'balanced' | 'smooth' | 'low', // hra je pozastavená v menu a dá sa v nej pokračovať
  mode: 'free' as 'free' | 'regatta' | 'career', // voľná plavba / regata / kariéra
  autoTrim: false,
  camMode: 0, camYaw: 0, camPitch: 0.22,
  /** priblíženie kamery pre každý pohľad (násobok vzdialenosti): koliesko myši, dva prsty */
  camZoom: [1, 1, 1],
  windLvl: 1,
  muted: false,
  simT: 0, st: 0,
  gustX: 0, gustY: 0,
  gust: 0, shelter: 1, // náraz (−1..1) a závetrie (0..1) pri hráčovej lodi
  windBase: 6,
  windDirBase: 270,
  TW: { dir: 270, spd: 6 }, // skutočný vietor (odkiaľ fúka [°], m/s)
  vmg: 0,
  gustK: 0.3, // sila nárazov (búrka viac)
  qK: 1, // kvalita (vzdialenosť stromov a domov)
  reflect: true, // odrazy na hladine
};

export const WINDS = [3.2, 6, 9];
export const WNAME = ['6 kn', '12 kn', '18 kn'];
export const KN = 1.9438;

/** hráč pešo (vystúpil z lode): poloha panvy na zemi, smer, rýchlosť; logika v walk.ts */
export const FOOT = { on: false, x: 0, z: 0, y: 0, hdg: 0, spd: 0 };
