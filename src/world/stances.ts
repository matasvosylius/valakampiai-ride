/**
 * What people do on and beside a bike when they are not riding on the hoods: rest at the bus stop, lie on aero bars, hold the
 * bike, walk, and stand by the trees. Points are forward, up, right in metres: from the road under the middle of the bike, or
 * from the ground under the person once they are off it.
 */
import { ANKLE, F, X, clamp, lerp, smooth, PI, type Limb, type Stance, type V3 } from './skeleton';

type P3 = [number, number, number];
const FRONT: P3 = [1, 0.12, 0];
const limb = (k: number, at: P3, bend: P3 = FRONT, pitch = 0, out = 0, grip = 0): Limb => ({ k, at: F(...at), bend: F(...bend), pitch, out, grip });
/** On the pedal, or on the hood. */
const ON = limb(0, [0, 0, 0]);
/** A flat foot on the ground, `out` metres to the right or left. */
const foot = (forward: number, right: number, turned = 0.25): Limb => limb(1, [forward - 0.03, 0.108, right], [1, 0.12, right * 0.6], 0, turned);
const make = (hips: P3, low: number, high: number, o: Partial<Omit<Stance, 'hips' | 'low' | 'high'>>): Stance => ({ hips: F(...hips), low, high, turn: 0, nod: 0, look: 0, tip: 0, feet: [ON, ON], hands: [ON, ON], ...o });

/** Off the saddle and forward on the top tube, forearms crossed over the bars, one foot on the ground, the other on its pedal. */
const BARS = make([-0.12, 0.925, 0.035], -0.13, -0.2, {
  turn: 0.05, nod: 0.1, look: 0.2, feet: [foot(-0.02, 0.32, 0.4), ON],
  hands: [limb(1, [0.452, 0.965, -0.045], [0.375, 0.955, 0.225], -0.95, 0.2), limb(1, [0.47, 1.0, 0.05], [0.385, 0.96, -0.215], -0.9, 0.2)],
});
/** Still on the saddle, one toe down, one hand on the bars and the other on the thigh. */
const SIT = make([-0.235, 1.035, 0.1], 0.08, 0.2, {
  nod: 0.02, look: -0.15, feet: [limb(1, [-0.05, 0.15, 0.36], [1, 0.12, 0.3], 0.35, 0.3), ON],
  hands: [limb(1, [-0.005, 1.04, 0.245], [-0.1, 1.17, 0.36], 0.2, 0.6), limb(1, [0.375, 0.945, -0.075], [0.16, 1.1, -0.33], 0.5, 0.5)],
});
/** Both feet on the ground, the frame between the legs, hands on the bars. */
const ASTRIDE = make([-0.1, 0.945, 0], 0.2, 0.32, {
  nod: 0.03, feet: [foot(-0.12, 0.23, 0.2), foot(-0.04, -0.24, 0.25)],
  hands: [limb(1, [0.36, 0.95, 0.12], [0.1, 1.1, 0.33], 0.45, 0.3), limb(1, [0.36, 0.95, -0.12], [0.1, 1.1, -0.33], 0.45, 0.3)],
});
/** The three ways to wait, numbered as in the traffic. Everybody has the right foot down here; `mirrored` gives the left. */
export const RESTS: readonly Stance[] = [BARS, SIT, ASTRIDE];
/** How far the bike leans to the side of the foot, and where the crank of the foot that stays on its pedal stands. */
export const REST_LEAN = [0.13, 0.15, 0.02] as const, REST_CRANK = 1.0;

/** Elbows on the pads, hands on the ends of the long bars, back flat, looking up from below the brow. */
export const AERO = make([-0.24, 1.07, 0], -0.2, -0.27, {
  nod: 0.1, hands: [limb(1, [0.545, 1.015, 0.05], [0.315, 0.955, 0.118], 0.12, -0.9), limb(1, [0.545, 1.015, -0.05], [0.315, 0.955, -0.118], 0.12, -0.9)],
});
/** Racing on a road bike: hands still on the hoods, elbows bent until the forearms lie flat, back low, eyes up. */
export const LOW = make([-0.235, 1.06, 0], -0.25, -0.38, { nod: -0.06 });
/** Riding with the hands on top, unused by the traffic: straight arms, back a little higher. */
export const TOPS = make([-0.27, 1.06, 0], 0.05, 0.16, { hands: [limb(1, [0.35, 0.95, 0.1], [0.12, 1.12, 0.3], 0.4, 0.4), limb(1, [0.35, 0.95, -0.1], [0.12, 1.12, -0.3], 0.4, 0.4)] });

/** Out of the saddle on a climb: hips over the pedals, hands on the hoods, chest open. */
export const CLIMB = make([-0.1, 1.045, 0], -0.02, 0.07, { nod: 0.0 });
/** The sprint: hips forward and high, back low, hands in the drops, elbows bent outwards, eyes up the road. */
export const SPRINT = make([-0.095, 1.045, 0], -0.3, -0.36, {
  nod: 0.02, hands: [limb(1, [0.375, 0.812, 0.2265], [0.2, 0.98, 0.45], 0.44, 0, 1), limb(1, [0.375, 0.812, -0.2265], [0.2, 0.98, -0.45], 0.44, 0, 1)],
});

// ---- on foot
const FEET: [Limb, Limb] = [foot(0.02, 0.115, 0.16), foot(0.0, -0.115, 0.16)];
const HANG: [Limb, Limb] = [limb(1, [0.07, 0.9, 0.265], [-0.07, 1.16, 0.29], 0.1), limb(1, [0.07, 0.9, -0.265], [-0.07, 1.16, -0.29], 0.1)];
export const STAND = make([0.01, 0.955, 0], 0.5, 0.86, { nod: -0.02, feet: FEET, hands: HANG });
/** Feet apart, both hands in front. */
const RELIEVE = make([0.06, 0.95, 0], 0.62, 0.86, {
  nod: -0.16, feet: [foot(0, 0.17, 0.3), foot(0.02, -0.17, 0.3)],
  hands: [limb(1, [0.215, 0.98, 0.075], [-0.03, 1.13, 0.31], 0.1, -0.3), limb(1, [0.215, 0.98, -0.075], [-0.03, 1.13, -0.31], 0.1, -0.3)],
});
/** Down on bent knees, to lay the bike on the grass or to pick it up. */
const SQUAT = make([-0.16, 0.6, 0], -0.1, 0.05, { nod: 0.1, feet: [foot(0.12, 0.14, 0.2), foot(-0.06, -0.15, 0.3)], hands: [limb(1, [0.3, 0.5, 0.26], [0.1, 0.8, 0.35]), limb(1, [0.16, 0.52, -0.22], [0.0, 0.75, -0.36], 0.2)] });

const mixLimb = (o: Limb, a: Limb, b: Limb, t: number) => {
  // Whoever has no place of their own takes the other's, and only the weight changes.
  const p = a.k > 0 ? a : b, q = b.k > 0 ? b : a;
  o.k = lerp(a.k, b.k, t); o.at.copy(p.at).lerp(q.at, t); o.bend.copy(p.bend).lerp(q.bend, t); o.pitch = lerp(p.pitch, q.pitch, t); o.out = lerp(p.out, q.out, t); o.grip = lerp(p.grip, q.grip, t);
};
const blankLimb = (): Limb => ({ k: 0, at: F(0, 0), bend: F(0, 0), pitch: 0, out: 0, grip: 0 });
export const blank = (): Stance => ({ hips: F(0, 0), low: 0, high: 0, turn: 0, nod: 0, look: 0, tip: 0, feet: [blankLimb(), blankLimb()], hands: [blankLimb(), blankLimb()] });
/** Between two postures. `o` may be one of them. */
export function mix(o: Stance, a: Stance, b: Stance, t: number): Stance {
  o.hips.copy(t < 1 ? a.hips : b.hips).lerp(b.hips, t);
  for (const k of ['low', 'high', 'turn', 'nod', 'look', 'tip'] as const) o[k] = lerp(a[k], b[k], t);
  for (const side of [0, 1] as const) { mixLimb(o.feet[side], a.feet[side], b.feet[side], t); mixLimb(o.hands[side], a.hands[side], b.hands[side], t); }
  return o;
}
const flip = (l: Limb): Limb => ({ ...l, at: l.at.clone().setX(-l.at.x), bend: l.bend.clone().setX(-l.bend.x) });
/** The same with left and right changed over. */
export const mirrored = (s: Stance): Stance => ({ ...s, hips: s.hips.clone().setX(-s.hips.x), turn: -s.turn, look: -s.look, tip: -s.tip, feet: [flip(s.feet[1]), flip(s.feet[0])], hands: [flip(s.hands[1]), flip(s.hands[0])] });
export const LEFT_RESTS: readonly Stance[] = RESTS.map(mirrored);

/** One foot through a step: `p` 0..1, the first 60 % on the ground. Forward and up from under the hips, and how the toes point. */
function step(p: number, stride: number): { f: number; y: number; toe: number } {
  if (p < 0.6) { const q = p / 0.6; return { f: stride * (0.52 - 1.04 * q), y: 0.09 * smooth(0.72, 1, q), toe: 0.75 * smooth(0.66, 1, q) - 0.22 * smooth(0.16, 0, q) }; }
  const q = (p - 0.6) / 0.4;
  return { f: stride * (-0.52 + 1.04 * smooth(0, 1, q)), y: 0.09 + 0.05 * Math.sin(PI * q) - 0.09 * smooth(0.45, 1, q), toe: lerp(0.75, -0.22, smooth(0, 0.8, q)) };
}

/** Everything about the person beside the bike that changes from picture to picture. All 0..1 unless said otherwise. */
export interface OnFoot {
  /** Metres walked, and how much of a full stride they take. */
  walked: number; stride: number;
  squat: number; relieve: number;
  /** Radians: looks up and around while standing there. */
  look: number; nod: number;
}
const walkStance = blank();
/** Standing, walking, squatting or by the trees. */
export function onFoot(o: Stance, w: OnFoot): Stance {
  mix(o, STAND, RELIEVE, w.relieve);
  if (w.squat > 0) mix(o, o, SQUAT, w.squat);
  o.look += w.look; o.nod += w.nod;
  if (w.stride > 0.01) {
    const s = mix(walkStance, STAND, STAND, 0), stride = 0.3 + 0.38 * w.stride, cycle = w.walked / (2 * stride * 1.04 / 1.2);
    for (const side of [0, 1] as const) {
      const p = (cycle + side * 0.5) % 1, q = step(p < 0 ? p + 1 : p, stride), f = s.feet[side], h = s.hands[side], m = side ? -1 : 1;
      f.at.copy(F(q.f - 0.03, 0.108 + q.y, m * 0.085)); f.pitch = q.toe; f.out = 0.1;
      const swing = -q.f * 0.42;
      h.at.z -= swing; h.at.y += Math.abs(swing) * 0.25; h.bend.z -= swing * 0.45;
    }
    s.hips.y += 0.012 * Math.cos(4 * PI * cycle) - 0.028 * w.stride; s.turn = 0.09 * Math.sin(2 * PI * cycle) * w.stride;
    s.high = o.high - 0.06; s.look = o.look; s.nod = o.nod;
    mix(o, o, s, smooth(0, 0.35, w.stride) * (1 - w.squat));
  }
  return o;
}

const TOE = F(0.085, 0.01);
/** Each foot stays on the road for 30% of the cycle, so both feet leave the ground between steps. */
export function run(o: Stance, metres: number): Stance {
  const stride = 2.6, cycle = metres / stride, swing = Math.cos(2 * PI * (cycle - 0.33));
  mix(o, STAND, STAND, 0);
  o.low = 0.44; o.high = 0.78; o.turn = 0.12 * swing;
  o.hips.set(0, 0.9 - 0.036 * Math.cos(4 * PI * (cycle - 0.15)), 0);
  for (const side of [0, 1] as const) {
    const m = side ? -1 : 1, foot = o.feet[side], hand = o.hands[side];
    const p = (cycle + side * 0.5) % 1, flight = Math.max(0, (p - 0.3) / 0.7);
    // Plant the toe, then roll the ankle over it before the foot swings forward.
    const toe = 0.4 + stride * (smooth(0, 1, flight) - p), lift = 0.24 * Math.sin(PI * flight) ** 2;
    foot.pitch = 1.3 * smooth(0.16, 0.44, p) * smooth(0.92, 0.48, p);
    foot.out = 0;
    foot.at.subVectors(ANKLE, TOE).applyAxisAngle(X, -foot.pitch);
    foot.at.x = m * 0.065; foot.at.y += lift; foot.at.z -= toe;
    // The wrist swings in an arc opposite the knee on the same side.
    const arm = 0.54 + 0.67 * m * swing;
    hand.at.set(m * 0.19 - 0.055 * swing, o.hips.y + 0.49 - 0.37 * Math.cos(arm), -0.1 - 0.37 * Math.sin(arm));
    hand.bend.set(m * 0.23, o.hips.y + 0.23, 0.075);
  }
  return o;
}

/** The right leg on its way over the back wheel, 0 = astride, 1 = both feet on the ground at the left of the bike. Seen from the bike. */
export const OVER: readonly (readonly [number, P3])[] = [[0, [-0.15, 0.108, 0.23]], [0.25, [-0.5, 0.6, 0.27]], [0.5, [-0.72, 1.06, 0.02]], [0.72, [-0.52, 0.66, -0.3]], [1, [-0.46, 0.108, -0.245]]];
export function over(out: V3, t: number): V3 {
  const i = Math.max(1, OVER.findIndex(([at]) => at >= t)), [a, p] = OVER[i - 1]!, [b, q] = OVER[i]!, k = smooth(0, 1, clamp((t - a) / (b - a), 0, 1)) * 0.4 + clamp((t - a) / (b - a), 0, 1) * 0.6;
  return out.copy(F(...p)).lerp(F(...q), k);
}
