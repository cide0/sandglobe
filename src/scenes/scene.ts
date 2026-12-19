/**
 * A preset scene: its layout image is public/scenes/<key>.png (made by
 * scripts/make-scenes.mjs, colours as in legend.json). What it does by itself is in
 * scripts.ts, by id.
 */
export interface SceneDef {
  /** As in ids.ts; kept in saved globes. */
  readonly id: number;
  /** The layout image's name, and the scene's key in the picker. */
  readonly key: string;
  readonly name: string;
  /** One line under its thumbnail in the picker: something to try. */
  readonly blurb: string;
  /** The ball's temperature (°C) the glass pulls everything towards. */
  readonly ambient: number;
}

/** A layout image's pixels: RGBA, row by row. */
export interface LayoutImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}
