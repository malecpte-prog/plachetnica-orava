# Plachetnica: Orava

Simulátor plachetnice na reálnej mape Oravskej priehrady – pre **Windows** a **Android**.

Technológia: **Three.js + TypeScript (Vite)**, Android cez **Capacitor**, Windows cez **Tauri**.
APK a EXE sa zostavujú automaticky cez **GitHub Actions**.

## Stiahnutie testovacej verzie

1. Na GitHube otvor záložku **Actions** → posledný zelený beh **Build APK a EXE**.
2. Dole v časti **Artifacts** stiahni:
   - `Plachetnica-Orava-Android-…` → v ZIP-e je `.apk` (Android),
   - `Plachetnica-Orava-Windows-…` → v ZIP-e je `…-instalator.exe` a `…-portable.exe` (Windows).
3. Oficiálne verzie (značka `v0.2.0` a pod.) sa objavia v časti **Releases** – tam sa súbory sťahujú priamo, bez ZIP-u.

**Android:** APK skopíruj do telefónu a otvor. Telefón sa spýta na povolenie „inštalovať z neznámych zdrojov“ – povoľ to pre aplikáciu, z ktorej APK otváraš (Súbory, Chrome…). Nové verzie sa inštalujú cez starú, odinštalovať netreba.

**Windows:** `…-instalator.exe` hru nainštaluje (do Štartu aj na plochu). `…-portable.exe` sa spustí priamo bez inštalácie (potrebuje Microsoft Edge WebView2, ktorý je vo Windows 10/11 bežne prítomný). Windows SmartScreen môže upozorniť na „neznámeho vydavateľa“ – klikni na *Ďalšie informácie → Spustiť aj tak* (aplikácia zatiaľ nie je digitálne podpísaná).

## Ovládanie

| | Dotyk | Klávesnica / myš |
|---|---|---|
| Kormidlo | ľavý palec, ťahaj doľava/doprava | A / D alebo ← / → |
| Hlavná plachta | pravý posuvník HLAVNÁ (hore povoľ, dole pritiahni) | W povoľ / S pritiahni |
| Kosatka / spinaker | pravý posuvník KOSAT./SPI | ↑ povoľ / ↓ pritiahni |
| Výmena kosatka ⇄ spinaker | tlačidlo | medzerník |
| Automatický trim | tlačidlo „Trim“ | T |
| Kamera | tlačidlo, ťahanie po obrazovke | C, ťahanie myšou |
| Zvuk | tlačidlo | M |
| Celá obrazovka | tlačidlo „⛶ Celá“ | F11 |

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
  assets/terrain/      výšková mapa (Copernicus DEM 30 m) a maska vody (ESA WorldCover 10 m)
android/               Android projekt (Capacitor)
src-tauri/             Windows aplikácia (Tauri)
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

- Terén: Copernicus DEM GLO-30, mriežka 40 m, výška kódovaná v `height.png` (R,G = 16 bit, výška = hodnota/8 + 500 m; B = trieda krajiny).
- Breh a krajina: ESA WorldCover 10 m, maska vody v `mask.png` (mriežka 20 m).
- Hladina 599 m n. m., priehradný múr: koruna 605 m n. m., 26 blokov.

## Plán

- [x] Projekt Three.js + TypeScript, prenos pôvodnej HTML verzie, buildy APK a EXE
- [x] Voda: skutočné vlny podľa vetra (FFT spektrum), odrazy, priehľadnosť pri brehu, presvitanie hrebeňov, odlesk slnka, pena na hrebeňoch, brázda, pena pri brehu
- [x] Nová obloha s oblakmi a osvetlenie (HDR, ACES)
- [x] Nový model lode (hladký trup, kabína, kokpit, kýl s bulbom, lanovie, zábradlie), plachty s vydutím, skrútením a trepotaním, tieň lode na palube a na vode
- [ ] Terén z DMR 5.0 (1 m) a ortofoto zo ZBGIS
- [ ] Budovy zo ZBGIS
