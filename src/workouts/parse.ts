/** Reads structured workouts exported from TrainingPeaks: .zwo, .erg and .mrc. */
export interface Segment {
  duration: number; // seconds
  /** Start and end target in watts, or null for free riding. */
  from: number | null;
  to: number | null;
}
export interface Workout { name: string; segments: Segment[]; duration: number }

const attr = (tag: string, name: string): number | undefined => {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag);
  if (!m) return undefined;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : undefined;
};
const text = (xml: string, tag: string) =>
  new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i').exec(xml)?.[1]
    ?.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

export function parseZwo(xml: string, ftp: number): Workout {
  const body = /<workout>([\s\S]*?)<\/workout>/i.exec(xml)?.[1];
  if (body === undefined) throw new Error('This .zwo file has no workout in it.');
  const segments: Segment[] = [];
  const add = (duration: number | undefined, from: number | null | undefined, to: number | null | undefined = from) => {
    if (!duration || duration <= 0) return;
    const w = (f: number | null | undefined) => (f == null ? null : Math.round(f * ftp));
    segments.push({ duration, from: w(from), to: w(to) });
  };
  for (const [tag, type] of body.matchAll(/<(\w+)\b[^>]*>/g)) {
    const a = (n: string) => attr(tag, n);
    const lo = a('PowerLow') ?? a('Power');
    const hi = a('PowerHigh') ?? a('Power');
    switch (type!.toLowerCase()) {
      case 'warmup': case 'ramp': add(a('Duration'), lo, hi); break;
      // Exporters disagree on which attribute comes first, but a cooldown always goes down.
      case 'cooldown':
        if (lo !== undefined && hi !== undefined) add(a('Duration'), Math.max(lo, hi), Math.min(lo, hi));
        else add(a('Duration'), lo ?? hi);
        break;
      case 'steadystate': case 'solidstate': {
        const p = a('Power') ?? (lo !== undefined && hi !== undefined ? (lo + hi) / 2 : undefined);
        add(a('Duration'), p);
        break;
      }
      case 'intervalst': {
        const mid = (x?: number, y?: number) => (x !== undefined && y !== undefined ? (x + y) / 2 : x ?? y);
        const on = a('OnPower') ?? mid(a('PowerOnLow'), a('PowerOnHigh'));
        const off = a('OffPower') ?? mid(a('PowerOffLow'), a('PowerOffHigh'));
        for (let i = 0; i < (a('Repeat') ?? 1); i++) { add(a('OnDuration'), on); add(a('OffDuration'), off); }
        break;
      }
      case 'freeride': case 'maxeffort': add(a('Duration'), null); break;
    }
  }
  return finish(text(xml, 'name') || 'Workout', segments);
}

/** .erg holds watts, .mrc holds percent of FTP. Both are lists of minute/value points. */
export function parseErg(src: string, ftp: number): Workout {
  const header = /\[COURSE HEADER\]([\s\S]*?)\[END COURSE HEADER\]/i.exec(src)?.[1] ?? '';
  const data = /\[COURSE DATA\]([\s\S]*?)\[END COURSE DATA\]/i.exec(src)?.[1];
  if (data === undefined) throw new Error('This file has no course data in it.');
  const percent = /MINUTES\s+PERCENT/i.test(header);
  const pts = data.split(/\r?\n/).map((l) => l.trim().split(/[\s,;]+/).map(Number))
    .filter((p) => p.length >= 2 && p.every(Number.isFinite)) as [number, number][];
  const segments: Segment[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [m0, p0] = pts[i - 1]!;
    const [m1, p1] = pts[i]!;
    const duration = Math.round((m1 - m0) * 60);
    if (duration <= 0) continue;
    const w = (p: number) => Math.round(percent ? (p / 100) * ftp : p);
    segments.push({ duration, from: w(p0), to: w(p1) });
  }
  const name = /^\s*(?:DESCRIPTION|FILE NAME)\s*=\s*(.+)$/im.exec(header)?.[1]?.trim();
  return finish(name || 'Workout', segments);
}

function finish(name: string, segments: Segment[]): Workout {
  if (!segments.length) throw new Error('No intervals found in this workout file.');
  return { name, segments, duration: segments.reduce((n, s) => n + s.duration, 0) };
}

export function parseWorkout(fileName: string, content: string, ftp: number): Workout {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'zwo') return parseZwo(content, ftp);
  if (ext === 'erg' || ext === 'mrc') return parseErg(content, ftp);
  throw new Error('Use a .zwo, .erg or .mrc file. In TrainingPeaks, open the workout and choose Export.');
}

export interface WorkoutPoint { index: number; segment: Segment; target: number | null; left: number; done: boolean }
export function workoutAt(w: Workout, t: number): WorkoutPoint {
  let start = 0;
  for (let i = 0; i < w.segments.length; i++) {
    const segment = w.segments[i]!;
    if (t < start + segment.duration) {
      const f = (t - start) / segment.duration;
      const target = segment.from === null || segment.to === null ? null : segment.from + (segment.to - segment.from) * f;
      return { index: i, segment, target, left: start + segment.duration - t, done: false };
    }
    start += segment.duration;
  }
  return { index: w.segments.length - 1, segment: w.segments.at(-1)!, target: null, left: 0, done: true };
}
