/** Switches the sound on after the first click, as browsers want it, and keeps it as loud as the rider likes. */
import { loudness } from './levels';
import { Soundscape, type Scene } from './soundscape';

/** How much of the ride is left while a friend talks. */
const UNDER = 0.3;

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private scape: Soundscape | null = null;
  private last = 0;
  private on = false;
  /** Somebody talks, so the ride keeps its voice down. */
  under = false;
  muted = false;
  constructor(private volume: number) {
    // Nobody listens to a page in the background, and it couldn't follow the ride there.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.quiet(); });
  }

  /** Call this from a click or a key press. */
  wake() {
    if (this.volume <= 0 || this.muted) return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext({ latencyHint: 'balanced' });
        this.master = this.ctx.createGain(); this.master.gain.value = 0; this.master.connect(this.ctx.destination);
        this.scape = new Soundscape(this.ctx, this.master);
      }
      // Also after an iPhone has stopped it for something else, such as opening the microphone.
      if (this.ctx.state !== 'running') void this.ctx.resume();
    } catch (e) { console.warn('No sound', e); this.ctx = null; }
  }
  setVolume(v: number) { this.volume = v; if (v > 0) this.wake(); }
  toggle() { this.muted = !this.muted; if (this.muted) this.quiet(); else this.wake(); return this.muted; }

  /** Fades everything out. The next `play` brings it back. */
  quiet() { if (this.ctx && this.master && this.on) { this.on = false; this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25); } }
  /** Call it with every picture; it asks for the scene when it wants one. */
  play(scene: () => Scene) {
    const { ctx, master, scape } = this;
    if (!ctx || !master || !scape || ctx.state !== 'running') return;
    if (this.volume <= 0 || this.muted) { this.quiet(); return; }
    const now = ctx.currentTime, dt = now - this.last;
    // Twenty times a second is plenty; the values glide in between.
    if (dt < 0.045) return;
    this.last = now; this.on = true;
    master.gain.setTargetAtTime(loudness(this.volume) * 3 * (this.under ? UNDER : 1), now, this.under ? 0.1 : 0.3);
    scape.update(now, Math.min(dt, 0.25), scene());
  }
}
