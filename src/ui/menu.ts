import { decodeBackup, encodeBackup, type Backup } from '../progress/backup';
import type { Progress } from '../progress/progress';
import { DISCOVERY_INDEX, DISCOVERIES } from '../progress/recipes';
import { today } from '../progress/save';
import {
  encodeShare,
  FILE_EXTENSION,
  findShare,
  LONG_LINK,
  shareFileName,
  shareUrl,
} from '../share/link';
import { copyText, downloadFile } from './clipboard';
import { createSheet, el, type Sheet } from './dialog';

/** What the menu asks of the rest of the app. */
export interface MenuActions {
  /** Discoveries were restored or reset: refresh the palette. */
  changed(): void;
  /** Progress was reset: empty the Discovery globe. */
  wasReset(): void;
  /** The globe as it is now (sim/snapshot.ts). */
  snapshot(): Uint8Array;
  /** Opens a shared globe from a link or a .sandglobe file's text (it asks first). */
  openGlobe(text: string): void;
}

/** How long Reset progress waits for its second tap. */
const CONFIRM_MS = 4000;

function names(keys: string[]): string {
  return keys.map((k) => DISCOVERIES[DISCOVERY_INDEX.get(k)!].name).join(', ');
}

/**
 * The menu: share this globe (as a link, or a .sandglobe file, and open such a file),
 * the backup code (copy it, or share it as a restore link), Restore from a code or
 * link (checked, previewed, then merged: restoring never removes anything), and Reset
 * progress (two taps). Shows a note when progress is not being kept.
 */
export class Menu {
  private readonly sheet: Sheet;
  private readonly code: HTMLElement;
  private readonly shareStatus: HTMLElement;
  private readonly fileInput: HTMLInputElement;
  private readonly backupStatus: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly restoreStatus: HTMLElement;
  private readonly restoreButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly note: HTMLElement;
  /** The checked code waiting for the Restore tap. */
  private pending: Backup | null = null;
  /** A globe link typed into the restore box, waiting for the Open globe tap. */
  private pendingGlobe: string | null = null;
  private resetTimer = 0;

  constructor(
    private readonly progress: Progress,
    private readonly actions: MenuActions,
  ) {
    this.sheet = createSheet('menu', 'Menu');
    const body = this.sheet.body;

    this.note = el('p', 'menu-note');

    const shareGlobe = el('section', 'menu-section');
    shareGlobe.append(
      el('h3', '', 'Share this globe'),
      el(
        'p',
        '',
        'Send the whole globe, with its plants and animals, as a link. Whoever opens it can shake it, burn it and play with it.',
      ),
    );
    const shareButton = el('button', 'wide', 'Share globe');
    shareButton.type = 'button';
    shareButton.addEventListener('click', () => void this.shareGlobe());
    const saveFile = el('button', 'wide', 'Save as file');
    saveFile.type = 'button';
    saveFile.addEventListener('click', () => void this.saveGlobeFile());
    const openFile = el('button', 'wide', 'Open file');
    openFile.type = 'button';
    this.fileInput = el('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = `${FILE_EXTENSION},text/plain`;
    this.fileInput.hidden = true;
    this.fileInput.addEventListener('change', () => void this.openFile());
    openFile.addEventListener('click', () => this.fileInput.click());
    const shareButtons = el('div', 'menu-buttons');
    shareButtons.append(shareButton, saveFile);
    const fileButtons = el('div', 'menu-buttons');
    fileButtons.append(openFile);
    this.shareStatus = el('p', 'menu-status');
    this.shareStatus.setAttribute('aria-live', 'polite');
    shareGlobe.append(shareButtons, fileButtons, this.shareStatus, this.fileInput);

    const backup = el('section', 'menu-section');
    backup.append(
      el('h3', '', 'Backup'),
      el(
        'p',
        '',
        'Write this code down or send it to yourself, then restore it on another device. It keeps your discoveries and settings, not the globe.',
      ),
    );
    this.code = el('output', 'backup-code');
    this.code.setAttribute('aria-label', 'Backup code');
    const copy = el('button', 'wide', 'Copy code');
    copy.type = 'button';
    copy.addEventListener('click', () => void this.copy(this.currentCode(), 'Code copied.'));
    const share = el('button', 'wide', 'Restore link');
    share.type = 'button';
    share.addEventListener('click', () => void this.shareRestore());
    const buttons = el('div', 'menu-buttons');
    buttons.append(copy, share);
    this.backupStatus = el('p', 'menu-status');
    this.backupStatus.setAttribute('aria-live', 'polite');
    backup.append(this.code, buttons, this.backupStatus);

    const restore = el('section', 'menu-section');
    restore.append(el('h3', '', 'Restore'));
    const label = el('label', '', 'Backup code or link');
    this.input = el('input');
    this.input.type = 'text';
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.placeholder = 'SG1-XXXX-XXXX-XXXX-XXXX';
    this.input.addEventListener('input', () => this.check());
    label.append(this.input);
    this.restoreStatus = el('p', 'menu-status');
    this.restoreStatus.setAttribute('aria-live', 'polite');
    this.restoreButton = el('button', 'wide', 'Restore');
    this.restoreButton.type = 'button';
    this.restoreButton.disabled = true;
    this.restoreButton.addEventListener('click', () => this.restore());
    restore.append(label, this.restoreStatus, this.restoreButton);

    const reset = el('section', 'menu-section');
    reset.append(
      el('h3', '', 'Progress'),
      el(
        'p',
        '',
        'Start over with the starting six. Your Discovery globe is emptied too; your Sandbox globe is kept.',
      ),
    );
    this.resetButton = el('button', 'wide danger', 'Reset progress');
    this.resetButton.type = 'button';
    this.resetButton.addEventListener('click', () => this.reset());
    reset.append(this.resetButton);

    body.append(this.note, shareGlobe, backup, restore, reset);
  }

  open(restoreText = ''): void {
    this.code.textContent = this.currentCode();
    this.backupStatus.textContent = '';
    this.shareStatus.textContent = '';
    this.shareStatus.classList.remove('error');
    this.input.value = restoreText;
    this.check();
    this.disarmReset();
    const p = this.progress;
    this.note.hidden = p.persistent;
    this.note.textContent = p.unlockAll
      ? 'Testing with ?unlockAll: everything is unlocked and nothing is saved.'
      : 'This browser is not letting the game store anything (private browsing?), so progress will be lost when you close it. A backup code still works.';
    this.sheet.open();
    if (restoreText) this.input.focus();
  }

  private currentCode(): string {
    return encodeBackup(this.progress.keys(), this.progress.settings);
  }

  private restoreLink(): string {
    const url = new URL(location.href);
    url.search = '';
    url.hash = `restore=${this.currentCode()}`;
    return url.toString();
  }

  private async copy(text: string, done: string): Promise<void> {
    this.backupStatus.textContent = (await copyText(text))
      ? done
      : 'Couldn’t copy: select the code and copy it by hand.';
  }

  private async shareRestore(): Promise<void> {
    const url = this.restoreLink();
    if (await shareSheet('Sandglobe backup', url)) return;
    this.backupStatus.textContent = (await copyText(url))
      ? 'Restore link copied.'
      : 'Couldn’t copy the link: copy the code instead.';
  }

  /** Shares the globe as a link: the phone's share sheet, or the clipboard. */
  private async shareGlobe(): Promise<void> {
    const status = this.shareStatus;
    status.classList.remove('error');
    status.textContent = 'Packing the globe…';
    const url = shareUrl(await encodeShare(this.actions.snapshot()), location.href);
    const long =
      url.length > LONG_LINK
        ? ` It is long (${Math.ceil(url.length / 1000)} KB): if it gets cut off, use Save as file.`
        : '';
    if (await shareSheet('A Sandglobe globe', url)) {
      status.textContent = long.trim();
      return;
    }
    if (await copyText(url)) {
      status.textContent = `Link copied.${long}`;
    } else {
      status.textContent = 'Couldn’t copy the link: use Save as file instead.';
      status.classList.add('error');
    }
  }

  private async saveGlobeFile(): Promise<void> {
    const url = shareUrl(await encodeShare(this.actions.snapshot()), location.href);
    downloadFile(shareFileName(today()), `${url}\n`, 'text/plain');
    this.shareStatus.classList.remove('error');
    this.shareStatus.textContent = 'Saved. Open the file here (or drop it on the page) to load it.';
  }

  private async openFile(): Promise<void> {
    const file = this.fileInput.files?.[0];
    this.fileInput.value = '';
    if (!file) return;
    const text = await file.text();
    if (!findShare(text) && !/^[A-Za-z0-9_-]+\s*$/.test(text)) {
      this.shareStatus.textContent = 'That file isn’t a saved globe.';
      this.shareStatus.classList.add('error');
      return;
    }
    this.sheet.close();
    this.actions.openGlobe(text);
  }

  /** Checks the typed code and previews what it would add. */
  private check(): void {
    this.pending = null;
    this.pendingGlobe = null;
    this.restoreButton.textContent = 'Restore';
    this.restoreButton.disabled = true;
    const text = this.input.value.trim();
    this.restoreStatus.classList.remove('error');
    if (!text) {
      this.restoreStatus.textContent = '';
      return;
    }
    const r = decodeBackup(text);
    if (!r.ok && findShare(text) && !/restore=/i.test(text)) {
      // A globe link pasted here by mistake: offer to open it instead.
      this.pendingGlobe = text;
      this.restoreButton.textContent = 'Open globe';
      this.restoreButton.disabled = false;
      this.restoreStatus.textContent = 'This is a link to a shared globe, not a backup.';
      return;
    }
    if (!r.ok) {
      this.restoreStatus.textContent = r.error;
      this.restoreStatus.classList.add('error');
      return;
    }
    const added = r.backup.keys.filter((k) => !this.progress.has(k));
    this.pending = r.backup;
    this.restoreButton.disabled = false;
    this.restoreStatus.textContent =
      added.length === 0
        ? 'Nothing new in this code: you already have all of it.'
        : `This adds ${added.length}: ${names(added)}.`;
  }

  private restore(): void {
    if (this.pendingGlobe) {
      const text = this.pendingGlobe;
      this.input.value = '';
      this.check();
      this.sheet.close();
      this.actions.openGlobe(text);
      return;
    }
    if (!this.pending) return;
    this.progress.setSettings(this.pending.settings);
    const added = this.progress.merge(this.pending.keys);
    this.pending = null;
    this.restoreButton.disabled = true;
    this.input.value = '';
    this.restoreStatus.textContent =
      added.length === 0
        ? 'Restored. Nothing was missing.'
        : `Restored ${added.length}: ${names(added)}.`;
    this.code.textContent = this.currentCode();
    this.actions.changed();
  }

  private reset(): void {
    if (this.resetTimer === 0) {
      this.resetButton.textContent = 'Tap again to reset everything';
      this.resetButton.classList.add('armed');
      this.resetTimer = window.setTimeout(() => this.disarmReset(), CONFIRM_MS);
      return;
    }
    this.disarmReset();
    this.progress.reset();
    this.code.textContent = this.currentCode();
    this.resetButton.textContent = 'Progress reset';
    this.actions.wasReset();
    this.actions.changed();
  }

  private disarmReset(): void {
    clearTimeout(this.resetTimer);
    this.resetTimer = 0;
    this.resetButton.textContent = 'Reset progress';
    this.resetButton.classList.remove('armed');
  }
}

/** Opens the phone's share sheet. False if there is none (or it failed), so the caller copies instead. */
async function shareSheet(title: string, url: string): Promise<boolean> {
  if (!navigator.share) return false;
  try {
    await navigator.share({ title, url });
    return true;
  } catch (e) {
    // The player closed the sheet: that is an answer, don't copy as well.
    return (e as Error).name === 'AbortError';
  }
}
