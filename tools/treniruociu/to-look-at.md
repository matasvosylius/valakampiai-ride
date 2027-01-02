# What is still open, Verkiai to Bezdonys

All rounds in Street View are done and built in. This place stayed unclear. The game shows the plainest thing that fits, and `docs/MAP-DATA.md` says that it is a guess. Metres are those of the way.

| Metres | Place | What nobody could see | What the game has |
|---|---|---|---|
| 11700 to 11800 | 54.81045, 25.35198 | The road as it is today: only seen from its two ends and in 2012 | The same new asphalt as before and after it |

Looked at once more on 2026-12-31, and settled:

| Metres | Place | What is there | What was changed |
|---|---|---|---|
| 20858 | 54.86257, 25.43089 | Radziulė: guard rails and leaves on both sides, no water to be seen | Nothing |
| 23388 | 54.84903, 25.46075 | M. K. Oginskio g.: worn asphalt | Asphalt |
| 23400 | 54.84900, 25.46140 | The church in Nemenčinė: five tall arched windows on the long side and small ones below them, a tower in three storeys with an opening on each side of the upper two | Built like that, without the arches |
| 24021 | 54.84522, 25.46374 | The old Neris bridge: three piers in the river, evenly apart | Nothing |
| 24486 | 54.84193, 25.46599 | Kosmonautų g.: asphalt | Asphalt |

At many junctions one side way was drawn twice, as a fork: once as noted by eye, with an angle up to 40° off, and once as in the open map. Where a picture shows a single way, the open map's direction was the right one, except at the northern way at 26058. Now one way is left at 2396, 2489, 2550, 2937, 3977, 14610, 15010, 22371, 23003, 23388, 24486, 25625, 25654, 26058, 30918, 31142, 31251, 31524 and 31790. Vėtrungės g., Malūno g., Arklių g., Statybininkų g. and Pakalnės g. are asphalt. The way at 25654 is an asphalt one and turns off to the east.

These were corrected in `junctions.json` and `notes.json`, and by hand in `streets.png` and `streets.json`, because the raw map data was not at hand. What stood in the corrected ways (three signs, a pole, three fences, some bushes and 34 trees) was moved to their edges or cut back, the trees in `trees.bin` only. The next run of `streets.py` and `roadside.py` makes them from the notes.

Still two ways side by side, and nobody has checked whether both are real: 1063, 1269, 1378, 1730, 1954, 3123, 3185, 3606, 4563, 5868, 10390, 17532, 21225 and 25932.

`looked/hills.json` is not built in yet. It does not say where its heights come from ("measured on the road itself"). If they come from a recorded ride they cannot be used here.
