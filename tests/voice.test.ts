import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Line } from '../src/friends/link';
import { micProblem, Voice, voiceLoudness } from '../src/friends/voice';
import { FakeStudio } from './studio';

/** One friend at the other end: what they get from here, and how loud they are. */
function mate() {
  const m = { gets: null as MediaStreamTrack | null, loud: null as number | null, at: 0 };
  const line = { sender: { replaceTrack: async (t: MediaStreamTrack | null) => { m.gets = t; } }, receiver: { track: {}, getSynchronizationSources: () => { if (m.loud !== null) m.at = Date.now(); return m.at ? [{ timestamp: m.at, audioLevel: m.loud ?? 0.3 }] : []; } } } as unknown as Line;
  return { m, line, hears: () => !!m.gets && m.gets.enabled && m.gets.readyState === 'live' };
}
const kept = new Map<string, string>();
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const start = () => {
  const studio = new FakeStudio(), v = new Voice(studio), friend = mate(), told: string[] = [];
  v.line('a', friend.line);
  v.onProblem = (t) => told.push(t);
  return { studio, v, friend, told };
};

describe('the microphone', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    kept.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, t: string) => kept.set(k, t) });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('is closed until somebody chooses, whatever they press', async () => {
    const { studio, v, friend } = start();
    expect([v.how, v.mic]).toEqual(['listen', 'off']);
    expect(v.press()).toBe(false);
    v.release();
    await wait(1000);
    expect(studio.asked).toBe(0);
    expect(friend.hears()).toBe(false);
  });

  it('is heard only while the key is held', async () => {
    const { studio, v, friend } = start();
    void v.choose('push');
    expect(v.mic).toBe('asks');
    await wait(200);
    expect([v.mic, studio.open, friend.hears()]).toEqual(['ready', 1, false]);
    expect(v.press()).toBe(true);
    expect([v.mic, v.live, friend.hears()]).toEqual(['live', true, true]);
    v.release();
    expect([v.mic, v.live, friend.hears()]).toEqual(['ready', false, false]);
    // The same microphone all along: nobody is asked twice.
    v.press(); v.release();
    expect(studio.asked).toBe(1);
  });

  it('goes quiet at once when the page loses the keys or is hidden, and stays so', async () => {
    const { studio, v, friend } = start();
    void v.choose('push'); await wait(200);
    for (const [off, on] of [[() => studio.blur(), () => {}], [() => studio.hide(true), () => studio.hide(false)]] as const) {
      v.press();
      expect(friend.hears()).toBe(true);
      off();
      expect([v.live, friend.hears()]).toEqual([false, false]);
      on();
      await wait(1000);
      expect(friend.hears()).toBe(false);
    }
  });

  it('stays on if they want it, until they mute it or go to another page', async () => {
    const { studio, v, friend } = start();
    void v.choose('open'); await wait(200);
    expect([v.mic, friend.hears()]).toEqual(['live', true]);
    // Letting go of the key, or another window in front, changes nothing.
    v.release(); studio.blur();
    expect(friend.hears()).toBe(true);
    studio.hide(true);
    expect(friend.hears()).toBe(false);
    studio.hide(false);
    expect(friend.hears()).toBe(true);
    // Muted, it is closed altogether.
    v.press(); v.release();
    expect([v.mic, friend.hears(), studio.open]).toEqual(['muted', false, 0]);
    v.press(); v.release();
    await wait(200);
    expect([v.mic, friend.hears(), studio.open]).toEqual(['live', true, 1]);
    void v.choose('listen');
    expect([v.mic, friend.hears(), studio.open]).toEqual(['off', false, 0]);
  });

  it('remembers what they chose, and takes “off” from the first days for only listening', () => {
    for (const how of ['none', 'listen', 'push', 'open'] as const) { void start().v.choose(how); expect(start().v.how).toBe(how); }
    kept.set('valakampiai-talk', 'off');
    expect(start().v.how).toBe('listen');
  });

  it('is not opened by a choice from last time, only by the rider', async () => {
    kept.set('valakampiai-talk', 'open');
    const a = start();
    await wait(5000);
    expect([a.v.how, a.v.mic, a.studio.asked, a.friend.hears()]).toEqual(['open', 'muted', 0, false]);
    a.v.press(); await wait(200);
    expect([a.v.mic, a.friend.hears()]).toEqual(['live', true]);
    kept.set('valakampiai-talk', 'push');
    const b = start();
    await wait(5000);
    expect([b.v.how, b.studio.asked]).toEqual(['push', 0]);
    b.v.press();
    expect(b.v.mic).toBe('asks');
    await wait(200);
    expect(b.friend.hears()).toBe(true);
    // The browser's own question takes the keys away: then nothing is sent once it is answered.
    b.v.release();
    const c = start();
    c.v.press(); c.studio.blur(); await wait(200);
    expect([c.v.mic, c.friend.hears()]).toEqual(['ready', false]);
  });

  it('says why it doesn’t work, and is off then', async () => {
    const { studio, v, friend, told } = start();
    for (const [name, text] of [['NotAllowedError', /doesn’t let the game/], ['NotFoundError', /No microphone found/], ['NotReadableError', /another program/], ['TypeError', /can’t use a microphone/]] as const) {
      studio.fails = name;
      void v.choose('open'); await wait(200);
      expect([v.how, v.mic, kept.get('valakampiai-talk')]).toEqual(['listen', 'off', 'listen']);
      expect(v.problem).toMatch(text);
    }
    expect(micProblem(null)).toMatch(/can’t use/);
    expect(told).toEqual([]);
    studio.fails = null;
    void v.choose('open'); await wait(200);
    expect([v.problem, friend.hears()]).toEqual([null, true]);
  });

  it('says so too if it fails later, and can be tried again', async () => {
    kept.set('valakampiai-talk', 'open');
    const { studio, v, friend, told } = start();
    studio.fails = 'NotReadableError';
    v.press(); await wait(200);
    expect([v.how, v.mic, told.length]).toEqual(['open', 'muted', 1]);
    studio.fails = null;
    v.press(); await wait(200);
    expect(friend.hears()).toBe(true);
    // Somebody pulls the cable.
    studio.tracks.at(-1)!.readyState = 'ended'; studio.tracks.at(-1)!.onended!();
    expect([v.mic, v.live, told.length]).toEqual(['muted', false, 2]);
  });

  it('is closed again if nobody wants it any more when it opens', async () => {
    const { studio, v } = start();
    void v.choose('open'); void v.choose('none'); await wait(200);
    expect([v.how, v.mic, studio.open, studio.asked]).toEqual(['none', 'off', 0, 1]);
    void v.choose('open'); v.leave(); await wait(200);
    expect([studio.open, studio.asked]).toEqual([0, 2]);
    // From one way to the other the browser asks once.
    const b = start();
    void b.v.choose('open'); void b.v.choose('push'); await wait(200);
    expect([b.v.how, b.v.mic, b.studio.asked, b.studio.open]).toEqual(['push', 'ready', 1, 1]);
  });
});

describe('the voices of friends', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('show who talks, and hush the ride meanwhile', async () => {
    const { v, friend } = start(), other = mate(), talk: boolean[] = [];
    v.line('b', other.line);
    v.onTalk = (on) => talk.push(on);
    // A quiet room is no voice.
    friend.m.loud = 0.002; await wait(1000);
    expect([v.talks('a'), v.talks('b'), talk.length]).toEqual([false, false, 0]);
    friend.m.loud = 0.2; await wait(200);
    expect([v.talks('a'), v.talks('b')]).toEqual([true, false]);
    // A breath between two words doesn't count.
    friend.m.loud = 0; await wait(250);
    expect(v.talks('a')).toBe(true);
    // Nothing comes any more, but the browser still knows the last loudness.
    friend.m.loud = 0.2; await wait(200); friend.m.loud = null; await wait(1000);
    expect(v.talks('a')).toBe(false);
    expect(talk).toEqual([true, false]);
  });

  it('are as loud as the sound setting, and off with it', () => {
    const { studio, v } = start(), other = mate();
    v.loud(0.5);
    expect(studio.speakers[0]!.volumeNow).toBeCloseTo(0.707, 3);
    v.loud(0);
    v.line('b', other.line);
    expect(studio.speakers.map((s) => s.volumeNow)).toEqual([0, 0]);
    expect(v.deaf).toBe(true);
    expect([voiceLoudness(1), voiceLoudness(2), voiceLoudness(-1)]).toEqual([1, 1, 0]);
  });

  it('are not heard by those who want no voice chat, and come back when they do', async () => {
    const { studio, v, friend } = start(), hush: boolean[] = [];
    v.onTalk = (on) => hush.push(on);
    v.loud(1); friend.m.loud = 0.2; await wait(200);
    void v.choose('none');
    // The ride is as loud as before, although the friend still talks.
    expect([studio.speakers[0]!.volumeNow, v.deaf, v.talks('a')]).toEqual([0, false, true]);
    expect(hush).toEqual([true, false]);
    // Whoever comes later is quiet too, also when the sound changes.
    v.line('b', mate().line); v.loud(0.5);
    expect(studio.speakers[1]!.volumeNow).toBe(0);
    void v.choose('listen');
    expect(studio.speakers.map((s) => s.volumeNow.toFixed(2))).toEqual(['0.71', '0.71']);
    expect(studio.asked).toBe(0);
  });

  it('are tried again with a click, and end with the connection', () => {
    const { studio, v, friend } = start();
    v.wake();
    expect(studio.speakers[0]!.played).toBe(1);
    // Connected anew: the old one makes room.
    v.line('a', friend.line);
    expect(studio.playing).toBe(1);
    v.line('a', null);
    expect(studio.playing).toBe(0);
    v.line('a', friend.line); v.leave();
    expect(studio.playing).toBe(0);
  });
});
