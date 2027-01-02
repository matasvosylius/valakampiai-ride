/**
 * Ditches, banks and small mounds close to the road, and the lie of the land across whole stretches, as somebody saw them there. The surveyed heights have a point every 6 m, too few for
 * these, so they are put into the finer strip beside the asphalt (ground.ts). Broad slopes and hills are in the heights themselves (tools/loop/world.py).
 */
import type { Paving } from './paving';

export interface ReliefData {
  /** [from, to, side, from and to in metres off the asphalt, height above the road's edge] */
  banks: [number, number, number, number, number, number][];
  /** [from, to, side, metres from the asphalt to its middle, half its width, depth] */
  ditches: [number, number, number, number, number, number][];
  /** [middle, side, metres off the asphalt, length, width, height] */
  mounds: [number, number, number, number, number, number][];
  /** The lie of the land with all that is on it, footpaths too: side, and cross-sections [metres along the loop, [metres off the asphalt, height above the road's edge][]][]. */
  lays?: Lay[];
}
export type Lay = [side: number, across: [s: number, points: [number, number][]][]];

const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 between a and b, falling to 0 within `soft` metres outside of them. */
const within = (v: number, a: number, b: number, soft: number) => Math.min(smooth(v, a - soft, a), 1 - smooth(v, b, b + soft));
const PART = 64, RUN = 9, FOOT = 1.1;
/** How a lay fades out before its first and after its last cross-section, and from where to where it hands over to the heights of the map, which have the same shape there. */
const LAY = 12, OUT = [9, 14] as const;
const across = (points: [number, number][], d: number) => {
  let k = 0;
  while (k < points.length - 1 && points[k + 1]![0] < d) k++;
  const [d0, h0] = points[k]!, [d1, h1] = points[Math.min(k + 1, points.length - 1)]!;
  return d <= points[0]![0] ? (h0 * Math.max(0, d)) / Math.max(0.01, d0) : d1 > d0 ? h0 + ((h1 - h0) * Math.min(1, (d - d0) / (d1 - d0))) : h0;
};

export class Relief {
  private parts = new Map<number, { banks: ReliefData['banks']; ditches: ReliefData['ditches']; mounds: ReliefData['mounds']; lays: Lay[] }>();

  constructor(data: ReliefData, private length: number, private paving?: Pick<Paving, 'gap' | 'dirtGap'>) {
    const put = <K extends keyof ReliefData>(what: K, item: NonNullable<ReliefData[K]>[number], a: number, b: number, side: number) => {
      for (let q = Math.floor(a / PART); q <= Math.floor(b / PART); q++) {
        const k = this.key(q * PART, side), part = this.parts.get(k) ?? { banks: [], ditches: [], mounds: [], lays: [] };
        (part[what] as unknown[]).push(item); this.parts.set(k, part);
      }
    };
    for (const b of data.banks) put('banks', b, b[0] - RUN, b[1] + RUN, b[2]);
    for (const d of data.ditches) put('ditches', d, d[0] - RUN, d[1] + RUN, d[2]);
    for (const m of data.mounds) put('mounds', m, m[0] - m[3] / 2, m[0] + m[3] / 2, m[1]);
    for (const q of data.lays ?? []) put('lays', q, q[1][0]![0] - LAY, q[1].at(-1)![0] + LAY, q[0]);
  }

  private key(s: number, side: number) { const n = Math.ceil(this.length / PART), q = Math.floor(s / PART); return (((q % n) + n) % n) * 2 + (side > 0 ? 1 : 0); }
  private part(s: number, side: number) { return this.parts.get(this.key(s, side)); }
  /** The same place on the lap, counted so that it is near `to`. */
  private near(s: number, to: number) { return s + Math.round((to - s) / this.length) * this.length; }

  /** Metres from the asphalt to where the ground is as surveyed again; 0 where nothing was noted. */
  reach(s: number, side: number): number {
    const p = this.part(s, side); let far = 0;
    if (!p) return 0;
    if (this.lay(s, side)) far = OUT[1];
    for (const [a, b, , , d1] of p.banks) if (within(this.near(s, (a + b) / 2), a, b, RUN) > 0) far = Math.max(far, d1 + FOOT);
    for (const [a, b, , mid, half] of p.ditches) if (within(this.near(s, (a + b) / 2), a, b, RUN) > 0) far = Math.max(far, mid + half);
    for (const [m, , off, long, wide] of p.mounds) if (Math.abs(this.near(s, m) - m) < long / 2) far = Math.max(far, off + wide / 2);
    return far;
  }

  /** The cross-section at `s`, between the two noted ones beside it, and how much it counts. */
  private lay(s: number, side: number): { much: number; high(d: number): number } | null {
    for (const [, all] of this.part(s, side)?.lays ?? []) {
      const a = all[0]![0], b = all.at(-1)![0], q = this.near(s, (a + b) / 2), much = within(q, a, b, LAY);
      if (much <= 0) continue;
      const k = Math.max(0, all.findIndex((_, i) => i === all.length - 1 || all[i + 1]![0] > q)), one = all[k]!, two = all[Math.min(k + 1, all.length - 1)]!, t = two === one ? 0 : smooth(q, one[0], two[0]);
      return { much, high: (d) => across(one[1], d) * (1 - t) + across(two[1], d) * t };
    }
    return null;
  }
  /** Is the ground here as uneven as somebody saw it? */
  rolls(s: number, side: number): boolean { return !!this.lay(s, side); }

  /** Height of the ground `d` metres off the asphalt. `y`: as it was surveyed, `road`: the edge of the road. Streets, drives and footpaths stay as they are. */
  at(s: number, side: number, d: number, y: number, road: number, e: number, n: number): number {
    const p = this.part(s, side);
    if (!p || d < 0.25) return y;
    const lay = this.lay(s, side);
    if (lay) y += (road + lay.high(d) - y) * lay.much * (1 - smooth(d, ...OUT)); // a footpath goes up and down with it
    let out = y;
    for (const [a, b, , d0, d1, high] of p.banks) out += (road + high - out) * within(this.near(s, (a + b) / 2), a, b, RUN) * within(d, d0 + FOOT / 2, d1 - FOOT / 2, FOOT);
    for (const [a, b, , mid, half, deep] of p.ditches) { const t = 1 - Math.min(1, Math.abs(d - mid) / half); out -= deep * smooth(t, 0, 0.8) * within(this.near(s, (a + b) / 2), a, b, RUN); }
    for (const [m, , off, long, wide, high] of p.mounds) { const r = Math.hypot((this.near(s, m) - m) / (long / 2), (d - off) / (wide / 2)); if (r < 1) out += high * (1 - r * r) ** 2 * (1 + 0.5 * r * r); }
    if (out === y || !this.paving) return out;
    // On the way to a paved place it evens out within a metre and a half.
    // So near the road only what lies on other asphalt counts, the mouth of a street: the road itself is always near there, and as far off as its edge.
    const paved = this.paving.gap(e, n), gap = Math.min(d < 1.6 && paved > Math.max(0, d - 0.3) ? 9 : paved, this.paving.dirtGap(e, n));
    return y + (out - y) * smooth(gap, 0.15, 1.6);
  }
}
