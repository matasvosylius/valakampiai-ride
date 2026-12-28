/** The leaderboard, with the fastest laps and the most kilometres: a card on the start page, and a few lines on the screen after a ride. */
import { addLap, board, comeBack, isOff, me, nameMe, rideDone, settle, takeOff, waiting, type Board, type Far, type Place, type Row } from '../board/client';
import { placeOf, standing } from '../board/compare';
import { ridden, type Ridden } from '../board/ridden';
import { keptName } from '../friends/invite';
import { h, message, minutes, nth, tenths } from './dom';
import type { Lap, Missed, RideState } from './types';

type Timed = 'week' | 'all';
type List = Timed | 'most';

const NOTES = {
  times: 'Your fastest full lap on a smart trainer goes on by itself, ridden clockwise and without a pause. A name is up to you.',
  most: 'Everything you ride on a smart trainer counts by itself, parts of a lap too. A name is up to you.',
};
const MISSED = { pause: 'No time for the list: a lap with a pause doesn’t count.', back: 'No time for the list: laps the other way round don’t count.', short: 'One full lap without a pause gives you a time for the list.' };
const SEEN = 'Everybody can see the time, the average watts and the kilometres you ride here, and the name if you give one.';
/** 21.1 km, 4 km, 1,234 km */
export const km = (n: number) => `${n.toLocaleString('en', { maximumFractionDigits: n < 100 ? 1 : 0 })} km`;
/** 27 Dec 2026 */
const date = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const totals = (r: Ridden) => `${km(r.metres / 1000)} in ${r.rides} ${r.rides === 1 ? 'ride' : 'rides'}, ${minutes(r.seconds)}`;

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
  private readonly off = h('button', { type: 'button', className: 'quiet', onclick: () => void this.leave() });
  private readonly rules = h('p', { className: 'note' }, NOTES.times);
  /** What this rider has ridden in this browser. */
  private readonly own = h('div', { className: 'group own', hidden: true });
  /** On the start page: a lap from before that is not on the list yet, or an entry without a name. */
  private readonly before = h('div');
  readonly body: HTMLElement[] = [
    this.own,
    this.before,
    h('div', { className: 'group' }, h('div', { className: 'radios', attrs: { role: 'group', 'aria-label': 'Which list' } }, ...([['week', 'This week'], ['all', 'All time'], ['most', 'Most km']] as const).map(([list, text]) =>
      h('label', {}, h('input', { type: 'radio', name: 'fastest', className: 'unseen', checked: list === 'week', onchange: () => { this.list = list; this.draw(); } }), h('span', {}, text)))), this.table, this.say, this.off),
    this.rules,
  ];

  // ---- after a ride
  private readonly time = h('p', { className: 'mine' });
  private readonly name = h('input', { type: 'text', maxLength: 20, spellcheck: false, attrs: { autocomplete: 'nickname' }, oninput: () => this.ready() });
  private readonly field = h('label', { className: 'field' }, h('span', {}, 'Your name on the list, if you like'), h('span', { className: 'box' }, this.name));
  private readonly add = h('button', { type: 'button', className: 'secondary wide', onclick: () => void this.send() });
  private readonly why = h('p', { className: 'note', attrs: { role: 'status' } });
  private readonly problem = h('p', { className: 'problem', attrs: { role: 'alert' } });
  private readonly head = h('h2', {}, 'Leaderboard');
  private readonly mine = h('div', { className: 'group', hidden: true }, this.head, this.time, this.field, this.add, this.why, this.problem);
  readonly after = h('div', {}, this.mine);

  /** `shown` hears whether there is a list at all, without which the game doesn't mention it, and how many people have ridden how many laps. */
  /** `club`: this map is the one with the list. */
  constructor(private readonly shown: (on: boolean, riders: number, laps: number) => void, private readonly club = true) { void rideDone(); void this.load(); }

  /** Reads the list again, though not more often than it can have changed. */
  async load() {
    if (this.asked && performance.now() - this.asked < 20_000) return;
    this.asked = performance.now();
    try {
      const b = await board();
      this.on = b !== null && this.club;
      this.rows = b;
      this.shown(b !== null, b?.riders ?? 0, b?.laps ?? 0);
      if (!this.club) return;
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
    this.off.textContent = isOff() ? 'Put me on the list again' : mine ? 'Remove me' : 'Keep me off the list';
    const r = ridden();
    this.own.hidden = !r;
    if (r) this.own.replaceChildren(h('h3', {}, 'Your rides'), h('p', {}, totals(r)), h('p', { className: 'note' }, `On a trainer in this browser, since ${date(r.since)}.`));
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
    const m = me(), nameless = this.atHome && !lap && !!m?.who && !m.name;
    const now = this.on && !isOff() && (lap || missed || nameless) ? `${lap?.seconds} ${missed} ${this.atHome} ${nameless}` : '';
    this.mine.hidden = !now;
    if (now && now === this.told) return;
    this.told = now;
    this.lap = lap;
    this.missed = missed;
    this.head.hidden = this.atHome;
    if (!now) return;
    this.problem.textContent = this.why.textContent = '';
    this.name.value = m?.name || keptName();
    this.form(null);
    this.time.hidden = !lap && !missed;
    if (!lap) {
      this.time.textContent = missed ? MISSED[missed] : '';
      // Kilometres count without a full lap, too.
      void rideDone().then((sum) => {
        if (this.told !== now) return;
        const who = me();
        if (sum) this.why.textContent = `You have ridden ${km(sum.km)} so far, as ${sum.name} on the list.`; else if (who?.called && !who.name) this.why.textContent = `You are on the list as ${who.called}.`;
        if (who?.who && !who.name) this.form('name');
      });
      return;
    }
    this.time.replaceChildren(h('b', {}, tenths(lap.seconds)), ` at ${Math.round(lap.watts)} W`);
    const ask = () => { if (this.lap !== lap) return; this.form('add'); this.why.textContent = SEEN; };
    this.why.textContent = 'Adding your time…';
    settle().then((p) => { if (this.lap !== lap) return; if (p) this.done(p, lap); else ask(); }, (e: unknown) => { ask(); if (this.lap === lap) this.problem.textContent = message(e, 'Your time could not be added. Try again.'); });
  }

  /** What the button is for: a lap that is not on the list yet, or a name for somebody who has none there. */
  private wants: 'add' | 'name' | null = null;
  private form(wants: 'add' | 'name' | null) {
    this.wants = wants;
    this.field.hidden = this.add.hidden = !wants;
    this.add.textContent = wants === 'name' ? 'Show my name' : 'Add my time';
    this.ready();
  }

  /** It is on the list. */
  private done(p: Place, lap: Lap) {
    this.why.textContent = `${p.best < lap.seconds - 0.05 ? `Your ${tenths(p.best)} from before is faster, so it stays. ` : ''}You are ${nth(p.week)} this week and ${nth(p.all)} of all time, with ${km(p.km)} ridden so far.${me()?.name ? '' : ` The list calls you ${p.name}.`}`;
    this.form(me()?.name ? null : 'name');
    // The list everybody shares may take a moment longer to show it.
    const row: Row = { who: p.who, name: p.name, seconds: lap.seconds, watts: Math.round(lap.watts), day: null, parts: lap.parts };
    if (this.rows) {
      for (const k of ['week', 'all'] as const) if (k === 'week' || p.better) this.enter(k, row);
      if (p.laps) this.rows.most = [...this.rows.most.filter((r) => r.who !== p.who), { who: p.who, name: row.name, laps: p.laps, km: p.km }].sort((a, b) => b.laps - a.laps).slice(0, 20);
    }
    this.draw();
  }

  private ready() { const n = this.name.value.trim().length; this.add.disabled = n < 2 && !(n === 0 && this.wants === 'add'); }

  private async send() {
    const { lap, wants } = this, name = this.name.value.trim();
    if (!wants || (wants === 'add' && !lap)) return;
    this.problem.textContent = '';
    this.add.disabled = true;
    this.add.textContent = wants === 'name' ? 'Sending…' : 'Adding…';
    try {
      if (wants === 'add') { this.done(await addLap(lap!, name), lap!); return; }
      const called = await nameMe(name), mine = me()?.who;
      this.form(null);
      this.why.textContent = `The list calls you ${called} now.`;
      if (this.rows) for (const r of [...this.rows.week, ...this.rows.all, ...this.rows.most]) if (r.who === mine) r.name = called;
      this.draw();
    } catch (e) {
      this.form(wants);
      this.problem.textContent = message(e, wants === 'name' ? 'Your name could not be sent. Try again.' : 'Your time could not be added. Try again.');
    }
  }

  private enter(list: Timed, row: Row) {
    const others = this.rows![list].filter((r) => r.who !== row.who), was = this.rows![list].find((r) => r.who === row.who);
    this.rows![list] = [...others, was && was.seconds <= row.seconds ? was : row].sort((a, b) => a.seconds - b.seconds).slice(0, 20);
  }

  /** Off the list and everything later too, or back on it. */
  private async leave() {
    this.off.disabled = true;
    try {
      if (isOff()) comeBack(); else {
        const mine = me()?.who;
        await takeOff();
        // The list everybody shares may still show it for a moment.
        if (this.rows) {
          for (const k of ['week', 'all'] as const) this.rows[k] = this.rows[k].filter((r) => r.who !== mine);
          this.rows.most = this.rows.most.filter((r) => r.who !== mine);
        }
      }
      this.draw();
      this.say.textContent = isOff() ? 'You are off the list, and your next rides stay off it too.' : 'Your next ride goes on the list by itself.';
      if (this.atHome) this.home();
    } catch (e) { this.say.textContent = message(e, 'You could not be removed. Try again.'); }
    this.off.disabled = false;
  }
}
