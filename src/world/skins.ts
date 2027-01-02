/** What years of weather do to roofs and walls, worked out for every dot of the picture instead of taken from one, so that no two houses look the same. */
import type * as THREE from 'three';
import { NOISE } from './noise.glsl';

/** Adds to a material: `before` goes in front of the shader, `colour` after the colour is known, `bump` once the normal is. `w` are metres on the surface: along it, and up from the floor or the eave. */
function extend(m: THREE.MeshStandardMaterial, key: string, o: { w: string; before?: string; colour: string; bump?: string; light?: string }): void {
  const before = m.onBeforeCompile, known = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}
        float lineOf(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, d); }
        /** Which way, seen by the eye, the first of the two numbers grows on this surface. */
        vec3 alongU(vec3 N, vec2 w) { vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition), T = cross(b, N) * dFdx(w.x) + cross(N, a) * dFdy(w.x); float l = dot(T, T); return l > 0.0 ? T * inversesqrt(l) : vec3(0.0); }
        ${o.before ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec2 w = ${o.w}; float rough_ = 0.0; ${o.colour}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n ${o.bump ?? ''} roughnessFactor = clamp(roughnessFactor + rough_, 0.04, 1.0);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n ${o.light ?? ''}`);
  };
  m.customProgramCacheKey = () => `${known.call(m)}|${key}`;
}

/** Has the shader know the metres on the surface though the material has no picture. */
const flat = (m: THREE.MeshStandardMaterial) => { const o = m as { defines?: Record<string, string> }; o.defines = { ...o.defines, USE_UV: '' }; };

/** Rain streaks, damp near the ground and slow changes of tone. */
const WEATHER = (amount: number) => /* glsl */ `{
    float slow = vnoise(w * 0.45), runs = vnoise(vec2(w.x * 5.1, w.y * 0.3));
    float damp = exp(-max(w.y + 0.15, 0.0) * 2.1) * (0.5 + 0.7 * slow);
    float dirt = clamp((slow - 0.42) * 0.55 + (runs - 0.5) * 0.5 + damp * 0.8, -0.12, 0.8) * ${amount.toFixed(2)};
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.60, 0.53), dirt);
  }`;

export const plastered = (m: THREE.MeshStandardMaterial, metres: number) => extend(m, 'plastered', { w: `vMapUv * ${metres.toFixed(2)}`, colour: WEATHER(1) });

/** Boards lie level on some walls and stand upright on others: whichever of the two numbers grows with the height tells. Rain washes the paint thin at the foot, and boards fade one by one. */
export const boarded = (m: THREE.MeshStandardMaterial, metres: number) => extend(m, 'boarded', {
  w: `vMapUv * ${metres.toFixed(2)}`,
  colour: /* glsl */ `
    vec2 up_ = vec2(dFdx(vWorld.y), dFdy(vWorld.y)), gu = vec2(dFdx(w.x), dFdy(w.x)), gv = vec2(dFdx(w.y), dFdy(w.y));
    bool level_ = abs(gu.x * up_.y - gu.y * up_.x) < abs(gv.x * up_.y - gv.y * up_.x);
    float board = floor(w.x / 0.125);
    if (level_) w = w.yx;
    diffuseColor.rgb *= 0.93 + 0.14 * hash12(vec2(board, 5.0));
    ${WEATHER(0.7)}
    float thin_ = smoothstep(0.55, 0.85, vnoise(level_ ? vec2(w.x * 0.9, w.y * 13.0) : vec2(w.x * 13.0, w.y * 0.9)) * 0.7 + 0.45 * exp(-max(w.y, 0.0) * 1.7));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(1.0, 0.97, 0.92), 0.10 + 0.34 * thin_); rough_ = 0.08;`,
});

/** Bricks of one laying each have a tone of their own; the mortar between them is grey, whatever their colour. Pale sand-lime bricks are all alike. The measures are those of `procedural('brick')`. */
export const bricked = (m: THREE.MeshStandardMaterial, metres: number) => extend(m, 'bricked', {
  w: `vMapUv * ${metres.toFixed(2)}`,
  colour: /* glsl */ `
    vec2 b_ = vec2(w.x * ${(8 / metres).toFixed(5)}, w.y * ${(26 / metres).toFixed(5)}); float course = floor(b_.y); b_.x += 0.5 * (1.0 - mod(course, 2.0));
    vec2 at_ = floor(b_), f_ = b_ - at_, mm = min(f_, 1.0 - f_) * vec2(262.0, 81.0), wide_ = fwidth(w) * 1000.0;
    float pale = smoothstep(0.30, 0.55, dot(vColor, vec3(0.3333))), own = hash12(at_), close_ = 1.0 - smoothstep(20.0, 70.0, wide_.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vColor * 0.55, 0.45 + 0.4 * pale);
    diffuseColor.rgb *= 1.0 + close_ * mix(0.36, 0.13, pale) * (own - 0.5) - close_ * 0.22 * step(0.93, own) * (1.0 - pale);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.10, 0.97, 0.86), close_ * (1.0 - pale) * hash12(at_ + 31.0));
    vec2 j_ = mix(1.0 - smoothstep(vec2(5.5) - wide_ * 0.6, vec2(5.5) + wide_ * 0.6, mm), vec2(0.042, 0.136), smoothstep(vec2(60.0, 18.0), vec2(160.0, 48.0), wide_));
    float joint_ = max(j_.x, j_.y);
    ${WEATHER(0.8)}
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.335, 0.285) * (0.78 + 0.4 * vnoise(w * 3.0)) * mix(0.9, 1.25, pale), joint_ * 0.86);
    // Salt that the wall sweats out, in clouds under the eaves and over the foot.
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.60, 0.56), 0.10 * (1.0 - pale) * smoothstep(0.55, 0.85, fbm(w * vec2(0.55, 0.9) + 3.0)));`,
});

/** On every roof: soot and lichen in clouds, streaks where the rain runs down, moss that starts at the eave and stays on the shady side. */
const AGED = (amount: number) => /* glsl */ `{
    float cloud = fbm(w * 0.42 + 11.0), run_ = vnoise(vec2(w.x * 3.3, w.y * 0.22)) * 0.6 + vnoise(vec2(w.x * 11.0, w.y * 0.5 + 9.0)) * 0.4;
    diffuseColor.rgb *= 1.0 + ${amount.toFixed(2)} * ((cloud - 0.5) * 0.55 + (run_ - 0.5) * 0.42);
    float moss = smoothstep(0.50, 0.95, fbm(w * 1.5 + 5.0) * 0.8 + 0.25 * vnoise(w * 9.0) + 0.24 * exp(-w.y * 0.9) + 0.10 * clamp(-vWorldNormal_.z, -1.0, 1.0) - 0.04);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.060, 0.026) * (0.7 + 0.7 * vnoise(w * 31.0)), ${(0.62 * amount).toFixed(2)} * moss);
  }`;
/** The way a face looks, from how the place changes from dot to dot. North is where moss grows. */
const FACES = 'vec3 vWorldNormal_ = normalize(cross(dFdx(vWorld), dFdy(vWorld)));';
/** Dust and lichen: hardly any shine, and none that sparkles where the picture of the tiles is finer than the dots of the screen. */
const DULL = 'vec3 spread_ = fwidth(normal); roughnessFactor = clamp(max(roughnessFactor, 0.80) + min(0.2, 0.5 * dot(spread_, spread_)), 0.0, 1.0);';

export const tiled = (m: THREE.MeshStandardMaterial, metres: number, aged = false) => extend(m, `tiled ${aged}`, {
  w: `vMapUv * ${metres.toFixed(2)}`,
  colour: aged ? `${FACES} ${AGED(0.8)}` : '',
  bump: DULL,
  light: 'material.specularColor *= 0.5; material.specularF90 = 0.22;',
});

/** Grey corrugated sheets of asbestos cement, "šiferis", as on every second roof of a Lithuanian town: eight waves wide, laid from the eave up, each row over the one below. */
export const corrugated = (m: THREE.MeshStandardMaterial) => {
  flat(m);
  extend(m, 'corrugated', {
    w: 'vUv',
    before: 'float bend_, seen_;',
    colour: /* glsl */ `${FACES}
      const float WAVE = 0.15, SHEET = 1.05, ROW = 1.6;
      float ax = fwidth(w.x), ay = fwidth(w.y) + 0.001, wave = w.x / WAVE * 6.28318;
      seen_ = 1.0 - smoothstep(0.022, 0.075, ax); bend_ = -0.84 * cos(wave);
      vec2 sheet = floor(vec2(w.x / SHEET, w.y / ROW)); float from = w.y - sheet.y * ROW, side_ = abs(w.x / SHEET - floor(w.x / SHEET + 0.5)) * SHEET;
      float own = hash12(sheet + floor(vWorld.xz / 40.0) * 7.0), lay = from + 0.012 * sin(wave) * seen_;
      diffuseColor.rgb *= (0.90 + 0.20 * own) * (step(0.965, own) * 0.35 + 1.0); // one or two were put in later and are still pale
      ${AGED(1)}
      // The troughs hold dust, the crests are washed clean.
      diffuseColor.rgb *= mix(0.86, 0.80 + 0.26 * smoothstep(-0.8, 0.9, sin(wave)), seen_);
      float edge_ = lineOf(ROW - lay, 0.030, ay) * min(1.0, 0.05 / ay), lip = lineOf(lay, 0.012, ay) * min(1.0, 0.02 / ay);
      diffuseColor.rgb *= 1.0 - 0.52 * edge_; diffuseColor.rgb *= 1.0 + 0.22 * lip;
      diffuseColor.rgb *= 1.0 - 0.30 * lineOf(side_, 0.006, ax + 0.002) * min(1.0, 0.012 / (ax + 0.002));
      // Lichen in pale and in orange specks.
      if (ax < 0.03) { float spots = vnoise(w * 17.0) * 0.55 + vnoise(w * 41.0) * 0.45, where_ = fbm(w * 0.8 + 40.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.43, 0.37), vec3(0.40, 0.26, 0.07), step(0.62, vnoise(w * 1.3 + 70.0))), smoothstep(0.70, 0.78, spots + 0.28 * (where_ - 0.5)) * 0.5 * (1.0 - smoothstep(0.012, 0.03, ax))); }
      rough_ = 0.0;`,
    bump: 'normal = normalize(normal - alongU(normal, vUv) * bend_ * seen_ * 0.8);',
    light: 'material.specularColor *= 0.6; material.specularF90 = 0.25;',
  });
};

/** Sheet metal: every strip between two seams takes the light a little differently, paint chalks, and rain leaves its marks. */
export const tinned = (m: THREE.MeshStandardMaterial) => {
  flat(m);
  extend(m, 'tinned', {
    w: 'vUv',
    colour: /* glsl */ `${FACES}
      float strip_ = floor((w.x - 0.3) / 0.52), own = hash12(vec2(strip_, floor(vWorld.x / 60.0))), joint_ = abs(fract(w.y / 2.6 + own) - 0.5) * 2.6;
      diffuseColor.rgb *= 0.95 + 0.10 * own; ${AGED(0.38)}
      float chalk = smoothstep(0.45, 0.8, fbm(w * vec2(0.9, 0.3) + 21.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3333))) * 1.08, 0.16 * chalk);
      diffuseColor.rgb *= 1.0 - 0.22 * lineOf(joint_, 0.008, fwidth(w.y) + 0.002) * min(1.0, 0.016 / (fwidth(w.y) + 0.002));
      rough_ = 0.22 * chalk + 0.10 * vnoise(w * vec2(7.0, 1.0)) - 0.05;`,
  });
};
