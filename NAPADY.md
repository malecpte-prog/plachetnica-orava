# Nápady a pripomienky (zoznam od používateľa)

Tento súbor zbiera pripomienky a nápady, aby sa nestratili. Pri plánovaní ďalšej fázy vývoja ich treba
prejsť a pripomenúť tie, ktoré sa k fáze hodia. Hotové body sa presúvajú dole do „Hotovo“.

## Pripomienky na opravu (od používateľa, po 0.1.16)
- **Zvuk je katastrofa** – treba ho vyrobiť úplne inak (nie syntetizovaný šum; skôr skutočné nahrávky vody, vetra, motora a lanovia, prelínané podľa rýchlosti a vetra).
- **Viditeľné pixely / rozlíšenie:** hra kreslí v rozlíšení obrazovky × 1,5 (max.) a pri pomalých snímkach si ho sama znižuje až na 0,7×; na mobile je vypnuté vyhladzovanie hrán.
  Riešenie: nastavenie kvality v menu (napr. „Ostrosť pred plynulosťou“), nespúšťať automatické znižovanie pod 1×, vyhladzovanie hrán aj na mobile.
- **Most pri Námestove chýba** – vymodelovať čo najrealistickejšie (podľa ortofota, výšky z DMP, fotografií).
- **Krajší model stromov** (smreky, borovice, listnáče) a **krajší model kormidelníka** (jednoplachetnica).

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
