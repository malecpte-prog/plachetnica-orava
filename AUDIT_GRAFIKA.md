# Audit grafiky – Plachetnica: Orava

Stav k verzii 0.1.35. Pri audite sa v kóde nič nemenilo.

> **Doplnené v 0.1.46:** kroky 1–4 a 8 sú už hotové (hmla, žiara, odrazy na lodiach, stromy vo vetre, breh), pozri `NAPADY.md` → Hotovo. Pobrežie: štrk, okruhliaky a bahno pri vode (textúry Poly Haven), mokrý pás s lesklým odleskom, voda pri brehu bez tyrkysového okraja.

> **Dôležité pre všetky kroky:** hra nepoužíva hotové materiály Three.js. Všetky povrchy (voda, terén, stromy, budovy, lode, obloha) kreslia naše vlastné shadery so spoločnými nastaveniami slnka, oblohy a hmly. Hotové doplnky Three.js (`scene.fog`, `FogExp2`, `scene.environment`, svetlá Three.js) by preto **nemali žiadny viditeľný účinok**. Každé vylepšenie treba dopísať do našich shaderov. Výhoda: stačí jedna úprava na jednom mieste a prejaví sa všade.

---

## 1. Aktuálny stav vs. navrhovaný stav

Legenda: ✅ hotové · 🟡 čiastočné / základné · ❌ chýba

### 1. Architektúra a oddelenie logiky

| Oblasť | Stav | Čo je v kóde |
|---|---|---|
| Fyzika, vietor, vlny, preteky, kariéra mimo 3D | ✅ hotové | `src/game/*` (physics, wind, waves, regatta, career, nav) nepracuje s 3D objektmi. Fyzika číta tie isté vlny, aké sa kreslia. |
| 3D svet oddelene | ✅ hotové | `src/world/*`, `src/ocean/*`, `src/render/*` |
| Minimapa, radar, prístroje | ✅ hotové | `src/ui/chart.ts`, `radar.ts`, `hud.ts` kreslia do 2D vrstvy, nie do 3D scény. |
| Čisté hranice | 🟡 čiastočné | `weather.ts` priamo mení farby svetla a hmlu pre shadery. `physics.ts` volá správy a zvuk. Vzorec nárazov vetra je dvakrát: v JS aj v shaderi vody. |
| Veľké súbory | 🟡 čiastočné | Rozdelené: `ui/menu.ts` (menu, preteky, kariéra) a `ui/input.ts` (ovládanie), po ~550 riadkov. `hud.ts` má 771 riadkov. |
| Rozpoznanie mobilu | 🟡 čiastočné | Podľa názvu zariadenia (`MOBILE` v `main.ts`). Tablet s Windows alebo Chromebook dostane nastavenia pre PC. |

### 2. Osvetlenie, atmosféra, post-processing

| Prvok | Stav | Ako je nastavené |
|---|---|---|
| ACESFilmicToneMapping | ✅ hotové | expozícia 0.55, výstup sRGB, scéna sa počíta v HDR (HalfFloat) |
| Vyhladzovanie hrán | ✅ hotové | PC: MSAA 4×. Mobil: zjednodušené FXAA. |
| Hmla (náhrada FogExp2) | ✅ | Vlastná hmla `applyFog` v `core/materials.ts`: farba podľa uhla k slnku (rovnaká ako obloha), výškový opar nad hladinou, hustotu mení počasie a oblačnosť. |
| Obloha | ✅ hotové | Vlastný shader s oblakmi, zamračením a búrkou (`world/sky.ts`); mení sa počas dňa. 0.1.50: žiara súmraku, oranžový kotúč pri obzore, postupné teplé svetlo ráno a podvečer. |
| HDRI / PMREM (odrazy prostredia) | 🟡 | 0.1.60: spoločný odraz oblohy `envAt` (opar podľa slnka, zenit, zamračenie) pre lode, okná, plech, mokrý breh, vodu v koryte a vodu bez odrazovej textúry. Bez oblakov a slnka v odraze (nie PMREM). |
| Jednotné svetlo | ✅ | 0.1.60: všetky materiály používajú `ambient(n)` / `envAt` / `shade` z `core/materials.ts` – rovnaké svetlo oblohy (smerové, s odrazom od zeme), mení sa s časom a počasím. |
| Meranie výkonu | ✅ | 0.1.60: Test výkonu vo vývojárskom menu (pevná trasa, ms na snímku, porovnanie s minulým meraním); úroveň kvality pre slabý tablet. |
| Bloom | ✅ | Jemná žiara jasných miest (`pipeline.ts`, úrovne kvality 0–2), na slabších úrovniach vypnutá. |
| Tiene | ✅ / 🟡 | Hráčova loď (`render/shadow.ts`); stromy na terén cez mapu korún (0.1.49); 0.1.62: budovy, hrádza a pomníky okolo kamery (`EnvShadow`). Loď ani hladina tieň budov nedostanú. |

### 3. Voda a interakcia

| Prvok | Stav | Detail |
|---|---|---|
| Vlny | ✅ veľmi dobré | GPU FFT simulácia v 3 vrstvách (137 m / 31 m / 7 m) so spektrom JONSWAP |
| **Napojenie na vietor** | ✅ hotové | Spektrum sa prepočíta pri zmene sily alebo smeru vetra a rátá s dĺžkou rozbehu vetra (fetch) 6 km. Nárazy vetra sú na hladine vidieť ako tmavšie plochy. |
| Fyzika na tých istých vlnách | ✅ hotové | `game/waves.ts` (loď sedí presne na kreslenej hladine) |
| Odrazy | ✅ hotové | Skutočný zrkadlový odraz: PC 0.5× rozlíšenia, mobil 0.4×. K tomu Fresnel a lom svetla s farbou podľa hĺbky. |
| Pena | ✅ hotové | Hrebene vĺn, brázda za loďou (`foamMap.ts`; 0.1.48: vlny brázdy v tvare V, stopa, podľa veľkosti a rýchlosti lode, aj pre súperov), pena pri brehu, jemné vlnky zblízka (`waterDetail.ts`), dážď |
| Odlesk slnka | ✅ | Fyzikálny odlesk v HDR s iskrami na drobných vlnkách (`ocean.ts`) a bloomom. |

### 4. Terén, vegetácia a objekty

| Prvok | Stav | Detail |
|---|---|---|
| Výšky terénu | ✅ hotové | Skutočný DMR 5.0, LOD štvorstrom, výšky sa čítajú priamo na GPU |
| Farba terénu | 🟡 / ✅ (0.1.47: korekcia farby ortofota, zdvihnuté zapečené tiene, škvrny trávy, jemný reliéf zblízka, hlina na strmých svahoch) | Ortofoto 5 m/px, pri vode 1 m/px. 0.1.63: zblízka asfalt, dlažba a hlina podľa farby snímky, ostrejšie okraje, stlmený jas prejasnených miest. Tráva má textúru len jasu (farba z ortofota). |
| Cesty, pobrežie | 🟡 / ✅ | Cesty sú len na ortofote. Pobrežie (0.1.46): štrk / okruhliaky / bahno podľa sklonu a šumu, mokrý pás s odleskom, zaliatie vlnkami, plynulý prechod voda–breh. |
| Stromy | ✅ / 🟡 | `InstancedMesh` ✅, 385 tisíc skutočných polôh, 3 druhy, LOD v shaderi. 0.1.49: pohyb vo vetre podľa nárazov, tiene na zemi podľa slnka, zatienenie korún. 0.1.61: listnáč s nízkou korunou (Slanický ostrov, osamelé stromy), kríky zo snímok skutočných listov. |
| Budovy | ✅ / 🟡 | Skutočné pôdorysy a výšky, farba strechy z ortofota. 0.1.56: farebné omietky, drevenice, paneláky s balkónmi a farebnými panelmi, okná s rámom/parapetom/žalúziami, dvere, komíny, škridla/plech; svetlá v oknách po jednom podľa tmy a hodiny. 0.1.57: kostoly s oknami s oblúkom, hodinami a zvonicou (v noci nasvietené), realistické albedo omietok (~0,5), hustejší opar pri oblačnosti. 0.1.64: domy pri vode podľa súpravy 8 oravských typov (polvalba, drevené štíty, vikiere, chaty, stiešky, balkóny). Chýbajú textúry (tehla, kameň) a vnútro okien. |
| Hrádza | ✅ | 0.1.58: model podľa fotiek a ortofota – konkávne líce so šmuhami, cesta, zábradlie, lampy (postupne sa rozsvecujú, svetlo na ceste), priepady s tečúcou vodou a prúdom do vývaru, hmla, elektráreň, rozvodňa, žeriav, koryto pod hrádzou. |
| Reliéf povrchov | 🟡 | 0.1.59: procedurálne normály na strechách, stenách a betóne hrádze (v diaľke vypnuté). Chýba: breh/kamene s normálovými mapami, lode. |
| Móla, lode, most | 🟡 PBR bez textúr | Vlastný PBR shader (drsnosť a kov z farieb vrcholov). Chýbajú textúry (drevo mól, betón) a odrazy prostredia. |

### 5. Výkon a nastavenia pre PC vs. Android

| Prvok | Stav | Detail |
|---|---|---|
| Voľba kvality | ✅ hotové (inak pomenované) | Ostrosť / Vyvážená / Plynulosť, plus 5 automatických úrovní, ktoré znížia kvalitu, keď je snímok dlhší ako 21 ms |
| Úspora na mobile | ✅ hotové | FFT 128, terén 32×32, menej stromov, menší tieň, bez MSAA |
| Balenie Windows / Android | ✅ hotové | CI zostaví APK aj EXE (inštalátor aj prenosnú verziu) a vydá release; hra sa vie sama aktualizovať. |
| Prispôsobenie obrazovke | ✅ hotové | `ui/layout.ts`, pravidlá pre telefón |
| **Pre YouTube** | ⛔ nerobí sa | Foto/kino režim sa podľa rozhodnutia používateľa nerobí. |

**Zhrnutie:** Základ (voda, fyzika, terén z reálnych dát, balenie) je nadpriemerne silný. Najviac chýba „filmová“ vrstva: atmosféra, žiara, odrazy prostredia, detail zblízka a režim na natáčanie.

---

## 2. Top 3 vylepšenia (najväčší skok, najmenšie riziko)

1. **Atmosféra: hmla s rozptylom slnka a výšková hmla.** Je to jedna funkcia `applyFog` v jednom súbore a prejaví sa na všetkom (voda, terén, stromy, lode). Kopce v diaľke dostanú teplý závoj k slnku a modrý od slnka a ranný opar sa usadí pri hladine. Fyziku ani UI nijako neovplyvní.
2. **Jemný bloom a iskrenie slnka na vode.** Najviditeľnejší rozdiel na YouTube (protisvetlo, západ slnka). Týka sa len konca vykresľovania, takže herná logika zostane nedotknutá. Na mobile sa bude dať vypnúť.
3. **Kino/foto režim pre YouTube.** Skrytie prístrojov, voľná a „dronová“ kamera, pevná kvalita. Pre YouTube je to väčší prínos než ktorýkoľvek efekt a grafiku nijako neohrozuje.

Hneď za nimi: textúry terénu zblízka a stromy pohybujúce sa vo vetre.

---

## 3. Plán po krokoch

Každý krok je jedna zmena, samostatná verzia a vydanie. Ak sa niečo pokazí, vráti sa len ten jeden krok.

**Spoločné overenie po každom kroku:**

- `npm run build` prejde bez chýb.
- Screenshoty z rovnakých miest **pred a po** pri polodní, večeri, hmle a búrke, na PC aj v emulácii telefónu (Pixel 7).
- Kontrola FPS a toho, že sa automatická kvalita nespúšťa častejšie ako predtým.
- Hra bez chýb v konzole; regata, mapa, radar aj kariéra fungujú.
- Vy: nainštalujete novú verziu na Windows aj Android a skontrolujete plynulosť.

### Krok 1 – Atmosféra (hmla s rozptylom slnka a výšková hmla)
- **Súbory:** `src/core/materials.ts` (FOG_GLSL), `src/game/weather.ts` (farba rozptylu podľa času a počasia), `src/world/sky.ts` (aby obloha pri obzore ladila s hmlou).
- **Overenie:** pri pohľade proti slnku sú kopce teplejšie, od slnka modrejšie. V hmle ostane rovnaká dohľadnosť ako dnes.

### Krok 2 – Príprava na bloom (bez viditeľnej zmeny)
- Dnes sa voda kreslí ako posledná priamo na obrazovku, takže by ju bloom nezachytil. Celý obraz sa preto najprv poskladá do jednej textúry a úprava farieb (ACES) sa robí až na konci.
- **Súbory:** `src/render/pipeline.ts`, `src/ocean/ocean.ts` (voda nebude sama robiť ACES).
- **Overenie:** screenshoty pred a po musia byť **prakticky totožné** a FPS rovnaké.

### Krok 3 – Jemný bloom
- **Súbory:** `src/render/pipeline.ts` (výber jasných miest, rozmazanie v polovičnom rozlíšení, primiešanie), `src/main.ts` (na najnižších úrovniach kvality vypnúť), `src/ui/mainMenu.ts`, ak ho budete chcieť samostatne vypínať.
- **Overenie:** odlesk slnka na vode a na chróme jemne žiari, biela plachta na slnku nežiari. Na telefóne FPS kleslo najviac o pár percent.

### Krok 4 – Iskrenie slnka na vode
- **Súbor:** `src/ocean/ocean.ts` (odlesk slnka v HDR a jemné vlnky ako iskry).
- **Overenie:** video so západom slnka; pena a odrazy sú nezmenené.

### Krok 5 – Kino/foto režim pre YouTube (⛔ nerobí sa – rozhodnutie používateľa)
- Skrytie HUD aj minimapy, kamera voľná, „dron“ a sledujúca s pomalým plynulým pohybom; kvalita „Natáčanie“ (plné rozlíšenie, bez automatického znižovania).
- **Súbory:** `src/ui/input.ts` (klávesa a tlačidlo), `src/ui/hud.ts` a `src/ui/chart.ts` (skrytie), `src/main.ts` (kamera, kvalita), `src/ui/guide.ts` (návod), `NAPADY.md`.
- **Overenie:** zapnutie a vypnutie počas jazdy aj počas regaty; loď sa medzitým plaví ďalej a po vypnutí sa všetko vráti.

### Krok 6 – Odrazy prostredia pre lode (PMREM z našej oblohy)
- Oblohu s oblakmi vykreslíme do kocky cez `PMREMGenerator` iba pri zmene počasia alebo času, nie v každom snímku, takže výkon to takmer nezaťaží.
- **Súbory:** `src/world/sky.ts`, `src/world/boatMaterials.ts`, `src/main.ts`.
- **Overenie:** na trupe a chróme vidieť oblaky a večernú oblohu; v búrke sú lode tmavšie.

### Krok 7 – Textúry terénu zblízka
- 3 až 4 malé opakovateľné textúry (tráva, skala, štrk alebo piesok, les) podľa sklonu a farby ortofota, iba do ~150 m od kamery. Na mobile kratší dosah.
- **Súbory:** `src/world/ground.ts`, nové `src/assets/terrain/detail_*.webp` (vlastné alebo CC0).
- **Overenie:** pri brehu vidieť trávu a kamene namiesto rozmazaných pixelov; v diaľke sa nič nemení; FPS na telefóne.

### Krok 8 – Stromy vo vetre
- **Súbory:** `src/world/trees.ts` (pohyb vo vertex shaderi podľa sily vetra a nárazov), `src/main.ts` (odovzdanie vetra).
- **Overenie:** v bezvetrí stoja, v búrke sa výrazne kývu; odraz vo vode sa hýbe s nimi.

### Krok 9 (voliteľné) – Budovy
- Okná a omietka priamo v shaderi, bez nových textúr.
- **Súbory:** `src/world/buildings.ts`, `src/core/materials.ts`.

### Krok 10 (voliteľné, len PC) – Tiene terénu a stromov
- Najdrahší a najrizikovejší krok, preto ide až na koniec.

---

**Odporúčanie:** začať **krokom 1**. Je najmenší, najbezpečnejší a zlepší úplne všetko na obrazovke.

---

**Santa María (0.1.70):** plachty a ráhna z modelu nahradené vlastnými (`carrackRig.ts`, simulovaná látka, plátno s krížom len spredu, vydutie podľa vetra, opretie o sťažeň, trepotanie); veko trupu obmedzené na trup – zmizli sivé plochy (voda kreslená na veku z lanovia). HUD: panel 5 posúvnikov s ikonkami plachiet a pohľad zhora (`ui/carrackUi.ts`, 2D plátno, bez vplyvu na GPU).

**Santa María (0.1.72):** z lanovia modelu (sieť ~4 500 vrcholov) sa pri načítaní vyhodia súvislé kúsky, ktoré vedú k ramenám pôvodných ráhien, za kormu alebo pred provu (`cutModelRopes` v `boat.ts`); vanty, štagy a výbleňky ostávajú. Pohyblivé lanovie (`carrackRig.ts`, `ROPES`): 23 tenkých valcov (brasy, ťahy, šoty) s konopnou farbou, kreslia sa len do 700 m od kamery (ako látka plachiet). Veko trupu len z obšívky (sieť 19 032 vrcholov) a šírka rezu = najmenšia zo susedných rezov – nevytŕča pri zúženej prove.
