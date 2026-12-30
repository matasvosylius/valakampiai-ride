/** Finds a place beside the loop where somebody can lay down the bike and walk to a tree: on natural ground, away from houses. */
import { FACES, lying, walk, type Verge } from '../ride/stop';
import { inValakampiai } from '../maps';
import { aloft } from './decks';
import type { Plant } from './understorey';
import type { WorldContext } from './types';
import { yardMask } from './yards';

/** Metres to keep from walls, and along the loop from stops, crossings and the bridge with its junction. */
const HOUSE = 13, STOP = 18, CROSSING = 9, BRIDGE = inValakampiai<[number, number]>([2625, 2840], [-1, -1]);

export class Verges {
  private garden: (e: number, n: number) => boolean;
  /** Posts, poles, signs and benches: [east, north]. */
  private things: [number, number][];

  constructor(private ctx: WorldContext, private plants: (e: number, n: number, reach: number) => Plant[]) {
    const { poles, posts, twins, masts = [], bollards, flex, signs, things } = ctx.paving.info;
    this.garden = yardMask(ctx);
    this.things = [...posts, ...twins, ...masts.map(([e, n]): [number, number] => [e, n]), ...bollards, ...flex, ...poles.flatMap((p) => (p.strut ? [p.p, p.strut] : [p.p])), ...[...signs, ...things].map(([e, n]): [number, number] => [e, n])];
  }

  /** The best place near `s` metres along the way the rider goes just now, for a bike that stands `x` metres right of the centre line. Null if there is none. */
  find(s: number, x: number): Verge | null {
    const { ctx } = this, { way, route, meta, paving } = ctx, back = way !== route, L = route.length, on = route.wrap(back ? L - s : s), side = back ? 1 : -1;
    const off = (a: number) => Math.abs(route.close(a, on) - on);
    if (on > BRIDGE[0] && on < BRIDGE[1] || [-12, 0, 12].some((a) => aloft(meta.decks, on + a))) return null;
    if (meta.stops.some(([a, where]) => where === side && off(a) < STOP) || meta.crossings.some((a) => off(a) < CROSSING)) return null;
    if (paving.info.pavements.some(([a, b, where]) => where === side && on > a - 10 && on < b + 10)) return null;

    const p = way.at(s), edge = ctx.roadHalfAt(on, side) - x, near = this.plants(p.x + p.dn * (x + 4), p.n - p.dx * (x + 4), 9);
    const east = (r: number, a: number) => p.x + p.dn * (x + r) + p.dx * a, north = (r: number, a: number) => p.n - p.dx * (x + r) + p.dn * a;
    const around = this.things.filter(([e, n]) => Math.hypot(e - p.x, n - p.n) < 14);
    /** Metres free of paving, stems, posts and, by half their spread, leaves. */
    const room = (r: number, a: number) => {
      const e = east(r, a), n = north(r, a);
      let d = Math.min(paving.gap(e, n), 3);
      for (const t of near) { const m = Math.hypot(t.e - e, t.n - n); d = Math.min(d, m - t.stem, m - t.spread * 0.6); }
      for (const t of around) d = Math.min(d, Math.hypot(t[0] - e, t[1] - n) - 0.15);
      return d;
    };
    const height = (r: number, a: number) => ctx.heightAt(east(r, a), north(r, a)), road = p.z - x * 0.018;
    // The whole bike has to lie beside the asphalt.
    const grass = edge + 1.15, probe = lying({ right: 4, along: 3, grass }), c = Math.cos(probe.turn), q = Math.sin(probe.turn);
    for (const f of [-0.85, 0, 0.85]) for (const w of [0, -0.6]) if (room(probe.right + c * w + q * f, probe.along - q * w + c * f) < 0.05) return null;
    if (Math.abs(height(probe.right, probe.along) - road) > 0.45) return null;

    const quiet = (r: number, a: number) => { const e = east(r, a), n = north(r, a); return ![[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([u, v]) => this.garden(e + u!, n + v!)) && !meta.buildings.some((b) => b.d < 40 && b.p.some((k) => Math.hypot(k[0] - e, k[1] - n) < HOUSE)); };
    let best: Verge | null = null, top = 0;
    const consider = (right: number, along: number, worth: number) => {
      if (right < edge + 2.4 || right > edge + 6.5 || along < 1.4 || along > 6.5) return;
      const score = worth - Math.abs(right - edge - 4) * 0.35 - Math.abs(along - 3) * 0.25;
      if (score <= top || room(right, along) < 0.3 || !quiet(right, along)) return;
      const spot = { right, along, grass };
      let last = height(probe.right, probe.along);
      for (const w of walk(spot)) {
        const y = height(w.right, w.along);
        if (room(w.right, w.along) < 0.22 || Math.abs(y - last) > 0.16 || Math.abs(y - road) > 1.1) return;
        last = y;
      }
      best = spot; top = score;
    };
    // A tree or a bush to face, or else just the open wood.
    for (const t of near) {
      const de = t.e - east(0, 0), dn = t.n - north(0, 0), r = de * p.dn - dn * p.dx, a = de * p.dx + dn * p.dn;
      const gap = Math.max(t.stem, t.spread * 0.7) + 0.6;
      consider(r - gap * Math.sin(FACES), a - gap * Math.cos(FACES), t.stem ? 4 : 3);
    }
    for (let r = 2.5; r < 6; r += 0.5) for (let a = 1.5; a < 6; a += 0.75) consider(edge + r, a, 1.8);
    return best;
  }
}
