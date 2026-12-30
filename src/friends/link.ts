/**
 * Brings the browsers of a ride together. Where everybody is goes straight from one browser to the other over WebRTC, without passing through a
 * server: that costs the site nothing, and takes the shortest way. For that the two have to exchange one letter each in the letterbox of the site
 * (server/friends.mjs). As long as two can't reach each other directly, and in some networks they never can, they leave their places in the
 * letterbox every two seconds instead. So everybody sees everybody at once, and most soon see each other smoothly.
 *
 * Every direct connection has room for a voice each way from the start, so nobody has to exchange letters again when somebody begins to talk.
 */
import { isRoad, readRoad } from './road';
import type { RoadNews } from './shared';
import { read, write, type News } from './wire';

export interface Letter { from: string; text: string }
export interface Answer { me: string; letters?: Letter[]; riders?: string[]; /** Where somebody is, how many milliseconds ago, and what drives there. */ at?: Record<string, [string, number, string?]> }

/** What the class below needs of the world, so that tests can bring their own. Times in milliseconds. */
export interface World {
  post(body: object): Promise<Answer>;
  /** Null where a browser can't talk to another one directly. */
  peer(): RTCPeerConnection | null;
  now(): number;
  hidden(): boolean;
}
/** The way for voices between two browsers. Nothing goes over it until the sender gets a track. */
export interface Line { sender: RTCRtpSender; receiver: RTCRtpReceiver }
export interface Hears {
  /** `age` in seconds. */
  news(id: string, news: News, age: number): void;
  /** The cars and cyclists that belong there. `every`: seconds until the next word about them. */
  road(id: string, road: RoadNews, age: number, every: number): void;
  gone(id: string): void;
  /** What is wrong with the connection to the site, or null when all is well again. */
  trouble(text: string | null): void;
  /** They can talk to each other from now on, or no longer (null). */
  line(id: string, line: Line | null): void;
}

/** Tells a browser its own address as seen from the internet, and nothing else: https://developers.cloudflare.com/realtime/turn/ */
const STUN = 'stun:stun.cloudflare.com:3478';
const URL = '/api/friends', AWAY = 'The site can’t be reached. Check the internet connection and try again.';

async function post<T>(body: object): Promise<T> {
  let res: Response;
  try { res = await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }); } catch { throw new Error(AWAY); }
  const said = await res.json().catch(() => null) as (T & { error?: string }) | null;
  if (!res.ok || !said) throw Object.assign(new Error(said?.error ?? AWAY), { status: res.status });
  return said;
}
/** A new ride. Resolves with its code. */
export const open = async () => (await post<{ ride: string }>({ open: true })).ride;

export const browser: World = {
  post,
  peer: () => { try { return new RTCPeerConnection({ iceServers: [{ urls: STUN }], bundlePolicy: 'max-bundle' }); } catch { return null; } },
  now: () => performance.now(),
  hidden: () => document.hidden,
};

/** Milliseconds between two looks into the letterbox: while friends on the road can only be seen through it, on the start page, while alone, while everybody talks directly on the road, and with the page in the background. */
const THROUGH = 2000, WAITING = 4000, ALONE = 3000, SETTLED = 10_000, ASLEEP = 30_000;
/** Alone for so long, a friend may just as well wait a little longer. */
const LONELY = 5 * 60_000;
const HERE = 30_000;
/** For an answer to an offer, for the connection after that, for a word over it, and until the next try. */
const ANSWERS = 32_000, CONNECTS = 12_000, QUIET = 12_000, AGAIN = 15_000;
const TRIES = 3;
/** Seconds between two words about the cars and cyclists of somebody who is connected directly, at most (see Friends.tell). */
const NEXT_ROAD = 1;
/** More messages a second than any game sends. */
const FLOOD = 40;

interface Link {
  id: string;
  pc: RTCPeerConnection | null;
  channel: RTCDataChannel | null;
  open: boolean;
  line: Line | null;
  /** Marks one attempt, so that a late answer to an earlier one is not taken for this one's. */
  mark: string;
  /** This browser has made the offer, and until when what comes next has to happen. */
  mine: boolean;
  until: number;
  tries: number;
  again: number;
  /** The last clock heard from there, when that was, and the time a message takes there and back. */
  clock: number;
  heard: number;
  trip: number | null;
  count: number;
  second: number;
}

/** Waits until the browser has found its own addresses, but not for ever: those it has by then will do. */
const gathered = (pc: RTCPeerConnection) => new Promise<void>((done) => {
  if (pc.iceGatheringState === 'complete') { done(); return; }
  const end = () => { clearTimeout(timer); done(); }, timer = setTimeout(end, 2500);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') end(); });
});

const voiceOf = (pc: RTCPeerConnection) => pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio');
/** Every browser knows Opus. Without the others the letter stays about a third shorter. */
function opusOnly(t: RTCRtpTransceiver) {
  try {
    const opus = RTCRtpReceiver.getCapabilities('audio')!.codecs.filter((c) => /opus/i.test(c.mimeType));
    if (opus.length) t.setCodecPreferences(opus);
  } catch { /* then it is longer */ }
}

export class Meeting {
  /** What the others know this browser as. */
  me = '';
  private readonly links = new Map<string, Link>();
  private outbox: { to: string; text: string }[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private over = false;
  private busy = false;
  private seen = -Infinity;
  private since = 0;
  private fails = 0;
  /** What to leave in the letterbox about the cars and cyclists that belong to this browser. */
  road: () => string | null = () => null;

  constructor(readonly ride: string, private readonly key: string, private readonly say: () => News, private readonly hears: Hears, private readonly world: World = browser) {}

  get riders() { return [...this.links.keys()]; }
  /** Do they talk directly, or through the letterbox? */
  direct(id: string) { return !!this.links.get(id)?.open; }
  /** Can they talk to each other? Not if the page there is from before there were voices (`old`), or if there is no direct way (`far`). Null while they still look for one. */
  voice(id: string): 'yes' | 'old' | 'far' | null {
    const l = this.links.get(id);
    return !l ? null : l.open ? (l.line ? 'yes' : 'old') : l.tries ? 'far' : null;
  }

  /** Resolves with those who are there already. Rejects with a readable Error if there is no such ride, or no room in it. */
  async join(): Promise<string[]> {
    this.since = this.world.now();
    const a = await this.world.post({ ride: this.ride, key: this.key, join: true });
    const { me, riders = [] } = a;
    if (this.over) return riders;
    this.me = me;
    this.seen = this.world.now();
    for (const id of riders) void this.offer(this.link(id));
    this.next(riders.length ? 300 : ALONE);
    return riders;
  }

  /** `now`: the page is about to close. */
  leave(now = false) {
    if (this.over) return;
    const bye = { ...this.say(), bye: true };
    this.tell(bye);
    this.over = true;
    clearTimeout(this.timer);
    const body = { ride: this.ride, key: this.key, leave: true, at: write(bye, { t: 0, echo: 0, held: 0 }) };
    if (now) void fetch(URL, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    else void this.world.post(body).catch(() => null);
    // The last word needs a moment to get out.
    const links = [...this.links.values()];
    this.links.clear();
    setTimeout(() => links.forEach((l) => this.hangUp(l)), 400);
  }

  /** Tells everybody who can be reached directly; the others read it in the letterbox. */
  tell(news: News, only?: Link) {
    const t = this.world.now();
    for (const l of only ? [only] : this.links.values()) this.send(l, write(news, { t, echo: l.clock, held: l.clock ? t - l.heard : 0 }));
  }
  /** The same with what drives here. */
  tellRoad(road: string) { for (const l of this.links.values()) this.send(l, road); }
  private send(l: Link, text: string) {
    if (!l.open || !l.channel || l.channel.bufferedAmount > 8000) return;
    try { l.channel.send(text); } catch { /* it is about to close */ }
  }

  /** The page is in front again, or the internet is back: whatever failed before deserves another try. */
  wake() {
    for (const l of this.links.values()) if (!l.open && !l.pc) { l.tries = 0; l.again = 1; }
    this.next(0);
  }

  // ---- one browser

  private link(id: string): Link {
    let l = this.links.get(id);
    if (!l) this.links.set(id, (l = { id, pc: null, channel: null, open: false, line: null, mark: '', mine: false, until: 0, tries: 0, again: 0, clock: 0, heard: 0, trip: null, count: 0, second: 0 }));
    return l;
  }

  private hangUp(l: Link) {
    const { pc, channel, line } = l;
    Object.assign(l, { pc: null, channel: null, open: false, line: null, mark: '', mine: false, until: 0, clock: 0, trip: null });
    if (line) this.hears.line(l.id, null);
    channel?.close(); pc?.close();
  }

  /** It didn't work, or no longer does. One of the two tries again after a while. */
  private lost(l: Link) {
    if (!l.pc) return;
    this.hangUp(l);
    l.tries++;
    l.again = this.world.now() + AGAIN * l.tries;
    this.next(0);
  }

  private connect(l: Link): RTCPeerConnection | null {
    this.hangUp(l);
    const pc = this.world.peer();
    if (!pc) { l.tries = TRIES; return null; }
    // A place that got lost on the way is old news anyway, so nothing is sent twice.
    const channel = pc.createDataChannel('ride', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }), mine = () => l.pc === pc && !this.over;
    Object.assign(l, { pc, channel });
    channel.onopen = () => {
      if (!mine()) return;
      Object.assign(l, { open: true, tries: 0, until: 0, heard: this.world.now() });
      this.tell(this.say(), l);
      // A page from before there were voices only wants to receive, and never plays what it gets.
      const v = voiceOf(pc);
      if (v?.currentDirection === 'sendrecv') this.hears.line(l.id, (l.line = { sender: v.sender, receiver: v.receiver }));
    };
    channel.onclose = () => { if (mine()) this.lost(l); };
    channel.onmessage = (e: MessageEvent) => { if (mine()) this.message(l, e.data); };
    pc.onconnectionstatechange = () => { if (mine() && pc.connectionState === 'failed') this.lost(l); };
    return pc;
  }

  private async offer(l: Link) {
    const pc = this.connect(l);
    // Then they at least know who has come.
    if (!pc) { this.write(l.id, { kind: 'hello', mark: '', sdp: '' }); return; }
    const mark = Math.random().toString(36).slice(2, 10);
    Object.assign(l, { mark, mine: true, until: this.world.now() + ANSWERS });
    try {
      opusOnly(pc.addTransceiver('audio'));
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (l.pc === pc) this.write(l.id, { kind: 'offer', mark, sdp: pc.localDescription!.sdp });
    } catch { if (l.pc === pc) this.lost(l); }
  }

  private async answer(l: Link, mark: string, sdp: string) {
    // Both have called each other at the same moment: the offer of the one whose name comes first counts.
    if (l.mine && !l.open && this.me < l.id) return;
    // They call again, so their last call came to nothing.
    if (l.pc && !l.mine && !l.open) l.tries++;
    const pc = this.connect(l);
    if (!pc) return;
    Object.assign(l, { mark, mine: false, until: this.world.now() + ANSWERS });
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      const v = voiceOf(pc);
      if (v) { v.direction = 'sendrecv'; opusOnly(v); }
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (l.pc === pc) this.write(l.id, { kind: 'answer', mark, sdp: pc.localDescription!.sdp });
    } catch { if (l.pc === pc) this.lost(l); }
  }

  private write(to: string, what: { kind: 'hello' | 'offer' | 'answer'; mark: string; sdp: string }) {
    this.outbox.push({ to, text: JSON.stringify(what) });
    this.next(0);
  }

  private read({ from, text }: Letter) {
    const m = ((): { kind?: unknown; mark?: unknown; sdp?: unknown } | null => { try { return JSON.parse(text); } catch { return null; } })();
    if (!m || typeof m.sdp !== 'string' || typeof m.mark !== 'string' || from === this.me) return;
    const l = this.link(from);
    if (m.kind === 'offer') void this.answer(l, m.mark, m.sdp);
    // They can't connect directly to anybody.
    else if (m.kind === 'hello' && !l.open) l.tries = TRIES;
    else if (m.kind === 'answer' && l.pc && l.mine && l.mark === m.mark && !l.open) {
      const { pc } = l;
      l.until = this.world.now() + CONNECTS;
      pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(() => { if (l.pc === pc) this.lost(l); });
    }
  }

  private message(l: Link, raw: unknown) {
    const t = this.world.now(), second = Math.floor(t / 1000);
    if (second !== l.second) { l.second = second; l.count = 0; }
    if (++l.count > FLOOD) return;
    if (isRoad(raw)) { const road = readRoad(raw); if (road) this.hears.road(l.id, road, this.age(l), NEXT_ROAD); return; }
    const m = read(raw);
    if (!m) return;
    const { stamp, news } = m;
    // The quickest trips say best how far it is; slower ones have waited somewhere.
    if (stamp.echo) { const trip = Math.max(0, t - stamp.echo - stamp.held); l.trip = l.trip === null ? trip : Math.min(trip, l.trip * 1.02 + 0.5); }
    l.clock = stamp.t; l.heard = t;
    if (news.bye) { this.forget(l.id); return; }
    this.hears.news(l.id, news, this.age(l));
  }
  /** How old a message is when it arrives, in seconds. */
  private age(l: Link) { return Math.min(1, (l.trip ?? 80) / 2000); }

  private forget(id: string) {
    const l = this.links.get(id);
    if (!l) return;
    this.links.delete(id);
    this.hangUp(l);
    this.hears.gone(id);
  }

  // ---- the letterbox

  private next(ms: number) {
    if (this.over || !this.me) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.look(), ms);
  }

  private async look() {
    if (this.busy) { this.next(200); return; }
    this.busy = true;
    const { world } = this, t = world.now(), far = [...this.links.values()].filter((l) => !l.open).map((l) => l.id), here = t - this.seen > HERE, letters = this.outbox.splice(0), news = this.say(), road = far.length ? this.road() : null;
    try {
      const a = await world.post({
        ride: this.ride, key: this.key, ...(here ? { here } : {}), ...(letters.length ? { letters } : {}),
        ...(far.length ? { at: write(news, { t: 0, echo: 0, held: 0 }), want: far, ...(road && { road }) } : {}),
      });
      if (this.over) return;
      const took = world.now() - t;
      if (this.fails) { this.fails = 0; this.hears.trouble(null); }
      if (here) this.seen = t;
      for (const l of a.letters ?? []) this.read(l);
      for (const [id, [raw, age, there]] of Object.entries(a.at ?? {})) {
        const m = read(raw);
        if (!m || this.direct(id) || !this.links.has(id)) continue;
        if (m.news.bye) { this.forget(id); continue; }
        this.hears.news(id, m.news, (age + took / 2) / 1000);
        const drives = readRoad(there);
        if (drives) this.hears.road(id, drives, (age + took / 2) / 1000, THROUGH / 1000);
      }
      if (a.riders) this.compare(a.riders);
    } catch (e) {
      if (this.over) return;
      // Letters are still worth sending in a moment.
      this.outbox.unshift(...letters);
      if (++this.fails === 3) this.hears.trouble(e instanceof Error ? e.message : AWAY);
    } finally { this.busy = false; }
    this.check();
    this.next(this.fails ? Math.min(30_000, 1500 * 2 ** this.fails) : this.pace(news.riding));
  }

  /** The site has said who is in the ride. */
  private compare(riders: string[]) {
    for (const id of riders) if (!this.links.has(id)) { const l = this.link(id); if (this.me < id) void this.offer(l); }
    for (const l of [...this.links.values()]) if (!l.open && !l.pc && !riders.includes(l.id)) this.forget(l.id);
  }

  /** Whatever takes too long is given up, and tried again. */
  private check() {
    const t = this.world.now();
    for (const l of this.links.values()) {
      if (l.open ? t - l.heard > QUIET : l.until > 0 && t > l.until) this.lost(l);
      else if (!l.pc && l.again > 0 && t > l.again && l.tries < TRIES && this.me < l.id) { l.again = 0; void this.offer(l); }
    }
  }

  private pace(riding: boolean): number {
    if (this.outbox.length) return 0;
    const all = [...this.links.values()];
    if (this.world.hidden() && !riding) return ASLEEP;
    if (all.some((l) => !l.open)) return riding || all.some((l) => l.pc) ? THROUGH : WAITING;
    return !all.length ? (this.world.now() - this.since > LONELY ? SETTLED : ALONE) : riding ? SETTLED : WAITING;
  }
}
