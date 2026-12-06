// Spoločný stav hry (v pôvodnej verzii to boli premenné v jednom veľkom bloku).

export type Headsail = 'jib' | 'spi';

import { DEFS, type BoatDef, type BoatType } from './boats';

/** prvé kotvisko: záliv západne od Vtáčieho ostrova, kúsok od brehu */
export const KOTVISKO: { type: BoatType; x: number; z: number }[] = [
  { type: 'yacht', x: -3183, z: -400 },
  { type: 'runabout', x: -3188, z: -365 },
  { type: 'dinghy', x: -3195, z: -335 },
  { type: 'cabin', x: -3180, z: -300 },
  { type: 'tp52', x: -3155, z: -425 },
];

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
    headsail: 'jib' as Headsail,
    hoist: 1,
    change: 0, // odpočítavanie výmeny kosatka ⇄ spinaker
    sailsUp: true, // plachty vytiahnuté / stiahnuté
    sailUp: 1, // priebeh vyťahovania 0..1
    motor: 0, // stupeň motora: 0 vyp, 1 pomaly vpred, 2 vpred, −1 spätný chod
    thr: 0, // plyn −1..1 (plynulo sleduje stupeň / páku)
    lever: 0.2, // páka plynu motorového člna 0..1 (dole spätný chod, 0,2 neutrál)
    knock: 0, // prevrátenie na bok
    capsized: false, righting: false, rightT: 0, // jednoplachetnica: prevrátená, vzpriamuje sa
    side: 1, // jednoplachetnica: na ktorej strane sedí kormidelník (−1 ľavobok, +1 pravobok)
    aground: 0,
    depth: 10, // hĺbka pod loďou [m]
    anchored: false, ax: 0, az: 0, // kotva a miesto, kde leží na dne
    AW: { a: 0, s: 0 }, // zdanlivý vietor (uhol voči prove, rýchlosť)
    alphas: { m: 0, h: 0, mLuff: false, hLuff: false, hs: 1 },
    flapAmt: 0,
    swayT: Math.random() * 100, // fáza pomalého kývania na kotve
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

/** spustí kotvu: leží pred provou vo vzdialenosti lana */
export function dropAnchor(b: Boat): void {
  b.anchored = true;
  b.ax = b.x + Math.sin(b.hdg) * b.def.rode;
  b.az = b.z - Math.cos(b.hdg) * b.def.rode;
  b.sailsUp = false;
  b.motor = 0;
  b.lever = 0.2;
}

export const G = {
  state: 'title' as 'title' | 'sail',
  mode: 'free' as 'free' | 'regatta', // voľná plavba / regata
  autoTrim: false,
  camMode: 0, camYaw: 0, camPitch: 0.22,
  windLvl: 1,
  muted: false,
  simT: 0, st: 0,
  gustX: 0, gustY: 0,
  gust: 0, shelter: 1, // náraz (−1..1) a závetrie (0..1) pri hráčovej lodi
  windBase: 6,
  windDirBase: 270,
  TW: { dir: 270, spd: 6 }, // skutočný vietor (odkiaľ fúka [°], m/s)
  vmg: 0,
  qK: 1, // kvalita (vzdialenosť stromov a domov)
  reflect: true, // odrazy na hladine
};

export const WINDS = [3.2, 6, 9];
export const WNAME = ['6 kn', '12 kn', '18 kn'];
export const KN = 1.9438;
