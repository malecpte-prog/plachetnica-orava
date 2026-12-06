import * as THREE from 'three';
import { SmoothBuilder, type Mat } from '../core/smoothBuilder';
import { manualMesh, setMatrix } from '../core/materials';
import { hx } from '../core/math';
import { BRIDGE, BR_L, BR_N, BR_T, PIER_S, deckTop } from '../game/bridge';
import { SHADOW_LAYER } from '../render/shadow';
import { boatMat } from './boat';
import { WL, depthAt } from './data';

/*
 * Most v Námestove: spojitá mostovka na trámoch (4 nosníky), piliere so zaoblenými koncami a hlavicou,
 * opory zapustené do násypov, vozovka s chodníkmi, oceľové zábradlie a lampy.
 * Miestne súradnice: x = pozdĺž mosta (s), z = naprieč (q, kladné = BR_N), y = nad hladinou.
 */
const C = {
  conc: { c: hx('#b5b1a7'), r: 0.85 } as Mat,
  concDk: { c: hx('#8f8c85'), r: 0.9 } as Mat,
  concWet: { c: hx('#6f6c66'), r: 0.6 } as Mat,
  asph: { c: hx('#4a4c50'), r: 0.9 } as Mat,
  line: { c: hx('#e8e8e2'), r: 0.7 } as Mat,
  side: { c: hx('#a39f96'), r: 0.85 } as Mat,
  rail: { c: hx('#5f7486'), r: 0.4, m: 1 } as Mat,
  pole: { c: hx('#8a9096'), r: 0.35, m: 1 } as Mat,
  lamp: { c: hx('#f4f1e6'), r: 0.3 } as Mat,
};

export function buildBridge(scene: THREE.Scene): void {
  const m = new SmoothBuilder(), L = BR_L, W = BRIDGE.w, D = BRIDGE.depth;
  const N = 60, sOf = (i: number) => (i / N) * L;
  const world = (s: number, q: number) => [BRIDGE.a[0] + BR_T[0] * s + BR_N[0] * q, BRIDGE.a[1] + BR_T[1] * s + BR_N[1] * q];
  /** pás pozdĺž mosta: priečny rez [q, výška voči vrchu mostovky] po bodoch, plochy medzi susednými bodmi */
  const strip = (prof: number[][], mt: Mat, out: number[]) => {
    const P: number[][][] = [];
    for (let i = 0; i <= N; i++) { const s = sOf(i), y = deckTop(s); P.push(prof.map(([q, dy]) => [s, y + dy, q])); }
    m.grid(P, mt, () => out);
  };
  // vozovka, chodníky (zvýšené), rímsy
  const R = 3.75, SW = W / 2 - 0.3;
  strip([[-R, 0], [R, 0]], C.asph, [0, 1, 0]);
  for (const g of [-1, 1]) {
    strip([[g * R, 0], [g * R, 0.18]], C.side, [-g, 0, 0]);
    strip([[g * R, 0.18], [g * SW, 0.2]], C.side, [0, 1, 0]);
    strip([[g * SW, 0.2], [g * W / 2, 0.2]], C.conc, [0, 1, 0]);
    strip([[g * W / 2, 0.2], [g * W / 2, -0.55]], C.conc, [0, 0, g]); // rímsa
    strip([[g * W / 2, -0.55], [g * (W / 2 - 0.5), -0.55]], C.concDk, [0, -1, 0]);
    strip([[g * 1.8, 0.005], [g * 1.95, 0.005]], C.line, [0, 1, 0]); // krajné čiary
  }
  strip([[-0.07, 0.006], [0.07, 0.006]], C.line, [0, 1, 0]); // stredová čiara
  // doska a nosníky
  strip([[-(W / 2 - 0.5), -0.55], [W / 2 - 0.5, -0.55]], C.concDk, [0, -1, 0]);
  for (const qc of [-3.9, -1.3, 1.3, 3.9]) {
    strip([[qc - 0.3, -0.55], [qc - 0.3, -D]], C.conc, [-1, 0, 0]);
    strip([[qc + 0.3, -0.55], [qc + 0.3, -D]], C.conc, [1, 0, 0]);
    strip([[qc - 0.3, -D], [qc + 0.3, -D]], C.concDk, [0, -1, 0]);
  }
  // piliere: stena so zaoblenými koncami, hlavica pod nosníkmi
  const T = BRIDGE.pierT, PL = BRIDGE.pierL;
  for (const ps of PIER_S) {
    const [wx, wz] = world(ps, 0), d = Math.max(2, depthAt(wx, wz)) + 1, top = deckTop(ps) - D - 0.9;
    m.box(ps, (top - d) / 2, 0, T, top + d, PL - T, C.conc);
    for (const g of [-1, 1]) m.tube([[ps, -d, g * (PL - T) / 2], [ps, top, g * (PL - T) / 2]], T / 2, 12, C.conc, true);
    m.box(ps, -0.6, 0, T + 0.04, 1.4, PL - T + 0.02, C.concWet); // tmavší pás pri hladine
    m.box(ps, top + 0.45, 0, 1.9, 0.9, W - 1.2, C.conc); // hlavica
  }
  // opory na koncoch (zapustené do násypu)
  for (const [s0, g] of [[0, -1], [L, 1]] as [number, number][]) {
    const top = deckTop(s0) - 0.55;
    m.box(s0 + g * 3, top / 2 - 1.5, 0, 7, top + 3, W + 1, C.conc);
    m.box(s0 - g * 0.4, top - D / 2 + 0.3, 0, 0.8, D, W - 1, C.concDk);
  }
  // zábradlie: stĺpiky a dve madlá; lampy každých ~33 m striedavo
  for (const g of [-1, 1]) {
    const q = g * (W / 2 - 0.15), rail = (h: number) => Array.from({ length: N + 1 }, (_, i) => [sOf(i), deckTop(sOf(i)) + h, q]);
    m.tube(rail(1.1), 0.045, 6, C.rail);
    m.tube(rail(0.55), 0.03, 5, C.rail);
    for (let s = 0; s <= L + 0.01; s += 2) m.box(s, deckTop(s) + 0.2 + 0.45, q, 0.06, 0.9, 0.06, C.rail);
  }
  for (let k = 0; k <= BRIDGE.spans; k++) {
    const s = (k * L) / BRIDGE.spans, g = k % 2 ? 1 : -1, q = g * (W / 2 - 0.45), y0 = deckTop(s) + 0.2;
    m.tube([[s, y0, q], [s, y0 + 7.5, q], [s, y0 + 8.1, q - g * 0.5], [s, y0 + 8.1, q - g * 1.6]], [0.09, 0.07, 0.05, 0.05], 8, C.pole, true);
    m.box(s, y0 + 8.0, q - g * 1.75, 0.35, 0.14, 0.6, C.lamp);
  }
  const mesh = manualMesh(m.geometry(), boatMat());
  mesh.layers.enable(SHADOW_LAYER);
  setMatrix(mesh, [BRIDGE.a[0], WL, BRIDGE.a[1]], [BR_T[0], 0, BR_N[0], 0, 1, 0, BR_T[1], 0, BR_N[1]]);
  scene.add(mesh);
}
