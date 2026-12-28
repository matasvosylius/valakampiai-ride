import { readFileSync } from 'node:fs';
import { Decoder, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { encodeFit, type Sample } from '../src/record/fit';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);

function ride(seconds: number, hr: boolean): Sample[] {
  const t0 = Date.UTC(2026, 11, 22, 17, 0, 0) / 1000;
  return Array.from({ length: seconds }, (_, i) => {
    const s = i * 8.4;
    const [lat, lon] = route.latLon(s);
    return { time: t0 + i, lat, lon, ele: route.elevation(s), distance: s, speed: 8.4, power: 180 + (i % 40), cadence: 86, heartRate: hr ? 140 + (i % 10) : null };
  });
}

describe('FIT file', () => {
  it('decodes back to the same ride with Garmin\'s own reader', () => {
    const samples = ride(1300, true);
    const bytes = encodeFit(samples, [{ start: 0, end: 628 }, { start: 628, end: 1256 }, { start: 1256, end: 1300 }], 7200);
    const decoder = new Decoder(Stream.fromByteArray([...bytes]));
    expect(decoder.isFIT()).toBe(true);
    expect(decoder.checkIntegrity()).toBe(true);
    const { messages, errors } = decoder.read() as unknown as { messages: Record<string, any[]>; errors: unknown[] };
    expect(errors).toEqual([]);
    expect(messages.recordMesgs!.length).toBe(samples.length);
    for (const i of [0, 555, 1299]) {
      const r = messages.recordMesgs![i];
      const s = samples[i]!;
      expect(r.timestamp.getTime() / 1000).toBe(s.time);
      expect((r.positionLat * 180) / 2 ** 31).toBeCloseTo(s.lat, 5);
      expect((r.positionLong * 180) / 2 ** 31).toBeCloseTo(s.lon, 5);
      expect(Math.abs(r.altitude - s.ele)).toBeLessThan(0.11);
      expect(r.distance).toBeCloseTo(s.distance, 1);
      expect(r).toMatchObject({ power: s.power, cadence: 86, heartRate: s.heartRate });
    }
    expect(messages.lapMesgs!.length).toBe(3);
    expect(messages.fileIdMesgs![0].type).toBe('activity');
    const session = messages.sessionMesgs![0];
    expect(session).toMatchObject({ sport: 'cycling', subSport: 'virtualActivity', numLaps: 3, totalElapsedTime: 1299 });
    expect(session.totalDistance).toBeCloseTo(1299 * 8.4, 0);
    expect(session.totalAscent).toBeGreaterThan(35);
    expect(session.totalAscent).toBeLessThan(50);
  });
  it('leaves heart rate out when there is no strap', () => {
    const { messages } = new Decoder(Stream.fromByteArray([...encodeFit(ride(60, false), [])])).read() as unknown as { messages: Record<string, any[]> };
    expect(messages.recordMesgs![30].heartRate).toBeUndefined();
    expect(messages.lapMesgs!.length).toBe(1);
  });
  it('carries a whole lap from Kazlų Rūda, where it was ridden, just as well', () => {
    const way = new Route(JSON.parse(readFileSync('public/data/ruda/route.json', 'utf8')) as RouteData), s = new Session(way, DEFAULT_RIDER, null, null, 1_798_000_000);
    for (let t = 1; s.laps.length < 1 && t < 6000; t++) { s.reading({ power: 230, cadence: 88 }); s.advance(1, t); }
    const { messages } = new Decoder(Stream.fromByteArray([...encodeFit(s.samples, s.lapMarks())])).read() as unknown as { messages: Record<string, any[]> };
    const at = messages.recordMesgs!.map((r) => [(r.positionLat * 180) / 2 ** 31, (r.positionLong * 180) / 2 ** 31] as const);
    // Every place in the file lies around that loop, and no second jumps.
    for (const [lat, lon] of at) { expect(lat).toBeGreaterThan(54.73); expect(lat).toBeLessThan(54.84); expect(lon).toBeGreaterThan(23.2); expect(lon).toBeLessThan(23.6); }
    const step = Math.max(...at.slice(1).map(([lat, lon], k) => Math.hypot((lat - at[k]![0]) * 111132, (lon - at[k]![1]) * 64215)));
    expect(step).toBeLessThan(25);
    expect(messages.sessionMesgs![0]).toMatchObject({ sport: 'cycling', subSport: 'virtualActivity' });
    expect(messages.sessionMesgs![0].totalDistance).toBeGreaterThan(31_700); expect(messages.sessionMesgs![0].totalDistance).toBeLessThan(31_850);
  });
});
