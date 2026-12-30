/**
 * Friends who ride together see the same cars and the same cyclists. For that each of them belongs to one of the computers: that one drives it by the
 * rules in traffic.ts, bunch.ts and packs.ts, and tells the others where it is. There it is a guest: everybody minds it like the others on the road,
 * but nobody here moves it. How they travel from one computer to the other is in src/friends/shared.ts.
 */
export interface Owned {
  /** The same on every computer. */
  id: string;
  /** Those who change hands together: a group of cyclists has one of them, everybody else is alone in theirs. */
  party: string;
  /** The friend whose computer drives it, or null if this one does. */
  from: string | null;
  /** How often it has changed hands. Of two who both think that it is theirs, the later one is right. */
  hand: number;
  /** For guests: where they belong by now, along the road and across it, how fast that goes sideways, and seconds since nobody drives them any more. */
  goal: number;
  across: number;
  slide: number;
  lost: number;
}

let count = 0;
const page = Math.random().toString(36).slice(2, 7).padEnd(5, '0');
/** A name that no other computer gives to anything. */
export const named = () => page + (count++).toString(36);
export const owned = (id = named()): Owned => ({ id, party: id, from: null, hand: 0, goal: 0, across: 0, slide: 0, lost: 0 });

/** Whoever looks after the guests. */
export interface Guests {
  /** They move on, by the same small steps as everybody else. */
  roll(dt: number): void;
  /** The road has been cleared, or is seen from the other way round now: puts everybody back who is known. */
  again(): void;
}
