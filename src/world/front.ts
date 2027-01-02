/**
 * What stands along the front of the yards on the long loop, where it was noted by eye (notes.json in tools/ruda and tools/bezdonys): fences with
 * their gates, hedges, paved drives, garden conifers and apple trees. yards.ts makes them square by square, with the gardens.
 */
import { MAP } from '../maps';
import { Frame, box, hex, seeded, tube, type Buf, type P2, type RGB } from './buildings';
import { CONC, GRAPHITE, broadThuja, card, clipped, cone, fruitTree, lath, mul, oldThuja, panel, shrub, type Look, type Mat, type V3 } from './fences';
import { isSeedling, isWild, runs } from './hedges';

/** chain: soft netting on posts. mesh: stiff panels on a low base. sheet: ribbed steel. concrete: cast slabs between posts. rail: a pole or two. churchyard: pickets between white pillars. pillar boards: upright boards between masonry pillars. gabion: stones in cages of wire. noise wall: ribbed panels in bands of green and white on a concrete foot, or boards and clear panes if its colour is no green. blinds: upright slats against the glare of headlights, on the rail between two carriageways. */
export const KINDS = ['mesh', 'chain', 'pickets', 'boards', 'slats', 'pillars', 'iron', 'sheet', 'concrete', 'wall', 'rail', 'churchyard', 'pillar boards', 'gabion', 'noise wall', 'blinds', 'bridge', 'railing'] as const;
export type Kind = (typeof KINDS)[number];
/** Trees too small for the wood, planted one by one in understorey.ts. */
export type Seedling = 'pine' | 'spruce' | 'young' | 'gold bush' | 'red bush';
/** Positions are [east, north]. Lines are cut into short pieces that follow the road; `ends` tells which of theirs are open: 1 the first, 2 the last, 3 both. `second` is the colour of the pillars. */
export interface Front {
  fences: [kind: Kind, high: number, colour: string, ends: number, line: P2[], second?: string][];
  gates: [kind: Kind, high: number, colour: string, from: P2, to: P2][];
  /** thuja: cones side by side. green wall: clipped. thicket: willow, hazel and young birches that came by themselves. */
  hedges: [kind: 'thuja' | 'green wall' | 'bushes' | 'lilac' | 'thicket', high: number, wide: number, line: P2[]][];
  drives: [half: number, from: P2, to: P2][];
  /** [east, north, what, height, width] */
  plants: [number, number, 'thuja' | 'column' | 'apple' | 'bush' | Seedling, number, number][];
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

/** A wall of field stones set in pale mortar, both faces: broken granite of all sizes, grey, pink and brown, no two alike. */
function rubble(buf: Bufs, f: Frame, len: number, high: number, c: RGB, rnd: () => number, u0 = 0, u1 = len): void {
  const stone = buf('stone'), D = 0.2, rows = Math.max(2, Math.round(high / 0.3)), grey = hex('#8b8883'), mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], TONES = [c, mix(c, grey, 0.5), mix(c, grey, 0.75), grey, hex('#6f6a65'), hex('#a39d94')];
  box(stone, f, u0, u1, -0.45, high, -D, D, hex('#bdb8ac'), 'dlr');
  for (const s of [1, -1]) for (let j = 0; j < rows; j++) {
    const tall = high / rows, tilt = rnd() * 6; let u = u0 - rnd() * 0.25;
    while (u < u1 - 0.08) {
      // Between big ones a small one fills the gap.
      const wide = rnd() < 0.3 ? 0.14 + rnd() * 0.12 : 0.28 + rnd() * 0.3, mid = u + wide / 2, v = (j + 0.5) * tall + Math.sin(mid * 2.6 + tilt) * 0.035, n = 7, turn = rnd() * 6.28, t = mul(TONES[Math.floor(rnd() * TONES.length)]!, 0.8 + rnd() * 0.34);
      const rim = Array.from({ length: n }, (_, k): P2 => {
        const a = turn + ((k + (rnd() - 0.5) * 0.5) / n) * 6.283, x = Math.cos(a), y = Math.sin(a), out = 0.94 / Math.max(Math.abs(x), Math.abs(y)) ** 0.7;
        return [Math.max(u0 + 0.01, Math.min(u1 - 0.01, mid + x * out * wide * 0.5 * s)), Math.max(0.01, Math.min(high - 0.02, v + y * out * tall * 0.51))];
      });
      stone.poly(rim.map(([x, y]) => f.p(x, y, (D + 0.012) * s)), [f.w[0] * s, f.w[1] * s, f.w[2] * s], rim, t);
      u += wide + 0.012;
    }
  }
}

/** One length of fence between two posts, the one at its left included. */
function length(buf: Bufs, f: Frame, len: number, kind: Kind, high: number, colour: string, rnd: () => number, first: boolean, last: boolean, noted?: string): void {
  const second = noted ?? '#b9b3a6';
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
  } else if (kind === 'slats' && noted === 'logs') { // thin trunks laid between posts: a few on the ground, three rails above
    const w = wood(colour);
    for (const u of ends) box(timber, f, u - 0.07, u + 0.07, -0.4, high + 0.08, -0.07, 0.07, mul(w, 0.8), 'td');
    for (const [v, r] of [[0.06, 0.055], [0.17, 0.05], [0.27, 0.045], [high * 0.52, 0.045], [high * 0.74, 0.045], [high * 0.96, 0.05]] as const) box(timber, f, -0.05, len + 0.05, v - r, v + r, -r, r, mul(w, shade()), 'lr');
  } else if (kind === 'slats') {
    const shut = noted === 'shut', n = Math.max(3, Math.round(high / (shut ? 0.16 : 0.13))), h = (high - 0.08) / n; // shut: rough boards that overlap, nothing to be seen between them
    for (const u of ends) box(plain, f, u - 0.04, u + 0.04, -0.4, high + 0.02, -0.09, -0.01, GRAPHITE, 'd');
    for (let k = 0; k < n; k++) both(plain, f, 0.02, len - 0.02, 0.08 + k * h, 0.08 + (k + 1) * h + (shut ? 0.015 : -0.025), shut && k % 2 ? 0.024 : 0.01, 0.02, mul(c, shade()));
  } else if (kind === 'pillars') {
    // Pale colours are those of the masonry, dark ones those of what fills the space between.
    const pale = c[0] + c[1] + c[2] > 0.55, stone = pale ? c : hex('#b9b3a6'), fill = pale ? GRAPHITE : c, n = Math.max(3, Math.round((high - 0.5) / 0.16)), h = (high - 0.52) / n;
    box(buf('stone'), f, 0, len, -0.45, 0.4, -0.1, 0.1, mul(stone, 0.92), 'dlr');
    for (let k = 0; k < n; k++) both(plain, f, 0.05, len - 0.05, 0.46 + k * h, 0.46 + (k + 1) * h - 0.045, 0.008, 0.02, mul(fill, shade()));
    for (const u of ends) { box(buf('stone'), f, u - 0.19, u + 0.19, -0.45, high + 0.12, -0.19, 0.19, stone, 'd'); box(plain, f, u - 0.23, u + 0.23, high + 0.12, high + 0.19, -0.23, 0.23, mul(CONC, 0.8), ''); }
  } else if (kind === 'pillar boards') {
    const w = wood(colour), stone = hex(second), n = Math.max(4, Math.round((len - 0.36) / 0.112)), W = len - 0.36;
    box(buf('stone'), f, 0, len, -0.45, 0.22, -0.11, 0.11, mul(stone, 0.86), 'dlr');
    for (const v of [high * 0.24, high * 0.8]) box(timber, f, 0.15, len - 0.15, v, v + 0.07, -0.06, -0.012, mul(w, 0.72), 'lrf');
    for (let k = 0; k < n; k++) { const u = 0.18 + ((k + 0.5) / n) * W, t = mul(w, shade()); box(timber, f, u - (W / n) * 0.44, u + (W / n) * 0.44, 0.26, high - 0.04 + (rnd() - 0.5) * 0.016, -0.012, 0.012, t, 'dlr'); }
    // Pillars in courses, a flat cap with a slope on it.
    for (const u of ends) {
      const rows = Math.max(3, Math.round((high + 0.12) / 0.24)), h = (high + 0.12) / rows, top = high + 0.12;
      box(buf('stone'), f, u - 0.17, u + 0.17, -0.45, top, -0.17, 0.17, mul(stone, 0.72), 'd'); for (let k = 0; k < rows; k++) box(buf('stone'), f, u - 0.18, u + 0.18, k * h + 0.008, (k + 1) * h - 0.008, -0.18, 0.18, mul(stone, 0.9 + rnd() * 0.18), 'td');
      const cap = mul(second === '#b9b3a6' ? CONC : stone, 0.78); box(plain, f, u - 0.23, u + 0.23, top, top + 0.045, -0.23, 0.23, cap, 't');
      const tip = f.p(u, top + 0.13, 0), at = [f.p(u - 0.23, top + 0.045, 0.23), f.p(u + 0.23, top + 0.045, 0.23), f.p(u + 0.23, top + 0.045, -0.23), f.p(u - 0.23, top + 0.045, -0.23)], out: V3[] = [f.w, f.u, [-f.w[0], -f.w[1], -f.w[2]], [-f.u[0], -f.u[1], -f.u[2]]];
      for (let k = 0; k < 4; k++) { const o = out[k]!; plain.poly([at[k]!, at[(k + 1) % 4]!, tip], [o[0] * 0.35, 0.94, o[2] * 0.35], [[0, 0], [1, 0], [0.5, 1]], mul(cap, 1.1)); }
    }
  } else if (kind === 'gabion') {
    // Stones of all sizes pressed against the wire of a cage half a metre deep.
    const stone = buf('stone'), D = 0.25, cols = Math.max(2, Math.round(len / 0.21)), rows = Math.max(2, Math.round(high / 0.17)); box(stone, f, 0, len, -0.3, high - 0.05, -D + 0.05, D - 0.05, mul(c, 0.26), 'd');
    for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) for (const s of [1, -1]) {
      const u = ((k + 0.5 + (j % 2) * 0.4 - 0.2 + (rnd() - 0.5) * 0.3) / cols) * len, v = ((j + 0.5 + (rnd() - 0.5) * 0.25) / rows) * high, a = (len / cols) * (0.42 + rnd() * 0.16), h = (high / rows) * (0.4 + rnd() * 0.16), t = mul(c, 0.7 + rnd() * 0.55), o = D - 0.015, i = D - 0.06, cut = 0.45 + rnd() * 0.25;
      const rim = ([[-1, -cut], [-cut, -1], [cut, -1], [1, -cut], [1, cut], [cut, 1], [-cut, 1], [-1, cut]] as const).map(([x, y]): P2 => [Math.max(0.01, Math.min(len - 0.01, u + x * a * s)), Math.max(0.01, Math.min(high - 0.01, v + y * h))]), mid: P2 = [(u + rim[0]![0] + rim[3]![0]) / 3, v];
      rim.forEach((p, m) => { const q = rim[(m + 1) % 8]!, up = (p[1] + q[1]) / 2 > v ? 0.45 : -0.45; stone.poly([f.p(p[0], p[1], i * s), f.p(q[0], q[1], i * s), f.p(mid[0], mid[1], o * s)], [f.w[0] * s * 0.89, up, f.w[2] * s * 0.89], [[p[0], p[1]], [q[0], q[1]], mid], up > 0 ? mul(t, 1.12) : mul(t, 0.72)); });
    }
    for (let k = 0; k < cols; k++) { const u = ((k + 0.5) / cols) * len; box(stone, f, u - (len / cols) * 0.44, u + (len / cols) * 0.44, high - 0.06, high - 0.015 - rnd() * 0.02, -D + 0.02, D - 0.02, mul(c, 0.75 + rnd() * 0.5), 'd'); }
    for (const s of [1, -1]) { const w = D * s, p = [f.p(0, 0, w), f.p(len, 0, w), f.p(len, high, w), f.p(0, high, w)], uv: P2[] = [[0, 0], [len, 0], [len, high], [0, high]]; buf('wire').poly(s > 0 ? p : p.reverse(), [f.w[0] * s, f.w[1] * s, f.w[2] * s], s > 0 ? uv : uv.reverse(), hex('#a9adae')); }
    for (const w of [-D, D]) { box(plain, f, 0, len, high - 0.012, high + 0.004, w - 0.008, w + 0.008, hex('#8d9193')); for (const u of ends) box(plain, f, u - 0.008, u + 0.008, -0.1, high, w - 0.008, w + 0.008, hex('#8d9193')); }
  } else if (kind === 'noise wall') {
    // From below: concrete, dark green, light green, almost white. Every panel is ribbed along its length.
    // One that is not green: boards in its colour, clear panes in the middle, and a grey edge on top.
    const green = c[1] > c[0], bands: [number, RGB | null][] = green ? [[0.13, CONC], [0.5, hex('#1f7a34')], [0.77, hex('#8fbf8a')], [1, hex('#cfdccb')]] : [[0.15, CONC], [0.4, c], [0.76, null], [0.89, c], [1, hex('#b4b9bb')]];
    let v = -0.3;
    for (const [top, tone] of bands) {
      if (!tone) { v = top * high; continue; } // one sees through these
      const to = top * high, n = tone === CONC ? 1 : 3, h = (to - v) / n;
      for (let k = 0; k < n; k++) { box(plain, f, 0.05, len - 0.05, v + k * h, v + (k + 1) * h - (n > 1 ? 0.03 : 0), -0.05, 0.05, mul(tone, k % 2 ? 0.95 : 1.02), 'dlr'); if (n > 1) box(plain, f, 0.05, len - 0.05, v + (k + 1) * h - 0.03, v + (k + 1) * h, -0.035, 0.035, mul(tone, 0.62), 'dlr'); }
      v = to;
    }
    for (const u of ends) box(plain, f, u - 0.06, u + 0.06, -0.4, high + 0.04, -0.09, 0.09, hex(green ? '#c9d2c6' : '#8d9294'), 'd');
  } else if (kind === 'railing') {
    // The edge of a small bridge: a rim of concrete whose face goes down to the water, and on it upright bars, level tubes or two box beams between broad posts. A `tube` is one alone, without a rim.
    const pale = c[0] + c[1] + c[2] > 1.1;
    if (noted !== 'tube') box(buf('stone'), f, 0, len, -1.9, 0.07, -0.16, 0.18, CONC, `d${first ? '' : 'l'}${last ? '' : 'r'}`);
    if (noted === 'beams') {
      for (const u of ends) { const m = Math.max(0.08, Math.min(len - 0.08, u)); box(plain, f, m - 0.055, m + 0.055, 0.07, high, -0.1, 0.02, mul(c, 0.92), 'd'); }
      for (const v of [0.46, high - 0.17]) box(plain, f, 0, len, v, v + 0.13, 0.02, 0.1, mul(c, shade()), `${first ? '' : 'l'}${last ? '' : 'r'}`);
    } else {
      for (const u of ends) tube(plain, [f.p(u, 0, 0), f.p(u, high, 0)], 0.026, 6, c);
      tube(plain, [f.p(0, high, 0), f.p(len, high, 0)], 0.03, 6, c);
      if (noted === 'tube') return;
      if (noted === 'tubes') for (const v of [0.3, 0.55, 0.8]) tube(plain, [f.p(0, v * high, 0), f.p(len, v * high, 0)], 0.017, 5, c);
      else { box(plain, f, 0, len, 0.15, 0.18, -0.015, 0.015, c, 'lr'); for (let k = 0, n = Math.round(len / 0.13); k < n; k++) { const u = ((k + 0.5) / n) * len; both(plain, f, u - 0.009, u + 0.009, 0.15, high, 0, 0.018, pale && rnd() < 0.08 ? hex('#9c8672') : c); } } // pale paint has some rust on it
    }
  } else if (kind === 'blinds') {
    for (let k = 0, n = Math.max(1, Math.round(len / 1.25)); k < n; k++) { const u = ((k + 0.5) / n) * len; box(plain, f, u - 0.012, u + 0.012, 0.72, 0.72 + high, -0.13, 0.13, mul(c, shade()), ''); }
  } else if (noted === 'field stone') { // for a `churchyard` between white pillars with a dark cap, or else a plain `wall`
    const yard = kind === 'churchyard', white = hex('#dedbd1'), tin = hex('#4c4a4a');
    rubble(buf, f, len, high, c, rnd);
    box(plain, f, 0, len, high, high + 0.07, -0.24, 0.24, yard ? white : CONC, 'lr'); if (yard) box(plain, f, 0, len, high + 0.07, high + 0.1, -0.27, 0.27, tin, 'lr');
    if (yard) for (const u of ends) { box(buf('stone'), f, u - 0.27, u + 0.27, -0.45, high + 0.22, -0.27, 0.27, white, 'd'); box(plain, f, u - 0.32, u + 0.32, high + 0.22, high + 0.28, -0.32, 0.32, tin); }
  } else if (kind === 'churchyard') {
    const white = hex('#d9d6cb'), n = Math.max(6, Math.round((len - 0.4) / 0.13)), t = wood(colour);
    for (const v of [0.3, high - 0.3]) box(buf('timber'), f, 0, len, v, v + 0.07, -0.04, 0, mul(t, 0.8), 'lr');
    for (let k = 0; k < n; k++) { const u = 0.2 + ((k + 0.5) / n) * (len - 0.4), dip = 0.1 * Math.sin(((k + 0.5) / n) * Math.PI); both(buf('timber'), f, u - 0.04, u + 0.04, 0.1, high - 0.02 - dip, 0, 0.022, mul(t, shade())); }
    for (const u of ends) { box(buf('stone'), f, u - 0.2, u + 0.2, -0.45, high + 0.18, -0.2, 0.2, white, 'd'); box(plain, f, u - 0.24, u + 0.24, high + 0.18, high + 0.25, -0.24, 0.24, mul(white, 0.85)); }
  } else if (kind === 'iron' && noted && noted !== 'low wall') {
    // Between pillars of masonry, on a low foot of the same.
    const stone = hex(noted), n = Math.round((len - 0.4) / 0.125), top = high + 0.1;
    box(buf('stone'), f, 0, len, -0.45, 0.18, -0.1, 0.1, mul(stone, 0.8), 'dlr');
    for (const u of ends) { for (let k = 0, m = Math.max(3, Math.round(top / 0.2)), h = top / m; k < m; k++) box(buf('stone'), f, u - 0.19, u + 0.19, k * h + (k ? 0.006 : -0.45), (k + 1) * h, -0.19, 0.19, mul(stone, 0.88 + rnd() * 0.2), 'd'); box(plain, f, u - 0.24, u + 0.24, top, top + 0.06, -0.24, 0.24, mul(stone, 0.6)); }
    for (const v of [0.3, high - 0.14]) box(plain, f, 0.19, len - 0.19, v, v + 0.035, -0.02, 0.02, c, 'lr');
    for (let k = 0; k < n; k++) { const u = 0.2 + ((k + 0.5) / n) * (len - 0.4); both(plain, f, u - 0.009, u + 0.009, 0.22, high, 0, 0.018, c); }
  } else if (kind === 'iron') {
    if (noted === 'low wall') { box(buf('stone'), f, 0, len, -0.45, 0.32, -0.11, 0.11, mul(CONC, 1.02), `d${first ? '' : 'l'}${last ? '' : 'r'}`); box(plain, f, 0, len, 0.32, 0.37, -0.14, 0.14, mul(CONC, 0.86), `${first ? '' : 'l'}${last ? '' : 'r'}`); }
    for (const u of ends) box(plain, f, u - 0.03, u + 0.03, -0.4, high + 0.04, -0.03, 0.03, c, 'd');
    for (const v of [noted ? 0.46 : 0.18, high - 0.14]) box(plain, f, 0, len, v, v + 0.035, -0.02, 0.02, c, 'lr');
    const n = Math.round(len / 0.125);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len; both(plain, f, u - 0.009, u + 0.009, noted ? 0.42 : 0.08, high, 0, 0.018, c); }
  } else if (kind === 'bridge') {
    // The edge of a small bridge: a band of concrete, grey posts with two thin bars, and a round rail on top in the noted colour.
    const grey = hex('#8f9496'), pale = hex(noted ?? '#b9b6ac');
    box(buf('stone'), f, 0, len, -0.6, 0.4, -0.28, 0.28, pale, `d${first ? '' : 'l'}${last ? '' : 'r'}`);
    for (const u of ends) box(plain, f, u - 0.035, u + 0.035, 0.4, high - 0.03, -0.035, 0.035, grey, 'd');
    for (const v of [0.4 + (high - 0.4) * 0.34, 0.4 + (high - 0.4) * 0.67]) box(plain, f, 0, len, v, v + 0.03, -0.015, 0.015, grey, 'lr');
    tube(plain, [f.p(0, high, 0), f.p(len, high, 0)], 0.045, 8, c, first || last);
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
  const c = kind === 'boards' || kind === 'pickets' || kind === 'pillar boards' ? hex('#3a3128') : hex(colour), plain = buf('plain'), leaves = len > 1.9 ? 2 : 1, w = len / leaves;
  for (const u of [0, len]) box(plain, f, u - 0.05, u + 0.05, -0.35, high + 0.1, -0.05, 0.05, c, 'd');
  for (let q = 0; q < leaves; q++) {
    const u0 = q * w + 0.07, u1 = (q + 1) * w - 0.03, bar = (a: number, b: number, v0: number, v1: number) => box(plain, f, a, b, v0, v1, -0.022, 0.022, c, '');
    bar(u0, u1, 0.08, 0.13); bar(u0, u1, high - 0.05, high); bar(u0, u0 + 0.05, 0.13, high - 0.05); bar(u1 - 0.05, u1, 0.13, high - 0.05);
    const a = u0 + 0.05, b = u1 - 0.05, v0 = 0.13, v1 = high - 0.05;
    if (kind === 'mesh' || kind === 'chain') buf('wire').poly([f.p(a, v0, 0), f.p(b, v0, 0), f.p(b, v1, 0), f.p(a, v1, 0)], f.w, [[a, v0], [b, v0], [b, v1], [a, v1]], c);
    else if (kind === 'boards' || kind === 'pickets' || kind === 'pillar boards') { const n = Math.max(3, Math.round((b - a) / 0.125)); for (let k = 0; k < n; k++) both(buf('timber'), f, a + (k / n) * (b - a) + 0.003, a + ((k + (kind === 'pickets' ? 0.7 : 0.97)) / n) * (b - a), v0, v1, 0, 0.02, mul(wood(colour), 0.86 + rnd() * 0.26), k * 0.3); }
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

/** Everything noted, as pieces that can be made one at a time wherever the rider comes near. `bare`: where nothing grows, as on a bridge. */
export function frontItems(front: Front, bare?: (e: number, n: number) => boolean): Item[] {
  const out: Item[] = [], mid = (l: P2[]): P2 => l[l.length >> 1]!, dice = (p: P2) => seeded(Math.round(p[0] * 13 + p[1] * 7) + 500009);
  for (const [kind, high, colour, ends, line, second] of front.fences) out.push({ at: mid(line), make: (buf, heightAt) => {
    const rnd = dice(line[0]!);
    line.slice(1).forEach((b, i) => { const { f, len } = between(line[i]!, b, heightAt); length(buf, f, len, kind, high, colour, rnd, !i && !!(ends & 1), i === line.length - 2 && !!(ends & 2), second); });
    if (!/pillar|wall|churchyard|gabion/.test(kind)) tufts(buf, line, heightAt, rnd, bare);
  } });
  for (const [kind, high, colour, a, b] of front.gates) out.push({ at: a, make: (buf, heightAt) => { const { f, len } = between(a, b, heightAt); gateway(buf, f, len, kind, high, colour, dice(a)); } });
  // Bushes, lilac and thickets are planted in understorey.ts.
  const goes = runs(front.hedges);
  front.hedges.forEach(([kind, high, wide, line], i) => { if (!isWild(kind)) out.push({ at: mid(line), make: (buf, heightAt) => {
    const rnd = dice(line[0]!), dark = 0.66 + rnd() * 0.2;
    if (kind === 'green wall') return clipped(buf, goes[i]!, high, wide, heightAt, rnd);
    for (const { p, d } of walk(line, Math.max(0.7, wide * 1.02) * (MAP.wild ? 0.62 : 1))) { const o = (rnd() - 0.5) * 0.14, e = p[0] - d[1] * o, n = p[1] + d[0] * o; cone(buf, [e, heightAt(e, n), -n], high * (0.9 + rnd() * 0.16), (wide / 2) * (0.92 + rnd() * 0.16), dark * 0.85, 0.62, true, rnd); }
  } }); });
  for (const [half, a, b] of front.drives) out.push({ at: b, make: (buf, heightAt) => {
    const rnd = dice(b), tone: RGB = rnd() < 0.5 ? [1, 0.98, 0.95] : rnd() < 0.5 ? [1.02, 0.84, 0.74] : [0.82, 0.82, 0.84], { len } = between(a, b, heightAt), n = Math.max(1, Math.ceil(len / 0.8)), de = (b[0] - a[0]) / len, dn = (b[1] - a[1]) / len;
    const on = (t: number, u: number): V3 => { const e = a[0] + de * t - dn * u, q = a[1] + dn * t + de * u; return [e, heightAt(e, q) + 0.07 - (t < 0.1 ? 0.045 : 0), -q]; };
    for (let k = 0; k < n; k++) for (const [u0, u1] of [[-half, 0], [0, half]] as const) { const t0 = (k / n) * len, t1 = ((k + 1) / n) * len; buf('pavers').poly([on(t0, u1), on(t0, u0), on(t1, u0), on(t1, u1)], [0, 1, 0], [[u1, t0], [u0, t0], [u0, t1], [u1, t1]], mul(tone, 0.92 + rnd() * 0.12)); }
  } });
  for (const [e, n, what, high, wide] of front.plants) if (!isSeedling(what)) out.push({ at: [e, n], make: (buf, heightAt) => {
    const rnd = dice([e, n]), o: V3 = [e, heightAt(e, n), -n];
    if (what === 'thuja' && high > 5.5 && !MAP.wild) oldThuja(buf, o, high, wide, rnd);
    else if (what === 'thuja' && high > 5.5 && wide > high * 0.4) broadThuja(buf, o, high, wide, rnd);
    else if (what === 'thuja' || what === 'column') cone(buf, o, high, wide / 2, 0.64 + rnd() * 0.24, Math.min(0.7, 9 / (high * wide)), true, rnd);
    else if (what === 'bush') shrub(buf, o, 0, wide / 2, high, 2, [0.85, 0.96, 0.62], 90 * wide * 0.5 * high, rnd);
    else fruitTree(buf, [e, n], o, heightAt, Math.min(1.9, high * 0.36), Math.min(2.6, wide / 2), FRUIT, rnd);
  } });
  return out;
}

/** Weeds that lean against the foot of a fence, where nobody trims. */
function tufts(buf: Bufs, line: P2[], heightAt: Height, rnd: () => number, bare?: (e: number, n: number) => boolean): void {
  for (const { p } of walk(line, 0.5)) if (rnd() < 0.55 && !bare?.(p[0], p[1])) card(buf('cards'), [p[0] + (rnd() - 0.5) * 0.2, heightAt(p[0], p[1]) + 0.1, -p[1] + (rnd() - 0.5) * 0.2], [rnd() - 0.5, 0.5, rnd() - 0.5], 1.2, 0.3, 0.34, 2, [0.9, 1, 0.6], rnd);
}
