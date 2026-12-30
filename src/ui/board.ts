/** The leaderboard, with the fastest laps and the most kilometres: a card on the start page, and a few lines on the screen after a ride. */
import { addLap, board, comeBack, isOff, me, nameMe, rideDone, settle, takeOff, waiting, type Board, type Far, type Place, type Row } from '../board/client';
import { PARTS, SHOWN, near, standing, timeOver, turned, type Near } from '../board/compare';
import { against, keepBest, ownBest, type Done } from '../board/own-best';
import { ridden, SHORTEST, type Ridden } from '../board/ridden';
import { counts, rides, type Ride } from '../board/rides';
import { keptName } from '../friends/invite';
import { MAP, MAPS, isMap } from '../maps';
import { dayTime, h, message, minutes, nth, tenths } from './dom';
import type { Lap, RideState } from './types';

type Timed = 'week' | 'all';
type List = Timed | 'most';

/** A way from one place to another, and no loop: there is a start and a finish instead of laps. */
const OPEN = MAP.finish !== undefined;
const NOTES = {
  times: `Your fastest ${OPEN ? 'ride from line to line on a smart trainer goes on by itself, whichever way' : 'full lap on a smart trainer goes on by itself, whichever way round'}. The clock stops while you pause. A name is up to you.`,
  most: 'Everything you ride on a smart trainer counts by itself, on every loop, parts of a lap too. A name is up to you.',
};
const SHORT = OPEN ? 'The whole way on a trainer, from the start line to the finish, gives you a time for the list.' : 'One full lap on a trainer, from the start line round to it again, gives you a time for the list.';
const SEEN = 'Everybody can see the time, the average watts and the kilometres you ride here, and the name if you give one.';
/** 21.1 km, 4 km, 1,234 km */
export const km = (n: number) => `${n.toLocaleString('en', { maximumFractionDigits: n < 100 ? 1 : 0 })} km`;
/** 27 Dec 2026 */
const date = (day: string) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const totals = (r: Ridden) => `${km(r.metres / 1000)} in ${r.rides} ${r.rides === 1 ? 'ride' : 'rides'}, ${minutes(r.seconds)}`;

/** So many of the rider's own rides are shown before they ask for all. */
const LATEST = 3;
/** Seconds for which a lap that has just ended is shown. */
const RESULT = 20;
/** What the display says about the laps. */
export interface Told {
  /** The lap that has just ended, or null in the middle of one. */
  done: { lap: string; time: string; watts: string } | null;
  /** How it did against their own best. */
  note: string; better: boolean;
  /** The same in one line, for phones. */
  place: string; text: string;
  caption: string;
  lines: (Near & { what: string })[];
}

/** One of the rider's own rides: when and how far, and below where, how long and how hard. */
function rideLine(r: Ride): HTMLElement {
  const how = r.keyed < SHORTEST ? '' : counts(r) ? 'partly with the keyboard' : 'with the keyboard';
  return h('li', {}, h('b', {}, dayTime(r.at)), h('b', { className: 'when' }, km(r.metres / 1000)),
    h('small', {}, [isMap(r.map) ? MAPS[r.map].name : '', minutes(r.seconds), `${r.watts} W`, how, r.done ? '' : 'not finished'].filter(Boolean).join(' · ')));
}

export class FastestLaps {
  private list: List = 'week';
  private rows: Board | null = null;
  private lap: Lap | null = null;
  private short = false;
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
  /** What this rider has ridden in this browser: all together, and ride by ride. */
  private readonly own = h('div', { className: 'group own', hidden: true });
  private every = false;
  /** On the start page: a lap from before that is not on the list yet, or an entry without a name. */
  private readonly before = h('div');
  /** The lists of everybody. Not there without a site that keeps them. */
  private readonly lists = h('div', { className: 'group', hidden: true }, h('div', { className: 'radios', attrs: { role: 'group', 'aria-label': 'Which list' } }, ...([['week', 'This week'], ['all', 'All time'], ['most', 'Most km']] as const).map(([list, text]) =>
      h('label', {}, h('input', { type: 'radio', name: 'fastest', className: 'unseen', checked: list === 'week', onchange: () => { this.list = list; this.draw(); } }), h('span', {}, text)))), this.table, this.say, this.off);
  readonly body: HTMLElement[] = [
    this.own,
    this.before,
    this.lists,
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
  constructor(private readonly shown: (on: boolean, riders: number, laps: number) => void) { void rideDone(); void this.load(); }

  /** Reads the list again, though not more often than it can have changed. */
  async load() {
    if (this.asked && performance.now() - this.asked < 20_000) return;
    this.asked = performance.now();
    try {
      const b = await board();
      this.on = b !== null;
      this.rows = b;
      this.shown(b !== null, b?.riders ?? 0, b?.laps ?? 0);
    } catch (e) { if (this.on) this.say.textContent = message(e, ''); else this.shown(false, 0, 0); return; }
    this.draw();
    if (this.atHome) this.home(); else this.offer(this.lap, this.short);
  }

  /** The lap before this one, the best one before it, and the riders around it. */
  private result: { lap: number; done: Done; before: number | null; when: string; lines: Near[]; counted: boolean } | null = null;
  /** The best lap with the keyboard since the page opened. It is kept apart, because it is no match for legs. */
  private keyed: Done | null = null;

  /** This week's list, or that of all time early in the week, when there may be nobody yet; and who is on it besides the rider. */
  private rivals() {
    const week = !!this.rows?.week.length, rows = (week ? this.rows!.week : this.rows?.all) ?? [], mine = me()?.who;
    return { rows, mine, others: rows.filter((r) => r.who !== mine), full: rows.length >= SHOWN, when: week ? 'this week' : 'of all time' };
  }
  /** Their own best lap: the one kept here, or the one on the list if that is faster. */
  private bestOf(counted: boolean): Done | null {
    if (!counted) return this.keyed;
    const kept = ownBest(), listed = this.rows?.all.find((r) => r.who === me()?.who);
    return listed?.parts && listed.seconds < (kept?.seconds ?? Infinity) - 0.05 ? { seconds: listed.seconds, watts: listed.watts ?? 0, parts: listed.parts } : kept;
  }

  /** A lap has just ended. */
  lapped({ race, lap, lastLap }: RideState) {
    if (!lastLap) return;
    const { counted } = race, { others, full, when } = this.rivals(), before = this.bestOf(counted)?.seconds ?? null;
    this.result = { lap: lap - 1, done: lastLap, before, when, counted, lines: others.length ? near(others.map((r) => ({ name: r.name, at: r.seconds })), lastLap.seconds, 2, full) : [] };
    if (counted) keepBest(lastLap); else if (lastLap.seconds < (this.keyed?.seconds ?? Infinity)) this.keyed = lastLap;
  }

  /** What there is to say about the laps just now, or null: at first how the last one did, then how this one does so far against the riders around it and their own best. */
  tell({ race, lap, lapTime }: RideState, length: number, keyboard: boolean): Told | null {
    const q = this.result;
    if (q && q.lap === lap - 1 && lapTime < RESULT) {
      const { text, better } = against(q.done.seconds, q.before), place = q.lines.find((l) => l.who === 'you')?.place;
      return {
        done: { lap: OPEN ? 'Finished' : `Lap ${q.lap}`, time: tenths(q.done.seconds), watts: `${Math.round(q.done.watts)} W` }, note: text, better,
        place: place ? nth(place) : '', text: place ? q.when : '', caption: q.counted ? `Fastest ${OPEN ? 'times' : 'laps'} ${q.when}` : 'With the keyboard it doesn’t count',
        lines: q.lines.map((l) => ({ ...l, what: tenths(l.at) })),
      };
    }
    // Right after the line nobody is ahead of anybody, and on the way back to it nobody rides along.
    if (race.returns || race.untimed || race.metres < 150) return null;
    const { rows, mine, others, full, when } = this.rivals(), turn = (parts: readonly number[]) => (race.back ? [...parts].reverse() : parts), soFar = (parts: readonly number[]) => timeOver(turn(parts), length, race.from, race.metres);
    const timed = others.flatMap((r) => (r.parts?.length === PARTS ? [{ name: r.name, at: soFar(r.parts) }] : [])), best = this.bestOf(!keyboard), mineNow = best?.parts.length === PARTS ? soFar(best.parts) : null;
    if (!timed.length && mineNow === null) return null;
    const by = (gap: number) => { const n = Math.round(Math.abs(gap)); return n < 60 ? `${n} s` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; }, level = (gap: number) => Math.abs(gap) < 0.5;
    const far = (at: number) => (level(at - lapTime) ? 'level' : `${by(at - lapTime)} ${at < lapTime ? 'ahead' : 'behind'}`);
    // One line where there is only room for one, or nobody else on the list.
    const s = standing(race.back ? rows.map(turned) : rows, mine, length, race.from, race.metres, lapTime), gap = timed.length ? s!.gap : mineNow! - lapTime, who = timed.length ? s!.rival : 'your best';
    return {
      done: null, note: '', better: false, caption: `This ${OPEN ? 'ride' : 'lap'} among the fastest ${when}`,
      place: timed.length && s!.place ? nth(s!.place) : '', text: level(gap) ? `level with ${who}` : gap > 0 ? `${by(gap)} ahead of ${who}` : `${by(gap)} behind ${who}`,
      lines: timed.length ? near(timed, lapTime, 1, full, mineNow).map((l) => ({ ...l, what: l.who === 'you' ? '' : far(l.at) })) : [],
    };
  }

  private draw() {
    const mine = me()?.who, line = (r: Row | Far, i: number, small: string, big: string) => h('li', { className: r.who === mine ? 'you' : '' }, h('span', {}, String(i + 1)), h('b', {}, r.name), h('small', {}, small), h('b', { className: 'when' }, big));
    const rows = this.list === 'most' ? (this.rows?.most ?? []).map((r, i) => line(r, i, '', km(r.km)))
      : (this.rows?.[this.list] ?? []).map((r, i) => line(r, i, r.watts === null ? '' : `${r.watts} W`, tenths(r.seconds)));
    this.table.replaceChildren(...rows);
    this.table.hidden = !rows.length;
    this.rules.textContent = this.list === 'most' ? NOTES.most : NOTES.times;
    this.say.textContent = rows.length ? '' : this.list === 'week' ? `No ${OPEN ? 'times' : 'laps'} yet this week. Yours could be the first.` : `No ${OPEN ? 'times' : 'laps'} yet. Yours could be the first.`;
    this.off.textContent = isOff() ? 'Put me on the list again' : mine ? 'Remove me' : 'Keep me off the list';
    this.lists.hidden = this.rules.hidden = !this.on;
    this.drawOwn();
  }

  /** Whether the rider has a ride of their own here. */
  get any() { return ridden() !== null || rides().length > 0; }
  private drawOwn() {
    const r = ridden(), all = rides(), shown = this.every ? all : all.slice(0, LATEST), before = r ? r.rides - all.filter(counts).length : 0;
    this.own.hidden = !this.any;
    this.own.replaceChildren(
      h('h3', {}, 'Your rides'),
      ...(r ? [h('p', {}, totals(r)), h('p', { className: 'note' }, `On a trainer in this browser, since ${date(r.since)}.`)] : []),
      h('ol', { className: 'rides', hidden: !all.length }, ...shown.map(rideLine)),
      ...(all.length > LATEST ? [h('button', { type: 'button', className: 'quiet', onclick: () => { this.every = !this.every; this.drawOwn(); this.own.querySelector('button')?.focus(); } }, this.every ? 'Show only the latest' : `Show all ${all.length}`)] : []),
      h('p', { className: 'note' }, `Every ride is saved here by itself, finished or not.${before > 0 ? ` ${before === 1 ? 'One earlier ride is' : `${before} earlier rides are`} only in the total.` : ''}`));
  }

  /** The start page. */
  home() {
    this.atHome = true;
    this.drawOwn();
    if (!this.on) this.shown(false, 0, 0);
    this.before.append(this.mine);
    this.put(waiting(), false);
  }

  /** The screen after a ride. Without a lap that counts it says why, except to those on the keyboard. */
  offer(lap: Lap | null, short: boolean) {
    this.atHome = false;
    this.after.append(this.mine);
    this.put(lap, short);
  }

  private put(lap: Lap | null, short: boolean) {
    const m = me(), nameless = this.atHome && !lap && !!m?.who && !m.name;
    const now = this.on && !isOff() && (lap || short || nameless) ? `${lap?.seconds} ${short} ${this.atHome} ${nameless}` : '';
    this.mine.hidden = !now;
    if (now && now === this.told) return;
    this.told = now;
    this.lap = lap;
    this.short = short;
    this.head.hidden = this.atHome;
    if (!now) return;
    this.problem.textContent = this.why.textContent = '';
    this.name.value = m?.name || keptName();
    this.form(null);
    this.time.hidden = !lap && !short;
    if (!lap) {
      this.time.textContent = short ? SHORT : '';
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
