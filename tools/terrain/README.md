# Príprava mapových dát

Skripty v Pythone (numpy, scipy, pyproj, tifffile, imagecodecs, pillow). Spúšťajú sa ručne, nie pri builde.
Výsledky idú do `src/assets/terrain/`.

1. **DMR 5.0** (`DMR5_0_sjtsk03_bpv.zip` na opendata.skgeodesy.sk, ~150 GB, jeden BigTIFF):
   - `rzip.py` – čítanie zoznamu súborov v zip na diaľku (HTTP Range, zip64),
   - `dfl.py` – nájdenie začiatku bloku deflate uprostred prúdu (koniec TIFF s tabuľkou dlaždíc je až na konci súboru),
   - `stream_tiles.py` – prúdové rozbalenie úseku archívu a uloženie len dlaždíc 128×128 z okolia Oravy,
   - `heights.py` – dekódovanie dlaždíc (LZW, float32) do mozaiky 1 m.
2. **Ortofoto 2021** (`ortho_dl.py`) – listy 2,5×2 km, 0,2 m → mozaika 1 m.
3. `to_game.py` – prevod S-JTSK (EPSG:8353) → herné súradnice (rovnaký prepočet ako `geo()` v hre), výšky 5 m (`dmr5.bin`), maska vody 10 m (`mask.png`), dopočítané dno.
4. `ortho_game.py` – `orto.webp` (5 m/px) a podrobné dlaždice `orto/t_i_j.webp` (640 m, 1 m/px) do 1 km od vody.
5. `ortho_fill.py` – doplnenie miest bez ortofota (Poľsko) farbou podľa krajinnej pokrývky.
6. **Budovy a stromy** z povrchového modelu **DMP 1.0** (`INSPIRE/Elevation/DSM1_0_etrs89-tm34_h.zip`, ETRS89-TM34, elipsoidické výšky):
   - `dsm_tail.py` – tabuľka dlaždíc z konca archívu, `stream_tiles2.py` – stiahnutie dlaždíc Oravy, `dsm_mosaic.py` – mozaika 1 m,
   - `dsm_reg.py` – kontrola zarovnania s DMR (DMP je posunuté o ~(125, −57,5) m; korekcia je v `buildings.py` a `trees.py`),
   - `buildings.py` – výška nad terénom (nDSM; rozdiel elipsoid/geoid sa odhadne v každej dlaždici), odlíšenie striech od stromov podľa rovinnosti povrchu a zelene v ortofote, obrysy (OpenCV), výška odkvapu a hrebeňa, farba strechy → `buildings.json`,
   - `trees.py` – vrcholy korún (lokálne maximá), výška, druh podľa farby → `trees.bin`; `trees_pl.py` doplní les v Poľsku podľa krajinnej pokrývky.
