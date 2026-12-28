/** The large steel things of the furniture works outside Kazlų Rūda and of the substation across the road: silos, dust towers with bent pipes, a conveyor bridge, chimneys, portals. */
import { Frame, box, hex, seeded, tube, type Buf, type RGB } from './buildings';
import { mul, type V3 } from './fences';

const GALV = hex('#a3a9ab'), PALE = hex('#c3c8c9'), GREY = hex('#7d8386'), DARK = hex('#4b5053'), CONCRETE = hex('#a29d92'), CLAY = hex('#6a3d2c'), WHITE = hex('#e3e2dc'), WIRE = hex('#3a3d3f');

/** The way through these points with its corners bent, not broken. */
export function bent(pts: V3[], r: number, steps = 4): V3[] {
  const out: V3[] = [pts[0]!], to = (a: V3, b: V3, m: number): V3 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, k = Math.min(0.5, m / l); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  for (let i = 1; i + 1 < pts.length; i++) { const p = pts[i]!, a = to(p, pts[i - 1]!, r), b = to(p, pts[i + 1]!, r); for (let k = 0; k <= steps; k++) { const t = k / steps, x = (1 - t) * (1 - t), y = 2 * t * (1 - t), z = t * t; out.push([a[0] * x + p[0] * y + b[0] * z, a[1] * x + p[1] * y + b[1] * z, a[2] * x + p[2] * y + b[2] * z]); } }
  out.push(pts.at(-1)!); return out;
}
/** A steel bar between two points of a frame. */
const bar = (b: Buf, f: Frame, p: V3, q: V3, t: number, c: RGB, sides = 4) => tube(b, [f.p(...p), f.p(...q)], t, sides, c);
/** Four legs with crossed struts, `half` wide at the foot and `upper` at the top. */
function lattice(b: Buf, f: Frame, y0: number, y1: number, half: number, upper: number, bays: number, t: number, c: RGB): void {
  const at = (y: number) => half + (upper - half) * ((y - y0) / (y1 - y0)), foot: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [x, z] of foot) bar(b, f, [x * half, y0 - 0.3, z * half], [x * upper, y1, z * upper], t, c);
  for (let k = 0; k < bays; k++) { const a = y0 + ((y1 - y0) * k) / bays, e = y0 + ((y1 - y0) * (k + 1)) / bays, r = at(a), s = at(e); foot.forEach(([x, z], i) => { const [x2, z2] = foot[(i + 1) % 4]!; bar(b, f, [x * r, a, z * r], [x2 * s, e, z2 * s], t * 0.55, c, 3); bar(b, f, [x2 * r, a, z2 * r], [x * s, e, z * s], t * 0.55, c, 3); bar(b, f, [x * s, e, z * s], [x2 * s, e, z2 * s], t * 0.6, c, 3); }); }
}
/** A beam of thin bars, square in section, along u. */
function girder(b: Buf, f: Frame, u0: number, u1: number, v: number, w: number, half: number, t: number, c: RGB): void {
  for (const y of [-half, half]) for (const z of [-half, half]) bar(b, f, [u0, v + y, w + z], [u1, v + y, w + z], t, c);
  const n = Math.max(2, Math.round((u1 - u0) / (half * 2.6))); for (let k = 0; k < n; k++) { const a = u0 + ((u1 - u0) * k) / n, e = u0 + ((u1 - u0) * (k + 1)) / n, s = k % 2 ? 1 : -1; for (const z of [-half, half]) bar(b, f, [a, v - half * s, w + z], [e, v + half * s, w + z], t * 0.6, c, 3); for (const y of [-half, half]) bar(b, f, [a, v + y, w - half * s], [e, v + y, w + half * s], t * 0.6, c, 3); }
}
/** A steel drum of rings, one a little darker than the next, seams between them. */
function drum(b: Buf, f: Frame, u: number, w: number, y0: number, y1: number, r: number, sides: number, c: RGB, ring = 1.25): void {
  const n = Math.max(1, Math.round((y1 - y0) / ring)), h = (y1 - y0) / n; for (let k = 0; k < n; k++) { const a = y0 + k * h, t = mul(c, 0.94 + ((k * 7) % 4) * 0.035); tube(b, [f.p(u, a, w), f.p(u, a + h - 0.05, w)], r, sides, t); tube(b, [f.p(u, a + h - 0.05, w), f.p(u, a + h - 0.025, w), f.p(u, a + h, w)], [r, r + 0.04, r], sides, mul(t, 0.72)); }
}
/** A round platform with a railing. */
function gangway(b: Buf, f: Frame, u: number, w: number, v: number, r: number, sides: number): void {
  tube(b, [f.p(u, v - 0.08, w), f.p(u, v, w)], r, sides, DARK, true); for (const h of [0.55, 1.05]) for (let k = 0; k < sides; k++) { const p = (q: number): V3 => f.p(u + Math.cos((q / sides) * 6.2832) * r, v + h, w + Math.sin((q / sides) * 6.2832) * r); tube(b, [p(k), p(k + 1)], 0.025, 3, GALV); if (h > 1) tube(b, [f.p(u + Math.cos((k / sides) * 6.2832) * r, v, w + Math.sin((k / sides) * 6.2832) * r), p(k)], 0.025, 3, GALV); }
}
/** A ladder up the side that looks at the road, in its cage. */
function ladder(b: Buf, f: Frame, u: number, w: number, y0: number, y1: number): void {
  for (const x of [-0.22, 0.22]) box(b, f, u + x - 0.025, u + x + 0.025, y0, y1, w, w + 0.05, GALV, 'bd'); for (let y = y0 + 0.4; y < y1; y += 0.6) box(b, f, u - 0.22, u + 0.22, y, y + 0.03, w + 0.01, w + 0.04, GALV, 'bdlr');
  for (let y = y0 + 2.6; y < y1; y += 1.2) { const p = (k: number): V3 => f.p(u + Math.cos((k / 6) * Math.PI) * 0.36, y, w + 0.04 + Math.sin((k / 6) * Math.PI) * 0.7); for (let k = 0; k < 6; k++) tube(b, [p(k), p(k + 1)], 0.02, 3, GALV); } for (const k of [1.5, 3, 4.5]) tube(b, [f.p(u + Math.cos((k / 6) * Math.PI) * 0.36, y0 + 2.6, w + 0.04 + Math.sin((k / 6) * Math.PI) * 0.7), f.p(u + Math.cos((k / 6) * Math.PI) * 0.36, y1, w + 0.04 + Math.sin((k / 6) * Math.PI) * 0.7)], 0.018, 3, GALV);
}
/** Ribbed sheet round a box, for walls of steel. */
function ribbed(b: Buf, f: Frame, u0: number, u1: number, v0: number, v1: number, w0: number, w1: number, c: RGB, step = 0.45): void {
  box(b, f, u0, u1, v0, v1, w0, w1, c); const t = mul(c, 1.12);
  for (let u = u0 + step / 2; u < u1; u += step) for (const [z, skip] of [[w1, 'btd'], [w0 - 0.04, 'ftd']] as const) box(b, f, u, u + step * 0.35, v0, v1, z, z + 0.04, t, skip); for (let w = w0 + step / 2; w < w1; w += step) for (const [x, skip] of [[u1, 'ltd'], [u0 - 0.04, 'rtd']] as const) box(b, f, x, x + 0.04, v0, v1, w, w + step * 0.35, t, skip);
}
/** Brown or grey china: discs on a stem. */
function insulator(b: Buf, f: Frame, p: V3, long: number, r: number, c: RGB = CLAY): void { const n = Math.max(3, Math.round(long / 0.16)), at: V3[] = [], rad: number[] = []; for (let k = 0; k <= n * 2; k++) { at.push(f.p(p[0], p[1] + (long * k) / (n * 2), p[2])); rad.push(k % 2 ? r : r * 0.45); } tube(b, at, rad, 6, c, true); }
/** A wire that hangs through a little. */
const slack = (b: Buf, f: Frame, p: V3, q: V3, sag: number, t = 0.018) => { const at: V3[] = []; for (let k = 0; k <= 6; k++) { const s = k / 6; at.push(f.p(p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s - 4 * sag * s * (1 - s), p[2] + (q[2] - p[2]) * s)); } tube(b, at, t, 3, WIRE); };

function silos(b: Buf, f: Frame, c: RGB, N: number, r: () => number): void {
  const all = [[-9.4, 0, 17, 2.7], [-3.2, -1.5, 21, 2.9], [3.4, 0.4, 17, 2.7], [9.2, -1, 21, 2.9]] as const;
  for (const [u, w, high, R] of all) {
    const t = mul(c, 0.92 + r() * 0.14); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832 + 0.39; box(b, f.at(u + Math.cos(a) * R * 0.94, 0, w + Math.sin(a) * R * 0.94), -0.14, 0.14, -0.3, 3.9, -0.14, 0.14, DARK, 'td'); }
    tube(b, [f.p(u, 1.4, w), f.p(u, 3.8, w)], [0.35, R], N, mul(t, 0.8)); drum(b, f, u, w, 3.8, high, R, N, t); tube(b, [f.p(u, high, w), f.p(u, high + R * 0.42, w), f.p(u, high + R * 0.5, w)], [R + 0.08, 0.6, 0.5], N, mul(t, 1.05), true); tube(b, [f.p(u, high + 0.9, w), f.p(u, high + 2.2, w)], 0.28, 8, GALV, true);
    for (let k = 0; k < N; k += 2) { const p = (q: number, y: number): V3 => f.p(u + Math.cos((q / N) * 6.2832) * R, y, w + Math.sin((q / N) * 6.2832) * R); tube(b, [p(k, high + 1), p(k + 2, high + 1)], 0.03, 3, GALV); tube(b, [p(k, high), p(k, high + 1)], 0.03, 3, GALV); }
  }
  // The bridge over their tops, the elevator that feeds them.
  for (const w of [-1.4, 0.2]) { box(b, f, -10, 10.4, 22.9, 23.2, w - 0.08, w + 0.08, GREY); for (const v of [23.8, 24.3]) bar(b, f, [-10, v, w], [10.4, v, w], 0.03, GALV); for (let u = -10; u <= 10.4; u += 1.7) bar(b, f, [u, 23.2, w], [u, 24.3, w], 0.03, GALV); } ribbed(b, f, -9.8, 10.2, 23.25, 24.4, -1.05, -0.15, PALE, 0.8); for (const u of [-9.4, 3.4]) bar(b, f, [u, 18, -0.6], [u, 23, -0.6], 0.16, GREY, 6);
  lattice(b, f.at(13.6, 0, -0.6), 0, 26.5, 1.1, 1.1, 9, 0.08, GREY); ribbed(b, f, 13.1, 14.1, 0, 27, -1.1, -0.1, PALE, 0.5); ribbed(b, f, 12.5, 14.7, 26.2, 28.4, -1.7, 0.5, PALE); tube(b, bent([f.p(12.7, 26.6, -0.6), f.p(11.4, 25.4, -0.6), f.p(10.2, 24.4, -0.6)], 0.8), 0.26, 8, GALV); ladder(b, f, -3.2, 1.42, 3, 21);
}

/** Dust and shavings are blown up here and fall out of the air: four steel funnels in a frame, with thick bent pipes. */
function cyclones(b: Buf, f: Frame, c: RGB, N: number): void {
  lattice(b, f, 0, 12.4, 2.6, 2.6, 4, 0.13, GREY); for (const v of [6.2, 12.4]) { box(b, f, -3.1, 3.1, v - 0.12, v, -3.1, 3.1, DARK); for (const h of [0.55, 1.1]) for (const s of [-3.1, 3.1]) { bar(b, f, [-3.1, v + h, s], [3.1, v + h, s], 0.03, GALV); bar(b, f, [s, v + h, -3.1], [s, v + h, 3.1], 0.03, GALV); } for (let k = -2; k <= 2; k++) for (const s of [-3.1, 3.1]) { bar(b, f, [k * 1.5, v, s], [k * 1.5, v + 1.1, s], 0.03, GALV); bar(b, f, [s, v, k * 1.5], [s, v + 1.1, k * 1.5], 0.03, GALV); } }
  for (const u of [-1.35, 1.35]) for (const w of [-1.35, 1.35]) { tube(b, [f.p(u, 7.4, w), f.p(u, 11.6, w)], [0.24, 1.18], N, mul(c, 0.86)); drum(b, f, u, w, 11.6, 15.2, 1.18, N, c, 1.2); tube(b, [f.p(u, 15.2, w), f.p(u, 15.7, w)], [1.2, 0.62], N, mul(c, 1.06)); tube(b, bent([f.p(u, 15.6, w), f.p(u, 17.4, w), f.p(0, 18, 0)], 0.9), 0.55, N, c); tube(b, [f.p(u, 6.2, w), f.p(u, 7.5, w)], 0.24, 8, GREY); }
  drum(b, f, 0, 0, 17.4, 23, 0.85, N, c, 1.4); tube(b, [f.p(0, 23, 0), f.p(0, 23.5, 0), f.p(0, 23.5, 0), f.p(0, 24.1, 0)], [0.85, 0.85, 1.3, 0.1], N, mul(c, 0.85), true);
  for (const [w, r] of [[-1.5, 0.52], [0, 0.44], [1.5, 0.36]] as const) tube(b, bent([f.p(-1.5, 14.4, w), f.p(-4.6, 14.4, w), f.p(-4.6 - Math.abs(w) * 0.3, 4.6, w), f.p(-13, 4.6, w - 1.5)], 1.7), r, N, mul(c, 0.96 + w * 0.03));
  for (const u of [-7, -10.5]) { bar(b, f, [u, -0.3, -3], [u, 4.1, -3], 0.09, GREY); bar(b, f, [u, -0.3, 1], [u, 4.1, 1], 0.09, GREY); box(b, f, u - 0.09, u + 0.09, 3.95, 4.12, -3.2, 1.2, GREY); }
  // The filter beside it, a tall box on funnels, and the box of the fan.
  ribbed(b, f, 4.4, 10.4, 4.8, 11.4, -2.2, 1.6, mul(c, 1.04)); for (const u of [5.9, 8.9]) { const g = f.at(u, 0, -0.3); tube(b, [g.p(0, 2.3, 0), g.p(0, 4.8, 0)], [0.3, 1.9], 4, mul(c, 0.74)); } for (const u of [4.6, 7.4, 10.2]) for (const w of [-2, 1.4]) box(b, f, u - 0.11, u + 0.11, -0.3, 4.8, w - 0.11, w + 0.11, GREY, 'td');
  tube(b, bent([f.p(1.6, 14.2, 0), f.p(7.4, 14.2, 0), f.p(7.4, 11.4, 0)], 1.4), 0.6, N, c); box(b, f, 5, 8.4, 0, 1.9, 2.4, 4.4, GREY); tube(b, bent([f.p(6.7, 1.9, 3.4), f.p(6.7, 6.8, 3.4), f.p(6.7, 7.6, 1.5)], 0.9), 0.42, N, c); ladder(b, f, 2.1, 3.12, 0, 13.4);
}

/** A closed bridge that carries chips up from the yard to the silos: 44 m long, on lattice legs. */
function conveyor(b: Buf, f: Frame, c: RGB): void {
  const a = 0.235, g = new Frame(f.p(-22, 3.6, 0), [f.u[0] * Math.cos(a), Math.sin(a), f.u[2] * Math.cos(a)], [-f.u[0] * Math.sin(a), Math.cos(a), -f.u[2] * Math.sin(a)]); ribbed(b, g, 0, 45, 0.25, 2.55, -1.15, 1.15, c, 0.9); box(b, g, -0.1, 45.1, 2.55, 2.68, -1.3, 1.3, mul(c, 0.7));
  for (let k = 0; k < 9; k++) box(b, g, 2.6 + k * 4.7, 3.7 + k * 4.7, 1.35, 1.95, 1.16, 1.2, hex('#33434c'), 'b'); for (const w of [-1.1, 1.1]) { bar(b, g, [0, -0.75, w], [45, -0.75, w], 0.09, GREY); for (let k = 0; k < 22; k++) bar(b, g, [k * 2.045, k % 2 ? -0.75 : 0.2, w], [(k + 1) * 2.045, k % 2 ? 0.2 : -0.75, w], 0.055, GREY, 3); }
  for (const u of [-12, 0.5, 13]) lattice(b, f.at(u, 0, 0), 0, 3.6 + (u + 22) * Math.tan(a) - 0.9, 1.5, 1.05, u < -5 ? 2 : u < 5 ? 3 : 5, 0.1, GREY); ribbed(b, f, -25.5, -20.5, -0.2, 6.4, -2.6, 2.6, mul(c, 0.94)); ribbed(b, f, 20.6, 25, 10.5, 18.2, -2.4, 2.4, mul(c, 0.96)); lattice(b, f.at(22.8, 0, 0), 0, 10.5, 2, 2, 4, 0.13, GREY);
}

function steelChimney(b: Buf, f: Frame, c: RGB, N: number, high = 27): void {
  drum(b, f, 0, 0, -0.3, high, 0.88, N, c, 3); tube(b, [f.p(0, high, 0), f.p(0, high + 0.25, 0)], [0.96, 0.96], N, DARK, true); tube(b, [f.p(0, -0.3, 0), f.p(0, 0.35, 0)], 1.5, N, CONCRETE, true); tube(b, [f.p(0, 0.35, 0), f.p(0, 2.2, 0)], [1.3, 0.88], N, mul(c, 0.85));
  for (const v of [high * 0.42, high * 0.72, high - 1.6]) gangway(b, f, 0, 0, v, 1.75, 12); ladder(b, f, 0, 0.9, 0.4, high - 1.6); for (const k of [0.6, 2.7, 4.8]) tube(b, [f.p(0, high * 0.7, 0), f.p(Math.cos(k) * 13, 0, Math.sin(k) * 13)], 0.025, 3, WIRE); tube(b, bent([f.p(-0.6, 5, -0.2), f.p(-4.5, 5, -0.2), f.p(-7.5, 3.4, -1.5)], 1.2), 0.55, N, mul(c, 0.9));
}

function transformer(b: Buf, f: Frame): void {
  box(b, f, -2.6, 2.6, -0.3, 0.35, -1.9, 1.9, CONCRETE); box(b, f, -1.7, 1.7, 0.55, 3.1, -0.85, 0.85, GREY); box(b, f, -1.85, 1.85, 3.1, 3.22, -1, 1, mul(GREY, 0.85));
  for (const s of [-1, 1]) for (let k = 0; k < 14; k++) box(b, f, -1.6 + k * 0.235, -1.5 + k * 0.235, 0.8, 2.85, s > 0 ? 0.95 : -1.55, s > 0 ? 1.55 : -0.95, mul(GREY, 1.12)); tube(b, [f.p(-2.3, 4.15, -0.3), f.p(1, 4.15, -0.3)], 0.42, 12, mul(GREY, 1.08), true); for (const u of [-1.9, 0.6]) box(b, f, u - 0.05, u + 0.05, 3.2, 3.8, -0.4, -0.2, GREY); tube(b, bent([f.p(0.8, 3.9, -0.3), f.p(1.4, 3.9, -0.3), f.p(1.4, 3.2, -0.3)], 0.3), 0.06, 6, GREY);
  for (const u of [-1.15, 0, 1.15]) insulator(b, f, [u, 3.2, 0.35], 1.5, 0.17); for (const u of [-0.9, -0.3, 0.3, 0.9]) insulator(b, f, [u, 3.2, -0.65], 0.5, 0.1);
}
function substation(tall: Buf, b: Buf, walls: Buf, f: Frame, rough: number): void {
  const U = [-18, -9, 0, 9, 18], rows = [[-14, 11], [1, 11]] as const;
  for (const [w, h] of rows) {
    // Portals: lattice masts with a lattice beam on top, three strings of insulators in each bay.
    for (const u of U) { lattice(b, f.at(u, 0, w), 0, h, 0.5, 0.24, rough > 1 ? 5 : 8, 0.045, GALV); tube(b, [f.p(u, h, w), f.p(u, h + 3.4, w)], [0.05, 0.015], 4, GALV); } girder(b, f, U[0]!, U.at(-1)!, h - 0.25, w, 0.26, 0.04, GALV);
    for (let k = 0; k + 1 < U.length; k++) for (const q of [-2.6, 0, 2.6]) { const u = (U[k]! + U[k + 1]!) / 2 + q; insulator(b, f, [u, h - 1.8, w], 1.3, 0.12); if (w < 0) { slack(b, f, [u, h - 1.8, w], [u, 11 - 1.8, 1], 0.7); slack(b, f, [u, h - 1.8, w], [u, 5.4, w + 5], 0.2); } else slack(b, f, [u, h - 1.8, w], [u, 4.6, w - 4], 0.2); }
  }
  // Busbars on posts, switches, and the transformers between them.
  for (const [w, h] of [[-9, 5.4], [-3, 4.6]] as const) { for (let k = 0; k + 1 < U.length; k++) for (const q of [-2.6, 0, 2.6]) { const u = (U[k]! + U[k + 1]!) / 2 + q; box(walls, f, u - 0.14, u + 0.14, -0.3, h - 1.5, w - 0.14, w + 0.14, CONCRETE, 'd'); box(b, f, u - 0.3, u + 0.3, h - 1.5, h - 1.38, w - 0.3, w + 0.3, GALV); for (const z of w < -5 ? [-0.2, 0.2] : [0]) insulator(b, f, [u, h - 1.38, w + z], 1.3, 0.12); } for (const z of [-0.2, 0.2]) bar(b, f, [U[0]! + 1, h + z * 0.4, w + z], [U.at(-1)! - 1, h + z * 0.4, w + z], 0.035, PALE); }
  for (const u of [-4.5, 13.5]) { transformer(b, f.at(u, 0, 7.5)); for (const q of [-1.15, 0, 1.15]) slack(b, f, [u + q, 4.7, 7.85], [u + q * 2.26, 9.2, 1], -0.2); }
  for (const u of [-16.5, -13.5, -10.5]) { box(b, f, u - 0.55, u + 0.55, 0.2, 2.1, 6.6, 7.8, PALE); box(b, f, u - 0.62, u + 0.62, 2.1, 2.2, 6.5, 7.9, GREY); insulator(b, f, [u, 2.2, 7.2], 0.7, 0.1); }
  box(walls, f, 21.5, 31, -0.3, 3.6, -8, -1, hex('#c4beb0')); box(walls, f, 21.2, 31.3, 3.6, 3.85, -8.3, -0.7, GREY); for (const u of [23, 25.6, 28.2]) { box(b, f, u, u + 1.4, 1.2, 2.5, -1, -0.97, hex('#39464d'), 'b'); box(b, f, u - 0.06, u + 1.46, 1.12, 1.2, -1, -0.93, WHITE); } box(b, f, 30, 30.9, 0, 2.2, -1, -0.96, DARK, 'b');
  for (const u of [-21.5, 21.5]) { lattice(tall, f.at(u, 0, -5), 0, 17, 0.75, 0.2, rough > 1 ? 7 : 11, 0.05, GALV); tube(tall, [f.p(u, 17, -5), f.p(u, 21, -5)], [0.05, 0.015], 5, GALV); }
}

/** A tall mast where the high-voltage line turns: broad foot, three pairs of arms. */
function pylon(b: Buf, f: Frame): void {
  lattice(b, f, 0, 14, 2.4, 0.85, 5, 0.085, GALV); lattice(b, f, 14, 27, 0.85, 0.55, 8, 0.065, GALV); lattice(b, f, 27, 30.5, 0.55, 0.05, 2, 0.05, GALV);
  for (const [v, l] of [[15.5, 3.6], [19.6, 4.8], [23.7, 3.4]] as const) for (const s of [-1, 1]) { for (const z of [-0.6, 0.6]) { bar(b, f, [s * 0.7, v, z], [s * l, v + 0.1, 0], 0.045, GALV); bar(b, f, [s * 0.65, v + 1.4, z], [s * l, v + 0.1, 0], 0.04, GALV); } for (const k of [0.35, 0.68]) bar(b, f, [s * (0.7 + (l - 0.7) * k), v + 0.05, 0.6 * (1 - k)], [s * (0.7 + (l - 0.7) * k), v + 0.05, -0.6 * (1 - k)], 0.03, GALV, 3); insulator(b, f, [s * l, v - 1.35, 0], 1.35, 0.13, hex('#6f8a84')); }
}

/** The kinds this file can draw. `paint` takes what is low, `tall` what is seen from afar. */
export const WORKS = ['silos', 'cyclones', 'conveyor', 'steel chimney', 'substation', 'lattice pylon'] as const;
export function plant({ tall, walls, paint }: { tall: Buf; walls: Buf; paint: Buf }, f: Frame, what: string, colour?: string, rough = 1): boolean {
  const c = (d: string) => hex(colour ?? d), N = rough > 1 ? 10 : 18, r = seeded(Math.round(f.o[0] * 3 + f.o[2]));
  switch (what) {
    case 'silos': silos(tall, f, c('#b4babc'), N, r); return true;
    case 'cyclones': cyclones(tall, f, c('#b9bfc1'), N); return true;
    case 'conveyor': conveyor(tall, f, c('#aeb5b8')); return true;
    case 'steel chimney': steelChimney(tall, f, c('#8d9294'), N); return true;
    case 'substation': substation(tall, paint, walls, f, rough); return true;
    case 'lattice pylon': pylon(tall, f); return true;
    default: return false;
  }
}
