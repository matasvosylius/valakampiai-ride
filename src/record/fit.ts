/** Writes a standard .FIT activity file, the format Strava and TrainingPeaks both read. */
export interface Sample {
  time: number; // unix seconds
  lat: number;
  lon: number;
  ele: number;
  distance: number;
  speed: number;
  power: number;
  cadence: number;
  heartRate: number | null;
}
export interface LapMark { start: number; end: number } // indexes into samples, end exclusive

const FIT_EPOCH = 631065600;
type Kind = 'enum' | 'u8' | 'u16' | 'u32' | 'u32z' | 's32';
const KINDS: Record<Kind, { code: number; size: number; none: number }> = {
  enum: { code: 0x00, size: 1, none: 0xff },
  u8: { code: 0x02, size: 1, none: 0xff },
  u16: { code: 0x84, size: 2, none: 0xffff },
  u32: { code: 0x86, size: 4, none: 0xffffffff },
  u32z: { code: 0x8c, size: 4, none: 0 },
  s32: { code: 0x85, size: 4, none: 0x7fffffff },
};
type Field = [id: number, kind: Kind, value: number | null];

const CRC = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function crc16(b: Uint8Array): number {
  let c = 0;
  for (const x of b) {
    let t = CRC[c & 0xf]!;
    c = ((c >> 4) & 0x0fff) ^ t ^ CRC[x & 0xf]!;
    t = CRC[c & 0xf]!;
    c = ((c >> 4) & 0x0fff) ^ t ^ CRC[(x >> 4) & 0xf]!;
  }
  return c;
}

class FitWriter {
  private out: number[] = [];
  private defs = new Map<number, string>();
  message(local: number, global: number, fields: Field[]) {
    const key = `${global}:${fields.map((f) => f[0] + f[1]).join()}`;
    if (this.defs.get(local) !== key) {
      this.defs.set(local, key);
      this.out.push(0x40 | local, 0, 0, global & 255, global >> 8, fields.length);
      for (const [id, kind] of fields) this.out.push(id, KINDS[kind].size, KINDS[kind].code);
    }
    this.out.push(local);
    for (const [, kind, value] of fields) {
      const k = KINDS[kind];
      let v = value === null || !Number.isFinite(value) ? k.none : Math.round(value);
      if (kind !== 's32' && v < 0) v = 0;
      for (let i = 0; i < k.size; i++) this.out.push(Math.floor(v / 2 ** (8 * i)) & 255);
    }
  }
  finish(): Uint8Array<ArrayBuffer> {
    const n = this.out.length;
    const file = new Uint8Array(14 + n + 2);
    file.set([14, 0x20, 0x54, 0x08, n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255, 0x2e, 0x46, 0x49, 0x54]);
    const h = crc16(file.subarray(0, 12));
    file[12] = h & 255; file[13] = h >> 8;
    file.set(this.out, 14);
    const c = crc16(file.subarray(0, 14 + n));
    file[14 + n] = c & 255; file[15 + n] = c >> 8;
    return file;
  }
}

/** There is a sample every second. More seconds than this between two of them were a pause, or the time until a ride went on after the page was closed. */
const PAUSE = 5;
const paused = (before: Sample | undefined, s: Sample) => !!before && s.time - before.time > PAUSE;

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const max = (a: number[]) => (a.length ? a.reduce((x, y) => Math.max(x, y), -Infinity) : null);

function summary(s: Sample[]) {
  const first = s[0]!;
  const last = s.at(-1)!;
  const hr = s.flatMap((x) => (x.heartRate ? [x.heartRate] : []));
  const cad = s.map((x) => x.cadence).filter((c) => c > 0);
  let up = 0, away = 0;
  for (let i = 1; i < s.length; i++) { up += Math.max(0, s[i]!.ele - s[i - 1]!.ele); if (paused(s[i - 1], s[i]!)) away += s[i]!.time - s[i - 1]!.time; }
  return {
    start: first.time, end: last.time, seconds: last.time - first.time, /** Without the pauses. */ timer: last.time - first.time - away, metres: last.distance - first.distance, up,
    avgHr: mean(hr), maxHr: max(hr), avgCad: mean(cad), avgPower: mean(s.map((x) => x.power)), maxPower: max(s.map((x) => x.power)),
    maxSpeed: max(s.map((x) => x.speed)),
  };
}

export function encodeFit(samples: Sample[], laps: LapMark[], utcOffsetSeconds = 0): Uint8Array<ArrayBuffer> {
  if (samples.length < 2) throw new Error('The ride is too short to save.');
  const w = new FitWriter();
  const ts = (t: number) => t - FIT_EPOCH;
  const semi = (deg: number) => (deg / 180) * 2 ** 31;
  const all = summary(samples);
  w.message(0, 0, [[0, 'enum', 4], [1, 'u16', 255], [2, 'u16', 1], [3, 'u32z', all.start], [4, 'u32', ts(all.start)]]);
  w.message(1, 21, [[253, 'u32', ts(all.start)], [0, 'enum', 0], [1, 'enum', 0]]);
  samples.forEach((s, i) => {
    const before = samples[i - 1];
    if (paused(before, s)) for (const [time, kind] of [[before!.time, 4], [s.time, 0]] as const) w.message(1, 21, [[253, 'u32', ts(time)], [0, 'enum', 0], [1, 'enum', kind]]);
    w.message(2, 20, [
      [253, 'u32', ts(s.time)], [0, 's32', semi(s.lat)], [1, 's32', semi(s.lon)], [2, 'u16', (s.ele + 500) * 5],
      [3, 'u8', s.heartRate], [4, 'u8', s.cadence], [5, 'u32', s.distance * 100], [6, 'u16', s.speed * 1000], [7, 'u16', s.power],
    ]);
  });
  w.message(1, 21, [[253, 'u32', ts(all.end)], [0, 'enum', 0], [1, 'enum', 4]]);
  const marks = laps.filter((l) => l.end - l.start > 1);
  const used = marks.length ? marks : [{ start: 0, end: samples.length }];
  used.forEach((l, i) => {
    const s = summary(samples.slice(l.start, l.end));
    w.message(3, 19, [
      [254, 'u16', i], [253, 'u32', ts(s.end)], [0, 'enum', 9], [1, 'enum', 1], [2, 'u32', ts(s.start)],
      [7, 'u32', s.seconds * 1000], [8, 'u32', s.timer * 1000], [9, 'u32', s.metres * 100],
      [15, 'u8', s.avgHr], [16, 'u8', s.maxHr], [17, 'u8', s.avgCad], [19, 'u16', s.avgPower], [20, 'u16', s.maxPower], [21, 'u16', s.up],
    ]);
  });
  w.message(4, 18, [
    [254, 'u16', 0], [253, 'u32', ts(all.end)], [0, 'enum', 8], [1, 'enum', 1], [2, 'u32', ts(all.start)], [5, 'enum', 2], [6, 'enum', 58],
    [7, 'u32', all.seconds * 1000], [8, 'u32', all.timer * 1000], [9, 'u32', all.metres * 100],
    [14, 'u16', (all.metres / Math.max(1, all.timer)) * 1000], [15, 'u16', (all.maxSpeed ?? 0) * 1000],
    [16, 'u8', all.avgHr], [17, 'u8', all.maxHr], [18, 'u8', all.avgCad], [20, 'u16', all.avgPower], [21, 'u16', all.maxPower],
    [22, 'u16', all.up], [25, 'u16', 0], [26, 'u16', used.length],
  ]);
  w.message(5, 34, [
    [253, 'u32', ts(all.end)], [0, 'u32', all.timer * 1000], [1, 'u16', 1], [2, 'enum', 0], [3, 'enum', 26], [4, 'enum', 1],
    [5, 'u32', ts(all.end) + utcOffsetSeconds],
  ]);
  return w.finish();
}
