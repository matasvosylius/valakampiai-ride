/**
 * The interface on its own, with a made-up ride. Options go in the address:
 *   ?screen=start|ride|summary  &workout  &long  &nobt  &fail  &noghost  &hr=0  &bg=bright
 *   &counts (after the ride: on the trainer, with a lap for the list)  &counts=short (without one)  &counts=keys (with the keyboard)
 *   &group (riding with others)  &group=lead (in front)
 *   &left (on the start page: a ride that was not finished)  &left=keys (ridden with the keyboard)  &left=ruda (on the other map)
 *   &board (made-up riders on the leaderboard)  &board=0 (an empty one)
 *   &board&me (you are on it, as a number)  &board&me=Ona (with a name)
 *   &strava=off|unconfigured|disconnected|connected  &speed=20 (time runs 20 times faster)  &at=2000 (metres)
 */
import { keepTalk } from '../src/friends/invite';
import { planAt, PLANS } from '../src/ride/plans';
import { Route, ghostDistance, type RouteData } from '../src/ride/route';
import { Ui } from '../src/ui/ui';
import { speaks, type FriendRow, type RideState, type Settings, type Together, type VoiceNow } from '../src/ui/types';
import { parseWorkout, workoutAt, type Workout } from '../src/workouts/parse';

const q = new URLSearchParams(location.search);
if (q.has('nobt')) Object.defineProperty(navigator, 'bluetooth', { value: undefined, configurable: true });
else if (!navigator.bluetooth) Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = async (url: string) => (await fetch(url)).json();
const route = new Route((await json('/data/route.json')) as RouteData);
const { streets } = (await json('/data/world.json')) as { streets: [number, string][] };

if (q.has('board')) {
  // Made-up riders on the list, so that a lap has somebody to be compared with. &board=0: nobody.
  const names = ['Marius Kazlauskas', 'Rūta', 'Tomas', 'Rider 4821', 'Aistė', 'Jonas', 'Eglė'].slice(0, q.get('board') === '0' ? 0 : 7), rows = names.map((name, i) => ({ who: `r${i}`, name, seconds: 548 + i * 13, watts: 240 - i * 9, day: '2026-12-27', parts: new Array<number>(20).fill((548 + i * 13) / 20) }));
  const real = window.fetch, KEY = 'valakampiai-board', { getItem, setItem } = Storage.prototype;
  if (q.has('me')) {
    // Kept in memory, so that the entry of whoever tries this stays as it is.
    let me = JSON.stringify({ id: 'bench', name: q.get('me'), who: 'r3', called: q.get('me') || 'Rider 4821' });
    Storage.prototype.getItem = function (key) { return key === KEY ? me : getItem.call(this, key); };
    Storage.prototype.setItem = function (key, value) { if (key === KEY) me = value; else setItem.call(this, key, value); };
    rows[3]!.name = q.get('me') || 'Rider 4821';
  }
  window.fetch = async (url, o) => {
    if (!String(url).startsWith('/api/board')) return real(url, o);
    const sent = o?.body ? JSON.parse(String(o.body)) as { rename?: boolean; name?: string } : null;
    if (sent?.rename) { await wait(400); if (q.has('fail')) return new Response(JSON.stringify({ error: 'The list can’t be reached right now. Try again in a few minutes.' }), { status: 502 }); return new Response(JSON.stringify({ who: 'r3', name: sent.name })); }
    return new Response(JSON.stringify({ on: true, week: rows, all: rows, most: [], riders: 7, laps: 49 }));
  };
}
const settings: Settings = { riderKg: 74, bikeKg: 8.2, ftp: 250, difficulty: 0.5, ghostLap: q.has('noghost') ? null : 2, quality: 'high', sound: 0.5, rideAs: 'own' };

const zwo = `<workout_file><name>${q.has('long')
  ? 'Week 14 Thursday – Sweet spot over-unders with progressive warmup, cadence drills &amp; Donaudampfschifffahrtsgesellschaftskapitän finish'
  : 'Over-unders 3 x 9'}</name><workout>
  <Warmup Duration="600" PowerLow="0.45" PowerHigh="0.75"/>
  <IntervalsT Repeat="6" OnDuration="60" OffDuration="120" OnPower="1.08" OffPower="0.92"/>
  <SteadyState Duration="300" Power="0.55"/><FreeRide Duration="240"/>
  <IntervalsT Repeat="6" OnDuration="60" OffDuration="120" OnPower="1.08" OffPower="0.92"/>
  <Cooldown Duration="480" PowerLow="0.6" PowerHigh="0.4"/></workout></workout_file>`;

let workout: Workout | null = null;
let riding = false;
/** The code of the ride with friends: ?friends for four of them from the start, or made in the panel. */
let together = q.has('friends') ? 'K7MWQ4' : null;
/** The voice chat with them: &talk=none|push|open from the start, &nomic (without a microphone), &talks (Rūta talks), &far (no direct way to Aistė). */
const talk: VoiceNow = { how: 'listen', mic: 'off', problem: null, deaf: q.has('deaf') };
if (q.get('talk') === 'none') talk.how = 'none';
if (q.get('talk') === 'push') Object.assign(talk, { how: 'push', mic: 'ready' });
if (q.get('talk') === 'open') Object.assign(talk, { how: 'open', mic: 'live' });
const s = { t: 0, distance: 0, lap: 1, lapStart: 0, lastLap: null as RideState['lastLap'], paused: false, wt: 0, from: 0 };
const look = { on: false, s: 0, v: 0 };
const started = performance.now();

const ui: Ui = new Ui(document.getElementById('ui')!, route, streets, {
  async connectTrainer() {
    ui.setTrainer('connecting', 'KICKR CORE 5E21');
    await wait(900);
    if (q.has('fail')) { ui.setTrainer('idle', ''); throw new Error('KICKR CORE 5E21 connected, but it offers no resistance control this game understands.'); }
    ui.setTrainer('connected', 'KICKR CORE 5E21', 'FTMS');
  },
  async connectHeartRate() {
    await wait(500);
    if (q.has('fail')) throw Object.assign(new Error('User cancelled the requestDevice() chooser.'), { name: 'NotFoundError' });
    ui.setHeartRateName('TICKR 77A0');
  },
  async useKeyboard() { ui.setTrainer('connected', 'Keyboard rider'); },
  async joinFriends(ride, name) {
    await wait(500);
    if (q.has('fail')) throw new Error('There is no ride with this code any more. Ask for a new link.');
    console.info('riding as', name);
    together = ride ?? 'K7MWQ4';
  },
  leaveFriends() { together = null; ui.showFriends(null); },
  chooseTalk(how) {
    if (!together) { keepTalk(how); return; }
    if (q.has('nomic') && speaks(how)) Object.assign(talk, { how: 'listen', mic: 'off', problem: 'No microphone found. Connect one, then try again.' });
    else Object.assign(talk, { how, mic: how === 'open' ? 'live' : how === 'push' ? 'ready' : 'off', problem: null });
  },
  talk(down) { if (talk.how === 'push') talk.mic = down ? 'live' : 'ready'; else if (down && talk.how === 'open') talk.mic = talk.mic === 'live' ? 'muted' : 'live'; },
  start(from) { s.from = from; begin(); },
  async takeUp(finished) { ui.showUnfinished(null); if (finished) end(); else begin(); },
  explore(on) { Object.assign(look, { on, v: 0 }); },
  exploreTo(at) { look.s = at; },
  explorePace(v) { look.v = v; },
  setPaused(p) { s.paused = p; },
  finish() { end(); },
  async loadWorkout(file) { workout = parseWorkout(file.name, await file.text(), settings.ftp); return workout; },
  clearWorkout() { workout = null; },
  holdWatts(watts) { console.info('hold', watts); },
  settingsChanged(n) { Object.assign(settings, n); console.info('settings', JSON.stringify(n)); },
  nextCamera() { ui.toast('Camera changed'); },
  greet() { ui.showRep(5); },
  sprint() {},
  turnRound() { ui.toast('Turning round as soon as the road is clear'); },
  takeBreak() { ui.toast('Stopping for a pee'); },
  mute() { ui.toast('Sound off'); },
  saveFit() { ui.toast('Saved valakampiai.fit'); },
  savePicture() { ui.toast('Saved valakampiai.jpg'); },
  async uploadToStrava(name) {
    await wait(900);
    if (q.has('fail')) throw new Error('Strava says this ride is already there. Open your Strava profile to check.');
    console.info('uploaded as', name);
    return 'https://www.strava.com/activities/1';
  },
  async connectStrava() { await wait(600); ui.setStrava({ running: true, configured: true, connected: true, athlete: 'Test Rider' }); },
  newRide() { ui.showStart(); },
}, settings);

/** Four friends: one far ahead, one on the wheel, one the other way round, and one who hasn't started. */
function friends(): Together {
  const row = (id: string, name: string, state: FriendRow['state'], gap: number | null, towards = false): FriendRow =>
    ({ id, name, state, talks: q.has('talks') && id === 'b', voice: id === 'd' && q.has('far') ? 'far' : 'yes', gap: riding ? gap : null, towards, power: state === 'rides' ? 190 + gap! % 40 : 0, s: gap === null ? null : route.wrap(s.from + s.distance + gap) });
  return { ride: together!, friends: [row('a', 'Marius Kazlauskas', 'rides', 1480), row('b', 'Rūta', 'rides', -3), row('c', 'Tomas', 'rides', -240, true), row('d', 'Aistė', 'waits', null)], beside: 'Rūta', voice: talk, trouble: q.has('fail') ? 'No connection to the site. Trying again.' : null };
}

function begin() {
  const at = Number(q.get('at') ?? 0);
  Object.assign(s, { t: 0, distance: at, lap: 1 + Math.floor(at / route.length), lapStart: 0, lastLap: null, paused: false, wt: Number(q.get('wt') ?? 0) });
  riding = true;
  ui.showRide();
}

function end() {
  riding = false;
  const counts = q.get('counts'), best = { seconds: 598.3, watts: 214, riderKg: 74, bikeKg: 8.2, parts: new Array<number>(20).fill(598.3 / 20) };
  const laps = q.has('laps') ? Array.from({ length: Number(q.get('laps')) }, (_, i) => 598 + ((i * 37) % 61)) : [];
  ui.showSummary({
    seconds: Math.max(s.t, Number(q.get('time') ?? 1926)), metres: Math.max(s.distance, 15806), avgPower: 187.4, maxPower: 612, avgHeartRate: q.get('hr') === '0' ? null : 144.2, avgCadence: 87.6, ascent: 74.3, laps,
    best: counts === '' ? best : null, short: counts === 'short', saved: counts !== null, ridden: counts === null ? null : counts === 'keys' ? 'keyboard' : { rides: 6, metres: 43_210, seconds: 5190, since: '2026-12-27' },
  });
}

const speedUp = Number(q.get('speed') ?? 1);
let last = performance.now();
let worst = 0;
function frame(now: number) {
  step(now, Math.min(0.1, (now - last) / 1000) * speedUp);
  last = now;
  requestAnimationFrame(frame);
}
function step(now: number, dt: number) {
  if (together) ui.showFriends(friends());
  if (look.on) { look.s = route.wrap(look.s + look.v * dt); ui.updateExplore(look.s); }
  if (riding) {
    const lapS = route.wrap(s.from + s.distance);
    const grade = route.grade(lapS);
    const plan = workout && workoutAt(workout, s.wt);
    const power = Number(q.get('power') ?? 0) || Math.max(0, (plan?.target ?? 190 + grade * 1500) + Math.sin(now / 170) * 9);
    const speed = 9.1 - grade * 60;
    if (!s.paused) {
      s.t += dt; s.wt += dt; s.distance += speed * dt;
      const lap = 1 + Math.floor(s.distance / route.length);
      if (lap > s.lap) { const seconds = s.t - s.lapStart; s.lastLap = { seconds, watts: 201, parts: new Array<number>(20).fill(seconds / 20) }; s.lapStart = s.t; s.lap = lap; }
    }
    const ghost = settings.ghostLap === null ? null : route.data.ghost[settings.ghostLap]!;
    const ghostAt = ghost && ghostDistance(ghost, route.length, s.t) + Number(q.get('at') ?? 0);
    const state: RideState = {
      speed, power, cadence: 88 + Math.sin(now / 900) * 2, heartRate: q.get('hr') === '0' ? null : 142 + Math.sin(now / 5000) * 6, grade,
      elevation: route.elevation(lapS), distance: s.distance, lapS, lap: s.lap, lapTime: s.t - s.lapStart, riding: s.t + Number(q.get('ridden') ?? 0), lastLap: s.lastLap, race: { from: s.from, metres: s.distance % route.length, back: false, returns: false, counted: true }, stop: null, offer: null,
      ghostGap: ghostAt === null ? null : (s.distance - ghostAt) / 8.6, ghostLapS: ghostAt === null ? null : route.wrap(ghostAt),
      street: streets.filter(([from]) => from <= route.wrap(s.distance)).at(-1)?.[1] ?? '', mode: plan?.target != null ? 'target' : 'hills', erg: null,
      workout: plan && workout ? { workout, t: s.wt, index: plan.index, target: plan.target, left: plan.left, done: plan.done } : null, paused: s.paused,
      rep: 85, draft: q.has('group') ? (q.get('group') === 'lead' ? 0.02 : 0.34) : 0, saved: 47,
      training: q.has('group') ? { name: PLANS.tempo.name, team: 'topteam', now: planAt(PLANS.tempo, 930 + s.t), watts: 185, leads: q.get('group') === 'lead', gap: 0 } : null,
    };
    const a = performance.now();
    ui.update(state);
    worst = Math.max(worst, performance.now() - a);
  }
}
requestAnimationFrame(frame);
Object.assign(window, { ui, bench: { state: s,
  // Rides on by some seconds at once, for a tab in the background where frames do not run.
  run: (seconds: number) => { for (let t = 0; t < seconds; t += 0.1) step(performance.now(), 0.1); },
  worst: () => worst, resetWorst: () => { worst = 0; } } });

// ---- A stand-in for the scene: low sun, pines both sides, a road up the middle.
const canvas = document.createElement('canvas');
document.getElementById('game')!.append(canvas);
function paint() {
  const w = (canvas.width = innerWidth), hh = (canvas.height = innerHeight), c = canvas.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bright = q.get('bg') === 'bright';
  const sky = c.createLinearGradient(0, 0, 0, hh * 0.6);
  sky.addColorStop(0, bright ? '#dfeaf2' : '#6d8fae'); sky.addColorStop(1, bright ? '#fffbe9' : '#f3cf96');
  c.fillStyle = sky; c.fillRect(0, 0, w, hh);
  c.fillStyle = bright ? '#cbbf8a' : '#5d5b34'; c.fillRect(0, hh * 0.55, w, hh);
  c.fillStyle = bright ? '#d8d2c6' : '#6b655e';
  c.beginPath(); c.moveTo(w * 0.485, hh * 0.55); c.lineTo(w * 0.515, hh * 0.55); c.lineTo(w * 0.86, hh); c.lineTo(w * 0.14, hh); c.fill();
  for (let i = 0; i < 260; i++) {
    const near = (i / 260) ** 2, side = rnd() < 0.5 ? -1 : 1;
    const x = w / 2 + side * w * (0.03 + near * 0.32 + rnd() * 0.5), base = hh * (0.55 + near * 0.35), tall = hh * (0.18 + near * 0.9), tw = 2 + near * w * 0.02;
    if (bright && i % 2) continue;
    c.fillStyle = `hsl(${22 + rnd() * 10} ${30 + rnd() * 25}% ${18 + rnd() * 26}%)`; c.fillRect(x, base - tall, tw, tall);
    c.fillStyle = `hsl(${95 + rnd() * 40} 24% ${9 + rnd() * 13}%)`;
    for (let k = 0; k < 7; k++) { c.beginPath(); c.ellipse(x + (rnd() - 0.5) * tw * 9, base - tall * (0.6 + rnd() * 0.45), tw * (2 + rnd() * 3), tw * (0.8 + rnd()), 0, 0, 7); c.fill(); }
  }
  c.fillStyle = bright ? '#fff6d8' : '#e9b56a';
  for (let i = 0; i < 40; i++) { const y = 0.57 + rnd() * 0.42; c.globalAlpha = 0.25; c.fillRect(w * rnd(), hh * y, w * 0.2 * y, 2 + 14 * (y - 0.55)); }
  c.globalAlpha = 1;
}
paint();
addEventListener('resize', paint);

// ---- Starting state
ui.setStrava({
  off: { running: false, configured: false, connected: false }, unconfigured: { running: true, configured: false, connected: false },
  disconnected: { running: true, configured: true, connected: false }, connected: { running: true, configured: true, connected: true, athlete: 'Test Rider' },
}[q.get('strava') ?? 'off']!);
if (q.has('workout') || q.has('long')) {
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  const files = new DataTransfer();
  files.items.add(new File([zwo], 'over-unders.zwo'));
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await wait(50);
}
const screen = q.get('screen') ?? 'start';
if (q.has('left')) ui.showUnfinished({ ...(q.get('left') === 'ruda' ? { map: 'ruda' } : {}), started: Date.now() - 52 * 60_000, metres: 21_340, seconds: 2495, keys: q.get('left') === 'keys' });
if (screen === 'start') {
  const load = () => {
    const f = Math.min(1, (performance.now() - started) / 2500);
    ui.setLoading(f, f === 1);
    if (f < 1) requestAnimationFrame(load);
  };
  load();
} else {
  ui.setLoading(1, true);
  ui.setTrainer('connected', 'KICKR CORE 5E21', 'FTMS');
  if (q.get('hr') !== '0') ui.setHeartRateName('TICKR 77A0');
  if (screen === 'ride') begin(); else end();
}
export {};
