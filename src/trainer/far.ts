import type { Reading, SimSettings } from './codec';
import type { Trainer, TrainerState } from './types';
import type { Word } from '../over/link';

/** A trainer that is connected to the other page of the game, see over/link.ts. Bluetooth can't be handed over, so that page passes on every word. */
export class FarTrainer implements Trainer {
  onReading: (r: Reading) => void = () => {};
  onState: (s: TrainerState, note?: string) => void = () => {};
  constructor(readonly name: string, readonly protocol: string, public state: TrainerState, private say: (w: Word) => void) {}
  /** It is connected already, or on its way back. */
  async connect() { this.onState(this.state); }
  async disconnect() { this.say({ is: 'unplug' }); this.tell('idle'); }
  setGrade(sim: SimSettings) { this.say({ is: 'grade', sim }); }
  setTargetPower(watts: number) { this.say({ is: 'watts', watts }); }
  tell(state: TrainerState, note?: string) { this.state = state; this.onState(state, note); }
}
