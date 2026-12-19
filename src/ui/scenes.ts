import { drawThumb } from '../render/thumb';
import { buildScene } from '../scenes/build';
import { SCENES } from '../scenes/index';
import { loadLayout } from '../scenes/load';
import type { SceneDef } from '../scenes/scene';
import { createWorld } from '../sim/step';
import { createSheet, el, type Sheet } from './dialog';

/** What the scene picker asks of the rest of the app. */
export interface ScenePickerActions {
  /** True if the globe has anything in it (picking a scene then asks first). */
  hasContents(): boolean;
  /** Replace the globe with a scene, or empty it (null). */
  pick(scene: SceneDef | null): Promise<void>;
}

/**
 * The Scenes sheet: large thumbnails of Empty and the five preset scenes, each with
 * a line on what to try. Picking one replaces the globe; if the globe already holds
 * something, a bar asks first. The thumbnails are drawn from the real layouts the
 * first time the sheet opens.
 */
export class ScenePicker {
  private readonly sheet: Sheet;
  private readonly confirm: HTMLElement;
  private readonly confirmText: HTMLElement;
  private readonly status: HTMLElement;
  private pending: SceneDef | null | undefined = undefined;
  private thumbsDrawn = false;
  private readonly thumbs = new Map<string, HTMLElement>();

  constructor(
    private readonly size: number,
    private readonly actions: ScenePickerActions,
  ) {
    this.sheet = createSheet('scenes', 'Scenes');
    const body = this.sheet.body;
    const intro = el(
      'p',
      'scenes-intro',
      'Start from an empty globe or a ready-made scene. Everything in it can be shaken, burned and played with.',
    );
    const grid = el('div', 'scene-grid');
    grid.append(this.card(null, 'Empty', 'A clear glass ball to fill yourself.'));
    for (const s of SCENES) grid.append(this.card(s, s.name, s.blurb));

    this.confirm = el('div', 'scene-confirm');
    this.confirm.hidden = true;
    this.confirm.setAttribute('role', 'alertdialog');
    this.confirmText = el('p', '');
    const yes = el('button', 'wide danger armed', 'Replace');
    yes.type = 'button';
    yes.addEventListener('click', () => void this.apply());
    const no = el('button', 'wide', 'Keep my globe');
    no.type = 'button';
    no.addEventListener('click', () => this.cancel());
    const buttons = el('div', 'menu-buttons');
    buttons.append(yes, no);
    this.confirm.append(this.confirmText, buttons);

    this.status = el('p', 'menu-status');
    this.status.setAttribute('aria-live', 'polite');
    body.append(intro, grid, this.status);
    this.sheet.dialog.append(this.confirm);
    this.sheet.dialog.addEventListener('close', () => this.cancel());
  }

  open(): void {
    this.cancel();
    this.status.textContent = '';
    this.sheet.open();
    if (!this.thumbsDrawn) {
      this.thumbsDrawn = true;
      void this.drawThumbs();
    }
  }

  get isOpen(): boolean {
    return this.sheet.dialog.open;
  }

  private card(scene: SceneDef | null, name: string, blurb: string): HTMLElement {
    const b = el('button', 'scene-card');
    b.type = 'button';
    b.setAttribute('aria-label', `${name}: ${blurb}`);
    const thumb = el('span', 'scene-thumb');
    this.thumbs.set(scene?.key ?? 'empty', thumb);
    b.append(thumb, el('strong', '', name), el('span', 'scene-blurb', blurb));
    b.addEventListener('click', () => this.choose(scene));
    return b;
  }

  /** Draws each thumbnail by building its scene in a scratch world. */
  private async drawThumbs(): Promise<void> {
    const scratch = createWorld(this.size, 1);
    this.thumbs.get('empty')!.replaceChildren(drawThumb(scratch.grid));
    for (const s of SCENES) {
      try {
        buildScene(scratch, s, await loadLayout(s));
        this.thumbs.get(s.key)!.replaceChildren(drawThumb(scratch.grid));
      } catch (err) {
        console.warn(`Scene thumbnail ${s.key} failed`, err);
      }
    }
  }

  private choose(scene: SceneDef | null): void {
    this.pending = scene;
    if (!this.actions.hasContents()) {
      void this.apply();
      return;
    }
    this.confirmText.textContent = scene
      ? `Replace what's in your globe with the ${scene.name.toLowerCase()}?`
      : 'Empty your globe?';
    this.confirm.hidden = false;
  }

  private cancel(): void {
    this.pending = undefined;
    this.confirm.hidden = true;
  }

  private async apply(): Promise<void> {
    const scene = this.pending;
    if (scene === undefined) return;
    this.confirm.hidden = true;
    this.status.textContent = scene ? `Loading the ${scene.name.toLowerCase()}…` : '';
    try {
      await this.actions.pick(scene);
      this.pending = undefined;
      this.sheet.close();
    } catch (err) {
      console.warn('Scene failed to load', err);
      this.status.textContent =
        'That scene could not be loaded. Check the connection and try again.';
    }
  }
}
