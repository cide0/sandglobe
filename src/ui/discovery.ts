import { packGlobe, packGlobeNow, unpackGlobe } from '../progress/globeStore';
import { paletteSlots } from '../progress/palette';
import type { Progress } from '../progress/progress';
import { DISCOVERIES, discoveryOfMaterial, isMakeable, type Discovery } from '../progress/recipes';
import { SAVE_KEY, type Mode } from '../progress/save';
import type { Renderer } from '../render/renderer';
import { buildScene } from '../scenes/build';
import { loadLayout } from '../scenes/load';
import type { SceneDef } from '../scenes/scene';
import { FILE_EXTENSION, findShare } from '../share/link';
import { clearGrid } from '../sim/grid';
import { EMPTY, MATERIALS, WALL } from '../sim/materials';
import { decodeGlobe, encodeGlobe } from '../sim/snapshot';
import type { World } from '../sim/step';
import { Book, discoverySwatch } from './book';
import { HintBubble } from './hint';
import { Menu } from './menu';
import { ScenePicker } from './scenes';
import { SharedGlobeSheet } from './shared';
import type { Toolbar } from './toolbar';
import { Celebration } from './unlock';

/** After this long without a discovery, hints get more specific. */
const CLUE_AFTER_MS = 5 * 60 * 1000;
/** How often the globe is saved while playing. */
const AUTOSAVE_MS = 10_000;

/**
 * Discovery and Sandbox: turns what the sim reports it made into unlocks (with the
 * animation), keeps the palette in step with progress, switches modes (each with its
 * own globe), loads preset scenes (the picker opens by itself on a first visit), and
 * saves the globe now and then and when the page is hidden.
 */
export class DiscoveryGame {
  private toolbar!: Toolbar;
  private readonly hint: HintBubble;
  private readonly book: Book;
  private readonly menu: Menu;
  private readonly celebration: Celebration;
  private readonly scenes: ScenePicker;
  private readonly shared: SharedGlobeSheet;
  private lastProgress = performance.now();
  /** Set while a mode switch is loading the other globe. */
  private switching = false;
  /** Bumped when progress is reset, so a save started before it can't bring the old globe back. */
  private resets = 0;

  constructor(
    private readonly world: World,
    private readonly renderer: Renderer,
    readonly progress: Progress,
    parent: HTMLElement,
    stage: HTMLElement,
  ) {
    this.hint = new HintBubble(parent);
    this.book = new Book(progress, (d) => this.hintText(d));
    this.menu = new Menu(progress, {
      changed: () => this.refresh(),
      wasReset: () => this.emptyDiscoveryGlobe(),
      snapshot: () => encodeGlobe(this.world.grid),
      openGlobe: (text) => void this.shared.show(text),
    });
    this.shared = new SharedGlobeSheet(world.grid.size, {
      hasContents: () => this.hasContents(),
      discovery: () => this.mode === 'discovery',
      load: (snapshot) => this.useSnapshot(snapshot),
    });
    this.celebration = new Celebration(parent, stage);
    this.scenes = new ScenePicker(world.grid.size, {
      hasContents: () => this.hasContents(),
      pick: (scene) => this.useScene(scene),
    });
  }

  get mode(): Mode {
    return this.progress.mode;
  }

  /** Loads the current mode's globe and starts autosaving. Call once, before the loop starts. */
  async start(toolbar: Toolbar): Promise<void> {
    this.toolbar = toolbar;
    this.refresh();
    // A first visit (no globe saved in either mode) starts at the scene picker.
    const firstVisit =
      this.progress.globe('discovery') === undefined &&
      this.progress.globe('sandbox') === undefined;
    await this.loadGlobe(this.mode);
    // A share or restore link opens its own sheet instead of the scene picker.
    if (!this.openLink() && firstVisit) this.scenes.open();
    // A link opened in a tab that already shows the game only changes the hash.
    window.addEventListener('hashchange', () => this.openLink());
    // A .sandglobe file dropped on the page opens like a link.
    document.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      e.preventDefault();
      void this.openFile(file);
    });
    window.setInterval(() => {
      if (!document.hidden && !this.switching) void this.saveGlobe(this.mode);
    }, AUTOSAVE_MS);
    // Closing or hiding the page: save at once (no time to compress), then compress if we can.
    const saveNow = (): void => {
      if (this.switching) return;
      this.progress.setGlobe(this.mode, packGlobeNow(encodeGlobe(this.world.grid)));
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        saveNow();
        void this.saveGlobe(this.mode);
      }
    });
    window.addEventListener('pagehide', saveNow);
    // Another tab saved: take in its discoveries (or its reset) and refresh the palette.
    window.addEventListener('storage', (e) => {
      if (e.key !== SAVE_KEY) return;
      const resetAt = this.progress.resetAt;
      this.progress.sync();
      if (this.progress.resetAt !== resetAt) this.emptyDiscoveryGlobe();
      this.refresh();
    });
  }

  /**
   * Opens what the URL hash holds: a shared globe (#g=…) asks to replace the globe,
   * a backup (#restore=…) opens the menu with the code filled in. The hash is then
   * removed, so reloading doesn't ask again. Returns true if there was one.
   */
  private openLink(): boolean {
    const hash = location.hash;
    const restore = hash.match(/restore=([^&]+)/);
    const globe = findShare(hash);
    if (!restore && !globe) return false;
    history.replaceState(null, '', location.pathname + location.search);
    for (const d of document.querySelectorAll('dialog[open]')) (d as HTMLDialogElement).close();
    this.hint.hide();
    if (globe) void this.shared.show(hash);
    else if (restore) this.menu.open(decodeURIComponent(restore[1]));
    return true;
  }

  private async openFile(file: File): Promise<void> {
    if (!file.name.toLowerCase().endsWith(FILE_EXTENSION) && file.type !== 'text/plain') return;
    for (const d of document.querySelectorAll('dialog[open]')) (d as HTMLDialogElement).close();
    void this.shared.show(await file.text());
  }

  /** Rebuilds the palette from progress. */
  refresh(): void {
    const p = this.progress;
    this.toolbar.setPalette(paletteSlots(p, this.mode), this.mode, p.count, p.total);
  }

  /** Reads what the sim made since last time; in Discovery mode, new things unlock. */
  created(material: number, cell: number): void {
    if (this.mode !== 'discovery' || this.switching) return;
    const d = discoveryOfMaterial(material);
    if (!d || !this.progress.discover(d.key)) return;
    this.lastProgress = performance.now();
    this.refresh();
    const size = this.world.grid.size;
    const [x, y] = this.renderer.cellToClient(cell % size, (cell / size) | 0);
    this.celebration.play({
      name: d.name,
      x,
      y,
      pixel: this.renderer.artPixel(),
      colors: d.material !== undefined ? MATERIALS[d.material].palette : d.colors,
      swatch: () => discoverySwatch(d),
      target: () => this.toolbar.revealSlot(d.key),
      landed: () => this.toolbar.bounce(d.key),
    });
  }

  /** A swatch was used: its "new" dot goes. */
  picked(material: number): void {
    const d = discoveryOfMaterial(material);
    if (d && this.mode === 'discovery') this.progress.markUsed(d.key);
  }

  showHint(key: string, slot: HTMLElement): void {
    const d = DISCOVERIES.find((x) => x.key === key);
    if (!d) return;
    const clue = this.clueUnlocked() ? `Clue: ${d.clue}` : '';
    this.hint.show(slot, d.hint, isMakeable(d) ? clue : 'Coming in a later update.');
  }

  openBook(): void {
    this.book.open();
  }

  openMenu(): void {
    this.menu.open();
  }

  openScenes(): void {
    this.hint.hide();
    this.scenes.open();
  }

  /** True if the ball holds any material, egg or animal. */
  hasContents(): boolean {
    const { type } = this.world.grid;
    for (let i = 0; i < type.length; i++) if (type[i] !== EMPTY && type[i] !== WALL) return true;
    return this.world.grid.creatures.species.some((s) => s !== 0);
  }

  /** Replaces the globe with a scene (or empties it, for null), then saves it. */
  async useScene(scene: SceneDef | null): Promise<void> {
    if (scene) buildScene(this.world, scene, await loadLayout(scene));
    else {
      clearGrid(this.world.grid);
      this.world.events.created.fill(0);
      this.world.events.any = false;
    }
    await this.saveGlobe(this.mode);
  }

  /**
   * Progress was reset (here or in another tab): the Discovery globe is emptied, so
   * nothing made before the reset is left in it to use. The saved copy is already
   * gone (Progress.reset); if Discovery is showing, the ball empties at once.
   */
  emptyDiscoveryGlobe(): void {
    this.resets++;
    if (this.mode !== 'discovery') return;
    clearGrid(this.world.grid);
    this.world.events.created.fill(0);
    this.world.events.any = false;
  }

  /** Replaces the globe with a shared one (already checked), then saves it. */
  private async useSnapshot(snapshot: Uint8Array): Promise<void> {
    if (!decodeGlobe(this.world.grid, snapshot, this.world.rng)) clearGrid(this.world.grid);
    // What is in it does not unlock by being there, only what it makes from now on.
    this.world.events.created.fill(0);
    this.world.events.any = false;
    await this.saveGlobe(this.mode);
  }

  /** Switches between Discovery and Sandbox, keeping each mode's globe. */
  async setMode(mode: Mode): Promise<void> {
    if (mode === this.mode || this.switching) return;
    this.switching = true;
    this.hint.hide();
    const old = this.mode;
    const bytes = encodeGlobe(this.world.grid);
    this.progress.setGlobe(old, packGlobeNow(bytes), false);
    this.progress.setMode(mode);
    this.refresh();
    await this.loadGlobe(mode);
    this.switching = false;
    // Swap the quick snapshot of the globe we left for a compressed one.
    const resets = this.resets;
    const packed = await packGlobe(bytes);
    if (this.mode !== old && this.resets === resets) this.progress.setGlobe(old, packed);
  }

  private clueUnlocked(): boolean {
    return performance.now() - this.lastProgress > CLUE_AFTER_MS;
  }

  private hintText(d: Discovery): string {
    return this.clueUnlocked() ? `${d.hint} Clue: ${d.clue}` : d.hint;
  }

  private async loadGlobe(mode: Mode): Promise<void> {
    const text = this.progress.globe(mode);
    const bytes = text ? await unpackGlobe(text) : null;
    if (!bytes || !decodeGlobe(this.world.grid, bytes, this.world.rng)) clearGrid(this.world.grid);
    // Whatever the old globe was making does not count in the new one.
    this.world.events.created.fill(0);
    this.world.events.any = false;
  }

  private async saveGlobe(mode: Mode): Promise<void> {
    const resets = this.resets;
    const packed = await packGlobe(encodeGlobe(this.world.grid));
    if (this.mode === mode && !this.switching && this.resets === resets)
      this.progress.setGlobe(mode, packed);
  }
}
