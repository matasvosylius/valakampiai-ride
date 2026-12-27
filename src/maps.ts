/**
 * The roads one can ride. Each has its own folder of baked files and its own few facts that no map file knows.
 * A page shows one of them; choosing another one loads the page anew, so that a phone never holds two worlds at once.
 */
export type MapId = 'valakampiai' | 'ruda';

export interface RideMap {
  id: MapId;
  /** What the loop is called, and where it is. */
  name: string;
  place: string;
  /** How long one lap is, as people say it. */
  km: string;
  /** Where its files are: public/data for the first one, tools/ruda/… for the second. */
  folder: string;
  /** Metres along the lap: where a ride starts, and where the view drifts along behind the start page. */
  home: number;
  glide: number;
  /** The view from above exists as pictures made for one loop only. */
  overview: boolean;
  /** Teams, their stop, the bus timetable and the shared list of laps belong to Valakampiai. */
  club: boolean;
}

export const MAPS: Record<MapId, RideMap> = {
  valakampiai: { id: 'valakampiai', name: 'Valakampių žiedas', place: 'Vilnius', km: '5.27', folder: '/data/', home: 2680, glide: 420, overview: true, club: true },
  ruda: { id: 'ruda', name: 'Kazlų Rūdos žiedas', place: 'Kazlų Rūda', km: '31.8', folder: '/data/ruda/', home: 40, glide: 3300, overview: false, club: false },
};

const STORE = 'valakampiai-map';
export const isMap = (id: unknown): id is MapId => typeof id === 'string' && Object.hasOwn(MAPS, id);

/** The map in the address counts first, as an invitation carries it, then the one chosen last time. */
export function chosen(search: string, kept: string | null): MapId {
  const asked = new URLSearchParams(search).get('map');
  return isMap(asked) ? asked : isMap(kept) ? kept : 'valakampiai';
}

const stored = () => { try { return localStorage.getItem(STORE); } catch { return null; } };
export const MAP: RideMap = MAPS[typeof location === 'undefined' ? 'valakampiai' : chosen(location.search, stored())];

/** Go to another map. The address says it too, so that the page can be kept or passed on. */
export function changeMap(id: MapId) {
  try { localStorage.setItem(STORE, id); } catch { /* the address is enough */ }
  const url = new URL(location.href);
  if (id === 'valakampiai') url.searchParams.delete('map'); else url.searchParams.set('map', id);
  if (url.href === location.href) location.reload(); else location.assign(url);
}

/** Notes taken along the loop in Valakampiai mean nothing on another one. */
export const inValakampiai = <T>(notes: T, otherwise: T): T => (MAP.id === 'valakampiai' ? notes : otherwise);

/** The address of one of this map's files. */
export const mapFile = (name: string) => MAP.folder + name;
