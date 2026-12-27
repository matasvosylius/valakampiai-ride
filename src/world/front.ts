/**
 * What stands along the front of the yards on the long loop, where it was noted by eye (tools/ruda/notes.json): fences with
 * their gates, hedges, paved drives, garden conifers and apple trees. yards.ts makes them square by square, with the gardens.
 */
import { Frame, box, hex, seeded, tube, type Buf, type P2, type RGB } from './buildings';
import { CONC, GRAPHITE, card, cone, fruitTree, hedge, lath, mul, panel, shrub, type Look, type Mat, type V3 } from './fences';

/** chain: soft netting on posts. mesh: stiff panels on a low base. sheet: ribbed steel. concrete: cast slabs between posts. rail: a pole or two. churchyard: pickets between white pillars. */
export type Kind = 'mesh' | 'chain' | 'pickets' | 'boards' | 'slats' | 'pillars' | 'iron' | 'sheet' | 'concrete' | 'wall' | 'rail' | 'churchyard';
/** Positions are [east, north]. Lines are cut into short pieces that follow the road; `ends` tells which of theirs are open: 1 the first, 2 the last, 3 both. */
export interface Front {
  fences: [kind: Kind, high: number, colour: string, ends: number, line: P2[]][];
  gates: [kind: Kind, high: number, colour: string, from: P2, to: P2][];
  hedges: [kind: 'thuja' | 'green wall' | 'bushes' | 'lilac', high: number, wide: number, line: P2[]][];
  drives: [half: number, from: P2, to: P2][];
  /** [east, north, what, height, width] */
  plants: [number, number, 'thuja' | 'apple' | 'bush', number, number][];
}
type Bufs = (m: Mat) => Buf;
type Height = (e: number, n: number) => number;

/** Boards and pickets are lit like the timber picture they carry, everything else is plain paint. */
const wood = (c: string): RGB => hex(c, 1.5), FRUIT = 0.75;

/** A frame from a to b that follows the slope of the ground, with its outward side to the right of the way. */
function between(a: P2, b: P2, heightAt: Height): { f: Frame; len: number } {
  const y0 = heightAt(a[0], a[1]), y1 = heightAt(b[0], b[1]), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.01;
  return { f: new Frame([a[0], y0, -a[1]], [(b[0] - a[0]) / len, (y1 - y0) / len, -(b[1] - a[1]) / len], [0, 1, 0]), len };
}

/** Both faces of a board or bar. */
function both(b: Buf, f: Frame, u0: number, u1: number, v0: number, v1: number, w: number, thick: number, c: RGB, grain = 0): void {
  lath(b, f, u0, u1, v0, v1, w + thick / 2, c, 1, grain); lath(b, f, u0, u1, v0, v1, w - thick / 2, c, -1, grain);
}

/** One length of fence between two posts, the one at its left included. */
function length(buf: Bufs, f: Frame, len: number, kind: Kind, high: number, colour: string, rnd: () => number, first: boolean, last: boolean): void {
  const c = hex(colour), plain = buf('plain'), timber = buf('timber'), ends = last ? [0, len] : [0], shade = () => 0.86 + rnd() * 0.26;
  if (kind === 'mesh') return panel(buf, f, len, 'mesh', { wire: c, wood: c, stone: c, board: c, high } satisfies Look, rnd, first, last);
  if (kind === 'chain') {
    buf('wire').poly([f.p(0, 0.04, 0), f.p(len, 0.04, 0), f.p(len, high, 0), f.p(0, high, 0)], f.w, [[0, 0], [len, 0], [len, high], [0, high]], c);
    for (const u of ends) tube(plain, [f.p(u, -0.3, -0.03), f.p(u, high + 0.06, -0.03)], 0.026, 6, mul(c, 0.85), true);
    return;
  }
  if (kind === 'pickets') {
    const w = wood(colour);
    for (const u of ends) box(timber, f, u - 0.045, u + 0.045, -0.4, high - 0.05, -0.12, -0.03, mul(w, 0.75), 'd');
    for (const v of [high * 0.24, high * 0.78]) box(timber, f, 0, len, v, v + 0.07, -0.03, 0.005, mul(w, 0.8), 'lr');
    const n = Math.round(len / 0.13);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len; both(timber, f, u - 0.044, u + 0.044, 0.08, high + (rnd() - 0.5) * 0.03, 0.018, 0.022, mul(w, shade()), k * 0.37); }
  } else if (kind === 'boards') {
    const w = wood(colour), n = Math.round(len / 0.125);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len; both(timber, f, u - 0.0605, u + 0.0605, 0.05, high + (rnd() - 0.5) * 0.02, (k % 2) * 0.02, 0.022, mul(w, shade()), k * 0.23); }
    for (const v of [high * 0.2, high * 0.8]) box(timber, f, 0, len, v, v + 0.08, -0.05, -0.012, mul(w, 0.75), 'lrf');
  } else if (kind === 'slats') {
    const n = Math.max(3, Math.round(high / 0.13)), h = (high - 0.08) / n;
    for (const u of ends) box(plain, f, u - 0.04, u + 0.04, -0.4, high + 0.02, -0.09, -0.01, GRAPHITE, 'd');
    for (let k = 0; k < n; k++) both(plain, f, 0.02, len - 0.02, 0.08 + k * h, 0.08 + (k + 1) * h - 0.025, 0.01, 0.02, mul(c, shade()));
  } else if (kind === 'pillars') {
    // Pale colours are those of the masonry, dark ones those of what fills the space between.
    const pale = c[0] + c[1] + c[2] > 0.55, stone = pale ? c : hex('#b9b3a6'), fill = pale ? GRAPHITE : c, n = Math.max(3, Math.round((high - 0.5) / 0.16)), h = (high - 0.52) / n;
    box(buf('stone'), f, 0, len, -0.45, 0.4, -0.1, 0.1, mul(stone, 0.92), 'dlr');
    for (let k = 0; k < n; k++) both(plain, f, 0.05, len - 0.05, 0.46 + k * h, 0.46 + (k + 1) * h - 0.045, 0.008, 0.02, mul(fill, shade()));
    for (const u of ends) { box(buf('stone'), f, u - 0.19, u + 0.19, -0.45, high + 0.12, -0.19, 0.19, stone, 'd'); box(plain, f, u - 0.23, u + 0.23, high + 0.12, high + 0.19, -0.23, 0.23, mul(CONC, 0.8), ''); }
  } else if (kind === 'churchyard') {
    const white = hex('#d9d6cb'), n = Math.max(6, Math.round((len - 0.4) / 0.13)), t = wood(colour);
    for (const v of [0.3, high - 0.3]) box(buf('timber'), f, 0, len, v, v + 0.07, -0.04, 0, mul(t, 0.8), 'lr');
    for (let k = 0; k < n; k++) { const u = 0.2 + ((k + 0.5) / n) * (len - 0.4), dip = 0.1 * Math.sin(((k + 0.5) / n) * Math.PI); both(buf('timber'), f, u - 0.04, u + 0.04, 0.1, high - 0.02 - dip, 0, 0.022, mul(t, shade())); }
    for (const u of ends) { box(buf('stone'), f, u - 0.2, u + 0.2, -0.45, high + 0.18, -0.2, 0.2, white, 'd'); box(plain, f, u - 0.24, u + 0.24, high + 0.18, high + 0.25, -0.24, 0.24, mul(white, 0.85)); }
  } else if (kind === 'iron') {
    for (const u of ends) box(plain, f, u - 0.03, u + 0.03, -0.4, high + 0.04, -0.03, 0.03, c, 'd');
    for (const v of [0.18, high - 0.14]) box(plain, f, 0, len, v, v + 0.035, -0.02, 0.02, c, 'lr');
    const n = Math.round(len / 0.125);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len; both(plain, f, u - 0.009, u + 0.009, 0.08, high, 0, 0.018, c); }
  } else if (kind === 'sheet') {
    const n = Math.round(len / 0.1);
    for (let k = 0; k < n; k++) both(plain, f, (k / n) * len, ((k + 1) / n) * len, 0.04, high, k % 2 ? 0.016 : 0, 0.01, mul(c, k % 2 ? 1.06 : 0.88));
    box(plain, f, 0, len, high, high + 0.03, -0.02, 0.03, c, 'lr');
  } else if (kind === 'concrete') {
    const rows = Math.max(2, Math.round(high / 0.5)), h = high / rows;
    for (let k = 0; k < rows; k++) box(buf('stone'), f, 0.04, len - 0.04, k * h + 0.01 - (k ? 0 : 0.3), (k + 1) * h - 0.012, -0.03, 0.03, mul(c, 0.85 + rnd() * 0.2), 'dlr');
    for (const u of ends) box(buf('stone'), f, u - 0.07, u + 0.07, -0.4, high + 0.06, -0.07, 0.07, mul(c, 0.95), 'd');
  } else if (kind === 'wall') {
    box(buf('stone'), f, 0, len, -0.45, high, -0.12, 0.12, c, `d${first ? '' : 'l'}${last ? '' : 'r'}`);
    box(plain, f, -0.02, len + 0.02, high, high + 0.05, -0.17, 0.17, mul(CONC, 0.85), 'lr');
  } else {
    const w = wood(colour);
    for (const u of ends) tube(timber, [f.p(u, -0.3, 0), f.p(u, high + 0.05, 0)], 0.055, 7, mul(w, 0.9), true);
    for (const v of high > 0.8 ? [high * 0.5, high - 0.06] : [high - 0.06]) tube(timber, [f.p(0, v, 0.06), f.p(len, v, 0.06)], 0.045, 6, mul(w, shade()));
  }
}

/** A gate, shut: one leaf for people, two for cars, in a frame of tube. */
function gateway(buf: Bufs, f: Frame, len: number, kind: Kind, high: number, colour: string, rnd: () => number): void {
  const c = kind === 'boards' || kind === 'pickets' ? hex('#3a3128') : hex(colour), plain = buf('plain'), leaves = len > 1.9 ? 2 : 1, w = len / leaves;
  for (const u of [0, len]) box(plain, f, u - 0.05, u + 0.05, -0.35, high + 0.1, -0.05, 0.05, c, 'd');
  for (let q = 0; q < leaves; q++) {
    const u0 = q * w + 0.07, u1 = (q + 1) * w - 0.03, bar = (a: number, b: number, v0: number, v1: number) => box(plain, f, a, b, v0, v1, -0.022, 0.022, c, '');
    bar(u0, u1, 0.08, 0.13); bar(u0, u1, high - 0.05, high); bar(u0, u0 + 0.05, 0.13, high - 0.05); bar(u1 - 0.05, u1, 0.13, high - 0.05);
    const a = u0 + 0.05, b = u1 - 0.05, v0 = 0.13, v1 = high - 0.05;
    if (kind === 'mesh' || kind === 'chain') buf('wire').poly([f.p(a, v0, 0), f.p(b, v0, 0), f.p(b, v1, 0), f.p(a, v1, 0)], f.w, [[a, v0], [b, v0], [b, v1], [a, v1]], c);
    else if (kind === 'boards' || kind === 'pickets') { const n = Math.max(3, Math.round((b - a) / 0.125)); for (let k = 0; k < n; k++) both(buf('timber'), f, a + (k / n) * (b - a) + 0.003, a + ((k + (kind === 'boards' ? 0.97 : 0.7)) / n) * (b - a), v0, v1, 0, 0.02, mul(wood(colour), 0.86 + rnd() * 0.26), k * 0.3); }
    else if (kind === 'slats' || kind === 'pillars') { const n = Math.max(3, Math.round((v1 - v0) / 0.13)), h = (v1 - v0) / n; for (let k = 0; k < n; k++) both(plain, f, a, b, v0 + k * h + 0.01, v0 + (k + 1) * h - 0.015, 0, 0.018, mul(kind === 'pillars' ? GRAPHITE : c, 0.9 + rnd() * 0.2)); }
    else if (kind === 'sheet' || kind === 'concrete' || kind === 'wall') { const n = Math.max(4, Math.round((b - a) / 0.1)); for (let k = 0; k < n; k++) both(plain, f, a + (k / n) * (b - a), a + ((k + 1) / n) * (b - a), v0, v1, k % 2 ? 0.012 : 0, 0.008, mul(c, k % 2 ? 1.06 : 0.88)); }
    else { const n = Math.max(3, Math.round((b - a) / 0.125)); for (let k = 1; k < n; k++) both(plain, f, a + (k / n) * (b - a) - 0.009, a + (k / n) * (b - a) + 0.009, v0, v1, 0, 0.016, c); }
  }
}

/** Points along a line, `step` metres apart, with the way it runs there. */
function* walk(line: P2[], step: number): Generator<{ p: P2; d: P2; k: number }> {
  let due = step / 2, k = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, d: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (; due < l; due += step) yield { p: [a[0] + d[0] * due, a[1] + d[1] * due], d, k: k++ };
    due -= l;
  }
}

export type Item = { at: P2; make: (buf: Bufs, heightAt: Height) => void };

/** Everything noted, as pieces that can be made one at a time wherever the rider comes near. */
export function frontItems(front: Front): Item[] {
  const out: Item[] = [], mid = (l: P2[]): P2 => l[l.length >> 1]!, dice = (p: P2) => seeded(Math.round(p[0] * 13 + p[1] * 7) + 500009);
  for (const [kind, high, colour, ends, line] of front.fences) out.push({ at: mid(line), make: (buf, heightAt) => {
    const rnd = dice(line[0]!);
    line.slice(1).forEach((b, i) => { const { f, len } = between(line[i]!, b, heightAt); length(buf, f, len, kind, high, colour, rnd, !i && !!(ends & 1), i === line.length - 2 && !!(ends & 2)); });
    if (kind !== 'pillars' && kind !== 'wall' && kind !== 'churchyard') tufts(buf, line, heightAt, rnd);
  } });
  for (const [kind, high, colour, a, b] of front.gates) out.push({ at: a, make: (buf, heightAt) => { const { f, len } = between(a, b, heightAt); gateway(buf, f, len, kind, high, colour, dice(a)); } });
  for (const [kind, high, wide, line] of front.hedges) out.push({ at: mid(line), make: (buf, heightAt) => {
    const rnd = dice(line[0]!), foot = (p: P2): V3 => [p[0], heightAt(p[0], p[1]), -p[1]], dark = 0.66 + rnd() * 0.2;
    if (kind === 'green wall' && high < 2.3) line.slice(1).forEach((b, i) => { const { f, len } = between(line[i]!, b, heightAt); hedge(buf, f, len, high, wide / 2, 0.95, rnd, `${i ? '' : 'l'}${i === line.length - 2 ? 'r' : ''}`); });
    else if (kind === 'thuja' || kind === 'green wall') {
      // Cones side by side; in a wall they have long since grown into each other.
      const grown = kind === 'green wall', r = grown ? Math.max(0.55, wide * 0.55) : wide / 2;
      for (const { p, d } of walk(line, grown ? r * 0.95 : Math.max(0.7, wide * 1.02))) { const o = (rnd() - 0.5) * 0.14; cone(buf, foot([p[0] - d[1] * o, p[1] + d[0] * o]), high * (grown ? 0.8 + rnd() * 0.3 : 0.9 + rnd() * 0.16), r * (0.92 + rnd() * (grown ? 0.35 : 0.16)), grown ? dark * 0.62 : dark * 0.85, 0.62, true, rnd, grown); }
    } else for (const { p, d } of walk(line, Math.max(0.8, wide * 0.62))) {
      const lilac = kind === 'lilac', o = (rnd() - 0.5) * wide * 0.3, r = (wide / 2) * (0.85 + rnd() * 0.35), h = high * (0.72 + rnd() * 0.36), g = 0.8 + rnd() * 0.25;
      shrub(buf, foot([p[0] - d[1] * o, p[1] + d[0] * o]), 0, r, h, rnd() < (lilac ? 0.1 : 0.25) ? 3 : 2, lilac ? [0.62 * g, 0.86 * g, 0.5 * g] : [0.85 * g, 0.98 * g, 0.62 * g], 190 * r * h, rnd, true, 0.62);
      // Lilac in flower: upright clusters, white on one bush and violet on the next.
      if (lilac && h > 1.2) for (let k = 0, white = rnd() < 0.5; k < 30 * r * h; k++) {
        const v = 0.25 + rnd() * 0.72, a = rnd() * 6.28, q = Math.sqrt(1 - v * v) * r, o_ = foot(p), c: RGB = white ? [0.44, 0.45, 0.36] : [0.30, 0.22, 0.38], t = 0.028 + rnd() * 0.02, x = o_[0] + Math.cos(a) * q, y = o_[1] + v * h, z = o_[2] + Math.sin(a) * q;
        tube(buf('plain'), [[x, y - 0.03, z], [x, y + 0.02, z], [x, y + 0.11, z]], [t * 0.7, t, 0.01], 4, mul(c, 0.8 + rnd() * 0.4));
      }
    }
  } });
  for (const [half, a, b] of front.drives) out.push({ at: b, make: (buf, heightAt) => {
    const rnd = dice(b), tone: RGB = rnd() < 0.5 ? [1, 0.98, 0.95] : rnd() < 0.5 ? [1.02, 0.84, 0.74] : [0.82, 0.82, 0.84], { len } = between(a, b, heightAt), n = Math.max(1, Math.ceil(len / 0.8)), de = (b[0] - a[0]) / len, dn = (b[1] - a[1]) / len;
    const on = (t: number, u: number): V3 => { const e = a[0] + de * t - dn * u, q = a[1] + dn * t + de * u; return [e, heightAt(e, q) + 0.07 - (t < 0.1 ? 0.045 : 0), -q]; };
    for (let k = 0; k < n; k++) for (const [u0, u1] of [[-half, 0], [0, half]] as const) { const t0 = (k / n) * len, t1 = ((k + 1) / n) * len; buf('pavers').poly([on(t0, u1), on(t0, u0), on(t1, u0), on(t1, u1)], [0, 1, 0], [[u1, t0], [u0, t0], [u0, t1], [u1, t1]], mul(tone, 0.92 + rnd() * 0.12)); }
  } });
  for (const [e, n, what, high, wide] of front.plants) out.push({ at: [e, n], make: (buf, heightAt) => {
    const rnd = dice([e, n]), o: V3 = [e, heightAt(e, n), -n];
    if (what === 'thuja') cone(buf, o, high, wide / 2, 0.64 + rnd() * 0.24, Math.min(0.7, 9 / (high * wide)), true, rnd);
    else if (what === 'bush') shrub(buf, o, 0, wide / 2, high, 2, [0.85, 0.96, 0.62], 90 * wide * 0.5 * high, rnd);
    else fruitTree(buf, [e, n], o, heightAt, Math.min(1.9, high * 0.36), Math.min(2.6, wide / 2), FRUIT, rnd);
  } });
  return out;
}

/** Weeds that lean against the foot of a fence, where nobody trims. */
function tufts(buf: Bufs, line: P2[], heightAt: Height, rnd: () => number): void {
  for (const { p } of walk(line, 0.5)) if (rnd() < 0.55) card(buf('cards'), [p[0] + (rnd() - 0.5) * 0.2, heightAt(p[0], p[1]) + 0.1, -p[1] + (rnd() - 0.5) * 0.2], [rnd() - 0.5, 0.5, rnd() - 0.5], 1.2, 0.3, 0.34, 2, [0.9, 1, 0.6], rnd);
}
