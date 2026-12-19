import type { Progress } from '../progress/progress';
import { DISCOVERIES, isMakeable, isPlayable, type Discovery } from '../progress/recipes';
import { createSheet, el, type Sheet } from './dialog';
import { colorSwatch, lockedSwatch, materialSwatch } from './icons';

const TIER_NAMES = ['The starting six', 'Tier 1', 'Tier 2', 'Tier 3', 'Tier 4', 'Tier 5', 'Tier 6'];

/** A swatch for a discovery: its material's, or its own colours if the globe cannot make it yet. */
export function discoverySwatch(d: Discovery): Element {
  return d.material !== undefined
    ? materialSwatch(d.material)
    : colorSwatch(d.colors, DISCOVERIES.indexOf(d));
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * The Discovery book: everything found, with a description, the recipe that found it
 * and the date; everything not yet found as a "?" with its hint, grouped by tier.
 */
export class Book {
  private readonly sheet: Sheet;

  constructor(
    private readonly progress: Progress,
    /** The hint text to show for a locked item (riddle, plus a clue after a while). */
    private readonly hintFor: (d: Discovery) => string,
  ) {
    this.sheet = createSheet('book', 'Discovery book');
  }

  open(): void {
    const p = this.progress;
    const body = this.sheet.body;
    const summary = el('p', 'book-count', `${p.count} of ${p.total} discovered`);
    const list: HTMLElement[] = [summary];
    for (let tier = 0; tier < TIER_NAMES.length; tier++) {
      const items = DISCOVERIES.filter((d) => d.tier === tier);
      if (items.length === 0) continue;
      const found = items.filter((d) => p.has(d.key)).length;
      const section = el('section', 'book-tier');
      section.append(el('h3', '', `${TIER_NAMES[tier]} · ${found}/${items.length}`));
      const ul = el('ul');
      for (const d of items) ul.append(this.entry(d));
      section.append(ul);
      list.push(section);
    }
    body.replaceChildren(...list);
    body.scrollTop = 0;
    this.sheet.open();
  }

  private entry(d: Discovery): HTMLElement {
    const li = el('li', 'book-entry');
    const text = el('div', 'book-text');
    if (this.progress.has(d.key)) {
      li.append(discoverySwatch(d));
      text.append(el('strong', '', d.name), el('p', '', d.description));
      if (d.tier > 0) text.append(el('p', 'book-recipe', `Found by: ${d.recipe}`));
      const date = this.progress.dateOf(d.key);
      if (date && d.tier > 0) text.append(el('p', 'book-date', formatDate(date)));
      if (!isPlayable(d)) text.append(el('p', 'book-soon', 'Joins the globe in a later update.'));
    } else {
      li.classList.add('locked');
      li.append(lockedSwatch());
      text.append(el('strong', '', '???'), el('p', 'book-hint', this.hintFor(d)));
      if (!isMakeable(d))
        text.append(el('p', 'book-soon', 'Can’t be made yet: coming in a later update.'));
    }
    li.append(text);
    return li;
  }
}
