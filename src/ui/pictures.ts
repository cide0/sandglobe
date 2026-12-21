import { ACORN, PINE_CONE } from '../sim/materials';

/** Width and height of an item picture, in its own pixels (like the toolbar's icons). */
export const PICTURE_SIZE = 16;

/** A hand-drawn picture: one string per row, '.' for transparent, other letters in `colors`. */
export interface ItemPicture {
  rows: readonly string[];
  colors: Record<string, string>;
}

/**
 * Items shown as a picture of the thing itself instead of a swatch of grains, by
 * material. materialSwatch() draws them, so an entry here changes the item's picture
 * everywhere: the palette, the current material, the discovery book and the unlock
 * banner. The grains in the globe keep the material's own palette.
 */
export const ITEM_PICTURES: Readonly<Record<number, ItemPicture>> = {
  // A cross-hatched cap with its stalk, over a smooth, shiny nut with a small tip.
  [ACORN]: {
    rows: [
      '........tt......',
      '.......tt.......',
      '.....hchchc.....',
      '...chchchchdh...',
      '..chchchchchdh..',
      '.chchchchchdhdh.',
      '.hchchchchchdhd.',
      '..dddddddddddd..',
      '..nnnnnnnnnnss..',
      '..nnllnnnnnnss..',
      '..nnllnnnnnnss..',
      '..nnllnnnnnsss..',
      '...nnnnnnnsss...',
      '....nnnnnsss....',
      '.....nnnsss.....',
      '.......ss.......',
    ],
    colors: {
      t: '#a0703a',
      h: '#8a5a2b',
      c: '#5a3a1c',
      d: '#432913',
      n: '#c08a48',
      l: '#f0cf94',
      s: '#96632f',
    },
  },
  // Rows of overlapping scales: a light edge on top of each, dark gaps between them.
  [PINE_CONE]: {
    rows: [
      '.......l........',
      '......lel.......',
      '.....leeel......',
      '....ldmmmdl.....',
      '...leeldleel....',
      '...emmedemme....',
      '..ldddllldddl...',
      '.leldleeeldlel..',
      '.emedemmmedeme..',
      '.ddllldddllldd..',
      '.lleeeldleeell..',
      '.emmmmedemmmme..',
      '..ddddllldddd...',
      '..leldeeedlel...',
      '...mmdmmmdmm....',
      '.....kmmmk......',
    ],
    colors: { l: '#c99763', e: '#93623a', m: '#7a4f2a', k: '#5c3b1f', d: '#38220f' },
  },
};
