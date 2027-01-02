/**
 * The roads one can ride. Each has its own folder of baked files and its own few facts that no map file knows.
 * A page shows one of them; choosing another one loads the page anew, so that a phone never holds two worlds at once.
 */
import { onPhone } from './world/device';

export type MapId = 'valakampiai' | 'ruda' | 'bezdonys' | 'ruda-plus' | 'treniruociu';

export interface RideMap {
  id: MapId;
  /** What the loop is called, and where it is. */
  name: string;
  place: string;
  /** The same as the line under its name. */
  where: string;
  /** The same in the middle of a sentence, and at the front of the names of saved files. */
  short: string;
  file: string;
  /** How long one lap is, as people say it. */
  km: string;
  /** Where its files are: public/data for the first one, a folder of its own for each of the others (tools/loop). */
  folder: string;
  /** Metres along the lap: where a ride starts, where every lap begins and ends, some 100 m on and the same for everybody, and where the view drifts along behind the start page. */
  home: number;
  line: number;
  glide: number;
  /** Only where the road is no loop but leads from one place to another: its finish line, metres along it like `line`, which is the start line then. route.json has the same two (`open`). */
  finish?: number;
  /** Where the pictures of the view from above are. */
  overview: string;
  /** The bus stop where the teams wait, as the game speaks of it. */
  stop: string;
  /** The one for those who ride the other way round, if it is not just across the road. */
  stopBack?: string;
  /** Bus 15 is a line in Vilnius. */
  bus: boolean;
  /** Where a dog comes running out of a farm, metres along the lap, if one does (ride/dog.ts). */
  dog?: number;
  /** Where the flats are out of which two lads with a loudspeaker come to whoever stops there, metres along the lap, if there are any (ride/lads.ts, world/party.ts). */
  party?: number;
  /** From where to where trucks with logs overtake, metres along the lap. */
  trucks?: readonly [number, number];
  /** Whether old fields run wild along it: young pines grow there, broad and light with boughs down to the grass, and the grass stands high until close to the houses. */
  wild?: boolean;
  /** Whether every tree that was seen and noted stands, however close to a kerb, a wall or a garden. Elsewhere one that is short of room is left out. */
  keeps?: boolean;
  /** From where to where cars drive the usual way round only, metres along the lap; the stretch may lead across its start. */
  oneWay?: readonly [number, number];
  /** The roundabouts it leads round, from where to where: only one half of each belongs to the way, and nobody comes towards the rider on it. */
  roundabouts?: readonly (readonly [number, number])[];
  /** Its shape for the loading screen and the badge, in the frame of the drawing in index.html, which is the one of Valakampiai. */
  outline: string | null;
  /** Where the loading screen counts the kilometres, the middle of the number's foot in the same frame, when there is no room for it inside the loop. */
  count?: readonly [number, number];
}

const RUDA = 'M367.0 252.7C365.6 242.7 364.3 232.8 362.9 222.8C358.8 217.3 354.8 211.7 350.7 206.1C349.9 203.9 349.1 201.6 348.3 199.4C346.7 197.2 345.1 194.9 343.4 192.7C342.7 190.2 342.0 187.7 341.2 185.2C341.8 182.8 342.4 180.3 343.0 177.9C344.9 175.6 346.8 173.3 348.7 171.0C349.0 168.2 349.3 165.5 349.6 162.7C351.2 160.2 352.7 157.7 354.3 155.2C356.8 148.9 359.4 142.6 361.9 136.2C362.3 131.4 362.7 126.5 363.0 121.6C362.3 117.2 361.5 112.7 360.8 108.3C359.3 105.7 357.8 103.2 356.3 100.6C352.8 97.2 349.4 93.8 346.0 90.3C341.4 83.2 336.8 76.2 332.2 69.1C329.2 66.5 326.2 63.8 323.3 61.2C319.1 59.7 314.9 58.2 310.6 56.7C307.8 57.1 304.9 57.5 302.1 57.9C300.6 57.5 299.2 57.1 297.7 56.8C287.0 51.7 276.3 46.7 265.5 41.6C260.7 41.0 255.8 40.4 251.0 39.8C245.1 38.3 239.3 36.7 233.5 35.1C232.8 37.0 232.2 38.9 231.5 40.8C226.7 47.9 221.8 55.0 217.0 62.1C197.8 78.2 178.6 94.2 159.4 110.3C147.7 116.1 135.9 122.0 124.2 127.9C118.5 133.3 112.9 138.7 107.2 144.1C93.8 152.0 80.4 159.9 67.0 167.7C64.9 169.3 62.8 170.9 60.7 172.5C61.7 192.7 62.7 213.0 63.7 233.2C58.2 240.5 52.8 247.9 47.4 255.3C47.1 262.7 46.9 270.1 46.6 277.5C44.2 283.0 41.7 288.6 39.3 294.1C40.0 301.2 40.7 308.3 41.4 315.3C38.7 320.5 36.0 325.7 33.3 330.9C37.7 330.5 42.1 330.1 46.5 329.7C50.4 330.0 54.3 330.2 58.1 330.5C61.5 329.9 64.9 329.4 68.2 328.8C80.2 324.0 92.1 319.1 104.0 314.2C117.8 310.7 131.6 307.1 145.5 303.6C150.4 301.4 155.4 299.2 160.4 297.0C167.9 297.3 175.5 297.6 183.1 297.9C206.2 291.1 229.4 284.4 252.5 277.6C261.0 274.3 269.4 270.9 277.9 267.6C282.0 268.3 286.1 269.0 290.2 269.8C305.6 269.2 320.9 268.5 336.3 267.9C345.3 264.7 354.3 261.6 363.4 258.4C363.5 256.4 363.6 254.3 363.6 252.3C364.8 252.4 365.9 252.6 367.0 252.7Z';

const BEZDONYS = 'M37.0 223.0C43.9 217.4 50.8 211.8 57.7 206.2C88.6 185.7 119.5 165.1 150.3 144.6C152.0 144.6 153.6 144.7 155.3 144.7C160.9 142.5 166.5 140.3 172.2 138.1C183.9 136.8 195.7 135.4 207.5 134.1C209.9 131.7 212.3 129.4 214.6 127.1C216.7 125.9 218.7 124.8 220.8 123.7C222.5 124.0 224.2 124.3 225.9 124.6C227.8 126.3 229.7 127.9 231.6 129.5C234.0 129.5 236.3 129.5 238.7 129.5C242.2 131.8 245.7 134.1 249.2 136.3C252.3 135.4 255.4 134.4 258.5 133.5C261.4 133.6 264.4 133.7 267.3 133.8C268.4 132.7 269.4 131.5 270.5 130.4C274.2 129.8 277.8 129.3 281.5 128.8C283.9 127.4 286.2 126.0 288.6 124.6C296.3 124.5 304.0 124.3 311.7 124.1C316.1 122.2 320.5 120.2 324.9 118.3C327.0 118.8 329.2 119.3 331.3 119.9C338.4 119.6 345.4 119.3 352.5 119.1C354.9 117.3 357.3 115.5 359.7 113.7C361.9 117.2 364.1 120.7 366.2 124.2C366.4 125.7 366.5 127.3 366.7 128.9C363.9 132.2 361.0 135.5 358.1 138.9C356.8 145.5 355.4 152.1 354.0 158.8C351.8 163.8 349.6 168.8 347.3 173.9C342.3 181.5 337.2 189.2 332.1 196.9C321.8 199.6 311.5 202.3 301.2 205.0C281.0 213.4 260.9 221.7 240.7 230.1C233.8 229.9 226.9 229.7 220.1 229.6C215.8 233.9 211.5 238.3 207.3 242.6C203.9 241.8 200.6 241.0 197.2 240.2C190.7 239.9 184.2 239.5 177.7 239.2C176.5 239.5 175.3 239.8 174.0 240.2C170.5 242.8 167.0 245.5 163.5 248.2C160.2 249.2 156.9 250.3 153.6 251.3C150.3 251.6 147.1 251.9 143.8 252.2C141.0 251.5 138.1 250.7 135.3 249.9C132.3 250.0 129.3 250.2 126.4 250.3C122.5 248.4 118.7 246.6 114.9 244.8C108.7 239.6 102.5 234.4 96.3 229.2C91.3 230.2 86.2 231.2 81.2 232.3C77.3 231.8 73.5 231.4 69.6 230.9C67.3 232.1 64.9 233.3 62.5 234.5C55.5 234.6 48.5 234.8 41.4 234.9C38.7 234.1 36.0 233.4 33.4 232.6C34.6 229.4 35.8 226.2 37.0 223.0Z';

const RUDA_PLUS = 'M307.0 152.4C306.9 147.7 306.0 138.2 304.4 133.7C303.4 130.7 298.5 126.1 296.9 123.4C295.1 120.3 290.3 113.9 290.9 110.4C292.2 102.1 301.4 87.3 303.9 79.2C304.8 76.6 304.7 70.8 304.3 68.0C303.9 65.4 302.1 60.2 300.7 57.9C299.5 55.8 295.4 52.9 293.9 51.0C291.5 47.8 287.7 40.6 285.1 37.4C283.6 35.7 280.0 32.8 278.0 31.6C276.5 30.8 273.1 29.9 271.4 29.8C269.9 29.6 266.9 30.9 265.5 30.5C259.9 28.6 249.5 22.4 243.9 20.5C239.0 18.8 228.3 14.3 223.5 16.3C218.9 18.2 216.6 29.7 213.1 33.2C204.9 41.6 186.6 56.6 177.1 63.4C172.0 66.9 160.2 71.0 155.0 74.4C151.9 76.4 147.4 82.4 144.4 84.5C137.5 89.3 119.2 94.1 115.5 101.6C111.2 110.3 118.7 130.7 117.2 140.2C116.5 144.4 108.5 150.0 107.0 154.0C105.7 157.3 107.2 164.5 106.5 167.8C106.0 170.6 102.3 175.5 101.9 178.3C101.4 181.7 104.2 188.5 103.2 191.8C101.5 197.7 93.7 207.6 91.7 213.4C90.9 215.9 93.1 221.3 92.5 223.8C91.6 227.5 89.2 235.5 85.9 237.6C83.4 239.1 76.4 233.1 74.4 235.2C67.2 242.7 56.9 261.5 53.4 271.3C52.8 273.1 59.2 272.4 61.0 273.2C63.4 274.4 67.6 278.0 70.1 279.1C80.9 283.8 103.1 291.7 114.0 296.3C125.7 301.2 148.4 312.9 160.4 317.1C186.7 326.3 239.1 351.3 266.8 349.7C284.2 348.7 310.4 320.4 322.1 307.6C329.5 299.6 336.1 277.8 341.6 268.3C342.3 267.1 346.9 266.6 346.6 265.2C345.8 261.8 340.1 256.9 338.2 253.9C337.0 251.9 335.7 247.2 334.2 245.4C331.3 241.9 323.4 236.9 320.8 233.2C317.5 228.7 312.3 218.7 311.0 213.3C310.2 210.2 313.4 203.9 312.7 200.8C312.0 197.6 306.6 192.9 305.7 189.8C304.4 185.8 306.1 176.8 304.3 172.9C303.6 171.5 298.8 174.3 297.7 173.1C296.0 171.1 296.4 165.4 295.6 162.9C295.3 162.1 292.7 160.9 293.4 160.4C295.9 158.5 302.5 157.6 305.0 155.8C305.7 155.3 304.4 153.0 304.9 152.2C305.2 151.7 307.0 152.9 307.0 152.4Z';

const TRENIRUOCIU = 'M33.0 355.1C42.2 352.3 51.5 349.5 60.7 346.7C69.5 339.5 78.3 332.3 87.1 325.1C88.0 322.9 88.9 320.6 89.8 318.3C91.2 317.8 92.6 317.3 94.0 316.8C96.3 314.2 98.7 311.7 101.0 309.1C108.0 306.6 114.9 304.1 121.9 301.5C124.9 298.5 128.0 295.4 131.1 292.3C130.0 288.4 128.9 284.6 127.7 280.7C127.0 280.0 126.3 279.3 125.6 278.6C125.5 276.0 125.5 273.4 125.4 270.9C122.6 262.9 119.8 255.0 117.0 247.0C110.1 249.2 103.2 251.3 96.3 253.4C95.1 253.2 93.8 253.0 92.6 252.8C91.7 252.0 90.9 251.2 90.0 250.4C91.4 247.4 92.8 244.5 94.2 241.6C92.4 232.2 90.6 222.8 88.8 213.4C90.1 211.5 91.5 209.5 92.8 207.6C94.0 204.5 95.2 201.4 96.4 198.3C95.6 192.8 94.8 187.3 94.0 181.8C94.4 175.8 94.8 169.8 95.2 163.8C97.3 161.9 99.4 160.1 101.6 158.2C102.1 155.9 102.6 153.5 103.1 151.1C107.3 145.8 111.4 140.5 115.5 135.1C117.2 132.2 118.9 129.3 120.5 126.4C121.8 123.0 123.0 119.7 124.2 116.4C124.5 111.6 124.8 106.7 125.1 101.9C126.8 93.6 128.5 85.3 130.1 77.0C132.8 73.4 135.4 69.8 138.1 66.2C143.8 61.6 149.5 56.9 155.3 52.2C159.8 49.9 164.4 47.5 169.0 45.1C169.9 44.1 170.9 43.1 171.8 42.1C174.6 41.7 177.4 41.3 180.2 40.9C195.0 42.8 209.8 44.6 224.6 46.4C229.4 48.8 234.1 51.1 238.9 53.5C247.6 61.4 256.4 69.4 265.1 77.3C265.7 79.5 266.3 81.7 266.9 83.8C269.3 85.1 271.6 86.4 273.9 87.7C272.6 90.7 271.3 93.7 269.9 96.8C276.1 103.2 282.2 109.6 288.3 116.0C290.4 117.6 292.6 119.1 294.7 120.7C296.1 121.2 297.6 121.6 299.0 122.0C303.5 121.6 308.1 121.2 312.6 120.8C327.0 123.1 341.4 125.5 355.7 127.8C355.4 131.6 355.1 135.4 354.8 139.2C355.6 146.9 356.5 154.5 357.3 162.2C358.8 167.3 360.2 172.4 361.6 177.5C363.4 180.6 365.2 183.7 367.0 186.8C363.0 195.1 359.0 203.4 355.0 211.7C353.0 213.0 351.0 214.4 349.0 215.7C350.5 218.9 351.9 222.1 353.4 225.3C351.6 227.4 349.8 229.4 348.0 231.5C347.1 235.8 346.2 240.0 345.3 244.3C343.8 247.6 342.4 250.8 340.9 254.1C337.8 258.8 334.6 263.5 331.5 268.3C325.1 269.9 318.6 271.6 312.2 273.3C299.5 278.6 286.8 283.8 274.2 289.1C269.8 289.0 265.5 288.9 261.2 288.7C258.5 291.5 255.8 294.2 253.1 297.0C246.8 296.3 240.5 295.5 234.2 294.8C231.3 296.7 228.4 298.6 225.5 300.5C222.5 301.3 219.5 302.1 216.5 303.0C211.6 302.5 206.7 302.0 201.7 301.6C199.5 300.5 197.3 299.4 195.1 298.3C191.2 295.0 187.3 291.8 183.4 288.5C180.3 289.2 177.1 289.8 174.0 290.4C171.5 290.2 169.1 289.9 166.7 289.6C165.2 290.4 163.6 291.1 162.1 291.9C158.5 292.0 154.9 292.1 151.3 292.3C149.0 291.9 146.6 291.4 144.3 291.0C145.3 288.6 146.3 286.1 147.4 283.7';

export const MAPS: Record<MapId, RideMap> = {
  valakampiai: { id: 'valakampiai', name: 'Valakampių žiedas', place: 'Vilnius', where: 'Loop in Vilnius', short: 'Valakampiai', file: 'valakampiu-ziedas', km: '5.27', folder: '/data/', home: 2680, line: 2780, glide: 420, overview: '/assets/overview/', stop: 'the bus stop by Lizdeikos g. 14', bus: true, outline: null },
  ruda: { id: 'ruda', keeps: true, name: 'Kazlųrūdietiškas', place: 'Kazlų Rūda', where: 'Loop from Kazlų Rūda', short: 'Kazlų Rūda', file: 'kazlurudietiskas', km: '31.8', folder: '/data/ruda/', home: 180, line: 280, glide: 3300, overview: '/assets/overview/ruda/', stop: 'the Ligoninė bus stop in Kazlų Rūda', bus: false, trucks: [2700, 9300], dog: 16_266.4, party: 30_971.6, outline: RUDA },
  bezdonys: { id: 'bezdonys', wild: true, name: 'Bezdonių - Tapelių ratas', place: 'Bezdonys', where: 'Loop through Bezdonys and Tapeliai', short: 'Bezdonys', file: 'bezdoniu-tapeliu-ratas', km: '20.3', folder: '/data/bezdonys/', home: 20_277, line: 64.9, glide: 14_798, overview: '/assets/overview/bezdonys/', stop: 'the Girinaičių bus stop on Balžio g.', stopBack: 'the Balžio bus stop on Balžio g.', bus: false, oneWay: [20_037, 181], outline: BEZDONYS, count: [200, 328] },
  'ruda-plus': { id: 'ruda-plus', keeps: true, name: 'Kazlųrūdietiškas+', place: 'Kazlų Rūda', where: 'Long loop from Kazlų Rūda', short: 'Kazlų Rūda+', file: 'kazlurudietiskas-plus', km: '49.4', folder: '/data/ruda-plus/', home: 180, line: 280, glide: 3300, overview: '/assets/overview/ruda-plus/', stop: 'the Ligoninė bus stop in Kazlų Rūda', bus: false, trucks: [2700, 9300], dog: 16_266.4, party: 48_527.9, outline: RUDA_PLUS, count: [203, 240] },
  treniruociu: { id: 'treniruociu', wild: true, name: 'Treniruočių ratas', place: 'Verkiai', where: 'From Verkiai to the Bezdonys loop', short: 'Verkiai', file: 'treniruociu-ratas', km: '42.1', count: [224, 211], folder: '/data/treniruociu/', home: 843, line: 943.2, finish: 43_091.2, glide: 37_500, overview: '/assets/overview/treniruociu/', stop: 'the Staviškės bus stop on Ožkinių g.', bus: false, oneWay: [42_751, 43_207], roundabouts: [[24_690, 24_740]], outline: TRENIRUOCIU },
};

export const isMap = (id: unknown): id is MapId => typeof id === 'string' && Object.hasOwn(MAPS, id);

/** The map the address asks for. An invitation that names none is to the first one. */
export function asked(search: string): MapId | null {
  const all = new URLSearchParams(search), map = all.get('map');
  return isMap(map) ? map : all.has('ride') ? 'valakampiai' : null;
}
/** The game always opens on the first map; the others are chosen under Maps. Only the address says so, nothing is remembered. */
export const chosen = (search: string): MapId => asked(search) ?? 'valakampiai';
export const MAP: RideMap = MAPS[typeof location === 'undefined' ? 'valakampiai' : chosen(location.search)];

/** What the address has to say about a map: nothing for the first one. */
export const inAddress = (id: MapId) => (id === 'valakampiai' ? '' : `map=${id}`);

/** Who goes to another address for a page that is inside another one (over/link.ts). */
export const outside: { open: ((url: string) => void) | null } = { open: null };

/** Go to another map. The address says it too, so that the page can be kept or passed on. */
export function changeMap(id: MapId) {
  if (id === MAP.id) return;
  const to = `${location.pathname}?${inAddress(id)}`.replace(/\?$/, '');
  if (outside.open) { outside.open(to); return; }
  if (!onPhone()) { location.assign(to); return; }
  // Browsers keep the page one leaves, to show it again at once, and two maps at a time are more than the memory of a phone holds. A page that is loaded anew is not kept.
  history.pushState(null, '', to);
  location.reload();
}
/** After that the way back changes only the address, so the page has to look for itself whether it still shows the right map. */
export const mapGone = (search: string) => chosen(search) !== MAP.id;

/** Notes taken along the loop in Valakampiai mean nothing on another one. */
export const inValakampiai = <T>(notes: T, otherwise: T): T => (MAP.id === 'valakampiai' ? notes : otherwise);

/** The address of one of this map's files. */
export const mapFile = (name: string) => MAP.folder + name;
