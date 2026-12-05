# Plachetnica: Orava – poznámky pre vývoj

- Používateľ nie je vývojár: testuje a rozhoduje. Komunikácia a texty v hre sú **po slovensky**.
- Hra: `src/` (Three.js + TypeScript, Vite). Android: `android/` (Capacitor 9, vyžaduje Node 24). Windows: `src-tauri/` (Tauri 2, NSIS).
- Buildy APK/EXE robí `.github/workflows/build.yml`; lokálne overenie: `npm run build` a hra v Chromiu (Playwright).
- Kód je prenesený z pôvodnej jednosúborovej HTML verzie; fyzika (`src/game/physics.ts`) a vlny (`src/game/waves.ts`) musia zostať v súlade so shaderom vody (`src/world/water.ts`).
- Súradnice: x = východ, z = juh (metre), y = nadmorská výška; hladina WL = 599 m. Prepočet GPS: `geo(lat, lon)` v `src/world/data.ts`.
- Náhodné rozmiestnenie domov/krížov/oblakov ide z jedného deterministického generátora (`srnd`) – poradie stavby v `main.ts` nemeniť.
- `THREE.ColorManagement` je vypnutý (pôvodné farby 1:1); pri prechode na PBR materiály to treba prehodnotiť.
