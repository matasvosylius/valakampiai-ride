/** Kerbs, raised pavements and painted lines on the side streets, car parks and the loop itself. */
import * as THREE from 'three';
import { Buf, Frame, box, canvas, canvasTexture, hex, seeded, tube, type RGB } from './buildings';
import { raiseBridge } from './bridge';
import { raiseDecks } from './decks';
import type { WorldData } from './data';
import type { Environment } from './environment';
import { KERB_H, KERB_W, slabs } from './footing';
import { groundMaterial, type Surface } from './ground';
import { NOISE } from './noise.glsl';
import { Pieces } from './pieces';
import { trunk, woodenPole } from './poles';
import { small, texture } from './textures';
import { pause } from './thrift';
import type { WorldPart } from './types';

type P2 = [number, number]; // east, north
type V3 = [number, number, number];

/** How much of its height a kerb keeps at a place: 1 nearly everywhere, less where it is let into the ground for people and drives to cross. */
export function kerbHeight(drops: [number, number, number][] = []): (e: number, n: number) => number {
  const by = new Map<number, [number, number, number][]>(), key = (e: number, n: number) => Math.floor(e / 8) * 100003 + Math.floor(n / 8);
  for (const d of drops) for (const x of [-8, 0, 8]) for (const y of [-8, 0, 8]) { const k = key(d[0] + x, d[1] + y), list = by.get(k); if (list) list.push(d); else by.set(k, [d]); }
  return (e, n) => {
    let least = 1;
    for (const [a, b, half] of by.get(key(e, n)) ?? []) { const t = Math.min(1, Math.max(0, (Math.hypot(a - e, b - n) - half) / 1.1)); least = Math.min(least, 0.12 + 0.88 * t * t * (3 - 2 * t)); }
    return least;
  };
}

/** Points along a line no further apart than `step`. */
export function resample(p: P2[], step: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!, b = p[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  out.push(p[p.length - 1]!);
  return out;
}

export async function buildStreets(env: Environment, data: WorldData, surface: Surface): Promise<WorldPart> {
  const { info } = data.paving, { route } = data, pieces = new Pieces('streets', data.route), { object } = pieces;
  /** Small differences go by the place, so that two maps with the same road have the same ones. */
  const diceAt = (e: number, n: number) => seeded(Math.round(e * 13 + n * 7) + 300007);
  object.name = 'streets';

  // ---------------------------------------------------------------- kerb stones
  const kerbs = new Buf(), bank = new Buf(); // the bank is the earth heaped against the back of the stones
  const high = kerbHeight(info.drops), faces = small() ? [0, 2] : [0, 1, 2, 3]; // where memory is short, without the rounded edge and the back, which is in the earth
  for (const line of info.kerbs) {
    const pts = resample(line, 1);
    if (pts.length < 2) continue;
    const at = (i: number) => pts[Math.min(pts.length - 1, Math.max(0, i))]!;
    const normal = pts.map((_, i): P2 => {
      const a = at(i - 1), b = at(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    // The stone stands on the far side of the edge from the asphalt.
    let vote = 0;
    pts.forEach((p, i) => { const n = normal[i]!; vote += data.paving.asphaltGap(p[0] + n[0] * 0.6, p[1] + n[1] * 0.6) - data.paving.asphaltGap(p[0] - n[0] * 0.6, p[1] - n[1] * 0.6); });
    const side = vote >= 0 ? 1 : -1;
    const prof = [[-0.01, -0.22], [0, KERB_H - 0.02], [0.02, KERB_H], [KERB_W, KERB_H], [KERB_W + 0.01, -0.25]] as const;
    const rows = pts.map((p, i) => {
      const n = normal[i]!, y = surface.at(p[0] - n[0] * side * 0.12, p[1] - n[1] * side * 0.12), low = KERB_H * (1 - high(p[0], p[1]));
      return prof.map(([o, h]): V3 => [p[0] + n[0] * side * o, y + h - low, -(p[1] + n[1] * side * o)]);
    });
    const slope = pts.map((p, i) => {
      const n = normal[i]!, top = rows[i]![3]![1];
      return ([[KERB_W - 0.01, -0.015], [KERB_W + 0.35, -0.03], [KERB_W + 1.3, 0]] as const).map(([o, h], k): V3 => {
        const e = p[0] + n[0] * side * o, q = p[1] + n[1] * side * o, g = surface.at(e, q);
        return [e, k === 2 ? Math.min(g - 0.03, top) : top + h, -q];
      });
    });
    let run = 0;
    for (let i = 0; i + 1 < rows.length; i++) {
      const A = rows[i]!, B = rows[i + 1]!, n = normal[i]!, len = Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
      const t = 0.86 + diceAt(pts[i]![0], pts[i]![1])() * 0.24, c: RGB = [t, t * 0.985, t * 0.95];
      for (const k of faces) {
        const nx = n[0] * side, nn = n[1] * side;
        const nor: V3 = k === 0 ? [-nx, 0.05, nn] : k === 1 ? [-nx * 0.7, 0.7, nn * 0.7] : k === 2 ? [0, 1, 0] : [nx, 0, -nn];
        const to = faces.length < 4 && !k ? 2 : k + 1, quad: V3[] = [A[k]!, B[k]!, B[to]!, A[to]!], uv: P2[] = [[run, k * 0.2], [run + len, k * 0.2], [run + len, k * 0.2 + 0.15], [run, k * 0.2 + 0.15]];
        if (side < 0) { quad.reverse(); uv.reverse(); }
        kerbs.poly(quad, nor, uv, c);
      }
      for (let k = 0; k < 2; k++) {
        const a = slope[i]!, b = slope[i + 1]!, quad: V3[] = [a[k]!, b[k]!, b[k + 1]!, a[k + 1]!], uv: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
        // Where two kerbs face each other across a narrow island, or paving follows, there is no room for a bank.
        if ([b[k + 1]!, a[k + 1]!].some((v) => data.paving.asphaltGap(v[0], -v[2]) < 0.1)) break;
        // Pieces of paving lie right behind the stones there and would have the bank stick out of them.
        if (info.paved && [b[k + 1]!, a[k + 1]!].every((v) => data.paving.gap(v[0], -v[2]) < -0.15)) break;
        if (side < 0) quad.reverse();
        bank.poly(quad, [0, 1, 0], uv, [1, 1, 1]);
      }
      run += len;
    }
  }

  await pause();
  // ---------------------------------------------------------------- raised pavements beside the loop
  const walk = new Buf(), tarred = new Buf();
  for (const [s0, s1, side, w0, w1 = w0, soft] of info.pavements) {
    if (soft === 2) continue;
    const into = soft ? tarred : walk;
    const row = (s: number) => {
      const w = w0 + ((w1 - w0) * (s - s0)) / (s1 - s0), cols = slabs(w);
      const p = route.at(s), hw = data.roadHalfAt(s, side), y = p.z - hw * 0.018 + KERB_H;
      const open = data.paving.asphaltGap(p.x - p.dn * side * (hw + 0.9), p.n + p.dx * side * (hw + 0.9)) < 0.35; // a driveway crosses here
      return { open, y, cols, v: [...cols, w].map((o, i): V3 => { const e = p.x - p.dn * side * (hw + o), n = p.n + p.dx * side * (hw + o); return [e, Math.max(y - 0.008, i ? surface.at(e, n) + 0.03 : -1e3) + (i === cols.length ? -0.4 : 0), -n]; }), out: [-p.dn * side, p.dx * side] as P2 };
    };
    let a = row(s0);
    for (let s = s0; s < s1; s++) {
      const b = row(s + 1);
      if (!a.open && !b.open) for (let k = 0; k < a.cols.length; k++) {
        const quad: V3[] = [a.v[k]!, b.v[k]!, b.v[k + 1]!, a.v[k + 1]!], u0 = a.cols[k]!, u1 = a.cols[k + 1] ?? u0 + 0.4, uv: P2[] = [[u0, s], [u0, s + 1], [u1, s + 1], [u1, s]];
        if (side > 0) { /* already anticlockwise from above */ } else { quad.reverse(); uv.reverse(); }
        into.poly(quad, k < a.cols.length - 1 ? [0, 1, 0] : [a.out[0], 0, -a.out[1]], uv, [1, 1, 1]);
      }
      a = b;
    }
  }

  await pause();
  // Corners and other places away from the loop: level with the kerb by the asphalt, rising a little away from it.
  const top = ([e, n, ee, en]: [number, number, number, number]) => Math.max(surface.at(ee, en) + KERB_H - 0.008 + 0.012 * Math.min(4, Math.hypot(e - ee, n - en)), surface.at(e, n) + 0.03);
  for (const { turn, m, rim } of info.aprons) {
    const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const uvOf = (e: number, n: number): P2 => [e * s + n * c, e * c - n * s];
    for (const piece of m) for (const tri of THREE.ShapeUtils.triangulateShape(piece.map(([e, n]) => new THREE.Vector2(e, n)), [])) {
      const v = tri.map((k) => piece[k]!);
      walk.poly(v.map((q): V3 => [q[0], top(q), -q[1]]), [0, 1, 0], v.map((q) => uvOf(q[0], q[1])), [1, 1, 1]);
    }
    for (const line of rim) for (let k = 0; k + 1 < line.length; k++) {
      const p = line[k]!, q = line[k + 1]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, y0 = top(p), y1 = top(q);
      // Whichever way round the line runs, the face looks away from the asphalt.
      let nx = (q[1] - p[1]) / l, nn = -(q[0] - p[0]) / l;
      const flip = nx * (p[0] - p[2]) + nn * (p[1] - p[3]) < 0;
      if (flip) { nx = -nx; nn = -nn; }
      const quad: V3[] = [[p[0], y0 - 0.4, -p[1]], [q[0], y1 - 0.4, -q[1]], [q[0], y1, -q[1]], [p[0], y0, -p[1]]], uv: P2[] = [[0, 0], [l, 0], [l, 0.4], [0, 0.4]];
      if (flip) { quad.reverse(); uv.reverse(); }
      walk.poly(quad, [nx, 0, -nn], uv, [1, 1, 1]);
    }
  }

  for (const { w, p } of info.bands) {
    // The rows run across the strip, two slabs wide, and turn with the kerb.
    let run = 0;
    const row = p.map(([e, n, oe, on], k) => {
      if (k) run += Math.hypot(e + oe * w * 0.5 - p[k - 1]![0] - p[k - 1]![2] * w * 0.5, n + on * w * 0.5 - p[k - 1]![1] - p[k - 1]![3] * w * 0.5);
      const y = surface.at(e - oe * 0.12, n - on * 0.12) + KERB_H - 0.008;
      return { v: [KERB_W - 0.01, w, w].map((o, i): V3 => [e + oe * o, y + (i === 2 ? -0.4 : i ? 0.01 : 0), -(n + on * o)]), out: [oe, 0, -on] as V3, run };
    });
    for (let k = 0; k + 1 < row.length; k++) for (const i of [0, 1]) {
      const a = row[k]!, b = row[k + 1]!, quad: V3[] = [a.v[i]!, b.v[i]!, b.v[i + 1]!, a.v[i + 1]!], u0 = i ? w : KERB_W, u1 = i ? w + 0.4 : w, uv: P2[] = [[u0, a.run], [u0, b.run], [u1, b.run], [u1, a.run]];
      // Anticlockwise seen from above, whichever way the line runs.
      const [p0, p1, , p3] = quad as [V3, V3, V3, V3], turn = i ? (p1[0] - p0[0]) * a.out[2] - (p1[2] - p0[2]) * a.out[0] : (p1[0] - p0[0]) * (p3[2] - p0[2]) - (p1[2] - p0[2]) * (p3[0] - p0[0]);
      if (turn > 0) { quad.reverse(); uv.reverse(); }
      walk.poly(quad, i ? a.out : [0, 1, 0], uv, [1, 1, 1]);
    }
  }

  await pause();
  // ---------------------------------------------------------------- paint
  const paint = new Buf(), white: RGB = [1, 1, 1], yellow: RGB = [0.62, 0.45, 0.1], bright: RGB = [0.98, 0.76, 0.2], tyre: RGB = [0.1, 0.1, 0.2], worn: RGB = [0.42, 0.13, 0.09]; // old red paint of a cycle crossing
  /** A strip of paint from a to b, cut into short lengths so it follows the ground. */
  const strip = (a: P2, b: P2, w: number, height: (e: number, n: number) => number, tint = white) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.02) return;
    const dx = (b[0] - a[0]) / l, dn = (b[1] - a[1]) / l, n = Math.max(1, Math.ceil(l / 1.0));
    const v = (t: number, o: number): V3 => { const e = a[0] + dx * t - dn * o, q = a[1] + dn * t + dx * o; return [e, height(e, q), -q]; };
    for (let k = 0; k < n; k++) {
      const t0 = (l * k) / n, t1 = (l * (k + 1)) / n;
      paint.poly([v(t0, -w / 2), v(t1, -w / 2), v(t1, w / 2), v(t0, w / 2)], [0, 1, 0], [[t0, 0], [t1, 0], [t1, w], [t0, w]], tint);
    }
  };
  const lay = (e: number, n: number) => surface.at(e, n) + 0.012;
  for (const [e0, n0, e1, n1, w, tone] of info.lines) strip([e0, n0], [e1, n1], w, lay, tone === 2 ? tyre : tone === 3 ? bright : tone === 4 ? worn : tone ? yellow : white);
  for (const [e, n, x, y] of info.teeth) {
    const at = (t: number, o: number): V3 => { const a = e + x * t - y * o, b = n + y * t + x * o; return [a, lay(a, b), -b]; };
    paint.poly([at(0, -0.25), at(0.65, 0), at(0, 0.25)], [0, 1, 0], [[0, 0], [1, 0], [0, 1]], white);
  }
  /** Point on the loop, x metres right of centre. */
  const on = (s: number, x: number): P2 => { const p = route.at(s); return [p.x + p.dn * x, p.n - p.dx * x]; };
  for (const { s0, s1, x, w, dash } of info.lanes) {
    const [mark, gap] = dash ?? [2, 0];
    for (let s = s0; s < s1; s += mark + gap) for (let k = 0; k < mark; k++) if (s + k < s1) strip(on(s + k, x), on(Math.min(s1, s + mark, s + k + 1.002), x), w, lay);
  }
  // Where a lane gives way: a triangle 3 m long, thick at its foot.
  for (const [s, x, tip] of info.wedges) {
    const at = (t: number, o: number) => on(s + t * tip, x + o);
    strip(at(0, -0.62), at(0, 0.62), 0.42, lay);
    for (const k of [-0.55, 0.55]) strip(at(0.1, k), at(3, 0), 0.14, lay);
  }
  // Turn arrows: a 5 m stem and head, drawn pointing toward +t.
  for (const [s, x, dir, kind] of info.arrows) {
    const turn = kind === 'left' ? 1 : -1;
    const at = (t: number, o: number): V3 => { const [e, n] = on(s + t * dir, x - o * dir); return [e, lay(e, n), -n]; };
    const shape = (pts: P2[]) => { const p = pts.map(([t, o]) => at(t, o * turn)); if (turn < 0) p.reverse(); paint.poly(p, [0, 1, 0], p.map((): P2 => [0, 0]), white); };
    for (let t = 0; t < 3; t++) shape([[t, -0.075], [t + 1, -0.075], [t + 1, 0.075], [t, 0.075]]);
    shape([[2.2, 0.0], [3.0, 0.0], [3.0, 0.75], [2.6, 0.75]]);
    shape([[2.1, 0.75], [3.5, 0.75], [2.8, 1.45]]);
  }

  await pause();
  // ---------------------------------------------------------------- posts and poles
  const posts = new Buf(), red = hex('#b3221c'), pale = hex('#e4e2da'), black = hex('#17181a'), concrete = hex('#a29d92'), steel = hex('#6d7072'), glaze = hex('#5a3420');
  for (const [e, n] of info.bollards) {
    const rnd = diceAt(e, n), y = surface.at(e, n), lx = (rnd() - 0.5) * 0.05, ln = (rnd() - 0.5) * 0.05;
    const at = (h: number): V3 => [e + lx * h, y + h, -(n + ln * h)];
    for (const [a, b, c] of [[-0.2, 0.18, red], [0.18, 0.36, pale], [0.36, 0.54, red], [0.54, 0.72, pale], [0.72, 0.82, red]] as [number, number, RGB][]) tube(posts, [at(a), at(b)], 0.045, 10, c, b > 0.8);
  }
  const orange = hex('#d2401f');
  for (const [e, n] of info.flex) {
    const y = surface.at(e, n), at = (h: number): V3 => [e, y + h, -n];
    tube(posts, [at(-0.05), at(0.05)], 0.1, 12, black, true);
    for (const [a, b, c, r] of [[0.05, 0.44, orange, 0.042], [0.44, 0.52, pale, 0.044], [0.52, 0.6, orange, 0.042], [0.6, 0.68, pale, 0.044], [0.68, 0.78, orange, 0.042]] as [number, number, RGB, number][]) tube(posts, [at(a), at(b)], r, 10, c, b > 0.7);
  }
  for (const [e, n] of info.posts) {
    const hit = surface.locate(e, n), p = route.at(hit?.s ?? 0), y = surface.at(e, n), f = Frame.facing(e, n, y, -p.dx, -p.dn);
    box(posts, f, -0.06, 0.06, -0.2, 0.72, -0.04, 0.04, pale);
    box(posts, f, -0.062, 0.062, 0.72, 0.92, -0.042, 0.042, black);
    box(posts, f, -0.06, 0.06, 0.92, 1.0, -0.04, 0.04, pale);
    box(posts, f, -0.022, 0.022, 0.76, 0.88, 0.042, 0.046, (hit?.off ?? 0) > 0 ? pale : hex('#c4531d'));
  }
  for (const [e, n, high, colour = '#24272a'] of [...info.twins.map((q): [number, number, number, string?] => [...q, 9]), ...(info.masts ?? [])]) {
    const p = route.at(surface.locate(e, n)?.s ?? 0), f = Frame.facing(e, n, surface.at(e, n), p.dx, p.dn), dark = hex(colour);
    tube(posts, [f.p(0, -0.3, 0), f.p(0, 1.2, 0), f.p(0, 1.26, 0), f.p(0, high, 0)], [0.09, 0.09, 0.068, 0.045], 10, dark, true);
    for (const k of [-1, 1]) {
      tube(posts, [f.p(0, high - 0.3, 0), f.p(k * 0.5, high + 0.02, 0), f.p(k * 1.5, high + 0.12, 0)], 0.03, 7, dark);
      box(posts, f, k > 0 ? 1.4 : -2.05, k > 0 ? 2.05 : -1.4, high + 0.07, high + 0.15, -0.13, 0.13, dark);
      posts.poly([[-0.1, 1], [0.1, 1], [0.1, 0], [-0.1, 0]].map(([w, t]): V3 => f.p(k * (t ? 2.0 : 1.5), high + 0.066, w!)), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], hex('#d9d6c4'));
    }
  }
  const heads: V3[][] = info.poles.map(({ p: [e, n], strut, legs, kind, high = 9.2, wires: count = 4, lamp, colour }, i) => {
    const y = surface.at(e, n), to = info.poles[Math.min(info.poles.length - 1, i + 1)]!.p, from = info.poles[Math.max(0, i - 1)]!.p, wooden = kind === 'wood' || kind === 'stub';
    const f = Frame.facing(e, n, y, to[0] - from[0], to[1] - from[1]);
    if (wooden) return woodenPole(posts, f, { stub: kind === 'stub', high, count, seed: Math.round(e * 3 + n), ...(strut && { strut: [strut[0], surface.at(strut[0], strut[1]), -strut[1]] }), ...(legs && { legs }), ...(lamp !== undefined && { lamp }) });
    if (colour) trunk(posts, f.p(0, -0.4, 0), f.p(0, high, 0), 0.17, 0.1, hex(colour), seeded(Math.round(e * 3 + n)));
    else tube(posts, [f.p(0, -0.4, 0), f.p(0, high * 0.48, 0), f.p(0, high, 0)], [0.17, 0.135, 0.1], 8, concrete, true);
    const leg = (from: V3, to: V3) => { if (colour) trunk(posts, from, to, 0.14, 0.1, hex(colour), seeded(Math.round(e * 5 + n))); else tube(posts, [from, to], [0.14, 0.1], 8, concrete); };
    if (legs) leg(f.p(0, -0.3, 2.2), f.p(0, high * 0.86, 0.08));
    else if (strut) { const q = surface.at(strut[0], strut[1]); leg([strut[0], q - 0.3, -strut[1]], f.p(0, high * 0.8, 0)); }
    if (lamp !== undefined) {
      const a = (lamp * Math.PI) / 180, g = Frame.facing(e, n, y, Math.sin(a), Math.cos(a)), v = high - 0.75;
      tube(posts, [g.p(0, v - 0.5, 0.08), g.p(0, v, 0.32), g.p(0, v + 0.12, 1.45)], 0.026, 6, steel);
      box(posts, g, -0.12, 0.12, v + 0.07, v + 0.17, 1.4, 1.98, hex('#8a8d8c'));
    }
    // Four bare wires on a crossbar, or the newer kind, all of them twisted into one.
    if (count < 2) return [f.p(0, high - 0.32, -0.12)];
    box(posts, f, -0.75, 0.75, high - 0.48, high - 0.4, -0.14, -0.06, steel);
    return (count === 2 ? [-0.55, 0.55] : count === 3 ? [-0.68, 0, 0.68] : [-0.68, -0.25, 0.25, 0.68]).map((u) => { tube(posts, [f.p(u, high - 0.4, -0.1), f.p(u, high - 0.24, -0.1)], [0.045, 0.03], 7, glaze, true); return f.p(u, high - 0.24, -0.1); });
  });
  await pause();
  const wires = new Buf(), SWALLOW = hex('#1b2338'), BREAST = hex('#e2dccd');
  for (const [a, b] of info.wires) heads[a]!.forEach((A, k, all) => {
    const B = heads[b]![Math.min(k, heads[b]!.length - 1)]!, l = Math.hypot(B[0] - A[0], B[2] - A[2]);
    // Out in the country swallows sit on the topmost one here and there.
    if (data.long && !k && (a * 7919) % 5 === 0) for (let i = 0, n = 3 + (a % 6), t = 0.2 + (a % 7) * 0.05; i < n; i++, t += (0.16 + ((a * 31 + i * 17) % 10) * 0.05) / l) {
      const x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t - l * 0.1 * t * (1 - t), z = A[2] + (B[2] - A[2]) * t, w = (i % 3 ? 1 : -1) / l, u = -(B[2] - A[2]) * w, v = (B[0] - A[0]) * w;
      tube(wires, [[x - u * 0.11, y - 0.05, z - v * 0.11], [x - u * 0.03, y + 0.03, z - v * 0.03], [x + u * 0.01, y + 0.09, z + v * 0.01], [x + u * 0.045, y + 0.115, z + v * 0.045]], [0.006, 0.026, 0.028, 0.012], 5, SWALLOW, true);
      tube(wires, [[x + u * 0.005, y + 0.015, z + v * 0.005], [x + u * 0.032, y + 0.075, z + v * 0.032]], [0.016, 0.02], 5, BREAST, true);
    }
    tube(wires, Array.from({ length: 13 }, (_, i): V3 => { const t = i / 12; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - l * 0.1 * t * (1 - t), A[2] + (B[2] - A[2]) * t]; }), all.length > 1 ? 0.011 : 0.022, 3, black);
  });

  const deck = info.bridge ? raiseBridge(info.bridge, { walk, posts, strip }, (e, n) => surface.at(e, n)) : new Buf();
  if (data.meta.decks) raiseDecks(data.meta.decks, route, { deck, posts, strip }, (s, side) => data.roadHalfAt(s, side), (e, n) => surface.under(e, n));

  await pause();
  // ---------------------------------------------------------------- materials
  const add = async (b: Buf, m: THREE.Material, name: string, cast: boolean, reach = 900) => {
    if (!b.idx.length) return;
    const mesh = new THREE.Mesh(b.geometry(), m);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    pieces.add(mesh, reach);
    await pause();
  };
  await add(kerbs, env.patch(new THREE.MeshStandardMaterial({ map: kerbTexture(), color: data.long ? 0x9d978b : 0xd0cdc3, // old and worn out there
      roughness: 0.93, vertexColors: true }), { key: 'kerb' }), 'kerbs', false, 400);
  await add(bank, groundMaterial(env, data, false), 'kerb banks', false, 400);
  await add(walk, env.patch(new THREE.MeshStandardMaterial({ map: slabTexture(), roughness: 0.92, vertexColors: true }), { key: 'pavement' }), 'pavements', false, 500);
  const white_ = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  env.patch(white_, {
    key: 'paint',
    extend: (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}`).replace('#include <map_fragment>', /* glsl */ `
        vec2 p = vWorld.xz;
        float n1 = fbm(p * 0.9), n3 = vnoise(p * 7.0), n4 = vnoise(p * 31.0);
        diffuseColor.rgb = vec3(0.62, 0.61, 0.57) * vColor * (0.82 + 0.25 * n4);
        diffuseColor.a = (0.55 + 0.45 * smoothstep(0.22, 0.6, n3 * 0.5 + n1 * 0.6)) * (0.8 + 0.2 * n4) * (vColor.r < 0.3 ? 0.17 : vColor.b < 0.5 ? (vColor.r > 0.7 ? 0.8 : 0.45) : 1.0); // yellow paint is old and faint, tyre marks fainter still
        if (vColor.r > 3.0 * vColor.g) diffuseColor.a *= smoothstep(0.34, 0.60, n1 * 0.55 + n3 * 0.40 + n4 * 0.12); // the red has gone in patches, first where wheels turn`);
    },
  });
  const tar = texture('/assets/tex/asphalt_clean_diffuse.jpg', 'color'), bumps = texture('/assets/tex/asphalt_clean_nor_gl.jpg', 'data');
  await add(deck, env.patch(new THREE.MeshStandardMaterial({ map: tar, normalMap: bumps, color: 0xf0efec, roughness: 0.9, vertexColors: true }), { key: 'deck' }), 'bridge deck', true);
  await add(tarred, env.patch(new THREE.MeshStandardMaterial({ map: tar, normalMap: bumps, color: 0xf6f3ee, roughness: 0.9, vertexColors: true }), { key: 'deck' }), 'paths', false, 600);
  await add(paint, white_, 'street paint', false, 500);
  const solid = env.patch(new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true }), { key: 'posts' });
  await add(posts, solid, 'posts', true);
  await add(wires, solid, 'wires', false);
  if (info.paved) for (const [b, m, name, reach] of (await import('./crossroads')).crossroads(env, data, surface, high)) await add(b, m, name, false, reach);
  if (info.tracks?.length) for (const layer of (await import('./railway')).railway(env, data, surface)) await add(...layer);
  object.userData.stats = { kerbs: kerbs.triangles, walk: walk.triangles, paint: paint.triangles };
  return pieces;
}

/** Parking bays with a car in them, for buildCars. */
export function parked(data: WorldData): { e: number; n: number; dirE: number; dirN: number }[] {
  return data.paving.info.bays.filter((b) => b[4]).map(([e, n, dirE, dirN]) => ({ e, n, dirE, dirN }));
}

/** One metre kerb stones: a dark joint, pits and a little dirt. */
function kerbTexture(): THREE.Texture {
  const [c, g] = canvas(512, 128), rnd = seeded(23);
  g.fillStyle = '#c9c7c0';
  g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(${rnd() > 0.45 ? '70,66,58' : '250,248,240'},${rnd() * 0.22})`; g.fillRect(rnd() * 512, rnd() * 128, 1 + rnd() * 3, 1 + rnd() * 2); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(60,58,44,${rnd() * 0.12})`; g.beginPath(); g.ellipse(rnd() * 512, rnd() * 128, 20 + rnd() * 50, 8 + rnd() * 20, 0, 0, 7); g.fill(); }
  g.fillStyle = '#4c4a43';
  g.fillRect(0, 0, 5, 128);
  return canvasTexture(c, true, 1);
}

/** Old concrete slabs, half a metre square in offset rows, 2 m to a tile: worn, a few cracked, moss in the joints. */
export function slabTexture(): THREE.Texture {
  const N = 1024, S = N / 4, [c, g] = canvas(N, N), rnd = seeded(29);
  g.fillStyle = '#413e35';
  g.fillRect(0, 0, N, N);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const t = 124 + rnd() * 30, w = rnd() * 7, sink = 3 + rnd() * 3.5, px = x * S + (y % 2) * S * 0.5, crack = rnd() < 0.28, cx = S * (0.25 + rnd() * 0.5), cy = S * (0.2 + rnd() * 0.6), bend = [rnd(), rnd(), rnd()];
    for (const wrap of [0, -N]) {
      const X = px + wrap, Y = y * S;
      if (X > N || X + S < 0) continue;
      g.fillStyle = `rgb(${t + w},${t + 1},${t - 6})`;
      g.beginPath(); g.roundRect(X + sink, Y + sink, S - sink * 2, S - sink * 2, 7); g.fill();
      g.strokeStyle = 'rgba(255,250,236,.10)'; g.lineWidth = 3; g.stroke();
      if (crack) {
        g.strokeStyle = 'rgba(46,43,36,.62)'; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(X + sink, Y + cy); g.lineTo(X + cx * 0.6, Y + cy + (bend[0]! - 0.5) * 50); g.lineTo(X + cx, Y + cy + (bend[1]! - 0.5) * 70); g.lineTo(X + S - sink, Y + cy + (bend[2]! - 0.5) * 90); g.stroke();
      }
    }
  }
  const blot = (x: number, y: number, draw: (x: number, y: number) => void) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) if (x + dx > -140 && x + dx < N + 140 && y + dy > -140 && y + dy < N + 140) draw(x + dx, y + dy); };
  for (let i = 0; i < 42000; i++) { g.fillStyle = `rgba(${rnd() > 0.48 ? '236,231,220' : '34,31,25'},${rnd() * 0.17})`; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 2, 1 + rnd() * 2); }
  for (let i = 0; i < 46; i++) { const a = rnd() * 0.12, rx = 24 + rnd() * 100, ry = 16 + rnd() * 60, tilt = rnd() * 3, dark = rnd() > 0.35; blot(rnd() * N, rnd() * N, (x, y) => { g.fillStyle = dark ? `rgba(58,54,42,${a})` : `rgba(226,220,204,${a * 0.8})`; g.beginPath(); g.ellipse(x, y, rx, ry, tilt, 0, 7); g.fill(); }); }
  // Moss and dust along the joints.
  for (let i = 0; i < 900; i++) {
    const along = rnd() * N, row = Math.floor(rnd() * 4), across = rnd() < 0.55, off = (rnd() - 0.5) * 9, r = 1.5 + rnd() * 4;
    const x = across ? along : Math.floor(rnd() * 4) * S + (row % 2) * S * 0.5 + off, y = across ? row * S + off : row * S + rnd() * S;
    g.fillStyle = `rgba(${rnd() > 0.5 ? '74,80,44' : '110,98,74'},${0.2 + rnd() * 0.35})`;
    g.beginPath(); g.ellipse(x, y, r * 1.6, r, rnd() * 3, 0, 7); g.fill();
  }
  return canvasTexture(c, true, 2);
}
