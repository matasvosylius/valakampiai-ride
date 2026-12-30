/**
 * Heights of the land. A small map has a point every few metres everywhere. A large one keeps those only in blocks near the road, and every
 * fourth of them elsewhere: the ground far away is drawn no finer than that (ground.ts), and a phone could not hold them all.
 */
import type { WorldMeta } from './types';

/** Which blocks of a large map are kept in full: `side` points along each, `at` row from the north times the blocks in a row, plus column. Between every `every`th point elsewhere the land is even. */
export interface Near { every: number; side: number; at: number[] }

export class Heights {
  readonly grid: number;
  readonly half: number;
  readonly step: number;
  private readonly near: Float32Array | null = null;
  /** For each block its place in `near`, or -1. */
  private readonly where: Int32Array | null = null;
  private readonly side: number = 1;
  private readonly every: number = 1;
  private readonly cols: number = 1;
  /** Points along a side of `far`, less two: the last that has a neighbour. */
  private readonly last: number = 0;

  /** `far`: all points of a small map, or the wide net of a large one; `near`: its blocks. In metres above the sea. */
  constructor(meta: Pick<WorldMeta, 'grid' | 'half' | 'step' | 'near'>, private readonly far: Float32Array, near?: Float32Array) {
    this.grid = meta.grid; this.half = meta.half; this.step = meta.step;
    if (!meta.near || !near) return;
    const { every, side, at } = meta.near;
    this.near = near; this.every = every; this.side = side; this.cols = Math.ceil(this.grid / side); this.last = (this.grid - 1) / every - 1;
    this.where = new Int32Array(this.cols * this.cols).fill(-1);
    at.forEach((block, i) => { this.where![block] = i; });
  }

  /** The height at one point of the grid: column from the west, row from the north. Both have to be on the map. */
  at(i: number, j: number): number {
    if (!this.near) return this.far[j * this.grid + i]!;
    const { side, every, far, last } = this, a = Math.floor(i / side), b = Math.floor(j / side), k = this.where![b * this.cols + a]!;
    if (k >= 0) return this.near[(k * side + j - b * side) * side + i - a * side]!;
    // On the same triangles as the ground is drawn with there.
    const c = Math.min(last, Math.floor(i / every)), r = Math.min(last, Math.floor(j / every)), u = i / every - c, v = j / every - r, o = r * (last + 2) + c;
    const nw = far[o]!, ne = far[o + 1]!, sw = far[o + last + 2]!, se = far[o + last + 3]!;
    return u + v <= 1 ? nw + (ne - nw) * u + (sw - nw) * v : se + (sw - se) * (1 - u) + (ne - se) * (1 - v);
  }

  /** The height at any place, metres east and north. The same triangles as in the ground that is drawn, so that things sit exactly on it. */
  over(e: number, n: number): number {
    const { grid, half, step } = this;
    const u = Math.min(grid - 1.001, Math.max(0, (e + half) / step));
    const v = Math.min(grid - 1.001, Math.max(0, (half - n) / step));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const a = this.at(i, j), b = this.at(i + 1, j), c = this.at(i, j + 1), d = this.at(i + 1, j + 1);
    return fu + fv <= 1 ? a + (b - a) * fu + (c - a) * fv : d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
  }

  /** The highest point, or `least` if that is higher. */
  top(least: number): number {
    let most = least;
    for (const list of [this.far, this.near ?? []]) for (const h of list) if (h > most) most = h;
    return most;
  }
}
