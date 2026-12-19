import { DISCOVERY_INDEX, STARTING_KEYS } from './recipes';

/** The one localStorage key holding the whole save. */
export const SAVE_KEY = 'sandglobe.save';
/** Bump when the save's shape changes, and add a step to migrate(). */
export const SAVE_VERSION = 1;

export type Mode = 'discovery' | 'sandbox';

export interface Settings {
  sound: boolean;
  /** Index into the grid sizes (0 = automatic). */
  gridSize: number;
}

export interface SaveData {
  version: number;
  /** Discovered keys, each with the date (YYYY-MM-DD) it was found. */
  discovered: Record<string, string>;
  /** Discovered keys whose swatch has not been used yet (they show a dot). */
  fresh: string[];
  settings: Settings;
  /** The mode the player was last in. */
  mode: Mode;
  /** The last globe of each mode, packed by globeStore.ts. */
  globes: Partial<Record<Mode, string>>;
  /**
   * When progress was last reset (ms since 1970), 0 if never. Tabs open at the same
   * time merge their discoveries; a newer reset wins over older discoveries.
   */
  resetAt: number;
}

export function today(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** A save for a first visit: the starting set, discovered today. */
export function newSave(date = today()): SaveData {
  const discovered: Record<string, string> = {};
  for (const key of STARTING_KEYS) discovered[key] = date;
  return {
    version: SAVE_VERSION,
    discovered,
    fresh: [],
    settings: { sound: true, gridSize: 0 },
    mode: 'discovery',
    globes: {},
    resetAt: 0,
  };
}

/**
 * Reads a save from its JSON text. Anything missing or broken falls back to the new-save
 * value; unknown discovery ids (from a newer version) are ignored, so an old or newer
 * save never breaks the game. Older versions are migrated first.
 */
export function parseSave(text: string | null, date = today()): SaveData {
  const save = newSave(date);
  if (!text) return save;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return save;
  }
  if (!isObject(raw)) return save;
  const data = migrate(raw);

  if (isObject(data.discovered)) {
    for (const [key, when] of Object.entries(data.discovered)) {
      if (!DISCOVERY_INDEX.has(key)) continue;
      save.discovered[key] =
        typeof when === 'string' && /^\d{4}-\d\d-\d\d$/.test(when) ? when : date;
    }
  }
  if (Array.isArray(data.fresh)) {
    save.fresh = data.fresh.filter(
      (k): k is string => typeof k === 'string' && k in save.discovered,
    );
  }
  if (isObject(data.settings)) {
    if (typeof data.settings.sound === 'boolean') save.settings.sound = data.settings.sound;
    const g = data.settings.gridSize;
    if (typeof g === 'number' && Number.isInteger(g) && g >= 0 && g <= 3)
      save.settings.gridSize = g;
  }
  if (data.mode === 'sandbox') save.mode = 'sandbox';
  if (typeof data.resetAt === 'number' && Number.isFinite(data.resetAt))
    save.resetAt = data.resetAt;
  if (isObject(data.globes)) {
    for (const mode of ['discovery', 'sandbox'] as const) {
      const g = data.globes[mode];
      if (typeof g === 'string') save.globes[mode] = g;
    }
  }
  return save;
}

/**
 * Brings an older save up to SAVE_VERSION, one version at a time. Version 1 is the
 * first, so there is nothing to do yet; a future version 2 adds `if (v < 2) { ... }`.
 */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return raw;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * localStorage if this browser lets us use it, else null (some private-browsing modes
 * throw on access or on writing). The game then still works but keeps nothing.
 */
export function openStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const probe = `${SAVE_KEY}.probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
