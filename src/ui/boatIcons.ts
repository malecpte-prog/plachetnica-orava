import type { BoatType } from '../game/boats';

/*
 * Tlačidlá výberu lode: zjednodušený bočný pohľad (silueta, prova vpravo) a riadok ikoniek s tým,
 * čo loď má (motor, plachty, veslá…). Všetko ako SVG v kóde – farba z CSS (currentColor).
 */

// silueta: viewBox 0 0 120 56, hladina y = 46; trup tmavší, plachty svetlejšie (trieda .sl)
const HULL = 'class="hl"', SAIL = 'class="sl"', LINE = 'class="ln"';
const SIL: Record<BoatType, string> = {
  // športová plachetnica 8 m: nízky trup, vysoký stožiar, hlavná + kosatka, kýl
  yacht: `<path ${SAIL} d="M57 6 L57 40 L28 40 Z"/><path ${SAIL} d="M60 10 L95 42 L61 41 Z"/><path ${LINE} d="M58.5 4 V43"/>
    <path ${HULL} d="M14 42 L106 42 L99 49 L22 49 Z"/><path ${HULL} d="M56 49 L62 49 L60 56 L57 56 Z"/>`,
  // motorový čln: klinový trup, čelné sklo, vodič
  runabout: `<path ${HULL} d="M14 37 L96 37 Q110 38 112 41 L102 49 L22 49 L14 46 Z"/>
    <path ${SAIL} d="M70 37 L77 29 L84 29 L83 37 Z"/><circle ${HULL} cx="66" cy="31" r="3.2"/><path ${HULL} d="M62 37 Q63 33 66 34 Q70 33 70 37 Z"/>
    <path ${HULL} d="M11 41 L16 41 L16 51 L12 51 Z"/>`,
  // jednoplachetnica: malý trup, jedna plachta, kormidelník vysedáva
  dinghy: `<path ${SAIL} d="M62 8 Q50 22 63 40 L34 40 Z"/><path ${LINE} d="M62.5 6 V43"/>
    <path ${HULL} d="M30 42 L92 42 L86 48 L36 48 Z"/><circle ${HULL} cx="42" cy="36" r="3"/><path ${HULL} d="M60 48 L64 48 L63 55 L61 55 Z"/>`,
  // kajutová: vyšší trup s kajutou, hlavná + kosatka
  cabin: `<path ${SAIL} d="M59 10 L59 35 L35 35 Z"/><path ${SAIL} d="M62 13 L93 40 L63 39 Z"/><path ${LINE} d="M60.5 8 V40"/>
    <path ${HULL} d="M42 40 L46 35 L72 35 L76 40 Z"/><path ${HULL} d="M14 40 L104 40 L97 49 L21 49 Z"/><path ${HULL} d="M56 49 L63 49 L61 54 L57 54 Z"/>`,
  // TP52: dlhý nízky trup, veľmi vysoký stožiar, hlavná s plochým vrchom, genaker
  tp52: `<path ${SAIL} d="M64 3 L70 3 L66 41 L22 41 Z"/><path ${SAIL} d="M68 9 Q104 14 116 43 L80 42 Q84 26 68 9 Z"/><path ${LINE} d="M66.5 1 V44"/>
    <path ${HULL} d="M5 43 L117 43 L111 48 L9 48 Z"/><path ${HULL} d="M60 48 L66 48 L64 56 L61 56 Z"/>`,
  // MP Orava: výletná loď s dvoma palubami a kormidlovňou
  orava: `<path ${HULL} d="M6 38 L114 38 L107 49 L13 49 Z"/><path ${SAIL} d="M20 28 L92 28 L96 38 L18 38 Z"/>
    <path ${HULL} d="M30 20 L80 20 L82 28 L28 28 Z"/><path ${HULL} d="M66 13 L80 13 L80 20 L66 20 Z"/>
    <path ${LINE} d="M24 32 H90 M34 24 H64"/>`,
  // Santa María: vysoké nadstavby na korme, ráhnové plachty, latinská na zadnom stožiari
  santamaria: `<path ${SAIL} d="M48 8 Q60 6 72 8 Q74 20 72 32 Q60 34 48 32 Q46 20 48 8 Z"/><path ${SAIL} d="M82 14 Q89 13 96 14 Q97 22 96 30 Q89 31 82 30 Q81 22 82 14 Z"/>
    <path ${SAIL} d="M30 10 L33 34 L18 34 Z"/><path ${LINE} d="M60 3 V40 M89 9 V38 M30 8 V38 M98 34 L116 26"/>
    <path ${HULL} d="M6 26 L22 30 L22 36 L98 36 L106 30 L112 30 L104 49 L22 49 Z"/>`,
  // veslica: drevený čln, veslár, veslo
  veslica: `<path ${LINE} d="M62 38 L96 54"/><circle ${HULL} cx="58" cy="31" r="3.2"/><path ${HULL} d="M53 41 Q54 34 58 35 Q62 34 63 41 Z"/>
    <path ${HULL} d="M22 38 Q60 44 100 38 L94 48 Q60 52 28 48 Z"/>`,
};

// ikonky funkcií: viewBox 0 0 16 16
const ICON = {
  motor: ['lodná skrutka (motor)', '<circle cx="8" cy="8" r="1.6"/><path d="M8 6.4 C6 4 6.5 1.5 8.8 1.6 C10.4 2 9.6 4.6 8 6.4 Z M9.4 8.8 C12.4 9.4 13.6 11.7 11.9 13.1 C10.5 13.9 9.5 11.4 9.4 8.8 Z M6.6 8.8 C5.8 11.7 3.5 12.8 2.4 11 C1.9 9.6 4.4 8.7 6.6 8.8 Z"/>'],
  main: ['hlavná plachta', '<path d="M5 1.5 V14.5" class="st"/><path d="M6 2 L6 13 L14 13 Z"/>'],
  jib: ['kosatka (predná plachta)', '<path d="M4 1.5 V14.5" class="st"/><path d="M5 2.5 L14 14 L5 13.5 Z"/>'],
  spi: ['spinaker (vydutá plachta pri vetre zozadu)', '<path d="M8 1.5 C14 2 15 9 12 14 L4 14 C1 9 2 2 8 1.5 Z"/>'],
  gen: ['genaker (asymetrická vydutá plachta)', '<path d="M3 1.5 C10 2 15 8 14 14 L5 14 C7 9 6 5 3 1.5 Z"/>'],
  square: ['ráhnové plachty', '<path d="M8 1 V15 M2.5 3 H13.5" class="st"/><path d="M3 4 Q8 3 13 4 Q14 8 13 12 Q8 13 3 12 Q2 8 3 4 Z"/>'],
  oars: ['veslá', '<path d="M2 14 L13 3 M14 14 L3 3" class="st"/><path d="M11.5 1.5 L15 5 L13.5 6 L10.5 3 Z M4.5 1.5 L1 5 L2.5 6 L5.5 3 Z"/>'],
  hike: ['vysedávanie, môže sa prevrátiť', '<circle cx="11.5" cy="3.5" r="2"/><path d="M11 6 L6 10 L2 10 M7.5 8.8 L9 14" class="st"/>'],
  cabin: ['kajuta', '<path d="M1.5 11 L4 7 H12 L14.5 11 Z"/><path d="M5.5 8.5 H7 M9 8.5 H10.5" class="cut"/>'],
  people: ['cestujúci', '<circle cx="5" cy="4" r="2"/><circle cx="11" cy="4" r="2"/><path d="M1.5 14 Q2 7 5 7 Q8 7 8.5 14 Z M7.5 14 Q8 7 11 7 Q14 7 14.5 14 Z"/>'],
} as const;
type Ic = keyof typeof ICON;
const FEAT: Record<BoatType, Ic[]> = {
  yacht: ['main', 'jib', 'spi', 'motor'],
  runabout: ['motor'],
  dinghy: ['main', 'hike'],
  cabin: ['main', 'jib', 'motor', 'cabin'],
  tp52: ['main', 'jib', 'gen'],
  orava: ['motor', 'people'],
  santamaria: ['square', 'main'],
  veslica: ['oars'],
};

const svgIcon = (k: Ic) => `<svg class="fi" viewBox="0 0 16 16" aria-label="${ICON[k][0]}"><title>${ICON[k][0]}</title>${ICON[k][1]}</svg>`;

/** tlačidlo výberu lode: názov, silueta, popis, riadok ikoniek */
export function boatButton(t: BoatType, title: string, info: string, fn: () => void, cls = ''): HTMLButtonElement {
  const el = document.createElement('button');
  el.className = 'btn mb boat ' + cls;
  el.innerHTML = `<b></b><svg class="sil" viewBox="0 0 120 56" aria-hidden="true"><path class="wl" d="M0 46 H120"/>${SIL[t]}</svg><span></span><i class="feat">${FEAT[t].map(svgIcon).join('')}</i>`;
  el.querySelector('b')!.textContent = title;
  el.querySelector('span')!.textContent = info;
  el.title = FEAT[t].map((k) => ICON[k][0]).join(' · ');
  el.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  return el;
}

/** legenda ikoniek pre návod */
export function featLegend(): string {
  return (Object.keys(ICON) as Ic[]).map((k) => `<span class="lg">${svgIcon(k)} ${ICON[k][0]}</span>`).join('');
}

/** riadok do návodu: silueta, názov, popis a ikonky */
export function boatRow(t: BoatType, name: string, info: string): string {
  return `<div class="gboat"><svg class="sil" viewBox="0 0 120 56" aria-hidden="true"><path class="wl" d="M0 46 H120"/>${SIL[t]}</svg><div><b>${name}</b> – ${info}<i class="feat">${FEAT[t].map(svgIcon).join('')}</i></div></div>`;
}
