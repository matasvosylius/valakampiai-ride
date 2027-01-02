# Credits and licences

| What | Licence |
|---|---|
| The code, and the sounds, sky, people, bikes and vehicles it draws | [MIT](LICENSE) |
| Map data: `public/data/`, `public/assets/overview/`, `tools/places.json`, `tools/roadsides.json`, the notes in `tools/ruda/`, `tools/ruda-plus/`, `tools/bezdonys/` and `tools/treniruociu/` | [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/), because it is made from OpenStreetMap. The sources below keep their own terms |
| Textures, plant models, street lamp and the dog's bark in `public/assets/` | [CC0](https://polyhaven.com/license) |
| The voices of the two guys near Kazlų Rūda, `public/assets/sound/shouts.m4a` | Not under a licence of this project: made with [elevenlabs.io](https://elevenlabs.io), whose terms apply |
| Names, logos and kits of teams and brands | Not part of any licence here, see below |

## Sources

- **Map data:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License (ODbL). The credit must stay visible wherever the map is shown.
- **Roads, buildings, water and land around Kazlų Rūda, Bezdonys, Verkiai and Nemenčinė:** [Overture Maps Foundation](https://docs.overturemaps.org/attribution/), release named in `tools/loop/fetch.py`, accessed in December 2026, under the ODbL. It is made from © OpenStreetMap contributors and, for buildings that OpenStreetMap does not have, Microsoft ML Buildings (ODbL).
- **Tree heights:** High Resolution Canopy Height Maps by WRI and Meta, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), accessed 22 December 2026 from https://registry.opendata.aws/dataforgood-fb-forests. Meta and World Resources Institute (WRI), 2024. Source imagery © 2016 Maxar. Changed here: cut to the loop and turned into single trees.
- **Terrain:** [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), accessed 22 December 2026. Mapzen. Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. [Full list of sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- **Terrain around Kazlų Rūda, Bezdonys, Verkiai and Nemenčinė, besides that:** Copernicus DEM GLO-30, accessed in December 2026 from https://registry.opendata.aws/copernicus-dem. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Changed here: the trees taken off, evened out and pulled onto the road.
- **Bus 15, its stops and times:** looked up at [stops.lt](https://www.stops.lt/vilnius/) in December 2026.
- **Sounds:** made in code by `src/sound/`, without recordings, except the dog near Kazlų Rūda: `public/assets/sound/bark.wav` is cut from [dog barking](https://freesound.org/people/rsn267/sounds/275590/) by rsn267, CC0. No credit required, given with thanks. Birds and leaves are heard only in three stretches of deep wood, listed as `WILD` in `src/sound/levels.ts`.
- **Voices of the two guys near Kazlų Rūda:** a computer voice made with [elevenlabs.io](https://elevenlabs.io) in December 2026, cut by `tools/shouts.py`. Nobody really said any of it.
- **Sky and clouds:** made for this game by `src/world/sky.ts` and `tools/clouds.mjs`, not from a photo.
- **Textures, plant models and street lamp:** [Poly Haven](https://polyhaven.com/license), CC0. No credit required, given with thanks.

The game itself shows the credits for the map, the tree heights and the terrain. They have to stay visible in every copy.

## Teams, shops and brands

Energus Cycling, Šiandien lengvai, Colibri Cycling, Top Team Cycling, Atletų kalvė, Trek, Specialized, Pinarello, MAAP, AliExpress, Solaris, Wahoo, Strava, TrainingPeaks and all other names belong to their owners. They are here because these teams really ride this loop. The shops, chemists, factories and other places beside the roads near Kazlų Rūda and Nemenčinė (MAXIMA, IKEA Industry, REGUSA, iki and the rest) carry the names that anybody riding past sees on them, redrawn in code, and they belong to their owners as well. This is a hobby project: none of them made, paid for or approved it, and the licences above give nobody the right to use their names, logos or kits.

If one of them is yours and you want something changed or taken out, open an issue.
