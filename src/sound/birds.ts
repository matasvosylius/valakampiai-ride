/**
 * The songs of birds that live in the pine woods of Valakampiai in summer, written as notes after how each kind is known to
 * sing: pitch, pace and pattern. No recordings. Numbers only; soundscape.ts plays them.
 */
export interface Note {
  /** Seconds from the start of the song, and how long it lasts. */
  t: number; dur: number;
  /** Pitch in hertz at the start, in the middle and at the end. */
  hz: [number, number, number];
  gain: number;
  /** A quick quaver of the pitch: times a second, and how far in hertz. */
  shake?: [number, number];
  /** Not a whistle but a knock on wood. */
  knock?: boolean;
}
export const BIRDS = ['chaffinch', 'tit', 'blackbird', 'chiffchaff', 'pigeon', 'cuckoo', 'woodpecker'] as const;
export type Bird = (typeof BIRDS)[number];
/** How often each is heard, and how near it lets anybody come, metres. */
export const HABITS: Record<Bird, { often: number; near: number }> = {
  chaffinch: { often: 1, near: 14 }, tit: { often: 0.8, near: 12 }, blackbird: { often: 0.7, near: 18 }, chiffchaff: { often: 0.7, near: 16 },
  pigeon: { often: 0.3, near: 32 }, cuckoo: { often: 0.14, near: 70 }, woodpecker: { often: 0.14, near: 45 },
};

export function song(bird: Bird, random: () => number): Note[] {
  const out: Note[] = [], pick = (a: number, b: number) => a + (b - a) * random();
  let t = 0;
  const add = (dur: number, hz: Note['hz'], gain: number, rest: number, more: Partial<Note> = {}) => { out.push({ t, dur, hz, gain, ...more }); t += dur + rest; };
  switch (bird) {
    case 'chaffinch': {
      // A rattle that falls in three steps and gets quicker, with a flourish at the end.
      const high = pick(4900, 5500), steps = [Math.round(pick(3, 5)), Math.round(pick(3, 5)), Math.round(pick(3, 4))];
      steps.forEach((n, k) => { for (let i = 0; i < n; i++) { const f = high * (1 - 0.17 * k - 0.012 * i); add(0.075 - 0.008 * k, [f * 1.12, f * 0.92, f * 0.72], 0.55 + 0.15 * k, 0.075 - 0.016 * k); } });
      add(0.09, [2600, 3300, 4300], 0.9, 0.012); add(0.17, [4500, 3500, 2500], 1, 0.02);
      break;
    }
    case 'tit': {
      // Tea-cher, tea-cher, like a squeaky pump.
      const a = pick(4100, 4700), b = a * pick(0.72, 0.8), n = Math.round(pick(3, 7));
      for (let i = 0; i < n; i++) { add(0.085, [a, a * 1.01, a * 0.99], 0.8, 0.035); add(0.13, [b * 0.98, b, b * 0.99], 1, 0.075); }
      break;
    }
    case 'blackbird': {
      // Slow flute notes, no two verses the same, and a thin twitter to end with.
      for (let i = 0, n = Math.round(pick(4, 7)); i < n; i++) { const f = pick(1650, 2500), g = f * pick(0.82, 1.24); add(pick(0.12, 0.34), [f, (f + g) / 2 * pick(0.95, 1.08), g], pick(0.75, 1), pick(0.02, 0.11), random() < 0.3 ? { shake: [pick(18, 28), 90] } : {}); }
      for (let i = 0, n = Math.round(pick(3, 6)); i < n; i++) { const f = pick(4200, 6200); add(pick(0.03, 0.06), [f, f * pick(0.85, 1.2), f * 0.9], 0.18, 0.025); }
      break;
    }
    case 'chiffchaff': {
      // It says its own name, unevenly.
      const a = pick(5000, 5600), b = a * 0.8, n = Math.round(pick(6, 11));
      for (let i = 0; i < n; i++) { const f = random() < 0.52 ? a : b; add(0.095, [f * 1.16, f * 0.86, f * 0.8], 0.8, pick(0.17, 0.25)); }
      break;
    }
    case 'pigeon': {
      // Five soft coos, the second one longest.
      for (let k = 0, n = Math.round(pick(2, 4)); k < n; k++) for (const [d, f, r] of [[0.2, 470, 0.09], [0.5, 510, 0.12], [0.36, 480, 0.2], [0.17, 480, 0.09], [0.24, 465, 0.36]] as const) add(d, [f * 0.94, f, f * 0.95], 0.6, r, { shake: [24, 7] });
      break;
    }
    case 'cuckoo':
      for (let i = 0, n = Math.round(pick(4, 8)); i < n; i++) { add(0.15, [690, 700, 685], 0.9, 0.12); add(0.27, [560, 565, 545], 1, 0.75); }
      break;
    case 'woodpecker':
      // A drum roll: quick from the first beat, and dying away.
      for (let i = 0, n = Math.round(pick(10, 15)); i < n; i++) add(0.028, [1250, 1100, 950], 1 - (0.75 * i) / n, 0.026 - 0.0006 * i, { knock: true });
      break;
  }
  return out;
}
/** Which bird sings next. */
export function whichBird(random: () => number): Bird {
  let r = random() * BIRDS.reduce((a, b) => a + HABITS[b].often, 0);
  for (const b of BIRDS) if ((r -= HABITS[b].often) < 0) return b;
  return 'chaffinch';
}
