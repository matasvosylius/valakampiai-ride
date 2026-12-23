/** Byte formats for the Bluetooth services a smart trainer exposes. No Bluetooth calls here, so it can be tested. */
export interface Reading {
  power?: number; // watts
  cadence?: number; // rpm
  heartRate?: number; // bpm
  wheelSpeed?: number; // m/s, as the trainer sees it
}

export const FTMS = {
  service: 0x1826,
  indoorBikeData: 0x2ad2,
  controlPoint: 0x2ad9,
  status: 0x2ada,
} as const;
export const POWER = {
  service: 0x1818,
  measurement: 0x2a63,
  /** Wahoo's own control characteristic, inside the standard power service. */
  wahooControl: 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b',
} as const;
export const HEART = { service: 0x180d, measurement: 0x2a37 } as const;

/** FTMS Indoor Bike Data. Fields appear only when their flag is set, in this fixed order. */
export function parseIndoorBikeData(d: DataView): Reading {
  const flags = d.getUint16(0, true);
  const out: Reading = {};
  let o = 2;
  const has = (bit: number) => (flags & (1 << bit)) !== 0;
  if (!has(0)) { out.wheelSpeed = d.getUint16(o, true) / 360; o += 2; } // 0.01 km/h; flag is inverted
  if (has(1)) o += 2;
  if (has(2)) { out.cadence = d.getUint16(o, true) / 2; o += 2; }
  if (has(3)) o += 2;
  if (has(4)) o += 3;
  if (has(5)) o += 2;
  if (has(6)) { out.power = d.getInt16(o, true); o += 2; }
  if (has(7)) o += 2;
  if (has(8)) o += 5;
  if (has(9)) { const hr = d.getUint8(o); if (hr > 0) out.heartRate = hr; }
  return out;
}

export interface CrankState { revs: number; time: number }

/** Cycling Power Measurement. Cadence comes from the change in crank revolutions since the last packet. */
export function parsePowerMeasurement(d: DataView, prev?: CrankState): { reading: Reading; crank?: CrankState } {
  const flags = d.getUint16(0, true);
  const reading: Reading = { power: d.getInt16(2, true) };
  let o = 4;
  if (flags & 0x01) o += 1;
  if (flags & 0x04) o += 2;
  if (flags & 0x10) o += 6;
  if (!(flags & 0x20)) return { reading };
  const crank = { revs: d.getUint16(o, true), time: d.getUint16(o + 2, true) };
  if (prev) {
    const dr = (crank.revs - prev.revs) & 0xffff;
    const dt = ((crank.time - prev.time) & 0xffff) / 1024;
    if (dt > 0 && dr < 20) reading.cadence = (dr / dt) * 60;
  }
  return { reading, crank };
}

export function parseHeartRate(d: DataView): number {
  return d.getUint8(0) & 1 ? d.getUint16(1, true) : d.getUint8(1);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function bytes(op: number, ...fields: Array<['u8' | 'u16' | 's16', number]>): Uint8Array<ArrayBuffer> {
  const size = fields.reduce((n, [k]) => n + (k === 'u8' ? 1 : 2), 1);
  const buf = new ArrayBuffer(size);
  const v = new DataView(buf);
  v.setUint8(0, op);
  let o = 1;
  for (const [kind, value] of fields) {
    const n = Math.round(value);
    if (kind === 'u8') { v.setUint8(o, clamp(n, 0, 255)); o += 1; }
    else if (kind === 'u16') { v.setUint16(o, clamp(n, 0, 65535), true); o += 2; }
    else { v.setInt16(o, clamp(n, -32768, 32767), true); o += 2; }
  }
  return new Uint8Array(buf);
}

export interface SimSettings { grade: number; crr: number; /** 0.5 * rho * CdA, kg/m */ wind: number; massKg: number }

export const ftmsCommand = {
  requestControl: () => bytes(0x00),
  start: () => bytes(0x07),
  stop: () => bytes(0x08, ['u8', 1]),
  targetPower: (w: number) => bytes(0x05, ['s16', clamp(w, 0, 2000)]),
  /** Wind speed, gradient (0.01 %), rolling resistance (0.0001), wind coefficient (0.01 kg/m). */
  simulate: (s: SimSettings) =>
    bytes(0x11, ['s16', 0], ['s16', clamp(s.grade, -0.2, 0.2) * 10000], ['u8', s.crr * 10000], ['u8', s.wind * 100]),
};

export interface FtmsResponse { op: number; ok: boolean; code: number }
export function parseFtmsResponse(d: DataView): FtmsResponse | null {
  if (d.byteLength < 3 || d.getUint8(0) !== 0x80) return null;
  return { op: d.getUint8(1), code: d.getUint8(2), ok: d.getUint8(2) === 1 };
}

/** Wahoo's own commands, publicly documented by open-source trainer projects. */
export const wahooCommand = {
  unlock: () => new Uint8Array([0x20, 0xee, 0xfc]),
  targetPower: (w: number) => bytes(0x42, ['u16', clamp(w, 0, 2000)]),
  simulate: (s: SimSettings) => bytes(0x43, ['u16', s.massKg * 100], ['u16', s.crr * 10000], ['u16', s.wind * 1000]),
  grade: (g: number) => bytes(0x46, ['u16', (clamp(g, -0.2, 0.2) + 1) * 32768]),
};
