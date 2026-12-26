/** The leaderboard, with the fastest laps and the most kilometres: a card on the start page, and a few lines on the screen after a ride. */
import { addLap, board, me, settle, takeOff, waiting, type Board, type Far, type Place, type Row } from '../board/client';
import { placeOf, standing } from '../board/compare';
import { h, message, nth, tenths } from './dom';
import type { Lap, Missed, RideState } from './types';

type Timed = 'week' | 'all';
type List = Timed | 'most';

const NOTES = { times: 'Full laps on a smart trainer count, ridden clockwise and without a pause. Add your name once, and your later laps go on by themselves.', most: 'Every full lap on a smart trainer counts. Add a time after a ride to join, and your later laps are added by themselves.' };
const MISSED = { pause: 'No time for the list: a lap with a pause doesn’t count.', back: 'No time for the list: laps the other way round don’t count.', short: 'One full lap without a pause gets you on the list.' };
const SEEN = 'Everybody can see the name, the time, the average watts and the kilometres you ride here.';
const km = (n: number) => `${n.toLocaleString('en')} km`;

export class FastestLaps {
  private list: List = 'week';
  private rows: Board | null = null;
  private lap: Lap | null = null;
  private missed: Missed = null;
  private atHome = true;
  /** What the lines about the lap are showing, and whether there is anything to show. */
  private told = '';
  private on = false;
  private asked = 0;

  // ---- the card
  private readonly table = h('ol', { className: 'fastest' });
  private readonly say = h('p', { className: 'note', attrs: { role: 'status' } });
  private readonly off = h('button', { type: 'button', className: 'quiet', hidden: true, onclick: () => void this.leave() }, 'Remove me');
  private readonly rules = h('p', { className: 'note' }, NOTES.times);
  /** On the start page: a lap from before that is not on the list yet. */
  private readonly before = h('div');
  readonly body: HTMLElement[] = [
    this.before,
    h('div', { className: 'group' }, h('div', { className: 'radios', attrs: { role: 'group', 'aria-label': 'Which list' } }, ...([['week', 'This week'], ['all', 'All time'], ['most', 'Most km']] as const).map(([list, text]) =>
      h('label', {}, h('input', { type: 'radio', name: 'fastest', className: 'unseen', checked: list === 'week', onchange: () => { this.list = list; this.draw(); } }), h('span', {}, text)))), this.table, this.say, this.off),
    this.rules,
  ];

  // ---- after a ride
  private readonly time = h('p', { className: 'mine' });
  private readonly name = h('input', { type: 'text', maxLength: 20, spellcheck: false, attrs: { autocomplete: 'nickname' }, oninput: () => this.ready() });
  private readonly field = h('label', { className: 'field' }, h('span', {}, 'Your name on the list'), h('span', { className: 'box' }, this.name));
  private readonly add = h('button', { type: 'button', className: 'secondary wide', onclick: () => void this.send() }, 'Add my time');
  private readonly why = h('p', { className: 'note', attrs: { role: 'status' } });
  private readonly problem = h('p', { className: 'problem', attrs: { role: 'alert' } });
  private readonly head = h('h2', {}, 'Leaderboard');
  private readonly mine = h('div', { className: 'group', hidden: true }, this.head, this.time, this.field, this.add, this.why, this.problem);
  readonly after = h('div', {}, this.mine);

  /** `shown` hears whether there is a list at all, without which the game doesn't mention it, and how many people have ridden how many laps. */
  constructor(private readonly shown: (on: boolean, riders: number, laps: number) => void) { void this.load(); }

  /** Reads the list again, though not more often than it can have changed. */
  async load() {
    if (this.asked && performance.now() - this.asked < 20_000) return;
    this.asked = performance.now();
    try {
      const b = await board();
      this.on = b !== null;
      this.rows = b;
      this.shown(this.on, b?.riders ?? 0, b?.laps ?? 0);
    } catch (e) { if (this.on) this.say.textContent = message(e, ''); return; }
    this.draw();
    if (this.atHome) this.home(); else this.offer(this.lap, this.missed);
  }

  /** What there is to say about the lap just now, or null: the place it would have so far and the gap to the next one, and at first how the last one did. */
  tell({ race, lap, lapTime, lastLap }: RideState, length: number): { place: string; text: string; fresh: boolean } | null {
    if (!race || !this.rows) return null;
    // Early in the week there may be nobody yet.
    const week = this.rows.week.length > 0, rows = week ? this.rows.week : this.rows.all, mine = me()?.who, when = week ? 'this week' : 'of all time';
    if (!rows.length) return null;
    if (lastLap !== null && lap > 1 && lapTime < 12) {
      const place = placeOf(rows, mine, lastLap);
      return place === null ? null : { place: nth(place), text: race.counted ? `${when}, lap ${lap - 1}` : `${when}, if it counted`, fresh: true };
    }
    // Right after the line nobody is ahead of anybody.
    if (race.metres < 150) return null;
    const s = standing(rows, mine, length, race.from, race.metres, lapTime);
    if (!s) return null;
    const by = Math.round(Math.abs(s.gap)), far = by < 60 ? `${by} s` : `${Math.floor(by / 60)}:${String(by % 60).padStart(2, '0')}`, who = s.rival ?? 'your best';
    return { place: s.place === null || s.rival === null ? '' : nth(s.place), text: !by ? `level with ${who}` : s.gap > 0 ? `${far} ahead of ${who}` : `${far} behind ${who}`, fresh: false };
  }

  private draw() {
    const mine = me()?.who, line = (r: Row | Far, i: number, small: string, big: string) => h('li', { className: r.who === mine ? 'you' : '' }, h('span', {}, String(i + 1)), h('b', {}, r.name), h('small', {}, small), h('b', { className: 'when' }, big));
    const rows = this.list === 'most' ? (this.rows?.most ?? []).map((r, i) => line(r, i, `${r.laps} ${r.laps === 1 ? 'lap' : 'laps'}`, km(r.km)))
      : (this.rows?.[this.list] ?? []).map((r, i) => line(r, i, r.watts === null ? '' : `${r.watts} W`, tenths(r.seconds)));
    this.table.replaceChildren(...rows);
    this.table.hidden = !rows.length;
    this.rules.textContent = this.list === 'most' ? NOTES.most : NOTES.times;
    this.say.textContent = rows.length ? '' : this.list === 'week' ? 'No laps yet this week. Yours could be the first.' : 'No laps yet. Yours could be the first.';
    this.off.hidden = !mine;
  }

  /** The start page. */
  home() {
    this.atHome = true;
    this.before.append(this.mine);
    this.put(waiting(), null);
  }

  /** The screen after a ride. Without a lap that counts it says why, except to those on the keyboard. */
  offer(lap: Lap | null, missed: Missed) {
    this.atHome = false;
    this.after.append(this.mine);
    this.put(lap, missed);
  }

  private put(lap: Lap | null, missed: Missed) {
    const now = this.on && (lap || missed) ? `${lap?.seconds} ${missed} ${this.atHome}` : '';
    this.mine.hidden = !now;
    if (now && now === this.told) return;
    this.told = now;
    this.lap = lap;
    this.missed = missed;
    this.head.hidden = this.atHome;
    if (!now) return;
    this.problem.textContent = '';
    if (!lap) {
      this.time.textContent = MISSED[missed!];
      this.field.hidden = this.add.hidden = true;
      this.why.textContent = '';
      return;
    }
    this.time.replaceChildren(h('b', {}, tenths(lap.seconds)), ` at ${Math.round(lap.watts)} W`);
    this.name.value = me()?.name ?? '';
    const ask = () => { if (this.lap !== lap) return; this.field.hidden = this.add.hidden = false; this.why.textContent = this.atHome ? SEEN : `${SEEN} Later laps go on by themselves.`; this.ready(); };
    if (!me()?.who) { ask(); return; }
    this.field.hidden = this.add.hidden = true;
    this.why.textContent = 'Adding your time…';
    settle().then((p) => { if (this.lap !== lap) return; if (p) this.done(p, lap); else ask(); }, (e: unknown) => { ask(); if (this.lap === lap) this.problem.textContent = message(e, 'Your time could not be added. Try again.'); });
  }

  /** It is on the list. */
  private done(p: Place, lap: Lap) {
    this.field.hidden = this.add.hidden = true;
    this.why.textContent = `${p.best < lap.seconds - 0.05 ? `Your ${tenths(p.best)} from before is faster, so it stays. ` : ''}You are ${nth(p.week)} this week and ${nth(p.all)} of all time, with ${km(p.km)} ridden so far.`;
    // The list everybody shares may take a moment longer to show it.
    const row: Row = { who: p.who, name: me()?.name ?? '', seconds: lap.seconds, watts: Math.round(lap.watts), day: null, parts: lap.parts };
    if (this.rows) {
      for (const k of ['week', 'all'] as const) if (k === 'week' || p.better) this.enter(k, row);
      if (p.laps) this.rows.most = [...this.rows.most.filter((r) => r.who !== p.who), { who: p.who, name: row.name, laps: p.laps, km: p.km }].sort((a, b) => b.laps - a.laps).slice(0, 20);
    }
    this.draw();
  }

  private ready() { this.add.disabled = this.name.value.trim().length < 2; }

  private async send() {
    if (!this.lap) return;
    this.problem.textContent = '';
    this.add.disabled = true;
    this.add.textContent = 'Adding…';
    try {
      const lap = this.lap;
      this.done(await addLap(lap, this.name.value.trim()), lap);
    } catch (e) { this.problem.textContent = message(e, 'Your time could not be added. Try again.'); }
    this.add.textContent = 'Add my time';
    this.ready();
  }

  private enter(list: Timed, row: Row) {
    const others = this.rows![list].filter((r) => r.who !== row.who), was = this.rows![list].find((r) => r.who === row.who);
    this.rows![list] = [...others, was && was.seconds <= row.seconds ? was : row].sort((a, b) => a.seconds - b.seconds).slice(0, 20);
  }

  private async leave() {
    this.off.disabled = true;
    try {
      const mine = me()?.who;
      await takeOff();
      // The list everybody shares may still show it for a moment.
      if (this.rows) {
        for (const k of ['week', 'all'] as const) this.rows[k] = this.rows[k].filter((r) => r.who !== mine);
        this.rows.most = this.rows.most.filter((r) => r.who !== mine);
      }
      this.draw();
    } catch (e) { this.say.textContent = message(e, 'You could not be removed. Try again.'); }
    this.off.disabled = false;
  }
}
