/** Pictures from the ride, for the rider to keep: a few moments worth it, each with the ride display as it stood. */
import { MAP } from '../maps';

/** Riding seconds before the first one, before the first best, and at least between two. */
const FIRST = 6, WARM = 15, APART = 5;
/** Between two with others: company comes and goes. */
const COMPANY = 30;
/** After this many riding seconds a newer picture is better than one that is just as good. */
const STALE = 300;
/** So many with friends, and at least so many seconds between two. A clearly better one takes the place of the last after so many. */
const FRIENDS = 3, BETWEEN = 90, SOONER = 15, CLEARLY = 0.3;
/** Any slower and they are only just starting, or about to stop. m/s */
const ROLLING = 4;
/** This much more makes a new best. */
const BETTER = 1.06;
/** Two pictures closer together than this show the same, seconds. */
const SAME = 20;
const LONGEST = 1920;

export interface Moment {
  elapsed: number;
  speed: number;
  power: number;
  /** Other cyclists in the picture. */
  company: number;
  /** They ride with a team. */
  together: boolean;
  /** Seconds of each lap ridden so far. */
  laps: readonly number[];
}
/** What a picture was taken for. */
export type Reason = 'friends' | 'company' | 'push' | 'speed' | 'lap';
export interface Shot {
  reason: Reason;
  label: string;
  /** Riding seconds. */
  at: number;
  /** Just what the game drew. */
  drawn: Blob;
  /** The display at that moment, and the size of the window it was made for. */
  display: { el: Element; width: number; height: number };
}

export type Handed = (Omit<Shot, 'display'> & { score: number; display: { html: string; width: number; height: number } })[];

/** Finds the top of something that goes up and down. */
class Peak {
  private top = 0;
  private at = 0;
  /** True once `x` has stopped rising, as long as it is still near the top. */
  reached(x: number, now: number): boolean {
    if (x > this.top * 1.005 || x < this.top * 0.93) { this.top = x; this.at = now; }
    return now - this.at > 0.3;
  }
  reset() { this.top = 0; this.at = 0; }
}

export class Album {
  private readonly kept = new Map<Reason, Shot & { score: number }>();
  private readonly push = new Peak();
  private readonly fast = new Peak();
  /** Those with friends, in the order they were taken. */
  private friends: (Shot & { score: number })[] = [];
  private met = -Infinity;
  private last = -Infinity;
  private looked = 0;
  private watts = 0;
  private laps = 0;
  private ride = 0;

  /** `compress` turns what the game drew into a file, see compress.ts. */
  constructor(private readonly compress: (drawn: HTMLCanvasElement, width: number, height: number) => Promise<Blob | null>) {}

  /** `laps`: ridden already, on a ride from before. */
  reset(laps = 0) {
    this.kept.clear();
    this.push.reset(); this.fast.reset();
    this.friends = [];
    this.last = this.met = -Infinity;
    this.looked = this.watts = 0;
    this.laps = laps;
    this.ride++;
  }

  /** All pictures so far, for the page that goes on with the ride. A display is sent as it is written in HTML. */
  handed(): Handed { return [...this.kept.values(), ...this.friends].map(({ display: { el, width, height }, ...shot }) => ({ ...shot, display: { html: el.outerHTML, width, height } })); }
  receive(shots: Handed) {
    for (const { display: { html, width, height }, ...shot } of shots) {
      const el = document.createRange().createContextualFragment(html).firstElementChild;
      if (!el) continue;
      const whole = { ...shot, display: { el, width, height } };
      if (shot.reason === 'friends') this.friends.push(whole); else this.kept.set(shot.reason, whole);
      this.last = Math.max(this.last, shot.at);
    }
  }

  /** What this moment is worth a picture for, or null. */
  private wants(m: Moment): { reason: Reason; score: number; label: string } | null {
    const { elapsed, speed, laps } = m;
    // The watts as the display shows them, more or less: the mean of the last seconds.
    this.watts += (m.power - this.watts) * (1 - Math.exp(-Math.max(0, elapsed - this.looked) / 1.5));
    this.looked = elapsed;
    const push = this.push.reached(this.watts, elapsed), fast = this.fast.reached(speed, elapsed);
    if (speed < ROLLING || elapsed < FIRST || elapsed - this.last < APART) return null;
    const old = (r: Reason) => { const k = this.kept.get(r); return { score: k?.score ?? -1, age: elapsed - (k?.at ?? -Infinity) }; };
    // Just over the line, while the display shows the time.
    if (laps.length > this.laps) {
      this.laps = laps.length;
      if (laps.at(-1)! <= Math.min(...laps)) return { reason: 'lap', score: 0, label: MAP.finish === undefined ? (laps.length > 1 ? 'Fastest lap' : 'Lap done') : laps.length > 1 ? 'Fastest time' : 'Over the line' };
    }
    const best = (r: Reason, score: number) => { const o = old(r); return score > o.score * (o.age > STALE ? 1 : BETTER); };
    if (elapsed > WARM && push && best('push', this.watts)) return { reason: 'push', score: this.watts, label: 'Hardest push' };
    if (elapsed > WARM && fast && best('speed', speed)) return { reason: 'speed', score: speed, label: 'Top speed' };
    const good = Math.min(m.company, 3) + (m.together && m.company ? 4 : 0), o = old('company');
    // The first one with the team does not have to wait.
    if ((o.age >= COMPANY || (good > 3 && o.score < 4)) && (good > o.score || (good === o.score && o.age > STALE))) return { reason: 'company', score: good, label: good > 3 ? 'With the team' : good ? 'With others' : 'On the road' };
    return null;
  }

  /**
   * Call this straight after the game has drawn: a moment later the browser has thrown the drawing away. Only that and a copy of the
   * display are taken now, which costs next to nothing; screenshot.ts puts them together after the ride.
   */
  look(drawn: HTMLCanvasElement, m: Moment, display: () => Shot['display']) {
    const want = this.wants(m);
    if (!want) return;
    this.last = m.elapsed;
    this.take(drawn, { ...want, at: m.elapsed, display: display() }, (shot) => this.kept.set(want.reason, shot));
  }

  /** Is it time for a picture with friends? `score` is what it is worth, see `worth` in together.ts. Ask before drawing it, as it is drawn from elsewhere. */
  wantsFriends(m: Pick<Moment, 'elapsed' | 'speed'>, score: number): boolean {
    const { friends } = this;
    const last = friends.at(-1), since = m.elapsed - this.met;
    if (m.speed < ROLLING || m.elapsed < FIRST) return false;
    if (since < BETWEEN) return since >= SOONER && !!last && score > last.score + CLEARLY;
    return friends.length < FRIENDS || this.weaker(m.elapsed, score) >= 0;
  }
  /** Which one makes room for a better one: the least of them. For one that is just as good, now and then, the one taken shortest before the next: so they come from the whole ride. */
  private weaker(now: number, score: number) {
    const all = this.friends, first = (by: (f: (typeof all)[number], i: number) => number) => all.reduce((i, f, j) => (by(f, j) < by(all[i]!, i) ? j : i), 0);
    const least = first((f) => f.score), close = first((f, i) => (all[i + 1]?.at ?? now) - f.at);
    return score > all[least]!.score + 0.1 ? least : now - all.at(-1)!.at > Math.max(STALE, now / 3) && score > all[close]!.score - 0.2 ? close : -1;
  }
  /** Call it like `look`. */
  withFriends(drawn: HTMLCanvasElement, at: number, score: number, label: string, display: Shot['display']) {
    this.met = at;
    this.take(drawn, { reason: 'friends', score, label, at, display }, (shot) => {
      const last = this.friends.at(-1);
      if (last && at - last.at < BETWEEN) this.friends.pop();
      else if (this.friends.length >= FRIENDS) this.friends.splice(Math.max(0, this.weaker(at, score)), 1);
      this.friends.push(shot);
    });
  }

  private take(drawn: HTMLCanvasElement, shot: Omit<Shot, 'drawn'> & { score: number }, keep: (shot: Shot & { score: number }) => void) {
    const k = Math.min(1, LONGEST / Math.max(drawn.width, drawn.height)), { ride } = this;
    // Without a picture the ride is just as good, so nothing is said when it fails.
    void this.compress(drawn, Math.round(drawn.width * k), Math.round(drawn.height * k)).then((file) => { if (file && ride === this.ride) keep({ ...shot, drawn: file }); });
  }

  /** The pictures of this ride: with friends first, then no two of the same moment. And the one for a picture without the display. */
  get shots(): { shots: Shot[]; plain: Shot | null } {
    const all = (['lap', 'push', 'company', 'speed'] as const).flatMap((r) => this.kept.get(r) ?? []), shots: Shot[] = [];
    for (const s of all) if (shots.every((q) => Math.abs(q.at - s.at) >= SAME)) shots.push(s);
    const order: Reason[] = ['company', 'push', 'speed', 'lap'], { friends } = this;
    return { shots: [...friends, ...shots.sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason))], plain: [...friends].sort((a, b) => b.score - a.score)[0] ?? this.kept.get('company') ?? all[0] ?? null };
  }
}
