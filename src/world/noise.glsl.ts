export const NOISE = /* glsl */ `
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
/** Metres to the nearest crack in old asphalt: long, nearly straight breaks that meet at angles, as tar-filled ones do. */
float cracks(vec2 p, float often) {
  p += (vec2(vnoise(p * 0.6), vnoise(p * 0.6 + 31.0)) - 0.5) * 1.1 + (vec2(vnoise(p * 6.0), vnoise(p * 6.0 + 13.0)) - 0.5) * 0.13;
  vec2 g = p / 7.0, b = floor(g), f = g - b, mr = vec2(0.0), mg = vec2(0.0); float md = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(i, j), r = o + 0.1 + 0.8 * vec2(hash12(b + o), hash12(b + o + 19.0)) - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = o; }
  }
  float best = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue;
    vec2 o = mg + vec2(i, j), r = o + 0.1 + 0.8 * vec2(hash12(b + o), hash12(b + o + 19.0)) - f;
    if (hash12(b * 2.0 + mg + o + 0.5) < often) best = min(best, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return best * 7.0;
}
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.3 + 7.1) + 0.2 * vnoise(p * 5.1 + 3.7); }
`;
