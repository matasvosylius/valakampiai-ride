/** The rider's own fastest lap on this loop, kept in this browser, to tell after each lap whether they got faster. It goes nowhere from here. */
import { MAP } from '../maps';

export interface Done { seconds: number; watts: number; /** Seconds on each part of the loop, see compare.ts. */ parts: number[] }
const KEPT = `valakampiai-best${MAP.id === 'valakampiai' ? '' : `-${MAP.id}`}`;

export function ownBest(): Done | null {
  try { const b = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Done | null; return b && b.seconds > 0 && Array.isArray(b.parts) ? b : null; } catch { return null; }
}
/** Kept only if it is faster than the one from before. */
export function keepBest(lap: Done) {
  if (lap.seconds >= (ownBest()?.seconds ?? Infinity)) return;
  try { localStorage.setItem(KEPT, JSON.stringify(lap)); } catch { /* then the next lap is compared with the list alone */ }
}

/** How a lap did against the best one before it. */
export function against(seconds: number, before: number | null): { text: string; better: boolean } {
  if (before === null) return { text: MAP.finish === undefined ? 'Your first full lap here' : 'Your first time here', better: true };
  const by = Math.round(Math.abs(seconds - before) * 10) / 10, much = by < 60 ? `${by.toFixed(1)} s` : `${Math.floor(by / 60)}:${String(Math.floor(by % 60)).padStart(2, '0')}`;
  return !by ? { text: 'Level with your best', better: false } : { text: `${much} ${seconds < before ? 'faster' : 'slower'} than your best`, better: seconds < before };
}
