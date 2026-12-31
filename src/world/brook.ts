/**
 * Rivers and brooks that the loop crosses: their beds, the water in them and the sides of the bridges. The heights of the land have a point every 6 m, too few for a bed five metres wide,
 * so there the ground gets a net of its own, five times as fine. tools/loop/world.py knows where the water runs and how high it stands.
 */
import * as THREE from 'three';
import { Buf, box, Frame, hex, type RGB } from './buildings';

type P2 = [number, number];

export interface BrookData {
  /** Width of the water in metres, 0 for a bed that is overgrown. */
  wide: number;
  /** Its middle, a point every few metres: east, north and how high the water stands. */
  line: [number, number, number][];
  /** Where the road stands on a bridge: from, to, side, metres from the asphalt to its edge, what that is made of. */
  decks: [number, number, number, number, Side][];
  /** Edges of other bridges there, the water to the right of them. */
  walls: [Side, P2[]][];
}
/** Of what the side of a bridge is made. */
export type Side = 'concrete' | 'old concrete' | 'steel';

const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Metres over which a bed runs out at its ends, how steep the banks are, and how deep the water is. */
const END = 14, BANK = 0.72, DEEP = 0.5;
const COLOURS: Record<Side, [beam: string, wall: string]> = { concrete: ['#a5a198', '#8d8980'], 'old concrete': ['#8f8b81', '#77736a'], steel: ['#4b2b22', '#77736a'] };

interface Found { d: number; half: number; level: number; end: number; u: number }

/** Farther than this from the middle of a brook nobody asks for it, and its banks have long run out. */
const FAR = 40;
/** So many stretches of a brook lie in one box: what is far from the box need not be measured against each of them. */
const TOGETHER = 6;
interface Box { from: number; to: number; e0: number; e1: number; n0: number; n1: number }
const boxed = (line: BrookData['line'], from: number, to: number): Box => {
  const p = line.slice(from - 1, to + 1), e = p.map((q) => q[0]), n = p.map((q) => q[1]);
  return { from, to, e0: Math.min(...e), e1: Math.max(...e), n0: Math.min(...n), n1: Math.max(...n) };
};
/** Square of the metres from a place to a box. */
const away = (b: Box, e: number, n: number) => { const x = Math.max(b.e0 - e, 0, e - b.e1), y = Math.max(b.n0 - n, 0, n - b.n1); return x * x + y * y; };

export class Brooks {
  private boxes: { all: Box; parts: Box[]; long: number[] }[];

  constructor(readonly list: BrookData[]) {
    this.boxes = list.map(({ line }) => {
      const long = [0], last = line.length - 1, parts: Box[] = [];
      for (let i = 1; i <= last; i++) long.push(long[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
      for (let i = 1; i <= last; i += TOGETHER) parts.push(boxed(line, i, Math.min(last, i + TOGETHER - 1)));
      return { all: boxed(line, 1, last), parts, long };
    });
  }

  /** The brook at a place, if one is near. */
  find(e: number, n: number): Found | null {
    let best: Found | null = null;
    for (let k = 0; k < this.boxes.length; k++) {
      const { all, parts, long } = this.boxes[k]!;
      if (away(all, e, n) >= FAR * FAR) continue;
      const { line, wide } = this.list[k]!;
      let least = FAR * FAR, at = -1, level = 0;
      for (const part of parts) if (away(part, e, n) < least) for (let i = part.from; i <= part.to; i++) {
        const a = line[i - 1]!, b = line[i]!, x = b[0] - a[0], y = b[1] - a[1], t = Math.min(1, Math.max(0, ((e - a[0]) * x + (n - a[1]) * y) / (x * x + y * y))), p = a[0] + x * t - e, q = a[1] + y * t - n, d = p * p + q * q;
        if (d < least) { least = d; at = long[i - 1]! + (long[i]! - long[i - 1]!) * t; level = a[2] + (b[2] - a[2]) * t; }
      }
      if (at < 0) continue;
      const d = Math.sqrt(least);
      if (best && best.d - best.half < d - wide / 2) continue;
      best = { d, half: Math.max(0.15, (wide / 2) * (1 + 0.1 * Math.sin(at * 0.31 + k) + 0.05 * Math.sin(at * 0.83))), level, end: Math.min(at, long[line.length - 1]! - at), u: at };
    }
    return best;
  }

  /** Height of the ground at a place where the land would be `land` high without the water. `free`: how much of the bed may be there, 0 under a street. */
  bed(e: number, n: number, land: number, free: () => number = () => 1): number {
    const q = this.find(e, n);
    if (!q) return land;
    const x = q.d - q.half, foot = q.level - 0.1;
    if (foot + x * BANK > land + 0.6) return land;
    const deep = x < 0 ? foot - DEEP * smooth(-x, 0, Math.max(0.3, Math.min(1.4, q.half))) : foot + x * BANK * (1 + 0.16 * Math.sin(q.u * 0.47) + 0.1 * Math.sin(q.u * 1.13 + 2));
    // Its upper edge is worn round.
    const over = land - deep, round = over <= -0.5 ? land : over >= 0.5 ? deep : land - (over + 0.5) ** 2 / 2;
    const much = smooth(q.end, 0, END);
    return much > 0 && round < land ? land + (round - land) * much * free() : land;
  }

  /** Does water stand here, or so near that no grass grows? */
  wet(e: number, n: number): boolean { const q = this.find(e, n); return !!q && q.d < q.half - 0.15 && q.half > 0.2; }

  /** Is this within `reach` metres of the side of a bridge that is not the loop's own? */
  onSide(e: number, n: number, reach: number): boolean {
    return this.list.some(({ walls }) => walls.some(([, line]) => line.slice(1).some((b, i) => {
      const a = line[i]!, x = b[0] - a[0], y = b[1] - a[1], t = Math.min(1, Math.max(0, ((e - a[0]) * x + (n - a[1]) * y) / (x * x + y * y || 1)));
      return Math.hypot(a[0] + x * t - e, a[1] + y * t - n) < reach;
    })));
  }

  /** Is the bed, with its banks, within `reach` metres? */
  near(e: number, n: number, reach: number): boolean { const q = this.find(e, n); return !!q && q.d < q.half + reach; }

  /** Metres from the asphalt to the edge of the bridge on this side of the road, or null where there is none. */
  edge(s: number, side: number): number | null {
    for (const { decks } of this.list) for (const [a, b, on, off] of decks) if (on === side && s >= a && s <= b) return off;
    return null;
  }

  /** The water of brook `k`, if any can be seen in it. */
  water(k: number): THREE.BufferGeometry | null {
    const { wide, line } = this.list[k]!, pos: number[] = [], idx: number[] = [];
    if (wide < 0.4) return null;
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, half = (wide / 2) * 1.15 + 0.6;
      for (const w of [1, -1]) pos.push(p[0] - ((b[1] - a[1]) / l) * w * half, p[2], -(p[1] + ((b[0] - a[0]) / l) * w * half));
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    return g;
  }

  /** The side of a bridge along `line`, the water to the right of it: a beam, the shade below it, and the walls on which it rests. `reach`: metres out to its face. */
  side(b: Buf, of: Side, line: P2[], reach: number, ground: (e: number, n: number) => number): void {
    const [beam, wall] = COLOURS[of].map((c) => hex(c)) as [RGB, RGB], dark: RGB = [0.012, 0.012, 0.011], high = of === 'steel' ? 0.42 : 0.62;
    const mid = line[Math.floor(line.length / 2)]!, low = (this.find(mid[0], mid[1])?.level ?? ground(mid[0], mid[1]) - 2) - 0.7;
    line.slice(1).forEach((q, i) => {
      const p = line[i]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.05) return;
      const de = (q[0] - p[0]) / l, dn = (q[1] - p[1]) / l, inside = (w: P2) => Math.max(...[0.1, 0.8, 1.5].map((o) => ground(w[0] - dn * o, w[1] + de * o))), y0 = inside(p), y1 = inside(q), slope = (y1 - y0) / l, last = i === line.length - 2;
      const f = new Frame([p[0], y0 + 0.03, -p[1]], [de, slope, -dn], [0, 1, 0]), skip = `${i ? 'l' : ''}${last ? '' : 'r'}`; // u along the bridge, v up, w outward over the water
      box(b, f, 0, l, -high, 0, 0, reach, beam, skip);
      box(b, f, 0, l, low - y0, -high, 0, reach - 0.14, i && !last ? dark : wall, `t${skip}`);
    });
  }
}

/** How many times finer than the terrain grid the net over a brook is. */
export const FINER = 5;

/** The squares of the terrain grid through which a brook runs, and the finer net in them. */
export class Bed {
  /** Heights of the finer points of each square, row by row, by the square's place in the grid. */
  readonly squares = new Map<number, Float32Array>();
  /** Points of the grid that have to go down, so that the coarse ground stays below the finer one, and how low. */
  readonly dug = new Map<number, number>();
  /** To which brook each square belongs, also those around them: there the net is no finer, but the coarse ground is pulled down with its corners. */
  private readonly of = new Map<number, number>();

  /** `at`: the ground as it shall be, `land`: as it was, all by places in metres, `under`: how high the net may be there, so that it stays below the strip beside the road. */
  constructor(brooks: Brooks, private half: number, private step: number, private grid: number, at: (e: number, n: number) => number, land: (e: number, n: number) => number, under: (e: number, n: number, y: number) => number) {
    const fine = step / FINER;
    brooks.list.forEach(({ line }, which) => { for (const p of line) {
      const i0 = Math.floor((p[0] + half) / step), j0 = Math.floor((half - p[1]) / step), r = 3;
      for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
        const k = j * grid + i;
        if (i < 1 || j < 1 || i > grid - 3 || j > grid - 3 || this.squares.has(k)) continue;
        const h = new Float32Array((FINER + 1) ** 2);
        let most = 0, low = Infinity;
        for (let b = 0; b <= FINER; b++) for (let a = 0; a <= FINER; a++) {
          const e = i * step - half + a * fine, n = half - j * step - b * fine, y = at(e, n), down = under(e, n, y);
          h[b * (FINER + 1) + a] = down; low = Math.min(low, down); most = Math.max(most, Math.abs(land(e, n) - y));
        }
        if (most < 0.004) continue;
        this.squares.set(k, h); this.of.set(k, which);
        for (const o of [k, k + 1, k + grid, k + grid + 1]) this.dug.set(o, Math.min(this.dug.get(o) ?? Infinity, low - 1.2));
      }
    } });
    for (const k of this.squares.keys()) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (!this.of.has(k + b * grid + a)) this.of.set(k + b * grid + a, this.of.get(k)!);
  }

  /** The height on the finer net, or null outside of it. */
  over(e: number, n: number): number | null {
    const u = (e + this.half) / this.step, v = (this.half - n) / this.step, i = Math.floor(u), j = Math.floor(v), h = this.squares.get(j * this.grid + i);
    if (!h) return null;
    const x = Math.min(FINER - 1e-6, (u - i) * FINER), y = Math.min(FINER - 1e-6, (v - j) * FINER), a = Math.floor(x), b = Math.floor(y), fu = x - a, fv = y - b, o = b * (FINER + 1) + a;
    const nw = h[o]!, ne = h[o + 1]!, sw = h[o + FINER + 1]!, se = h[o + FINER + 2]!;
    return fu + fv <= 1 ? nw + (ne - nw) * fu + (sw - nw) * fv : se + (sw - se) * (1 - fu) + (ne - se) * (1 - fv);
  }

  /** The net over brook `which`. `before`: how high a point of the coarse grid is drawn without the brook, `at`: heights by places, for the light on the banks. */
  shape(which: number, before: (i: number, j: number) => number, at: (e: number, n: number) => number): THREE.BufferGeometry {
    const pos: number[] = [], nor: number[] = [], idx: number[] = [], { half, step, grid } = this, v = new THREE.Vector3();
    const put = (e: number, y: number, n: number) => { v.set(at(e - 0.6, n) - at(e + 0.6, n), 1.2, -(at(e, n - 0.6) - at(e, n + 0.6))).normalize(); pos.push(e, y, -n); nor.push(v.x, v.y, v.z); };
    const square = (k: number, m: number, y: (a: number, b: number) => number) => {
      const i = k % grid, j = Math.floor(k / grid), first = pos.length / 3, w = m + 1;
      for (let b = 0; b <= m; b++) for (let a = 0; a <= m; a++) put((i + a / m) * step - half, y(a, b), half - (j + b / m) * step);
      for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { const o = first + b * w + a; idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); }
    };
    for (const [k, own] of this.of) if (own === which) {
      const h = this.squares.get(k);
      if (h) square(k, FINER, (a, b) => h[b * (FINER + 1) + a]!); else square(k, 1, (a, b) => before((k % grid) + a, Math.floor(k / grid) + b));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    return g;
  }
}
