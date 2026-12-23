import {
  FTMS, HEART, POWER, ftmsCommand, parseFtmsResponse, parseHeartRate, parseIndoorBikeData, parsePowerMeasurement,
  wahooCommand, type CrankState, type Reading, type SimSettings,
} from './codec';
import type { Trainer, TrainerState } from './types';

export const bluetoothAvailable = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator;

/** One Bluetooth write at a time. Only the newest waiting command is kept, so a slow link never lags behind the road. */
class Writer {
  private busy = false;
  private next: Uint8Array<ArrayBuffer>[] | null = null;
  constructor(private send: (b: Uint8Array<ArrayBuffer>) => Promise<void>, private failed: (e: unknown) => void) {}
  push(...cmds: Uint8Array<ArrayBuffer>[]) {
    this.next = cmds;
    if (!this.busy) void this.drain();
  }
  private async drain() {
    this.busy = true;
    while (this.next) {
      const cmds = this.next;
      this.next = null;
      try { for (const c of cmds) await this.send(c); } catch (e) { this.failed(e); }
    }
    this.busy = false;
  }
}

const RETRY_MS = [500, 1000, 2000, 4000, 8000];

/** A real trainer over Bluetooth: the standard FTMS protocol first, Wahoo's own as a fallback. */
export class BleTrainer implements Trainer {
  name = 'Trainer';
  protocol = '';
  state: TrainerState = 'idle';
  onReading: (r: Reading) => void = () => {};
  onState: (s: TrainerState, note?: string) => void = () => {};

  private writer: Writer | null = null;
  private wantConnected = false;
  private crank: CrankState | undefined;
  private lastCommand: (() => void) | null = null;
  private lastSimKey = '';
  private wahooSimKey = '';
  /** The trainer has said no, and the rider knows. */
  private refused = false;

  constructor(private device: BluetoothDevice, private retryMs: number[] = RETRY_MS) {
    this.name = device.name ?? 'Trainer';
    device.addEventListener('gattserverdisconnected', () => void this.dropped());
  }

  /** Opens the browser's device chooser. Must be called from a click. */
  static async choose(): Promise<BleTrainer> {
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS.service] }, { services: [POWER.service] }, { namePrefix: 'KICKR' }, { namePrefix: 'Wahoo' }],
      optionalServices: [FTMS.service, POWER.service],
    });
    return new BleTrainer(device);
  }

  async connect() {
    this.wantConnected = true;
    this.setState('connecting');
    try { await this.open(); } catch (e) { this.wantConnected = false; this.setState('idle'); this.device.gatt?.disconnect(); throw e; }
  }

  async disconnect() {
    this.wantConnected = false;
    this.writer = null;
    this.device.gatt?.disconnect();
    this.setState('idle');
  }

  setGrade(sim: SimSettings) {
    // Riding in somebody's shelter changes the air resistance while the road stays the same.
    const key = `g${sim.grade.toFixed(4)},${sim.wind.toFixed(2)}`;
    if (key === this.lastSimKey) return;
    this.lastSimKey = key;
    const air = sim.wind.toFixed(2);
    this.lastCommand = () => {
      if (this.protocol === 'FTMS') this.writer?.push(ftmsCommand.simulate(sim));
      else if (this.wahooSimKey === air) this.writer?.push(wahooCommand.grade(sim.grade));
      else { this.wahooSimKey = air; this.writer?.push(wahooCommand.simulate(sim), wahooCommand.grade(sim.grade)); }
    };
    this.lastCommand();
  }

  setTargetPower(watts: number) {
    const key = `p${Math.round(watts)}`;
    if (key === this.lastSimKey) return;
    this.lastSimKey = key;
    this.lastCommand = () => {
      this.wahooSimKey = '';
      this.writer?.push(this.protocol === 'FTMS' ? ftmsCommand.targetPower(watts) : wahooCommand.targetPower(watts));
    };
    this.lastCommand();
  }

  private setState(s: TrainerState, note?: string) { this.state = s; this.onState(s, note); }

  private async dropped() {
    this.writer = null;
    this.onReading({ power: 0, cadence: 0 });
    if (!this.wantConnected || this.state === 'connecting' || this.state === 'reconnecting') return;
    this.setState('reconnecting');
    for (let i = 0; this.wantConnected; i++) {
      await new Promise((r) => setTimeout(r, this.retryMs[Math.min(i, this.retryMs.length - 1)]));
      if (!this.wantConnected) return;
      try { await this.open(); return; } catch { /* keep trying */ }
    }
  }

  private async open() {
    const server = await this.device.gatt!.connect();
    // Bluetooth handles die with the connection, so everything is looked up again.
    this.crank = undefined;
    this.wahooSimKey = '';
    const ftms = await server.getPrimaryService(FTMS.service).catch(() => null);
    const power = await server.getPrimaryService(POWER.service).catch(() => null);
    const viaFtms = ftms ? await this.openFtms(ftms).catch(() => false) : false;
    const viaWahoo = !viaFtms && power ? await this.openWahoo(power) : false;
    if (!viaFtms && !viaWahoo) throw new Error(`${this.name} connected, but it offers no resistance control this game understands.`);
    if (power && !viaFtms) await this.readPower(power);
    this.setState('connected', this.protocol);
    this.lastCommand?.();
  }

  private async openFtms(svc: BluetoothRemoteGATTService): Promise<boolean> {
    const cp = await svc.getCharacteristic(FTMS.controlPoint);
    const waiting = new Map<number, (ok: boolean) => void>();
    cp.addEventListener('characteristicvaluechanged', () => {
      const r = cp.value && parseFtmsResponse(cp.value);
      if (r) { waiting.get(r.op)?.(r.ok); waiting.delete(r.op); }
    });
    await cp.startNotifications();
    const send = async (b: Uint8Array<ArrayBuffer>) => {
      const reply = new Promise<boolean>((res) => {
        const t = setTimeout(() => { waiting.delete(b[0]!); res(false); }, 1500);
        waiting.set(b[0]!, (ok) => { clearTimeout(t); res(ok); });
      });
      await cp.writeValueWithResponse(b);
      return reply;
    };
    if (!(await send(ftmsCommand.requestControl()))) return false;
    await send(ftmsCommand.start());
    this.writer = new Writer(async (b) => {
      if (await send(b)) { this.refused = false; return; }
      // Another app may have taken control: ask for it back once, then retry.
      await send(ftmsCommand.requestControl());
      if (await send(b)) { this.refused = false; return; }
      this.lastSimKey = ''; // or a whole interval would go by before the next try
      if (!this.refused) this.onState(this.state, 'The trainer refused a resistance change. Close other training apps, also on your phone.');
      this.refused = true;
    }, () => { this.lastSimKey = ''; });
    const data = await svc.getCharacteristic(FTMS.indoorBikeData);
    data.addEventListener('characteristicvaluechanged', () => data.value && this.onReading(parseIndoorBikeData(data.value)));
    await data.startNotifications();
    this.protocol = 'FTMS';
    return true;
  }

  private async openWahoo(svc: BluetoothRemoteGATTService): Promise<boolean> {
    const cp = await svc.getCharacteristic(POWER.wahooControl).catch(() => null);
    if (!cp) return false;
    await cp.startNotifications().catch(() => undefined);
    await cp.writeValueWithResponse(wahooCommand.unlock());
    this.writer = new Writer((b) => cp.writeValueWithResponse(b), () => { this.lastSimKey = ''; });
    this.protocol = 'Wahoo';
    return true;
  }

  private async readPower(svc: BluetoothRemoteGATTService) {
    const c = await svc.getCharacteristic(POWER.measurement);
    c.addEventListener('characteristicvaluechanged', () => {
      if (!c.value) return;
      const { reading, crank } = parsePowerMeasurement(c.value, this.crank);
      this.crank = crank;
      this.onReading(reading);
    });
    await c.startNotifications();
  }
}

/** Heart-rate strap. Returns the device name. */
export async function connectHeartRate(onBpm: (bpm: number | null) => void): Promise<string> {
  const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [HEART.service] }] });
  const open = async () => {
    const svc = await (await device.gatt!.connect()).getPrimaryService(HEART.service);
    const c = await svc.getCharacteristic(HEART.measurement);
    c.addEventListener('characteristicvaluechanged', () => c.value && onBpm(parseHeartRate(c.value)));
    await c.startNotifications();
  };
  device.addEventListener('gattserverdisconnected', async () => {
    onBpm(null);
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, RETRY_MS[Math.min(i, RETRY_MS.length - 1)]));
      try { await open(); return; } catch { /* keep trying */ }
    }
  });
  await open();
  return device.name ?? 'Heart-rate strap';
}
