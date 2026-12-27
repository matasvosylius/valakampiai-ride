/** A pretended microphone and pretended loudspeakers, and a window that can lose the keys or be hidden, for src/friends/voice.ts. */
import type { Speaker, Studio } from '../src/friends/voice';

export class FakeStudio implements Studio {
  /** How often the browser was asked for the microphone. */
  asked = 0;
  /** What it answers with, and after how many milliseconds. */
  fails: string | null = null;
  takes = 100;
  readonly tracks: { enabled: boolean; readyState: string; onended: (() => void) | null; stop(): void }[] = [];
  readonly speakers: (Speaker & { volumeNow: number; played: number; closed: boolean })[] = [];
  blur = () => {};
  hide = (_hidden: boolean) => {};

  async microphone() {
    this.asked++;
    const { fails } = this;
    await new Promise((r) => setTimeout(r, this.takes));
    if (fails) throw Object.assign(new Error('no'), { name: fails });
    const track = { enabled: true, readyState: 'live', onended: null, stop() { this.readyState = 'ended'; } };
    this.tracks.push(track);
    return track as unknown as MediaStreamTrack;
  }
  speaker() {
    const s = { volumeNow: 1, played: 0, closed: false, volume(v: number) { this.volumeNow = v; }, play() { this.played++; }, close() { this.closed = true; } };
    this.speakers.push(s);
    return s;
  }
  watch(blur: () => void, hide: (hidden: boolean) => void) { Object.assign(this, { blur, hide }); return () => { this.blur = this.hide = () => {}; }; }
  now() { return Date.now(); }

  /** Microphones that are open just now, and voices that are being played. */
  get open() { return this.tracks.filter((t) => t.readyState === 'live').length; }
  get playing() { return this.speakers.filter((s) => !s.closed).length; }
}
