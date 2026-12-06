# Plachetnica: Orava – poznámky pre vývoj

- Používateľ nie je vývojár: testuje a rozhoduje. Komunikácia a texty v hre sú **po slovensky**.
- Hra: `src/` (Three.js + TypeScript, Vite). Android: `android/` (Capacitor 9, vyžaduje Node 24). Windows: `src-tauri/` (Tauri 2, NSIS).
- Buildy APK/EXE robí `.github/workflows/build.yml`; lokálne overenie: `npm run build` a hra v Chromiu (Playwright).
- Kód je prenesený z pôvodnej jednosúborovej HTML verzie; vlny: spektrum `src/ocean/spectrum.ts`, FFT na GPU `src/ocean/fft.ts`, materiál `src/ocean/ocean.ts`. Fyzika berie výšku hladiny z tých istých zložiek (`W.comps` v `src/game/waves.ts`) – loď sedí na vykreslených vlnách.
- Súradnice: x = východ, z = juh (metre), y = nadmorská výška; hladina WL = 599 m. Prepočet GPS: `geo(lat, lon)` v `src/world/data.ts`.
- Náhodné rozmiestnenie krížov/oblakov ide z jedného deterministického generátora (`srnd`) – poradie stavby v `main.ts` nemeniť.
- Farby: lineárne HDR, výstup ACES + sRGB (`src/render/pipeline.ts`). Farby vrcholov sa v shaderi prevádzajú `pow(c, 2.2)`. Voda je na vrstve 1 a kreslí sa až po scéne (berie z nej lom svetla a hĺbku).
- Loď: tvar trupu `src/world/boatModel.ts` (funkcie halfB/sheer/hullPt), plachty a ich tvar `src/world/boat.ts`, materiály `src/world/boatMaterials.ts`, tieň `src/render/shadow.ts` (vrstva 2).
- Lode: typy a rozmery `src/game/boats.ts` (`DEFS`), stav lode `makeBoat` v `src/game/state.ts`. `B` je loď, na ktorej je hráč (živá väzba `export let B`, prepína `setActive`), `fleet` všetky lode. Lode, na ktorých hráč nie je, sú vždy na kotve (`anchorPhysics`). Kotvisko `KOTVISKO` v `state.ts`. Modely: plachetnica `boatModel.ts` (kajutová a TP52 sú jej zmenšená/zväčšená verzia cez `SPECS` v `boat.ts` a mapovanie bodov `map` v `SmoothBuilder`), motorový čln `runaboutModel.ts`, jednoplachetnica s kormidelníkom `dinghyModel.ts`, pohľady `buildBoatView` v `boat.ts`. Fyzikálne parametre typov: tabuľka `PHYS` v `physics.ts` (plochy plachiet, hmotnosť, vzpriamujúci moment RM…). Jednoplachetnica: `B.head` = vysedávanie, `B.side` = strana kormidelníka, prevrátenie `capsized`/`righting`.
- Režim hry `G.mode` (voľná plavba / regata) sa volí v menu (`#menu`, `input.ts`). Mapa/navigačná karta: `src/ui/chart.ts` (zoom kroky, veľká mapa, hĺbkové značky). Hĺbka dna `depthAt` v `data.ts` (modrý kanál `mask.png`, odhad z `tools/terrain/bathy.py`); ponor `draft` v `DEFS`.
- Výkon: stromy majú LOD (`trees.ts`: low-poly všade + detailné do `hiDist`), terén hrubšiu mriežku v diaľke, `main.ts` automaticky znižuje kvalitu (`LEVELS`, `dbg.level(l)`), keď priemerný snímok trvá > 21 ms.
- Terén: `src/world/ground.ts` – výšky v textúre (RG8, 16 bit), štvorstrom uzlov 2560→320 m s mriežkou 64×64 (mobil 32), sukne proti švom; ortofoto základ + podrobné dlaždice. `groundH` v `data.ts` číta tie isté výšky (`HQ`, 5 m). Budovy (`buildings.ts`, `buildings.json`) a stromy (`trees.ts`, `trees.bin`) sú zo skutočných dát: výška povrchu DMP 1.0 − DMR 5.0 + farba z ortofota.
- Mapové dáta sa generujú skriptami v `tools/terrain/` (Python, mimo buildu).
- Ladenie: `?debug` → `window.orava.ocean.uDbg.value` (1 bez peny, 2 bez odlesku, 3 masky peny, 4 hrúbka vody); `window.orava.dbg.dist` = vzdialenosť kamery, `window.orava.ground` = terén.
- Test FFT: `npm run dev` a `http://localhost:5173/tests/fft-test.html`.
