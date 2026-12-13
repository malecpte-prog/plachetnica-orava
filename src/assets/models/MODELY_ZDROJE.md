# Zdroje 3D modelov

## Lode – Sketchfab (licencia CC-BY 4.0)

Modely sú upravené: rozdelené na trup a pohyblivé časti, plachty plachetníc vyrezané (kreslí ich hra),
zjednodušené, textúry zmenšené na 1024 px WebP. Prevod: `tools/models/boats.py` s nastavením `tools/models/boats.json`,
výsledok `boats/*.glb` + `boats/*.json` (body oplachtenia). Licencia: https://creativecommons.org/licenses/by/4.0/

- Kajutová plachetnica 6 m: „Pocket Cruiser Sailboat“ (https://sketchfab.com/3d-models/pocket-cruiser-sailboat-88d6c5c325254579a0e3b419540ac8dc) – autor parsonsben (https://sketchfab.com/parsonsben), CC-BY 4.0
- Plachetnica 8 m: „Velero J70 Velas Negras Casco Blanco“ (https://sketchfab.com/3d-models/velero-j70-velas-negras-casco-blanco-ecd857fc834a4d80933137f6938d2349) – autor elidiaz_4 (https://sketchfab.com/elidiaz_4), CC-BY 4.0 (stožiar a lanovie kreslí hra)
- TP52: „Sailboat 1“ (https://sketchfab.com/3d-models/sailboat-1-048ca9ab42b0453ab344a0691fbd5058) – autor masterjack20 (https://sketchfab.com/masterjack20), CC-BY 4.0 (stožiar predĺžený)
- Santa María: „St Maria“ (https://sketchfab.com/3d-models/st-maria-66f05db42a364e5f9dfb20ef88d6f0ee) – autor gogiart (https://sketchfab.com/agt14032013), CC-BY 4.0
- Motorový čln: „Boat power“ (https://sketchfab.com/3d-models/boat-power-56438f0f1f5042b0851610c6cbd78465) – autor Leaf_dev (https://sketchfab.com/Leaf_dev), CC-BY 4.0 (zväčšený na 6,5 m podľa proporcií – šírka ~2,2 m)
- Veslica: „"Venus", a Shetland fourareen“ (https://sketchfab.com/3d-models/venus-a-shetland-fourareen-ce4d6915e1d041459e08f2d8da521e86) – Scottish Maritime Museum (https://sketchfab.com/ScottishMaritimeMuseum), **CC0** (fotogrametria, nezjednodušená – zjednodušenie kazí textúru; veslá kreslí hra)

## Textúry terénu – Poly Haven (licencia CC0)

`src/assets/terrain/floor_needles.webp` z `forest_leaves_04` (lesná pôda pod blízkym lesom) a `detail_grass.webp`
z `sparse_grass` (len jas, jemná textúra trávy zblízka), https://polyhaven.com, zmenšené na 512 px.
`src/assets/terrain/shore_detail.webp` = tri textúry brehu v kanáloch R/G/B (len jas): `gravel_ground_01` (štrk),
`dry_river_pebbles` (okruhliaky), `brown_mud_rocks_01` (bahno s kameňmi); balí `tools/terrain/shore_tex.py`.
`src/assets/terrain/church_detail.webp` = `roof_slates_02` (šindeľ, kanál R) a `worn_mossy_plasterwall` (omietka, kanál G),
len jas, 512 px; kostol na Slanickom ostrove; balí `tools/models/church_tex.py`.
`src/assets/terrain/ground_detail.webp` = `asphalt_02` (asfalt, R), `concrete_pavers` (zámková dlažba, G) a `brown_mud_dry` (hlina, B),
len jas, 512 px; cesty, chodníky a holá zem na teréne zblízka; balí `tools/terrain/ground_tex.py`.

## Stromy – Poly Haven (licencia CC0)

Zdroj: https://polyhaven.com – modely `fir_tree_01` (varianty a, b), `pine_tree_01` (a, b), `tree_small_02`, `island_tree_01`
(variant `la` – listnáč s nízkou korunou, kmeň zúžený pri pečení; z jeho listov je aj ker na brehu `trees/bush.webp`)
(autori podľa polyhaven.com, licencia CC0 = bez obmedzení, uvádzame pre poriadok). V hre nie sú samotné modely,
ale ich snímky z 8 strán (impostory) `trees/trees_col.webp` (farba × tienenie) a `trees/trees_nrm.webp` (normály),
rozmery `trees/trees.json`. Vytvorené Blenderom: `tools/models/trees_bake.py` (Cycles, 256×512 na snímku)
a `tools/models/trees_atlas.py` (zostavenie atlasu).

## Postavy – Microsoft Rocketbox (licencia MIT)

Zdroj: https://github.com/microsoft/Microsoft-Rocketbox (postavy z `Assets/Avatars`, animácie z
`Assets/Animations/all_animations_max_motextr_static`). Prevod FBX → glb: `tools/models/rocketbox.py`
(textúry zmenšené na 512 px WebP, animácie 10 snímok/s, len otáčanie kostí).

Postavy (ostatní ľudia, nie hráč): Male_Adult_01, Male_Adult_06, Male_Adult_09, Male_Adult_14, Male_Adult_16,
Female_Adult_01, Female_Adult_02, Female_Adult_13, Female_Adult_17, Female_Party_02, Pilot_Male_03.
Animácie (m_/f_): sit_chair_idle_neutral_01, idle_neutral_01, idle_look_around_01, take_picture, wave_01
(z `all_animations_max_motextr_static`); walk_neutral_01, run_neutral_01 (z `all_animations_max_motextr_xy` – bez posunu panvy).

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Postava hráča: Quaternius Universal Base Characters + oblečenie MakeHuman

Telo: Quaternius (https://quaternius.com), licencia **CC0 1.0** – `Superhero_Male_FullBody` (pleť Light) + vlasy `Hair_SimpleParted`
(Rigged to Head Bone), kostra UE Mannequin. Oblečenie: MakeHuman / MPFB 2 (https://static.makehumancommunity.org), **CC0 1.0** –
`male_casualsuit06` (tričko, rifle skrátené pod kolenom na kraťasy, logo z trička odstránené) a `shoes06`.
- `people/Player_Male.glb`: oblečenie vyrobí `tools/models/mh_gen.py` (Blender `bpy` + MPFB), navlečie na telo UBC `tools/models/qc_build.py`
  (póza končatín do T-pózy UBC, prispôsobenie povrchu tela, váhy kostí z tela, telo pod oblečením vymazané), zbalí `tools/models/mh_pack.mjs`.
- `people/anim_ue.glb` ← vybrané klipy z UAL1/UAL2 (verzia Standard, `Unreal-Godot/*.glb`) **bez prenosu** – tá istá kostra ako telo;
  `tools/models/ubc_pack.mjs anims` (len otáčanie kostí; mená klipov = mená v hre: idle ← Idle_Loop, walk ← Walk_Loop, run ← Jog_Fwd_Loop,
  sprint ← Sprint_Loop, swimIdle/swim ← Swim_Idle_Loop/Swim_Fwd_Loop, jumpStart/jumpAir/jumpLand ← Jump_*, sit ← Sitting_Idle_Loop,
  drive ← Driving_Loop, crouch ← Crouch_Idle_Loop, climb ← ClimbUp_1m (UAL2), rail ← Idle_Rail_Loop, wave ← Idle_Rail_Call, look ← Idle_Talking_Loop).

## Quaternius – Universal Animation Library (UAL) a UAL 2

Autor: Quaternius (https://quaternius.com), licencia **CC0 1.0** (verejné vlastníctvo, uvedenie autora nie je povinné, ale uvádzame ho).
Klipy sa používajú priamo na postave hráča (tá istá kostra) – pozri vyššie `anim_ue.glb`.
Skôr prenesené klipy na kostru Rocketbox (`tools/models/retarget.py`) sa už nepoužívajú a boli odstránené.
