/** Two wooden churches with a pair of towers each, measured by eye: the ochre one of Bagotoji and the pale one of Kazlų Rūda. */
import { box, Frame, hex, rect, tube, type Buf, type P2, type RGB } from './buildings';
import { mul, type V3 } from './fences';

const OCHRE = hex('#e2a24a'), BASE = hex('#cf8f3f'), BROWN = hex('#6f4435'), PALE = hex('#e6e4db'), TIN = hex('#a9adad'), BRIGHT = hex('#c3c8ca'), RUST = hex('#978a77'), STONE = hex('#8a867c'), DARK = hex('#242628'), DOOR = hex('#7c4f28');

/**
 * Bagotoji: tin spires beside a round gable, a nave with a chapel on each side, and a lower altar end. `f` stands in the middle of the front, at the
 * ground, and looks at the road. Behind the front the depth counts below nought.
 */
export function woodenChurch(buf: (m: 'timber' | 'plain' | 'glass' | 'plaster') => Buf, f: Frame): void {
  const timber = buf('timber'), plain = buf('plain'), glass = buf('glass'), stone = buf('plaster');
  /** A wall of any outline; the boards lie level or stand upright. */
  const wall = (g: Frame, pts: P2[], w: number, c: RGB = OCHRE, upright = false) => timber.poly(pts.map(([u, v]) => g.p(u, v, w)), g.w, pts.map(([u, v]): P2 => (upright ? [u, v] : [v, u])), c);
  /** The usual wall: a foot of stone, a band of upright boards with a dark ledge, then level boards up to `top`. */
  const side = (g: Frame, u0: number, u1: number, top: number, corners = true) => {
    rect(stone, g, u0, u1, -1.2, 0.3, 0.03, STONE);
    wall(g, [[u0, 0.3], [u1, 0.3], [u1, 1.5], [u0, 1.5]], 0.02, BASE, true);
    box(plain, g, u0, u1, 1.5, 1.57, 0, 0.09, BROWN, 'b');
    wall(g, [[u0, 1.5], [u1, 1.5], [u1, top], [u0, top]], 0);
    if (corners) for (const [a, b] of [[u0, u0 + 0.2], [u1 - 0.2, u1]] as const) box(plain, g, a, b, 0.3, top, 0, 0.045, BROWN, 'bd');
  };
  /** Turned by quarters round the middle of something square, `half` metres from it. */
  const four = (u: number, w: number, half: number) => [f.u, f.w].flatMap((d) => [1, -1].map((k) => { const o = f.p(u, 0, w), n: V3 = [d[0] * k, 0, d[2] * k]; return new Frame([o[0] + n[0] * half, o[1], o[2] + n[2] * half], [n[2], 0, -n[0]], [0, 1, 0]); }));
  /** A window with broad white boards round it; `parts` wide, with bars every half metre. */
  const window = (g: Frame, u: number, v: number, wide: number, high: number, parts = 2, w = 0) => {
    const a = wide / 2;
    box(plain, g, u - a - 0.16, u + a + 0.16, v - 0.16, v + high + 0.18, w, w + 0.05, PALE, 'b');
    rect(glass, g, u - a, u + a, v, v + high, w + 0.06, [1, 1, 1], [0.01, 0.52, 0.115, 0.98]);
    for (let k = 1; k < parts; k++) { const x = u - a + (wide * k) / parts; box(plain, g, x - 0.035, x + 0.035, v, v + high, w + 0.05, w + 0.08, PALE, 'btd'); }
    for (let y = v + 0.5; y < v + high - 0.25; y += 0.5) box(plain, g, u - a, u + a, y - 0.018, y + 0.018, w + 0.05, w + 0.075, PALE, 'blr');
  };
  /** Straight sides with corners between, from one ring to a narrower or equal one above it. */
  const eight = (o: V3, r0: number, y0: number, r1: number, y1: number, b: Buf, c: RGB) => {
    const at = (r: number, y: number, k: number): V3 => { const a = ((k + 0.5) / 8) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; return [o[0] + f.u[0] * x + f.w[0] * z, o[1] + y, o[2] + f.u[2] * x + f.w[2] * z]; };
    const slope = Math.atan2(r0 - r1, y1 - y0);
    for (let k = 0; k < 8; k++) {
      const a = ((k + 1) / 8) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), n: V3 = [(f.u[0] * x + f.w[0] * z) * Math.cos(slope), Math.sin(slope), (f.u[2] * x + f.w[2] * z) * Math.cos(slope)], s = r0 * 0.765;
      b.poly([at(r0, y0, k + 1), at(r0, y0, k), at(r1, y1, k), at(r1, y1, k + 1)], n, [[0, 0], [0, s], [y1 - y0, s], [y1 - y0, 0]], c);
    }
  };
  const cross = (o: V3, high: number) => {
    const g = new Frame(o, f.u, f.v);
    tube(plain, [g.p(0, -0.05, 0), g.p(0, 0.1, 0), g.p(0, 0.25, 0), g.p(0, 0.32, 0)], [0.03, 0.16, 0.12, 0.02], 9, BRIGHT, true);
    box(plain, g, -0.03, 0.03, 0.2, high, -0.02, 0.02, DARK); box(plain, g, -0.42, 0.42, high * 0.62, high * 0.62 + 0.06, -0.02, 0.02, DARK);
    for (const k of [-1, 1]) for (const j of [-1, 1]) tube(plain, [g.p(0, high * 0.64, 0), g.p(k * 0.26, high * 0.64 + j * 0.26, 0)], 0.012, 4, DARK);
  };
  /** One slope of a roof, seen from above and, along its edge, from below. */
  const slope = (pts: V3[], n: V3, c: RGB) => {
    const l = Math.hypot(...n), up: V3 = [n[0] / l, n[1] / l, n[2] / l], uv = pts.map((_, i): P2 => [i % 2, i >> 1]);
    plain.poly(pts, up, uv, c); plain.poly([...pts].reverse().map((p): V3 => [p[0], p[1] - 0.1, p[2]]), [-up[0], -up[1], -up[2]], uv, mul(BROWN, 0.8));
  };

  // ---------------------------------------------------------------- the two towers
  for (const k of [-1, 1]) {
    const u = k * 5.5, w = -2.35;
    four(u, w, 2.35).forEach((g, i) => {
      side(g, -2.35, 2.35, 10);
      box(plain, g, -2.62, 2.62, 9.9, 10.12, -0.02, 0.27, BROWN, 'b'); box(plain, g, -2.68, 2.68, 10.12, 10.17, -0.5, 0.33, TIN, 'b');
      if (i === 2) { // the front
        window(g, 0, 1.75, 1.3, 1.3, 3);
        box(plain, g, -0.55, 0.55, 3.45, 5.2, 0, 0.05, PALE, 'b');
      }
      if (i === 2 || i === (k > 0 ? 0 : 1)) { // half a wheel of a window, high up
        const arc = Array.from({ length: 11 }, (_, j): P2 => [Math.cos((j / 10) * Math.PI) * 0.5, 7.8 + Math.sin((j / 10) * Math.PI) * 0.6]), wide = arc.map(([x, y]): P2 => [x * 1.35, 7.8 + (y - 7.8) * 1.28]);
        plain.poly([g.p(-0.68, 7.68, 0.03), g.p(0.68, 7.68, 0.03), ...wide.map(([x, y]) => g.p(x, y, 0.03))], g.w, [[0, 0], [1, 0], ...wide], PALE);
        glass.poly(arc.map(([x, y]) => g.p(x, y, 0.045)), g.w, arc.map(([x, y]): P2 => [0.06 + x * 0.1, 0.55 + (y - 7.8) * 0.5]), [1, 1, 1]);
        for (const a of [0.25, 0.5, 0.75]) tube(plain, [g.p(0, 7.8, 0.06), g.p(Math.cos(a * Math.PI) * 0.5, 7.8 + Math.sin(a * Math.PI) * 0.6, 0.06)], 0.02, 4, PALE);
      }
    });
    for (const g of four(u, w, 1.9)) {
      wall(g, [[-1.9, 10.1], [1.9, 10.1], [1.9, 13], [-1.9, 13]], 0);
      for (const s of [-1, 1]) box(plain, g, s > 0 ? 1.72 : -1.9, s > 0 ? 1.9 : -1.72, 10.1, 13, 0, 0.045, BROWN, 'bd');
      box(plain, g, -0.72, 0.72, 10.55, 12.75, 0, 0.05, PALE, 'b');
      box(plain, g, -0.57, 0.57, 10.65, 12.65, 0.05, 0.055, mul(PALE, 0.45), 'b');
      for (let y = 10.68; y < 12.6; y += 0.16) box(plain, g, -0.57, 0.57, y, y + 0.09, 0.04, 0.1, mul(PALE, 0.86), 'blr');
      box(plain, g, -2.15, 2.15, 12.95, 13.13, -0.02, 0.25, BROWN, 'b'); box(plain, g, -2.2, 2.2, 13.13, 13.18, -1, 0.3, TIN, 'b');
    }
    const o = f.p(u, 0, w);
    eight(o, 1.6, 13.15, 1.6, 15, timber, OCHRE); eight(o, 1.86, 14.98, 1.8, 15.1, plain, BROWN); eight(o, 1.84, 15.1, 0.06, 19.6, plain, BRIGHT);
    for (const g of four(u, w, 1.5)) { // a little gable at the foot of the spire on every side
      timber.poly([g.p(-0.55, 15, 0.22), g.p(0.55, 15, 0.22), g.p(0, 16.15, 0.22)], g.w, [[0, 0], [0, 1.1], [1.1, 0.55]], OCHRE);
      for (const s of [-1, 1]) { const pts = [g.p(s * 0.64, 14.95, 0.32), g.p(0, 16.28, 0.32), g.p(0, 16.28, -1.1), g.p(s * 0.64, 14.95, -0.5)]; plain.poly(s > 0 ? pts.reverse() : pts, [g.u[0] * s * 0.9, 0.43, g.u[2] * s * 0.9], [[0, 0], [1, 0], [1, 1], [0, 1]], BRIGHT); }
    }
    cross(f.p(u, 19.55, w), 2.1);
  }

  // ---------------------------------------------------------------- between them: door, porch, windows and the round gable
  const m = f.at(0, 0, -1.5);
  side(m, -3.15, 3.15, 10.2, false);
  const round = Array.from({ length: 15 }, (_, j): P2 => { const a = Math.PI * (0.02 + (0.96 * j) / 14); return [Math.cos(a) * 2.5, 10.2 + Math.sin(a) * 1.8]; });
  wall(m, [[-2.5, 10.2], [2.5, 10.2], ...round], 0);
  for (let j = 0; j + 1 < round.length; j++) {
    const [a, b] = [round[j]!, round[j + 1]!], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, up: V3 = [m.u[0] * nx, ny, m.u[2] * nx], out = (p: P2): P2 => [p[0] + nx * 0.12, p[1] + ny * 0.12], [c, d] = [out(a), out(b)];
    plain.poly([m.p(c[0], c[1], 0.18), m.p(c[0], c[1], -0.6), m.p(d[0], d[1], -0.6), m.p(d[0], d[1], 0.18)], up, [[0, 0], [1, 0], [1, 1], [0, 1]], BRIGHT);
    plain.poly([m.p(a[0], a[1], 0.18), m.p(c[0], c[1], 0.18), m.p(d[0], d[1], 0.18), m.p(b[0], b[1], 0.18)], m.w, [[0, 0], [1, 0], [1, 1], [0, 1]], BROWN);
  }
  timber.poly([...[...round].reverse().map(([x, y]) => m.p(x, y, -0.6)), m.p(2.5, 9, -0.6), m.p(-2.5, 9, -0.6)], [-m.w[0], 0, -m.w[2]], [...round.map(([x, y]): P2 => [y, x]), [9, 2.5], [9, -2.5]], OCHRE);
  for (const s of [-1, 1]) box(plain, m, s > 0 ? 2.45 : -3.2, s > 0 ? 3.2 : -2.45, 10.1, 10.32, -0.6, 0.2, TIN);
  window(m, 0, 4.7, 2.5, 2.45, 5);
  const head = Array.from({ length: 9 }, (_, j): P2 => [Math.cos((j / 8) * Math.PI) * 0.55, 10.75 + Math.sin((j / 8) * Math.PI) * 0.55]);
  plain.poly([m.p(-0.72, 9.05, 0.03), m.p(0.72, 9.05, 0.03), ...head.map(([x, y]) => m.p(x * 1.3, 10.75 + (y - 10.75) * 1.3, 0.03))], m.w, [[0, 0], [1, 0], ...head], PALE);
  glass.poly([m.p(-0.55, 9.2, 0.045), m.p(0.55, 9.2, 0.045), ...head.map(([x, y]) => m.p(x, y, 0.045))], m.w, [[0.01, 0.52], [0.115, 0.52], ...head.map(([x, y]): P2 => [0.0625 + x * 0.095, 0.52 + (y - 9.2) * 0.21])], [1, 1, 1]);
  box(plain, m, -0.03, 0.03, 9.2, 11.25, 0.045, 0.07, PALE, 'b'); for (const y of [9.7, 10.2, 10.7]) box(plain, m, -0.55, 0.55, y - 0.02, y + 0.02, 0.045, 0.07, PALE, 'b');
  // A tiny house on the crown of the gable.
  const h = m.at(0, 11.9, -0.2);
  box(timber, h, -0.5, 0.5, 0, 1.15, -0.35, 0.35, OCHRE, 'td'); box(plain, h, -0.18, 0.18, 0.25, 0.85, 0.35, 0.37, PALE, 'b');
  timber.poly([h.p(-0.5, 1.15, 0.35), h.p(0.5, 1.15, 0.35), h.p(0, 2, 0.35)], h.w, [[0, 0], [0, 1], [0.8, 0.5]], OCHRE);
  for (const s of [-1, 1]) slope(s > 0 ? [h.p(0.62, 1, 0.45), h.p(0.62, 1, -0.45), h.p(0, 2.06, -0.45), h.p(0, 2.06, 0.45)] : [h.p(-0.62, 1, -0.45), h.p(-0.62, 1, 0.45), h.p(0, 2.06, 0.45), h.p(0, 2.06, -0.45)], [f.u[0] * s * 0.86, 0.5, f.u[2] * s * 0.86], BRIGHT);
  cross(h.p(0, 2.02, 0), 1.2);
  // Two panelled wings under a roof of their own.
  box(plain, m, -1.45, 1.45, 0.3, 3.05, 0, 0.09, BROWN, 'b');
  for (const s of [-1, 1]) for (const y of [0.55, 1.35, 2.15]) for (const x of [0.36, 0.95]) box(plain, m, s * x - 0.24, s * x + 0.24, y, y + 0.66, 0.09, 0.115, mul(DOOR, 1.25), 'b');
  box(plain, m, -1.32, 1.32, 0.42, 2.95, 0.05, 0.095, DOOR, 'b'); box(plain, m, -0.02, 0.02, 0.42, 2.95, 0.095, 0.13, BROWN, 'b');
  slope([m.p(-3.15, 3.35, 1.65), m.p(3.15, 3.35, 1.65), m.p(3.15, 4.45, 0), m.p(-3.15, 4.45, 0)], [f.w[0] * 0.55, 0.83, f.w[2] * 0.55], TIN);
  box(plain, m, -3.15, 3.15, 3.18, 3.36, 1.5, 1.64, BROWN);
  timber.poly([m.p(-1.5, 3.3, 1.68), m.p(1.5, 3.3, 1.68), m.p(0, 4.35, 1.68)], f.w, [[0, 0], [0, 3], [1, 1.5]], OCHRE);
  for (const s of [-1, 1]) slope(s > 0 ? [m.p(1.7, 3.24, 1.78), m.p(1.7, 3.24, 1.3), m.p(0, 4.45, 0), m.p(0, 4.45, 1.78)] : [m.p(-1.7, 3.24, 1.3), m.p(-1.7, 3.24, 1.78), m.p(0, 4.45, 1.78), m.p(0, 4.45, 0)], [f.u[0] * s * 0.56, 0.83, f.u[2] * s * 0.56], TIN);
  [[2.4, 1.5], [2.05, 2], [1.7, 2.5]].forEach(([wide, out], j) => box(stone, m, -wide! - 0.6, wide! + 0.6, -0.8, 0.42 - j * 0.16, 0, out!, STONE));

  // ---------------------------------------------------------------- the nave with its chapels, and the altar end
  const EAVES = 5.5, RIDGE = 11.4, HALF = 7.85, END = -18, fall = (RIDGE - EAVES) / HALF, on = (u: number) => RIDGE - Math.abs(u) * fall;
  const roofs: [number, number, number][] = [[3.15, -1.55, -4.7], [HALF + 0.45, -4.7, END - 0.35]]; // between the towers, and behind them
  for (const s of [-1, 1]) {
    const n: V3 = [f.u[0] * s * fall, 1, f.u[2] * s * fall], turn = (p: V3[]) => (s > 0 ? p : p.reverse());
    for (const [u, w0, w1] of roofs) slope(turn([f.p(s * u, on(u), w0), f.p(s * u, on(u), w1), f.p(0, RIDGE, w1), f.p(0, RIDGE, w0)]), n, TIN);
    for (let w = -5.2; w > END; w -= 0.62) { const a = f.p(s * (HALF + 0.44), on(HALF + 0.44) + 0.02, w), b = f.p(0, RIDGE + 0.02, w); tube(plain, [a, b], 0.018, 3, mul(TIN, 0.9)); } // seams of the tin
    const g = new Frame(f.p(s * HALF, 0, 0), [-f.w[0] * s, 0, -f.w[2] * s], [0, 1, 0]), to = (w: number) => -w * s; // along the long side
    const long = (w0: number, w1: number, fr: Frame, top: number) => side(fr, Math.min(to(w0), to(w1)), Math.max(to(w0), to(w1)), top);
    long(-4.7, -12.5, g, EAVES);
    for (const w of [s > 0 ? -8 : -7, -10.6]) window(g, to(w), 2.3, 1.2, 2.6, 3);
    if (s > 0) { // a small door right behind the tower, under a little roof
      box(plain, g, to(-5.8) - 0.5, to(-5.8) + 0.5, 0.3, 2.3, 0, 0.06, DOOR, 'b'); const c = g.at(to(-5.8), 0, 0);
      slope([c.p(-0.8, 2.45, 0.9), c.p(0.8, 2.45, 0.9), c.p(0.8, 2.85, 0), c.p(-0.8, 2.85, 0)], [c.w[0] * 0.4, 0.9, c.w[2] * 0.4], TIN);
      for (const x of [-0.65, 0.65]) tube(plain, [c.p(x, 1.8, 0), c.p(x, 2.45, 0.8)], 0.03, 5, BROWN);
    }
    // The chapel.
    const OUT = 10.2, mid = -15.25, q = g.at(0, 0, OUT - HALF), lift = 0.84, top = EAVES + 2.75 * lift, meet = (RIDGE - top) / fall;
    long(-12.5, END, q, EAVES);
    wall(q, s > 0 ? [[to(-12.5), EAVES], [to(END), EAVES], [to(mid), top]] : [[to(END), EAVES], [to(-12.5), EAVES], [to(mid), top]], 0); window(q, to(mid), 2.2, 1.2, 2.6, 3);
    for (const [w, d] of [[-12.5, 1], [END, -1]] as const) {
      const c = new Frame(f.p(s * (HALF + OUT) / 2, 0, w), [f.u[0] * d, 0, f.u[2] * d], [0, 1, 0]); side(c, -(OUT - HALF) / 2, (OUT - HALF) / 2, EAVES);
      const low = EAVES - 0.35 * lift, pts = [f.p(s * (HALF - 0.1), low, w + d * 0.35), f.p(s * (OUT + 0.35), low, w + d * 0.35), f.p(s * (OUT + 0.35), top, mid), f.p(s * meet, top, mid)];
      slope(s * d > 0 ? pts : pts.reverse(), [f.w[0] * d * lift, 1, f.w[2] * d * lift], RUST);
    }
    // Low rooms beside the altar.
    const a = new Frame(f.p(s * 8.5, 0, 0), g.u, g.v), b = new Frame(f.p(s * 4.5, 0, 0), g.u, g.v);
    long(END, -25.7, a, 3.4); window(a, to(-20.5), 1.4, 0.9, 1.1); window(a, to(-23.6), 1.4, 0.9, 1.1); long(-25.7, -27.9, b, EAVES); wall(b, [[Math.min(to(END), to(-25.7)), 4.5], [Math.max(to(END), to(-25.7)), 4.5], [Math.max(to(END), to(-25.7)), EAVES], [Math.min(to(END), to(-25.7)), EAVES]], 0);
    slope(turn([f.p(s * 8.85, 3.3, END), f.p(s * 8.85, 3.3, -26), f.p(s * 4.5, 5.1, -26), f.p(s * 4.5, 5.1, END)]), [f.u[0] * s * 0.41, 1, f.u[2] * s * 0.41], RUST);
    slope(turn([f.p(s * 4.9, 5.2, END), f.p(s * 4.9, 5.2, -28.3), f.p(0, 9, -24.4), f.p(0, 9, END)]), [f.u[0] * s * 0.78, 1, f.u[2] * s * 0.78], TIN);
  }
  const back = (w: number) => new Frame(f.p(0, 0, w), [-f.u[0], 0, -f.u[2]], [0, 1, 0]);
  side(back(END), -HALF, HALF, EAVES); wall(back(END), [[-HALF, EAVES], [HALF, EAVES], [0, RIDGE]], 0);
  side(back(-25.7), -8.5, 8.5, 3.4); side(back(-27.9), -4.5, 4.5, EAVES);
  slope([back(-28.3).p(-4.9, 5.2, 0), back(-28.3).p(4.9, 5.2, 0), f.p(0, 9, -24.4)], [-f.w[0] * 0.95, 1, -f.w[2] * 0.95], TIN);
  for (const g of four(0, -17, 0.6)) { wall(g, [[-0.6, 10.6], [0.6, 10.6], [0.6, 12.7], [-0.6, 12.7]], 0); box(plain, g, -0.68, 0.68, 12.65, 12.75, -0.05, 0.1, BROWN, 'b'); plain.poly([g.p(-0.72, 12.75, 0.12), g.p(0.72, 12.75, 0.12), g.p(0, 14.6, -0.6)], [g.w[0] * 0.93, 0.36, g.w[2] * 0.93], [[0, 0], [1, 0], [0.5, 1]], BRIGHT); }
  cross(f.p(0, 14.55, -17), 1.1);
}

/**
 * Kazlų Rūda, the church of the Heart of Jesus: pale level boards with a pattern of brown beams on the towers and the gable, steep four-sided spires,
 * a wide nave and low rooms beside the altar. `f` as above; its front looks away from the road.
 */
export function paleChurch(buf: (m: 'timber' | 'plain' | 'glass' | 'plaster') => Buf, f: Frame): void {
  const timber = buf('timber'), plain = buf('plain'), glass = buf('glass'), stone = buf('plaster');
  const CREAM = hex('#e9dcab', 0.95), BEAM = hex('#4d3529'), WHITE = hex('#eceae2'), SHEET = hex('#a4aaad'), SPIRE = hex('#b4babd'), SEAM = mul(SHEET, 0.82), DARK_ = hex('#26282a');
  const wall = (g: Frame, pts: P2[], w = 0) => timber.poly(pts.map(([u, v]) => g.p(u, v, w)), g.w, pts.map(([u, v]): P2 => [v, u]), CREAM);
  /** A beam on a wall from one point to another. */
  const beam = (g: Frame, a: P2, b: P2, wide = 0.17, c: RGB = BEAM, out = 0.05) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, u: V3 = [g.u[0] * x + g.v[0] * y, g.u[1] * x + g.v[1] * y, g.u[2] * x + g.v[2] * y], v: V3 = [g.v[0] * x - g.u[0] * y, g.v[1] * x - g.u[1] * y, g.v[2] * x - g.u[2] * y];
    box(plain, new Frame(g.p(a[0], a[1], 0), u, v), 0, l, -wide / 2, wide / 2, 0, out, c, 'blr');
  };
  /** A field between two posts and two rails, with two braces across it. */
  const crossed = (g: Frame, u0: number, u1: number, v0: number, v1: number) => { beam(g, [u0, v0], [u1, v1], 0.13, BEAM, 0.04); beam(g, [u0, v1], [u1, v0], 0.13, BEAM, 0.043); };
  /** The usual wall: a foot of concrete, level boards up to `top`, brown posts at the corners and a brown board at the foot. */
  const side = (g: Frame, u0: number, u1: number, top: number, corners = true) => {
    rect(stone, g, u0, u1, -1.2, 0.45, 0.05, STONE); box(plain, g, u0, u1, 0.45, 0.6, 0, 0.09, BEAM, 'b'); wall(g, [[u0, 0.45], [u1, 0.45], [u1, top], [u0, top]]);
    if (corners) for (const u of [u0 + 0.11, u1 - 0.11]) beam(g, [u, 0.5], [u, top], 0.22);
  };
  const four = (u: number, w: number, half: number) => [f.u, f.w].flatMap((d) => [1, -1].map((k) => { const o = f.p(u, 0, w), n: V3 = [d[0] * k, 0, d[2] * k]; return new Frame([o[0] + n[0] * half, o[1], o[2] + n[2] * half], [n[2], 0, -n[0]], [0, 1, 0]); }));
  /** Glass in a broad white frame, cut into small panes; `round`: with half a circle on top. */
  const window = (g: Frame, u: number, v: number, wide: number, high: number, parts: number, round = false) => {
    const a = wide / 2, arc = (r: number, k = 12): P2[] => Array.from({ length: k + 1 }, (_, j): P2 => [u + Math.cos((j / k) * Math.PI) * r, v + high + Math.sin((j / k) * Math.PI) * r]), top = round ? arc(a) : [[u + a, v + high], [u - a, v + high]] as P2[];
    const rim = round ? arc(a + 0.15) : [[u + a + 0.15, v + high + 0.15], [u - a - 0.15, v + high + 0.15]] as P2[];
    plain.poly(([[u - a - 0.15, v - 0.15], [u + a + 0.15, v - 0.15], ...rim] as P2[]).map(([x, y]) => g.p(x, y, 0.045)), g.w, [[0, 0], [1, 0], ...rim], WHITE);
    glass.poly(([[u - a, v], [u + a, v], ...top] as P2[]).map(([x, y]) => g.p(x, y, 0.055)), g.w, ([[u - a, v], [u + a, v], ...top] as P2[]).map(([x, y]): P2 => [0.0625 + ((x - u) / wide) * 0.095, 0.52 + ((y - v) / (high + (round ? a : 0))) * 0.44]), [1, 1, 1]);
    const all = high + (round ? a : 0), step = wide / parts;
    for (let k = 1; k < parts; k++) { const x = u - a + step * k, y = v + high + (round ? Math.sqrt(Math.max(0, a * a - (x - u) ** 2)) : 0); box(plain, g, x - 0.022, x + 0.022, v, y, 0.05, 0.075, WHITE, 'btd'); }
    for (let y = step; y < all - 0.1; y += step) { const half = y > high ? Math.sqrt(Math.max(0, a * a - (y - high) ** 2)) : a; box(plain, g, u - half, u + half, v + y - 0.016, v + y + 0.016, 0.05, 0.072, WHITE, 'blr'); }
    box(plain, g, u - a - 0.2, u + a + 0.2, v - 0.22, v - 0.14, 0, 0.12, WHITE, 'b');
  };
  const slope = (pts: V3[], n: V3, c: RGB) => {
    const l = Math.hypot(...n), up: V3 = [n[0] / l, n[1] / l, n[2] / l], uv = pts.map((_, i): P2 => [i % 2, i >> 1]);
    plain.poly(pts, up, uv, c); plain.poly([...pts].reverse().map((p): V3 => [p[0], p[1] - 0.12, p[2]]), [-up[0], -up[1], -up[2]], uv, mul(BEAM, 0.8));
  };
  /** Four slopes from a square to a smaller one above it. */
  const spire = (u: number, w: number, r0: number, y0: number, r1: number, y1: number, c: RGB) => {
    const k = Math.atan2(r0 - r1, y1 - y0);
    for (const g of four(u, w, 0)) { plain.poly([g.p(-r0, y0, r0), g.p(r0, y0, r0), g.p(r1, y1, r1), g.p(-r1, y1, r1)], [g.w[0] * Math.cos(k), Math.sin(k), g.w[2] * Math.cos(k)], [[0, 0], [1, 0], [1, 1], [0, 1]], c); for (const s of [-1, 1]) if (r0 > 0.8) tube(plain, [g.p(s * r0 * 0.33, y0, r0 + 0.01), g.p(s * r1 * 0.33, y1, r1 + 0.01)], 0.02, 3, mul(c, 0.86)); }
  };

  // ---------------------------------------------------------------- the two towers
  const W = 7.79, T = 2.15, TOP = 9.4;
  for (const k of [-1, 1]) {
    const u = k * (W - T), w = -T;
    for (const g of four(u, w, T)) {
      side(g, -T, T, TOP); const front = g.w[0] * f.w[0] + g.w[2] * f.w[2] > 0.9, a = T - 0.11;
      for (const y of [3.35, 4.35, 7.0, 8.0, 9.3]) beam(g, [-T, y], [T, y]);
      beam(g, [0, 3.35], [0, 4.35]); beam(g, [0, 7], [0, 8]); for (const [p, q] of [[-a, 0], [0, a]] as const) { crossed(g, p, q, 3.35, 4.35); crossed(g, p, q, 7, 8); }
      if (front) window(g, 0, 1.35, 0.95, 1.5, 3); window(g, 0, 4.85, 0.85, 1.65, 3);
      box(plain, g, -T - 0.28, T + 0.28, TOP, TOP + 0.16, -0.4, 0.3, BEAM, 'b');
    }
    const B = T - 0.3, HEAD = 13.1;
    for (const g of four(u, w, B)) {
      wall(g, [[-B, TOP + 0.1], [B, TOP + 0.1], [B, HEAD], [-B, HEAD]]); for (const x of [-B + 0.11, B - 0.11]) beam(g, [x, TOP + 0.1], [x, HEAD], 0.22); for (const y of [TOP + 0.75, HEAD - 0.1]) beam(g, [-B, y], [B, y]);
      crossed(g, -B + 0.2, 0, TOP + 0.16, TOP + 0.75); crossed(g, 0, B - 0.2, TOP + 0.16, TOP + 0.75);
      // Slats under a round arch, where the bells are.
      const arc = Array.from({ length: 11 }, (_, j): P2 => [Math.cos((j / 10) * Math.PI) * 0.72, 11.9 + Math.sin((j / 10) * Math.PI) * 0.72]);
      plain.poly(([[-0.86, 10.4], [0.86, 10.4], ...arc.map(([x, y]): P2 => [x * 1.2, 11.9 + (y - 11.9) * 1.2])] as P2[]).map(([x, y]) => g.p(x, y, 0.045)), g.w, [[0, 0], [1, 0], ...arc], WHITE);
      plain.poly(([[-0.72, 10.52], [0.72, 10.52], ...arc] as P2[]).map(([x, y]) => g.p(x, y, 0.055)), g.w, [[0, 0], [1, 0], ...arc], mul(BEAM, 0.55));
      for (let y = 10.6; y < 12.5; y += 0.17) { const half = y > 11.9 ? Math.sqrt(Math.max(0.01, 0.52 - (y - 11.9) ** 2)) : 0.72; box(plain, g, -half, half, y, y + 0.08, 0.05, 0.1, mul(BEAM, 1.35), 'blr'); }
      box(plain, g, -B - 0.34, B + 0.34, HEAD, HEAD + 0.14, -0.6, 0.36, BEAM, 'b');
    }
    spire(u, w, B + 0.42, HEAD + 0.1, 1.45, HEAD + 0.95, SPIRE); spire(u, w, 1.45, HEAD + 0.95, 0.42, HEAD + 6.1, SPIRE);
    for (const g of four(u, w, 0)) { // a small round window low on each side of the spire, under a little hood
      const at = 1.24, y = HEAD + 1.9, ring = (r: number) => Array.from({ length: 12 }, (_, j): V3 => g.p(Math.cos((j / 12) * 6.2832) * r, y + Math.sin((j / 12) * 6.2832) * r, at + 0.1 + (r < 0.3 ? 0.01 : 0)));
      tube(plain, [g.p(0, y, at - 0.4), g.p(0, y, at + 0.09)], 0.4, 12, SPIRE); plain.poly(ring(0.4), g.w, ring(0.4).map((): P2 => [0, 0]), WHITE); plain.poly(ring(0.27), g.w, ring(0.27).map((): P2 => [0, 0]), DARK_);
    }
    // The lantern, its cap, a ball and a cross.
    const L = HEAD + 6.1; spire(u, w, 0.58, L, 0.58, L + 0.12, BEAM); for (const g of four(u, w, 0.36)) { wall(g, [[-0.36, L], [0.36, L], [0.36, L + 1.25], [-0.36, L + 1.25]]); box(plain, g, -0.17, 0.17, L + 0.3, L + 1.02, 0, 0.012, DARK_, 'b'); }
    spire(u, w, 0.56, L + 1.22, 0.05, L + 2.7, SPIRE);
    const c = new Frame(f.p(u, L + 2.6, w), f.u, f.v); tube(plain, [c.p(0, 0, 0), c.p(0, 0.12, 0), c.p(0, 0.28, 0), c.p(0, 0.44, 0), c.p(0, 0.5, 0)], [0.03, 0.15, 0.2, 0.14, 0.03], 9, BRIGHT, true);
    box(plain, c, -0.035, 0.035, 0.45, 1.95, -0.025, 0.025, DARK_); box(plain, c, -0.42, 0.42, 1.35, 1.42, -0.025, 0.025, DARK_);
  }

  // ---------------------------------------------------------------- the nave, and its gable between the towers
  const EAVES = 5.1, RIDGE = 12, END = -27.4, fall = (RIDGE - EAVES) / W, on = (u: number) => RIDGE - Math.abs(u) * fall, IN = W - 2 * T;
  const m = f.at(0, 0, -0.7), high = on(IN);
  side(m, -IN, IN, high, false); wall(m, [[-IN, high], [IN, high], [0, RIDGE]]);
  for (const y of [4.05, 7.75]) beam(m, [-IN, y], [IN, y]); beam(m, [-IN, high], [IN, high]); for (const s of [-1, 1]) { beam(m, [s * IN * 0.62, high], [s * IN * 0.62, on(IN * 0.62) - 0.1]); beam(m, [s * IN * 0.62, 7.75], [s * IN * 0.62, high]); crossed(m, Math.min(s * IN, s * IN * 0.62), Math.max(s * IN, s * IN * 0.62), 7.75, high); beam(m, [s * IN, high - 0.12], [0, RIDGE - 0.14], 0.24, BEAM, 0.1); }
  beam(m, [-0.75, high], [-0.75, on(0.75) - 0.12]); beam(m, [0.75, high], [0.75, on(0.75) - 0.12]);
  window(m, 0, 9.5, 0.85, 0.85, 2); // the small square one in the gable
  { // The large one over the door: half a wheel.
    const R = 1.85, y = 5.1, arc = (r: number) => Array.from({ length: 19 }, (_, j): P2 => [Math.cos((j / 18) * Math.PI) * r, y + Math.sin((j / 18) * Math.PI) * r]);
    plain.poly([m.p(-R - 0.2, y - 0.18, 0.045), m.p(R + 0.2, y - 0.18, 0.045), ...arc(R + 0.2).map(([a, b]) => m.p(a, b, 0.045))], m.w, [[0, 0], [1, 0], ...arc(1)], WHITE);
    glass.poly(arc(R).map(([a, b]) => m.p(a, b, 0.055)), m.w, arc(R).map(([a, b]): P2 => [0.0625 + a * 0.026, 0.54 + (b - y) * 0.2]), [1, 1, 1]);
    for (let j = 1; j < 8; j++) { const a = (j / 8) * Math.PI; tube(plain, [m.p(Math.cos(a) * 0.5, y + Math.sin(a) * 0.5, 0.06), m.p(Math.cos(a) * R, y + Math.sin(a) * R, 0.06)], 0.022, 4, WHITE); }
    for (const r of [0.5, 1.2]) tube(plain, arc(r).map(([a, b]) => m.p(a, b, 0.06)), 0.022, 4, WHITE);
  }
  box(plain, m, -1.2, 1.2, 0.45, 3.5, 0, 0.09, BEAM, 'b'); // two panelled wings, glass over them, and steps
  for (const s of [-1, 1]) { box(plain, m, s > 0 ? 0.03 : -1, s > 0 ? 1 : -0.03, 0.5, 2.75, 0.09, 0.11, hex('#6b4630'), 'b'); for (const y of [0.65, 1.35, 2.05]) box(plain, m, s * 0.52 - 0.34, s * 0.52 + 0.34, y, y + 0.55, 0.11, 0.135, hex('#7d5539'), 'b'); }
  rect(glass, m, -1, 1, 2.85, 3.35, 0.1, [1, 1, 1], [0.01, 0.6, 0.115, 0.7]);
  [[2.6, 2.4], [2.2, 1.95], [1.8, 1.5]].forEach(([wide, out], j) => box(stone, m, -wide!, wide!, -0.8, 0.14 + j * 0.15, 0, out!, STONE));
  for (const s of [-1, 1]) {
    const n: V3 = [f.u[0] * s * fall, 1, f.u[2] * s * fall], turn = (p: V3[]) => (s > 0 ? p : p.reverse());
    for (const [u, w0, w1] of [[IN, -0.35, -2 * T], [W + 0.5, -2 * T, END - 0.4]] as const) slope(turn([f.p(s * u, on(u), w0), f.p(s * u, on(u), w1), f.p(0, RIDGE, w1), f.p(0, RIDGE, w0)]), n, SHEET);
    for (let w = -4.8; w > END; w -= 0.6) tube(plain, [f.p(s * (W + 0.49), on(W + 0.49) + 0.02, w), f.p(0, RIDGE + 0.02, w)], 0.018, 3, SEAM);
    const g = new Frame(f.p(s * W, 0, 0), [-f.w[0] * s, 0, -f.w[2] * s], [0, 1, 0]), to = (w: number) => -w * s, long = (w0: number, w1: number, fr: Frame, top: number) => side(fr, Math.min(to(w0), to(w1)), Math.max(to(w0), to(w1)), top);
    long(-2 * T, END, g, EAVES); beam(g, [to(-2 * T), EAVES - 0.12], [to(END), EAVES - 0.12], 0.24);
    for (const w of [-6.6, -10.2, -13.8, -17.4]) window(g, to(w), 1.7, 1.25, 2.75, 4);
    // The low annexe beside the nave, and the room beside the altar.
    const a0 = s > 0 ? -19.4 : -20.5, OUT = s > 0 ? 10.98 : 10.48, q = new Frame(f.p(s * OUT, 0, 0), g.u, g.v), LOW = 2.9;
    long(a0, END, q, LOW); window(q, to(a0 - 2.2), 1.15, 0.9, 1.3, 3); window(q, to(a0 - 5.4), 1.15, 0.9, 1.3, 3);
    for (const [w, d] of [[a0, 1], [END - 0.2, -1]] as const) { const c = new Frame(f.p((s * (W + OUT)) / 2, 0, w), [f.u[0] * d, 0, f.u[2] * d], [0, 1, 0]), x = (OUT - W) / 2; side(c, -x, x, LOW); const near = -s * d * x; wall(c, near > 0 ? [[-x, LOW], [x, LOW], [x, LOW + 1.5]] : [[-x, LOW], [x, LOW], [-x, LOW + 1.5]]); if (d > 0) { box(plain, c, -0.55, 0.55, 0.45, 2.5, 0, 0.08, BEAM, 'b'); box(plain, c, -0.43, 0.43, 0.5, 2.4, 0.08, 0.1, hex('#6b4630'), 'b'); } }
    slope(turn([f.p(s * (OUT + 0.35), LOW - 0.12, a0 + 0.35), f.p(s * (OUT + 0.35), LOW - 0.12, END - 0.5), f.p(s * W, LOW + 1.65, END - 0.5), f.p(s * W, LOW + 1.65, a0 + 0.35)]), [f.u[0] * s * 0.5, 1, f.u[2] * s * 0.5], SHEET);
    const S = s > 0 ? 9.25 : 8.87, A = s > 0 ? 5.02 : 4.07, r = new Frame(f.p(s * S, 0, 0), g.u, g.v);
    long(END, -31.9, r, LOW); window(r, to(-29.7), 1.15, 0.9, 1.3, 3); const e = new Frame(f.p((s * (S + A)) / 2, 0, -31.9), [-f.u[0], 0, -f.u[2]], [0, 1, 0]); side(e, -(S - A) / 2, (S - A) / 2, LOW); window(e, 0, 1.15, 0.9, 1.3, 3);
    slope(turn([f.p(s * (S + 0.35), LOW - 0.12, END), f.p(s * (S + 0.35), LOW - 0.12, -32.2), f.p(s * A, LOW + 1.5, -32.2), f.p(s * A, LOW + 1.5, END)]), [f.u[0] * s * 0.42, 1, f.u[2] * s * 0.42], SHEET);
    const x = new Frame(f.p(s * A, 0, 0), g.u, g.v); long(END, -35.38, x, EAVES); beam(x, [to(END), EAVES - 0.12], [to(-35.38), EAVES - 0.12], 0.24); window(x, to(-33.7), 1.7, 1.1, 2.6, 4);
  }
  // The altar end: lower and narrower, its roof falling to three sides.
  const back = new Frame(f.p(0.475, 0, -35.38), [-f.u[0], 0, -f.u[2]], [0, 1, 0]), H = 4.545, far = new Frame(f.p(0, 0, END), [-f.u[0], 0, -f.u[2]], [0, 1, 0]);
  side(back, -H, H, EAVES); beam(back, [-H, EAVES - 0.12], [H, EAVES - 0.12], 0.24); side(far, -W, W, EAVES); wall(far, [[-W, EAVES], [W, EAVES], [0, RIDGE]]); for (const s of [-1, 1]) beam(far, [s * W, EAVES], [0, RIDGE - 0.14], 0.24, BEAM, 0.1);
  for (const s of [-1, 1]) { const pts = [back.p(-s * (H + 0.4), EAVES - 0.2, -8.3), back.p(-s * (H + 0.4), EAVES - 0.2, 0.4), back.p(0, 8.7, -3.6), back.p(0, 8.7, -8.3)]; slope(s > 0 ? pts : pts.reverse(), [f.u[0] * s * 0.76, 1, f.u[2] * s * 0.76], SHEET); }
  slope([back.p(-H - 0.4, EAVES - 0.2, 0.4), back.p(H + 0.4, EAVES - 0.2, 0.4), back.p(0, 8.7, -3.6)], [back.w[0] * 0.92, 1, back.w[2] * 0.92], SHEET);
}
