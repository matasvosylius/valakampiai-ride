/**
 * How the two lads by the flats in Kazlų Rūda look and move, the speaker one of them carries on a strap, and the front doors they come out of. Both are made up. Modelled from distance
 * fields, with bones to dance, run and shout on. What they are up to is decided in ride/lads.ts.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLATS, lasts, strideOf, type Lad as Man, type Lads } from '../ride/lads';
import { BPM } from '../sound/tune';
import { planHouses, type HousePlan } from './buildings';
import { footing } from './footing';
import { F, PI, V, clamp, ease, lerp, smooth, type V3 } from './skeleton';
import { both, cone, ellipsoid, fieldNormals, normals, skinOf, smax, smin, type Field, type Mesh } from './solid';
import type { WorldContext } from './types';

/** Where the joints are when they stand with their arms half raised, as [name, parent, forward, up, right]. The left side is the right one mirrored. */
const RIGHT = [['arm', 'chest', -0.012, 1.447, 0.192], ['fore', 'arm', -0.022, 1.241, 0.398], ['hand', 'fore', 0, 1.061, 0.58], ['thigh', 'hips', 0, 0.925, 0.095], ['shank', 'thigh', 0.006, 0.505, 0.104], ['foot', 'shank', -0.022, 0.092, 0.112]] as const;
type Limb = (typeof RIGHT)[number][0];
type Joint = 'hips' | 'belly' | 'chest' | 'neck' | 'head' | `${Limb}${'R' | 'L'}`;
const JOINTS: readonly (readonly [Joint, Joint | '', number, number, number])[] = [
  ['hips', '', 0, 0.97, 0], ['belly', 'hips', 0, 1.08, 0], ['chest', 'belly', 0, 1.24, 0], ['neck', 'chest', -0.01, 1.5, 0], ['head', 'neck', 0.004, 1.6, 0],
  ...(['R', 'L'] as const).flatMap((k) => RIGHT.map(([name, parent, f, y, x]) => [`${name}${k}`, (/hips|chest/.test(parent) ? parent : parent + k), f, y, k === 'R' ? x : -x] as [Joint, Joint, number, number, number])),
];
export const NAMES = JOINTS.map((j) => j[0]), joint = Object.fromEntries(JOINTS.map(([n, , f, y, x]) => [n, F(f, y, x)])) as Record<Joint, V3>;
/** Which skin each bone moves: a line from the joint to here, and how thick the flesh is around it. */
const REACH: Record<string, [V3, number]> = {
  hips: [F(0, 0.9), 0.13], belly: [F(0, 1.17), 0.115], chest: [F(0, 1.42), 0.14], neck: [F(0.002, 1.58), 0.055], head: [F(0.01, 1.78), 0.08],
  arm: [F(-0.022, 1.255, 0.385), 0.045], fore: [F(-0.002, 1.075, 0.565), 0.034], hand: [F(0.01, 0.99, 0.65), 0.03], thigh: [F(0.006, 0.52, 0.104), 0.075], shank: [F(-0.02, 0.11, 0.112), 0.045], foot: [F(0.12, 0.03, 0.12), 0.04],
};

export interface Looks {
  /** 0 to 1: how heavy his muscles are. */
  muscle: number;
  skin: string; hair: string; beard: number;
  /** How thick the hair on top is, metres. */
  crop: number;
  wears: 'shorts' | 'sweats'; cloth: string; stripe: string; shoes: string; glasses: string;
  size: number;
  /** The colour of a tight vest without sleeves, for whoever wears one, and whether he has a moustache. */
  vest?: string; moustache?: boolean;
}
export const LADS: readonly [Looks, Looks] = [
  { muscle: 1, skin: '#c69170', hair: '#2a1e15', beard: 1, crop: 0.007, wears: 'shorts', cloth: '#1f8a8c', stripe: '#eef0ec', shoes: '#e9e9e4', glasses: '#16181c', size: 1.01 },
  { muscle: 0.82, skin: '#cf9f80', hair: '#6d4f30', beard: 0, crop: 0.017, wears: 'sweats', cloth: '#7d8187', stripe: '#d9dad8', shoes: '#26292e', glasses: '#2b1a12', size: 1.03 },
];

/** Joins shapes softly, `k` metres wide. */
const join = (list: Field[], k: number): Field => (x, y, z) => { let d = list[0]!(x, y, z); for (let i = 1; i < list.length; i++) d = smin(d, list[i]!(x, y, z), k); return d; };

const nape = (muscle: number) => cone(F(-0.016, 1.47), F(0.006, 1.61), 0.0625 + 0.004 * muscle, 0.057);
/** From the neck down to the shoulder. */
const slope = (muscle: number) => cone(F(-0.03, 1.525, 0.02), F(-0.028, 1.462, 0.14), 0.041 + 0.006 * muscle, 0.036 + 0.006 * muscle);
/** From the waist up without head and hands, and the legs below the shorts. */
function bare({ muscle: m, wears }: Looks): Field {
  const c = (f0: number, y0: number, x0: number, f1: number, y1: number, x1: number, r0: number, r1: number) => cone(F(f0, y0, x0), F(f1, y1, x1), r0, r1), e = (f: number, y: number, x: number, along: number, up: number, wide: number) => ellipsoid(F(f, y, x), wide, up, along);
  const trunk = join([
    e(-0.008, 1.3, 0, 0.106, 0.185, 0.146), e(-0.015, 1.4, 0.06, 0.078, 0.065, 0.122), c(-0.035, 1.37, 0.108, -0.012, 1.14, 0.062, 0.07 + 0.01 * m, 0.05), slope(m),
    e(0, 1.09, 0, 0.082, 0.15, 0.12), e(-0.012, 0.95, 0, 0.105, 0.11, 0.146), e(0.03, 1.06, 0, 0.056, 0.115, 0.08),
  ], 0.05);
  // What training gives: chest, six packs, the lines beside them, serratus, shoulder blades. Muscles lie on it, and grooves are cut between them.
  const pecs = join([e(0.064, 1.352, 0.078, 0.036 + 0.013 * m, 0.058, 0.08), e(0.05, 1.395, 0.09, 0.034 + 0.008 * m, 0.036, 0.07)], 0.03), abs = [[1.205, 0.022], [1.147, 0.0235], [1.088, 0.0235]].map(([y, w]) => e(0.0735, y!, 0.0315, 0.023, 0.0275, w! + 0.004)), low = e(0.066, 1.02, 0.026, 0.022, 0.05, 0.026);
  const side = c(0.045, 1.17, 0.103, 0.056, 1.03, 0.092, 0.026, 0.03), ribs = [[1.262, 0.128], [1.225, 0.126], [1.19, 0.12]].map(([y, x]) => c(0.045, y!, x!, 0.012, y! + 0.022, x! + 0.012, 0.012, 0.009)), blade = join([e(-0.088, 1.385, 0.088, 0.03, 0.07, 0.056), c(-0.075, 1.3, 0.075, -0.06, 1.14, 0.03, 0.034, 0.03)], 0.03);
  const middle = c(0.13, 1.4, 0, 0.112, 1.0, 0, 0.012, 0.01), spine = c(-0.146, 1.44, 0, -0.118, 1.02, 0, 0.024, 0.022), navel = e(0.1, 1.052, 0, 0.018, 0.009, 0.008), vee = c(0.1, 1.022, 0.108, 0.115, 0.95, 0.05, 0.009, 0.009);
  const neck = nape(m), cords = c(0.012, 1.6, 0.045, 0.045, 1.47, 0.018, 0.012, 0.011);
  const arm = join([e(-0.012, 1.442, 0.197, 0.062 + 0.006 * m, 0.066, 0.062), c(-0.012, 1.44, 0.2, -0.02, 1.252, 0.387, 0.043 + 0.004 * m, 0.034)], 0.022), upper = join([c(0.008, 1.372, 0.266, 0.008, 1.296, 0.342, 0.038 + 0.007 * m, 0.033 + 0.004 * m), c(-0.034, 1.398, 0.242, -0.036, 1.3, 0.34, 0.034 + 0.007 * m, 0.029 + 0.002 * m)], 0.014);
  const fore = join([c(-0.022, 1.241, 0.398, 0, 1.061, 0.58, 0.036, 0.0255), c(-0.002, 1.222, 0.418, 0.004, 1.145, 0.496, 0.034 + 0.004 * m, 0.024), c(-0.03, 1.215, 0.43, -0.012, 1.13, 0.51, 0.032 + 0.003 * m, 0.022)], 0.012);
  const leg = join([c(0.004, 0.72, 0.1, 0.008, 0.5, 0.104, 0.07, 0.05), c(0.004, 0.49, 0.104, -0.022, 0.1, 0.112, 0.048, 0.034), e(-0.032, 0.372, 0.096, 0.042, 0.09, 0.034), e(-0.032, 0.385, 0.122, 0.042, 0.085, 0.032), e(0.03, 0.505, 0.104, 0.03, 0.036, 0.032)], 0.018), knee = wears === 'sweats' ? 0.2 : 0.7;
  // Under the clothes there is nothing to see, and nothing that could show through. Only what is near is worked out.
  return (x, y, z) => {
    if (y < 0.82) return Math.max(leg(x, y, z), y - knee);
    const limb = x > 0.08 ? smin(smin(arm(x, y, z), upper(x, y, z), 0.026), fore(x, y, z), 0.022) : 1;
    if (x > 0.3) return limb;
    let d = trunk(x, y, z);
    if (z > 0) { d = smin(d, blade(x, y, z), 0.04); d = smax(d, -spine(x, y, z), 0.035); }
    else {
      if (y > 1.2) d = smin(d, pecs(x, y, z), 0.02);
      if (y < 1.3) { for (const a of abs) d = smin(d, a(x, y, z), 0.01); d = smin(d, low(x, y, z), 0.014); d = smin(d, side(x, y, z), 0.018); for (const r of ribs) d = smin(d, r(x, y, z), 0.02); d = smax(d, -navel(x, y, z), 0.012); d = smax(d, -vee(x, y, z), 0.022); }
      d = smax(d, -middle(x, y, z), 0.022);
    }
    if (y > 1.38) d = smin(smin(d, neck(x, y, z), 0.04), cords(x, y, z), 0.014);
    return Math.max(smin(d, limb, 0.024), 0.925 - y);
  };
}
/** How high the clothes sit. */
const WAIST = 0.985;
/** Swimming shorts to above the knee, or tight sweatpants down to a ribbed cuff, with a few soft folds. */
function worn({ wears }: Looks): Field {
  if (wears === 'shorts') {
    const seat = ellipsoid(F(-0.01, 0.94), 0.166, 0.13, 0.124), leg = cone(F(-0.002, 0.9, 0.092), F(0.008, 0.58, 0.114), 0.1, 0.096);
    return (x, y, z) => {
      const fold = 0.0035 * Math.sin(z * 55 + y * 24) * Math.sin(y * 31 + x * 20) + 0.003 * Math.sin((z + x) * 70) * smooth(0.8, 0.6, y);
      return smax(smax(smin(seat(x, y, z), leg(x, y, z), 0.05) + fold, y - WAIST, 0.012), 0.595 - y, 0.016);
    };
  }
  const k = (f0: number, y0: number, x0: number, f1: number, y1: number, x1: number, r0: number, r1: number) => cone(F(f0, y0, x0), F(f1, y1, x1), r0, r1);
  const seat = join([ellipsoid(F(-0.012, 0.935), 0.158, 0.125, 0.116), ellipsoid(F(-0.055, 0.9, 0.062), 0.076, 0.086, 0.078)], 0.03), leg = join([k(0.002, 0.88, 0.09, 0.008, 0.52, 0.104, 0.092, 0.062), ellipsoid(F(0.03, 0.72, 0.1), 0.062, 0.15, 0.06), k(0.006, 0.52, 0.104, -0.02, 0.17, 0.111, 0.06, 0.046), ellipsoid(F(-0.032, 0.375, 0.107), 0.05, 0.1, 0.048)], 0.03);
  return (x, y, z) => {
    // Folds pile up behind the knee and above the cuff.
    const at = Math.max(smooth(0.34, 0.2, y), smooth(0.1, 0.02, Math.abs(y - 0.5)), smooth(0.08, 0.02, Math.abs(y - 0.83)) * 0.8), fold = -0.0036 * at * Math.sin(y * 118 + 34 * z + 20 * x + 2.2 * Math.sin(z * 31 + y * 17) + 1.4 * Math.sin(x * 47)) * (0.65 + 0.35 * Math.sin(z * 23 - y * 41)) + 0.002 * Math.sin(z * 60 + y * 20) * Math.sin(y * 28);
    const cuff = 0.007 * smooth(0.168, 0.158, y);
    return smax(smax(smin(seat(x, y, z), leg(x, y, z), 0.04) + fold * smooth(0.165, 0.19, y) + cuff, y - WAIST, 0.01), 0.112 - y, 0.01);
  };
}
/** A vest without sleeves that hangs over the waistband: straps over the shoulders, deep armholes, a round neck. */
function vest(lad: Looks): Field {
  // It spans what lies under it, and somebody who likes his supper fills it.
  const body = bare(lad), below = worn(lad), belly = ellipsoid(F(0.026, 1.115), 0.148, 0.2, 0.128), ribs = ellipsoid(F(0.02, 1.27), 0.15, 0.16, 0.117), skin: Field = (x, y, z) => smin(body(x, y, z), smin(belly(x, y, z), ribs(x, y, z), 0.05), 0.025);
  return (x, y, z) => {
    const wide = lerp(0.066, 0.1, smooth(1.475, 1.55, y)), neck = y > 1.52 ? 0 : (y - 1.52) / (z < 0 ? 0.125 : 0.07), fold = 0.0028 * Math.sin(y * 62 + z * 30 + 14 * x) * Math.sin(z * 41 - y * 17) * smooth(1.24, 1.05, y);
    const cloth = (y < 1.1 ? smin(skin(x, y, z), below(x, y, z), 0.04) : skin(x, y, z)) - 0.0065 - 0.012 * smooth(1.13, 0.94, y) - fold;
    return smax(smax(smax(cloth, wide * (1 - Math.hypot(x / wide, neck)), 0.004), x - lerp(0.178, 0.119, smooth(1.26, 1.4, y)), 0.005), 0.892 + 0.006 * Math.sin(z * 24) - y, 0.005);
  };
}
/** What can be seen of him, for whatever lies on it: a chain, a strap. */
export const surface = (lad: Looks): Field => both(lad.vest ? ((a, b): Field => (x, y, z) => Math.min(a(x, y, z), b(x, y, z)))(bare(lad), vest(lad)) : bare(lad), 0.004);
const SHOE: Field = (() => { const toe = ellipsoid(F(0.075, 0.032, 0.122), 0.05, 0.047, 0.1), heel = ellipsoid(F(-0.035, 0.045, 0.113), 0.042, 0.05, 0.062), tongue = cone(F(-0.02, 0.06, 0.113), F(-0.018, 0.112, 0.112), 0.045, 0.042); return (x, y, z) => Math.max(smin(smin(toe(x, y, z), heel(x, y, z), 0.05), tongue(x, y, z), 0.03), -y, y - 0.118); })();

const WRIST = joint.handR, ALONG = WRIST.clone().sub(joint.foreR).normalize(), PALM = V(-0.7, -0.71, 0).addScaledVector(ALONG, -V(-0.7, -0.71, 0).dot(ALONG)).normalize(), THUMB = F(1, 0).addScaledVector(ALONG, -F(1, 0).dot(ALONG)).normalize();
/** A loosely closed fist. */
const FIST: Field = (() => {
  const p = (a: number, t: number, n: number) => WRIST.clone().addScaledVector(ALONG, a).addScaledVector(THUMB, t).addScaledVector(PALM, n), palm: Field[] = [cone(p(-0.02, 0, 0), p(0.02, 0, 0), 0.025, 0.025)], fingers: Field[] = [];
  for (const [t, long] of [[0.031, 1], [0.0105, 1.08], [-0.0105, 1.02], [-0.0305, 0.88]] as const) {
    palm.push(cone(p(0.015, t * 0.5, 0), p(0.082, t, 0.002), 0.02, 0.0135));
    const k = [p(0.084, t, 0.004), p(0.084 + 0.016 * long, t, 0.028), p(0.074, t, 0.028 + 0.02 * long), p(0.05, t, 0.034)];
    for (let i = 0; i < 3; i++) fingers.push(cone(k[i]!, k[i + 1]!, 0.0112 - i * 0.0008, 0.0104 - i * 0.0008));
  }
  fingers.push(cone(p(0.028, 0.03, 0.008), p(0.066, 0.046, 0.026), 0.015, 0.012), cone(p(0.066, 0.046, 0.026), p(0.086, 0.018, 0.046), 0.0118, 0.0095));
  const a = join(palm, 0.014), b = join(fingers, 0.0035);
  return (x, y, z) => smin(a(x, y, z), b(x, y, z), 0.007);
})();

/** How high the hair begins at `f` metres forward. */
const hairline = (f: number) => (f > 0.03 ? lerp(1.735, 1.772, smooth(0.03, 0.085, f)) : lerp(1.63, 1.735, smooth(-0.075, 0.03, f)));
const beardAt = (x: number, y: number, f: number) => smooth(1.672, 1.642, y + 0.012 * smooth(0.03, 0.05, Math.abs(x)) - 0.03 * smooth(0.055, 0.07, Math.abs(x))) * smooth(-0.005, 0.015, f) * smooth(1.565, 1.585, y) * (1 - smooth(1.612, 1.617, y) * smooth(1.636, 1.631, y) * smooth(0.03, 0.022, Math.abs(x)));
function head({ beard, crop, muscle, moustache }: Looks): Field {
  const e = (f: number, y: number, x: number, along: number, up: number, wide: number) => ellipsoid(F(f, y, x), wide, up, along);
  const skull = join([e(-0.008, 1.712, 0, 0.097, 0.098, 0.0755), e(0.03, 1.664, 0, 0.058, 0.075, 0.059), cone(F(0.016, 1.625, 0.036), F(0.06, 1.602, 0.012), 0.027, 0.02), e(0.074, 1.6, 0, 0.018, 0.016, 0.02)], 0.03);
  const cheek = e(0.056, 1.67, 0.038, 0.022, 0.018, 0.022), brow = e(0.078, 1.714, 0.026, 0.012, 0.0085, 0.026), nose = join([cone(F(0.086, 1.7), F(0.112, 1.661), 0.0085, 0.0125), e(0.097, 1.656, 0.0115, 0.012, 0.0075, 0.0085)], 0.008), socket = e(0.106, 1.692, 0.032, 0.02, 0.012, 0.017);
  const brush = e(0.0905, 1.6425, 0, 0.0135, 0.0088, 0.036);
  const lips = join([e(0.0865, 1.6285, 0, 0.0085, 0.0052, 0.023), e(0.085, 1.6185, 0, 0.0085, 0.0056, 0.019)], 0.0025), ear = e(-0.01, 1.674, 0.0785, 0.019, 0.031, 0.0085), neck = nape(muscle), down = slope(muscle);
  return (x, y, z) => {
    const f = -z;
    let d = smin(smin(skull(x, y, z), cheek(x, y, z), 0.025), brow(x, y, z), 0.012);
    d = smax(d, -socket(x, y, z), 0.012);
    d = smin(d, nose(x, y, z), 0.01);
    d = smin(d, lips(x, y + 1.3 * x * x - 0.0008, z), 0.005);
    if (moustache) d = smin(d, brush(x, y + 7 * x * x, z), 0.003);
    d = smin(d, ear(x, y, z), 0.006);
    d = smin(d, smin(neck(x, y, z), down(x, y, z), 0.04), 0.03);
    d -= crop * smooth(-0.004, 0.012 + crop, y - hairline(f)) * (crop > 0.01 ? 0.62 + 0.38 * smooth(1.72, 1.78, y) + 0.05 * Math.sin(x * 150 + 90 * z + 60 * y) * Math.sin(z * 170 - 60 * x + 35 * y) : 1);
    d -= 0.0035 * beard * beardAt(x, y, f);
    return Math.max(d, 1.535 - y);
  };
}
const wave = (x: number, y: number, z: number) => Math.sin(x * 61 + 1.3) * Math.sin(y * 47 + z * 29) * 0.6 + Math.sin(x * 23 - z * 37 + 0.7) * Math.sin(y * 71 + x * 13) * 0.4;
const beside = (p: V3, a: V3, b: V3) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return p.distanceTo(ab.multiplyScalar(t).add(a)); };
const ENDS = NAMES.map((name) => { const limb = name.replace(/[RL]$/, ''), [to, r] = REACH[limb]!; return { from: joint[name], to: name.endsWith('L') ? to.clone().setX(-to.x) : to, r, side: name.endsWith('R') ? 1 : name.endsWith('L') ? -1 : 0, leg: /thigh|shank|foot/.test(name) }; });
/** By how much every bone moves a point, the four strongest. Arms leave the ribs alone, and legs each other. */
export const pulled = (p: V3) => {
  const near = ENDS.map((e, k) => ({ k, w: (e.side && p.x * e.side < (e.leg ? 0 : 0.125)) || (e.leg && p.y > 1) || (!e.leg && p.y < 0.72) ? 0 : Math.pow(Math.max(0.006, beside(p, e.from, e.to) - e.r + 0.02), -3.4) })).sort((a, b) => b.w - a.w).slice(0, 4), sum = near.reduce((a, q) => a + q.w, 0);
  return near.map((q) => ({ k: q.k, w: q.w / sum }));
};

/** Where the skin of the trunk meets the head's, both follow the neck alone, so that they never part. */
export const collar = (p: V3) => {
  const t = smooth(1.5, 1.532, p.y), over = smooth(1.565, 1.62, p.y), neck = NAMES.indexOf('neck');
  if (t >= 1) return [{ k: neck, w: 1 - over }, { k: NAMES.indexOf('head'), w: over }];
  return [...pulled(p).slice(0, 3).map((q, _, all) => ({ k: q.k, w: ((1 - t) * q.w) / all.reduce((a, b) => a + b.w, 0) })), { k: neck, w: t }];
};

/** Creases lie in the shade: 0 where the skin is flat or round, up to 1 where it folds in, `r` metres around. */
const crease = (f: Field, p: V3, n: V3, r: number) => clamp(1 - f(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r) / r, 0, 1);

/** One lad as a single skin with colours and weights. `h`: how fine the grid is, metres. */
export function figure(lad: Looks, h = 0.0125): THREE.BufferGeometry {
  const color = (s: string) => new THREE.Color(s), skin = color(lad.skin), hair = color(lad.hair), red = color('#a8563f'), deep = color('#5d2f20'), lip = color('#99584b'), shoe = color(lad.shoes), sole = color('#dedcd4'), cloth = color(lad.cloth), stripe = color(lad.stripe), dark = color('#17181a'), sock = color('#e3e2dd'), sweats = lad.wears === 'sweats';
  const only = (name: Joint) => () => [{ k: NAMES.indexOf(name), w: 1 }], body = both(bare(lad), 0.004), cover = both(worn(lad), 0.004), skull = both(head(lad), 0.0015);
  const flesh = (p: V3, n: V3): THREE.Color => {
    const x = Math.abs(p.x), f = -p.z, w = wave(p.x, p.y, p.z), out = skin.clone(), sleeve = Math.min(1, smooth(0.27, 0.31, x) + (p.y < 0.8 ? 0.6 : 0) + smooth(1.49, 1.53, p.y));
    out.lerp(red, 0.09 + 0.04 * w + 0.08 * sleeve + 0.08 * smooth(1.4, 1.47, p.y));
    if (f > 0.05 && p.y > 1.2) out.lerp(lip, 0.75 * smooth(0.0135, 0.0095, Math.hypot(x - 0.09, p.y - 1.332)));
    if (f > 0.05) out.lerp(deep, 0.7 * smooth(0.0115, 0.006, Math.hypot(x, p.y - 1.052)));
    if (f > 0.03 && lad.beard) out.lerp(hair, 0.13 * smooth(0.075, 0.02, x) * smooth(1.28, 1.34, p.y) * smooth(1.44, 1.38, p.y) * (0.7 + 0.5 * w));
    if (p.y < 0.45 && p.y > 0.2) out.lerp(hair, 0.1 + 0.05 * w);
    if (p.y < 0.185) out.copy(sock); else if (p.y < 1.56 && x < 0.52) out.lerp(deep, 0.5 * smooth(0.04, 0.6, crease(body, p, n, 0.02)));
    return out.multiplyScalar(0.97 + 0.04 * w);
  };
  const face = (p: V3, n: V3): THREE.Color => {
    const x = Math.abs(p.x), f = -p.z, out = flesh(p, n);
    out.lerp(red, 0.12 * smooth(0.03, 0.06, f) * smooth(0.035, 0.015, Math.hypot(x - 0.042, p.y - 1.665)));
    if (f > 0.07 && x < 0.024) { const y = p.y + 1.3 * x * x; out.lerp(lip, 0.6 * smooth(1.611, 1.615, y) * smooth(1.635, 1.631, y)); out.lerp(dark, 0.65 * smooth(0.0022, 0.0008, Math.abs(y - 1.6235))); }
    if (f > 0.06) out.lerp(hair, 0.85 * smooth(0.0065, 0.004, Math.abs(p.y - 1.7185 + 9 * (x - 0.03) ** 2)) * smooth(0.048, 0.043, x) * smooth(0.009, 0.013, x));
    out.lerp(hair, (0.7 + 0.1 * wave(p.x * 9, p.y * 8, p.z * 9)) * lad.beard * beardAt(p.x, p.y, f));
    if (lad.moustache && f > 0.075) out.lerp(hair, 0.95 * smooth(1.632, 1.6345, p.y + 7 * x * x) * smooth(1.6535, 1.651, p.y + 7 * x * x) * smooth(0.038, 0.034, x));
    // Without a beard there is still a shadow of one.
    out.lerp(color('#6f6a66'), 0.16 * (1 - lad.beard) * beardAt(p.x, p.y, f));
    // Cropped hair gets thicker towards the top.
    const over = p.y - hairline(f) + 0.004 * wave(p.x * 9, p.y * 7, p.z * 8), full = lad.crop > 0.01;
    out.lerp(hair, ((full ? 0.75 : 0.5) * smooth(-0.006, 0.01, over) + (full ? 0.22 : 0.42) * smooth(0, 0.055, over)) * (x > 0.076 && p.y < 1.708 ? 0 : 1));
    return full && over > 0.02 ? out.multiplyScalar(0.94 + 0.09 * wave(p.x * 5, p.y * 6, p.z * 5)) : out;
  };
  interface Part { mesh: Mesh; of: Field; bones: (p: V3) => { k: number; w: number }[]; tint: (p: V3, n: V3) => THREE.Color }
  const parts: Part[] = [
    { mesh: skinOf(body, V(-0.64, 0.08, -0.22), V(0.64, 1.56, 0.17), h, true), of: body, bones: (p) => (p.y > 1.5 && Math.abs(p.x) < 0.1 ? collar(p) : pulled(p)), tint: flesh },
    { mesh: skinOf(cover, V(-0.25, sweats ? 0.09 : 0.57, -0.19), V(0.25, 1.01, 0.19), h, true), of: cover, bones: (p) => pulled(p.clone().setY(Math.min(p.y, 0.98))), tint: (p, n) => {
      const x = Math.abs(p.x), w = wave(p.x, p.y * 0.6, p.z), out = cloth.clone();
      if (sweats) {
        // Melange, with ribs at the waist and the cuffs, a cord in front and a seam to the pocket.
        out.multiplyScalar(0.96 + 0.05 * w + 0.06 * Math.sin(p.x * 900 + p.y * 1300) * Math.sin(p.z * 1100));
        if (p.y > WAIST - 0.04 || p.y < 0.162) out.multiplyScalar(0.8 + 0.08 * Math.sin(Math.atan2(p.x - (p.y < 0.2 ? Math.sign(p.x) * 0.11 : 0), p.z) * (p.y < 0.2 ? 40 : 90)));
        if (-p.z > 0.05) out.lerp(stripe, 0.9 * smooth(0.0045, 0.003, Math.abs(x - 0.012 - 0.1 * (WAIST - 0.03 - p.y))) * smooth(0.83, 0.835, p.y) * smooth(WAIST - 0.024, WAIST - 0.03, p.y));
        out.lerp(dark, 0.55 * smooth(0.004, 0.002, Math.abs(-p.z - 0.045 + 0.35 * (p.y - 0.86))) * smooth(0.79, 0.8, p.y) * smooth(0.94, 0.93, p.y) * smooth(0.08, 0.1, x));
        return out.lerp(dark, 0.5 * smooth(0.05, 0.55, crease(cover, p, n, 0.022)));
      }
      out.lerp(stripe, Math.max(smooth(0.03, 0.02, Math.abs(p.z)) * smooth(0.15, 0.17, x), smooth(0.628, 0.612, p.y)));
      return out.multiplyScalar(0.93 + 0.1 * w).lerp(dark, 0.85 * smooth(-0.6, -0.95, n.y) * smooth(0.62, 0.605, p.y));
    } },
    ...(lad.vest ? [((f): Part => ({ mesh: skinOf(f, V(-0.23, 0.87, -0.2), V(0.23, 1.58, 0.2), h * 0.8, true), of: f, bones: (p) => (p.y > 1.5 && Math.abs(p.x) < 0.1 ? collar(p) : pulled(p)), tint: (p, n) => {
      // Ribbed cotton, with a seam along every edge.
      const x = Math.abs(p.x), out = color(lad.vest!).multiplyScalar(0.965 + 0.035 * Math.sin(Math.atan2(p.x, -p.z) * 150)), seam = Math.max(smooth(0.9, 0.896, p.y), smooth(0.006, 0.003, Math.abs(p.y - 0.912)) * 0.5, p.y > 1.28 ? smooth(0.007, 0.004, lerp(0.178, 0.119, smooth(1.26, 1.4, p.y)) - x) : 0);
      return out.multiplyScalar(1 - 0.12 * seam).lerp(dark, 0.3 * smooth(0.05, 0.55, crease(f, p, n, 0.022)));
    } }))(both(vest(lad), 0.004))] : []),
    { mesh: skinOf(skull, V(-0.115, 1.53, -0.14), V(0.115, 1.85, 0.135), h * 0.46, true), of: skull, bones: collar, tint: face },
    ...([1, -1] as const).flatMap((k): Part[] => {
      const at = (f: Field): Field => (k > 0 ? f : (x, y, z) => f(-x, y, z)), box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): [V3, V3] => (k > 0 ? [V(x0, y0, z0), V(x1, y1, z1)] : [V(-x1, y0, z0), V(-x0, y1, z1)]), S = k > 0 ? 'R' : 'L', fist = at(FIST), own = at(SHOE);
      return [
        { mesh: skinOf(fist, ...box(0.53, 0.7, 0.92, 1.1, -0.08, 0.06), h * 0.5), of: fist, bones: only(`hand${S}`), tint: flesh },
        { mesh: skinOf(own, ...box(0.05, 0.19, -0.02, 0.14, -0.2, 0.12), h * 0.75), of: own, bones: only(`foot${S}`), tint: (p) => shoe.clone().lerp(dark, 0.6 * smooth(0.106, 0.116, p.y)).lerp(sole, Math.max(smooth(0.03, 0.022, p.y), smooth(0.02, 0.012, Math.abs(Math.abs(p.x) - 0.117)) * smooth(0.02, 0.03, -p.z) * smooth(0.055, 0.065, p.y))) },
      ];
    }),
  ];
  return sewn(parts.map((q) => ({ ...q, mesh: fieldNormals(q.mesh, q.of, 0.002) })));
}

/** Puts parts together into one shape that the bones can move. */
export function sewn(parts: { mesh: Mesh; bones: (p: V3) => { k: number; w: number }[]; tint: (p: V3, n: V3) => THREE.Color }[]): THREE.BufferGeometry {
  const many = parts.reduce((a, q) => a + q.mesh.p.length / 3, 0), spots = new Float32Array(many * 3), n = new Float32Array(many * 3), tints = new Float32Array(many * 3), index = new Uint16Array(many * 4), weight = new Float32Array(many * 4), faces: number[] = [], at = V(0, 0, 0), up = V(0, 0, 0);
  let i = 0;
  for (const part of parts) {
    const own = normals(part.mesh), first = i;
    for (let q = 0; q < part.mesh.p.length; q += 3, i++) {
      at.fromArray(part.mesh.p, q).toArray(spots, i * 3); up.fromArray(own, q).toArray(n, i * 3);
      part.tint(at, up).toArray(tints, i * 3);
      part.bones(at).forEach((b, j) => { index[i * 4 + j] = b.k; weight[i * 4 + j] = b.w; });
    }
    for (const q of part.mesh.i) faces.push(first + q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(spots, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(tints, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4)); g.setIndex(faces);
  g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 1.4);
  return g;
}

/** Where the speaker hangs beside the right hip, and where the strap holds it. */
const HANGS = F(0, 0.925, 0.272), RING = 0.135;
/** The strap: from the front of the speaker over the chest and the left shoulder, and down the back to its other end. */
export function strap(lad: Looks): THREE.BufferGeometry {
  const body = both(bare(lad), 0.004), low = V(0.165, 1.03, 0), high = V(-0.082, 1.5, 0), up = high.clone().sub(low), mid = low.clone().addScaledVector(up, 0.52), dir = up.normalize(), line: V3[] = [];
  for (let i = 0; i <= 44; i++) {
    const a = lerp(-2.15, 2.15, i / 44), d = dir.clone().multiplyScalar(Math.cos(a)).add(V(0, 0, Math.sin(a))), p = mid.clone().addScaledVector(d, 0.6);
    for (let k = 0; k < 60; k++) { const f = body(p.x, p.y, p.z); if (f < 0.004) break; p.addScaledVector(d, -Math.min(f, 0.05) * 0.8); }
    line.push(p);
  }
  // A taut strap goes straight over the hollows.
  for (let k = 0; k < 6; k++) for (let i = 1; i < line.length - 1; i++) { const m = line[i - 1]!.clone().add(line[i + 1]!).multiplyScalar(0.5); if (body(m.x, m.y, m.z) > 0.0035) line[i]!.copy(m); }
  const ends = [-1, 1].map((k) => V(HANGS.x - 0.012, HANGS.y + 0.088, RING * k)), way = [ends[0]!, ...line, ends[1]!], p: number[] = [], i: number[] = [], n: number[] = [];
  const out = way.map((q) => { const e = 0.012; return V(body(q.x + e, q.y, q.z) - body(q.x - e, q.y, q.z), body(q.x, q.y + e, q.z) - body(q.x, q.y - e, q.z), body(q.x, q.y, q.z + e) - body(q.x, q.y, q.z - e)).normalize(); });
  for (let k = 0; k < 8; k++) out.forEach((q, a) => q.add(out[Math.max(0, a - 1)]!).add(out[Math.min(out.length - 1, a + 1)]!).normalize());
  way.forEach((q, k) => {
    const along = way[Math.min(k + 1, way.length - 1)]!.clone().sub(way[Math.max(k - 1, 0)]!).normalize(), off = out[k]!, wide = along.clone().cross(off).normalize().multiplyScalar(0.019);
    for (const s of [-1, 1]) { p.push(...q.clone().addScaledVector(wide, s).addScaledVector(off, 0.004).toArray()); n.push(...off.toArray()); }
    if (k) { const a = k * 2; i.push(a - 2, a - 1, a, a - 1, a + 1, a); }
  });
  const bag = [{ k: NAMES.length, w: 1 }], black = new THREE.Color('#1a1b1e');
  return sewn([{ mesh: { p, i, n }, bones: (q) => (q.x > 0.2 && q.y < 1.05 ? bag : pulled(q)), tint: () => black }]);
}

/**
 * Where hips, hands and feet are, in metres, and how trunk and head turn. Hands are given in the frame of the chest at rest, or of the hips where one `holds` the speaker.
 * `lean`: to the side, `stoop`: forward, both at the hips.
 */
export interface Pose { hips: V3; turn: number; lean: number; stoop: number; chest: [pitch: number, yaw: number, roll: number]; head: [pitch: number, yaw: number]; hands: [V3, V3]; elbows: [V3, V3]; feet: [V3, V3]; toes: [number, number]; holds: number;
  /** On the ground: how much the hands belong to `ground`, places like those of the feet, how far the knees point down instead of forward, and whether the speaker lies beside him, all 0 to 1. */
  planted?: number; ground?: [V3, V3]; prone?: number; laid?: number }
const blend = (a: Pose, b: Pose, t: number): Pose => {
  if (t <= 0) return a; if (t >= 1) return b;
  const v = (p: V3, q: V3) => p.clone().lerp(q, t), n = <T extends number[]>(p: T, q: T) => p.map((x, i) => lerp(x, q[i]!, t)) as T, two = (p: [V3, V3], q: [V3, V3]): [V3, V3] => [v(p[0], q[0]), v(p[1], q[1])];
  return { hips: v(a.hips, b.hips), turn: lerp(a.turn, b.turn, t), lean: lerp(a.lean, b.lean, t), stoop: lerp(a.stoop, b.stoop, t), chest: n(a.chest, b.chest), head: n(a.head, b.head), hands: two(a.hands, b.hands), elbows: two(a.elbows, b.elbows), feet: two(a.feet, b.feet), toes: n(a.toes, b.toes), holds: lerp(a.holds, b.holds, t),
    planted: lerp(a.planted ?? 0, b.planted ?? 0, t), ground: a.ground && b.ground ? two(a.ground, b.ground) : a.ground ?? b.ground, prone: lerp(a.prone ?? 0, b.prone ?? 0, t), laid: lerp(a.laid ?? 0, b.laid ?? 0, t) };
};
/** On top of the speaker, as a place beside the hips. */
const ON_TOP = F(0.02, 1.075, 0.262), BACK = (k: number) => F(-0.6, -0.6, 0.5 * k);

/** `beat` counts the beats of the music. The one with the speaker keeps a hand on it. */
export function dance(me: 0 | 1, beat: number, gaze: number): Pose {
  const on = 0.5 + 0.5 * Math.cos(2 * PI * beat), half = Math.sin(PI * beat), look = clamp(gaze, -1.15, 1.15), high = me ? 0.06 : 0.035;
  const lift = (k: number) => high * Math.max(0, k * half) ** 1.5, foot = (k: number) => F(-0.022 + (me ? 0 : 0.03 * k), 0.092 + lift(k), 0.165 * k);
  const fist = (k: number): V3 => (me ? F(0.3 + 0.075 * k * half, 1.24 - 0.09 * k * half + 0.02 * on, 0.14 * k) : F(0.27, 1.36 + 0.06 * on, (0.22 + 0.05 * half) * k)), bow = (k: number) => F(-0.5, -0.75, 0.55 * k);
  return {
    hips: F(-0.01, 0.95 - 0.03 * on, -(me ? 0.03 : 0.04) * half), turn: (me ? 0.08 : 0.1) * half, lean: -0.035 * half, stoop: 0,
    chest: [-0.05 - 0.05 * on, -(me ? 0.2 : 0.12) * half + look * 0.25, 0.03 * half], head: [-0.05 - 0.15 * on, look * 0.7],
    hands: [me ? fist(1) : ON_TOP.clone(), fist(-1)], elbows: [me ? bow(1) : BACK(1), bow(-1)], feet: [foot(1), foot(-1)], toes: [lift(1) * 3, lift(-1) * 3], holds: me ? 0 : 1,
  };
}

/** Showing what he has: both arms up, everything at once, and one arm with a good look at it. */
export function flexes(me: 0 | 1, beat: number, gaze: number): Pose {
  const long = 5, at = beat / long + me * 1.35, n = Math.floor(at), look = clamp(gaze, -1.15, 1.15), press = Math.exp(-(beat % 1) * 2.6), breath = Math.sin(beat * 0.7);
  const feet: [V3, V3] = [F(0, 0.092, 0.2), F(0, 0.092, -0.2)], fists = (r: V3, l: V3): [V3, V3] => [r, l], out = (k: number) => F(0.02, -0.35, k);
  const one = (i: number): Pose => {
    const base: Pose = { hips: F(0, 0.948 - 0.006 * press, 0), turn: 0, lean: 0, stoop: -0.02, chest: [0.1 + 0.02 * press, look * 0.3, 0], head: [-0.02, look * 0.7], hands: fists(F(0, 0, 0), F(0, 0, 0)), elbows: [out(1), out(-1)], feet, toes: [0, 0], holds: 0 };
    if (i === 0) { const up = (k: number) => F(0.03 + 0.012 * breath, 1.7 + 0.018 * press, (0.345 - 0.022 * press) * k); return { ...base, hands: fists(up(1), up(-1)) }; }
    if (i === 1) { const low = (k: number) => F(0.33, 1.27 - 0.025 * press, (0.075 - 0.02 * press) * k); return { ...base, hips: F(-0.05, 0.93, 0), stoop: 0.24 + 0.04 * press, chest: [-0.2 - 0.06 * press, look * 0.3, 0], head: [0.16, look * 0.7], hands: fists(low(1), low(-1)), elbows: [F(-0.1, 0.15, 1), F(-0.1, 0.15, -1)], feet: [F(0.08, 0.092, 0.17), F(-0.1, 0.092, -0.17)] }; }
    // The one with the speaker shows the arm on the free side.
    const k = me ? 1 : -1, up = F(0.05, 1.69 + 0.02 * press, (0.35 - 0.025 * press) * k), hip = me ? F(0.02, 1.02, -0.215) : ON_TOP.clone();
    return { ...base, turn: -0.1 * k, chest: [0.08, look * 0.3 - 0.12 * k, 0.05 * k], head: [0.06, 0.95 * k], hands: k > 0 ? fists(up, hip) : fists(hip, up), elbows: k > 0 ? [out(1), F(-0.35, 0, -1)] : [BACK(1), out(-1)], holds: me ? 0 : 1 };
  };
  return blend(one(n % 3), one((n + 1) % 3), smooth(0.84, 1, at - n));
}

/** Against nobody, on the beat: left, left, right, a hook and an uppercut, and then out of the way of what comes back. `hand` 0 is the right one. */
const BOUT = [[0, 1, 'straight'], [1, 1, 'straight'], [1.5, 0, 'straight'], [2.5, 1, 'hook'], [3.25, 0, 'upper'], [6, 1, 'straight'], [6.5, 0, 'straight'], [7, 1, 'hook']] as const;
export function boxes(me: 0 | 1, beat: number, gaze: number): Pose {
  const at = (beat + me * 3.5) % 8, look = clamp(gaze, -1.15, 1.15) * 0.8, hop = Math.abs(Math.sin(PI * beat)), duck = smooth(3.9, 4.4, at) * smooth(5.9, 5.4, at), sway = duck * Math.sin((at - 3.9) * PI);
  const hands: [V3, V3] = [F(0.2, 1.5 - 0.015 * hop, 0.1), F(0.27, 1.49 - 0.015 * hop, -0.105)], elbows: [V3, V3] = [F(-0.25, -1, 0.35), F(-0.25, -1, -0.35)];
  let yaw = 0, drop = 0;
  for (const [t, i, kind] of BOUT) {
    const u = (at - t + 8) % 8, hit = smooth(0, 0.24, u) * smooth(0.85, 0.3, u); if (!hit) continue;
    const k = i ? -1 : 1, by = 0.5 * -k * hit; yaw += by;
    // The trunk turns behind the blow, the fist still goes straight ahead.
    const to = kind === 'straight' ? F(0.56, 1.5, 0.1 * k - 0.24 * -k) : kind === 'hook' ? F(0.4, 1.5, 0.16 * k) : F(0.4, 1.56, 0.12 * k);
    if (kind === 'upper') to.y -= 0.42 * smooth(0.24, 0.05, u);
    hands[i].lerp(to, hit); elbows[i].lerp(kind === 'hook' ? F(-0.3, 0.25, 1.2 * k) : F(-0.2, -1, 0.5 * k), hit); drop += (kind === 'upper' ? 0.05 : 0.02) * hit;
  }
  return {
    hips: F(0.01, 0.905 + 0.022 * hop - drop - 0.14 * duck, 0.07 * sway), turn: 0.22 + yaw * 0.45, lean: 0.12 * sway, stoop: 0.1 + 0.2 * duck,
    chest: [-0.16 - 0.24 * duck, 0.3 + yaw + look * 0.3, 0.16 * sway], head: [0.06 + 0.12 * duck, look * 0.7 - (0.3 + yaw) * 0.8],
    hands, elbows, feet: [F(-0.2, 0.105 + 0.02 * hop, 0.17), F(0.16, 0.095 + 0.012 * hop, -0.13)], toes: [0.3, 0.06 * hop], holds: 0,
  };
}

/** The foot he rests on while he does push-ups, how long he is from there to the shoulder and to the hip, and where the fists stand. */
const TIP = F(-0.93, 0.205), TALL = 1.356, HIP = 0.876, FISTS: [V3, V3] = [F(0.33, 0.098, 0.25), F(0.33, 0.098, -0.25)];
/** From standing, `p`, down to the ground: hands to the pavement, feet back, and up and down on the fists. `down`: 0 to 1, `low`: 0 with straight arms, 1 with the chest just over the slabs. */
export function floor(me: 0 | 1, p: Pose, down: number, low: number, gaze: number): Pose {
  if (down <= 0) return p;
  const a = smooth(0, 0.5, down), b = smooth(0.42, 1, down), look = clamp(gaze, -0.8, 0.8), tilt = Math.asin(lerp(0.44, 0.115, low) / TALL), ground: [V3, V3] = [FISTS[0].clone(), FISTS[1].clone()], out = (k: number) => F(-0.5, -0.6, 0.75 * k);
  const hands: [V3, V3] = [F(0.3, 1.0, 0.24), F(0.3, 1.0, -0.24)], flat = { hands, ground, planted: 1, holds: 0, turn: 0, lean: 0, laid: me ? 0 : 1 };
  const squat: Pose = { ...flat, hips: F(-0.2, 0.4, 0), stoop: 1, chest: [-0.55, 0, 0], head: [0.05, look * 0.6], elbows: [F(-0.6, 0, 0.6), F(-0.6, 0, -0.6)], feet: [F(-0.13, 0.15, 0.15), F(-0.16, 0.15, -0.15)], toes: [0.6, 0.6], prone: 0 };
  const plank: Pose = { ...flat, hips: TIP.clone().add(F(HIP * Math.cos(tilt), HIP * Math.sin(tilt) - 0.012)), stoop: PI / 2 - tilt, chest: [-(PI / 2 - tilt) * 0.4 + 0.03, 0, 0], head: [-0.12, look * 0.6], elbows: [out(1), out(-1)], feet: [TIP.clone().add(F(0, 0, 0.1)), TIP.clone().add(F(0, 0, -0.1))], toes: [1.02, 1.02], prone: 1 };
  const q = blend(blend(p, squat, a), plank, b);
  // Both feet jump back at once.
  const jump = Math.sin(PI * b); for (const f of q.feet) f.y += 0.05 * jump;
  q.hips.y += 0.085 * jump;
  return q;
}

/** Walking and running: `at` counts strides, `v` is the speed. The foot on the ground stays where it is. */
export function runs(me: 0 | 1, at: number, v: number, gaze: number): Pose {
  const fast = smooth(1.6, 4.5, v), long = strideOf(Math.max(v, 0.4)), share = lerp(0.6, 0.27, fast), reachs = Math.min(share * long, 1.02), look = clamp(gaze, -1.15, 1.15), little = smooth(0, 0.7, v);
  const leg = (k: number): [V3, number] => {
    const p = (((at + (k > 0 ? 0 : 0.5)) % 1) + 1) % 1, side = lerp(0.115, 0.075, fast) * k;
    if (p < share) { const u = p / share, heel = Math.max(0, (u - 0.6) / 0.4) ** 1.6; return [F(reachs * (0.46 - u) + 0.06 * heel * little, 0.092 + 0.075 * heel * little, side), (0.75 * heel - 0.2 * (1 - smooth(0, 0.18, u)) * (1 - fast)) * little]; }
    const u = (p - share) / (1 - share), up = Math.sin(PI * Math.min(1, u ** 0.75)), go = u - 0.12 * Math.sin(2 * PI * u);
    return [F(reachs * (go - 0.54) + 0.06 * (1 - smooth(0, 0.3, u)) * little, 0.092 + (0.075 * (1 - u) ** 2 + lerp(0.045, 0.4, fast) * up * lerp(1, 1.25 - 0.7 * u, fast)) * little, side), (0.75 * (1 - u) ** 2 + fast * 1.1 * Math.sin(PI * Math.min(1, u * 1.25)) * (u < 0.8 ? 1 : 0) - 0.22 * smooth(0.6, 1, u)) * little];
  };
  const [r, rt] = leg(1), [l, lt] = leg(-1), swing = Math.cos(2 * PI * at), arm = (k: number) => F(lerp(0.05, 0.2, fast) - lerp(0.16, 0.24, fast) * k * swing * little, lerp(1.02, 1.2, fast) - lerp(0.0, 0.13, fast) * k * swing, lerp(0.27, 0.22, fast) * k);
  const bob = Math.cos(4 * PI * (at - share / 2));
  return {
    hips: F(0, lerp(0.95, 0.925, fast) - lerp(0.012, 0.035, fast) * bob * little, 0.012 * Math.sin(2 * PI * at)), turn: -0.12 * swing * little, lean: 0, stoop: 0.05 + 0.2 * fast,
    chest: [-0.05 - 0.2 * fast, 0.24 * swing * little + look * 0.2, 0], head: [0.05 + 0.16 * fast, look * 0.75],
    hands: [me ? arm(1) : ON_TOP.clone(), arm(-1)], elbows: [me ? F(-0.85, -0.3, 0.3) : BACK(1), F(-0.85, -0.3, -0.3)], feet: [r, l], toes: [rt, lt], holds: me ? 0 : 1,
  };
}

/** What goes with a wave down the road, and what with a hand held out for the bike. */
const AWAY = new Set<Man['word']>(['sportas', 'greitas', 'stabdziai', 'rajonas']), GIVE = new Set<Man['word']>(['duok', 'eiduok', 'atimsiu', 'rukyt', 'nulipk']);
/** Standing in front of somebody and wanting to know. `since`: seconds since he began to say `word`. */
export function asks(me: 0 | 1, t: number, word: Man['word'], since: number, gaze: number): Pose {
  const long = lasts(word, me), say = smooth(0, 0.12, since) * smooth(long + 0.45, long * 0.8, since), jab = Math.max(0, Math.sin((since / long) * PI * Math.max(1, Math.round(long / 0.55)))) * (since < long ? 1 : 0), sway = Math.sin(t * 1.7 + me * 2), look = clamp(gaze, -1.15, 1.15), away = AWAY.has(word) ? say : 0, give = GIVE.has(word) ? say : 0, open = away || give ? 0 : say;
  const fist = (k: number): V3 => {
    const rest = F(0.05 + 0.02 * sway, 0.99, 0.31 * k), wide = F(0.27 + 0.05 * jab, 1.13 + 0.1 * jab, 0.45 * k), off = k > 0 ? F(0.32 + 0.16 * jab, 1.38 + 0.1 * jab, 0.5) : F(0.3 + 0.12 * jab, 1.34 + 0.08 * jab, -0.52);
    // The free hand shows the way out, or reaches for the bike.
    return rest.lerp(wide, open).lerp((me ? k > 0 : k < 0) ? (give ? F(0.47 + 0.08 * jab, 1.1 + 0.05 * jab, 0.17 * k) : off) : rest, away || give);
  };
  return {
    hips: F(-0.015 + 0.05 * say, 0.955 - 0.012 * jab, 0.022 * sway), turn: 0.06 * sway, lean: -0.02 * sway, stoop: 0.06 + 0.1 * say + 0.05 * jab,
    chest: [0.07 - 0.12 * say, look * 0.35, 0.02 * sway], head: [0.1 * open * (1 - jab) - 0.1 * jab - 0.05, look * 0.6],
    hands: [me ? fist(1) : ON_TOP.clone(), fist(-1)], elbows: [me ? F(-0.6, -0.5, 0.75) : BACK(1), F(-0.6, -0.5, -0.75)], feet: [F(0.1, 0.092, 0.17), F(-0.12, 0.092, -0.17)], toes: [0, 0], holds: me ? 0 : 1,
  };
}

const m = new THREE.Matrix4(), q1 = new THREE.Quaternion();
/** Turns that bring +x along `along` and +z onto the hinge of an elbow or a knee that points to `bend`. */
const frame = (along: V3, bend: V3) => { const x = along.clone().normalize(), z = x.clone().cross(bend).normalize(), y = z.clone().cross(x); return new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(x, y, z)); };
const RESTED = Object.fromEntries((['R', 'L'] as const).flatMap((k) => ([['arm', 'fore', -1], ['fore', 'hand', -1], ['thigh', 'shank', 1], ['shank', 'foot', 1]] as const).map(([a, b, f]) => [a + k, frame(joint[`${b}${k}`].clone().sub(joint[`${a}${k}`]), F(f, 0)).invert()]))) as Record<string, THREE.Quaternion>;

/** Two bones from `root` that end at `to`, or as near as they reach, with the joint between them pointing to `bend`. */
export function reach(root: V3, to: V3, a: number, b: number, bend: V3): { mid: V3; end: V3; bend: V3 } {
  const way = to.clone().sub(root), d = clamp(way.length(), Math.abs(a - b) + 0.02, (a + b) * 0.998), dir = way.normalize(), out = bend.clone().addScaledVector(dir, -bend.dot(dir)).normalize(), along = (a * a - b * b + d * d) / (2 * d);
  return { mid: root.clone().addScaledVector(dir, along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along))), end: root.clone().addScaledVector(dir, d), bend: out };
}

/** Seen from this far, metres; they look at who is no farther than that. */
const SEEN = 190;

export class Figure {
  readonly object = new THREE.Group();
  readonly bones = {} as Record<Joint, THREE.Bone>;
  /** What hangs at the right hip: the speaker, and the ends of its strap. */
  readonly bag = new THREE.Bone();
  /** Puts something more on him that moves with his skin, made by `sewn`. */
  readonly dress: (g: THREE.BufferGeometry, mat: THREE.Material) => void;
  constructor(readonly lad: Looks, h: number, skin: THREE.Material, gloss: THREE.Material, strapped: THREE.Material | null) {
    const rest = new THREE.Group(), all: THREE.Bone[] = [];
    for (const [name, parent, f, y, x] of JOINTS) { const b = new THREE.Bone(); b.position.copy(F(f, y, x)); if (parent) { b.position.sub(joint[parent]); this.bones[parent].add(b); } else rest.add(b); this.bones[name] = b; all.push(b); }
    this.bag.position.copy(HANGS).sub(joint.hips); this.bones.hips.add(this.bag); all.push(this.bag);
    rest.updateMatrixWorld(true);
    const bones = new THREE.Skeleton(all), wear = (g: THREE.BufferGeometry, mat: THREE.Material) => { const s = new THREE.SkinnedMesh(g, mat); s.bind(bones, new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; rest.add(s); };
    this.dress = wear; wear(figure(lad, h), skin);
    if (strapped) wear(strap(lad), strapped);
    // Sunglasses: two lenses, a bridge and what goes back to the ears.
    const lens = (k: number) => new THREE.SphereGeometry(1, 16, 10).applyMatrix4(m.compose(F(0.103, 1.692, 0.032 * k), q1.setFromEuler(new THREE.Euler(0.05, -0.24 * k, 0)), V(0.0275, 0.0205, 0.0075))), bar = (k: number) => { const a = F(0.09, 1.7, 0.06 * k), b = F(-0.012, 1.692, 0.0805 * k), g = new THREE.BoxGeometry(0.0035, 0.007, a.distanceTo(b)); return g.applyMatrix4(m.compose(a.clone().add(b).multiplyScalar(0.5), q1.setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize()), V(1, 1, 1))); };
    const shades = new THREE.Mesh(mergeGeometries([lens(1), lens(-1), bar(1), bar(-1), new THREE.BoxGeometry(0.02, 0.005, 0.005).translate(0, 1.699, -0.106)].map((g) => g.toNonIndexed())), gloss);
    shades.position.copy(joint.head).negate(); shades.receiveShadow = true; this.bones.head.add(shades);
    rest.scale.setScalar(lad.size);
    this.object.add(rest);
  }
  strike(p: Pose) {
    const { bones } = this, turn = (name: Joint, now: THREE.Quaternion, parent: THREE.Quaternion) => bones[name].quaternion.copy(parent).invert().multiply(now);
    const hips = new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.stoop, -p.turn, -p.lean, 'YXZ')), chest = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.chest[0] - p.stoop * 0.6, -p.chest[1], -p.chest[2], 'YXZ')), belly = hips.clone().slerp(chest, 0.45);
    bones.hips.position.copy(p.hips); bones.hips.quaternion.copy(hips); turn('belly', belly, hips); turn('chest', chest, belly);
    const at = (name: Joint, from: Joint, base: V3, q: THREE.Quaternion) => joint[name].clone().sub(joint[from]).applyQuaternion(q).add(base), waist = at('belly', 'hips', p.hips, hips), ribs = at('chest', 'belly', waist, belly);
    const hand = (i: 0 | 1) => { const free = p.hands[i].clone().sub(joint.chest).applyQuaternion(chest).add(ribs); if (!i && p.holds) free.lerp(p.hands[0].clone().sub(joint.hips).applyQuaternion(hips).add(p.hips), p.holds); return p.planted && p.ground ? free.lerp(p.ground[i], p.planted) : free; };
    const knee = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.45 * (p.prone ?? 0), 0, 0));
    for (const [i, k] of (['R', 'L'] as const).entries()) for (const [a, b, c, root, from, to, bend] of [[`arm${k}`, `fore${k}`, `hand${k}`, at(`arm${k}`, 'chest', ribs, chest), chest, hand(i as 0 | 1), p.elbows[i]!.clone().applyQuaternion(chest)], [`thigh${k}`, `shank${k}`, `foot${k}`, at(`thigh${k}`, 'hips', p.hips, hips), hips, p.feet[i]!, F(1, 0.1, i ? -0.18 : 0.18).applyQuaternion(knee)]] as [Joint, Joint, Joint, V3, THREE.Quaternion, V3, V3][]) {
      const arm = reach(root, to, joint[a].distanceTo(joint[b]), joint[b].distanceTo(joint[c]), bend), upper = frame(arm.mid.clone().sub(root), arm.bend).multiply(RESTED[a]!), lower = frame(arm.end.clone().sub(arm.mid), arm.bend).multiply(RESTED[b]!);
      turn(a, upper, from); turn(b, lower, upper);
      // Toes a little out.
      if (c.startsWith('foot')) turn(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.toes[i]!, i ? 0.2 : -0.2, 0, 'YXZ')), lower);
    }
    // The speaker hangs, or lies on the slabs next to him.
    const back = hips.clone().invert(), laid = p.laid ?? 0;
    this.bag.position.copy(HANGS).sub(joint.hips).lerp(F(-0.02, 0.092, 0.42).sub(p.hips).applyQuaternion(back), laid); this.bag.quaternion.identity().slerp(back, laid);
    bones.neck.quaternion.setFromEuler(new THREE.Euler(p.head[0] * 0.4, -p.head[1] * 0.4, 0, 'YXZ')); bones.head.quaternion.setFromEuler(new THREE.Euler(p.head[0] * 0.6 + p.stoop * 0.5, -p.head[1] * 0.6, 0, 'YXZ'));
  }
}

/** A small speaker to carry around, a lying barrel as long as a forearm: cloth grille, dull ends that move with the bass, a ring of light around each, a handle. It lies along z, its front looks to +x. */
export function speaker(ctx: WorldContext, glow = '#28b6ff') {
  const paint = (g: THREE.BufferGeometry, c: string) => { const col = new THREE.Color(c), flat = g.index ? g.toNonIndexed() : g, many = flat.getAttribute('position').count; flat.deleteAttribute('uv'); flat.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: many * 3 }, (_, i) => [col.r, col.g, col.b][i % 3]!), 3)); return flat; };
  const R = 0.084, H = 0.155, barrel = new THREE.LatheGeometry([[0.07, -H], [0.078, -H + 0.003], [R, -H + 0.016], [R, -H + 0.03], [R - 0.0025, -H + 0.032], [R - 0.0025, H - 0.032], [R, H - 0.03], [R, H - 0.016], [0.078, H - 0.003], [0.07, H]].map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateX(PI / 2);
  const list = [paint(barrel, '#1d1f23')], rings: THREE.BufferGeometry[] = [];
  // Seams of the grille, a strip of buttons on top, feet below.
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 2 * PI; list.push(paint(new THREE.BoxGeometry(0.0016, 0.0022, 2 * H - 0.07).translate(0, R - 0.0018, 0).rotateZ(a), '#33363c')); }
  list.push(paint(new THREE.BoxGeometry(0.03, 0.004, 0.11).translate(0, R, 0), '#0f1012'));
  for (const z of [-0.036, -0.012, 0.012, 0.036]) list.push(paint(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 12).translate(0, R + 0.003, z), '#c9ccd0'));
  for (const k of [-1, 1]) {
    list.push(paint(new THREE.TorusGeometry(0.011, 0.0028, 6, 14).translate(-0.012, R + 0.006, RING * k), '#8b9096'));
    rings.push(new THREE.TorusGeometry(0.072, 0.0042, 8, 40).translate(0, 0, (H + 0.001) * k));
  }
  const light = new THREE.MeshStandardMaterial({ color: '#06090c', emissive: glow, emissiveIntensity: 1, roughness: 0.4 }), object = new THREE.Group(), shell = ctx.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { key: 'speaker' });
  for (const [g, mat] of [[mergeGeometries(list), shell], [mergeGeometries(rings), ctx.patch(light, { key: 'speaker light' })]] as const) { const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; object.add(o); }
  // The ends are free to shake.
  const ends = [-1, 1].map((k) => { const o = new THREE.Mesh(paint(new THREE.LatheGeometry([[0.071, -0.003], [0.05, 0.003], [0.038, 0], [0.03, 0.005], [0, 0.006]].map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX((PI / 2) * k), '#3b3e44'), shell); o.position.z = H * k; object.add(o); return { o, k, z: H * k }; });
  return { object, light, ends };
}

/** A front door as the houses have it (`doorway` in buildings.ts), that can open: its two leaves, and behind them the dark. It is only there while it isn't shut. */
class FrontDoor {
  readonly object = new THREE.Group();
  private leaves: THREE.Group[];
  constructor(private ctx: WorldContext, private at: NonNullable<HousePlan['door']>, private floor: number) {
    const { object } = this, W = at.w - 0.14, H = 2.05, w = -0.03, hall = new THREE.PlaneGeometry(W, H, 1, 4).translate(0, H / 2, w), dark = new THREE.Mesh(hall, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    // A little daylight falls on the floor of the hallway.
    hall.setAttribute('color', new THREE.Float32BufferAttribute([0.007, 0.011, 0.016, 0.03, 0.075].flatMap((v) => [v, v * 0.95, v * 0.88, v, v * 0.95, v * 0.88]), 3));
    const wood = ctx.patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(...(at.colour ?? [0.03, 0.03, 0.03])), roughness: 0.6 }), { key: 'party door' }), glass = ctx.patch(new THREE.MeshStandardMaterial({ color: '#1b2226', roughness: 0.15 }), { key: 'party pane' }), steel = ctx.patch(new THREE.MeshStandardMaterial({ color: '#b9bcbd', roughness: 0.4 }), { key: 'party handle' });
    this.leaves = [-1, 1].map((k) => {
      const leaf = new THREE.Group(), lw = W / 2, part = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; leaf.add(o); };
      const bar = (x0: number, x1: number, y0: number, y1: number) => part(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.045).translate(-k * (x0 + x1) / 2, (y0 + y1) / 2, 0), wood);
      bar(0, 0.13, 0, H); bar(lw - 0.13, lw, 0, H); bar(0.13, lw - 0.13, 0, 0.35); bar(0.13, lw - 0.13, H - 0.17, H);
      part(new THREE.BoxGeometry(lw - 0.26, H - 0.52, 0.012).translate(-k * lw / 2, 0.35 + (H - 0.52) / 2, 0), glass);
      for (const z of [-0.05, 0.05]) part(new THREE.BoxGeometry(0.03, 0.3, 0.025).translate(-k * (lw - 0.07), 1.05, z), steel);
      leaf.position.set(k * W / 2, 0, w + 0.03); object.add(leaf); return leaf;
    });
    object.add(dark); object.position.set(at.e, floor, -at.n); object.rotation.y = Math.atan2(at.outE, -at.outN); object.visible = false;
  }
  /** `open`: 0 to 1. The second leaf follows a moment later. */
  swing(open: number) { this.object.visible = open > 0; this.leaves.forEach((l, i) => { l.rotation.y = (i ? 1 : -1) * 1.75 * smooth(i ? 0 : 0.12, i ? 0.88 : 1, open); }); }
  /** How high the landing and the steps are here, or -Infinity beside them. */
  steps(e: number, n: number) {
    const { at, floor } = this, x = e - at.e, y = n - at.n, out = x * at.outE + y * at.outN, off = Math.abs(x * at.outN - y * at.outE), drop = floor - (this.ctx.heightAt(at.e, at.n) - 0.05), many = Math.max(1, Math.min(12, Math.ceil(drop / 0.17)));
    if (off > at.w / 2 + 1.2 || out < -4) return -Infinity;
    const k = out < 1.5 ? 0 : Math.ceil((out - 1.5) / 0.29); return k < many ? floor - 0.02 - (k * drop) / many : -Infinity;
  }
}

export class Party {
  readonly object = new THREE.Group();
  /** Beats since it began. The music is started at the same one. */
  beat = 0;
  /** Where the speaker is just now. */
  readonly at = V(0, 0, 0);
  get route() { return this.ctx.route; }
  private t = 0;
  private men: { figure: Figure; flex: number; box: number; runs: number; asks: number; v: number; gaze: number; up: number }[];
  private box: ReturnType<typeof speaker>;
  private sways = 0;
  private doors: (FrontDoor | null)[];

  /** `fine`: for devices that can afford it. */
  constructor(private ctx: WorldContext, readonly lads: Lads, fine = true) {
    const skin = ctx.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 }), { key: 'party skin' }), gloss = ctx.patch(new THREE.MeshPhysicalMaterial({ color: '#101114', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }), { key: 'party glasses' }), web = ctx.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { key: 'party strap' });
    this.men = LADS.map((lad, i) => { const f = new Figure(lad, fine ? 0.012 : 0.0185, skin, gloss, i ? null : web); this.object.add(f.object); return { figure: f, flex: 0, box: 0, runs: 0, asks: 0, v: 0, gaze: 0, up: NaN }; });
    this.box = speaker(ctx); this.men[0]!.figure.bag.add(this.box.object);
    const { route } = ctx, homes = ctx.meta?.buildings ? planHouses(ctx) : [];
    this.doors = FLATS.map(({ way: [, [s, x]] }) => {
      const p = route.at(s), e = p.x + p.dn * x, n = p.n - p.dx * x, home = homes.find((h) => h.door && Math.hypot(h.door.e - e, h.door.n - n) < 1);
      if (!home) return null;
      const door = new FrontDoor(ctx, home.door!, home.floor); this.object.add(door.object); return door;
    });
    this.show(0);
    this.object.visible = false;
  }

  /** `eye`: where the picture is taken from. */
  drive(eye: V3, dt: number) {
    this.beat += (dt * BPM) / 60; this.t += dt;
    const p = this.ctx.route.at(this.lads.both[0].s);
    // Close by they stand ready behind their door, so that nothing has to be fetched for the first picture of them.
    this.object.visible = Math.hypot(eye.x - p.x, eye.z + p.n) < SEEN;
    if (this.object.visible) this.show(dt); else { const x = this.lads.both[0].x; this.at.set(p.x + p.dn * x, p.z + 1, -(p.n - p.dx * x)); }
  }
  private show(dt: number) {
    const { ctx } = this, { route, way } = ctx, bass = Math.exp(-(this.beat % 1) * 3.4), snap = dt === 0;
    this.men.forEach((q, i) => {
      const lad = this.lads.both[i as 0 | 1], p = route.at(lad.s), { object } = q.figure, e = p.x + p.dn * lad.x, n = p.n - p.dx * lad.x, back = way !== route, up = Math.max(footing(ctx, back ? route.length - lad.s : lad.s, back ? -lad.x : lad.x), this.doors[this.lads.flat]?.steps(e, n) ?? -Infinity);
      // Up and down a kerb in a step, not in a jump.
      q.up = Number.isFinite(q.up) && Math.abs(q.up - up) < 0.5 && !snap ? ease(q.up, up, dt * 14) : up;
      object.position.set(e, q.up, -n); object.rotation.y = Math.atan2(-p.dx, p.dn) - lad.heading;
      q.gaze = ease(q.gaze, lad.gaze, dt * 6); q.v = ease(q.v, lad.v, dt * 10);
      const to = (now: number, yes: boolean, pace: number) => clamp(now + (yes ? 1 : -1) * dt * pace, 0, 1);
      q.runs = to(q.runs, lad.v > 0.25 || (lad.mood === 'face' && lad.steps), 5); q.asks = to(q.asks, lad.act !== 'dance', 3); q.flex = to(q.flex, lad.act === 'flex', 2.6); q.box = to(q.box, lad.act === 'box', 2.6);
      const me = i as 0 | 1, calm = blend(dance(me, this.beat, q.gaze), asks(me, this.t, lad.word, lad.since, q.gaze), smooth(0, 1, q.asks));
      const still = blend(blend(calm, flexes(me, this.beat, q.gaze), smooth(0, 1, q.flex)), boxes(me, this.beat, q.gaze), smooth(0, 1, q.box));
      q.figure.strike(floor(me, blend(still, runs(me, lad.stride, q.v, q.gaze), smooth(0, 1, q.runs)), lad.down, (0.5 - 0.5 * Math.cos(2 * PI * lad.pushed)) * smooth(0.6, 1, lad.down), q.gaze));
    });
    this.doors.forEach((d, i) => d?.swing(this.lads.open[i]!));
    // The speaker swings on its strap, and shakes with the bass.
    const { box } = this, run = this.men[0]!.runs, swing = run * 0.16 * Math.sin(this.lads.both[0].stride * 4 * PI) + 0.03 * Math.sin(this.beat * PI);
    this.sways = ease(this.sways, swing, dt * 12);
    box.object.rotation.set(this.sways * (1 - this.lads.both[0].down), 0, 0.04); box.light.emissiveIntensity = 0.4 + 3.4 * bass;
    for (const q of box.ends) q.o.position.z = q.z + q.k * 0.004 * bass;
    this.object.updateMatrixWorld(true); box.object.getWorldPosition(this.at);
  }
}
