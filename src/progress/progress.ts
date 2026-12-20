import { DISCOVERIES, DISCOVERY_INDEX } from './recipes';
import { newSave, parseSave, SAVE_KEY, today, type Mode, type SaveData } from './save';

/** The part of localStorage the progress needs (so tests can pass a fake). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * What the player has discovered, their settings and their last globes, kept in
 * localStorage under one key. Without storage (or with ?unlockAll) it works the
 * same but writes nothing.
 */
export class Progress {
  private data: SaveData;

  /**
   * @param storage where the save lives, or null if storage is unavailable
   * @param unlockAll everything discovered, for testing, and the save is left untouched
   */
  constructor(
    private readonly storage: KeyValueStore | null,
    readonly unlockAll = false,
  ) {
    let text: string | null;
    try {
      text = storage?.getItem(SAVE_KEY) ?? null;
    } catch {
      text = null;
    }
    this.data = parseSave(text);
    if (unlockAll) {
      for (const d of DISCOVERIES) this.data.discovered[d.key] ??= today();
      this.data.fresh = [];
    }
  }

  /** False when nothing will be kept after the page closes. */
  get persistent(): boolean {
    return this.storage !== null && !this.unlockAll;
  }

  get mode(): Mode {
    return this.data.mode;
  }

  /** When progress was last reset (here or in another tab), 0 if never. */
  get resetAt(): number {
    return this.data.resetAt;
  }

  get settings(): Readonly<SaveData['settings']> {
    return this.data.settings;
  }

  has(key: string): boolean {
    return key in this.data.discovered;
  }

  /** The date (YYYY-MM-DD) the item was discovered, if it was. */
  dateOf(key: string): string | undefined {
    return this.data.discovered[key];
  }

  /** Discovered keys, in discovery (catalogue) order. */
  keys(): string[] {
    return DISCOVERIES.filter((d) => this.has(d.key)).map((d) => d.key);
  }

  get count(): number {
    return this.keys().length;
  }

  get total(): number {
    return DISCOVERIES.length;
  }

  isFresh(key: string): boolean {
    return this.data.fresh.includes(key);
  }

  /** Marks a new discovery and saves at once. Returns false if it was already known. */
  discover(key: string, date = today()): boolean {
    if (this.has(key)) return false;
    this.data.discovered[key] = date;
    this.data.fresh.push(key);
    this.write();
    return true;
  }

  /** The swatch has been used: drop its "new" dot. */
  markUsed(key: string): void {
    const i = this.data.fresh.indexOf(key);
    if (i < 0) return;
    this.data.fresh.splice(i, 1);
    this.write();
  }

  /** Adds restored discoveries (never removes any). Returns the keys that were new. */
  merge(keys: Iterable<string>, date = today()): string[] {
    const added: string[] = [];
    for (const key of keys) {
      if (this.has(key) || !DISCOVERY_INDEX.has(key)) continue;
      this.data.discovered[key] = date;
      added.push(key);
    }
    if (added.length > 0) this.write();
    return added;
  }

  /**
   * Back to the starting set. The Discovery globe goes too (whatever was made in it
   * would otherwise be there to use for free); the Sandbox globe is kept.
   */
  reset(): void {
    this.data.discovered = newSave().discovered;
    this.data.fresh = [];
    delete this.data.globes.discovery;
    this.data.resetAt = Math.max(Date.now(), this.data.resetAt + 1);
    this.write();
  }

  /**
   * Takes in what another tab has saved: its discoveries are added to ours, or, if it
   * reset progress after we loaded, its reset wins. Returns the keys that are new
   * here. Called before every write and when another tab writes (the storage event).
   */
  sync(): string[] {
    if (!this.persistent) return [];
    let text: string | null;
    try {
      text = this.storage!.getItem(SAVE_KEY);
    } catch {
      return [];
    }
    if (!text) return [];
    const stored = parseSave(text);
    const mine = this.data;
    const added: string[] = [];
    if (stored.resetAt > mine.resetAt) {
      mine.discovered = stored.discovered;
      mine.resetAt = stored.resetAt;
      delete mine.globes.discovery;
      mine.fresh = mine.fresh.filter((k) => k in mine.discovered);
      return [];
    }
    if (stored.resetAt < mine.resetAt) return []; // we reset after they found those
    for (const [key, date] of Object.entries(stored.discovered)) {
      if (key in mine.discovered) continue;
      mine.discovered[key] = date;
      added.push(key);
    }
    return added;
  }

  setMode(mode: Mode): void {
    this.data.mode = mode;
    this.write();
  }

  setSettings(settings: Partial<SaveData['settings']>): void {
    Object.assign(this.data.settings, settings);
    this.write();
  }

  globe(mode: Mode): string | undefined {
    return this.data.globes[mode];
  }

  /** Keeps a packed globe for a mode; `write` false leaves saving to a later write(). */
  setGlobe(mode: Mode, packed: string | undefined, write = true): void {
    if (packed === undefined) delete this.data.globes[mode];
    else this.data.globes[mode] = packed;
    if (write) this.write();
  }

  /** Writes the whole save now, merged with what other tabs saved. Returns false if it could not be kept. */
  write(): boolean {
    if (!this.persistent) return false;
    this.sync();
    try {
      this.storage!.setItem(SAVE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      // Full or blocked: try once more without the globes, so discoveries are kept.
      try {
        this.storage!.setItem(SAVE_KEY, JSON.stringify({ ...this.data, globes: {} }));
      } catch {
        // Nothing more to do.
      }
      return false;
    }
  }
}
