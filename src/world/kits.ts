/**
 * What everybody wears, drawn in code: the rider's own kit, the six Vilnius teams, and invented kits for all the others.
 * The team kits follow the colours, shapes and names in photos of those teams; sponsors are left out.
 *
 * All kits share the cloth layout in cloth.ts. Round the trunk u runs from the zip over the wearer's left side to the spine at
 * 0.5 and back over their right side; v goes from the hips to the collar. On a limb u is 0.72 on the outer side, 0 in front and
 * 0.5 behind, and v goes down the limb. The left limbs are drawn like right ones, their mirror image is what shows.
 */
import * as THREE from 'three';
import type { Team } from '../ride/road-users';
import { ATLAS, CLOTH, type Cloth } from './cloth';
import { clamp, lerp, smooth } from './skeleton';

type RGB = [number, number, number];
type Ink = string | CanvasGradient;
const FONT = '"Arial Black", "Helvetica Neue", Arial, "Liberation Sans", sans-serif';
interface Write { high: number; ink: string; weight?: number; italic?: boolean; wide?: number; gap?: number; font?: string; turned?: number }

/** Soft noise in space, -1 to 1, so that patterns close round a sleeve or a body without a seam. */
const DICE = Float32Array.from({ length: 4096 }, (_, i) => { const h = Math.sin(i * 127.1 + 3.7) * 43758.5453; return (h - Math.floor(h)) * 2 - 1; });
const lattice = (x: number, y: number, z: number) => DICE[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ (Math.imul(x + 7 * y, 2654435) >> 9)) & 4095]!;
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let a = x - i, b = y - j, c = z - k;
  a *= a * (3 - 2 * a); b *= b * (3 - 2 * b); c *= c * (3 - 2 * c);
  const p = lattice(i, j, k), q = lattice(i, j + 1, k), r = lattice(i, j, k + 1), s = lattice(i, j + 1, k + 1);
  const e = p + (lattice(i + 1, j, k) - p) * a, f = q + (lattice(i + 1, j + 1, k) - q) * a, g = r + (lattice(i + 1, j, k + 1) - r) * a, h = s + (lattice(i + 1, j + 1, k + 1) - s) * a;
  const lo = e + (f - e) * b;
  return lo + (g + (h - g) * b - lo) * c;
}
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const blend = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Broad letters with cut corners, drawn in one line where they can be: the lettering of Energus. Boxes from 0 to 1, y down. */
const GLYPHS: Record<string, [number, number][][]> = {
  E: [[[1, 0], [0.05, 0], [0.05, 0.55]], [[0.16, 0.5], [0.95, 0.5]], [[0.05, 0.74], [0.05, 1], [1, 1]]],
  N: [[[0, 1.06], [0, 0], [0.08, 0], [0.92, 1], [1, 1], [1, -0.06]]],
  R: [[[0, 1.06], [0, 0], [0.88, 0], [1, 0.12], [1, 0.46], [0.88, 0.58], [0.2, 0.58]], [[0.62, 0.58], [1, 1.04]]],
  G: [[[1, 0], [0.12, 0], [0, 0.12], [0, 0.88], [0.12, 1], [0.88, 1], [1, 0.88], [1, 0.52], [0.52, 0.52]]],
  U: [[[0, -0.06], [0, 0.88], [0.12, 1], [0.88, 1], [1, 0.88], [1, -0.06]]],
  S: [[[1, 0], [0.12, 0], [0, 0.1], [0, 0.4], [0.12, 0.5], [0.88, 0.5], [1, 0.6], [1, 0.9], [0.88, 1], [0, 1]]],
};

const LIMBS: [Cloth, Cloth][] = [['sleeve', 'sleeveL'], ['shorts', 'shortsL']];
const BODY: Cloth[] = ['torso', 'pocket'];

/** A sheet of cloth to draw on. Places are fractions of an area, sizes metres. */
class Sheet {
  readonly g: CanvasRenderingContext2D;
  private k: number;
  constructor(readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d', { willReadFrequently: true })!; this.k = canvas.width / ATLAS; }
  box(c: Cloth, u0: number, v0: number, u1: number, v1: number, ink: Ink) { const a = CLOTH[c], w = (a.w / a.turns) * this.k; this.g.fillStyle = ink; this.g.fillRect(a.x * this.k + u0 * w, (a.y + v0 * a.h) * this.k, (u1 - u0) * w, (v1 - v0) * a.h * this.k); }
  all(ink: Ink, ...areas: Cloth[]) { for (const c of areas) this.box(c, 0, 0, CLOTH[c].turns, 1, ink); }
  /** Both limbs of a kind alike. */
  pair(c: 'sleeve' | 'shorts', u0: number, v0: number, u1: number, v1: number, ink: Ink) { for (const q of LIMBS.find((l) => l[0] === c)!) this.box(q, u0, v0, u1, v1, ink); }
  /** Draws round a point as somebody standing before it sees it: metres, x to their right, y down. Shows on both sides of a seam. */
  at(c: Cloth, u: number, v: number, draw: (g: CanvasRenderingContext2D) => void) {
    const { g, k } = this, a = CLOTH[c], w = a.w / a.turns, trunk = c === 'torso' || c === 'pocket', left = c === 'sleeveL' || c === 'shortsL';
    g.save();
    g.beginPath(); g.rect(a.x * k, a.y * k, a.w * k, a.h * k); g.clip();
    for (const turn of [-1, 0, 1]) {
      g.save();
      g.translate((a.x + (u + turn) * w) * k, (a.y + v * a.h) * k);
      g.scale((left ? -k : k) / a.mx, (trunk ? -k : k) / a.my);
      draw(g);
      g.restore();
    }
    g.restore();
  }
  shape(c: Cloth, u: number, v: number, ink: string, pts: [number, number][]) { this.at(c, u, v, (g) => { g.fillStyle = ink; g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); g.fill(); }); }
  text(c: Cloth, u: number, v: number, words: string, { high, ink, weight = 900, italic = false, wide = 1, gap = 0, font = FONT, turned = 0 }: Write) {
    this.at(c, u, v, (g) => {
      g.rotate(turned); g.scale((high / 72) * wide, high / 72);
      g.font = `${italic ? 'italic ' : ''}${weight} 100px ${font}`;
      (g as unknown as { letterSpacing: string }).letterSpacing = `${gap}px`;
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(words, gap / 2, 36);
    });
  }
  /** Letters built from strokes in boxes `wide` times as broad as they are high, for lettering that no font has. `last` colours the letters from that one on. */
  strokes(c: Cloth, u: number, v: number, words: string, { high, wide = 1, gap = 0.3, line = 0.17, ink, turned = 0, last }: { high: number; wide?: number; gap?: number; line?: number; ink: string; turned?: number; last?: [number, string] }) {
    const step = high * (wide + gap), from = -((words.length - 1) * step + high * wide) / 2;
    this.at(c, u, v, (g) => {
      g.rotate(turned); g.lineWidth = high * line; g.lineJoin = 'round';
      [...words].forEach((letter, i) => {
        g.strokeStyle = last && i >= last[0] ? last[1] : ink;
        g.beginPath();
        for (const run of GLYPHS[letter] ?? []) run.forEach(([x, y], k) => { const px = from + i * step + x * high * wide, py = (y - 0.5) * high; if (k) g.lineTo(px, py); else g.moveTo(px, py); });
        g.stroke();
      });
    });
  }
  /** Small print that can't be read: rows of short strokes, `w` metres wide in all, each row `high`. Stands where a real jersey has its sponsors. */
  print(c: Cloth, u: number, v: number, rows: number[], high: number, w: number, ink: string, seed: number, turned = 0) {
    this.at(c, u, v, (g) => {
      g.rotate(turned); g.fillStyle = ink;
      rows.forEach((share, r) => {
        const y = (r - (rows.length - 1) / 2) * high * 1.55, width = w * share;
        for (let x = -width / 2, i = 0; x < width / 2 - high * 0.3; i++) {
          const a = Math.abs(lattice(i, r, seed)), b = Math.abs(lattice(r + 3, i, seed + 5)), n = high * (0.42 + 0.35 * a);
          // Every sign is an upright, a bar or a bow, close to its neighbours like letters.
          g.fillRect(x, y - high / 2, high * 0.17, high * (b > 0.25 ? 1 : 0.7));
          if (a > 0.3) g.fillRect(x, y - high / 2, n, high * 0.16);
          if (b < 0.7) g.fillRect(x, y + high * 0.34, n, high * 0.16);
          if (a < 0.65) g.fillRect(x + n - high * 0.17, y - high * (b > 0.5 ? 0.5 : 0.1), high * 0.17, high * (b > 0.5 ? 1 : 0.6));
          x += n + high * (b > 0.86 ? 0.55 : 0.2);
        }
      });
    });
  }
  /** Every point by itself: metres across and up or down, the fractions, the place in space if the cloth were a tube, and its colour so far. */
  points(areas: readonly Cloth[], fn: (p: { c: Cloth; u: number; v: number; x: number; y: number; z: number }, was: RGB) => RGB | null) {
    for (const c of areas) {
      const a = CLOTH[c], x0 = Math.round(a.x * this.k), y0 = Math.round(a.y * this.k), w = Math.round(a.w * this.k), h = Math.round(a.h * this.k), px = this.g.getImageData(x0, y0, w, h), d = px.data, r = (a.w * a.mx) / a.turns / (2 * Math.PI);
      const flat = c === 'pocket', p = { c, u: 0, v: 0, x: 0, y: 0, z: 0 }, was: RGB = [0, 0, 0]; // one of each for all points: there are millions
      for (let i = 0; i < w; i++) {
        const u = ((i + 0.5) / w) * a.turns, t = (flat ? 0.34 + 0.32 * u : u) * 2 * Math.PI, R = flat ? 1 / (2 * Math.PI) : r, x = R * Math.sin(t), z = R * Math.cos(t);
        for (let j = 0; j < h; j++) {
          const v = (j + 0.5) / h, q = (j * w + i) * 4;
          p.u = u; p.v = v; p.x = x; p.y = v * a.h * a.my; p.z = z; was[0] = d[q]!; was[1] = d[q + 1]!; was[2] = d[q + 2]!;
          const to = fn(p, was);
          if (to) { d[q] = to[0]; d[q + 1] = to[1]; d[q + 2] = to[2]; }
        }
      }
      this.g.putImageData(px, x0, y0);
    }
  }
  /**
   * Draws across the seat, up to `half` metres to each side of the seam in the middle: metres as somebody behind sees them. Each leg has its
   * own half, and there the cloth is drawn out round the hip; `u` and `v` are fitted to the body, and small tiles follow them.
   */
  seat(half: number, draw: (g: CanvasRenderingContext2D) => void) {
    const a = CLOTH.shorts, turn = (a.w * a.mx) / a.turns, high = a.h * a.my, step = half / 7;
    for (const [c, m] of [['shorts', 1], ['shortsL', -1]] as const) {
      const place = (x: number, y: number) => {
        const u = 0.378 + 0.933 * x + 0.834 * y - 8.33 * x * y + 5.82 * x * x - 4.43 * y * y, v = 0.164 - 0.172 * x + 1.088 * y + 6.19 * x * y + 2.59 * x * x + 4.71 * y * y;
        return [m * u * turn, v * high] as const;
      };
      for (let i = 0; i < 7; i++) for (let j = -3; j < 3; j++) {
        const x = i * step, y = j * step, [px, py] = place(x, y), [rx, ry] = place(x + step, y), [dx, dy] = place(x, y + step);
        this.at(c, 0, 0, (g) => {
          g.transform((m * (rx - px)) / step, (m * (ry - py)) / step, (dx - px) / step, (dy - py) / step, px, py); g.translate(-m * x, -y);
          g.beginPath(); g.rect(m > 0 ? x - 0.0002 : -x - step - 0.0002, y - 0.0002, step + 0.0004, step + 0.0004); g.clip();
          draw(g);
        });
      }
    }
  }
  zip(ink: string) { for (const u of [0, 1]) this.box('torso', u - 0.0022, 0, u + 0.0022, 1, ink); }
  seams() { for (const u of [1 / 3, 2 / 3]) this.box('pocket', u - 0.002, 0, u + 0.002, 1, 'rgba(0,0,0,0.3)'); }
}

/** From the wearer's right (-1) round the chest or the back to their left (1). */
const across = (u: number) => Math.sin(u * 2 * Math.PI);

// ───────────────────────────────────────────────────────────── the rider's own

/** Deep blue on the right running into green on the left, with fine wavy lines, light green letters, black shorts and white socks. */
export function ownKit(canvas: HTMLCanvasElement) {
  const s = new Sheet(canvas), BLUE = rgb('#1b2d48'), GREEN = rgb('#265850'), SEA = rgb('#24485e'), LIME = '#84d98a';
  s.all('#1b3d57', 'torso', 'pocket', 'sleeve', 'sleeveL', 'collar'); s.all('#0d0e10', 'shorts', 'shortsL'); s.all('#eceae5', 'sock');
  let cell = -1, slow = 0, drift = 0;
  s.points(['torso', 'pocket', 'sleeve', 'sleeveL'], ({ c, u, v, x, y, z }) => {
    // What changes slowly is looked up every few points only.
    const now = Math.floor(v * 128); if (now !== cell) { cell = now; slow = noise(x * 9, y * 7, z * 9); drift = 9 * noise(x * 5, y * 5 + 8, z * 5); }
    const limb = c === 'sleeve' ? -1.05 : c === 'sleeveL' ? 0.95 : null, side = limb ?? across(c === 'pocket' ? 0.34 + 0.32 * u : u), t = smooth(-1.1, 1.05, side + 0.35 * slow + (limb === null ? 0.25 * (0.5 - v) : 0));
    const base = t < 0.5 ? blend(BLUE, SEA, t * 2) : blend(SEA, GREEN, t * 2 - 1);
    // Two fine patterns over each other make the slow waves.
    const warp = 0.03 * noise(x * 7 + 3, y * 7, z * 7), wave = Math.sin((y + warp + 0.4 * x * x) * 150 + drift), mesh = limb === null ? 0 : (Math.sin(u * 260) * Math.sin(v * 170) > 0.25 ? 1 : 0);
    const light = 1 + 0.13 * smooth(-0.35, 0.35, wave) - 0.06 + mesh * 0.35 * smooth(1, 0.1, v);
    return [base[0] * light, base[1] * light, base[2] * light];
  });
  // Three columns of letters running down the left chest, and again round both sleeves.
  for (const [c, u, v, high, step] of [['torso', 0.105, 0.73, 0.0145, 0.021], ['sleeve', 0.74, 0.55, 0.015, 0.022], ['sleeveL', 0.74, 0.55, 0.015, 0.022]] as const)
    for (const [i, shift] of [[-1, 0.004], [0, 0], [1, -0.004]] as const) s.at(c, u, v, (g) => {
      g.translate(i * step, shift); g.rotate(Math.PI / 2 + 0.12); g.scale(high / 72, high / 72);
      g.font = `italic 700 100px ${FONT.replace('"Arial Black", ', '')}`; g.fillStyle = LIME; g.textAlign = 'center'; (g as unknown as { letterSpacing: string }).letterSpacing = '26px';
      g.fillText('MAAP', 0, 36);
    });
  const check = (c: Cloth, u: number, v: number, cell: number) => s.at(c, u, v, (g) => { g.fillStyle = LIME; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.fillRect((i - 1.5) * cell, (j - 1.5) * cell, cell, cell); });
  check('torso', 0.945, 0.42, 0.0105); check('pocket', 0.86, 0.55, 0.009);
  s.zip('#0c1420'); s.seams();
  s.box('pocket', 0, 0.94, 1, 1, '#11263a');
  s.pair('shorts', 0, 0.87, 1.15, 1, '#141518');
  // A small round mark low on the front of the left leg.
  s.at('shortsL', 0.93, 0.76, (g) => { g.strokeStyle = g.fillStyle = '#d9d9d6'; g.lineWidth = 0.0014; g.beginPath(); g.arc(0, 0, 0.0062, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 0.0028, 0, 7); g.fill(); });
}

// ───────────────────────────────────────────────────────────── the teams

/** Deep teal that fades into pale blue at the hem, with soft streaks of light, broad thin letters, two patches on the right sleeve and white ribbed cuffs. */
function energus(s: Sheet) {
  const DEEP = rgb('#125571'), TEAL = rgb('#1c7d99'), SEA = rgb('#2ca3ba'), PALE = rgb('#93dbe8'), LIGHT = rgb('#a9e4ea'), INK = '#eef4f4', SOFT = 'rgba(226,240,243,0.82)', BLACK = '#0e0f12';
  s.all('#17718a', 'torso', 'pocket', 'sleeve', 'sleeveL'); s.all('#124f63', 'collar'); s.all(BLACK, 'shorts', 'shortsL'); s.all('#f1f0ec', 'sock');
  const bell = (d: number, w: number) => Math.exp(-(d * d) / (w * w));
  s.points(['torso', 'pocket', 'sleeve', 'sleeveL'], ({ c, u, v, x, y, z }) => {
    const soft = 0.05 * noise(x * 6, y * 5, z * 6);
    if (c === 'sleeve' || c === 'sleeveL') {
      // Dark at the shoulder, brighter towards the cuff, with a lit edge down the front.
      const t = v + soft;
      return blend(blend(blend(DEEP, TEAL, smooth(0, 0.35, t)), SEA, smooth(0.4, 0.8, t)), LIGHT, 0.4 * bell(u - 0.1 - 0.1 * v, 0.06) * smooth(0.05, 0.4, v));
    }
    const turn = c === 'pocket' ? 0.34 + 0.32 * u : u, h = (c === 'pocket' ? 0.05 + 0.22 * v : v) + soft, side = across(turn), front = Math.cos(turn * 2 * Math.PI);
    // Up the body: pale hem, sea blue, a dark wave over the belly that rises towards the wearer's right, teal chest, dark yoke.
    let k = blend(PALE, SEA, smooth(0.09, 0.3, h));
    k = blend(k, DEEP, 0.85 * bell(h - 0.4 + 0.07 * side, 0.115));
    k = blend(k, TEAL, 0.75 * bell(h - 0.63, 0.13)); k = blend(k, DEEP, 0.8 * smooth(0.74, 0.96, h));
    // Light that falls in: a bow down the left of the chest, and one from each armpit.
    const near = turn > 0.5 ? turn - 1 : turn, bow = near - 0.075 - 0.05 * Math.sin((h - 0.25) * 4.4);
    if (front > 0) k = blend(k, LIGHT, 0.5 * bell(bow, 0.017 + 0.02 * Math.max(0, bow > 0 ? 1.4 : 0)) * smooth(0.12, 0.3, h) * smooth(0.86, 0.7, h));
    else { const b = turn - 0.5 + 0.09 * Math.sin((h - 0.2) * 4.2) + 0.03; k = blend(k, LIGHT, 0.34 * bell(b, b > 0 ? 0.05 : 0.02) * smooth(0.1, 0.3, h) * smooth(0.9, 0.7, h)); }
    return blend(k, LIGHT, 0.4 * bell(Math.abs(near) - 0.2 + 0.12 * (h - 0.75), 0.028) * smooth(0.55, 0.72, h) * smooth(0.95, 0.8, h));
  });
  // The name across the chest, larger over the back, and on the middle pocket.
  s.strokes('torso', 0, 0.71, 'ENERGUS', { high: 0.03, wide: 1.16, gap: 0.3, line: 0.19, ink: INK });
  s.strokes('torso', 0.5, 0.71, 'ENERGUS', { high: 0.034, wide: 1.16, gap: 0.3, line: 0.19, ink: INK });
  s.strokes('pocket', 0.5, 0.52, 'E', { high: 0.036, wide: 1.25, line: 0.2, ink: INK });
  // Small print: two above the name on the right, a crest on the left, three below; none of it says anything.
  s.print('torso', 0.93, 0.835, [1], 0.0095, 0.045, INK, 3); s.print('torso', 0.93, 0.795, [1, 0.7], 0.0048, 0.036, SOFT, 4);
  s.at('torso', 0.09, 0.815, (g) => { g.strokeStyle = SOFT; g.lineWidth = 0.0016; g.beginPath(); for (const [x, y] of [[-0.012, 0.012], [-0.008, 0.002], [-0.013, -0.004], [-0.004, -0.006], [-0.003, -0.014], [0.003, -0.006], [0.012, -0.009], [0.006, 0.002], [0.012, 0.012], [0.002, 0.005], [-0.012, 0.012]] as const) g.lineTo(x, y); g.stroke(); });
  s.print('torso', 0.93, 0.635, [1], 0.0085, 0.062, INK, 8); s.print('torso', 0.93, 0.585, [1, 0.45], 0.0075, 0.06, INK, 15);
  s.at('torso', 0.085, 0.6, (g) => { g.strokeStyle = INK; g.lineWidth = 0.0028; g.lineJoin = 'round'; g.beginPath(); for (const [x, y] of [[-0.011, -0.022], [0.011, -0.022], [0.012, 0.002], [0, 0.016], [-0.012, 0.002]] as const) g.lineTo(x, y); g.closePath(); g.stroke(); });
  s.print('torso', 0.085, 0.545, [1], 0.008, 0.04, INK, 21);
  for (const [u, seed] of [[0.24, 31], [0.76, 37]] as const) s.print('torso', u, 0.46, [1], 0.015, 0.11, INK, seed, Math.PI / 2);
  s.print('torso', 0.5, 0.6, [1], 0.012, 0.12, SOFT, 41); s.print('torso', 0.5, 0.45, [0.8, 1], 0.01, 0.1, SOFT, 43);
  s.print('pocket', 0.17, 0.5, [1, 0.6], 0.009, 0.06, SOFT, 47); s.print('pocket', 0.83, 0.5, [1], 0.012, 0.06, SOFT, 49);
  // Right sleeve: a pale blue patch under an orange one, a wedge of yellow, small print above the cuff. Left sleeve: white letters down its length.
  s.shape('sleeve', 0.7, 0.5, '#a9c8f2', [[-0.04, -0.012], [0.036, -0.004], [0.034, 0.034], [-0.044, 0.026]]);
  s.shape('sleeve', 0.7, 0.5, '#e8662a', [[-0.026, -0.052], [0.02, -0.046], [0.036, -0.004], [-0.034, -0.011]]);
  s.print('sleeve', 0.72, 0.37, [1], 0.0125, 0.055, INK, 53, -Math.PI / 2 + 0.2);
  s.shape('sleeve', 0.93, 0.68, '#dfe34a', [[-0.004, 0.014], [0.02, -0.022], [0.018, 0.018]]);
  s.print('sleeve', 0.72, 0.755, [1, 0.6, 0.8], 0.0052, 0.055, SOFT, 57);
  s.print('sleeveL', 0.72, 0.45, [1], 0.016, 0.115, INK, 61, -Math.PI / 2); s.print('sleeveL', 0.75, 0.79, [1], 0.0065, 0.045, SOFT, 63);
  s.pair('sleeve', 0, 0.84, 1.15, 1, '#e6e8ec');
  for (let u = 0; u < 1.15; u += 0.016) s.pair('sleeve', u, 0.84, u + 0.005, 1, 'rgba(120,135,160,0.4)');
  // Shorts: the name down the outer side, its end in green; a broad band at the right hem, only print at the left; the E on the left thigh.
  for (const c of ['shorts', 'shortsL'] as const) s.strokes(c, 0.68, 0.6, 'ENERGUS', { high: 0.024, wide: 1.0, gap: 0.32, line: 0.17, ink: '#dfe6e8', turned: c === 'shorts' ? Math.PI / 2 : -Math.PI / 2, last: [5, '#57c08a'] });
  s.box('shorts', 0, 0.83, 1.15, 1, '#1f7f93'); s.print('shorts', 0.95, 0.9, [1], 0.011, 0.075, INK, 67);
  s.print('shortsL', 0.95, 0.92, [1, 0.8], 0.009, 0.085, '#c9d2d6', 71); s.strokes('shortsL', 0.86, 0.72, 'E', { high: 0.02, wide: 1.2, line: 0.2, ink: INK });
  for (const u of [0.72, 1.0]) s.print('sock', u, 0.3, [1], 0.008, 0.035, '#2597ab', 73);
  s.zip('#0b3340'); s.seams(); s.box('pocket', 0, 0.95, 1, 1, '#1a7f93');
}

/** White above, teal marbling below, heavy black letters. */
function siandien(s: Sheet) {
  const RAMP = ['#0b3f4e', '#0f6473', '#1d8797', '#0f6473', '#38a5b2', '#8fd0d6', '#eef3f1'].map(rgb), WHITE = rgb('#f0f0ec');
  s.all('#f0f0ec', 'torso', 'pocket', 'sleeve', 'sleeveL', 'collar'); s.all('#12161d', 'shorts', 'shortsL'); s.all('#f1efea', 'sock');
  s.points(['torso', 'pocket', 'sleeve', 'sleeveL'], ({ c, v, x, y, z }) => {
    const limb = c === 'sleeve' || c === 'sleeveL', h = c === 'pocket' ? 0.05 + 0.22 * v : limb ? 1.12 - 0.75 * v : v;
    // Marbling: long flowing lines, bent by noise and then by themselves.
    const wx = noise(x * 8, y * 9, z * 8 + 5), wy = noise(x * 7 + 7, y * 8, z * 7), q = noise(x * 5 + wx * 0.8, y * 14 + wy * 1.7, z * 5 + wx * 0.8), flow = Math.sin((y * 34 + wy * 2.6 + q * 2.8 + (x + z) * 5 + 0.5 * noise(x * 30, y * 40, z * 30)) * 1.7);
    const band = clamp((flow + 1) / 2, 0, 0.999) * (RAMP.length - 1), i = Math.floor(band), inkAt = blend(RAMP[i]!, RAMP[i + 1]!, smooth(0.2, 0.8, band - i));
    return blend(WHITE, inkAt, smooth(0.52, 0.34, h + 0.13 * q));
  });
  for (const [u, high, v] of [[0, 0.04, 0.8], [0.5, 0.046, 0.72]] as const) { s.text('torso', u, v, 'ŠIANDIEN', { high, ink: '#15171a', wide: 0.84, gap: 3 }); s.text('torso', u, v - 0.115, 'LENGVAI', { high, ink: '#15171a', wide: 0.9, gap: 5 }); }
  s.box('sleeveL', 0, 0.8, 1.15, 1, '#15171a');
  for (const c of ['shorts', 'shortsL'] as const) s.text(c, 0.7, 0.58, 'ŠIANDIEN', { high: 0.03, ink: '#eef0ee', turned: c === 'shorts' ? Math.PI / 2 : -Math.PI / 2, gap: 5 });
  s.zip('#8c9698'); s.seams();
}

/** Royal blue and navy with teal and magenta, a striped right sleeve, and a red disc for the O in the name. */
function colibri(s: Sheet) {
  const NAVY = '#151b40', ROYAL = '#2352c9', TEAL = '#1c958f', PINK = '#e83f78', STEEL = '#46618c';
  s.all(NAVY, 'torso', 'pocket', 'shorts', 'shortsL', 'collar'); s.all(ROYAL, 'sleeveL'); s.all('#f0efeb', 'sleeve'); s.all('#f2f1ed', 'sock');
  // Front, metres from the zip, v 0.55: wearer's right is on the left of the picture.
  s.shape('torso', 0, 0.55, ROYAL, [[-0.26, -0.27], [0.004, -0.27], [0.03, -0.1], [-0.02, 0.02], [-0.02, 0.12], [-0.09, 0.2], [-0.26, 0.2]]);
  s.shape('torso', 0, 0.55, PINK, [[0.012, -0.24], [0.075, -0.25], [0.058, -0.165], [0.02, -0.15]]);
  s.shape('torso', 0, 0.55, PINK, [[0.03, 0.06], [0.075, 0.03], [0.085, 0.1], [0.045, 0.13]]);
  s.shape('torso', 0, 0.55, TEAL, [[0.05, -0.27], [0.26, -0.27], [0.26, -0.18], [0.12, -0.13]]);
  // The sides, and the belly.
  for (const m of [-1, 1]) s.shape('torso', 0.5 - m * 0.25, 0.3, TEAL, [[-0.045 * m, -0.14], [0.05 * m, -0.05], [0.07 * m, 0.24], [-0.09 * m, 0.24], [-0.075 * m, 0.05]]);
  // The back repeats it the other way round.
  s.shape('torso', 0.5, 0.55, ROYAL, [[0.004, -0.27], [0.26, -0.27], [0.26, 0.05], [0.13, 0.12], [0.03, 0.06], [-0.03, -0.09]]);
  s.shape('torso', 0.5, 0.55, PINK, [[-0.09, -0.26], [-0.02, -0.26], [-0.035, -0.165], [-0.1, -0.18]]);
  s.shape('torso', 0.5, 0.55, TEAL, [[-0.26, -0.27], [-0.11, -0.27], [-0.14, -0.14], [-0.26, -0.06]]);
  s.shape('pocket', 0.5, 0.5, ROYAL, [[0.02, -0.1], [0.2, -0.1], [0.2, 0.1], [0.07, 0.1]]); s.shape('pocket', 0.5, 0.5, TEAL, [[-0.2, -0.1], [-0.11, -0.1], [-0.08, 0.1], [-0.2, 0.1]]); s.shape('pocket', 0.5, 0.5, PINK, [[-0.045, 0.02], [0.0, -0.02], [0.02, 0.05], [-0.03, 0.08]]);
  // Zebra: slanting stripes that swell and shrink.
  s.points(['sleeve'], ({ u, v, x, y, z }) => (Math.sin((v * 9 + 1.6 * Math.sin(u * 6.28) + 0.8 * noise(x * 20, y * 14, z * 20)) * 5.2) > 0.05 ? rgb('#14151a') : null));
  s.shape('sleeveL', 0.72, 0.62, TEAL, [[-0.12, 0.0], [0.02, -0.05], [0.12, 0.03], [0.12, 0.12], [-0.12, 0.12]]);
  for (const [u, v, k] of [[0, 0.77, 1.15], [0.5, 0.66, 1.35]] as const) {
    s.text('torso', u, v, 'C  LIBRI', { high: 0.036 * k, ink: '#f6f6f4', weight: 800, wide: 0.92, gap: 6, font: FONT.replace('"Arial Black", ', '') });
    s.at('torso', u, v, (g) => {
      g.translate(-0.0555 * k, 0); g.scale(k, k);
      g.fillStyle = '#e8353c'; g.beginPath(); g.arc(0, 0, 0.0185, 0, 7); g.fill();
      // A small bird: body, wing, long beak.
      g.fillStyle = '#f6f6f4'; g.beginPath(); g.moveTo(0.0165, -0.0085); g.lineTo(0.004, -0.0055); g.quadraticCurveTo(0.001, -0.009, -0.003, -0.005); g.lineTo(-0.0125, -0.0105); g.lineTo(-0.006, 0.0005); g.quadraticCurveTo(-0.006, 0.006, -0.011, 0.0115); g.quadraticCurveTo(0.001, 0.009, 0.005, -0.003); g.fill();
    });
    s.text('torso', u, v - 0.062 * k, 'CYCLING', { high: 0.0125 * k, ink: '#5fd0c8', weight: 700, gap: 22, font: FONT.replace('"Arial Black", ', '') });
  }
  for (const c of ['shorts', 'shortsL'] as const) s.shape(c, 0.7, 0.5, STEEL, [[-0.05, -0.25], [0.06, -0.25], [0.045, 0.2], [-0.04, 0.2]]);
  for (let i = 0; i < 6; i++) s.shape('shortsL', 0.7, 0.6 + i * 0.045, '#eef0f2', [[-0.045, 0.016], [0.045, -0.02], [0.045, -0.009], [-0.045, 0.027]]);
  s.pair('shorts', 0, 0.88, 1.15, 1, NAVY);
  s.zip('#0c0f24'); s.seams();
}

/** Patchwork: dots, stripes, zigzags and doodles in every colour, and the name lettered by hand. */
function topteam(s: Sheet) {
  const NAVY = '#1c2750', TURQ = '#35b4ba', LILAC = '#c7a3d6', PINK = '#ec6a8e', RED = '#e5472f', YELLOW = '#f2c132', GREEN = '#3fa36a', WHITE = '#f3f1ea', INK = '#17181d', BLUE = '#2c5fc0';
  s.all(NAVY, 'torso', 'pocket', 'shorts', 'shortsL', 'collar'); s.all(LILAC, 'sleeve'); s.all(WHITE, 'sleeveL'); s.all(TURQ, 'sock');
  type Pts = [number, number][];
  /** A patch with a pattern of its own, everything clipped to its outline. */
  const patch = (c: Cloth, u: number, v: number, pts: Pts, ground: string, pattern?: (g: CanvasRenderingContext2D) => void) => s.at(c, u, v, (g) => {
    g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); g.closePath(); g.save(); g.clip(); g.fillStyle = ground; g.fillRect(-1, -1, 2, 2); pattern?.(g); g.restore();
  });
  const dots = (ink: string, step: number, r: number) => (g: CanvasRenderingContext2D) => { g.fillStyle = ink; for (let i = -14; i < 15; i++) for (let j = -14; j < 15; j++) { g.beginPath(); g.arc((i + (j & 1) / 2) * step, j * step * 0.87, r, 0, 7); g.fill(); } };
  const lines = (ink: string, step: number, w: number, turned: number) => (g: CanvasRenderingContext2D) => { g.rotate(turned); g.fillStyle = ink; for (let i = -20; i < 21; i++) g.fillRect(-0.5, i * step, 1, w); };
  const zigzag = (inks: string[], step: number, tall: number) => (g: CanvasRenderingContext2D) => { g.lineWidth = step * 0.92; g.lineJoin = 'miter'; for (let i = -9; i < 10; i++) { g.strokeStyle = inks[((i % inks.length) + inks.length) % inks.length]!; g.beginPath(); for (let k = -12; k < 13; k++) g.lineTo(k * tall, i * step + (k & 1 ? tall * 0.6 : -tall * 0.6)); g.stroke(); } };
  const doodle = (ink: string, seed: number) => (g: CanvasRenderingContext2D) => {
    g.strokeStyle = ink; g.lineWidth = 0.0024; g.lineCap = 'round';
    for (let i = -7; i < 8; i++) for (let j = -7; j < 8; j++) {
      const a = lattice(i, j, seed), x = i * 0.021 + a * 0.005, y = j * 0.021 + lattice(j, i, seed) * 0.005, r = 0.0045 + 0.0025 * Math.abs(a);
      g.beginPath();
      if (a > 0.45) g.arc(x, y, r, 0, 7); else if (a > 0) { for (let t = 0; t < 14; t++) g.lineTo(x + Math.cos(t * 0.9) * r * (t / 13), y + Math.sin(t * 0.9) * r * (t / 13)); } else if (a > -0.5) for (let t = 0; t < 5; t++) g.lineTo(x + (t - 2) * r * 0.6, y + (t & 1 ? r : -r) * 0.6); else { g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); }
      g.stroke();
    }
  };
  // Front and back are cut from the same patches, turned round.
  for (const [u, m] of [[0, 1], [0.5, -1]] as const) {
    const flip = (p: Pts): Pts => p.map(([x, y]) => [x * m, y]);
    patch('torso', u, 0.55, flip([[-0.27, -0.28], [-0.03, -0.28], [-0.05, -0.12], [-0.27, -0.06]]), TURQ, dots(NAVY, 0.0125, 0.0024));
    patch('torso', u, 0.55, flip([[0.05, -0.28], [0.27, -0.28], [0.27, -0.09], [0.09, -0.13]]), NAVY, lines(WHITE, 0.0095, 0.0018, 0.5));
    patch('torso', u, 0.55, flip([[-0.27, -0.06], [-0.12, -0.1], [-0.08, 0.05], [-0.27, 0.09]]), PINK, lines(RED, 0.02, 0.009, -0.4));
    patch('torso', u, 0.55, flip([[-0.08, 0.05], [0.05, 0.02], [0.08, 0.16], [-0.1, 0.18]]), YELLOW, zigzag([GREEN, YELLOW, RED], 0.013, 0.012));
    patch('torso', u, 0.55, flip([[0.09, -0.02], [0.27, -0.05], [0.27, 0.13], [0.12, 0.1]]), WHITE, doodle(INK, 3));
    patch('torso', u, 0.55, flip([[-0.27, 0.09], [-0.1, 0.07], [-0.12, 0.33], [-0.27, 0.33]]), BLUE, dots(WHITE, 0.018, 0.003));
    patch('torso', u, 0.55, flip([[0.06, 0.15], [0.27, 0.13], [0.27, 0.33], [0.04, 0.33]]), LILAC, zigzag([PINK, LILAC], 0.012, 0.01));
    s.at('torso', u, 0.55, (g) => { g.translate(0.14 * m, -0.17); g.fillStyle = RED; g.beginPath(); g.arc(0, 0, 0.034, 0, 7); g.fill(); g.fillStyle = '#f59a3c'; g.beginPath(); g.arc(0, 0, 0.021, 0, 7); g.fill(); });
  }
  patch('pocket', 0.17, 0.5, [[-0.06, -0.1], [0.05, -0.1], [0.05, 0.1], [-0.06, 0.1]], TURQ, dots(NAVY, 0.0125, 0.0024)); patch('pocket', 0.5, 0.5, [[-0.052, -0.1], [0.052, -0.1], [0.052, 0.1], [-0.052, 0.1]], WHITE, doodle(INK, 5)); patch('pocket', 0.83, 0.5, [[-0.052, -0.1], [0.06, -0.1], [0.06, 0.1], [-0.052, 0.1]], YELLOW, zigzag([GREEN, YELLOW, RED], 0.013, 0.012));
  patch('sleeve', 0.55, 0.62, [[-0.2, -0.02], [0.2, -0.05], [0.2, 0.05], [-0.2, 0.06]], PINK, lines(RED, 0.016, 0.008, 0.3)); patch('sleeve', 0.55, 0.95, [[-0.2, -0.03], [0.2, -0.02], [0.2, 0.03], [-0.2, 0.03]], NAVY);
  s.at('sleeveL', 0.7, 0.45, doodle(INK, 9)); patch('sleeveL', 0.55, 0.92, [[-0.2, -0.03], [0.2, -0.02], [0.2, 0.05], [-0.2, 0.05]], TURQ);
  // Big target on the left thigh, doodles and yellow stripes elsewhere.
  s.at('shorts', 0.72, 0.45, (g) => { g.save(); g.beginPath(); g.rect(-0.12, -0.12, 0.2, 0.2); g.clip(); doodle('#8fb0ea', 12)(g); g.restore(); });
  for (const [r, ink] of [[0.062, RED], [0.05, WHITE], [0.042, NAVY], [0.02, '#f59a3c']] as const) s.at('shortsL', 0.78, 0.55, (g) => { g.fillStyle = ink; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); if (r === 0.042) { g.save(); g.clip(); dots(WHITE, 0.011, 0.002)(g); g.restore(); } });
  for (const c of ['shorts', 'shortsL'] as const) for (const v of [0.78, 0.83]) s.box(c, 0, v, 1.15, v + 0.022, YELLOW);
  s.pair('shorts', 0, 0.88, 1.15, 1, BLUE);
  for (let i = 0; i < 5; i++) s.box('sock', 0, 0.12 + i * 0.16, 1.15, 0.19 + i * 0.16, [PINK, YELLOW, BLUE, RED, WHITE][i]!);
  // The name: thin strokes that never sit quite straight.
  for (const [u, v, k] of [[0, 0.77, 1.15], [0.5, 0.67, 1.35]] as const) for (const edge of [true, false]) [...'TOP TEAM'].forEach((letter, i) => s.at('torso', u, v, (g) => {
    g.translate((i - 3.5) * 0.0265 * k, lattice(i, 2, 7) * 0.002); g.rotate(lattice(i, 4, 1) * 0.1); g.scale((0.034 * k) / 72, (0.034 * k) / 72);
    g.font = `700 100px ${FONT.replace('"Arial Black", ', '')}`; g.textAlign = 'center'; g.lineJoin = 'round';
    if (edge) { g.lineWidth = 18; g.strokeStyle = NAVY; g.strokeText(letter, 0, 36); } else { g.fillStyle = WHITE; g.fillText(letter, 0, 36); }
  }));
  s.zip(INK); s.seams();
}

/** The sign of Atletų kalvė, `w` metres wide: two open wheels, and a rider in one line between them. */
function forge(g: CanvasRenderingContext2D, w: number, ink: Ink, hub: Ink = ink) {
  g.save(); g.scale(w, w);
  g.strokeStyle = ink; g.lineWidth = 0.05; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.arc(-0.294, 0.067, 0.183, -0.75, -1.6 + 2 * Math.PI); g.bezierCurveTo(-0.27, -0.16, -0.21, -0.195, -0.08, -0.192); g.bezierCurveTo(0.14, -0.19, 0.13, -0.05, 0.05, -0.052); g.lineTo(-0.08, -0.052); g.lineTo(0.14, 0.055); g.stroke();
  g.beginPath(); g.arc(0.294, 0.058, 0.18, -2.75, 2.75); g.stroke();
  g.fillStyle = ink; g.beginPath(); g.ellipse(-0.33, -0.18, 0.042, 0.032, 0.4, 0, 7); g.fill();
  g.fillStyle = hub; for (const x of [-0.294, 0.294]) { g.beginPath(); g.arc(x, 0.062, 0.034, 0, 7); g.fill(); }
  g.restore();
}

/** Bright blue that runs through violet into pink, with a breath of mint; white seams round the arms, the Lithuanian flag at the cuffs, navy shorts with a violet hem. */
function kalve(s: Sheet) {
  const WHITE = '#e9eefb', NAVY = '#16244a', INDIGO = rgb('#4652e2'), BLUE = rgb('#1672f2'), AZURE = rgb('#1493ff'), VIOLET = rgb('#7a62dc'), PLUM = rgb('#a04aa8'), PINK = rgb('#ea6cc8'), ROSE = rgb('#ef7fb4'), MINT = rgb('#a6ead9');
  const HAND = '"Marker Felt", "Comic Sans MS", "Chalkboard SE", "Trebuchet MS", sans-serif', MAKER = '"DIN Alternate", Bahnschrift, "Arial Narrow", Arial, sans-serif';
  s.all('#3a62ea', 'torso', 'pocket', 'sleeve', 'sleeveL', 'collar'); s.all(NAVY, 'shorts', 'shortsL'); s.all('#e6e4ee', 'sock');
  s.points(['torso', 'pocket', 'sleeve', 'sleeveL'], ({ c, u, v, x, y, z }) => {
    const soft = 0.06 * noise(x * 5, y * 5, z * 5);
    // Sleeves: azure, the right one running out into mint, the left one into lilac.
    if (c === 'sleeve') return blend(blend(BLUE, AZURE, smooth(0, 0.3, v)), MINT, smooth(0.4, 0.72, v + soft));
    if (c === 'sleeveL') return blend(blend(BLUE, AZURE, smooth(0, 0.3, v)), rgb('#6f8cf0'), smooth(0.55, 0.85, v + soft));
    const turn = c === 'pocket' ? 0.34 + 0.32 * u : u, h = (c === 'pocket' ? 0.1 + 0.3 * v : v) + soft, left = across(turn), behind = 0.5 - 0.5 * Math.cos(turn * 2 * Math.PI);
    // The chest: indigo at the neck, blue, a violet belly and a plum hem, mint low on the right.
    let chest = blend(PLUM, VIOLET, smooth(0.08, 0.2, h)); chest = blend(chest, BLUE, smooth(0.2, 0.42, h)); chest = blend(chest, AZURE, 0.35 * smooth(0.45, 0.6, h) * smooth(0.8, 0.65, h)); chest = blend(chest, INDIGO, smooth(0.78, 0.98, h));
    chest = blend(chest, MINT, 0.5 * smooth(-0.55, -0.95, left) * smooth(0.45, 0.25, h));
    // The back: azure shoulders, violet waist, pink over the pockets, mint in their left corner.
    let back = blend(PINK, VIOLET, smooth(0.28, 0.5, h)); back = blend(back, AZURE, smooth(0.47, 0.66, h)); back = blend(back, INDIGO, 0.8 * smooth(0.86, 1, h));
    back = blend(back, MINT, 0.85 * smooth(0.1, 0.85, left) * smooth(0.26, 0.1, h));
    const side = smooth(0.72, 0.95, Math.abs(left)) * smooth(0.5, 0.36, h) * smooth(0.35, 0.6, behind);
    return blend(blend(chest, back, smooth(0.42, 0.62, behind)), ROSE, side);
  });
  // White seams round the armholes, from the shoulder down to the armpit, in front and behind.
  for (const u of [0.25, 0.75]) s.at('torso', u, 0.8, (g) => { g.strokeStyle = WHITE; g.lineWidth = 0.0065; g.beginPath(); g.moveTo(0.066, -0.12); g.bezierCurveTo(0.098, -0.03, 0.088, 0.07, 0, 0.078); g.bezierCurveTo(-0.088, 0.07, -0.098, -0.03, -0.066, -0.12); g.stroke(); });
  // Chest: the maker on the right, the club on the left. The back carries the club large, the pockets the maker.
  s.text('torso', 0.92, 0.845, 'GOBIK', { high: 0.0125, ink: WHITE, weight: 700, gap: 8, font: MAKER });
  s.at('torso', 0.08, 0.85, (g) => forge(g, 0.054, WHITE)); s.text('torso', 0.08, 0.795, 'atletukalve.lt', { high: 0.0072, ink: WHITE, weight: 700, gap: 4, font: HAND });
  s.at('torso', 0.5, 0.745, (g) => forge(g, 0.17, WHITE)); s.text('torso', 0.5, 0.607, 'atletukalve.lt', { high: 0.026, ink: WHITE, weight: 700, gap: 8, font: HAND });
  s.text('pocket', 0.6, 0.56, 'GOBIK', { high: 0.02, ink: WHITE, weight: 700, gap: 10, font: MAKER });
  // The flag: yellow above, green, red.
  for (const [i, ink] of ['#f5d21f', '#0f8a56', '#d8343c'].entries()) s.pair('sleeve', 0, 0.79 + i * 0.062, 1.15, i === 2 ? 1 : 0.852 + i * 0.062, ink);
  // Shorts: the club in every colour on the right thigh and the back, a violet hem with a word to the legs, written for whoever looks down at it.
  const bright = (g: CanvasRenderingContext2D) => { const f = g.createLinearGradient(-0.4, -0.2, 0.45, 0.2); ['#f06aa8', '#e8482f', '#8a4fd0', '#f2a23c', '#35b7a0', '#f06aa8'].forEach((ink, i, all) => f.addColorStop(i / (all.length - 1), ink)); return f; };
  s.at('shorts', 0.88, 0.64, (g) => forge(g, 0.066, bright(g))); s.text('shorts', 0.88, 0.71, 'atletukalve.lt', { high: 0.0085, ink: '#dfe4f4', weight: 700, gap: 4, font: HAND });
  s.at('shortsL', 0.42, 0.2, (g) => forge(g, 0.08, bright(g)));
  s.pair('shorts', 0, 0.86, 1.15, 1, '#b254b4');
  for (const c of ['shorts', 'shortsL'] as const) s.text(c, 0.95, 0.93, 'Shut up legs!', { high: 0.015, ink: WHITE, weight: 700, gap: 5, font: HAND, turned: Math.PI });
  s.zip(WHITE); s.seams();
  s.box('pocket', 0, 0, 1, 0.07, WHITE); s.box('torso', 0, 0.02, 1, 0.045, '#c65fc0');
}

/** The word of Blitz, `w` metres wide: leaning letters that end in points, a star for the bar of the t. No font has them. */
function flash(g: CanvasRenderingContext2D, w: number, ink: Ink) {
  g.save(); g.scale(w / 311, w / 311); g.translate(-156, -52); g.fillStyle = ink;
  g.beginPath(); g.moveTo(11.5, 0); g.lineTo(38.5, 0); g.quadraticCurveTo(34, 24, 27, 50); g.quadraticCurveTo(38, 30, 57, 29); g.bezierCurveTo(78, 29, 86, 42, 82, 60); g.bezierCurveTo(77, 90, 55, 108, 30, 107); g.quadraticCurveTo(8, 106, 1, 96); g.quadraticCurveTo(9, 48, 11.5, 0); g.closePath();
  g.moveTo(53, 40); g.bezierCurveTo(36, 46, 27, 74, 27, 92); g.bezierCurveTo(29, 99, 38, 97, 43, 88); g.bezierCurveTo(54, 72, 60, 54, 57, 43); g.quadraticCurveTo(56, 39, 53, 40); g.closePath(); g.fill('evenodd');
  g.beginPath(); g.moveTo(98, 0); g.lineTo(123, 0); g.quadraticCurveTo(116, 50, 111, 100); g.lineTo(85, 101); g.quadraticCurveTo(94, 50, 98, 0); g.fill();
  g.beginPath(); g.ellipse(144, 8, 14.5, 11, -0.15, 0, 7); g.fill();
  g.beginPath(); g.moveTo(133, 26.5); g.lineTo(156.5, 25); g.quadraticCurveTo(151, 60, 147, 96); g.lineTo(120, 97.5); g.quadraticCurveTo(128, 62, 133, 26.5); g.fill();
  g.beginPath(); g.moveTo(203, 2); g.quadraticCurveTo(203, 20, 212, 21); g.lineTo(236, 21); g.lineTo(234, 42); g.quadraticCurveTo(212, 40, 197, 47); g.bezierCurveTo(180, 58, 177, 80, 197, 80); g.quadraticCurveTo(216, 79, 234, 64); g.bezierCurveTo(224, 86, 206, 94, 189, 94); g.bezierCurveTo(160, 93, 152, 76, 159, 60); g.quadraticCurveTo(163, 49, 173, 43); g.lineTo(163, 41); g.lineTo(166, 29); g.quadraticCurveTo(192, 25, 203, 2); g.fill();
  g.beginPath(); g.moveTo(242, 23); g.quadraticCurveTo(278, 25, 311, 18); g.quadraticCurveTo(306, 32, 294, 46); g.lineTo(264, 82); g.quadraticCurveTo(290, 82, 304, 69); g.lineTo(301, 96); g.quadraticCurveTo(268, 90, 235, 95); g.quadraticCurveTo(236, 88, 242, 80); g.lineTo(274, 38); g.quadraticCurveTo(256, 37, 240, 45); g.closePath(); g.fill();
  g.restore();
}

/** Bands of blue, pink, teal and cream that wind round the body like oil on water, one pink sleeve and one of mint, and the name on everything. */
function blitz(s: Sheet) {
  const INK = '#15161b', WHITE = '#f1f0ec', BLACK = '#0f1013', MAKER = '"DIN Alternate", Bahnschrift, "Arial Narrow", Arial, sans-serif', PLAIN = FONT.replace('"Arial Black", ', '');
  s.all('#7f9fe0', 'torso', 'pocket', 'sleeve', 'sleeveL'); s.all('#7488dc', 'collar'); s.all(BLACK, 'shorts', 'shortsL'); s.all(WHITE, 'sock');
  // How high each band lies and its colour, from the hem up, at ten places round the body: from the zip over the left side and the spine.
  const ROUND: [number, [number, string][]][] = [
    [0, [[0.17, '#5c93e2'], [0.22, '#efb9c4'], [0.27, '#d6deac'], [0.33, '#7ac8c8'], [0.42, '#80c9d0'], [0.55, '#88cbdb'], [0.75, '#6da2e6'], [0.95, '#7b8fe2']]],
    [0.1, [[0.17, '#4b98e8'], [0.22, '#eac6ac'], [0.27, '#a6d0b8'], [0.32, '#76c6c8'], [0.395, '#f07fc6'], [0.51, '#4b92e8'], [0.7, '#8ed4e0'], [0.92, '#8ed4e0']]],
    [0.17, [[0.15, '#4b98e8'], [0.21, '#dce0b0'], [0.26, '#80cabd'], [0.31, '#76c6c8'], [0.37, '#e883d0'], [0.49, '#3f86e4'], [0.64, '#8ed4e0'], [0.92, '#8ed4e0']]],
    [0.25, [[0.1, '#dfe2b6'], [0.13, '#84ccc0'], [0.17, '#6cc2c8'], [0.2, '#96a0e0'], [0.25, '#ea82d0'], [0.36, '#2f76e0'], [0.5, '#74c4d0'], [0.9, '#8ed4e0']]],
    [0.35, [[0.17, '#f08cc4'], [0.28, '#f598c8'], [0.335, '#e8e6b6'], [0.37, '#66c2c8'], [0.41, '#ea86d8'], [0.49, '#2c70e0'], [0.62, '#4590ea'], [0.9, '#66bae6']]],
    [0.5, [[0.17, '#f48ac8'], [0.31, '#f6a2cc'], [0.42, '#eee4b4'], [0.5, '#60bec6'], [0.6, '#f082da'], [0.68, '#3a7ee8'], [0.8, '#5aa2ee'], [0.95, '#3d90e8']]],
    [0.65, [[0.21, '#3aacec'], [0.31, '#f79ecb'], [0.41, '#eee4b4'], [0.51, '#60bec6'], [0.62, '#ee8ede'], [0.7, '#bd94ea'], [0.8, '#aa94ea'], [0.95, '#7a96ec']]],
    [0.75, [[0.12, '#5ab6ea'], [0.24, '#f492c8'], [0.38, '#f7abc0'], [0.47, '#f2c4b2'], [0.54, '#8d8ae0'], [0.62, '#7d70d8'], [0.75, '#8672da'], [0.95, '#a080e0']]],
    [0.84, [[0.17, '#6fa6ea'], [0.25, '#ec9fdc'], [0.36, '#eea6cc'], [0.47, '#dce2b2'], [0.53, '#8cc8d6'], [0.62, '#8abce4'], [0.74, '#8c73da'], [0.95, '#8f7cdc']]],
    [0.92, [[0.17, '#7c94e6'], [0.22, '#eca2d2'], [0.28, '#f0bcbc'], [0.33, '#d6e0b0'], [0.41, '#7ac8c8'], [0.55, '#86c9da'], [0.74, '#8671da'], [0.95, '#8a78dc']]],
  ];
  // The low sun takes blue out of everything: these colours have more of it, and more strength, than they show.
  const lit = (hex: string): RGB => { const [r, g, b] = rgb(hex), grey = 0.3 * r + 0.6 * g + 0.1 * b, k = 1.16; return [grey + (r - grey) * k, grey + (g - grey) * k, (grey + (b - grey) * k) * 1.07 + 6]; };
  const bands = ROUND.map(([at, list]) => ({ at, high: list.map((l) => l[0]), ink: list.map((l) => lit(l[1])) }));
  bands.push({ ...bands[0]!, at: 1 });
  const PINK = lit('#f892c6'), CORAL = lit('#f58aa8'), VIOLET = lit('#9680e2'), MINT = lit('#86d2d8'), PALE = lit('#98d8e4');
  s.points(['torso', 'pocket', 'sleeve', 'sleeveL'], ({ c, u, v, x, y, z }) => {
    if (c === 'sleeve') return blend(blend(PINK, CORAL, smooth(0.35, 0.6, u) * smooth(1, 0.75, u)), VIOLET, smooth(0.6, 0.84, v + 0.05 * noise(x * 8, y * 6, z * 8)));
    if (c === 'sleeveL') return blend(MINT, PALE, smooth(0.35, 0.9, v));
    // The pockets lie where their panel stands on the back, so that the bands run on over them.
    const turn = c === 'pocket' ? 0.322 + 0.356 * u : u, h = (c === 'pocket' ? 0.189 + 0.211 * v : v) + 0.018 * noise(x * 7, y * 5, z * 7);
    let i = 0; while (i < bands.length - 2 && bands[i + 1]!.at <= turn) i++;
    const a = bands[i]!, b = bands[i + 1]!, k = smooth(0, 1, (turn - a.at) / (b.at - a.at)), high = (j: number) => lerp(a.high[j]!, b.high[j]!, k), ink = (j: number) => blend(a.ink[j]!, b.ink[j]!, k);
    let j = 0; while (j < a.high.length - 1 && high(j + 1) < h) j++;
    return j === a.high.length - 1 ? ink(j) : blend(ink(j), ink(j + 1), smooth(0.08, 0.92, (h - high(j)) / (high(j + 1) - high(j))));
  });
  // The club's motto on a cream oval with a smile, half behind the field with the name: on the chest, and small on the left shoulder.
  const motto = (g: CanvasRenderingContext2D) => {
    g.fillStyle = '#e4daa6'; g.beginPath(); g.ellipse(0.004, 0, 0.052, 0.036, -0.35, 0, 7); g.fill();
    g.fillStyle = INK; g.font = `800 100px ${PLAIN}`; g.textAlign = 'left';
    ['PROFESSIONAL', 'AMATEUR', 'CLUB'].forEach((word, i) => { g.save(); g.translate(-0.03, -0.0005 + i * 0.0088); g.scale(0.000079, 0.000079); g.fillText(word, 0, 0); g.restore(); });
    g.fillStyle = '#f6b53a'; g.beginPath(); g.arc(-0.042, 0.003, 0.0095, 0, 7); g.fill();
    g.strokeStyle = g.fillStyle = '#5a3412'; g.lineWidth = 0.0013; g.beginPath(); g.arc(-0.042, 0.0035, 0.005, 0.3, 2.84); g.stroke();
    for (const m of [-1, 1]) { g.beginPath(); g.arc(-0.042 + m * 0.0033, 0.0005, 0.0012, 0, 7); g.fill(); }
  };
  s.at('torso', 0.925, 0.79, motto); s.at('torso', 0.395, 0.885, motto);
  const field = (u: number, v: number, w: number, h: number, ink: string, name: number, tall: number) => s.at('torso', u, v, (g) => {
    g.fillStyle = ink; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 0.016); g.fill();
    g.save(); g.translate(0, 0.008); g.scale(1, tall); flash(g, name, INK); g.restore();
    g.translate(w * 0.29, -h / 2 + 0.013); g.scale(0.00013, 0.00013); g.font = `600 100px ${PLAIN}`; g.textAlign = 'center'; g.fillStyle = INK; g.fillText('@blitzcycling', 0, 0);
  });
  field(0, 0.58, 0.31, 0.158, '#a9dcf2', 0.272, 1.12); field(0.5, 0.765, 0.37, 0.124, '#9ccafb', 0.332, 0.86);
  s.text('torso', 0.91, 0.905, 'GOBIK', { high: 0.0125, ink: WHITE, weight: 700, gap: 8, font: MAKER });
  // A sponsor's block on a pink diamond, and again low on the right pocket; it says nothing.
  s.at('torso', 0.1, 0.81, (g) => { g.save(); g.rotate(Math.PI / 4); g.fillStyle = '#f2709e'; g.beginPath(); g.roundRect(-0.027, -0.027, 0.054, 0.054, 0.012); g.fill(); g.restore(); });
  s.print('torso', 0.1, 0.81, [0.8, 1, 0.9], 0.0074, 0.034, INK, 23); s.print('pocket', 0.84, 0.36, [0.8, 1, 0.9], 0.0115, 0.052, INK, 29);
  // The name just above both cuffs, up and down the thighs, and across the seat.
  s.seat(0.066, (g) => flash(g, 0.13, WHITE));
  for (const c of ['sleeve', 'sleeveL'] as const) s.at(c, 0.85, 0.82, (g) => flash(g, 0.112, INK));
  for (const [c, m] of [['shorts', 1], ['shortsL', -1]] as const) s.at(c, 0.68, 0.6, (g) => { g.rotate((m * Math.PI) / 2); flash(g, 0.175, WHITE); });
  s.pair('shorts', 0, 0.875, 1.15, 1, '#1b1b1f');
  s.zip(INK); s.seams();
  // The hem at the back is a band of plain light blue.
  s.box('torso', 0.31, 0, 0.69, 0.122, '#84ccf6'); s.box('torso', 0.31, 0.118, 0.69, 0.128, '#3f8fae');
}

// ───────────────────────────────────────────────────────────── three friends

/** A thin black wind vest over a bright yellow-green jersey full of short slanting dashes; black shorts. */
function vest(s: Sheet) {
  const NEON = '#b4d51c', INK = '#191d14', BLACK = '#121315';
  s.all(BLACK, 'torso', 'pocket', 'collar', 'shorts', 'shortsL'); s.all(NEON, 'sleeve', 'sleeveL'); s.all('#eeece7', 'sock');
  s.box('torso', 0, 0, 1, 0.172, NEON);
  // Every row is moved a little against the one above, so that the dashes never join into stripes.
  const dashes = (g: CanvasRenderingContext2D, w: number, h: number) => {
    const across = 0.0082, down = 0.0112;
    g.strokeStyle = INK; g.lineCap = 'butt';
    for (let j = Math.floor(-h / down); j <= h / down; j++) for (let i = Math.floor(-w / across) - 1; i <= w / across + 1; i++) {
      const x = (i + ((((j * 0.36) % 1) + 1) % 1)) * across, y = j * down + 0.0012 * lattice(i, j, 11);
      g.lineWidth = 0.0029; g.beginPath(); g.moveTo(x - 0.0023, y + 0.0042); g.lineTo(x + 0.0023, y - 0.0042); g.stroke();
      g.lineWidth = 0.0008; g.beginPath(); g.moveTo(x - 0.0023, y + 0.0042); g.lineTo(x - 0.0046, y + 0.0072); g.stroke();
    }
  };
  for (const c of ['sleeve', 'sleeveL'] as const) { s.at(c, 0.575, 0.5, (g) => dashes(g, 0.24, 0.15));
    // The very top of the shoulder is one row of the picture drawn out: there the dashes only darken the colour.
    s.box(c, 0, 0, 1.15, 0.022, '#7d9420'); s.box(c, 0, 0.9, 1.15, 0.908, 'rgba(25,29,20,0.55)'); }
  for (const u of [0, 0.25, 0.5, 0.75]) s.at('torso', u, 0.086, (g) => { g.beginPath(); g.rect(-0.1251, -0.0534, 0.2502, 0.1068); g.clip(); dashes(g, 0.14, 0.06); });
  // The hem of the vest, its zip in a flat seam, light folds of thin cloth, and a small round badge on the left of the chest.
  s.box('torso', 0, 0.172, 1, 0.2, '#0a0b0c');
  s.points(['torso', 'pocket'], ({ c, v, x, y, z }, was) => { if (c === 'torso' && v < 0.2) return null; const k = 1 + 0.42 * noise(x * 16 + y * 7, y * 26, z * 16); return [was[0] * k, was[1] * k, was[2] * k]; });
  for (const u of [0, 1]) s.box('torso', u - 0.011, 0.172, u + 0.011, 1, '#0c0d0e');
  s.at('torso', 0.1, 0.74, (g) => { g.fillStyle = '#e9eae8'; g.beginPath(); g.arc(0, 0, 0.0085, 0, 7); g.fill(); g.strokeStyle = '#1a1b1d'; g.lineWidth = 0.0011; g.beginPath(); g.arc(0, 0, 0.0068, 0, 7); g.stroke(); g.lineWidth = 0.0017; for (const a of [0.5, 1.55, 2.6]) { g.beginPath(); g.moveTo(-0.0036 * Math.cos(a), -0.0036 * Math.sin(a)); g.lineTo(0.0036 * Math.cos(a), 0.0036 * Math.sin(a)); g.stroke(); } });
  s.zip('#2a2c2f');
}

/** Off-white with long sleeves, four dark letters down each arm, a blue zip pull; navy shorts. */
function white(s: Sheet) {
  const CLOTH_WHITE = '#efede7', INK = '#2b3034', BLUE = '#2f6fd0';
  s.all(CLOTH_WHITE, 'torso', 'pocket', 'sleeve', 'sleeveL', 'collar', 'sock'); s.all('#2a3452', 'shorts', 'shortsL');
  // A fine honeycomb in the knit.
  s.points(['torso', 'pocket', 'sleeve', 'sleeveL', 'sock'], ({ u, v }, was) => { const k = 0.985 + 0.02 * Math.sin(u * 900) * Math.sin(v * 520); return [was[0] * k, was[1] * k, was[2] * k]; });
  for (const c of ['sleeve', 'sleeveL'] as const) s.at(c, 0.68, 0.45, (g) => {
    g.fillStyle = INK; g.textAlign = 'center'; g.font = `italic 700 100px ${FONT.replace('"Arial Black", ', '')}`;
    // They stand across the arm, one below the other, on a slight bow.
    [...'MAAP'].forEach((letter, i) => { const t = i - 1.5; g.save(); g.translate(0.006 - 0.0035 * t * t, t * 0.043); g.rotate(Math.PI / 2 - 0.1 * t); g.scale(0.034 / 72, 0.034 / 72); g.fillText(letter, 0, 36); g.restore(); });
  });
  s.zip('#c9c7c1');
  s.at('torso', 0, 0.9, (g) => { g.fillStyle = BLUE; g.fillRect(-0.0022, -0.006, 0.0044, 0.014); });
  // A pocket with a zip on the right hip, and a small mark beside it.
  s.at('torso', 0.8, 0.27, (g) => { g.strokeStyle = '#8d8f90'; g.lineWidth = 0.0022; g.beginPath(); g.moveTo(-0.004, -0.032); g.lineTo(0.004, 0.026); g.stroke(); g.fillStyle = BLUE; g.fillRect(-0.0072, -0.034, 0.0036, 0.012); });
  s.at('torso', 0.93, 0.2, (g) => { g.strokeStyle = INK; g.lineWidth = 0.0012; for (const x of [-0.003, 0, 0.003]) { g.beginPath(); g.moveTo(x - 0.004, 0.005); g.lineTo(x, -0.004); g.lineTo(x + 0.004, 0.005); g.stroke(); } });
  s.seams(); s.box('pocket', 0, 0.95, 1, 1, '#dcdad3');
  s.pair('shorts', 0, 0.9, 1.15, 1, '#232c47');
}

/** The kits of real teams and people; one of the friends has the same jersey as the rider. */
export type Outfit = Team | 'vest' | 'white' | 'own';
const OUTFITS: Record<Outfit, (s: Sheet) => void> = { energus, siandien, colibri, topteam, kalve, blitz, vest, white, own: (s) => ownKit(s.canvas) };

// ───────────────────────────────────────────────────────────── everybody else

export type Design = 'plain' | 'band' | 'yoke' | 'hoops' | 'fade' | 'slash' | 'halves' | 'express';
export interface Kit { design: Design; main: string; second: string; trim: string; sleeve: string; cuff: string; shorts: string; gripper: string; sock: string }

/** Dyed cloth and lacquer in daylight are duller than a colour picker suggests. */
export const worn = (ink: string, keep: number) => { const c = new THREE.Color(ink), grey = c.r * 0.25 + c.g * 0.65 + c.b * 0.1; return c.lerp(new THREE.Color(grey, grey, grey), 1 - keep); };

function plain(s: Sheet, chosen: Kit) {
  const kit = Object.fromEntries(Object.entries(chosen).map(([k, v]) => [k, k === 'design' ? v : `#${worn(v, 0.74).multiplyScalar(0.78).getHexString()}`])) as unknown as Kit;
  s.all(kit.main, ...BODY); s.all(kit.sleeve, 'sleeve', 'sleeveL'); s.all(kit.sock, 'sock'); s.all(kit.shorts, 'shorts', 'shortsL'); s.all(kit.cuff, 'collar');
  const { g } = s, W = s.canvas.width, H = W / 2;
  const shape = (ink: string, pts: [number, number][]) => { g.fillStyle = ink; g.beginPath(); for (const [u, v] of pts) g.lineTo(u * W, v * H); g.fill(); };
  switch (kit.design) {
    case 'express':
      // A bargain race jersey with a chequered waist and a little too much sponsor print.
      s.box('torso', 0, 0.51, 1, 0.78, kit.second);
      for (let i = 0; i < 24; i++) {
        const v = 0.35 + (i % 2) * 0.07;
        s.box('torso', i / 24, v, (i + 1) / 24, v + 0.07, kit.trim);
      }
      for (const u of [0, 0.5]) {
        s.text('torso', u, 0.65, 'AliExpress', { high: 0.049, ink: '#ffffff', italic: true, wide: 0.83 });
        s.print('torso', u, 0.84, [1, 0.7], 0.014, 0.17, kit.trim, 21);
      }
      s.text('pocket', 0.5, 0.53, 'PRO TEAM', { high: 0.028, ink: kit.trim, italic: true });
      for (const c of ['shorts', 'shortsL'] as const) s.text(c, 0.72, 0.56, 'AliExpress', { high: 0.032, ink: kit.trim, turned: c === 'shorts' ? Math.PI / 2 : -Math.PI / 2 });
      break;
    case 'band': s.box('torso', 0, 0.6, 1, 0.73, kit.second); s.box('torso', 0, 0.575, 1, 0.588, kit.trim); s.box('torso', 0, 0.742, 1, 0.755, kit.trim); break;
    case 'yoke': s.box('torso', 0, 0.7, 1, 1, kit.second); s.box('torso', 0, 0.675, 1, 0.7, kit.trim); break;
    case 'hoops': for (let i = 0; i < 6; i++) s.box('torso', 0, 0.12 + i * 0.125, 1, 0.165 + i * 0.125, kit.second); break;
    case 'fade': {
      const f = g.createLinearGradient(0, 0, 0, H);
      f.addColorStop(0.1, kit.second); f.addColorStop(0.3, kit.second); f.addColorStop(0.72, kit.main); f.addColorStop(1, kit.main);
      s.box('torso', 0, 0, 1, 1, f);
      s.box('pocket', 0, 0, 1, 1, kit.second);
      break;
    }
    // One broad stripe from the left hip over the chest to the right shoulder, and the other way down the back.
    case 'slash': for (const [w, ink] of [[0.16, kit.trim], [0.12, kit.second]] as const) for (const o of [-0.5, 0.5]) shape(ink, [[o + 0.12 - w, 0.1], [o + 0.12 + w, 0.1], [o + 0.88 + w, 0.95], [o + 0.88 - w, 0.95]]); s.all(kit.main, 'pocket'); break;
    case 'halves': shape(kit.second, [[0.5, 0], [1, 0], [1, 1], [0.5, 1]]); s.box('torso', 0.494, 0, 0.506, 1, kit.trim); break;
    case 'plain': for (const u of [0.2, 0.8]) s.box('torso', u - 0.03, 0.05, u + 0.03, 0.72, kit.second); break;
  }
  // The stripe may have run over the sleeves below it on the sheet.
  s.all(kit.sleeve, 'sleeve', 'sleeveL');
  s.zip('#101215');
  s.pair('sleeve', 0, 0.76, 1.15, 1, kit.cuff);
  if (kit.design === 'hoops') for (const v of [0.12, 0.38]) s.pair('sleeve', 0, v, 1.15, v + 0.12, kit.second);
  s.pair('shorts', 0, 0.87, 1.15, 1, kit.gripper);
  s.box('sock', 0, 0.12, 1.15, 0.17, kit.trim); s.box('sock', 0, 0.21, 1.15, 0.235, kit.trim);
  s.seams();
  s.box('pocket', 0, 0.9, 1, 1, kit.trim);
}

/** The kit of a team or of a friend, or an invented one, ready to wear. */
/** Draws a kit onto a square canvas. */
export function drawKit(canvas: HTMLCanvasElement, kit: Outfit | Kit) {
  const s = new Sheet(canvas);
  if (typeof kit !== 'string') plain(s, kit);
  else {
    OUTFITS[kit](s);
    // The same daylight for the teams, though their colours keep more of their strength.
    s.points(Object.keys(CLOTH) as Cloth[], (_p, [r, g, b]) => { const grey = r * 0.3 + g * 0.6 + b * 0.1; return [lerp(grey, r, 0.9) * 0.88, lerp(grey, g, 0.9) * 0.88, lerp(grey, b, 0.9) * 0.88]; });
  }
}
export function kitTexture(kit: Outfit | Kit, size = 1024): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  drawKit(canvas, kit);
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
