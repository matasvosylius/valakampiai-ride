/**
 * Loose stuff in heaps and long stacks of wood beside the country loop. A heap lies at the angle at which its stuff comes to rest, with an uneven ridge,
 * rills and lumps. A stack is a face with a picture of cut ends in it, real logs along its ragged top and some that stick out.
 */
import type * as THREE from 'three';
import { Frame, box, canvas, canvasTexture, hex, normalFrom, seeded, tube, type Buf, type P2, type RGB } from './buildings';
import { lumps } from './carve';
import { mul, type V3 } from './fences';

type Height = (e: number, n: number) => number;
interface Skin { map: THREE.Texture; normalMap: THREE.Texture }

// ---------------------------------------------------------------- heaps

export const LOOSE = { chips: { rest: 0.8, colour: '#b98a54', grit: 2.4, rough: 0.05 }, earth: { rest: 0.72, colour: '#5b4432', grit: 1.7, rough: 0.09 }, sand: { rest: 0.64, colour: '#cdb583', grit: 0.8, rough: 0.03 }, gravel: { rest: 0.7, colour: '#9b958a', grit: 1.9, rough: 0.05 }, manure: { rest: 0.95, colour: '#4a3a28', grit: 2.6, rough: 0.12 }, rubble: { rest: 0.85, colour: '#9a9187', grit: 3.6, rough: 0.16 }, lawn: { rest: 0.45, colour: '#6d8a3c', grit: 1.2, rough: 0.02 } } as const;
export type Loose = keyof typeof LOOSE;
/** Its middle [east, north], compass heading of its long side, length, width, height, what it is made of, colour if noted. */
export type Mound = [e: number, n: number, turn: number, long: number, wide: number, high: number, kind: Loose, colour?: string | null];

/** How high a heap is at `u` along and `w` across it, below 0 outside. */
export function heapHeight([e, n, , long, wide, high, kind]: Mound): (u: number, w: number) => number {
  const { rest, rough } = LOOSE[kind], a = Math.max(long, wide) / 2, b = Math.min(long, wide) / 2, turned = wide > long, slope = Math.max(rest, (high / b) * 1.12), slow = Math.min(0.6, 1.5 / b), x0 = e * 0.37 + 5, z0 = n * 0.31;
  // A mound that was made and is mown: an even slope all round and a flat top.
  if (kind === 'lawn') return (p, q) => { const d = (1 - ((Math.abs(p) / (long / 2)) ** 4 + (Math.abs(q) / (wide / 2)) ** 4) ** (1 / 4)) * b, up = d * Math.max(rest, high / b), k = 0.12, m = Math.max(0, k - Math.abs(up - high)) / k; return d <= 0 ? -0.2 + d * 0.2 : Math.max(0.01, Math.min(up, high) - m * m * k * 0.25 + rough * lumps(p * 1.3 + x0, 7, q * 1.3 + z0)); };
  return (p, q) => {
    const u = turned ? q : p, w = turned ? p : q, au = Math.max(0, Math.abs(u) - (a - b));
    // How far inside the foot, which wavers; loads tipped one beside the other make the ridge go up and down.
    let d = b - Math.hypot(au, w); d += b * 0.16 * lumps(u * slow + x0, 1, w * slow + z0) + 0.06 * lumps(u * 1.7 + x0, 4, w * 1.7 + z0);
    if (d <= 0) return -0.2 + d * 0.2;
    const top = high * (0.86 + 0.2 * lumps(u * (1.7 / b) + x0, 9, w * slow + z0)), up = d * slope, k = high * 0.16, m = Math.max(0, k - Math.abs(up - top)) / k;
    let h = Math.min(up, top) - m * m * k * 0.25;
    // Rills run straight down the slope.
    const round = Math.max(b - a, Math.min(a - b, u)) + Math.sign(u) * Math.atan2(au, Math.abs(w) + 1e-6) * b, side = Math.min(1, d / 0.5) * Math.max(0, 1 - h / (high * 1.05));
    h += rough * high * 0.35 * side * lumps(round * 1.4 + x0, d * 0.25, w * 0.3) + rough * lumps(u * 2.6 + x0, 7, w * 2.6 + z0) + rough * 0.6 * lumps(u * 6 + x0, 3, w * 6 + z0) * Math.min(1, d);
    return Math.max(h, 0.01);
  };
}

export function mound(heap: Buf, walls: Buf, m: Mound, heightAt: Height, rough = 1): void {
  const [e, n, turn, long, wide, high, kind, colour] = m, a = (turn * Math.PI) / 180, ue = Math.sin(a), un = Math.cos(a), { grit } = LOOSE[kind], c = hex(colour ?? LOOSE[kind].colour, 1.25), H = heapHeight(m);
  const cell = Math.max(0.22, Math.sqrt((long * wide) / 2600)) * rough, L = long / 2 + 0.8, W = wide / 2 + 0.8, nu = Math.ceil((2 * L) / cell), nw = Math.ceil((2 * W) / cell), id: number[] = [], hs: number[] = [];
  for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) hs.push(H(-L + (i / nu) * 2 * L, -W + (j / nw) * 2 * W));
  const at = (i: number, j: number) => hs[Math.max(0, Math.min(nw, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))]!, du = (2 * L) / nu, dw = (2 * W) / nw;
  for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) {
    const h = at(i, j), near = h > 0 || at(i + 1, j) > 0 || at(i - 1, j) > 0 || at(i, j + 1) > 0 || at(i, j - 1) > 0 || at(i + 1, j + 1) > 0 || at(i - 1, j - 1) > 0 || at(i + 1, j - 1) > 0 || at(i - 1, j + 1) > 0;
    if (!near) { id.push(-1); continue; }
    const u = -L + i * du, w = -W + j * dw, E = e + ue * u + un * w, N = n + un * u - ue * w, gu = (Math.max(0, at(i + 1, j)) - Math.max(0, at(i - 1, j))) / (2 * du), gw = (Math.max(0, at(i, j + 1)) - Math.max(0, at(i, j - 1))) / (2 * dw), l = Math.hypot(gu, gw, 1);
    // Along is [ue, un], across [un, -ue] in east and north; north is -z.
    const bent = Math.max(0, Math.min(1, (at(i + 2, j) + at(i - 2, j) + at(i, j + 2) + at(i, j - 2) - 4 * h) / (high * 0.6))), t = (1 + 0.16 * lumps(u * 0.6 + e, 2, w * 0.6) + 0.1 * lumps(u * 2.2, 5, w * 2.2 + n) + 0.08 * Math.max(0, h) / high) * (1 - 0.35 * bent) * (h < 0.12 ? 0.82 : 1);
    id.push(heap.vert([E, heightAt(E, N) + (h > 0 ? h : Math.max(-0.15, h)), -N], [-(gu * ue + gw * un) / l, 1 / l, (gu * un - gw * ue) / l], u / grit, (w + h * 0.6) / grit, mul(c, t)));
  }
  for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) { const o = j * (nu + 1) + i, q = [id[o]!, id[o + 1]!, id[o + nu + 2]!, id[o + nu + 1]!]; if (q.some((k) => k < 0) || Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) <= 0) continue; for (const k of [0, 2, 1, 0, 3, 2]) heap.idx.push(q[k]!); } // with the first order one sees a heap from its inside, as still on the second loop
  if (kind !== 'rubble' && kind !== 'earth') return;
  const r = seeded(Math.round(e * 3 + n)), many = kind === 'rubble' ? Math.min(60, 8 + long * wide * 0.5) : 5;
  for (let k = 0; k < many; k++) {
    const u = (r() - 0.5) * long * 0.9, w = (r() - 0.5) * wide * 0.9, h = H(u, w); if (h <= 0.05) continue;
    const E = e + ue * u + un * w, N = n + un * u - ue * w, s = (kind === 'rubble' ? 0.12 : 0.07) + r() * r() * (kind === 'rubble' ? 0.4 : 0.12), y = r() * 6.3, z = (r() - 0.5) * 1.2, cy = Math.cos(y), sy = Math.sin(y), f = new Frame([E, heightAt(E, N) + h, -N], [cy * Math.cos(z), Math.sin(z), sy * Math.cos(z)], [-cy * Math.sin(z), Math.cos(z), -sy * Math.sin(z)]);
    box(walls, f, -s, s, -s * 0.5, s * (0.25 + r() * 0.4), -s * (0.5 + r() * 0.5), s * 0.8, mul(kind === 'rubble' && r() < 0.3 ? hex('#a4553c') : hex(kind === 'rubble' ? '#a8a298' : '#8d8578'), 0.7 + r() * 0.5), 'd');
  }
}

/** Chips, pebbles and crumbs, neutral: the corners give the colour. One picture is one metre here, stretched by whoever uses it. */
export function grit(half: boolean): Skin {
  const S = half ? 256 : 512, [c, g] = canvas(S, S), r = seeded(77), k = S / 512; g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) {
    const x = r() * S, y = r() * S, long = (2.2 + r() * r() * 9) * k * 1.3, wide = long * (0.35 + r() * 0.5), a = r() * 6.3, v = Math.round(100 + (i / 5200) * 78 + (r() - 0.5) * 70); g.fillStyle = `rgb(${v + 4},${v},${v - 5})`;
    for (const dx of x < 14 * k ? [0, S] : x > S - 14 * k ? [0, -S] : [0]) for (const dy of y < 14 * k ? [0, S] : y > S - 14 * k ? [0, -S] : [0]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); g.beginPath(); g.moveTo(-long, -wide * 0.4); g.lineTo(-long * 0.3, -wide); g.lineTo(long * 0.8, -wide * 0.7); g.lineTo(long, wide * 0.3); g.lineTo(long * 0.1, wide); g.lineTo(-long * 0.8, wide * 0.6); g.fill(); g.restore(); }
  }
  const d = g.getImageData(0, 0, S, S), h = new Float32Array(S * S); for (let i = 0; i < h.length; i++) { h[i] = d.data[i * 4 + 1]! / 60; for (let q = 0; q < 3; q++) d.data[i * 4 + q] = Math.min(255, 150 + (d.data[i * 4 + q]! - 128) * 0.95 + 28); } g.putImageData(d, 0, 0);
  return { map: canvasTexture(c, true, 1), normalMap: normalFrom(h, S, half ? 0.5 : 0.8, 1) };
}

// ---------------------------------------------------------------- stacks

export const STACKED = { logs: '#a08568', planks: '#c9a26a', pallets: '#a98c66', firewood: '#ab9170' } as const;
export type Stacked = keyof typeof STACKED;
/** What, how high, colour if noted, and the line of its foot in front; that side is on the right of the line's way. */
export type Stack = [kind: Stacked, high: number, colour: string | null, line: P2[]];

// The picture is 4 m square; from the top: 2 m of log ends, 1 m of sawn boards from the side, 5 pallets on each other, and bare bark. V counts from below.
const SIDE = 4, LOGS = 2, BOARDS = 1, PALLETS = 0.72, vOf = (down: number) => 1 - down / SIDE, PAL_V = [vOf(LOGS + BOARDS + PALLETS), vOf(LOGS + BOARDS)] as const, BARK_V = vOf(3.9);
interface End { x: number; y: number; r: number }
/** Places of the cut ends in 4 x 2 m, large ones first, closing round at all edges. */
export const ENDS: End[] = (() => {
  const r = seeded(5), out: End[] = [], near = (x: number, y: number) => { let m = 1; for (const q of out) { const dx = Math.abs(x - q.x), dy = Math.abs(y - q.y); m = Math.min(m, Math.hypot(Math.min(dx, 4 - dx), Math.min(dy, 2 - dy)) - q.r); } return m; };
  for (let k = 0; k < 9000 && out.length < 330; k++) { const x = r() * 4, y = r() * 2, m = near(x, y), want = k < 1500 ? 0.11 + r() * 0.08 : k < 4500 ? 0.07 + r() * 0.04 : 0.035 + r() * 0.03; if (m > want * (k < 4500 ? 1.02 : 1)) out.push({ x, y, r: Math.min(m * 0.99, want * 1.12) }); }
  return out;
})();
const WHOLE = ENDS.filter((q) => q.r > 0.1 && q.x > 0.25 && q.x < 3.75 && q.y > 0.25 && q.y < 1.75);

export function cutEnds(half: boolean): Skin {
  const S = half ? 512 : 1024, k = S / SIDE, [c, g] = canvas(S, S), [, hg] = canvas(S, S), r = seeded(9), grey = (v: number) => `rgb(${v},${v},${v})`, tone = (v: number, warm = 9) => `rgb(${Math.min(255, v + warm)},${v},${Math.max(0, v - warm * 1.6)})`;
  g.fillStyle = '#1a1511'; g.fillRect(0, 0, S, S); hg.fillStyle = grey(0); hg.fillRect(0, 0, S, S);
  g.save(); g.beginPath(); g.rect(0, 0, S, LOGS * k); g.clip(); hg.save(); hg.beginPath(); hg.rect(0, 0, S, LOGS * k); hg.clip();
  for (const q of ENDS) {
    const v = 176 + r() * 66, warm = 3 + r() * 9, deep = 120 + r() * 110, cracks = 2 + Math.floor(r() * 4), turns = Array.from({ length: cracks }, () => r() * 6.3), ox = (r() - 0.5) * q.r * 0.35, oy = (r() - 0.5) * q.r * 0.35;
    for (const dx of [0, -4, 4]) for (const dy of [0, -2, 2]) {
      const x = (q.x + dx) * k, y = (q.y + dy) * k, R = q.r * k; if (x + R < 0 || x - R > S || y + R < 0 || y - R > LOGS * k) continue;
      const ball = (rad: number, fill: string, p = g) => { p.fillStyle = fill; p.beginPath(); p.arc(x, y, Math.max(0.3, rad), 0, 7); p.fill(); };
      ball(R, tone(70 + r() * 8, 8)); ball(R, grey(deep * 0.72), hg); ball(R * 0.9, tone(v * 0.92, warm)); ball(R * 0.9, grey(deep), hg);
      for (let m = 0; m < 4; m++) { g.strokeStyle = tone(v * (m & 1 ? 0.87 : 1.05), warm); g.lineWidth = Math.max(0.6, R * 0.07); g.beginPath(); g.arc(x + ox * k * (1 - m / 4), y + oy * k * (1 - m / 4), Math.max(0.3, R * (0.72 - m * 0.18)), 0, 7); g.stroke(); }
      g.strokeStyle = tone(v * 0.42, 6); g.lineWidth = Math.max(0.5, R * 0.05); for (const a of turns) { g.beginPath(); g.moveTo(x + ox * k * 0.8, y + oy * k * 0.8); g.lineTo(x + Math.cos(a) * R * 0.72, y + Math.sin(a) * R * 0.72); g.stroke(); }
    }
  }
  g.restore(); hg.restore();
  // Two packs of boards, each 24 boards high, laths between the layers.
  const top = LOGS * k, BH = BOARDS * k; for (const x0 of [0, 2]) for (let j = 0; j < 24; j++) { const y = top + (j / 24) * BH, h = BH / 24, x = (x0 + 0.03 + r() * 0.03) * k, w = (1.9 + r() * 0.04) * k, v = 170 + r() * 60; g.fillStyle = tone(v, 10); g.fillRect(x, y, w, h * 0.7); hg.fillStyle = grey(190 + r() * 50); hg.fillRect(x, y, w, h * 0.7); for (let q = 0; q < 5; q++) { g.fillStyle = tone(v * 0.72, 8); g.fillRect(x + (0.12 + q * 0.4) * k, y + h * 0.7, 0.05 * k, h * 0.3 + 0.5); } }
  // Three piles of five pallets: three blocks between a board above and one below.
  const py = (LOGS + BOARDS) * k; for (let p = 0; p < 3; p++) for (let j = 0; j < 5; j++) { const x = (p * 1.333 + 0.06) * k, W = 1.2 * k, y = py + j * 0.144 * k, v = 160 + r() * 60; for (const [a, b, d] of [[0, 0.022, 1], [0.022, 0.044, 0.8], [0.122, 0.144, 0.95]] as const) { g.fillStyle = tone(v * d, 8); g.fillRect(x, y + a * k, W, (b - a) * k); hg.fillStyle = grey(220); hg.fillRect(x, y + a * k, W, (b - a) * k); } for (const q of [0, 0.55, 1.1]) { g.fillStyle = tone(v * 0.86, 8); g.fillRect(x + q * k, y + 0.044 * k, 0.1 * k, 0.078 * k); hg.fillStyle = grey(200); hg.fillRect(x + q * k, y + 0.044 * k, 0.1 * k, 0.078 * k); } }
  g.fillStyle = tone(205, 6); g.fillRect(0, (LOGS + BOARDS + PALLETS + 0.03) * k, S, S); hg.fillStyle = grey(128); hg.fillRect(0, (LOGS + BOARDS + PALLETS + 0.03) * k, S, S);
  const d = hg.getImageData(0, 0, S, S).data, h = new Float32Array(S * S); for (let i = 0; i < h.length; i++) h[i] = d[i * 4]! / 90;
  const map = canvasTexture(c, true, SIDE), normalMap = normalFrom(h, S, half ? 0.5 : 0.8, SIDE); map.repeat.set(1, 1); normalMap.repeat.set(1, 1); return { map, normalMap };
}

export function stack(b: Buf, [kind, high, colour, line]: Stack, heightAt: Height, rough = 1): void {
  const own = hex(colour ?? STACKED[kind], 1.45), pale = kind === 'logs' || kind === 'firewood' ? 0.4 : 0, grey = own[0] * 0.3 + own[1] * 0.55 + own[2] * 0.15, c = own.map((v, k) => (v + (grey * [1.22, 1.02, 0.78][k]! - v) * pale) * (1 + pale * 0.35)) as RGB, bark = mul(c, 0.42), at0 = line[0]!, r = seeded(Math.round(at0[0] * 5 + at0[1] * 3)), run = [0]; line.forEach((p, i) => { if (i) run.push(run[i - 1]! + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1])); });
  const LONG = run.at(-1)!; if (LONG < 0.5) return;
  /** Upright frame at so many metres along the foot, looking out of the front. */
  const here = (s: number): Frame => { let i = 1; while (i < run.length - 1 && run[i]! < s) i++; const p = line[i - 1]!, q = line[i]!, l = run[i]! - run[i - 1]! || 1, t = (s - run[i - 1]!) / l, e = p[0] + (q[0] - p[0]) * t, n = p[1] + (q[1] - p[1]) * t; return Frame.facing(e, n, heightAt(e, n), (q[1] - p[1]) / l, -(q[0] - p[0]) / l); };
  const plain = (n: number): P2[] => Array.from({ length: n }, (_, k): P2 => [0.1 + k * 0.01, BARK_V]);
  const slab = (f: Frame, u0: number, u1: number, v0: number, v1: number, w0: number, w1: number, t: RGB, skip = '') => { const from = b.uv.length; box(b, f, u0, u1, v0, v1, w0, w1, t, skip); flat(from); };
  const flat = (from: number) => { for (let i = from; i < b.uv.length; i += 2) { b.uv.put(i, 0.3); b.uv.put(i + 1, BARK_V); } };
  if (kind === 'pallets') {
    const n = Math.max(1, Math.floor(LONG / 1.28));
    for (let k = 0; k < n; k++) {
      const f = here((k + 0.5) * (LONG / n)), rows = Math.max(1, Math.round((high * (0.72 + r() * 0.36)) / 0.144)), t = mul(c, 0.78 + r() * 0.4), H = rows * 0.144, p = Math.floor(r() * 3), u0 = (p * 1.333 + 0.06) / SIDE, u1 = u0 + 1.2 / SIDE; slab(f, -0.59, 0.59, 0, H - 0.01, -0.8, -0.03, mul(t, 0.32));
      for (let v = 0; v < rows; v += 5) { const m = Math.min(5, rows - v), j = (r() - 0.5) * 0.05, z = (r() - 0.5) * 0.06, y0 = v * 0.144, y1 = (v + m) * 0.144, vv = PAL_V[0] + ((PAL_V[1] - PAL_V[0]) * m) / 5; b.poly([f.p(-0.6 + j, y0, z), f.p(0.6 + j, y0, z), f.p(0.6 + j, y1, z), f.p(-0.6 + j, y1, z)], f.w, [[u0, PAL_V[0]], [u1, PAL_V[0]], [u1, vv], [u0, vv]], t); for (const q of [-1, 1]) { const x = q * 0.6 + j, A = q > 0 ? z : z - 0.8, B = q > 0 ? z - 0.8 : z; b.poly([f.p(x, y0, A), f.p(x, y0, B), f.p(x, y1, B), f.p(x, y1, A)], [f.u[0] * q, 0, f.u[2] * q], [[u0, PAL_V[0]], [u0 + 0.8 / SIDE, PAL_V[0]], [u0 + 0.8 / SIDE, vv], [u0, vv]], mul(t, 0.9)); } }
      for (let q = 0; q < 6; q++) slab(f, -0.6 + q * 0.22, -0.5 + q * 0.22, H - 0.01, H + 0.012, -0.8, 0, mul(t, 0.75 + r() * 0.3), 'd');
    }
    return;
  }
  if (kind === 'planks') {
    const n = Math.max(1, Math.round(LONG / 4.1)), step = LONG / n, wide = Math.min(4.1, step - 0.12);
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * step, rows = Math.max(1, Math.round((high * (0.8 + r() * 0.3)) / 1.12));
      for (let j = 0; j < rows; j++) { const f = here(s + (r() - 0.5) * 0.25), t = mul(c, 0.7 + r() * 0.42), y0 = 0.12 + j * 1.12, half = (wide / 2) * (0.93 + r() * 0.07), z = (r() - 0.5) * 0.16, side: P2[] = [[0.0075, vOf(LOGS + BOARDS)], [0.4925, vOf(LOGS + BOARDS)], [0.4925, vOf(LOGS)], [0.0075, vOf(LOGS)]];
        slab(f, -half + 0.02, half - 0.02, y0, y0 + 1, z - 1.08, z - 0.03, mul(t, 0.5)); b.poly([f.p(-half, y0, z), f.p(half, y0, z), f.p(half, y0 + 1, z), f.p(-half, y0 + 1, z)], f.w, side, t);
        for (const q of [-1, 1]) { const A = q > 0 ? z : z - 1.1, B = q > 0 ? z - 1.1 : z; b.poly([f.p(q * half, y0, A), f.p(q * half, y0, B), f.p(q * half, y0 + 1, B), f.p(q * half, y0 + 1, A)], [f.u[0] * q, 0, f.u[2] * q], [[0.02, side[0]![1]], [0.26, side[0]![1]], [0.26, side[2]![1]], [0.02, side[2]![1]]], mul(t, 0.92)); }
        slab(f, -half, half, y0 + 0.985, y0 + 1.01, z - 1.1, z, mul(t, 0.95), 'd'); for (const u of [-half * 0.7, 0, half * 0.7]) slab(f, u - 0.05, u + 0.05, y0 - 0.12, y0, z - 1.05, z - 0.02, mul(t, 0.6)); }
    }
    return;
  }
  const fire = kind === 'firewood', size = fire ? 0.42 : 1, deep = fire ? 0.38 : 3.2, R = 0.15 * size, step = 0.62 * size * (fire ? 1.6 : 1) * rough, sides = rough > 1 ? 6 : 8;
  // Several piles, one after the other, each with a height of its own.
  let s = 0;
  while (s < LONG - 0.3) {
    const left = LONG - s, long = left < (fire ? 3 : 9) ? left : (fire ? 1.8 : 4.6) + r() * (fire ? 1.6 : 4), H = high * (0.86 + r() * 0.16), t0 = mul(c, 0.86 + r() * 0.28), n = Math.max(1, Math.round((long - 0.15) / step)), dx = r() * 4, dy = r() * 2, w0 = (r() - 0.5) * 0.5 * size, tip = fire ? 0.25 : Math.min(long * 0.18, 1.2);
    const upTo = (u: number) => { const e = Math.min(u, long - 0.15 - u); return Math.max(R * 2, H * (fire ? 1 : Math.min(1, 0.72 + (0.28 * e) / tip)) * (0.95 + 0.06 * lumps((s + u) * 0.9 / size, 3, at0[0])) - R * 1.6); };
    const sink = (u: number, v: number) => w0 + 0.07 * size * lumps((s + u) * 1.1 / size, (v * 1.1) / size, at0[1]);
    // Cut into strips, also where the band of log ends in the picture begins anew.
    const levels = [0]; for (let v = 0.9 * size * rough; v < H; v += 0.9 * size * rough) levels.push(v); for (let v = (LOGS - dy) * size; v < H; v += LOGS * size) levels.push(v); levels.push(H * 2); levels.sort((p, q) => p - q);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * (long - 0.15), e = ((k + 1) / n) * (long - 0.15), fa = here(s + a), fe = here(s + e), ha = upTo(a), he = upTo(e);
      for (let j = 0; j + 1 < levels.length; j++) {
        const [a0, a1, e0, e1] = [Math.min(levels[j]!, ha), Math.min(levels[j + 1]!, ha), Math.min(levels[j]!, he), Math.min(levels[j + 1]!, he)]; if (a1 - a0 < 0.01 && e1 - e0 < 0.01) continue;
        const turn = Math.floor(((levels[j]! + Math.min(levels[j + 1]!, Math.max(ha, he))) / 2 / size + dy) / LOGS) * LOGS, at = (f: Frame, u: number, v: number) => f.p(0, v - 0.02, sink(u, v)), uv = (u: number, v: number): P2 => [(u / size + dx) / SIDE, vOf(LOGS) + (v / size + dy - turn) / SIDE], shade = (u: number, v: number) => mul(t0, 0.72 + 0.28 * Math.min(1, v / (0.8 * size)) + 0.08 * lumps((s + u) * 0.4, v * 0.5, 1));
        b.poly([at(fa, a, a0), at(fe, e, e0), at(fe, e, e1), at(fa, a, a1)], fa.w, [uv(a, a0), uv(e, e0), uv(e, e1), uv(a, a1)], [shade(a, a0), shade(e, e0), shade(e, e1), shade(a, a1)]);
      }
      // Behind the face and over it: bark in the dark.
      b.poly([fa.p(0, ha - 0.02, sink(a, ha)), fe.p(0, he - 0.02, sink(e, he)), fe.p(0, he - 0.02, -deep), fa.p(0, ha - 0.02, -deep)], [0, 1, 0], plain(4), mul(bark, 0.55));
      b.poly([fe.p(0, -0.1, -deep), fa.p(0, -0.1, -deep), fa.p(0, ha, -deep), fe.p(0, he, -deep)], [-fa.w[0], 0, -fa.w[2]], plain(4), mul(bark, 0.7));
    }
    const one = (u: number, v: number, out: number, rad: number, len: number) => { const f = here(s + u), z = sink(u, v) + out, q = WHOLE[Math.floor(r() * WHOLE.length)]!, tn = 0.75 + r() * 0.5, from = b.uv.length, tilt = (r() - 0.5) * 0.04 * len, A = f.p(tilt, v + (r() - 0.5) * 0.02, z - len), B = f.p(0, v, z); tube(b, [A, B], rad, sides, mul(bark, 0.8 + r() * 0.5)); flat(from);
      const ring: V3[] = [], uv: P2[] = []; for (let k = 0; k < sides; k++) { const g = (k / sides) * 6.28318, x = Math.cos(g), y = Math.sin(g); ring.push(f.p(x * rad, v + y * rad, z + 0.001)); uv.push([(q.x + x * q.r) / SIDE, 1 - (q.y - y * q.r) / SIDE]); } b.poly(ring, f.w, uv, mul(t0, tn)); };
    // Real logs: two uneven rows over the upper edge, and some pushed out of the face.
    for (let u = R; u < long - 0.15 - R; ) { const rad = R * (0.72 + r() * 0.55), h = upTo(u); one(u, h + rad * 0.35, 0.03 + r() * 0.22 * size, rad, Math.min(deep, 2.6)); if (r() < 0.42) one(u + rad, h + rad * 2, r() * 0.18 * size, rad * 0.85, Math.min(deep, 2.6)); u += rad * 2.02; }
    const loose = (long * H * (fire ? 3 : 1.1)) / rough; for (let k = 0; k < loose; k++) { const u = R + r() * (long - 0.3 - R), v = R + r() * (upTo(u) - R); one(u, v, (0.05 + r() * r() * 0.35) * size, R * (0.6 + r() * 0.6), 0.6 * size); }
    // Its two ends: the bark of the outermost logs.
    for (const [u, q] of [[0, 1], [long - 0.15, -1]] as const) { const f = here(s + u), h = upTo(u), m = Math.max(2, Math.min(rough > 1 ? 8 : 16, Math.round(h / (R * 2)))); for (let j = 0; j < m; j++) { const from = b.uv.length, y = ((j + 0.5) / m) * h; tube(b, [f.p(q * R * 0.3, y, -deep), f.p(q * R * 0.3, y, sink(u, y) - 0.02)], (h / m) * 0.52, 6, mul(bark, 0.75 + r() * 0.5)); flat(from); } }
    s += long;
  }
}
