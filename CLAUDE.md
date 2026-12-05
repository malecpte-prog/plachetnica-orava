# Plachetnica: Orava – poznámky pre vývoj

- Používateľ nie je vývojár: testuje a rozhoduje. Komunikácia a texty v hre sú **po slovensky**.
- Hra: `src/` (Three.js + TypeScript, Vite). Android: `android/` (Capacitor 9, vyžaduje Node 24). Windows: `src-tauri/` (Tauri 2, NSIS).
- Buildy APK/EXE robí `.github/workflows/build.yml`; lokálne overenie: `npm run build` a hra v Chromiu (Playwright).
- Kód je prenesený z pôvodnej jednosúborovej HTML verzie; vlny: spektrum `src/ocean/spectrum.ts`, FFT na GPU `src/ocean/fft.ts`, materiál `src/ocean/ocean.ts`. Fyzika berie výšku hladiny z tých istých zložiek (`W.comps` v `src/game/waves.ts`) – loď sedí na vykreslených vlnách.
- Súradnice: x = východ, z = juh (metre), y = nadmorská výška; hladina WL = 599 m. Prepočet GPS: `geo(lat, lon)` v `src/world/data.ts`.
- Náhodné rozmiestnenie domov/krížov/oblakov ide z jedného deterministického generátora (`srnd`) – poradie stavby v `main.ts` nemeniť.
- Farby: lineárne HDR, výstup ACES + sRGB (`src/render/pipeline.ts`). Farby vrcholov sa v shaderi prevádzajú `pow(c, 2.2)`. Voda je na vrstve 1 a kreslí sa až po scéne (berie z nej lom svetla a hĺbku).
- Loď: tvar trupu `src/world/boatModel.ts` (funkcie halfB/sheer/hullPt), plachty a ich tvar `src/world/boat.ts`, materiály `src/world/boatMaterials.ts`, tieň `src/render/shadow.ts` (vrstva 2).
- Ladenie: `?debug` → `window.orava.ocean.uDbg.value` (1 bez peny, 2 bez odlesku, 3 masky peny, 4 hrúbka vody).
- Test FFT: `npm run dev` a `http://localhost:5173/tests/fft-test.html`.
