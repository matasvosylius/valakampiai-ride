import { describe, expect, it } from 'vitest';
import { ftmsCommand, parseFtmsResponse, parseHeartRate, parseIndoorBikeData, parsePowerMeasurement, wahooCommand } from '../src/trainer/codec';
import { BleTrainer } from '../src/trainer/ble';
import type { Reading } from '../src/trainer/codec';

const view = (...b: number[]) => new DataView(new Uint8Array(b).buffer);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sim = (grade: number) => ({ grade, crr: 0.0045, wind: 0.22, massKg: 84 });

describe('codec', () => {
  it('reads speed, cadence and power', () => {
    // flags: cadence (bit 2) + power (bit 6); speed present because bit 0 is clear
    const r = parseIndoorBikeData(view(0x44, 0x00, 0x10, 0x0e, 0xb4, 0x00, 0xfa, 0x00));
    expect(r.wheelSpeed).toBeCloseTo(10, 5);
    expect(r.cadence).toBe(90);
    expect(r.power).toBe(250);
  });
  it('skips optional fields it does not use', () => {
    // no speed, average cadence, distance, resistance, power, energy, heart rate
    const r = parseIndoorBikeData(view(0x79, 0x03, 0xb0, 0, 1, 2, 3, 9, 0, 0xc8, 0, 1, 0, 2, 0, 3, 140));
    expect(r).toEqual({ power: 200, heartRate: 140 });
  });
  it('works out cadence from crank turns, across the counter wrap', () => {
    const a = parsePowerMeasurement(view(0x20, 0, 0xc8, 0, 0xff, 0xff, 0x00, 0xfe));
    expect(a.reading).toEqual({ power: 200 });
    const b = parsePowerMeasurement(view(0x20, 0, 0xd2, 0, 0x02, 0x00, 0x00, 0x06), a.crank);
    expect(b.reading.power).toBe(210);
    expect(b.reading.cadence).toBeCloseTo(90, 5); // 3 turns in 2 s
  });
  it('reads both heart-rate sizes', () => {
    expect(parseHeartRate(view(0x00, 151))).toBe(151);
    expect(parseHeartRate(view(0x01, 0x97, 0x00))).toBe(151);
  });
  it('writes the exact bytes the FTMS standard asks for', () => {
    expect([...ftmsCommand.targetPower(250)]).toEqual([0x05, 0xfa, 0x00]);
    expect([...ftmsCommand.simulate(sim(-0.047))]).toEqual([0x11, 0, 0, 0x2a, 0xfe, 45, 22]);
    expect([...ftmsCommand.simulate(sim(0.036))]).toEqual([0x11, 0, 0, 0x68, 0x01, 45, 22]);
  });
  it('writes Wahoo commands', () => {
    expect([...wahooCommand.targetPower(250)]).toEqual([0x42, 0xfa, 0x00]);
    expect([...wahooCommand.grade(0)]).toEqual([0x46, 0x00, 0x80]);
    expect([...wahooCommand.simulate(sim(0))]).toEqual([0x43, 0xd0, 0x20, 45, 0, 220, 0]);
  });
  it('recognises replies', () => {
    expect(parseFtmsResponse(view(0x80, 0x05, 0x01))).toEqual({ op: 5, code: 1, ok: true });
    expect(parseFtmsResponse(view(0x80, 0x11, 0x05))!.ok).toBe(false);
    expect(parseFtmsResponse(view(0x11, 0, 0))).toBeNull();
  });
});

/** Just enough of a Bluetooth trainer to exercise connection, control and dropouts. */
class FakeChar extends EventTarget {
  value: DataView | undefined;
  writes: number[][] = [];
  onWrite: (b: number[]) => void = () => {};
  async startNotifications() { return this; }
  async writeValueWithResponse(b: Uint8Array) { this.writes.push([...b]); this.onWrite([...b]); }
  emit(...b: number[]) { this.value = view(...b); this.dispatchEvent(new Event('characteristicvaluechanged')); }
}
class FakeDevice extends EventTarget {
  name = 'KICKR CORE TEST';
  opens = 0;
  failOpens = 0;
  cp = new FakeChar();
  data = new FakeChar();
  wahoo = new FakeChar();
  power = new FakeChar();
  refuse = new Set<number>();
  constructor(private kind: 'ftms' | 'wahoo') {
    super();
    this.cp.onWrite = (b) => setTimeout(() => this.cp.emit(0x80, b[0]!, this.refuse.has(b[0]!) ? 0x05 : 0x01), 1);
  }
  gatt = {
    connect: async () => {
      if (this.failOpens-- > 0) throw new Error('out of range');
      this.opens++;
      return {
        getPrimaryService: async (id: number) => {
          const chars: Record<number | string, FakeChar> =
            id === 0x1826 && this.kind === 'ftms' ? { [0x2ad9]: this.cp, [0x2ad2]: this.data }
              : id === 0x1818 && this.kind === 'wahoo' ? { [0x2a63]: this.power, 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b': this.wahoo } : {};
          if (!Object.keys(chars).length) throw new Error('no service');
          return { getCharacteristic: async (c: number | string) => { if (!chars[c]) throw new Error('no char'); return chars[c]; } };
        },
      };
    },
    disconnect: () => { this.dispatchEvent(new Event('gattserverdisconnected')); },
  };
}
const make = (d: FakeDevice) => new BleTrainer(d as unknown as BluetoothDevice, [5, 5]);

describe('connection', () => {
  it('takes control over FTMS and reads power', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    const got: Reading[] = [];
    t.onReading = (r) => got.push(r);
    await t.connect();
    expect(t.protocol).toBe('FTMS');
    expect(d.cp.writes.map((w) => w[0])).toEqual([0x00, 0x07]);
    d.data.emit(0x44, 0, 0x10, 0x0e, 0xb4, 0, 0xfa, 0);
    expect(got.at(-1)).toMatchObject({ power: 250, cadence: 90 });
  });
  it('sends only the newest gradient when the link is slow', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    await t.connect();
    for (let i = 1; i <= 20; i++) t.setGrade(sim(i / 1000));
    await sleep(40);
    const sims = d.cp.writes.filter((w) => w[0] === 0x11);
    expect(sims.length).toBe(2);
    expect(sims.at(-1)!.slice(3, 5)).toEqual([200, 0]); // 2.00 %
  });
  it('asks for control again if another app took it', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    await t.connect();
    d.refuse.add(0x05);
    let note = '';
    t.onState = (_s, n) => { note = n ?? note; };
    t.setTargetPower(200);
    await sleep(30);
    expect(d.cp.writes.map((w) => w[0]).slice(2)).toEqual([0x05, 0x00, 0x05]);
    expect(note).toMatch(/refused/);
  });
  it('tries a refused target again a second later, and complains only once', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    await t.connect();
    d.refuse.add(0x05);
    let notes = 0;
    t.onState = (_s, n) => { if (n) notes++; };
    t.setTargetPower(200);
    await sleep(40);
    t.setTargetPower(200);
    await sleep(40);
    expect(notes).toBe(1);
    d.refuse.clear();
    t.setTargetPower(200);
    await sleep(20);
    const after = d.cp.writes.length;
    expect(d.cp.writes.at(-1)).toEqual([0x05, 200, 0]);
    t.setTargetPower(200);
    await sleep(20);
    expect(d.cp.writes.length).toBe(after);
  });
  it('passes on the shelter behind others, also on a flat road', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    await t.connect();
    t.setGrade(sim(0));
    await sleep(10);
    t.setGrade({ ...sim(0), wind: 0.15 });
    await sleep(10);
    expect(d.cp.writes.filter((w) => w[0] === 0x11).map((w) => w[6])).toEqual([22, 15]);
  });
  it('reconnects after a dropout and restores the last target', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    const states: string[] = [];
    t.onState = (s) => states.push(s);
    await t.connect();
    t.setTargetPower(230);
    await sleep(15);
    d.failOpens = 2;
    d.gatt.disconnect();
    await sleep(80);
    expect(states).toEqual(['connecting', 'connected', 'reconnecting', 'connected']);
    expect(d.opens).toBe(2);
    expect(d.cp.writes.at(-1)).toEqual([0x05, 230, 0]);
  });
  it('stays disconnected when asked to', async () => {
    const d = new FakeDevice('ftms');
    const t = make(d);
    await t.connect();
    await t.disconnect();
    await sleep(30);
    expect(t.state).toBe('idle');
    expect(d.opens).toBe(1);
  });
  it('falls back to Wahoo control when FTMS is missing', async () => {
    const d = new FakeDevice('wahoo');
    const t = make(d);
    await t.connect();
    expect(t.protocol).toBe('Wahoo');
    t.setGrade(sim(0.03));
    await sleep(10);
    t.setGrade(sim(0.02));
    await sleep(10);
    t.setTargetPower(210);
    await sleep(10);
    expect(d.wahoo.writes.map((w) => w[0])).toEqual([0x20, 0x43, 0x46, 0x46, 0x42]);
  });
});
