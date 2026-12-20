import type { Slot } from '../progress/palette';
import type { Mode } from '../progress/save';
import { MATERIALS } from '../sim/materials';
import {
  bookIcon,
  brushIcon,
  clearIcon,
  eraserIcon,
  lockedSwatch,
  materialSwatch,
  menuIcon,
  motionIcon,
  resetIcon,
  scenesIcon,
  searchIcon,
} from './icons';
import { matchesSearch } from './search';
import { BRUSH_SIZES, type ToolState } from './tools';

export function label(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function button(className: string, text: string, ariaLabel = text): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', ariaLabel);
  const span = document.createElement('span');
  span.className = 'label';
  span.textContent = text;
  b.append(span);
  return b;
}

/** What the toolbar asks of the rest of the app. */
export interface ToolbarActions {
  clear(): void;
  /** Keyboard: a short shake. */
  shake(): void;
  /** Keyboard: turn the globe by this many radians (clockwise positive). */
  turn(radians: number): void;
  /** The Reset button and ↑: stand the globe upright again. */
  upright(): void;
  /** Turns phone motion on or off; resolves to whether it is now on. Absent where unsupported. */
  motion?: (on: boolean) => Promise<boolean>;
  /** A material swatch was picked (its "new" dot can go). */
  picked(material: number): void;
  /** A locked "?" slot was tapped. */
  locked(key: string, slot: HTMLElement): void;
  /** The Discovery / Sandbox switch. */
  mode(mode: Mode): void;
  /** Opens the Discovery book. */
  book(): void;
  /** Opens the menu (share, backup, restore, reset). */
  menu(): void;
  /** Opens the scene picker. */
  scenes(): void;
}

/** One arrow-key press turns the globe by this much (15°). */
const TURN_KEY_STEP = Math.PI / 12;

/**
 * The toolbar: the Discovery / Sandbox switch and the menu on a row of their own; a
 * tool row with brush size, eraser, Clear, Reset (stand the globe upright)
 * and (on phones) the Motion switch; a row with the material search, Scenes and the
 * Discovery book (with the count found); then the material swatches and locked "?"
 * slots, the only part that scrolls. In landscape the two button rows flow together
 * in one grid.
 * The current material (large, with its name) floats over the top of the globe.
 * Shaking and turning are done on the globe itself.
 * It edits the shared ToolState; the pointer reads it.
 */
export class Toolbar {
  /** The palette's slots and their buttons, in order. */
  private slots: Slot[] = [];
  private slotButtons: HTMLButtonElement[] = [];
  private readonly palette: HTMLElement;
  private readonly search: HTMLInputElement;
  /** Shown in the palette when the search finds nothing. */
  private readonly noMatch: HTMLElement;
  private readonly modeButtons: Record<Mode, HTMLButtonElement>;
  private readonly bookButton: HTMLButtonElement;
  private readonly eraser: HTMLButtonElement;
  private readonly brush: HTMLButtonElement;
  private readonly current: HTMLElement;
  private readonly motionButton: HTMLButtonElement | null = null;

  /**
   * @param parent where the toolbar goes
   * @param stage the globe's stage, over whose top the current material is shown
   */
  constructor(
    parent: HTMLElement,
    stage: HTMLElement,
    private readonly tools: ToolState,
    private readonly actions: ToolbarActions,
  ) {
    const bar = document.createElement('nav');
    bar.id = 'toolbar';
    bar.setAttribute('aria-label', 'Tools');

    const modes = document.createElement('div');
    modes.className = 'modes';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Mode');
    const discovery = button('tool mode', 'Discovery', 'Discovery mode');
    const sandbox = button('tool mode', 'Sandbox', 'Sandbox mode: every material');
    discovery.addEventListener('click', () => actions.mode('discovery'));
    sandbox.addEventListener('click', () => actions.mode('sandbox'));
    modes.append(discovery, sandbox);
    this.modeButtons = { discovery, sandbox };
    this.bookButton = button('tool', '0/0', 'Discovery book');
    this.bookButton.prepend(bookIcon());
    this.bookButton.addEventListener('click', () => actions.book());
    const menu = button('tool menu', 'Menu', 'Menu: share, backup, restore and reset');
    menu.prepend(menuIcon());
    menu.addEventListener('click', () => actions.menu());
    // The menu sits beside the switch, outside its "Mode" group.
    const modeRow = document.createElement('div');
    modeRow.className = 'mode-row';
    modeRow.append(modes, menu);

    // The search box filters the palette by name as you type.
    const find = document.createElement('label');
    find.className = 'search';
    this.search = document.createElement('input');
    this.search.type = 'search';
    this.search.placeholder = 'Search';
    this.search.setAttribute('aria-label', 'Search materials (/)');
    this.search.autocomplete = 'off';
    this.search.spellcheck = false;
    this.search.setAttribute('autocapitalize', 'off');
    this.search.enterKeyHint = 'go';
    this.search.addEventListener('input', () => this.filter());
    this.search.addEventListener('keydown', this.onSearchKey);
    find.append(searchIcon(), this.search);

    const scenes = button(
      'tool',
      'Scenes',
      'Scenes: start from a forest, a house, a beach, a volcano or winter',
    );
    scenes.prepend(scenesIcon());
    scenes.addEventListener('click', () => actions.scenes());

    const searchRow = document.createElement('div');
    searchRow.className = 'search-row';
    searchRow.append(find, scenes, this.bookButton);

    this.palette = document.createElement('div');
    const palette = this.palette;
    palette.className = 'palette';
    palette.setAttribute('role', 'group');
    palette.setAttribute('aria-label', 'Materials');
    this.noMatch = document.createElement('p');
    this.noMatch.className = 'no-match';
    this.noMatch.textContent = 'Nothing found';

    const row = document.createElement('div');
    row.className = 'tool-row';

    this.current = document.createElement('div');
    this.current.className = 'current';
    this.current.setAttribute('aria-live', 'polite');

    this.brush = button('tool', 'Size');
    this.brush.addEventListener('click', () => this.cycleBrush());

    this.eraser = button('tool', 'Erase', 'Eraser (E)');
    this.eraser.prepend(eraserIcon());
    this.eraser.addEventListener('click', () => this.setErasing(!this.tools.erasing));

    const clear = button('tool', 'Clear', 'Clear the globe');
    clear.prepend(clearIcon());
    clear.addEventListener('click', () => actions.clear());

    const reset = button('tool', 'Reset', 'Turn the globe upright (↑)');
    reset.prepend(resetIcon());
    reset.addEventListener('click', () => actions.upright());

    row.append(this.brush, this.eraser, clear, reset);
    if (actions.motion) {
      const motion = button('tool', 'Motion', 'Shake and tilt with the phone');
      motion.prepend(motionIcon());
      motion.setAttribute('aria-pressed', 'false');
      motion.addEventListener('click', () => void this.toggleMotion());
      this.motionButton = motion;
      row.append(motion);
    }

    const controls = document.createElement('div');
    controls.className = 'controls';
    controls.append(row, searchRow);
    bar.append(modeRow, controls, palette);
    parent.append(bar);
    stage.append(this.current);

    window.addEventListener('keydown', this.onKey);
    this.refresh();
  }

  /**
   * Rebuilds the palette from its slots, and shows the mode and the count found.
   * If the current material is no longer in the palette, the first one is picked.
   */
  setPalette(slots: Slot[], mode: Mode, found: number, total: number): void {
    this.slots = slots;
    this.slotButtons = [];
    let n = 0;
    for (const slot of slots) {
      let b: HTMLButtonElement;
      if (slot.kind === 'material') {
        const name = label(MATERIALS[slot.material].name);
        n++;
        b = button('tool material', name, n <= 9 ? `${name} (${n})` : name);
        b.prepend(materialSwatch(slot.material));
        b.classList.toggle('fresh', slot.fresh);
        b.addEventListener('click', () => this.select(slot.material));
      } else {
        b = button('tool material locked', '?', 'Not discovered yet: tap for a hint');
        b.prepend(lockedSwatch());
        b.addEventListener('click', () => this.actions.locked(slot.key, b));
      }
      b.dataset.key = slot.key;
      this.slotButtons.push(b);
    }
    this.palette.replaceChildren(...this.slotButtons, this.noMatch);
    this.filter(false);
    for (const m of ['discovery', 'sandbox'] as const) {
      this.modeButtons[m].setAttribute('aria-pressed', String(m === mode));
    }
    this.bookButton.querySelector('.label')!.textContent = `${found}/${total}`;
    this.bookButton.setAttribute('aria-label', `Discovery book: ${found} of ${total} found`);
    const materials = slots.filter((s) => s.kind === 'material');
    if (materials.length > 0 && !materials.some((s) => s.material === this.tools.material)) {
      this.tools.material = materials[0].material;
    }
    this.refresh();
  }

  /** The palette button for a discovery key, scrolled into view in the palette. */
  revealSlot(key: string): HTMLButtonElement | undefined {
    const b = this.slotButtons.find((x) => x.dataset.key === key);
    if (!b) return undefined;
    if (b.hidden) this.clearSearch();
    // Scroll only the palette (scrollIntoView could also shift the clipped page).
    const p = this.palette;
    const left = b.offsetLeft - p.offsetLeft;
    if (left < p.scrollLeft || left + b.offsetWidth > p.scrollLeft + p.clientWidth) {
      p.scrollLeft = left - (p.clientWidth - b.offsetWidth) / 2;
    }
    const top = b.offsetTop - p.offsetTop;
    if (top < p.scrollTop || top + b.offsetHeight > p.scrollTop + p.clientHeight) {
      p.scrollTop = top - (p.clientHeight - b.offsetHeight) / 2;
    }
    return b;
  }

  /** The little hop the palette does when something new joins it. */
  bounce(key: string): void {
    const b = this.slotButtons.find((x) => x.dataset.key === key);
    for (const el of [this.palette, b]) {
      if (!el) continue;
      el.classList.remove('bounce');
      void el.offsetWidth; // restart the animation
      el.classList.add('bounce');
    }
  }

  select(material: number): void {
    this.tools.material = material;
    this.tools.erasing = false;
    const i = this.slots.findIndex((s) => s.kind === 'material' && s.material === material);
    const slot = this.slots[i];
    if (slot?.kind === 'material' && slot.fresh) {
      slot.fresh = false;
      this.slotButtons[i].classList.remove('fresh');
    }
    this.actions.picked(material);
    this.refresh();
  }

  setErasing(on: boolean): void {
    this.tools.erasing = on;
    this.refresh();
  }

  /** The next brush size, back to the smallest after the largest (the Size button). */
  cycleBrush(): void {
    this.setBrush((this.tools.brushIndex + 1) % BRUSH_SIZES.length);
  }

  setBrush(index: number): void {
    this.tools.brushIndex = Math.max(0, Math.min(BRUSH_SIZES.length - 1, index));
    this.refresh();
  }

  /**
   * Shows only the swatches whose name matches the search; locked "?" slots hide
   * while searching. Typing scrolls the palette back to its start.
   */
  private filter(scroll = true): void {
    const query = this.search.value;
    const searching = query.trim() !== '';
    let shown = 0;
    this.slots.forEach((slot, n) => {
      const visible =
        !searching ||
        (slot.kind === 'material' && matchesSearch(label(MATERIALS[slot.material].name), query));
      this.slotButtons[n].hidden = !visible;
      if (visible) shown++;
    });
    this.noMatch.hidden = shown > 0;
    if (scroll) {
      this.palette.scrollLeft = 0;
      this.palette.scrollTop = 0;
    }
  }

  private clearSearch(): void {
    if (this.search.value === '') return;
    this.search.value = '';
    this.filter(false);
  }

  /** Enter picks the first match; Escape empties the box. Both close the keyboard. */
  private readonly onSearchKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const n = this.slotButtons.findIndex((b) => !b.hidden);
      const slot = this.slots[n];
      if (this.search.value.trim() !== '' && slot?.kind === 'material') {
        this.select(slot.material);
        this.search.blur();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.clearSearch();
      this.search.blur();
    }
  };

  private async toggleMotion(): Promise<void> {
    const button = this.motionButton;
    if (!button || !this.actions.motion) return;
    const on = await this.actions.motion(button.getAttribute('aria-pressed') !== 'true');
    button.setAttribute('aria-pressed', String(on));
  }

  private refresh(): void {
    const { material, erasing, brushIndex } = this.tools;
    this.slots.forEach((slot, n) => {
      if (slot.kind !== 'material') return;
      this.slotButtons[n].setAttribute(
        'aria-pressed',
        String(!erasing && slot.material === material),
      );
    });
    this.eraser.setAttribute('aria-pressed', String(erasing));

    const size = BRUSH_SIZES[brushIndex];
    this.brush.querySelector('svg')?.remove();
    this.brush.prepend(brushIcon(brushIndex));
    this.brush.setAttribute('aria-label', `Brush size ${size}, tap for the next size`);

    const name = erasing ? 'Eraser' : label(MATERIALS[material].name);
    this.current.replaceChildren(
      erasing ? eraserIcon() : materialSwatch(material),
      Object.assign(document.createElement('span'), { className: 'name', textContent: name }),
    );
  }

  /**
   * Desktop shortcuts: / searches, 1–9 pick a material, E toggles the eraser, [ and ] change the
   * brush, Space shakes, ← and → turn the globe, ↑ stands it upright.
   */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Not while typing a backup code, or while the book or menu is open.
    if (e.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    if (e.key === ' ') {
      e.preventDefault(); // don't also press the focused button
      if (!e.repeat) this.actions.shake();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      this.actions.turn(e.key === 'ArrowLeft' ? -TURN_KEY_STEP : TURN_KEY_STEP);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.actions.upright();
    } else if (e.key === '/') {
      e.preventDefault(); // don't type the slash into the box
      this.search.focus();
      this.search.select();
    } else if (e.key >= '1' && e.key <= '9') {
      const slot = this.slots.filter((s) => s.kind === 'material')[Number(e.key) - 1];
      if (slot?.kind === 'material') this.select(slot.material);
    } else if (e.key === 'e' || e.key === 'E') {
      this.setErasing(!this.tools.erasing);
    } else if (e.key === '[') {
      this.setBrush(this.tools.brushIndex - 1);
    } else if (e.key === ']') {
      this.setBrush(this.tools.brushIndex + 1);
    }
  };
}
