/**
 * Everything that can be heard, made from noise and simple waves: tyres, wind, chain and freewheel, cars, trucks and the bus passing,
 * others on their bikes, leaves and birds. The music of the two speakers is made here as well (tune.ts, polka.ts). No recordings, but for the dog, a real cocker spaniel, and what the two lads by the flats say. Quiet on purpose: this is what a ride sounds like, not a film.
 */
import { VOICE, type Word } from '../ride/lads';
import { LINES } from '../ride/lines';
import type { Away } from '../ride/stop';
import { PUSH } from '../ride/nose';
import { HABITS, song, whichBird, type Bird } from './birds';
import { bicycle, diesel, doppler, heard, HORN, motor, whine, type Ear } from './levels';
import * as polka from './polka';
import * as party from './tune';

export interface Scene {
  ear: Ear;
  /** The rider's own bike, or null while nobody rides. */
  own: { v: number; cadence: number; power: number; draft: number; brake: number; foot: number; away: Away | null; blow: number } | null;
  cars: { id: string; kind: 'car' | 'bus' | 'truck'; x: number; z: number; v: number; doors: number; /** Counts how often the horn has sounded. */ horns: number; diesel?: boolean }[];
  bikes: { id: string; x: number; z: number; v: number; cadence: number; power: number; blow: number }[];
  /** `barks` counts them, one more each time. */
  dog?: { x: number; z: number; barks: number };
  /** A speaker by the road, which beat of its music the two with it are dancing to, and what each of them shouts. `said` counts it, one more each time. */
  party?: { out: boolean; x: number; z: number; beat: number; men: { x: number; z: number; word: Word; said: number }[] };
  /** The man on the electric scooter, while he is anywhere near: where his speaker is, which beat of its music he nods to, and how fast he goes. */
  scooter?: { x: number; z: number; beat: number; v: number };
  /** 0 among houses or in the open, 1 deep in the woods. */
  woods: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Music out of a loudspeaker: how loud right beside it, where it has lost half of that, from where on it is heard, metres, the lowest note it can make, and the song. */
interface Music { gain: number; near: number; far: number; low: number; long: number; bpm: number; play: (out: Float32Array, rate: number, from: number, to: number) => void }
const LOUD: Record<'lads' | 'scooter', Music> = {
  lads: { gain: 0.36, near: 11, far: 280, low: 20, long: party.LONG, bpm: party.BPM, play: party.tune },
  scooter: { gain: 0.34, near: 8, far: 190, low: 150, long: polka.LONG, bpm: polka.BPM, play: polka.polka },
};
/** How loud the two shout, from where on a song is got ready, metres, its samples a second and how many of them are worked out at once. */
const MUSIC = { voice: 0.95, ready: 560, rate: 32000, piece: 4000 };
/** One of these speakers: the music as far as it has been worked out, and what plays it. */
interface Box { song: { buffer: AudioBuffer; made: number } | null; playing: { src: AudioBufferSourceNode; from: number; fade: GainNode; air: BiquadFilterNode; loud: GainNode; pan: StereoPannerNode } | null }
/** Seconds from one bark to the next in bark.wav (tools/bark.py). Cars and other bikes are heard no farther than this, metres, and only the nearest few. */
const BARK = 0.4, FAR = { car: 150, bike: 22 }, MOST = { car: 5, bike: 3 };

/** A few seconds of noise that joins up with itself. */
function hiss(ctx: BaseAudioContext, colour: 'white' | 'pink' | 'brown', seconds: number, seed: number): AudioBuffer {
  const rate = ctx.sampleRate, n = Math.floor(seconds * rate), join = Math.floor(0.25 * rate), all = new Float32Array(n + join);
  let a = seed >>> 0, b0 = 0, b1 = 0, b2 = 0, brown = 0;
  for (let i = 0; i < all.length; i++) {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    const w = a / 2147483648 - 1;
    if (colour === 'white') all[i] = w * 0.5;
    else if (colour === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; all[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    else { brown = (brown + 0.02 * w) / 1.02; all[i] = brown * 3; }
  }
  const buf = ctx.createBuffer(1, n, rate), out = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { const t = i < join ? i / join : 1; out[i] = t < 1 ? all[i]! * Math.sqrt(t) + all[n + i]! * Math.sqrt(1 - t) : all[i]!; }
  return buf;
}
/** What a wood gives back of a call: a short, dull, scattered echo. */
function echo(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate, n = Math.floor(1.3 * rate), buf = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let a = 99 + c * 7, low = 0;
    for (let i = 0; i < n; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; const t = i / rate; low += ((a / 2147483648 - 1) - low) * lerp(0.7, 0.12, t / 1.3); d[i] = t < 0.018 ? 0 : low * Math.exp(-t * 5.2) * 0.35; }
  }
  return buf;
}

interface Voice { set(o: Record<string, number>): void; stop(): void }

export class Soundscape {
  private noise: Record<'white' | 'pink' | 'brown', AudioBuffer>;
  private out: AudioNode;
  private wood: AudioNode;
  private now = 0;
  private rider: { road: Voice; wind: Voice; chain: Voice; ratchet: Voice; brake: Voice; patter: Voice };
  private leaves: Voice;
  private cars = new Map<string, { road: Voice; engine: Voice; d: number; doors: number; v: number; horns: number; horn: Voice | null; seen: boolean; old: { growl: Voice; knock: Voice; turbo: Voice; pulls: number } | null }>();
  private bikes = new Map<string, { road: Voice; ratchet: Voice; blow: number; seen: boolean }>();
  private birds: { bird: Bird; x: number; z: number; next: number; left: number; gain: GainNode; pan: StereoPannerNode; air: BiquadFilterNode }[] = [];
  private foot = 1;
  private blew = 0;
  private walked = 0;
  private bump = 40;
  private breeze = 0;
  private barks: number | null = null;
  private barking?: AudioBuffer | null;
  private last = 0;
  private boxes: Record<'lads' | 'scooter', Box> = { lads: { song: null, playing: null }, scooter: { song: null, playing: null } };
  private motor: { whine: Voice; road: Voice; d: number } | null = null;
  /** Everything the two can say, in one piece: undefined before it is asked for, null while it is not there. */
  private shouts?: AudioBuffer | null;
  private shouted: number[] = [];

  constructor(private ctx: BaseAudioContext, to: AudioNode, private random: () => number = Math.random) {
    this.noise = { white: hiss(ctx, 'white', 3, 11), pink: hiss(ctx, 'pink', 5, 23), brown: hiss(ctx, 'brown', 6, 37) };
    // Nothing ever jumps out of the mix.
    const calm = ctx.createDynamicsCompressor();
    calm.threshold.value = -20; calm.knee.value = 14; calm.ratio.value = 5; calm.attack.value = 0.004; calm.release.value = 0.25;
    const low = ctx.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 32;
    low.connect(calm).connect(to);
    this.out = low;
    const room = ctx.createConvolver(); room.buffer = echo(ctx); room.normalize = false; room.connect(low);
    this.wood = room;
    this.leaves = this.stream('pink', 'bandpass', 2600, 0.35);
    this.rider = {
      road: this.stream('pink', 'bandpass', 400, 0.6), wind: this.stream('brown', 'lowpass', 400, 0.3),
      chain: this.ticks(4200, 1.1), ratchet: this.ticks(3400, 1.6), brake: this.stream('white', 'bandpass', 2300, 1.4), patter: this.stream('white', 'bandpass', 2900, 0.7),
    };
  }

  // ---- building blocks
  private to(p: AudioParam, v: number, soft = 0.07) { p.setTargetAtTime(v, this.now, soft); }
  private loop(colour: 'white' | 'pink' | 'brown') { const s = this.ctx.createBufferSource(); s.buffer = this.noise[colour]; s.loop = true; s.start(0, this.random() * 2.5); return s; }
  /** Noise through a filter: `gain`, `hz`, and for things that pass by `pan`, `top` and `rate`. */
  private stream(colour: 'white' | 'pink' | 'brown', type: BiquadFilterType, hz: number, q: number, to: AudioNode = this.out): Voice {
    const { ctx } = this, src = this.loop(colour), f = ctx.createBiquadFilter(), air = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    f.type = type; f.frequency.value = hz; f.Q.value = q; air.type = 'lowpass'; air.frequency.value = 16000; g.gain.value = 0;
    src.connect(f).connect(air).connect(g).connect(pan).connect(to);
    return {
      set: (o) => { if (o.gain !== undefined) this.to(g.gain, o.gain); if (o.hz !== undefined) this.to(f.frequency, o.hz); if (o.pan !== undefined) this.to(pan.pan, o.pan, 0.04); if (o.top !== undefined) this.to(air.frequency, o.top); if (o.rate !== undefined) this.to(src.playbackRate, o.rate); },
      stop: () => { this.to(g.gain, 0, 0.1); src.stop(this.now + 0.6); src.onended = () => pan.disconnect(); },
    };
  }
  /** Tiny clicks at an even pace, `rate` a second: a pulse opens the way for bright noise. */
  private ticks(hz: number, q: number): Voice {
    const { ctx } = this, src = this.loop('white'), f = ctx.createBiquadFilter(), open = ctx.createGain(), g = ctx.createGain(), pan = ctx.createStereoPanner(), beat = ctx.createOscillator(), shape = ctx.createWaveShaper();
    f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q; open.gain.value = 0; g.gain.value = 0;
    beat.type = 'sawtooth'; beat.frequency.value = 20;
    // Each fall of the saw starts a click that dies away within a third of the beat.
    const curve = new Float32Array(512);
    for (let i = 0; i < 511; i++) curve[i] = Math.exp((-i / 511) * 14) * 2.2;
    shape.curve = curve;
    beat.connect(shape).connect(open.gain);
    src.connect(f).connect(open).connect(g).connect(pan).connect(this.out);
    beat.start();
    return {
      set: (o) => { if (o.gain !== undefined) this.to(g.gain, o.gain, 0.05); if (o.hz !== undefined) this.to(beat.frequency, o.hz, 0.05); if (o.pan !== undefined) this.to(pan.pan, o.pan, 0.04); },
      stop: () => { this.to(g.gain, 0, 0.05); src.stop(this.now + 0.5); beat.stop(this.now + 0.5); src.onended = () => pan.disconnect(); },
    };
  }
  /** One low periodic wave with overtones, for engines. */
  private drone(): Voice {
    const { ctx } = this, a = ctx.createOscillator(), b = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), half = ctx.createGain();
    a.type = 'sawtooth'; b.type = 'triangle'; b.detune.value = -1194; half.gain.value = 0.7; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 0.4; g.gain.value = 0;
    a.connect(f); b.connect(half).connect(f); f.connect(g).connect(pan).connect(this.out);
    a.start(); b.start();
    return {
      set: (o) => { if (o.gain !== undefined) this.to(g.gain, o.gain); if (o.hz !== undefined) { this.to(a.frequency, o.hz, 0.12); this.to(b.frequency, o.hz, 0.12); } if (o.pan !== undefined) this.to(pan.pan, o.pan, 0.04); if (o.top !== undefined) this.to(f.frequency, Math.min(o.top, 340)); },
      stop: () => { this.to(g.gain, 0, 0.1); a.stop(this.now + 0.6); b.stop(this.now + 0.6); a.onended = () => pan.disconnect(); },
    };
  }
  /** A big diesel under load: every stroke hits hard, no two of its cylinders sound quite the same, and it is all driven into distortion. `top`: how far it opens up. */
  private growl(): Voice {
    const { ctx } = this, press = ctx.createGain(), bite = ctx.createWaveShaper(), f = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), waves: { o: OscillatorNode; of: number }[] = [];
    bite.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 4 + 0.35) - 0.336);
    f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.9; body.type = 'peaking'; body.frequency.value = 210; body.Q.value = 0.9; body.gain.value = 6; g.gain.value = 0; press.gain.value = 0.55;
    // Each stroke, one bank of three cylinders, and a whole round of the engine.
    for (const [of, loud, off] of [[1, 1, 0], [0.5, 0.75, 6], [1 / 3, 0.45, -5], [1 / 6, 0.4, 0]] as const) {
      const o = ctx.createOscillator(), q = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 60 * of; o.detune.value = off; q.gain.value = loud; o.connect(q).connect(press); o.start(); waves.push({ o, of });
    }
    press.connect(bite).connect(f).connect(body).connect(g).connect(pan).connect(this.out);
    return {
      set: (o) => { if (o.gain !== undefined) this.to(g.gain, o.gain); if (o.hz !== undefined) for (const w of waves) this.to(w.o.frequency, o.hz * w.of, 0.1); if (o.top !== undefined) this.to(f.frequency, o.top); if (o.pan !== undefined) this.to(pan.pan, o.pan, 0.04); },
      stop: () => { this.to(g.gain, 0, 0.1); for (const w of waves) w.o.stop(this.now + 0.6); waves[0]!.o.onended = () => pan.disconnect(); },
    };
  }
  /** A single short burst of noise. */
  private puff(o: { gain: number; hz: number; q?: number; rise?: number; fall: number; after?: number; pan?: number; colour?: 'white' | 'pink' | 'brown'; echo?: number }) {
    if (o.gain < 0.0004) return;
    const { ctx } = this, t = this.now + (o.after ?? 0), src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), rise = o.rise ?? 0.002;
    src.buffer = this.noise[o.colour ?? 'white']; f.type = 'bandpass'; f.frequency.value = o.hz; f.Q.value = o.q ?? 0.9; pan.pan.value = o.pan ?? 0;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + rise); g.gain.setTargetAtTime(0, t + rise, o.fall / 3);
    src.connect(f).connect(g).connect(pan); pan.connect(this.out);
    if (o.echo) { const e = ctx.createGain(); e.gain.value = o.echo; pan.connect(e).connect(this.wood); }
    src.start(t, this.random() * 2); src.stop(t + rise + o.fall * 2);
    src.onended = () => pan.disconnect();
  }
  /** A cleat that clicks into its pedal, or out of it. */
  private cleat(gain: number) { for (const [after, k] of [[0, 1], [0.035, 0.55]] as const) { this.puff({ gain: gain * k, hz: 2700, q: 2.2, fall: 0.022, after }); this.puff({ gain: gain * k * 0.8, hz: 620, q: 2, fall: 0.035, after }); } }

  // ---- every frame or so
  update(time: number, dt: number, scene: Scene) {
    this.now = time;
    this.ride(dt, scene.own);
    this.traffic(dt, scene);
    this.company(scene);
    this.dog(scene);
    this.party(scene);
    this.scooter(dt, scene);
    // The wind in the trees comes and goes.
    this.breeze += dt;
    const b = this.breeze, gust = 0.55 + 0.25 * Math.sin(b * 0.23) + 0.2 * Math.sin(b * 0.61 + 1) * Math.sin(b * 0.17);
    this.leaves.set({ gain: 0.022 * scene.woods * gust, hz: 2100 + 1100 * gust });
    this.sing(scene);
  }

  private ride(dt: number, own: Scene['own']) {
    const { rider } = this;
    if (!own) { for (const v of Object.values(rider)) v.set({ gain: 0 }); return; }
    const { away } = own, now = bicycle(own.v, own.cadence, own.power, own.draft);
    for (const k of ['road', 'wind', 'chain', 'ratchet'] as const) rider[k].set(now[k]);
    // Never quite even: the surface changes a little all the time.
    rider.road.set({ rate: 0.96 + 0.08 * Math.sin(this.breeze * 1.7) * Math.sin(this.breeze * 0.53) });
    rider.brake.set({ gain: own.brake > 0 && own.v > 0.3 ? 0.006 * Math.min(1, own.brake) : 0 });
    if ((own.foot > 0.6) !== (this.foot > 0.6)) this.cleat(0.02);
    this.foot = own.foot;
    if (own.blow > PUSH && this.blew <= PUSH) this.puff({ gain: 0.03, hz: 1500, q: 0.7, rise: 0.012, fall: 0.13, pan: 0.15 });
    this.blew = own.blow;
    // Now and then a crack or a small stone.
    this.bump -= own.v * dt;
    if (this.bump < 0) { this.bump = 25 + 130 * this.random(); if (own.v > 2) { const hard = 0.3 + 0.7 * this.random(); this.puff({ gain: 0.02 * hard, hz: 170, q: 0.8, fall: 0.05, colour: 'brown' }); this.puff({ gain: 0.015 * hard, hz: 170, q: 0.8, fall: 0.05, after: 1 / own.v, colour: 'brown' }); } }
    if (away) {
      if (away.walked < this.walked) this.walked = away.walked;
      if (away.stride > 0.15 && away.walked - this.walked > 0.68) { this.walked = away.walked; this.puff({ gain: 0.013, hz: 850, q: 0.5, rise: 0.02, fall: 0.12, colour: 'pink' }); }
    } else this.walked = 0;
    // On dry leaves, and only just to be heard.
    rider.patter.set({ gain: away ? 0.007 * away.flow * (0.6 + 0.4 * Math.sin(this.breeze * 9) * Math.sin(this.breeze * 23)) : 0 });
  }

  private traffic(dt: number, { ear, cars }: Scene) {
    for (const v of this.cars.values()) v.seen = false;
    const near = cars.map((c) => ({ c, at: heard(ear, c.x, c.z, { car: 5, bus: 6, truck: 7 }[c.kind]) })).filter((q) => q.at.d < FAR.car).sort((a, b) => a.at.d - b.at.d).slice(0, MOST.car);
    for (const { c, at } of near) {
      let v = this.cars.get(c.id);
      if (!v) this.cars.set(c.id, (v = { road: this.stream('pink', 'bandpass', 600, 0.5), engine: this.drone(), d: at.d, doors: c.doors, v: c.v, horns: c.horns, horn: null, seen: true, old: c.diesel ? { growl: this.growl(), knock: this.ticks(1500, 0.8), turbo: this.stream('white', 'bandpass', 3400, 14), pulls: 0 } : null }));
      v.seen = true;
      const shift = doppler(v.d, at.d, dt), m = motor(c.kind, c.v, dt > 0 ? (c.v - v.v) / dt : 0), side = { pan: at.pan, top: at.top };
      v.road.set({ gain: m.road.gain * at.gain, hz: m.road.hz * shift, rate: shift, ...side });
      v.engine.set({ gain: m.engine.gain * at.gain, hz: m.engine.hz * shift, ...side });
      if (v.old) {
        v.old.pulls += ((dt > 0 ? (c.v - v.v) / dt : 0) - v.old.pulls) * (1 - Math.exp(-dt * 6));
        const o = diesel(c.v, v.old.pulls);
        v.engine.set({ gain: 0 });
        v.old.growl.set({ gain: o.engine.gain * at.gain, hz: o.engine.hz * shift, pan: at.pan, top: Math.min(o.engine.top, at.top) });
        v.old.knock.set({ gain: o.knock.gain * at.gain, hz: o.knock.hz * shift, pan: at.pan });
        v.old.turbo.set({ gain: o.turbo.gain * at.gain, hz: o.turbo.hz * shift, ...side });
      }
      if (c.kind === 'bus') {
        // Air for the doors, and when the brakes let go.
        const was = v.doors, air = (gain: number, fall: number, hz: number) => this.puff({ gain: gain * at.gain, hz, q: 0.6, rise: 0.03, fall, pan: at.pan, echo: 0.3 });
        if (was < 0.03 && c.doors >= 0.03) air(0.075, 0.7, 2600); else if (was > 0.97 && c.doors <= 0.97) air(0.055, 0.55, 2300); else if (v.v < 0.05 && c.v >= 0.05) air(0.07, 0.35, 3000);
      }
      if (c.horns > v.horns) { v.horn?.stop(); v.horn = this.horn(); }
      v.horns = c.horns;
      v.horn?.set({ gain: (0.4 * 16) / (16 + at.d), hz: shift, ...side });
      v.d = at.d; v.v = c.v; v.doors = c.doors;
    }
    for (const [id, v] of this.cars) if (!v.seen) { v.road.stop(); v.engine.stop(); v.horn?.stop(); v.old?.growl.stop(); v.old?.knock.stop(); v.old?.turbo.stop(); this.cars.delete(id); }
  }

  /** The air horn of a truck: harsh brass notes that take a moment to find their pitch. `hz` moves both, for the change as it comes and goes. The woods answer. */
  private horn(): Voice {
    const { ctx } = this, t = this.now + 0.01, call = HORN.calls[Math.floor(this.random() * HORN.calls.length)]!, end = t + call.at(-1)![0] + call.at(-1)![1] + 0.3;
    const press = ctx.createGain(), bite = ctx.createWaveShaper(), bell = ctx.createBiquadFilter(), air = ctx.createBiquadFilter(), loud = ctx.createGain(), pan = ctx.createStereoPanner(), back = ctx.createGain(), notes: { o: OscillatorNode; hz: number }[] = [];
    bite.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 3.8));
    bell.type = 'peaking'; bell.frequency.value = 1150; bell.Q.value = 0.8; bell.gain.value = 9; air.type = 'lowpass'; air.frequency.value = 5200; loud.gain.value = 0; back.gain.value = 0.5; press.gain.value = 0;
    for (const hz of HORN.hz) for (const off of [-8, 10]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = off; o.connect(press); o.start(t); o.stop(end); notes.push({ o, hz }); }
    for (const [from, long] of call) {
      press.gain.setTargetAtTime(0.3, t + from, 0.018); press.gain.setTargetAtTime(0, t + from + long, 0.035);
      for (const { o } of notes) { const flat = o.detune.value; o.detune.setValueAtTime(flat - 130, t + from); o.detune.setTargetAtTime(flat, t + from, 0.03); }
    }
    press.connect(bite).connect(bell).connect(air).connect(loud).connect(pan).connect(this.out); pan.connect(back).connect(this.wood);
    notes[0]!.o.onended = () => { pan.disconnect(); back.disconnect(); };
    return {
      set: (o) => { if (o.gain !== undefined) this.to(loud.gain, o.gain, 0.03); if (o.hz !== undefined) for (const n of notes) this.to(n.o.frequency, n.hz * o.hz, 0.05); if (o.pan !== undefined) this.to(pan.pan, o.pan, 0.04); if (o.top !== undefined) this.to(air.frequency, Math.min(o.top, 3400), 0.05); },
      stop: () => { this.to(loud.gain, 0, 0.05); },
    };
  }

  private company({ ear, bikes }: Scene) {
    for (const v of this.bikes.values()) v.seen = false;
    const near = bikes.map((c) => ({ c, at: heard(ear, c.x, c.z, 2.2) })).filter((q) => q.at.d < FAR.bike).sort((a, b) => a.at.d - b.at.d).slice(0, MOST.bike);
    for (const { c, at } of near) {
      let v = this.bikes.get(c.id);
      if (!v) this.bikes.set(c.id, (v = { road: this.stream('pink', 'bandpass', 700, 0.5), ratchet: this.ticks(3900, 1.8), blow: c.blow, seen: true }));
      v.seen = true;
      const m = bicycle(c.v, c.cadence, c.power);
      v.road.set({ gain: m.road.gain * 1.1 * at.gain, hz: m.road.hz * 1.5, pan: at.pan, top: at.top });
      v.ratchet.set({ gain: m.ratchet.gain * 1.2 * at.gain, hz: m.ratchet.hz, pan: at.pan });
      // One short push through the nose.
      if (c.blow > PUSH && v.blow <= PUSH) this.puff({ gain: 0.05 * at.gain, hz: 1500, q: 0.7, rise: 0.012, fall: 0.13, pan: at.pan });
      v.blow = c.blow;
    }
    for (const [id, v] of this.bikes) if (!v.seen) { v.road.stop(); v.ratchet.stop(); this.bikes.delete(id); }
  }

  // ---- the dog
  private dog({ ear, dog }: Scene) {
    if (!dog) { this.barks = null; return; }
    if (this.barking === undefined) {
      this.barking = null; // asked for once, as soon as there is a dog
      fetch('/assets/sound/bark.wav').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((q) => this.ctx.decodeAudioData(q)).then((q) => { this.barking = q; }).catch(() => { /* a dog without a voice is no reason to stop */ });
    }
    const again = this.barks !== null && dog.barks > this.barks, at = heard(ear, dog.x, dog.z, 7);
    this.barks = dog.barks;
    if (again && at.d < 260) this.bark(0.5 * at.gain, at.pan, at.top);
  }
  /** One bark, never the same one twice in a row. The house and the wood give a little of it back. */
  private bark(gain: number, side: number, top: number) {
    const { ctx, random, barking } = this;
    if (!barking) return;
    const t = this.now + 0.01, n = Math.floor(barking.duration / BARK), src = ctx.createBufferSource(), air = ctx.createBiquadFilter(), loud = ctx.createGain(), pan = ctx.createStereoPanner(), back = ctx.createGain(), wall = ctx.createDelay(0.3), dull = ctx.createBiquadFilter(), far = ctx.createGain();
    this.last = (this.last + 1 + Math.floor(random() * (n - 1))) % n;
    src.buffer = barking; src.playbackRate.value = 0.98 + 0.07 * random();
    air.type = 'lowpass'; air.frequency.value = top; loud.gain.value = gain * (0.8 + 0.2 * random()); pan.pan.value = side; back.gain.value = 0.3;
    wall.delayTime.value = 0.08 + 0.03 * random(); dull.type = 'lowpass'; dull.frequency.value = 1500; far.gain.value = 0.1;
    src.connect(air).connect(loud).connect(pan).connect(this.out); pan.connect(back).connect(this.wood); loud.connect(wall).connect(dull).connect(far).connect(this.out);
    src.start(t, this.last * BARK, BARK - 0.005);
    src.onended = () => { pan.disconnect(); back.disconnect(); if ('close' in ctx) setTimeout(() => far.disconnect(), 400); };
  }

  // ---- the loudspeaker
  private party({ ear, party }: Scene) {
    const at = party && heard(ear, party.x, party.z, LOUD.lads.near), box = this.boxes.lads;
    if (!party || !at || at.d > MUSIC.ready) { this.hush(box); this.shouted = []; return; }
    this.voices(ear, party.men);
    this.plays(box, LOUD.lads, party.out ? at : null, party.beat);
  }
  /** The song of a speaker that somebody is getting near to, in step with whoever moves to it. `at` is null while it is switched off. */
  private plays(box: Box, { gain, far, low, long, bpm, play }: Music, at: ReturnType<typeof heard> | null, beat: number) {
    const { ctx } = this, { rate } = MUSIC;
    // Worked out a little at a time on the way there, so that nothing stutters.
    const song = box.song ??= { buffer: ctx.createBuffer(1, Math.round(long * rate), rate), made: 0 }, all = song.buffer.length;
    if (song.made < all) { const to = Math.min(all, song.made + MUSIC.piece); play(song.buffer.getChannelData(0), rate, song.made, to); song.made = to; }
    if (song.made < all || !at || at.d > far) { this.hush(box); return; }
    const due = ((beat * 60) / bpm) % long, off = box.playing ? ((this.now - box.playing.from - due + long * 1.5) % long + long) % long - long / 2 : 1;
    // They dance on the beat: when the picture has stood still, the music takes up again where they are.
    if (Math.abs(off) > 0.06) {
      this.hush(box);
      const src = ctx.createBufferSource(), fade = ctx.createGain(), thin = ctx.createBiquadFilter(), air = ctx.createBiquadFilter(), loud = ctx.createGain(), pan = ctx.createStereoPanner(), back = ctx.createGain();
      src.buffer = song.buffer; src.loop = true; thin.type = 'highpass'; thin.frequency.value = low; air.type = 'lowpass'; air.frequency.value = at.top; loud.gain.value = 0; pan.pan.value = at.pan; back.gain.value = 0.16;
      fade.gain.setValueAtTime(0, this.now); fade.gain.linearRampToValueAtTime(1, this.now + 0.8);
      src.connect(fade).connect(thin).connect(air).connect(loud).connect(pan).connect(this.out); pan.connect(back).connect(this.wood);
      src.start(this.now, due); src.onended = () => { pan.disconnect(); back.disconnect(); };
      box.playing = { src, from: this.now - due, fade, air, loud, pan };
    }
    const p = box.playing!;
    // The last metres before it is out of earshot fade away.
    this.to(p.loud.gain, gain * at.gain * Math.min(1, (far - at.d) / 60)); this.to(p.air.frequency, at.top); this.to(p.pan.pan, at.pan, 0.04);
  }
  /** What the two have to say (tools/shouts.py), fetched a while before anybody can hear it. */
  private voices(ear: Ear, men: NonNullable<Scene['party']>['men']) {
    const { ctx } = this;
    if (this.shouts === undefined) {
      this.shouts = null;
      fetch('/assets/sound/shouts.m4a').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((q) => ctx.decodeAudioData(q)).then((q) => { this.shouts = q; }).catch(() => { /* then they only wave their arms */ });
    }
    men.forEach((m, k) => {
      const again = this.shouted[k] !== undefined && m.said > this.shouted[k]!, at = heard(ear, m.x, m.z, 9), buffer = this.shouts;
      this.shouted[k] = m.said;
      if (!again || !buffer || at.d > 120) return;
      const src = ctx.createBufferSource(), air = ctx.createBiquadFilter(), loud = ctx.createGain(), pan = ctx.createStereoPanner(), back = ctx.createGain(), wall = ctx.createDelay(0.3), dull = ctx.createBiquadFilter(), far = ctx.createGain();
      src.buffer = buffer; src.playbackRate.value = VOICE[k as 0 | 1]; air.type = 'lowpass'; air.frequency.value = at.top; loud.gain.value = MUSIC.voice * at.gain; pan.pan.value = at.pan; back.gain.value = 0.22;
      // The flats give it back.
      wall.delayTime.value = 0.09; dull.type = 'lowpass'; dull.frequency.value = 1700; far.gain.value = 0.16;
      src.connect(air).connect(loud).connect(pan).connect(this.out); pan.connect(back).connect(this.wood); loud.connect(wall).connect(dull).connect(far).connect(this.out);
      // A little before and after it, or a browser that counts the start of the file otherwise would cut a sound off.
      const [from, long] = LINES[m.word].at[k as 0 | 1]; src.start(this.now + 0.01, from - 0.04, long + 0.1); src.onended = () => { pan.disconnect(); back.disconnect(); if ('close' in ctx) setTimeout(() => far.disconnect(), 400); };
    });
  }
  private hush(box: Box) {
    if (!box.playing) return;
    const { src, fade } = box.playing;
    fade.gain.cancelScheduledValues(this.now); fade.gain.setTargetAtTime(0, this.now, 0.03); src.stop(this.now + 0.2);
    box.playing = null;
  }

  // ---- the electric scooter
  private scooter(dt: number, { ear, scooter }: Scene) {
    const box = this.boxes.scooter;
    if (!scooter) { this.hush(box); this.motor?.whine.stop(); this.motor?.road.stop(); this.motor = null; return; }
    const at = heard(ear, scooter.x, scooter.z, LOUD.scooter.near);
    this.plays(box, LOUD.scooter, at, scooter.beat);
    const own = this.motor ??= { whine: this.hum(), road: this.stream('pink', 'bandpass', 500, 0.6), d: at.d }, shift = doppler(own.d, at.d, dt), now = whine(scooter.v), near = heard(ear, scooter.x, scooter.z, 4);
    own.d = at.d;
    own.whine.set({ gain: now.motor.gain * near.gain, hz: now.motor.hz * shift, pan: near.pan, top: near.top });
    own.road.set({ gain: now.road.gain * near.gain, hz: now.road.hz * shift, pan: near.pan, top: near.top });
  }
  /** A motor in the hub of a wheel: a thin singing tone, its octave, and the high whistle of what drives it. */
  private hum(): Voice {
    const { ctx } = this, air = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(), waves: { o: OscillatorNode; of: number }[] = [];
    air.type = 'lowpass'; air.frequency.value = 6000; g.gain.value = 0;
    for (const [type, of, loud] of [['triangle', 1, 1], ['triangle', 2.003, 0.5], ['sawtooth', 0.5, 0.16], ['sine', 6, 0.16]] as const) { const o = ctx.createOscillator(), q = ctx.createGain(); o.type = type; o.frequency.value = 200 * of; q.gain.value = loud; o.connect(q).connect(air); o.start(); waves.push({ o, of }); }
    air.connect(g).connect(pan).connect(this.out);
    return {
      set: (o) => { if (o.gain !== undefined) this.to(g.gain, o.gain); if (o.hz !== undefined) for (const w of waves) this.to(w.o.frequency, o.hz * w.of, 0.06); if (o.top !== undefined) this.to(air.frequency, o.top); if (o.pan !== undefined) this.to(pan.pan, o.pan, 0.04); },
      stop: () => { this.to(g.gain, 0, 0.1); for (const w of waves) w.o.stop(this.now + 0.6); waves[0]!.o.onended = () => pan.disconnect(); },
    };
  }

  // ---- birds
  private sing({ ear, woods }: Scene) {
    const { ctx, now, random } = this;
    for (let i = this.birds.length; i--;) {
      const b = this.birds[i]!, at = heard(ear, b.x, b.z, 12);
      // Whoever has sung enough or was left behind falls silent.
      if (b.left <= 0 && now > b.next || at.d > 130) { this.to(b.gain.gain, 0, 0.3); const { pan } = b; if ('close' in ctx) setTimeout(() => pan.disconnect(), 2500); this.birds.splice(i, 1); continue; }
      this.to(b.gain.gain, at.gain * 0.055 * Math.min(1, woods * 2), 0.15); this.to(b.pan.pan, at.pan, 0.15); this.to(b.air.frequency, at.top, 0.2);
      if (now < b.next) continue;
      const notes = song(b.bird, random), last = notes.at(-1)!;
      for (const n of notes) this.note(n, now + 0.05, b.air);
      b.left--;
      b.next = now + last.t + last.dur + (b.bird === 'cuckoo' ? 9 : 3.5) + random() * 7;
    }
    if (woods > 0.2 && this.birds.length < Math.round(1 + 2 * woods)) {
      const bird = whichBird(random);
      if (this.birds.some((b) => b.bird === bird)) return;
      // Beside the road rather than on it, and rather ahead than behind.
      const side = random() < 0.5 ? -1 : 1, out = HABITS[bird].near * (1 + random() * 1.1), on = (random() * 1.6 - 0.35) * out;
      const gain = ctx.createGain(), pan = ctx.createStereoPanner(), air = ctx.createBiquadFilter(), wet = ctx.createGain();
      gain.gain.value = 0; air.type = 'lowpass'; air.frequency.value = 6000; wet.gain.value = 0.55;
      air.connect(gain).connect(pan).connect(this.out); pan.connect(wet).connect(this.wood);
      this.birds.push({ bird, x: ear.x + ear.fx * on - ear.fz * out * side, z: ear.z + ear.fz * on + ear.fx * out * side, next: now + 0.5 + random() * 5, left: 2 + Math.floor(random() * 4), gain, pan, air });
    }
  }
  private note(n: { t: number; dur: number; hz: [number, number, number]; gain: number; shake?: [number, number]; knock?: boolean }, start: number, to: AudioNode) {
    const { ctx } = this, t = start + n.t, o = ctx.createOscillator(), g = ctx.createGain(), [a, b, c] = n.hz, rise = n.knock ? 0.001 : Math.min(0.018, n.dur * 0.25);
    o.type = n.knock ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(a, t); o.frequency.linearRampToValueAtTime(b, t + n.dur / 2); o.frequency.linearRampToValueAtTime(c, t + n.dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(n.gain, t + rise);
    if (n.knock) g.gain.exponentialRampToValueAtTime(0.001, t + n.dur); else { g.gain.setValueAtTime(n.gain, t + n.dur * 0.6); g.gain.linearRampToValueAtTime(0, t + n.dur); }
    if (n.shake) { const q = ctx.createOscillator(), k = ctx.createGain(); q.frequency.value = n.shake[0]; k.gain.value = n.shake[1]; q.connect(k).connect(o.frequency); q.start(t); q.stop(t + n.dur); }
    o.connect(g).connect(to); o.start(t); o.stop(t + n.dur + 0.01); o.onended = () => g.disconnect();
  }
}
