/**
 * The hedges noted along the long loops (notes.json in tools/ruda and tools/bezdonys), as lines: how a clipped one runs through its bends, so that fences.ts can draw
 * it as one skin, and where the bushes stand of which the others are made, thickets, bushes and lilac, which understorey.ts plants one by one.
 */
import type { P2, RGB } from './buildings';
import type { Front, Seedling } from './front';
import { rng, type Bush } from './treegen';
import { MAP } from '../maps';

type Hedge = Front['hedges'][number];

/** One piece of a hedge, the points next to it if it goes on, and metres from where the hedge begins. */
export interface Run { line: P2[]; before?: P2; after?: P2; from: number }
/** Long hedges come in pieces that share their end points. Says for each piece how it goes on. */
export function runs(hedges: Hedge[]): Run[] {
  const same = (a?: Hedge, b?: Hedge) => !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3].length > 1 && b[3].length > 1 && a[3].at(-1)![0] === b[3][0]![0] && a[3].at(-1)![1] === b[3][0]![1];
  let from = 0;
  return hedges.map((h, i) => {
    const was = hedges[i - 1], next = hedges[i + 1], on = same(was, h);
    from = on ? from + was![3].reduce((s, p, k, l) => (k ? s + Math.hypot(p[0] - l[k - 1]![0], p[1] - l[k - 1]![1]) : 0), 0) : 0;
    return { line: h[3], ...(on && { before: was![3].at(-2)! }), ...(same(h, next) && { after: next![3][1]! }), from };
  });
}

/** Hedges of the open map as clipped ones: in pieces of up to 16 m, open where `shut` says that something passes, and left out where a noted one stands already. */
export function mapped(lines: P2[][], noted: Hedge[], shut: (e: number, n: number) => boolean): Hedge[] {
  const known = noted.flatMap((h) => h[3]), out: Hedge[] = [];
  for (const l of lines) {
    let line: P2[] = [];
    const cut = () => { if (line.length > 1) out.push(['green wall', 1.5, 0.84, line]); line = []; };
    const all = l.flatMap((a, i): P2[] => { const b = l[i + 1]; if (!b) return [a]; const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
    let last: P2 | null = null; // where the two meet, one step further, so that no gap stays between them
    for (const p of all) {
      if (shut(p[0], p[1])) { cut(); last = null; continue; }
      if (known.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.6)) { if (line.length) line.push(p); cut(); last = p; continue; }
      if (last) line.push(last);
      line.push(p); last = null;
      if (line.length > 16) { cut(); line = [p]; }
    }
    cut();
  }
  return out;
}

const toward = (a: P2, b: P2): P2 => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
/** Points along a piece, about `step` metres apart, each with the way the hedge runs there: in a bend halfway between before and after. `wide`: how much broader a cut at that slant is. */
export function rings({ line, before, after }: Run, step: number): { p: P2; d: P2; wide: number; u: number }[] {
  const ways = line.map((p, i) => {
    const a = line[i - 1] ?? before, b = line[i + 1] ?? after, u = a ? toward(a, p) : toward(p, b!), v = b ? toward(p, b) : u, d = toward([-u[0], -u[1]], v);
    return { d: d[0] || d[1] ? d : v, wide: 1 / Math.max(0.7, d[0] * u[0] + d[1] * u[1]) };
  });
  const out: { p: P2; d: P2; wide: number; u: number }[] = [];
  let u = 0;
  for (let i = 0; i < line.length; i++) {
    const a = line[i]!, b = line[i + 1], A = ways[i]!, B = ways[i + 1];
    out.push({ p: a, ...A, u });
    if (!b || !B) break;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / step));
    for (let k = 1; k < n; k++) { const t = k / n, mix = (x: number, y: number) => x + (y - x) * t; out.push({ p: [mix(a[0], b[0]), mix(a[1], b[1])], d: toward([0, 0], [mix(A.d[0], B.d[0]), mix(A.d[1], B.d[1])]), wide: mix(A.wide, B.wide), u: u + l * t }); }
    u += l;
  }
  return out;
}

/** A bush beside the road: where, what, how wide and high in metres, and from how far away it is seen. `pick` is 0..1, for its colour and the way it is turned. */
export interface Sprout { e: number; n: number; kind: Bush; wide: number; high: number; pick: number; far: number; tone?: RGB }
/** What closes a hedge from the ground up, and the looser kinds that stand in between now and then. */
const WILD: Record<'thicket' | 'bushes' | 'lilac', [close: Bush[], loose: Bush[]]> = {
  thicket: [['willow', 'willow', 'willow', 'lilac', 'willow'], ['birch', 'hazel', 'birch', 'cherry']],
  bushes: [['lilac', 'willow', 'lilac'], ['cherry', 'rowan', 'hazel', 'dark']],
  lilac: [['lilac'], []],
};
export const isWild = (kind: Hedge[0]): kind is keyof typeof WILD => kind in WILD;

/** What is planted here one by one: young trees, and the low round bushes of a garden with leaves in the colour of gold or of dark wine. */
const YOUNG: Record<Seedling, RGB | null> = { pine: null, spruce: null, young: null, 'gold bush': [3.5, 2.4, 0.4], 'red bush': [1.35, 0.34, 0.75] };
export const isSeedling = (what: string): what is Seedling => what in YOUNG;

/** The little trees and bushes noted one by one beside the road. */
export function* seedlings(plants: Front['plants']): Generator<Sprout> {
  for (const [e, n, what, high, wide] of plants) {
    if (!isSeedling(what)) continue;
    const one = { e, n, wide, high, pick: rng(Math.round(e * 13 + n * 7) + 700001)(), far: Math.max(160, high * 45) }, tone = YOUNG[what];
    if (tone) yield { ...one, wide: wide * 1.25, high: high * 0.82, kind: 'garden', tone }; // seen was the thick of it, not its longest twigs: low and round
    else yield { ...one, kind: what === 'young' ? 'maples' : wide >= high * 1.3 ? what as Bush : high < 4 ? 'conifer' : 'fir' };
  }
}

/** The bushes of all hedges that nobody clips, set so close that they grow into each other: in rows, as many as fit. The front one is lower, as the light comes from there. */
export function* sprouts(hedges: Hedge[]): Generator<Sprout> {
  for (const [kind, high, wide, line] of hedges) {
    if (!isWild(kind)) continue;
    const airy = !!MAP.wild && kind !== 'lilac', far_ = kind === 'thicket' ? 1.9 : high < 1.7 ? 2.5 : 1.8; // round Bezdonys one sees between the stems
    const [close, loose] = MAP.wild && kind === 'thicket' ? [['willow', 'birch', 'hazel', 'willow', 'cherry'] as Bush[], WILD.thicket[1]] : airy ? [['hazel', 'birch', 'willow', 'cherry', 'hazel'] as Bush[], WILD.bushes[1]] : WILD[kind], rnd = rng(Math.round(line[0]![0] * 13 + line[0]![1] * 7) + 700001), most = Math.min(1.7, Math.max(0.35, high * 0.45)), r = Math.min(wide / 2, most), rows = Math.max(1, Math.round((wide - 2 * r) / (r * (airy ? 1.9 : 1.25))) + 1);
    for (let row = 0; row < rows; row++) {
      const across = rows > 1 ? (row / (rows - 1) - 0.5) * (wide - 2 * r) : 0, step = r * (rows > 1 ? 1.15 : 0.95) * (airy ? far_ : 1);
      let due = (rnd() + (row % 2 ? 0.5 : 0)) * step * 0.6;
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i]!, b = line[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, d = toward(a, b);
        for (; due < l; due += step * (0.85 + rnd() * 0.3)) {
          const o = across + (rnd() - 0.5) * r * 0.5, pick = rnd(), wood = kind === 'thicket' && high > 3, more = rnd() < (wood ? 0.3 : 0.2) && loose[Math.floor(rnd() * loose.length)], tall = high * ((wood ? 0.55 : 0.74) + rnd() * (wood ? 0.55 : 0.36)) * (rows > 1 && row === rows - 1 ? 0.82 : 1);
          const one = { e: a[0] + d[0] * due + d[1] * o, n: a[1] + d[1] * due - d[0] * o, wide: 2 * r * (0.95 + rnd() * 0.35), pick, far: Math.max(120, Math.min(300, high * 70)) };
          yield { ...one, kind: high < 1.7 && kind === 'bushes' && !airy ? 'garden' : close[Math.floor(pick * 97) % close.length]!, high: tall };
          if (more) yield { ...one, e: one.e + d[0] * r * 0.5, n: one.n + d[1] * r * 0.5, kind: more, high: high * (1 + rnd() * (wood ? 0.7 : 0.12)) }; // young trees come up out of a thicket
        }
        due -= l;
      }
    }
  }
}
