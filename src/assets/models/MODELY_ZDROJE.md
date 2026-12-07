# Zdroje 3D modelov

## Stromy – Poly Haven (licencia CC0)

Zdroj: https://polyhaven.com – modely `fir_tree_01` (varianty a, b), `pine_tree_01` (a, b), `tree_small_02`
(autori podľa polyhaven.com, licencia CC0 = bez obmedzení, uvádzame pre poriadok). V hre nie sú samotné modely,
ale ich snímky z 8 strán (impostory) `trees/trees_col.webp` (farba × tienenie) a `trees/trees_nrm.webp` (normály),
rozmery `trees/trees.json`. Vytvorené Blenderom: `tools/models/trees_bake.py` (Cycles, 256×512 na snímku)
a `tools/models/trees_atlas.py` (zostavenie atlasu).

## Postavy – Microsoft Rocketbox (licencia MIT)

Zdroj: https://github.com/microsoft/Microsoft-Rocketbox (postavy z `Assets/Avatars`, animácie z
`Assets/Animations/all_animations_max_motextr_static`). Prevod FBX → glb: `tools/models/rocketbox.py`
(textúry zmenšené na 512 px WebP, animácie 10 snímok/s, len otáčanie kostí).

Postavy: Sports_Male_04, Male_Adult_01, Male_Adult_06, Male_Adult_09, Male_Adult_14, Male_Adult_16,
Female_Adult_01, Female_Adult_02, Female_Adult_13, Female_Adult_17, Female_Party_02, Pilot_Male_03.
Animácie (m_/f_): sit_chair_idle_neutral_01, idle_neutral_01, idle_look_around_01, take_picture, wave_01.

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
