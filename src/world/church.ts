/** The wooden church of Bagotoji, measured by eye: two towers with tin spires beside a round gable, a nave with a chapel on each side, and a lower altar end. */
import { box, Frame, hex, rect, tube, type Buf, type P2, type RGB } from './buildings';
import { mul, type V3 } from './fences';

const OCHRE = hex('#e2a24a'), BASE = hex('#cf8f3f'), BROWN = hex('#6f4435'), PALE = hex('#e6e4db'), TIN = hex('#a9adad'), BRIGHT = hex('#c3c8ca'), RUST = hex('#978a77'), STONE = hex('#8a867c'), DARK = hex('#242628'), DOOR = hex('#7c4f28');

/** `f` stands in the middle of the front, at the ground, and looks at the road. Behind the front the depth counts below nought. */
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
