/** Pictures from the ride, for the rider to keep: a few moments worth it, each with the ride display as it stood. */

/** Riding seconds before the first one, before the first best, and at least between two. */
const FIRST = 6, WARM = 15, APART = 5;
/** Between two with others: company comes and goes. */
const COMPANY = 30;
/** After this many riding seconds a newer picture is better than one that is just as good. */
const STALE = 300;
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
export type Reason = 'company' | 'push' | 'speed' | 'lap';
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
  private last = -Infinity;
  private looked = 0;
  private watts = 0;
  private laps = 0;
  private ride = 0;

  /** `compress` turns what the game drew into a file, see compress.ts. */
  constructor(private readonly compress: (drawn: HTMLCanvasElement, width: number, height: number) => Promise<Blob | null>) {}

  reset() {
    this.kept.clear();
    this.push.reset(); this.fast.reset();
    this.last = -Infinity;
    this.looked = this.watts = this.laps = 0;
    this.ride++;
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
      if (laps.at(-1)! <= Math.min(...laps)) return { reason: 'lap', score: 0, label: laps.length > 1 ? 'Fastest lap' : 'Lap done' };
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
    const k = Math.min(1, LONGEST / Math.max(drawn.width, drawn.height)), ride = this.ride, shown = display();
    // Without a picture the ride is just as good, so nothing is said when it fails.
    void this.compress(drawn, Math.round(drawn.width * k), Math.round(drawn.height * k)).then((file) => {
      if (file && ride === this.ride) this.kept.set(want.reason, { ...want, at: m.elapsed, drawn: file, display: shown });
    });
  }

  /** The pictures of this ride, no two of the same moment, and the one for a picture without the display. */
  get shots(): { shots: Shot[]; plain: Shot | null } {
    const all = (['lap', 'push', 'company', 'speed'] as const).flatMap((r) => this.kept.get(r) ?? []), shots: Shot[] = [];
    for (const s of all) if (shots.every((q) => Math.abs(q.at - s.at) >= SAME)) shots.push(s);
    const order: Reason[] = ['company', 'push', 'speed', 'lap'];
    return { shots: shots.sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason)), plain: this.kept.get('company') ?? all[0] ?? null };
  }
}
