/**
 * What the small speaker on the electric scooter plays: a cheerful village polka for two accordions, a tuba that goes up and down and brushes on a snare drum.
 * Made up and worked out sample by sample like the music of the two lads (tune.ts): no recording, nobody's song. Eight bars of one part, eight of the other.
 */
import { hash, hz, saw } from './tune';

export const BPM = 132, BEATS = 64;
/** Seconds until it starts again. */
export const LONG = (BEATS * 60) / BPM;

const BEAT = 60 / BPM, H = -1, O = 0;
/** For each bar: the two notes of the bass, the chord above it, and the melody in eighths. `H` holds the note before, `O` is a rest. */
const BARS: readonly (readonly [readonly [number, number], readonly number[], readonly number[]])[] = [
  [[43, 38], [59, 62, 67], [74, 71, 74, 76, 74, 71, 67, H]], [[40, 47], [59, 64, 67], [71, 67, 71, 74, 71, H, 64, 67]], [[45, 40], [60, 64, 69], [69, 72, 76, 74, 72, 69, H, 72]], [[38, 45], [60, 62, 66], [74, 72, 69, 66, 69, H, 62, 66]],
  [[43, 38], [59, 62, 67], [67, 71, 74, 79, 78, 76, 74, H]], [[40, 47], [59, 64, 67], [76, H, 79, 76, 71, 74, 76, H]], [[48, 38], [60, 64, 66], [76, 72, 67, 72, 74, 69, 66, 69]], [[43, 43], [59, 62, 67], [67, H, 71, 74, 79, H, O, O]],
  [[48, 43], [60, 64, 67], [76, H, 76, 79, 76, 72, 67, 72]], [[43, 38], [59, 62, 67], [74, H, 74, 79, 74, 71, 67, 71]], [[38, 45], [60, 62, 66], [72, 74, 72, 69, 66, 69, 72, 74]], [[43, 38], [59, 62, 67], [71, 74, 71, 67, 62, H, 67, 71]],
  [[48, 43], [60, 64, 67], [72, 76, 79, 84, 83, H, 79, 76]], [[43, 38], [59, 62, 67], [74, 79, 83, H, 79, 74, 71, 74]], [[45, 40], [61, 64, 67], [73, 76, 81, 79, 76, 73, 69, 73]], [[38, 38], [60, 62, 66], [74, H, 78, H, 81, H, 74, H]],
];
/** Two reeds a little apart, which beat against each other, and one an octave below. */
const reeds = (f: number, t: number, rate: number, low: number) => saw(f * 0.9968, t, rate) - saw(f * 0.9968, t, rate, 0.42) + saw(f * 1.0036, t, rate, 0.3) - saw(f * 1.0036, t, rate, 0.66) + (low ? low * saw(f * 0.5, t, rate, 0.1) : 0);

/** Fills `out` from sample `from` to `to`, so that it can be made a piece at a time. */
export function polka(out: Float32Array, rate: number, from: number, to: number) {
  for (let i = from; i < to; i++) {
    const beat = (i / rate / BEAT) % BEATS, bar = Math.floor(beat / 4), [bass, chord, tune] = BARS[bar]!, second = bar >= 8, here = beat % 4;
    const end = (u: number, left: number, soft = 0.006) => Math.min(1, u / soft) * Math.min(1, Math.max(0, left) / 0.012);
    // The tuba on every beat, the chord after it.
    const t = (here % 1) * BEAT, root = hz(bass[Math.floor(here) % 2]!), low = end(t, BEAT - t, 0.01) * Math.exp(-t / 0.19) * (Math.sin(2 * Math.PI * root * t) + 0.55 * Math.sin(4 * Math.PI * root * t) + 0.3 * Math.sin(6 * Math.PI * root * t));
    const h = ((here + 0.5) % 1) * BEAT, off = end(h, 0.42 * BEAT - h);
    let pah = 0;
    if (off) for (const c of chord) pah += reeds(hz(c), h, rate, 0);
    // The melody, in the second part with another accordion a third below: whoever holds a note lets the bellows swell a little.
    const step = here * 2; let k = Math.floor(step); while (k > 0 && tune[k] === H) k--;
    let n = Math.floor(step) + 1; while (n < 8 && tune[n] === H) n++;
    const note = tune[k]!, l = (step - k) * 0.5 * BEAT, left = (n - step) * 0.5 * BEAT;
    let lead = 0;
    if (note > 0) { const f = hz(note), swell = 0.8 + 0.2 * Math.min(1, l / 0.25); lead = end(l, left - 0.014, 0.01) * swell * (reeds(f, l, rate, 0.7) + (second ? 0.55 * reeds(hz(note - ([1, 4, 6, 11].includes(note % 12) ? 4 : 3)), l, rate, 0) : 0)); }
    const white = hash(i), bright = (white - hash(i - 1)) * 0.5, two = Math.floor(here) % 2 ? t : 9, snare = bright * (0.8 * Math.exp(-two / 0.055) + 0.5 * Math.exp(-h / 0.035)), kick = Math.exp(-t / 0.06) * Math.sin(2 * Math.PI * (58 * t + 2.2 * (1 - Math.exp(-t / 0.018)))) * end(t, BEAT - t, 0.001);
    out[i] = 0.9 * Math.tanh(0.5 * low + 0.075 * pah * off + 0.19 * lead + 0.5 * snare + 0.55 * kick);
  }
}
