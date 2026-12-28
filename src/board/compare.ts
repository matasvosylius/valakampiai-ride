/** Compares a lap with those on the list while it is being ridden: every time there comes with its splits around the loop. */
import type { Row } from './client';

/** The loop is cut into this many equal parts, counted from its own start line the usual way round, wherever a lap begins and whichever way it goes. The server expects as many. */
export const PARTS = 20;
export const partAt = (s: number, length: number) => Math.min(PARTS - 1, Math.max(0, Math.floor((s / length) * PARTS)));

/** Seconds somebody with these splits took for `metres` of the loop, beginning at `from`. */
export function timeOver(parts: readonly number[], length: number, from: number, metres: number): number {
  const each = length / PARTS;
  let at = (((from % length) + length) % length) / each, left = Math.min(metres, length) / each, seconds = 0;
  while (left > 1e-9) {
    const k = Math.floor(at + 1e-9), step = Math.min(left, k + 1 - at);
    seconds += parts[k % PARTS]! * step;
    at = k + 1;
    left -= step;
  }
  return seconds;
}

/** The same lap for somebody who rides the loop the other way round: what comes last on the list comes first there. */
export const turned = (r: Row): Row => ({ ...r, parts: r.parts && [...r.parts].reverse() });

/** The list only shows this many. Behind the last of them nobody knows how many more there are. */
export const SHOWN = 20;

/** One line of the list as the rider sees it on the way: `at` is the time to compare, `place` null where nobody knows it. */
export interface Near { who: 'other' | 'you' | 'best'; place: number | null; name: string; at: number }
/**
 * The riders right around somebody with a time of `seconds`: `each` ahead and as many behind, or more on one side where the other has too few. `full`: the list may go on
 * where it ends here. `best`: their own best, which has no place of its own.
 */
export function near(others: readonly { name: string; at: number }[], seconds: number, each: number, full: boolean, best: number | null = null): Near[] {
  const sorted = [...others].sort((a, b) => a.at - b.at), ahead = sorted.filter((o) => o.at < seconds).length, from = Math.max(0, Math.min(ahead - each, sorted.length - 2 * each));
  const lines = sorted.map((o, i): Near => ({ who: 'other', place: i < ahead ? i + 1 : i + 2, name: o.name, at: o.at })).slice(from, from + 2 * each);
  lines.splice(ahead - from, 0, { who: 'you', place: full && ahead === sorted.length ? null : ahead + 1, name: 'You', at: seconds });
  if (best !== null) { const k = lines.findIndex((l) => l.at > best); lines.splice(k < 0 ? lines.length : k, 0, { who: 'best', place: null, name: 'Your best', at: best }); }
  return lines;
}

export interface Standing {
  /** 1 for the lead, or null behind the last one the list shows: nobody knows how many more there are. */
  place: number | null;
  /** Whom the gap is to: the next one ahead, or the one behind for whoever leads. Null for the rider's own best time. */
  rival: string | null;
  /** Seconds ahead (+) or behind (-). */
  gap: number;
}

/** Where a rider stands who has done `metres` of a lap that began at `from`, in `seconds`. */
export function standing(rows: readonly Row[], mine: string | undefined, length: number, from: number, metres: number, seconds: number): Standing | null {
  const timed = rows.filter((r) => r.parts?.length === PARTS).map((r) => ({ r, gap: timeOver(r.parts!, length, from, metres) - seconds })), others = timed.filter(({ r }) => r.who !== mine).sort((a, b) => a.gap - b.gap);
  if (!others.length) return timed[0] ? { place: 1, rival: null, gap: timed[0].gap } : null;
  const ahead = others.filter((o) => o.gap < 0), next = ahead.at(-1) ?? others[0]!;
  return { place: rows.length >= SHOWN && ahead.length === others.length ? null : ahead.length + 1, rival: next.r.name, gap: next.gap };
}
