# Taking part

Ideas, faults and changes are welcome, in English or Lithuanian.

## Good places to start

- **The road itself.** If you ride this loop and something is wrong or missing, open an issue with the kilometre and what it should look like. A photo you took yourself helps a lot.
- **Trainers and phones.** Made with a Wahoo KICKR CORE. Tell us how it goes with yours.
- **Slow computers.** Say which computer and browser, and which quality is chosen in the settings.

## Changing the code

You need [Node.js](https://nodejs.org) 20.17 or newer.

```
npm install
npm run dev        # http://localhost:5173
npm test           # about two minutes
npm run build      # checks the types and builds
```

Fork the repository, make a branch, and open a pull request that says what changes for the rider. Begin the name of the branch with what it is: `feature/` for something new, `bug/` for something that is put right, `chore/` for everything else, for example `bug/downhill-spinning`. Once it is merged, the branch is deleted. The site changes with the next [version](docs/ONLINE.md#versions), not with the merge. Add a test when you change how something rides, counts or connects. The tests and the build run by themselves on every pull request.

Without a trainer choose **Use the keyboard instead** and set your watts with the arrow keys. The pages in `dev/` show single things, for example http://localhost:5173/dev/bus.html.

## Where map data may come from

Only from sources that allow it: OpenStreetMap, open data, or your own photos and rides. **Nothing may be copied or traced** from Google Maps, Street View or geoportal.lt. New pictures and models need a free licence, named in [CREDITS.md](CREDITS.md).

## Keeping it smooth

- **Only what can be seen is drawn.** `public/data/seen.png` and `views.png` say which woods are visible from which part of the loop. After moving trees, streets or houses, make them anew with `dev/seen.ts` and `tools/seen.py`, or distant trees may be missing.
- **It adapts to the computer.** While loading, the game measures how long one picture takes and starts at a level that is smooth. During the ride it goes coarser within seconds when pictures come too slowly, and finer again when there is room (`src/world/pace.ts`). It never draws finer than the quality chosen in the settings.
- **Measuring:** `dev/speed.ts` times the same eight places every time and takes pictures for comparing two versions.

## Security

Please don't put a security problem in a public issue. Use **Report a vulnerability** under the repository's Security tab.
