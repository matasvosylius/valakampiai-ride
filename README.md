# Valakampių žiedas

An indoor cycling game in the browser: the real 5.27 km Valakampiai loop in Vilnius, ridden on your own smart trainer.

**[Ride it at valakampiuziedas.lt](https://valakampiuziedas.lt)**. It's free, with no account and nothing to install.

![A pee break beside the road: 0 watts, 0 km/h, and city bus 15 going by](docs/preview.jpg)

- **A real place.** The road, hills, junctions, houses and forest are built from open map data and checked by eye against the real loop. [What is real and what is guessed](docs/MAP-DATA.md#what-is-real-in-the-game-today).
- **Longer rides too.** **Kazlųrūdietiškas**: 31.8 km of country roads from Kazlų Rūda through forest, fields and villages. **Kazlųrūdietiškas+**: the long one, 49.4 km, on through Antanavas and Ąžuolų Būda, the last part on the bike path. **Bezdonių - Tapelių ratas**: 20.3 km through the pine woods and past the lakes north-east of Vilnius. **Treniruočių ratas**: 42.1 km one way, from Verkiai over the Neris at Nemenčinė to Bezdonys and on.
- **Your own watts.** Speed comes from your power, weight, the slope, the air and the shelter of others. Against four real laps it was within about 2.5% on lap time.
- **Your trainer.** Feels the hills, or holds the watts you choose (ERG mode), those of a workout or those of your team, over Bluetooth in Chrome or Edge. Made with a Wahoo KICKR CORE; others that speak the same standard (FTMS) should work, but haven't been tried.
- **Company.** Vilnius teams that train with you, city bus 15 on its real timetable, cars, and other cyclists to wave at.
- **Friends.** Send a link and ride on the same road at the same time, each on your own trainer. You see each other live, sit on each other's wheel, and can talk.
- **A leaderboard.** Every lap is compared with the fastest ones while you ride it.
- **Workouts and files.** Opens .zwo, .erg and .mrc files, and saves every ride as a FIT file for Strava or TrainingPeaks, with screenshots from the ride to choose from.
- **No trainer?** Ride with the arrow keys, or on a phone.

![Riding through the pine forest, 3rd on the leaderboard and 11 seconds behind](docs/leaderboard/riding.jpg)

[How to ride: keys, teams, sprinting, breaks](docs/PLAYING.md)

## Run it on your computer

You need [Node.js](https://nodejs.org) 20.17 or newer.

```
git clone https://github.com/matasvosylius/valakampiai-ride.git
cd valakampiai-ride
npm install
npm run dev
```

Then open http://localhost:5173, in Chrome or Edge if you want to connect a trainer.

- [Trainer, Strava and TrainingPeaks](docs/SETUP.md)
- [Putting your own copy online](docs/ONLINE.md)

## Where things are

Written in TypeScript with [three.js](https://threejs.org), without a game engine. People, bikes, vehicles, sky and most sounds are made in code.

| Folder | What it holds |
|---|---|
| `src/` | The game: `world` (scenery, bikes and people), `ride` (speed, route, drafting, groups, and everybody else on the road), `board` (leaderboard), `friends` (riding together live), `sound`, `trainer` (Bluetooth), `workouts`, `record` (FIT file), `strava`, `ui` |
| `api/`, `server/` | The leaderboard, bringing friends together, and the Strava upload |
| `public/data/` | The finished route and scenery data |
| `public/assets/` | Textures, plant models, clouds and the picture for the map |
| `tools/` | Scripts that made the two folders above. Not needed for riding |
| `dev/` | Pages that show single things while working on them |
| `tests/` | Automatic checks |
| `docs/` | [How to ride](docs/PLAYING.md), [setup](docs/SETUP.md), [putting it online](docs/ONLINE.md), [the map data](docs/MAP-DATA.md), [filming a test section](docs/FILMING.md) |

## Taking part

If you ride this loop and something looks wrong, tell us. [CONTRIBUTING.md](CONTRIBUTING.md) says how, and how to change the code.

## Licence

The code is under the [MIT licence](LICENSE). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the ODbL. Pictures and models are CC0. The voices of the two guys were made with [elevenlabs.io](https://elevenlabs.io) and are not under the MIT licence. Team and brand names and kits belong to their owners, who have nothing to do with this project. All sources: [CREDITS.md](CREDITS.md).

Made by [Matas Vosylius](https://github.com/matasvosylius), with [Claude Code](https://claude.com/claude-code).
