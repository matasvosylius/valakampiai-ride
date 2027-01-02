/**
 * What the speaker of the two lads in Kazlų Rūda plays: party music as it was around 2006, with a hard kick, a bass that jumps in between and a wall of detuned saws.
 * Made up and worked out sample by sample: no recording, nobody's song. Eight bars to warm up, eight with the whole lead.
 */
export const BPM = 142, BEATS = 64;
/** Seconds until it starts again. */
export const LONG = (BEATS * 60) / BPM;

export const hz = (note: number) => 440 * 2 ** ((note - 69) / 12), BEAT = 60 / BPM;
/** For each of eight bars: the root of the bass, the chord above, and the lead on the 1st, 4th, 7th, 9th, 12th and 15th of sixteen steps. */
const BARS: readonly (readonly [number, readonly number[], readonly number[]])[] = [
  [33, [57, 60, 64], [76, 76, 74, 72, 74, 76]], [33, [57, 60, 64], [72, 72, 71, 69, 71, 72]], [29, [57, 60, 65], [77, 77, 76, 72, 74, 76]], [31, [55, 59, 62], [74, 74, 72, 71, 72, 74]],
  [33, [57, 60, 64], [76, 76, 79, 76, 74, 72]], [28, [55, 59, 64], [71, 71, 74, 71, 69, 67]], [29, [57, 60, 65], [69, 72, 77, 76, 72, 69]], [31, [55, 59, 62], [71, 74, 79, 77, 74, 71]],
];
const STEPS = [0, 3, 6, 8, 11, 14, 16], DETUNE = [0.9905, 0.9955, 1, 1.0048, 1.0098];
export const hash = (i: number) => { let a = Math.imul(i ^ 0x5bd1e995, 0x27d4eb2d); a = Math.imul(a ^ (a >>> 15), 0x85ebca6b); return ((a ^ (a >>> 13)) >>> 0) / 2147483648 - 1; };
/** A saw without the harsh whistling of a jump between two samples. `f` in hertz, `t` in seconds. */
export const saw = (f: number, t: number, rate: number, from = 0) => {
  const d = f / rate; let p = f * t + from; p -= Math.floor(p);
  let v = 2 * p - 1;
  if (p < d) { const x = p / d; v -= x + x - x * x - 1; } else if (p > 1 - d) { const x = (p - 1) / d; v -= x * x + x + x + 1; }
  return v;
};

/** Fills `out` from sample `from` to `to`, so that it can be made a piece at a time. */
export function tune(out: Float32Array, rate: number, from: number, to: number) {

  for (let i = from; i < to; i++) {
    const time = i / rate, beat = (time / BEAT) % BEATS, bar = Math.floor(beat / 4), full = bar >= 8, [root, chord, lead] = BARS[bar % 8]!, step = (beat % 4) * 4, build = bar === 7 && beat % 4 >= 2;
    const t = (beat % 1) * BEAT, white = hash(i), bright = (white - hash(i - 1)) * 0.5, thin = (white - 2 * hash(i - 1) + hash(i - 2)) * 0.25, end = (u: number, left: number) => Math.min(1, u / 0.0015) * Math.min(1, Math.max(0, left) / 0.005);
    // No kick in the last two beats before the lead, a roll of claps instead.
    const kick = build ? 0 : end(t, BEAT - t) * Math.exp(-t / 0.15) * Math.tanh(2.2 * Math.sin(2 * Math.PI * (49 * t + 190 * 0.024 * (1 - Math.exp(-t / 0.024))))) + 0.35 * bright * Math.exp(-t / 0.004);
    const pump = build ? 1 : 1 - 0.85 * Math.exp(-t / 0.085);
    const o = step % 4, b = (o - 2) * 0.25 * BEAT;
    const bass = o < 2 ? 0 : end(b, 0.5 * BEAT - b) * Math.exp(-b / 0.2) * (0.75 * Math.sin(2 * Math.PI * hz(root + 12) * b) + 0.4 * saw(hz(root + 12), b, rate) + 0.22 * saw(hz(root + 24) * 1.004, b, rate));
    const roll = build ? (step * (beat % 4 >= 3 ? 1 : 0.5) % 1) * (beat % 4 >= 3 ? 0.25 : 0.5) * BEAT : Math.floor(beat) % 2 ? t : 9;
    const clap = bright * Math.exp(-roll / 0.07) * (roll < 0.024 ? 0.55 + 0.45 * Math.sign(Math.sin(roll * 850)) : 1);
    const h = ((beat + 0.5) % 1) * BEAT, q = (step % 1) * 0.25 * BEAT, hat = thin * (0.9 * Math.exp(-h / 0.055) + 0.3 * Math.exp(-q / 0.012)), crash = bar % 8 === 0 ? thin * 0.8 * Math.exp(-(beat % 4) * BEAT / 0.5) : 0;
    // The chord is cut into eighths off the beat, as if somebody opened and closed a gate.
    let wall = 0;
    const gate = (step % 2) * 0.25 * BEAT;
    for (let c = 0; c < 3; c++) for (const d of full ? [0.9945, 1.0055] : [1]) wall += saw(hz(chord[c]!) * d, time, rate, c * 0.37 + d);
    wall *= (full ? 0.11 : 0.12) * end(gate, 0.5 * BEAT - gate) * Math.exp(-gate / (full ? 0.2 : 0.08));
    let k = 0; while (step >= STEPS[k + 1]!) k++;
    const l = (step - STEPS[k]!) * 0.25 * BEAT, left = (STEPS[k + 1]! - step) * 0.25 * BEAT, f = hz(lead[k]!);
    let top = 0;
    if (full) { for (let d = 0; d < 5; d++) top += saw(f * DETUNE[d]!, l, rate, d * 0.23) + 0.45 * saw(f * 2 * DETUNE[4 - d]!, l, rate, d * 0.41); top *= 0.17 * end(l, left) * (0.72 + 0.28 * Math.exp(-l / 0.09)); }
    else if (bar >= 4) top = 0.55 * end(l, left) * Math.exp(-l / 0.075) * (saw(f, l, rate) + 0.6 * saw(f * 1.006, l, rate, 0.3));
    out[i] = 0.92 * Math.tanh(1.02 * kick + 0.62 * bass * pump + 0.62 * clap + 0.5 * hat + 0.5 * crash + 0.75 * wall * pump + 0.62 * top * (0.35 + 0.65 * pump));
  }
}
