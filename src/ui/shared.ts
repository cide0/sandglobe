import { drawThumb } from '../render/thumb';
import { decodeShare } from '../share/link';
import { createGrid, type Grid } from '../sim/grid';
import { decodeGlobe } from '../sim/snapshot';
import { Rng } from '../util/rng';
import { createSheet, el, type Sheet } from './dialog';

/** What the shared-globe sheet asks of the rest of the app. */
export interface SharedGlobeActions {
  /** True if the globe has anything in it (then opening a shared one replaces it). */
  hasContents(): boolean;
  /** True in Discovery mode (a note says what unlocks). */
  discovery(): boolean;
  /** Replaces the globe with the snapshot (already checked) and saves it. */
  load(snapshot: Uint8Array): Promise<void>;
}

/**
 * The sheet a share link or .sandglobe file opens: it checks the globe, shows a
 * picture of it, and asks before replacing the player's own globe.
 */
export class SharedGlobeSheet {
  private readonly sheet: Sheet;
  private readonly thumb: HTMLElement;
  private readonly text: HTMLElement;
  private readonly note: HTMLElement;
  private readonly status: HTMLElement;
  private readonly openButton: HTMLButtonElement;
  private readonly keepButton: HTMLButtonElement;
  /** A grid to check shared globes in, made the first time one arrives. */
  private scratch: Grid | null = null;
  private pending: Uint8Array | null = null;

  constructor(
    private readonly size: number,
    private readonly actions: SharedGlobeActions,
  ) {
    this.sheet = createSheet('shared', 'Shared globe');
    this.thumb = el('span', 'scene-thumb shared-thumb');
    this.text = el('p', 'shared-text');
    this.note = el('p', 'shared-note');
    this.status = el('p', 'menu-status');
    this.status.setAttribute('aria-live', 'polite');
    this.openButton = el('button', 'wide', 'Open it');
    this.openButton.type = 'button';
    this.openButton.addEventListener('click', () => void this.apply());
    this.keepButton = el('button', 'wide', 'Keep mine');
    this.keepButton.type = 'button';
    this.keepButton.addEventListener('click', () => this.sheet.close());
    const buttons = el('div', 'menu-buttons');
    buttons.append(this.openButton, this.keepButton);
    this.sheet.body.append(this.thumb, this.text, this.note, buttons, this.status);
    this.sheet.dialog.addEventListener('close', () => (this.pending = null));
  }

  /** Opens the sheet for a share link, its hash or a .sandglobe file's text. */
  async show(input: string): Promise<void> {
    this.pending = null;
    this.thumb.replaceChildren();
    this.text.textContent = 'Unpacking…';
    this.note.textContent = '';
    this.status.textContent = '';
    this.status.classList.remove('error');
    this.openButton.disabled = true;
    this.openButton.hidden = false;
    this.keepButton.textContent = 'Keep mine';
    this.sheet.open();

    const r = await decodeShare(input);
    const grid = (this.scratch ??= createGrid(this.size));
    if (!r.ok || !decodeGlobe(grid, r.snapshot, new Rng(1))) {
      this.text.textContent = '';
      this.status.textContent = r.ok
        ? 'This globe could not be opened: it is damaged, or from a newer Sandglobe (reload to update).'
        : r.error;
      this.status.classList.add('error');
      this.openButton.hidden = true;
      this.keepButton.textContent = 'Close';
      return;
    }
    this.pending = r.snapshot;
    this.thumb.replaceChildren(drawThumb(grid));
    this.text.textContent = this.actions.hasContents()
      ? 'Someone shared this globe with you. Opening it replaces what is in your globe now.'
      : 'Someone shared this globe with you.';
    this.note.textContent = this.actions.discovery()
      ? 'Anything in it you haven’t discovered stays locked in your palette, but whatever you make in it counts.'
      : '';
    this.openButton.disabled = false;
    this.openButton.focus();
  }

  private async apply(): Promise<void> {
    const snapshot = this.pending;
    if (!snapshot) return;
    this.openButton.disabled = true;
    await this.actions.load(snapshot);
    this.sheet.close();
  }
}
