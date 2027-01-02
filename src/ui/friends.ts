/** Riding with friends: the card on the start page, the list beside the map while riding, their dots, and their names over their heads. */
import { MAP } from '../maps';
import { codeIn, invite, keepInvite, keptName, keptTalk, lastRide, linkTo } from '../friends/invite';
import { me } from '../board/client';
import { h, icon, message, svg, type Child } from './dom';
import { TOUCH } from './gestures';
import { Marker } from './loop';
import { meet, type Box } from './pins';
import { speaks, type FriendRow, type Mic, type Sign, type Together, type UiActions, type VoiceNow } from './types';

/** So many names fit beside the map; whoever talks or is nearest comes first. */
const LINES = 5, NEAR = 6;

/**
 * How clearly the name of somebody so many metres away can be read, from 0 to 1. It comes up as the rider gets near, as on the road, where you know a
 * friend once you are close. Somebody who comes the other way is there sooner, so their name starts from further off.
 */
export function nameClear(far: number, towards: boolean) {
  const from = towards ? 110 : 60;
  return Math.min(1, Math.max(0, (from - far) / (from / 4)));
}

/** How far ahead (+) or behind (-) somebody is. */
export const gapText = (gap: number) => (Math.abs(gap) < NEAR ? 'with you' : `${gap > 0 ? '+' : '−'}${Math.abs(gap) < 1000 ? `${Math.round(Math.abs(gap))} m` : `${(Math.abs(gap) / 1000).toFixed(1)} km`}`);
const doing = (f: FriendRow) => (f.state === 'elsewhere' ? 'on another map' : f.state === 'waits' ? 'on the start page' : f.state === 'silent' ? 'connection lost' : f.state === 'rests' ? 'standing' : `riding at ${f.power} W${f.towards ? ', the other way round' : ''}`);
/** What to say in the narrow list while riding. */
const short = (f: FriendRow) => (f.state === 'elsewhere' ? 'other map' : f.state === 'waits' ? 'not riding' : f.state === 'silent' ? 'no signal' : f.gap === null ? '' : gapText(f.gap));
/** What the note below the choice says. */
function aboutTalk({ how, mic, deaf }: VoiceNow, friends: FriendRow[], joined: boolean): string {
  const names = (why: FriendRow['voice']) => friends.filter((f) => f.voice === why).map((f) => f.name).join(', '), far = names('far'), old = names('old');
  return [
    mic === 'asks' ? 'Your browser asks whether the game may use the microphone.'
      : how === 'none' ? 'You hear nobody, and nobody hears you.'
      : how === 'listen' ? 'You hear the others. Nobody hears you.'
      : !joined ? `${how === 'open' ? 'Everybody in the ride hears you.' : TOUCH ? 'You talk while you hold the microphone button.' : 'You talk while you hold V.'} Your browser asks for the microphone when you join.`
      : how === 'push' ? `${TOUCH ? 'Hold the microphone button' : 'Hold V'} while you talk.`
      : mic === 'muted' ? `You are muted. ${TOUCH ? 'Tap the microphone button' : 'Press V'} to talk.` : `Everybody in the ride hears you. ${TOUCH ? 'The microphone button' : 'V'} mutes you.`,
    deaf ? 'Your sound is off, so you don’t hear the others.' : '',
    how !== 'none' && far && `No voice with ${far}: the networks between you don’t allow it.`,
    how !== 'none' && old && `No voice with ${old} until they reload the game.`,
  ].filter(Boolean).join(' ');
}
/** What the microphone button says beside its picture. */
const MIC: Record<Mic, string> = { off: '', asks: 'Allow the microphone', ready: TOUCH ? 'Hold to talk' : 'Hold V to talk', live: 'They hear you', muted: TOUCH ? 'Muted, tap to talk' : 'Muted, V to talk' };
/** Writes only what has changed. */
const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };

export class FriendsCard {
  private now: Together | null = null;
  private invited = invite()?.ride ?? null;
  private busy = false;

  // ---- the card, before a ride
  private readonly name = h('input', { type: 'text', maxLength: 20, spellcheck: false, attrs: { autocomplete: 'nickname' }, onkeydown: (e) => { if (e.key === 'Enter') void this.join(this.invited); } });
  private readonly main = h('button', { type: 'button', className: 'primary', onclick: () => void this.join(this.invited) });
  private readonly again = h('button', { type: 'button', className: 'secondary', onclick: () => void this.join(lastRide()) }, 'Back to the same friends as last time');
  private readonly fresh = h('button', { type: 'button', className: 'quiet', onclick: () => { this.invited = null; keepInvite(null); this.draw(); } }, 'Make a ride of your own instead');
  private readonly code = h('input', { type: 'text', spellcheck: false, placeholder: 'e.g. KM4X7P', attrs: { autocomplete: 'off', autocapitalize: 'characters' }, onkeydown: (e) => { if (e.key === 'Enter') this.typed(); } });
  private readonly other = h('div', { className: 'group' }, h('label', { className: 'field' }, h('span', {}, 'Or join with a link or code'), h('span', { className: 'box' }, this.code)), h('button', { type: 'button', className: 'secondary', onclick: () => this.typed() }, 'Join'));
  private readonly lead = h('p');
  private readonly before = h('div', { className: 'group' }, this.lead, h('label', { className: 'field' }, h('span', {}, 'Your name'), h('span', { className: 'box' }, this.name)), this.main, this.again, this.fresh);

  // ---- and in one
  private readonly link = h('input', { type: 'text', readOnly: true, onfocus: () => this.link.select() });
  private readonly share = h('button', { type: 'button', className: 'primary', onclick: () => void this.pass() });
  private readonly list = h('ul', { className: 'friends' });
  private readonly say = h('p', { className: 'note', attrs: { role: 'status' } });
  private readonly leave = h('button', { type: 'button', className: 'quiet', onclick: () => this.actions.leaveFriends() }, 'Leave this ride');
  private readonly inside = h('div', { className: 'group' }, h('label', { className: 'field' }, h('span', {}, 'Send this link to your friends'), h('span', { className: 'box' }, this.link)), this.share, this.list, this.say, this.leave);

  private readonly problem = h('p', { className: 'problem', attrs: { role: 'alert' } });
  readonly body: HTMLElement[];

  // ---- while riding
  readonly beside = h('ul', { className: 'mates', hidden: true, attrs: { 'aria-label': 'Friends' } });
  readonly signs = h('div', { className: 'signs', attrs: { 'aria-hidden': 'true' } });
  private readonly names = new Map<number, { el: HTMLElement; seen: boolean; wide: number; tall: number; talks: boolean }>();
  private readonly dots = new Map<string, [Marker, Marker]>();

  /** Shows on every screen what the microphone does, and is what to hold or press on a phone. Not there as long as the microphone is off. */
  readonly mic = this.buildMic();
  /** The choice of the voice chat again, for the pause. */
  readonly paused: HTMLElement;
  private readonly voice: HTMLElement;

  /** `boxes`: the map and the profile that show where they are. `move` puts two dots there. `changed` hears whenever the number of friends or whom to start beside may be another. `who`: the choice whom to ride as. `voices`: the choice of the voice chat, here and in the pause. */
  constructor(private readonly actions: Pick<UiActions, 'joinFriends' | 'leaveFriends' | 'chooseTalk' | 'talk'>, private readonly boxes: [HTMLElement, HTMLElement], private readonly move: (s: number, dots: [Marker, Marker]) => void, private readonly changed: (now: Together | null, invited: boolean) => void, private readonly who: HTMLElement, voices: [HTMLElement, HTMLElement], privacy: Child) {
    for (const v of voices) {
      v.append(h('p', { className: 'note', attrs: { role: 'status' } }), h('p', { className: 'problem', attrs: { role: 'alert' } }));
      v.addEventListener('change', () => { if (!this.now) this.talk(); });
    }
    [this.voice, this.paused] = voices;
    this.body = [this.before, this.other, this.inside, this.problem, h('p', { className: 'note' }, 'Friends in the ride see your name, whom you ride as, where you are, your speed and your watts. Your browsers talk to each other directly, so their computers learn your internet address. ', privacy)];
    this.name.value = keptName() || me()?.name || '';
    this.draw();
  }

  /** Somebody has opened a link and not joined yet. */
  get waiting() { return !!this.invited && !this.now && !invite()?.in; }

  show(now: Together | null) {
    this.invited = now ? null : invite()?.ride ?? null;
    this.now = now;
    this.draw();
  }

  private draw() {
    const { now, invited } = this;
    this.before.hidden = !!now;
    this.other.hidden = !!now || !!invited;
    this.inside.hidden = !now;
    // Right before the next step: joining, or once they are in, below the others.
    const next = now ? this.leave : this.main;
    if (this.voice.nextElementSibling !== next) next.before(this.who, this.voice);
    this.paused.hidden = !now;
    this.fresh.hidden = !invited;
    this.again.hidden = !!invited || !lastRide();
    this.again.disabled = this.busy;
    put(this.lead, invited ? 'You are invited to a ride with friends.' : 'Ride on the same road at the same time, everybody at home on their own trainer. You see each other, sit on each other’s wheel, overtake and wave.');
    put(this.main, this.busy ? 'One moment…' : invited ? 'Join the ride' : 'Make a ride');
    this.main.disabled = this.busy;
    if (now) {
      const link = linkTo(now.ride), all = now.friends;
      if (this.link.value !== link) { this.link.value = link; this.problem.textContent = ''; }
      if (!this.copied) put(this.share, TOUCH && 'share' in navigator ? 'Share the link' : 'Copy the link');
      this.rows(this.list, all, doing);
      put(this.say, now.trouble ?? (!all.length ? 'Nobody else is here yet. The link stays yours: it works for a week after anybody last used it.' : now.beside ? `${now.beside} is on the road. Start, and you ride beside them.` : 'Start whenever you like. Whoever starts later can come out beside you.'));
    }
    this.talk();
    this.ride();
    this.changed(now, !!invited);
  }

  private buildMic() {
    const b = h('button', { type: 'button', className: 'mic', hidden: true }, icon('mic'), h('span')), down = () => this.actions.talk(true), up = () => this.actions.talk(false), key = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
    b.firstElementChild!.append(svg('path', { class: 'crossed', d: 'M4.5 4l15 16' }));
    // The finger may slide off; only lifting it counts.
    b.addEventListener('pointerdown', (e) => { if (e.button) return; b.setPointerCapture(e.pointerId); down(); });
    b.addEventListener('lostpointercapture', () => { up(); b.blur(); });
    b.addEventListener('keydown', (e) => { if (!key(e)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) down(); });
    b.addEventListener('keyup', (e) => { if (key(e)) up(); });
    b.addEventListener('blur', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }

  /** The choice of the voice chat, and the microphone button. */
  private talk() {
    const { now, mic } = this, v: VoiceNow = now?.voice ?? { how: keptTalk(), mic: 'off', problem: null, deaf: false }, on = !!now && speaks(v.how);
    if (mic.hidden === on) mic.hidden = !on;
    for (const el of [this.voice, this.paused]) {
      for (const input of el.querySelectorAll('input')) if (input.value === v.how && !input.checked) input.checked = true;
      put(el.querySelector('.note')!, aboutTalk(v, now?.friends ?? [], !!now));
      put(el.querySelector('.problem')!, v.problem ?? '');
    }
    if (mic.dataset.mic === v.mic) return;
    mic.dataset.mic = v.mic;
    put(mic.querySelector('span')!, MIC[v.mic]);
    mic.title = v.how === 'push' ? 'Hold to talk to your friends' : v.mic === 'live' ? 'Mute your microphone' : 'Let your friends hear you';
  }

  private rows(list: HTMLElement, friends: FriendRow[], what: (f: FriendRow) => string) {
    while (list.children.length > friends.length) list.lastElementChild!.remove();
    while (list.children.length < friends.length) list.append(h('li', {}, h('b'), h('span')));
    friends.forEach((f, i) => { const li = list.children[i]!; put(li.children[0] as HTMLElement, f.name); put(li.children[1] as HTMLElement, what(f)); li.className = f.talks ? `${f.state} talks` : f.state; });
  }

  /** The list beside the map, and the dots on it. */
  private ride() {
    const all = this.now?.friends ?? [], far = (f: FriendRow) => (f.talks ? -1 : f.gap === null ? 1e6 : Math.abs(f.gap)), chosen = new Set([...all].sort((a, b) => far(a) - far(b)).slice(0, LINES));
    this.beside.hidden = !all.length;
    this.rows(this.beside, all.filter((f) => chosen.has(f)), short);
    for (const [id, pair] of this.dots) if (!all.some((f) => f.id === id)) { for (const m of pair) m.el.remove(); this.dots.delete(id); }
    for (const f of all) {
      let pair = this.dots.get(f.id);
      if (!pair) { this.dots.set(f.id, (pair = [new Marker('mate'), new Marker('mate')])); pair.forEach((m, i) => this.boxes[i]!.prepend(m.el)); }
      for (const m of pair) m.show(f.s !== null);
      if (f.s !== null) this.move(f.s, pair);
    }
  }

  /** Names over heads. Whoever is nearest has theirs right there; one that would cover it goes a storey higher. */
  over(signs: Sign[]) {
    for (const n of this.names.values()) n.seen = false;
    const taken: Box[] = [];
    for (const { id, name, x, y, clear, talks } of signs.sort((a, b) => a.far - b.far)) {
      let n = this.names.get(id);
      if (!n) { n = { el: h('span'), seen: true, wide: 0, tall: 0, talks: false }; this.names.set(id, n); this.signs.append(n.el); }
      n.seen = true;
      if (n.el.hidden) n.el.hidden = false;
      if (n.el.textContent !== name || n.talks !== talks) { n.el.textContent = name; n.el.classList.toggle('talks', (n.talks = talks)); n.wide = n.el.offsetWidth; n.tall = n.el.offsetHeight; }
      const box: Box = [x - n.wide / 2 - 2, y - n.tall - 1, x + n.wide / 2 + 2, y + 1];
      for (let hit; (hit = taken.find((t) => meet(t, box)));) { box[1] = hit[1] - n.tall - 3; box[3] = hit[1] - 1; }
      taken.push(box);
      n.el.style.transform = `translate(${(box[0] + 2).toFixed(1)}px, ${(box[1] + 1).toFixed(1)}px)`;
      n.el.style.opacity = clear.toFixed(2);
    }
    for (const n of this.names.values()) if (!n.seen && !n.el.hidden) n.el.hidden = true;
  }

  private typed() {
    const ride = codeIn(this.code.value);
    if (!ride) { this.problem.textContent = 'A code has six letters and digits. You can also paste the whole link.'; this.code.focus(); return; }
    void this.join(ride);
  }

  private async join(ride: string | null) {
    const name = this.name.value.trim();
    if (!name) { this.problem.textContent = 'Type your name first.'; this.name.focus(); return; }
    if (this.busy) return;
    this.problem.textContent = '';
    this.busy = true;
    this.draw();
    try {
      await this.actions.joinFriends(ride, name);
      this.code.value = '';
      // They have just seen what they chose, so now the microphone may open.
      const how = keptTalk();
      if (speaks(how)) this.actions.chooseTalk(how);
    } catch (e) { this.problem.textContent = message(e, 'That did not work. Try again.'); if (ride === this.invited && !invite()) this.invited = null; }
    this.busy = false;
    this.draw();
  }

  private copied = 0;
  private async pass() {
    const url = this.link.value;
    if (TOUCH && 'share' in navigator) { navigator.share({ title: MAP.name, text: MAP.finish === undefined ? `Ride the ${MAP.short} loop with me` : `Ride ${MAP.name} with me`, url }).catch(() => { /* they changed their mind */ }); return; }
    try { await navigator.clipboard.writeText(url); } catch { this.link.focus(); this.link.select(); return; }
    put(this.share, 'Copied');
    clearTimeout(this.copied);
    this.copied = window.setTimeout(() => { this.copied = 0; this.draw(); }, 1800);
  }
}
