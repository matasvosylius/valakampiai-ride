import './style.css';
import './home.css';
import { TOUCH } from './gestures';
import { TEAM_NAMES, WHO, type Team, type Who } from '../ride/road-users';
import { failed, loaded, loading } from '../loading/loader';
import { changeMap, inAddress, MAP, MAPS } from '../maps';
import type { Route } from '../ride/route';
import type { TrainerState } from '../trainer/types';
import { onPhone } from '../world/device';
import type { Workout } from '../workouts/parse';
import { LEAST, MOST } from '../ride/erg';
import { cancelled, clamp, clock, dayTime, describe, h, icon, lasts, message, minutes, svg, type Child } from './dom';
import { Aim, Bunched, PlanBar, RecentWatts, ZoneBar, type Way } from './gauge';
import { LAP } from '../board/ridden';
import { FastestLaps, totals as ridesSoFar } from './board';
import { FriendsCard } from './friends';
import { LoopDrawing, Marker, lapNews, wayNews, workoutChart } from './loop';
import { Panels, type Tool } from './panels';
import { Pins, type Place } from './pins';
import type { MapPlace, MapView, RideState, Settings, Shown, Sign, StravaStatus, Summary, Talk, Together, UiActions, UiApi, Unfinished } from './types';

type Screen = 'start' | 'explore' | 'ride' | 'summary' | 'flight';

/** Travelling speeds while looking around the loop, m/s. */
const PACES = [{ v: 8.4, name: 'Riding pace' }, { v: 34, name: '4× faster' }, { v: 100, name: '12× faster' }];

const FIGURES: Record<Who, string> = { own: 'White bike', vest: 'Black vest', white: 'White jersey', violet: 'Violet bike', teal: 'Woman in teal' };

/** A piece of text that is only written when its number changes. */
class Readout {
  readonly el: HTMLElement;
  private readonly text = document.createTextNode('–');
  private key: number | null = null;
  constructor(className: string, private format: (key: number) => string) {
    this.el = h('b', { className }, this.text);
  }
  set(key: number | null) {
    if (key === this.key) return;
    this.key = key;
    this.text.data = key === null ? '–' : this.format(key);
  }
}

/** Our sign: the loop's own outline, and a dot where rides start. The same as in public/icon.svg. */
const mark = (map = MAP) => (map.outline ? svg('svg', { viewBox: '10 -7 380 380', class: 'mark far', 'aria-hidden': 'true' }, svg('path', { d: map.outline })) : svg('svg', { viewBox: '0 0 64 64', class: 'mark', 'aria-hidden': 'true' },
  svg('path', { 'stroke-dasharray': '132.79 16.40', 'stroke-dashoffset': '-81.48', d: 'M16.1 10.0C18.6 8.6 22.4 7.8 25.4 8.0C28.4 8.2 31.3 10.0 34.3 11.2C37.2 12.4 40.4 13.6 43.1 15.1C45.7 16.6 48.7 17.8 50.1 20.3C51.5 22.7 51.0 26.6 51.6 29.7C52.1 32.9 52.9 36.0 53.4 39.2C53.8 42.3 54.9 45.8 54.3 48.6C53.6 51.4 51.5 55.2 49.4 55.8C47.3 56.5 44.2 53.7 41.6 52.2C38.9 50.8 36.4 48.6 33.6 47.2C30.8 45.7 27.7 44.3 24.7 43.6C21.7 42.9 17.7 44.4 15.6 43.0C13.4 41.6 12.7 38.0 11.8 35.1C10.8 32.2 10.0 28.9 9.8 25.7C9.6 22.6 9.4 18.9 10.4 16.3C11.5 13.6 13.6 11.3 16.1 10.0Z' }), svg('circle', { cx: '51.1', cy: '54.7', r: '5.6' })));

/** Phones and tablets: there is no keyboard to name. */

/** A link to another page, which never takes the game away. */
const out = (href: string, label: string) => h('a', { href, target: '_blank', rel: 'noreferrer' }, label);
const privacy = () => out('/privacy.html', 'Privacy');

const cell = (className: string, value: Readout, label: Child) => h('div', { className: `cell ${className}` }, value.el, h('span', {}, label));


export class Ui implements UiApi {
  private readonly settings: Settings;
  private readonly loop: LoopDrawing;
  /** The same for the small map of a ride, which can have the road of another map on it. */
  private small: LoopDrawing;
  private screen: Screen = 'start';

  private trainer: { state: TrainerState; name: string; note: string } = { state: 'idle', name: '', note: '' };
  private onKeyboard = false;
  private heartRateName: string | null = null;
  private loaded = false;
  private map: MapView | null = null;
  private strava: StravaStatus = { running: false, configured: false, connected: false };
  private workout: Workout | null = null;
  private workoutFile: File | null = null;
  /** Watts to hold all the way, for whoever has no file. */
  private steady: number | null = null;
  private kept = false; // the file of the finished ride was saved or uploaded
  private saved = false; // it is on the rider's own list in the game
  /** A ride from before to go on with, and whether the rider would rather start a new one. */
  private unfinished: Unfinished | null = null;
  private anew = false;
  private uploading = false;
  private uploadedTo: string | null = null;

  private startAt = 0;
  private at = 0; // where the view is while looking around
  private pace = 0;
  private pick = 1; // chosen entry of PACES
  private atKey = NaN;
  private readonly panels = new Panels();
  private readonly fastest = new FastestLaps((on, riders, laps) => {
    const b = this.board?.button;
    if (!b) return;
    b.hidden = !on && !this.fastest.any;
    // Both need the site's database.
    this.shared = on;
    this.renderFriends();
    const km = Math.round((laps * LAP) / 1000);
    this.start.where.textContent = riders ? `${MAP.where} · ${riders.toLocaleString('en')} ${riders === 1 ? 'person' : 'people'} rode ${km.toLocaleString('en')} km` : MAP.where;
    this.fitMap();
  });
  private board: Tool | null = null;
  private friends: FriendsCard | null = null;
  private readonly figures: HTMLElement[] = [];
  private company: Tool | null = null;
  private shared = false;
  /** Whom the rider could start beside just now. */
  private besideWhom: string | null = null;
  private readonly pins: Pins;
  private readonly start: ReturnType<Ui['buildStart']>;
  private readonly look: ReturnType<Ui['buildLook']>;
  private readonly hud: ReturnType<Ui['buildHud']>;
  private readonly band: ReturnType<Ui['buildBand']>;
  private readonly summary: ReturnType<Ui['buildSummary']>;
  private readonly toasts = h('div', { className: 'toasts' });
  private readonly skip = h('p', { className: 'skip', hidden: true }, TOUCH ? 'Tap to skip' : 'Click or press a key to skip');

  // Ride display state
  private paused = false;
  private bandMode: 'paused' | 'finish' | 'leave' | null = null;
  private nextSlow = 0;
  private readonly recent = new RecentWatts();
  private readonly aim = new Aim();
  private street = '';
  private riderKey = NaN;
  private ghostKey = NaN;
  private gapSign = NaN;
  private lapSeen = 0;
  private shownWorkout: Workout | null = null;
  private shownInterval = NaN;
  private lastState: RideState | null = null;

  constructor(
    root: HTMLElement, private readonly route: Route, private readonly streets: [number, string][],
    private readonly actions: UiActions, settings: Settings, places: MapPlace[] = [],
  ) {
    this.settings = { ...settings };
    if (this.settings.ghostLap !== null && route.data.ghost.length && !route.data.ghost[this.settings.ghostLap]) this.settings.ghostLap = null;
    this.loop = this.small = new LoopDrawing(route, streets);
    this.pins = new Pins(route, [...places.map((p): Place => ({ name: p.name, e: p.at[0], n: p.at[1], kind: p.kind })), ...(places.some((p) => p.kind === 'village') ? [] : this.streetPlaces())], (s) => this.setStart(s)); // where whole villages have room, streets would only crowd them
    this.start = this.buildStart();
    this.look = this.buildLook();
    this.hud = this.buildHud();
    this.band = this.buildBand();
    this.summary = this.buildSummary();
    const card = this.friends = new FriendsCard(actions, [this.hud.map.box, this.hud.profile.box], (s, [onMap, onProfile]) => this.place(s, onMap, onProfile), (now) => {
      const before = this.besideWhom;
      this.besideWhom = now?.beside ?? null;
      this.renderFriends(now);
      if (before !== this.besideWhom) this.renderStart();
    }, this.buildWho(true), [this.buildTalk('talk'), this.buildTalk('talk-paused')], privacy());
    this.company!.panel.querySelector('.body')!.append(...card.body);
    this.hud.place.append(card.beside);
    this.band.el.append(card.paused);
    this.renderFriends(null);
    root.append(h('div', { className: 'ui' }, this.start.el, this.look.el, card.signs, this.hud.el, this.summary.el, this.band.el, this.skip, this.toasts));
    // Messages stand below whatever is in the middle just now.
    const middle = this.hud.el.querySelector<HTMLElement>('.middle')!;
    new ResizeObserver(() => this.toasts.style.setProperty('--under', `${middle.offsetHeight ? middle.offsetTop + middle.offsetHeight : 0}px`)).observe(middle);
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (k === 's') this.actions.sprint(false); if (k === 'v') this.actions.talk(false); });
    addEventListener('blur', () => this.actions.sprint(false));
    // A file dropped beside the target would otherwise replace the page and lose the ride.
    const hasFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    addEventListener('dragover', (e) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      if (this.screen === 'start') { this.panels.show('workout'); this.start.drop.classList.add('over'); }
    });
    addEventListener('dragleave', (e) => { if (!e.relatedTarget) this.start.drop.classList.remove('over'); });
    addEventListener('drop', (e) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      this.start.drop.classList.remove('over');
      const file = e.dataTransfer?.files[0];
      if (file && this.screen === 'start') void this.openWorkout(file);
    });
    // Cards change size with their messages, and the map keeps clear of them.
    const fit = () => this.fitMap();
    new ResizeObserver(fit).observe(this.start.card);
    addEventListener('resize', fit);
    this.setStart(MAP.home);
    this.renderStart();
    this.renderWorkout();
    this.renderStrava();
    this.showStart();
  }

  // ---------------------------------------------------------------- Start

  /** Each street once, labelled at the middle of its longest stretch. The stretch across the start line counts as one. */
  private streetPlaces(): Place[] {
    const L = this.route.length, runs = this.loop.sections.map((s) => ({ ...s }));
    const last = runs.at(-1);
    if (!this.route.open && runs.length > 1 && last && last.name === runs[0]!.name) { runs[0]!.from = last.from - L; runs.pop(); }
    const best = new Map<string, (typeof runs)[number]>();
    for (const r of runs) { const b = best.get(r.name); if (!b || r.to - r.from > b.to - b.from) best.set(r.name, r); }
    return [...best.values()].map((r) => {
      const p = this.route.at((r.from + r.to) / 2), from = this.route.wrap(r.from);
      return { name: r.name, e: p.x, n: p.n, kind: 'street', hint: `Start where ${r.name} begins, at ${this.km(from)} km`, go: () => this.setStart(from) };
    });
  }

  /** Which road to ride. Each is a page of its own. */
  private buildMaps() {
    return h('nav', { className: 'maps', attrs: { 'aria-label': 'Choose a map' } }, ...Object.values(MAPS).map((m) => {
      const a = h('a', { href: `/?${inAddress(m.id) || 'map=valakampiai'}`, onclick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); changeMap(m.id); } }, h('i', { className: 'badge' }, mark(m)), h('span', {}, h('b', {}, m.name), h('small', {}, `${m.place} · ${m.km} km`)), m.id === MAP.id ? icon('check') : '');
      if (m.id === MAP.id) a.setAttribute('aria-current', 'page');
      return a;
    }));
  }

  private buildStart() {
    const { data, open } = this.route, [low, high] = this.loop.range, where = h('p', {}, MAP.where);

    // ---- the trainer: the one thing a rider has to do before riding
    const connect = h('button', { className: 'dark', type: 'button', onclick: () => void this.connectTrainer() }, 'Connect trainer');
    const keyboard = h('button', { className: 'quiet', type: 'button', onclick: () => void this.chooseKeyboard() }, 'Use the keyboard instead');
    const connectError = h('p', { className: 'problem', attrs: { role: 'alert' } });
    const chooseText = h('span');
    const choose = h('div', { className: 'choose' },
      h('div', { className: 'device' }, h('i', { className: 'tile' }, icon('trainer')), h('p', {}, h('strong', {}, 'Trainer'), chooseText), connect), connectError, keyboard);
    const deviceName = h('strong'), deviceState = h('span'), deviceTile = h('i', { className: 'tile' }, icon('trainer'));
    const change = h('button', { className: 'secondary', type: 'button', onclick: () => void this.connectTrainer() });
    const chosen = h('div', { className: 'device' }, deviceTile, h('p', {}, deviceName, deviceState), change);
    const changeError = h('p', { className: 'problem', attrs: { role: 'alert' } });

    // ---- the loop, and where to begin
    const profile = this.loop.profile(), flag = new Marker('line'), flagDot = new Marker('rider');
    profile.box.append(flag.el, flagDot.el);
    this.scrub(profile.box, 'Starting point', (u) => this.setStart(this.loop.placeAt(u)), () => this.startAt);
    const place = h('b'), street = h('span'), height = h('dd');
    const figure = (label: string, value: HTMLElement) => h('div', {}, h('dt', {}, label), value);
    const goText = h('span', {}, 'Start ride'), go = h('button', { className: 'primary go', type: 'button', onclick: () => this.begin(!!this.besideWhom) }, goText, icon('go'));
    const alone = h('button', { className: 'quiet', type: 'button', hidden: true, onclick: () => this.begin(false) }, 'Start from the place on the map instead');
    const tour = h('button', { className: 'secondary', type: 'button', title: `Look around the ${open ? 'way' : 'loop'} from the road before you ride`, onclick: () => void this.showExplore() }, icon('preview'), h('span', {}, 'Preview'));
    const goNote = h('p', { className: 'note', id: 'go-note' });
    // ---- a ride that was cut off comes first, and the usual card only if they want a new one
    const began = h('dd'), far = h('dd'), long = h('dd');
    const resume = h('button', { className: 'primary', type: 'button', onclick: () => void this.resume() }), finish = h('button', { className: 'secondary', type: 'button', onclick: () => void this.actions.takeUp(true) }, 'Finish and save');
    const swap = h('button', { className: 'quiet', type: 'button', onclick: () => { this.anew = !this.anew; this.renderStart(); } });
    const left = h('div', { className: 'left' }, h('p', { className: 'from' }, h('i'), 'Your last ride isn’t finished'), h('dl', { className: 'figures' }, figure('Started', began), figure('Distance', far), figure('Time', long)), h('div', { className: 'choices' }, resume, finish));
    go.setAttribute('aria-describedby', 'go-note');
    const gear = h('div', { className: 'gear' }, choose, chosen, changeError);
    const card = h('section', { className: 'card trip', attrs: { 'aria-label': 'Your ride' } },
      h('header', {}, h('i', { className: 'badge big' }, mark()), h('div', {}, h('h1', {}, data.name), where)), left,
      h('p', { className: 'from' }, h('i'), street, place),
      h('dl', { className: 'figures' }, figure(open ? 'One way' : 'One lap', h('dd', {}, `${(this.route.lap / 1000).toFixed(2)} km`)), figure('Climbing', h('dd', {}, `${Math.round(this.loop.climb())} m`)), figure('Start height', height)),
      profile.box, h('p', { className: 'axis' }, h('span', {}, 'Drag to choose the start'), h('span', {}, `${Math.round(low)} to ${Math.round(high)} m`)),
      gear,
      h('div', { className: 'launch' }, go, tour), alone, goNote, swap);

    // ---- everything that is optional, one button each
    this.panels.add('maps', 'maps', 'Maps', this.buildMaps());
    const strapName = h('strong', {}, 'Heart-rate strap'), strapState = h('span', {}, 'Optional');
    const strapButton = h('button', { className: 'dark', type: 'button', onclick: () => void this.connectStrap() }, 'Connect');
    const strapError = h('p', { className: 'problem', attrs: { role: 'alert' } });
    const strap = h('div', { className: 'device' }, h('p', {}, strapName, strapState), strapButton);
    const heart = this.panels.add('heart', 'heart', 'Heart rate', strap, strapError);

    const file = h('input', {
      type: 'file', accept: '.zwo,.erg,.mrc', className: 'unseen',
      onchange: () => { const f = file.files?.[0]; file.value = ''; if (f) void this.openWorkout(f); },
    });
    const drop = h('label', { className: 'drop' }, file,
      h('span', {}, 'Drop a workout here or ', h('u', {}, 'choose a file')),
      h('small', {}, '.zwo, .erg or .mrc. In TrainingPeaks, open the workout and choose Export.'));
    const watts = h('input', { type: 'number', inputMode: 'numeric', min: String(LEAST), max: String(MOST), step: '5', placeholder: 'e.g. 200' });
    const fits = () => watts.valueAsNumber >= LEAST && watts.valueAsNumber <= MOST;
    watts.oninput = () => { workoutError.textContent = ''; this.holdWatts(fits() ? Math.round(watts.valueAsNumber) : null); };
    watts.onchange = () => { if (!fits() && (watts.value || watts.validity.badInput)) { watts.value = ''; workoutError.textContent = `Between ${LEAST} and ${MOST} W, please.`; } };
    const simple = h('div', { className: 'group' },
      h('label', { className: 'field steady' }, h('span', {}, 'Or just hold'), h('span', { className: 'box' }, watts, h('small', {}, 'W'))),
      h('p', { className: 'note' }, `From the start, uphill and downhill. ${TOUCH ? 'Swipe up or down' : '↑ and ↓'} to change it while you ride.`));
    const workoutError = h('p', { className: 'problem', attrs: { role: 'alert' } });
    const workoutBox = h('div', { className: 'workout' });
    const work = this.panels.add('workout', 'workout', 'Workout', drop, simple, workoutBox, workoutError);
    const ghost = this.panels.add('ghost', 'ghost', 'Ghost', this.buildGhosts());
    ghost.button.hidden = !data.ghost.length;
    // Hidden until the list has answered.
    this.company = this.panels.add('friends', 'friends', 'Friends');
    this.company.button.hidden = true;
    this.board = this.panels.add('board', 'board', 'Leaderboard', ...this.fastest.body);
    this.board.button.hidden = true;
    this.board.button.addEventListener('click', () => void this.fastest.load());

    const stravaNote = h('p', { className: 'note' }), stravaConnect = h('button', { type: 'button', className: 'secondary', onclick: () => void this.connectStrava() }, 'Connect with Strava'), stravaLeave = h('button', { type: 'button', className: 'secondary', onclick: () => void this.leaveStrava() }, 'Disconnect Strava'), stravaProblem = h('p', { className: 'problem', attrs: { role: 'alert' } });
    // OpenStreetMap asks for its credit in a game's menu at least: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
    const credits = h('p', { className: 'credits note', id: 'credits' },
      'Map data © ', out('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors'),
      '. Tree heights: Meta and World Resources Institute, CC BY 4.0, source imagery © 2016 Maxar. Terrain: ', out('https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'Tilezen and its sources'),
      ...(MAP.id === 'valakampiai' ? [] : [', and Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved. Roads and buildings also from the ', out('https://docs.overturemaps.org/attribution/', 'Overture Maps Foundation')]),
      '. Textures and plants: ', out('https://polyhaven.com', 'Poly Haven'), ...(!MAP.party ? [] : ['. Voices of the two guys: computer-made with ', out('https://elevenlabs.io', 'elevenlabs.io')]), '. The view from above is painted from the same data. Land more than 2 km away is partly made up.');
    this.panels.add('settings', 'settings', 'Settings', this.buildWho(), this.buildNumbers(),
      this.slider('difficulty', 'Trainer difficulty', 'How much of each hill you feel in the pedals. Your speed always follows the real hill.', (v) => `${v}%`),
      this.slider('sound', 'Sound', 'Tyres, wind, birds and traffic. M switches it off and on while you ride.', (v) => (v ? `${v}%` : 'Off'), true),
      onPhone() ? '' : this.buildQuality(),
      h('div', { className: 'group' }, h('h3', {}, 'Strava'), stravaNote, stravaConnect, stravaLeave, stravaProblem), h('div', { className: 'group' }, h('h3', {}, 'Credits'), credits, h('p', { className: 'note' }, privacy())));

    // ---- the map's own buttons
    const tool = (image: 'plus' | 'minus' | 'tilt' | 'centre', label: string, run: (m: MapView) => void) => h('button', { type: 'button', title: label, attrs: { 'aria-label': label }, onclick: () => { if (this.map) run(this.map); } }, icon(image));
    const needle = h('i', { className: 'needle' }), north = h('button', { type: 'button', title: 'Turn north up', attrs: { 'aria-label': 'Turn north up' }, onclick: () => this.map?.north() }, needle);
    const tools = h('nav', { className: 'tools', attrs: { 'aria-label': 'Map' } },
      h('div', { className: 'card' }, north),
      h('div', { className: 'card' }, tool('plus', 'Zoom in', (m) => m.zoom(0.7)), tool('minus', 'Zoom out', (m) => m.zoom(1.4))),
      h('div', { className: 'card' }, tool('tilt', 'Change the angle', (m) => m.tilt()), tool('centre', `Show the whole ${this.route.open ? 'way' : 'loop'}`, (m) => m.recentre())));
    const foot = h('footer', { className: 'foot' }, h('p', { className: 'hint' }, 'Click the line to move the start'));

    return {
      el: h('main', { className: 'home day no-map', hidden: true }, this.pins.el, h('div', { className: 'options' }, this.panels.bar, this.panels.stack), card, tools, foot),
      card, where, tools, foot, choose, chooseText, connect, keyboard, connectError, gear, chosen, deviceName, deviceState, deviceTile, change, changeError,
      heart, work, ghost, strap, strapName, strapState, strapButton, strapError, go, goText, alone, goNote, began, far, long, resume, finish, swap,
      drop, file, simple, watts, workoutBox, workoutError, profile, flag, flagDot, place, street, height, tour, needle, stravaNote, stravaConnect, stravaLeave, stravaProblem,
    };
  }

  /** The picture of the loop from above, once it is there. */
  attachMap(map: MapView) {
    this.map = map;
    this.start.el.classList.remove('no-map');
    map.onPick = (s) => this.setStart(s);
    map.onMove = () => { if (this.screen !== 'start') return; this.pins.update(); this.start.needle.style.transform = `rotate(${map.bearing.toFixed(1)}deg)`; };
    this.pins.attach(map);
    this.fitMap();
  }

  /** Tell the map which part of the window the cards leave free. */
  private fitMap() {
    if (!this.map || this.screen !== 'start' || !this.start.card.offsetParent) return;
    const card = this.start.card.getBoundingClientRect(), bar = this.panels.bar.getBoundingClientRect(), tools = this.start.tools.getBoundingClientRect(), wide = innerWidth > 760;
    const beside = { left: card.right, top: bar.bottom, right: tools.left, bottom: this.start.foot.getBoundingClientRect().top || innerHeight - 24 }, above = { left: 0, top: bar.bottom, right: tools.left, bottom: card.top };
    // Seen from half-way up, a loop is about a third wider than it is high. In a tall window it has more room above the card than beside it.
    const room = (f: typeof above) => Math.min(f.right - f.left, (f.bottom - f.top) * 1.35);
    this.map.setFree(wide && room(beside) >= room(above) ? beside : above);
    this.pins.avoid([this.start.card, this.panels.bar, this.start.foot, ...this.start.tools.children].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0));
  }

  /** Start, or say what is still missing. */
  private begin(beside: boolean) {
    if (this.trainer.state === 'connected') { this.actions.start(this.startAt, beside); return; }
    const s = this.start;
    if (this.trainer.state === 'reconnecting') { s.changeError.textContent = 'Wait until the trainer is connected again.'; return; }
    // On a phone, and wherever a web page has no Bluetooth, there is nothing to choose.
    if (TOUCH || !this.canConnect) { void this.chooseKeyboard().then(() => { if (this.onKeyboard) this.actions.start(this.startAt, beside); }); return; }
    s.connectError.textContent = 'Connect your trainer first, or use the keyboard.';
    s.connect.focus();
  }

  /** Goes on with the ride from before, on a trainer once that is connected again. The browser lets a page do that only after a click, so this click does both. */
  private async resume() {
    if (this.unfinished?.map) { changeMap(this.unfinished.map); return; }
    if (this.trainer.state === 'reconnecting') { this.start.changeError.textContent = 'Wait until the trainer is connected again.'; return; }
    if (this.trainer.state !== 'connected') await (this.canConnect && !this.unfinished?.keys ? this.connectTrainer() : this.chooseKeyboard());
    if (this.trainer.state === 'connected') await this.actions.takeUp(false);
  }

  private change(patch: Partial<Settings>) {
    Object.assign(this.settings, patch);
    this.actions.settingsChanged({ ...this.settings });
  }

  private radios<T>(name: string, legend: string, className: string, options: { value: T; body: Child[] }[], current: T, pick: (v: T) => void) {
    return h('fieldset', { className: `group ${className}` }, h('legend', {}, legend),
      h('div', { className: 'radios' }, ...options.map((o) => h('label', {},
        h('input', { type: 'radio', name, value: String(o.value), className: 'unseen', checked: o.value === current, onchange: () => pick(o.value) }),
        h('span', {}, ...o.body)))));
  }

  private buildGhosts() {
    return this.radios<number | null>('ghost', 'Ride against one of your July laps', 'ghosts', [
      ...this.route.data.ghost.map((g, i) => ({ value: i, body: [h('b', {}, clock(g.time)), h('small', {}, `${Math.round(g.avgPower)} W`)] })),
      { value: null, body: [h('small', {}, 'No ghost')] },
    ], this.settings.ghostLap, (ghostLap) => { this.change({ ghostLap }); this.renderStart(); });
  }

  /** Whom to ride as: in Settings, and once more where friends join, in one row. A choice in one place shows in the other. */
  private buildWho(row = false) {
    // dev/rider.ts draws the pictures side by side in this order.
    const options = WHO.map((value, i) => {
      const picture = h('i');
      picture.style.backgroundPositionX = `${i * 100 / (WHO.length - 1)}%`;
      return { value, body: [picture, h('small', {}, FIGURES[value])] };
    });
    const all = this.radios<Who>(row ? 'who-joins' : 'who', 'Ride as', row ? 'who row' : 'who', options, this.settings.rideAs, (rideAs) => {
      this.change({ rideAs });
      for (const f of this.figures) f.querySelectorAll('input').forEach((input) => { input.checked = input.value === rideAs; });
    });
    all.append(h('p', { className: 'note' }, row ? 'Your friends see you like this.' : 'Friends in the same ride see you like this.'));
    this.figures.push(all);
    return all;
  }

  /** Whether to hear friends and to talk to them. The ride with them says which one is chosen. */
  private buildTalk(name: string) {
    return this.radios<Talk>(name, 'Voice chat', 'talk', [{ value: 'none', body: ['Off'] }, { value: 'listen', body: ['Listen only'] }, { value: 'push', body: ['Push to talk'] }, { value: 'open', body: ['Always on'] }], 'listen', (how) => this.actions.chooseTalk(how));
  }

  private buildQuality() {
    return this.radios<Settings['quality']>('quality', 'Graphics', 'quality', [
      { value: 'high', body: ['High'] }, { value: 'medium', body: ['Medium'] }, { value: 'low', body: ['Low'] },
    ], this.settings.quality, (quality) => this.change({ quality }));
  }

  private buildNumbers() {
    const problem = h('p', { className: 'problem', attrs: { role: 'alert' } });
    const field = (key: 'riderKg' | 'bikeKg' | 'ftp', label: string, unit: string, lo: number, hi: number, step: string) => {
      const input = h('input', { type: 'number', inputMode: 'decimal', min: String(lo), max: String(hi), step, value: String(this.settings[key]) });
      input.onchange = () => {
        const v = input.valueAsNumber;
        if (!(v >= lo && v <= hi)) {
          input.value = String(this.settings[key]);
          problem.textContent = `${label} must be between ${lo} and ${hi} ${unit}. It is still ${this.settings[key]} ${unit}.`;
          return;
        }
        problem.textContent = '';
        this.change({ [key]: v });
        // Workout targets are a share of FTP, so the file has to be read again.
        if (key === 'ftp' && this.workoutFile) void this.openWorkout(this.workoutFile);
      };
      return h('label', { className: 'field' }, h('span', {}, label), h('span', { className: 'box' }, input, h('small', {}, unit)));
    };
    return h('div', { className: 'group' },
      h('div', { className: 'fields' },
        field('riderKg', 'Your weight', 'kg', 30, 200, '0.1'),
        field('bikeKg', 'Bike weight', 'kg', 3, 40, '0.1'),
        field('ftp', 'FTP', 'W', 50, 600, '1')),
      problem);
  }

  /** A slider from 0 to 100 %. `live`: the change counts while the thumb still moves. */
  private slider(key: 'difficulty' | 'sound', label: string, hint: string, text: (v: number) => string, live = false) {
    const value = h('output', {}, text(Math.round(this.settings[key] * 100)));
    const input = h('input', { type: 'range', id: key, min: '0', max: '100', step: '5' });
    input.value = String(Math.round(this.settings[key] * 100));
    const paint = () => { input.style.setProperty('--at', `${input.value}%`); value.textContent = text(Number(input.value)); };
    const save = () => this.change({ [key]: Number(input.value) / 100 });
    input.oninput = () => { paint(); if (live) save(); };
    input.onchange = save;
    paint();
    return h('div', { className: 'group slider' }, h('label', { htmlFor: key }, label, value), input, h('small', {}, hint));
  }

  private km(s: number) { return ((s - this.route.from) / 1000).toFixed(2); }

  private setStart(s: number) {
    // Close to the line means the line itself. Nobody sets off right at the end of a way that is no loop.
    this.startAt = this.route.open ? Math.round(clamp(s, this.route.from, this.route.to - 50)) : s < 15 || s > this.route.length - 15 ? 0 : Math.round(s);
    const { place, street, height, flag, flagDot, profile } = this.start, name = this.loop.streetAt(this.startAt), p = this.route.at(this.startAt);
    // The place itself is on the flag. Here it says how far it is to the line where every lap begins.
    // Past the start line of a way with two ends there is only the finish line to come.
    const { open } = this.route, line = open && this.startAt > MAP.line + 5 ? open[1] : MAP.line, ahead = this.route.ahead(this.startAt, line), what = line === MAP.line ? 'line' : 'finish';
    place.textContent = ahead < 0 ? 'past the finish' : ahead < 5 ? `at the ${what}` : `${ahead > 990 ? `${(ahead / 1000).toFixed(1)} km` : `${Math.round(ahead / 10) * 10} m`} to the ${what}`;
    street.textContent = `Start on ${name}`;
    height.textContent = `${Math.round(p.z)} m`;
    flag.move(this.loop.share(this.startAt), 0);
    flagDot.move(this.loop.share(this.startAt), this.loop.profileY(p.z));
    profile.box.setAttribute('aria-valuenow', String(this.startAt));
    profile.box.setAttribute('aria-valuetext', `${this.km(this.startAt)} km, ${name}`);
    this.pins.setStart(this.startAt, `Start · ${this.km(this.startAt)} km`);
    if (this.look) this.renderStart();
  }

  /** Let a drawing be clicked, dragged and moved with the arrow keys. `go` gets a share of the lap, 0..1. */
  private scrub(box: HTMLElement, label: string, go: (u: number) => void, now: () => number, share?: (e: PointerEvent, r: DOMRect) => number) {
    const { from, to, open } = this.route, L = to - from;
    box.classList.add('scrub');
    if (!share) for (const [k, v] of Object.entries({ role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': String(Math.round(from)), 'aria-valuemax': String(Math.round(to)) })) box.setAttribute(k, v);
    const move = (e: PointerEvent) => {
      const r = box.getBoundingClientRect();
      go(share ? share(e, r) : clamp((e.clientX - r.left) / r.width, 0, 0.99999));
    };
    box.addEventListener('pointerdown', (e) => { if (e.button) return; box.setPointerCapture(e.pointerId); move(e); });
    box.addEventListener('pointermove', (e) => { if (box.hasPointerCapture(e.pointerId)) move(e); });
    if (!share) box.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -25, ArrowDown: -25, ArrowRight: 25, ArrowUp: 25, PageDown: -250, PageUp: 250 }[e.key];
      if (step === undefined && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      e.stopPropagation();
      const next = now() + step! * (e.shiftKey ? 10 : 1) - from;
      go(e.key === 'Home' ? 0 : e.key === 'End' ? 0.99999 : open ? clamp(next / L, 0, 0.99999) : ((next % L) + L) % L / L);
    });
  }

  // ---------------------------------------------------------------- Looking around the loop

  private buildLook() {
    const map = this.loop.map(MAP.line), profile = this.loop.profile();
    const dots = { map: new Marker('rider'), line: new Marker('line'), profile: new Marker('rider') };
    map.box.append(dots.map.el);
    profile.box.append(dots.line.el, dots.profile.el);
    const go = (s: number) => this.jumpTo(s);
    this.scrub(map.box, 'Map', (u) => go(this.loop.placeAt(u)), () => this.at, (e, r) => this.loop.share(this.loop.nearest((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)));
    this.scrub(profile.box, `Place on the ${this.route.open ? 'way' : 'loop'}`, (u) => go(this.loop.placeAt(u)), () => this.at);

    const km = h('b', { className: 'v-big' }), street = h('strong'), slope = h('span');
    const play = h('button', { type: 'button', className: 'secondary play', onclick: (e) => { if (e.detail) play.blur(); this.setPace(this.pace ? 0 : PACES[this.pick]!.v); } }, 'Play');
    const paces = this.radios('pace', 'Preview speed', 'paces', PACES.map((p, i) => ({ value: i, body: [p.name] })), this.pick, (i) => { this.pick = i; this.setPace(PACES[i]!.v); });
    const ride = h('button', {
      type: 'button', className: 'primary',
      onclick: () => {
        this.setPace(0);
        this.setStart(this.at);
        if (this.trainer.state === 'connected') this.actions.start(this.startAt); else void this.leaveExplore().then(() => this.begin(false));
      },
    }, 'Start here');
    const back = h('button', { type: 'button', className: 'secondary', onclick: () => void this.leaveExplore() }, 'Back to map');

    const el = h('main', { className: 'look day', hidden: true },
      h('section', { className: 'plate chart-map', attrs: { 'aria-label': 'Map' } }, map.box, h('p', { className: 'note' }, 'Click the map to go there. Drag the picture to look around.')),
      h('section', { className: 'plate reel', attrs: { 'aria-label': 'Preview' } },
        h('div', { className: 'where' }, h('p', { className: 'cell' }, km, h('span', {}, 'km')), h('p', { className: 'spot' }, street, slope)),
        h('div', { className: 'transport' }, play, paces),
        h('div', { className: 'choice' }, back, ride),
        h('div', { className: 'track' }, profile.box, this.loop.streetNames())));
    return { el, map, profile, dots, km, street, slope, play, ride };
  }

  private async showExplore() {
    this.at = this.startAt;
    this.atKey = NaN;
    await this.actions.explore(true, this.at);
    this.show('explore');
    this.setPace(0);
    this.updateExplore(this.at);
    this.look.play.focus({ preventScroll: true });
  }

  private async leaveExplore() {
    if (this.screen !== 'explore') return;
    this.setPace(0);
    await this.actions.explore(false, this.at);
    this.showStart();
    this.start.tour.focus({ preventScroll: true });
  }

  private jumpTo(s: number) {
    this.at = this.route.within(s);
    this.actions.exploreTo(this.at);
    this.updateExplore(this.at);
  }

  private setPace(v: number) {
    this.pace = v;
    this.look.play.textContent = v ? 'Stop' : 'Play';
    this.actions.explorePace(v);
  }

  updateExplore(s: number) {
    if (this.screen !== 'explore') return;
    this.at = s;
    const key = Math.round(s);
    if (key === this.atKey) return;
    this.atKey = key;
    const { dots, map, profile, km, street, slope } = this.look, name = this.loop.streetAt(s), grade = Math.round(this.route.grade(s) * 1000) / 10;
    dots.line.move(this.place(s, dots.map, dots.profile), 0);
    km.textContent = this.km(s);
    slope.textContent = `${Math.round(this.route.elevation(s))} m high, ${Math.abs(grade) < 0.3 ? 'flat' : `${Math.abs(grade).toFixed(1)}% ${grade > 0 ? 'up' : 'down'}`}`;
    if (street.textContent !== name) { street.textContent = name; map.setStreet(name); profile.setStreet(name); }
    profile.box.setAttribute('aria-valuenow', String(key));
    profile.box.setAttribute('aria-valuetext', `${this.km(s)} km, ${name}`);
  }

  private get canConnect() { return !!navigator.bluetooth; }

  private renderStart() {
    const s = this.start;
    const { state, name, note } = this.trainer;
    const ready = state === 'connected';
    const busy = state === 'connecting';
    const known = ready || state === 'reconnecting';

    s.choose.hidden = known;
    s.chosen.hidden = !known;
    // Where a web page has no Bluetooth (every iPhone, and Safari), the trainer and the strap are left out altogether.
    s.gear.hidden = !this.canConnect;
    s.chooseText.textContent = busy ? 'Looking for it…' : 'Not connected';
    s.connect.disabled = busy;
    s.connect.textContent = busy ? 'Connecting…' : 'Connect trainer';
    s.keyboard.disabled = busy;
    s.keyboard.textContent = TOUCH ? 'Ride without a trainer' : 'Use the keyboard instead';

    s.deviceName.textContent = this.onKeyboard ? (TOUCH ? 'No trainer' : 'Keyboard') : name || 'Trainer';
    s.deviceState.textContent = !ready ? 'Connection lost. Reconnecting…'
      : this.onKeyboard ? (TOUCH ? 'Swipe up or down to change your power' : 'Arrow keys change your power, hold S to sprint')
      : note ? `Connected, ${note}` : 'Connected';
    s.deviceTile.className = ready ? 'tile on' : 'tile';
    s.change.textContent = this.onKeyboard ? 'Connect trainer' : 'Change';
    if (ready) s.changeError.textContent = '';

    s.heart.button.hidden = !this.canConnect;
    s.strapName.textContent = this.heartRateName ?? 'Heart-rate strap';
    s.strapState.textContent = this.heartRateName ? 'Connected' : 'Optional';
    s.strapButton.textContent = this.heartRateName ? 'Change' : 'Connect';
    s.strapButton.className = this.heartRateName ? 'secondary' : 'dark';
    s.heart.dot.hidden = !this.heartRateName;
    s.work.dot.hidden = !this.workout && this.steady === null;
    const lap = this.settings.ghostLap === null ? null : this.route.data.ghost[this.settings.ghostLap];
    s.ghost.label.textContent = lap ? `Ghost ${clock(lap.time)}` : 'No ghost';

    const u = this.unfinished, waits = !!u && !this.anew;
    s.card.classList.toggle('waits', waits);
    // The trainer shows itself only when there is something to say or to choose.
    s.card.classList.toggle('tried', known || !!s.connectError.textContent);
    s.swap.hidden = !u;
    s.swap.textContent = waits ? 'Start a new ride instead' : 'Back to your unfinished ride';
    s.resume.disabled = busy;
    s.finish.hidden = !!u?.map;
    s.resume.textContent = busy ? 'Connecting…' : u?.map ? `Continue in ${MAPS[u.map].short}` : 'Continue your ride';
    if (u) { s.began.textContent = dayTime(u.started); s.far.textContent = `${this.km(u.metres)} km`; s.long.textContent = clock(u.seconds); }

    s.goText.textContent = this.besideWhom ? `Start beside ${this.besideWhom}` : 'Start ride';
    s.alone.hidden = !this.besideWhom || waits;
    s.el.inert = !this.loaded;
    this.look.ride.textContent = ready ? 'Ride from here' : 'Start here';
    s.goNote.hidden = !ready && this.canConnect;
    s.goNote.textContent = !this.canConnect ? `${TOUCH ? '' : 'You ride with the keyboard. '}For a smart trainer, open this page in Chrome or Edge on a computer.`
      : TOUCH ? 'While you ride, tap to wave and swipe right for a pee break.' : 'While you ride, all keys are shown at the bottom.';
  }

  /** The button for riding with friends: how many are here, or that an invitation waits. */
  private renderFriends(now?: Together | null) {
    const c = this.company;
    if (!c || !this.friends) return;
    c.button.hidden = !this.shared && !now && !this.friends.waiting;
    if (now === undefined) return;
    const n = now?.friends.length ?? 0, text = n ? `Friends (${n})` : 'Friends';
    if (c.label.textContent !== text) c.label.textContent = text;
    c.dot.hidden = !now;
  }

  /** The button that was pressed is gone once a device is connected, so focus moves on to the next step. */
  private focusNextStep() {
    if (this.screen !== 'start') return;
    this.start.go.focus();
  }

  private async connectTrainer() {
    const before = { ...this.trainer };
    this.start.connectError.textContent = '';
    this.trainer = { ...before, state: 'connecting' };
    this.renderStart();
    this.renderNotice();
    try {
      await this.actions.connectTrainer();
      this.onKeyboard = false;
      this.trainer.state = 'connected';
      this.renderStart();
      this.focusNextStep();
    } catch (e) {
      // Whatever was connected before the attempt still is, unless the caller has said otherwise since.
      if (this.trainer.state === 'connecting') this.trainer = before.state === 'connecting' ? { ...before, state: 'idle' } : before;
      const text = cancelled(e) ? 'No trainer chosen. If yours was not listed, turn the pedals to wake it and close other training apps.'
        : message(e, 'The trainer did not connect. Turn the pedals to wake it, then try again.');
      if (this.screen === 'start' && this.trainer.state !== 'connected') this.start.connectError.textContent = text;
      else this.toast(text, 'error');
      this.renderStart();
    }
    this.renderNotice();
  }

  private async chooseKeyboard() {
    this.start.connectError.textContent = '';
    try {
      await this.actions.useKeyboard();
      this.onKeyboard = true;
      this.trainer.state = 'connected';
      this.renderStart();
      this.focusNextStep();
    } catch (e) {
      this.start.connectError.textContent = message(e, 'The keyboard ride did not start. Reload the page and try again.');
    }
  }

  private async connectStrap() {
    const { strapButton, strapError } = this.start;
    strapError.textContent = '';
    strapButton.disabled = true;
    strapButton.textContent = 'Connecting…';
    try {
      await this.actions.connectHeartRate();
    } catch (e) {
      strapError.textContent = cancelled(e) ? 'No strap chosen. If yours was not listed, wear it with damp contacts and try again.'
        : message(e, 'The strap did not connect. Check that you are wearing it, then try again.');
    }
    strapButton.disabled = false;
    this.renderStart();
  }

  private async openWorkout(file: File) {
    this.start.workoutError.textContent = '';
    try {
      this.workout = await this.actions.loadWorkout(file);
      this.workoutFile = file;
      // One or the other.
      this.start.watts.value = '';
      this.holdWatts(null);
      this.renderWorkout();
    } catch (e) {
      this.start.workoutError.textContent = message(e, 'This file could not be read. Export the workout again and try once more.');
    }
  }

  private holdWatts(watts: number | null) {
    if (watts === this.steady) return;
    this.steady = watts;
    this.actions.holdWatts(watts);
    this.renderWorkout();
  }

  private renderWorkout() {
    const w = this.workout;
    const { workoutBox, drop, simple, file, work } = this.start;
    work.dot.hidden = !w && this.steady === null;
    work.label.textContent = this.steady === null ? 'Workout' : `Hold ${this.steady} W`;
    drop.hidden = simple.hidden = !!w;
    workoutBox.hidden = !w;
    if (!w) { workoutBox.replaceChildren(); return; }
    const chart = workoutChart(w, this.settings.ftp);
    const ftp = h('small', { className: 'ftp-label' }, `FTP ${this.settings.ftp} W`);
    ftp.style.top = `${chart.ftpShare * 100}%`;
    chart.box.append(ftp);
    const remove = h('button', {
      className: 'quiet', type: 'button',
      onclick: () => { this.workout = null; this.workoutFile = null; this.actions.clearWorkout(); this.renderWorkout(); file.focus(); },
    }, 'Remove');
    workoutBox.replaceChildren(
      h('div', { className: 'device' },
        h('p', {}, h('strong', { title: w.name }, w.name),
          h('span', {}, `${minutes(w.duration)}, ${w.segments.length} ${w.segments.length === 1 ? 'interval' : 'intervals'}`)),
        remove),
      chart.box);
  }

  // ---------------------------------------------------------------- Ride

  private buildHud() {
    const tenth = (k: number) => (k / 10).toFixed(1);
    const whole = (k: number) => String(k);
    const r = {
      power: new Readout('v-power', whole),
      average: new Readout('', whole),
      cadence: new Readout('', whole),
      heart: new Readout('', whole),
      speed: new Readout('v-big', tenth),
      grade: new Readout('', (k) => (k > 0 ? `+${tenth(k)}` : k < 0 ? `−${tenth(-k)}` : '0.0')),
      lapTime: new Readout('v-mid', clock),
      gap: new Readout('v-small', (k) => (Math.abs(k) < 60 ? `${Math.abs(k)} s` : clock(Math.abs(k)))),
      riding: new Readout('', clock),
      distance: new Readout('', (k) => (k / 100).toFixed(2)),
      lap: new Readout('', (k) => (this.route.open ? 'this way' : `lap ${k}`)),
      target: new Readout('v-mid', whole),
      left: new Readout('v-mid', clock),
      rep: new Readout('', whole),
      need: new Readout('v-mid', whole),
      block: new Readout('v-mid', clock),
      erg: new Readout('v-small', whole),
    };
    // After a mouse click the button gives up focus, so that Space pauses instead of pressing it again.
    const pressed = (run: () => void) => (e: MouseEvent) => { if (e.detail) (e.currentTarget as HTMLElement).blur(); run(); };
    /** A key with what it does. It can be clicked as well, and on a phone it is simply a button. */
    const key = (cap: string | null, label: Child, title: string, run: () => void, className = '') => h('button', { type: 'button', title, className, onclick: pressed(run) }, cap && h('kbd', {}, cap), h('span', {}, label));
    /** Goes on for as long as it is held down. */
    const held = (cap: string, label: string, watts: number) => {
      let timer = 0;
      const stop = () => clearInterval(timer), b = h('button', { type: 'button', title: `${label}, hold to go on`, onclick: (e) => { if (!e.detail) this.actions.nudge(watts); } }, h('kbd', {}, cap), h('span', {}, label));
      b.addEventListener('pointerdown', () => { stop(); this.actions.nudge(watts); timer = window.setInterval(() => this.actions.nudge(watts), 160); });
      for (const kind of ['pointerup', 'pointerleave', 'pointercancel', 'blur'] as const) b.addEventListener(kind, stop);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('pointerup', () => b.blur());
      return b;
    };

    const map = this.loop.map(MAP.line);
    const profile = this.loop.profile();
    const dots = {
      mapGhost: new Marker('ghost'), mapRider: new Marker('rider'),
      line: new Marker('line'), profileGhost: new Marker('ghost'), profileRider: new Marker('rider'),
    };
    map.box.append(dots.mapGhost.el, dots.mapRider.el);
    profile.box.append(dots.line.el, dots.profileGhost.el, dots.profileRider.el);

    // ---- top left: how hard, how fast
    const zones = new ZoneBar(), way = h('i', { className: 'way-to' }), wind = h('p', { className: 'wind', hidden: true });
    const heartCell = cell('', r.heart, 'bpm');
    // The watts the trainer holds, only while it does. A phone changes them with a finger.
    const ergWhose = document.createTextNode('Hold');
    const erg = h('div', { className: 'erg', hidden: true, title: 'ERG mode: the trainer holds these watts' }, h('span', {}, ergWhose), r.erg.el, h('span', {}, 'W'), ...(TOUCH ? [] : [held('−', 'Fewer watts', -10), held('+', 'More watts', 10)]));

    const next = h('p', { className: 'next' });
    const chartSlot = h('div', { className: 'chart-slot' });
    const targetLabel = document.createTextNode('');
    const free = h('b', { className: 'v-mid' }, 'Free');
    const targetCell = h('div', { className: 'cell' }, r.target.el, free, h('span', {}, targetLabel));
    const leftCell = cell('', r.left, 'left');
    const progress = new Marker('line');
    const strip = h('div', { className: 'strip', hidden: true }, chartSlot, targetCell, leftCell, next);

    const effort = h('section', { className: 'plate effort', attrs: { 'aria-label': 'Effort' } },
      h('div', { className: 'main' }, h('div', { className: 'watts', title: 'Your watts, the mean of the last 3 seconds' }, r.power.el, h('span', {}, way, 'W')), h('div', { className: 'speed' }, r.speed.el, h('span', {}, 'km/h'))),
      h('div', { className: 'cell average', title: 'The mean of your watts on this ride so far' }, h('span', {}, 'Average'), r.average.el, h('span', {}, 'W')), erg, zones.el, h('div', { className: 'side' }, zones.name, cell('', r.cadence, 'rpm'), heartCell, cell('', r.grade, '%')), wind, strip);

    // ---- top right: where on the loop, and how long it takes
    const gapLabel = document.createTextNode('');
    const gapCell = h('div', { className: 'cell gap', title: 'The ghost' }, h('i', { className: 'ring' }), r.gap.el, h('span', {}, gapLabel));
    const repCell = cell('rep', r.rep, 'rep');
    const rivalPlace = h('b'), rivalText = document.createTextNode(''), rival = h('p', { className: 'rival', hidden: true, title: this.route.open ? 'This time against the fastest ones' : 'This lap against the fastest laps' }, rivalPlace, h('span', {}, rivalText));
    const doneLap = h('span'), doneTime = h('b', { className: 'v-mid' }), doneWatts = h('span'), note = h('p', { className: 'note-of' }), done = h('div', { className: 'lap-done', hidden: true, attrs: { role: 'status' } }, h('p', {}, doneLap, doneTime, doneWatts), note);
    const caption = h('p', { className: 'near-what' }), near = h('ol', { className: 'near' }), around = h('div', { className: 'around', hidden: true }, caption, near);
    const lapLine = h('p', { className: 'lap-line', hidden: true, attrs: { role: 'status' } });
    const swap = () => { const o = this.lastState?.other; if (o) this.actions.askRoad(!o.picked); };
    const otherWhat = h('b'), otherWhere = h('span'), otherRoad = h('button', { type: 'button', className: 'other-road', hidden: true, onclick: pressed(swap) }, otherWhat, otherWhere);
    map.box.addEventListener('click', swap);
    const place = h('section', { className: 'plate place', attrs: { 'aria-label': 'Map and lap' } }, map.box,
      h('div', { className: 'laps-now' }, cell('', r.lapTime, r.lap.el), gapCell, h('div', { className: 'far' }, cell('total', r.riding, 'total'), cell('', r.distance, 'km'), repCell),
        TOUCH ? h('button', { type: 'button', className: 'hold', title: 'Pause', attrs: { 'aria-label': 'Pause the ride' }, onclick: () => this.setPaused(true) }) : ''), otherRoad, lapLine, done, rival, around);

    // ---- bottom right: the road
    const street = h('p', { className: 'street' });
    const road = h('section', { className: 'plate road', attrs: { 'aria-label': 'Road' } }, street, profile.box);

    // ---- top middle: the training with others, or a group that can be joined
    const task = h('p', { className: 'task' }), state = h('p', { className: 'state' }), hint = h('i', { className: 'hint-to' }), plan = new PlanBar(), bunched = new Bunched();
    const training = h('section', { className: 'plate company', hidden: true, attrs: { 'aria-label': 'Training together' } },
      h('div', { className: 'numbers' }, task, r.block.el, h('div', { className: 'cell need' }, r.need.el, h('span', {}, 'W'), hint)),
      plan.el, h('div', { className: 'foot-line' }, state, bunched.el, key('L', 'Leave', 'Leave the group and ride on alone', () => this.actions.leaveGroup(), 'leave')));
    const offerWho = h('p', { className: 'task' }), offerWhat = h('p', { className: 'what' }), offerWhere = h('p', { className: 'state' }), joinText = document.createTextNode('Join');
    const join = key('J', joinText, 'Ride along with this group', () => this.actions.joinGroup(), 'join');
    // The teams at the bus stop. Each row is a button; 1, 2 and 3 do the same.
    const stopHead = h('p', { className: 'who' }), stopState = h('p', { className: 'state' });
    const rows = [0, 1, 2].map((i) => {
      const name = h('b', { className: 'team' }), what = h('span', { className: 'what' }), watts = document.createTextNode(''), most = h('small'), bar = new PlanBar();
      const el = h('button', { type: 'button', className: 'row', onclick: pressed(() => this.pickTeam(i)) }, h('kbd', {}, String(i + 1)), h('span', { className: 'team-of' }, name, what), bar.el, h('span', { className: 'watts-of' }, watts, most));
      return { el, name, what, watts, most, bar };
    });
    const pullText = document.createTextNode('Pull in');
    const pull = key('→', pullText, 'Stop at the bus stop and choose a team in peace', () => this.actions.pullIn(), 'join'), alone = key('←', 'Ride on alone', 'Back onto the road without a team', () => this.actions.rideOn());
    const stop = h('section', { className: 'plate company stop', hidden: true, attrs: { 'aria-label': 'Teams at the bus stop' } }, h('div', { className: 'head' }, h('div', {}, stopHead, stopState), pull, alone), ...rows.map((q) => q.el));
    // Two roads ahead: one row for each, on the side it lies on, with the arrow that takes it.
    const forkHead = h('p', { className: 'who' }, 'Choose your road'), forkState = h('p', { className: 'state' });
    const roads = (['left', 'right'] as const).map((side) => {
      const name = h('b', { className: 'team' }), what = h('span', { className: 'what' });
      const el = h('button', { type: 'button', className: 'row', onclick: pressed(() => this.actions.takeRoad(side)) }, h('kbd', {}, side === 'left' ? '←' : '→'), h('span', { className: 'team-of' }, name, what));
      return { side, el, name, what };
    });
    const fork = h('section', { className: 'plate company stop fork', hidden: true, attrs: { 'aria-label': 'Two roads ahead' } }, h('div', { className: 'head' }, forkHead, forkState), h('div', { className: 'roads' }, ...roads.map((r) => r.el)));
    const offer = h('section', { className: 'plate company offer', hidden: true, attrs: { 'aria-label': 'A group to join' } }, h('div', {}, offerWho, offerWhat, offerWhere), join);

    // ---- the bottom row: every key and what it does
    const power = h('div', { className: 'power', hidden: true }, held('↓', '−10 W', -10), held('↑', '10 W', 10), this.sprinter());
    const ergText = document.createTextNode(''), ergKey = key('E', ergText, 'ERG mode: the trainer holds the watts you choose, whatever the hill', () => this.actions.toggleErg());
    // The line folds up by itself. A phone shows none of it (see gestures.ts), only once how to do without.
    const keys: HTMLElement = h('nav', { className: 'keys', attrs: { 'aria-label': 'Keys' } }, power, ergKey,
      key('→', 'Bus stop', 'Pull in at the bus stop, where the teams wait', () => this.actions.pullIn()),
      key('W', 'Wave', 'Wave to the cyclists nearby. A click on one of them does it too.', () => this.actions.greet()),
      key('T', 'Turn round', this.route.open ? 'Turn round and ride back' : 'Turn round and ride the loop the other way', () => this.actions.turnRound()),
      key('F', 'Farmer’s Blow', 'Clear the nose towards the verge', () => this.actions.blow()),
      key('B', 'Pee break', 'A pee break by the trees', () => this.actions.takeBreak()),
      key('C', 'View', 'Change the view', () => this.actions.nextCamera()),
      key('M', 'Sound', 'Sound on or off', () => this.actions.mute()),
      key('Space', 'Pause', 'Pause the ride', () => this.setPaused(true)),
      key('H', 'Keys', 'Show or hide the keys', () => this.foldKeys(), 'fold'));

    const how = h('p', { className: 'how', hidden: true });
    const notice = h('p', { className: 'notice', hidden: true, attrs: { role: 'alert' } });
    const el = h('div', { className: 'hud', hidden: true }, effort, h('div', { className: 'middle' }, notice, fork, training, stop, offer), place, road, TOUCH ? how : keys);

    return { el, place, lapLine, otherRoad, otherWhat, otherWhere, r, map, profile, dots, zones, way, wind, rival, rivalPlace, rivalText, done, doneLap, doneTime, doneWatts, note, around, caption, near, gapCell, gapLabel, heartCell, repCell, street, strip, chartSlot, targetLabel, free, leftCell, next, progress, notice,
      fork, forkState, roads, training, task, state, hint, plan, bunched, offer, offerWho, offerWhat, offerWhere, join, joinText, stop, stopHead, stopState, rows, pull, pullText, alone, power, erg, ergWhose, ergKey, ergText, keys, how, chart: null as ReturnType<typeof workoutChart> | null };
  }

  private setPaused(paused: boolean) {
    this.paused = paused;
    this.actions.sprint(false);
    this.actions.setPaused(paused);
    this.renderBand(paused ? 'paused' : null);
  }

  private askFinish() {
    this.paused = true;
    this.actions.setPaused(true);
    this.renderBand('finish');
  }

  update(state: RideState) {
    if (this.screen !== 'ride') return;
    const now = performance.now();
    const { r, dots } = this.hud;
    this.lastState = state;

    if (state.paused !== this.paused) this.paused = state.paused;
    if (!this.paused && this.bandMode) this.renderBand(null);
    else if (this.paused && !this.bandMode) this.renderBand('paused');

    this.recent.add(now, state.power);

    // Live numbers change four times a second: faster cannot be read, and flickers.
    if (now >= this.nextSlow) {
      this.nextSlow = now + 250;
      const watts = Math.round(this.recent.mean(now));
      r.power.set(watts);
      r.average.set(Math.round(state.average));
      r.cadence.set(Math.round(state.cadence));
      r.heart.set(state.heartRate === null ? null : Math.round(state.heartRate));
      this.hud.heartCell.hidden = state.heartRate === null && !this.heartRateName;
      r.speed.set(Math.round(state.speed * 36));
      r.grade.set(Math.round(state.grade * 1000) || 0);
      this.updateCompany(state, watts, now);
      this.updateFork(state.fork);
      this.updateOther(state.other);
      this.updateRival(state);
    }

    r.lapTime.set(Math.floor(state.lapTime));
    const { race } = state, { lap: length } = this.route, news = race.left == null ? lapNews(state.lap, state.lapTime, race.metres, length, race.returns, race.ahead) : wayNews(state.lapTime, race.metres, length, race.left, { ...race, on: !!state.fork && [state.fork.left, state.fork.right].some((r) => r.other && r.picked) }, !TOUCH);
    if (this.hud.lapLine.textContent !== news) { this.hud.lapLine.textContent = news; this.hud.lapLine.hidden = !news; }
    r.lap.set(state.lap);
    r.riding.set(Math.floor(state.riding));
    r.distance.set(Math.floor(state.distance / 10));
    r.rep.set(state.rep);
    if (state.lap !== this.lapSeen) {
      if (state.lap === this.lapSeen + 1) { this.fastest.lapped(state); this.updateRival(state); }
      if (this.lapSeen) void this.fastest.load();
      this.lapSeen = state.lap;
    }

    const gap = state.ghostGap === null ? null : Math.round(state.ghostGap) || 0;
    r.gap.set(gap);
    const sign = gap === null ? 2 : Math.sign(gap);
    if (sign !== this.gapSign) {
      this.gapSign = sign;
      this.hud.gapCell.hidden = gap === null;
      this.hud.gapLabel.data = sign > 0 ? 'ahead' : sign < 0 ? 'behind' : 'level';
    }

    // Half a metre is less than a pixel on the map.
    const riderKey = Math.round(state.lapS * 2);
    if (riderKey !== this.riderKey) {
      this.riderKey = riderKey;
      const at = this.place(state.lapS, dots.mapRider, dots.profileRider);
      dots.line.move(at, 0);
    }
    const ghostKey = state.ghostLapS === null ? -1 : Math.round(state.ghostLapS * 2);
    if (ghostKey !== this.ghostKey) {
      this.ghostKey = ghostKey;
      dots.mapGhost.show(ghostKey >= 0);
      dots.profileGhost.show(ghostKey >= 0);
      if (state.ghostLapS !== null) this.place(state.ghostLapS, dots.mapGhost, dots.profileGhost);
    }

    if (state.street !== this.street) {
      this.street = state.street;
      this.hud.street.textContent = state.street;
      this.hud.map.setStreet(state.street);
      this.hud.profile.setStreet(state.street);
    }

    this.updateErg(state.erg, !!state.training);
    this.updateWorkout(state.workout, state.erg);
  }

  /** The watts the trainer holds for the rider, or null, and whether they are those of a team. */
  private updateErg(watts: number | null, team: boolean) {
    const { r, erg, ergWhose, ergText } = this.hud, label = watts !== null ? 'Back to hills' : team ? 'Team’s watts (ERG)' : 'Hold watts (ERG)', whose = team ? 'Team' : 'Hold';
    r.erg.set(watts);
    erg.hidden = watts === null;
    if (ergWhose.data !== whose) ergWhose.data = whose;
    if (ergText.data !== label) ergText.data = label;
  }

  /** How the last lap did, or this one so far, against the riders around it and their own best. */
  private updateRival(state: RideState) {
    const { hud } = this, t = this.fastest.tell(state, this.route.lap, this.onKeyboard), put = (el: HTMLElement | Text, text: string) => { if (el.textContent !== text) el.textContent = text; };
    hud.done.hidden = !t?.done;
    // A phone has room for one line, and nobody needs a list of themselves.
    hud.around.hidden = TOUCH || !t?.lines.length;
    hud.rival.hidden = !t?.text || !hud.around.hidden;
    if (!t) return;
    if (t.done) { put(hud.doneLap, t.done.lap); put(hud.doneTime, t.done.time); put(hud.doneWatts, t.done.watts); put(hud.note, t.note); hud.note.classList.toggle('better', t.better); }
    hud.rival.classList.toggle('fresh', !!t.done);
    put(hud.rivalPlace, t.place);
    put(hud.rivalText, t.text);
    if (hud.around.hidden) return;
    put(hud.caption, t.caption);
    while (hud.near.children.length > t.lines.length) hud.near.lastElementChild!.remove();
    while (hud.near.children.length < t.lines.length) hud.near.append(h('li', {}, h('span'), h('b'), h('span')));
    t.lines.forEach((l, i) => {
      const li = hud.near.children[i] as HTMLElement, [place, name, what] = [...li.children] as [HTMLElement, HTMLElement, HTMLElement];
      if (li.className !== l.who) li.className = l.who;
      put(place, l.place === null ? '' : String(l.place)); put(name, l.name); put(what, l.what);
    });
  }

  /** The training with a group, or the group that could be joined, and what the shelter is worth. */
  private updateCompany({ training: t, offer: o, stop: b, draft, saved, workout, erg, speed, paused }: RideState, watts: number, now: number) {
    const { hud } = this, { r } = hud, put = (el: { textContent: string | null }, text: string) => { if (el.textContent !== text) el.textContent = text; };
    const sheltered = draft > 0.08, people = (n: number) => (n === 1 ? '1 rider' : `${n} riders`), team = (q: Team | null) => (q ? TEAM_NAMES[q] : 'Another rider');
    // Their own workout comes first; nobody can hold two numbers at once.
    const own = !!workout && !workout.done, along = !!t && t.place !== 'meet' && t.place !== 'break', goal = own ? workout.target ?? erg : along ? t.need : erg;
    hud.zones.set(watts, this.settings.ftp, goal);
    // Whoever stands still is having a break.
    const way = this.aim.tell(now, watts, paused || speed < 1 ? null : goal, !this.onKeyboard && (erg !== null || own)), point = (el: HTMLElement, to: Way) => {
      if ((el.dataset.way ?? '') === to) return;
      el.dataset.way = to; el.title = to && (to === 'more' ? 'Push harder' : 'Ease off'); el.textContent = to && (to === 'more' ? '↑' : '↓');
    };
    point(hud.way, way);
    // In a training the same stands with the group.
    hud.wind.hidden = !sheltered || !!t;
    put(hud.wind, `Sheltered, saves ${Math.round(saved)} W`);
    hud.training.hidden = !t;
    hud.stop.hidden = !!t || !b;
    hud.offer.hidden = !!t || !!b || !o;
    if (t) {
      const { block, left, count, number } = t.now;
      const label = `${t.plan.name} with ${team(t.team)}`;
      if (hud.training.title !== label) { hud.training.title = label; hud.training.setAttribute('aria-label', label); }
      put(hud.task, count > 1 ? `${block.name} ${number}/${count}` : block.name);
      r.block.set(Math.ceil(left));
      r.need.set(t.need);
      point(hud.hint, own || !along ? '' : way);
      hud.training.dataset.place = t.place;
      put(hud.state, {
        meet: t.gap > 3 ? `${team(t.team)}: ${Math.round(t.gap)} m apart` : team(t.team), break: 'They wait for you',
        front: 'Your turn at the front', wheel: sheltered ? `On the wheel, saves ${Math.round(saved / 5) * 5} W` : 'On the wheel', behind: `Catch the wheel: ${Math.round(t.gap)} m`, ahead: `Riding away: ${Math.round(t.gap)} m`,
      }[t.place]);
      hud.plan.set(t.plan, t.clock);
      hud.bunched.set(t.others);
    } else if (b) {
      const stands = b.phase === 'stands' || b.phase === 'count', comes = b.phase === 'asked' || b.phase === 'in', count = Math.ceil(b.left), far = Math.max(0, Math.round(b.off / 5) * 5), mine = b.teams.find((q) => q.asked);
      hud.stop.dataset.phase = b.phase;
      hud.stop.classList.toggle('stands', stands);
      // A phone has little room: while riding up only a line with Pull in, and the teams with their training once the rider stands there.
      const slim = TOUCH && !stands;
      hud.stop.classList.toggle('slim', slim);
      if (slim && !b.reach && !comes) hud.stop.hidden = true;
      put(hud.stopHead, b.phase === 'count' ? (b.blocked ? 'Letting the traffic by' : mine ? `Rolling out in ${count}` : 'Off you go') : stands ? 'Ride with whom?' : b.teams.length === 1 ? (slim ? `A team${comes ? '' : ` in ${far} m`}` : 'A team at the bus stop') : slim ? `${b.teams.length} teams${comes ? '' : ` in ${far} m`}` : `${b.teams.length} teams at the bus stop`);
      put(hud.stopState, b.phase === 'count' ? (mine ? `With ${team(mine.team)}. Get ready to pedal.` : 'Start pedalling') : stands ? 'They set off with you' : comes ? 'You slow down by yourself' : `In ${far} m`);
      hud.pull.hidden = stands || b.phase === 'in' || (!b.reach && !comes);
      hud.alone.hidden = !stands;
      put(hud.pullText, comes ? 'Never mind' : 'Pull in');
      hud.pull.classList.toggle('asked', comes);
      hud.rows.forEach((row, i) => {
        const q = b.teams[i];
        row.el.hidden = !q || slim || (TOUCH && b.phase === 'count' && !q.asked);
        if (!q) return;
        put(row.name, team(q.team));
        // The chosen one says so in place of its training, so that the rows stay where they are.
        put(row.what, q.asked ? (stands ? 'Riding with you' : 'Rolls out with you') : `${q.plan.name}, ${lasts(q.minutes)}`);
        put(row.watts, `${q.watts} W`);
        put(row.most, q.most > q.watts * 1.15 ? `up to ${q.most}` : '');
        row.el.classList.toggle('asked', q.asked);
        row.el.setAttribute('aria-pressed', String(q.asked));
        row.bar.set(q.plan, 0);
      });
    } else if (o) {
      put(hud.offerWho, `${team(o.team)}, ${people(o.people)}`);
      const far = Math.round(Math.abs(o.off) / 5) * 5;
      put(hud.offerWhat, `${o.plan.name}, ${lasts(o.minutes)}, ${o.watts} W${o.most > o.watts * 1.15 ? `, up to ${o.most} W` : ''}`);
      put(hud.offerWhere, o.asked ? 'They roll out when you get there' : `${o.waits ? 'At the bus stop' : o.off < 0 ? 'Behind you' : 'Ahead of you'}${far ? `, ${far} m` : ''}`);
      put(hud.joinText, o.asked ? 'Never mind' : 'Join');
      hud.join.classList.toggle('asked', o.asked);
    }
  }

  /** What the display knows that the page with the other map can't. */
  handed(): Shown { return { keyboard: this.onKeyboard, folded: this.hud.keys.classList.contains('folded'), heart: this.heartRateName, watts: this.recent.handed(performance.now()) }; }
  /** The display of a ride that has just come over from another map: as it was there. */
  goOn({ keyboard, folded, heart, watts }: Shown) {
    this.onKeyboard = keyboard;
    this.heartRateName = heart;
    this.showRide();
    this.hud.how.hidden = true;
    if (folded) this.foldKeys(true);
    const now = performance.now();
    for (const [ago, w] of watts) this.recent.add(now - ago, w);
  }

  /** The two roads at the next fork. */
  private updateFork(f: RideState['fork']) {
    const { hud } = this, put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
    hud.fork.hidden = !f;
    if (!f) return;
    const far = f.metres >= 1000 ? `${(f.metres / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(f.metres / 10) * 10)} m`;
    put(hud.forkState, `In ${far}`);
    for (const { side, el, name, what } of hud.roads) {
      const r = f[side];
      put(name, r.name);
      put(what, r.way);
      el.classList.toggle('asked', r.picked);
      el.setAttribute('aria-pressed', String(r.picked));
    }
  }

  /** The line of keys: only a small cap with an H, or all of them. */
  private foldKeys(fold = !this.hud.keys.classList.contains('folded')) { clearTimeout(this.folding); this.hud.keys.classList.toggle('folded', fold); }
  private folding = 0;
  private telling = 0;

  /** Sprints for as long as it is held down. */
  private sprinter() {
    const b = h('button', { type: 'button', title: 'Hold to sprint', className: 'sprint' }, h('kbd', {}, 'S'), h('span', {}, 'Sprint'));
    b.addEventListener('pointerdown', () => this.actions.sprint(true));
    for (const kind of ['pointerup', 'pointerleave', 'pointercancel', 'blur'] as const) b.addEventListener(kind, () => this.actions.sprint(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('pointerup', () => b.blur());
    return b;
  }

  /** Yes to one of the teams at the stop; asked again, no. */
  private pickTeam(i: number) {
    const q = this.lastState?.stop?.teams[i];
    if (q) this.actions.pickTeam(q.asked ? null : i);
  }

  /** The small map shows the road of the other map as well, which the rider can choose. `own`: where the one of this map is a road of its own. */
  showOther(beside: [x: number, n: number][], own: [from: number, to: number]) {
    const { map } = this.hud, loop = this.small = new LoopDrawing(this.route, this.streets, beside), { box, setStreet } = loop.map(MAP.line, own);
    map.box.style.aspectRatio = box.style.aspectRatio;
    map.box.firstElementChild!.replaceWith(box.firstElementChild!);
    map.setStreet = setStreet;
    setStreet(this.street);
    this.riderKey = this.ghostKey = NaN;
  }

  /** The road that parts from theirs somewhere ahead: bright on the small map if they take it, else dim. */
  private updateOther(o: RideState['other']) {
    const { map: { box }, otherRoad, otherWhat, otherWhere } = this.hud, put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
    box.classList.toggle('two', !!o);
    box.classList.toggle('over', !!o?.picked);
    box.classList.toggle('instead', !!o?.instead);
    // Close to the fork there are two big buttons for it.
    otherRoad.hidden = !o || o.late || !this.hud.fork.hidden;
    if (!o) return;
    put(otherWhat, !o.picked ? `Switch to ${o.name}` : o.ends ? 'Finish there instead' : `Stay on ${MAP.name}`);
    put(otherWhere, `${o.picked ? 'You switch' : o.ends ? 'Your road ends' : o.meets ? 'The roads meet' : 'The roads part'} in ${o.metres >= 1000 ? `${(o.metres / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(o.metres / 10) * 10)} m`}`);
  }

  private place(s: number, onMap: Marker, onProfile: Marker): number {
    const p = this.route.at(s);
    const along = clamp(this.loop.share(this.route.wrap(s)), 0, 1);
    onMap.move(this.small.mapX(p.x), this.small.mapY(p.n));
    onProfile.move(along, this.loop.profileY(p.z));
    return along;
  }

  private updateWorkout(w: RideState['workout'], erg: number | null) {
    const { r, strip, chartSlot, free, targetLabel, leftCell, next, progress } = this.hud;
    const plan = w?.workout ?? null;
    if (plan !== this.shownWorkout) {
      this.shownWorkout = plan;
      this.shownInterval = NaN;
      strip.hidden = !plan;
      this.hud.chart = plan && workoutChart(plan, this.settings.ftp);
      if (this.hud.chart) {
        this.hud.chart.box.append(progress.el);
        chartSlot.replaceChildren(this.hud.chart.box);
      }
    }
    if (!w || !plan) return;
    progress.move(clamp(w.t / plan.duration, 0, 1), 0);
    r.left.set(Math.ceil(w.left));
    r.target.set(w.target === null ? null : Math.round(w.target));

    const interval = w.done ? -1 : w.index;
    if (interval !== this.shownInterval) {
      this.shownInterval = interval;
      this.hud.chart?.setNow(interval);
      strip.classList.toggle('done', w.done);
      leftCell.hidden = w.done;
      const following = plan.segments[w.index + 1];
      next.textContent = w.done ? 'Workout done. Keep riding, or finish.' : following ? `Next ${describe(following)}` : 'Last interval';
    }
    const hasTarget = w.target !== null, label = hasTarget ? 'target watts' : erg === null ? 'ride, hills on' : 'ride, your watts';
    if (label !== targetLabel.data) {
      r.target.el.hidden = !hasTarget;
      free.hidden = hasTarget;
      targetLabel.data = label;
    }
  }

  private renderNotice() {
    const { notice } = this.hud;
    const { state } = this.trainer;
    notice.hidden = state === 'connected';
    if (state === 'connecting') notice.replaceChildren('Connecting to the trainer…');
    if (state === 'reconnecting') notice.replaceChildren('Trainer connection lost. Reconnecting…');
    if (state === 'idle') {
      notice.replaceChildren('Trainer disconnected.',
        h('button', { type: 'button', onclick: () => void this.connectTrainer() }, 'Reconnect'));
    }
  }

  // ---------------------------------------------------------------- Pause and confirm

  private buildBand() {
    const title = h('h2', { id: 'band-title' });
    const text = h('p', { id: 'band-text' });
    const buttons = h('div', { className: 'buttons' });
    const el = h('div', {
      className: 'band', hidden: true,
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'band-title', 'aria-describedby': 'band-text' },
    }, h('div', {}, title, text), buttons);
    return { el, title, text, buttons };
  }

  private renderBand(mode: Ui['bandMode']) {
    if (mode === this.bandMode) return;
    this.bandMode = mode;
    const { el, title, text, buttons } = this.band;
    el.classList.toggle('day', mode === 'leave');
    this.hud.el.inert = this.summary.el.inert = mode !== null;
    el.hidden = mode === null;
    el.classList.toggle('stands', mode === 'paused');
    this.placeMic();
    if (!mode) return;
    const button = (className: string, label: string, run: () => void) => h('button', { type: 'button', className, onclick: run }, label);
    const s = this.lastState;
    if (mode === 'paused') {
      title.textContent = 'Paused';
      text.textContent = 'The clock and the ghost are waiting.';
      buttons.replaceChildren(
        button('primary', 'Resume ride', () => this.setPaused(false)),
        button('secondary', 'Finish ride', () => this.askFinish()));
    } else if (mode === 'finish') {
      title.textContent = 'Finish this ride?';
      text.textContent = `${s ? `You have ridden ${(s.distance / 1000).toFixed(2)} km in ${clock(s.riding)}. ` : ''}The game saves it by itself.`;
      buttons.replaceChildren(
        button('primary', 'Keep riding', () => this.setPaused(false)),
        button('secondary', 'Finish ride', () => { this.renderBand(null); this.actions.finish(); }));
    } else {
      const { saved } = this;
      title.textContent = saved ? 'Leave without the ride file?' : 'Leave without saving?';
      text.textContent = saved ? 'Your ride is saved in the game. Its file and pictures will be gone.' : 'This ride has not been saved or uploaded. It will be gone.';
      buttons.replaceChildren(
        button('primary', 'Go back', () => this.renderBand(null)),
        button('secondary', saved ? 'Leave' : 'Leave without saving', () => { this.renderBand(null); this.actions.newRide(); }));
    }
    buttons.querySelector('button')?.focus();
  }

  private onKey(e: KeyboardEvent) {
    // A Mac doesn't say that a key goes up while Cmd is held.
    if (e.metaKey || e.ctrlKey || e.altKey) { this.actions.talk(false); return; }
    if (e.repeat) return;
    // On every screen, also in a pause, but not while they type.
    if (e.key.toLowerCase() === 'v' && !(e.target instanceof HTMLInputElement && /^(text|number)$/.test(e.target.type))) { this.actions.talk(true); return; }
    if (this.bandMode) {
      if (e.key === 'Escape') { if (this.bandMode === 'leave') this.renderBand(null); else this.setPaused(false); }
      if (e.key === 'Tab') this.keepFocus(e);
      return;
    }
    if (this.screen === 'start') { if (e.key === 'Escape' && this.panels.isOpen) this.panels.close(true); return; }
    if (this.screen === 'explore') {
      const free = !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement);
      if (e.key === 'Escape') void this.leaveExplore();
      else if (e.key.toLowerCase() === 'm') this.actions.mute();
      else if (e.key === ' ' && free) { e.preventDefault(); this.setPace(this.pace ? 0 : PACES[this.pick]!.v); }
      else if (free && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); this.jumpTo(this.at + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 250 : 25)); }
      return;
    }
    if (this.screen !== 'ride') return;
    const onButton = e.target instanceof HTMLButtonElement;
    if (e.key === 'Escape' || (e.key === ' ' && !onButton)) { e.preventDefault(); this.setPaused(true); }
    else if (e.key === 'h' || e.key === 'H') this.foldKeys();
    else if (this.lastState?.fork && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); this.actions.takeRoad(e.key === 'ArrowLeft' ? 'left' : 'right'); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); this.actions.pullIn(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (this.lastState?.stop?.phase === 'asked') this.actions.pullIn(); else this.actions.rideOn(); }
    else if (e.key >= '1' && e.key <= '3') this.pickTeam(Number(e.key) - 1);
    else if (e.key.toLowerCase() === 'c') this.actions.nextCamera();
    else if (e.key.toLowerCase() === 's') this.actions.sprint(true);
    else if (e.key.toLowerCase() === 'e') this.actions.toggleErg();
    else if (e.key.toLowerCase() === 'w') this.actions.greet();
    else if (e.key.toLowerCase() === 't') this.actions.turnRound();
    else if (e.key.toLowerCase() === 'f') this.actions.blow();
    else if (e.key.toLowerCase() === 'b') this.actions.takeBreak();
    else if (e.key.toLowerCase() === 'j') this.actions.joinGroup();
    else if (e.key.toLowerCase() === 'l') this.actions.leaveGroup();
    else if (e.key.toLowerCase() === 'm') this.actions.mute();
  }

  /** Tab stays inside the open question. */
  private keepFocus(e: KeyboardEvent) {
    // Of a choice, Tab reaches what is chosen, and the arrows the rest.
    const all = [...this.band.el.querySelectorAll<HTMLElement>('.buttons button, input:checked, .mic')].filter((x) => x.offsetParent);
    const i = all.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
  }

  // ---------------------------------------------------------------- Summary

  private buildSummary() {
    const totals = h('dl', { className: 'totals' }), sum = h('p', { className: 'note', hidden: true });
    const laps = h('ol', { className: 'laps' }), where = h('p');
    const noLaps = h('p', { className: 'note' }, this.route.open ? `Not the whole way this time. From line to line it is ${(this.route.lap / 1000).toFixed(2)} km.` : `No full laps this time. One lap is ${(this.route.lap / 1000).toFixed(2)} km.`);
    const save = h('button', { type: 'button', className: 'primary wide', onclick: () => { this.actions.saveFit(); this.kept = true; } }, 'Save FIT file');

    const name = h('input', { type: 'text', maxLength: 120, autocomplete: 'off', oninput: () => this.renderStrava() });
    const field = h('label', { className: 'field' }, h('span', {}, 'Ride name'), h('span', { className: 'box' }, name));
    const why = h('p', { className: 'note', id: 'strava-why' });
    const upload = h('button', { type: 'button', className: 'secondary wide', onclick: () => void this.upload() });
    upload.setAttribute('aria-describedby', 'strava-why');
    const connect = h('button', { type: 'button', className: 'secondary wide', onclick: () => void this.connectStrava() }, 'Connect with Strava');
    const link = h('a', { target: '_blank', rel: 'noopener' }, 'View on Strava');
    const problem = h('p', { className: 'problem', attrs: { role: 'alert' } });
    const strava = h('div', { className: 'group' }, h('h2', {}, 'Strava'), field, connect, upload, why, link, problem);

    const shot = h('img', { className: 'big', alt: 'A picture from your ride' }), film = h('div', { className: 'film', attrs: { role: 'radiogroup', 'aria-label': 'Pictures from your ride' } });
    const what = h('span', { attrs: { role: 'status' } }), savePicture = h('button', { type: 'button', className: 'secondary', onclick: () => { if (this.chosen) this.actions.savePicture(this.chosen); } }, 'Save picture');
    const picture = h('div', { className: 'group shots', hidden: true }, h('h2', {}, 'Pictures'), shot, film, h('div', { className: 'pick' }, what, savePicture));

    const again = h('button', {
      type: 'button', className: 'secondary',
      onclick: () => (this.kept ? this.actions.newRide() : this.renderBand('leave')),
    }, 'Back to map');

    return {
      el: h('main', { className: 'sheet done day', hidden: true },
        h('section', { className: 'lead' }, h('header', {}, h('h1', {}, 'Ride finished'), where), this.fastest.asks.el, totals, sum, again),
        h('section', { className: 'options' },
          h('div', { className: 'group' }, h('h2', {}, this.route.open ? 'From line to line' : 'Laps'), laps, noLaps),
          this.fastest.after,
          h('div', { className: 'group' }, h('h2', {}, 'Ride file'), save,
            h('p', { className: 'note' }, 'Then add the file at ', out('https://www.strava.com/upload/select', 'Strava'), ', ', out('https://connect.garmin.com/app/import-data', 'Garmin Connect'),
              ' or ', out('https://app.trainingpeaks.com/', 'TrainingPeaks'), '.')),
          strava,
          picture)),
      where, totals, sum, shot, film, what, savePicture, picture, laps, noLaps, save, name, field, why, upload, connect, strava, link, problem, again,
    };
  }

  private renderStrava() {
    const { why, upload, connect, strava, link, field, name } = this.summary, { stravaNote, stravaConnect, stravaLeave } = this.start;
    const { running, configured, connected, athlete, online, site } = this.strava;
    const ready = running && configured, usable = ready && connected, sent = this.uploadedTo !== null;
    // Riders online have no terminal and no game folder. Where the game has no Strava app of its own, the file is the way, and nothing else is shown.
    const off = ready || !online ? null : site ? `Uploads to Strava work only at ${site}` : 'After a ride, save the FIT file and add it on Strava. The link is on the screen after the ride.';
    const ask = online ? ['Sends rides straight to your Strava. The game can only add rides, not read yours. ', privacy()] : null;
    stravaLeave.hidden = !(online && usable);
    stravaConnect.hidden = connect.hidden = !ready || connected;
    stravaNote.replaceChildren(...(off ? [off] : !running ? ['Not connected. To upload rides, open a terminal in the game folder and run: npm run strava']
      : !configured ? ['Not connected. The Strava helper has no ID and secret yet. docs/SETUP.md shows how to add them.']
      : !connected ? ask ?? ['Not connected. You choose after each ride whether to upload it.']
      : [`${athlete ? `Connected to ${athlete}'s account.` : 'Connected.'} You choose after each ride whether to upload it.`]));
    strava.hidden = !!off && !site;
    field.hidden = upload.hidden = !usable || sent;
    upload.textContent = this.uploading ? 'Uploading…' : 'Upload to Strava';
    upload.disabled = !usable || this.uploading || !name.value.trim();
    link.hidden = !sent;
    if (this.uploadedTo) link.href = this.uploadedTo;
    why.replaceChildren(...(sent ? [this.summary.picture.hidden ? 'Uploaded.' : 'Uploaded. To show the picture there, save it and add it to the ride.']
      : off ? [off]
      : !running ? ['The Strava helper is not running. Open a terminal in the game folder and run: npm run strava']
      : !configured ? ['The Strava helper has no ID and secret yet. Add them to .env.local in the game folder. docs/SETUP.md shows how.']
      : !connected ? ask ?? ['Connect your Strava account first. Nothing is uploaded until you press Upload.']
      : !name.value.trim() ? ['Give the ride a name first.']
      : [athlete ? `Uploads to ${athlete}'s account.` : 'Uploads to your connected account.']));
  }

  /** The same button stands in the settings and on the screen after a ride. */
  private async connectStrava() {
    const spots = [[this.summary.connect, this.summary.problem], [this.start.stravaConnect, this.start.stravaProblem]] as const;
    for (const [b, p] of spots) { p.textContent = ''; b.disabled = true; b.textContent = 'Connecting…'; }
    try { await this.actions.connectStrava(); } catch (e) {
      for (const [, p] of spots) p.textContent = message(e, 'Strava did not connect. Try again.');
    }
    for (const [b] of spots) { b.disabled = false; b.textContent = 'Connect with Strava'; }
  }

  private async leaveStrava() {
    const { stravaLeave: b, stravaProblem: p } = this.start;
    p.textContent = ''; b.disabled = true;
    try {
      const gone = await this.actions.disconnectStrava();
      if (gone) this.start.stravaNote.textContent = 'Disconnected. The game has deleted its connection to your Strava account.';
      else p.textContent = 'Disconnected here, but Strava did not confirm it. Remove the game at strava.com/settings/apps too.';
    } catch (e) { p.textContent = message(e, 'Strava could not be disconnected. Try again.'); }
    b.disabled = false;
  }

  private async upload() {
    const { name, problem, link } = this.summary;
    problem.textContent = '';
    this.uploading = true;
    this.renderStrava();
    try {
      const url = await this.actions.uploadToStrava(name.value.trim());
      if (!/^https:\/\//.test(url)) throw new Error('Strava took the file but sent back no link. Check your Strava profile before you try again.');
      this.uploadedTo = url;
      this.kept = true;
    } catch (e) {
      problem.textContent = message(e, 'The upload failed. Your ride is still here: try again, or save the FIT file.');
    }
    this.uploading = false;
    this.renderStrava();
    if (this.uploadedTo) link.focus();
  }

  // ---------------------------------------------------------------- UiApi

  private show(screen: Screen) {
    const was = this.screen, home = this.start.el;
    this.screen = screen;
    this.renderBand(null);
    clearTimeout(this.leaving);
    home.classList.remove('out');
    // The cards fade while the camera already moves.
    if (was === 'start' && screen === 'flight' && !home.hidden) { home.classList.add('out'); this.leaving = window.setTimeout(() => { home.hidden = true; }, 260); } else home.hidden = screen !== 'start';
    this.look.el.hidden = screen !== 'explore';
    this.hud.el.hidden = screen !== 'ride';
    if (screen !== 'ride' && screen !== 'explore') this.showSigns([]);
    this.summary.el.hidden = screen !== 'summary';
    this.skip.hidden = screen !== 'flight';
    this.placeMic();
  }
  private leaving = 0;

  /** The microphone button goes along to every screen: below the buttons of the start page, beside the map while riding, into the pause, or in a corner. */
  private placeMic() {
    const mic = this.friends?.mic, { screen } = this;
    if (!mic) return;
    const [home, next] = screen === 'ride' ? [this.bandMode ? this.band.el : this.hud.place, null] : screen === 'start' ? [this.panels.bar.parentElement!, this.panels.stack] : [this.toasts.parentElement!, this.toasts];
    if (mic.parentElement !== home) home.insertBefore(mic, next);
  }

  showStart() {
    this.drop();
    this.show('start');
    this.fastest.home();
    void this.fastest.load();
    this.fitMap();
    this.map?.onMove();
  }

  showUnfinished(ride: Unfinished | null) {
    if (ride?.started !== this.unfinished?.started) this.anew = false;
    this.unfinished = ride;
    this.renderStart();
  }

  /** Nothing but the picture while the camera flies between the map and the road. */
  showFlight() { this.show('flight'); }

  showRide() {
    this.paused = false;
    void this.fastest.load();
    this.lastState = null;
    this.nextSlow = 0;
    this.lapSeen = 0;
    this.recent.clear();
    this.aim.clear();
    this.hud.power.hidden = !this.onKeyboard;
    this.hud.ergKey.hidden = this.onKeyboard;
    this.hud.how.textContent = `Tap to wave. Swipe right for a pee break${this.onKeyboard ? ', up or down for more or fewer watts' : ', left to hold your watts (ERG)'}.`;
    this.hud.how.hidden = false;
    clearTimeout(this.telling);
    this.telling = window.setTimeout(() => { this.hud.how.hidden = true; }, 9000);
    // Long enough to read once, then out of the way.
    this.foldKeys(false);
    if (!TOUCH) this.folding = window.setTimeout(() => this.foldKeys(true), 14000);
    this.show('ride');
    this.renderNotice();
    // Leave the Start button behind, so that Space pauses.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  showSummary(s: Summary) {
    const { totals, laps, noLaps, name, problem } = this.summary;
    const row = (value: string, label: string) => h('div', {}, h('dt', {}, label), h('dd', { className: value.length > 5 ? 'long' : '' }, value));
    totals.replaceChildren(
      row((s.metres / 1000).toFixed(2), 'km'),
      row(clock(s.seconds), 'riding time'),
      row(String(Math.round(s.avgPower)), 'average watts'),
      row(String(Math.round(s.maxPower)), 'highest watts'),
      row(s.seconds > 0 ? ((s.metres / s.seconds) * 3.6).toFixed(1) : '0.0', 'average km/h'),
      row(String(Math.round(s.avgCadence)), 'average rpm'),
      ...(s.avgHeartRate === null ? [] : [row(String(Math.round(s.avgHeartRate)), 'average bpm')]),
      row(String(Math.round(s.ascent)), 'metres climbed'),
      ...(s.rep ? [row(`${s.rep.won < 0 ? '−' : '+'}${Math.abs(s.rep.won)}`, `rep points, ${s.rep.points} in all`)] : []));
    const { sum } = this.summary, all = s.ridden;
    this.saved = !!s.saved;
    sum.hidden = !all && !s.saved;
    sum.textContent = [s.saved && 'This ride is saved in the game, under Leaderboard.', all === 'keyboard' ? 'Rides with the keyboard don’t count for your kilometres or the leaderboard.' : all && `All your rides so far: ${ridesSoFar(all)}.`].filter(Boolean).join(' ');
    // A ride may have led over several loops, and only the laps of the same one can be compared.
    const own = this.route.data.name, over = [...new Set([...s.came.map((c) => c.loop), own])], on = [...s.came.flatMap((c) => new Array<string>(c.laps).fill(c.loop))];
    laps.replaceChildren(...s.laps.map((t, i) => {
      const loop = on[i] ?? own, same = s.laps.filter((_, k) => (on[k] ?? own) === loop), says = [over.length > 1 && loop, same.length > 1 && t === Math.min(...same) && 'fastest'].filter(Boolean).join(', ');
      return h('li', {}, h('b', {}, clock(Math.round(t))), says ? h('small', {}, says) : null);
    }));
    this.summary.where.textContent = over.join(' and ');
    laps.hidden = !s.laps.length;
    noLaps.hidden = !!s.laps.length;
    name.value = over.length > 1 ? over.join(' and ') : s.laps.length > 1 ? `${this.route.data.name}, ${this.route.open ? s.laps.length === 2 ? 'there and back' : `${s.laps.length} times` : `${s.laps.length} laps`}` : this.route.data.name;
    this.showPictures(s.pictures ?? []);
    problem.textContent = '';
    this.kept = false;
    this.uploadedTo = null;
    this.uploading = false;
    this.fastest.offer(s.best, s.short);
    this.renderStrava();
    this.show('summary');
    this.summary.el.scrollTop = 0;
    this.summary.save.focus({ preventScroll: true });
  }

  /** The picture that Save saves. */
  private chosen: Blob | null = null;
  private drop = () => {};

  /** One large and all of them small below, to choose from. */
  private showPictures(pictures: NonNullable<Summary['pictures']>) {
    this.drop();
    const { shot, film, what, savePicture, picture } = this.summary, urls: string[] = [];
    let gone = false;
    this.drop = () => {
      gone = true;
      this.chosen = null;
      for (const u of urls) URL.revokeObjectURL(u);
      shot.removeAttribute('src');
      film.replaceChildren();
    };
    this.chosen = null;
    savePicture.disabled = true;
    picture.hidden = !pictures.length;
    film.hidden = pictures.length < 2;
    let pick = 0;
    const made: { blob: Blob; url: string }[] = [], show = () => {
      const m = made[pick];
      what.textContent = pictures[pick]!.label;
      savePicture.disabled = !m;
      this.chosen = m?.blob ?? null;
      if (m) { shot.src = m.url; shot.alt = `A picture from your ride: ${pictures[pick]!.label}`; }
    };
    film.replaceChildren(...pictures.map(({ label, picture: coming }, i) => {
      const small = h('img', { alt: '' });
      void coming.then((blob) => {
        if (gone) return;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        made[i] = { blob, url };
        small.src = url;
        if (i === pick) show();
      });
      return h('label', { title: label }, h('input', { type: 'radio', name: 'picture', className: 'unseen', checked: i === 0, attrs: { 'aria-label': label }, onchange: () => { pick = i; show(); } }), h('span', {}, small));
    }));
    if (pictures.length) show();
  }

  /** The ride display as it stands: the numbers, without what only matters at the moment or can be pressed. */
  display(signs: Sign[] = []) {
    const el = this.hud.el.cloneNode(true) as HTMLElement;
    for (const x of el.querySelectorAll('.keys, .how, .notice, .stop, .offer, .pop, .mates, .map .marker.mate, .profile .marker.mate, button, [hidden]')) x.remove();
    // Names only where they were asked for: in a picture with friends.
    const names = signs.map((s) => h('span', { attrs: { style: `left:${s.x.toFixed(1)}px;top:${s.y.toFixed(1)}px;transform:translate(-50%,-100%)` } }, s.name));
    return { el: names.length ? h('div', { attrs: { style: 'display:contents' } }, h('div', { className: 'signs' }, ...names), el) : el, width: innerWidth, height: innerHeight };
  }

  showRep(by: number, note?: string) {
    if (by) {
      const pop = h('i', { className: by > 0 ? 'pop' : 'pop down', attrs: { role: 'status' } }, `${by > 0 ? '+' : '−'}${Math.abs(by)}`);
      this.hud.repCell.append(pop);
      setTimeout(() => pop.remove(), 2600);
    }
    if (note) this.toast(note);
  }

  setTrainer(state: TrainerState, name: string, note?: string) {
    // The trainer reports its protocol ("FTMS") and problems ("The trainer refused…") through the same note.
    const problem = note !== undefined && /\s/.test(note.trim());
    if (problem) this.toast(note, 'error');
    this.trainer = { state, name, note: problem ? '' : note ?? '' };
    this.renderStart();
    this.renderNotice();
  }

  setHeartRateName(name: string | null) {
    this.heartRateName = name;
    this.renderStart();
  }

  setStrava(status: StravaStatus) {
    this.strava = { ...status };
    this.renderStrava();
  }

  setLoading(progress: number, done: boolean, note?: string) {
    loading(progress, done, note);
    if (done && !this.loaded) void loaded();
    if (done === this.loaded) return;
    this.loaded = done;
    this.renderStart();
    // Somebody has followed a friend's link.
    if (done && this.friends?.waiting) this.panels.show('friends');
  }

  /** Loading cannot go on: say so where the rider is looking. */
  setFailed(text: string) {
    if (!failed(text, h('button', { type: 'button', onclick: () => location.reload() }, 'Reload'))) this.toast(text, 'error');
  }

  showFriends(now: Together | null) { this.friends?.show(now); }
  showSigns(signs: Sign[]) { this.friends?.over(signs); }

  toast(text: string, kind: 'info' | 'error' = 'info') {
    // The same message twice is one message, also when only its number has changed.
    const same = (t: string | null | undefined) => (t ?? '').replace(/\d+/g, '#');
    for (const t of [...this.toasts.children]) if (same(t.firstChild?.textContent) === same(text)) t.remove();
    const el = h('div', { className: `toast ${kind}`, attrs: { role: kind === 'error' ? 'alert' : 'status' } }, h('span', {}, text),
      h('button', { type: 'button', onclick: () => el.remove() }, 'Dismiss'));
    this.toasts.append(el);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild!.remove();
    setTimeout(() => el.remove(), kind === 'error' ? 12000 : 5000);
  }
}
