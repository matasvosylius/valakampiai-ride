/**
 * A phone closes a page that takes too much memory, without a word, and starts it once more. The page can only tell afterwards: it leaves a note
 * for as long as it is open and in front. A note from before that is still there means that it was closed from outside, and then the next
 * tries are lighter ones, for a week.
 */
const OPEN = 'valakampiai-open', SPARE = 'valakampiai-spare', WEEK = 7 * 86_400_000;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Whether the page was closed from outside within the last week. */
export function closedBefore(store: Store, now: number): boolean {
  try {
    if (store.getItem(OPEN)) { store.setItem(SPARE, String(now)); store.removeItem(OPEN); }
    return now - Number(store.getItem(SPARE) ?? -Infinity) < WEEK;
  } catch { return false; } // private windows may keep nothing
}

/** Whether this start should be a light one. Leaves the note. */
export function startLight(store: Store, now: number): boolean {
  const light = closedBefore(store, now);
  try { store.setItem(OPEN, '1'); } catch { /* as above */ }
  return light;
}

/** Takes the note away whenever the page leaves the screen: what happens then says nothing about memory. */
export function keepNote(store: Store) {
  const note = (open: boolean) => { try { if (open) store.setItem(OPEN, '1'); else store.removeItem(OPEN); } catch { /* as above */ } };
  addEventListener('pagehide', () => note(false));
  addEventListener('pageshow', () => note(true));
  document.addEventListener('visibilitychange', () => note(!document.hidden));
}
