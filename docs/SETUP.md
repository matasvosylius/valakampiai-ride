# Setup

## 1. Connect the KICKR CORE

1. Close Zwift, the Wahoo app and anything else that uses the trainer, also on your phone, tablet and TV. If another app holds the trainer, the game may not find it.
2. Plug the trainer in and pedal a few turns so it is awake.
3. Open http://localhost:5173 in Chrome or Edge and press **Connect trainer**.
4. Pick your KICKR in the browser's list and press **Pair**.
5. If the list stays empty, check that Bluetooth is on and that macOS lets the browser use it: System Settings → Privacy & Security → Bluetooth. Then restart the browser. If that doesn't help, unplug the trainer for 30 seconds.

6. Press **Start ride** and pedal. You shift with your own gears, as on the road.

**What the trainer should do.** Your watts, cadence and speed show within a second or two. Then ride past these places:

| Where | What you should feel |
|---|---|
| 0.3 to 0.4 km, the climb (up to 3.6 %) | The pedals get clearly heavier in the same gear |
| 3.8 to 3.9 km, the descent (down to −4.8 %) | The pedals get lighter, but there is still something to push against |
| Behind a group | A little lighter than alone at the same speed |
| In a workout interval, or after pressing **E** (ERG mode) | The trainer holds the watts, whichever gear and cadence |

**Settings → Trainer difficulty** is how much of each hill you feel. It starts at 50%, so you shift less than outside; 100% is the real hill. Downhill it is half of that, as in Zwift: with the whole slope there would be nothing to push against, and you would spin out in your last gear. Your speed on the screen always follows the real hill, whatever you choose. Set your own weight, bike and FTP there too, because the speed is worked out from them.

**One app at a time.** The trainer can be connected to several devices at once, but [only one should control it](https://support.wahoofitness.com/hc/en-us/articles/360014828799). If the game says that the trainer refused a change, another app is holding it.

**Firmware.** The CORE speaks the standard trainer protocol [since version 1.1.1 from June 2021](https://support.wahoofitness.com/hc/en-us/articles/360000217839), and [calibrates itself since 1.3.17](https://zwiftinsider.com/kickr-core-firmware-v1-3-17) from January 2024. Check for updates once in the Wahoo app, then close it again. If the watts look wrong, a first-generation CORE can still do a [spindown in the Wahoo app](https://support.wahoofitness.com/hc/en-us/articles/204281794).

**With a single Zwift Cog** instead of a cassette you can't shift in this game: virtual shifting isn't supported here. Workouts are fine, hills are better with a cassette.

## 2. Set up Strava uploads

Strava asks everyone who builds their own tool to register it. You need a paid Strava subscription for this ([Strava's guide](https://developers.strava.com/docs/getting-started/)).

1. Sign in to Strava and open https://www.strava.com/settings/api.
2. Fill in the form. The name and category are up to you. If it asks for a website, `http://localhost` should do; Strava's guide doesn't describe this field.
3. For **Authorization Callback Domain** enter exactly this, without `http://` or a port number:

   ```
   localhost
   ```

4. Save. Strava now shows a **Client ID** and a **Client Secret**.
5. In Terminal, in the game folder, make your private settings file and open it:

   ```
   cp .env.example .env.local
   chmod 600 .env.local
   open -e .env.local
   ```

6. Paste the two values after the `=` signs and save. Do this yourself, and don't send the secret to anyone or paste it into a chat.
7. Run `npm run strava` and leave that window open.
8. After a ride, press **Connect with Strava**, sign in and leave the upload permission ticked. You only do this once.

Nothing is uploaded until you press **Upload to Strava**. The game asks Strava only for the upload permission, not the one for reading your rides.

**To disconnect:** remove the app at https://www.strava.com/settings/apps and delete the file `.strava-token.json` in the game folder.

**From 2027:** Strava is moving its service to a new address. The new one works from 4 January 2027 ([changelog](https://developers.strava.com/docs/changelog/)) and replaces the old one on 1 June 2027 ([announcement](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428)). From 4 January you can add this line to `.env.local`; you need it at the latest when uploads fail with "Strava has moved its address":

```
STRAVA_API_BASE=https://api-v3.strava.com
```

## 3. Ride a TrainingPeaks workout

1. Open the workout in your TrainingPeaks calendar on a computer.
2. Press **Export** in the upper right corner and choose **.zwo**. **.erg** and **.mrc** also work. A workout that exists only in your library has to be put on the calendar first.
3. Drop the file onto **Workout** on the game's start screen.
4. Check your **FTP** there. Workout targets in .zwo and .mrc files are a share of it.

If only .fit is offered, the workout is based on heart rate, pace or feel instead of power. The game can't use that one. [TrainingPeaks' export guide](https://help.trainingpeaks.com/hc/en-us/articles/115000325647).

## 4. Add the finished ride to TrainingPeaks

TrainingPeaks [doesn't open its connection to personal projects](https://help.trainingpeaks.com/hc/en-us/articles/234441128-TrainingPeaks-API), so this step is by hand.

1. After the ride, press **Save FIT file**.
2. Open the planned workout in your TrainingPeaks calendar and upload the file to it, or drag the file onto the day. [TrainingPeaks' upload guide](https://help.trainingpeaks.com/hc/en-us/articles/204072994-How-do-I-manually-Upload-a-workout-file-into-TrainingPeaks).

## 5. Strava uploads in the online version

Without any of this, riders save the FIT file and add it to Strava, Garmin Connect or TrainingPeaks themselves. The links are on the screen after a ride.

With a Strava app of its own, the game shows **Connect with Strava** to everybody. A new app serves one person, which you can raise to 10 yourself; for more, Strava reviews the game first ([Strava's rules](https://developers.strava.com/docs/rate-limits/)). Whoever comes after that still has the file.

1. Open https://www.strava.com/settings/api. If you already have a Strava app, this page shows it, and you use that one: Strava allows [one app per account](https://communityhub.strava.com/developers-api-7/how-to-request-an-additional-client-id-for-developing-a-second-app-11335). If not, make one as in section 2.
2. Set **Authorization Callback Domain** to the address of the game without `https://`, for example `valakampiuziedas.lt`. This breaks anything else online that uses the same Strava app. `npm run strava` on your Mac keeps working.
3. Raise the number of athletes to 10 on the same page.
4. In Vercel, open the project, go to **Environment Variables** and add these for **Production**. Enter the secret yourself, and don't send it to anyone or paste it into a chat.
   - `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`, from the Strava page
   - `STRAVA_SITE_URL`, the address riders use, for example `https://valakampiuziedas.lt`. Uploads work only there.
5. Redeploy, because Vercel uses new values only in new deployments.
6. Connect your own account first, before others take the places.

What the game does with a rider's Strava connection is in [public/privacy.html](../public/privacy.html). Change the name and contact there if you run a copy of your own.

**If it doesn't work:** look in the project's **Logs** on Vercel for "Strava uploads are off". That line says what is missing.

**Later changes:** each needs a redeploy.

- New address for the game: change the callback domain and `STRAVA_SITE_URL`.
- New Client Secret: put it into Vercel. You then connect again.
- Between 4 January and 1 June 2027: add `STRAVA_API_BASE` with the value `https://api-v3.strava.com`.
- Optional: `STRAVA_ATHLETE_ID`, the number in the address of your Strava profile, makes the game refuse every other account, so leave it out if others should connect.
