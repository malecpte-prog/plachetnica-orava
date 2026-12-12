import * as THREE from 'three';
import { add, mulR, mv3, type M3, type V3 } from '../core/math';
import { B, FOOT, fleet, type Boat } from '../game/state';
import { tour } from '../game/tour';
import { HARBORS, PIERS } from '../game/harbors';
import { Z_BOW, Z_STERN, halfB, sheer } from './boatModel';
import { SHIP, halfB as shipHalfB, sheerS, uOf as shipU } from './shipModel';
import { WL } from './data';
import { PLAYER, Person, VIEW, faceR, nearCam, peopleReady, type Avatar } from './people';

/*
 * Posádky lodí a ľudia na mólach: kde kto sedí/stojí a kam siahajú ruky. Súradnice lode
 * (x = pravobok, y = hore, z = dozadu), do sveta cez polohu a otočenie lode (bp, BR).
 * Ďaleko od kamery (VIEW.far) sa postavy skryjú a nepočítajú.
 */
const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
if (MOBILE) VIEW.far = 170;

/**
 * Kto je na lodi: na lodiach hráča (flotila) len hráč ako kormidelník – a to len vtedy, keď je na palube (nie pešo);
 * súperi v regate (nie sú vo flotile) a lode v núdzi (záchrana) majú vlastného kormidelníka. Lode pri móle a na kotve sú prázdne.
 */
export const manned = (b: Boat): boolean => b.npc || !fleet.includes(b) || (b === B && !FOOT.on);
/** postava kormidelníka: na lodiach flotily vždy hráč (tá istá postava, ktorá chodí pešo) */
export const helmAvatar = (b: Boat, other: Avatar): Avatar => (b.npc || !fleet.includes(b) ? other : PLAYER);

/** spoločné: sediaca postava – panva v hipB (súradnice lode), pohľad fB, chodidlá footFwd pred panvou vo výške footY */
function sit(p: Person, bp: V3, BR: M3, hipB: number[], fB: number[], footFwd: number, footY: number, spread = 0.13) {
  const R = mulR(BR, faceR(fB)), hip = add(bp, mv3(BR, hipB));
  p.reset();
  p.place(hip, R);
  const fW = V(mv3(R, [0, 0, 1])), xW = V(mv3(R, [1, 0, 0])), up = V(mv3(BR, [0, 1, 0])), H = V(hip);
  const drop = hipB[1] - footY;
  for (const [f, k] of [['L', 1], ['R', -1]] as const) {
    const t = H.clone().addScaledVector(fW, footFwd).addScaledVector(xW, spread * k).addScaledVector(up, -drop);
    p.reach(`${f} leg`, t, H.clone().addScaledVector(fW, footFwd + 0.3).addScaledVector(up, 0.6).addScaledVector(xW, 0.12 * k));
  }
  return { R, fW, xW, up, H };
}

/** kormidelník jednoplachetnice: sedí na hrane paluby, chodidlá pod popruhom, vysedáva von */
export function dinghySailor(scene: THREE.Object3D, avatar: Avatar): ((b: Boat, bp: V3, BR: M3, tiller: V3) => { aft: V3; fwd: V3 } | null) | null {
  if (!peopleReady()) return null;
  const p = new Person(avatar, true).pose('sit', 0.6);
  scene.add(p.root);
  return (b, bp, BR, tiller) => {
    p.root.visible = manned(b) && nearCam(bp);
    if (!p.root.visible) return null;
    const sd = b.side, s = sd >= 0 ? 1 : -1, a = Math.abs(sd);
    const lean = b.capsized ? 0.2 : (0.12 + 0.92 * b.head) * a;
    // pri obrate (sd blízko 0) sa otáča dopredu a prelieza na druhú stranu
    const { fW, xW, up, H: hip } = sit(p, bp, BR, [sd * 0.6, 0.47, 0.75], [-sd, 0, -(1 - a) * 1.2], 0.52, 0.13, 0.12);
    // náklon trupu von (dozadu z pohľadu postavy); nohy ostávajú pod popruhom
    p.turn('Spine', xW, -lean, ['L Thigh', 'R Thigh']);
    // zadná ruka drží predĺženie páky pred bokom (predĺženie sa kreslí od páky k ruke), predná šotu pred hrudníkom
    const aft = s > 0 ? 'L' : 'R', fwd = s > 0 ? 'R' : 'L';
    const upL = up.clone().applyAxisAngle(xW, -lean), fL = fW.clone().applyAxisAngle(xW, -lean), back = V(mv3(BR, [0, 0, 1]));
    const tAft = hip.clone().addScaledVector(fL, 0.3).addScaledVector(back, 0.16).addScaledVector(upL, 0.2);
    // ruka nesmie byť ďalej od páky, než je dlhé predĺženie
    const tv = V(tiller), dd = tAft.distanceTo(tv);
    if (dd > 0.75) tAft.lerp(tv, (dd - 0.75) / dd);
    p.reach(`${aft} arm`, tAft, p.world(aft + ' UpperArm').addScaledVector(upL, -0.5).addScaledVector(back, 0.4).addScaledVector(fL, -0.2));
    const chest = p.world('Spine2');
    const tFwd = chest.clone().addScaledVector(fL, 0.36).addScaledVector(back, -0.2).addScaledVector(upL, -0.08);
    p.reach(`${fwd} arm`, tFwd, p.world(fwd + ' UpperArm').addScaledVector(upL, -0.5).addScaledVector(back, -0.3));
    return { aft: p.world(aft + ' Hand').toArray() as V3, fwd: p.world(fwd + ' Hand').toArray() as V3 };
  };
}

/**
 * Plachetnica 8 m, kajutová a TP52: kormidelník na návetrnej lavici drží páku, posádka na návetrnej strane
 * (na TP52 vysedáva na hrane paluby s nohami cez bok). hm = mierka trupu (hullMap).
 */
export function yachtCrew(
  scene: THREE.Object3D, type: string, hm0: (p: number[]) => number[], avatars: Avatar[],
  seats?: { helm: number[]; crew: number[][]; floor: number; rail?: (z: number) => number[] },
): ((b: Boat, bp: V3, BR: M3, tiller: V3) => void) | null {
  if (!peopleReady()) return null;
  const tp = type === 'tp52';
  const helm = new Person(avatars[0], true).pose('sit', 0.6);
  const crew = avatars.slice(1, tp ? 5 : 2).map((a, i) => new Person(a, true).pose('sit', 0.4 + i * 0.7));
  for (const q of [helm, ...crew]) scene.add(q.root);
  // model lode: miesta zo zoznamu (seats), inak z tvaru trupu v kóde
  const hm = seats ? (p: number[]) => p : hm0, sy = hm0([0, 1, 0])[1];
  let w = 1, posedW = 0;
  return (b, bp, BR, tiller) => {
    const vis = manned(b) && nearCam(bp);
    for (const q of [helm, ...crew]) q.root.visible = vis;
    if (!vis) return;
    // návetrná strana: ráhno je na záveternej
    if (b.boomA > 0.1) w = -1;
    else if (b.boomA < -0.1) w = 1;
    const hipH = seats ? [w * seats.helm[0], seats.helm[1], seats.helm[2]] : hm([w * 0.52, 0.9, 3.15]);
    const floorY = seats ? seats.floor : 0.5 * sy + 0.1;
    const h = sit(helm, bp, BR, hipH, [-w, 0, -0.45], 0.45, floorY);
    const aft = w > 0 ? 'L' : 'R';
    helm.reach(`${aft} arm`, V(tiller), helm.world(aft + ' UpperArm').addScaledVector(h.up, -0.5).addScaledVector(h.xW, w > 0 ? 0.3 : -0.3));
    // posádka sa hýbe s loďou ako celok: pózu (IK) treba počítať len po zmene strany
    const again = posedW !== w;
    posedW = w;
    crew.forEach((q, i) => {
      if (!tp || (seats && !seats.rail)) {
        const sc = seats?.crew[i % seats.crew.length], ww = sc && sc[0] < 0 ? -w : w;
        const hip = sc ? [ww * Math.abs(sc[0]), sc[1], sc[2]] : hm([w * 0.52, 0.9, 1.85]), fB = [-ww, 0, 0.2];
        if (again) sit(q, bp, BR, hip, fB, 0.45, floorY);
        else q.place(add(bp, mv3(BR, hip)), mulR(BR, faceR(fB)));
        return;
      }
      // TP52: hrana paluby, pohľad von, nohy cez bok, trup mierne von
      const zb = -1.55 + i * 0.68, u = (zb - Z_BOW) / (Z_STERN - Z_BOW), zr = hm0([0, 0, zb])[2], rl = seats?.rail?.(zr);
      const hip = rl ? [w * (rl[0] - 0.12), rl[1] + 0.08, zr] : hm([w * (halfB(u) - 0.12), sheer(u) + 0.08, zb]), fB = [w, 0, 0.05];
      if (!again) { q.place(add(bp, mv3(BR, hip)), mulR(BR, faceR(fB))); return; }
      const c = sit(q, bp, BR, hip, fB, 0.35, hip[1] - 0.55, 0.14);
      q.turn('Spine', c.xW, 0.3, ['L Thigh', 'R Thigh']);
    });
  };
}

/** motorový čln: vodič sedí za volantom, pravá ruka na plyne */
/** seat = z modelu člna: panva, stred volantu, výška podlahy */
export function runaboutDriver(scene: THREE.Object3D, avatar: Avatar, seat?: { hip: number[]; wheel: number[]; floor: number }): ((b: Boat, bp: V3, BR: M3) => void) | null {
  if (!peopleReady()) return null;
  const p = new Person(avatar, true).pose('sit', 1.2);
  scene.add(p.root);
  return (b, bp, BR) => {
    p.root.visible = manned(b) && nearCam(bp);
    if (!p.root.visible) return;
    const hip = seat?.hip ?? [0.4, 0.82, 0.6], wh = seat?.wheel ?? [0.38, 1.15, 0];
    const c = sit(p, bp, BR, hip, [0, 0, -1], seat ? 0.55 : 0.5, seat?.floor ?? 0.4);
    const W = (q: number[]) => V(add(bp, mv3(BR, q)));
    const sw = (b.rud || 0) * 0.25; // volant sa otáča s kormidlom
    p.reach('L arm', W([wh[0] - 0.15 * Math.cos(sw), wh[1] + 0.15 * Math.sin(sw), wh[2]]), p.world('L UpperArm').addScaledVector(c.up, -0.5).addScaledVector(c.xW, 0.4));
    p.reach('R arm', W([wh[0] + 0.35, wh[1] + 0.01, wh[2] + (seat ? 0.25 : -0.12)]), p.world('R UpperArm').addScaledVector(c.up, -0.5).addScaledVector(c.xW, -0.4));
  };
}

/**
 * veslica: veslár sedí na lavičke chrbtom k prove (pozerá ku korme), ruky na rukovätiach vesiel.
 * hip = panva (súradnice lode), floor = výška členkov nad dnom (dno veslice je do V – chodidlá blízko osi); handles = rukoväte [ľavobok, pravobok] vo svete.
 * Pri zábere (rukoväte pri hrudi) sa zakláňa, pri nasadení (rukoväte ďaleko) predkláňa.
 */
export function rowerCrew(scene: THREE.Object3D, avatar: Avatar, hipB: number[], floor: number): ((b: Boat, bp: V3, BR: M3, handles: [THREE.Vector3, THREE.Vector3]) => boolean) | null {
  if (!peopleReady()) return null;
  const p = new Person(avatar, true).pose('sit', 0.8);
  scene.add(p.root);
  return (b, bp, BR, handles) => {
    p.root.visible = !b.hidden && manned(b) && nearCam(bp);
    if (!p.root.visible) return false;
    const c = sit(p, bp, BR, hipB, [0, 0, 1], 0.5, floor, 0.1);
    // náklon trupu podľa vzdialenosti rukovätí od panvy (vodorovne v smere pohľadu)
    const mid = handles[0].clone().add(handles[1]).multiplyScalar(0.5);
    const d = mid.clone().sub(c.H).dot(c.fW);
    const lean = Math.max(-0.35, Math.min(0.5, (d - 0.42) * 1.6));
    p.turn('Spine', c.xW, lean, ['L Thigh', 'R Thigh']);
    // pravá ruka (pri pohľade ku korme je vľavo v lodi) drží ľavobočné veslo, ľavá pravobočné
    for (const [hd, t, k] of [['R', handles[0], -1], ['L', handles[1], 1]] as const) {
      p.reach(`${hd} arm`, t, p.world(hd + ' UpperArm').addScaledVector(c.up, -0.4).addScaledVector(c.xW, 0.5 * k).addScaledVector(c.fW, -0.2));
    }
    return true;
  };
}

/** MP Orava: kapitán stojí za kormidlom v kormidlovni, na výhliadkovej plavbe cestujúci na hornej palube */
export function shipCrew(scene: THREE.Object3D, b0: Boat): ((b: Boat, bp: V3, BR: M3) => void) | null {
  if (!peopleReady()) return null;
  const YU = SHIP.YU, [WZ0] = SHIP.wh, [BZ0, BZ1, BDZ] = SHIP.bench, NR = Math.floor((BZ1 - BZ0) / BDZ) + 1;
  const cap = new Person(helmAvatar(b0, 'Pilot_Male_03'), true).pose('idle', 2);
  const capH = cap.hipHeight();
  scene.add(cap.root);
  // cestujúci: na laviciach (rady naprieč) a pár pri zábradlí vpredu s fotoaparátom
  const AV: Avatar[] = ['Female_Adult_01', 'Male_Adult_09', 'Female_Adult_13', 'Male_Adult_14', 'Female_Adult_02', 'Male_Adult_01', 'Female_Party_02', 'Male_Adult_16', 'Female_Adult_17', 'Male_Adult_06'];
  const n = MOBILE ? 6 : 12;
  const seats: { p: Person; hip: number[]; posed: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const row = (i * 5) % NR, s = i % 2 ? 1 : -1, z = BZ0 + row * BDZ, wb = shipHalfB(shipU(z)) - 0.06 - 0.7;
    const x = s * (0.75 + ((i * 7) % 5) / 5 * Math.max(0.2, wb - 0.6));
    const p = new Person(AV[i % AV.length]).pose('sit', 0.3 + (i % 5) * 0.5);
    scene.add(p.root);
    seats.push({ p, hip: [x, YU + 0.57, z + 0.06], posed: false });
  }
  const standers = [0, 1, 2].map((i) => {
    const z = SHIP.standZ + i * 0.25, s = i === 1 ? -1 : 1, x = s * (shipHalfB(shipU(z)) - 0.45);
    const p = new Person(AV[(i * 3 + 2) % AV.length]).play(i === 1 ? 'look' : 'photo', i * 1.7, 0.9 + i * 0.1);
    scene.add(p.root);
    return { p, x, z, s, h: 0 };
  });
  for (const st of standers) st.h = st.p.hipHeight();
  return (b, bp, BR) => {
    const vis = nearCam(bp, VIEW.far * 1.3);
    cap.root.visible = vis && manned(b);
    const pass = vis && tour.on && b === B;
    for (const s of seats) s.p.root.visible = pass;
    for (const s of standers) s.p.root.visible = pass;
    if (!vis) return;
    // kapitán: kormidlo (koleso) v kormidlovni
    const W = (q: number[]) => V(add(bp, mv3(BR, q)));
    cap.reset();
    cap.place(add(bp, mv3(BR, [0.35, YU + 0.07 + capH, WZ0 + 1.4])), mulR(BR, faceR([0, 0, -1])));
    const up = V(mv3(BR, [0, 1, 0])), xW = V(mv3(BR, [1, 0, 0]));
    cap.reach('L arm', W([0.35 + 0.22, YU + 1.1, WZ0 + 1.0]), cap.world('L UpperArm').addScaledVector(up, -0.5).addScaledVector(xW, -0.4));
    cap.reach('R arm', W([0.35 - 0.22, YU + 1.1, WZ0 + 1.0]), cap.world('R UpperArm').addScaledVector(up, -0.5).addScaledVector(xW, 0.4));
    if (!pass) return;
    for (const s of seats) {
      if (!nearCam(add(bp, mv3(BR, s.hip)), VIEW.far * 0.6)) { s.p.root.visible = false; continue; }
      if (s.posed) s.p.place(add(bp, mv3(BR, s.hip)), mulR(BR, faceR([0, 0, -1])));
      else { sit(s.p, bp, BR, s.hip, [0, 0, -1], 0.42, YU + 0.1); s.posed = true; }
    }
    for (const s of standers) s.p.place(add(bp, mv3(BR, [s.x, YU + 0.03 + s.h, s.z])), mulR(BR, faceR([s.s, 0, -0.4])));
  };
}

/** ľudia na mólach prístavov: postávajú, rozhliadajú sa, mávajú */
export function pierPeople(scene: THREE.Object3D): () => void {
  if (!peopleReady()) return () => {};
  const AV: Avatar[] = ['Male_Adult_14', 'Female_Adult_02', 'Male_Adult_09', 'Female_Adult_13', 'Male_Adult_01', 'Female_Adult_17', 'Male_Adult_06', 'Female_Adult_01'];
  const clips = ['idle', 'look', 'wave', 'idle', 'photo'] as const;
  const list: { p: Person; pos: V3 }[] = [];
  let k = 0;
  HARBORS.forEach((_, hi) => {
    const piers = PIERS.filter((q) => q.harbor === hi && !q.rail);
    piers.slice(0, 2).forEach((pr, j) => {
      for (const t of j ? [0.75] : [0.35, 0.8]) {
        const dx = pr.b[0] - pr.a[0], dz = pr.b[1] - pr.a[1], l = Math.hypot(dx, dz), side = k % 2 ? 1 : -1;
        const nx = -dz / l, nz = dx / l, off = side * pr.w * 0.22;
        const x = pr.a[0] + dx * t + nx * off, z = pr.a[1] + dz * t + nz * off;
        const p = new Person(AV[k % AV.length]).play(clips[k % clips.length], k * 1.3, 0.85 + (k % 3) * 0.1);
        const y = WL + pr.h + 0.03 + p.hipHeight();
        p.place([x, y, z], faceR([nx * side, 0, nz * side]));
        scene.add(p.root);
        list.push({ p, pos: [x, y, z] });
        k++;
      }
    });
  });
  return () => { for (const q of list) q.p.root.visible = nearCam(q.pos); };
}
