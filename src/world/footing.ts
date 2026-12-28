/** What is under somebody beside the loop: the asphalt, a raised pavement behind its kerb, or the ground. */
import type { WorldContext } from './types';

/** Kerb stones: how high, and how wide. */
export const KERB_H = 0.1, KERB_W = 0.15;
/** Where the slabs of a pavement `w` metres wide meet, in metres from the asphalt. Between these lines it is flat. */
export const slabs = (w: number) => [KERB_W - 0.01, 0.6, 1.1, w];

/** Height at `s` metres along the way the rider goes just now, `x` metres right of the centre line. */
export function footing(ctx: WorldContext, s: number, x: number): number {
  const { route, way } = ctx, p = way.at(s), road = p.z - Math.abs(x) * 0.018, off = Math.abs(x);
  if (off < 2) return road;
  // The road's own lists count along the loop clockwise.
  const back = way !== route, at = back ? route.length - s : s, side = x > 0 !== back ? -1 : 1, half = ctx.roadHalfAt(at, side), out = off - half;
  if (out <= 0) return road;
  const ground = (o: number) => { const to = Math.sign(x) * (half + o); return ctx.heightAt(p.x + p.dn * to, p.n - p.dx * to); }, q = route.wrap(at);
  const width = Math.max(0, ...ctx.paving.info.pavements.filter(([s0, s1, where]) => where === side && q > s0 && q < s1).map(([s0, s1, , w0, w1 = w0]) => w0 + ((w1 - w0) * (q - s0)) / (s1 - s0)));
  if (out >= width) {
    // Behind a bay for buses the pavement has a kerb of its own (crossroads.ts).
    const there = ground(out), { paving } = ctx, e = p.x + p.dn * x, n = p.n - p.dx * x;
    if (!paving.info.paved) return there;
    const kerb = paving.asphaltGap(e, n);
    if (kerb <= 0 || kerb > 2.5 || paving.gap(e, n) > 0 || !paving.kerbed(e, n, kerb)) return there;
    return Math.max(there + 0.03, ground(out - kerb - 0.1) + (KERB_H - 0.008) * Math.min(1, kerb / 0.2));
  }
  // The slabs lie as flat as in the picture (streets.ts), or a wheel would sink into them.
  const lines = slabs(width), k = Math.max(1, lines.findIndex((o) => o >= out)), stone = p.z - half * 0.018 + KERB_H - 0.008, level = (i: number) => (i ? Math.max(stone, ground(lines[i]!) + 0.03) : stone);
  const top = level(k - 1) + (level(k) - level(k - 1)) * Math.max(0, Math.min(1, (out - lines[k - 1]!) / (lines[k]! - lines[k - 1]!)));
  // A tyre takes a little way to climb the stone.
  return road + (top - road) * Math.min(1, out / 0.2);
}
