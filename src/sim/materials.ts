/**
 * The material table: the single source of truth for every material.
 * A material's id is its index in MATERIALS, and the value stored in grid.type.
 *
 * To add a material: append one entry here, add optional rows in reactions.ts,
 * an unlock recipe and hint in progress/recipes.ts, and one test in tests/.
 */

export type Family = 'empty' | 'static' | 'powder' | 'solid' | 'liquid' | 'gas';

/** How the renderer draws a material beyond its palette. */
export type Effect =
  'none' | 'glow' | 'flicker' | 'glitter' | 'aether' | 'twinkle' | 'pulse' | 'fuse';

export interface Material {
  readonly id: number;
  readonly name: string;
  readonly family: Family;
  /** Relative density, water = 100. Heavier powders and liquids sink through lighter fluids. */
  readonly density: number;
  /** Powders: chance per tick that a diagonal slide is refused (0 = flows freely). */
  readonly friction: number;
  /** Liquids: chance per tick that a resting cell skips its slide or spread (near 1 = oozes). */
  readonly viscosity: number;
  /** Liquids: how many cells it may spread sideways in one tick. */
  readonly dispersion: number;
  /** Powders: chance per tick that a falling grain hangs in the air (it drifts down slowly). */
  readonly drift: number;
  /**
   * 3 to 4 close shades (hex); a cell's shade picks one. Empty and wall are drawn by
   * the renderer. Liquids are shaded by depth instead, so they read as one body:
   * their 4 shades are the surface, just below it, the body and the depths.
   */
  readonly palette: readonly string[];
  readonly effect: Effect;
  /** Internal (sparks, grown plant parts): never in the palette, never a discovery. */
  readonly hidden: boolean;

  // Heat (°C, game scale). See heat.ts.
  /** Temperature of a freshly made cell. */
  readonly startTemp: number;
  /** How readily heat flows through it, 0 to 1 (air barely, stone and lava well). */
  readonly conduct: number;
  /** How much heat it holds: temperature changes this many times more slowly. */
  readonly capacity: number;
  /**
   * 'hot': always at startTemp (fire); 'cold': pulled back to startTemp unless warmed
   * past melting (snow keeps what it touches cold); 'warm': drifts back towards
   * startTemp, so it stays hot in the air but something cold enough can still win
   * (lava, which only sets when water, ice or snow draws its heat); 'none'.
   */
  readonly source: 'none' | 'hot' | 'cold' | 'warm';
  /** At or above this it turns into hotTo (or, with chance hotAltChance, hotAlt). */
  readonly hotAt: number;
  readonly hotTo: number;
  readonly hotAlt: number;
  readonly hotAltChance: number;
  /** At or below this it turns into coldTo. */
  readonly coldAt: number;
  readonly coldTo: number;
  /**
   * At or above this it catches fire if it touches air, burning for burnLife ticks;
   * shut away from the air it turns into buriedTo instead (if it has one). A grown plant's
   * part burns in place for about burnLife ticks, roots even without air (plantFire.ts).
   */
  readonly igniteAt: number;
  readonly burnLife: number;
  readonly buriedTo: number;
  /**
   * Liquids: burns only where it lies open to the air, as a flame on its surface that
   * eats it a layer at a time (oil), instead of turning to fire; burnLife is then how
   * long each surface cell burns. See burning.ts.
   */
  readonly poolFire: boolean;
  /** Explodes instead of burning (gunpowder). */
  readonly explosive: boolean;
  /** What a hard knock against the glass breaks it into (stone → gravel), or 0. */
  readonly shatter: number;
  /**
   * Falls a steady cell per tick and never picks up flying speed by falling alone, so
   * it lands in one piece (a stick of dynamite). A shake still throws it.
   */
  readonly steady: boolean;

  // Gases. See behaviours/gas.ts.
  /** Life in ticks: life plus up to lifeSpread more. */
  readonly life: number;
  readonly lifeSpread: number;
  /** Chance per tick it rises straight up rather than drifting. */
  readonly rise: number;
  /** What it leaves when its life ends: decayA with chance decayAChance, else decayB with decayBChance, else nothing. */
  readonly decayA: number;
  readonly decayAChance: number;
  readonly decayB: number;
  readonly decayBChance: number;
}

export const EMPTY = 0;
export const WALL = 1;
export const SAND = 2;
export const WATER = 3;
export const DIRT = 4;
export const SNOW = 5;
export const LAVA = 6;
export const GRASS_SEED = 7;
export const STONE = 8;
export const MUD = 9;
export const STEAM = 10;
export const ICE = 11;
export const MOLTEN_GLASS = 12;
export const GLASS = 13;
export const FIRE = 14;
export const SMOKE = 15;
export const ASH = 16;
export const OBSIDIAN = 17;
export const GRAVEL = 18;
export const CLAY = 19;
export const BRICK = 20;
export const SALT_WATER = 21;
export const SALT = 22;
export const SULFUR = 23;
export const ACID = 24;
export const GLITTER = 25;
export const NECTAR = 26;
export const HONEY = 27;
export const BERRY_JUICE = 28;
export const SUGAR = 29;
export const COAL = 30;
export const OIL = 31;
export const SLIME = 32;
export const GUNPOWDER = 33;
export const AETHER = 34;
export const GOLD_DUST = 35;
export const CRYSTAL = 36;
export const WOOD = 37;
export const LEAVES = 38;
export const BERRIES = 39;
export const SPARK = 40;
// Seeds (M6): poured like sand, they sprout on the right soil, or vanish after 20 s (see plants.ts).
export const FLOWER_SEED = 41;
export const BERRY_SEED = 42;
export const ACORN = 43;
export const PINE_CONE = 44;
export const CACTUS_SEED = 45;
export const SEAWEED_SPORE = 46;
export const MUSHROOM_SPORE = 47;
// Plant parts: grown, never poured (hidden), anchored like wood.
export const GRASS = 48;
export const DRY_GRASS = 49;
export const STEM = 50;
export const FLOWER = 51;
export const ROOT = 52;
export const NEEDLES = 53;
export const CACTUS = 54;
export const SEAWEED = 55;
export const MUSHROOM = 56;
export const MUSHROOM_CAP = 57;
/** Wilted or frozen leaves and petals: loose and light, they fall and drift. */
export const DRY_LEAVES = 58;

// Eggs (M7). Never grid cells: pouring one drops an egg creature (src/creatures/).
export const CHICKEN_EGG = 59;
export const DUCK_EGG = 60;
export const FROG_SPAWN = 61;
export const TURTLE_EGG = 62;
export const PENGUIN_EGG = 63;
export const SQUIRREL_EGG = 64;
export const FISH_ROE = 65;
export const DOG_EGG = 66;

/** Dropped one stick per tap; its fuse burns 3 s, then it blasts a crater (see dynamite.ts). */
export const DYNAMITE = 67;

/** An egg like the ones above (never a grid cell), added after dynamite. */
export const CAT_EGG = 68;

/** "Never": a threshold no temperature reaches. */
const NEVER_HOT = 32000;
const NEVER_COLD = -32000;

type Entry = Omit<Material, keyof typeof BASE> & Partial<typeof BASE>;

const BASE = {
  friction: 0,
  viscosity: 0,
  dispersion: 0,
  drift: 0,
  effect: 'none' as Effect,
  hidden: false,
  startTemp: 20,
  conduct: 0.3,
  capacity: 1,
  source: 'none' as Material['source'],
  hotAt: NEVER_HOT,
  hotTo: 0,
  hotAlt: 0,
  hotAltChance: 0,
  coldAt: NEVER_COLD,
  coldTo: 0,
  igniteAt: NEVER_HOT,
  burnLife: 0,
  buriedTo: 0,
  poolFire: false,
  explosive: false,
  shatter: 0,
  steady: false,
  life: 0,
  lifeSpread: 0,
  rise: 0,
  decayA: 0,
  decayAChance: 0,
  decayB: 0,
  decayBChance: 0,
};

function powder(e: Omit<Entry, 'family'>): Entry {
  return { ...e, family: 'powder' };
}
function liquid(e: Omit<Entry, 'family'>): Entry {
  return { conduct: 0.5, ...e, family: 'liquid' };
}
/** A grown plant part: anchored (static), never in the palette. */
function part(e: Omit<Entry, 'family' | 'density' | 'hidden'>): Entry {
  return { conduct: 0.1, ...e, family: 'static', density: 10000, hidden: true };
}
/**
 * An egg: in the palette like a material, but pouring it drops one egg creature
 * (src/creatures/), so no cell is ever made of it. Its palette is the swatch.
 */
function egg(id: number, name: string, palette: string[]): Entry {
  return { id, name, family: 'powder', density: 100, palette };
}
function gas(e: Omit<Entry, 'family' | 'density'>): Entry {
  return { conduct: 0.2, ...e, family: 'gas', density: 1 };
}

const ENTRIES: Entry[] = [
  { id: EMPTY, name: 'empty', family: 'empty', density: 0, palette: ['#18223a'], conduct: 0.02 },
  { id: WALL, name: 'wall', family: 'static', density: 10000, palette: ['#2b4566'], conduct: 0 },
  powder({
    id: SAND,
    name: 'sand',
    density: 160,
    friction: 0.1,
    palette: ['#e2bf72', '#d4ad5f', '#ecd08a', '#c99f52'],
    hotAt: 900,
    hotTo: MOLTEN_GLASS,
  }),
  liquid({
    id: WATER,
    name: 'water',
    density: 100,
    dispersion: 5,
    palette: ['#7cb8f0', '#4b91e4', '#3577d6', '#2a62bb'],
    hotAt: 100,
    hotTo: STEAM,
    coldAt: -1,
    coldTo: ICE,
  }),
  powder({
    id: DIRT,
    name: 'dirt',
    density: 140,
    friction: 0.45,
    palette: ['#7a5232', '#6a4529', '#8a5f3a', '#5c3b22'],
  }),
  powder({
    // Light enough to float on water; it piles steeply and keeps what it touches cold.
    id: SNOW,
    name: 'snow',
    density: 50,
    friction: 0.7,
    drift: 0.3,
    palette: ['#f4fbff', '#e3eef8', '#ffffff', '#d2e2f0'],
    startTemp: -10,
    conduct: 0.15,
    source: 'cold',
    hotAt: 1,
    hotTo: WATER,
  }),
  liquid({
    id: LAVA,
    name: 'lava',
    density: 250,
    viscosity: 0.8,
    dispersion: 2,
    palette: ['#ffe27a', '#ffa236', '#ec5f1f', '#b8361a'],
    effect: 'glow',
    startTemp: 1200,
    capacity: 6,
    source: 'warm',
    coldAt: 700,
    coldTo: STONE,
  }),
  powder({
    // Heavier than salt water, so a seed dropped in the sea sinks and can sprout there.
    id: GRASS_SEED,
    name: 'grass seeds',
    density: 120,
    friction: 0.3,
    palette: ['#9bc45a', '#c9b46a', '#7ea544', '#b39a52'],
    conduct: 0.15,
    igniteAt: 200,
    burnLife: 40,
  }),
  powder({
    // Chunky: high friction, so it heaps; a hard knock against the glass breaks it to gravel.
    id: STONE,
    name: 'stone',
    density: 250,
    friction: 0.8,
    palette: ['#8a8f99', '#767b86', '#9ca1aa', '#666a74'],
    conduct: 0.6,
    capacity: 2,
    hotAt: 1400,
    hotTo: LAVA,
    shatter: GRAVEL,
  }),
  powder({
    id: MUD,
    name: 'mud',
    density: 180,
    friction: 0.6,
    palette: ['#5a3f2a', '#4c3423', '#664a32', '#3f2b1d'],
    conduct: 0.4,
    hotAt: 110,
    hotTo: DIRT,
  }),
  gas({
    id: STEAM,
    name: 'steam',
    palette: ['#c7d6e6', '#b3c4d6', '#d9e4ef', '#a4b6ca'],
    startTemp: 110,
    life: 90,
    lifeSpread: 120,
    rise: 0.6,
    decayA: WATER,
    decayAChance: 0.5,
  }),
  powder({
    // Floats on water and melts back into it once warmed past 0 °C.
    id: ICE,
    name: 'ice',
    density: 90,
    friction: 0.9,
    palette: ['#cfeaf7', '#a9d6ee', '#e8f6fd', '#93c4e0'],
    startTemp: -10,
    conduct: 0.4,
    capacity: 2,
    hotAt: 1,
    hotTo: WATER,
  }),
  liquid({
    id: MOLTEN_GLASS,
    name: 'molten glass',
    density: 230,
    viscosity: 0.85,
    dispersion: 2,
    palette: ['#ffd27a', '#ffb347', '#ff8a2a', '#d9651c'],
    effect: 'glow',
    startTemp: 1000,
    capacity: 3,
    coldAt: 600,
    coldTo: GLASS,
  }),
  powder({
    id: GLASS,
    name: 'glass',
    density: 200,
    friction: 0.9,
    palette: ['#cfe9f2', '#a7d3e3', '#e9f7fb', '#8fc0d4'],
    effect: 'twinkle',
    conduct: 0.4,
    hotAt: 1000,
    hotTo: MOLTEN_GLASS,
    shatter: GLITTER,
  }),
  gas({
    id: FIRE,
    name: 'fire',
    palette: ['#ffe066', '#ffb03a', '#ff7a2a', '#e8481e'],
    effect: 'flicker',
    startTemp: 700,
    source: 'hot',
    life: 14,
    lifeSpread: 18,
    rise: 0.7,
    decayA: SMOKE,
    decayAChance: 0.45,
    decayB: ASH,
    decayBChance: 0.15,
  }),
  gas({
    id: SMOKE,
    name: 'smoke',
    palette: ['#5c5f66', '#4a4d54', '#6e7178', '#3e4148'],
    startTemp: 60,
    life: 60,
    lifeSpread: 100,
    rise: 0.5,
  }),
  powder({
    id: ASH,
    name: 'ash',
    density: 40,
    friction: 0.35,
    drift: 0.5,
    palette: ['#9a9a9a', '#868686', '#b0b0b0', '#787878'],
    conduct: 0.1,
  }),
  powder({
    id: OBSIDIAN,
    name: 'obsidian',
    density: 260,
    friction: 0.95,
    palette: ['#2a2238', '#1b1626', '#3d3350', '#120e1a'],
    effect: 'twinkle',
    conduct: 0.3,
  }),
  powder({
    id: GRAVEL,
    name: 'gravel',
    density: 220,
    friction: 0.75,
    palette: ['#7d7d84', '#69696f', '#94949a', '#56565c'],
    conduct: 0.5,
  }),
  powder({
    id: CLAY,
    name: 'clay',
    density: 200,
    friction: 0.7,
    palette: ['#b6735a', '#a3644d', '#c88468', '#8f5440'],
    conduct: 0.4,
    hotAt: 350,
    hotTo: BRICK,
  }),
  powder({
    id: BRICK,
    name: 'brick',
    density: 210,
    friction: 0.95,
    palette: ['#9c4a32', '#86402b', '#b0573b', '#743626'],
    conduct: 0.2,
    capacity: 2,
  }),
  liquid({
    id: SALT_WATER,
    name: 'salt water',
    density: 110,
    dispersion: 5,
    palette: ['#6fb0dc', '#3f8fc4', '#2f78b0', '#25659a'],
    hotAt: 102,
    hotTo: SALT,
    hotAlt: STEAM,
    hotAltChance: 0.5,
    coldAt: -8,
    coldTo: ICE,
  }),
  powder({
    id: SALT,
    name: 'salt',
    density: 130,
    friction: 0.05,
    palette: ['#f2f2ee', '#dcdcd6', '#ffffff', '#c8c8c2'],
  }),
  powder({
    id: SULFUR,
    name: 'sulfur',
    density: 140,
    friction: 0.4,
    palette: ['#e8d23a', '#d4bd28', '#f6e45a', '#bba41e'],
    igniteAt: 250,
    burnLife: 30,
  }),
  liquid({
    id: ACID,
    name: 'acid',
    density: 115,
    dispersion: 4,
    palette: ['#a4ff6a', '#7ef03a', '#5ed42a', '#46b01e'],
    effect: 'twinkle',
    hotAt: 110,
    hotTo: STEAM,
  }),
  powder({
    id: GLITTER,
    name: 'glitter',
    density: 120,
    friction: 0.2,
    drift: 0.6,
    palette: ['#f2a6e8', '#a6e2f2', '#f2e6a6', '#b6f2a6'],
    effect: 'glitter',
    igniteAt: 600,
    burnLife: 12,
  }),
  liquid({
    id: NECTAR,
    name: 'nectar',
    density: 95,
    viscosity: 0.3,
    dispersion: 3,
    palette: ['#ffd970', '#f4c74a', '#e6b13a', '#c9951f'],
    hotAt: 45,
    hotTo: HONEY,
  }),
  liquid({
    id: HONEY,
    name: 'honey',
    density: 140,
    viscosity: 0.93,
    dispersion: 1,
    palette: ['#f0b840', '#e0a028', '#c98a1c', '#a86e12'],
    igniteAt: 300,
    burnLife: 30,
  }),
  liquid({
    id: BERRY_JUICE,
    name: 'berry juice',
    density: 105,
    dispersion: 4,
    palette: ['#c8324e', '#9c1f3a', '#841a31', '#681327'],
    hotAt: 100,
    hotTo: SUGAR,
    hotAlt: STEAM,
    hotAltChance: 0.5,
  }),
  powder({
    id: SUGAR,
    name: 'sugar',
    density: 120,
    friction: 0.2,
    palette: ['#f6f2f4', '#e6dfe3', '#ffffff', '#d6ced2'],
    effect: 'twinkle',
    igniteAt: 250,
    burnLife: 25,
  }),
  powder({
    id: COAL,
    name: 'coal',
    density: 150,
    friction: 0.8,
    palette: ['#2a2a2e', '#1c1c20', '#3a3a40', '#121214'],
    conduct: 0.3,
    igniteAt: 400,
    burnLife: 220,
  }),
  liquid({
    id: OIL,
    name: 'oil',
    density: 80,
    viscosity: 0.2,
    dispersion: 4,
    palette: ['#5a4a2c', '#4f4026', '#3a2f1c', '#2a2214'],
    conduct: 0.2,
    igniteAt: 180,
    burnLife: 160,
    poolFire: true,
  }),
  liquid({
    id: SLIME,
    name: 'slime',
    density: 120,
    viscosity: 0.7,
    dispersion: 1,
    palette: ['#8ae874', '#6fd45a', '#58b848', '#44983a'],
  }),
  powder({
    id: GUNPOWDER,
    name: 'gunpowder',
    density: 130,
    friction: 0.4,
    palette: ['#4a4a50', '#38383e', '#5c5c62', '#2c2c30'],
    igniteAt: 150,
    explosive: true,
  }),
  liquid({
    // Magic: floats on everything and shimmers purple, pink and cyan.
    id: AETHER,
    name: 'aether',
    density: 50,
    dispersion: 5,
    palette: ['#b07ae8', '#8a4ad0', '#6a3ab8', '#4a2690'],
    effect: 'aether',
    conduct: 0.1,
  }),
  powder({
    // Sinks through everything.
    id: GOLD_DUST,
    name: 'gold dust',
    density: 400,
    friction: 0.3,
    palette: ['#f2c84a', '#d4a82a', '#fff08a', '#b88a1a'],
    effect: 'twinkle',
    conduct: 0.8,
  }),
  powder({
    id: CRYSTAL,
    name: 'crystal',
    density: 180,
    friction: 0.95,
    palette: ['#c8a6f2', '#a888e0', '#e6d4ff', '#8a6ac8'],
    effect: 'glitter',
  }),
  {
    // Anchored: trunks and planks stay where they are put (trees grow it).
    id: WOOD,
    name: 'wood',
    family: 'static',
    density: 10000,
    palette: ['#8a5a2b', '#6b4220', '#9c6a38', '#5a3618'],
    conduct: 0.1,
    capacity: 2,
    igniteAt: 300,
    burnLife: 160,
    buriedTo: COAL,
  },
  {
    id: LEAVES,
    name: 'leaves',
    family: 'static',
    density: 10000,
    palette: ['#4f8f3a', '#3f7a2e', '#62a548', '#336626'],
    conduct: 0.1,
    igniteAt: 200,
    burnLife: 25,
    buriedTo: OIL,
  },
  powder({
    id: BERRIES,
    name: 'berries',
    density: 110,
    friction: 0.5,
    palette: ['#c8324a', '#a3253b', '#e4506a', '#86182c'],
    igniteAt: 300,
    burnLife: 30,
    shatter: BERRY_JUICE,
  }),
  gas({
    // Flies out of explosions and from Aether touched by fire; lights what it touches.
    id: SPARK,
    name: 'spark',
    palette: ['#fff6a0', '#ffd84a', '#ff9a3a', '#ffffff'],
    effect: 'flicker',
    hidden: true,
    startTemp: 800,
    source: 'hot',
    life: 6,
    lifeSpread: 14,
    rise: 0.25,
  }),
  powder({
    id: FLOWER_SEED,
    name: 'flower seeds',
    density: 120,
    friction: 0.3,
    palette: ['#e98aa2', '#5c4a2a', '#f4d35e', '#7a6038'],
    conduct: 0.15,
    igniteAt: 200,
    burnLife: 40,
  }),
  powder({
    id: BERRY_SEED,
    name: 'berry seeds',
    density: 120,
    friction: 0.3,
    palette: ['#b8324a', '#6a4a2a', '#8a2438', '#7ea544'],
    conduct: 0.15,
    igniteAt: 200,
    burnLife: 40,
  }),
  powder({
    // Also the oak's fruit: it hangs in the crown until a shake knocks it down.
    id: ACORN,
    name: 'acorns',
    density: 150,
    friction: 0.5,
    palette: ['#8a5a2b', '#6b4220', '#b07a3f', '#5a3a1c'],
    conduct: 0.15,
    igniteAt: 250,
    burnLife: 60,
  }),
  powder({
    id: PINE_CONE,
    name: 'pine cones',
    density: 130,
    friction: 0.6,
    palette: ['#7a4f2a', '#5c3b1f', '#93623a', '#4a2f18'],
    conduct: 0.15,
    igniteAt: 250,
    burnLife: 60,
  }),
  powder({
    id: CACTUS_SEED,
    name: 'cactus seeds',
    density: 120,
    friction: 0.2,
    palette: ['#2a2a22', '#5f9a4a', '#3a3a2c', '#4a7f3a'],
    conduct: 0.15,
    igniteAt: 300,
    burnLife: 30,
  }),
  powder({
    // Fine and floaty; it still sinks in salt water, where it grows.
    id: SEAWEED_SPORE,
    name: 'seaweed spores',
    density: 115,
    friction: 0.2,
    drift: 0.3,
    palette: ['#3f7a4a', '#2f6038', '#5a9a62', '#7ab884'],
    conduct: 0.15,
    igniteAt: 200,
    burnLife: 20,
  }),
  powder({
    id: MUSHROOM_SPORE,
    name: 'mushroom spores',
    density: 115,
    friction: 0.2,
    drift: 0.3,
    palette: ['#c8584a', '#f2e6d8', '#a34438', '#d8c8b8'],
    conduct: 0.15,
    igniteAt: 200,
    burnLife: 20,
  }),
  part({
    id: GRASS,
    name: 'grass',
    palette: ['#5fae3e', '#4c9a32', '#74c24c', '#3f852a'],
    igniteAt: 180,
    burnLife: 12,
  }),
  part({
    id: DRY_GRASS,
    name: 'dry grass',
    palette: ['#c2a85a', '#ae9448', '#d4bc6c', '#9a823c'],
    igniteAt: 150,
    burnLife: 10,
  }),
  part({
    id: STEM,
    name: 'stem',
    palette: ['#4f9a3a', '#3f852e', '#5fae46', '#367426'],
    igniteAt: 180,
    burnLife: 12,
  }),
  part({
    // A flower's colour is its plant's: the cell's shade is set, not random.
    id: FLOWER,
    name: 'flower',
    palette: [
      '#f27fa6', // pink
      '#f4d35e', // yellow
      '#f6f0ff', // white
      '#b58cf2', // lilac
      '#e8483f', // red
      '#f5963a', // orange
      '#6f9bef', // blue
      '#d659c9', // magenta
    ],
    igniteAt: 180,
    burnLife: 10,
  }),
  part({
    id: ROOT,
    name: 'root',
    palette: ['#b08a5c', '#9c784c', '#c09a6a', '#8a6a42'],
    igniteAt: 300,
    burnLife: 40,
  }),
  part({
    id: NEEDLES,
    name: 'pine needles',
    palette: ['#2f6a3a', '#26582f', '#3a7a44', '#1f4a28'],
    igniteAt: 200,
    burnLife: 25,
  }),
  part({
    // Burns a little slower than leaves, and needs almost no water.
    id: CACTUS,
    name: 'cactus',
    palette: ['#4f9a4a', '#43863f', '#9ad08a', '#3a7a36'],
    conduct: 0.2,
    capacity: 2,
    igniteAt: 300,
    burnLife: 45,
  }),
  part({
    // Burns only out of the water, like its spores (see plantFire.ts).
    id: SEAWEED,
    name: 'seaweed',
    palette: ['#3f8a4a', '#2f7038', '#55a05e', '#26602e'],
    igniteAt: 200,
    burnLife: 15,
  }),
  part({
    id: MUSHROOM,
    name: 'mushroom stalk',
    palette: ['#efe6d6', '#e0d4c0', '#f8f2e8', '#d4c6ae'],
    igniteAt: 200,
    burnLife: 20,
  }),
  part({
    // Glows softly in the dark.
    id: MUSHROOM_CAP,
    name: 'mushroom cap',
    palette: ['#d8433a', '#c2372f', '#e05a48', '#f6eee2'],
    effect: 'pulse',
    igniteAt: 200,
    burnLife: 20,
  }),
  powder({
    id: DRY_LEAVES,
    name: 'dry leaves',
    hidden: true,
    density: 30,
    friction: 0.6,
    drift: 0.6,
    palette: ['#b0703a', '#9a5a2a', '#c8884a', '#80481e'],
    conduct: 0.1,
    igniteAt: 150,
    burnLife: 15,
  }),
  egg(CHICKEN_EGG, 'chicken egg', ['#f2e8d4', '#ffffff', '#d8c8a8']),
  egg(DUCK_EGG, 'duck egg', ['#dfeee6', '#f6fbf8', '#b8d4c4']),
  egg(FROG_SPAWN, 'frog spawn', ['#cfe6d0', '#3a4a3a', '#f0faf0']),
  egg(TURTLE_EGG, 'turtle egg', ['#f2ead8', '#fffaf0', '#d4c4a0']),
  egg(PENGUIN_EGG, 'penguin egg', ['#e6eef4', '#ffffff', '#bccbd8']),
  egg(SQUIRREL_EGG, 'squirrel egg', ['#c8946a', '#e8b88e', '#a07450']),
  egg(FISH_ROE, 'fish roe', ['#f4a46a', '#ffd0a0', '#d87a3a']),
  egg(DOG_EGG, 'dog egg', ['#f0dcc0', '#b0562a', '#ffffff', '#d4bc98']),
  powder({
    // Stands like a stick (it never slides); shades are set per cell by dynamite.ts:
    // red, dark red, highlight, shadow, paper band, fuse cord, burning tip, red.
    id: DYNAMITE,
    name: 'dynamite',
    density: 130,
    friction: 1,
    palette: [
      '#d8343c',
      '#c02a32',
      '#f2707a',
      '#961c24',
      '#efe2c0',
      '#4a3a2a',
      '#ffd84a',
      '#d8343c',
    ],
    effect: 'fuse',
    conduct: 0.15,
    igniteAt: 150,
    explosive: true,
    steady: true,
  }),
  egg(CAT_EGG, 'cat egg', ['#f0a04a', '#b85e22', '#ffe0b0']),
];

export const MATERIALS: readonly Material[] = ENTRIES.map((e) => ({ ...BASE, ...e }));

/** Number of materials; ids run from 0 to MATERIAL_COUNT - 1. */
export const MATERIAL_COUNT = MATERIALS.length;

/*
 * Flat lookup tables built from MATERIALS, indexed by material id, for the hot loops:
 * reading a typed array is much cheaper than reading a field of a Material object.
 */
export const FAMILY_EMPTY = 0;
export const FAMILY_STATIC = 1;
export const FAMILY_POWDER = 2;
export const FAMILY_SOLID = 3;
export const FAMILY_LIQUID = 4;
export const FAMILY_GAS = 5;

const FAMILY_CODES: Record<Family, number> = {
  empty: FAMILY_EMPTY,
  static: FAMILY_STATIC,
  powder: FAMILY_POWDER,
  solid: FAMILY_SOLID,
  liquid: FAMILY_LIQUID,
  gas: FAMILY_GAS,
};

/** Family code per material. */
export const FAMILY = Uint8Array.from(MATERIALS, (m) => FAMILY_CODES[m.family]);
export const DENSITY = Uint16Array.from(MATERIALS, (m) => m.density);
export const FRICTION = Float32Array.from(MATERIALS, (m) => m.friction);
export const VISCOSITY = Float32Array.from(MATERIALS, (m) => m.viscosity);
export const DISPERSION = Uint8Array.from(MATERIALS, (m) => m.dispersion);
export const DRIFT = Float32Array.from(MATERIALS, (m) => m.drift);
/** 1 if a heavier material can sink through this one (liquids and gases). */
export const FLUID = Uint8Array.from(MATERIALS, (m) =>
  m.family === 'liquid' || m.family === 'gas' ? 1 : 0,
);

export const START_TEMP = Int16Array.from(MATERIALS, (m) => m.startTemp);
export const CONDUCT = Float32Array.from(MATERIALS, (m) => m.conduct);
/** 1 / capacity: the share of an exchanged amount of heat that changes the temperature. */
export const INV_CAPACITY = Float32Array.from(MATERIALS, (m) => 1 / m.capacity);
export const SOURCE_NONE = 0;
export const SOURCE_HOT = 1;
export const SOURCE_COLD = 2;
export const SOURCE_WARM = 3;
const SOURCE_CODES = { none: SOURCE_NONE, hot: SOURCE_HOT, cold: SOURCE_COLD, warm: SOURCE_WARM };
export const SOURCE = Uint8Array.from(MATERIALS, (m) => SOURCE_CODES[m.source]);
export const HOT_AT = Int16Array.from(MATERIALS, (m) => m.hotAt);
export const HOT_TO = Uint8Array.from(MATERIALS, (m) => m.hotTo);
export const HOT_ALT = Uint8Array.from(MATERIALS, (m) => m.hotAlt);
export const HOT_ALT_CHANCE = Float32Array.from(MATERIALS, (m) => m.hotAltChance);
export const COLD_AT = Int16Array.from(MATERIALS, (m) => m.coldAt);
export const COLD_TO = Uint8Array.from(MATERIALS, (m) => m.coldTo);
export const IGNITE_AT = Int16Array.from(MATERIALS, (m) => m.igniteAt);
export const BURN_LIFE = Uint8Array.from(MATERIALS, (m) => m.burnLife);
export const BURIED_TO = Uint8Array.from(MATERIALS, (m) => m.buriedTo);
export const POOL_FIRE = Uint8Array.from(MATERIALS, (m) => (m.poolFire ? 1 : 0));
export const EXPLOSIVE = Uint8Array.from(MATERIALS, (m) => (m.explosive ? 1 : 0));
export const SHATTER = Uint8Array.from(MATERIALS, (m) => m.shatter);
export const STEADY = Uint8Array.from(MATERIALS, (m) => (m.steady ? 1 : 0));

export const GAS_LIFE = Uint8Array.from(MATERIALS, (m) => m.life);
export const GAS_LIFE_SPREAD = Uint8Array.from(MATERIALS, (m) => m.lifeSpread);
export const RISE = Float32Array.from(MATERIALS, (m) => m.rise);
export const DECAY_A = Uint8Array.from(MATERIALS, (m) => m.decayA);
export const DECAY_A_CHANCE = Float32Array.from(MATERIALS, (m) => m.decayAChance);
export const DECAY_B = Uint8Array.from(MATERIALS, (m) => m.decayB);
export const DECAY_B_CHANCE = Float32Array.from(MATERIALS, (m) => m.decayBChance);

export const EFFECT_NONE = 0;
export const EFFECT_GLOW = 1;
export const EFFECT_FLICKER = 2;
export const EFFECT_GLITTER = 3;
export const EFFECT_AETHER = 4;
export const EFFECT_TWINKLE = 5;
export const EFFECT_PULSE = 6;
export const EFFECT_FUSE = 7;
const EFFECT_CODES: Record<Effect, number> = {
  none: EFFECT_NONE,
  glow: EFFECT_GLOW,
  flicker: EFFECT_FLICKER,
  glitter: EFFECT_GLITTER,
  aether: EFFECT_AETHER,
  twinkle: EFFECT_TWINKLE,
  pulse: EFFECT_PULSE,
  fuse: EFFECT_FUSE,
};
export const EFFECT = Uint8Array.from(MATERIALS, (m) => EFFECT_CODES[m.effect]);
