/**
 * The trucks that carry logs out of the woods around Kazlų Rūda, generated in code: three axles, a crane behind the cab, a trailer
 * on a drawbar and three piles of wood (ride/traffic.ts decides where they drive).
 *
 * Axes: x = forward, y = up, z = right, in metres, x = 0 midway between the front bumper and the end of the trailer. The truck and
 * its trailer are two solid pieces, each with two points that follow the road. Wheels turn in the vertex shader, see `aHub`; the
 * grain, the bark and the rings of the wood are worked out in the fragment shader, so there is no picture to load.
 */
import * as THREE from 'three';
import type { Vehicle } from '../ride/road-users';
import { blob, curve, iblWithTrees, lathe, leanMaps, Out, shade, type Mat, type P2, type V3 } from './cars';
import { small } from './textures';
import type { WorldContext, WorldPart } from './types';

const { clamp } = THREE.MathUtils, PI = Math.PI;
type Side = 1 | -1;
/** Middle of the front axle, of the two behind it, and of the front and rear pair under the trailer. */
export const TRUCK = { length: 19.6, width: 2.55, steer: 8.36, bogie: 2.75, first: -2.7, last: -7.95 } as const;
const PAIR = 0.67, WHEEL = 0.505;

// ---------------------------------------------------------------- finishes

/** What a corner belongs to, in `aHub.w`. */
const STEERED = 1, ROLLS = 2, BEAM = 3, STOP = 4, TAIL = 5, BLINK_R = 6, BLINK_L = 7;
/** The kind of surface, in `aFin.w`. */
const PLAIN = 0, CUT = 1, BARK = 2, BIRCH = 3;
const mat = (c: V3, rough: number, metal = 0, coat = 0, glow?: number): Mat => ({ c, rough, metal, coat, ...(glow && { glow }) });
const M = {
  paint: { ...mat([1, 1, 1], 0.3, 0, 1), paint: 1 },
  glass: mat([0.006, 0.008, 0.009], 0.06, 0, 1),
  black: mat([0.014, 0.014, 0.015], 0.55),
  trim: mat([0.03, 0.031, 0.033], 0.5),
  slat: mat([0.055, 0.056, 0.058], 0.35, 0.3),
  under: mat([0.008, 0.008, 0.008], 1),
  tyre: mat([0.011, 0.011, 0.0115], 0.92),
  frame: mat([0.032, 0.033, 0.036], 0.65),
  steel: mat([0.2, 0.203, 0.207], 0.5, 0.6),
  rim: mat([0.5, 0.505, 0.51], 0.42, 0.25),
  nut: mat([0.42, 0.42, 0.42], 0.35, 0.9),
  chrome: mat([0.62, 0.63, 0.64], 0.1, 1),
  mirror: mat([0.5, 0.52, 0.54], 0.03, 1),
  crane: mat([0.33, 0.035, 0.014], 0.42, 0, 0.5),
  craneDark: mat([0.05, 0.052, 0.055], 0.5, 0.3),
  rod: mat([0.55, 0.56, 0.57], 0.14, 1),
  hose: mat([0.01, 0.01, 0.01], 0.6),
  strap: mat([0.42, 0.13, 0.012], 0.85),
  white: mat([0.62, 0.62, 0.6], 0.4),
  beam: mat([0.8, 0.8, 0.78], 0.12, 0, 0.9, BEAM),
  bowl: mat([0.5, 0.51, 0.52], 0.12, 1),
  amber: mat([0.5, 0.17, 0.005], 0.25, 0, 0.8),
  amberR: mat([0.42, 0.12, 0.004], 0.2, 0, 1, BLINK_R),
  amberL: mat([0.42, 0.12, 0.004], 0.2, 0, 1, BLINK_L),
  stop: mat([0.17, 0.003, 0.005], 0.2, 0, 1, STOP),
  tail: mat([0.17, 0.003, 0.005], 0.2, 0, 1, TAIL),
  red: mat([0.36, 0.008, 0.008], 0.5),
  yellow: mat([0.62, 0.42, 0.012], 0.5),
} satisfies Record<string, Mat>;
/** Paint of the cab, by `look`. */
const CABS = ['#e9eaec', '#8a1310', '#123a6b', '#1c5a3a'].map((c) => new THREE.Color(c));

// ---------------------------------------------------------------- shapes

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A triangle that faces the way its corners do, however it was put. */
function tri(o: Out, a: number, b: number, c: number) {
  const p = (i: number): V3 => [o.pos[i * 3]!, o.pos[i * 3 + 1]!, o.pos[i * 3 + 2]!], n: V3 = [o.nor[a * 3]! + o.nor[b * 3]! + o.nor[c * 3]!, o.nor[a * 3 + 1]! + o.nor[b * 3 + 1]! + o.nor[c * 3 + 1]!, o.nor[a * 3 + 2]! + o.nor[b * 3 + 2]! + o.nor[c * 3 + 2]!];
  if (dot(cross(minus(p(b), p(a)), minus(p(c), p(a))), n) < 0) o.idx.push(a, c, b); else o.idx.push(a, b, c);
}
/** A curved sheet, `at` from 0 to 1 both ways. */
function sheet(o: Out, at: (s: number, t: number) => { p: V3; n: V3 }, nu: number, nv: number, m: Mat) {
  const base = o.count;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const { p, n } = at(i / nu, j / nv); o.vert(p, n, m, 0, 0, PLAIN); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + nu + 1; tri(o, a, a + 1, b + 1); tri(o, a, b + 1, b); }
}
/** Flat plate through any corners, seen from the side `n` points to. */
function plate(o: Out, pts: V3[], n: V3, m: Mat) {
  const base = o.count, k = unit(n);
  for (const p of pts) o.vert(p, k, m, 0, 0, PLAIN);
  for (let i = 2; i < pts.length; i++) tri(o, base, base + i - 1, base + i);
}
const box = (o: Out, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Mat) => {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)], [e, f] = [Math.min(z0, z1), Math.max(z0, z1)];
  plate(o, [[b, c, e], [b, d, e], [b, d, f], [b, c, f]], [1, 0, 0], m); plate(o, [[a, c, e], [a, d, e], [a, d, f], [a, c, f]], [-1, 0, 0], m);
  plate(o, [[a, d, e], [b, d, e], [b, d, f], [a, d, f]], [0, 1, 0], m); plate(o, [[a, c, e], [b, c, e], [b, c, f], [a, c, f]], [0, -1, 0], m);
  plate(o, [[a, c, f], [b, c, f], [b, d, f], [a, d, f]], [0, 0, 1], m); plate(o, [[a, c, e], [b, c, e], [b, d, e], [a, d, e]], [0, 0, -1], m);
};
/** A beam from a to b, `w` wide and `h` high at each end. */
function beam(o: Out, a: V3, b: V3, w: P2, h: P2, m: Mat) {
  const d = unit(minus(b, a)), side = unit(Math.abs(d[1]) > 0.9 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0])), up = cross(side, d);
  const ring = (c: V3, wide: number, high: number) => ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([p, q]): V3 => [0, 1, 2].map((i) => c[i]! + (side[i]! * p * wide) / 2 + (up[i]! * q * high) / 2) as V3);
  const p = ring(a, w[0], h[0]), q = ring(b, w[1], h[1]), out: V3[] = [up, side.map((v) => -v) as V3, up.map((v) => -v) as V3, side];
  for (let i = 0; i < 4; i++) plate(o, [p[i]!, p[(i + 1) % 4]!, q[(i + 1) % 4]!, q[i]!], out[i]!, m);
  plate(o, p, d.map((v) => -v) as V3, m); plate(o, q, d, m);
}
/** A round rod from a to b. */
function rod(o: Out, a: V3, b: V3, r: number, m: Mat, segs = 8, r2 = r) {
  const d = unit(minus(b, a)), u = unit(Math.abs(d[1]) > 0.9 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0])), w = cross(d, u);
  sheet(o, (s, t) => { const g = s * PI * 2, n = [0, 1, 2].map((i) => u[i]! * Math.cos(g) + w[i]! * Math.sin(g)) as V3, k = r + (r2 - r) * t; return { p: [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t + n[i]! * k) as V3, n }; }, segs, 1, m);
  for (const [c, n, k] of [[a, d.map((v) => -v) as V3, r], [b, d, r2]] as const) plate(o, Array.from({ length: segs }, (_, i) => { const g = (i / segs) * PI * 2; return [0, 1, 2].map((q) => c[q]! + (u[q]! * Math.cos(g) + w[q]! * Math.sin(g)) * k) as V3; }), n, m);
}

// ---------------------------------------------------------------- the cab

const EAVE = 3.3, ROOF = 0.3, SY = 7.54, RF = 0.23, BOW = 0.07;
const WIDE = curve([[0.36, 1.2], [0.7, 1.24], [2, 1.25], [EAVE, 1.205]]), NOSE = curve([[0.36, 9.72], [0.62, 9.79], [1, 9.8], [1.95, 9.77], [2.15, 9.73], [3, 9.5], [EAVE, 9.4]]);
/** The skin of the cab: u is 0 in the middle of the front, 1 where its corner begins, 2 where the side does, 3 at the rear corner and 4 in the middle of the back. */
function skin(u: number, h: number, side: Side): V3 {
  const g = Math.min(h, EAVE), bend = (clamp((h - EAVE) / ROOF, 0, 1) * PI) / 2, inset = 0.3 * (1 - Math.cos(bend)), y = g + ROOF * Math.sin(bend), b = WIDE(g) - inset, nose = NOSE(g) - inset * 1.4, sx = nose - BOW - RF, back = SY + inset * 0.5;
  let x: number, z: number;
  if (u < 1) { z = u * (b - RF); x = nose - BOW * u * u; }
  else if (u < 2) { const a = ((u - 1) * PI) / 2; x = sx + RF * Math.cos(a); z = b - RF + RF * Math.sin(a); }
  else if (u < 3) { x = sx - (u - 2) * (sx - back); z = b; }
  else { x = back; z = (4 - u) * b; }
  return [x, y, z * side];
}
function lie(u: number, h: number, side: Side, off: number): { p: V3; n: V3 } {
  const e = 0.004, seam = u >= 3 ? [3, 4] : u >= 2 ? [2, 2.9999] : [0, 2], lo = Math.max(seam[0]!, u - e), hi = Math.min(seam[1]!, u + e);
  const p = skin(u, h, side), n = unit(cross(minus(skin(hi, h, side), skin(lo, h, side)), minus(skin(u, Math.min(EAVE + ROOF, h + e), side), skin(u, h - e, side)))), k = -side;
  return { p: [p[0] + n[0] * k * off, p[1] + n[1] * k * off, p[2] + n[2] * k * off], n: [n[0] * k, n[1] * k, n[2] * k] };
}
/** u for a place on the front `z` metres from the middle, and on the side at `x`. */
const front = (z: number, h: number) => { const f = WIDE(Math.min(h, EAVE)) - RF; return z <= f ? z / f : 1 + Math.asin(clamp((z - f) / RF, 0, 1)) / (PI / 2); };
const flank = (x: number, h: number) => { const sx = NOSE(Math.min(h, EAVE)) - BOW - RF; return 2 + (sx - x) / (sx - SY); };
/** Something flat on the skin with round corners. `a` and `b` are its ends for each height. */
function panel(o: Out, side: Side, h0: number, h1: number, ends: (h: number) => P2, r: number, off: number, m: Mat, nu = 4, nv = 6) {
  // Rows are closer where the corners bend.
  const rows = [0, 0.3, 0.7, 1].map((t) => h0 + t * r).concat(Array.from({ length: nv }, (_, i) => h0 + r + ((i + 1) / (nv + 1)) * (h1 - h0 - 2 * r)), [1, 0.7, 0.3, 0].map((t) => h1 - t * r));
  sheet(o, (s, t) => {
    const h = rows[Math.round(t * (rows.length - 1))]!, [a, b] = ends(h), d = Math.max(0, r - Math.min(h - h0, h1 - h)), cut = r - Math.sqrt(Math.max(0, r * r - d * d)), long = Math.hypot(...minus(skin(a, h, side), skin(b, h, side))) || 1, k = clamp(cut / long, 0, 0.49);
    // What goes on over the middle has no corners there.
    return lie(a === 0 ? b * s * (1 - k) : a + (b - a) * (k + s * (1 - 2 * k)), h, side, off);
  }, nu, rows.length - 1, m);
}

function cab(o: Out, fine: boolean) {
  const nu = fine ? [6, 6, 4, 2] : [3, 3, 2, 1], us: number[] = [];
  nu.forEach((n, k) => { for (let i = 0; i < n; i++) us.push(k + i / n); }); us.push(4);
  const over = [1.12, 1.5, 1.95, 2.15, 2.6, 3, EAVE, ...[0.2, 0.4, 0.6, 0.8, 1].map((t) => EAVE + t * ROOF)];
  for (const s of [1, -1] as const) {
    // Front with its corners, side and back apart, so that the edges between them stay sharp.
    for (const [a, b] of [[0, 2], [2, 3], [3, 4]] as const) { const q = us.filter((u) => u >= a && u <= b); if (b === 3) q[q.length - 1] = 2.9999; sheet(o, (i, t) => lie(q[Math.round(i * (q.length - 1))]!, over[Math.round(t * (over.length - 1))]!, s, 0), q.length - 1, over.length - 1, M.paint); }
    // The bumper goes lower than the rest and ends before the wheel.
    const low = [0.36, 0.42, 0.6, 0.85, 1.12];
    sheet(o, (i, t) => { const h = low[Math.round(t * 4)]!; return lie(i * flank(9.16, h), h, s, 0.012); }, fine ? 12 : 6, 4, M.paint);
    panel(o, s, 0.4, 0.62, (h) => [0, front(0.82, h)], 0.03, 0.02, M.black, 4, 1);
    panel(o, s, 1.14, 1.94, (h) => [0, front(0.8, h)], 0.06, 0.012, M.black, 5, 2);
    for (let i = 0; i < 6; i++) { const y = 1.18 + i * 0.123; panel(o, s, y, y + 0.062, (h) => [0, front(0.75, h)], 0.02, 0.036, M.slat, 4, 1); }
    // Windscreen round the corners, and the dark strip and the visor above it.
    panel(o, s, 2.06, 3.02, (h) => [0, front(1.14, h)], 0.09, 0.008, M.glass, 9, 4);
    panel(o, s, 1.97, 2.07, (h) => [0, front(1.1, h)], 0.02, 0.01, M.black, 6, 1);
    for (let i = 0, n = 8; i < n; i++) { const p = (k: number, d: number): V3 => { const q = lie(front((k / n) * 0.93, 3.12), 3.12 - d * 0.35, s, 0.02 + d); return q.p; }, a = p(i, 0), b = p(i + 1, 0), c = p(i + 1, 0.2), e = p(i, 0.2); plate(o, [a, b, c, e], [0.3, 1, 0], M.glass); plate(o, [a, b, c, e], [-0.3, -1, 0], M.under); }
    // Side window, door, handle, the sill under it and the steps.
    panel(o, s, 2.08, 2.98, (h) => [flank(9.24 - (h - 2.08) * 0.2, h), flank(8.34, h)], 0.08, 0.008, M.glass, 4, 3);
    panel(o, s, 2.2, 2.86, (h) => [flank(8.02, h), flank(7.72, h)], 0.06, 0.008, M.glass, 2, 1);
    for (const x of [9.36, 8.22]) panel(o, s, 1.2, 3.12, (h) => [flank(x + 0.006, h), flank(x - 0.006, h)], 0.004, 0.003, M.under, 1, 3);
    panel(o, s, 3.1, 3.115, (h) => [flank(9.3, h), flank(8.22, h)], 0.004, 0.003, M.under, 2, 1);
    { const { p } = lie(flank(8.42, 1.86), 1.86, s, 0.03); box(o, p[0] - 0.11, p[0] + 0.11, 1.84, 1.89, p[2] - 0.03, p[2] + 0.018, M.black); }
    for (const [y, x] of [[0.5, 9.4], [0.82, 9.36]] as const) panel(o, s, y - 0.11, y + 0.13, (h) => [flank(x + 0.02, h), flank(9.2, h)], 0.03, 0.018, M.under, 1, 1);
    // Lamps: head and fog lamp, indicator on the corner.
    panel(o, s, 0.7, 0.98, (h) => [front(0.74, h), flank(9.44, h)], 0.05, 0.02, M.glass, 6, 1);
    for (const [z, r] of [[0.86, 0.085], [1.05, 0.08]] as const) { const q = lie(front(z, 0.84), 0.84, s, 0.03), e: V3 = [q.p[0] + q.n[0] * 0.012, q.p[1] + q.n[1] * 0.012, q.p[2] + q.n[2] * 0.012]; rod(o, q.p, e, r, M.bowl, 14); rod(o, e, [e[0] + q.n[0] * 0.004, e[1], e[2] + q.n[2] * 0.004], r * 0.72, M.beam, 12); }
    panel(o, s, 0.72, 0.96, (h) => [flank(9.47, h), flank(9.38, h)], 0.03, 0.03, s > 0 ? M.amberR : M.amberL, 1, 1);
    { const q = lie(front(0.95, 0.5), 0.5, s, 0.03); rod(o, q.p, [q.p[0] + 0.015, q.p[1], q.p[2]], 0.06, M.bowl, 10); }
    // Mirrors on their arms: a tall one and a wide one below it.
    for (const y of [2.12, 2.92]) rod(o, [9.2, y, s * 1.2], [9.42, y, s * 1.5], 0.018, M.black, 6);
    blob(o, [9.42, 2.69, s * 1.5], [0.075, 0.265, 0.115], 0.3, M.black, 16, 8); blob(o, [9.42, 2.26, s * 1.5], [0.07, 0.125, 0.115], 0.3, M.black, 16, 6);
    plate(o, [[9.343, 2.47, s * 1.41], [9.343, 2.91, s * 1.41], [9.343, 2.91, s * 1.59], [9.343, 2.47, s * 1.59]], [-1, 0, 0], M.mirror); plate(o, [[9.348, 2.16, s * 1.41], [9.348, 2.36, s * 1.41], [9.348, 2.36, s * 1.59], [9.348, 2.16, s * 1.59]], [-1, 0, 0], M.mirror);
    // Black guard over the front wheel.
    sheet(o, (a, t) => { const g = PI * (0.02 + 0.94 * a), r = 0.625; return { p: [TRUCK.steer + Math.cos(g) * r, WHEEL + 0.02 + Math.sin(g) * r, s * (0.92 + 0.33 * t)], n: [Math.cos(g), Math.sin(g), 0] }; }, 12, 1, M.black);
    sheet(o, (a, t) => { const g = PI * (0.02 + 0.94 * a), r = 0.62; return { p: [TRUCK.steer + Math.cos(g) * r, WHEEL + 0.02 + Math.sin(g) * r, s * (0.92 + 0.33 * t)], n: [-Math.cos(g), -Math.sin(g), 0] }; }, 12, 1, M.under);
    sheet(o, (a, t) => { const g = PI * (0.02 + 0.94 * a), r = 0.62 + 0.09 * t; return { p: [TRUCK.steer + Math.cos(g) * r, Math.min(1.13, WHEEL + 0.02 + Math.sin(g) * r), s * 1.252], n: [0, 0, s] }; }, 16, 1, M.black);
    // The wiper on its side.
    { const a = lie(front(s > 0 ? 0.12 : 0.9, 2.06), 2.06, s, 0.03).p, b = lie(front(s > 0 ? 0.86 : 0.18, 2.2), 2.2, s, 0.03).p; rod(o, a, b, 0.011, M.black, 5); }
    // Tall exhaust and air intake against the back wall.
    if (s > 0) { rod(o, [7.36, 1.25, 1.02], [7.36, 3.45, 1.02], 0.075, M.chrome, 12); rod(o, [7.36, 3.45, 1.02], [7.28, 3.62, 1.02], 0.07, M.chrome, 12); box(o, 7.27, 7.45, 1.25, 2.3, 0.94, 1.1, M.steel); } else { box(o, 7.26, 7.5, 1.2, 3.3, -1.13, -0.9, M.black); box(o, 7.24, 7.52, 3.3, 3.62, -1.16, -0.87, M.black); }
    // Lamps, a trumpet and a warning light on the roof.
    for (const z of [0.3, 0.82]) { rod(o, [9.0, 3.72, s * z], [9.07, 3.72, s * z], 0.095, M.black, 14, 0.1); rod(o, [9.071, 3.72, s * z], [9.074, 3.72, s * z], 0.085, M.bowl, 14); }
    lathe2(o, [8.2, 3.68, s * 0.42], [[0.022, 0], [0.024, 0.3], [0.035, 0.46], [0.095, 0.58]], M.chrome);
    rod(o, [7.86, 3.58, s * 0.86], [7.86, 3.72, s * 0.86], 0.065, M.amber, 10); rod(o, [7.86, 3.56, s * 0.86], [7.86, 3.62, s * 0.86], 0.085, M.black, 10);
  }
  box(o, 9.02, 9.06, 3.6, 3.64, -1.02, 1.02, M.chrome); for (const z of [-0.95, 0.95]) box(o, 9.02, 9.06, 3.5, 3.64, z - 0.02, z + 0.02, M.chrome);
  rod(o, [8.2, 3.62, -0.5], [8.2, 3.62, 0.5], 0.02, M.black, 6);
  // Number plate: strokes that say nothing.
  numberPlate(o, 9.835, 0.72, 1);
  box(o, 7.6, 9.2, 0.75, 1.14, -0.9, 0.9, M.under);
}
/** A trumpet that points forward. Profile points are [radius, metres ahead]. */
function lathe2(o: Out, at: V3, profile: P2[], m: Mat, segs = 12) {
  for (const k of [1, -1]) sheet(o, (s, t) => { const i = t * (profile.length - 1), a = Math.floor(Math.min(i, profile.length - 2)), f = i - a, [r0, x0] = profile[a]!, [r1, x1] = profile[a + 1]!, r = r0 + (r1 - r0) * f, g = s * PI * 2; return { p: [at[0] + x0 + (x1 - x0) * f, at[1] + Math.cos(g) * r, at[2] + Math.sin(g) * r], n: [0, k * Math.cos(g), k * Math.sin(g)] }; }, segs, profile.length - 1, m);
}
function numberPlate(o: Out, x: number, y: number, way: Side) {
  const w = 0.26, h = 0.057, at = (a: number, b: number, c: number, d: number, off: number, m: Mat) => plate(o, [[x + way * off, y + c, a], [x + way * off, y + d, a], [x + way * off, y + d, b], [x + way * off, y + c, b]], [way, 0, 0], m);
  at(-w, w, -h, h, 0.004, M.white);
  for (const z of [-0.18, -0.12, -0.06, 0.04, 0.1, 0.16]) at(z - 0.016, z + 0.016, -0.034, 0.034, 0.007, M.black);
}

// ---------------------------------------------------------------- wheels

/** One wheel, or two side by side, its outer face towards +z. */
function wheel(twin: boolean, segs: number, fine: boolean): Out {
  const o = new Out(), W = 0.29, tyre = (z: number) => lathe(o, [[0.29, z], [0.44, z + 0.012], [0.485, z - 0.02], [WHEEL, z - 0.06], [WHEEL, z - W + 0.06], [0.485, z - W + 0.02], [0.44, z - W - 0.012], [0.29, z - W]], segs, M.tyre);
  tyre(0);
  if (twin) tyre(-0.33);
  // A twin has its rim set in deep, a steered wheel shows it bulging out.
  const rim: P2[] = twin ? [[0.29, -0.01], [0.275, -0.02], [0.262, -0.14], [0.2, -0.17], [0.135, -0.165], [0.13, -0.06], [0.1, -0.03], [0.0001, -0.028]] : [[0.29, -0.01], [0.275, -0.02], [0.265, -0.07], [0.215, -0.035], [0.16, -0.01], [0.13, -0.01], [0.115, 0.045], [0.0001, 0.05]];
  lathe(o, rim.reverse(), segs, M.rim);
  const z = twin ? -0.162 : -0.012, holes = twin ? 0.228 : 0.24, dir = twin ? -0.155 : -0.05;
  for (let i = 0; i < 10; i++) {
    const g = (i / 10) * PI * 2, c = Math.cos(g), s = Math.sin(g);
    if (fine) rod(o, [c * 0.168, s * 0.168, z], [c * 0.168, s * 0.168, z + 0.022], 0.015, M.nut, 6);
    const h = g + PI / 10; rod(o, [Math.cos(h) * holes, Math.sin(h) * holes, dir - 0.02], [Math.cos(h) * holes, Math.sin(h) * holes, dir + 0.012], 0.024, M.under, 7);
  }
  return o;
}
function axle(o: Out, x: number, twin: boolean, steered: boolean, fine: boolean) {
  const w = wheel(twin, fine ? 30 : 16, fine), z = 1.24;
  for (const s of [1, -1] as const) o.add(w, new THREE.Matrix4().makeTranslation(x, WHEEL, z), s < 0, [x, WHEEL, s * (steered ? 1.05 : z), steered ? STEERED : ROLLS]);
  rod(o, [x, WHEEL, -0.95], [x, WHEEL, 0.95], 0.07, M.frame, 8); rod(o, [x, WHEEL, -0.18], [x, WHEEL, 0.18], 0.19, M.frame, 10);
}
/** Black guards over a pair of axles, and the flaps behind them. */
function guards(o: Out, x: number, fine: boolean) {
  for (const s of [1, -1] as const) {
    for (const k of [1, -1]) sheet(o, (a, t) => {
      // Down behind, flat across both wheels, down in front.
      const g = a * 3, r = 0.57, p: P2 = g < 1 ? [x - PAIR - Math.sin(((1 - g) * PI) / 2.3) * r, WHEEL + Math.cos(((1 - g) * PI) / 2.3) * r] : g < 2 ? [x - PAIR + (g - 1) * 2 * PAIR, WHEEL + r] : [x + PAIR + Math.sin(((g - 2) * PI) / 2.3) * r, WHEEL + Math.cos(((g - 2) * PI) / 2.3) * r];
      return { p: [p[0], p[1] + (k < 0 ? -0.006 : 0), s * (0.62 + 0.64 * t)], n: [g < 1 ? -k * 0.5 : g > 2 ? k * 0.5 : 0, k * 0.85, 0] };
    }, fine ? 15 : 9, 1, k > 0 ? M.black : M.under);
    box(o, x - PAIR - 0.62, x - PAIR - 0.6, 0.24, 0.74, s * 0.64, s * 1.24, M.under);
  }
}

// ---------------------------------------------------------------- the wood

interface Log { y: number; z: number; r: number }
/** Logs thrown onto the bunks: each one comes to lie in the lowest place that is left between the others. */
export function heap(random: () => number, wide: number, high: number, thick: P2): Log[] {
  const out: Log[] = [], half = wide / 2;
  for (let k = 0; k < 160; k++) {
    const r = (thick[0] + (thick[1] - thick[0]) * random() ** 1.6) / 2, spots: P2[] = [];
    for (let i = 0; i < 9; i++) spots.push([r, -half + r + (i / 8) * (wide - 2 * r)]);
    out.forEach((a, i) => {
      // Between a log and a stake, or in the hollow between two logs.
      for (const s of [-1, 1]) { const z = s * (half - r), d = (a.r + r) ** 2 - (z - a.z) ** 2; if (d > 0) spots.push([a.y + Math.sqrt(d), z]); }
      for (let j = 0; j < i; j++) {
        const b = out[j]!, dz = b.z - a.z, dy = b.y - a.y, d = Math.hypot(dz, dy), ra = a.r + r, rb = b.r + r;
        if (d > ra + rb || d < 1e-6) continue;
        const u = (ra * ra - rb * rb + d * d) / (2 * d), v = Math.sqrt(Math.max(0, ra * ra - u * u));
        for (const s of [-1, 1]) spots.push([a.y + (dy * u + s * dz * v) / d, a.z + (dz * u - s * dy * v) / d]);
      }
    });
    const free = spots.filter(([y, z]) => y > r - 1e-6 && Math.abs(z) <= half - r + 1e-6 && out.every((o) => Math.hypot(y - o.y, z - o.z) > o.r + r - 1e-4)).sort((a, b) => a[0] - b[0])[0];
    if (!free) continue;
    // Higher in the middle than at the stakes.
    if (free[0] + r > high * (1 - 0.12 * (free[1] / half) ** 2)) { if (k > 60) break; continue; }
    out.push({ y: free[0], z: free[1], r });
  }
  return out;
}
/** Points around the heap, in order: where a strap over it lies. */
export function hull(logs: readonly Log[]): P2[] {
  const p = logs.flatMap((l) => Array.from({ length: 12 }, (_, i): P2 => [l.z + Math.cos((i / 12) * PI * 2) * l.r, l.y + Math.sin((i / 12) * PI * 2) * l.r])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = (list: P2[]) => { const c: P2[] = []; for (const q of list) { while (c.length > 1 && (c.at(-1)![0] - c.at(-2)![0]) * (q[1] - c.at(-2)![1]) - (c.at(-1)![1] - c.at(-2)![1]) * (q[0] - c.at(-2)![0]) >= 0) c.pop(); c.push(q); } return c; };
  return chain(p);
}
const FLOOR = 1.44;
function load(o: Out, random: () => number, x0: number, x1: number, wood: 'pine' | 'birch', straps: number[], fine: boolean) {
  const logs = heap(random, 2.26, 2.12, wood === 'pine' ? [0.17, 0.4] : [0.13, 0.3]), segs = fine ? 11 : 7, edge = hull(logs), kind = wood === 'pine' ? BARK : BIRCH;
  for (const l of logs) {
    const a = x0 + 0.1 * random(), b = x1 - 0.1 * random(), t = random(), seed = random(), tint = 0.8 + 0.35 * random(), turn = random() * 6, sag = (random() - 0.5) * 0.03;
    const cut: V3 = wood === 'pine' ? [0.62 * tint, 0.4 * tint, 0.2 * tint] : [0.66 * tint, 0.5 * tint, 0.33 * tint], bark: V3 = wood === 'pine' ? [0.125 * tint, 0.088 * tint, 0.066 * tint] : [0.5 * tint, 0.48 * tint, 0.44 * tint];
    const end: Mat = { ...mat(cut, 0.85), paint: seed }, side: Mat = { ...mat(bark, 0.95), paint: seed };
    // The thin end of a log is at the front or at the back, as it came.
    const ra = l.r * (t < 0.5 ? 1 : 0.86), rb = l.r * (t < 0.5 ? 0.86 : 1), y = FLOOR + l.y;
    for (const [x, r, way] of [[a, ra, -1], [b, rb, 1]] as const) {
      const base = o.count; o.vert([x, y, l.z], [way, 0, 0], end, 0, 0, CUT);
      for (let i = 0; i <= segs; i++) { const g = turn + (i / segs) * PI * 2; o.vert([x, y + Math.sin(g) * r, l.z + Math.cos(g) * r], [way, 0, 0], end, Math.cos(g), Math.sin(g), CUT); if (i) tri(o, base, base + i, base + i + 1); }
    }
    {
      const base = o.count, at = (x: number) => (x - a) / (b - a);
      for (const x of [a, b]) for (let i = 0; i <= segs; i++) { const g = turn + (i / segs) * PI * 2, r = ra + (rb - ra) * at(x); o.vert([x, y + sag * at(x) + Math.sin(g) * r, l.z + Math.cos(g) * r], [0, Math.sin(g), Math.cos(g)], side, (i / segs) * PI * 2 * l.r, x + seed * 40, kind); }
      for (let i = 0; i < segs; i++) { const u = base + i, v = u + segs + 1; tri(o, u, u + 1, v + 1); tri(o, u, v + 1, v); }
    }
  }
  for (const x of straps) {
    const line: P2[] = [[-1.19, -0.1], ...edge.filter(([, y]) => y > 0.9), [1.19, -0.1]];
    for (let i = 1; i < line.length; i++) { const [z0, y0] = line[i - 1]!, [z1, y1] = line[i]!, n = unit([0, z1 - z0, y0 - y1]), up = (z: number, y: number): V3 => [x, FLOOR + y + n[1] * 0.012, z + n[2] * 0.012]; plate(o, [up(z0, y0), up(z1, y1), [x + 0.05, up(z1, y1)[1], up(z1, y1)[2]], [x + 0.05, up(z0, y0)[1], up(z0, y0)[2]]], n, M.strap); }
  }
}
/** A cross beam with its two stakes, which hold the load. */
function bunk(o: Out, x: number) {
  box(o, x - 0.07, x + 0.07, 1.26, FLOOR - 0.01, -1.24, 1.24, M.steel);
  for (const s of [1, -1]) { beam(o, [x, 1.3, s * 1.195], [x, 3.62, s * 1.225], [0.075, 0.05], [0.11, 0.075], M.steel); box(o, x - 0.09, x + 0.09, 1.22, 1.62, s * 1.15, s * 1.265, M.frame); }
}

// ---------------------------------------------------------------- truck and trailer

function dice(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Lamps, plate and reflecting strips at the back. */
function tailEnd(o: Out, x: number) {
  box(o, x, x + 0.08, 0.72, 0.9, -1.22, 1.22, M.frame);
  for (const s of [1, -1] as const) {
    const lamp = (z0: number, z1: number, m: Mat) => box(o, x - 0.03, x, 0.75, 0.88, s * z0, s * z1, m);
    lamp(1.05, 1.18, s > 0 ? M.amberR : M.amberL); lamp(0.9, 1.04, M.stop); lamp(0.74, 0.89, M.tail);
    // The striped board of a long vehicle.
    box(o, x - 0.012, x, 0.94, 1.14, s * 0.62, s * 1.2, M.red); box(o, x - 0.016, x - 0.01, 0.97, 1.11, s * 0.65, s * 1.17, M.yellow);
  }
  numberPlate(o, x - 0.004, 0.81, -1);
}
export function buildTruck(fine: boolean): Out {
  const o = new Out(), { steer, bogie } = TRUCK, r = dice(5);
  cab(o, fine);
  for (const s of [1, -1] as const) box(o, 0.72, 8.9, 0.84, 1.12, s * 0.36, s * 0.44, M.frame);
  for (const x of [1.0, 2.0, 3.6, 5.0, 6.2]) box(o, x - 0.05, x + 0.05, 0.88, 1.08, -0.36, 0.36, M.frame);
  axle(o, steer, false, true, fine); axle(o, bogie + PAIR, true, false, fine); axle(o, bogie - PAIR, true, false, fine); guards(o, bogie, fine);
  // Tank on the right, boxes and air bottles on the left.
  rod(o, [4.7, 0.78, 0.9], [6.35, 0.78, 0.9], 0.3, M.rim, fine ? 20 : 12); for (const x of [4.95, 6.1]) rod(o, [x, 0.78, 0.9], [x + 0.05, 0.78, 0.9], 0.307, M.frame, fine ? 20 : 12);
  box(o, 5.6, 6.6, 0.5, 1.06, -1.2, -0.55, M.trim); for (const y of [0.64, 0.86]) rod(o, [4.5, y, -0.85], [5.45, y, -0.85], 0.1, M.steel, 10);
  // Steel guard against logs that slide forward.
  for (const z of [-1.18, -0.6, 0, 0.6, 1.18]) box(o, 6.56, 6.62, 1.2, 3.55, z - 0.03, z + 0.03, M.steel);
  for (let i = 0; i < 8; i++) box(o, 6.57, 6.61, 1.5 + i * 0.28, 1.54 + i * 0.28, -1.18, 1.18, M.steel);
  // The crane: its post behind the cab, the arm laid back over the wood, the grab at the end of it.
  box(o, 6.72, 7.3, 1.1, 1.42, -0.62, 0.62, M.craneDark); rod(o, [7.02, 1.4, 0], [7.02, 1.72, 0], 0.24, M.craneDark, 14); beam(o, [7.02, 1.7, 0], [7.02, 3.5, 0], [0.3, 0.24], [0.32, 0.26], M.crane);
  for (const s of [1, -1]) { beam(o, [7.02, 1.2, s * 0.6], [7.02, 1.2, s * 1.2], [0.16, 0.14], [0.16, 0.14], M.crane); rod(o, [7.02, 0.5, s * 1.14], [7.02, 1.25, s * 1.14], 0.05, M.rod, 8); rod(o, [7.02, 0.95, s * 1.14], [7.02, 1.5, s * 1.14], 0.075, M.craneDark, 8); box(o, 6.88, 7.16, 0.46, 0.5, s * 1.02, s * 1.24, M.craneDark); }
  beam(o, [7.14, 3.52, 0], [3.6, 3.82, 0.05], [0.22, 0.17], [0.28, 0.2], M.crane); beam(o, [3.55, 3.84, 0.25], [6.1, 3.78, 0.28], [0.14, 0.12], [0.18, 0.14], M.crane);
  box(o, 3.42, 3.74, 3.7, 3.96, -0.06, 0.36, M.craneDark); rod(o, [6.85, 3.0, 0], [5.6, 3.6, 0], 0.055, M.craneDark, 8); rod(o, [6.0, 3.42, 0], [5.3, 3.72, 0], 0.03, M.rod, 8);
  for (const z of [-0.1, 0.12]) { const pts: V3[] = [[7.0, 2.2, z * 1.6], [7.2, 3.3, z * 1.4], [6.6, 3.72, z], [4.4, 3.95, z]]; for (let i = 1; i < 4; i++) rod(o, pts[i - 1]!, pts[i]!, 0.016, M.hose, 5); }
  rod(o, [6.1, 3.78, 0.28], [6.36, 3.68, 0.28], 0.07, M.craneDark, 8);
  for (const s of [1, -1]) { const p: V3[] = [[6.3, 3.72, 0.28 + s * 0.1], [6.1, 3.74, 0.28 + s * 0.42], [5.7, 3.7, 0.28 + s * 0.52], [5.35, 3.64, 0.28 + s * 0.34]]; for (let i = 1; i < 4; i++) beam(o, p[i - 1]!, p[i]!, [0.05, 0.05], [0.16, 0.14], M.craneDark); }
  for (const x of [6.05, 4.4, 2.6, 1.15]) bunk(o, x);
  load(o, r, 0.72, 6.42, 'pine', [5.3, 3.4, 1.8], fine);
  tailEnd(o, 0.62);
  return o;
}
export function buildTrailer(fine: boolean): Out {
  const o = new Out(), { first, last } = TRUCK, r = dice(23), end = -TRUCK.length / 2 + 0.05;
  for (const s of [1, -1] as const) {
    box(o, end + 0.1, -1.35, 0.94, 1.2, s * 0.42, s * 0.5, M.frame);
    // The drawbar comes together at the coupling.
    beam(o, [-1.9, 0.8, s * 0.5], [0.15, 0.74, s * 0.05], [0.1, 0.08], [0.13, 0.11], M.frame);
    // Strips that shine back in a headlight.
    for (let x = -9.2; x < -1.6; x += 1.5) box(o, x, x + 0.9, 1.04, 1.09, s * 0.505, s * 0.5, M.yellow);
    box(o, last + 1.4, first - 1.4, 0.55, 0.62, s * 1.16, s * 1.2, M.steel); for (const x of [last + 1.6, first - 1.6]) box(o, x - 0.03, x + 0.03, 0.58, 1.0, s * 1.14, s * 1.19, M.frame);
  }
  rod(o, [0.05, 0.74, 0], [0.62, 0.74, 0], 0.045, M.steel, 8);
  for (const x of [-1.5, -3.6, -5.4, -7.2, -9.4]) box(o, x - 0.05, x + 0.05, 0.96, 1.18, -0.42, 0.42, M.frame);
  rod(o, [first, 0.8, 0], [first, 0.94, 0], 0.5, M.frame, 16);
  for (const c of [first, last]) { for (const k of [1, -1]) axle(o, c + k * PAIR, true, false, fine); guards(o, c, fine); }
  box(o, -5.7, -4.7, 0.62, 0.94, -0.42, 0.42, M.trim);
  for (const x of [-1.75, -4.6, -6.35, -9.2]) bunk(o, x);
  load(o, r, -5.32, -1.18, 'birch', [-2.5, -4.0], fine); load(o, r, -9.86, -5.7, 'pine', [-7.0, -8.6], fine);
  tailEnd(o, end);
  return o;
}
/** Plain solids of the same size: only the sun sees them. */
function shades(boxes: readonly (readonly [number, number, number, number, number])[], wheels: number[]): THREE.BufferGeometry {
  const o = new Out();
  for (const [a, b, c, d, w] of boxes) box(o, a, b, c, d, -w, w, M.under);
  for (const x of wheels) rod(o, [x, WHEEL, -1.2], [x, WHEEL, 1.2], WHEEL - 0.03, M.under, 14);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setIndex(o.idx);
  return g;
}

// ---------------------------------------------------------------- surface

const PARS_V = /* glsl */ `#include <common>
attribute vec4 aTint, aFin, aHub; attribute vec2 aInk; attribute vec4 iMove, iMore; attribute vec3 iPaint;
varying vec4 vTint, vFin; varying vec2 vInk, vDirt; varying vec3 vGlow;
/** iMove: how far the wheels have rolled, steering (+ = left), brake lamps. iMore: right and left indicator, and a number that is another one for every truck. */
vec3 rolled(vec3 p) {
  float c = cos(iMove.x), s = sin(iMove.x);
  p = vec3(c * p.x + s * p.y, c * p.y - s * p.x, p.z);
  if (aHub.w > 1.5) return p;
  c = cos(iMove.y); s = sin(iMove.y);
  return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}`;
const NORMAL_V = /* glsl */ `#include <beginnormal_vertex>
  bool turns = aHub.w > 0.5 && aHub.w < 2.5;
  if (turns) objectNormal = rolled(objectNormal);`;
const BODY_V = /* glsl */ `#include <begin_vertex>
  if (turns) transformed = rolled(transformed - aHub.xyz) + aHub.xyz;
  vGlow = aHub.w < 2.5 ? vec3(0.0) : aHub.w < 3.5 ? vec3(2.6, 2.5, 2.35) : aHub.w < 4.5 ? vec3(1.0, 0.010, 0.005) * (0.03 + 0.5 * iMove.z) : aHub.w < 5.5 ? vec3(0.12, 0.001, 0.0005) : vec3(2.6, 0.72, 0.02) * (aHub.w < 6.5 ? iMore.x : iMore.y);
  vFin = vec4(aFin.xyz, floor(aFin.w * 255.0 + 0.5));
  vTint = vec4(aTint.rgb * aTint.rgb, aTint.a);
  if (vFin.w < 0.5) vTint = vec4(mix(vTint.rgb, iPaint, aTint.a), 0.0);
  vInk = aInk;
  vDirt = vec2(position.y, position.x * 0.7 + iMore.z * 9.0);`;
const WOOD = /* glsl */ `
float dot2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dot2(i), dot2(i + vec2(1.0, 0.0)), f.x), mix(dot2(i + vec2(0.0, 1.0)), dot2(i + 1.0), f.x), f.y); }
/** Fine things melt together before they get smaller than a pixel. */
float fades(vec2 p) { vec2 w = fwidth(p); return 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y)); }`;

function surface(ctx: WorldContext): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.06 });
  return shade(m, ctx, 'prop-truck', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', PARS_V).replace('#include <beginnormal_vertex>', NORMAL_V).replace('#include <begin_vertex>', BODY_V);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vTint, vFin; varying vec2 vInk, vDirt; varying vec3 vGlow;\n${WOOD}`)
      .replace('#include <envmap_physical_pars_fragment>', iblWithTrees())
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 wood = vTint.rgb; float seed = vTint.a * 91.0;
        if (vFin.w > 2.5) {
          // Birch: white, with short dark lines across the trunk and black scars.
          vec2 p = vec2(vInk.y * 34.0, vInk.x * 7.0 + seed), q = vec2(vInk.y * 5.5, vInk.x * 9.0 + seed);
          wood *= 0.82 + 0.3 * soft(q * 1.7);
          wood = mix(wood, vec3(0.035, 0.03, 0.027), smoothstep(0.72, 0.8, soft(p)) * 0.75 * fades(p) + smoothstep(0.8, 0.88, soft(q)) * 0.8);
        } else if (vFin.w > 1.5) {
          // Pine: grey-brown plates low on the trunk, thin orange bark higher up.
          vec2 p = vec2(vInk.x * 26.0 + seed, vInk.y * 7.0), q = vec2(vInk.x * 5.0 + seed, vInk.y * 1.3);
          float high = smoothstep(0.55, 0.95, fract(seed * 0.37) + 0.3 * soft(q) - 0.15), crack = mix(0.5, soft(p) * 0.7 + soft(p * 2.3) * 0.3, fades(p));
          wood = mix(wood, vec3(0.26, 0.125, 0.06), high * 0.7) * (0.42 + 1.05 * crack);
        } else if (vFin.w > 0.5) {
          // A fresh cut: rings, a darker heart, a few cracks from the middle, bark around it.
          float r = length(vInk) / 1.0, a = atan(vInk.y, vInk.x), wave = 0.05 * sin(a * 3.0 + seed) + 0.03 * sin(a * 5.0 - seed * 2.0), k = (r + wave * r) * 15.0;
          float ring = mix(0.5, 0.5 + 0.5 * sin(k * 6.2832), 1.0 - smoothstep(0.2, 0.6, fwidth(k)));
          float heart = smoothstep(0.66, 0.5, r + wave * 2.0) * step(0.35, fract(seed * 0.71));
          wood *= mix(vec3(1.0), vec3(0.8, 0.62, 0.47), heart) * (0.84 + 0.22 * ring) * (0.86 + 0.28 * soft(vInk * 3.0 + seed));
          float split = abs(sin(a * 2.5 + seed)); wood *= 1.0 - 0.55 * smoothstep(0.05, 0.01, split * r) * step(0.12, r) * smoothstep(0.75, 0.3, r) * step(0.5, fract(seed * 0.23));
          wood = mix(wood, vec3(0.05, 0.034, 0.022), smoothstep(0.9, 0.95, r));
        }
        diffuseColor.rgb = wood;
        // Dust and mud from the forest tracks.
        float dust = vFin.w > 0.5 ? 0.0 : (smoothstep(1.7, 0.35, vDirt.x) * (0.45 + 0.55 * soft(vec2(vDirt.y * 2.0, vDirt.x * 3.0)))) * step(vGlow.x, 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.11, 0.086), dust * 0.2);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vFin.x + dust * 0.45, 0.0, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.y * (1.0 - dust * 0.6);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= mix(1.0, 0.3, smoothstep(0.45, 0.85, vFin.x) * (1.0 - vFin.y));
        material.clearcoat = vFin.z * (1.0 - 0.75 * dust);
        material.clearcoatRoughness = min(1.0, material.clearcoatRoughness + dust * 0.3);`)
      .replace('#include <lights_fragment_maps>', leanMaps())
      .replace('#include <aomap_fragment>', /* glsl */ `
        // Little light gets under it.
        { float deep = smoothstep(0.25, 1.15, vDirt.x); reflectedLight.indirectDiffuse *= mix(0.55, 1.0, deep); }
        ${'uSunMap' in s.uniforms ? /* glsl */ `{
          vec2 baked = bakedLight(vWorld.xz);
          clearcoatSpecularIndirect *= mix(baked.g, 1.0, 0.35);
          clearcoatSpecularDirect *= mix(1.0, baked.r, smoothstep(36.0, 47.5, distance(vWorld.xz, uFocus.xz)));
        }` : ''}`);
  });
}
/** The dimness on the road under one piece, `long` metres of it. */
function dim(long: number): THREE.DataTexture {
  const W = 32, H = 128, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.abs((x + 0.5) / W - 0.5) * 3.7, b = Math.abs((y + 0.5) / H - 0.5) * (long + 1.4), t = clamp(1 - Math.hypot(Math.max(0, a - 1.02), Math.max(0, b - long / 2 + 0.2)) / 0.65, 0, 1), k = t * t * (3 - 2 * t); d[(y * W + x) * 4 + 3] = 205 * k * k; }
  const t = new THREE.DataTexture(d, W, H);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- driving them

export interface TrucksPart extends WorldPart {
  /** Puts the trucks where they are now; those not in the list are hidden. Others in the list are left alone. */
  drive(list: readonly Vehicle[], dt: number): void;
}

export async function buildTrucks(ctx: WorldContext, count: number): Promise<TrucksPart> {
  const group = new THREE.Group();
  group.name = 'trucks';
  if (!count) return { object: group, drive() {} };
  const pause = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  const fine = !small(), material = surface(ctx), still = new THREE.MeshBasicMaterial({ name: 'prop-truck-shadow', colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), stats: number[] = [], { steer, bogie, first, last } = TRUCK;
  const pieces: { front: number; rear: number; mid: number; long: number; body: THREE.InstancedMesh; cast: THREE.InstancedMesh; dim: THREE.InstancedMesh; move: THREE.InstancedBufferAttribute; more: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute; m: THREE.Matrix4[] }[] = [];
  for (const [build, front_, rear, x0, x1, boxes, wheels] of [
    [buildTruck, steer, bogie, 0.6, 9.8, [[7.5, 9.6, 1.1, 3.55, 1.2], [7.6, 9.75, 0.4, 1.2, 0.95], [0.7, 6.6, 1.2, 3.45, 1.12], [0.7, 8, 0.85, 1.2, 0.5], [6.85, 7.2, 1.1, 3.6, 0.2]], [steer, bogie - PAIR, bogie + PAIR]],
    [buildTrailer, first, last, -9.8, -1.2, [[-9.85, -5.7, 1.2, 3.45, 1.12], [-5.3, -1.2, 1.2, 3.45, 1.12], [-9.7, -1.3, 0.94, 1.2, 0.5]], [first - PAIR, first + PAIR, last - PAIR, last + PAIR]],
  ] as const) {
    const o = build(fine), g = o.geometry(), attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage), move = attr(4), more = attr(4), paint = attr(3), mid = (x0 + x1) / 2, long = x1 - x0;
    stats.push(o.triangles);
    g.setAttribute('iMove', move); g.setAttribute('iMore', more); g.setAttribute('iPaint', paint);
    const body = new THREE.InstancedMesh(g, material, count), cast = new THREE.InstancedMesh(shades(boxes, [...wheels]), still, count);
    const patch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).rotateY(PI / 2), new THREE.MeshBasicMaterial({ name: 'prop-truck-contact', map: dim(long), color: 0x000000, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), count);
    Object.assign(body, { name: 'trucks-body', frustumCulled: false, receiveShadow: true, renderOrder: -2 }); Object.assign(cast, { name: 'trucks-shadow', castShadow: true, frustumCulled: false }); Object.assign(patch, { name: 'trucks-contact', frustumCulled: false, renderOrder: -1 });
    for (const q of [body, cast, patch]) { q.count = 0; q.visible = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    group.add(body, cast, patch);
    pieces.push({ front: front_, rear, mid, long, body, cast, dim: patch, move, more, paint, m: Array.from({ length: count }, () => new THREE.Matrix4()) });
    await pause();
  }
  group.userData.stats = { triangles: stats };

  const fleet = Array.from({ length: count }, () => ({ on: false, look: 0, slip: 0, roll: 0, steer: 0, brake: 0, signal: 0 as number, blink: 0, p: new THREE.Vector3() }));
  const F = new THREE.Vector3(), R = new THREE.Vector3(), S = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), flat = new THREE.Matrix4();
  const road = (out: THREE.Vector3, s: number, x: number) => { const p = ctx.drive.at(s); return out.set(p.x + p.dn * x, p.z - Math.abs(x) * 0.018, -(p.n - p.dx * x)); };
  const drive = (list: readonly Vehicle[], dt: number) => fleet.forEach((f, k) => {
    const c = list.find((o) => o.kind === 'truck' && o.slot === k), slip = c ? clamp(c.drift / Math.max(c.v, 4), -0.09, 0.09) : 0;
    if (!c) { f.on = false; return; }
    // It is so long that its ends would jump if it began to move over all at once.
    f.slip = f.on ? f.slip + (slip - f.slip) * (1 - Math.exp(-dt * 2.2)) : slip;
    f.on = true; f.look = c.look;
    for (const q of pieces) {
      road(F, c.s + c.dir * q.front, c.x + f.slip * q.front); road(R, c.s + c.dir * q.rear, c.x + f.slip * q.rear);
      X.subVectors(F, R).normalize();
      road(S, c.s + c.dir * q.mid, c.x + 1).sub(road(P, c.s + c.dir * q.mid, c.x - 1)).normalize();
      if (c.dir < 0) S.negate();
      Y.crossVectors(S, X).normalize(); Z.crossVectors(X, Y);
      P.copy(R).lerp(F, -q.rear / (q.front - q.rear));
      q.m[k]!.makeBasis(X, Y, Z).setPosition(P);
      if (q === pieces[0]) { const t = ctx.drive.at(c.s + c.dir * (steer + 2)); f.steer = clamp(Math.asin(clamp(t.dx * c.dir * X.z + t.dn * c.dir * X.x - c.dir * f.slip * 0.8, -1, 1)) * 1.6, -0.6, 0.6); }
    }
    road(f.p, c.s, c.x);
    f.roll = (f.roll + Math.min(c.v / WHEEL, 15) * dt) % (PI * 2);
    f.brake += ((c.braking ? 1 : 0) - f.brake) * (1 - Math.exp(-dt * 22));
    if (c.signal !== f.signal) { f.signal = c.signal; f.blink = 0; } else f.blink += dt;
  });
  const update = (camera: THREE.PerspectiveCamera) => {
    for (const q of pieces) {
      let n = 0, near = 0;
      fleet.forEach((f, k) => {
        if (!f.on) return;
        const lit = f.signal && (f.blink * 1.45) % 1 < 0.52 ? 1 : 0, c = CABS[Math.floor(f.look * CABS.length) % CABS.length]!;
        q.body.setMatrixAt(n, q.m[k]!); q.dim.setMatrixAt(n, flat.makeScale(q.long + 1.4, 1, 3.7).setPosition(q.mid, 0.014, 0).premultiply(q.m[k]!));
        q.move.setXYZW(n, f.roll, f.steer, f.brake, 0); q.more.setXYZW(n, f.signal > 0 ? lit : 0, f.signal < 0 ? lit : 0, f.look, 0); q.paint.setXYZ(n, c.r, c.g, c.b);
        n++;
        if (camera.position.distanceTo(f.p) < 85) q.cast.setMatrixAt(near++, q.m[k]!);
      });
      q.body.count = q.dim.count = n; q.cast.count = near;
      q.body.visible = q.dim.visible = n > 0; q.cast.visible = near > 0;
      if (n) q.body.instanceMatrix.needsUpdate = q.dim.instanceMatrix.needsUpdate = q.cast.instanceMatrix.needsUpdate = q.move.needsUpdate = q.more.needsUpdate = q.paint.needsUpdate = true;
    }
  };
  return { object: group, drive, update };
}
