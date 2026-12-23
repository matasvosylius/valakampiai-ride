/**
 * Counts visits for the owner, in Vercel's own statistics: how many people, from which countries, how many just now. Nothing of it shows in the
 * game, and no names, places or rides are sent. Vercel doesn't say how long anybody stays, so a visit also tells when it has lasted so many minutes.
 */
export const MARKS = [1, 5, 10, 20, 30, 60] as const;

/** Minutes just reached when the time on the page went from `was` to `now`, both in seconds. */
export const reached = (was: number, now: number): number[] => MARKS.filter((m) => was < m * 60 && now >= m * 60);
export const label = (minutes: number) => `Stayed ${String(minutes).padStart(2, '0')} min`;

type Va = (kind: 'event', what: { name: string }) => void;

export function countVisits() {
  const w = window as unknown as { va?: Va; vaq?: unknown[] };
  w.va ??= (...a) => { (w.vaq ??= []).push(a); };
  const s = document.createElement('script');
  s.defer = true;
  s.src = '/_vercel/insights/script.js';
  document.head.append(s);
  let stayed = 0, last = performance.now();
  // Only while the page is in front, or a tab left open overnight would count as a long ride.
  setInterval(() => {
    const now = performance.now(), was = stayed;
    if (!document.hidden) stayed += Math.min(15, (now - last) / 1000);
    last = now;
    for (const m of reached(was, stayed)) w.va!('event', { name: label(m) });
  }, 5000);
}
