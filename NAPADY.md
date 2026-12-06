# Nápady a pripomienky (zoznam od používateľa)

Tento súbor zbiera pripomienky a nápady, aby sa nestratili. Pri plánovaní ďalšej fázy vývoja ich treba
prejsť a pripomenúť tie, ktoré sa k fáze hodia. Hotové body sa presúvajú dole do „Hotovo“.

## Pripomienky na opravu (od používateľa, po 0.1.16)
- **Most pri Námestove chýba** – vymodelovať čo najrealistickejšie (podľa ortofota, výšky z DMP, fotografií).
- **Krajší model stromov** (smreky, borovice, listnáče) a **krajší model kormidelníka** (jednoplachetnica).

### Ovládanie a prístroje podľa lode (návrh používateľa)
Každá loď má vlastné ovládanie a prístroje podľa pohonu, plachiet a vybavenia:
- **Plachetnica 8 m:** koleso kormidla, šoty hlavnej a kosatky/spinakra, pomocný motor (páka); prístroje rýchlosť, vietor, hĺbka, kompas, náklon.
- **Kajutová 6 m a jednoplachetnica:** ~~kormidelná páka (tiller)~~ hotové; jednoplachetnica navyše mečová doska.
- **TP52:** ~~regatové prístroje~~ hotové; ešte rýchlosť proti poláre (cieľová rýchlosť).
- **Motorový čln:** ~~volant, otáčkomer~~ hotové; ešte trim motora (kĺzanie), palivo.
- **MP Orava:** jeden motor (zachovať). ~~páka výkonu + páka smeru (prevodovka), otáčkomer, uhol kormidla~~ hotové; ešte radar/mapa v kormidlovni.
Riešenie: rozloženie ovládania a prístrojov ako konfigurácia pre každý typ lode (HUD + dotykové ovládanie + klávesy).

### Pirátska loď – easter egg (návrh používateľa)
- Kotví v odľahlej zátoke, **nie je v menu ani na mape**, dá sa len nájsť a prestúpiť na ňu.
- Návrh: menšia brigantína (~15 m) s ráhnovými plachtami – iná fyzika (výborne po vetre, zle proti vetru), delo na prove (len efekt).
- Návrh zapojenia: dá sa nájsť kedykoľvek vo voľnej plavbe; prvé nájdenie si hra zapamätá („Objavil si pirátsku loď!“).
  V kariére potom úloha „hľadanie pokladu“ – indície (staré mapy, odkazy v prístavoch) vedú k zátoke, odmena peniaze.

### Regaty na rôznych miestach (návrh používateľa)
- Návrh: **kombinácia** – v menu výber **miesta** (Vtáčí ostrov, Slanický ostrov, Námestovo, otvorená priehrada pri hrádzi, Ústie)
  a **typu trate** (návetrná–záveterná, trojuholník, **okolo Slanického ostrova** ako diaľková regata), dĺžky (krátka/stredná/dlhá) a počtu súperov.
- Bóje sa vždy postavia podľa **aktuálneho vetra** (pevné bóje by pri inom vetre nedávali zmysel) – na vybranom mieste ich rozmiestni súčasný `findCourse`.
- Voľba **„Náhodná regata“** vyberie miesto aj trať sama. Pred štartom náhľad trate na mape.

## Na neskôr – obsah

### Prístavy a lode
- Ďalšie prístavy: Námestovo a ďalšie podľa skutočnosti.
- Viac motorových lodí.
- Výhliadková plavba: trasa okolo východnej strany ostrova ako vyznačená trasa (bójky/značky), komentár sprievodcu.

### Kariéra a ekonomika
- Forma kariéry: **doprava** (cestujúci, náklad), **záchrana** (prevrátené lode, plavci, poruchy), **preteky**.
- Peniaze, nákup lodí a vybavenia.

### Skoršie nápady
- Prevrátenie jednoplachetnice ako **minihra** (vzpriamenie je zatiaľ automatické).
- Súperi v regate s **spinakrom/genakrom**.
- Predpísaná strana obeh bójí (zatiaľ stačí preplávať blízko).
- Počasie a denná doba, nastavenia kvality, ukladanie rekordov.

## Hotovo
- (0.1.23) Kormidelná páka (jednoplachetnica, kajutová) ide za prstom ako na obrázku: páka doľava = loď doprava. Plachetnica 8 m: kormidlo pri motore už nie je prehnane ostré (prúd od vrtule pomáha len pri malej rýchlosti), celkovo o niečo pokojnejšie otáčanie. Motor plachetnice ako na MP Orava: páka SMER (V/N/S) a páka VÝKON vedľa šôt, otáčkomer pri stiahnutých plachtách, tlačidlo Motor zrušené. Regatové prístroje (TP52 vždy, ostatné na regate): odpočet, vzdialenosť a čas k čiare, skoro/neskoro, vzdialenosť a smer k bóji, VMG k bóji a odhad času, layline, skutočný vietor, uhol k vetru s cieľovým uhlom (ostri/odpadni). Siréna MP Orava / klaksón motorového člna (tlačidlo, kláves B).
- (0.1.22) Prístroje podľa lode: otáčkomer pre motorové lode (MP Orava, motorový čln), MP Orava má páku VÝKONU a páku SMERU (prevodovka VPRED / N / SPÄŤ, prerádza sa len pri malom výkone) a panel s prevodovkou, výkonom a uhlom kormidla; kormidelná páka na jednoplachetnici a kajutovej, volant na motorovom člne. Výhliadková plavba ako voľba v menu (Android bez klávesu J).
- (0.1.20) Nový zvuk zo skutočných nahrávok (Freesound CC0): šplechot o trup, vlna pri prove, laná a plachty, vietor slabý/silný, hrkotanie lanovia, trepotanie, motory (čln, diesel, MP Orava), vŕzganie lana pri móle, kotevná reťaz, siréna, klaksón na štarte regaty.
- (0.1.20) Kvalita obrazu v menu (Ostrosť / Vyvážená / Plynulosť), rozlíšenie už neklesá pod rozlíšenie obrazovky (Vyvážená), vyhladzovanie hrán FXAA na telefóne.
- (0.1.18) MP Orava prerobená podľa fotografií (modré dno, nápis MP-ORAVA, salón s radom okien, horná paluba s lavicami a záchrannými kruhmi, kormidlovňa so stožiarom), slovenská vlajka so štátnym znakom, funkčný pohľad z kormidlovne.
- (0.1.18) Menu počas hry = pauza s tlačidlom „▶ Pokračovať“ (Esc).
- (0.1.18) Automatická aktualizácia z GitHub Releases (Android: stiahne APK a otvorí inštalátor; Windows: stiahne a spustí inštalátor).
- (0.1.16) Prístavy: Zátoka pri Vtáčom ostrove (dve móla + kotvisko pre TP52), Slanický ostrov (mólo s „T“), Prístav č. 1 (dve plávajúce móla).
- (0.1.16) „Priraziť“ (H): loď sa pomaly pritiahne bokom k mólu a priviaže; „Odraziť“ ju odviaže a odstrčí od mola.
- (0.1.16) Výletná loď MP Orava a výhliadková plavba Prístav č. 1 → Slanický ostrov → späť; zastávka skrátená na 45 s (namiesto 25 min), hodnotenie hviezdičkami.
- (0.1.15) Spinaker/genaker:
  - pri prehadzovaní sa pretočí okolo provy;
  - na jednej strane už nie je opačne vydutý.
- (0.1.15) Zvuk:
  - šplechot vody o trup, šum pri prove a brázde, náraz provy do vlny;
  - vietor podľa sily, nárazov a závetria (menej syčania).
- (0.1.15) Zariadenie sa počas hry neuspáva.
- (0.1.15) Tlačidlo celej obrazovky je odstránené, v menu pribudlo „Ukončiť hru“ (aplikácia Android/Windows).
