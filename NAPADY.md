# Nápady a pripomienky (zoznam od používateľa)

Tento súbor zbiera pripomienky a nápady, aby sa nestratili. Pri plánovaní ďalšej fázy vývoja ich treba
prejsť a pripomenúť tie, ktoré sa k fáze hodia. Hotové body sa presúvajú dole do „Hotovo“.

## Pripomienky na opravu (od používateľa, po 0.1.16)

### Ovládanie a prístroje podľa lode (návrh používateľa)
Každá loď má vlastné ovládanie a prístroje podľa pohonu, plachiet a vybavenia:
- **Plachetnica 8 m:** koleso kormidla, šoty hlavnej a kosatky/spinakra, pomocný motor (páka); prístroje rýchlosť, vietor, hĺbka, kompas, náklon.
- **Kajutová 6 m a jednoplachetnica:** ~~kormidelná páka (tiller)~~ hotové; jednoplachetnica navyše mečová doska.
- **TP52:** ~~regatové prístroje, cieľová rýchlosť podľa poláry~~ hotové.
- **Motorový čln:** ~~volant, otáčkomer, trim motora, palivo~~ hotové.
- **MP Orava:** jeden motor (zachovať). ~~páka výkonu + páka smeru (prevodovka), otáčkomer, uhol kormidla, radar~~ hotové.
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

### Režimy hry – návrh (od 0.1.26 sú v menu štyri voľby; kariéra od 0.1.27 – prvá verzia, šampionát zatiaľ „pripravujeme“)
Ekonomika (peniaze) je **len v kariére**.

**Voľná plavba** (ako teraz)
- Všetky lode hneď k dispozícii, prestupovanie, výhliadková plavba s MP Orava, objavovanie skrytých lodí.
- Voľba vetra (sila, smer, nárazy), neskôr počasia a dennej doby. Bez peňazí a bez úloh.

**Regata** (jedna rýchla regata)
- Výber lode, miesta a typu trate (pozri „Regaty na rôznych miestach“), dĺžky, počtu a sily súperov, vetra; „Náhodná regata“.
- Bóje sa postavia podľa aktuálneho vetra. Výsledky a najlepší čas sa ukladajú.

**Šampionát** (séria regát)
- 4–6 rozjázd na rôznych tratiach Oravy, stále tá istá trieda lodí (jednoplachetnice / 8 m / TP52) a tí istí súperi s menami.
- Bodovanie ako v jachtingu: 1. miesto = 1 bod, 2. = 2 body…; po 4 rozjazdách sa najhoršia škrtá; priebežná tabuľka po každej rozjazde.
- Medzi rozjazdami sa mení vietor (ľahký / stredný / silný). Na konci pohár a zápis do siene slávy. Postup sa ukladá (dá sa prerušiť).
- Neskôr: seriál na viacerých jazerách (Liptovská Mara, Zemplínska šírava, …).

**Kariéra** (otvorená priehrada s aktivitami a peniazmi)
- *Hotové v 0.1.27:* uloženie, peniaze, reputácia, vlastnené lode, panel „Úlohy“ v prístavoch, škola (3 lekcie → preukaz vodcu), doprava, hostia, klubové preteky, MP Orava s kapitánskym preukazom, lodenica, opravy po nárazoch, Santa María. *Ešte chýba:* palivo a poplatky, viac lekcií (obrat, kotvenie), pirát/poklad, plavec vo vode, hodnosti podľa reputácie. (Záchrana, vylepšenia a ikony na mape sú od 0.1.28.)
- Svet ako voľná plavba; v prístavoch sú **body aktivít** (ikona na mape) – priplávaš, priraziš a aktivitu prijmeš.
- Začiatok: jednoplachetnica a malý rozpočet; ďalšie lode sa kupujú (predajňa v prístave) alebo objavia (Santa María, pirátska loď).
- Aktivity:
  - **Jachtárska škola** – prvé úlohy ako návod: odraziť, plachty, obrat, halza, pristátie, kotvenie (odmena + licencia).
  - **Klubové preteky** – regata za štartovné, odmena podľa poradia, reputácia.
  - **Plavba s hosťami / charter** – odvez hostí z prístavu na Slanický ostrov a späť; hodnotí sa čas a pohodlie (malý náklon, jemné pristátie).
  - **Výhliadkové plavby MP Orava** – po získaní kapitánskej licencie, platí sa za cestujúcich.
  - **Doprava** – balík / zásoby do iného prístavu v časovom limite.
  - **Záchrana** – prevrátená jednoplachetnica, čln bez paliva (odtiahnuť), plavec vo vode.
- Peniaze: príjmy z aktivít; výdavky: poplatok za mólo/kotvisko, opravy po nárazoch, palivo (motorové lode), údržba plachiet.
- Vylepšenia lodí: nové plachty (rýchlosť), automatický trim, silnejší motor, hĺbkomer s varovaním, radar na MP Orava.
- Licencie a reputácia otvárajú ďalšie aktivity a lode (preukaz vodcu malého plavidla → motorové lode, kapitán → MP Orava).
- Ukladanie hry (pokračovať po reštarte).
- **Santa María v kariére:** po objavení sa nepotopí, pridá sa medzi vlastnené lode a dá sa používať; veslica tiež.

### Ďalšie návrhy (Claude)
- **Počasie a denná doba:** ranné bezvetrie, poobedňajšia termika, búrka s varovaním a nárazmi, západ slnka, nočné svetlá na bójach a lodiach.
- **Časovky / duch:** obeh okolo Slanického ostrova na čas, „duch“ najlepšej jazdy ako priesvitná loď.
- **Fotorežim:** voľná kamera, skrytie prístrojov.
- **Ovládanie gamepadom** (Windows aj Android).
- Ďalšie skryté veci: pirátska loď (už v zozname), potopený vrak na dne viditeľný pri plytkej vode, stará drevená plť pri Ústí.

### Skoršie nápady
- Prevrátenie jednoplachetnice ako **minihra** (vzpriamenie je zatiaľ automatické).
- Súperi v regate s **spinakrom/genakrom**.
- Predpísaná strana obeh bójí (zatiaľ stačí preplávať blízko).
- Počasie a denná doba, nastavenia kvality, ukladanie rekordov.

## Hotovo
- (0.1.56) **Budovy znova** (pripomienka: „biele krabice s oknami“, svetlá nabiehali pomaly naraz): rodinné domy majú farebné omietky, časť sú drevenice so zrubom, paneláky farebné parapetné panely alebo pásy a balkóny; dvere, parapety s tieňom, zapustené okná, žalúzie, podkrovné okná v štítoch, komíny, atika. Svetlá: každý dom sa rozsvieti pri inej tme – so západom pribúdajú; v dome sa okná zapínajú a zhasínajú po jednom (nie naraz), časť svieti celý večer, v noci postupne zhasínajú. Niektoré okná blikajú modro ako televízor.
- (0.1.57) **Kostoly a tmavšie fasády** (pripomienka: „stále príliš svetlé krabice, kostol takmer biely bez okien, Slanický ostrov svieti z diaľky“): kostoly v Námestove a na Slanickom ostrove majú vysoké okná s oblúkom a olovenými priečkami, zvonicu so žalúziami, hodiny s ručičkami podľa času hry, oblúkový portál, lizény a rímsu; v noci sú nasvietené reflektormi. Omietky odrážajú realistických ~50 % svetla (predtým ~75 %), fasády z diaľky tmavnú podľa podielu okien. Pri oblačnosti je vzduch hmlistejší – vzdialené budovy a ostrov strácajú kontrast.
- (0.1.58) **Hrádza podľa fotiek a ortofota**: betónová hrádza s mierne zalomenou korunou, konkávnym vzdušným lícom (tmavé šmuhy, dilatačné škáry, mach pri päte), cesta s čiarami, modré zábradlie na oboch stranách, **lampy, ktoré sa večer rozsvecujú postupne** a osvetľujú cestu. Dva **núdzové priepady** pod mostom s uzávermi, z ktorých **steká voda** (hladká na začiatku, potom biela pena, prúd z lyžiny dopadá do vývaru s hmlou a penou), šikmý prah vo vývare, múry kanálov a koryto Oravy pod hrádzou. Žltá **elektráreň** s radmi okien (v noci svieti), plošina rozvodne s transformátormi a portálmi, červený portálový žeriav a kontajnery na strane jazera, vtokový objekt na východnom konci. Stromy už nerastú na hrádzi ani na elektrárni.
- (0.1.59) **Reliéf povrchov (normály)**: strechy (hrany radov a oblé škridly, drážky plechu), steny (nerovná omietka, guľatina zrubov, škáry medzi panelmi panelákov) a betón hrádze (dilatačné a pracovné škáry, nerovnosti) zachytávajú svetlo a tiene najmä pri nízkom slnku. Počíta sa v shaderi bez textúr, v diaľke sa vypína. Ďalší krok: breh (štrk, kamene) s normálovými mapami z Poly Haven.
- (0.1.55) **Linux – Fedora:** AppImage na Fedore 45 s grafikou NVIDIA kreslil len menu (čierna 3D scéna, pád grafiky WebKitu). Pribudol balík `…-linux.rpm` pre Fedoru, ktorý používa systémový WebKitGTK; pri NVIDIA hra navyše vypína explicitnú synchronizáciu.
- (0.1.54) **Budovy** (krok 1 ďalšej fázy grafiky): steny majú okná po podlažiach (rám, sklo s odrazom oblohy a odleskom slnka), sokel, špinu pri zemi a tieň pod strechou. Strechy: červenohnedé sú škridlové (rady škridiel), ostatné plechové s drážkami a leskom, ploché s nerovnosťami. Menšie domy, ktoré laser zameral ako ploché, majú šikmú strechu. Za súmraku a v noci sa v časti okien svieti (odráža sa aj na vode). V diaľke sa okná plynulo zlejú do farby fasády – nič nebliká.
- (0.1.53) **Linux** (požiadavka používateľa): hra sa zostavuje aj pre Linux – `…-linux.AppImage` (spustí sa na väčšine distribúcií, sama sa aktualizuje) a `…-linux.deb` (Ubuntu/Debian, aktualizácia ručne). Tlačidlo Ukončiť hru funguje, pri grafike NVIDIA hra sama zapne náhradné kreslenie okna.
- (0.1.52) **Pruhy na oblohe** (chyba nahlásená používateľom): oblaky sa ukladali do rovných šikmých pruhov (najviac pri zamračenom počasí). Príčinou bol generátor šumu oblakov, ktorého hodnoty sa pravidelne opakovali v jednom smere – nahradený generátorom bez opakovania, oblaky sú prirodzene nepravidelné.
- (0.1.50) **Atmosféra počas dňa** (krok 5 návrhu grafiky): ráno a podvečer je svetlo teplejšie už pri vyššom slnku (deň sa mení postupne, nie len tesne pred západom), pri západe a východe je nízko nad obzorom v smere slnka zlatá žiara a slnečný kotúč je pri obzore oranžový a slabší (nie biely). Súmrak je zlatší, menej fialový.
- (0.1.49) **Stromy** (krok 4 návrhu grafiky): stromy vrhajú na zem tiene podľa polohy slnka (ráno a večer dlhé, na poludnie krátke pod korunou), pod korunami je zem tmavšia. Spodok a vnútro korún sú v hustom lese zatienené, osamelé stromy presvetlené. Les sa kýve v tých istých nárazoch vetra, ktoré vidno na vode – v náraze sa ohne a rozkýve, v útlme stíchne. Mokrý štrk pri vode sa už menej trblieta.
- (0.1.48) **Brázda** (krok 3 návrhu grafiky): podľa veľkosti a rýchlosti lode – pomalá plachetnica má vlnu pri prove a slabú stopu, MP Orava dlhé ramená V a priečne vlny, motorový čln pri kĺzaní úzky klin a súvislú bielu penu za kormou. Ramená brázdy sú skutočné vlny (menia lesk a odraz hladiny), za loďou ostáva dlhá uhladená a svetlejšia stopa, ktorá sa pomaly rozplýva. Brázdu majú aj súperi v regate a ostatné idúce lode v okolí.
- (0.1.47) **Zem a svahy** (krok 2 návrhu grafiky): krajina už nemá modrozelený nádych leteckej snímky – lúky a lesy sú prirodzene žltozelené. Zblízka sa zdvihli tmavé modré škvrny (tiene korún zapečené v snímke, stromy už vrhajú vlastné), tráva má škvrny sviežej a suchšej trávy a jemný reliéf, ktorý reaguje na slnko. Na strmých svahoch presvitá hlina a kamienky.
- (0.1.46) **Pobrežie** (krok 1 návrhu grafiky): pri vode je skutočný breh – štrk, okruhliaky a bahno s kameňmi (textúry Poly Haven, rôzne podľa sklonu a miesta), tmavý mokrý pás s lesklým odleskom oblohy a slnka, ktorý vlnky jemne zalievajú; nad ním suchý štrk prechádza do trávy po nepravidelnej hranici. Pod hladinou je dno z tých istých textúr. Voda pri brehu nemá tyrkysový zubatý okraj – v plytčine plynulo priehľadne prechádza na breh, pena pri brehu je v ostrovčekoch. Na mobile textúry brehu do 200 m, ďalej len farba.
- (0.1.45) **Mená lodí** (bez prekladu): Dinghy, Pocket Cruiser, J70, TP52, Bolt 650, MP Orava, Santa María, Venus; typ lode je v popise. **Tlačidlá výberu** majú skutočný obrázok lode z boku (vyrenderovaný hernou grafikou s plachtami a posádkou) a nové ikonky (malé oplachtenie so žltou vyznačenou plachtou, lodná skrutka, veslá…). **Vietor na minimape**: šípka (kam fúka), rýchlosť v uzloch a stupnica útlm – náraz; stará šípka ukazovala opačne.
- (0.1.44) **Nové názvy lodí**: Jednoplachetnica, Kajutová plachetnica, Športová plachetnica (8 m), Pretekárska jachta TP52, Motorový čln, Výletná loď MP Orava, Karaka Santa María, Veslica. **Tlačidlá výberu lode** majú bočný pohľad (siluetu) a riadok ikoniek: lodná skrutka (motor), hlavná plachta, kosatka, spinaker, genaker, ráhnové plachty, veslá, vysedávanie, kajuta, cestujúci. Návod má novú kapitolu **Lode** s legendou ikoniek.
- (0.1.43) Veslár má nohy vnútri člna (dno veslice je do V – chodidlá bližšie k osi, kolená hore). **Kamera za loďou** ide vodorovne presne s loďou a výšku i smer vyhladzuje: krajina pri rýchlej jazde ani pri záberoch vesiel neposkakuje, loď sa v zábere mierne hojdá a stáča. **Vývojársky režim je skrytý**: dvojité ťuknutie na číslo verzie (hlavné menu alebo pauza) a heslo; ďalšie dvojité ťuknutie ho znova skryje.
- (0.1.42) **Opravy lodí**: vo všetkých lodiach sa už nekreslí voda v nízkych častiach trupu (kokpit, otvorený čln) – neviditeľné „veko“ vo výške okraja boku zakryje vodu len vnútri lode, pri potápaní sa voda nad ním ukáže. Motorový čln: vodič sedí na prednom sedadle za volantom, čln zväčšený na 6,5 m (model nemá rozmery, podľa proporcií sedadiel a šírky). Veslica má lavičku a **veslára**, ktorý sedí chrbtom k prove, drží rukoväte vesiel a pri zábere sa predkláňa a zakláňa.
- (0.1.41) **Svetlo a atmosféra** (podľa auditu grafiky): hmla s rozptylom slnka (k slnku teplý závoj, od slnka modrejší) a výšková hmla – opar pri hladine, ráno výrazný; obloha pri obzore ladí s hmlou. Jemná **žiara (bloom)** a iskrenie slnka na vlnkách (na slabších úrovniach kvality vypnutá). Lode odrážajú oblohu (opar, zenit, slnko) namiesto dvoch farieb, sklo motorového člna je priehľadné. **Stromy sa kývu vo vetre**. **Breh**: 3D trsy trávy, trstina na čiare vody, kríky a kamene pri hladine (okolo kamery, kývu sa vo vetre). **Nové modely**: motorový čln „Boat power“ (Sketchfab, CC-BY), veslica = tradičný drevený čln s kolíkmi na veslá „Venus“ (Scottish Maritime Museum, CC0), 5,4 m. **Vývojársky režim** (pauza vo voľnej plavbe): presun lode na prístavy, hrádzu, most a koncové cípy priehrady alebo ťuknutím do mapy, prestup na Santa Máriu / veslicu (Santa María sa vtedy nepotápa). Z auditu ešte ostáva: kino/foto režim pre YouTube, okná na budovách, tiene terénu a stromov.
- (0.1.40) **Stromy bez prepínania modelov**: nové stromy na všetky vzdialenosti (staré ihlany zrušené), les sa v diaľke riedi plynulo strom po strome (stromy pri priblížení „vyrastú“, vzdialené sú širšie, aby les nebol riedky), dlaždice posielajú do GPU len potrebnú časť stromov. **Breh a zem**: pod blízkym lesom lesná pôda (ihličie v tieni korún) namiesto ortofota s korunami zhora, zblízka textúra trávy, vlhký tmavší pás pri hladine. Ďalej možno: tráva a kríky ako 3D (trsy) pri brehu, kamene na brehu.
- (0.1.39) Kajutová má funkčný **prívesný motor** (motorový režim ako 8 m): so stiahnutými plachtami sa motor sklopí do vody, natáča sa s kormidlom a pri behu sa chveje; pod plachtami sa vyklopí. Pri stiahnutej hlavnej plachte (motorový režim) posádka pritiahne ráhno do osi lode. Posádka TP52 sedí v kokpite. Kamera: koliesko myši / dva prsty približujú, pohľad zhora sa dá skloniť od zenitu až nad hladinu. (Pohľad pod hladinu zatiaľ nie – voda zospodu sa nekreslí.)
- (0.1.38) **Lode z 3D modelov** (Sketchfab, CC-BY): kajutová 6 m = Pocket Cruiser, plachetnica 8 m = J70, TP52, Santa María. Trupy, paluby, kokpity a vybavenie sú z modelov; plachty ďalej kreslí hra (vydutie, trepotanie), ráhno a kormidlo sa hýbu, posádka sedí na laviciach kokpitu. Santa María: ráhna s plachtami sa natáčajú podľa šoty, pri sťahovaní sa plachty zdvíhajú k ráhnu. Ďalej: Nordic Folkboat ako ďalšia loď, model okruhovej jednoplachetnice.
- (0.1.37) **Realistické stromy** do ~500 m (telefón ~200 m): skutočné 3D stromy z Poly Haven (CC0) – 2 jedle, 2 borovice, listnáč – odfotené v Blenderi z 8 strán („impostor“). Strom je v hre jedna plôška, ktorá sa otáča ku kamere a ukáže snímku podľa uhla pohľadu (dve susedné sa prelínajú), nasvietená podľa slnka (normály zo snímok, protisvetlo presvieti ihličie), s hmlou aj v odraze na vode. Ďalej ostávajú jednoduché stromy. Polohy a výšky stromov sú stále zo skutočných dát.
- (0.1.36) **Skutoční ľudia** namiesto kreslených figúrok: postavy z knižnice Microsoft Rocketbox (MIT, realistické modely s kostrou a textúrami). Kormidelník jednoplachetnice sedí na hrane paluby, nohy pod popruhom, pri vysedávaní sa vykláňa, jedna ruka drží predĺženie páky (to sa teraz otáča k ruke), druhá šotu. Plachetnica 8 m a kajutová: kormidelník na návetrnej lavici s rukou na páke + člen posádky (pri obrate prejdú na druhú stranu). TP52: kormidelník + 4 vysedávajúci na hrane paluby s nohami cez bok. Motorový čln: vodič s rukou na volante a plyne. MP Orava: kapitán za kormidlom, na výhliadkovej plavbe cestujúci na laviciach a pri zábradlí s fotoaparátom. Na mólach prístavov postávajú a mávajú ľudia. Ďaleko od kamery sa postavy nekreslia (výkon). Návod: nová kapitola „O hre“ (zdroje).
- (0.1.35) Prístroje podľa lode: **TP52** – cieľová rýchlosť podľa poláry (vypočítaná z fyziky hry pre uhol a silu vetra, so spinakrom/genakrom zvlášť) ako zelený trojuholník na rýchlomere a „polára 11.2 kn · 96 %“. **Motorový čln** – páka TRIM motora (E/Q): sklopený pomáha do kĺzania, v kĺzaní optimum podľa rýchlosti (zelené pásmo, rada „trim ↑/↓/✓“), priveľa hore = delfínovanie; **palivo** 40 l, spotreba podľa plynu, tankovanie po priviazaní (kariéra 1,8 €/l), pri prázdnej nádrži „⛽ Pomoc“ (10 l, kariéra 60 €). **MP Orava** – radar namiesto minimapy (lúč, brehy, lode, bóje, móla, most; dosah 250 m–4 km). Most je aj na mape.
- (0.1.34) Most v Námestove: poloha podľa ortofota, výška podľa DMR (cesta ~450 m po zalesnenom násype, potom most ~300 m nad pôvodným korytom Oravy), 9 polí na pilieroch, nosníky, vozovka s chodníkmi, zábradlie, lampy. Piliere sú prekážky; podjazdná výška ~6–7 m – plachetnice so stožiarom a MP Orava pod mostom neprejdú (hra upozorní), motorový čln a veslica áno. Rozpätie polí je odhad (projekt mosta nie je dostupný).
- (0.1.33) Nový kormidelník jednoplachetnice: tvarované telo s plávacou vestou, tričko, ruky (šota a predĺženie páky), hlava so šiltovkou a okuliarmi; nohy zostávajú v lodi pod popruhom a pri vysedávaní sa nakláňa len trup. Nové stromy: smreky s ovisnutými poschodiami vetiev, borovice (vysoký kmeň, koruna z chumáčov), listnáče s korunou zo zhlukov; zaoblené tieňovanie; blízke a ďaleké modely sa už neprekrývajú. Inštalátor pre Windows: slovenské popisy políčok (odkaz na ploche, odstránenie dát hry pri odinštalovaní) – predtým boli prázdne.
- (0.1.32) Návod s obrázkami (hlavné menu a pauza → 📖 Návod): prístroje s očíslovaným popisom, plachtenie (kurzy voči vetru, obrat, prehodenie), preteky (štart, trate, layline, prednosť), šampionát, kariéra (postup, značky na mape), ovládanie. Layline aj v mape; v pauze voľba „Layline: na vode aj v mape / na vode / v mape / vypnuté“. Šampionát: Oravský pohár (3 regaty) alebo Majstrovstvá Oravy (5 regát) na pevných tratiach, rovnakí súperi, vietor podľa rozpisu, body za poradie (najmenej vyhráva), priebežná a celková tabuľka, uložený priebeh (pokračovať neskôr).
- (0.1.31) Jachtárske prístroje bez textového poľa – všetko v ciferníkoch: rýchlomer s druhou (modrou) ručičkou VMC = rýchlosť k cieľu (bez cieľa VMG); ukazovateľ vetra so značkami cieľového uhla proti vetru / po vetre, oblúkom opravy (ostri / odpadni), smerom k cieľu (žltý kosoštvorec) a náklonomerom; kompas s otočnou ružicou – kurz hore, vietor (modrá šípka), cieľ (žltý), kurzy na oboch bokoch po obrate (zelená / červená), v strede vzdialenosť a čas k cieľu a pomocník: „obrat o 350 m“ → „OBRAT!“ → „na dosah ✓“ (po vetre so spinakrom „PREHOĎ“), pri štarte vzdialenosť a čas k čiare, skoro / neskoro. Layline na vode (zelená / červená prerušovaná čiara od cieľa). Pomocník funguje pri každom cieli: regata, úloha v kariére, výhliadková plavba aj vlastný cieľ – ťuknutím na vodu alebo prístav vo veľkej mape (voľná plavba, kariéra bez úlohy); zrušenie ťuknutím na cieľ, po dosiahnutí sa zruší sám.
- (0.1.30) Regata ako čistý pretekový režim: pred štartom sa vyberie loď (len plachetnice) a jedna z 5 pevných tratí (Vtáčí ostrov, Pri hrádzi, Slanický ostrov, Severovýchodné rameno, Veľká voda – každá s vlastným smerom vetra, návetrná–záveterná alebo trojuholník s bočnou bójou; použijú sa aj v šampionáte). Hra sa načíta rovno pod štartovou čiarou – oprava chyby, keď laná pritiahli loď späť k mólu (aj pri klubových pretekoch v kariére). Počas pretekov sa nedá prestúpiť, kotviť, priraziť ani plávať na motor. Preteky končia dojazdom poslednej lode (alebo „⏩ Výsledky“ po tvojom dojazde – zvyšným sa čas odhadne) výsledkovou obrazovkou s tlačidlami Reštart a Návrat. Pauza: Reštart, Vzdať, Výber trate. Rekord trate pre každú trať a loď.
- (0.1.29) Hlavné menu pri spustení – priehrada sa načíta až po voľbe režimu (Kariéra, Voľná plavba, Regata, Šampionát). Počas hry pauza s nastaveniami len pre aktívny režim (zmeniť loď, počasie/čas/vietor vo voľnej plavbe a regate, kvalita, hlavné menu). V kariére sa počasie a čas nedajú nastaviť, deň plynie a počasie sa strieda samo, sila vetra je podľa počasia (búrka silný, hmla slabý). Santa María: v kariére ju treba doplaviť do domáceho prístavu (Zátoka pri Vtáčom ostrove) a zakotviť/priviazať – potom je tvoja (+500 €, reputácia) a k tomu samostatne aj veslica pri móle.
- (0.1.28) Kariéra: záchrana – rádiové volania počas plavby (prevrátená jednoplachetnica = zastaviť pri nej a pomôcť ju postaviť; čln bez paliva = uviazať lano a odtiahnuť do najbližšieho prístavu), tlačidlo „📻 Prijať“ (R). Vylepšenia lodí v lodenici: nové plachty (+8 %), silnejší motor (+25 %), spevnený trup (opravy −60 %), hĺbkomer s alarmom. Značky na mape: Ú úlohy, L lodenica, Š škola, ★ prístav s lepšou ponukou (+50 %), červený kruh = volanie o pomoc. Denná doba (ráno, poludnie, západ slnka, súmrak; deň plynie, hodina = 2 min) a počasie (jasno, oblačno, ranná hmla, búrka so silnými nárazmi, dažďom a bleskami; „premenlivé“ sa strieda a búrku ohlási rádio) – voľby v menu, hodiny v rohu mapy. V búrke kariérne úlohy platia +50 %.
- (0.1.27) Kariéra – prvá verzia: postup sa ukladá v zariadení (peniaze, reputácia, vlastnené lode a kde stoja, preukazy). Začiatok s jednoplachetnicou a 200 €. Priviazaný v prístave → tlačidlo „Úlohy“ (U): jachtárska škola (3 lekcie s bójami podľa vetra → preukaz vodcu), doprava do iného prístavu v časovom limite, plavba s hosťami (hodnotí náklon, nárazy, pristátie), klubové preteky (štartovné, ceny podľa poradia), výhliadková plavba MP Orava (s kapitánskym preukazom). Lodenica v Zátoke pri Vtáčom ostrove: kúpa lodí a kapitánskeho preukazu. Nárazy stoja peniaze (oprava). Prestupuje sa len na vlastné lode (v tom istom prístave aj na vzdialenejšie mólo). Santa María sa v kariére nepotopí a po nalodení je tvoja.
- (0.1.26) Zrážky so stojacimi loďami (na kotve, pri móle) – už sa neprelínajú. Plachetnica 8 m: buď plachty, alebo motor – stiahnutím plachiet sa prepne na páky motora, plachty sa vyťahujú len v neutráli. Viacplachtové lode: jeden ovládač ŠOTY, druhú plachtu dolaďuje posádka; samostatné sťahovanie hlavnej / prednej plachty (plavba s jednou plachtou). Automatický trim pri halze včas pritiahne hlavnú (ráhno nepreletí) a potom povolí. Menu: Kariéra, Voľná plavba, Regata, Šampionát (kariéra a šampionát zatiaľ pripravujeme). Easter egg: Santa María v severovýchodnom cípe (vo voľnej plavbe sa po pár minútach plavby potopí, ostane veslica s veslovaním).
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
