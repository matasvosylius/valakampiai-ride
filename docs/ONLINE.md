# Putting it online

The game runs on [Vercel](https://vercel.com) as it is: import the repository there and it builds itself. Any other host that serves the `dist` folder from `npm run build` works too, without the leaderboard and the direct Strava upload.

Vercel only sends the files, 10 to 29 MB on the first visit; everything is drawn on the visitor's own device. Weak laptops get smaller pictures and a lighter forest. Phones and tablets close a page that takes much memory, so they get a smaller game: without the view from above, bus 15 and the choice of graphics, and with fewer bushes and different cyclists ([src/world/device.ts](../src/world/device.ts)). If a phone closes it all the same, the game says so and asks before it loads again.

## Versions

A merge to `main` doesn't change the site. Only a new version does:

1. On a branch, `npm version 0.4.0 --no-git-tag-version` puts the number into `package.json` and `package-lock.json`. The last number is for faults put right, the middle one for something new. It starts with 0 for as long as the game still changes a lot.
2. Merge it like any other change. Vercel then builds the site with everything that is on `main`.
3. `gh release create v0.4.0 --generate-notes` writes down what is in it.

Vercel asks [tools/release.mjs](../tools/release.mjs) before every build. It compares the number with the one at `/version.txt` on the site and stops when they are the same; the deployment is then called *Canceled*. **Redeploy** in the menu of a deployment builds it all the same, for example after changing an environment variable. To go back, open **Deployments** at Vercel and choose **Instant Rollback**. No new version goes live after that until you choose **Undo Rollback** there.

| Device | Riding | Trainer |
|---|---|---|
| Laptop with Chrome or Edge | Yes | Yes |
| Android phone with Chrome | Yes | Yes, not tried yet |
| Mac with Safari, any laptop with Firefox | Yes | No, keyboard only |
| iPhone, iPad | Yes | No, swipe up or down for power |

Where the trainer column says no, the start page leaves the trainer out and **Start ride** starts at once. Apple allows no Bluetooth in web pages on iPhones and iPads, in any of their browsers.

After a ride everybody can save a FIT file for Strava, Garmin Connect or TrainingPeaks. To let riders send rides straight to Strava, see [docs/SETUP.md](SETUP.md#5-strava-uploads-in-the-online-version).

After changing the map data or a picture, run `tools/.venv/bin/python tools/shrink.py`, which makes the smaller copies.

## Leaderboard

The fastest full lap of everybody who rides on a trainer goes on a list by itself: time, average watts and day. A name is up to the rider; without one the list says "Rider" and a number that comes from their key. The page after a ride asks for the name, and **Leaderboard** has **Change name** ([src/ui/name.ts](../src/ui/name.ts)). Whoever presses **Remove me** or **Keep me off the list** under **Leaderboard** stays off, with later rides too. Each time is kept with its splits on 20 equal parts of the loop, so that every lap is compared with the list while it is ridden: the place so far, and the gap to the next one ahead ([src/board/compare.ts](../src/board/compare.ts)). Laps with the keyboard don't count, and the server refuses a lap that is quicker than its watts allow ([server/board.mjs](../server/board.mjs)). It can't tell whether somebody made up the watts as well.

The times are in a small Redis database. To have one, add Upstash for Redis to the project at Vercel under Storage; the game finds it through `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Each loop has lists of its own: those of Valakampiai begin with `board`, those of Kazlųrūdietiškas with `board:ruda`, those of Kazlųrūdietiškas+ with `board:ruda-plus`, those of Bezdonių - Tapelių ratas with `board:bezdonys`, those of Treniruočių ratas with `board:treniruociu`. The kilometres of all go on one list. Without one the game leaves the list out; `npm run dev` has a pretend one that forgets everything when it stops.

Everything ridden on a trainer also counts for the list of the most kilometres, parts of laps included ([src/board/ridden.ts](../src/board/ridden.ts)). It is written down in the browser every few seconds and sent every five minutes on the way, after each lap and each ride, and when the page is closed or goes out of sight. What didn't get through is sent the next time the page opens. Each time carries a key, which the site remembers for 90 days, so that metres sent twice count once. The server can't check these metres: it takes at most 55 km in one go, and credits nobody with more than everybody has ridden together.

To take somebody off, look up their key (`who`) at `/api/board`, or at `/api/board?map=ruda` for Kazlųrūdietiškas, `/api/board?map=ruda-plus` for Kazlųrūdietiškas+, `/api/board?map=bezdonys` for Bezdonių - Tapelių ratas and `/api/board?map=treniruociu` for Treniruočių ratas, open the database at Vercel under Storage, and type into its *CLI*, with the Monday of this week:

```
ZREM board:all <who>
ZREM board:most <who>
HDEL board:most:notes <who>
ZREM board:week:2026-12-21 <who>
ZREM board:ruda:all <who>
ZREM board:ruda:week:2026-12-21 <who>
ZREM board:ruda-plus:all <who>
ZREM board:ruda-plus:week:2026-12-21 <who>
ZREM board:bezdonys:all <who>
ZREM board:bezdonys:week:2026-12-21 <who>
ZREM board:treniruociu:all <who>
ZREM board:treniruociu:week:2026-12-21 <who>
```

The start page also says how many people have ridden here, and how many kilometres altogether. A browser adds one person the first time, without saying who it is if the rider stays off the list, so somebody with two computers counts twice. The numbers are `board:riders`, `board:metres` and, from the time when only full laps counted, `board:laps` in the same database.

## Riding with friends

Where everybody is goes straight from browser to browser (WebRTC), about one to five messages of 80 characters a second for each friend, and never through the site. The cars, buses and cyclists take the same way, so that everybody sees the same ones: each belongs to the browser that sent it onto the road, and that browser tells the others where it is, five times a second in a message of 300 to 1,500 characters while friends are near, once a second otherwise ([src/friends/shared.ts](../src/friends/shared.ts)). When it leaves or pauses, another one takes over. So a ride costs the site next to nothing, however long it is.

The site only brings the browsers together ([server/friends.mjs](../server/friends.mjs)). Each looks into its letterbox there, every ten seconds once all are connected. To find the way to each other the browsers ask a public server of Cloudflare for their own internet address (STUN, free, no account). In some networks, often a phone's or a company's, two browsers can't reach each other at all. Those two leave their places in the letterbox every two seconds instead, with the cars and cyclists beside them in the same message: a little less exact, but it works everywhere, and takes no more requests or commands.

Voices take the same direct connection ([src/friends/voice.ts](../src/friends/voice.ts)), so they cost the site nothing either: about 40 kbit/s to each friend, only while somebody talks. Every connection has room for them from the start, which makes the letters that bring two browsers together about 2,000 characters long instead of 1,100. The number of requests and commands stays the same. Two browsers that can't connect directly have no voice between them. That would take a relay server (TURN) that all the sound passes through, and there is none.

The microphone needs `microphone=(self)` in the `Permissions-Policy` of [vercel.json](../vercel.json). `npm run build` and `npx vite preview` answer with the same headers, to try it out.

It uses the same Redis database as the leaderboard, so there is nothing to set up. Without a database the **Friends** button stays away. What it takes, by the free plan of Upstash with 500,000 commands a month:

| An hour's ride | Requests to the site | Database commands |
|---|---|---|
| Connected directly | about 360 a rider | about 850 a rider |
| Through the letterbox | about 1,800 a rider | about 5,900 a rider |

That is several hundred hours of riding a month. If more people ride than that, the leaderboard would stand still as well until the next month, or the plan has to be paid.

The part of the game that does this is about 11 kB, and is only loaded by those who ride with friends. The list of who is in a ride is gone two minutes after the last one leaves; the six signs of the link stay for a week.

## Links opened inside another app

LinkedIn, Instagram, Facebook and others open links in a small browser of their own, which can close a page as big as this one. There the game first shows a button that opens it in the phone's own browser, and a way to ride there all the same ([src/loading/inside.ts](../src/loading/inside.ts)).

## Visitors

Vercel counts visits without cookies: in the project under **Analytics** you see how many people came and from which countries. How long they stayed is under **Events**: "Stayed 05 min" is everybody who stayed at least five minutes ([src/visits.ts](../src/visits.ts)). A copy of the game on your own computer counts nothing.

## Private files

`.env.local` holds a Strava ID and secret, and `.strava-token.json` a Strava connection. Git ignores both. Never share either one.
