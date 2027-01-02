import type { Done } from '../board/own-best';
import type { Ridden } from '../board/ridden';
import type { MapId } from '../maps';
import type { ForkNow } from '../over/crossing';
import type { Workout } from '../workouts/parse';
import type { Meeting, Offer, Training } from '../ride/packs';
import type { Who } from '../ride/road-users';
import type { PullIn } from '../ride/pull-in';
import type { TrainerState } from '../trainer/types';

export interface Settings {
  riderKg: number;
  bikeKg: number;
  ftp: number;
  /** Share of the real gradient sent to the trainer, 0..1. Speed always uses the real gradient. */
  difficulty: number;
  /** Which July lap to ride against (index into route.data.ghost), or null for none. */
  ghostLap: number | null;
  quality: 'high' | 'medium' | 'low';
  /** How loud the ride is, 0 (silent) to 1. */
  sound: number;
  /** Whom they ride as. */
  rideAs: Who;
}

export interface RideState {
  speed: number; // m/s
  power: number;
  average: number; // watts, over the ride so far
  cadence: number;
  heartRate: number | null;
  grade: number; // fraction, +0.036 is 3.6 % up
  elevation: number;
  distance: number; // metres since the start
  lapS: number; // place on the loop, metres past its start line
  lap: number; // 1-based
  lapTime: number;
  riding: number; // seconds on the move since the start
  /** The lap before this one, unless the ride was taken up again since. */
  lastLap: Done | null;
  /** For the list of the fastest laps: where this lap began, how far into it they are, whether they ride the loop the other way round, whether they have turned round and ride back to where it began, and whether the last lap may go on it.
   * On a way with two ends also: metres until the ride ends by itself, and whether no clock runs. */
  race: { from: number; metres: number; back: boolean; returns: boolean; ahead: number; counted: boolean; left?: number | null; untimed?: boolean };
  /** Seconds ahead (+) of or behind (-) the ghost, null when there is none. */
  ghostGap: number | null;
  ghostLapS: number | null;
  street: string;
  mode: 'hills' | 'target';
  /** The watts the trainer holds because the rider said so (ERG mode), or null. */
  erg: number | null;
  workout: { workout: Workout; t: number; index: number; target: number | null; left: number; done: boolean } | null;
  paused: boolean;
  /** Share of the air resistance saved behind others, 0..1, and how many watts that is. */
  draft: number;
  saved: number;
  /** What the group they ride with is doing, or null when they ride alone. */
  training: Training | null;
  /** A group on the road near enough to join. */
  offer: Offer | null;
  /** The teams at the bus stop, and what the rider is doing about them; `left` counts down the seconds until they roll out. */
  stop: (Meeting & { phase: PullIn['phase']; left: number; blocked: boolean; /** There is still room to stop there. */ reach: boolean }) | null;
  /** Points for greeting other cyclists. */
  rep: number;
  /** Two roads to choose from, a little farther on. */
  fork: ForkNow | null;
  /** The road of the other map, which they can choose from far off, or null where none parts from theirs. */
  other: OtherRoad | null;
}

/** `metres`: to where the roads part. `picked`: they take it. `instead`: and not the rest of the one they are on. `ends`: theirs is at its end there. `meets`: they come to it over a road that only theirs has. `late`: they are so close to it that nothing can be chosen any more. */
export interface OtherRoad { name: string; metres: number; picked: boolean; instead: boolean; ends: boolean; meets: boolean; late: boolean }

/** What the display of a ride takes along to another map: the watts of the last seconds with it. */
export interface Shown { keyboard: boolean; folded: boolean; heart: string | null; watts: [ago: number, watts: number][] }

export interface Summary {
  seconds: number;
  metres: number;
  avgPower: number;
  maxPower: number;
  avgHeartRate: number | null;
  avgCadence: number;
  ascent: number;
  laps: number[]; // seconds each
  /** The loops they have come over from on this ride, in turn, and how many of the laps were ridden on each. The rest are of this one. */
  came: readonly { loop: string; laps: number }[];
  /** The fastest lap that may go on the list of all riders. */
  best: Lap | null;
  /** A trainer was there, but it was not a full lap. */
  short: boolean;
  /** Pictures from the ride to choose from, the best first. */
  pictures?: { label: string; picture: Promise<Blob> }[];
  /** Points for greeting: won on this ride (or lost), and altogether. */
  rep?: { won: number; points: number; greeted: number };
  /** The ride is on the rider's own list in this browser. */
  saved?: boolean;
  /** The rider's own totals with this ride, 'keyboard' if it doesn't count, or null if it was too short. */
  ridden?: Ridden | 'keyboard' | null;
}

/** A ride from before that was not finished, for the start page: when it began (Unix milliseconds), metres, seconds on the move, and whether it was ridden with the keyboard. */
/** `map`: it was on another one. */
export interface Unfinished { map?: MapId; started: number; metres: number; seconds: number; keys: boolean }

/** A lap as the list of the fastest checks it. */
export interface Lap { seconds: number; watts: number; riderKg: number; bikeKg: number; /** Seconds on each part of the loop, see src/board/compare.ts. */ parts: number[] }

/** A friend in the ride. */
export interface FriendRow {
  id: string;
  name: string;
  power: number;
  /** On the road, standing there, not riding just now, or nothing is heard of them. */
  state: 'rides' | 'rests' | 'waits' | 'silent' | 'elsewhere';
  /** Metres ahead of the rider here (+) or behind (-), the way the rider goes. Null if one of the two is not on the road. */
  gap: number | null;
  /** They come the other way round the loop. */
  towards: boolean;
  /** Where they are on the loop, as the map counts it, or null. */
  s: number | null;
  /** The rider hears them just now. */
  talks: boolean;
  /** Can the two talk? Not if their page is from before there were voices (`old`), or if there is no direct way to them (`far`). Null: not known yet. */
  voice: 'yes' | 'old' | 'far' | null;
}
/** The voice chat of the rider: none at all, only hearing the others, or also talking, while holding a key or all the time. */
export type Talk = 'none' | 'listen' | 'push' | 'open';
export const speaks = (t: Talk) => t === 'push' || t === 'open';
/** What the microphone does: the browser asks whether it may open, it waits for the key, the others hear it, or Always on is muted. */
export type Mic = 'off' | 'asks' | 'ready' | 'live' | 'muted';
export interface VoiceNow {
  how: Talk;
  mic: Mic;
  /** Why the last choice didn't work, or null. */
  problem: string | null;
  /** The rider has switched the sound off, voices too. */
  deaf: boolean;
}
/** The ride with friends as the screens show it. */
export interface Together {
  /** The code in the link. */
  ride: string;
  friends: FriendRow[];
  /** Somebody who is on the road already, beside whom the rider could start. */
  beside: string | null;
  /** What is wrong with the connection, or null. */
  trouble: string | null;
  voice: VoiceNow;
}
/** A name over somebody on the road, CSS pixels. `clear` is from 0, not there yet, to 1. */
export interface Sign { id: number; name: string; x: number; y: number; far: number; clear: number; talks: boolean }

export interface UiActions {
  /** Opens the browser's Bluetooth chooser. Rejects with a readable Error. */
  connectTrainer(): Promise<void>;
  connectHeartRate(): Promise<void>;
  /** Ride with the arrow keys instead of a trainer. */
  useKeyboard(): Promise<void>;
  /** Begin a ride `from` metres past the loop's start line, or `beside` the friends who ride already. */
  start(from: number, beside?: boolean): void;
  /** Goes on with the unfinished ride, or takes it straight to the screen after a ride (`finished`). */
  takeUp(finished: boolean): Promise<void>;
  /** Ride with friends: a new ride, or the one with this code. Rejects with a readable Error. */
  joinFriends(ride: string | null, name: string): Promise<void>;
  leaveFriends(): void;
  /** How to talk to them. Opens the microphone, or closes it. */
  chooseTalk(how: Talk): void;
  /** The key or the button for talking goes down, or up again. */
  talk(down: boolean): void;
  /** Fly down to `at` to look around without riding, or back up to the map. Resolves when the camera is there. */
  explore(on: boolean, at: number): void | Promise<void>;
  /** Move the view there at once. */
  exploreTo(s: number): void;
  /** Travel along the loop at this many metres a second; 0 stops. */
  explorePace(speed: number): void;
  setPaused(paused: boolean): void;
  finish(): void;
  loadWorkout(file: File): Promise<Workout>;
  clearWorkout(): void;
  /** The simplest workout: the next rides begin with these watts to hold, or with the hills again. */
  holdWatts(watts: number | null): void;
  settingsChanged(s: Settings): void;
  /** At the fork ahead, take the road on this hand. */
  takeRoad(side: 'left' | 'right'): void;
  /** The same from far off: the road of the other map, or not after all. */
  askRoad(other: boolean): void;
  nextCamera(): void;
  /** The rider raises an open palm to the cyclists nearby. */
  greet(): void;
  /** A Farmer's Blow, towards the verge. */
  blow(): void;
  /** Ride along with the group nearby, or take that back while they still wait. */
  joinGroup(): void;
  leaveGroup(): void;
  /** Pull in at the bus stop, or stay on the road after all. */
  pullIn(): void;
  /** Ride with this one of the teams at the stop, or with none of them. */
  pickTeam(team: number | null): void;
  /** From the stop back onto the road, alone. */
  rideOn(): void;
  /** The trainer holds the rider's watts, or goes back to the hills. */
  toggleErg(): void;
  /** This many watts more or less, for the trainer to hold or, without one, to ride with. */
  nudge(watts: number): void;
  /** The keyboard rider sprints for as long as this is on. */
  sprint(on: boolean): void;
  /** Turn round, at once. */
  turnRound(): void;
  /** Stop by the roadside and get off the bike; asked again, come back. */
  takeBreak(): void;
  /** Sound off, or on again. */
  mute(): void;
  saveFit(): void;
  savePicture(picture: Blob): void;
  /** Uploads the finished ride. Resolves with the Strava activity address. */
  uploadToStrava(name: string): Promise<string>;
  connectStrava(): Promise<void>;
  /** False when Strava did not confirm its part. */
  disconnectStrava(): Promise<boolean>;
  /** Back to the start screen. */
  newRide(): void;
}

/** The loop seen from above, as the start screen uses it. */
export interface MapView {
  /** Where a point of the ground is in the window, CSS pixels. */
  project(e: number, n: number, up?: number): { x: number; y: number; seen: boolean };
  /** Metres along the loop nearest to a point of the window. */
  nearest(x: number, y: number, reach?: number): number | null;
  /** Degrees the compass needle is turned. */
  readonly bearing: number;
  onMove(): void;
  onPick(s: number): void;
  /** Less than 1 comes closer. */
  zoom(k: number): void;
  north(): void;
  tilt(): void;
  recentre(): void;
  setFree(area: { left: number; top: number; right: number; bottom: number }): void;
}
/** A place with its name on the map. */
export interface MapPlace { name: string; at: [number, number]; kind: 'beach' | 'bridge' | 'village' }

export interface StravaStatus { running: boolean; configured: boolean; connected: boolean; athlete?: string; /** On the internet, not on the owner's Mac. */ online?: boolean; /** The only address where uploads work, when it is not this one. */ site?: string }

export interface UiApi {
  showStart(): void;
  /** The ride that the start page offers to continue, or none. */
  showUnfinished(ride: Unfinished | null): void;
  showRide(): void;
  update(state: RideState): void; // called every frame; must be cheap
  /** A copy of the ride display as it stands, for a picture. `signs`: names to put over heads. */
  display(signs?: Sign[]): { el: Element; width: number; height: number };
  /** Who rides along from other computers, or null when nobody is asked to. About once a second. */
  showFriends(now: Together | null): void;
  /** Names over the friends who can be seen; called every frame. */
  showSigns(signs: Sign[]): void;
  /** Where the view is while looking around; called every frame. */
  updateExplore(s: number): void;
  showSummary(s: Summary): void;
  /** The rep points just went up or down. */
  showRep(by: number, note?: string): void;
  setTrainer(state: TrainerState, name: string, note?: string): void;
  setHeartRateName(name: string | null): void;
  setStrava(status: StravaStatus): void;
  setLoading(progress: number, done: boolean, note?: string): void; // 0..1
  setFailed(text: string): void;
  attachMap(map: MapView): void;
  /** While the camera flies between the map and the road. */
  showFlight(): void;
  toast(message: string, kind?: 'info' | 'error'): void;
}
