import { el } from './dialog';

/** How long the "New: …!" banner stays up. */
const BANNER_MS = 2000;
const SPARKLES = 12;
/** How far the sparkles fly, in art pixels. */
const SPARKLE_REACH = 16;
const FLY_MS = 750;

export interface Unlock {
  name: string;
  /** Where it first appeared, in client pixels, and the size of an art pixel there. */
  x: number;
  y: number;
  pixel: number;
  /** Its colours, for the sparkles. */
  colors: readonly string[];
  /** Makes a copy of its swatch (for the flight and the banner). */
  swatch: () => Element;
  /** The palette slot it flies to, once the palette has it. */
  target: () => HTMLElement | undefined;
  /** Called when the swatch lands (the palette bounces). */
  landed: () => void;
}

/**
 * The unlock animation: the pixel where the new thing first appeared flashes and
 * throws out a ring of sparkles, a copy of its swatch flies from there into the
 * palette, which bounces, and a banner pops up over the top of the globe for
 * 2 seconds ("New: Glass!").
 * With reduced motion only the banner shows.
 */
export class Celebration {
  private readonly layer: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly queue: Unlock[] = [];
  private showing = false;

  /**
   * The sparkles cover the whole page (`parent`); the banner sits over the top of
   * the globe (`stage`), where the current material is shown, which it hides
   * while it is down.
   */
  constructor(parent: HTMLElement, stage: HTMLElement) {
    this.layer = el('div', 'fx');
    this.layer.setAttribute('aria-hidden', 'true');
    this.banner = el('div', 'banner');
    this.banner.setAttribute('role', 'status');
    this.banner.setAttribute('aria-live', 'polite');
    this.stage = stage;
    parent.append(this.layer);
    stage.append(this.banner);
  }

  play(u: Unlock): void {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) {
      u.landed();
    } else {
      this.burst(u);
      this.fly(u);
    }
    this.queue.push(u);
    if (!this.showing) this.nextBanner();
  }

  private burst(u: Unlock): void {
    const px = Math.max(2, Math.round(u.pixel));
    const flash = el('div', 'fx-flash');
    Object.assign(flash.style, {
      left: `${u.x - px * 2}px`,
      top: `${u.y - px * 2}px`,
      width: `${px * 4}px`,
      height: `${px * 4}px`,
    });
    this.layer.append(flash);
    flash
      .animate(
        [
          { transform: 'scale(0.5)', opacity: 1 },
          { transform: 'scale(3)', opacity: 0 },
        ],
        { duration: 450, easing: 'ease-out' },
      )
      .finished.then(
        () => flash.remove(),
        () => flash.remove(),
      );

    const size = Math.max(3, Math.round(px * 1.5));
    for (let k = 0; k < SPARKLES; k++) {
      const s = el('div', 'fx-sparkle');
      const color = k % 3 === 0 ? '#ffffff' : u.colors[k % u.colors.length];
      Object.assign(s.style, {
        left: `${u.x - size / 2}px`,
        top: `${u.y - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
        background: color,
      });
      this.layer.append(s);
      const a = (k / SPARKLES) * Math.PI * 2;
      const r = SPARKLE_REACH * px * (0.8 + (k % 2) * 0.4);
      const dx = Math.round(Math.cos(a) * r);
      const dy = Math.round(Math.sin(a) * r);
      s.animate(
        [
          { transform: 'translate(0, 0)', opacity: 1 },
          { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px)`, opacity: 1, offset: 0.6 },
          { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 },
        ],
        { duration: 700, easing: 'ease-out', delay: 60 },
      ).finished.then(
        () => s.remove(),
        () => s.remove(),
      );
    }
  }

  private fly(u: Unlock): void {
    const target = u.target();
    if (!target) {
      u.landed();
      return;
    }
    const t = (target.querySelector('.swatch') ?? target).getBoundingClientRect();
    const flyer = el('div', 'fx-flyer');
    flyer.append(u.swatch());
    Object.assign(flyer.style, {
      left: `${t.left}px`,
      top: `${t.top}px`,
      width: `${t.width}px`,
      height: `${t.height}px`,
    });
    this.layer.append(flyer);
    const fromX = u.x - (t.left + t.width / 2);
    const fromY = u.y - (t.top + t.height / 2);
    target.classList.add('arriving');
    flyer
      .animate(
        [
          { transform: `translate(${fromX}px, ${fromY}px) scale(0.3)`, opacity: 0 },
          {
            transform: `translate(${fromX}px, ${fromY - 24}px) scale(1.4)`,
            opacity: 1,
            offset: 0.25,
          },
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        ],
        { duration: FLY_MS, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', delay: 150, fill: 'backwards' },
      )
      .finished.then(
        () => {
          flyer.remove();
          target.classList.remove('arriving');
          u.landed();
        },
        () => flyer.remove(),
      );
  }

  private nextBanner(): void {
    const u = this.queue.shift();
    if (!u) {
      this.showing = false;
      this.stage.classList.remove('announcing');
      return;
    }
    this.showing = true;
    this.banner.replaceChildren(u.swatch(), el('span', 'name', `New: ${u.name}!`));
    this.banner.classList.add('down');
    this.stage.classList.add('announcing');
    window.setTimeout(() => {
      this.banner.classList.remove('down');
      window.setTimeout(() => this.nextBanner(), 300);
    }, BANNER_MS);
  }
}
