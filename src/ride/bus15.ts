/**
 * City bus 15, the line that really runs along the loop.
 *
 * Stops and times are those of the official timetable (stops.lt, looked up in December 2026, weekends and holidays).
 * Towards Turniškės it turns in from Lakštingalų g., goes round with the rider and leaves at the corner of Valakupių g.;
 * back towards Žolyno g. it does the same the other way.
 */
export interface Line {
  dir: 1 | -1;
  sign: string;
  /** Where it joins and leaves the loop, in metres. */
  from: number;
  to: number;
  /** [sign of the stop in metres, minutes after the first stop]. */
  stops: [number, number][];
  /** Minutes after midnight at the first stop. */
  times: number[];
}

const at = (list: string) => list.split(' ').map((t) => { const [h, m] = t.split(':').map(Number); return h! * 60 + m!; });

export const LINES: Line[] = [
  { dir: 1, sign: '15 Turniškės', from: 2082, to: 1252,
    stops: [[2122, 0], [2777, 1], [3104, 2], [3870, 3], [4499, 4], [5003, 6], [458, 7], [1092, 8]],
    times: at('6:32 7:35 8:48 10:50 12:11 13:24 15:02 16:04 17:11 19:15 20:22 21:26 22:30') },
  { dir: -1, sign: '15 Žolyno g.', from: 1236, to: 2082,
    stops: [[1180, 0], [408, 2], [5067, 3], [4385, 5], [4043, 6], [3152, 8], [2721, 9]],
    times: at('5:43 6:46 7:50 9:02 11:06 12:26 13:40 15:17 16:20 17:27 19:30 20:38 21:42 22:46') },
];

/** The low sun of the game stands where it does at about this time on a July evening. In seconds. */
export const RIDE_FROM = (19 * 60 + 16) * 60, PREVIEW_FROM = (19 * 60 + 30) * 60;

/** Seconds at a stop, the front of the bus level with the sign, and the average speed at both ends of the line. */
export const HALT = 12, SHORT = 5.4, ROLL = 8.5;

export interface Planned { s: number; /** Next stop, or the one it stands at. */ stop: number; halted: boolean }

const ahead = (from: number, to: number, dir: number, L: number) => (((to - from) * dir) % L + L) % L;

/** Where the bus should be `clock` seconds after midnight if it left its first stop at `start` minutes; null when it isn't on the loop. */
export function planned(line: Line, start: number, clock: number, L: number): Planned | null {
  const t = clock - start * 60, first = line.stops[0]!, last = line.stops.at(-1)!;
  const centre = (i: number) => line.stops[i]![0] - line.dir * SHORT;
  const inTime = ahead(line.from, first[0], line.dir, L) / ROLL, outTime = last[1] * 60 + HALT + ahead(last[0], line.to, line.dir, L) / ROLL;
  if (t < -inTime || t > outTime) return null;
  const between = (a: number, b: number, f: number) => a + line.dir * ahead(a, b, line.dir, L) * f;
  if (t < 0) return { s: between(line.from, centre(0), 1 + t / inTime), stop: 0, halted: false };
  for (let i = 0; i < line.stops.length; i++) {
    const here = line.stops[i]![1] * 60, next = line.stops[i + 1];
    if (t <= here + HALT) return { s: centre(i), stop: i, halted: true };
    if (next && t < next[1] * 60) return { s: between(centre(i), centre(i + 1), (t - here - HALT) / (next[1] * 60 - here - HALT)), stop: i + 1, halted: false };
  }
  return { s: between(centre(line.stops.length - 1), line.to, (t - last[1] * 60 - HALT) / (outTime - last[1] * 60 - HALT)), stop: line.stops.length, halted: false };
}

/** Seconds after midnight at which the bus of `start` minutes turns onto the loop. */
export const joins = (line: Line, start: number, L: number) => start * 60 - ahead(line.from, line.stops[0]![0], line.dir, L) / ROLL;
export { ahead };
