import type { Reading, SimSettings } from './codec';
import type { Trainer, TrainerState } from './types';

/** Keyboard stand-in for the trainer: up/down change power, and target power is followed like the real thing. */
export class SimulatedTrainer implements Trainer {
  readonly name = 'Keyboard rider';
  readonly protocol = 'simulated';
  state: TrainerState = 'idle';
  onReading: (r: Reading) => void = () => {};
  onState: (s: TrainerState) => void = () => {};
  watts = 180;
  lastSim: SimSettings | null = null;
  private target: number | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private shown = 0;

  async connect() {
    this.state = 'connected';
    this.onState(this.state);
    this.timer = setInterval(() => this.tick(), 250);
  }
  async disconnect() {
    clearInterval(this.timer);
    this.state = 'idle';
    this.onState(this.state);
  }
  setGrade(sim: SimSettings) { this.lastSim = sim; this.target = null; }
  setTargetPower(w: number) { this.target = w; }
  /** More or fewer watts. While the legs rest, more means pedalling on as before, and fewer means nothing. */
  nudge(dw: number) {
    if (this.resting) { if (dw > 0) this.resting = false; return; }
    this.watts = Math.max(0, Math.min(900, this.watts + dw));
  }

  /** The legs that were turning on another map's page go on at the same watts. */
  goOn(watts: number, now: number) { this.watts = watts; this.shown = now; }

  /** Not pedalling, for instance while they are off the bike. The watts from before are kept for afterwards. */
  resting = false;

  /** A sprint for as long as the key is held: these watts at first, and fewer the longer it lasts. 0 ends it. */
  sprint(watts: number) { this.burst = watts; this.lasted = 0; if (watts > 0) this.resting = false; }
  private burst = 0;
  private lasted = 0;

  private tick() {
    if (this.burst) this.lasted += 0.25;
    const want = this.resting ? 0 : this.burst ? this.burst * (1 - Math.min(0.5, Math.max(0, this.lasted - 8) / 40)) : this.target ?? this.watts;
    // Legs stop sooner than they get going.
    this.shown += (want - this.shown) * (this.resting ? 0.75 : 0.35);
    const live = this.shown > 5;
    const power = live ? Math.round(this.shown + (Math.random() - 0.5) * 6) : 0;
    this.onReading({ power, cadence: live ? (this.burst ? 104 : 84) + Math.round(Math.random() * 3) : 0 });
  }
}
