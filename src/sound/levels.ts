/** How loud, how high and from which side things are heard. Numbers only; soundscape.ts turns them into sound. */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Where the ears are and which way they face: the camera. World x is east, z is south. */
export interface Ear { x: number; z: number; fx: number; fz: number }

/** Something at a place: -1 left to 1 right, its loudness against a metre or two away, and up to which pitch the air lets it through. `near` is the distance where it has lost half. */
export function heard(ear: Ear, x: number, z: number, near: number) {
  const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz), right = dz * ear.fx - dx * ear.fz, ahead = dx * ear.fx + dz * ear.fz;
  const back = clamp(-ahead / Math.max(d, 1), 0, 1);
  return { d, pan: 0.85 * (right / Math.max(d, 2.5)), gain: near / (near + d), top: (900 + 15000 * Math.exp(-d / 75)) * (1 - 0.35 * back) };
}

/**
 * Where birds and leaves can be heard, metres along the loop: three stretches of deep wood with no house within ninety metres.
 * On Svajonių g., on Vaidilutės g., and before the second beach. Everywhere else there is only the ride and the road.
 */
export const WILD: readonly (readonly [number, number])[] = [[680, 1060], [3190, 3760], [4660, 4930]];
/** 0 outside of them, 1 inside, with an edge of 60 metres to ride into. */
export function wild(s: number, stretches = WILD): number {
  return Math.max(0, ...stretches.map(([from, to]) => clamp(Math.min(s - from, to - s) / 60 + 0.5, 0, 1)));
}

/** The change of pitch when something comes closer (above 1) or goes away, from its distance before and now. */
export function doppler(before: number, now: number, dt: number) {
  const v = dt > 0 ? (now - before) / dt : 0;
  // Faster than anybody drives here: the view has jumped, not the car.
  return Math.abs(v) > 60 ? 1 : 343 / (343 + v);
}

/** Road, wind, chain and freewheel of a bike at `v` m/s. `draft` is the share of the wind that others take. */
export function bicycle(v: number, cadence: number, power: number, draft = 0) {
  const k = Math.max(0, v), turning = cadence > 5;
  return {
    road: { gain: 0.05 * Math.min(1.7, Math.pow(k / 10, 1.4)), hz: 240 + 26 * k },
    wind: { gain: 0.085 * Math.min(2.4, Math.pow(k / 11, 2.2)) * (1 - 0.55 * draft), hz: 230 + 38 * k },
    // The links run over the teeth of a 50-tooth chainring.
    chain: { gain: turning ? 0.03 + 0.04 * clamp(power / 300, 0, 1.2) : 0, hz: Math.max(8, (cadence / 60) * 50) },
    // 36 clicks for each turn of the wheel.
    ratchet: { gain: !turning && k > 0.4 ? 0.13 * clamp(k / 4, 0.4, 1) : 0, hz: Math.max(2, (k / 2.1) * 36) },
  };
}

/** Engine and tyres of a car, a bus or a truck with logs. */
export function motor(kind: 'car' | 'bus' | 'truck', v: number, pulls: number) {
  const steps = kind === 'car' ? [0, 4.5, 8.5, 13, 30] : kind === 'bus' ? [0, 4, 7.5, 12, 30] : [0, 3, 6, 9.5, 14, 19, 30], i = Math.max(0, steps.findIndex((s) => s > v) - 1), share = clamp((v - steps[i]!) / (steps[i + 1]! - steps[i]!), 0, 1);
  const turns = kind === 'car' ? (v < 0.5 ? 820 : 1250 + 1000 * share) : v < 0.5 ? 620 : 850 + 800 * share, load = clamp(0.45 + pulls * 0.5, 0.35, 1);
  return {
    // Two beats a turn from four cylinders, three from six.
    engine: { hz: (turns / 60) * (kind === 'car' ? 2 : 3), gain: { car: 0.03, bus: 0.055, truck: 0.1 }[kind] * load },
    road: { hz: kind === 'car' ? 480 + 22 * v : 330 + (kind === 'bus' ? 16 : 11) * v, gain: { car: 0.32, bus: 0.3, truck: 0.4 }[kind] * Math.min(1.6, Math.pow(v / 13, 1.3)) },
  };
}

/** An electric scooter: the song of the magnets that pass by in its hub, fifteen pairs of them in a wheel of 127 mm, and its small hard tyres. */
export function whine(v: number) {
  const k = Math.max(0, v);
  return { motor: { hz: Math.max(30, (k / (2 * Math.PI * 0.127)) * 15), gain: 0.05 * Math.min(1.2, k / 13) }, road: { hz: 620 + 30 * k, gain: 0.16 * Math.min(1.5, Math.pow(k / 13, 1.3)) } };
}

/** The notes of a truck's air horn, which rub against each other, and what its driver plays on it, [start, length] in seconds: a few angry jabs, then leaning on it. */
export const HORN = { hz: [233, 277, 330], calls: [[[0, 0.13], [0.23, 0.13], [0.46, 0.13], [0.69, 1.9]], [[0, 2.6]], [[0, 0.85], [0.97, 1.75]], [[0, 0.16], [0.27, 0.16], [0.54, 2.1]]] } as const;
/** The old diesel in the black BMW: a deep growl, the knocking of its six cylinders, and a turbo that whistles when the driver floors it. `pulls`: how it picks up speed, m/s². */
export function diesel(v: number, pulls: number) {
  const steps = [0, 5.5, 10.5, 16, 34], i = Math.max(0, steps.findIndex((s) => s > v) - 1), share = clamp((v - steps[i]!) / (steps[i + 1]! - steps[i]!), 0, 1);
  const push = clamp(pulls / 3, 0, 1), turns = v < 0.5 ? 720 : 1300 + 900 * share + 900 * push, hz = (turns / 60) * 3;
  // Under load it opens up: louder, and with all its harsh overtones.
  return { engine: { hz, gain: 0.05 + 0.2 * push, top: 420 + 1900 * push }, knock: { hz, gain: 0.05 + 0.2 * push }, turbo: { hz: 3400 + 2600 * push + 400 * share, gain: 0.16 * push * push } };
}

/** What the slider says, as loudness: half way sounds like half. */
export const loudness = (slider: number) => Math.pow(clamp(slider, 0, 1), 2);
