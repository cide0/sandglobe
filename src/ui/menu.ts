import { decodeBackup, encodeBackup, type Backup } from '../progress/backup';
import type { Progress } from '../progress/progress';
import { DISCOVERY_INDEX, DISCOVERIES } from '../progress/recipes';
import { createSheet, el, type Sheet } from './dialog';

/** What the menu asks of the rest of the app. */
export interface MenuActions {
  /** Discoveries were restored or reset: refresh the palette. */
  changed(): void;
}

/** How long Reset progress waits for its second tap. */
const CONFIRM_MS = 4000;

function names(keys: string[]): string {
  return keys.map((k) => DISCOVERIES[DISCOVERY_INDEX.get(k)!].name).join(', ');
}

/**
 * The menu: the backup code (copy it, or share it as a restore link), Restore from a
 * code or link (checked, previewed, then merged: restoring never removes anything),
 * and Reset progress (two taps). Shows a note when progress is not being kept.
 */
export class Menu {
  private readonly sheet: Sheet;
  private readonly code: HTMLElement;
  private readonly backupStatus: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly restoreStatus: HTMLElement;
  private readonly restoreButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly note: HTMLElement;
  /** The checked code waiting for the Restore tap. */
  private pending: Backup | null = null;
  private resetTimer = 0;

  constructor(
    private readonly progress: Progress,
    private readonly actions: MenuActions,
  ) {
    this.sheet = createSheet('menu', 'Menu');
    const body = this.sheet.body;

    this.note = el('p', 'menu-note');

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
    const share = el('button', 'wide', 'Share link');
    share.type = 'button';
    share.addEventListener('click', () => void this.share());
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
      el('p', '', 'Start over with the starting six. Your globes are kept.'),
    );
    this.resetButton = el('button', 'wide danger', 'Reset progress');
    this.resetButton.type = 'button';
    this.resetButton.addEventListener('click', () => this.reset());
    reset.append(this.resetButton);

    body.append(this.note, backup, restore, reset);
  }

  open(restoreText = ''): void {
    this.code.textContent = this.currentCode();
    this.backupStatus.textContent = '';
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
    try {
      await navigator.clipboard.writeText(text);
      this.backupStatus.textContent = done;
    } catch {
      this.backupStatus.textContent = 'Couldn’t copy: select the code and copy it by hand.';
    }
  }

  private async share(): Promise<void> {
    const url = this.restoreLink();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Sandglobe backup', url });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    await this.copy(url, 'Restore link copied.');
  }

  /** Checks the typed code and previews what it would add. */
  private check(): void {
    this.pending = null;
    this.restoreButton.disabled = true;
    const text = this.input.value.trim();
    this.restoreStatus.classList.remove('error');
    if (!text) {
      this.restoreStatus.textContent = '';
      return;
    }
    const r = decodeBackup(text);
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
    this.actions.changed();
  }

  private disarmReset(): void {
    clearTimeout(this.resetTimer);
    this.resetTimer = 0;
    this.resetButton.textContent = 'Reset progress';
    this.resetButton.classList.remove('armed');
  }
}
