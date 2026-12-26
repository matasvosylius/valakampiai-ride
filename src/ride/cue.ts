/**
 * What somebody at the front tells those behind. They are about to change places: the left elbow flicks out once, or both hands stay on the
 * bars, held by the thumbs, while the four fingers open and wave three times. Something stands on the right: that hand goes behind the back
 * and sweeps to the left three times, so everybody moves over. No drawing here.
 */
export type Cue = 'elbow' | 'fingers' | 'sweep';
export interface Cueing {
  /** Tells those behind something: rises from 0 to 1 while that lasts, 0 without. And what. */
  cue: number;
  how: Cue;
}

/** Seconds each of them takes, and seconds from the beginning until the places change, or until they swing out. */
const LASTS: Record<Cue, number> = { elbow: 0.95, fingers: 1.75, sweep: 2.8 };
export const NOTICE = 1.6, WARNING = 2;
const PI = Math.PI, ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const give = (who: Cueing, how: Cue) => { who.how = how; who.cue = 1e-6; };
export function cueing(who: Cueing, dt: number) { if (who.cue > 0) { who.cue += dt / LASTS[who.how]; if (who.cue >= 1) who.cue = 0; } }

/** How far the elbow is out just now, how far the fingers are open, and how far the hand is behind the back, 0..1; there it goes from 1, on the right, to -1. */
export function cueShape({ cue, how }: Cueing): { elbow: number; fingers: number; sweep: number; brush: number } {
  const none = { elbow: 0, fingers: 0, sweep: 0, brush: 0 };
  if (cue <= 0) return none;
  if (how === 'elbow') return { ...none, elbow: ramp(0, 0.36, cue) * ramp(1, 0.46, cue) };
  if (how === 'sweep') return { ...none, sweep: ramp(0, 0.22, cue) * ramp(1, 0.78, cue), brush: Math.cos(6 * PI * Math.min(1, Math.max(0, (cue - 0.17) / 0.66))) };
  return { ...none, fingers: ramp(0, 0.13, cue) * ramp(1, 0.87, cue) * (0.66 + 0.34 * Math.cos(6 * PI * Math.min(1, Math.max(0, (cue - 0.13) / 0.74)))) };
}
