/**
 * Talking to each other in a ride with friends. A voice goes straight from browser to browser, over the connection they have anyway (link.ts). Nothing
 * is recorded, and nothing passes through the site.
 *
 * Only the rider opens the microphone: by choosing how to talk, or by pressing the key or the button for it. A choice from last time is remembered, but
 * never opens it by itself.
 */
import { speaks, type Mic, type Talk } from '../ui/types';
import { keepTalk, keptTalk } from './invite';
import type { Line } from './link';

/** What the class below needs of the browser, so that tests can bring their own. */
export interface Studio {
  /** Opens the microphone. Rejects with the browser's own error. */
  microphone(): Promise<MediaStreamTrack>;
  /** Plays what comes from a friend. */
  speaker(track: MediaStreamTrack): Speaker;
  /** The rider looks at another window (`blur`), or at another page and back (`hide`). Returns how to stop listening for that. */
  watch(blur: () => void, hide: (hidden: boolean) => void): () => void;
  now(): number;
}
export interface Speaker {
  /** 0 to 1. */
  volume(v: number): void;
  /** Browsers may refuse to play before the first click, so this is asked again with every click. */
  play(): void;
  close(): void;
}

export const browserStudio: Studio = {
  async microphone() {
    const all = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    return all.getAudioTracks()[0]!;
  },
  speaker(track) {
    const el = new Audio(), play = () => void el.play().catch(() => { /* with the next click */ });
    // Playing pauses the music of other apps on a phone, so it only starts once somebody says something.
    const start = () => { if (el.srcObject) return; el.srcObject = new MediaStream([track]); play(); };
    if (track.muted) track.addEventListener('unmute', start, { once: true }); else start();
    return {
      // An iPhone leaves the volume to its own buttons, but can be silenced.
      volume(v) { el.volume = v; el.muted = v === 0; },
      play() { if (el.srcObject && el.paused) play(); },
      close() { track.removeEventListener('unmute', start); el.pause(); el.srcObject = null; },
    };
  },
  watch(blur, hide) {
    const seen = () => hide(document.hidden);
    addEventListener('blur', blur);
    document.addEventListener('visibilitychange', seen);
    return () => { removeEventListener('blur', blur); document.removeEventListener('visibilitychange', seen); };
  },
  now: () => performance.now(),
};

/** Milliseconds between two looks at who talks, and how long somebody still counts as talking between two words. */
const LOOK = 120, HOLD = 450;
/** Louder than this is a voice, of 1. A quiet room stays below it. */
const VOICE = 0.01;

/** The Sound setting as the loudness of voices: they can be understood long before the ride gets loud. */
export const voiceLoudness = (sound: number) => Math.sqrt(Math.min(1, Math.max(0, sound)));

/** The browser's error in words that help. */
export function micProblem(e: unknown): string {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The browser doesn’t let the game use your microphone. Allow it in the browser’s settings for this site, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. Connect one, then try again.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'Your microphone is taken by another program. Close that, then try again.';
  return 'This browser can’t use a microphone here.';
}

interface Mate { line: Line; speaker: Speaker; stamp: number; until: number; talks: boolean }

export class Voice {
  how: Talk = keptTalk();
  /** Why the last choice didn't work. */
  problem: string | null = null;
  /** The others hear the rider just now. */
  live = false;
  /** Something of the above has changed, or who talks. */
  onChange = () => {};
  /** The microphone failed while the rider wasn't choosing, so somebody has to tell them. */
  onProblem = (_text: string) => {};
  /** A friend begins to talk, or all are quiet again. */
  onTalk = (_somebody: boolean) => {};

  private readonly mates = new Map<string, Mate>();
  private track: MediaStreamTrack | null = null;
  /** The browser is opening the microphone, or still asks the rider whether it may. Resolves with what went wrong, or null. */
  private opening: Promise<string | null> | null = null;
  /** Goes up whenever the microphone is no longer wanted, so that one that opens too late is closed again. */
  private turn = 0;
  private held = false;
  /** For Always on. A choice from last time begins like this. */
  private muted = true;
  private hidden = false;
  private sound = 1;
  private talking = false;
  private over = false;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly unwatch: () => void;

  constructor(private readonly studio: Studio = browserStudio) {
    this.timer = setInterval(() => this.look(), LOOK);
    this.unwatch = studio.watch(() => this.release(), (hidden) => { this.hidden = hidden; this.held = false; this.settle(); });
  }

  get mic(): Mic { return !speaks(this.how) ? 'off' : this.opening ? 'asks' : this.live ? 'live' : this.how === 'push' ? 'ready' : 'muted'; }
  /** How loud the others are, 0 to 1. */
  private get volume() { return this.how === 'none' ? 0 : this.sound; }
  /** They would like to hear the others, but the sound is off. */
  get deaf() { return this.how !== 'none' && this.sound === 0; }
  talks(id: string) { return this.mates.get(id)?.talks ?? false; }

  // ---- the rider's own voice

  async choose(how: Talk) {
    Object.assign(this, { how, problem: null, held: false, muted: false });
    keepTalk(how);
    this.tune();
    if (!speaks(how)) { this.shut(); this.settle(); return; }
    const opened = this.open();
    this.settle();
    const problem = await opened;
    if (problem && this.how === how) { this.how = 'listen'; keepTalk('listen'); this.problem = problem; }
    this.settle();
  }

  /** The key or the button goes down: talk as long as it is held, or with Always on, mute and back. False if the rider hasn't chosen to talk. */
  press(): boolean {
    if (!speaks(this.how)) return false;
    if (this.how === 'push') this.held = true; else this.muted = !this.muted;
    if (this.how === 'open' && this.muted) this.shut();
    else void this.open().then((problem) => {
      if (problem) { this.held = false; this.muted = true; this.onProblem(problem); }
      this.settle();
    });
    this.settle();
    return true;
  }
  /** It goes up again, or nobody can tell any more whether it does. */
  release() { if (this.held) { this.held = false; this.settle(); } }

  private open(): Promise<string | null> {
    if (this.track) return Promise.resolve(null);
    if (this.opening) return this.opening;
    const { turn } = this, wanted = () => turn === this.turn;
    const opening = this.studio.microphone().then((track) => {
      if (!wanted()) { track.stop(); return null; }
      track.enabled = false;
      track.onended = () => { this.shut(); this.muted = true; this.settle(); this.onProblem('Your microphone is gone. Connect it again, then try again.'); };
      this.track = track;
      return null;
    }, (e: unknown) => (wanted() ? micProblem(e) : null)).then((problem) => { if (this.opening === opening) this.opening = null; return problem; });
    return (this.opening = opening);
  }
  /** Closes the microphone, so that the browser's own sign for it goes out too. */
  private shut() {
    this.turn++;
    this.opening = null;
    if (this.track) { this.track.onended = null; this.track.stop(); }
    this.track = null;
  }

  /** Lets the others hear the rider, or no longer. In the background nobody sees that the microphone is on, so nothing is sent from there. */
  private settle() {
    const live = !!this.track && !this.hidden && (this.how === 'push' ? this.held : this.how === 'open' && !this.muted);
    if (live !== this.live) {
      this.live = live;
      if (this.track) this.track.enabled = live;
      for (const m of this.mates.values()) this.send(m.line);
    }
    this.onChange();
  }
  private send(line: Line) { line.sender.replaceTrack(this.live ? this.track : null).catch(() => { /* the connection is about to close */ }); }

  // ---- the voices of the others

  /** There is a way to talk to them from now on, or no longer. */
  line(id: string, line: Line | null) {
    this.mates.get(id)?.speaker.close();
    this.mates.delete(id);
    if (line && !this.over) {
      const speaker = this.studio.speaker(line.receiver.track);
      speaker.volume(this.volume);
      this.mates.set(id, { line, speaker, stamp: 0, until: 0, talks: false });
      if (this.live) this.send(line);
    }
    this.look();
  }

  /** `sound`: the Sound setting, or 0 while all sound is off. */
  loud(sound: number) {
    this.sound = voiceLoudness(sound);
    this.tune();
    this.onChange();
  }
  private tune() {
    for (const m of this.mates.values()) m.speaker.volume(this.volume);
    this.look();
  }
  /** Call this from a click or a key press. */
  wake() { for (const m of this.mates.values()) m.speaker.play(); }

  /** Who talks just now? */
  private look() {
    const now = this.studio.now();
    let changed = false;
    for (const m of this.mates.values()) {
      const heard = m.line.receiver.getSynchronizationSources()[0];
      // Once nothing comes any more, the last loudness stays there for a while.
      if (heard && heard.timestamp !== m.stamp) { m.stamp = heard.timestamp; if ((heard.audioLevel ?? 0) > VOICE) m.until = now + HOLD; }
      const talks = now < m.until;
      if (talks !== m.talks) { m.talks = talks; changed = true; }
    }
    // Nobody has to hush the ride for a voice that can't be heard.
    const talking = this.volume > 0 && [...this.mates.values()].some((m) => m.talks);
    if (talking !== this.talking) this.onTalk((this.talking = talking));
    if (changed) this.onChange();
  }

  leave() {
    if (this.over) return;
    this.over = true;
    clearInterval(this.timer);
    this.unwatch();
    this.shut();
    this.settle();
    for (const id of [...this.mates.keys()]) this.line(id, null);
  }
}
