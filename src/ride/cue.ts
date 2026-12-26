/**
 * How somebody at the front says that they are about to change places: the left elbow flicks out once, or both hands stay on the bars,
 * held by the thumbs, while the four fingers open and wave three times. No drawing here.
 */
export type Cue = 'elbow' | 'fingers';
export interface Cueing {
  /** Tells those behind that they are about to change places: rises from 0 to 1 while that lasts, 0 without. And in which of the two ways. */
  cue: number;
  how: Cue;
}

/** Seconds each of them takes, and seconds from the beginning until the places change. */
const LASTS: Record<Cue, number> = { elbow: 0.95, fingers: 1.75 };
export const NOTICE = 1.6;
const PI = Math.PI, ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const give = (who: Cueing, how: Cue) => { who.how = how; who.cue = 1e-6; };
export function cueing(who: Cueing, dt: number) { if (who.cue > 0) { who.cue += dt / LASTS[who.how]; if (who.cue >= 1) who.cue = 0; } }

/** How far the elbow is out just now, and how far the fingers are open, 0..1. */
export function cueShape({ cue, how }: Cueing): { elbow: number; fingers: number } {
  if (cue <= 0) return { elbow: 0, fingers: 0 };
  if (how === 'elbow') return { elbow: ramp(0, 0.36, cue) * ramp(1, 0.46, cue), fingers: 0 };
  return { elbow: 0, fingers: ramp(0, 0.13, cue) * ramp(1, 0.87, cue) * (0.66 + 0.34 * Math.cos(6 * PI * Math.min(1, Math.max(0, (cue - 0.13) / 0.74)))) };
}
