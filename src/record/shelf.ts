/** Where a ride is written down in the rider's own browser: IndexedDB, which takes small pieces one by one and doesn't hold up the game meanwhile. */
import type { Head, Piece, Shelf } from './keeper';

const NAME = 'valakampiai-rides', RIDES = 'rides', PIECES = 'pieces';
/** All pieces of one ride. */
const of = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

export class BrowserShelf implements Shelf {
  private db: IDBDatabase | null = null;

  private open(): Promise<IDBDatabase> {
    return new Promise((done, failed) => {
      const ask = indexedDB.open(NAME, 1);
      ask.onupgradeneeded = () => { ask.result.createObjectStore(RIDES, { keyPath: 'id' }); ask.result.createObjectStore(PIECES, { keyPath: ['id', 'from'] }); };
      ask.onerror = () => failed(ask.error);
      ask.onsuccess = () => {
        const db = ask.result, gone = () => { if (this.db === db) this.db = null; };
        db.onclose = gone;
        // A newer version of the game in another tab wants to change the shelf, and has to wait until everybody has let go of it.
        db.onversionchange = () => { gone(); db.close(); };
        done(db);
      };
    });
  }

  /** All of `work` or nothing of it. Once the shelf is open this begins at once, so that it is under way before a page closes. */
  private async run<T>(mode: IDBTransactionMode, work: (rides: IDBObjectStore, pieces: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    const db = this.db ??= await this.open();
    try {
      return await new Promise((done, failed) => {
        const t = db.transaction([RIDES, PIECES], mode), asked = work(t.objectStore(RIDES), t.objectStore(PIECES));
        t.oncomplete = () => { try { done(asked?.result); } catch (e) { failed(e); } };
        t.onabort = () => failed(t.error);
        // Not while reading: Chrome then says it is done before a long ride has arrived.
        if (mode === 'readwrite') t.commit?.();
      });
    } catch (e) {
      // An iPhone sometimes loses the connection while the page is in the background. The next time opens it anew.
      if (this.db === db) this.db = null;
      db.close();
      throw e;
    }
  }

  async write(head: Head, piece: Piece) { await this.run('readwrite', (rides, pieces) => { rides.put(head); pieces.put(piece); }); }
  async heads() { return await this.run<unknown[]>('readonly', (rides) => rides.getAll()) ?? []; }
  async pieces(id: string) { return await this.run<unknown[]>('readonly', (_, pieces) => pieces.getAll(of(id))) ?? []; }
  async remove(id: string) { await this.run('readwrite', (rides, pieces) => { rides.delete(id); pieces.delete(of(id)); }); }
}
