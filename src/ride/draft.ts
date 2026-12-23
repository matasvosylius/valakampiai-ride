/** Riding in the wind shadow of others. Everything here is a share of the rider's own air resistance. */

/** Somebody's place on the road, as in traffic.ts, and how fast they go; without a speed they go as fast as the rider. */
interface At { s: number; x: number; v?: number }
/** A car or a bus. */
interface Hull extends At { len: number; wide: number }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Saved right behind one bike, and the most behind several. */
const ONE = 0.34, MANY = 0.46;
/** Saved by somebody close behind, who fills the wake, and lost to somebody right beside. */
const PUSHED = 0.03, BESIDE = 0.025;
/** Right behind a car or a bus, and how far back that fades, in metres. */
const WAKE = { car: [0.26, 5], bus: [0.55, 11] } as const;

/**
 * What `others`, all going the same way, take off the air resistance of somebody at `me`. Best with half a metre or a metre
 * between the wheels (two bikes are then about 2.6 m apart, middle to middle), gone at a dozen metres or a metre to the side.
 * Closer than that it fades again, so that a rider who is only just strong enough settles behind the wheel in front.
 * Whoever leads gains a little too from a wheel close behind, and riding side by side costs a little.
 */
export function shelter(me: At, others: readonly At[], hulls: readonly Hull[] = []): number {
  // Something that stands drags no air along.
  const moves = (o: At) => (o.v === undefined || !me.v ? 1 : clamp(o.v / me.v, 0, 1));
  let open = 1, pushed = 0, beside = 0;
  for (const o of others) {
    const d = o.s - me.s, side = Math.abs(o.x - me.x);
    if (d < -1.9 && d > -4.5 && side < 0.6) pushed = PUSHED * (1 - ease(-d, 2.8, 4.5));
    if (Math.abs(d) < 1.2 && side < 1.6) beside = BESIDE * (1 - ease(Math.abs(d), 0.4, 1.2));
    if (d < 1.95 || d > 14 || side > 1.2) continue;
    const far = Math.exp(-Math.max(0, d - 3) / 4.6) * (1 - ease(d, 9, 14)), near = ease(d, 1.95, 2.55);
    open *= 1 - ONE * far * near * (1 - ease(side, 0.25, 1.2)) * moves(o);
  }
  const bikes = Math.min(MANY, 1 - open);
  let rest = 1 - bikes;
  for (const c of hulls) {
    const d = c.s - c.len / 2 - me.s - 0.9, side = Math.abs(c.x - me.x) - c.wide / 2, [most, back] = WAKE[c.len > 8 ? 'bus' : 'car'];
    if (d < 0 || d > back * 3.5 || side > 0.5) continue;
    rest *= 1 - most * Math.exp(-Math.max(0, d - 1.5) / back) * (1 - ease(d, back * 2, back * 3.5)) * (1 - ease(side, -0.2, 0.5)) * moves(c);
  }
  return Math.max(1 - rest, 0) + (bikes < 0.1 ? pushed : 0) - beside;
}
