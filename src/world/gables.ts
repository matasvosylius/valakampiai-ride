/** A house of several wings whose roof was noted as a gable: one over the biggest part of it, and one of its own over each wing. */
type P2 = [number, number]; // east, north
interface Rect { cx: number; cy: number; ax: number; ay: number; la: number; lb: number }

/** A part of the house with its ridge along `ax`, `ay`. `ends`: is there a wall under the gable at the far end against that way, and at the one along it, or does the roof run into another one there. */
export interface Gable extends Rect {
  pitch: number;
  /** Metres its walls are higher than the others, as those of a dormer are. */
  lift: number;
  ends: [boolean, boolean];
  /** Metres each end stands out from the biggest part. */
  out: [number, number];
}

const turned = (q: Rect): Rect => ({ ...q, ax: -q.ay, ay: q.ax, la: q.lb, lb: q.la });
/** How far a place lies outside a rectangle; less than 0 inside. */
const beyond = (q: Rect, e: number, n: number) => Math.max(Math.abs((e - q.cx) * q.ax + (n - q.cy) * q.ay) - q.la, Math.abs((n - q.cy) * q.ax - (e - q.cx) * q.ay) - q.lb);

/** The biggest part. Its ridge runs lengthwise, unless somebody noted which way it runs (`turn`): then as that of the whole outline `whole`. */
export function mainGable(parts: readonly Rect[], whole: Rect, turn: boolean | undefined): Rect {
  const q = parts[0]!;
  return turn !== undefined && Math.abs(q.ax * whole.ax + q.ay * whole.ay) < 0.7 ? turned(q) : q;
}

/** All of them, the main one first. `raise`: a narrow wing of a house with rooms under the roof is a wide dormer, so its walls go up until there is room for a window. */
export function gablesOf(main: Rect, others: readonly Rect[], pitch: number, raise: boolean, within: (e: number, n: number) => boolean): Gable[] {
  const rise = main.lb * pitch, all: Gable[] = [{ ...main, pitch, lift: 0, ends: [true, true], out: [0, 0] }];
  // Each part points to where it stands out most, and one in the middle the other way too.
  const ways = others.map((q) => {
    const four = [q, turned(q)].flatMap((r) => [1, -1].map((s) => ({ q, ax: r.ax * s, ay: r.ay * s, long: r.la, half: r.lb, out: beyond(main, q.cx + r.ax * s * r.la, q.cy + r.ay * s * r.la) })));
    const w = four.reduce((m, o) => (o.out > m.out + 1e-6 ? o : m)); return [w, four.find((o) => o.ax * w.ax + o.ay * w.ay < -0.99)!].filter((o) => o.out > 0.6);
  });
  type Way = (typeof ways)[number][number];
  /** Two parts that end in the same wall, or nearly: only the wider one has a roof there. */
  const hidden = (o: Way) => ways.flat().some((m) => m.q !== o.q && m.half > o.half && m.ax * o.ax + m.ay * o.ay > 0.9 && o.out < m.out + 0.5 && Math.abs((o.q.cy - m.q.cy) * m.ax - (o.q.cx - m.q.cx) * m.ay) + o.half < m.half + 0.4);
  for (const way of ways) {
    const [w, back] = way.filter((o) => !hidden(o)); if (!w) continue;
    const { q } = w, across = w.ay * main.ax - w.ax * main.ay, along = w.ax * main.ax + w.ay * main.ay, steep = Math.min(pitch, (rise * 0.97) / w.half), sideways = Math.abs(across) >= 0.5;
    const lift = raise && sideways && w.half < main.lb ? Math.min(1.5, rise * 0.97 - w.half * steep) : 0, g = { ax: w.ax, ay: w.ay, lb: w.half, pitch: steep, lift: lift > 0.3 ? lift : 0, out: [back?.out ?? 0, w.out] as [number, number] };
    if (sideways && back) { all.push({ ...g, cx: q.cx, cy: q.cy, la: w.long, ends: [true, true] }); continue; }
    // Its ridge goes on as far as that of the main roof, or, where the wing makes the house longer, up to its gable; but never over a place without a house.
    const e = q.cx + w.ax * w.long, n = q.cy + w.ay * w.long, u = Math.abs((e - main.cx) * main.ax + (n - main.cy) * main.ay), v = Math.abs((n - main.cy) * main.ax - (e - main.cx) * main.ay);
    const far = sideways ? v / Math.abs(across) : (u - main.la + w.half * Math.abs(across)) / Math.abs(along) + 0.4, side = Math.max(0, w.half - 0.5);
    let t = 0.5;
    while (t < far && [-side, 0, side].every((k) => within(e - w.ax * t - w.ay * k, n - w.ay * t + w.ax * k))) t += 0.25;
    const open = t < far && beyond(main, e - w.ax * t, n - w.ay * t) > 0, la = Math.min(t, far) / 2;
    all.push({ ...g, cx: e - w.ax * la, cy: n - w.ay * la, la, ends: [open, true] });
  }
  return all;
}

/** Height of the highest of their roofs over a place, above the top of the walls; less than 0 beside them all. */
export function roofOver(all: readonly Gable[], e: number, n: number): number {
  return all.reduce((m, g) => {
    const v = Math.abs((n - g.cy) * g.ax - (e - g.cx) * g.ay);
    return Math.abs((e - g.cx) * g.ax + (n - g.cy) * g.ay) < g.la + 0.3 && v < g.lb + 0.4 ? Math.max(m, g.lift + (g.lb - v) * g.pitch) : m;
  }, -1);
}

/** The gables whose end, or whose raised side, is the wall from `a` to `b`: where each lies along that wall, and how high it makes it. `from`, `to`: metres across the ridge at both ends of the wall. */
export interface OnWall { g: Gable; main: boolean; side: boolean; end: 0 | 1; from: number; to: number }
export function onWall(all: readonly Gable[], a: P2, b: P2): OnWall[] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dn = (b[1] - a[1]) / L, e = (a[0] + b[0]) / 2, n = (a[1] + b[1]) / 2;
  return all.flatMap((g, i): OnWall[] => {
    const along = dx * g.ax + dn * g.ay, u = (e - g.cx) * g.ax + (n - g.cy) * g.ay, v = (q: P2) => (q[1] - g.cy) * g.ax - (q[0] - g.cx) * g.ay, from = v(a), to = v(b), end = u > 0 ? 1 : 0;
    if (Math.abs(along) < 0.25 && g.ends[end] && Math.abs(Math.abs(u) - g.la) < 0.6 && Math.min(g.lb, Math.max(from, to)) - Math.max(-g.lb, Math.min(from, to)) > 0.3) return [{ g, main: !i, side: false, end, from, to }];
    if (g.lift && Math.abs(along) > 0.97 && Math.abs(Math.abs(v([e, n])) - g.lb) < 0.6 && Math.abs(u) < g.la && beyond(all[0]!, e, n) > 0.2) return [{ g, main: false, side: true, end, from, to }];
    return [];
  });
}
