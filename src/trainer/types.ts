import type { Reading, SimSettings } from './codec';

export type TrainerState = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface Trainer {
  readonly name: string;
  readonly protocol: string;
  state: TrainerState;
  onReading: (r: Reading) => void;
  onState: (s: TrainerState, note?: string) => void;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Hill simulation. */
  setGrade(sim: SimSettings): void;
  /** Hold a power target whatever the cadence. */
  setTargetPower(watts: number): void;
}
