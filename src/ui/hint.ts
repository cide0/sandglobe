import { el } from './dialog';
import { lockedSwatch } from './icons';

/** How long a hint stays up on its own. */
const SHOW_MS = 7000;

/**
 * A small bubble above the toolbar with the hint for a locked slot. Any tap elsewhere,
 * or a few seconds, closes it.
 */
export class HintBubble {
  private readonly box: HTMLElement;
  private readonly text: HTMLElement;
  private readonly extra: HTMLElement;
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.box = el('div', 'hint');
    this.box.setAttribute('role', 'status');
    this.box.hidden = true;
    const body = el('div', 'hint-text');
    this.text = el('p');
    this.extra = el('p', 'hint-extra');
    body.append(el('strong', '', 'Not discovered yet'), this.text, this.extra);
    this.box.append(lockedSwatch(), body);
    parent.append(this.box);
    document.addEventListener('pointerdown', (e) => {
      if (!this.box.hidden && !(e.target as Element).closest?.('.hint, .locked')) this.hide();
    });
  }

  /** Shows the hint just above `anchor` (the slot that was tapped). */
  show(anchor: HTMLElement, hint: string, extra = ''): void {
    this.text.textContent = hint;
    this.extra.textContent = extra;
    this.extra.hidden = !extra;
    this.box.hidden = false;
    const a = anchor.getBoundingClientRect();
    const w = this.box.offsetWidth;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, a.left + a.width / 2 - w / 2));
    this.box.style.left = `${left}px`;
    this.box.style.top = `${Math.max(8, a.top - this.box.offsetHeight - 8)}px`;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), SHOW_MS);
  }

  hide(): void {
    this.box.hidden = true;
    clearTimeout(this.timer);
  }
}
