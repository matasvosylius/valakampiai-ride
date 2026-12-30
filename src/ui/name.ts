/** What the leaderboard calls the rider. A card asks for it on the screen after a ride, and another one under Leaderboard changes it at any time. */
import { me, nameMe } from '../board/client';
import { keptName } from '../friends/invite';
import { h, message } from './dom';

/** The shortest name the list takes. */
const FEWEST = 2;

export class NameCard {
  private readonly line = h('p', { className: 'said', attrs: { role: 'status' } });
  private readonly ask = h('p', { className: 'ask' }, 'What’s your name?');
  private readonly input = h('input', { type: 'text', maxLength: 20, spellcheck: false, attrs: { autocomplete: 'nickname', 'aria-label': 'Your name on the list' }, oninput: () => this.ready() });
  private readonly save = h('button', { type: 'submit', className: 'primary' }, 'Save');
  private readonly other = h('button', { type: 'button', className: 'quiet', onclick: () => this.turn() });
  private readonly row = h('div', { className: 'answer' }, h('span', { className: 'field' }, h('span', { className: 'box' }, this.input)), this.save, this.other);
  private readonly note = h('p', { className: 'note' }, 'Everybody sees it. You can change it later.');
  private readonly problem = h('p', { className: 'problem', attrs: { role: 'alert' } });
  readonly el = h('form', { className: 'naming', hidden: true, onsubmit: (e) => { e.preventDefault(); void this.send(); } }, this.line, this.ask, this.row, this.note, this.problem);
  /** After a ride: they don't want to say, and the name they have just given. */
  private skipped = false;
  private said: string | null = null;
  /** Under Leaderboard: they are changing the name they have. */
  private changing = false;
  private busy = false;

  /** `after`: the card on the screen after a ride, which goes away. `named` hears the new name as the list has it. */
  constructor(private readonly after: boolean, private readonly named: (name: string) => void) { this.begin(); }

  /** Another ride has ended, or the start page is back. */
  begin() { this.skipped = this.changing = false; this.said = null; this.problem.textContent = ''; this.input.value = keptName(); }

  /** `on`: there is a list, and this is the moment for the card. Nobody is asked before they are on the list, because there would be nothing to put the name to. */
  show(on: boolean) {
    const m = me(), name = m?.name ?? '', asks = !name || this.changing;
    this.el.hidden = !on || !m?.who || (this.after && this.said === null && (this.skipped || !!name));
    if (this.el.hidden || this.busy) return;
    if (this.said !== null) this.tell('The list calls you ', this.said, ' now.');
    else { const called = name || (m?.called ?? 'a number'); this.tell('You’re on the list as ', called, called.endsWith('.') ? '' : '.'); }
    this.ask.hidden = !!name;
    this.input.parentElement!.parentElement!.hidden = this.save.hidden = this.note.hidden = !asks;
    this.other.hidden = this.after ? !asks : !name;
    this.row.hidden = !asks && this.other.hidden;
    this.other.textContent = this.after ? 'Skip' : this.changing ? 'Cancel' : 'Change name';
    this.ready();
  }

  /** Only when it changes, or a screen reader says it again with every look at the list. */
  private tell(before: string, name = '', then = '') {
    if (this.line.textContent !== before + name + then) this.line.replaceChildren(before, h('b', {}, name), then);
  }

  private ready() { this.save.disabled = this.busy || this.input.value.trim().length < FEWEST; }

  /** Skip, or begin and stop changing the name. */
  private turn() {
    this.problem.textContent = '';
    if (this.after) { this.skipped = true; this.show(true); return; }
    this.changing = !this.changing;
    this.input.value = this.changing ? me()?.name ?? '' : '';
    this.show(true);
    if (this.changing) this.input.select(); else this.other.focus();
  }

  private async send() {
    if (this.save.disabled) return;
    this.problem.textContent = '';
    this.busy = true;
    this.save.textContent = 'Saving…';
    this.ready();
    try {
      const name = await nameMe(this.input.value.trim());
      this.busy = this.changing = false;
      if (this.after) this.said = name;
      this.named(name);
      // The button they pressed is gone.
      if (!this.after) this.other.focus();
    } catch (e) {
      this.busy = false;
      this.problem.textContent = message(e, 'Your name could not be saved. Try again.');
    }
    this.save.textContent = 'Save';
    this.ready();
  }
}
