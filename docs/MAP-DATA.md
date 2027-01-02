# Map data

## What is real in the game today

| Part | Where it comes from |
|---|---|
| The loop and its hills | GPS laps ridden on the road by the author. The ghosts are the same laps |
| Side streets, junctions, car parks, paths, bus stops, river | OpenStreetMap |
| Land beside the road | Open terrain data, about 30 m between points, so small banks and ditches are missing |
| Where trees stand and how tall they are | Estimated from an open tree-height map. Kinds of tree are guessed from Street View |
| Road lines, kerbs, posts, speed humps, the bridge at 2.67 km | Placed by eye from Street View, roughly within a metre or two |
| Six places looked at closely: the start (2.68 km), the Meškeriotojų g. junction (0.28 to 0.37 km), the Lakštingalų g. junction (2.08 km), the stop at Svajonių g. 22 (0.40 km), the thatched house at Vaidilutės g. 67 (4.43 km), and the beach car park (4.93 to 5.12 km) | Kerbs, paving, signs, lamps, shelters and single trees placed by eye from Street View (October 2026), roughly within a metre or two. They are listed in `tools/places.json` and `src/world/roadside.ts`. A place marked `"after"` there is laid over the finished forest, so adding one moves no tree elsewhere |
| Marker posts, signs, bins, boulders and pylons elsewhere | Noted by eye from Street View, good to a few metres |
| The map on the entry screen | The same data. Forest farther than about 2 km from the loop is partly invented |
| Buildings | Outlines from OpenStreetMap. 26 have walls, roofs and colours matched by eye. The rest are invented in the local style |
| Gardens, fences and parked cars | Invented. Fence types follow Street View where a fence could be seen |
| Moving cars | Invented: how many there are, when they come and how fast they drive. They follow the lanes and lines of the road. The black BMW M5 is drawn in code after photos; its number plate can't be read. Its diesel engine, its driver and the smoke are invented |
| Trucks with logs on road 2602 | The road and its number are real; the trucks are invented: how many, when they come, what they look like and how they sound. Modelled in code, no maker's badge, and the number plate can't be read |
| City bus 15 | Its way along the loop, its stops and its times are real: the weekend timetable on stops.lt, looked up in December 2026. The times count from the first stop on the loop, and between stops the bus can run up to about three minutes late when it has to wait behind you |
| The look of the bus | A red Solaris Urbino 12. Since October 2026 line 15 is really driven by small electric Altas Novus Cityline buses. Its fleet number, plate, driver and passengers are invented |
| Trolleybus 3 | Left out, because no usable times were found |
| Extra buses | Invented. The real timetable leaves long gaps, so an extra bus 15 joins ahead of you when you have had none in front for about ten minutes. It stops at the same stops. There is never more than one bus near you |
| Other cyclists | Invented: the people, their bikes, when they come and what they train |
| Names on shops, boards and carved figures on the two long loops | Written down by eye from what stands beside the road, where it could be read. What could not be read is left out or shown as mere lines |
| The six teams | Real names. Their kits are drawn in code after photos, simplified and without sponsors' names; only those of Atletų kalvė and BLITZ carry their maker's. The riders are nobody in particular, and that they meet you is made up |
| The three friends you can ride as | Drawn in code after photos of friends of the author: clothes, helmets, glasses, beards and bikes, the bikes without their lettering. Faces, heights, and whatever the photos don't show are made up, and nobody is named |
| The meeting place | The real bus stop by Lizdeikos g. 14, the real Ligoninė stop in Kazlų Rūda, and the real Girinaičių and Balžio stops on the loop round Bezdonys |
| The rider and their bike | Drawn in code after a photo of the author: green and blue MAAP jersey, white helmet, and the white Trek Madone SLR 7 Gen 8, its proportions measured from that photo and from the maker's picture of the bike, without its lettering. A likeness, not a scan |
| The dog at 16.3 km near Kazlų Rūda | One does run out at cyclists there. This one is made up: a small mongrel, modelled in code. It runs 25 km/h at most, so whoever rides faster gets away. It changes nothing about your speed |
| The two guys with a speaker at 31.0 km near Kazlų Rūda | The street, the pavement and the flats are real, the two men are made up and look like nobody in particular. Their music, in the style of 2006, is made in code too. Their voices are a computer voice made with [elevenlabs.io](https://elevenlabs.io), cut by `tools/shouts.py`: nobody really said any of it. They change nothing about your speed |
| Riding in the wind shadow | Calculated. The savings are typical published values for riding close behind others, not measured on this loop |
| Sounds | Invented in code: tyres, wind, freewheel, cars, the bus, leaves and birds. The dog is real: ten barks of a [cocker spaniel recorded by rsn267](https://freesound.org/people/rsn267/sounds/275590/), free for any use (CC0), cut by `tools/bark.py`. Leaves and birds are heard only on three stretches without houses: 0.68–1.06, 3.19–3.76 and 4.66–4.93 km. The birds are kinds that live in such a forest, their songs only imitated |
| Time of day and weather | Invented, but they fit together: the sun stands where it does in Vilnius on a July evening a little after 19:00. The colour of the air is calculated for that sun, and the clouds are made up |

**Street View** was only looked at. No pictures were saved, copied or traced into the game.

## The loop from Kazlų Rūda

| Part | Where it comes from |
|---|---|
| The way of the loop | The roads in the open map, 31.8 km. The idea came from a ride of the author's; the recording itself isn't part of the game |
| Hills | Two open surveys of the land, with the trees taken off and evened out along the road. Heights measured on the road itself put 18 places right (`hills` in the notes), only those where a second, independent source agrees: the hills were off by 1.3 m on average, up to 4 m, and are now off by 0.8 m. Smaller differences are left as they are. Short steep bits are still rounder than in reality |
| Ditches, banks and mounds beside the road | Too small for those surveys. Noted by eye like the things beside the road; their depths and heights are estimates |
| Side roads, tracks, paths, water, bus stops, pylons, speed limits, street names, buildings | Overture Maps, which is made from OpenStreetMap. Buildings missing there come from Microsoft's outlines |
| Woods: where the trees stand and how tall they are | The same open tree-height map as in Valakampiai. Which trees grow on each side of the road, how tall they are, how close to it the wood begins and how thick the undergrowth is, was judged by eye from Street View. About 5,000 trees along the edges were added for that |
| What stands along the road: fences, gates, hedges, drives, single trees, verges, ditches, footpaths, kerbs, poles, lamps, signs, rails, bus stops, wells, letterboxes, carved posts | Noted by eye while looking along the whole loop in Street View, about 1,000 views, in `tools/ruda/notes.json`. Places are good to a few metres, heights and widths are estimates |
| The crossroads of Kazlų Rūda: corners, kerbs, crossings, paint, tactile paving, signs, hedges and trees at each corner | Where streets, crossings and footpaths lie comes from the open map. Widths, radii, surfaces and everything else were noted by eye, junction by junction, in `tools/ruda/junctions.json`. Good to about a metre |
| How wide the road is, how worn it is, and its lines | Noted the same way |
| Houses | Real outlines. Walls, roofs, colours, storeys, porches and chimneys of about 360 houses are described by eye. Those hidden behind trees or far from the road are invented in the style of the area |
| The wooden church of Bagotoji, the furniture factory, the carved posts and memorials | Modelled from written descriptions, not from pictures |
| Signs | Those that were seen, and the rest by rule from the map: limits, places, side roads and bends |
| Fields | Bounded by the real roads and ditches. What grows on them, or bare soil, is what was seen; where nothing could be told, it is made up |
| Gardens behind the fences, cars and cyclists | Invented. A few parked cars stand where some were seen |

The newest Street View pictures show the end of the bike path at Judrarūdė still being built, so there it is a guess.

## The loop round Bezdonys

**Bezdonių - Tapelių ratas** is made in the same way, from the same kinds of open data. What differs:

| Part | Where it comes from |
|---|---|
| The way of the loop | The paved roads in the open map, 20.3 km: from Nemenčinės plentas past Juodegliai and Baronai to Bezdonys, south through Ąžuolinė, west past Balžis and Tapeliai. A popular Strava segment gave the idea; no recording of a ride is in the game or was used to draw it. The segment ends 300 m short of its start, and the game closes that gap along Nemenčinės plentas |
| Hills | The two open surveys, with the trees taken off. A hill is believed as far as both of them show it, so that a wood does not become one, and the road is evened out over 20 m only. The slopes were compared with 47 places looked at in Street View, ahead and back: they are off by 1 % on average and 2.5 % at most. Heights measured on the road itself put 34 places right (`hills` in the notes), only those where a second, independent source agrees, and three hollows and crests seen in Street View stay as they were: the hills were off by 1.8 m on average, up to 5 m, and are now off by 0.8 m. Smaller differences are left as they are |
| What stands along the road, how wide and worn it is, which trees grow there | Noted by eye along the whole loop in Street View, in both directions and to both sides, in `tools/bezdonys/notes.json`. Places are good to a few metres, heights, widths and slopes are estimates |
| The junctions: the start, the turn-off to Balžio g., the stops, Balžio žiedas, the sharp corner in Bezdonys and the mouths of the side roads | Noted one by one in `tools/bezdonys/junctions.json`, good to a metre or two |
| Balžio g. from Nemenčinės plentas | One way only for cars at its very end, as in reality: nobody comes towards you on that bit |
| Cars, cyclists, storks, crows, and where a cow stands in a pasture that is one | Invented, as on the other loops. No hay bales here, because none were seen, and the four tractors stand where one was seen. There are no buses, log trucks, dog or men with a speaker here |

What could not be seen from the road is a guess:

- about 60 houses behind woods and hedges, above all in the garden colonies and in Vilkiškės. They stand where the open map has them, their looks are made up;
- about ten yards on Karačiūnų g. that their owners had blurred in Street View. They are plain gardens here;
- how high banks and tall trees are, and the power lines where they leave the road;
- where each single tree of a wood stands. Trees seen one by one along the road are noted, the rest of a wood is filled in with the kinds, heights and undergrowth that were seen;
- what single bushes, stones and tufts of grass look like: they are of the right kind and size, but not copies;
- the summer. Many pictures were taken in April, so leaves, high grass and what grows in the fields were filled in;
- which side lanes are sand. The open map often doesn't say, so those are sand that were seen to be so where they meet the road, and the rest as well;
- small things that are only nearly right: dustbins are somewhat too big, concrete fences have no brick pattern, and one stop on Nemenčinės plentas lacks the little posts of its platform.

Signs that could not be read are left out. A few places were pictured long ago, one of them on Pušų g. about 2012, and may look different by now.

## The long loop from Kazlų Rūda

**Kazlųrūdietiškas+** shares its first 21 km with Kazlųrūdietiškas, and is made in the same way from there on.

| Part | Where it comes from |
|---|---|
| The first 21 km, to the corner in Bartininkai, and the last 0.9 km | The notes of Kazlųrūdietiškas, moved to the metres of this loop by a script (`carry.py`). Change them in `tools/ruda`, never here. Both maps have the very same files of it, see below |
| The rest of the way, 28 km | The roads in the open map: 2612 to Antanavas, 136 to the southernmost corner, 230 and 183 through Ąžuolų Būda, and the bike path beside road 183 to Kazlų Rūda. There the loop goes over the level crossing on Žemaitės g., because the straight way leads over a bridge with stairs |
| The bike path | The rider rides on it, and cars drive on the road beside it |
| The railways, with their tracks and level crossings | Where the open map has them, laid with rails, sleepers and stones |
| Hills | The two open surveys, with the trees taken off, as on the loop round Bezdonys. Then compared with heights measured on the road itself and put right in 14 places (`tools/ruda-plus/looked/hills.json`). They now differ by half a metre on the usual, by 2 m at the most |
| The river Šešupė, below the road between Antanavas and Gavaltuva | Its banks are from the open map. It is cut into pieces of 150 m, each as high as the land beside it, so that it falls on its way |
| What stands along the new road, how wide and worn it is, its paint, which trees grow there | Noted by eye along all 28 km in Street View, in both directions and to both sides, in `tools/ruda-plus/looked/`. Places are good to a few metres, heights and widths are estimates. `tools/ruda-plus/checked.json` says for every place whether somebody looked there, and in which direction |
| The junctions from Bartininkai on, the zebras, level crossings and both ends of the bike path | Noted one by one from each of their arms, in `tools/ruda-plus/junctions.json`, good to a metre or two |
| The planks of the bridge over the Pilvė, the raised part of the speed hump in Antanavas, the granite monument in Seliama | Told by the author, who rides there. The sizes of the monument are judged from the height of its steps, and its face is plain on purpose |
| Fields, and the colour and shape of about 760 roofs near the new road | Seen from above in Google's aerial view, only looked at (`tools/ruda-plus/from-above.md`), and from the road where they could be seen from there. To 30.9 km the aerial picture is from spring, so there green stands for winter corn, and what is sown on brown land is a guess |
| Cars, cyclists, storks, crows, cows and hay bales, apart from the few that were seen | Invented, as on the other loops |

What could not be seen is a guess:

- short pieces of the long straight and of road 230 where nobody looked: 29.50 to 29.56 km, 29.75 to 29.81, 30.01 to 30.15, 30.36 to 30.49, 30.60 to 30.70, 31.85 to 32.00, 33.99 to 34.06, 34.20 to 34.25 and 38.30 to 38.35. They look like what is on both sides of them;
- the bike path from close by. It was seen from the road for cars, every 200 to 250 m;
- how high the raised junctions at 42.35, 46.71 and 47.22 km are. They have their paint but lie flat;
- how houses look that stand behind trees or far from the road, and how deep houses reach back;
- side streets beyond their first 30 m;
- where each single tree of a wood stands, as on the loop round Bezdonys;
- the small things on homes near Kazlų Rūda: which curtains and flowerpots stand behind the glass, which house has a lamp by the door, a meter, an aerial or a ladder on the roof, and which pole its cable comes from;
- where moss grows between slabs, and where a path is cracked or mended;
- how high the bank before the barn at 44.79 km is, and how its yard joins the track beside it;
- the exact place of the noise walls and the pole at the level crossing at 48.10 km: they were seen about 3.5 m from the first track, and stand as far from where the open map has that track;
- the feet of the poles right of the long straight, which were hidden in the crops: up to 15 m off along the road;
- the summer, where the pictures were taken in spring or autumn.

Signs that could not be read are left blank or out. `tools/ruda-plus/to-look-at.md` lists the places that should be looked at once more.

## The road from Verkiai to the Bezdonys loop

**Treniruočių ratas** is the training loop north-east of Vilnius. Its first part is in the game: 42.1 km one way, with a start and a finish, from Verkiai to the start line of the Bezdonys loop. The way back through Vilnius comes later.

| Part | Where it comes from |
|---|---|
| The way | Real roads in the open map: Verkių g., Ožkinių g., Kryžiokų g., Žaliųjų Ežerų g., Skirgiškės, Nemenčinė, the old bridge over the Neris, Bezdonys, and on along the Bezdonys loop. No recording of a ride is in the game or was used to draw it |
| Start and finish | A ride begins on a straight piece of Verkių g. in the woods (54.74903, 25.31127), the start line lies 100 m on. The finish line is the start line of the Bezdonys loop on Nemenčinės plentas |
| Hills | The same open surveys as round Bezdonys, evened out over 20 m only: 338 m of climbing from line to line, between 93 and 157 m above the sea. The last 11 km are as high as on the Bezdonys loop, with the 24 of its corrections that lie on this road. For the rest a list of 30 corrections waits in `looked/hills.json`; it has not been checked against a second source and is not used |
| Bridges | Where the open map has them, as long as they are there. The road runs level over the Neris, and the river lies as far below as the surveys say. The trusses, footways, guard rails and railings are as they were seen from the road. Nothing that stands in the water can be seen from there: the piers stand where one truss ends and the next begins. The Radziulė and the Trinkulis, which pass under the road in pipes, are not drawn, for no water was seen |
| The last 11 km, from the corner in Bezdonys to the finish | Taken over from the Bezdonys loop, where somebody looked at everything in Street View |
| Where the teams wait | The Staviškės stop on Ožkinių g., 3.2 km after the start line, and the one across the road for the way back |
| Cars, cyclists, storks, crows, cows | Invented, as on the other loops |

How well the rest is known differs from part to part. Metres count from the beginning of the way:

| Metres | What was looked at |
|---|---|
| 0 to 260: before the start | As the open maps have it. Nobody has looked there |
| 260 to 5,860: Verkių g. and Ožkinių g. | Every place in Street View, in detail: houses, fences, trees, speed humps, guard rails, stops, junctions. Four houses that were seen have no outline in the open map near enough and are missing |
| 5,860 to 10,930: Ožkinių g. to Žaliųjų Ežerų g. | Every place in Street View, in detail: houses, fences, trees, pavements, junctions. 14 houses that were seen have no outline in the open map near enough and are missing |
| 10,930 to 18,914: Skirgiškės to road 108 | Every place in Street View, in detail: houses, fences, trees, stops, speed humps, guard rails, the bridge over the Žalesa, junctions. The pictures of 11,310 to 11,370, 11,810 to 11,850 and 14,720 to 15,320 are of 2023, and 11,700 to 11,800 was seen from its two ends only. Three houses that were seen have no outline in the open map and stand in the size they seemed to have |
| 18,914 to 25,630: road 108 and Nemenčinė | Every place in Street View, in detail, in the town every 40 to 100 m: houses, pavements, the zebras, islands and paint of each junction, the church square, the bus station, the bridges over the Nemenčia and Neris, the roundabout, the bridge of the bypass. On road 108 single trees and posts between two looks can be missing |
| 25,630 to 32,065: out of Nemenčinė to the corner in Bezdonys | Every place in Street View, in detail: houses, fences, trees, bus stops, guard rails, the pond, junctions. One house that was seen has no outline in the open map near enough and is missing |
| 32,065 to the end | Every place in Street View, for the Bezdonys loop |

What is still a guess:

- how high the churches in Nemenčinė and Bezdonys are, and the door of the one in Nemenčinė;
- the backs of the houses, how long and deep many of them are where the map has no outline, and how high trees, hedges and banks are: by eye;
- the kinds of the trees that had no leaves in the pictures;
- how far the three round towers of the culture centre in Nemenčinė stand apart;
- the pumps and boxes of the filling station in Nemenčinė, and its name, which was not read;
- some side ways between the start and 25,932 that are still drawn as two, listed in `tools/treniruociu/to-look-at.md`;
- the road between 11,700 and 11,800 as it is today;
- how steep the steepest places are. The surveys there see the tops of trees too.

## Rebuilding the scenery

Run these from the game folder after changing anything in `tools/`, in this order:

```
PYTHONPATH=tools tools/.venv/bin/python tools/world.py
PYTHONPATH=tools tools/.venv/bin/python tools/streets.py
PYTHONPATH=tools tools/.venv/bin/python tools/overview.py
```

For the long loops, with `tools/.venv/bin/python` and the folder of the loop at the end, `ruda`, `ruda-plus`, `bezdonys` or `treniruociu`:

```
tools/loop/fetch.py ruda       the open data, into data/raw/ruda
tools/loop/route.py ruda       the way of the loop and its hills
tools/loop/carry.py ruda-plus  only for a loop that shares its road with another one: takes over what was noted there
tools/loop/world.py ruda       land, trees, houses, and what can be seen from where: about 2 minutes
tools/loop/streets.py ruda     side roads, pavements, lines
tools/loop/roadside.py ruda    signs, lamps, poles, rails
tools/loop/life.py ruda        cows, storks, hay bales and the like in the fields
tools/loop/move.py bezdonys-own    only for a loop that was built in coordinates of its own and shall be put together with another one: see below
tools/loop/join.py ruda-own    only for the shorter one of two loops that share their road: see below, about 2 minutes
tools/loop/overview.py ruda    the view from above on the start page: about 4 minutes
tools/shrink.py data/ruda assets/overview/ruda    smaller pictures for phones and weak laptops
```

Two more help with a new loop. Both need its `route.json`:

```
tools/loop/reuse.py treniruociu bezdonys 9355 925      takes over what was noted between those metres of another loop, where both run along the same road the same way round; past its start line if the second number is the smaller one
tools/loop/reuse.py treniruociu looked 0 5000           takes over the detailed Street View notes of the folder `looked`, in metres of their own (0 is the corner of Ožkinių g. and Grūšiakalnio g.)
tools/loop/reuse.py treniruociu looked/verkiai 0 5025   the same for the first 5 km; 0 is the start of the ride there
tools/loop/reuse.py treniruociu rough 5000 25846        the same for the folder `rough`, where somebody looked once every 250 m
tools/loop/tolook.py treniruociu 125                   the list of places to look at, every 125 m and at every side road, in checked.json; what has been looked at stays written there
```

**Kazlųrūdietiškas is put together out of two.** Riders can go over from it to Kazlųrūdietiškas+ in the middle of a ride, and must not see it. Two maps that are built one after the other never look the same, as each throws its own dice for the trees. So `public/data/ruda` is not built by `world.py` itself: `join.py` takes the 22 km that both have from the finished files of `ruda-plus`, and the 10 km from Bartininkai on from `ruda-own`, a loop with the notes of `tools/ruda` in the coordinates of `ruda-plus`. After changing anything in `tools/ruda` or `tools/ruda-plus`:

```
the tools from carry.py to life.py for ruda-plus, then for ruda-own the same ones
tools/loop/join.py ruda-own
tools/loop/overview.py ruda-own
tools/shrink.py data/ruda assets/overview/ruda
```

`public/data/ruda-own` is only a step on the way, and not kept. The metres in the notes of `tools/ruda` count along the road as it was before the two were put together. That line is kept in `tools/ruda/way.json`.

**Bezdonių - Tapelių ratas is put together out of two as well**, with the 12 km it shares with Treniruočių ratas. Here both loops were built by themselves, each in coordinates of its own, and `tools/bezdonys-own/loop.json` says how they come together:

- `move.py` takes the finished files of the loop over into the coordinates of Treniruočių ratas (`"moved"`). It needs no open data;
- `join.py` then does the same as above. With `"both": 700` it also writes into the files of Treniruočių ratas: in Bezdonys a rider can come over the road of one loop and go straight on over the road of the other, so both maps have to show all three arms, 700 m far;
- with `"mend": true` the corner itself, 60 m around the place where the two part, comes from the notes of the loop round Bezdonys, which were checked there more closely. Fences and hedges which Treniruočių ratas had lost along the shared road come back from there, too.

Both tools begin with the files as the other tools have made them, and never with their own results: a second run would move the heights once more. So after changing anything in `tools/bezdonys` or `tools/treniruociu`, build both anew, from route.py to life.py, and then:

```
tools/loop/move.py bezdonys-own
tools/loop/join.py bezdonys-own
tools/shrink.py data/bezdonys assets/overview/bezdonys
tools/shrink.py data/treniruociu
```

Without the open data, the files as they were built are those of version 0.13.1: take `public/data/bezdonys` of that version into a folder of its own and name it after `bezdonys-own` in the first line, and check out `public/data/treniruociu` of that version before the second.

The view from above keeps the coordinates it was made in. `at` in its `overview.json` says where its middle lies in those of the loop.

The tools know nothing of a single loop. What belongs to one is in its own folder, `tools/ruda` or `tools/bezdonys`: `loop.json` says where the loop is, which places it goes through and on which kinds of road, and the notes say what stands beside it. For another loop, make another folder, and add its name to `LONG` in `src/world/pack.ts`, to `LOOPS` in `tools/shrink.py` and to `src/maps.ts`.

The map of a loop is a square, and `half` in `loop.json` is half its side in metres: a multiple of 768, and at least a kilometre more than the loop reaches from its middle. Up to 6144 every file holds all of the square. **Above that the map is a large one**, up to 16 km and more across, and takes no more room on a phone than a small one:

- heights are kept every 24 m (`height.bin`), and every 6 m only within some 400 m of the road (`near.bin`, `large: true` in `LONG`). The ground farther away is drawn no finer than that on any loop;
- the coarse picture of the whole land, `wide.png`, has a point every 12 m instead of 8;
- trees are placed to 16 cm instead of 10, because the numbers have to reach farther (`per` in `world.json`);
- the squares of ground near the road lie in more columns, so that no picture gets higher than 4096 points;
- the view from above is taken from farther away, with as much more land behind it (`picture` in `loop.json` above 6600).

A few words in `loop.json` change how the tools work, because the Bezdonys loop was looked at more closely from the start:

| Word | What it does |
|---|---|
| `"signs": "seen"` | no give-way sign, street name or marker post is added by rule where somebody has looked, and no hay bales, tractors or hunting towers in the fields. Signs stand exactly where they were noted, two on one post if they hang back to back |
| `"woods": "full"` | a noted wood goes on some 20 m behind its first trees, as far as it was seen to go or as the map of tree heights knows of trees |
| `"sand": "bare"`, `"mouths": "loose"` | sand and gravel stays bare where cars turn, and a gravel road meets the asphalt without a paved strip |
| `"paved": [names]` | side streets of which the open map does not tell the surface are of sand, but for these; without it they are paved |
| `also` | single ways the loop takes whatever their class, by their number in the open map: a bike path, and the few metres that lead onto it. Where it follows such a path for more than 300 m, `route.py` looks for the road beside it (`beside` in `route.json`): cars drive there, bikes on the path. How wide that road is and how it is painted is `beside` in `seen.json`: half its width, centre line, edge lines, and where the paint changes along it a list of `[from, to, centre line, edge lines]`. `beside off` there says how far from the middle of the path the middle of that road was seen to be, `[place, metres]`, where the open map has it too far away; between two such places what the map says is moved by as much, and `null` leaves it as it is. `beside isles` is what lies along its middle, islands and lanes for turning, as `[place, half as wide]`: the cars keep to both sides of it |
| `beside flat` | `[[from, to], …]` in metres: where there is no ditch between a bike path and the road beside it. Elsewhere that road has a shoulder of sandy gravel, a ditch and a steeper bank up to the path. Its height is `beside level` in `seen.json`: `[place, metres above the path]`, without which it runs as high as the open map's hills say |
| `lanes` | lines between the lanes of a road that has more than one each way, as at a filling station: `at` is where the line runs, `[place, metres right of the ride's middle]`, bent smoothly from one to the next; `marks` is `[from, to]` for a solid piece or `[from, to, dash, gap]`; `w` its width. With `centre` it takes the place of the road's own centre line there. Lines of a junction's plan that run on top of one are left out |
| `shared` | from where to where this loop runs on the road of another one. `carry.py` moves all of that one's notes for it to the metres of this one and writes them to `shared.json`, which nobody edits by hand. Change them in the folder of the other loop, then run `carry.py` and the rest again |
| `turned` | junctions that both loops pass, but each its own way: the plan of the other loop is turned round, so that the street this loop takes is the ridden one and the other a side street |
| `"hills": "sharp"` | short hills stay: the two surveys are weighed against each other for every length of hill, and the land beside the road is levelled only 28 m wide. Without it hills shorter than some 150 m are evened out. `[[from, to], …]` in metres instead of `"sharp"` does it only there |
| `"signs"`, `"woods"`, `"sand"`, `"mouths"` | `[[from, to], …]` in metres instead of their word does it only there, for a loop that shares a part of its road with an older one |
| `"banks": "slopes"` | the `banks` of the notes climb as steep as grass lies and the land behind goes on at their height; without it they are low walls of earth, for a dam beside a ditch |
| `"pines": "field"` | young pines that seeded themselves on old fields are trees of their own kind (15 in `trees.bin`): broad, light, with boughs down to the grass. Without it a low pine stands among the garden bushes. Spruces that stand alone are of a broad kind too (16), tall ones in a wood are bare below (14), and the young trees under a wood are of the same kinds as the wood |
| `open` | the road is no loop but has two ends: where its start line and its finish line lie. The road goes on for some hundred metres beyond both |
| `"ways": "driven"`, `links`, `weight`, `rounded` | the way keeps to the side of a divided road that cars drive on; `links` are crossings that are no road in the open map; `weight` says which classes of road it takes rather than others; `rounded` are corners that the map draws as a point, with their radius |
| `later` | the part of a loop that is still to be built: route.py leaves it out |
| `like` | another loop that runs along the same road: the road lies at the same height there, and changes over to its own within 200 m |
| `bridges`, `rivers` | `"level"`: the road goes level over its long bridges and stays below those of other roads, whose decks stand in the picture (`tools/loop/bridges.py`). `rivers` names the wide rivers, whose water falls with the land |
| `shared` | from this metre on everything was taken over from another loop and looked at there: fences and hedges stay where they were noted |
| `streams` | how many metres wide the small rivers and brooks are that run under the road, by name; `""` is for those without one. A river whose bridge was looked at has `[metres, from, to, left, right]` instead: where the bridge begins and ends, and how far it reaches beyond the asphalt. Their beds are cut into the land beside the road and water stands in them (`tools/loop/streams.py`). Where the lie of the land was noted, that wins |
| `"unseen": "map"` | where nobody has looked yet the road is as wide as the open map says, or as roads of its class are. Along the whole road signs, lamps and things step off the asphalt, and fences, hedges and guard rails open where a street joins (`tests/posts.test.ts`) |
| `"places": "exact"` | things stand exactly at their metre, not at the nearest of the points 2 m apart |
| `yards`, `town`, `halls` | stretches, in metres along the loop: where yards get no fence or hedge by rule, where streets have pavements, where large buildings are blocks of flats or halls |

What was noted by eye is in two files of that folder: `seen.json` for what holds over long stretches, and `notes.json` for single things. Where both speak of the same place, `notes.json` wins. Change it there, then run the last six again.

Not everything there is copied from the real place. Which field is a pasture, a meadow or ploughed was noted by eye, and so was how old and worn each stretch of asphalt is. Where exactly a cow, a bale, a flower, a stone or a crack is, is made up.

In `notes.json` a place is given as metres along the loop, the side (`1` is left of the ride, `-1` right) and metres from the edge of the asphalt. The lists:

| List | One entry |
|---|---|
| `houses` | by its middle: walls, roof, colours, storeys, windows and extras, in the words of `src/world/house-facts.ts`. `faces` are single walls that differ from the rest, also with `loggias`. `parts` splits a house that the map draws as one into its wings, each with its corners and what differs there; `gone` takes a house away; `"later"` instead of `true` if the map was already in the game with it, so that all other houses keep what was made up about them. Windows called `church` stand in one high row, those of a tower at its top, and only the part with a `porch` has a door. The extra `cross` puts a cross on the ridge, `end` names the end with the tower. A noted roof stays as it is: a `gable` on a house of several wings has one over each of them, a narrow wing with `dormers` becomes a wide dormer, and `arched` puts an arched window into the gable of a wing. The tools stop at a word that the game cannot draw. |
| `fences`, `hedges` | from, to, side, distance, kind, height, colour or width. Where the distance changes: `[[place, distance], …]` |
| kinds of `hedges` | `green wall` is clipped and closed, `thuja` is cones side by side; `bushes`, `lilac` and `thicket` (willow, hazel and young birches along ditches, 3 to 6 m high) grow as they like |
| `drives` | place, side, width, surface, length, gate |
| `trees`, `rows` | place, side, distance, kind, height, width of the crown. `lilac` is a single bush, `gold bush` (spirea, golden juniper) and `red bush` (barberry) are low round ones of a garden, 0.8 to 1.5 m high. No tree stands in a road, drive, yard or path, nor within a metre of one: those of the maps are left out there, noted ones move aside. With `strips` in `loop.json`, one seen in the grass between the road and its pavement stays in that strip. Pines and spruces lower than 4.5 m and maples lower than 2.5 m are drawn as young ones, green down to the ground. A `thuja` higher than 5.5 m is an old one, with bare stems, but a slim one is green down to the ground where `columns` in `loop.json` says so: `[[from, to], …]` in metres |
| `woods` | from, to, side, distance, shares of each kind of tree, height, undergrowth from 0 to 1 |
| `open` | where the tree map shows trees that are gone |
| `done`, `unseen` | from, to: where somebody looked at the road from the rider's view, and the short pieces between, where nobody did. There the road goes on as it was seen before and after, and the rest comes from the maps |
| `cars` | a row of parked cars: from, to, side, distance of their middles, how they stand (0 along the road, 90 across it), and how full it is from 0 to 1 |
| `parks` | from, to, side, from and to in metres off the asphalt: tall trees over a mown lawn, which goes on right up to their trunks. Every tree and every path in it is noted, none is taken from the maps |
| `verge` | from, to, side, what it is (`lawn`, `meadow`, `weeds`, `sand`, `gravel`, `paved`, `chips` for crushed stone, or `moss` for the floor of a wood that reaches the road), width, how deep the ditch at its far edge is |
| `banks` | from, to, side, from and to in metres off the asphalt, height above the road's edge (below 0 for a hollow) |
| `lays` | the lie of the land where it is not flat: side, then cross-sections `[place, [[metres off the asphalt, height above the road's edge], …]]`. Paths, trees and all else there go up and down with it |
| `ponds` | place, side, distance of its middle, length, width. One where a brook of `streams` passes the road is a wider part of that brook, and its water stands as high |
| `brooks` | rivers and brooks that the loop crosses: place, width of the water in metres (0 for a bed that is all grass), how far below the road it stands (`null` beside a lake of the open map: as high as that). Then, where there is a bridge: from, to, side, metres from the asphalt to its edge, what that is made of (`concrete`, `old concrete`, `steel`), one for each side; and the bridges of the road beside a bike path: what, from, to. The way of the water comes from the open map |
| `shores` | from, to, side, distance: no lake of the map comes nearer to the road there |
| `beaches` | side, and the outline of the sand as [metres along the loop, metres off the asphalt]. Only with `"pines": "field"` |
| `reeds` | from, to, side, from and to in metres off the asphalt. Only with `"pines": "field"` |
| `no stops` | places of bus stops in the open map that are not there |
| `made` | place, side, distance of its middle, which way its front looks (degrees from the way of the ride), the parts it is built of (`src/world/made.ts`), what it is |
| `road` | from, to, width, how light, how worn, width of the bare shoulder |
| `lines` | from, to, the line in the middle, those along the left and the right edge: `long` (2 m and a gap of 6), `short` (3 m and 1.5), `solid`, `none`; in the middle also `even` (1 m and 1) |
| `walks` | from, to, side, distance, width, surface (also `gravel` and `sand`, drawn as bare ground), whether there is a kerb (`far`: stones along the far edge only, and grass over the near one; `bay`: the distance counts from the kerb of a bus bay) |
| `signs`, `things`, `posts`, `rails`, `poles`, `lamps`, `shelters` | place, side, distance, kind, colour. A thing called `board` is a notice board with papers, a map or pictures on it. A pole away from the road can have `[east, north]` for its distance |
| `names` | writing on shops and boards: place, side, distance, lower edge above the ground, width, height, which way it looks (180 towards the rider coming, 90 right, 270 left), and `{kind, lines: [[text, colour, size]], bg, logo, font, stripe}`, with `out` where it hangs farther out from the wall than 6 cm. `kind` is `letters`, `board`, `totem`, `post` or `banner`. Letters whose note says that they are on a strip above something get that strip, in `bg`. What hangs higher than 0.4 m is moved onto the nearest wall that looks the same way, or onto the edge of a canopy or kiosk of `made`. Under the slab of a flat roof it hangs as much lower as it has to. It stands on legs only if it is a `post`, or its note speaks of posts. A `totem` stays exactly where it was noted, and shows fuels and what they cost if its note speaks of prices |
| `fields` | from, to, side, what grows there. Where two reach the same land, the nearer one wins |
| `no fences` | from, to, side, from and to in metres off the asphalt: fences of the open map that nobody saw there |
| `hills` | place, metres up (below 0 for down), how far it reaches: where the surveys miss a crest or a hollow that was seen or measured. Added to the road and to the land around it |
| `loose roads` | the number in the open map of a side road or drive that is of gravel or sand there, though the map calls it paved |
| `paved roads` | the number in the open map of a side road that is of asphalt after all, though the map calls it gravel |
| `bridges` | what a long bridge looks like, by its name in the open map: `wide`, colour of the `rail`, `bars` for upright ones, `guard` for a guard rail on both sides, `piers` or rows of `columns` in metres along it, and a `truss` between road and footway, whose `spans` are a number or, where they were measured, `[from, to]` in metres along the bridge (`src/world/types.ts`) |
| `no roads` | the number in the open map of a road that is not there |
| `tracks` | place, and how far round it: a level crossing. The tracks of the open map are laid there with rails, sleepers and stones, and where the road goes over them with flat plates of dark grey rubber between and beside the rails (`src/world/railway.ts`) |
| `no street signs` | place of a street sign that is not there |
| `sculptures` | place, side, distance, a sentence that says what it is, height, colour, which way it looks. `src/world/sculptures.ts` picks the shape from the words and reads details from them (hat, sun, stones, plate, fence) |
| `mounds` | place, side, distance of the middle, length, width, height, kind (`earth`, `sand`, `chips`, `gravel`, `manure`, `rubble`, or `lawn`: made and mown, with a flat top), colour. `grass` is part of the land |
| `humps` | place, `blocks` (white checks on both ramps), `bands` (on each lane only beyond the top) or `tar`, half its length without the ramps, and how high it is, if the road is to go up its ramps and down again |
| `decks` | from, to, colour: a bridge for bikes with planks instead of asphalt |
| `stacks` | from, to, side, distance, height, kind (`logs`, `planks`, `pallets`, `firewood`), colour |

A fence of `pillar boards` has a second colour, for its pillars; one of `iron` stands between pillars if it has one, and round a wooden church on a low wall of concrete. `bridge` is the railing of a small bridge on its concrete edge, with a round rail on top in the noted colour. `posts` are `marker`, `grey-white`, `stone` or `striped` (red and white, beside a hump). `noise wall` is the high wall of boards beside a main road, green ones, or with clear panes in the middle if the noted colour is no green, `blinds` a fence of level slats that overlap. `slats` with a last word can be `shut`, rough boards with no gap between them, or `logs`, thin trunks laid between posts. Lamps of the kind `twin` have an arm to each side. `posts` can be `marker`, `red-white`, `grey-white` or `stone`. Of the `shelters`, `glass` has glazed walls and `panels` solid ones of painted sheet, `none` is a stop without one. A pole of the kind `stub` stands on a foot of concrete; 2 in place of its strut makes an A of two legs. One pole of another kind than the rest of its line has its own kind as a sixth value. Boxes come in four sizes: `meter box` hangs on a pole, `small cabinet` is 0.9 m high, `tall cabinet` 1.5 m, and `steel box` is a 12 m container. The big things of the furniture works are `silos`, `cyclones`, `conveyor`, `steel chimney`, `substation` and `lattice pylon`, and `hall` and `docks` among the extras of a house give it ribbed sheets, bands of windows and doors for lorries. A word nobody can draw is printed by `roadside.py` and left out, or drawn as the plainest of its kind. A `wall` with `field stone` there is of granite in pale mortar, and a `churchyard` with it has white pillars with a dark cap. `railing` is the edge of a small bridge, a rim of concrete with `bars`, `tubes` or `beams` on it as its last word says; `tube` is a single one without a rim. A row of `humps` in the notes of Treniruočių ratas is place, whether it is painted, and half its length in metres.

A road can also lead from one place to another instead of round a loop. Then `route.json` has `open`, the metres to its start line and to its finish line, and `src/maps.ts` has the same two as `line` and `finish`. The road goes on for some hundred metres beyond both lines, far enough that nobody sees its ends: a rider gets 200 m past a line, where the ride is over unless they turn round, and cars come and go farther out.

The crossroads are small plans in `junctions.json`, one for each place, read by `tools/loop/crossroads.py`. `s` is the middle in metres along the loop. All other places are metres from there: to the right of the ride, then ahead. Directions are degrees, `0` ahead and `90` right; for a sign it is the way its face looks. The game draws them in `src/world/crossroads.ts`. What a plan can hold:

| Part | What it is |
|---|---|
| `way` | which way is ahead in the plan, as a compass direction. Without it ahead is the way of the ride at `s`. Where the ride turns at that very place, a metre more or less would turn the whole plan, so such a plan needs it |
| `arms` | the side streets: line, width, surface, crossings, centre line, pavements. `until` says how many metres of it are drawn (45 without it); with `far` it is drawn as sharp as the ridden road all that way |
| `corners` | a corner and its radius |
| `across`, `teeth`, `lines`, `blocks`, `marks` | crossings over the ridden road, give-way teeth, other paint. A line has a `tone` if it is not white: 1 old yellow, 2 the marks of tyres, 3 bright yellow, 4 old red |
| `walks`, `hug`, `paved`, `along` | pavements: with a line of their own, or following the kerb. The kinds are `pavers`, `slabs`, `tar`, `setts`, `yellow`, `red`, `rubber`, `turf`, `chips`, `red tar`, `pale setts`, `new tar`, `white stone`, `red pavers` and `pink pavers` (concrete ones of 20 by 10 cm in dull brick red, as on islands and platforms; `pink pavers` are the pale ones of a bike path; `red` is tactile paving). An arm can have one of them as its `surface`; `tar` gives it old pale asphalt. `setts` in the ridden road itself can be an island: cars and cyclists keep beside it (`islands` in `world.json`) |
| `courts` | white lines on sports grounds: width, then the points |
| `tar`, `cut`, `over`, `lawn`, `soil`, `bare` | more asphalt, less of it, where cars drive over the pavement, grass, gravel, edges without a kerb. A car park in `tar` goes on beyond the circle of its plan. Slivers of grass narrower than 1.2 m between two pieces of asphalt are closed |
| `signs`, `names`, `boards`, `posts`, `rails`, `covers`, `drains`, `cars` | what stands or lies there. Paint is cut off where the asphalt ends, and a pavement that a plan breaks off goes on straight to the next kerb. Whatever would stand on the asphalt moves to its edge, but a `lane post`, orange with white bands, stays, and so do the signs of a plan with `"stays": true`, as on a traffic island. An island of paving has to be in `cut` too. A board has its height above the ground, width, height, the way it looks and what is written on it |
| `made` | place, the way its front looks, its parts (`src/world/made.ts`), what it is |
| `trees`, `felled`, `plants`, `hedges`, `fences` | what grows there, and what bounds the plots. A fence or hedge along the road goes on into one of the same kind that a plan has |
| `graves` | the outline of a cemetery. Its plots lie in rows, clear of the trees and of the paths in `soil` (`src/world/graves.ts`) |
| `main` | which of the roads goes on where the ride turns from one into another: the one `before` the turn, the one `after` it, or the `ride` itself where the road bends with it. Without it the widths and names in the open map decide. The ride's own centre line ends at such a turn, and the road that goes on keeps its own. On a raised junction (`blocks` on every ramp) there is no centre line at all between its checks |

Inside a plan's circle, or its `zone` if it has one, its own signs and things take the place of those from the other two files. With `kept` the noted ones stay. A plan of a place that a shared stretch brings with it as well has `instead`, the `s` of that one, and takes its place.

The clouds are drawn on their own, in about two minutes. Do it again if the sun is moved, because its light on them is part of the picture:

```
node tools/clouds.mjs
```

# Ordering the official map data

Lithuania has an official laser scan and aerial photos of this area. The game doesn't use them yet.

**Why bother:** today tree positions and many building heights are estimates. The scan holds at least 6.5 measured points per square metre, with heights accurate to about 10 cm. That gives real positions for the trees and measured roof heights. Small trees hidden under big ones can still be missed, and the points were sorted by computer, so a few are labelled wrongly.

## What to order

| Data | Order page | Useful to know |
|---|---|---|
| Laser scan, **Lidar_DR_LT**, latest 2019–2026 | [Order](https://www.geoportal.lt/leip-gpp-web/gpp/client-orderGeoproduct?geoProductId=b0c23304-1de1-4718-a8ce-75c31f02a203) · [Description](https://www.geoportal.lt/metadata-catalog/catalog/search/resource/details.page?uuid=%7B3C0D5E47-49CA-4132-88C1-EC3D1E4610B4%7D) | .laz files, one per map sheet |
| Aerial photo, **ORT10LT 2025** | [Order](https://www.geoportal.lt/leip-gpp-web/gpp/client-orderGeoproduct?geoProductId=b559f9b0-9e27-442f-acde-0e3f49a0df2a) · [Description](https://www.geoportal.lt/metadata-catalog/catalog/search/resource/details.page?uuid=%7B7E08EDAD-FBD1-4E28-AEEA-691336E62B2D%7D) | 20 cm per pixel. Choose TIFF. The loop was photographed on 15 June 2025 |

There is also an older, much denser city scan, **Lidar_DR 2017**: at least 30 points per square metre, 45 on average, in colour ([Order](https://www.geoportal.lt/leip-gpp-web/gpp/client-orderGeoproduct?geoProductId=965aa57f-097a-4d5b-823f-ac72527d74e0) · [Description](https://www.geoportal.lt/metadata-catalog/catalog/search/resource/details.page?uuid=%7B60B0B33C-61A1-47D2-981E-D57F26D75C28%7D)). If it reaches Valakampiai, it is worth ordering too. Trees will have changed since 2017.

The area you need:

| | From | To |
|---|---|---|
| Latitude | 54.727 N | 54.745 N |
| Longitude | 25.292 E | 25.320 E |
| LKS-94 east (used by the sheets) | 583 185 | 585 025 |
| LKS-94 north | 6 066 392 | 6 068 429 |

## Steps

1. [Register on geoportal.lt](https://www.geoportal.lt/user-administration/views/public/user/registrationView.jsf). The order pages only open after you sign in.
2. Open the laser scan order page above, choose the area and press **Užsakyti** (Order).
3. If you are asked to sign a data-use agreement, follow the [e-signature guide](https://www.geoportal.lt/geoportal/web/en/getting-started1/-/asset_publisher/1ECUf8WBcPb3/content/signing-data-usage-agreement-by-e-signature).
4. The finished order is listed under My Portal → My Orders. The scan comes as a map of sheets, each with its own download link. Take every sheet that touches the area above.
5. Do the same for the aerial photo.
6. Put the files in `data/raw/official/` in the game folder.

There is also a [video on ordering](https://www.geoportal.lt/geoportal/web/en/getting-started1/-/asset_publisher/1ECUf8WBcPb3/content/how-to-order-data). For questions, write to pagalba@geoportal.lt.

## Read this before using the data

The [general conditions](https://www.geoportal.lt/geoportal/web/en/general-conditions-for-the-use-of-spatial-data) say that use is free, but:

- You may not pass the data on (3.2.4).
- You may not make "derivative works" from it unless the law or a separate agreement allows it (3.3). A game world built from the scan could count as one. **Ask pagalba@geoportal.lt first**, and say that the game is public and open source.
- Anything made with the data must name it, in this form (3.1.4): `{title} © {data provider}, {year-month of download}`. The provider is the National Land Service (Nacionalinė žemės tarnyba).

## Not confirmed

- **Year of the scan here.** The official overview map shows Vilnius in the 2025 block, but it is too coarse to be certain about this loop. The sheet itself will tell.
- **Whether the 2017 city scan reaches Valakampiai**, and whether it can still be ordered. One page on the site lists it as not provided.
- **Sheet numbers** and what the order form looks like after sign-in.
- **Whether these products need a signed agreement.** The guide says only that some orders do.
- **Exact licence.** The scan's description says just "copyright" and "license", with no further text. None of these products is on the site's [open data page](https://www.geoportal.lt/geoportal/web/en/open-data).
- **Height system.** The description doesn't name it, so heights must be compared with the current terrain before use.
