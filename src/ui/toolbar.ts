import { MATERIALS } from '../sim/materials';
import { brushIcon, clearIcon, eraserIcon, materialSwatch, motionIcon, resetIcon } from './icons';
import { BRUSH_SIZES, PALETTE, type ToolState } from './tools';

function label(name: string): string {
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
}

/** One arrow-key press turns the globe by this much (15°). */
const TURN_KEY_STEP = Math.PI / 12;

/**
 * The toolbar: a row of material swatches, then a tool row with the current
 * material (large, with its name), brush size, eraser, Clear, Reset (stand the
 * globe upright) and (on phones) the Motion switch. Shaking and turning are done on the globe itself.
 * It edits the shared ToolState; the pointer reads it.
 */
export class Toolbar {
  private readonly swatches: HTMLButtonElement[] = [];
  private readonly eraser: HTMLButtonElement;
  private readonly brush: HTMLButtonElement;
  private readonly current: HTMLElement;
  private readonly motionButton: HTMLButtonElement | null = null;

  constructor(
    parent: HTMLElement,
    private readonly tools: ToolState,
    private readonly actions: ToolbarActions,
  ) {
    const bar = document.createElement('nav');
    bar.id = 'toolbar';
    bar.setAttribute('aria-label', 'Tools');

    const palette = document.createElement('div');
    palette.className = 'palette';
    palette.setAttribute('role', 'group');
    palette.setAttribute('aria-label', 'Materials');
    PALETTE.forEach((id, n) => {
      const name = label(MATERIALS[id].name);
      const b = button('tool material', name, `${name} (${n + 1})`);
      b.prepend(materialSwatch(id));
      b.addEventListener('click', () => this.select(id));
      this.swatches.push(b);
      palette.append(b);
    });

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

    row.append(this.current, this.brush, this.eraser, clear, reset);
    if (actions.motion) {
      const motion = button('tool', 'Motion', 'Shake and tilt with the phone');
      motion.prepend(motionIcon());
      motion.setAttribute('aria-pressed', 'false');
      motion.addEventListener('click', () => void this.toggleMotion());
      this.motionButton = motion;
      row.append(motion);
    }

    bar.append(palette, row);
    parent.append(bar);

    window.addEventListener('keydown', this.onKey);
    this.refresh();
  }

  select(material: number): void {
    this.tools.material = material;
    this.tools.erasing = false;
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

  private async toggleMotion(): Promise<void> {
    const button = this.motionButton;
    if (!button || !this.actions.motion) return;
    const on = await this.actions.motion(button.getAttribute('aria-pressed') !== 'true');
    button.setAttribute('aria-pressed', String(on));
  }

  private refresh(): void {
    const { material, erasing, brushIndex } = this.tools;
    this.swatches.forEach((b, n) =>
      b.setAttribute('aria-pressed', String(!erasing && PALETTE[n] === material)),
    );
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
   * Desktop shortcuts: 1–9 pick a material, E toggles the eraser, [ and ] change the
   * brush, Space shakes, ← and → turn the globe, ↑ stands it upright.
   */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') {
      e.preventDefault(); // don't also press the focused button
      if (!e.repeat) this.actions.shake();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      this.actions.turn(e.key === 'ArrowLeft' ? -TURN_KEY_STEP : TURN_KEY_STEP);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.actions.upright();
    } else if (e.key >= '1' && e.key <= '9') {
      const id = PALETTE[Number(e.key) - 1];
      if (id !== undefined) this.select(id);
    } else if (e.key === 'e' || e.key === 'E') {
      this.setErasing(!this.tools.erasing);
    } else if (e.key === '[') {
      this.setBrush(this.tools.brushIndex - 1);
    } else if (e.key === ']') {
      this.setBrush(this.tools.brushIndex + 1);
    }
  };
}
