/** The road bike, generated in code. */
import * as THREE from 'three';
import { B, BB, CRANK, F, FRONT, HEAD_LOW, HEAD_TOP, PI, REAR, STEER_AXIS, V, X, Y, clamp, lerp, smooth, type V3 } from './skeleton';
import { Bucket, Loft, both, circle, cogRadius, cone, cut as split, fieldNormals, from, net, place, plate, smin, spin, st, toothed, tube, type Bind, type Field, type Mesh, type Paint, type Tint, type TubeOptions } from './solid';

/** The rider's own white bike, road and time trial bikes, the friends' aero and light bikes, and an older Pinarello. */
export type Bike = 'own' | 'road' | 'tt' | 'aero' | 'light' | 'pinarello';
/** Where the parts of a bike go. */
export interface Frame { hard: Bucket; spokes: Bucket; blur: Bucket; chain: Bucket; screen: Bucket }

export function buildBike(kind: Bike, { hard, spokes, blur, chain, screen }: Frame, footM: THREE.Matrix4, bottles = 2) {
  const own = kind === 'own', tt = kind === 'tt', aero = kind === 'aero', light = kind === 'light', pick = <T>(road: T, mine: T, trial: T, flat = road, thin = road) => (own ? mine : tt ? trial : aero ? flat : light ? thin : road);
  const pinarello = kind === 'pinarello';
  /** Stem and bars of one piece on a tall block, and deep black rims. */
  const block1 = own || aero, deeper = own || aero || light;
  const put = (m: Mesh, paint: Paint, bone: Bind = B.frame, mirror = false, tint?: Tint) => hard.add(m, { bone, paint, mirror, tint });

  // Frame: tubes pushed out onto one blended surface, so the joints flow like moulded carbon.
  const down = new Loft(pick(
    [st(F(0.318, 0.752), 0.026, 0.034), st(F(0.27, 0.69), 0.024, 0.03), st(F(0.1, 0.49), 0.025, 0.028), st(F(-0.05, 0.315), 0.031, 0.03), st(F(-0.088, 0.272), 0.034, 0.03)],
    [st(F(0.325, 0.738), 0.023, 0.044), st(F(0.27, 0.672), 0.0225, 0.041), st(F(0.22, 0.6115), 0.0225, 0.0385), st(F(0.124, 0.503), 0.0225, 0.032), st(F(0.032, 0.391), 0.024, 0.0245), st(F(-0.022, 0.326), 0.028, 0.024), st(F(-0.088, 0.272), 0.034, 0.032)],
    [st(F(0.318, 0.74), 0.022, 0.05), st(F(0.27, 0.68), 0.0195, 0.048), st(F(0.1, 0.474), 0.0195, 0.047), st(F(-0.05, 0.306), 0.024, 0.042), st(F(-0.088, 0.272), 0.034, 0.034)],
    [st(F(0.318, 0.742), 0.022, 0.043), st(F(0.27, 0.68), 0.0205, 0.0405), st(F(0.1, 0.476), 0.0205, 0.0395), st(F(-0.05, 0.306), 0.025, 0.038), st(F(-0.088, 0.272), 0.034, 0.034)],
    [st(F(0.322, 0.744), 0.024, 0.036), st(F(0.27, 0.68), 0.0235, 0.0335), st(F(0.1, 0.478), 0.0235, 0.031), st(F(-0.05, 0.31), 0.0295, 0.03), st(F(-0.088, 0.272), 0.034, 0.031)]), 12, X, false, 2.5);
  const top = new Loft(pick(
    [st(F(0.305, 0.794), 0.021, 0.024), st(F(0.2, 0.787), 0.019, 0.018), st(F(-0.08, 0.752), 0.0165, 0.0145), st(F(-0.226, 0.728), 0.016, 0.017)],
    [st(F(0.305, 0.794), 0.021, 0.0195), st(F(0.25, 0.7945), 0.021, 0.019), st(F(0.2, 0.793), 0.0205, 0.0185), st(F(0.1, 0.7835), 0.018, 0.015), st(F(-0.05, 0.7655), 0.0165, 0.0148), st(F(-0.1385, 0.753), 0.0168, 0.0148), st(F(-0.185, 0.7445), 0.0168, 0.0155), st(F(-0.208, 0.7405), 0.0155, 0.0145)],
    [st(F(0.31, 0.79), 0.02, 0.032), st(F(0.2, 0.789), 0.017, 0.027), st(F(-0.08, 0.776), 0.0155, 0.026), st(F(-0.226, 0.766), 0.015, 0.03)],
    [st(F(0.31, 0.79), 0.02, 0.024), st(F(0.2, 0.7845), 0.0178, 0.0165), st(F(-0.08, 0.7575), 0.016, 0.0135), st(F(-0.222, 0.743), 0.0155, 0.0145)],
    // Swells towards the head tube.
    [st(F(0.305, 0.7845), 0.0225, 0.0285), st(F(0.2, 0.784), 0.021, 0.0222), st(F(0.05, 0.7715), 0.019, 0.0165), st(F(-0.1, 0.7525), 0.0175, 0.0148), st(F(-0.2, 0.7375), 0.0168, 0.0145), st(F(-0.224, 0.733), 0.016, 0.0145)]), 10, X, false, 2.4);
  const seat = new Loft(pick(
    [st(F(-0.091, 0.272), 0.03, 0.026), st(F(-0.118, 0.36), 0.019, 0.024, 0.019, 0.021), st(F(-0.18, 0.57), 0.015, 0.025, 0.015, 0.021), st(F(-0.233, 0.752), 0.0155, 0.026, 0.0155, 0.022)],
    [st(F(-0.091, 0.272), 0.03, 0.028), st(F(-0.1285, 0.37), 0.0175, 0.02), st(F(-0.15, 0.45), 0.0145, 0.0195), st(F(-0.1765, 0.55), 0.014, 0.0205), st(F(-0.2015, 0.65), 0.0142, 0.0218), st(F(-0.216, 0.71), 0.0142, 0.0215)],
    // Cut out round the back wheel.
    [st(F(-0.091, 0.272), 0.03, 0.03), st(F(-0.096, 0.36), 0.0165, 0.036, 0.0165, 0.026), st(F(-0.122, 0.48), 0.0145, 0.042, 0.0145, 0.026), st(F(-0.175, 0.61), 0.014, 0.044, 0.014, 0.034), st(F(-0.222, 0.76), 0.014, 0.038, 0.014, 0.036)],
    [st(F(-0.091, 0.272), 0.03, 0.03), st(F(-0.099, 0.36), 0.0165, 0.032, 0.0165, 0.026), st(F(-0.127, 0.48), 0.0145, 0.034, 0.0145, 0.026), st(F(-0.172, 0.605), 0.0145, 0.036, 0.0145, 0.03), st(F(-0.22, 0.748), 0.0145, 0.033, 0.0145, 0.031)]), 12);
  const headTube = new Loft(own
    // Deep from front to back: a nose ahead of the steerer, and a web to the tubes behind it.
    ? [st(HEAD_TOP, 0.0225, 0.043, 0.0225, 0.021), st(HEAD_TOP.clone().lerp(HEAD_LOW, 0.5), 0.022, 0.0415, 0.022, 0.044), st(HEAD_LOW, 0.0292, 0.0395, 0.0292, 0.033)]
    : light ? [st(HEAD_TOP, 0.0225, 0.028, 0.0225, 0.036), st(HEAD_TOP.clone().lerp(HEAD_LOW, 0.5), 0.022, 0.0285, 0.022, 0.046), st(HEAD_LOW, 0.0275, 0.031, 0.0275, 0.036)]
    : [st(HEAD_TOP, 0.022, 0.025, 0.022, tt || aero ? 0.046 : 0.029), st(HEAD_TOP.clone().lerp(HEAD_LOW, 0.5), 0.0215, 0.026, 0.0215, tt || aero ? 0.056 : 0.035), st(HEAD_LOW, 0.0255, 0.026, 0.0255, tt || aero ? 0.04 : 0.03)], 6, X, false, own ? 2.4 : 2);
  // The rider's own: the post is a part of the frame. It stands behind the seat tube, carried by the top tube alone, and is cut off below at a slant.
  const mast = own ? new Loft([st(F(-0.2125, 0.70), 0.0155, 0.0212), st(F(-0.2288, 0.75), 0.0152, 0.0212), st(F(-0.2465, 0.805), 0.0135, 0.0206), st(F(-0.266, 0.8645), 0.0128, 0.0196)], 8, X, false, 2.4) : null;
  const cut = (y: number, z: number) => (z - 0.2486) * 0.247 - (y - 0.7364) * 0.968;
  // The seat tube ends flush with the stays that pass over it.
  const lid = (y: number, z: number) => (z - 0.1944) * 0.749 + (y - 0.7) * 0.662;
  // The head tube is cut off square under the stem, and the fork square under the head tube.
  const over = (y: number, z: number, at: V3, d: number = 0) => (y - at.y) * STEER_AXIS.y + (z - at.z) * STEER_AXIS.z - d;
  const cutOff = (a: number, b: number) => -smin(-a, -b, 0.005);
  // They are the top tube, bent down: thin already where they leave it, with air between them.
  const arms1 = [st(F(-0.148, 0.7435, 0.0085), 0.0085, 0.0105), st(F(-0.1715, 0.7225, 0.0105), 0.0088, 0.0108), st(F(-0.194, 0.6995, 0.0135), 0.0082, 0.0104), st(F(-0.2205, 0.6705, 0.019), 0.0076, 0.0098), st(F(-0.2745, 0.6125, 0.0315), 0.007, 0.0095), st(F(-0.345, 0.5365, 0.045), 0.0065, 0.0093), st(F(-0.42, 0.4525, 0.057), 0.0062, 0.0092), st(F(-0.488, 0.35, 0.068), 0.0065, 0.0125)];
  // The Pinarello's high seat stays follow the same S curve as its fork.
  const stay = new Loft(pick(
    pinarello
      ? [st(F(-0.223, 0.724, 0.004), 0.012, 0.014), st(F(-0.276, 0.624, 0.023), 0.0085, 0.012), st(F(-0.366, 0.531, 0.042), 0.008, 0.011), st(F(-0.409, 0.443, 0.057), 0.007, 0.009), st(F(-0.486, 0.352, 0.068), 0.0065, 0.011)]
      : [st(F(-0.196, 0.632, 0.004), 0.011, 0.012), st(F(-0.25, 0.578, 0.03), 0.0085, 0.0085), st(F(-0.38, 0.45, 0.052), 0.0068, 0.0085), st(F(-0.485, 0.352, 0.068), 0.0065, 0.011)],
    arms1,
    [st(F(-0.165, 0.572, 0.004), 0.011, 0.014), st(F(-0.225, 0.54, 0.033), 0.0065, 0.013), st(F(-0.38, 0.428, 0.052), 0.0058, 0.0135), st(F(-0.487, 0.352, 0.068), 0.0065, 0.013)],
    [st(F(-0.172, 0.612, 0.004), 0.011, 0.0135), st(F(-0.235, 0.568, 0.033), 0.0065, 0.012), st(F(-0.38, 0.44, 0.052), 0.0058, 0.012), st(F(-0.487, 0.352, 0.068), 0.0065, 0.013)],
    arms1), 12);
  const chainstay = new Loft(own
    ? [st(F(-0.085, 0.268, 0.022), 0.016, 0.022), st(F(-0.16, 0.2805, 0.036), 0.009, 0.0195), st(F(-0.25, 0.296, 0.044), 0.009, 0.0165), st(F(-0.36, 0.313, 0.054), 0.0085, 0.0145), st(F(-0.46, 0.33, 0.064), 0.0075, 0.0138), st(F(-0.495, 0.338, 0.068), 0.007, 0.0155)]
    : [st(F(-0.085, 0.268, 0.022), 0.016, 0.022), st(F(-0.16, 0.277, 0.036), 0.0085, 0.019), st(F(-0.33, 0.308, 0.052), 0.0085, 0.0125), st(F(-0.495, 0.338, 0.068), 0.0065, 0.013)], 10);
  const shell = cone(F(-0.091, 0.27, 0), F(-0.091, 0.27, 0.028), 0.0265, 0.0265);
  const carbon: Field = (x0, y, z) => {
    const x = Math.abs(x0);
    let d = smin(headTube.sd(x, y, z), smin(down.sd(x, y, z), top.sd(x, y, z), 0.02), own ? 0.02 : 0.03);
    if (own && z < -0.15) d = Math.max(d, over(y, z, HEAD_TOP, 0.03 * smooth(-0.274, -0.244, z)));
    // On the rider's own the joint at the seat tube has clear edges.
    const soft = own ? smooth(0.62, 0.5, y) : 1;
    if (mast) d = smin(d, cutOff(mast.sd(x, y, z), cut(y, z)), 0.02);
    d = smin(d, smin(own ? cutOff(seat.sd(x, y, z), lid(y, z)) : seat.sd(x, y, z), shell(x, y, z), 0.025), lerp(0.006, 0.022, soft));
    return smin(d, smin(stay.sd(x, y, z), chainstay.sd(x, y, z), 0.012), lerp(0.014, 0.016, soft));
  };
  /** The light ones have the head tube and most of the top tube in a second colour, with a mark in the shape of a bolt on either side. */
  const coloured = (m: Mesh, mirror: boolean) => {
    const rest: [Mesh, Paint][] = [];
    if (light) {
      const [front, back] = split(m, (_x, y, z) => Math.min(-z - 0.025 + 0.5 * (y - 0.77), y - 0.713 + 0.29 * (-z - 0.22)));
      rest.push([back, 'frame']); m = front;
      for (const bolt of [[[0.2985, 0.7015], [0.323, 0.7265], [0.3165, 0.777]], [[0.3125, 0.7155], [0.3415, 0.7485], [0.3205, 0.7415]]] as [number, number][][]) {
        // One edge after the other: a mark smaller than the triangles it lies on would get lost otherwise.
        let mark = m;
        const round = bolt.map(([f, h], i) => { const [g, k] = bolt[(i + 1) % bolt.length]!, [on, off] = split(mark, (_x, y, z) => (y - h) * (g - f) - (-z - f) * (k - h)); mark = on; return off; });
        rest.push([mark, 'flash'], ...round.slice(1).map((q): [Mesh, Paint] => [q, 'frame2'])); m = round[0]!;
      }
    }
    for (const [q, paint] of [...rest, [m, light ? 'frame2' : 'frame'] as [Mesh, Paint]]) if (q.i.length) put(fieldNormals(q, carbon), paint, B.frame, mirror);
  };
  const frameTube = (l: Loft, segs: number, rings: number, mirror = false, o: TubeOptions = {}) => coloured(tube(l, { segs, rings, onto: carbon, reach: 0.022, capB: 0.008, ...o }), mirror);
  frameTube(chainstay, 8, 9, true);
  /** A joint as one skin, drawn from the field: right half here, left half its mirror image. */
  const joint = (f: Field, ys: [number, number], zs: [number, number], wide: number, step: number, bone: Bind = B.frame, paint: Paint = 'frame') => put(fieldNormals(net(f, ys, zs, wide, step), f, 0.0012), paint, bone, true);
  if (mast) {
    const low = 0.638, high = 0.778, post = 0.8624;
    joint(carbon, [low, high], [0.118, 0.276], 0.036, 0.0032);
    joint(carbon, [0.66, 0.838], [-0.398, -0.205], 0.037, 0.0046);
    frameTube(top, 14, 8, false, { from: top.where((c) => -c.z < 0.211), to: top.where((c) => -c.z < -0.125), capB: 0 }); frameTube(seat, 14, 10, false, { to: seat.where((c) => c.y > low + 0.007), capB: 0 });
    frameTube(down, 16, 10, false, { from: down.where((c) => c.y < 0.7) });
    frameTube(stay, 10, 10, true, { from: stay.where((c) => c.y < low + 0.02) });
    // White below, the black clamp above, and the line between them level.
    const level = (m: Mesh) => { const a = mast.frame(1).t; for (let k = 0; k < m.p.length; k += 3) { const d = post - m.p[k + 1]!; if (Math.abs(d) < 0.0085) { m.p[k + 1]! += d; m.p[k + 2]! += (d / a.y) * a.z; } } return m; };
    put(fieldNormals(level(tube(mast, { segs: 18, rings: 4, from: mast.where((c) => c.y > high - 0.013), onto: carbon, reach: 0.022 })), carbon), 'frame');
    put(level(tube(new Loft([st(F(-0.266, 0.8645), 0.0131, 0.0199), st(F(-0.2728, 0.886), 0.0131, 0.0193), st(F(-0.279, 0.906), 0.0131, 0.019), st(F(-0.2835, 0.92), 0.013, 0.021, 0.013, 0.0188), st(F(-0.288, 0.934), 0.0125, 0.0245, 0.0125, 0.0192)], 10, X, false, 2.4), { segs: 18, rings: 7, capB: 0.004 })), 'satin');
  } else { frameTube(down, 14, 11); frameTube(top, 12, 8); frameTube(seat, 12, 10); frameTube(stay, 8, 9, true); }
  if (!own) coloured(tube(headTube, { segs: 18, rings: 7, capA: 0.004, capB: 0.003, onto: carbon, reach: 0.012 }), false);
  put(spin([[-0.0435, 0], [-0.0435, 0.021], [-0.041, 0.0225], [0.041, 0.0225], [0.0435, 0.021], [0.0435, 0]], 18, BB), 'satin');

  // Fork, on the steering bone.
  const blade = new Loft(pinarello
    ? [st(F(0.349, 0.676, 0.006), 0.022, 0.024), st(F(0.364, 0.652, 0.03), 0.0125, 0.022), st(F(0.41, 0.57, 0.041), 0.009, 0.021), st(F(0.421, 0.455, 0.049), 0.008, 0.017), st(F(0.492, 0.346, 0.0555), 0.0066, 0.0125)]
    : [st(F(own ? 0.3625 : 0.349, 0.676, own ? 0.0105 : 0.006), own ? 0.015 : 0.022, own ? 0.0275 : 0.024), st(F(own ? 0.3715 : 0.364, 0.652, own ? 0.027 : 0.03), 0.0125, pick(0.022, 0.028, 0.034, 0.0265)), st(F(0.398, 0.545, 0.042), 0.0088, pick(0.0205, 0.0265, 0.034, 0.0245)), st(F(0.45, 0.42, 0.051), 0.0072, pick(0.0165, 0.02, 0.025, 0.019)), st(F(0.492, 0.346, 0.0555), 0.0066, 0.0125)], 12, X, false, 2.2);
  const steerer = cone(HEAD_LOW.clone().add(V(0, 0.002, 0)), F(0.352, 0.668), 0.0255, 0.021);
  // On the rider's own the crown carries on the shape of the head tube.
  const neck = own ? new Loft([st(HEAD_LOW, 0.0292, 0.0395, 0.0292, 0.021), st(HEAD_LOW.clone().addScaledVector(STEER_AXIS, -0.022), 0.0305, 0.0375, 0.0305, 0.016)], 4, X, false, 2.4) : null;
  const crown: Field = neck
    ? (x0, y, z) => { const x = Math.abs(x0); return cutOff(smin(blade.sd(x, y, z), neck.sd(x, y, z), 0.007), over(y, z, HEAD_LOW, -0.0008)); }
    : both((x, y, z) => smin(blade.sd(x, y, z), steerer(x, y, z), 0.02), 0.004);
  if (own) {
    // A thin dark line where the fork turns under the frame, and a cover where the stem stands on it.
    const ring = (at: V3, a: number, b: number, grow: number, [side, back, front]: [number, number, number], bone: number) => put(tube(new Loft([a, b].map((d) => st(at.clone().addScaledVector(STEER_AXIS, d), side, back, side, front)), 1), { segs: 40, rings: 1, capA: 0.0002, capB: 0.0002, onto: carbon, grow, reach: 0.005 }), 'satin', bone);
    ring(HEAD_LOW, 0.0003, 0.0015, 0.0004, [0.0292, 0.024, 0.0395], B.frame); ring(HEAD_TOP, -0.0034, -0.0004, 0.0008, [0.0222, 0.0208, 0.0428], B.steer);
  }
  if (own) joint(crown, [0.585, 0.7], [-0.452, -0.292], 0.058, 0.0046, B.steer);
  const forkPaint = light || pinarello ? 'fork' : 'frame';
  put(fieldNormals(tube(blade, { segs: 12, rings: 11, onto: crown, reach: 0.02, capB: 0.012, from: own ? blade.where((c) => c.y < 0.597) : 0 }), crown), forkPaint, B.steer, true);
  const bridge = new Loft([st(F(0.366, 0.648, -0.031), 0.02, 0.013), st(F(0.356, 0.667, -0.017), 0.022, 0.018), st(F(0.352, 0.672), 0.024, 0.02), st(F(0.356, 0.667, 0.017), 0.022, 0.018), st(F(0.366, 0.648, 0.031), 0.02, 0.013)], 8, V(0, 0, -1), true);
  if (!own) put(fieldNormals(tube(bridge, { segs: 12, rings: 6, onto: crown, reach: 0.012 }), crown), forkPaint, B.steer);

  // Seatpost, saddle, rear light.
  if (!own) {
    const post = pick(0.0195, 0.0195, 0.032, 0.0285);
    put(tube(new Loft([st(F(-0.228, 0.735), 0.0115, post), st(F(-0.272, 0.885), 0.0115, post), st(F(-0.283, 0.925), 0.013, 0.02)], 6, X, false, 2.3), { segs: 14, rings: 3, capB: 0.006 }), 'mast');
    if (!tt && !aero) put(tube(new Loft([st(F(-0.25, 0.8205), 0.0185, 0.0235), st(F(-0.2465, 0.8205 - 0.012), 0.0185, 0.0235)], 1), { segs: 4, rings: 1 }), 'satin');
  }
  if (own) put(spin([[-0.027, 0], [-0.027, 0.0065], [-0.025, 0.0082], [0.025, 0.0082], [0.027, 0.0065], [0.027, 0]], 14, F(-0.287, 0.9395)), 'dark');
  else put(spin([[-0.027, 0], [-0.027, 0.009], [-0.024, 0.0115], [0.024, 0.0115], [0.027, 0.009], [0.027, 0]], 14, F(-0.284, 0.933)), 'dark');
  const rail = new Loft(own ? [st(F(-0.385, 0.967, 0.03), 0.0037, 0.0037), st(F(-0.362, 0.95, 0.025), 0.0037, 0.0037), st(F(-0.33, 0.9415, 0.022), 0.0037, 0.0037), st(F(-0.25, 0.9425, 0.021), 0.0037, 0.0037), st(F(-0.222, 0.9535, 0.015), 0.0037, 0.0037), st(F(-0.192, 0.968, 0.008), 0.0037, 0.0037)] : [st(F(-0.394, 0.962, 0.034), 0.0037, 0.0037), st(F(-0.37, 0.944, 0.026), 0.0037, 0.0037), st(F(-0.33, 0.9365, 0.022), 0.0037, 0.0037), st(F(-0.25, 0.9365, 0.022), 0.0037, 0.0037), st(F(-0.2, 0.953, 0.012), 0.0037, 0.0037)], 10);
  put(tube(rail, { segs: 6, rings: 9 }), 'dark', B.frame, true);
  const seatShape = new Loft(own ? [
    // A thin tail, deep wings where it is widest, and a slim nose.
    st(F(-0.421, 0.984), 0.046, 0.002, 0.046, 0.003), st(F(-0.396, 0.978), 0.0655, 0.0075, 0.0655, 0.011), st(F(-0.3665, 0.9705), 0.0735, 0.01, 0.0735, 0.0155), st(F(-0.34, 0.9665), 0.068, 0.0112, 0.068, 0.022), st(F(-0.318, 0.966), 0.057, 0.011, 0.057, 0.021),
    st(F(-0.29, 0.967), 0.042, 0.0095, 0.042, 0.0135), st(F(-0.26, 0.9695), 0.031, 0.0075, 0.031, 0.0085), st(F(-0.23, 0.972), 0.0245, 0.007, 0.0245, 0.007), st(F(-0.199, 0.9725), 0.0205, 0.0078, 0.0205, 0.0085), st(F(-0.18, 0.968), 0.0175, 0.0085, 0.0175, 0.0085)] : [
    st(F(-0.424, 0.967), 0.044, 0.010, 0.044, 0.014), st(F(-0.405, 0.969), 0.065, 0.013, 0.065, 0.02), st(F(-0.365, 0.968), 0.0725, 0.012, 0.0725, 0.022), st(F(-0.32, 0.966), 0.06, 0.012, 0.06, 0.022),
    st(F(-0.27, 0.965), 0.036, 0.013, 0.036, 0.022), st(F(-0.215, 0.965), 0.0225, 0.012, 0.0225, 0.021), st(F(-0.18, 0.963), 0.018, 0.0105, 0.018, 0.017)], 18, X, false, 2.6);
  const saddle: Field = (x, y, z) => {
    const f = -z, groove = Math.exp(-Math.pow(x / 0.009, 2)) * smooth(-0.41, -0.385, f) * smooth(-0.2, -0.235, f) * 0.008;
    // Rises a little at the tail; sides droop.
    return seatShape.sd(x, y - (own ? 0 : 0.007) * smooth(-0.34, -0.42, f) + x * x * 1.5 * smooth(-0.24, -0.33, f), z) + (y > 0.965 ? groove : 0);
  };
  put(fieldNormals(tube(seatShape, { segs: 22, rings: own ? 18 : 12, capA: own ? 0.003 : 0.007, capB: 0.009, onto: saddle }), saddle, 0.002), 'saddle');
  const lamp = tt ? F(-0.291, 0.845) : F(-0.276, 0.845);
  const lamps = tt || kind === 'road';
  if (lamps) put(from(new THREE.CapsuleGeometry(0.0135, 0.026, 5, 12), place(lamp, new THREE.Quaternion().setFromAxisAngle(X, 0.285))), 'light');
  if (kind === 'road') put(tube(new Loft([st(F(-0.255, 0.862), 0.0145, 0.011), st(F(-0.249, 0.838), 0.0145, 0.011)], 1), { segs: 10, rings: 1, capA: 0.004, capB: 0.004 }), 'satin');

  if (tt) aeroBars(put); else {
    // Stem and bars in one piece, bar tape, hoods and levers.
    const clampAt = block1 ? F(0.4, 0.889) : F(0.399, 0.882);
    if (!block1) put(tube(new Loft([st(HEAD_TOP.clone().addScaledVector(STEER_AXIS, -0.004), 0.0215, 0.0235), st(HEAD_TOP.clone().addScaledVector(STEER_AXIS, 0.018), 0.0195, 0.0215)], 1), { segs: 16, rings: 1 }), 'satin', B.steer);
    const stem = new Loft(block1
      ? [st(F(0.292, 0.8785), 0.0188, 0.0165), st(F(0.305, 0.8808), 0.0195, 0.0182), st(F(0.335, 0.8845), 0.0205, 0.018), st(F(0.365, 0.8878), 0.021, 0.0158), st(F(0.396, 0.8898), 0.023, 0.0132), st(F(0.414, 0.8895), 0.024, 0.0115)]
      : [st(F(0.266, 0.856), 0.017, 0.013, 0.017, 0.015), st(F(0.289, 0.8605), 0.0205, 0.0145, 0.0205, 0.0205), st(F(0.335, 0.87), 0.0165, 0.0125, 0.0165, 0.016), st(F(0.385, 0.8815), 0.021, 0.0115, 0.021, 0.0125), st(F(0.407, 0.883), 0.024, 0.009, 0.024, 0.009)], 10, X, false, 2.5);
    const flat = new Loft([
      st(clampAt.clone(), 0.0165, 0.0115), st(F(0.4, block1 ? 0.8885 : 0.882, 0.05), 0.0205, 0.0095), st(F(0.402, block1 ? 0.8855 : 0.8815, 0.11), 0.021, 0.0085), st(F(0.407, 0.881, 0.16), 0.0175, 0.0105), st(F(0.424, 0.8805, 0.1935), 0.0135, 0.0135),
      st(F(0.452, 0.879, 0.2085), 0.0125, 0.0125), st(F(0.476, 0.867, 0.2115), 0.0125, 0.0125), st(F(0.4885, 0.838, 0.213), 0.0125, 0.0125), st(F(0.482, 0.803, 0.2145), 0.0125, 0.0125), st(F(0.459, 0.774, 0.2155), 0.0125, 0.0125),
      st(F(0.42, 0.7605, 0.217), 0.0125, 0.0125), st(F(0.362, 0.763, 0.2195), 0.0125, 0.0125)], 46, V(0, 0, -1), true);
    // The rider's own stem stands on the head tube as one tall block, as deep as the tube below it.
    const up = (d: number) => HEAD_TOP.clone().addScaledVector(STEER_AXIS, d), block = block1 ? new Loft([st(up(-0.006), 0.0222, 0.0212, 0.0222, 0.0424), st(up(0.03), 0.0198, 0.0195, 0.0198, 0.0428), st(up(0.085), 0.0185, 0.0185, 0.0185, 0.043)], 6, X, false, 2.4) : null;
    // Its roof slopes up from the back edge and then runs level into the arm.
    const roof = (y: number, z: number) => cutOff((z + 0.262) * 0.438 + (y - 0.8785) * 0.898, y - 0.902);
    const cockpit: Field = both((x, y, z) => { const d = smin(stem.sd(x, y, z), flat.sd(x, y, z), 0.022); return block ? smin(d, cutOff(block.sd(x, y, z), roof(y, z)), 0.009) : d; }, 0.003);
    if (block) joint(cockpit, [0.798, 0.915], [-0.432, -0.25], 0.05, 0.0044, B.steer, 'carbon');
    else put(fieldNormals(tube(stem, { segs: 16, rings: 9, capA: 0.006, capB: 0.004, onto: cockpit }), cockpit), 'carbon', B.steer);
    const tapeFrom = flat.at[3]!;
    put(fieldNormals(tube(flat, { segs: 14, from: block1 ? flat.where((c) => Math.abs(c.x) > 0.044) : 0, to: tapeFrom + 0.02, rings: 8, onto: cockpit }), cockpit), 'carbon', B.steer, true);
    const wraps = 17, laps: number[] = [];
    for (let i = 0; i < wraps; i++) for (const e of [0, 0.86]) laps.push(lerp(tapeFrom, 1, (i + e) / wraps));
    put(tube(flat, { segs: 10, rings: [...laps, 1], grow: 0.0028, capB: 0.004, wave: (s) => (((s - tapeFrom) / (1 - tapeFrom)) * wraps % 1 < 0.5 ? 0.0009 : 0) }), 'tape', B.steer, true);
    put(tube(flat, { segs: 10, rings: [tapeFrom - 0.008, tapeFrom + 0.006], grow: 0.0034 }), 'satin', B.steer, true);
    const hood = new Loft([
      st(F(0.45, 0.8815, 0.2085), 0.0145, 0.016, 0.0145, 0.02), st(F(0.475, 0.888, 0.2095), 0.0158, 0.0195, 0.0158, 0.022), st(F(0.505, 0.8945, 0.2085), 0.0152, 0.0205, 0.0152, 0.022), st(F(0.533, 0.901, 0.207), 0.0148, 0.0205, 0.0148, 0.024),
      st(F(0.555, 0.916, 0.2055), 0.0142, 0.0165, 0.0142, 0.019), st(F(0.565, 0.938, 0.204), 0.0128, 0.0125, 0.0128, 0.0135), st(F(0.565, 0.952, 0.2035), 0.0115, 0.0105, 0.0115, 0.011)], 16, X, false, 2.4);
    put(tube(hood, { segs: 12, rings: 11, capA: 0.004, capB: 0.0065 }), 'rubber', B.steer, true);
    const lever = new Loft([st(F(0.545, 0.892, 0.207), 0.0085, 0.008), st(F(0.562, 0.878, 0.2075), 0.008, 0.0048), st(F(0.5725, 0.852, 0.2085), 0.0072, 0.0036), st(F(0.572, 0.822, 0.211), 0.0078, 0.0036), st(F(0.5635, 0.794, 0.2145), 0.0085, 0.0036), st(F(0.5525, 0.777, 0.217), 0.0075, 0.0034)], 12, X, false, 2.3);
    put(tube(lever, { segs: 8, rings: 9, capA: 0.003, capB: 0.005 }), 'satin', B.steer, true);
  }

  // Bike computer on its out-front mount.
  const unit = new THREE.Quaternion().setFromAxisAngle(X, 0.2), unitAt = pick(F(0.47, 0.9), F(0.503, 0.9135), F(0.5, 0.952), F(0.503, 0.9135));
  const face = new THREE.Shape();
  const w = 0.0255, h = 0.0415, r = 0.007;
  face.moveTo(-w + r, -h); face.lineTo(w - r, -h); face.quadraticCurveTo(w, -h, w, -h + r); face.lineTo(w, h - r); face.quadraticCurveTo(w, h, w - r, h); face.lineTo(-w + r, h); face.quadraticCurveTo(-w, h, -w, h - r); face.lineTo(-w, -h + r); face.quadraticCurveTo(-w, -h, -w + r, -h);
  const flatOut = new THREE.Quaternion().setFromAxisAngle(X, -PI / 2), unitQ = unit.clone().multiply(flatOut);
  put(from(new THREE.ExtrudeGeometry(face, { depth: 0.011, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 3 }), place(unitAt, unitQ)), 'glasses', B.steer);
  if (block1) put(tube(new Loft([st(F(0.408, 0.8835), 0.012, 0.005), st(F(0.45, 0.8945), 0.0085, 0.0035), st(F(0.5, 0.9085), 0.014, 0.004)], 5), { segs: 10, rings: 5, capB: 0.01 }), 'satin', B.steer);
  else if (!tt) put(tube(new Loft([st(F(0.405, 0.878), 0.012, 0.005), st(F(0.44, 0.889), 0.009, 0.0035), st(F(0.468, 0.8955), 0.014, 0.004)], 4), { segs: 10, rings: 4, capB: 0.01 }), 'satin', B.steer);
  const plane = new THREE.PlaneGeometry(0.0445, 0.0725);
  const uvs = plane.getAttribute('uv').array.slice();
  let uvAt = 0;
  screen.add(from(plane, place(unitAt.clone().add(V(0, 0.01275, 0).applyQuaternion(unit)), unitQ)), { bone: B.steer, uv: () => [uvs[uvAt++]!, uvs[uvAt++]!] });

  // Wheels. Both are built at the origin and moved to their axles.
  for (const [bone, at, rear] of [[B.wheelF, FRONT, false], [B.wheelR, REAR, true]] as const) {
    const m = place(at), add = (g: Mesh, paint: Paint, tint?: Tint) => hard.add(g, { bone, paint, matrix: m, tint });
    const solid = tt && rear, deep = tt ? 0.232 : deeper ? 0.2495 : 0.2632;
    const wide = pinarello ? 0.021 / 2 : deeper ? 0.0157 : 0.0142;
    const side: [number, number][] = pinarello
      ? [[0.0105, 0.307], [0.0095, 0.295], [0.006, 0.27]]
      : deeper ? [[0.006, 0.314], [0.0148, 0.3118], [0.0162, 0.303], [0.0166, 0.288], [0.0149, 0.2705], [0.0096, 0.2555]]
      : [[0.006, 0.314], [0.0142, 0.3118], [0.0152, 0.298], [0.0138, lerp(0.298, deep, 0.49)], [0.0088, lerp(0.298, deep, 0.868)]];
    if (solid) add(spin([[0.006, 0.314], [0.0125, 0.3118], [0.0135, 0.29], [0.0205, 0.12], [0.026, 0.034], [0.026, 0.02], [-0.032, 0.02], [-0.032, 0.034], [-0.022, 0.12], [-0.0135, 0.29], [-0.0125, 0.3118], [-0.006, 0.314]], 54), 'rim');
    else {
      const hoop = spin([...side, [0, deep], ...side.map(([x, q]): [number, number] => [-x, q]).reverse()], 54);
      // Two stretches of the rim across from each other are of another colour.
      const [some, others] = aero ? split(hoop, (_x, y, z) => (y * 0.42 + z * 0.9075) ** 2 - 0.68 * (y * y + z * z)) : [null, hoop];
      if (some) add(some, 'rim2');
      add(others, 'rim');
    }
    const arc = (a0: number, a1: number, n: number, e = 0): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = (lerp(a0, a1, i / n) * PI) / 180; return [(wide + e) * Math.sin(a), 0.3258 + (0.0142 + e) * Math.cos(a)]; });
    add(spin(arc(-58, 58, 4, 0.0003), 60), 'tread');
    const bead = pinarello ? 124 : 140;
    add(spin(arc(56, bead, 2), 56), 'tan'); add(spin(arc(-bead, -56, 2), 56), 'tan');
    const fl = rear ? [-0.031, 0.018] as const : [-0.028, 0.034] as const, half = rear ? 0.071 : 0.05;
    add(spin([[-half, 0], [-half, 0.0095], [fl[0] - 0.006, 0.013], [fl[0] - 0.0025, 0.024], [fl[0] + 0.0025, 0.024], [fl[0] + 0.007, 0.0125], [fl[1] - 0.007, 0.0125], [fl[1] - 0.0025, 0.024], [fl[1] + 0.0025, 0.024], [fl[1] + 0.006, 0.013], [half, 0.0095], [half, 0]], 18), 'satin');
    // Valve, the one thing that shows the wheel turning.
    if (!solid) spokes.add(tube(new Loft([st(V(0, deep + 0.002, 0), 0.0026, 0.0026), st(V(0, deep - (deeper ? 0.026 : 0.041), 0), 0.0021, 0.0021)], 1), { segs: 6, rings: 1, capB: 0.003 }), { bone, paint: 'alloy', matrix: m });
    const foot = deeper ? 0.2525 : 0.267;
    for (let i = 0; i < (solid ? 0 : 24); i++) {
      const out = i & 1, a = (i / 24) * 2 * PI, x = fl[out]!, lean = (i & 2 ? 1 : -1) * 0.95, h0 = V(x + (i & 2 ? 0.002 : -0.002), 0.0215 * Math.cos(a + lean), 0.0215 * Math.sin(a + lean)), h1 = V(x * 0.06, foot * Math.cos(a), foot * Math.sin(a));
      const g = tube(new Loft([st(h0, 0.0006, 0.0013), st(h1, 0.0006, 0.0013)], 1), { segs: 4, rings: 1 });
      spokes.add(g, { bone, paint: 'satin', matrix: m });
    }
    for (const x of solid ? [] : fl) {
      const disc: Mesh = { p: [], i: [] }, n = 32;
      for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI; disc.p.push(x, 0.02 * Math.cos(a), 0.02 * Math.sin(a), x * 0.06, 0.272 * Math.cos(a), 0.272 * Math.sin(a)); const j = ((i + 1) % n) * 2, k = i * 2; disc.i.push(k, k + 1, j + 1, k, j + 1, j); }
      blur.add(disc, { bone, matrix: m, uv: (_x, y, z) => [0.5 + (y - at.y) / 0.544, 0.5 + (z - at.z) / 0.544] });
    }
    if (pinarello) {
      // The brake track turns with the rim. The arms and pads stay on the fork or the seat stays.
      add(spin([[-0.0105, 0.307], [-0.0105, 0.318], [-0.008, 0.319], [0.008, 0.319], [0.0105, 0.318], [0.0105, 0.307]], 54), 'steel');
      const mount = rear ? B.frame : B.steer, pivot = rear ? F(-0.301, 0.638) : F(0.384, 0.677);
      const up = pivot.clone().sub(at).normalize();
      const p = (r: number, x: number, t = 0) => at.clone().addScaledVector(up, r).add(V(x, -up.z * t, up.y * t));
      const base = rear ? F(-0.276, 0.624) : F(0.352, 0.668);
      if (rear) put(spin([[-0.023, 0], [-0.023, 0.007], [0.023, 0.007], [0.023, 0]], 10, base), 'frame');
      put(tube(new Loft([st(base, 0.005, 0.005), st(pivot, 0.007, 0.007)], 1), { segs: 8, rings: 1, capB: 0.005 }), 'steel', mount);
      const arm = new Loft([st(pivot, 0.007, 0.008), st(p(0.35, 0.019), 0.006, 0.007), st(p(0.334, 0.024), 0.005, 0.006), st(p(0.313, 0.021), 0.005, 0.006)], 8, up, true);
      put(tube(arm, { segs: 8, rings: 7, capB: 0.005 }), 'alloy', mount, true);
      put(tube(new Loft([st(p(0.313, 0.015, -0.02), 0.004, 0.004), st(p(0.313, 0.015, 0.02), 0.004, 0.004)], 1), { segs: 8, rings: 1, capA: 0.002, capB: 0.002 }), 'rubber', mount, true);
      continue;
    }
    // Disc rotor: vented braking band on five arms. The rider's own has the arms in black.
    const R = rear && !own ? 0.07 : 0.08, slots: [number, number][][] = [];
    const slot = (a0: number, a1: number, r0: number, r1: number, skew = 0) => { const p: [number, number][] = []; for (const [a, q] of [[a0, r0], [a1, r0], [a1 + skew, r1], ...(a1 - a0 > 0.5 ? [[(a0 + a1) / 2 + skew, r1] as const] : []), [a0 + skew, r1]] as const) p.push([q * Math.cos(a), q * Math.sin(a)]); return p; };
    for (let i = 0; i < 5; i++) slots.push(slot((i / 5) * 2 * PI, ((i + 0.84) / 5) * 2 * PI, 0.027, R - 0.0165, 0.12));
    const holes: typeof slots = own ? [] : slots;
    for (let i = 0; i < 16; i++) holes.push(slot((i / 16) * 2 * PI, ((i + 0.32) / 16) * 2 * PI, R - 0.0115, R - 0.0035, 0.08));
    if (own) {
      add(plate(circle(R, 40), [...holes, circle(R - 0.0145, 32)], rear ? -0.0535 : -0.0425, rear ? -0.0517 : -0.0407), 'steel');
      add(plate(circle(R - 0.0135, 32), [...slots, circle(0.015, 12)], rear ? -0.054 : -0.043, rear ? -0.0512 : -0.0402), 'satin');
    } else add(plate(circle(R, 40), [...slots, circle(0.015, 12)], rear ? -0.0535 : -0.0425, rear ? -0.0517 : -0.0407), 'steel');
  }
  const caliper = (p: V3, a: number, bone: number) => put(tube(new Loft([st(V(p.x, p.y - 0.026 * Math.cos(a), p.z - 0.026 * Math.sin(a)), 0.013, 0.011), st(p, 0.0165, 0.0145), st(V(p.x, p.y + 0.026 * Math.cos(a), p.z + 0.026 * Math.sin(a)), 0.013, 0.011)], 4, X, false, 3), { segs: 12, rings: 4, capA: 0.004, capB: 0.004 }), 'satin', bone);
  if (!pinarello) {
    caliper(F(0.435, 0.402, -0.044), 0.44, B.steer);
    if (own) caliper(F(-0.414, 0.368, -0.05), PI / 2 - 0.45, B.frame); else caliper(F(-0.432, 0.346, -0.05), PI / 2 - 0.18, B.frame);
  }
  for (const [at, half, bone] of [[FRONT, 0.059, B.steer], [REAR, 0.0725, B.frame]] as const) put(spin([[-half, 0], [-half, 0.0085], [-half + 0.002, 0.0098], [half - 0.002, 0.0098], [half, 0.0085], [half, 0]], 12, at), 'satin', bone);

  // Drivetrain.
  const cogs = own ? [30, 27, 24, 21, 19, 17, 16, 15, 14, 13, 12, 11] : [30, 27, 24, 21, 19, 17, 15, 13, 11], last = cogs.length - 1, cogX = (i: number) => (own ? 0.0195 + i * 0.0035 : 0.0225 + i * 0.0045);
  cogs.forEach((t, i) => hard.add(plate(toothed(t), [circle(Math.max(0.0165, cogRadius(t) - 0.013), 8)], cogX(i) - 0.0009, cogX(i) + 0.0009), { bone: B.wheelR, paint: i > last - 2 ? 'dark' : 'alloy', matrix: place(REAR) }));
  hard.add(spin([[0.02, 0.0172], [cogX(last) + 0.001, 0.0172], [cogX(last) + 0.004, 0.0155], [cogX(last) + 0.004, 0.0]], 14), { bone: B.wheelR, paint: 'dark', matrix: place(REAR) });
  const ringX = 0.0462;
  // Openings between the arms that carry the ring: [middle, half its angle, from, to]. The rider's own has one large behind the crank, one above and below, and a slit on each side of the crank.
  const gap = (c: number, s: number, r0: number, r1: number) => [[c - s * 0.72, r0], [c, r0 * 0.94], [c + s * 0.72, r0], [c + s * 0.98, lerp(r0, r1, 0.35)], [c + s, lerp(r0, r1, 0.8)], [c + s * 0.86, r1], [c + s * 0.45, r1], [c, r1], [c - s * 0.45, r1], [c - s * 0.86, r1], [c - s, lerp(r0, r1, 0.8)], [c - s * 0.98, lerp(r0, r1, 0.35)]].map(([a, q]) => [q! * Math.cos(a!), q! * Math.sin(a!)] as [number, number]);
  const arms = own ? [gap(PI, 0.76, 0.03, 0.083), gap(1.6, 0.48, 0.034, 0.0805), gap(-1.6, 0.48, 0.034, 0.0805), gap(0.62, 0.24, 0.05, 0.079), gap(-0.62, 0.24, 0.05, 0.079)]
    : Array.from({ length: 4 }, (_, i) => { const c = (i / 4) * 2 * PI + 0.3, s = 0.62; return [[c - s, 0.032], [c, 0.032], [c + s, 0.032], [c + s * 0.92, 0.081], [c + s * 0.45, 0.081], [c, 0.081], [c - s * 0.45, 0.081], [c - s * 0.92, 0.081]].map(([a, q]) => [q! * Math.cos(a!), q! * Math.sin(a!)] as [number, number]); });
  hard.add(plate(toothed(52), [circle(0.0905, 36)], ringX - 0.001, ringX + 0.001), { bone: B.crank, paint: own ? 'dark' : 'alloy', matrix: place(BB) });
  hard.add(plate(circle(0.0925, 40), arms, ringX + 0.001, ringX + 0.0045), { bone: B.crank, paint: 'satin', matrix: place(BB) });
  hard.add(plate(toothed(36), [circle(own ? 0.062 : 0.058, 24)], 0.0375, 0.0395), { bone: B.crank, paint: 'dark', matrix: place(BB) });
  for (const s of [1, -1]) {
    // At rest the right arm points forward, the left one back.
    const arm = new Loft(own
      ? [st(V(s * 0.0555, 0, s * 0.022), 0.0085, 0.026), st(V(s * 0.057, 0, 0), 0.0105, 0.0315), st(V(s * 0.0595, 0, -s * 0.035), 0.0098, 0.0285), st(V(s * 0.0635, 0, -s * 0.085), 0.0082, 0.0225), st(V(s * 0.067, 0, -s * 0.135), 0.0074, 0.0185), st(V(s * 0.069, 0, -s * CRANK), 0.0076, 0.0165)]
      : [st(V(s * 0.056, 0, s * 0.012), 0.0095, 0.0165), st(V(s * 0.0575, 0, 0), 0.0105, 0.019), st(V(s * 0.0615, 0, -s * 0.05), 0.0088, 0.0145), st(V(s * 0.067, 0, -s * 0.12), 0.0074, 0.0125), st(V(s * 0.069, 0, -s * CRANK), 0.0078, 0.0132)], 10, X, false, 2.6);
    hard.add(tube(arm, { segs: 14, rings: 9, capA: 0.007, capB: 0.0125 }), { bone: B.crank, paint: 'carbon', matrix: place(BB) });
    hard.add(spin([[-0.0105, 0], [-0.0105, 0.0125], [-0.009, 0.0135], [0.009, 0.0135], [0.0105, 0.0125], [0.0105, 0]], 16, V(s * 0.0585, 0, 0)), { bone: B.crank, paint: 'dark', matrix: place(BB) });
    hard.add(spin([[-0.02, 0], [-0.02, 0.0065], [0.02, 0.0065], [0.02, 0]], 10, V(s * 0.0885, 0, -s * CRANK)), { bone: B.crank, paint: 'steel', matrix: place(BB) });
  }

  // Derailleurs and chain.
  const upper = own ? F(-0.457, 0.254, 0) : F(-0.486, 0.266, 0), low = own ? F(-0.476, 0.1667, 0) : F(-0.452, 0.193, 0), chainAt = cogX(5);
  for (const p of [upper, low]) put(plate(toothed(11).map(([a, b]) => [a * 0.98, b * 0.98]), [circle(0.006, 8)], chainAt - 0.001, chainAt + 0.001, p), 'satin');
  const cage = (x: number) => put(plate(own ? [[-0.475, 0.27], [-0.46, 0.274], [-0.4455, 0.268], [-0.4395, 0.25], [-0.447, 0.232], [-0.461, 0.206], [-0.458, 0.176], [-0.456, 0.15], [-0.462, 0.1425], [-0.498, 0.1425], [-0.505, 0.15], [-0.4775, 0.205], [-0.473, 0.235]] : [[-0.503, 0.272], [-0.493, 0.281], [-0.479, 0.28], [-0.47, 0.268], [-0.4415, 0.203], [-0.4395, 0.189], [-0.449, 0.18], [-0.461, 0.182], [-0.468, 0.194]], own ? [[[-0.473, 0.19], [-0.4655, 0.189], [-0.4632, 0.151], [-0.494, 0.151]]] : [], x - 0.0008, x + 0.0008), 'dark');
  cage(chainAt - 0.0055); cage(chainAt + 0.0055);
  if (own) {
    // Electric: a motor on the body of each.
    put(tube(new Loft([st(F(-0.499, 0.324, 0.071), 0.007, 0.0105), st(F(-0.516, 0.305, 0.072), 0.009, 0.0135), st(F(-0.521, 0.29, 0.07), 0.009, 0.014)], 5, X, false, 2.8), { segs: 14, rings: 5, capA: 0.005, capB: 0.005 }), 'satin');
    put(tube(new Loft([st(F(-0.556, 0.2755, 0.071), 0.011, 0.0165), st(F(-0.54, 0.275, 0.071), 0.0145, 0.019), st(F(-0.523, 0.2745, 0.069), 0.0135, 0.0165), st(F(-0.495, 0.2735, 0.063), 0.0125, 0.019), st(F(-0.468, 0.268, 0.056), 0.0115, 0.0185), st(F(-0.452, 0.259, 0.051), 0.0085, 0.014)], 12, X, false, 3), { segs: 16, rings: 12, capA: 0.006, capB: 0.007 }), 'satin');
    put(tube(new Loft([st(F(-0.1555, 0.408, 0.03), 0.012, 0.0175), st(F(-0.14, 0.41, 0.036), 0.0165, 0.0205), st(F(-0.121, 0.409, 0.036), 0.0155, 0.0195), st(F(-0.111, 0.408, 0.034), 0.012, 0.0165)], 6, X, false, 3.4), { segs: 16, rings: 6, capA: 0.003, capB: 0.003 }), 'satin');
    // Its cage follows the teeth, and is wider at the tail.
    const bend = (a: number, q: number): [number, number] => [-0.091 + q * Math.cos(a), 0.27 + q * Math.sin(a)], rim = Array.from({ length: 8 }, (_, i) => lerp(1.68, 2.72, i / 7));
    for (const x of [ringX - 0.0085, ringX + 0.0065]) put(plate([...rim.map((a) => bend(a, 0.1085)), ...rim.map((a) => bend(a, lerp(0.12, 0.129, smooth(2.1, 2.7, a)))).reverse()], [], x - 0.0008, x + 0.0008), 'alloy');
  } else {
    put(tube(new Loft([st(F(-0.503, 0.322, 0.074), 0.008, 0.011), st(F(-0.516, 0.3, 0.074), 0.011, 0.014), st(F(-0.508, 0.276, 0.064), 0.0125, 0.0145), st(F(-0.487, 0.266, 0.054), 0.0085, 0.013)], 8, X, false, 2.6), { segs: 12, rings: 8, capA: 0.006, capB: 0.006 }), 'satin');
    put(tube(new Loft([st(F(-0.152, 0.383, 0.026), 0.008, 0.011), st(F(-0.143, 0.392, 0.046), 0.011, 0.012), st(F(-0.12, 0.3865, 0.05), 0.0055, 0.0085), st(F(-0.09, 0.3885, 0.05), 0.0045, 0.0065)], 6, X, false, 2.6), { segs: 10, rings: 7, capA: 0.004, capB: 0.004 }), 'satin');
  }
  const wheels: [V3, number, number][] = [[REAR, cogRadius(17), -1], [BB, cogRadius(52), -1], [low, 0.0215, -1], [upper, 0.0215, 1]];
  const path: { p: [number, number]; x: number }[] = [];
  const xs = [chainAt, ringX, chainAt, chainAt], ends: { a: [number, number]; b: [number, number] }[] = [];
  for (let i = 0; i < 4; i++) {
    const [c1, r1, s1] = wheels[i]!, [c2, r2, s2] = wheels[(i + 1) % 4]!, dx = -c2.z + c1.z, dy = c2.y - c1.y, l = Math.hypot(dx, dy), a = (s2 * r2 - s1 * r1) / l, b = Math.sqrt(1 - a * a), ux = dx / l, uy = dy / l, nx = a * ux - b * uy, ny = a * uy + b * ux;
    ends.push({ a: [-c1.z - s1 * r1 * nx, c1.y - s1 * r1 * ny], b: [-c2.z - s2 * r2 * nx, c2.y - s2 * r2 * ny] });
  }
  for (let i = 0; i < 4; i++) {
    const [c, r, s] = wheels[i]!, a = ends[(i + 3) % 4]!.b, b = ends[i]!.a, a0 = Math.atan2(a[1] - c.y, a[0] + c.z);
    let da = Math.atan2(b[1] - c.y, b[0] + c.z) - a0;
    while (da * s < 0) da += s * 2 * PI;
    const n = Math.max(2, Math.ceil(Math.abs(da) / 0.22));
    for (let k = 0; k <= n; k++) path.push({ p: [-c.z + r * Math.cos(a0 + (da * k) / n), c.y + r * Math.sin(a0 + (da * k) / n)], x: xs[i]! });
  }
  const belt: Mesh = { p: [], i: [], n: [] }, uv: number[] = [];
  let run = 0;
  for (let i = 0; i <= path.length; i++) {
    const q = path[i % path.length]!, pr = path[(i + path.length - 1) % path.length]!, nx = path[(i + 1) % path.length]!;
    if (i) run += Math.hypot(q.p[0] - pr.p[0], q.p[1] - pr.p[1]);
    const tf = nx.p[0] - pr.p[0], ty = nx.p[1] - pr.p[1], l = Math.hypot(tf, ty), n = [-ty / l, tf / l] as const, hh = 0.0042, hw = 0.0029;
    // Four faces with their own corners, so the plates stay flat.
    for (const [sx, sy, ex, ey, ax, an] of [[1, -1, 1, 1, 1, 0], [1, 1, -1, 1, 0, 1], [-1, 1, -1, -1, -1, 0], [-1, -1, 1, -1, 0, -1]] as const) {
      belt.p.push(q.x + sx * hw, q.p[1] + n[1] * sy * hh, -(q.p[0] + n[0] * sy * hh), q.x + ex * hw, q.p[1] + n[1] * ey * hh, -(q.p[0] + n[0] * ey * hh));
      for (let e = 0; e < 2; e++) belt.n!.push(ax, n[1] * an, -n[0] * an);
      const u = run / 0.0254;
      uv.push(u, ax ? 0 : 0.42, u, ax ? 1 : 0.58);
    }
    if (i) for (let f = 0; f < 4; f++) { const b = i * 8 + f * 2, a = b - 8; belt.i.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  let k = 0;
  chain.add(belt, { bone: B.frame, uv: () => [uv[k++]!, uv[k++]!] });

  // Bottles and cages.
  if (own) { aeroBottle(put, F(-0.0238, 0.349), F(0.625, 0.781), 0.062); aeroBottle(put, F(-0.106, 0.365), F(-0.26, 0.966), -0.02); }
  for (const [n, [a, b, off, at]] of ([[F(0.318, 0.752), F(-0.088, 0.272), tt ? 0.09 : 0.073, tt ? 0.42 : 0.34], [F(-0.233, 0.752), F(-0.091, 0.272), tt ? 0 : -0.067, 0.4]] as const).entries()) {
    if (own || !off || n >= bottles) continue;
    const d = b.clone().sub(a).normalize(), up = V(0, d.z, -d.y).multiplyScalar(Math.sign(off)), c = a.clone().lerp(b, at).addScaledVector(up, Math.abs(off));
    // Aero bottles are slimmer than round ones.
    const m = place(c, new THREE.Quaternion().setFromUnitVectors(X, d.clone().negate())), slim = kind === 'road' || pinarello || light ? 1 : 0.78;
    if (slim < 1) m.premultiply(new THREE.Matrix4().makeScale(slim, 1, 1));
    hard.add(spin([[-0.088, 0], [-0.088, 0.031], [-0.083, 0.0362], [0.005, 0.0365], [0.012, 0.0335], [0.022, 0.0335], [0.029, 0.0365], [0.058, 0.0365], [0.07, 0.032]], 18), { bone: B.frame, paint: 'bottle', matrix: m });
    hard.add(spin([[0.068, 0.0335], [0.082, 0.0335], [0.089, 0.029], [0.093, 0.012], [0.108, 0.0105], [0.111, 0]], 16), { bone: B.frame, paint: 'bottleTop', matrix: m });
    // Cage arms start at the tube and reach round the bottle.
    const arm = (t: number, angle: number, r: number) => c.clone().addScaledVector(d, -t).addScaledVector(up, -Math.cos(angle) * r).add(V(Math.sin(angle) * r, 0, 0));
    put(tube(new Loft([st(arm(-0.085, 0.15, 0.036), 0.003, 0.005), st(arm(-0.05, 0.7, 0.0385), 0.0022, 0.0055), st(arm(0, 1.55, 0.0385), 0.0022, 0.0055), st(arm(0.017, 2.3, 0.0365), 0.0022, 0.005)], 8, up, true), { segs: 6, rings: 7, capA: 0.002, capB: 0.003 }), 'satin', B.frame, true);
  }

  // Pedals and shoes, authored around the pedal axle with the foot level.
  const inFoot = (g: Mesh, paint: Paint, tint?: Tint) => hard.add(g, { bone: B.foot, paint, matrix: footM, mirror: true, tint });
  inFoot(tube(new Loft([st(F(-0.04, -0.001), 0.024, 0.006), st(F(-0.02, -0.001), 0.03, 0.0078), st(F(0.012, -0.001), 0.029, 0.0085), st(F(0.034, 0.001), 0.017, 0.006)], 6, X, false, 3), { segs: 10, rings: 5, capA: 0.004, capB: 0.004 }), 'satin');
  const S = (f: number, y: number, x: number) => F(f, y, x);
  const shoe = new Loft([
    st(S(-0.181, 0.057, 0), 0.0275, 0.036, 0.0275, 0.026), st(S(-0.166, 0.058, 0), 0.0325, 0.047, 0.0325, 0.029), st(S(-0.13, 0.058, -0.001), 0.034, 0.052, 0.033, 0.031), st(S(-0.085, 0.055, -0.002), 0.0335, 0.042, 0.0325, 0.033),
    st(S(-0.04, 0.046, 0), 0.0405, 0.033, 0.038, 0.0295), st(S(0.0, 0.0385, 0.001), 0.0465, 0.0275, 0.044, 0.0255), st(S(0.04, 0.0325, -0.002), 0.043, 0.0215, 0.0405, 0.0205), st(S(0.072, 0.029, -0.007), 0.0325, 0.0155, 0.033, 0.0155), st(S(0.09, 0.0285, -0.009), 0.019, 0.01, 0.021, 0.0105)], 24, X, false, 2.35);
  const collar = new Loft([st(S(-0.128, 0.06, -0.001), 0.035, 0.048, 0.035, 0.046), st(S(-0.128, 0.09, -0.002), 0.0365, 0.049, 0.0365, 0.0455), st(S(-0.13, 0.109, -0.004), 0.0375, 0.0475, 0.0375, 0.047)], 5);
  const upperShape: Field = (x, y, z) => smin(shoe.sd(x, y, z), collar.sd(x, y, z), 0.022);
  const crease: Tint = (_x, _y, _z, _nx, ny) => { const a = clamp(0.8 + ny * 0.25, 0.55, 1); return [a, a, a]; };
  const uppers = fieldNormals(tube(shoe, { segs: 16, rings: 13, capA: 0.01, capB: 0.009, onto: upperShape }), upperShape);
  inFoot(uppers, 'shoe', crease);
  inFoot(fieldNormals(tube(collar, { segs: 16, rings: 3, capB: 0.0025, onto: upperShape }), upperShape), 'shoe', crease);
  const soleShape = new Loft([
    st(S(-0.186, 0.034, 0), 0.024, 0.005), st(S(-0.165, 0.032, 0), 0.0315, 0.006), st(S(-0.12, 0.0305, 0), 0.0325, 0.0065), st(S(-0.075, 0.0265, -0.001), 0.0315, 0.0065), st(S(-0.03, 0.0185, 0), 0.0415, 0.006),
    st(S(0.0, 0.0145, 0.001), 0.0465, 0.006), st(S(0.04, 0.0145, -0.002), 0.0435, 0.006), st(S(0.075, 0.0175, -0.008), 0.031, 0.0055), st(S(0.092, 0.0205, -0.0095), 0.018, 0.005)], 16, X, false, 3);
  inFoot(tube(soleShape, { segs: 10, rings: 11, capA: 0.006, capB: 0.007 }), 'sole');
  // Two ratchet dials and a toe strap.
  for (const [f, k] of [[-0.066, 1], [-0.022, 0.92]] as const) {
    const base = S(f, 0.0, 0.012), up = V(0.42, 1, -0.32).normalize();
    let y = 0.12;
    while (upperShape(base.x, y, base.z) > 0.0005 && y > 0.02) y -= 0.0005;
    inFoot(from(new THREE.CylinderGeometry(0.0095 * k, 0.0108 * k, 0.0085, 10), place(V(base.x, y + 0.001, base.z), new THREE.Quaternion().setFromUnitVectors(Y, up))), 'sole');
  }
}

/** A flat bottle with a chamfered shoulder in its cage. `at` is a point on the face of the tube, `along` the way up it, `foot` where the bottle starts. */
function aeroBottle(put: (m: Mesh, paint: Paint, bone?: Bind, mirror?: boolean) => void, at: V3, along: V3, foot: number) {
  const up = along.clone().normalize(), off = V(0, up.z, -up.y);
  // Away from the tube is the side on which the other bottle is.
  if (off.y < 0) off.negate();
  const p = (a: number, h: number, x = 0) => at.clone().addScaledVector(up, foot + a).addScaledVector(off, h).add(V(x, 0, 0));
  const slab = (list: [a: number, lo: number, hi: number, half: number][], power: number) => new Loft(list.map(([a, lo, hi, half]) => st(p(a, (lo + hi) / 2), half, (hi - lo) / 2)), 16, X, false, power);
  put(tube(slab([[0, 0.013, 0.0765, 0.0265], [0.008, 0.0115, 0.0815, 0.0285], [0.03, 0.0115, 0.0825, 0.0288], [0.09, 0.0115, 0.0825, 0.0288], [0.142, 0.0115, 0.0822, 0.0286], [0.152, 0.0115, 0.0785, 0.028], [0.176, 0.012, 0.066, 0.025], [0.1935, 0.0125, 0.0572, 0.0228]], 4), { segs: 24, rings: 18, capA: 0.004 }), 'bottle');
  put(tube(slab([[0.1925, 0.0115, 0.0592, 0.0238], [0.204, 0.0122, 0.0545, 0.0225], [0.213, 0.016, 0.046, 0.0165]], 3.4), { segs: 20, rings: 5, capA: 0.001, capB: 0.003 }), 'bottleTop');
  put(tube(new Loft([st(p(0.212, 0.031), 0.0105, 0.0105), st(p(0.222, 0.0305), 0.0098, 0.0098), st(p(0.226, 0.0302), 0.0112, 0.0112), st(p(0.234, 0.03), 0.0102, 0.0102)], 6), { segs: 12, rings: 5, capB: 0.003 }), 'bottleTop');
  // The cage: a cup round its foot, and an arm up each side that hooks over the edge.
  put(tube(slab([[-0.0045, 0.006, 0.0785, 0.028], [0.004, 0.003, 0.0838, 0.0302], [0.034, 0.003, 0.0848, 0.0306], [0.036, 0.003, 0.0848, 0.0306]], 4), { segs: 24, rings: 5, capA: 0.002, capB: 0.0004 }), 'satin');
  put(tube(new Loft([st(p(0.028, 0.06, 0.0296), 0.0014, 0.016), st(p(0.06, 0.066, 0.0294), 0.0014, 0.0115), st(p(0.088, 0.0725, 0.0284), 0.0014, 0.0085), st(p(0.106, 0.0745, 0.0278), 0.0014, 0.0055)], 10, X), { segs: 8, rings: 8, capB: 0.004 }), 'satin', B.frame, true);
}

/** A flat wing with grips at both ends, pads for the elbows, and two long bars that rise into the hands. */
function aeroBars(put: (m: Mesh, paint: Paint, bone?: Bind, mirror?: boolean, tint?: Tint) => void) {
  put(tube(new Loft([st(HEAD_TOP.clone().addScaledVector(STEER_AXIS, -0.004), 0.0215, 0.03), st(HEAD_TOP.clone().addScaledVector(STEER_AXIS, 0.03), 0.019, 0.026)], 1), { segs: 16, rings: 1, capB: 0.004 }), 'carbon', B.steer);
  put(tube(new Loft([st(F(0.262, 0.85), 0.019, 0.013), st(F(0.3, 0.856), 0.022, 0.02), st(F(0.372, 0.858), 0.022, 0.0115)], 8, X, false, 2.6), { segs: 14, rings: 6, capA: 0.006, capB: 0.006 }), 'carbon', B.steer);
  const wing = new Loft([st(F(0.36, 0.858), 0.03, 0.0095), st(F(0.366, 0.858, 0.08), 0.029, 0.009), st(F(0.39, 0.857, 0.16), 0.024, 0.009), st(F(0.43, 0.857, 0.199), 0.0165, 0.012), st(F(0.5, 0.866, 0.21), 0.013, 0.014), st(F(0.565, 0.884, 0.21), 0.0125, 0.0135)], 26, V(0, 0, -1), true);
  put(tube(wing, { segs: 14, rings: 20, capB: 0.006 }), 'carbon', B.steer, true);
  put(tube(wing, { segs: 12, from: 0.72, to: 0.985, rings: 9, grow: 0.0025, capB: 0.004 }), 'tape', B.steer, true);
  put(tube(new Loft([st(F(0.575, 0.882, 0.21), 0.0075, 0.006), st(F(0.596, 0.862, 0.211), 0.007, 0.004), st(F(0.592, 0.82, 0.213), 0.0075, 0.0038), st(F(0.578, 0.79, 0.215), 0.007, 0.0036)], 8, X, false, 2.3), { segs: 8, rings: 7, capA: 0.003, capB: 0.005 }), 'satin', B.steer, true);
  // Posts, cups for the elbows, and the long bars.
  put(tube(new Loft([st(F(0.352, 0.858, 0.066), 0.011, 0.017), st(F(0.342, 0.908, 0.075), 0.011, 0.017)], 2, X, false, 2.6), { segs: 10, rings: 2 }), 'satin', B.steer, true);
  put(tube(new Loft([st(F(0.268, 0.918, 0.116), 0.04, 0.006), st(F(0.3, 0.914, 0.114), 0.047, 0.007), st(F(0.352, 0.913, 0.11), 0.045, 0.007), st(F(0.378, 0.916, 0.108), 0.036, 0.006)], 8, X, false, 2.8), { segs: 14, rings: 6, capA: 0.006, capB: 0.006 }), 'saddle', B.steer, true);
  const long = new Loft([st(F(0.31, 0.9, 0.078), 0.0112, 0.0112), st(F(0.45, 0.918, 0.066), 0.0112, 0.0112), st(F(0.56, 0.95, 0.056), 0.0115, 0.0115), st(F(0.61, 0.99, 0.051), 0.0115, 0.0115), st(F(0.63, 1.04, 0.049), 0.0112, 0.0112)], 18, X, true);
  put(tube(long, { segs: 10, rings: 14, capA: 0.003, capB: 0.004 }), 'carbon', B.steer, true);
  put(tube(long, { segs: 10, from: 0.7, to: 0.98, rings: 7, grow: 0.0024 }), 'tape', B.steer, true);
  // A bottle between the arms.
  put(tube(new Loft([st(F(0.33, 0.93), 0.034, 0.032), st(F(0.4, 0.938), 0.036, 0.034), st(F(0.45, 0.946), 0.032, 0.03), st(F(0.47, 0.949), 0.02, 0.019)], 8), { segs: 16, rings: 7, capA: 0.012, capB: 0.006 }), 'bottle', B.steer);
}
