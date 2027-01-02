/** Things that stand beside the houses and fields along the country loop, noted by eye: letterboxes, wells, logs, hay bales, storks' nests and the like. */
import { MAP } from '../maps';
import { Frame, box, hex, seeded, tube, type Buf, type RGB } from './buildings';
import { mul, type V3 } from './fences';
import { FIELD, priceRow } from './prices';

export interface Pots { paint: Buf; wood: Buf; metal: Buf; glass: Buf; walls: Buf; tall: Buf }

const GALV = hex('#a3a7a8'), CONCRETE = hex('#a29d92'), WOOD = hex('#5d4a38'), BLACK = hex('#191a1b'), WHITE = hex('#e3e2dc'), GREY = hex('#7c8082'), STRAW = hex('#b89a5c'), BARK = hex('#6b5442'), CUT = hex('#c69c6a');

/** Draws `what` in the frame `f`, which looks at the road. Answers false if it does not know such a thing. */
export function farmThing({ paint, wood, metal, glass, walls, tall }: Pots, f: Frame, what: string, colour?: string): boolean {
  const r = seeded(Math.round(f.p(0, 0, 0)[0] * 7 + f.p(0, 0, 0)[2] * 3)), c = (fallback: string): RGB => hex(colour ?? fallback);
  /** A log or a bale lying across, its cut ends to left and right, or with `deep` pointing at the road. */
  const roll = (u: number, v: number, w: number, half: number, radius: number, side: RGB, end: RGB, sides = 10, deep = false) => {
    const a = deep ? f.p(u, v, w - half) : f.p(u - half, v, w), b = deep ? f.p(u, v, w + half) : f.p(u + half, v, w), e = deep ? f.w : f.u;
    tube(paint, [a, b], radius, sides, side);
    for (const k of [-1, 1]) { const o = k < 0 ? a : b, n: V3 = [e[0] * k, e[1] * k, e[2] * k]; tube(paint, [o, [o[0] + n[0] * 0.012, o[1] + n[1] * 0.012, o[2] + n[2] * 0.012]], [radius, radius * 0.97], sides, end, true); }
  };
  const wheel = (u: number, w: number, radius: number, wide: number) => { tube(paint, [f.p(u - wide / 2, radius, w), f.p(u + wide / 2, radius, w)], radius, 16, BLACK, true); tube(paint, [f.p(u - wide / 2 - 0.01, radius, w), f.p(u + wide / 2 + 0.01, radius, w)], radius * 0.55, 12, GREY, true); };
  switch (what) {
    case 'letterboxes': {
      const n = 2 + Math.floor(r() * 3), W = n * 0.17;
      for (const u of [-W, W]) box(wood, f, u - 0.04, u + 0.04, -0.3, 1.25, -0.04, 0.04, WOOD, 'd');
      box(wood, f, -W - 0.06, W + 0.06, 0.92, 0.98, -0.06, 0.02, WOOD);
      for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 0.34, t = hex(['#2f5a3a', '#7d8387', '#2a4a78', '#8c3a2c', '#33363a'][Math.floor(r() * 5)]!); box(paint, f, u - 0.14, u + 0.14, 0.98, 1.34, 0, 0.13, t); box(paint, f, u - 0.11, u + 0.11, 1.24, 1.27, 0.13, 0.135, BLACK, 'b'); }
      return true;
    }
    case 'billboard': {
      for (const u of [-1.3, 1.3]) box(paint, f, u - 0.06, u + 0.06, -0.4, 3.3, -0.06, 0.06, GREY, 'd');
      box(paint, f, -1.5, 1.5, 1.6, 3.4, 0.06, 0.12, WHITE); box(paint, f, -1.42, 1.42, 1.68, 3.32, 0.121, 0.123, c('#c8b27a'), 'b');
      for (let k = 0; k < 3; k++) box(paint, f, -1.2, 0.3 + r() * 0.9, 2.9 - k * 0.4, 3.1 - k * 0.4, 0.124, 0.126, k ? hex('#4a4d50') : hex('#8a2f28'), 'b');
      return true;
    }
    case 'shrine': { // a little chapel on a post, with a roof and a figure behind glass
      const t = c('#6b5238');
      box(wood, f, -0.09, 0.09, -0.4, 2.1, -0.09, 0.09, t, 'd'); box(wood, f, -0.28, 0.28, 2.1, 2.16, -0.24, 0.24, t);
      for (const u of [-0.24, 0.24]) for (const w of [-0.2, 0.2]) box(wood, f, u - 0.03, u + 0.03, 2.16, 2.72, w - 0.03, w + 0.03, t, 'td');
      box(paint, f, -0.05, 0.05, 2.16, 2.5, -0.05, 0.05, WHITE);
      for (const k of [-1, 1]) box(wood, new Frame(f.p(k * 0.17, 2.86, 0), [f.u[0] * 0.77, -k * 0.64, f.u[2] * 0.77], [f.u[0] * k * 0.64, 0.77, f.u[2] * k * 0.64]), -0.26, 0.26, 0, 0.04, -0.36, 0.36, mul(t, 0.8));
      box(metal, f, -0.012, 0.012, 3, 3.5, -0.012, 0.012, BLACK); box(metal, f, -0.13, 0.13, 3.28, 3.31, -0.012, 0.012, BLACK);
      return true;
    }
    case 'well': {
      const t = c('#7a5c3e');
      tube(walls, [f.p(0, -0.3, 0), f.p(0, 0.85, 0)], 0.55, 14, CONCRETE, true); tube(paint, [f.p(0, 0.852, 0), f.p(0, 0.86, 0)], 0.46, 14, WOOD, true);
      for (const u of [-0.62, 0.62]) box(wood, f, u - 0.05, u + 0.05, 0, 1.95, -0.05, 0.05, t);
      tube(wood, [f.p(-0.66, 1.3, 0), f.p(0.66, 1.3, 0)], 0.07, 8, t, true);
      for (const k of [-1, 1]) box(wood, new Frame(f.p(0, 1.98, k * 0.36), f.u, [-f.w[0] * k * 0.5, 0.86, -f.w[2] * k * 0.5]), -0.85, 0.85, 0, 0.04, -0.46, 0.46, mul(t, 0.75));
      return true;
    }
    case 'transformer': case 'grey box': {
      box(walls, f, -1.15, 1.15, -0.3, 2.05, -0.95, 0.95, c('#b9bcb8')); box(paint, f, -1.25, 1.25, 2.05, 2.17, -1.05, 1.05, hex('#6d7275'));
      for (const u of [-0.52, 0.52]) { box(paint, f, u - 0.46, u + 0.46, 0.1, 1.85, 0.95, 0.965, mul(c('#b9bcb8'), 0.86), 'b'); for (let k = 0; k < 5; k++) box(paint, f, u - 0.3, u + 0.3, 1.2 + k * 0.09, 1.24 + k * 0.09, 0.965, 0.975, GREY, 'b'); }
      box(paint, f, -0.6, -0.44, 1, 1.14, 0.97, 0.98, hex('#d8b21e'), 'b');
      return true;
    }
    case 'transformer tower': {
      box(walls, f, -1.4, 1.4, -0.3, 5.6, -1.3, 1.3, c('#d2cab8')); box(paint, f, -1.55, 1.55, 5.6, 5.78, -1.45, 1.45, hex('#6d7275')); box(paint, f, -0.5, 0.5, 0.05, 2.05, 1.3, 1.32, GREY, 'b');
      for (const u of [-0.8, 0, 0.8]) tube(paint, [f.p(u, 4.9, 1.3), f.p(u, 4.95, 1.62)], [0.07, 0.04], 7, hex('#5a3420'), true);
      return true;
    }
    case 'cabinet': case 'gas box': {
      const t = c(what === 'gas box' ? '#c9a62c' : '#9a9c98');
      box(paint, f, -0.4, 0.4, -0.1, 1.05, -0.18, 0.18, t); box(paint, f, -0.43, 0.43, 1.05, 1.09, -0.21, 0.21, mul(t, 0.8)); box(paint, f, -0.006, 0.006, 0.06, 1, 0.18, 0.184, mul(t, 0.6), 'b');
      return true;
    }
    case 'bales': {
      const film = !!colour && hex(colour)[0] + hex(colour)[1] + hex(colour)[2] > 1.7;
      for (const [u, v, w] of [[-1.35, 0.6, 0], [0, 0.6, 0.05], [1.35, 0.6, -0.05], [-0.68, 1.68, 0], [0.7, 1.68, 0]] as const) roll(u, v, w, 0.6, 0.62, film ? c('#e6e7e4') : c('#b89a5c'), film ? c('#e6e7e4') : mul(STRAW, 0.82), 16, true);
      return true;
    }
    case 'logs': {
      const R = 0.13, half = 1.25, n = 9;
      for (let k = 0; k < 6; k++) for (let j = 0; j < n - k; j++) { const q = R * (0.75 + r() * 0.3); roll(0, R + k * R * 1.75, (j - (n - 1 - k) / 2) * R * 2, half * (0.92 + r() * 0.12), q, mul(BARK, 0.8 + r() * 0.4), mul(CUT, 0.75 + r() * 0.4), 7); }
      return true;
    }
    case 'stump': if (MAP.wild) { const R = 0.13 + r() * 0.09, H = 0.16 + r() * 0.24; tube(wood, [f.p(0, -0.2, 0), f.p(0, 0.06, 0), f.p(0, H, 0)], [R * 1.6, R * 1.1, R], 10, BARK); tube(paint, [f.p(0, H, 0), f.p(0, H + 0.005, 0)], [R, R * 0.96], 10, mul(CUT, 0.55 + r() * 0.35), true); return true; } tube(wood, [f.p(0, -0.2, 0), f.p(0, 0.12, 0), f.p(0, 0.42, 0)], [0.42, 0.3, 0.27], 11, BARK); tube(paint, [f.p(0, 0.42, 0), f.p(0, 0.425, 0)], [0.27, 0.26], 11, mul(CUT, 0.7), true); return true;
    case 'pallets': for (let k = 0; k < 6; k++) { for (const w of [-0.4, 0, 0.4]) box(wood, f, -0.6, 0.6, k * 0.145, k * 0.145 + 0.1, w - 0.05, w + 0.05, WOOD); for (let j = 0; j < 5; j++) box(wood, f, -0.6 + j * 0.27, -0.48 + j * 0.27, k * 0.145 + 0.1, k * 0.145 + 0.122, -0.4, 0.4, mul(CUT, 0.7 + r() * 0.2)); } return true;
    case 'tyres': { // painted, half dug in, or laid down round some flowers
      const t = colour ? c('#d8d6ce') : BLACK;
      for (const u of [-0.75, 0, 0.75]) for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283, b = ((k + 1) / 12) * 6.283; tube(paint, [f.p(u + Math.cos(a) * 0.27, 0.1, Math.sin(a) * 0.27), f.p(u + Math.cos(b) * 0.27, 0.1, Math.sin(b) * 0.27)], 0.095, 7, t); }
      return true;
    }
    case 'flower bed': {
      for (let k = 0; k < 46; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.95, u = Math.cos(a) * d * 1.5, w = Math.sin(a) * d, h = 0.18 + r() * 0.3; tube(paint, [f.p(u, 0, w), f.p(u, h, w)], [0.05, 0.03], 4, hex('#4a6a30')); tube(paint, [f.p(u, h, w), f.p(u, h + 0.05, w)], [0.055, 0.02], 6, hex(['#b9402e', '#d8a62a', '#d9d6ca', '#a0508a', '#c8632a'][Math.floor(r() * 5)]!), true); }
      return true;
    }
    case 'tractor': {
      const t = c('#2f62a0');
      for (const u of [-0.78, 0.78]) { wheel(u, -0.75, 0.78, 0.38); wheel(u * 0.92, 1.35, 0.46, 0.26); }
      box(paint, f, -0.3, 0.3, 0.72, 1.35, 0.1, 1.75, t); box(paint, f, -0.27, 0.27, 0.8, 1.28, 1.75, 1.78, BLACK, 'b'); box(paint, f, -0.55, 0.55, 0.6, 1.2, -1.15, 0.1, mul(t, 0.8));
      for (const u of [-0.58, 0.58]) for (const w of [-1.1, 0.12]) box(paint, f, u - 0.035, u + 0.035, 1.2, 2.4, w - 0.035, w + 0.035, BLACK, 'td');
      for (const u of [-0.58, 0.58]) box(glass, f, u - 0.005, u + 0.005, 1.22, 2.36, -1.06, 0.08, [1, 1, 1], 'td');
      box(paint, f, -0.66, 0.66, 2.4, 2.5, -1.2, 0.22, t); tube(paint, [f.p(0.2, 1.35, 1.2), f.p(0.2, 2.15, 1.2)], 0.035, 7, BLACK, true);
      return true;
    }
    case 'trailer': {
      const t = c('#5f6f52');
      for (const u of [-0.85, 0.85]) for (const w of [-0.75, 0.75]) wheel(u, w, 0.42, 0.22);
      box(paint, f, -0.95, 0.95, 0.78, 0.9, -1.9, 1.9, mul(t, 0.7)); box(paint, f, -0.98, 0.98, 0.9, 1.5, 1.86, 1.92, t); box(paint, f, -0.98, 0.98, 0.9, 1.5, -1.92, -1.86, t); for (const u of [-0.97, 0.97]) box(paint, f, u - 0.03, u + 0.03, 0.9, 1.5, -1.9, 1.9, t);
      tube(paint, [f.p(0, 0.7, 1.9), f.p(0, 0.45, 3.1)], 0.05, 6, BLACK);
      return true;
    }
    case 'greenhouse': {
      const N = 9, ring = (z: number) => Array.from({ length: N + 1 }, (_, k): V3 => { const a = (k / N) * Math.PI; return f.p(Math.cos(a) * 1.5, 0.35 + Math.sin(a) * 1.75, z); });
      for (let j = 0; j < 4; j++) { const a = ring(-3 + j * 1.5), b = ring(-1.5 + j * 1.5); for (let k = 0; k < N; k++) { const m = ((k + 0.5) / N) * Math.PI; glass.poly([a[k]!, b[k]!, b[k + 1]!, a[k + 1]!].reverse(), [f.u[0] * Math.cos(m), Math.sin(m), f.u[2] * Math.cos(m)], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1]); } }
      for (let j = 0; j <= 4; j++) { const a = ring(-3 + j * 1.5); for (let k = 0; k < N; k++) tube(metal, [a[k]!, a[k + 1]!], 0.02, 4, GALV); }
      for (const u of [-1.5, 1.5]) box(paint, f, u - 0.04, u + 0.04, -0.1, 0.36, -3, 3, hex('#7d776a'));
      for (const z of [-3, 3]) glass.poly(ring(z), [f.w[0] * Math.sign(z), 0, f.w[2] * Math.sign(z)], ring(z).map((): [number, number] => [0, 0]), [1, 1, 1]);
      return true;
    }
    case 'stork nest': {
      tube(tall, [f.p(0, -0.4, 0), f.p(0, 4.5, 0), f.p(0, 9, 0)], [0.17, 0.14, 0.11], 8, CONCRETE);
      tube(tall, [f.p(0, 8.95, 0), f.p(0, 9.1, 0), f.p(0, 9.45, 0), f.p(0, 9.62, 0)], [0.5, 0.62, 0.78, 0.7], 13, hex('#6e5d48'), true);
      for (let k = 0; k < 40; k++) { const a = r() * 6.283, b = a + 0.6 + r() * 0.7, h = 9.1 + r() * 0.5; tube(tall, [f.p(Math.cos(a) * 0.74, h, Math.sin(a) * 0.74), f.p(Math.cos(b) * 0.88, h + (r() - 0.4) * 0.2, Math.sin(b) * 0.88)], 0.017, 3, mul(hex('#7d6a52'), 0.7 + r() * 0.5)); }
      // One of the pair stands on it: white, with black wing tips and red legs.
      const s = f.at(0.1, 9.6, 0); for (const u of [-0.05, 0.05]) tube(paint, [s.p(u, 0, 0), s.p(u, 0.42, 0)], 0.012, 4, hex('#c0422a'));
      tube(paint, [s.p(0, 0.5, -0.36), s.p(0, 0.56, -0.12), s.p(0, 0.62, 0.12), s.p(0, 0.7, 0.24)], [0.03, 0.14, 0.13, 0.05], 8, WHITE); tube(paint, [s.p(0, 0.5, -0.5), s.p(0, 0.58, -0.1)], [0.03, 0.13], 6, BLACK);
      tube(paint, [s.p(0, 0.68, 0.22), s.p(0, 0.98, 0.3), s.p(0, 1.02, 0.36)], [0.045, 0.035, 0.05], 7, WHITE, true); tube(paint, [s.p(0, 1.02, 0.38), s.p(0, 0.97, 0.62)], [0.02, 0.005], 5, hex('#c0422a'));
      return true;
    }
    case 'silo': tube(tall, [f.p(0, -0.2, 0), f.p(0, 7.5, 0), f.p(0, 8.7, 0)], [1.6, 1.6, 0.2], 18, c('#b4b9ba'), true); return true;
    case 'chimney': tube(tall, [f.p(0, -0.3, 0), f.p(0, 45, 0)], [1.7, 0.95], 16, c('#b0a99c'), true); return true;
    case 'satellite dish': tube(metal, [f.p(0, 0, 0), f.p(0, 1.2, 0)], 0.03, 6, GALV); tube(paint, [f.p(0, 1.45, 0.02), f.p(0, 1.45, 0.1)], [0.1, 0.42], 16, WHITE); return true;
    case 'fountain': tube(walls, [f.p(0, -0.2, 0), f.p(0, 0.45, 0)], 1.7, 20, CONCRETE, true); tube(walls, [f.p(0, 0.45, 0), f.p(0, 1.3, 0), f.p(0, 1.45, 0)], [0.25, 0.2, 0.7], 14, CONCRETE, true); return true;
    case 'statue': box(walls, f, -0.45, 0.45, -0.2, 1.1, -0.45, 0.45, CONCRETE); tube(walls, [f.p(0, 1.1, 0), f.p(0, 1.9, 0), f.p(0, 2.45, 0), f.p(0, 2.6, 0), f.p(0, 2.82, 0)], [0.3, 0.24, 0.28, 0.1, 0.12], 10, c('#8f8a80'), true); return true;
    case 'field stone': { // as the ice left it, half in the ground
      const M = 9, N = 4, long = 0.2 + r() * 0.17, wide = long * (0.65 + r() * 0.3), high = long * (0.8 + r() * 0.5), t = mul(c('#6c675d'), 0.85 + r() * 0.3), bump = Array.from({ length: (N + 1) * M }, () => 0.86 + r() * 0.26), turn = r() * 3;
      const at = (i: number, j: number): V3 => { const a = turn + ((j % M) / M) * 6.283, h = (i / N) * 1.5, k = bump[i * M + (j % M)]!, q = Math.cos(h) * k; return f.p(Math.cos(a) * q * long * 1.15, Math.sin(h) * high * (i === N ? 1 : k) - 0.05, Math.sin(a) * q * wide * 1.15); }, mid = f.p(0, 0, 0);
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
        const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], [a, b, d] = [q[0]!, q[1]!, q[3]!], u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
        const out = n[0] * (a[0] - mid[0]) + n[1] * (a[1] - mid[1] + 0.2) + n[2] * (a[2] - mid[2]) > 0 ? 1 : -1; if (out < 0) q.reverse();
        walls.poly(q, [(n[0] / l) * out, (n[1] / l) * out, (n[2] / l) * out], [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]], t);
      }
      return true;
    }
    case 'half tyre': { // standing on edge, dug in to its middle
      const t = Array.from({ length: 13 }, (_, k): V3 => { const a = (k / 12) * Math.PI; return f.p(Math.cos(a) * 0.25, 0.02 + Math.sin(a) * 0.25, 0); });
      tube(paint, t, 0.085, 8, BLACK); return true;
    }
    case 'black bin': { // of cast plastic, with a round lid and openings on its sides
      const t = c('#1c2320');
      box(paint, f, -0.27, 0.27, -0.1, 0.98, -0.27, 0.27, t); box(paint, f, -0.3, 0.3, 0.9, 0.97, -0.3, 0.3, mul(t, 1.3)); box(paint, f, -0.24, 0.24, 0.97, 1.16, -0.24, 0.24, t);
      tube(paint, [f.p(0, 1.14, 0), f.p(0, 1.24, 0), f.p(0, 1.29, 0)], [0.31, 0.25, 0.1], 12, t, true); for (const k of [-1, 1]) box(paint, f, -0.17, 0.17, 1, 1.12, k * 0.245 - 0.005, k * 0.245 + 0.005, BLACK, 'fb');
      return true;
    }
    case 'grey post': tube(paint, [f.p(0, -0.1, 0), f.p(0, 1.1, 0)], 0.04, 9, hex('#8d9294'), true); for (const v of [0.45, 0.68, 0.91]) tube(paint, [f.p(0, v, 0), f.p(0, v + 0.09, 0)], 0.043, 9, hex('#e4e2da')); return true;
    case 'striped post': [[-0.2, 0.2, '#b3221c'], [0.2, 0.4, '#e4e2da'], [0.4, 0.6, '#b3221c'], [0.6, 0.78, '#e4e2da']].forEach(([a, b, t]) => tube(paint, [f.p(0, a as number, 0), f.p(0, b as number, 0)], 0.045, 9, hex(t as string), b === 0.78)); return true;
    case 'wood shelter': case 'brick shelter': {
      const brick = what === 'brick shelter', t = c(brick ? '#d3ccba' : '#8a6844'), b = brick ? walls : wood, W = 1.7, D = 0.8, H = 2.35;
      box(walls, f, -W - 0.2, W + 0.2, -0.3, 0.08, -D - 0.2, D + 0.3, CONCRETE);
      box(b, f, -W, W, 0.08, H, -D - 0.08, -D, t); for (const u of [-W, W]) box(b, f, u - 0.05, u + 0.05, 0.08, H, -D, brick ? D : D * 0.3, mul(t, 0.92));
      if (!brick) for (const u of [-W, W]) box(wood, f, u - 0.06, u + 0.06, 0, H, D - 0.12, D, t);
      box(paint, new Frame(f.p(0, H, 0), f.u, [f.w[0] * -0.1, 0.995, f.w[2] * -0.1]), -W - 0.3, W + 0.3, 0, 0.1, -D - 0.25, D + 0.4, brick ? CONCRETE : hex('#5a4a3c'));
      box(wood, f, -W + 0.15, W - 0.15, 0.48, 0.53, -D + 0.03, -D + 0.42, mul(WOOD, 1.3));
      return true;
    }
    case 'war memorial': { // of 1915, at the edge of the forest: a weathered block, a stout cross on it and a white angel before it
      const t = c('#cfc6ba'); box(walls, f, -1, 1, -0.3, 0.16, -0.8, 0.9, CONCRETE); box(walls, f, -0.4, 0.4, 0.16, 1.2, -0.3, 0.3, t); box(paint, f, -0.28, 0.28, 0.5, 0.95, 0.3, 0.305, mul(t, 0.55), 'b');
      box(walls, f, -0.1, 0.1, 1.2, 2.25, -0.1, 0.1, t); box(walls, f, -0.36, 0.36, 1.72, 1.92, -0.1, 0.1, t);
      tube(paint, [f.p(0.62, 0.16, 0.45), f.p(0.62, 0.42, 0.45), f.p(0.62, 0.52, 0.45), f.p(0.62, 0.6, 0.45), f.p(0.62, 0.66, 0.45)], [0.13, 0.08, 0.05, 0.065, 0.02], 9, WHITE, true); for (const k of [-1, 1]) box(paint, f, 0.62 + k * 0.1 - 0.07, 0.62 + k * 0.1 + 0.07, 0.32, 0.6, 0.35, 0.37, WHITE);
      return true;
    }
    case 'pine shrine': { // a roofed box with a carved figure, high up on the trunk of an old pine
      const t = c('#8a6a4a'), g = f.at(0, 2.5, 0.3);
      box(wood, g, -0.24, 0.24, 0, 0.05, -0.02, 0.26, t); box(wood, g, -0.24, 0.24, 0, 0.85, -0.04, 0, mul(t, 0.7)); for (const u of [-0.22, 0.22]) box(wood, g, u - 0.025, u + 0.025, 0.05, 0.75, 0.2, 0.25, t);
      for (const k of [-1, 1]) box(wood, new Frame(g.p(k * 0.15, 0.86, 0.1), [f.u[0] * 0.8, -k * 0.6, f.u[2] * 0.8], [f.u[0] * k * 0.6, 0.8, f.u[2] * k * 0.6]), -0.22, 0.22, 0, 0.035, -0.18, 0.24, mul(t, 0.75));
      tube(wood, [g.p(0, 0.05, 0.1), g.p(0, 0.4, 0.1), g.p(0, 0.5, 0.1), g.p(0, 0.62, 0.1)], [0.08, 0.07, 0.04, 0.05], 8, hex('#c9a878'), true); return true;
    }
    case 'striped mast': for (let k = 0, h = MAP.wild ? 8.3 : 7.2; k < 9; k++) tube(tall, [f.p(0, k * h - (k ? 0 : 0.5), 0), f.p(0, (k + 1) * h, 0)], [0.55 - k * 0.03, 0.52 - k * 0.03], 7, k % 2 ? WHITE : c('#b8322a')); return true;
    case 'pollard': { // cut back to its knuckles every few years
      tube(wood, [f.p(0, -0.3, 0), f.p(0.04, 1.2, 0), f.p(0, 2.5, 0.03), f.p(0, 2.9, 0)], [0.19, 0.15, 0.17, 0.2], 9, c('#4d443b'), true);
      for (let k = 0; k < 6; k++) { const a = k * 1.05 + r(), l = 0.25 + r() * 0.2; tube(wood, [f.p(0, 2.7, 0), f.p(Math.cos(a) * l, 3 + r() * 0.2, Math.sin(a) * l), f.p(Math.cos(a) * l * 1.1, 3.12 + r() * 0.2, Math.sin(a) * l * 1.1)], [0.1, 0.09, 0.03], 6, hex('#4d443b'), true); }
      return true;
    }
    case 'factory chimney': // red and white, over the furniture works
      for (let k = 0; k < 9; k++) tube(tall, [f.p(0, k * 7.2 - (k ? 0 : 0.5), 0), f.p(0, (k + 1) * 7.2, 0)], [3 - k * 0.17, 2.83 - k * 0.17], 18, k % 2 ? WHITE : hex('#a8382e'));
      for (const v of [40, 62]) tube(tall, [f.p(0, v, 0), f.p(0, v + 0.25, 0), f.p(0, v + 1.2, 0), f.p(0, v + 1.25, 0)], [3.2, 3.2, 3.2, 3.15], 18, GREY); return true;
    case 'tank': tube(tall, [f.p(-5, 2.1, 0), f.p(-4.6, 2.1, 0), f.p(4.6, 2.1, 0), f.p(5, 2.1, 0)], [1.1, 1.5, 1.5, 1.1], 18, c('#dcdeda'), true); for (const u of [-3, 3]) box(walls, f, u - 0.3, u + 0.3, -0.2, 0.9, -1.2, 1.2, CONCRETE); return true;
    case 'meter box': box(paint, f, -0.21, 0.21, 0.88, 1.52, -0.11, 0.11, c('#c4c2b8')); box(paint, f, -0.23, 0.23, 1.52, 1.545, -0.13, 0.13, mul(c('#c4c2b8'), 0.8)); box(paint, f, -0.18, 0.18, 0.92, 1.48, 0.11, 0.118, mul(c('#c4c2b8'), 0.93), 'b'); box(paint, f, 0.05, 0.11, 1.16, 1.22, 0.118, 0.12, hex('#d8b21e'), 'b'); tube(paint, [f.p(0, -0.1, -0.03), f.p(0, 0.88, -0.03)], 0.022, 7, BLACK); return true; // hangs on a pole, its cable goes into the ground
    case 'small cabinet': box(paint, f, -0.19, 0.19, -0.1, 0.86, -0.12, 0.12, c('#cfcabd')); box(paint, f, -0.21, 0.21, 0.86, 0.89, -0.14, 0.14, mul(c('#cfcabd'), 0.82)); box(paint, f, -0.16, 0.16, 0.3, 0.82, 0.12, 0.126, mul(c('#cfcabd'), 0.92), 'b'); return true;
    case 'steel box': box(tall, f, -6, 6, 0, 2.7, -1.25, 1.25, c('#7f878a')); for (let k = 0; k < 40; k++) box(tall, f, -5.9 + k * 0.3, -5.76 + k * 0.3, 0.15, 2.55, 1.25, 1.29, mul(c('#7f878a'), 0.88), 'b'); return true;
    case 'advertising pillar': tube(wood, [f.p(0, -0.1, 0), f.p(0, 2.35, 0)], 0.65, 20, c('#4a3527')); for (let k = 0; k < 6; k++) { const a = k * 1.05 + r() * 0.3, g = new Frame(f.p(0, 0, 0), [Math.cos(a), 0, Math.sin(a)], [-Math.sin(a), 0, Math.cos(a)]); box(paint, g, -0.24, 0.24, 0.8 + r() * 0.3, 1.7 + r() * 0.3, 0.6, 0.665, hex(['#d8d2c0', '#c0493a', '#3a6aa0', '#d9b94a'][Math.floor(r() * 4)]!)); } tube(metal, [f.p(0, 2.35, 0), f.p(0, 2.8, 0)], [0.85, 0.03], 20, hex('#6d7a70')); return true;
    case 'info pillar': box(paint, f, -0.6, 0.6, -0.2, 5, -0.12, 0.12, c('#8b9094')); box(paint, f, -0.45, 0.45, 3.4, 4.6, 0.121, 0.124, WHITE, 'b'); return true;
    case 'gantry': { // a lattice bridge over the lane of the lorries
      for (const u of [-7.5, 7.5]) for (const a of [-0.3, 0.3]) for (const w of [-0.3, 0.3]) box(tall, f, u + a - 0.05, u + a + 0.05, -0.3, 7.5, w - 0.05, w + 0.05, GALV, 'd');
      for (const v of [6.7, 7.45]) for (const w of [-0.3, 0.3]) box(tall, f, -7.8, 7.8, v, v + 0.09, w - 0.05, w + 0.05, GALV);
      for (let k = 0; k < 20; k++) { const u = -7.8 + k * 0.78; for (const w of [-0.3, 0.3]) tube(tall, [f.p(u, k % 2 ? 6.75 : 7.45, w), f.p(u + 0.78, k % 2 ? 7.45 : 6.75, w)], 0.03, 4, GALV); }
      for (const u of [-3, 3]) box(tall, f, u - 1.4, u + 1.4, 5.1, 6.6, 0.1, 0.3, BLACK); return true;
    }
    case 'steep hut': box(wood, f, -1.25, 1.25, -0.2, 2.6, -1.25, 1.25, c('#5b2f26'), 'd'); box(paint, f, -0.35, 0.35, 1.2, 1.9, 1.251, 1.26, BLACK, 'b'); tube(wood, [f.p(0, 2.55, 0), f.p(0, 4.6, 0)], [1.95, 0.05], 4, mul(c('#5b2f26'), 0.7)); return true;
    case 'hydrant': tube(paint, [f.p(0, -0.1, 0), f.p(0, 0.75, 0), f.p(0, 0.86, 0)], [0.1, 0.1, 0.04], 10, c('#b83a30'), true); tube(paint, [f.p(-0.17, 0.55, 0), f.p(0.17, 0.55, 0)], 0.06, 8, c('#b83a30'), true); return true;
    case 'cable drums': for (const [u, v] of [[-1.3, 0], [0, 0], [1.3, 0], [2.6, 0.3]] as const) for (const w of [-0.4, 0.4]) tube(wood, [f.p(u, 0.62, w + v), f.p(u, 0.62, w + v + 0.06)], 0.62, 16, c('#c9a08c'), true); return true;
    case 'portable toilet': box(paint, f, -0.55, 0.55, 0, 2.2, -0.55, 0.55, c('#3f78a8')); box(paint, f, -0.6, 0.6, 2.2, 2.35, -0.6, 0.6, WHITE); return true;
    case 'oak pillars': { // the memorial at the edge of the pines in Kazlų Rūda: three carved trunks, the middle one lower and thicker
      const t = c('#b0663a');
      box(walls, f, -1.9, 1.9, -0.4, 0.22, -0.7, 0.8, CONCRETE);
      for (const [u, high, w] of [[-1.15, 4, 0.3], [0, 3.3, 0.42], [1.15, 4.1, 0.3]] as const) {
        box(wood, f, u - w, u + w, 0.2, high, -0.24, 0.24, mul(t, 0.9 + r() * 0.2)); box(wood, f, u - w * 0.7, u + w * 0.7, high, high + 0.18, -0.18, 0.18, mul(t, 0.85));
        box(paint, f, u - 0.03, u + 0.03, high - 0.75, high - 0.25, 0.24, 0.25, mul(t, 0.35), 'b'); box(paint, f, u - 0.13, u + 0.13, high - 0.5, high - 0.44, 0.24, 0.25, mul(t, 0.35), 'b');
      }
      tube(wood, [f.p(0, 0.9, 0.24), f.p(0, 1.6, 0.32), f.p(0.02, 2.1, 0.3), f.p(0.05, 2.25, 0.4), f.p(0.05, 2.45, 0.38)], [0.24, 0.2, 0.14, 0.1, 0.06], 8, mul(t, 0.75), true);
      return true;
    }
    case 'price tower': box(paint, f, -0.85, 0.85, -0.2, 5, -0.15, 0.15, c('#1f4f9a')); for (const g of [f, new Frame(f.o, [-f.u[0], -f.u[1], -f.u[2]], f.v)]) for (let k = 0; k < 4; k++) { const v = 3.06 - k * 0.62; box(paint, g, -0.7, 0.7, v, v + 0.5, 0.15, 0.153, hex(FIELD), 'b'); priceRow(paint, g, k, -0.7, v, 1.4, 0.5, 0.155); } for (const w of [0.151, -0.19]) tube(paint, [f.p(0, 4.35, w), f.p(0, 4.35, w + 0.04)], 0.42, 20, WHITE, true); return true;
    case 'pumps': { // a flat roof on two posts over a pair of pumps
      const t = c('#1f4f9a'); for (const u of [-2.6, 2.6]) { box(paint, f, u - 0.14, u + 0.14, -0.3, 4.6, -0.14, 0.14, WHITE, 'td'); box(paint, f, u - 1.1, u + 1.1, -0.1, 0.14, -0.55, 0.55, CONCRETE); box(paint, f, u + 0.3, u + 1, 0.14, 1.95, -0.25, 0.25, WHITE); box(paint, f, u + 0.34, u + 0.96, 1.3, 1.8, 0.25, 0.26, BLACK, 'b'); box(paint, f, u + 0.3, u + 1, 1.95, 2.1, -0.27, 0.27, t); }
      box(paint, f, -6, 6, 4.6, 5.3, -3.2, 3.2, WHITE); box(paint, f, -6.03, 6.03, 4.75, 5.1, -3.23, 3.23, t); return true;
    }
    case 'direction board': for (const u of [-1.1, 1.1]) box(paint, f, u - 0.05, u + 0.05, -0.4, 3, -0.05, 0.05, GREY, 'd'); box(paint, f, -1.5, 1.5, 1.7, 3.1, 0.05, 0.08, WHITE); box(paint, f, -1.45, 1.45, 1.75, 3.05, 0.081, 0.083, hex('#0b4490'), 'b'); for (const [v, k] of [[2.62, 1], [2.02, -1]] as const) { box(paint, f, -0.85, 0.95, v, v + 0.17, 0.084, 0.086, WHITE, 'b'); paint.poly([f.p(1.3 * -k, v + 0.085, 0.086), f.p(1.02 * -k, v - 0.06 * k, 0.086), f.p(1.02 * -k, v + 0.085 + 0.145 * k, 0.086)], f.w, [[0, 0], [1, 0], [0, 1]], WHITE); } return true;
    case 'brushwood': {
      // Branches thrown on a heap: thin, crooked and grey, some of them sticking out.
      if (MAP.wild) for (let k = 0; k < 110; k++) {
        const u = (r() + r() - 1) * 2.6, w = (r() + r() - 1) * 1.1, h = 0.05 + r() * (1.25 - 0.4 * Math.abs(u)), a = (r() - 0.5) * 1.9 + (r() < 0.25 ? 1.57 : 0), l = 0.45 + r() * 0.95, up = (r() - 0.35) * 0.55, bend = (r() - 0.5) * 0.3;
        const x = Math.cos(a) * l, z = Math.sin(a) * l * 0.8, t = 0.55 + r() * 0.55;
        tube(paint, [f.p(u - x, Math.max(0.02, h - up * l), w - z), f.p(u + bend * 0.4, h + bend * 0.5, w + bend), f.p(u + x, Math.max(0.05, h + up * l), w + z)], [0.026, 0.017, 0.006], 3, mul(c('#75695b'), t));
      } else for (let k = 0; k < 90; k++) { const u = (r() - 0.5) * 6, h = (1 - Math.abs(u) / 3.6) * 1.9 * r(), a = r() * 3.14, l = 0.7 + r(); tube(wood, [f.p(u - Math.cos(a) * l, h, Math.sin(a) * l * 0.7), f.p(u + Math.cos(a) * l, h + (r() - 0.4) * 0.5, -Math.sin(a) * l * 0.7)], [0.035, 0.012], 4, mul(BARK, 0.6 + r() * 0.7)); }
      return true;
    }
    case 'heap': tube(walls, [f.p(0, -0.4, 0), f.p(0.1, 0.5, 0), f.p(0.2, 1.4, 0.1), f.p(0.2, 2.2, 0.1), f.p(0.2, 2.45, 0.1)], [4.6, 3.6, 2.2, 0.8, 0.1], 13, c('#a48f6a'), true); return true;
    case 'pole barrier': for (const u of [-2.4, 2.4]) box(paint, f, u - 0.05, u + 0.05, -0.3, 1.1, -0.05, 0.05, WHITE, 'd'); box(paint, f, -2.6, 2.6, 0.95, 1.05, 0.05, 0.12, WHITE); for (const u of [-0.7, 0.7]) box(paint, f, u - 0.25, u + 0.25, 0.72, 1.1, 0.12, 0.13, WHITE); return true;
    case 'crossing barrier': // the boom of a level crossing, raised, on its grey machine
      box(paint, f, -0.3, 0.3, -0.3, 1.15, -0.25, 0.25, c('#8d9294'), 'd'); box(paint, f, -0.42, 0.42, 0.75, 1.05, -0.34, -0.26, c('#55595b'));
      for (let k = 0; k < 9; k++) tube(paint, [f.p(0.02 + k * 0.012, 0.8 + k * 0.62, 0.32), f.p(0.032 + k * 0.012, 0.8 + (k + 1) * 0.62, 0.32)], 0.055 - k * 0.003, 6, k % 2 ? WHITE : hex('#b3201f'), k === 8);
      return true;
    case 'letterbox': box(wood, f, -0.03, 0.03, -0.3, 1.0, -0.05, 0.01, WOOD, 'd'); box(paint, f, -0.15, 0.15, 1.0, 1.36, -0.06, 0.09, c('#33363a')); box(paint, f, -0.17, 0.17, 1.36, 1.38, -0.08, 0.12, mul(c('#33363a'), 0.8)); box(paint, f, -0.11, 0.11, 1.26, 1.285, 0.09, 0.094, BLACK, 'b'); return true;
    case 'tall cabinet': box(paint, f, -0.25, 0.25, -0.1, 1.5, -0.15, 0.15, c('#c3c5bf')); box(paint, f, -0.27, 0.27, 1.5, 1.54, -0.17, 0.17, mul(c('#c3c5bf'), 0.82)); box(paint, f, -0.21, 0.21, 0.42, 1.44, 0.15, 0.156, mul(c('#c3c5bf'), 0.93), 'b'); return true;
    case 'pipe end': case 'culvert': if (MAP.wild) { // the end of a pipe under a way in, half grown over
      const R = 0.27, tone = c('#8b877d');
      tube(walls, [f.p(0, -0.08, -0.9), f.p(0, -0.1, 0.12)], R, 14, tone); tube(paint, [f.p(0, -0.1, 0.12), f.p(0, -0.1, 0.121)], [R, R * 0.8], 14, mul(tone, 0.85)); tube(paint, [f.p(0, -0.1, 0.1), f.p(0, -0.1, 0.123)], R * 0.82, 14, BLACK, true); return true;
    }
    box(walls, f, -2, 2, -0.6, 0.3, -0.12, 0.12, CONCRETE); tube(paint, [f.p(0, -0.2, 0.12), f.p(0, -0.2, 0.13)], 0.32, 14, BLACK, true); return true;
    case 'bare trunk': tube(wood, [f.p(0, -0.3, 0), f.p(0.1, 7, 0), f.p(0.05, 15, 0.1)], [0.2, 0.16, 0.05], 8, c('#a08a72')); return true;
    case 'beehives': for (const [u, t] of [[-0.9, '#7d8a86'], [0, '#b08a3c'], [0.9, '#4f7a8a']] as const) { for (const k of [-0.18, 0.18]) box(wood, f, u + k - 0.04, u + k + 0.04, -0.1, 0.25, -0.2, 0.2, WOOD); box(paint, f, u - 0.26, u + 0.26, 0.25, 0.85, -0.25, 0.25, hex(t)); box(paint, f, u - 0.3, u + 0.3, 0.85, 0.92, -0.29, 0.29, GALV); box(paint, f, u - 0.12, u + 0.12, 0.3, 0.33, 0.25, 0.254, BLACK, 'b'); } return true;
    case 'grave': { // a stone at the head, a frame of granite, flowers and a lantern
      const t = hex(['#5a5a5c', '#77736e', '#8f8a83', '#4a3f3c', '#a39d94'][Math.floor(r() * 5)]!), h = 0.7 + r() * 0.5, w = 0.38 + r() * 0.35;
      box(walls, f, -0.55, 0.55, -0.1, 0.16, -1.9, 0.1, mul(t, 0.9)); box(walls, f, -0.45, 0.45, 0.16, 0.18, -1.6, 0, hex(r() < 0.5 ? '#4b4034' : '#6f6a60'));
      box(walls, f, -w - 0.08, w + 0.08, 0.16, 0.3, -1.9, -1.62, t); box(walls, f, -w, w, 0.3, 0.3 + h, -1.84, -1.68, t);
      if (r() < 0.35) { box(walls, f, -0.05, 0.05, 0.3 + h, 0.72 + h, -1.8, -1.72, t); box(walls, f, -0.18, 0.18, 0.5 + h, 0.6 + h, -1.8, -1.72, t); }
      const petal = hex(['#c23a4a', '#d8b23a', '#d9d4cf', '#a04a8c'][Math.floor(r() * 4)]!);
      for (let k = 0; k < 7; k++) { const u = (r() - 0.5) * 0.6, z = -0.3 - r() * 1.1, y = 0.3 + r() * 0.12; tube(paint, [f.p(u, 0.17, z), f.p(u, y, z)], [0.05, 0.03], 4, hex('#46682e')); tube(paint, [f.p(u, y, z), f.p(u, y + 0.06, z)], [0.055, 0.02], 5, petal, true); }
      tube(paint, [f.p(0.3, 0.17, -0.2), f.p(0.3, 0.36, -0.2)], 0.045, 7, hex('#a3262a'), true);
      return true;
    }
    case 'camera pole': tube(metal, [f.p(0, -0.3, 0), f.p(0, 7.2, 0)], [0.09, 0.06], 9, GALV); box(paint, f, 0.08, 0.5, 3.6, 4.3, -0.13, 0.13, hex('#d5d8d8')); for (const k of [-1, 1]) { box(metal, f, Math.min(0, k * 0.45), Math.max(0, k * 0.45), 6.9, 6.95, -0.02, 0.02, GALV); box(paint, f, k * 0.45 - 0.07, k * 0.45 + 0.07, 6.72, 6.88, -0.06, 0.28, WHITE); } return true;
    case 'low post': tube(paint, [f.p(0, -0.2, 0), f.p(0, 0.72, 0), f.p(0, 0.76, 0)], [0.06, 0.055, 0.02], 9, c('#d8d6cf'), true); return true;
    case 'statue small': box(walls, f, -0.17, 0.17, -0.1, 0.3, -0.17, 0.17, CONCRETE); tube(paint, [f.p(0, 0.3, 0), f.p(0, 0.6, 0), f.p(0, 0.82, 0), f.p(0, 0.88, 0), f.p(0, 1.02, 0)], [0.14, 0.1, 0.12, 0.05, 0.06], 9, c('#e6e4de'), true); return true;
    case 'flower bowl': {
      const t = c('#9a968c'); tube(walls, [f.p(0, -0.1, 0), f.p(0, 0.12, 0), f.p(0, 0.2, 0), f.p(0, 0.46, 0)], [0.2, 0.17, 0.26, 0.42], 14, t, true);
      for (let k = 0; k < 26; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.36, u = Math.cos(a) * d, w = Math.sin(a) * d, h = 0.56 + r() * 0.16; tube(paint, [f.p(u, 0.44, w), f.p(u, h, w)], [0.06, 0.04], 4, hex('#46682e')); tube(paint, [f.p(u, h, w), f.p(u, h + 0.05, w)], [0.05, 0.02], 6, hex(['#b9402e', '#c4577f', '#e0dcd0'][Math.floor(r() * 3)]!), true); }
      return true;
    }
    case 'gazebo': {
      const t = c('#7a5636'), S = 1.4;
      box(wood, f, -S - 0.1, S + 0.1, -0.2, 0.12, -S - 0.1, S + 0.1, mul(t, 0.8)); for (const u of [-S, S]) for (const w of [-S, S]) box(wood, f, u - 0.06, u + 0.06, 0.12, 2.25, w - 0.06, w + 0.06, t, 'td');
      for (const w of [-S, S]) box(wood, f, -S, S, 0.12, w < 0 ? 0.95 : 0.12, w - 0.025, w + 0.025, t); for (const u of [-S, S]) box(wood, f, u - 0.025, u + 0.025, 0.12, 0.95, -S, S, t);
      const top = f.p(0, 3.15, 0), q = S + 0.35, at = [f.p(-q, 2.2, q), f.p(q, 2.2, q), f.p(q, 2.2, -q), f.p(-q, 2.2, -q)], out: V3[] = [f.w, f.u, [-f.w[0], 0, -f.w[2]], [-f.u[0], 0, -f.u[2]]];
      for (let k = 0; k < 4; k++) { const n = out[k]!, up: V3 = [n[0] * 0.5, 0.87, n[2] * 0.5]; paint.poly([at[k]!, at[(k + 1) % 4]!, top], up, [[0, 0], [1, 0], [0.5, 1]], hex('#5a4438')); paint.poly([top, at[(k + 1) % 4]!, at[k]!], [-up[0], -up[1], -up[2]], [[0, 0], [1, 0], [0.5, 1]], WOOD); }
      return true;
    }
    case 'washing line': for (const u of [-1.8, 1.8]) { tube(metal, [f.p(u, -0.2, 0), f.p(u, 1.9, 0)], 0.03, 7, GALV); box(metal, f, u - 0.02, u + 0.02, 1.86, 1.9, -0.45, 0.45, GALV); } for (const w of [-0.4, 0, 0.4]) tube(paint, [f.p(-1.8, 1.89, w), f.p(1.8, 1.89, w)], 0.005, 3, WHITE); return true;
    case 'trampoline': { for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283, b = ((k + 1) / 16) * 6.283, p = (q: number, h: number): V3 => f.p(Math.cos(q) * 1.5, h, Math.sin(q) * 1.5); tube(paint, [p(a, 0.72), p(b, 0.72)], 0.07, 6, hex('#3a78b0')); if (!(k % 3)) tube(metal, [p(a, 0), p(a, 2.4)], 0.02, 5, GALV); } tube(paint, [f.p(0, 0.7, 0), f.p(0, 0.72, 0)], 1.44, 20, BLACK, true); return true; }
    default: return false;
  }
}
