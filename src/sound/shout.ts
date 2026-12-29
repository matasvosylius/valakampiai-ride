/**
 * The voices of the two lads in Kazlų Rūda: six short shouts in Lithuanian, made in code from a buzzing throat, the resonances of a mouth and hissing air.
 * Nobody was recorded for them.
 */
import { WORDS, type Word } from '../ride/lads';

/** A moment of speech: how the mouth stands (three resonances, hertz), the voice, the breath, and hiss between `low` and `high`. */
interface Sound { f: [number, number, number]; voice?: number; breath?: number; hiss?: [amount: number, low: number, high: number]; nose?: number }
const VOWEL = { a: [800, 1260, 2550], o: [540, 880, 2480], i: [430, 1980, 2620], u: [440, 860, 2350], e: [780, 1640, 2500], y: [320, 2150, 2800] } as const;
const v = (k: keyof typeof VOWEL, voice = 1): Sound => ({ f: [...VOWEL[k]], voice }), shut = (f: Sound['f'], hum = 0): Sound => ({ f, voice: hum }), burst = (amount: number, low: number, high: number, f: Sound['f']): Sound => ({ f, hiss: [amount, low, high], breath: 0.25 });
/** Seconds it lasts, and what it is. In between, one runs into the other. */
type Line = readonly (readonly [number, Sound, (number | undefined)?])[];
const K: Sound['f'] = [330, 1050, 2200], PALATE: Sound['f'] = [310, 2150, 2750], TEETH: Sound['f'] = [330, 1650, 2650];
/** An r that touches once, how a d and a t give way, and "iš čia", with the anger in the last vowel. */
const tap = (f: Sound['f']): Line => [[0.022, { f, voice: 0.35 }], [0.018, { f: [f[0] + 50, f[1], f[2]], voice: 0.8 }], [0.02, { f, voice: 0.3 }]];
const D: Line = [[0.042, shut(TEETH, 0.32)], [0.01, burst(0.5, 2800, 6000, TEETH)]], T: Line = [[0.05, shut(TEETH)], [0.02, burst(0.9, 3000, 6500, TEETH)]];
const IS_CIA: Line = [[0.075, v('i', 0.85)], [0.085, { f: PALATE, hiss: [1, 2300, 4300] }], [0.04, shut(PALATE)], [0.085, { f: PALATE, hiss: [1.15, 2400, 4600] }], [0.22, v('e', 1.15)], [0.07, { f: [740, 1560, 2480], voice: 0.25, breath: 0.45 }]];
/** `pitch`: the melody, as steps of [share of the word, times the usual height of the voice]. */
const SAID: Record<Word, { line: Line; pitch: readonly (readonly [number, number])[] }> = {
  a: { line: [[0.012, shut([700, 1200, 2500], 0.2)], [0.1, v('a', 1)], [0.17, v('a', 1.1)], [0.07, { f: [760, 1240, 2550], voice: 0.35, breath: 0.4 }]], pitch: [[0, 0.95], [0.35, 1.15], [0.8, 1.62], [1, 1.5]] },
  nori: { line: [[0.018, burst(0.9, 850, 1700, K)], [0.13, v('o', 0.95)], [0.055, { f: [280, 1350, 2450], voice: 0.42, nose: 1 }], [0.21, v('o', 1.15)], [0.022, { f: [430, 1450, 2350], voice: 0.35 }], [0.018, { f: [480, 1550, 2400], voice: 0.8 }], [0.02, { f: [420, 1650, 2450], voice: 0.3 }], [0.16, v('i', 0.95)], [0.05, { f: [430, 1950, 2600], voice: 0.2, breath: 0.35 }]], pitch: [[0, 1], [0.2, 1.05], [0.42, 1.5], [0.62, 1.32], [0.85, 1.2], [1, 1.4]] },
  stovi: { line: [[0.018, burst(0.9, 850, 1700, K)], [0.11, v('o', 0.95)], [0.115, { f: TEETH, hiss: [0.75, 4300, 9500] }], [0.045, shut(TEETH)], [0.014, burst(1, 3000, 6500, TEETH)], [0.21, v('o', 1.15)], [0.05, { f: [340, 1450, 2350], voice: 0.45, hiss: [0.06, 2500, 6000] }], [0.17, v('i', 0.95)], [0.05, { f: [430, 1950, 2600], voice: 0.2, breath: 0.35 }]], pitch: [[0, 1], [0.15, 1.06], [0.5, 1.5], [0.7, 1.28], [0.88, 1.2], [1, 1.4]] },
  ei: { line: [[0.012, shut([640, 1600, 2500], 0.2)], [0.17, v('e', 1.15)], [0.05, { f: [620, 1800, 2550], voice: 1.1 }], [0.045, { f: [500, 1950, 2600], voice: 1.05 }], [0.095, v('i', 0.95)], [0.045, { f: [430, 1950, 2600], voice: 0.2, breath: 0.35 }]], pitch: [[0, 1.2], [0.25, 1.66], [0.6, 1.45], [1, 1.02]] },
  varyk: { line: [[0.055, { f: [350, 1100, 2250], voice: 0.45, hiss: [0.06, 2500, 6000] }], [0.075, v('a', 0.95)], ...tap([400, 1600, 2450]), [0.19, v('y', 1.15)], [0.05, shut(PALATE)], [0.022, burst(0.8, 1900, 4200, PALATE)], ...IS_CIA], pitch: [[0, 1.05], [0.16, 1.2], [0.28, 1.62], [0.4, 1.34], [0.62, 1.22], [0.8, 1.46], [1, 0.92]] },
  atiduok: { line: [[0.075, v('a', 0.9)], ...T, [0.06, v('i', 0.85)], ...D, [0.085, { f: [410, 800, 2350], voice: 1.15 }], [0.11, { f: [580, 960, 2450], voice: 1.15 }], [0.05, shut(K)], [0.018, burst(0.7, 1000, 2200, K)], ...D, [0.04, { f: [330, 1500, 2450], voice: 0.45, hiss: [0.06, 2500, 6000] }], [0.09, v('i', 1.15)], ...tap([400, 1500, 2400]), [0.085, v('a', 1)], ...T, [0.16, v('y', 1)], [0.05, { f: [330, 2100, 2750], voice: 0.2, breath: 0.35 }]], pitch: [[0, 1.05], [0.2, 1.2], [0.31, 1.62], [0.44, 1.32], [0.58, 1.54], [0.75, 1.24], [0.9, 1.18], [1, 0.95]] },
};
/** The one with the speaker is the deeper of the two. `size`: how long his throat is against the usual one. */
const MEN = [{ pitch: 168, size: 1.03, rough: 0.34 }, { pitch: 196, size: 0.97, rough: 0.24 }] as const;

/** A resonance, or a gap where `gap` is set. */
class Ring {
  private a = 0; private b = 0; private c = 0; private y1 = 0; private y2 = 0;
  tune(f: number, wide: number, rate: number) { const r = Math.exp((-Math.PI * wide) / rate); this.c = -r * r; this.b = 2 * r * Math.cos((2 * Math.PI * f) / rate); this.a = 1 - this.b - this.c; }
  run(x: number) { const y = this.a * x + this.b * this.y1 + this.c * this.y2; this.y2 = this.y1; this.y1 = y; return y; }
}
class Pass {
  private y = 0;
  constructor(private high = false) {}
  run(x: number, f: number, rate: number) { this.y += (x - this.y) * (1 - Math.exp((-2 * Math.PI * f) / rate)); return this.high ? x - this.y : this.y; }
}

export function shout(word: Word, man: 0 | 1, rate: number): Float32Array {
  const { line, pitch } = SAID[word], who = MEN[man], all = line.reduce((a, [t]) => a + t, 0), n = Math.round(Math.min(all + 0.05, WORDS[word].long) * rate), out = new Float32Array(n);
  let seed = 7 + man * 97 + word.length * 13; const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const rings = [new Ring(), new Ring(), new Ring(), new Ring(), new Ring()], nose = new Ring(), hissLow = [new Pass(true), new Pass(true)], hissHigh = [new Pass(), new Pass()], soft = new Pass(), chest = new Pass(true), edge = new Pass(true), sharp = new Pass(true);
  const starts: number[] = []; let t0 = 0; for (const [t] of line) { starts.push(t0); t0 += t; }
  const get = (s: Sound) => [s.f[0], s.f[1], s.f[2], s.voice ?? 0, s.breath ?? 0, s.hiss?.[0] ?? 0, s.nose ?? 0], want = line.map(([, s]) => get(s)), now = want[0]!.slice();
  let phase = 0, turn = 0, strength = 1, wobble = 0, band = [2000, 6000], last = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate; let k = line.length - 1; while (k > 0 && t < starts[k]!) k--;
    // The mouth is slow, the voice quicker, and a burst comes at once.
    const over = t >= all ? 0 : 1, next = want[k]!, ahead = k + 1 < line.length && t > starts[k + 1]! - 0.022 ? want[k + 1]! : next;
    for (let q = 0; q < 7; q++) { const to = (q < 3 ? ahead[q]! : next[q]! * over), pace = q < 3 ? 0.014 : q === 5 ? 0.003 : 0.008; now[q]! += (to - now[q]!) * (1 - Math.exp(-1 / (rate * pace))); }
    const hiss = line[k]![1].hiss; if (hiss) band = [hiss[1], hiss[2]];
    const share = Math.min(1, t / all); let p = 0; while (p < pitch.length - 2 && share > pitch[p + 1]![0]) p++;
    const [s0, p0] = pitch[p]!, [s1, p1] = pitch[p + 1]!, f0 = who.pitch * (p0 + (p1 - p0) * Math.min(1, Math.max(0, (share - s0) / (s1 - s0)))) * (1 + wobble);
    phase += f0 / rate;
    if (phase >= 1) { phase -= 1; turn++; wobble = 0.018 * random(); strength = (1 + 0.1 * random()) * (turn % 2 ? 1 - who.rough : 1); }
    // One push of air through the vocal cords: opening slowly, slamming shut. A shout shuts hard, which makes it bright.
    const open = 0.52, u = phase / open, flow = u < 1 ? u * u * (3 - 2 * u) * (1 - u ** 6) : 0, push = (flow - last) * rate / f0; last = flow;
    const air = random(), throat = soft.run(push * 0.55 * strength, 6800, rate) * now[3]! + air * (0.16 * now[3]! * (u < 1 ? 1 : 0.2) + 0.3 * now[4]!);
    if (i % 16 === 0) {
      const z = 1 / who.size, wide = 1 + 0.5 * now[6]!;
      rings[0]!.tune(now[0]! * z * (1 + 0.04 * (u < 1 ? 1 : 0)), 95 * wide, rate); rings[1]!.tune(now[1]! * z, 115 * wide, rate); rings[2]!.tune(now[2]! * z, 165 * wide, rate); rings[3]!.tune(3450 * z, 260, rate); rings[4]!.tune(4300 * z, 340, rate); nose.tune(270, 90, rate);
    }
    let y = throat; for (const r of rings) y = r.run(y);
    // What carries a shout across a street lies between two and five thousand hertz.
    y += 1.5 * edge.run(y, 1500, rate) + 2.2 * sharp.run(y, 3000, rate);
    // Through the nose, only what is low gets out.
    const hum = nose.run(throat), noisy = hissHigh[1]!.run(hissHigh[0]!.run(hissLow[1]!.run(hissLow[0]!.run(air, band[0]!, rate), band[0]!, rate), band[1]!, rate), band[1]!, rate);
    out[i] = chest.run(y * (1 - 0.55 * now[6]!) + hum * 0.5 * now[6]! + noisy * 1.9 * now[5]!, 110, rate);
  }
  // As loud as a shout gets, with the edge of a voice that is pushed too hard.
  let most = 0; for (const x of out) most = Math.max(most, Math.abs(x));
  const fade = Math.round(0.02 * rate);
  for (let i = 0; i < n; i++) out[i] = 0.9 * Math.tanh((out[i]! / most) * 2.1) * Math.min(1, i / 40, (n - 1 - i) / fade);
  return out;
}
