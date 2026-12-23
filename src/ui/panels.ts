/** The bar of buttons in the corner. Each opens one card below it, and only one is open at a time. */
import { h, icon, type Child, type Icon } from './dom';

export interface Tool { button: HTMLButtonElement; label: HTMLElement; panel: HTMLElement; dot: HTMLElement }

export class Panels {
  readonly bar = h('div', { className: 'card bar', attrs: { role: 'toolbar', 'aria-label': 'Ride options' } });
  readonly stack = h('div', { className: 'stack' });
  private readonly tools = new Map<string, Tool>();
  private open: string | null = null;
  /** Called when a card opens or closes, because the map then has more or less room. */
  onChange = () => {};

  add(name: string, image: Icon, title: string, ...body: Child[]): Tool {
    const label = h('span', {}, title), dot = h('i', { className: 'dot', hidden: true }), id = `panel-${name}`;
    const button = h('button', { type: 'button', title, attrs: { 'aria-expanded': 'false', 'aria-controls': id }, onclick: () => this.toggle(name) }, icon(image), label, dot);
    const close = h('button', { type: 'button', className: 'round', title: 'Close', attrs: { 'aria-label': `Close ${title.toLowerCase()}` }, onclick: () => this.close(true) }, icon('close'));
    const panel = h('section', { id, className: 'card panel', hidden: true, attrs: { 'aria-label': title } }, h('header', {}, icon(image), h('h2', {}, title), close), h('div', { className: 'body' }, ...body));
    this.bar.append(button);
    this.stack.append(panel);
    const tool = { button, label, panel, dot };
    this.tools.set(name, tool);
    return tool;
  }

  get isOpen() { return this.open !== null; }

  show(name: string) { if (this.open !== name) this.toggle(name); }

  toggle(name: string) {
    const next = this.open === name ? null : name;
    this.open = next;
    for (const [k, t] of this.tools) { t.panel.hidden = k !== next; t.button.setAttribute('aria-expanded', String(k === next)); }
    if (next) { this.stack.scrollTop = 0; this.tools.get(next)!.panel.querySelector<HTMLElement>('.body :is(button, input):not(:disabled)')?.focus({ preventScroll: true }); }
    this.onChange();
  }

  /** `back` puts the focus on the button that opened the card. */
  close(back = false) {
    const was = this.open;
    if (!was) return;
    this.toggle(was);
    if (back) this.tools.get(was)!.button.focus({ preventScroll: true });
  }
}
