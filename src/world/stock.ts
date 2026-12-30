/**
 * The trees of a long loop, by squares of ground. There are too many to plant them all at the start, so the woods (forest.ts, understorey.ts)
 * take only the squares that can be seen from the road here and a little further on, and let go of those left behind.
 */
import type { Route } from '../ride/route';
import type { Seen } from './seen';
import type { Sheet } from './tiles';
import type { WorldMeta } from './types';

/** Metres along the side of a square and of one stretch of road: the same as in tools/loop/world.py. */
export const PLOT = 64, LEG = 64;
/** Bytes of one tree in trees.bin: east and north in fifths of a metre (or `per` steps to a metre on a large map), height of the ground in centimetres, how tall in sixths of a metre, kind, 16 m steps it is seen from, and how wide its crown is in tenths of a metre if that was noted. */
export const TREE_BYTES = 10;
/** Squares this many away from the rider are planted whatever can be seen: their trees throw shadows onto the road. */
const CLOSE = 2;
/** The same for those with a tall hedge. */
const HEDGED = 4;
/** Stretches of road before and behind the rider whose woods stand ready, and those whose woods may stay. */
const READY = 3, KEEP = 6;

export class Stock {
  private view: DataView;
  /** First tree and number of trees by square. */
  private plots = new Map<number, [number, number]>();
  /** Squares to be seen from each stretch. */
  private views: (Uint16Array | Uint32Array)[] = [];
  private readonly half: number;
  private readonly hmin: number;
  /** Steps to a metre in trees.bin. */
  private readonly per: number;
  readonly across: number;
  /** Squares with hedges high enough to be seen from afar. The map of the trees, from which the views were worked out, does not know them. */
  private hedged = new Set<number>();

  constructor(trees: ArrayBuffer, views: ArrayBuffer, meta: Pick<WorldMeta, 'half' | 'hmin' | 'per'>, route: Route) {
    this.view = new DataView(trees);
    this.half = meta.half; this.hmin = meta.hmin; this.per = meta.per ?? 5;
    this.across = (2 * meta.half) / PLOT;
    const per = this.per;
    const n = trees.byteLength / TREE_BYTES;
    for (let i = 0; i < n; i++) {
      const k = this.square(this.view.getInt16(i * TREE_BYTES, true) / per, -this.view.getInt16(i * TREE_BYTES + 2, true) / per), p = this.plots.get(k);
      if (!p) this.plots.set(k, [i, 1]); else p[1] = i - p[0] + 1;
    }
    const v = new Uint16Array(views);
    for (let o = 0; o < v.length; o += v[o]! + 1) this.views.push(v.subarray(o + 1, o + 1 + v[o]!));
    // A large map has more squares than two bytes can count, so the numbers begin again at 0. Which one is meant is clear from where the road is: all that can be seen from it is near.
    if (this.across ** 2 > 65536) this.views = this.views.map((list, k) => {
      const p = route.at((k + 0.5) * LEG), here = this.square(p.x, -p.n);
      return Uint32Array.from(list, (q) => here + ((((q - here) % 65536) + 98304) % 65536) - 32768);
    });
  }

  /** Lines of tall hedges, east and north. */
  hedge(lines: [number, number][][]) { for (const l of lines) for (const [e, n] of l) this.hedged.add(this.square(e, -n)); }
  /** Squares around one that count whatever the views say. */
  private about(square: number): number[] {
    const out: number[] = [], a = this.across;
    for (let i = -HEDGED; i <= HEDGED; i++) for (let j = -HEDGED; j <= HEDGED; j++) { const q = square + i * a + j; if ((Math.abs(i) <= CLOSE && Math.abs(j) <= CLOSE) || this.hedged.has(q)) out.push(q); }
    return out;
  }

  /** The square around x, z: rows from the north, columns from the west. */
  square(x: number, z: number): number { return Math.floor((z + this.half) / PLOT) * this.across + Math.floor((x + this.half) / PLOT); }
  /** Its western and northern edge. */
  corner(square: number): { x: number; z: number } { return { x: (square % this.across) * PLOT - this.half, z: Math.floor(square / this.across) * PLOT - this.half }; }

  /** The trees of one square, six numbers each: east, north, height of the ground, how tall, kind (forest.ts) with a thousandth for each tenth of a metre of a noted crown, metres from which on nobody sees it. */
  trees(square: number): Float32Array {
    const [from, n] = this.plots.get(square) ?? [0, 0], out = new Float32Array(n * 6), { view: v, per } = this;
    for (let i = 0; i < n; i++) {
      const o = (from + i) * TREE_BYTES;
      out.set([v.getInt16(o, true) / per, v.getInt16(o + 2, true) / per, this.hmin + v.getUint16(o + 4, true) / 100, v.getUint8(o + 6) / 6, v.getUint8(o + 7) + v.getUint8(o + 9) / 1000, v.getUint8(o + 8) * 16], i * 6);
    }
    return out;
  }

  /** All trees in the squares the road runs through and those beside them. */
  beside(route: Route): Float32Array {
    const squares = new Set<number>(), { x, n } = route.data;
    for (let i = 0; i < x.length; i += 8) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) squares.add(this.square(x[i]! + a * PLOT, -n[i]! + b * PLOT));
    const parts = [...squares].map((q) => this.trees(q)), out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  private leg(k: number) { const n = this.views.length; return ((k % n) + n) % n; }
  /** The squares that should stand ready for a rider at x, z, `s` metres along the road, the nearest first; and those that may stay. */
  wanted(x: number, z: number, s: number): { ready: number[]; keep: Set<number> } {
    const here = Math.floor(s / LEG), keep = new Set<number>(), ready = new Set(this.about(this.square(x, z)));
    for (let k = -KEEP; k <= KEEP; k++) for (const q of this.views[this.leg(here + k)]!) { keep.add(q); if (Math.abs(k) <= READY) ready.add(q); }
    for (const q of ready) keep.add(q);
    const far = (q: number) => { const c = this.corner(q); return Math.hypot(c.x + PLOT / 2 - x, c.z + PLOT / 2 - z); };
    return { ready: [...ready].map((q) => ({ q, d: far(q) })).sort((p, q) => p.d - q.d).map((p) => p.q), keep };
  }

  /** What seen.ts says about the short loop, for this one. */
  seen(route: Route, wood: Sheet): Seen {
    const { x: rx, n: rn } = route.data;
    return {
      square: (x, z) => this.square(x, z),
      far: (kind, x, z) => { const v = wood.at(x, -z, 2, 0) * 16; return kind === 'tree' ? v : Math.min(v, 240); },
      from: (x, z) => {
        let best = 0, least = Infinity;
        for (let i = 0; i < rx.length; i += 4) { const d = (rx[i]! - x) ** 2 + (rn[i]! + z) ** 2; if (d < least) { least = d; best = i; } }
        if (least > 400) return null;
        const at = Math.floor((best * route.ds) / LEG), near = new Set<number>();
        for (const k of [-1, 0, 1]) for (const q of this.views[this.leg(at + k)]!) near.add(q);
        for (const q of this.about(this.square(x, z))) near.add(q);
        return (_kind, square) => near.has(square);
      },
    };
  }
}
