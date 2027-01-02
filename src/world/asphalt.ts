/**
 * What years of traffic and frost do to a country road, for the shader in road.ts. Only the long loop has it: how old and how worn its asphalt
 * is was noted by eye for every stretch (notes.json of the loop, `road`). Where exactly a crack or a mend lies is made up.
 */
import type { StreetData } from './paving';
import type { Route } from '../ride/route';
import { onPhone } from './device';
import type { Tiles } from './tiles';

/** For every `every` metres of the loop, whether a kerb holds the edges of the asphalt there: 1 with kerbs, else 0. Without them the edge crumbles. */
export function kerbed(route: Route, kerbs: StreetData['kerbs'], half: (s: number) => number, every: number): Uint8Array {
  const out = new Uint8Array(Math.ceil(route.length / every)), SQUARE = 12, near = new Map<string, [number, number][]>(), key = (e: number, n: number) => `${Math.floor(e / SQUARE)},${Math.floor(n / SQUARE)}`;
  // A long straight kerb may have points only at its ends.
  for (const line of kerbs) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let k = 0; k <= steps; k++) {
      const p: [number, number] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps], at = near.get(key(...p));
      if (at) at.push(p); else near.set(key(...p), [p]);
    }
  }
  for (let i = 0; i < out.length; i++) {
    const p = route.at(i * every), reach = half(i * every) + 1.2;
    for (let a = -1; a <= 1 && !out[i]; a++) for (let b = -1; b <= 1 && !out[i]; b++) if (near.get(key(p.x + a * SQUARE, p.n + b * SQUARE))?.some((q) => Math.hypot(q[0] - p.x, q[1] - p.n) < reach)) out[i] = 1;
  }
  return out;
}

/** The mean brightness of asphalt_clean_diffuse.jpg. */
const MEAN = 0.103;

/**
 * Goes before the paint. Knows x, s, s0, hw, p, a (the picture of the asphalt), c (the colour so far), wear 0..3, torn 0..1, lane (metres from the middle of the lane),
 * n1, n3 and `loose`, 1 where no kerb holds the edge. `range`: metres that the picture of the streets reaches on both sides of an edge.
 */
export const wearGlsl = () => /* glsl */ `
          float fine = fwidth(x) + 0.5 * fwidth(s0), side = x < 0.0 ? 0.0 : 1.0, grain = dot(a, vec3(0.3333)) / ${MEAN}, old = smoothstep(0.3, 1.8, wear), ed = hw - abs(x);
          // The tar between the stones wears off first, so light and dark ones stand out.
          c *= mix(1.0, clamp(0.30 + 0.72 * grain, 0.45, 2.1), 0.35 + 0.50 * old);
          if (fine < 0.012) c *= 1.0 + (vnoise(p * 105.0) - 0.5) * (0.5 + 0.5 * old) * (1.0 - smoothstep(0.004, 0.012, fine));
          // Wheels rub off the light dust in two tracks; between them oil drips and dirt stays.
          float swing = (vnoise(vec2(s * 0.03, side * 5.0)) - 0.5) * 0.35, rut = exp(-pow((abs(abs(x) - hw * 0.5 + swing) - 0.75) / 0.30, 2.0)), oil = exp(-pow((abs(x) - hw * 0.5 + swing) / 0.24, 2.0));
          c *= 1.0 + (0.10 + 0.06 * old) * rut * (0.5 + n1) - (0.07 + 0.09 * old) * oil * (0.3 + 1.1 * vnoise(vec2(s * 0.17, x * 2.0 + 60.0)));
          rRough -= 0.05 * rut;
          // The two lanes were not always laid in the same summer, and years of drips and dust leave stains.
          float batch = floor(s / 310.0 + 0.5 * side);
          c *= 1.0 + 0.20 * (hash12(vec2(batch, 11.0 + side)) - 0.5) * smoothstep(0.0, 0.05, abs(x));
          float stain = vnoise(p * vec2(0.9, 0.9) + 90.0) * 0.6 + vnoise(p * 2.7 + 40.0) * 0.4;
          c *= 1.0 - (0.10 + 0.14 * old) * smoothstep(0.56, 0.74, stain) + 0.10 * old * smoothstep(0.40, 0.24, stain);

          // Whole pieces of a lane laid anew, with straight cut edges sealed with tar. Newer asphalt is darker and closer.
          float pl = floor(s / 83.0), l1 = hash12(vec2(pl, 21.0 + side)), l2 = hash12(vec2(pl, 23.0 + side)), l3 = hash12(vec2(pl, 25.0 + side)), full = step(0.45, l3);
          vec2 ld = vec2(abs(abs(x) - hw * mix(0.70, 0.5, full)) - hw * mix(0.26, 0.485, full), abs(mod(s, 83.0) - 41.5) - (3.0 + 24.0 * l2 * l2));
          float laid = max(ld.x, ld.y), has = step(l1, 0.05 + 0.37 * old), laa = fine + 0.006, relaid = (1.0 - smoothstep(-laa, laa, laid)) * has;
          c = mix(c, a * mix(vec3(0.95, 0.96, 0.98), vec3(1.85, 1.82, 1.76), l3 * l3) * (0.9 + 0.2 * n1), relaid * 0.85);
          c *= 1.0 - 0.55 * band(abs(laid + (n3 - 0.5) * 0.015), 0.022, laa) * has;
          // A trench for a pipe or a cable, cut right across and filled again.
          float tc = floor(s / 171.0), t1 = hash12(vec2(tc, 31.0)), t2 = hash12(vec2(tc, 32.0));
          float trench = abs(mod(s, 171.0) - 85.0 - (t2 - 0.5) * 0.25 * x) - (0.28 + 0.35 * t2), cut_ = step(t1, 0.10 + 0.34 * old);
          c = mix(c, a * vec3(1.05, 1.05, 1.06), (1.0 - smoothstep(-laa, laa, trench)) * cut_ * 0.75);
          c *= 1.0 - 0.45 * band(abs(trench), 0.02, laa) * cut_;

          // Cracks filled with tar: black bands that run on for metres. Whole stretches have them, others none.
          float sealed_ = smoothstep(0.40, 0.52, vnoise(vec2(s * 0.011, 71.0)) + 0.22 * torn) * smoothstep(0.45, 0.8, wear) * (1.0 - relaid);
          if (sealed_ > 0.01 && fine < ${onPhone() ? '0.03' : '0.09'}) {
            float tar = cracks(p * vec2(0.9, 0.9) + 5.0, 0.20 + 0.26 * torn), width = 0.018 + 0.020 * vnoise(p * 1.3 + 9.0), taa = fine * 0.7 + 0.004;
            tar = (1.0 - smoothstep(width - taa, width + taa, tar)) * sealed_ * min(1.0, width / (0.4 * taa + 0.6 * width)) * (1.0 - smoothstep(0.05, 0.09, fine));
            c = mix(c, vec3(0.020, 0.020, 0.022), tar * 0.78); rRough = mix(rRough, 0.80, tar);
          }
          // Frost cracks a road straight across, again and again; those are sealed too, as is the seam between the lanes here and there.
          float fc = floor(s / 27.0), f1 = hash12(vec2(fc, 51.0)), f2 = hash12(vec2(fc, 52.0)), across = abs(mod(s, 27.0) - 5.0 - 17.0 * f2 - (f1 - 0.5) * 0.5 * x - (vnoise(vec2(x * 1.1, fc)) - 0.5) * 0.55 - (vnoise(vec2(x * 6.0, fc)) - 0.5) * 0.10);
          float ends = f1 < 0.25 ? step(0.0, x) : f1 > 0.8 ? step(x, 0.0) : 1.0, wide_ = 0.022 + 0.022 * vnoise(vec2(x * 1.7, fc + 9.0)), faa = fwidth(s0) * 0.7 + 0.004;
          float filled = across > 0.05 + faa ? 0.0 : (1.0 - smoothstep(wide_ - faa, wide_ + faa, across)) * min(1.0, wide_ / (0.5 * faa + 0.5 * wide_)) * ends * step(hash12(vec2(fc, 53.0)), 0.22 + 0.6 * old);
          float joint = (1.0 - smoothstep(0.020 - laa, 0.020 + laa, abs(x - 0.16 - wobble))) * smoothstep(0.50, 0.56, vnoise(vec2(s * 0.021, 61.0)) + 0.1 * old);
          filled = max(filled, joint * min(1.0, 0.03 / (laa + 0.01))) * (1.0 - relaid);
          c = mix(c, vec3(0.020, 0.020, 0.022), filled * 0.78); rRough = mix(rRough, 0.80, filled);

          // Somebody braked hard.
          float bc = floor(s / 260.0), b1 = hash12(vec2(bc, 41.0)), b2 = hash12(vec2(bc, 42.0)), bs = mod(s, 260.0) - 60.0 - 100.0 * b2, bl = 7.0 + 16.0 * b2;
          float skid = step(b1, 0.42) * smoothstep(0.0, 0.8 * bl, bs) * (1.0 - smoothstep(bl, bl + 0.4, bs)) * step(0.5, b2 > 0.5 ? side : 1.0 - side);
          c *= 1.0 - 0.42 * skid * band(abs(abs(abs(x) - hw * 0.5 + 0.0016 * bs * bs) - 0.74), 0.095, fine + 0.02) * (0.6 + 0.6 * n3);

          // Frost and lorries break the edge away where no kerb holds it, and gravel lies in the gaps.
          float bite = 0.0, gone_ = 0.0;
          if (ed < 1.3 && loose > 0.0) {
          bite = loose * smoothstep(0.3, 1.3, wear) * (0.05 + 0.34 * smoothstep(0.48, 0.86, vnoise(vec2(s * 0.45, 80.0 + side * 9.0))) + 0.16 * smoothstep(0.5, 0.8, vnoise(vec2(s * 2.1, 90.0 + side * 9.0)))) + (n3 - 0.5) * 0.05 * loose;
          gone_ = loose * (1.0 - smoothstep(bite - laa, bite + laa, ed)) * step(0.03, bite);
          c *= 1.0 - 0.35 * loose * smoothstep(0.3, 1.0, wear) * band(abs(ed - bite - 0.02), 0.02, laa);
          // Cracks along the edge come before that.
          float rim = abs(ed - bite - 0.30 - 0.35 * vnoise(vec2(s * 0.30, 100.0 + side * 9.0)) - 0.06 * vnoise(vec2(s * 2.6, side * 9.0)));
          c *= 1.0 - 0.45 * band(rim, 0.009, fine + 0.005) * loose * smoothstep(0.5, 1.2, wear) * smoothstep(0.40, 0.55, vnoise(vec2(s * 0.08, 110.0 + side * 9.0)));
          }`;

/**
 * How the asphalt of side streets, yards and junctions looks, for every square of the map: beside the loop as old and as worn as the loop's own there, farther
 * off of an age of its own. Two bytes for a square, as `placesTexture` takes them. Where the loop follows a path for bikes, its own asphalt tells
 * nothing of the streets; there they look like the road before and behind.
 */
export function around(route: Route, info: Pick<StreetData, 'asphalt'>, t: Tiles): Uint8Array {
  const out = new Uint8Array(t.cols * t.cols * 2), near = new Float32Array(t.cols * t.cols).fill(1e9), told = info.asphalt!, REACH = 3, EVERY = 4, own = new Map<number, [number, number]>();
  const paths = (route.data.beside ?? []).map((q) => [q.from * route.ds, (q.from + q.x.length) * route.ds] as const);
  const state = (s: number): [number, number] => { const q = told.filter((v) => v[0] <= s).at(-1) ?? told.at(-1)!; return [q[1], q[2]]; };
  const at = (s: number): [number, number] => {
    const path = paths.find(([a, b]) => s >= a && s < b);
    if (!path) return state(s);
    const [a, b] = [state(path[0] - 12), state(route.wrap(path[1] + 12))], f = (s - path[0]) / (path[1] - path[0]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  for (let c = 0; c < near.length; c++) {
    const e = c % t.cols, n = Math.floor(c / t.cols), age = Math.abs(Math.sin(Math.floor(e / 4) * 12.9898 + Math.floor(n / 4) * 78.233) * 43758.5453) % 1;
    out[c * 2] = 255 * (0.48 + 0.30 * age); out[c * 2 + 1] = 85 * (1.2 + 0.9 * age);
  }
  for (let i = 0; i < route.count; i += EVERY) {
    const u = (route.data.x[i]! - t.x0) / t.size, v = (t.n1 - route.data.n[i]!) / t.size, a = Math.floor(u), b = Math.floor(v), [tone, wear] = at(i * route.ds);
    for (let r = Math.max(0, b - REACH); r <= Math.min(t.cols - 1, b + REACH); r++) for (let c = Math.max(0, a - REACH); c <= Math.min(t.cols - 1, a + REACH); c++) {
      const k = r * t.cols + c, d = Math.hypot(c + 0.5 - u, r + 0.5 - v) * t.size;
      if (d >= near[k]!) continue;
      if (near[k]! > 1e8) { own.set(k, [out[k * 2]!, out[k * 2 + 1]!]); }
      near[k] = d;
      const f = Math.min(1, Math.max(0, (d - 36) / 50)), [a0, a1] = own.get(k)!;
      out[k * 2] = tone * 255 + (a0 - tone * 255) * f; out[k * 2 + 1] = wear * 85 + (a1 - wear * 85) * f;
    }
  }
  return out;
}

const f1 = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
/** GLSL: `vec3 openAsphalt(vec2 p, vec3 at, float aa, float n3)`, asphalt that lies beside or between the lanes of the loop; `at` is the picture of the stones there. Goes after `streetMap(…).glsl`. */
export const openGlsl = (t: Tiles) => /* glsl */ `
        vec2 stateAt(vec2 p) {
          vec2 g = (p + vec2(${f1(-t.x0)}, ${f1(t.n1)})) / ${f1(t.size)} - 0.5, i = floor(g), k = g - i; ivec2 o = ivec2(clamp(i, vec2(0.0), vec2(${t.cols - 2}.0)));
          return mix(mix(texelFetch(uStreetPlaces, o, 0).ba, texelFetch(uStreetPlaces, o + ivec2(1, 0), 0).ba, k.x), mix(texelFetch(uStreetPlaces, o + ivec2(0, 1), 0).ba, texelFetch(uStreetPlaces, o + ivec2(1, 1), 0).ba, k.x), k.y) * vec2(1.0, 3.0);
        }
        vec3 openAsphalt(vec2 p, vec3 at, float aa, float n3) {
          vec2 state = stateAt(p); float old = smoothstep(0.3, 1.8, state.y), grain = dot(at, vec3(0.3333)) / ${MEAN};
          vec3 as = at * mix(vec3(0.80, 0.81, 0.83), vec3(2.70, 2.62, 2.48), state.x) * (0.86 + 0.3 * fbm(p * 0.05)) * mix(1.0, clamp(0.30 + 0.72 * grain, 0.45, 2.1), 0.35 + 0.50 * old);
          float ca = aa * 0.6; if (ca < 0.12) as *= 1.0 - 0.62 * old * (1.0 - smoothstep(0.008 - ca, 0.024 + ca, cracks(p, 0.16 + 0.10 * state.y))) * (0.6 + 0.4 * n3) * min(1.0, 0.045 / (0.016 + ca));
          vec2 pc = floor(p / 13.0), pf = p - pc * 13.0; float h1 = hash12(pc), h2 = hash12(pc + 7.0), h3 = hash12(pc + 13.0);
          vec2 pd = abs(mat2(cos(h3), sin(h3), -sin(h3), cos(h3)) * (pf - 6.5)) - vec2(0.7 + 1.6 * h2, 0.5 + 1.1 * h3); float pin = max(pd.x, pd.y) + (n3 - 0.5) * 0.08;
          as = mix(as, as * 0.62, (1.0 - smoothstep(-aa - 0.01, aa + 0.01, pin)) * step(h1, 0.03 + 0.22 * old) * 0.75);
          float stain = vnoise(p * 0.9 + 90.0) * 0.6 + vnoise(p * 2.7 + 40.0) * 0.4;
          return as * (1.0 - (0.10 + 0.14 * old) * smoothstep(0.56, 0.74, stain) + 0.10 * old * smoothstep(0.40, 0.24, stain));
        }`;

/** Goes after the paint and the litter along the edges. `dirt`: 1 where an unpaved track joins on this side, else 0. */
export const CARRIED = /* glsl */ `
          // Tractors and cars bring sand and stones along from the tracks, in a fan that thins out toward the middle.
          float fan = smoothstep(0.15, 0.95, dirt + (n1 - 0.5) * 0.5) * smoothstep(2.4, 0.1, ed + (n1 - 0.5) * 1.4 + (n3 - 0.5) * 0.5);
          if (fan > 0.001) {
            float strewn = smoothstep(1.0 - 0.95 * fan, 1.12 - 0.70 * fan, vnoise(p * 13.0) * 0.30 + vnoise(p * 41.0) * 0.40 + 0.30 * clamp(grain * 0.6, 0.0, 1.0));
            c = mix(c, vec3(0.36, 0.29, 0.20) * (0.55 + 0.45 * grain), max(strewn * 0.65, 0.60 * fan * fan));
          }
          // Single stones and grit a little way in from any edge without a kerb.
          if (fine < 0.05 && ed < 1.1) {
            float grit = step(0.05, loose) * smoothstep(0.80, 0.88, vnoise(p * 23.0) - 0.55 * smoothstep(0.1, 1.1, ed) + 0.10 * min(shoulder, 1.5)) * (1.0 - smoothstep(0.02, 0.05, fine));
            c = mix(c, vec3(0.34, 0.31, 0.26) * (0.4 + 0.9 * hash12(floor(p * 23.0))), grit * 0.8);
          }
          c = mix(c, mix(lc * 0.9, vec3(0.27, 0.235, 0.18) * (0.3 + 0.75 * grain), 0.6), gone_ * 0.92);
          rRough = mix(rRough, 0.95, max(gone_, fan * 0.8));`;

/** The deck of a bridge for bikes, over all that was painted before: planks across the way, grey and split by the weather, with a gap between any two. Each deck: from, to, colour. */
export const planked = (decks: [number, number, string][]) => decks.map(([from, to, colour]) => /* glsl */ `
          if (s > ${from.toFixed(1)} && s < ${to.toFixed(1)}) {
            float across_ = s / 0.145, plank = floor(across_), off_ = abs(across_ - plank - 0.5) * 0.145, fade = 1.0 - smoothstep(0.04, 0.12, aas);
            float gap = mix(0.10, smoothstep(0.0665 - aas, 0.0665 + aas, off_), fade), own = hash12(vec2(plank, 9.0));
            float grain_ = fbm(vec2(x * 1.6 + own * 40.0, s * 34.0)), split = smoothstep(0.62, 0.72, vnoise(vec2(x * 2.2 + own * 17.0, s * 60.0))) * fade;
            float nail = band(length(vec2(abs(abs(x) - hw * 0.72), off_ - 0.035)), 0.006, aas) * fade;
            c = ${colour} * (0.72 + 0.42 * own) * (0.70 + 0.62 * grain_) * (1.0 - 0.35 * split) * (1.0 - 0.55 * nail);
            c *= 1.0 - 0.12 * smoothstep(0.5, 0.0, abs(x)) * (0.5 + n1); // worn where everybody rides
            c *= 1.0 - 0.82 * gap;
            diffuseColor.rgb = c; rRough = 0.86; rBump = vec2((grain_ - 0.5) * 0.35, (own - 0.5) * 0.16) * fade;
          }`).join('');
