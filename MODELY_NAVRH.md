# Návrh: hotové 3D modely (stromy, lode, ľudia) – Plachetnica: Orava

Zatiaľ len návrh, v kóde sa nič nemenilo.

## Najdôležitejšie zistenie: licencia vs. verejný GitHub

Repozitár hry je **verejný** a v ňom sú aj všetky súbory hry (modely, textúry). Ktorýkoľvek model, ktorý tam dáme, si teda môže ktokoľvek stiahnuť.

- Platené a „štandardné“ licencie (Fab, CGTrader, TurboSquid, Mixamo, platené modely zo Sketchfabu) dovoľujú model **použiť v hre**, ale **zakazujú ho sprístupniť ďalej** ako samostatný súbor. Verejný repozitár je presne to.
- Prepnúť repozitár na súkromný nie je jednoduché: automatické aktualizácie hry (`src/platform/update.ts`) sťahujú novú verziu z verejných GitHub Releases. Pri súkromnom repozitári by prestali fungovať.

**Odporúčanie:** používať len modely s voľnou licenciou:
- **CC0** – bez podmienok;
- **CC-BY** – stačí uviesť autora;
- **MIT**.

Pozor na **CC-BY-NC** (zákaz komerčného použitia): ak bude YouTube kanál speňažený, je to riziko. Vyhnúť sa aj **ND** (zákaz úprav), lebo modely budeme musieť zjednodušiť.

## Porovnanie zdrojov

| Zdroj | Licencia | Môže ísť do verejného repa? | Kvalita / vhodnosť | Verdikt |
|---|---|---|---|---|
| **Sketchfab** | Každý model inak (CC0, CC-BY, CC-BY-NC…, plus platený Store) | ✅ iba CC0 / CC-BY | Lode a člny: veľký výber, ale kvalita aj počet trojuholníkov kolíšu; plachty bývajú zlúčené s trupom | **Áno, s ručným výberom** – hlavný zdroj lodí a stromov |
| **Poly Haven** | CC0 (najlepšia možná) | ✅ | Výborná kvalita, ale stromov je málo a sú extrémne podrobné (napr. „tree_small_02“ má ~5 mil. trojuholníkov). Výborné textúry terénu, skaly, pníky, kmene, HDRI oblohy. | **Áno** – textúry terénu, skaly, detaily; stromy len po veľkom zjednodušení |
| **Fab** (Epic) | Fab Standard License (dá sa použiť aj mimo Unreal) | ❌ zakazuje šírenie súborov | Špičková (Megascans) | **Nie**, kým je repozitár verejný |
| **Mixamo** (Adobe) | Zdarma pre hry, ale nie šírenie surových súborov | ❌ (verejné repo = šírenie) | Postavy skôr „herné“, animácie dobré | **Nie** – náhrada nižšie (Rocketbox) |
| **Ready Player Me** | — | — | Služba **skončila 31. 1. 2026** (kúpil ju Netflix) | **Nie** – už neexistuje |
| **CGTrader** | Royalty-free, nesmie sa sprístupniť používateľom | ❌ | Veľký výber, často FBX/OBJ | **Nie** |
| **TurboSquid** | Royalty-free, zakazuje sprístupniť model používateľom aj otvorené formáty | ❌ | Veľký výber | **Nie** |

### Doplnok, ktorý v zozname nebol a je pre ľudí najlepší: Microsoft Rocketbox

- **Licencia MIT**, oficiálny repozitár `github.com/microsoft/Microsoft-Rocketbox`. Overil som, že licenčný súbor je MIT a že sa repozitár dá stiahnuť priamo z tohto prostredia.
- 115 realistických postáv s kostrou: dospelí, deti, rôzne oblečenie. Celá knižnica má jednu spoločnú kostru, takže pózy a animácie sedia na všetky postavy.
- Stovky animácií vrátane **sedenia**. V knižnici sú aj **kačice, husi a labute**, čo sa na jazero výborne hodí.
- Formát FBX: prevedieme na .glb a textúry zmenšíme (jedna postava má teraz ~95 MB, po úprave asi 1–3 MB).
- Kormidelníka v jednoplachetnici nemusíme animovať zo súboru. Jeho kosti (trup, ruky, hlava) môže hýbať priamo fyzika: vysedávanie, držanie otěže a kormidla, ako dnes.

## Technické podmienky (prečo to nie je len „vložiť model“)

1. **Naše osvetlenie a hmla:** hra kreslí všetko vlastnými shadermi. Model z .glb treba prepojiť s naším slnkom, hmlou, počasím a tieňom, inak by v hmle alebo v noci „svietil“. Raz sa napíše spoločný prevodník a potom funguje pre všetky modely.
2. **Výkon:** na Orave je 385 tisíc stromov. Skutočný model môže byť len pri kamere (stovky kusov); ďalej treba zjednodušenú verziu a v diaľke „impostor“ (obrázok stromu na plôške). Pri telefóne je limit ešte prísnejší.
3. **Lode sa hýbu po častiach:** plachty menia tvar podľa fyziky, otáča sa ráhno, kormidlo aj sťažeň. Z hotovej lode použijeme **trup, palubu a vybavenie**; plachty a lanoví ostanú naše, prepočítavané fyzikou. Rozmery musia sedieť s `DEFS` v `boats.ts`, aby sa nezmenila fyzika ani zrážky.
4. **Úprava modelov:** zjednodušenie, kompresia (meshopt/Draco), zmenšenie textúr (WebP/KTX2) a prevod FBX na .glb robím nástrojmi `gltf-transform` a `FBX2glTF`. V tomto prostredí fungujú, na vašom počítači netreba nič inštalovať.
5. **Sieť:** stránky Sketchfab, Poly Haven, Fab a ďalšie sú teraz z tohto prostredia **zablokované** (GitHub funguje). Možnosti:
   - povolím v nastaveniach prostredia `api.polyhaven.com`, `dl.polyhaven.org` a `api.sketchfab.com` (pri Sketchfabe zadáte cez bezpečný formulár svoj API kľúč, ktorý ja nevidím) a modely stiahnem sám;
   - alebo modely stiahnete vy a nahráte ich na GitHub do priečinka projektu.
6. **Autori:** pri CC-BY treba uviesť autora. Pridal by som súbor `MODELY_ZDROJE.md` (ako dnes `ZDROJE.md` pre zvuky) a krátku sekciu „Autori modelov“ do návodu v hre.

## Navrhované riešenie po krokoch

Každý krok je samostatná verzia a dá sa vrátiť.

### Krok 1 – Základ: načítanie .glb s naším osvetlením
- **Súbory:** nový `src/world/gltf.ts` (načítanie a prevod materiálov), `src/core/materials.ts` (textúrový variant nášho PBR shadera s hmlou a tieňom), `MODELY_ZDROJE.md`.
- **Overenie:** jeden skúšobný CC0 model (napr. skala alebo pník z Poly Havenu) pri móle. Musí správne stmavnúť v noci, zmiznúť v hmle a odrážať sa vo vode. `npm run build` a screenshoty z PC aj telefónu.

### Krok 2 – Ľudia (Rocketbox, MIT)
- Najprv kormidelník jednoplachetnice: kosti riadi fyzika (vysedávanie). Potom posádka 8 m lode a TP52, kapitán a cestujúci na MP Orava, ľudia na mólach.
- **Súbory:** `src/world/people.ts` (nový), `src/world/boat.ts`, `src/world/dinghyModel.ts` (náhrada `buildSailor`), `src/world/piers.ts`, `src/assets/models/people/*.glb`.
- **Overenie:**
  - pri vysedávaní sa postava nakláňa;
  - pri prevrátení ostane v lodi;
  - FPS na telefóne;
  - veľkosť APK.

### Krok 3 – Stromy zblízka
- 2–3 druhy (smrek, borovica, listnáč) z CC0 / CC-BY zdrojov, zjednodušené na niekoľko tisíc trojuholníkov.
- Podrobný model len do ~150 m (na telefóne menej), ďalej impostor, v diaľke súčasné jednoduché stromy. Polohy ostávajú zo skutočných dát.
- **Súbory:** `src/world/trees.ts`, `src/assets/models/trees/*.glb`.
- **Overenie:** pohľad z brehu aj z vody, prechod medzi blízkymi a vzdialenými stromami nesmie „preskakovať“, FPS a automatická kvalita.

### Krok 4 – Lode v pozadí
- Lode na kotve a pri mólach, člny a šlapadlá z vybraných CC0 / CC-BY modelov. Nemajú fyziku plachiet, preto je to najmenej rizikové.
- **Súbory:** `src/world/props.ts` (nový), `src/game/harbors.ts` (rozmiestnenie), `src/assets/models/boats/*.glb`.
- **Overenie:** zrážky s nimi fungujú ako dnes (`fleetCollide`, mólo).

### Krok 5 – Hráčove lode
- Postupne trupy: najprv motorový čln (nemá plachty), potom 8 m loď a TP52. Plachty a lanoví ostanú naše.
- **Súbory:** `src/world/boat.ts`, `runaboutModel.ts` / `boatModel.ts`, `src/assets/models/boats/*.glb`.
- **Overenie:**
  - rozmery a ponor sedia s fyzikou;
  - most, mólo a plytčina fungujú;
  - zrážky;
  - screenshoty.

### Krok 6 – Detaily prírody (Poly Haven, CC0)
- Skaly na brehu, pníky, kríky a textúry terénu zblízka (prepojené s krokom 7 z auditu grafiky).

## Čo od vás budem potrebovať

1. **Súhlas s pravidlom „len CC0 / CC-BY / MIT“**. Alebo rozhodnutie, že chcete aj platené modely: potom treba vyriešiť súkromný repozitár a aktualizácie inak.
2. **Spôsob sťahovania:** povoliť sieť pre Poly Haven a Sketchfab (odporúčam), alebo budete modely sťahovať vy.
3. Pri lodiach si môžete na Sketchfabe vybrať modely, ktoré sa vám páčia (filter *Downloadable* a licencia *CC0* alebo *CC Attribution*), a poslať mi odkazy. Skontrolujem licenciu, počet trojuholníkov a či sa dajú oddeliť plachty.

**Odporúčaný začiatok:** Krok 1 a hneď Krok 2 s postavami Rocketbox. Licencia je istá, zdroj je dostupný už teraz a ľudia dnes vyzerajú najslabšie.
