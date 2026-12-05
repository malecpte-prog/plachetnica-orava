// Spoločný stav hry (v pôvodnej verzii to boli premenné v jednom veľkom bloku).

export type Headsail = 'jib' | 'spi';

export const START: [number, number] = [-2287, -491];

/** loď: poloha, kurz, rýchlosti, náklon, kormidlo, šoty, uhly ráhien */
export const B = {
  x: START[0], z: START[1],
  hdg: Math.PI * 0.97, // kurz [rad], 0 = sever
  u: 0, // rýchlosť vpred [m/s]
  v: 0, // bočný posun [m/s]
  r: 0, // uhlová rýchlosť zatáčania
  heel: 0, hr: 0, // náklon a jeho rýchlosť
  rud: 0, // kormidlo
  main: 0.45, head: 0.45, // šoty (0 = pritiahnutá, 1 = povolená)
  boomA: 0, headA: 0, spiA: 0,
  pitch: 0, bob: 0, rollW: 0, // pohyb na vlnách
};

export const G = {
  state: 'title' as 'title' | 'sail',
  headsail: 'jib' as Headsail,
  hoist: 1,
  change: 0, // odpočítavanie výmeny kosatka ⇄ spinaker
  autoTrim: false,
  camMode: 0, camYaw: 0, camPitch: 0.22,
  windLvl: 1,
  muted: false,
  knock: 0, // prevrátenie na bok
  aground: 0,
  simT: 0, st: 0,
  gustX: 0, gustY: 0,
  rudTarget: 0, // poloha kolesa kormidla −1..1 (drží sa, kým ho niekto neotočí)
  sailsUp: true, // plachty vytiahnuté / stiahnuté
  sailUp: 1, // priebeh vyťahovania 0..1
  motor: 0, // stupeň motora: 0 vyp, 1 pomaly vpred, 2 vpred, −1 spätný chod
  thr: 0, // plyn −1..1 (plynulo sleduje stupeň)
  windBase: 6,
  windDirBase: 270,
  TW: { dir: 270, spd: 6 }, // skutočný vietor (odkiaľ fúka [°], m/s)
  AW: { a: 0, s: 0 }, // zdanlivý vietor (uhol voči prove, rýchlosť)
  alphas: { m: 0, h: 0, mLuff: false, hLuff: false, hs: 1 },
  vmg: 0,
  flapAmt: 0,
  qK: 1, // kvalita (vzdialenosť stromov a domov)
  reflect: true, // odrazy na hladine
};

export const WINDS = [3.2, 6, 9];
export const WNAME = ['6 kn', '12 kn', '18 kn'];
export const KN = 1.9438;
