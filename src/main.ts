/** Valakampių žiedas: ties the world, the trainer, the ride and the screens together. */
import * as THREE from 'three';
import { lapDone, rideDone, waiting } from './board/client';
import { Meter, ridden } from './board/ridden';
import { keepRide, rides } from './board/rides';
import { CameraMan } from './cameras';
import { Relief, fetchOverview } from './overview/relief';
import { FLIGHT, Overview, type Landing } from './overview/view';
import type { Friends } from './friends/friends';
import { invite, keepInvite, keepLast, keepName, keepTalk, keptName, lastRide } from './friends/invite';
import type { Place } from './friends/wire';
import { encodeFit } from './record/fit';
import { compress } from './record/compress';
import { Keeper, type Kept } from './record/keeper';
import { Album } from './record/picture';
import { screenshot } from './record/screenshot';
import { BrowserShelf } from './record/shelf';
import { pose, REACH, stretch, withNames, worth } from './record/together';
import { FRIEND, isFriend, MOST_FRIENDS } from './ride/company';
import { cueShape } from './ride/cue';
import { FIRST, holdable } from './ride/erg';
import { neighbour, nextFork, type Choice } from './ride/forks';
import { DEFAULT_RIDER, riderOf } from './ride/physics';
import { LOST, yardsOn, type Training } from './ride/packs';
import { isWho, TEAM_NAMES, type Cyclist, type Who } from './ride/road-users';
import { Dog, type Runner } from './ride/dog';
import { Lads } from './ride/lads';
import { pathsOf } from './ride/beside';
import { Scooter } from './ride/scooter';
import { Route, type RouteData } from './ride/route';
import { PREVIEW_FROM, RIDE_FROM } from './ride/bus15';
import { Rep, type RepChange } from './ride/rep';
import { Session } from './ride/session';
import { GHOST_LINE, LINE } from './ride/passing';
import { Nose } from './ride/nose';
import { PullIn } from './ride/pull-in';
import { Saddle, SPRINT } from './ride/saddle';
import { Stop } from './ride/stop';
import { BUSES, CARS, CYCLISTS, TRUCKS } from './ride/traffic';
import { Ways } from './ride/turning';
import { hear } from './sound/hear';
import { wild } from './sound/levels';
import { Sound } from './sound/sound';
import { stravaConnect, stravaDisconnect, stravaStatus, stravaUpload } from './strava/client';
import { BleTrainer, connectHeartRate } from './trainer/ble';
import { FarTrainer } from './trainer/far';
import { SimulatedTrainer } from './trainer/simulated';
import type { Trainer } from './trainer/types';
import type { MapPlace, RideState, Settings, Sign, Summary, UiActions } from './ui/types';
import { nameClear } from './ui/friends';
import { Ui } from './ui/ui';
import { parseWorkout, type Workout } from './workouts/parse';
import { isMap, MAP, type MapId, mapFile, mapGone, outside } from './maps';
import { across, type Across, Crossing, runAlong, type Here, landed, STRAIGHTENS } from './over/crossing';
import { INSIDE } from './over/inside';
import { able, Link, type Handover, type Place as Spot, type Word } from './over/link';
import { buildBuildings, seeded } from './world/buildings';
import { buildBuses, type BusesPart } from './world/buses';
import { buildTrucks, type TrucksPart } from './world/trucks';
import type { WorldMeta } from './world/types';
import { buildCars, type CarsPart } from './world/cars';
import { buildCyclists, type CyclistsPart } from './world/cyclists';
import { NoPicture, firstQuality, handheld, look, usePhone } from './world/device';
import { footing } from './world/footing';
import { Pace } from './world/pace';
import { buildProps } from './world/props';
import { DogFigure } from './world/dog';
import { Party } from './world/party';
import type { ScooterMan } from './world/scooterman';
import { LapLine } from './world/lap-line';
import { Stream } from './world/stream';
import { parked as parkedCars } from './world/streets';
import { small, usePictures } from './world/textures';
import { closedNow, keepNote } from './world/crash';
import { around } from './loading/inside';
import { again } from './loading/loader';
import { TOUCH, gesture } from './ui/gestures';
import { clearUp, makeAll } from './world/thrift';
import { buildYards } from './world/yards';
import { costume, Rider } from './world/rider';
import { Land } from './world/understorey';
import { Verges } from './world/verge';
import { World } from './world/world';

const STORE = 'valakampiai-settings', REP = 'valakampiai-rep';
const HILLS = 'valakampiai-hills', ERG = 'valakampiai-erg';
/** Milliseconds between two times the site hears how far a ride has got. */
const TELL = 300_000;
const DEFAULTS: Settings = { riderKg: DEFAULT_RIDER.riderKg, bikeKg: DEFAULT_RIDER.bikeKg, ftp: 220, difficulty: 0.5, ghostLap: 0, quality: 'high', sound: 0.5, rideAs: 'own' };

function loadSettings(): Settings {
  let kept: Partial<Settings> = {};
  try { kept = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Settings>; } catch { /* start afresh */ }
  // The whole hill used to be the usual setting, and riders found it too much. Now it is half; whoever chooses the whole hill after this keeps it.
  try { if (localStorage.getItem(HILLS) !== 'half') { if (kept.difficulty === 1) localStorage.setItem(STORE, JSON.stringify(Object.assign(kept, { difficulty: 0.5 }))); localStorage.setItem(HILLS, 'half'); } } catch { /* nothing is kept */ }
  if (!isWho(kept.rideAs)) delete kept.rideAs;
  // Until somebody chooses a quality, the graphics chip does.
  return { ...DEFAULTS, ...(kept.quality ? {} : { quality: firstQuality(look()) }), ...kept };
}

const json = async <T>(url: string): Promise<T> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status}).`);
  return (await r.json()) as T;
};

async function main() {
  /** The page with the other map, once somebody wants to go over to its road. */
  const link = new Link((w) => hearOther(w));
  if (INSIDE) {
    // Without a process of its own this page would bring the ride in the other one to a halt. That one puts it away then.
    link.say({ is: 'here', apart: crossOriginIsolated });
    if (!crossOriginIsolated) return;
    outside.open = (url) => link.say({ is: 'open', url });
  }
  let settings = loadSettings();
  // Phones and tablets have a game of their own, whatever quality somebody has chosen before.
  const pocket = TOUCH || handheld() || around() !== null;
  if (pocket) {
    settings.quality = 'low';
    usePhone();
    if (closedNow(localStorage, Date.now())) await again('Your phone closed the game. It probably ran out of memory. Close other tabs and apps, then try again.');
    keepNote(localStorage);
  }
  usePictures(settings.quality); // before anything is loaded
  const [routeData, meta] = await Promise.all([json<RouteData>(mapFile('route.json')), json<WorldMeta>(mapFile('world.json'))]);
  const route = new Route(routeData);
  // The game rides without its map, so a missing picture is only noted.
  const above = pocket ? Promise.resolve(null) : fetchOverview().catch((e: unknown) => { console.error(e); return null; });

  /** 'away': the ride is on the other map, or has not come over yet, and this page waits out of sight. */
  let mode: 'menu' | 'flight' | 'explore' | 'ride' | 'summary' | 'away' = 'menu';
  let session: Session | null = null;
  let trainer: Trainer | null = null;
  let workout: Workout | null = null;
  let world: World | null = null, cameras: CameraMan | null = null, overview: Overview | null = null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Whom the rider looks like, and whether that is what they have chosen by now. */
  let wears: Who | null = null, dressed: Promise<void> = Promise.resolve();
  let rider: Rider | null = null, ghost: Rider | null = null, stream: Stream | null = null, dog: { is: Dog; figure: DogFigure } | null = null, party: { are: Lads; figures: Party } | null = null, scooter: ScooterMan | null = null, lapLine: LapLine | null = null;
  /** The man on the scooter came past in this ride already, before it went over to this map. */
  let passed = false;
  let cars: CarsPart | null = null, buses: BusesPart | null = null, trucks: TrucksPart | null = null, others: CyclistsPart | null = null, ways: Ways | null = null;
  /** The rider's own greeting: seconds the arm still stays up, how far up it is, whom they look at (slot), and how far the head has turned. */
  const palm = { left: 0, up: 0, to: null as number | null, gaze: 0 };
  const rep = new Rep(Math.max(0, Math.round(Number(localStorage.getItem(REP)) || 0)));
  /** The watts the trainer held last time, and will hold when asked again. */
  let held = holdable(Number(localStorage.getItem(ERG)) || FIRST);
  /** Those the rider typed in before the start, to hold from the first metre. */
  let steady: number | null = null;
  /** The points have changed: remember and show them. */
  const scored = (c: RepChange | null) => {
    if (!c || (!c.by && c.why === 'greeted')) return;
    localStorage.setItem(REP, String(rep.points));
    ui.showRep(c.by, c.why === 'ignored' ? `${c.people} cyclists in a row without a greeting. ${TOUCH ? 'Tap' : 'Press W'} to wave.` : undefined);
  };
  /** What happens when the rider stands: a foot down, and a walk to the trees. `parked` is where the bike stood then, metres right of the centre line. */
  const halt = new Stop();
  /** Out of the saddle, by the rider's own watts. */
  const saddle = new Saddle();
  const nose = new Nose();
  const album = new Album(compress);
  let verges: Verges | null = null, parked = 0;
  let land: Land | null = null;
  const sound = new Sound(settings.sound);
  // Browsers let a page make a sound only after somebody has clicked it.
  for (const kind of ['pointerup', 'keyup'] as const) addEventListener(kind, () => { sound.wake(); friends?.voice.wake(); });
  let glide = MAP.glide;
  /** Looking around the loop before a ride: how fast, which way, and whether the view just jumped. */
  const tour = { speed: 0, yaw: 0, pitch: 0, jumped: false };
  let lean = 0;
  /** The ride with friends. Nothing of it is loaded before somebody wants one. */
  let friends: Friends | null = null;
  /** Everybody in it sees the same cars, the same cyclists, the same dog and the same two lads. */
  const shareRoad = () => {
    if (friends && ways) friends.share(ways, () => mode === 'ride' && !!session?.paused, (slot) => others?.plays(slot) ?? -1);
    // What the lads say changes from minute to minute, but is the same for everybody.
    if (party) party.are.dice = friends && ((id) => seeded(parseInt(id.slice(0, 7), 16) + Math.floor(Date.now() / 60_000)));
    // And the man on the scooter comes at the same place, whichever computer looks.
    if (scooter) scooter.man.dice = friends && ((id) => seeded(parseInt(id.slice(0, 7), 16))());
  };
  /** Voices are as loud as the sound of the ride, and off together with it. */
  const hearFriends = () => friends?.voice.loud(sound.muted ? 0 : settings.sound);
  let wake: WakeLockSentinel | null = null;

  /** Adds up what is ridden, for the rider and for everybody. */
  const meter = new Meter();
  /** Writes the ride down in this browser, in case the page is closed. */
  const keeper = new Keeper(new BrowserShelf(), navigator.locks, MAP.id);
  /** A ride from before that was not finished, and the fastest lap it came with: the list has heard of that one. */
  let unfinished: Kept | null = null, heard: number | null = null;
  /** The ride among the rider's own rides, as far as it has got. False if it is too short, or the browser keeps nothing. */
  const enter = (s: Session, done: boolean) => {
    const { metres, seconds, avgPower } = s.summary(), first = s.samples[0];
    return !!first && keepRide({ at: first.time * 1000, map: MAP.id, metres, seconds, watts: avgPower, keyed: Math.min(metres, meter.keyed), done });
  };
  /** Which road to take at the next fork. The ride is just leaving for the other map. The fastest laps on the other maps of this ride. */
  const crossing = new Crossing();
  let leaving = false, bests: Partial<Record<MapId, Session['best']>> = {};
  /** The other page is in sight and heard by now. */
  let hushed = false;
  /** What the ride has counted is written down first: so nothing counts twice when it goes on from there. */
  const keep = () => {
    if (mode !== 'ride' || !session || leaving) return;
    meter.keep();
    enter(session, false);
    keeper.write(session, { counted: meter.counted, keys: trainer instanceof SimulatedTrainer ? trainer.watts : null, won: rep.won, greeted: rep.greeted }, performance.now() / 1000);
  };
  /** Offers the last unfinished ride on the start page, if there is one. One from another map can only be continued there. */
  const offer = async () => {
    const here = await keeper.look(), away = here ? null : await keeper.elsewhere(), there = away?.map ?? 'valakampiai', found = here ?? (isMap(there) ? away : null);
    if (mode !== 'menu') return;
    unfinished = here;
    ui.showUnfinished(found && { ...(here || !isMap(there) ? {} : { map: there }), started: found.samples[0]!.time * 1000, metres: found.ride.distance, seconds: found.ride.riding, keys: found.keys !== null });
  };

  const attach = async (t: Trainer) => {
    if (trainer && trainer !== t) await trainer.disconnect();
    trainer = t;
    // Trainer messages also arrive while the tab is in the background, where timers nearly stop. Let them carry the ride.
    t.onReading = (r) => {
      if ((mode === 'away' || leaving) && !(t instanceof SimulatedTrainer)) link.say({ is: 'reading', reading: r });
      if (mode === 'away') return;
      tick(); session?.reading(r, !(t instanceof SimulatedTrainer));
    };
    t.onState = (s, note) => {
      ui.setTrainer(s, t.name, note ?? (s === 'connected' ? t.protocol : undefined));
      if (mode === 'away' && !(t instanceof SimulatedTrainer)) link.say({ is: 'trainer', state: s, ...(note !== undefined && { note }) });
    };
    try { await t.connect(); } catch (e) { if (trainer === t) trainer = null; throw e; }
  };

  const keepAwake = async () => {
    try { wake = await navigator.wakeLock?.request('screen') ?? null; } catch { /* the ride works without it */ }
  };

  const fit = () => {
    if (!session) throw new Error('There is no ride to save yet.');
    return encodeFit(session.samples, session.lapMarks(), -new Date().getTimezoneOffset() * 60);
  };

  /** Hands the rider a file, named after the day and the minute. */
  const save = (file: Blob, kind: 'fit' | 'jpg') => {
    const d = new Date(), two = (n: number) => String(n).padStart(2, '0'), a = document.createElement('a');
    const name = `${MAP.file}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.${kind}`;
    // On a phone a picture belongs with the other photos, and the phone's own menu can put it there.
    const files = [new File([file], name, { type: file.type })];
    if (kind === 'jpg' && TOUCH && navigator.canShare?.({ files })) { navigator.share({ files }).catch(() => { /* they changed their mind */ }); return; }
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };

  /** The pictures from the ride, made one after the other, as each takes a moment. The last one is without the display. */
  const develop = (): NonNullable<Summary['pictures']> => {
    const { shots, plain } = album.shots;
    let last: Promise<unknown> = Promise.resolve();
    return [
      ...shots.map((s) => { const made = last.then(() => screenshot(s)); last = made; return { label: s.label, picture: made }; }),
      ...(plain ? [{ label: 'Without numbers', picture: last.then(() => plain.drawn) }] : []),
    ];
  };

  /** Down on the road with this ride, new or from before. */
  const setOff = (s: Session) => {
    overview?.close();
    tick(); // waiting time on the start screen is not riding time
    session = s;
    unbend();
    ui.showUnfinished(unfinished = null);
    // The others ride at the pace this rider holds at those watts, partly sheltered.
    for (const road of ways?.roads ?? []) road.legs(settings.ftp, s.rider);
    together = false;
    rideClock = owed = 0;
    halt.reset();
    crossing.reset();
    stood = false;
    legsRest(false);
    saddle.reset();
    nose.reset();
    passed = false;
    scooter?.man.reset();
    album.reset(s.here.length);
    standing.ghost = 1;
    mode = 'ride';
    emptyRoad(RIDE_FROM + s.elapsed, s.back);
    cameras?.jump();
    overview?.release();
    ui.showRide();
    void keepAwake();
    foresee();
  };
  /** The screen after a ride. All its samples stay written down until the rider has saved the file, uploaded it or left it. `keys`: ridden with the keyboard. */
  const end = (s: Session, keys: boolean) => {
    s.paused = true;
    steer();
    keep();
    const saved = enter(s, true);
    mode = 'summary';
    void rideDone();
    glide = onMap(s.at);
    cameras?.jump();
    ui.showUnfinished(unfinished = null);
    const sum = s.summary();
    // A lap from before the page was closed is on the list already, unless it still waits for that.
    if (sum.best?.seconds === heard && !waiting()) sum.best = null;
    const pictures = develop();
    if (!small()) void Promise.allSettled(pictures.map((p) => p.picture)).then(() => { if (mode === 'summary') return overview?.prepare(); });
    ui.showSummary({ ...sum, saved, pictures, rep: { won: rep.won, points: rep.points, greeted: rep.greeted }, ridden: meter.counted ? ridden() : keys ? 'keyboard' : null });
    void wake?.release();
    void stravaStatus().then((status) => ui.setStrava(status));
  };
  /** An unfinished ride is being fetched. */
  let taking = false;

  const actions: UiActions = {
    async connectTrainer() { await attach(await BleTrainer.choose()); },
    async connectHeartRate() { ui.setHeartRateName(await connectHeartRate((bpm) => { if (mode === 'away') link.say({ is: 'heart', bpm }); else session?.heart(bpm); })); },
    async useKeyboard() { await attach(new SimulatedTrainer()); },
    async start(from, beside = false) {
      await dressed;
      if (mode === 'flight' || taking) return;
      // Friends ride on while the camera flies down, so it goes to where they will be by then.
      const among = (later: number) => (beside ? friends?.beside(later)?.s : undefined) ?? from;
      if (mode === 'menu') { from = among(overview && !reduced ? FLIGHT : 0); await fly(from, false, () => { standAt(from); lapLine?.put(route.lineNear(from, MAP.line)); }); }
      from = among(0);
      const g = settings.ghostLap === null ? null : route.data.ghost[settings.ghostLap] ?? null, s = new Session(route, riderOf(settings.riderKg, settings.bikeKg), g, workout, Date.now() / 1000, from, MAP.line);
      if (steady !== null) {
        if (trainer instanceof SimulatedTrainer) trainer.watts = steady;
        else { s.erg.hold(steady, 0); localStorage.setItem(ERG, String(held = steady)); }
      }
      heard = null;
      bests = {};
      keeper.begin();
      meter.start();
      rep.start();
      setOff(s);
    },
    async takeUp(finished) {
      await dressed;
      if (mode !== 'menu' || taking || !unfinished) return;
      taking = true;
      try {
        const kept = await keeper.take(unfinished.id);
        if (!kept || !ways) { ui.toast('This ride goes on in another tab, or was saved there.'); void offer(); return; }
        const { ride } = kept, at = ride.base + ride.distance;
        if (!finished) {
          emptyRoad(RIDE_FROM + ride.elapsed, ride.back);
          await fly(onMap(at), false, () => standAt(at, false)); // the ghost is somewhere else by now
        }
        const s = Session.again(ways.routes, ride, kept.samples, Date.now() / 1000);
        if (trainer instanceof SimulatedTrainer) { trainer.watts = ride.erg ?? kept.keys ?? trainer.watts; s.erg.off(); }
        else if (ride.erg !== null) held = ride.erg;
        heard = ride.best?.seconds ?? null;
        bests = {};
        // One from before the rides were listed one by one doesn't say how much of it was ridden with the keyboard.
        meter.start(s.distance, s.elapsed, kept.counted, rides().find((r) => r.at === kept.samples[0]!.time * 1000)?.keyed ?? (kept.counted ? 0 : s.distance));
        rep.start();
        Object.assign(rep, { won: kept.won, greeted: kept.greeted });
        if (!finished) { setOff(s); return; }
        overview?.close();
        overview?.release();
        album.reset();
        emptyRoad(undefined, s.back);
        end(session = s, kept.keys !== null);
      } finally { taking = false; }
    },
    async joinFriends(ride, name) {
      const { Friends, cleanName, open } = await import('./friends/friends'), called = cleanName(name);
      if (!called) throw new Error('A name has 2 to 20 letters or digits.');
      const code = ride ?? await open(), f = new Friends(code, crypto.randomUUID(), called, route.length, here);
      f.open = !!route.open;
      friends?.leave();
      friends = f;
      f.onChange = () => { if (friends === f) ui.showFriends(withFriends(f)); };
      f.onNews = (what, who) => ui.toast(what === 'came' ? `${who} is here` : `${who} has left`);
      f.voice.onProblem = (text) => ui.toast(text, 'error');
      f.voice.onTalk = (somebody) => { sound.under = somebody; };
      shareRoad();
      hearFriends();
      try { await f.join(); } catch (e) {
        f.leave();
        // Without the internet for a moment the invitation still stands, but not if there is no such ride.
        if ((e as { status?: number }).status === 404) { keepInvite(null); if (code === lastRide()) keepLast(null); }
        if (friends === f) { friends = null; shareRoad(); ui.showFriends(null); }
        throw e;
      }
      if (friends !== f) return;
      keepName(called);
      keepInvite({ ride: code, in: true });
      keepLast(code);
      f.onChange();
    },
    leaveFriends() { friends?.leave(); friends = null; shareRoad(); keepInvite(null); ui.showFriends(null); ui.showSigns([]); },
    // An open microphone can stop all other sound on a phone for a moment.
    chooseTalk(how) { if (friends) void friends.voice.choose(how).then(() => sound.wake()); else keepTalk(how); },
    talk(down) {
      if (!friends) return;
      if (!down) friends.voice.release();
      else if (!friends.voice.press()) ui.toast('Your microphone is off. Pause the ride to change your voice chat.');
    },
    setPaused(p) { tick(); if (session) { session.paused = p; steer(); } },
    finish() { tick(); if (session) end(session, trainer instanceof SimulatedTrainer); },
    async loadWorkout(file) { return (workout = parseWorkout(file.name, await file.text(), settings.ftp)); },
    clearWorkout() { workout = null; },
    holdWatts(watts) { steady = watts === null ? null : holdable(watts); },
    settingsChanged(s) {
      settings = { ...s };
      localStorage.setItem(STORE, JSON.stringify(settings));
      world?.setQuality(settings.quality);
      sound.setVolume(settings.sound);
      hearFriends();
      if (stream) dressed = dressed.then(dress);
    },
    async explore(on, at) {
      if (mode === 'flight') return;
      if (on) {
        await fly(at, false, () => { for (const r of [rider, ghost]) if (r) r.object.visible = false; cameras!.jump(); cameras!.explore(at, 0, 0, 0, 1); });
        overview?.close();
        glide = at;
        emptyRoad(PREVIEW_FROM);
      } else await toMap();
      mode = on ? 'explore' : 'menu';
      Object.assign(tour, { speed: 0, yaw: 0, pitch: 0, jumped: true });
      cameras?.jump();
    },
    exploreTo(s) { glide = route.within(s); tour.jumped = true; cameras?.jump(); },
    explorePace(speed) { tour.speed = speed; },
    takeRoad(side) {
      if (mode === 'ride' && session && !session.paused && !leaving) crossing.take(side, performance.now() / 1000);
    },
    nextCamera() { cameras?.next(); },
    greet() { greet(null); },
    // It takes a hand, so not while they wave.
    blow() { if (mode === 'ride' && session && !session.paused && !halt.away && palm.up < 0.05) nose.blow(); },
    joinGroup() {
      if (mode !== 'ride' || !ways || !session || session.paused || ways.turn.phase !== 'off' || ways.pull.busy) return;
      ways.traffic.accept();
    },
    pullIn() {
      if (mode !== 'ride' || !ways || !session || session.paused || halt.away) return;
      const { pull, traffic, turn } = ways, meet = traffic.meeting;
      if (pull.holds || pull.phase === 'in' || pull.phase === 'out') return;
      if (pull.phase === 'asked') { pull.ask(); ui.toast('You stay on the road'); return; }
      if (traffic.training) { ui.toast('You are riding with a group. Leave it first, then pull in.'); return; }
      const away = Math.round(ways.route.ahead(session.at, traffic.yard[0]));
      if (turn.phase !== 'off') return;
      if (!meet) ui.toast(away < 0 ? 'The teams wait at a bus stop that you have passed' : traffic.opposite ? 'The teams wait on the other side of the road' : `The teams wait at ${ways.back ? MAP.stopBack ?? MAP.stop : MAP.stop}, ${away < 1000 ? `${Math.round(away / 10) * 10} m` : `${(away / 1000).toFixed(1)} km`} from here`);
      else if (!PullIn.reaches(meet.off, session.speed)) ui.toast(`Too late to stop here.${TOUCH ? '' : ' Press 1, 2 or 3 and a team rolls out with you.'}`);
      else { if (halt.asked) halt.ask(); pull.ask(); }
    },
    pickTeam(team) {
      if (mode !== 'ride' || !ways || !session || session.paused || !ways.traffic.meeting) return;
      ways.traffic.choose(team);
      if (ways.pull.holds) { if (team === null) ways.pull.wait(); else ways.pull.go(); }
    },
    rideOn() {
      if (mode !== 'ride' || !ways || !session || session.paused || !ways.pull.holds) return;
      ways.traffic.choose(null);
      ways.pull.wait(); ways.pull.go(true);
    },
    leaveGroup() {
      if (mode !== 'ride' || !ways || !session || session.paused || !ways.traffic.training) return;
      ways.traffic.goodbye();
      ui.toast('You ride on alone');
    },
    sprint(on) {
      if (!(trainer instanceof SimulatedTrainer)) { if (on && mode === 'ride') ui.toast(`Push more than ${Math.round((settings.ftp * SPRINT) / 10) * 10} W and you get out of the saddle`); return; }
      if (on) halt.heed();
      trainer.sprint(on && mode === 'ride' && session && !session.paused ? Math.round(settings.ftp * 2.6) : 0);
    },
    toggleErg() {
      if (mode !== 'ride' || !session || session.paused) return;
      const { erg } = session, change = TOUCH ? 'Swipe up or down' : '↑ and ↓';
      if (trainer instanceof SimulatedTrainer) { ui.toast(`ERG mode needs a trainer. ${change} to change your watts.`); return; }
      if (session.workoutWatts !== null) { ui.toast('Your workout sets the watts just now'); return; }
      const team = ways?.traffic.training;
      if (erg.watts !== null) erg.off(); else if (team) erg.follow(team.need, session.power); else erg.hold(held, session.power);
      steer();
      ui.toast(erg.watts === null ? 'ERG off: you feel the hills again' : erg.follows ? `ERG on: the trainer follows the team’s watts. ${change} for a harder or easier training.` : `ERG on: the trainer holds ${erg.watts} W. ${change} to change it.`);
    },
    nudge(watts) {
      if (mode !== 'ride') return;
      if (trainer instanceof SimulatedTrainer) { trainer.nudge(watts); if (watts > 0) halt.heed(); return; }
      if (!session || session.paused || session.erg.watts === null || session.workoutWatts !== null) return;
      // With a team the whole training changes, by 5% a step, and everybody stays together.
      if (session.erg.follows) { ways?.traffic.harder(watts / 200); return; }
      session.erg.change(watts);
      localStorage.setItem(ERG, String(held = session.erg.watts));
      steer();
    },
    takeBreak() {
      if (mode !== 'ride' || !ways || !session || session.paused || ways.turn.phase !== 'off' || ways.pull.busy) return;
      halt.ask();
      // Asked again, they ride on.
      if (halt.asked) ui.toast('Stopping for a pee'); else halt.heed();
      legsRest(halt.asked);
    },
    mute() { ui.toast(settings.sound <= 0 ? 'The sound is turned down to nothing in the settings' : sound.toggle() ? 'Sound off' : 'Sound on'); hearFriends(); },
    turnRound() {
      if (mode !== 'ride' || !ways || !session || session.paused || ways.turn.busy) return;
      if (halt.away) { ui.toast('Back on the bike first, then turn round'); return; }
      if (ways.pull.busy && ways.pull.phase !== 'asked') { ui.toast('Leave the bus stop first, then turn round'); return; }
      // Rather this than the stop they had asked for.
      if (halt.asked) { halt.ask(); halt.heed(); legsRest(false); }
      ways.ask();
    },
    saveFit() { save(new Blob([fit()], { type: 'application/octet-stream' }), 'fit'); void keeper.drop(); },
    savePicture(picture) { save(picture, 'jpg'); },
    // Asked again afterwards: a failed upload can mean that Strava ended the connection.
    uploadToStrava: (name) => stravaUpload(fit(), name).then((url) => { void keeper.drop(); return url; }).finally(() => void stravaStatus().then((s) => ui.setStrava(s))),
    disconnectStrava: () => stravaDisconnect().finally(async () => ui.setStrava(await stravaStatus())),
    connectStrava: () => stravaConnect().then(async () => ui.setStrava(await stravaStatus())),
    async newRide() { const dropped = keeper.drop(); if (world?.gone) { await dropped; location.reload(); return; } session = null; album.reset(); void wake?.release(); await lookDown(); await toMap(); mode = 'menu'; ui.showStart(); void offer(); },
  };
  const places: MapPlace[] = (await above)?.meta.places ?? [];
  const ui = new Ui(document.getElementById('ui')!, route, meta.streets, actions, settings, places);
  ui.showStart();
  ui.setLoading(0, false, 'Reading the map…');
  void offer();
  void stravaStatus().then((s) => ui.setStrava(s));

  /** Where the rider is just now, for the friends. */
  function here(): Place {
    const s = session, on = mode === 'ride' && s && ways, back = !!on && ways!.back, turn = on ? ways!.turn.angle : 0;
    if (!on || !s) return { riding: false, s: 0, x: 0, v: 0, dir: 1, turn: 0, power: 0, cadence: 0, rests: true, waves: false, blows: false, who: settings.rideAs };
    const v = s.paused ? 0 : s.speed;
    return { riding: true, s: onMap(s.at), x: back ? -line : line, v: v * Math.cos(turn), dir: back ? -1 : 1, turn, power: s.paused ? 0 : s.power, cadence: s.paused ? 0 : s.legs, rests: s.paused || halt.foot > 0.5 || !!halt.away, waves: palm.left > 0 && !s.paused, blows: nose.busy, who: settings.rideAs };
  }
  const withFriends = (f: Friends) => ({ ride: f.ride, trouble: f.trouble, voice: f.talk, beside: f.beside(0)?.name ?? null, friends: f.rows(mode === 'ride' && session ? { s: onMap(session.at), back: !!ways?.back } : null) });
  addEventListener('pagehide', () => { friends?.leave(true); tick(); keep(); void rideDone(); keeper.rest(); });
  addEventListener('pageshow', (e) => { if (e.persisted) { rejoin(); void keeper.wake(); } });
  addEventListener('popstate', () => { if (mapGone(location.search)) location.reload(); });
  addEventListener('online', () => friends?.wake());
  /** The page was loaded anew: back into the same ride. */
  const rejoin = () => {
    const i = invite();
    if (i?.in && keptName()) actions.joinFriends(i.ride, keptName()).catch((e: Error) => ui.toast(e.message, 'error'));
  };
  if (!INSIDE) rejoin();

  // ---- over to the road of another map
  /** The map whose road parts from this one's is loaded long before anybody needs it. Only then is there something to choose on the way. */
  const foresee = () => {
    const other = neighbour(MAP.id);
    if (other && !INSIDE && !friends && link.state === 'none' && able(pocket)) link.open(other);
  };
  /** A place on the road here, so many metres before the fork, as the other map finds it. */
  const spotOf = ({ other, metres, shared }: Choice, before: number): Spot => {
    const way = ways!.route, s = session!.at + metres - before, dir = other.back ? -1 : 1, { dx, dn } = way.at(s);
    return { about: other.at + dir * (shared ? -before : other.bends), at: way.latLon(s), back: other.back, ...(!shared && { from: [dx, dn] as [number, number] }) };
  };
  /** The road runs differently at a junction just now, as they ride straight over it, until they are past this place. */
  let bent: { way: Route; until: number } | null = null;
  /** The line over the junction that this page has laid last for a ride on the other one. */
  let laid: { way: Route; line: Across } | null = null;
  const unbend = () => { bent?.way.mend(); bent = null; };
  /** Where a ride from the other map comes to this one: the place on its road, how far to the right of it, and what bends the road there. */
  const comesTo = (p: Spot) => {
    unbend();
    if (!p.from) return { ...landed(route, p), bend: () => {}, path: null };
    const way = ways!.routes[p.back ? 1 : 0];
    // The ride has followed the line that was laid for it, if it was there in time.
    let metres = laid?.way === way ? laid.line.find(p.at) : null;
    if (metres === null) { laid = { way, line: across(way, { at: p.at, from: p.from }, p.back ? way.length - p.about : p.about, world!.ctx.heightAt) }; metres = 0; }
    const { s, to, bend, path } = laid!.line, at = way.wrap(s + metres);
    return { s: p.back ? way.length - at : at, right: 0, bend: () => { bend(); bent = { way, until: to + 20 }; }, path };
  };
  /**
   * Can the ride go over right here without anybody seeing it? Everybody on the road goes along, but not a group, the dog, the two guys, the man on the scooter or the light at the start line,
   * and no lap may get lost by it.
   */
  const unseen = () => {
    const s = session!, c = crossing.choice!, at = onMap(s.at), { length } = route, by = (place: number | undefined, clear: number) => place !== undefined && Math.abs(((((at - place) % length) + length * 1.5) % length) - length / 2) < clear;
    return !document.hidden && !s.paused && !s.returns && (s.leads || s.untimed || s.lapMetres < c.shared - c.metres) && !halt.asked && !nose.busy && !by(onMap(s.lapBegan), 120) && !by(MAP.line, 120) && !by(MAP.dog, 200) && !(MAP.party !== undefined && by(MAP.party + 70, 260))
      && !scooter?.man.here && ways!.traffic.allCome;
  };
  /** The other page gets ready for the ride, or is. */
  let awaits = false;
  /** Looks for forks ahead, and goes over to the other map where the rider wants to. With friends everybody stays on their loop. */
  const lookAhead = () => {
    if (mode !== 'ride' || !session || !ways || leaving || session.paused) return;
    const open = !friends && !ways.turn.busy && !halt.away, here: Here = { at: session.distance, time: performance.now() / 1000, speed: session.speed, clear: unseen, beside: () => { const { traffic } = ways!; return traffic.shown.cars.some((c) => c.s > traffic.at - 10 && c.s < traffic.at + 40); } };
    if (crossing.step(open ? nextFork(MAP.id, onMap(session.at), ways.back, route.length) : null, link.state === 'ready', here)) { leave(crossing.choice!); return; }
    const ahead = crossing.prepare(here);
    if (crossing.wants !== awaits) { link.soon(awaits = crossing.wants); if (!awaits) link.say({ is: 'rest' }); }
    if (ahead !== null) link.say({ is: 'near', place: spotOf(crossing.choice!, crossing.choice!.metres - ahead), step: world!.step });
    const c = crossing.choice, way = ways.route, over = crossing.wants && !!c && !c.shared && c.metres < STRAIGHTENS;
    if (bent && (bent.way !== way || (bent.until === Infinity ? !over : session.at > bent.until))) unbend();
    if (over && !bent && crossing.path) { runAlong(way, session.at + c.metres - c.stay.bends, crossing.path); bent = { way, until: Infinity }; }
  };
  const leave = (c: Choice) => {
    const s = session!, road = ways!, { traffic } = road, all = c.shared > 0 && !s.leads && !s.untimed && !s.returns && s.lapMetres < c.shared - c.metres, through = !!c.stay.ends && s.untimed && onMap(s.at) > MAP.finish!;
    keep();
    leaving = true;
    const kept = keeper.give(), mine = ++left;
    // Should the other page not show the ride after all, it simply goes on here.
    setTimeout(() => {
      if (!leaving || mine !== left) return;
      leaving = false;
      link.say({ is: 'stay' });
      crossing.reset(true);
      if (kept) void keeper.adopt(kept);
    }, 4000);
    link.say({ is: 'ride', over: {
      ...spotOf(c, c.metres), ride: s.handed(), lap: through ? 'line' : all ? 'on' : 'new', road: traffic.handed(c.metres + 25),
      kept, counted: meter.counted, keyed: meter.keyed, won: rep.won, greeted: rep.greeted, passed: scooter?.man.done ?? passed, bests: { ...bests, [MAP.id]: s.best },
      trainer: trainer instanceof SimulatedTrainer ? trainer.watts : { name: trainer?.name ?? '', protocol: trainer?.protocol ?? '', state: trainer?.state ?? 'idle' },
      moment: {
        sent: performance.timeOrigin + performance.now(), air: world!.air, legs: rider?.moves ?? null, lean, drift: traffic.rider.drift,
        palm: { ...palm }, saddle: { ...saddle }, nose: { ...nose }, camera: cameras!.settled,
      },
      muted: sound.muted, pictures: album.handed(), shown: ui.handed(), step: world!.step,
    } });
  };
  /** The other map shows the ride by now, so this page rests. */
  const sleep = () => {
    if (!leaving) return;
    leaving = hushed = false;
    unbend();
    mode = 'away';
    session = null;
    world?.renderer.setAnimationLoop(null);
    sound.quiet();
    void wake?.release();
  };
  /** Draws the place where the ride will come over, so that nothing has to be loaded onto the graphics card at that moment. */
  const getReady = (p: Spot, step: number) => {
    // A page in the background is slow to go on after each step, and nobody sees what is missing there.
    const mine = ++wanted, going = () => mine === wanted && mode === 'away', seen = () => going() && !document.hidden;
    readying = readying.then(async () => {
      if (!going() || !world || !cameras || !ways) return;
      laid = null;
      const { s, bend, path } = comesTo(p);
      overview?.close();
      emptyRoad(undefined, p.back);
      bend();
      // At this speed the spokes show as well as their blur, so that both have been drawn once.
      standAt(p.back ? route.length - s : s, false, 3.3);
      world.expose(s, 99);
      aimAt();
      world.go(step);
      if (seen()) await world.raise(focus, seen);
      if (seen()) await world.ease(false, seen);
      if (!going()) return;
      world.render(focus, 0);
      world.finish();
      link.say({ is: 'set', path });
      // After a few seconds without a picture the graphics card puts all this away, and fetching it again would hold up both pages. So until the ride comes there is one every second.
      let left = 600;
      const stay = () => { if (!going() || !left--) return; if (!document.hidden) { world!.render(focus, 0); world!.finish(); } setTimeout(stay, 1000); };
      setTimeout(stay, 1000);
    }).catch((e) => console.warn('The place ahead is not ready', e));
  };
  /** Milliseconds until the picture of one page has given way to that of the other, as in style.css and a little more. */
  const FADE = 450;
  /** The place that was asked for last, and the work on it. How often a ride has left for the other map. */
  let wanted = 0, readying = Promise.resolve(), left = 0;
  /** From when on the time between two pictures says something about this computer. */
  let settled = Infinity;
  const arrive = async (h: Handover) => {
    const mine = ++wanted;
    await readying;
    if (mine !== wanted || mode !== 'away' || !world || !cameras || !ways) return;
    settings = loadSettings();
    if (settings.rideAs !== wears) await (dressed = dressed.then(dress));
    if (mine !== wanted) return;
    const { s: here, right, bend } = comesTo(h), { length } = route, at = h.back ? length - here : here, own = trainer && !(trainer instanceof SimulatedTrainer) && !(trainer instanceof FarTrainer);
    if (typeof h.trainer === 'number') { if (!(trainer instanceof SimulatedTrainer)) await attach(new SimulatedTrainer()); (trainer as unknown as SimulatedTrainer).goOn(h.trainer, h.ride.now.power); }
    else if (!own) await attach(new FarTrainer(h.trainer.name, h.trainer.protocol, h.trainer.state, (w) => link.say(w)));
    bests = h.bests;
    const s = Session.over(ways.routes, h.ride, { back: h.back, at, line: h.back ? length - MAP.line : MAP.line, lap: h.lap }, Date.now() / 1000);
    s.best = bests[MAP.id] ?? null;
    heard = s.best?.seconds ?? null;
    meter.start(s.distance, s.elapsed, h.counted, h.keyed);
    rep.start();
    Object.assign(rep, { points: Math.max(0, Math.round(Number(localStorage.getItem(REP)) || 0)), won: h.won, greeted: h.greeted });
    if (h.kept) void keeper.adopt(h.kept);
    setOff(s);
    passed = h.passed;
    if (scooter) scooter.man.done = passed;
    bend();
    ui.goOn(h.shown);
    ways.traffic.receive({ ...h.road, x: h.road.x + (h.back ? -right : right) }, at);
    album.receive(h.pictures);
    crossing.reset(!!h.from);
    world.go(h.step);
    halt.foot = 0;
    sound.muted = h.muted;
    sound.setVolume(settings.sound);
    const { moment: m } = h;
    world.air = m.air;
    cameras.settled = m.camera;
    if (rider && m.legs) rider.moves = m.legs;
    lean = m.lean;
    ways.traffic.rider.drift = m.drift;
    Object.assign(palm, m.palm);
    Object.assign(saddle, m.saddle);
    Object.assign(nose, m.nose);
    // On the other page they have ridden on meanwhile. The first pictures here catch up with that, however long they take.
    clock = last = THREE.MathUtils.clamp(m.sent - performance.timeOrigin, performance.now() - 2000, performance.now());
    longest = 2;
    settled = performance.now() + 4000;
    steer();
    const seen = () => { longest = LONGEST; if (!INSIDE) link.show(false); link.say({ is: 'drawn' }); };
    // In the background nothing is drawn, and nobody sees which of the two pages it is.
    if (document.hidden) { world.renderer.setAnimationLoop(loop); seen(); return; }
    // As long as the other page draws as well, each picture waits for the graphics card. Otherwise their work piles up there, and the browser holds both pages until it is done.
    let frames = 0, shared = Infinity;
    world.renderer.setAnimationLoop((now) => {
      loop();
      world!.finish();
      if (++frames === 3) { seen(); shared = now + FADE + 150; }
      if (now > shared) world!.renderer.setAnimationLoop(loop);
    });
  };
  function hearOther(w: Word) {
    switch (w.is) {
      // It was loaded anew by itself, after a ride. Nothing of the ride is here any more.
      case 'ready': if (mode === 'away') link.say({ is: 'alone' }); break;
      case 'near': getReady(w.place, w.step); break;
      case 'rest': if (mode === 'away') wanted++; break;
      case 'set': crossing.ready(w.path); break;
      case 'ride': void arrive(w.over); break;
      case 'drawn': if (!leaving) { link.say({ is: 'stay' }); break; } left++; if (!INSIDE) { link.soon(false); link.show(true); } hushed = true; setTimeout(sleep, FADE); break;
      // It went on over there.
      case 'stay': wanted++; if (!INSIDE) link.show(true); if (mode === 'ride') { void keeper.give(); leaving = true; sleep(); } break;
      case 'alone': if (mode === 'away') void lookDown().then(() => { mode = 'menu'; overview?.open(true); ui.showStart(); void offer(); world?.renderer.setAnimationLoop(loop); }); break;
      case 'reading': if (trainer instanceof FarTrainer) trainer.onReading(w.reading); break;
      case 'trainer': if (trainer instanceof FarTrainer) trainer.tell(w.state, w.note); break;
      case 'heart': session?.heart(w.bpm); break;
      case 'grade': if (mode === 'away') trainer?.setGrade(w.sim); break;
      case 'watts': if (mode === 'away') trainer?.setTargetPower(w.watts); break;
      case 'unplug': void trainer?.disconnect(); trainer = null; break;
      case 'open': location.assign(w.url); break;
    }
  }

  /** Send the trainer its hill or its watts. Called once a second and whenever that changes at once. */
  function steer() {
    if (!trainer || trainer.state !== 'connected' || !session || leaving) return;
    // Off the bike there is nothing to push against, or an interval would be waiting for them in the pedals.
    const c = session.hold ? { kind: 'grade', grade: 0 } as const : session.command(settings.difficulty), p = session.rider;
    if (c.kind === 'power') trainer.setTargetPower(c.watts);
    else trainer.setGrade({ grade: c.grade, crr: p.crr, wind: 0.5 * p.rho * session.cda, massKg: p.riderKg + p.bikeKg });
  }

  let nudged = 0;
  addEventListener('keydown', (e) => {
    if (mode !== 'ride' || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    // Held down, a key repeats faster than a rider on a trainer would like.
    if (e.repeat && !(trainer instanceof SimulatedTrainer) && e.timeStamp - nudged < 160) return;
    nudged = e.timeStamp;
    actions.nudge(e.key === 'ArrowUp' ? 10 : -10);
  });
  addEventListener('beforeunload', (e) => { if (mode === 'ride' && session && session.elapsed > 30 && !(world?.gone && keeper.keeps)) e.preventDefault(); });
  // A phone may close a page in the background at any time, and never says so.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { tick(); keep(); void rideDone(); return; } friends?.wake(); if (mode === 'ride') void keepAwake(); if (mode === 'menu' && !taking) void offer(); });

  // Drag the picture to look around while exploring.
  const view = document.getElementById('game')!;
  let pressed: { x: number; y: number; t: number } | null = null;
  view.addEventListener('pointerdown', (e) => { pressed = { x: e.clientX, y: e.clientY, t: e.timeStamp }; if (mode === 'explore') view.setPointerCapture(e.pointerId); });
  // A click on another cyclist greets them, while riding and while looking around.
  view.addEventListener('pointerup', (e) => {
    const from = pressed, still = from && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 10, slot = still ? under(e) : null;
    pressed = null;
    if (slot !== null) { greet(slot); return; }
    // A phone has no keys and shows no buttons: the finger does it.
    if (mode !== 'ride' || !from || e.pointerType === 'mouse') return;
    const meant = gesture(e.clientX - from.x, e.clientY - from.y, e.timeStamp - from.t);
    if (meant === 'tap') actions.greet();
    else if (meant === 'right') actions.takeBreak();
    else if (meant === 'left') actions.toggleErg();
    else if (meant) actions.nudge(meant === 'up' ? 20 : -20);
  });
  view.addEventListener('pointercancel', () => { pressed = null; });
  view.addEventListener('pointermove', (e) => {
    if (mode === 'ride' || (mode === 'explore' && !e.buttons)) view.style.cursor = under(e) === null ? '' : 'pointer';
    if (mode !== 'explore' || !view.hasPointerCapture(e.pointerId)) return;
    tour.yaw -= e.movementX * 0.0032;
    tour.pitch = THREE.MathUtils.clamp(tour.pitch + e.movementY * 0.0028, -0.7, 0.7);
  });

  // The ride runs on real time, not on frames, so it carries on when the tab is hidden or the picture stutters.
  /** Seconds that may pass at most from one picture to the next for what moves in it. */
  const LONGEST = 0.1;
  let last = performance.now(), longest = LONGEST;
  let clock = performance.now(), rideClock = 0, steerAt = 0, toldAt = clock;
  /** Seconds the ride has moved on since everybody else on the road last did. */
  let owed = 0;
  const tick = () => {
    const now = performance.now(), dt = (now - clock) / 1000;
    clock = now;
    if (mode !== 'ride' || !session) return;
    rideClock += dt;
    if (!session.paused) owed += dt;
    rest(dt);
    const laps = session.laps.length, sprinting = session.sprint.on;
    session.advance(dt, rideClock);
    const real = !(trainer instanceof SimulatedTrainer), lapped = real && session.laps.length > laps;
    if (meter.move(session.distance, session.elapsed, real) || lapped || keeper.due(now / 1000)) keep();
    if (lapped) void lapDone(session.laps.at(-1) === session.best?.seconds ? session.bestLap : null);
    // An open way has come to its end, and so has the ride.
    if (session.over) { end(session, !real); return; }
    // The list of the most kilometres hears of a long ride on the way.
    if (now - toldAt > TELL) { toldAt = now; void rideDone(); }
    if (now - steerAt > 1000 || session.sprint.on !== sprinting) { steerAt = now; steer(); }
    if (document.hidden) lookAhead();
  };
  setInterval(() => { if (document.hidden || !world) tick(); }, 500);

  /** Without a trainer nobody notices that the rider stops pedalling, so the game does it for them: no watts while they are off the bike. */
  function legsRest(on: boolean) { if (trainer instanceof SimulatedTrainer) trainer.resting = on; }

  /** Were they standing at the bus stop a moment ago? */
  let stood = false;
  /** Coming to a stand, and everything that happens while they stand. Runs with the ride, not with the picture. */
  function rest(dt: number) {
    if (!session || !ways || session.paused) return;
    const { traffic, turn, pull } = ways, was = halt.away !== null, waited = halt.waits, more = trainer instanceof SimulatedTrainer ? 'Press ↑' : 'Pedal';
    // Even after a long gap no more than a minute of it matters.
    for (let left = Math.min(dt, 60); left > 1e-6; left -= 0.1) {
      halt.step(Math.min(left, 0.1), session.speed, turn.busy || pull.phase === 'in' || (session.power > 4 && !pull.holds),
        () => (turn.phase === 'off' && !pull.busy ? verges?.find(session!.at, traffic.rider.x) ?? null : null), () => document.hidden || traffic.roomToJoin());
    }
    session.brake = turn.busy || pull.busy ? 0 : halt.brake;
    session.hold = halt.holds || pull.holds;
    if (halt.away && !was) { parked = traffic.rider.x; ui.toast(`Pee break. ${more} and they hurry back.`); }
    if (was && !halt.away && session.power <= 4) ui.toast(`Back at the bike. ${more} to ride on.`);
    // At the bus stop they stand too, until they have picked a team or ride on alone.
    const stands = pull.phase === 'stands';
    if (stands !== stood) legsRest(stood = stands);
    if (halt.waits && !waited) ui.toast('Waiting for the road to clear');
    if (halt.refused) { halt.refused = false; legsRest(false); ui.toast('No quiet spot here. Try again where there are trees beside the road.'); }
  }
  /** Height of the ground against the road under the bike, for somebody `right` and `forward` of where it stopped. */
  const ground = (right: number, forward: number) => {
    const { ctx } = world!, s = session!.at, h = (r: number) => footing(ctx, s + forward, parked + r);
    return (h(right - 0.3) + h(right) + h(right + 0.3)) / 3 - rider!.object.position.y;
  };
  /** How much of a foot the ghost still has on the ground. */
  const standing = { ghost: 0 };

  /** The place on the loop as the map counts it, whichever way they ride. */
  const onMap = (s: number) => ways?.onMap(s) ?? route.wrap(s);
  /** Whom they could ride with: a group on the road, or the teams at the bus stop. */
  const near = (s: Session): Pick<RideState, 'offer' | 'stop'> => {
    if (!ways || ways.turn.phase !== 'off' || halt.away) return { offer: null, stop: null };
    const { pull, traffic } = ways, meet = traffic.meeting, offer = traffic.offer;
    return { offer: offer?.waits ? null : offer, stop: meet && pull.phase !== 'out' ? { ...meet, phase: pull.phase, left: pull.left, blocked: pull.blocked, reach: PullIn.reaches(meet.off, s.speed) } : null };
  };
  const state = (s: Session): RideState => {
    const p = s.point, erg = s.workoutWatts === null ? s.erg.watts : null, lapS = onMap(s.at), g = s.ghostAt();
    let street = meta.streets.at(-1)![1];
    for (const [at, name] of meta.streets) if (lapS >= at) street = name;
    return {
      speed: s.speed, power: s.power, average: s.average, cadence: s.cadence, heartRate: s.heartRate, grade: s.grade, elevation: route.elevation(lapS),
      distance: s.distance, lapS, lap: s.here.length + 1, lapTime: s.lapTime, riding: s.riding, lastLap: s.last,
      race: { from: s.lapBegan - (ways?.route ?? route).zero, metres: s.lapMetres, back: s.back, returns: s.returns, ahead: s.ahead, counted: s.lapCounted, left: s.left, untimed: s.untimed },
      ghostGap: s.ghostGap(), ghostLapS: g === null ? null : route.wrap(g), street,
      mode: s.workoutWatts !== null || erg !== null ? 'target' : 'hills', erg,
      workout: p && s.workout ? { workout: s.workout, t: s.elapsed, index: p.index, target: p.target, left: p.left, done: p.done } : null,
      paused: s.paused, draft: s.draft, saved: s.saved, fork: crossing.now(), training: ways?.traffic.training ?? null, ...near(s), rep: rep.points,
    };
  };

  /** Put a rider on the road. Returns how sharply the road bends there, + = right. */
  const place = (r: Rider, s: number, right: number, drift = 0, speed = 0, turn = 0): number => {
    const way = ways?.route ?? route, p = way.at(s), a = way.at(s - 4), b = way.at(s + 4);
    r.object.position.set(p.x + p.dn * right, p.z - Math.abs(right) * 0.018, -(p.n - p.dx * right));
    r.object.rotation.set(0, Math.atan2(-p.dx, p.dn) - (speed > 1 ? Math.atan(drift / speed) : 0) + turn, 0);
    return -(a.dx * b.dn - a.dn * b.dx) / 8;
  };

  // ---- between the map and the road
  let flight: { step(dt: number): boolean; done(): void; skip: boolean } | null = null;
  /** Makes the rider look like the one they ride as. Another figure than before takes a moment, and a ride waits for it. */
  const dress = async () => {
    const who = settings.rideAs;
    if (!world || !stream || who === wears) return;
    try {
      const as = await costume(who), made = new Rider(world.ctx, { as });
      rider?.dispose();
      rider = made;
      rider.object.add(stream.object);
      rider.object.visible = false;
      world.place(rider.object);
      wears = who;
      for (const road of ways?.roads ?? []) road.rideAs = who;
    } catch (e) { console.error(e); }
  };
  /** The rider, and the ghost if there is one `beside` them, waiting at `s`, with the camera behind them. */
  const standAt = (s: number, beside = settings.ghostLap !== null && !!route.data.ghost[settings.ghostLap], speed = 0) => {
    if (!cameras || !world) return;
    for (const [r, right, on] of [[rider, LINE, true], [ghost, GHOST_LINE, beside]] as const) {
      if (!r) continue;
      place(r, s, right);
      r.object.visible = on;
      r.setFirstPerson(r === rider && cameras.view === 'eyes');
      r.update({ speed, cadence: 0, power: 0, grade: (ways?.route ?? route).grade(s), lean: 0, rest: 1 }, 0);
      r.object.updateMatrixWorld(true);
    }
    cameras.jump();
    cameras.ride(s, LINE, 0, rider?.eye ?? world.camera, 1);
    rider?.setFirstPerson(false);
  };
  /** Prepares a flight down to the road at `s`, or from there `up` to the map. `settle` puts the camera where it meets the road. */
  const plan = (s: number, up: boolean, settle: () => void) => {
    const { camera } = world!, p = route.at(s + 25);
    settle();
    const land: Landing = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov, s };
    focus.set(p.x, p.z, -p.n);
    world!.expose(s, 99);
    let frame = 0;
    const move = overview!.flight(land, up, (pose) => {
      camera.position.copy(pose.position); camera.quaternion.copy(pose.quaternion); camera.fov = pose.fov; camera.updateProjectionMatrix();
      world!.render(focus, frame);
    });
    return (dt: number) => move((frame = dt));
  };
  const fly = (s: number, up: boolean, settle: () => void): Promise<void> => {
    if (!overview || !world || reduced) return Promise.resolve();
    const step = plan(s, up, settle);
    mode = 'flight';
    ui.showFlight();
    return new Promise((done) => { flight = { step, done, skip: false }; });
  };
  /** Makes the view from above, once. The page with the other map does it only when somebody wants to see it, because a ride has no use for it. */
  const lookDown = async () => {
    const files = await above;
    if (!files || !world || overview) return;
    ui.setLoading(0.93, false, 'Drawing the view from above…');
    await new Promise((r) => setTimeout(r, 30)); // time to show that line
    try {
      overview = new Overview(world.renderer, await Relief.create(world.renderer, world.ctx, world.data.heights, files), route, reduced);
    } catch (e) { console.error(e); }
    if (INSIDE && overview) { ui.attachMap(overview); ui.setLoading(1, true); }
  };
  const toMap = async () => { await fly(glide, true, () => {}); overview?.open(false); emptyRoad(); };
  for (const kind of ['pointerdown', 'keydown'] as const) addEventListener(kind, (e) => { if (flight && !(e instanceof KeyboardEvent && (e.repeat || e.metaKey || e.ctrlKey))) { flight.skip = true; e.preventDefault(); } });

  /** Draws everybody who is on the road just now. */
  let seen: Cyclist[] = [];
  const showTraffic = (dt: number) => { const all = ways?.traffic.shown; seen = all?.cyclists ?? []; cars?.drive(all?.cars ?? [], dt); buses?.drive(all?.cars ?? [], dt); trucks?.drive(all?.cars ?? [], dt); others?.drive(all?.cyclists ?? [], dt); };
  /** The names of the friends over their heads, once the rider gets near. */
  /** The rider, if somebody rides, the friends on the road, and the cars, as the map counts them: along its own route and to the right of it, whichever way round they go. */
  const onRoute = (): { riders: Runner[]; cars: Runner[] } => {
    const back = !!ways?.back, dir = (d: number) => (back ? -d : d) as 1 | -1;
    const riders = (friends?.road(false) ?? []).map(({ id, s, x, v, dir }): Runner => ({ id: id!, s, x, v: Math.max(0, v), dir }));
    if (mode === 'ride' && session && !halt.away) riders.push({ id: friends?.me ?? '', s: onMap(session.at), x: back ? -line : line, v: session.speed, dir: dir(1) });
    return { riders, cars: (ways?.traffic.shown.cars ?? []).map((c) => ({ s: onMap(c.s), x: back ? -c.x : c.x, v: c.v, dir: dir(c.dir) })) };
  };
  /** The dog minds only somebody who rides, the rider here or a friend. Whoever just looks around sees it in its yard. */
  const showDog = (dt: number) => {
    if (!dog || !world) return;
    const { riders, cars } = onRoute();
    dog.is.step(dt, dog.is.pick(riders), cars);
    dog.figure.drive(dog.is, world.camera, dt);
  };
  /** The two lads by the flats mind only somebody who rides, too. */
  const showParty = (dt: number) => { if (party && world) { const { riders, cars } = onRoute(); party.are.step(dt, party.are.pick(riders), cars); party.figures.drive(world.camera.position, dt); } };
  /** The man on the scooter comes up behind whoever rides here, and finds his way past everybody else on the path. Of friends who ride together he minds the same one on every computer. */
  const showScooter = (dt: number) => {
    if (!scooter || !world) return;
    const { riders } = onRoute(), back = !!ways?.back, me = mode === 'ride' && session ? onMap(session.at) : null, near = riders.filter((r) => me === null || Math.abs(route.ahead(me, r.s)) < 200), one = scooter.man.pick(near);
    const others = [...riders.filter((r) => r !== one), ...seen.filter((c) => !isFriend(c.slot)).map((c): Runner => ({ s: onMap(c.s), x: back ? -c.x : c.x, v: c.v, dir: (back ? -c.dir : c.dir) as 1 | -1 }))];
    scooter.man.step(dt, one, others);
    scooter.drive(world.camera.position, dt);
  };
  const showNames = () => { if (friends) ui.showSigns(namesInView()); };
  /** `up` and `ahead`: from the middle of the bike to where the name goes, metres. */
  const namesInView = (up = 1.95, ahead = 0): Sign[] => {
    if (!friends || !world || !ways) return [];
    const { camera } = world, { clientWidth: w, clientHeight: h } = world.renderer.domElement, signs: Sign[] = [];
    camera.updateMatrixWorld();
    for (const c of seen) {
      if (!isFriend(c.slot)) continue;
      const p = ways.route.at(c.s + ahead), at = new THREE.Vector3(p.x + p.dn * c.x, p.z + up, -(p.n - p.dx * c.x)), far = at.distanceTo(camera.position), clear = nameClear(far, c.dir < 0);
      if (!clear) continue;
      at.project(camera);
      if (far > 1.5 && Math.abs(at.z) < 1 && Math.abs(at.x) < 1.05 && Math.abs(at.y) < 1.05) signs.push({ id: c.slot, name: friends.nameOf(c.slot - FRIEND), talks: friends.talksAt(c.slot - FRIEND), x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h, far, clear });
    }
    return signs;
  };
  /** Now and then a picture of the rider with the friends who are near, taken from ahead of them. The screen never shows it: the usual view is drawn right after. */
  const takeTogether = () => {
    if (!friends || !world || !ways || !session || session.paused || halt.away || ways.turn.busy || world.gone) return;
    const at = session.at, near = seen.filter((c) => isFriend(c.slot) && c.dir > 0 && c.v > 2 && c.rest < 0.1 && Math.abs(c.turn) < 0.1 && Math.abs(c.s - at) < REACH).sort((a, b) => Math.abs(a.s - at) - Math.abs(b.s - at));
    if (!near.length) return;
    // Whoever is close. The others only if they don't make everybody small.
    const all = [{ s: at, x: line }, ...near.filter((c, i) => !i || Math.abs(c.s - at) < 9)], score = worth(all);
    if (!album.wantsFriends(session, score)) return;
    const { shown } = ways.traffic, [from, to] = stretch(all), clear = (o: { s: number }) => o.s < from || o.s > to, there = pose(ways.route, all, world.camera.aspect);
    if (!there || !shown.cars.every((c) => clear({ s: c.s - 4 }) && clear(c) && clear({ s: c.s + 4 })) || !shown.cyclists.every((c) => near.some((f) => f.slot === c.slot) || clear(c))) return;
    const { camera } = world, was = { at: camera.position.clone(), turn: camera.quaternion.clone(), fov: camera.fov }, spare = ghost?.object.visible;
    camera.position.copy(there.from); camera.lookAt(there.to); camera.fov = there.fov; camera.updateProjectionMatrix();
    rider?.setFirstPerson(false);
    if (ghost) ghost.object.visible = false;
    focus.copy(there.from).lerp(there.to, 0.8);
    world.render(focus, 0);
    album.withFriends(world.renderer.domElement, session.elapsed, score, withNames(near.slice(0, all.length - 1).map((c) => friends!.nameOf(c.slot - FRIEND))), ui.display(namesInView(1.72, 0.4)));
    camera.position.copy(was.at); camera.quaternion.copy(was.turn); camera.fov = was.fov; camera.updateProjectionMatrix();
    rider?.setFirstPerson(cameras!.view === 'eyes');
    if (ghost) ghost.object.visible = spare!;
  };
  /** Says what has just happened between the rider and a group. */
  /** Whether they rode with a group at the last look. */
  let together = false;
  /** Whoever rides along on a trainer does the training too: it asks for what the group needs from them, until E brings back the hills. */
  const follow = (s: Session, t: Training | null) => {
    if (t && together) s.erg.guide(t.need);
    else if (t && !(trainer instanceof SimulatedTrainer)) { s.erg.follow(t.need, s.power); steer(); }
    else if (!t && s.erg.follows) { s.erg.leave(); steer(); }
    s.grouped = together = !!t;
  };
  const tellNews = () => {
    for (const { what, team } of ways?.traffic.tell() ?? []) {
      const who = team ? TEAM_NAMES[team] : 'The other rider';
      ui.toast({
        together: `${who}: you ride together now${session?.erg.follows && session.workoutWatts === null ? `. The trainer follows their watts, ${TOUCH ? 'swipe up or down' : '↑ and ↓'} for a harder or easier training.` : ''}`,
        dropped: `${who} dropped you. Get back to them within a few metres and you can join again.`,
        away: `You dropped ${who}: they are more than ${LOST} m behind`,
        done: `Training done. ${who} says goodbye.`,
        missed: `${who} stayed at the stop`,
        taken: `${who} ride with a friend of yours, who was quicker`,
      }[what]);
    }
  };
  /** Everything that is drawn along the road follows the way the rider goes. */
  // The usual way round has to be the world's own route: whoever asks what lies beside the road (footing.ts, verge.ts) tells by it which side that is.
  const setWay = (soft: boolean) => { if (!ways || !world || !cameras) return; world.ctx.way = ways.back ? ways.route : world.ctx.route; world.ctx.drive = ways.drive; if (soft) cameras.turned(ways.route); else cameras.way = ways.route; };
  /** Nobody on the road, and the clock of the bus timetable set to `clock`. `back`: the rider goes the other way round. */
  const emptyRoad = (clock?: number, back = false) => { ways?.clear(clock); if (ways) ways.back = back; setWay(false); showTraffic(0); };

  const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
  /** The other cyclist under the pointer. */
  const under = (e: PointerEvent): number | null => {
    if (!others || !world || (mode !== 'ride' && mode !== 'explore') || session?.paused) return null;
    const box = view.getBoundingClientRect();
    ray.setFromCamera(spot.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), world.camera);
    return others.pick(ray.ray);
  };
  /** The rider raises a palm to one cyclist, or to everybody near. */
  const greet = (slot: number | null) => {
    if (!ways || (mode !== 'ride' && mode !== 'explore') || session?.paused) return;
    const { traffic } = ways, saw = traffic.greet(slot);
    if (mode !== 'ride' || !session) return;
    scored(rep.wave(saw));
    const at = session.at, near = [...traffic.company.riders, ...traffic.cyclists].filter((c) => c.s - at > -4 && c.s - at < 70).sort((a, b) => Math.abs(a.s - at) - Math.abs(b.s - at));
    palm.left = 1.7;
    palm.to = slot ?? near[0]?.slot ?? null;
  };
  /** Moves the rider's arm and head. */
  const movePalm = (s: number, dt: number) => {
    palm.left = Math.max(0, palm.left - dt);
    palm.up = THREE.MathUtils.clamp(palm.up + (palm.left > 0 ? dt / 0.45 : -dt / 0.55), 0, 1);
    const c = palm.left > 0 ? [...ways!.traffic.company.riders, ...ways!.traffic.cyclists].find((q) => q.slot === palm.to) : undefined, off = c ? c.s - s : 0;
    const want = c && off > -6 ? THREE.MathUtils.clamp(Math.atan2(c.x - line, Math.max(off, 0.3)) / 0.9, -0.8, 0.8) : 0;
    palm.gaze += THREE.MathUtils.clamp(want - palm.gaze, -2 * dt, 2 * dt);
  };
  let lastGhost: number | null = null, ghostSpeed = 0, line = LINE;
  const focus = new THREE.Vector3();
  /** To the stretch of road in view, for the shadows. */
  const aimAt = () => { const { camera } = world!; focus.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), 30); };
  /** What there is to hear, or silence on the map, in a pause and after the ride. */
  const listen = () => {
    if (!world || !ways || !land || hushed || !(mode === 'explore' || (mode === 'ride' && session && !session.paused))) { sound.quiet(); return; }
    const { traffic, turn } = ways, legs = mode === 'ride' && session ? session : null, woods = land;
    const own = legs && { v: legs.speed, cadence: halt.away ? 0 : legs.legs, power: legs.power, draft: legs.draft, brake: turn.busy ? 1 : halt.brake, foot: halt.foot, away: halt.away, blow: nose.at };
    const { cars: driving, cyclists: riding } = traffic.shown;
    sound.play(() => hear(world!.camera, ways!.route, ways!.drive, driving, riding, own, (e, n) => woods.forest(e, n), wild(legs ? onMap(legs.at) : glide, meta.wild), dog && { of: dog.is, along: route }, party, scooter));
  };
  /** Draws one picture. False if the last one still stands. */
  const draw = (dt: number): boolean => {
    if (!world || !cameras) return false;
    friends?.step(dt);
    if (friends) void others?.prepare(friends.figures);
    if (mode === 'menu' || mode === 'explore') lapLine?.put(route.lineNear(glide, MAP.line)); else if (mode !== 'flight' && session && !ways?.turn.busy) lapLine?.put(route.lineNear(onMap(session.at), onMap(session.lapBegan)));
    if (mode === 'menu' && overview) return overview.frame(dt);
    if (mode === 'flight' && flight) {
      const f = flight;
      if (f.step(f.skip ? 1e3 : dt)) { flight = null; f.done(); }
      return true;
    }
    if (session && mode === 'ride') {
      lookAhead();
      ui.update(state(session));
      // As long as the ride has moved on, however long the last picture took: or the others would fall back with every hitch.
      const time = session.paused ? 0 : Math.min(owed, 1);
      owed = 0;
      if (ways && !session.paused && ways.step(time, session)) setWay(true);
      const s = session.at, v = session.speed, g = session.ghostAt(), traffic = ways?.traffic, turn = ways?.turn.angle ?? 0;
      if (ways && traffic && !session.paused) {
        // To the edge of the road to stop, and off it with the bike.
        const edge = Math.min(2.6, world.ctx.roadHalfAt(onMap(s), ways.back ? 1 : -1) - 0.6);
        if (ways.turn.phase === 'off' && !ways.pull.busy) { traffic.rider.aim = halt.pulls ? edge : null; traffic.rider.fixed = halt.away ? parked + halt.aside : null; traffic.rider.veer = 0; }
        traffic.offRoad = halt.aside > 0.5;
        traffic.pause = halt.asked || halt.away !== null;
        // Everybody else gets as much room as the rider does.
        traffic.update(time, ways.route.wrap(s), v, g === null ? [{ s, v, x: LINE }] : [{ s, v, x: LINE }, { s: g, v: ghostSpeed, x: GHOST_LINE }], false, friends?.road(ways.back));
        line = halt.away ? parked : traffic.across.rider;
        follow(session, traffic.training);
        tellNews();
        session.draft = traffic.draft;
        if (v > 1) scored(rep.watch(traffic.at, traffic.cyclists, (c) => traffic.mate(c)));
      }
      if (rider) {
        const bend = turn ? -0.55 : 0, road = place(rider, s, line, traffic?.rider.drift, v, turn);
        lean += (THREE.MathUtils.clamp((v * v * (bend || road)) / 9.81, -0.5, 0.5) - lean) * (1 - Math.exp(-dt * 4));
        rider.object.visible = true;
        rider.setFirstPerson(cameras.view === 'eyes' && !halt.away);
        if (!session.paused) { movePalm(s, dt); saddle.step(dt, session.power / settings.ftp, session.legs, session.grade, v, palm.up < 0.05 && !nose.busy && !ways?.traffic.cue.cue && halt.foot < 0.02 && !halt.away && !turn && !ways?.pull.busy); }
        rider.update({ speed: v, cadence: session.legs, power: session.power, grade: session.grade, lean, wave: palm.up, blow: nose.at, up: saddle.up, low: saddle.low, gaze: palm.gaze, rest: halt.foot, way: halt.way, away: halt.away, ground, ...(ways && cueShape(ways.traffic.cue)) }, session.paused ? 0 : dt);
        rider.object.updateMatrixWorld(true);
        if (!session.paused) { stream?.step(dt, halt.away, ground); if (nose.step(dt)) others?.puff(rider.object, v); }
      }
      if (ghost) {
        ghost.object.visible = g !== null;
        if (g !== null) {
          const bend = place(ghost, g, traffic?.across.ghost ?? GHOST_LINE), gv = session.paused ? 0 : (g - (lastGhost ?? g)) / Math.max(dt, 1e-3);
          ghostSpeed += (THREE.MathUtils.clamp(gv, 0, 20) - ghostSpeed) * (1 - Math.exp(-dt * 2));
          if (!session.paused) standing.ghost = Math.max(0, standing.ghost - dt / 0.45);
          ghost.update({ speed: ghostSpeed, rest: standing.ghost, cadence: 86, power: session.ghost!.avgPower, grade: route.grade(g), lean: (ghostSpeed * ghostSpeed * bend) / 9.81 }, session.paused ? 0 : dt);
        }
        lastGhost = g;
      }
      if (!session.paused) { showTraffic(dt); showDog(dt); showParty(dt); showScooter(dt); }
      if (halt.away) cameras.watch(s, line, halt.away, ground, dt);
      else cameras.ride(s, line, v, rider?.eye ?? world.camera, dt, (ahead) => traffic?.near(ahead, v) ?? 0, turn, traffic?.mates, saddle.up * saddle.low);
      showNames();
      world.expose(onMap(s), dt);
    } else {
      if (rider) rider.object.visible = false;
      if (ghost) ghost.object.visible = false;
      if (mode === 'explore') {
        glide = route.within(glide + dt * tour.speed);
        cameras.explore(glide, tour.yaw, tour.pitch, tour.speed, dt);
        world.expose(glide, tour.jumped ? 99 : dt * (1 + tour.speed / 12));
        tour.jumped = false;
        ways?.traffic.update(dt, glide, tour.speed, [], true, friends?.road(false));
        showTraffic(dt);
        showDog(dt);
        showParty(dt);
        showScooter(dt);
        showNames();
        ui.updateExplore(glide);
      } else {
        emptyRoad();
        if (!reduced) glide = route.open && glide > route.to ? MAP.glide : glide + dt * 3.2;
        cameras.glide(glide, dt);
        world.expose(glide, dt);
      }
    }
    if (mode === 'ride') takeTogether();
    // Aim the shadows at the stretch of road in view.
    aimAt();
    ghost?.look(world.camera);
    world.render(focus, dt);
    if (mode === 'ride' && session && !session.paused && !halt.away && ways && !ways.turn.busy && !world.gone) {
      const at = session.at, { traffic } = ways, together = !['meet', 'break', undefined].includes(traffic.training?.place);
      album.look(world.renderer.domElement, {
        elapsed: session.elapsed, speed: session.speed, power: session.power, laps: session.here, together,
        // Near enough to be seen. The team also shows beside the rider.
        company: [...traffic.company.riders, ...traffic.cyclists].filter((c) => c.s - at < 25 && c.s - at > (together && traffic.mate(c) ? -1 : 3)).length,
      }, () => ui.display());
    }
    return true;
  };
  

  try {
    world = await World.create(document.getElementById('game')!, settings.quality, (f) => { ui.setLoading(f * 0.9, false, !world && f > 0.05 ? 'Growing the forest…' : undefined); });
    cameras = new CameraMan(world.camera, world.data);
    world.onLost = (lost) => {
      if (lost && world!.gone) {
        // It has to be made anew. By itself where nobody loses anything by it, but not over and over.
        const again = Number(sessionStorage.getItem('valakampiai-again') ?? 0);
        if (mode !== 'ride' && mode !== 'summary' && Date.now() - again > 60_000) { sessionStorage.setItem('valakampiai-again', String(Date.now())); location.reload(); }
        else ui.toast(`The picture is gone: this device ran out of graphics memory.${mode !== 'ride' ? ' Reload the page.' : keeper.keeps ? ' Your ride is kept. Reload the page to continue it.' : ' Your ride still counts. Finish and save it, then reload the page.'}`, 'error');
        return;
      }
      if (lost) { ui.toast('The picture is gone: this device ran out of graphics memory. Your ride carries on.'); return; }
      overview?.restored();
      ui.toast('The picture is back');
    };
    const { ctx } = world;
    ui.setLoading(0, false, 'Building the houses…');
    const spots = parkedCars(world.data), rested = <P>(make: () => P) => async () => { await clearUp(!!meta.near); return make(); };
    const made = await makeAll([() => buildCars(ctx, spots, CARS), () => buildBuses(ctx, pocket ? 0 : BUSES), () => buildTrucks(ctx, MAP.trucks ? TRUCKS : 0), () => buildCyclists(ctx, CYCLISTS + MOST_FRIENDS), () => buildBuildings(ctx), rested(() => buildProps(ctx)), rested(() => buildYards(ctx))] as const,
      (part) => world!.add(part));
    [cars, buses, trucks, others] = made;
    await clearUp(!!meta.near);
    const { humps, centre } = ctx.paving.info, yards = yardsOn(MAP.id, route.length);
    ways = new Ways(route, { humps: humps.map((h) => h[0]), centre, crossings: meta.crossings, ...(meta.islands && { islands: meta.islands }), left: meta.roadLeft, right: meta.roadRight, limits: meta.limits, ...(yards && { yards }), ...(MAP.oneWay && { oneWay: MAP.oneWay }), ...(MAP.roundabouts && { roundabouts: MAP.roundabouts }), buses: MAP.bus && !pocket, ...(MAP.trucks && { trucks: MAP.trucks }) }, Math.random, ctx.heightAt);
    land = await Land.of(world.data);
    verges = new Verges(ctx, (e, n, reach) => world!.forest.around(e, n, reach));
    await clearUp(!!meta.near);
    ghost = new Rider(world.ctx, { ghost: true });
    world.place(ghost.object);
    stream = new Stream(world.ctx);
    world.add(lapLine = new LapLine(ctx));
    if (ctx.paving.info.graves) world.add((await import('./world/graves')).buildGraves(ctx, ctx.paving.info.graves));
    if (MAP.dog) { dog = { is: new Dog(route.length), figure: new DogFigure(ctx, !pocket) }; world.place(dog.figure.object); }
    if (MAP.party) { const are = new Lads(route.length); party = { are, figures: new Party(ctx, are, !pocket) }; world.place(party.figures.object); }
    const paths = pathsOf(route);
    if (paths.length) { const { ScooterMan } = await import('./world/scooterman'); scooter = new ScooterMan(ctx, new Scooter(route.length, paths, (s) => Math.min(ctx.roadHalfAt(s, 1), ctx.roadHalfAt(s, -1))), !pocket); world.place(scooter.object); }
    await clearUp(!!meta.near);
    // Somebody may have come back to their friends before all this was there.
    shareRoad();
    await (dressed = dressed.then(dress));
    await World.filesReady();
    if (!INSIDE) await lookDown();
  } catch (e) {
    console.error(e);
    if (INSIDE) link.say({ is: 'failed' });
    ui.setFailed(e instanceof NoPicture ? e.message : 'The 3D scene could not start. Close other heavy tabs and reload the page.');
    return;
  }

  // 60 pictures a second is plenty, and keeps a 120 Hz screen from doing double work.
  last = performance.now();
  settled = last + 2500;
  const pace = new Pace();
  let steps = 0;
  const loop = () => {
    const now = performance.now(), gap = now - last;
    if (gap < 1000 / 60 - 3) return;
    last = now;
    // Before the next picture, not after the last one: this empties the canvas, and everybody would see that.
    if (steps) { world!.go(world!.step + steps); steps = 0; }
    tick();
    const drew = draw(Math.min(longest, gap / 1000));
    listen();
    // The first seconds stutter while the page settles; that says nothing about the ride.
    if (now < settled || !drew || mode === 'flight' || link.state === 'loads') { pace.reset(); return; }
    // Draw more coarsely when it takes too long, more finely again when there is room. The setting itself stays as it was chosen.
    steps = pace.frame(gap, world!.step, world!.finest);
    if (steps > 0 && pace.excuse(world!.time(focus, 60), world!.step)) steps = 0;
  };
  const show = overview as Overview | null;
  if (INSIDE) {
    standAt(MAP.home);
    aimAt();
    await world.raise(focus);
    await world.ease();
    mode = 'away';
    ui.setLoading(1, true);
    link.say({ is: 'ready' });
  } else {
    if (show) {
      // Rehearse the way down out of sight, so that it starts at once when the button is pressed.
      ui.setLoading(0.97, false);
      ui.attachMap(show);
      show.open(false);
      plan(MAP.home, false, () => standAt(MAP.home))(1e3);
      show.open(true);
    }
    await clearUp(!!meta.near);
    world.warm();
    // How fast is this computer? Better to know now than to stutter through the first minute.
    standAt(MAP.home);
    world.expose(MAP.home, 99);
    aimAt();
    await world.settle(focus);
    draw(show ? 0 : 99);
    world.tidy();
    ui.setLoading(1, true);
    world.renderer.setAnimationLoop(loop);
    // Not while the first pictures of the map still stutter.
    setTimeout(foresee, 2500);
  }
  if (import.meta.env.DEV) {
    Object.assign(window, { game: { world, cameras, overview, actions, ways, get traffic() { return ways!.traffic; }, others, greet, halt, verges, sound, listen, get session() { return session; }, get trainer() { return trainer; }, get dog() { return dog; }, get party() { return party; }, get scooter() { return scooter; }, get friends() { return friends; }, draw,
      /** Test helper: ride on by this many seconds at once. */
      skip(sec: number, watts: number, step = 1) {
        for (let t = 0; t < sec - 1e-6; t += step) { rideClock += step; owed += step; session!.reading({ power: watts, cadence: watts ? 88 : 0 }); rest(step); session!.advance(step, rideClock); }
      } } });
  }
}

void main().catch((e: unknown) => {
  console.error(e);
  document.getElementById('loader')?.classList.add('failed');
  const p = document.querySelector('#loader .note');
  if (p) p.textContent = 'The game could not load its route files. Check your internet connection, then reload the page.';
});
