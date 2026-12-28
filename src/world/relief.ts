/**
 * Ditches, banks and small mounds close to the road, as somebody saw them there. The surveyed heights have a point every 6 m, too few for
 * these, so they are put into the finer strip beside the asphalt (ground.ts). Broad slopes and hills are in the heights themselves (tools/ruda/world.py).
 */
import type { Paving } from './paving';

export interface ReliefData {
  /** [from, to, side, from and to in metres off the asphalt, height above the road's edge] */
  banks: [number, number, number, number, number, number][];
  /** [from, to, side, metres from the asphalt to its middle, half its width, depth] */
  ditches: [number, number, number, number, number, number][];
  /** [middle, side, metres off the asphalt, length, width, height] */
  mounds: [number, number, number, number, number, number][];
}

const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 between a and b, falling to 0 within `soft` metres outside of them. */
const within = (v: number, a: number, b: number, soft: number) => Math.min(smooth(v, a - soft, a), 1 - smooth(v, b, b + soft));
const PART = 64, RUN = 9, FOOT = 1.1;

export class Relief {
  private parts = new Map<number, { banks: ReliefData['banks']; ditches: ReliefData['ditches']; mounds: ReliefData['mounds'] }>();

  constructor(data: ReliefData, private length: number, private paving?: Pick<Paving, 'gap' | 'dirtGap'>) {
    const put = <K extends keyof ReliefData>(what: K, item: ReliefData[K][number], a: number, b: number, side: number) => {
      for (let q = Math.floor(a / PART); q <= Math.floor(b / PART); q++) {
        const k = this.key(q * PART, side), part = this.parts.get(k) ?? { banks: [], ditches: [], mounds: [] };
        (part[what] as unknown[]).push(item); this.parts.set(k, part);
      }
    };
    for (const b of data.banks) put('banks', b, b[0] - RUN, b[1] + RUN, b[2]);
    for (const d of data.ditches) put('ditches', d, d[0] - RUN, d[1] + RUN, d[2]);
    for (const m of data.mounds) put('mounds', m, m[0] - m[3] / 2, m[0] + m[3] / 2, m[1]);
  }

  private key(s: number, side: number) { const n = Math.ceil(this.length / PART), q = Math.floor(s / PART); return (((q % n) + n) % n) * 2 + (side > 0 ? 1 : 0); }
  private part(s: number, side: number) { return this.parts.get(this.key(s, side)); }
  /** The same place on the lap, counted so that it is near `to`. */
  private near(s: number, to: number) { return s + Math.round((to - s) / this.length) * this.length; }

  /** Metres from the asphalt to where the ground is as surveyed again; 0 where nothing was noted. */
  reach(s: number, side: number): number {
    const p = this.part(s, side); let far = 0;
    if (!p) return 0;
    for (const [a, b, , , d1] of p.banks) if (within(this.near(s, (a + b) / 2), a, b, RUN) > 0) far = Math.max(far, d1 + FOOT);
    for (const [a, b, , mid, half] of p.ditches) if (within(this.near(s, (a + b) / 2), a, b, RUN) > 0) far = Math.max(far, mid + half);
    for (const [m, , off, long, wide] of p.mounds) if (Math.abs(this.near(s, m) - m) < long / 2) far = Math.max(far, off + wide / 2);
    return far;
  }

  /** Height of the ground `d` metres off the asphalt. `y`: as it was surveyed, `road`: the edge of the road. Streets, drives and footpaths stay as they are. */
  at(s: number, side: number, d: number, y: number, road: number, e: number, n: number): number {
    const p = this.part(s, side);
    if (!p || d < 0.25) return y;
    let out = y;
    for (const [a, b, , d0, d1, high] of p.banks) out += (road + high - out) * within(this.near(s, (a + b) / 2), a, b, RUN) * within(d, d0 + FOOT / 2, d1 - FOOT / 2, FOOT);
    for (const [a, b, , mid, half, deep] of p.ditches) { const t = 1 - Math.min(1, Math.abs(d - mid) / half); out -= deep * smooth(t, 0, 0.8) * within(this.near(s, (a + b) / 2), a, b, RUN); }
    for (const [m, , off, long, wide, high] of p.mounds) { const r = Math.hypot((this.near(s, m) - m) / (long / 2), (d - off) / (wide / 2)); if (r < 1) out += high * (1 - r * r) ** 2 * (1 + 0.5 * r * r); }
    if (out === y || !this.paving) return out;
    // On the way to a paved place it evens out within a metre and a half.
    const gap = Math.min(d < 1.6 ? 9 : this.paving.gap(e, n), this.paving.dirtGap(e, n));
    return y + (out - y) * smooth(gap, 0.15, 1.6);
  }
}
