# Seen in Street View, 30 December 2026

Metres are those of `../checked.json`: 0 is the corner of Ožkinių g. and Grūšiakalnio g.

| File | What it holds | From to |
|---|---|---|
| `pass-a.json` | The character of the road, stretch by stretch. From 5000 m on it rests on one view about every 250 m. | 0 to 26,200 m |
| `looked-notes.json`, `looked-seen.json`, `looked-junctions.json` | Everything in detail, in the shape of `notes.json`, `seen.json` and `junctions.json` | 0 to 5,000 m |
| `looked-checked.json` | What each view showed. "not seen" means that nobody has looked there. | 0 to 26,200 m |
| `junction-sources.json` | The views each junction plan rests on | 0 to 5,000 m |
| `looked-extra.md` | How exact the numbers are, what is uncertain, what was not seen | |
| `wrong-in-the-map.md` | Where the road differs from the open map | |
| `raw-a.md`, `raw-b.md` | The notes as they were made. If anything differs, these are right. | |

**Before building:** the houses in `looked-seen.json` under `homes` have no measured size and stand only roughly at their distance. Match each one with its outline in the open map, or it is drawn twice. The road from 4,826 to 4,925 m was not seen in its present state.

## Verkiai

`verkiai/` holds the same files for the beginning, from the start of the ride on Verkių g. to the corner where the list above begins. Its metres are those of `../checked-verkiai.json`: 0 is the start of the ride, 5025 is 0 of the list above. `ruler` in its `looked-checked.json` gives the place on the map every 25 m.

`answers.md` answers the first 17 rows of `../to-look-at.md`.

## 19500 to 26200

`19500-26200/` holds the same files, seen from near, for roads 5220 and 5206 and the village of Bezdonys. Its metres are those of the first list (0 = corner of Ožkinių g. and Grūšiakalnio g.); `ruler` in its `looked-checked.json` gives the place on the map every 25 m. It replaces what `pass-a.json` says there.

## 5000 to 12900 and 12900 to 19500

`5000-12900/` (Juozapiškės, Skirgiškės, the road along the Neris) and `12900-19500/` (road 108, Nemenčinė, the Neris bridge, the roundabout) hold the same files, seen from near. Metres are those of the first list. They replace what `pass-a.json` says there, so that now the whole way from the start to Bezdonys is seen from near.

## Hills

`hills.json` says where the road of the game lies too high or too low, as corrections in the shape of `hills` in `../notes.json`.
