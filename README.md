# Plachetnica: Orava

Simulátor plachetnice na reálnej mape Oravskej priehrady – pre **Windows**, **Linux** a **Android**.

Technológia: **Three.js + TypeScript (Vite)**, Android cez **Capacitor**, Windows a Linux cez **Tauri**.
APK, EXE, AppImage a deb sa zostavujú automaticky cez **GitHub Actions**.

## Stiahnutie testovacej verzie

1. Na GitHube otvor záložku **Actions** → posledný zelený beh **Build APK, EXE a Linux**.
2. Dole v časti **Artifacts** stiahni:
   - `Plachetnica-Orava-Android-…` → v ZIP-e je `.apk` (Android),
   - `Plachetnica-Orava-Windows-…` → v ZIP-e je `…-instalator.exe` a `…-portable.exe` (Windows),
   - `Plachetnica-Orava-Linux-…` → v ZIP-e je `…-linux.AppImage` `…-linux.deb` a `…-linux.rpm` (Linux).
3. Oficiálne verzie (značka `v0.2.0` a pod.) sa objavia v časti **Releases** – tam sa súbory sťahujú priamo, bez ZIP-u.

**Android:** APK skopíruj do telefónu a otvor. Telefón sa spýta na povolenie „inštalovať z neznámych zdrojov“ – povoľ to pre aplikáciu, z ktorej APK otváraš (Súbory, Chrome…). Nové verzie sa inštalujú cez starú, odinštalovať netreba. Ak systémový inštalátor zamrzne a napíše „Aplikácia nebola nainštalovaná“ (stalo sa na Lenovo Tab M9), nainštaluj APK aplikáciou **SAI – Split APKs Installer** z Obchodu Play. Ďalšie verzie potom stiahne a nainštaluje sama hra (Menu → ⬇ Aktualizovať).

**Windows:** `…-instalator.exe` hru nainštaluje (do Štartu aj na plochu). `…-portable.exe` sa spustí priamo bez inštalácie (potrebuje Microsoft Edge WebView2, ktorý je vo Windows 10/11 bežne prítomný). Windows SmartScreen môže upozorniť na „neznámeho vydavateľa“ – klikni na *Ďalšie informácie → Spustiť aj tak* (aplikácia zatiaľ nie je digitálne podpísaná).

**Linux:** podľa distribúcie:
- **Fedora / openSUSE:** `…-linux.rpm` – `sudo dnf install ./Plachetnica-Orava-…-linux.rpm`. Použije systémový WebKitGTK, ktorý sedí k ovládačom grafiky (najspoľahlivejšie).
- **Ubuntu / Debian / Mint:** `…-linux.deb` – dvojklik alebo `sudo apt install ./…-linux.deb`.
- **Ostatné:** `…-linux.AppImage` – povoliť spustenie („Spustiť ako program“ alebo `chmod +x`) a spustiť; vie sa sama aktualizovať. Má v sebe vlastný WebKitGTK z Ubuntu 22.04 – na veľmi nových distribúciách s grafikou NVIDIA môže kresliť len menu a čiernu obrazovku (vtedy použi rpm/deb).
Verzie z rpm a deb sa aktualizujú ručne novým balíkom. Pri grafike NVIDIA hra sama nastaví `WEBKIT_DISABLE_DMABUF_RENDERER=1` a `__NV_DISABLE_EXPLICIT_SYNC=1`.

## Ovládanie

| | Dotyk | Klávesnica / myš |
|---|---|---|
| Kormidlo (koleso drží polohu) | otáčaj koleso vľavo dole; dvojité ťuknutie = na stred | A / D alebo ← / → otáča kolesom, X na stred; myšou ťahaj koleso |
| Hlavná plachta | pravý posuvník HLAVNÁ (hore povoľ, dole pritiahni) | W povoľ / S pritiahni |
| Kosatka / spinaker / genaker | pravý posuvník KOSAT./SPI/GEN. | ↑ povoľ / ↓ pritiahni |
| Výmena kosatka ⇄ spinaker (8 m) / genaker (TP52) | tlačidlo | medzerník |
| Vysedávanie (jednoplachetnica) | pravý posuvník VYSED. (hore viac von) | ↑ / ↓ |
| Vzpriamiť prevrátenú jednoplachetnicu | tlačidlo „Vzpriamiť“ | V |
| Stiahnuť / vytiahnuť plachty | tlačidlo „Plachty ↓/↑“ | L |
| Plachetnica 8 m: motor alebo plachty | so stiahnutými plachtami páky SMER (V / N / S) a VÝKON; „Plachty ↑“ len v neutráli, potom jeden ovládač ŠOTY | E / Q smer, W / S výkon; L plachty |
| Jedna plachta | tlačidlá „Hlavná ↓“ / „Kosatka ↓“ stiahnu jednu plachtu | – |
| Siréna (MP Orava) / klaksón (čln) | tlačidlo „📯 Siréna“ | B |
| Hlavné menu | pri spustení hry: Kariéra, Voľná plavba, Regata, Šampionát; priehrada sa načíta po voľbe | |
| Pauza | tlačidlo „☰ Menu“ (nastavenia aktívneho režimu, zmena lode, hlavné menu), späť „▶ Pokračovať“ | Esc |
| Vlastný cieľ plavby (voľná plavba, kariéra bez úlohy) | veľká mapa → ťukni na vodu alebo prístav; ťuknutie na cieľ ho zruší | N = mapa |
| Kariéra: úlohy a lodenica | tlačidlo „Úlohy“ (loď priviazaná v prístave; počas úlohy jej zrušenie) | U |
| Kariéra: prijať volanie o pomoc | tlačidlo „📻 Prijať“ | R |
| Počasie a denná doba | voľná plavba a regata: Menu → „Počasie“ (premenlivé, jasno, oblačno, hmla, búrka) a „Čas“ (plynie, ráno, poludnie, popoludnie, západ slnka); v kariére sa nenastavujú – počasie sa strieda samo a vietor je podľa počasia | |
| Výber lode | menu | Enter / 1 plachetnica 8 m, 2 motorový čln, 3 jednoplachetnica, 4 kajutová, 5 TP52, 6 MP Orava |
| Kotva | tlačidlo „Kotva ↓/↑“ (len pod 2 kn; spustí plachty, vypne motor) | K |
| Prestúpiť na inú loď | tlačidlo „Prestúpiť“ (na kotve alebo pri móle, do ~45 m od inej stojacej lode) | P |
| Priraziť / odraziť od mola | tlačidlo „Priraziť“ (pri móle, pod 1 uzol) / „Odraziť“ | H |
| Výhliadková plavba (MP Orava) | voľba „Výhliadková plavba“ v menu, alebo tlačidlo na lište (loď priviazaná v Prístave č. 1) | J |
| Plyn motorového člna | pravý posuvník PLYN: hore vpred, N neutrál, R spätný chod | W / S alebo ↑ / ↓ |
| MP Orava: výkon a smer | pravý okraj: páka SMER (prevodovka V / N / S, prerádzať pri výkone pod 25 %) a páka VÝKON 0–100 % | E / Q smer, W / S výkon |
| Automatický trim | tlačidlo „Trim“ | T |
| Mapa | minimapa: + / −; ťuknutie otvorí veľkú mapu (pinch = zoom, ťahanie = posun, ✕ zavrie) | N, koliesko myši, ťahanie |
| Kamera | tlačidlo, ťahanie po obrazovke | C, ťahanie myšou |
| Zvuk | tlačidlo | M |
| Kvalita obrazu | Menu → „Kvalita“: Ostrosť (plné rozlíšenie), Vyvážená (nikdy pod rozlíšenie obrazovky), Plynulosť (pri sekaní zníži rozlíšenie) | |
| Celá obrazovka | v aplikácii automaticky | F11 |
| Ukončiť hru | Menu → „Ukončiť hru“ (aplikácia Android/Windows) | |

## Vietor

Vietor nie je všade rovnaký:
- **nárazy a útlmy** – tmavšie zvlnené škvrny na vode sa posúvajú s vetrom; v náraze fúka až o 30 % silnejšie a mierne sa stáča,
- **otáčanie** – celkový smer sa pomaly mení o niekoľko stupňov sem a tam (smer „z 270°“ na ukazovateli vetra),
- **závetrie** – za kopcami a lesom na návetrnom brehu je vietor slabší a nestálejší, hladina je tam hladšia.

Na ukazovateli vetra sa zobrazí „náraz ▲“, „útlm ▼“ alebo „závetrie“. Veľká mapa ukazuje šípky miestneho vetra.

## Regata

V hlavnom menu vyber **Regata**, potom loď (plachetnice) a trať a stlač **▶ Štart** – začínaš rovno pod štartovou čiarou. Proti tebe jachtia 4 súperi (na telefóne 3) na rovnakej lodi a podľa tej istej fyziky.
- Trate (každá má svoj smer vetra): **Vtáčí ostrov** (krátka návetrná–záveterná, 2 okruhy), **Pri hrádzi** (krátky trojuholník), **Slanický ostrov** (trojuholník), **Severovýchodné rameno** (dlhé stúpanie a späť po vetre), **Veľká voda** (dlhá, 2 okruhy).
- Štart: 30 s odpočet, drž sa pod štartovou čiarou (prerušovaná čiara medzi dvoma bójami) a prejdi ju až po signále. Kto je pri signále nad čiarou, musí sa vrátiť pod ňu.
- Trať: návetrná bója proti vetru → (bočná bója → záveterná) … → cieľ = štartová čiara prejdená po vetre. Poradie bójí ukazujú HUD a mapa.
- Prednosť: loď na ľavoboku (vietor zľava) ustupuje lodi na pravoboku; na rovnakom boku ustupuje návetrná loď. Kto spôsobí dotyk, musí sa otočiť o 360° (nesplnená pokuta = +60 s).
- Počas pretekov sa neprestupuje, nekotví ani nepláva na motor. Pauza (☰ Menu): Reštart, Vzdať preteky, Výber trate.
- Preteky končia dojazdom poslednej lode výsledkovou obrazovkou (Reštart / Návrat). Po tvojom dojazde môžeš súperov preskočiť tlačidlom „⏩ Výsledky“ (ich čas sa odhadne).

## Šampionát

V hlavnom menu vyber **Šampionát**, loď a sériu: **Oravský pohár** (3 regaty) alebo **Majstrovstvá Oravy** (5 regát). Jazdí sa proti tým istým súperom na pevných tratiach, každá regata má iný vietor. Body za poradie (1. miesto = 1 bod, nedokončené = počet lodí + 1), vyhráva najmenej bodov. Po každej regate výsledky a priebežné poradie; priebeh sa ukladá a dá sa pokračovať neskôr.

## Návod

Hlavné menu alebo pauza → **📖 Návod**: obrázkový popis prístrojov, plachtenia, pretekov, šampionátu, kariéry a ovládania.

## Aktualizácie

Pri každom nahratí zmien do `main` vytvorí GitHub Actions novú verziu v [Releases](https://github.com/malecpte-prog/plachetnica-orava/releases) (APK, inštalátor a prenosné EXE, Linux AppImage, deb a rpm).
Aplikácia (Android, Windows aj Linux AppImage) pri štarte pozrie, či je v Releases novšia verzia, a v menu ponúkne **„⬇ Aktualizovať“**:
- **Android** stiahne APK a otvorí inštalátor – inštaláciu treba potvrdiť (pri prvom použití aj povoliť „Inštalovať neznáme aplikácie“ pre hru),
- **Windows** stiahne inštalátor, hru zavrie a inštalátor spustí,
- **Linux (AppImage)** stiahne nový AppImage, nahradí ním starý súbor a hru spustí znova (verzia z .deb/.rpm sa aktualizuje ručne).

Verzia hry je napísaná dole v menu.

## Prístavy a výhliadková plavba

Móla podľa ortofota: **Zátoka pri Vtáčom ostrove** (dlhé drevené mólo a plávajúce mólo, TP52 kotví v zátoke – na móla má priveľký ponor), **Slanický ostrov** (mólo s „T“ na konci) a **Prístav č. 1** na južnom brehu (plávajúce móla, domov lode MP Orava). Na mape sú označené kotvou ⚓.

- **Priraziť (H):** priplávaj bokom k mólu pod 1 uzol – posádka hodí laná a loď sa pomaly pritiahne a priviaže. Náraz do mola sa počíta.
- **Odraziť (H):** laná dole a posádka loď odstrčí od mola.
- **MP Orava:** výletná loď 26 m (jeden motor: páka výkonu a páka smeru – prevodovka; otáčkomer; je ťažká a vietor ju tlačí do boku). Voľba **Výhliadková plavba** v menu (alebo tlačidlo v Prístave č. 1, kláves J): nástup cestujúcich 15 s → Slanický ostrov → zastávka 45 s → späť. Hodnotí sa čas, nárazy a jemnosť prirazenia (1–3 ★).

## Štruktúra projektu

```
src/
  main.ts              hlavná slučka: aktualizácia, kamera, vykreslenie
  core/                matematika, stavba geometrie, materiály (shadery)
  ocean/               vlny (spektrum + FFT na grafickej karte) a materiál vody
  render/              poradie kreslenia: odraz, scéna do textúry, voda, úprava farieb
  world/               mapové dáta, terén, obloha, pamiatky, model lode, brázda
  game/                stav hry, fyzika plachetnice, vlny, regata
  ui/                  prístroje (HUD), minimapa, ovládanie, zvuk, správy
  assets/terrain/      výšky DMR 5.0, ortofoto, maska vody, krajinná pokrývka
tools/terrain/         skripty na prípravu mapových dát (Python)
android/               Android projekt (Capacitor)
src-tauri/             Windows a Linux aplikácia (Tauri)
.github/workflows/     automatické buildy APK a EXE
assets-src/icon.svg    zdroj ikony aplikácie
```

## Vývoj na počítači (voliteľné)

Potrebné: Node.js 24.

```bash
npm install
npm run dev        # hra v prehliadači na http://localhost:5173
npm run build      # produkčný build do dist/
```

Windows aplikácia lokálne: nainštaluj Rust (https://rustup.rs) a spusti `npm run win:dev`.
Android lokálne: Android Studio, potom `npm run android:sync` a `npm run android:open`.

## Mapové dáta

- Terén: **DMR 5.0** (digitálny model reliéfu z leteckého laserového skenovania, 1 m), prevzorkovaný na mriežku 5 m (`dmr5.bin`, ~6 MB). Zdroj: © ÚGKK SR, opendata.skgeodesy.sk.
  V Poľsku (mimo DMR) sú výšky z Copernicus DEM GLO-30 (`height.png`, 40 m; modrý kanál = krajinná pokrývka ESA WorldCover pre stromy a domy).
- Farba terénu: **ortofotomozaika SR 2021** (© ÚGKK SR). Celé územie 5 m/px (`orto.webp`), okolo vody do 1 km dlaždice 640 m po 1 m/px (`orto/t_i_j.webp`, 202 kusov, ~7 MB), ktoré sa načítavajú podľa vzdialenosti kamery.
- Budovy (`buildings.json`) a stromy (`trees.bin`): z digitálneho modelu povrchu **DMP 1.0** (© ÚGKK SR) mínus terén DMR 5.0; strechy od korún stromov odlišuje rovinnosť povrchu a farba v ortofote.
- Maska vody (`mask.png`, 10 m) z DMR: súvislá plocha pod hladinou 599 m. Dno jazera je **odhadnuté** (laser vidí len hladinu, verejná batymetria neexistuje): sklon brehu × vzdialenosť od brehu, ohraničené hĺbkou údolia od hrádze (42 m) proti prúdu, priemer 15 m. Modrý kanál masky = hĺbka × 5; skript `tools/terrain/bathy.py`. Z hĺbky sú značky na mape aj plytčiny (loď uviazne, ak je hĺbka menšia ako jej ponor).
- Priehradný múr: koruna 605 m n. m., dĺžka 291,5 m, poloha podľa DMR (v DMR samotný múr chýba, je odfiltrovaný ako stavba).
- Príprava dát: `tools/terrain/` – sťahovanie len potrebných častí obrovského archívu DMR (HTTP Range a rozbaľovanie od stredu prúdu), prevod S-JTSK → herné súradnice, textúry. Popis v `tools/terrain/README.md`.

## Plán

- [x] Projekt Three.js + TypeScript, prenos pôvodnej HTML verzie, buildy APK a EXE
- [x] Voda: skutočné vlny podľa vetra (FFT spektrum), odrazy, priehľadnosť pri brehu, presvitanie hrebeňov, odlesk slnka, pena na hrebeňoch, brázda, pena pri brehu
- [x] Nová obloha s oblakmi a osvetlenie (HDR, ACES)
- [x] Nový model lode (hladký trup, kabína, kokpit, kýl s bulbom, lanovie, zábradlie), plachty s vydutím, skrútením a trepotaním, tieň lode na palube a na vode
- [x] Terén z DMR 5.0 a ortofoto (dlaždice s úrovňami detailu, podrobné ortofoto pri vode)
- [x] Skutočné budovy (8 500, pôdorys a výška z leteckého laserového skenovania, farba strechy z ortofota) a stromy (385 000 na skutočných miestach so skutočnou výškou)
- [x] Viac lodí: kotvisko pri Vtáčom ostrove, výber lode v menu, kotvenie a prestupovanie, motorový čln (kĺzanie, náklon do zákruty)
- [x] Okruhová jednoplachetnica (vysedávanie, prevrátenie a vzpriamenie), malá kajutová plachetnica, TP52
- [x] Skutočné prístavy: Vtáčí ostrov, Slanický ostrov, Prístav č. 1; priraziť/odraziť; MP Orava a výhliadková plavba
