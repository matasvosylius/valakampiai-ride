/** What is under somebody beside the loop: the asphalt, a raised pavement behind its kerb, or the ground. */
import type { WorldContext } from './types';

/** Kerb stones: how high, and how wide. */
export const KERB_H = 0.1, KERB_W = 0.15;

/** Height at `s` metres along the way the rider goes just now, `x` metres right of the centre line. */
export function footing(ctx: WorldContext, s: number, x: number): number {
  const { route, way } = ctx, p = way.at(s), road = p.z - Math.abs(x) * 0.018, off = Math.abs(x);
  if (off < 2) return road;
  // The road's own lists count along the loop clockwise.
  const back = way !== route, at = back ? route.length - s : s, side = x > 0 !== back ? -1 : 1, half = ctx.roadHalfAt(at, side), out = off - half;
  if (out <= 0) return road;
  const ground = ctx.heightAt(p.x + p.dn * x, p.n - p.dx * x), q = route.wrap(at);
  const walk = ctx.paving.info.pavements.some(([s0, s1, where, w0, w1 = w0]) => where === side && q > s0 && q < s1 && out < w0 + ((w1 - w0) * (q - s0)) / (s1 - s0));
  if (!walk) return ground;
  const top = Math.max(p.z - half * 0.018 + KERB_H - 0.008, ground + 0.03);
  // A tyre takes a little way to climb the stone.
  return road + (top - road) * Math.min(1, out / 0.2);
}
