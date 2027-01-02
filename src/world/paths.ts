/**
 * What years do to ways for bikes and feet, for the shaders in road.ts and crossroads.ts. Nobody drives there, so there are no tracks of wheels and no oil: frost cracks them across, roots lift
 * them, and from the sides grass, moss, sand and needles creep in. Where exactly is made up. All three read `street(p)`, the picture of the streets.
 */

/** Metres from the middle to the edge: a way narrower than this is a path for bikes. */
export const NARROW = 1.6;

/** What lies on a path under trees: needles in all directions and, more seldom, leaves of a birch. `want` 0..1, how much. Only close to the eye. */
export const strewnGlsl = /* glsl */ `
        vec2 strewn(vec2 p, float want) {
          float needle = 0.0, leaf = 0.0;
          for (int k = 0; k < 3; k++) {
            vec2 g = p / (0.11 + 0.035 * float(k)) + float(k) * 17.3, i = floor(g), f = g - i - 0.5; float h = hash12(i + float(k) * 7.0), a = hash12(i + 3.7) * 6.28; if (h > want) continue;
            f -= (vec2(hash12(i + 11.0), hash12(i + 23.0)) - 0.5) * 0.4; vec2 r = vec2(f.x * cos(a) + f.y * sin(a), f.y * cos(a) - f.x * sin(a));
            if (k < 2) needle = max(needle, (1.0 - smoothstep(0.012, 0.030, abs(r.y + r.x * r.x * 0.25))) * step(abs(r.x), 0.30));
            else if (h < want * 0.30) leaf = max(leaf, 1.0 - smoothstep(0.85, 1.0, length(r / vec2(0.15, 0.10 * (1.0 - 0.45 * clamp(r.x / 0.15, -1.0, 1.0))))));
          }
          return vec2(needle, leaf);
        }`;

/**
 * Goes after the mends of the road and before its paint; undoes all that cars have done. Knows what `wearGlsl` in asphalt.ts knows, and besides `aged`, n2 and `patched`. Leaves behind `crept`, 0..1, and
 * its colour `turf_`: what has grown or blown over the edges, laid on last of all by `CREPT`.
 */
export const pathGlsl = /* glsl */ `
          float crept = 0.0; vec3 turf_ = vec3(0.0);
          if (hw < ${NARROW.toFixed(1)}) {
            patched = 0.0; filled = 0.0; gone_ = 0.0; rRough = 0.90;
            c = a * mix(vec3(0.80, 0.81, 0.83), vec3(2.70, 2.62, 2.48), clamp(aged.x + 0.14 * (vnoise(vec2(s * 0.02, 21.0)) - 0.5), 0.0, 1.0)) * (0.90 + 0.20 * n2) * mix(1.0, clamp(0.30 + 0.72 * grain, 0.45, 2.1), 0.62);
            if (fine < 0.012) c *= 1.0 + (vnoise(p * 105.0) - 0.5) * 0.75 * (1.0 - smoothstep(0.004, 0.012, fine));
            // It was laid in pieces of some hundred metres, each from another lorry.
            c *= 0.95 + 0.10 * hash12(vec2(floor(s / 137.0), 5.0));
            // Tyres of bikes and shoes keep the middle clean; towards the edges it goes dark and a little green.
            float clean = exp(-pow((x + 0.12 * sin(s * 0.021)) / (hw * 0.55), 2.0)), damp_ = smoothstep(0.30, 0.75, fbm(p * 0.21 + 30.0));
            c *= 0.90 + 0.16 * clean; c = mix(c, c * vec3(0.66, 0.74, 0.50), (1.0 - clean) * damp_ * 0.55);
            float blot = vnoise(p * 1.3 + 90.0) * 0.55 + vnoise(p * 4.1 + 40.0) * 0.45; c *= 1.0 - 0.17 * smoothstep(0.55, 0.75, blot) + 0.10 * smoothstep(0.42, 0.25, blot);
            // Frost: thin cracks right across, some only to the middle, old ones with moss in them.
            float kc = floor(s / 11.0), k1 = hash12(vec2(kc, 151.0)), k2 = hash12(vec2(kc, 152.0)), k3 = hash12(vec2(kc, 153.0)), kaa = fwidth(s0) * 0.7 + 0.002;
            float ka = abs(mod(s, 11.0) - 2.0 - 7.0 * k2 - (k1 - 0.5) * 0.7 * x - (vnoise(vec2(x * 1.4, kc)) - 0.5) * 0.45 - (vnoise(vec2(x * 7.0, kc)) - 0.5) * 0.09), kw = 0.004 + 0.012 * k3 * k3 + 0.006 * vnoise(vec2(x * 5.0, kc + 3.0));
            float split_ = (1.0 - smoothstep(kw - kaa * 0.5, kw + kaa, ka)) * min(1.0, 2.4 * kw / (kaa + kw)) * step(k1, 0.30 + 0.45 * smoothstep(0.2, 1.6, wear)) * (k3 < 0.35 ? smoothstep(-0.1, 0.25, k2 > 0.5 ? x : -x) : 1.0);
            // Roots of the trees beside it: a crack that comes in from one edge and runs along for a few metres; the asphalt over it is lifted a little and pale.
            float rc = floor(s / 47.0), r1 = hash12(vec2(rc, 161.0)), r2 = hash12(vec2(rc, 162.0)), rs = mod(s, 47.0) - 8.0 - 22.0 * r2, away = r1 > 0.5 ? hw - x : hw + x, rl = 4.0 + 7.0 * r2;
            float rh = away - 0.75 * sin(clamp(rs / rl, 0.0, 1.0) * 3.1416) * (0.4 + 0.6 * r1) - (vnoise(vec2(s * 1.3, rc)) - 0.5) * 0.30 - (vnoise(vec2(s * 6.0, rc)) - 0.5) * 0.05, rooted = step(hash12(vec2(rc, 163.0)), 0.20 + 0.35 * smoothstep(0.3, 1.8, wear)) * step(0.0, rs) * step(rs, rl);
            c *= 1.0 + 0.10 * exp(-rh * rh / 0.02) * rooted; float raa = fwidth(x) * 0.7 + 0.002; split_ = max(split_, (1.0 - smoothstep(0.005, 0.009 + raa, abs(rh))) * min(1.0, 0.018 / (raa + 0.006)) * rooted);
            float moss_ = smoothstep(0.35, 0.65, vnoise(vec2(s * 0.13, 170.0)) + 0.35 * smoothstep(0.3, 1.0, abs(x) / hw) - 0.15);
            c = mix(c, mix(vec3(0.016, 0.015, 0.014), vec3(0.055, 0.080, 0.022), moss_ * 0.8), split_ * 0.82);
            // Now and then a mend a metre or two long, put in by hand.
            float mc = floor(s / 61.0), m1 = hash12(vec2(mc, 181.0)), m2 = hash12(vec2(mc, 182.0)); vec2 md = vec2(abs(x - (m2 - 0.5) * hw) - 0.30 - 0.5 * m2, abs(mod(s, 61.0) - 30.0) - 0.45 - 0.9 * m2); float mend = max(md.x, md.y) + (n3 - 0.5) * 0.05, does = step(m1, 0.07 + 0.22 * smoothstep(0.4, 1.8, wear));
            c = mix(c, a * vec3(1.02, 1.03, 1.05), (1.0 - smoothstep(-fine - 0.004, fine + 0.004, mend)) * does * 0.75); c *= 1.0 - 0.4 * band(abs(mend), 0.012, fine + 0.004) * does;
            // The edges: earth and sand first, then moss and grass, in tongues a hand wide.
            float edge_ = 0.02 + 0.17 * smoothstep(0.38, 0.85, vnoise(vec2(s * 0.42, 80.0 + side * 9.0))) + 0.10 * vnoise(vec2(s * 1.9, 90.0 + side * 9.0)) + (n3 - 0.5) * 0.09 + (vnoise(p * 21.0) - 0.5) * 0.07;
            crept = mix(0.25, 1.0, loose) * (1.0 - smoothstep(edge_ - fine - 0.010, edge_ + fine + 0.025, ed));
            float green = smoothstep(0.36, 0.60, vnoise(vec2(s * 0.27, 120.0 + side * 9.0)) + 0.25 * (n3 - 0.5));
            turf_ = mix(vec3(0.185, 0.158, 0.112) * (0.55 + 0.45 * grain), vec3(0.105, 0.160, 0.036) * (0.55 + 0.9 * vnoise(p * 34.0)), green);
            // Sand that rain has washed on lies in front of that, in a thin veil.
            c = mix(c, vec3(0.30, 0.265, 0.20) * (0.45 + 0.5 * grain), 0.36 * smoothstep(0.30, 0.0, ed - edge_ - 0.10 * n1) * smoothstep(0.40, 0.70, vnoise(vec2(s * 0.19, 130.0 + side * 9.0))));
            if (fine < 0.022) {
              float want = (0.05 + 0.75 * smoothstep(0.75, 0.05, ed + 0.25 * n1) * smoothstep(0.25, 0.65, fbm(p * 0.37 + 50.0))) * smoothstep(0.022, 0.012, fine); vec2 lies = strewn(p, want);
              c = mix(c, vec3(0.21, 0.125, 0.055), lies.x * 0.75); c = mix(c, mix(vec3(0.36, 0.27, 0.05), vec3(0.17, 0.10, 0.04), vnoise(floor(p * 9.0))), lies.y * 0.85);
            }
          }`;

/** After the litter: `keep` is 0 where the path meets other asphalt. */
export const CREPT = /* glsl */ `
          c = mix(c, turf_, crept * keep_); rRough = mix(rRough, 0.97, crept * keep_);`;

/** For the ways that crossroads.ts lays: metres to the nearest edge with nothing hard behind it, and how much of `p` is a way at all. */
const edgeOf = (range: number) => `float kept = street(p).g, runs = (max(kept, max(street(p).r, street(p).b)) - 0.5) * ${(2 * range).toFixed(3)};`;
/** Sand washed on in a thin veil, and in front of it earth, moss and grass that creep in from the side in tongues a hand wide. */
const OVERGROWN = /* glsl */ `
          float reach = 0.01 + 0.15 * smoothstep(0.45, 0.85, vnoise(p * 0.55 + 60.0)) + 0.07 * vnoise(p * 2.4) + (n3 - 0.5) * 0.06 + (vnoise(p * 23.0) - 0.5) * 0.05;
          float crept = (1.0 - smoothstep(reach - fine - 0.01, reach + fine + 0.02, runs)) * step(0.02, kept);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.225, 0.155) * (0.8 + 0.4 * n3), 0.32 * smoothstep(0.35, 0.0, runs - reach) * smoothstep(0.4, 0.7, vnoise(p * 0.8 + 20.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.185, 0.158, 0.112), vec3(0.105, 0.160, 0.036) * (0.55 + 0.9 * vnoise(p * 34.0)), smoothstep(0.35, 0.6, vnoise(p * 0.7 + 80.0))), crept * 0.92);`;

/** A footpath of asphalt: clean in the middle, dark and a little green to the sides, with a few thin cracks and what falls from the trees. */
export const tarredGlsl = (range: number) => /* glsl */ `
        { vec2 p = vWorld.xz; float fine = fwidth(p.x) + fwidth(p.y), n3 = vnoise(p * 6.0); ${edgeOf(range)}
          float clean = smoothstep(0.05, 0.75, runs + 0.2 * (n3 - 0.5)), damp_ = smoothstep(0.30, 0.75, fbm(p * 0.21 + 30.0)), blot = vnoise(p * 1.3 + 90.0) * 0.55 + vnoise(p * 4.1 + 40.0) * 0.45;
          diffuseColor.rgb *= (0.90 + 0.14 * clean) * (1.0 - 0.15 * smoothstep(0.55, 0.75, blot) + 0.09 * smoothstep(0.42, 0.25, blot));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.75, 0.52), (1.0 - clean) * damp_ * 0.5);
          if (fine < 0.08) { float k = cracks(p * 0.62 + 5.0, 0.13), w = 0.004 + 0.006 * vnoise(p * 1.7 + 9.0), aa = fine * 0.5; k = (1.0 - smoothstep(w - aa * 0.5, w + aa, k)) * min(1.0, 2.4 * w / (aa + w)) * smoothstep(0.42, 0.55, vnoise(p * 0.12 + 70.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020, 0.021, 0.015), k * 0.8); }
          if (fine < 0.022) { vec2 lies = strewn(p, (0.05 + 0.6 * smoothstep(0.75, 0.05, runs) * smoothstep(0.25, 0.65, fbm(p * 0.37 + 50.0))) * smoothstep(0.022, 0.012, fine)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21, 0.125, 0.055), lies.x * 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.20, 0.05), lies.y * 0.8); }${OVERGROWN} }`;

/** Paving of `across` by `rows` stones on a picture 2 m wide, in running bond: no two stones have quite the same tone or lie quite level, moss and earth fill the joints, and grass creeps over the edges. Goes after `map_fragment`. */
export const laidGlsl = (across: number, rows: number, range: number) => {
  const slab = across < 6, f1 = (v: number) => v.toFixed(3);
  return /* glsl */ `
        { vec2 p = vWorld.xz, g = vMapUv * vec2(${f1(across)}, ${f1(rows)}); g.x -= 0.5 * (1.0 - mod(floor(g.y), 2.0));
          vec2 id = floor(g), f = g - id, size = vec2(${f1(2 / across)}, ${f1(2 / rows)}), j = min(f, 1.0 - f) * size; float fine = fwidth(p.x) + fwidth(p.y), near_ = 1.0 - smoothstep(size.y * 0.35, size.y * 1.1, fine);
          float h1 = hash12(mod(id, 977.0)), h2 = hash12(mod(id, 977.0) + 31.7), n3 = vnoise(p * 6.0), joint = min(j.x, j.y);
          diffuseColor.rgb *= mix(vec3(1.0), (${slab ? '0.84 + 0.32' : '0.90 + 0.20'} * h1) * mix(vec3(1.025, 1.0, 0.955), vec3(0.965, 0.995, 1.03), h2), near_);
          ${slab ? '// A few have been laid anew: paler and clean. Others are damp and dark.\n          diffuseColor.rgb *= mix(1.0, h2 > 0.94 ? 1.22 : h2 < 0.07 ? 0.80 : 1.0, near_);' : ''}
          leans_ = (vec2(h1, h2) - 0.5) * ${slab ? '0.055' : '0.035'} * near_;
          ${edgeOf(range)}
          float green = smoothstep(0.42, 0.68, fbm(p * 0.55 + 11.0) + 0.22 * smoothstep(0.7, 0.1, runs)), w = ${slab ? '0.007 + 0.026' : '0.004 + 0.010'} * green * vnoise(p * 7.0 + 3.0) + 0.004 * n3;
          float seam = (1.0 - smoothstep(w - fine * 0.4, w + fine * 0.6 + 0.003, joint)) * min(1.0, 3.0 * w / (fine + w)) * near_;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.115, 0.098, 0.068), vec3(0.070, 0.098, 0.026) * (0.6 + 0.8 * vnoise(p * 45.0)), green), seam * 0.7);
${OVERGROWN} }`;
};
