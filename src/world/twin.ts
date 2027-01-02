/**
 * Where the loop follows a path for bikes, the cars' road beside it: its asphalt, the grit along its edges and the ditch between the two. All of it lies on the fine strip of ground
 * beside the path (ground.ts). The road was seen to lie as high as the path or a little higher, and it runs as evenly as any road.
 */
import type { RouteData } from '../ride/route';
import type { WorldData } from './data';

/** Metres: the grit beside the asphalt, from the road to the bottom of the ditch, the dry strip beside the path, and how flat the bottom is. */
const GRIT = 1.25, BOTTOM = 3, DRY = 0.4, FLAT = 0.25;
type Twin = NonNullable<RouteData['beside']>[number] & { z: number[]; deep: number[] };
const smooth = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Twins {
  private all: { b: Twin; side: number; mid: Float32Array; high: Float32Array; deep: Float32Array }[] = [];

  constructor(private data: WorldData) {
    const { route } = data;
    for (const b of route.data.beside ?? []) {
      if (!b.z || !b.deep) continue;
      const count = b.x.length, k = count >> 1, at = (i: number) => route.at((b.from + i) * route.ds), p = at(k);
      const side = (b.n[k]! - p.n) * p.dx - (b.x[k]! - p.x) * p.dn > 0 ? 1 : -1, mid = new Float32Array(count), high = new Float32Array(count), deep = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        // Straight across from the path, not where a car is at the same metre.
        const q = at(i), along = (j: number) => (b.x[j]! - q.x) * q.dx + (b.n[j]! - q.n) * q.dn, off = (j: number) => ((b.n[j]! - q.n) * q.dx - (b.x[j]! - q.x) * q.dn) * side;
        let j = i;
        while (j + 1 < count && along(j) < 0) j++;
        while (j > 0 && along(j) > 0) j--;
        const o = Math.min(count - 1, j + 1), a = along(j), c = along(o), t = c > a ? Math.min(1, Math.max(0, -a / (c - a))) : 0;
        mid[i] = off(j) + (off(o) - off(j)) * t; high[i] = b.z[j]! + (b.z[o]! - b.z[j]!) * t; deep[i] = b.deep[i]!;
      }
      this.all.push({ b: b as Twin, side, mid, high, deep });
    }
  }

  private find(i: number, side: number) {
    const { route } = this.data;
    for (const q of this.all) { const k = route.wrapIndex(i) - q.b.from, on = k < 0 ? k + route.count : k; if (q.side === side && on < q.mid.length) return { q, k: on }; }
    return null;
  }
  /** Is it on this side of route point `i`? */
  has(i: number, side: number): boolean { return !!this.find(i, side); }
  /** Does it run beside any of these points? */
  within(from: number, to: number, side: number): boolean { for (let i = from; i <= to; i += 4) if (this.has(i, side)) return true; return false; }

  /**
   * The strip across at route point `i`, `hw` metres of which are the path itself: how far off the middle of the path its points are and how high they lie, none of it where
   * the asphalt of both is still the same. `path`: the height of the path's edge; `isle`: how much wider the road is there on either side of its middle; `last`: where the strip ends.
   */
  row(i: number, side: number, hw: number, path: number, isle: number, last: number, land: (d: number) => number): { d: number[]; y: number[] } | null {
    const hit = this.find(i, side);
    if (!hit) return null;
    const { q, k } = hit, half = q.b.half + isle, near = Math.max(0.5, q.mid[k]! - half - hw), far = Math.max(near + 0.6, q.mid[k]! + half - hw), road = q.high[k]! - 0.055, middle = Math.max(near + 0.3, Math.min(far - 0.3, q.mid[k]! - hw));
    // A ditch needs room; its banks are never steeper than grass holds. Where a street or a drive leads across there is none.
    const grit = Math.min(GRIT, Math.max(0.1, near - 0.8)), out = near - grit, low = Math.max(DRY + 0.9, near - BOTTOM), wide = Math.min(low - DRY, out - low);
    const p = this.data.route.at(i * this.data.route.ds), spot = hw + Math.min(low, near / 2), e = p.x - p.dn * side * spot, n = p.n + p.dx * side * spot, { paving } = this.data;
    const room = Math.max(0.4, Math.min(low, near - low) - 0.35), free = wide < 0.5 ? 0 : smooth(Math.min(paving.gap(e, n), paving.dirtGap(e, n)), Math.min(0.2, room / 3), room);
    const flat = Math.min(FLAT, Math.max(0.02, wide / 4)), base = (d: number) => path + (road - path) * smooth(d, DRY, out), hollow = Math.min(q.deep[k]!, (low - DRY - flat) * 0.85, (out - low - flat) * 0.6) * free;
    const at = (d: number) => {
      if (d >= near && d <= far) return road + 0.03 * (1 - Math.abs(d - middle) / Math.max(0.3, d < middle ? middle - near : far - middle)); // a little higher in the middle
      if (d > far) { const t = smooth(d, far + GRIT, far + 7); return (road - 0.03 * Math.min(1, (d - far) / GRIT)) * (1 - t) + land(hw + d) * t - 0.25 * Math.sin(Math.PI * smooth(d, far + GRIT, far + 4.5)) * (1 - t); }
      if (d > out) return road - 0.04 * ((near - d) / grit) - hollow * 0.06 * ((near - d) / grit);
      return base(d) - hollow * (d < low ? smooth(d, DRY, low - flat) : 1 - 0.94 * smooth(d, low + flat, out));
    };
    const s = Math.max(DRY + 0.05, low - flat), t = Math.min(out - 0.05, low + flat), D = [-0.12, 0.1, Math.min(DRY, near - 0.2), DRY + (s - DRY) * 0.35, DRY + (s - DRY) * 0.7, s, t, t + (out - t) * 0.5, out, near - 0.02, near + 0.1, middle, far - 0.1, far + 0.02, far + GRIT, far + 2.2, far + 3.2, far + 4.5];
    for (let c = 1, from = far + 4.5; c <= 4; c++) D.push(from + ((Math.max(last - hw, far + 12) - from) * c) / 4);
    for (let c = 2; c < D.length; c++) D[c] = Math.max(D[c]!, D[c - 1]! + 0.01);
    return { d: D.map((v) => hw + v), y: D.map((v, c) => (c === 0 ? path - 0.05 : c === 1 ? path : c === D.length - 1 ? land(hw + v) : at(v))) };
  }
}
