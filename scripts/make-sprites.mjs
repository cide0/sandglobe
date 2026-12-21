// Draws the animal sprite sheets and writes them into public/sprites/ as PNGs:
// one sheet per species (chick.png, duck.png, ...), fish-forms.png (every grown
// fish's body form) and effects.png (ghost, sleep "z", dizzy star, angel wing
// raised, level and lowered). Run with `npm run sprites`. No dependencies beyond Node itself.
//
// Every frame is 8 art pixels high and 8 wide (12 for the wiener dog, the
// unicorn and the cat: a species can set `width`), facing right; the game mirrors it to face left.
// A species sheet is 5 frames wide and 3 rows high (40 x 24 px, or 60 x 24):
//   row 0, the adult:  idle, walk 1, walk 2, act, sleep
//   row 1, the baby:   idle, walk 1, walk 2, act, sleep
//   row 2, the egg:    whole, cracked (then any `extra` frames: the cat's crouches)
// "act" is the species' own move: peck, dive, hop, eat, belly slide, climb, flop, dig, rear up,
// pounce.
// The animal stands on the bottom row, its body centred on the middle column (see
// src/creatures/species.ts for each body's size, which the art matches).
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const F = 8;
const COLS = 5;

/** Shared colours: one letter each. '.' is transparent. */
const COLORS = {
  k: '#241a1e', // outline, cracks
  e: '#141018', // eye
  w: '#f6f2e8', // white
  W: '#d2cabc', // white in shadow
  y: '#f8d84a', // chick yellow
  Y: '#d8a030', // darker yellow
  o: '#f08a28', // beak and feet
  r: '#d83a34', // comb
  g: '#6ab84a', // green
  G: '#3e7e30', // dark green
  l: '#b4dc7c', // pale green
  b: '#a8703c', // squirrel brown
  B: '#7a4a26', // dark brown (tail)
  c: '#e0bc8e', // tan belly
  n: '#283048', // penguin black
  N: '#7a849a', // penguin chick grey
  s: '#8ac8ec', // fish light
  S: '#3a80c4', // fish
  x: '#e8f0f8', // fish stripes and spots
  m: '#2e6a8e', // mallard teal
  h: '#b0562a', // wiener dog red-brown
  j: '#6e3018', // wiener dog ears and paws
  q: '#d88a52', // wiener dog belly and muzzle
  v: '#8e4220', // wiener dog back
  p: '#f58ac4', // unicorn mane pink
  u: '#a878e8', // unicorn mane purple
  i: '#6ad0f0', // unicorn mane cyan
  U: '#9a8cb8', // unicorn hooves
  a: '#e8e0f4', // unicorn shadow (lilac white)
  z: '#fff4a0', // unicorn horn
  Z: '#e0b040', // unicorn horn, darker
  t: '#f0a04a', // cat ginger
  T: '#b85e22', // cat stripes, and its shut eyes
  P: '#e8707a', // cat nose
  L: '#a8c8f0', // angel wing feather edges
  // Egg colours, set per species below.
  E: '#f2e8d4',
  H: '#ffffff',
  D: '#d8c8a8',
};

const EGG = [
  ['........', '........', '...EE...', '..EHEE..', '..EEEE..', '..EEED..', '..EEDD..', '...DD...'],
  ['........', '........', '...EE...', '..EHEE..', '..kEkE..', '..EkED..', '..EEDD..', '...DD...'],
];

const SPECIES = {
  chick: {
    egg: { E: '#f2e8d4', H: '#ffffff', D: '#d8c8a8' },
    adult: [
      [
        '........',
        '........',
        '....rr..',
        '...wwweo',
        'w..wwww.',
        'wwwwwww.',
        '.wwWWw..',
        '..o..o..',
      ],
      [
        '........',
        '........',
        '....rr..',
        '...wwweo',
        'w..wwww.',
        'wwwwwww.',
        '.wwWWw..',
        '.o...o..',
      ],
      [
        '........',
        '........',
        '....rr..',
        '...wwweo',
        'w..wwww.',
        'wwwwwww.',
        '.wwWWw..',
        '...oo...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        'w.......',
        'wwwww.r.',
        '.wwWwwwe',
        '..o.o.wo',
      ],
      [
        '........',
        '........',
        '........',
        '....rr..',
        '...wwwWo',
        'w..wwww.',
        'wwwwwww.',
        '.wWWWWw.',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '........',
        '...yyeo.',
        '.yyyyy..',
        '.yyYy...',
        '..o.o...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '...yyeo.',
        '.yyyyy..',
        '.yyYy...',
        '.o..o...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '...yyeo.',
        '.yyyyy..',
        '.yyYy...',
        '..oo....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.y.yy...',
        '.yyyyeo.',
        '..o.o...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '...yyYo.',
        '.yyyyy..',
        '.yyYy...',
      ],
    ],
  },
  duck: {
    egg: { E: '#dfeee6', H: '#f6fbf8', D: '#b8d4c4' },
    adult: [
      [
        '........',
        '........',
        '.....mm.',
        '.....meo',
        'w....w..',
        'wwwwwww.',
        '.WwwwW..',
        '..o.o...',
      ],
      [
        '........',
        '........',
        '.....mm.',
        '.....meo',
        'w....w..',
        'wwwwwww.',
        '.WwwwW..',
        '.o...o..',
      ],
      [
        '........',
        '........',
        '.....mm.',
        '.....meo',
        'w....w..',
        'wwwwwww.',
        '.WwwwW..',
        '...oo...',
      ],
      [
        '........',
        '........',
        '........',
        '..w.....',
        '..ww....',
        '.wwwwww.',
        '...WWmm.',
        '.....mo.',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '....mm..',
        'w..wmww.',
        'wwwwwww.',
        '.WWWWW..',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '....yy..',
        '....yeo.',
        '.y.yyy..',
        '.yyyyy..',
        '..o.o...',
      ],
      [
        '........',
        '........',
        '........',
        '....yy..',
        '....yeo.',
        '.y.yyy..',
        '.yyyyy..',
        '.o...o..',
      ],
      [
        '........',
        '........',
        '........',
        '....yy..',
        '....yeo.',
        '.y.yyy..',
        '.yyyyy..',
        '...oo...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '..y.....',
        '..yyy...',
        '..yYyyy.',
        '....yeo.',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '....yy..',
        '.y.yyYo.',
        '.yyyyy..',
        '..YYy...',
      ],
    ],
  },
  frog: {
    egg: { E: '#cfe6d0', H: '#f0faf0', D: '#3a4a3a' },
    eggArt: [
      [
        '........',
        '........',
        '........',
        '........',
        '..E.EE..',
        '.EDEEDE.',
        '.EEDHEE.',
        '..EEDE..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '..E.EE..',
        '.EkEEkE.',
        '.EEDkEE.',
        '..EkDE..',
      ],
    ],
    adult: [
      [
        '........',
        '........',
        '........',
        '........',
        '.....ge.',
        '..ggggg.',
        '.gGGggl.',
        '.gg.lg..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '.....ge.',
        '..ggggg.',
        '.gGGggl.',
        '.g..lgg.',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '.....ge.',
        '..ggggg.',
        '.gGGggl.',
        '.gg..lg.',
      ],
      [
        '........',
        '........',
        '........',
        '......ge',
        '....gggg',
        '..gGGgl.',
        '.gg.....',
        'g.......',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '.....gG.',
        '..ggggg.',
        '.gGGggl.',
        '.gg.lg..',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.....e..',
        '...ggg..',
        '...g.g..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.....e..',
        '...ggg..',
        '..g..g..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.....e..',
        '...ggg..',
        '...gg...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '......e.',
        '....ggg.',
        '...gg...',
        '..g.....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.....G..',
        '...ggg..',
        '...g.g..',
      ],
    ],
  },
  turtle: {
    egg: { E: '#f2ead8', H: '#fffaf0', D: '#d4c4a0' },
    adult: [
      [
        '........',
        '........',
        '........',
        '........',
        '..GgG...',
        '.GgGgG..',
        'GGGGGGle',
        '.l...l..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '..GgG...',
        '.GgGgG..',
        'GGGGGGle',
        'l....l..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '..GgG...',
        '.GgGgG..',
        'GGGGGGle',
        '..l.l...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '..GgG...',
        '.GgGgG..',
        'GGGGGG..',
        '.l...lle',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '..GgG...',
        '.GgGgG..',
        'GGGGGG..',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '..Gg....',
        '.GGGle..',
        '.l.l....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '..Gg....',
        '.GGGle..',
        'l..l....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '..Gg....',
        '.GGGle..',
        '..ll....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '..Gg....',
        '.GGG....',
        '.l.lle..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
        '..Gg....',
        '.GGG....',
      ],
    ],
  },
  penguin: {
    egg: { E: '#e6eef4', H: '#ffffff', D: '#bccbd8' },
    adult: [
      [
        '........',
        '...nnn..',
        '..nnnweo',
        '..nnww..',
        '.nnnww..',
        '.nnnww..',
        '..nnww..',
        '..o..o..',
      ],
      [
        '........',
        '...nnn..',
        '..nnnweo',
        '..nnww..',
        '.nnnww..',
        '.nnnww..',
        '..nnww..',
        '.o...o..',
      ],
      [
        '........',
        '...nnn..',
        '..nnnweo',
        '..nnww..',
        '.nnnww..',
        '.nnnww..',
        '..nnww..',
        '...oo...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '..nnnnn.',
        '.nnnnnwe',
        'owwwwwwo',
      ],
      [
        '........',
        '...nnn..',
        '..nnnwno',
        '..nnww..',
        '.nnnww..',
        '.nnnww..',
        '..nnww..',
        '..o..o..',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '...NN...',
        '..NNweo.',
        '..NNww..',
        '..NNww..',
        '...o.o..',
      ],
      [
        '........',
        '........',
        '........',
        '...NN...',
        '..NNweo.',
        '..NNww..',
        '..NNww..',
        '..o..o..',
      ],
      [
        '........',
        '........',
        '........',
        '...NN...',
        '..NNweo.',
        '..NNww..',
        '..NNww..',
        '...oo...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
        '..NNNNwe',
        '..wwwwwo',
      ],
      [
        '........',
        '........',
        '........',
        '...NN...',
        '..NNwNo.',
        '..NNww..',
        '..NNww..',
        '...o.o..',
      ],
    ],
  },
  squirrel: {
    egg: { E: '#c8946a', H: '#e8b88e', D: '#a07450' },
    adult: [
      [
        '........',
        '.BB.....',
        'BBBB.bb.',
        'BBB.bbbe',
        '.BB.bbc.',
        '..BBbbc.',
        '..bbbcc.',
        '...b.b..',
      ],
      [
        '........',
        '.BB.....',
        'BBBB.bb.',
        'BBB.bbbe',
        '.BB.bbc.',
        '..BBbbc.',
        '..bbbcc.',
        '..b...b.',
      ],
      [
        '........',
        '.BB.....',
        'BBBB.bb.',
        'BBB.bbbe',
        '.BB.bbc.',
        '..BBbbc.',
        '..bbbcc.',
        '....bb..',
      ],
      [
        '.....bb.',
        '....bbe.',
        '..B.bbc.',
        '.BB.bbc.',
        'BB..bbc.',
        'BB..bb..',
        '.BB.bb..',
        '..BBb.b.',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '.BBBB...',
        'BBbbbb..',
        'BBbbbbb.',
        '.BBbcc..',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '........',
        'B..bb...',
        'BB.bbe..',
        '.Bbbc...',
        '..b.b...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        'B..bb...',
        'BB.bbe..',
        '.Bbbc...',
        '.b...b..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        'B..bb...',
        'BB.bbe..',
        '.Bbbc...',
        '...bb...',
      ],
      [
        '........',
        '........',
        '........',
        '....be..',
        '..B.bc..',
        '.BB.bc..',
        '.B..bc..',
        '..BBb...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.BBbb...',
        'BBbbbb..',
        '.Bbcc...',
      ],
    ],
  },
  fish: {
    egg: { E: '#f4a46a', H: '#ffd0a0', D: '#d87a3a' },
    eggArt: [
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '...E.E..',
        '..EHEDE.',
        '.EDEEE..',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '...E.E..',
        '..EkEDE.',
        '.EDkEE..',
      ],
    ],
    adult: [
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        'S..ss...',
        'SSssse..',
        'S..sS...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '.S.ss...',
        'SSssse..',
        '.S.sS...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        'S..ss...',
        '.Sssse..',
        'S..sS...',
      ],
      [
        '........',
        '........',
        '........',
        '...s....',
        '..sse...',
        '..ss....',
        '...S....',
        '..S.S...',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        'S..ss...',
        'SSssss..',
        'S..sS...',
      ],
    ],
    baby: [
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
        'S.sse...',
        '.Sss....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
        '.Ssse...',
        'S.ss....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
        'S.sse...',
        'S.ss....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '...e....',
        '...s....',
        '..S.....',
      ],
      [
        '........',
        '........',
        '........',
        '........',
        '........',
        '........',
        'S.sss...',
        '.Sss....',
      ],
    ],
  },
  'wiener-dog': {
    // Cream with red-brown patches, so it isn't mistaken for the squirrel's egg.
    egg: { E: '#f0dcc0', H: '#ffffff', D: '#d4bc98' },
    eggArt: [
      [
        '........',
        '........',
        '...EE...',
        '..EHhE..',
        '..hEEE..',
        '..EEhD..',
        '..EEDD..',
        '...DD...',
      ],
      [
        '........',
        '........',
        '...EE...',
        '..EHhE..',
        '..kEkE..',
        '..EkhD..',
        '..EEDD..',
        '...DD...',
      ],
    ],
    // 12 wide, so it can be properly long and low: a darker back, a pale belly,
    // stubby legs at each end, a long muzzle with a black nose, a long floppy ear
    // and a red collar; the tail goes up behind and wags in the second step.
    width: 12,
    adult: [
      [
        '............',
        '............',
        '........hh..',
        'h......hhhe.',
        '.vvvvvvjhqqk',
        '.hhhhhhjrh..',
        '.hqqqqqqhh..',
        '.jj....jj...',
      ],
      [
        '............',
        '............',
        '........hh..',
        'h......hhhe.',
        '.vvvvvvjhqqk',
        '.hhhhhhjrh..',
        '.hqqqqqqhh..',
        'j.j...j.j...',
      ],
      [
        '............',
        '............',
        'h.......hh..',
        'h......hhhe.',
        '.vvvvvvjhqqk',
        '.hhhhhhjrh..',
        '.hqqqqqqhh..',
        '..jj...jj...',
      ],
      // Digging: rump and tail up, head down in the hole, front paws going.
      [
        '............',
        '............',
        '............',
        'h...........',
        '.vvvvvvh....',
        '.hhhhhhhjhh.',
        '.hqqqqqrjhhe',
        '.jj....j.qqk',
      ],
      // Asleep, stretched flat, eyes shut.
      [
        '............',
        '............',
        '............',
        '............',
        '............',
        '........hh..',
        'hvvvvvvjhhj.',
        '.hqqqqqqrhqk',
      ],
    ],
    // A puppy (8 x 4): shorter, with a bigger head for its size.
    baby: [
      [
        '............',
        '............',
        '............',
        '............',
        '..h....hhe..',
        '...vvvvjhqk.',
        '...qqqqjr...',
        '...j...j....',
      ],
      [
        '............',
        '............',
        '............',
        '............',
        '..h....hhe..',
        '...vvvvjhqk.',
        '...qqqqjr...',
        '..j.j.j.j...',
      ],
      [
        '............',
        '............',
        '............',
        '..h.........',
        '..h....hhe..',
        '...vvvvjhqk.',
        '...qqqqjr...',
        '....j...j...',
      ],
      [
        '............',
        '............',
        '............',
        '............',
        '..h.........',
        '...vvvvhjhe.',
        '...qqqqrjqk.',
        '...j...j....',
      ],
      [
        '............',
        '............',
        '............',
        '............',
        '............',
        '............',
        '..vvvvjhhj..',
        '...qqqqrhqk.',
      ],
    ],
  },
  // No egg of its own (a wiener dog that touches Aether turns into one): its egg
  // row is the dog's egg, so the sheet keeps the usual layout.
  unicorn: {
    egg: { E: '#f0dcc0', H: '#ffffff', D: '#d4bc98' },
    width: 12,
    // 10 x 8: a white horse with a gold horn, a rainbow mane and tail.
    adult: [
      [
        '...........z',
        '........iwZ.',
        '.......uwwew',
        '.pu...pwwwaa',
        'pi.wwwwwwa..',
        'i..wwwwwwa..',
        '...wa...wa..',
        '...U.U..U.U.',
      ],
      [
        '...........z',
        '........iwZ.',
        '.......uwwew',
        '.pu...pwwwaa',
        'pi.wwwwwwa..',
        'i..wwwwwwa..',
        '..w..a.a..w.',
        '.U....UU...U',
      ],
      [
        '...........z',
        '........iwZ.',
        '.......uwwew',
        '.pu...pwwwaa',
        'pi.wwwwwwa..',
        'i..wwwwwwa..',
        '....wa.wa...',
        '....UU.UU...',
      ],
      // Rearing up on its hind legs.
      [
        '..........z.',
        '.......iwZ..',
        '......uwwew.',
        '.....pwwwaa.',
        '..p.wwwwwaUU',
        '.piwwwwwa...',
        '.i.wwa......',
        '...U.U......',
      ],
      // Lying down asleep, head low, eyes shut.
      [
        '............',
        '............',
        '............',
        '...........z',
        '.........iwZ',
        '.pu....pwwaw',
        'pi.wwwwwwwa.',
        'i.UawwwwwaU.',
      ],
    ],
    // A foal (8 x 7): a big head with a big eye, a short round body on long legs,
    // a stub of a horn and tufts of rainbow mane and tail.
    baby: [
      [
        '............',
        '.........wz.',
        '........pwww',
        '........iwew',
        '..p.wwwwuwwa',
        '.pi.wwwwwwa.',
        '....wa..wa..',
        '....UU..UU..',
      ],
      [
        '............',
        '.........wz.',
        '........pwww',
        '........iwew',
        '..p.wwwwuwwa',
        '.pi.wwwwwwa.',
        '...w.a.a.w..',
        '...U.U.U.U..',
      ],
      [
        '............',
        '.........wz.',
        '........pwww',
        '........iwew',
        '..p.wwwwuwwa',
        '.pi.wwwwwwa.',
        '.....wawa...',
        '.....UUUU...',
      ],
      // Bucking: a little jump with its legs kicked out.
      [
        '.........wz.',
        '........pwww',
        '........iwew',
        '..p.wwwwuwwa',
        '.pi.wwwwwwa.',
        '...Uwa...awU',
        '............',
        '............',
      ],
      // Asleep, legs tucked under, head down, eye shut.
      [
        '............',
        '............',
        '............',
        '............',
        '.........wz.',
        '........pwww',
        '.pi.wwwwiwwa',
        '..UawwwwwaU.',
      ],
    ],
  },
  cat: {
    // Ginger with dark stripes, like the cat.
    egg: { E: '#f0a04a', H: '#ffe0b0', D: '#b85e22' },
    eggArt: [
      [
        '........',
        '........',
        '...EE...',
        '..DHED..',
        '..EEEE..',
        '..DDED..',
        '..EEEE..',
        '...DE...',
      ],
      [
        '........',
        '........',
        '...EE...',
        '..DHED..',
        '..kEkE..',
        '..DkDk..',
        '..EEEE..',
        '...DE...',
      ],
    ],
    // 12 wide: a ginger tabby, its face turned to the player so both pointed ears, both
    // eyes, the pink nose and the white whisker pads show; striped back, white bib and
    // paws, and the tail held high with a crook at its tip.
    width: 12,
    adult: [
      [
        '.tt...t...t.',
        '.t....tt.tt.',
        '.T....tTtTt.',
        '.t....tetet.',
        '.ttTtTwwPww.',
        '..tTtTtwwwt.',
        '..ttttttww..',
        '..w.w..w.w..',
      ],
      [
        'tt....t...t.',
        't.....tt.tt.',
        'T.....tTtTt.',
        '.t....tetet.',
        '.ttTtTwwPww.',
        '..tTtTtwwwt.',
        '..ttttttww..',
        '.w..w.w...w.',
      ],
      [
        '..tt..t...t.',
        '.t....tt.tt.',
        '.T....tTtTt.',
        '.t....tetet.',
        '.ttTtTwwPww.',
        '..tTtTtwwwt.',
        '..ttttttww..',
        '...ww...ww..',
      ],
      // Pouncing: stretched out in the air, tail streaming behind, front paws reaching.
      [
        '............',
        '.......t...t',
        '.......tTtTt',
        '.......tetet',
        'tTttTtTwwPww',
        '..tTtTttwwwt',
        '.tttttttt.ww',
        'ww.......ww.',
      ],
      // Asleep, curled up with its tail round its paws, eyes shut.
      [
        '............',
        '............',
        '............',
        '......t...t.',
        '..tTtTttttt.',
        '.tTtTttTtTt.',
        '.ttttttwPwt.',
        '.TtttTTwwww.',
      ],
    ],
    // A kitten (7 x 6): nearly all head.
    baby: [
      [
        '............',
        '............',
        '...t.t...t..',
        '...t.tTtTt..',
        '...t.tetet..',
        '...tTwwPww..',
        '...tTtwww...',
        '...w.w.w.w..',
      ],
      [
        '............',
        '............',
        '..t..t...t..',
        '..tt.tTtTt..',
        '...t.tetet..',
        '...tTwwPww..',
        '...tTtwww...',
        '..w..ww..w..',
      ],
      [
        '............',
        '............',
        '...t.t...t..',
        '...t.tTtTt..',
        '...t.tetet..',
        '...tTwwPww..',
        '...tTtwww...',
        '....ww.ww...',
      ],
      [
        '............',
        '............',
        '......t...t.',
        '......tTtTt.',
        '......tetet.',
        '.TttTtwwPww.',
        '...tTttwww..',
        '..ww....ww..',
      ],
      [
        '............',
        '............',
        '............',
        '............',
        '.....t...t..',
        '...tTttttt..',
        '..tTttTtTt..',
        '..TttTwPwt..',
      ],
    ],
    // Crouching before it pounces, rump up and paws out: the adult, then the kitten.
    extra: [
      [
        '.tt.........',
        '.t..........',
        '.T....t...t.',
        '.tt...tt.tt.',
        '..tTtTtTtTt.',
        '..tTtTtetet.',
        '..ttttwwPww.',
        '..wwt.wwwww.',
      ],
      [
        '............',
        '............',
        '...t........',
        '...T.t...t..',
        '...t.tTtTt..',
        '...tTtetet..',
        '...tTwwPww..',
        '...wtwwwww..',
      ],
    ],
  },
};

/*
 * The grown fish's body forms (fish-forms.png, one row per form: idle, swim 1, swim
 * 2, flop, sleep). Form 0 is the plain fish above. The others are drawn in the
 * plain fish's colours (S fins, s body, x stripes and spots) and the game repaints
 * them in each of its fish palettes (src/render/sprites.ts). Each form gives its idle
 * frame without a tail and the three rows its tail fills (columns 0–1); the swim,
 * flop and sleep frames are made from it.
 */
const FISH_FORMS = [
  {
    // Striped, like a clownfish.
    tailRows: [5, 6, 7],
    body: [
      '........',
      '........',
      '........',
      '........',
      '...S....',
      '..xsxs..',
      '..xsxse.',
      '..xsS...',
    ],
  },
  {
    // Tall, like an angelfish.
    tailRows: [4, 5, 6],
    body: [
      '........',
      '........',
      '...S....',
      '...SS...',
      '..sxss..',
      '..sxsse.',
      '..sxss..',
      '...SS...',
    ],
  },
  {
    // Round and spotted, like a pufferfish.
    tailRows: [4, 5, 6],
    body: [
      '........',
      '........',
      '........',
      '...sss..',
      '..sxsxs.',
      '..ssxse.',
      '..xsxss.',
      '...sSs..',
    ],
  },
  {
    // Long and thin, with a stripe down its side.
    tailRows: [5, 6, 7],
    body: [
      '........',
      '........',
      '........',
      '........',
      '....S...',
      '..sssss.',
      '..xxxxxe',
      '...sS...',
    ],
  },
];

/** The tail, top to bottom, in each swim pose (idle, swim 1, swim 2). */
const TAILS = [
  ['S.', 'SS', 'S.'],
  ['.S', 'SS', '.S'],
  ['S.', '.S', 'S.'],
];

function withTail(body, tailRows, tail) {
  return body.map((row, y) => {
    const t = tailRows.indexOf(y);
    if (t < 0) return row;
    const a = tail[t][0] !== '.' ? tail[t][0] : row[0];
    const b = tail[t][1] !== '.' ? tail[t][1] : row[1];
    return a + b + row.slice(2);
  });
}

/** Turns a frame a quarter turn anticlockwise (head up) and stands it on the bottom row. */
function standUp(art) {
  let x0 = F,
    x1 = -1,
    y0 = F,
    y1 = -1;
  art.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }),
  );
  const w = y1 - y0 + 1;
  const h = x1 - x0 + 1;
  const left = Math.floor((F - w) / 2);
  const grid = Array.from({ length: F }, () => Array(F).fill('.'));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      // (x, y) -> column (y - y0), row from the bottom (x - x0) counted up: head (right) on top.
      const gx = left + (y - y0);
      const gy = F - 1 - (x - x0);
      if (gy >= 0 && gy < F && h <= F) grid[gy][gx] = art[y][x];
    }
  return grid.map((r) => r.join(''));
}

function fishFormFrames(form) {
  const [idle, swim1, swim2] = TAILS.map((t) => withTail(form.body, form.tailRows, t));
  const sleep = idle.map((row) => row.replace('e', 's'));
  return [idle, swim1, swim2, standUp(idle), sleep];
}

const EFFECTS = [
  // A ghost that floats up when an animal dies.
  ['..www...', '.wwwww..', '.wkwkw..', '.wwwww..', '.wwwww..', '.wwwww..', '.w.w.w..', '........'],
  // A small sleep "z", 3 x 4 (three of them rise over a sleeping animal), in the
  // bottom left corner of the frame.
  ['........', '........', '........', '........', 'www.....', '..w.....', '.w......', 'www.....'],
  // A dizzy star.
  ['........', '........', '........', '........', '........', '.y......', 'yYy.....', '.y......'],
  // An angel wing (after touching Aether), raised, level and lowered, for an animal
  // facing right: its root is at the bottom right of column 5, row 4-5, on the back.
  ['L.......', 'wL......', 'wwL.....', 'LwwwL...', '.LwwwwL.', '..LLwL..', '........', '........'],
  ['........', '........', '........', '.LLLL...', 'LwwwwwL.', '.LwLwL..', '........', '........'],
  ['........', '........', '........', '........', '...LwL..', '..LwwL..', '.LwwL...', 'LwLL....'],
];

function hex(c) {
  const v = parseInt(c.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function check(art, name, fw) {
  if (art.length !== F || art.some((row) => row.length !== fw))
    throw new Error(`${name}: every frame is ${fw} x ${F}`);
}

/** Widens an 8-wide frame to fw, keeping it centred. */
function pad(art, fw) {
  const side = '.'.repeat((fw - F) / 2);
  return art.map((row) => (row.length < fw ? side + row + side : row));
}

/** Draws frames (each 8 rows of `fw` letters) into an RGBA sheet `cols` frames wide. */
function sheet(rows, cols, colors, name, fw = F) {
  const w = cols * fw;
  const h = rows.length * F;
  const buf = Buffer.alloc(w * h * 4);
  rows.forEach((frames, row) => {
    frames.forEach((art, col) => {
      check(art, `${name} row ${row} frame ${col}`, fw);
      for (let y = 0; y < F; y++) {
        for (let x = 0; x < fw; x++) {
          const ch = art[y][x];
          if (ch === '.') continue;
          const c = colors[ch];
          if (!c) throw new Error(`${name}: unknown colour '${ch}'`);
          const o = ((row * F + y) * w + col * fw + x) * 4;
          const [r, g, b] = hex(c);
          buf[o] = r;
          buf[o + 1] = g;
          buf[o + 2] = b;
          buf[o + 3] = 255;
        }
      }
    });
  });
  return png(w, h, buf);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/sprites/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, s] of Object.entries(SPECIES)) {
  const colors = { ...COLORS, ...s.egg };
  const fw = s.width ?? F;
  const eggs = [...(s.eggArt ?? EGG), ...(s.extra ?? [])];
  const rows = [s.adult, s.baby, eggs].map((r) => r.map((art) => pad(art, fw)));
  writeFileSync(new URL(`${name}.png`, out), sheet(rows, COLS, colors, name, fw));
}
// Every fish form, the plain fish first, one row each.
const fishRows = [SPECIES.fish.adult, ...FISH_FORMS.map(fishFormFrames)];
writeFileSync(new URL('fish-forms.png', out), sheet(fishRows, COLS, COLORS, 'fish-forms'));
// Five frames to a row, like the species sheets.
const effectRows = [];
for (let i = 0; i < EFFECTS.length; i += COLS) effectRows.push(EFFECTS.slice(i, i + COLS));
writeFileSync(new URL('effects.png', out), sheet(effectRows, COLS, COLORS, 'effects'));
console.log(`Wrote ${Object.keys(SPECIES).length + 2} sprite sheets to public/sprites/`);
