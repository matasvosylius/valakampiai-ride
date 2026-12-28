/**
 * A phone closes a page that takes too much memory, without a word, and starts it once more. The page can only tell afterwards: it leaves a note
 * for as long as it is open and in front. A note from before that is still there means that it was closed from outside. Then the game asks before
 * it loads again, or the two would go on like that for ever.
 */
const OPEN = 'valakampiai-running', CLOSED = 'valakampiai-closed', WEEK = 7 * 86_400_000;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Whether the page was closed from outside just now. Takes the note away, and remembers the day. */
export function closedNow(store: Store, now: number): boolean {
  try {
    if (!store.getItem(OPEN)) return false;
    store.setItem(CLOSED, String(now)); store.removeItem(OPEN);
    return true;
  } catch { return false; } // private windows may keep nothing
}

/** Whether that has happened within the last week. */
export function closedBefore(store: Store, now: number): boolean {
  try { return closedNow(store, now) || now - Number(store.getItem(CLOSED) ?? -Infinity) < WEEK; } catch { return false; } // as above
}

/** Leaves the note, and takes it away whenever the page leaves the screen: what happens then says nothing about memory. */
export function keepNote(store: Store) {
  const note = (open: boolean) => { try { if (open) store.setItem(OPEN, '1'); else store.removeItem(OPEN); } catch { /* as above */ } };
  note(!document.hidden);
  addEventListener('pagehide', () => note(false));
  addEventListener('pageshow', () => note(true));
  document.addEventListener('visibilitychange', () => note(!document.hidden));
}
