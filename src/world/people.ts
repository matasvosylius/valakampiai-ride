/**
 * The riders you can choose. The author and three friends wear their own clothes and ride their own bikes.
 * The woman in teal is fictional. Everybody else is in cyclists.ts.
 */
import * as THREE from 'three';
import type { Who } from '../ride/road-users';
import type { Bike } from './bike';
import { SKIN, type Lid } from './body';
import { worn, type Kit, type Outfit } from './kits';
import { BEARDED, LONG, MAN, ME, WOMAN, type Build } from './skeleton';
import { OWN, PAINT_LIST, PAINTS, SAME_AS, type Paint } from './solid';

export const BUILDS = { man: MAN, masters: { ...MAN, grey: true, beard: 2, waist: 1.06 }, woman: WOMAN, me: ME, bearded: BEARDED, long: LONG } satisfies Record<string, Build>;

export interface Person {
  build: keyof typeof BUILDS;
  /** Road bikes unless it says otherwise, and which helmet. */
  bike?: Bike;
  lid?: Lid;
  /** Height against the author's own. */
  size: number;
  /** Metres of padding round the middle. */
  girth: number;
  skin: [number, number, number];
  /** Bottles on the bike, if not two. */
  bottles?: number;
  /** A team's or a friend's, or an invented one. */
  kit: Outfit | Kit;
  /** Which rider below, if any. */
  who?: Who;
  /** Paint that shines differently from everybody else's. */
  finish?: typeof OWN;
  /** Colours of the bike and of what they wear on head, hands and feet. */
  paint: Partial<Record<Paint, string>>;
  /** The rear light: flashing or steady. */
  flash: boolean;
}

/** The body, the bike and the helmet. */
export const lookOf = ({ build, bike = 'road', lid = 'vents', bottles }: Person) => ({ build: BUILDS[build], bike, lid, bottles });

export const FAIR: Person['skin'] = [0.47, 0.262, 0.182], TANNED: Person['skin'] = [0.36, 0.182, 0.108], BROWN: Person['skin'] = [0.15, 0.071, 0.04];
export const WHITE = '#ecebe7', BLACK = '#19191b', /** No gloves. */ BARE = 'bare', carbon = { tan: '#161616', rim: '#17181a', mast: '#17181a' };

export const FRIENDS: Record<Who, Person> = {
  // The author: a white frame with everything else on it black, and a jersey from deep blue to green.
  own: { who: 'own', flash: false, build: 'me', bike: 'own', lid: 'open', size: 1, girth: 0, skin: SKIN, kit: 'own', finish: OWN,
    paint: Object.fromEntries(Object.entries(OWN).map(([k, [ink]]) => [k, `#${ink.toString(16).padStart(6, '0')}`])) },
  // A satin black aero bike with bronze stretches on deep rims.
  vest: { who: 'vest', flash: false, build: 'bearded', bike: 'aero', lid: 'smooth', bottles: 0, size: 1.02, girth: 0.004, skin: FAIR, kit: 'vest', finish: { frame: [0, 0.46, 0.15, 0.22, 0], rim: [0, 0.4, 0.1, 0.4, 0] },
    paint: { ...carbon, frame: '#151619', rim2: '#39311b', helmet: '#e3e6e0', lens: '#1f63b8', watch: '#1b1c1f', hair: '#3a2a1c', shoe: WHITE } },
  // A light bike, red in front and black behind, with a white bolt on the head tube.
  white: { who: 'white', flash: false, build: 'long', bike: 'light', bottles: 1, size: 0.99, girth: 0, skin: FAIR, kit: 'white', finish: { rim: [0, 0.42, 0, 0.35, 0], helmet: [0, 0.3, 0, 0.8, 0] },
    paint: { ...carbon, frame: '#131315', frame2: '#a50b09', flash: '#e6e6e4', fork: '#131315', helmet: '#17171a', helmet2: '#850a10', lens: '#f0561a', glasses: '#ecebe8', bottle: '#17181a', bottleTop: '#a50b09', shoe: WHITE } },
  // The same frame in midnight violet, and the jersey of the author.
  violet: { who: 'violet', flash: false, build: 'bearded', bike: 'light', lid: 'open', size: 1.0, girth: 0.004, skin: FAIR, kit: 'own', finish: { rim: [0, 0.5, 0, 0.25, 0] },
    paint: { ...carbon, frame: '#0f0c1c', frame2: '#1b1340', fork: '#181138', helmet: '#e9e9e7', lens: '#1fa59a', watch: '#1b1c1f', hair: '#3a2a1c', bottle: '#1b1c1e', bottleTop: '#26272a', shoe: '#3a3c40', strap: '#d5d4d0' } },
  teal: { who: 'teal', flash: false, build: 'woman', size: 0.96, girth: 0, skin: TANNED,
    kit: { design: 'slash', main: '#00998e', second: '#a0f4e3', trim: '#173743', sleeve: '#00998e', cuff: '#a0f4e3', shorts: '#12232e', gripper: '#173743', sock: WHITE },
    paint: { ...carbon, frame: '#029d96', fork: '#173743', helmet: WHITE, lens: '#af4321', hair: '#462c1a', glove: BLACK, shoe: WHITE, bottle: WHITE, bottleTop: '#173743' } },
};

/** One pixel per paint; alpha marks the rear light. */
export function palette({ paint, skin, who }: Person): THREE.DataTexture {
  const d = new Uint8Array(PAINT_LIST.length * 4);
  PAINT_LIST.forEach((name, i) => {
    let from = name;
    while (!paint[from] && SAME_AS[from]) from = SAME_AS[from]!;
    const own = paint[from], c = (own === BARE ? new THREE.Color(...skin) : own ? worn(own, who ? 1 : 0.75) : new THREE.Color(PAINTS[from][0])).convertLinearToSRGB();
    d.set([c.r * 255, c.g * 255, c.b * 255, name === 'light' ? 255 : 0].map(Math.round), i * 4);
  });
  const t = new THREE.DataTexture(d, PAINT_LIST.length, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
