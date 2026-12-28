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

export interface Standing {
  /** 1 for the lead, or null behind the last one the list shows: nobody knows how many more there are. */
  place: number | null;
  /** Whom the gap is to: the next one ahead, or the one behind for whoever leads. Null for the rider's own best time. */
  rival: string | null;
  /** Seconds ahead (+) or behind (-). */
  gap: number;
}

/** The list only shows this many. */
const SHOWN = 20;
/** `mine` marks the rider's own line, which never counts as somebody else. */
export const placeOf = (rows: readonly Row[], mine: string | undefined, seconds: number): number | null => {
  const faster = rows.filter((r) => r.who !== mine && r.seconds < seconds).length;
  return faster >= SHOWN || (rows.length >= SHOWN && faster === rows.filter((r) => r.who !== mine).length) ? null : faster + 1;
};

/** Where a rider stands who has done `metres` of a lap that began at `from`, in `seconds`. */
export function standing(rows: readonly Row[], mine: string | undefined, length: number, from: number, metres: number, seconds: number): Standing | null {
  const timed = rows.filter((r) => r.parts?.length === PARTS).map((r) => ({ r, gap: timeOver(r.parts!, length, from, metres) - seconds })), others = timed.filter(({ r }) => r.who !== mine).sort((a, b) => a.gap - b.gap);
  if (!others.length) return timed[0] ? { place: 1, rival: null, gap: timed[0].gap } : null;
  const ahead = others.filter((o) => o.gap < 0), next = ahead.at(-1) ?? others[0]!;
  return { place: rows.length >= SHOWN && ahead.length === others.length ? null : ahead.length + 1, rival: next.r.name, gap: next.gap };
}
