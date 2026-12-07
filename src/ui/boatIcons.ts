import type { BoatType } from '../game/boats';
import cabin from '../assets/boats/side/cabin.webp';
import dinghy from '../assets/boats/side/dinghy.webp';
import orava from '../assets/boats/side/orava.webp';
import runabout from '../assets/boats/side/runabout.webp';
import santamaria from '../assets/boats/side/santamaria.webp';
import tp52 from '../assets/boats/side/tp52.webp';
import veslica from '../assets/boats/side/veslica.webp';
import yacht from '../assets/boats/side/yacht.webp';

/*
 * Tlačidlá výberu lode: obrázok lode z boku (vyrenderovaný hernou grafikou – window.orava.dev.side(typ),
 * src/render/sideShot.ts; pri zmene modelu lode obrázok vyrobiť znova) a riadok ikoniek s tým, čo loď má.
 * Ikonky: malé oplachtenie, v ktorom je zvýraznená daná časť (plachta, motor…).
 */
const SIDE: Record<BoatType, string> = { cabin, dinghy, orava, runabout, santamaria, tp52, veslica, yacht };

// ikonky 20×20: .d = tlmená časť (zvyšok lode pre orientáciu), .h = zvýraznená časť, .s = zvýraznená čiara
const RIG = '<path class="d" d="M3 16.5 H17.5 L16 18.5 H4.5 Z"/><path class="dl" d="M9 2 V16"/>';
const ICON = {
  main: ['hlavná plachta', `${RIG}<path class="h" d="M8.4 2.5 V15 H2.5 Z"/><path class="d" d="M9.7 3.5 L16.5 15 H9.7 Z"/>`],
  jib: ['kosatka (predná plachta)', `${RIG}<path class="d" d="M8.4 2.5 V15 H2.5 Z"/><path class="h" d="M9.7 3 L17 15 H9.7 Z"/>`],
  spi: ['spinaker (vydutá plachta pri vetre zozadu)', `${RIG}<path class="d" d="M8.4 2.5 V15 H2.5 Z"/><path class="h" d="M9.6 2.5 C19 3 20.5 10 17 15 H10.5 C13 10 12.5 6 9.6 2.5 Z"/>`],
  gen: ['genaker (asymetrická vydutá plachta)', `${RIG}<path class="d" d="M8.4 2.5 V15 H2.5 Z"/><path class="h" d="M9.6 2.5 C15 4 19 9 18.5 16 H11 C13.5 11 12.5 6 9.6 2.5 Z"/>`],
  square: ['ráhnové plachty', '<path class="d" d="M2 16.5 H18 L16.5 18.5 H3.5 Z"/><path class="dl" d="M10 1.5 V16"/><path class="s" d="M3.5 4 H16.5"/><path class="h" d="M4.5 5 Q10 4 15.5 5 Q16.5 9.5 15.5 13.5 Q10 14.5 4.5 13.5 Q3.5 9.5 4.5 5 Z"/>'],
  motor: ['motor (lodná skrutka)', '<path class="dl" d="M1.5 10 H7.5"/><circle class="h" cx="10" cy="10" r="2.2"/><path class="h" d="M10.6 7.9 C10 4.5 11.5 1.5 14 2 C16 2.6 14.5 6 11.6 8.6 Z M11.9 11.3 C15 12.6 16.5 15.6 14.5 17.2 C12.8 18.4 11 15.4 10.6 12.2 Z M8.1 10.9 C5.8 13.4 2.6 14 2 11.8 C1.6 9.8 5 9.4 8 9.4 Z"/>'],
  oars: ['veslá', '<path class="s" d="M3 17 L14.5 5.5 M17 17 L5.5 5.5"/><path class="h" d="M13.3 4.2 L15.8 1.7 L18.3 4.2 L15.8 6.7 Z M6.7 4.2 L4.2 1.7 L1.7 4.2 L4.2 6.7 Z"/>'],
  hike: ['vysedávanie – môže sa prevrátiť', '<path class="d" d="M4 13 L15 17.5 L14 19 L3.5 15 Z"/><path class="dl" d="M10 15.5 L13.5 1.5"/><circle class="h" cx="3" cy="7" r="1.9"/><path class="s" d="M4.3 8.6 L8 11.5 L11.5 12.5 M8 11.5 L6.5 14.5"/>'],
  cabin: ['kajuta (spanie na palube)', '<path class="d" d="M1.5 12.5 H18.5 L17 16.5 H3.5 Z"/><path class="h" d="M5 12.5 L7 8.5 H14 L15.5 12.5 Z"/><circle class="k" cx="9" cy="10.6" r="0.9"/><circle class="k" cx="12" cy="10.6" r="0.9"/>'],
  people: ['cestujúci', '<circle class="h" cx="6" cy="5" r="2.4"/><circle class="h" cx="14" cy="5" r="2.4"/><path class="h" d="M1.5 17.5 Q2 9 6 9 Q10 9 10.5 17.5 Z M9.5 17.5 Q10 9 14 9 Q18 9 18.5 17.5 Z"/>'],
} as const;
type Ic = keyof typeof ICON;
const FEAT: Record<BoatType, Ic[]> = {
  dinghy: ['main', 'hike'],
  cabin: ['main', 'jib', 'motor', 'cabin'],
  yacht: ['main', 'jib', 'spi', 'motor'],
  tp52: ['main', 'jib', 'gen'],
  runabout: ['motor'],
  orava: ['motor', 'people'],
  santamaria: ['square', 'main'],
  veslica: ['oars'],
};

const svgIcon = (k: Ic) => `<svg class="fi" viewBox="0 0 20 20" aria-label="${ICON[k][0]}"><title>${ICON[k][0]}</title>${ICON[k][1]}</svg>`;
const img = (t: BoatType) => `<img class="side" src="${SIDE[t]}" alt="" draggable="false">`;

/** tlačidlo výberu lode: obrázok z boku, meno, popis, riadok ikoniek */
export function boatButton(t: BoatType, title: string, info: string, fn: () => void, cls = ''): HTMLButtonElement {
  const el = document.createElement('button');
  el.className = 'btn mb boat ' + cls;
  el.innerHTML = `${img(t)}<b></b><span></span><i class="feat">${FEAT[t].map(svgIcon).join('')}</i>`;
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

/** riadok do návodu: obrázok, meno, popis a ikonky */
export function boatRow(t: BoatType, name: string, info: string): string {
  return `<div class="gboat">${img(t)}<div><b>${name}</b> – ${info}<i class="feat">${FEAT[t].map(svgIcon).join('')}</i></div></div>`;
}
