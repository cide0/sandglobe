# Sandglobe — build plan

Dec 18, 2026 · @Elias

## Vision and goals

Sandglobe is a front-end-only, pixel-art “falling sand” toy: a big glass ball you fill with sand, snow, water, honey, oil, lava and more, then shake to watch everything mix, melt, burn and settle. It runs in the browser, works as well on a phone as on a desktop, and is hosted for free on GitHub Pages.

**Core experience**

1. Start from an empty globe or a preset scene (forest, house, beach, volcano, winter), then pick a material from a palette and paint or pour it into the ball with a finger or mouse.
2. Shake, tilt or swirl the ball; the contents slosh, fly and collide with momentum.
3. Materials react with each other on their own: lava turns sand into molten glass, water into steam and stone, oil into fire. Combining things discovers new materials, seeds and eggs; seeds grow into plants and eggs hatch into animals that wander around the globe.
4. Everything, the ball included, is drawn as crisp pixel art, and every grain or droplet is a single pixel. The action has sound (pouring, sloshing, sizzling, crackling), and any moment can be saved as a GIF.

**Goals**

- Each material should *feel* like itself: sand piles, water levels out fast, honey oozes, oil floats, lava creeps and glows.
- A steady 60 fps on a mid-range phone, with the largest grid that holds that frame rate: 256 × 256 by default (about 50,000 live cells inside the ball).
- One-handed, touch-first controls; no feature that needs a keyboard or hover.
- A static build only: no backend, no accounts, no server costs.
- Adding a new material should be a small, local change (one table entry, optional reactions, one test).

**Non-goals for the first version**

- Rigid bodies or real fluid dynamics: this is a cellular automaton, tuned to look right, not to be physically exact.
- Multiplayer, user accounts, or server-side saving.
- Native app store builds (a PWA install is enough).

## Tech stack and hosting

Use Vite with TypeScript and the plain Canvas 2D API, with no UI framework and no backend. The simulation is a few tight loops over typed arrays, and a framework would add weight without helping them.

| Concern | Choice | Why |
| --- | --- | --- |
| Build tool | Vite | Fast dev server, static `dist/` output, trivial Pages deploy |
| Language | TypeScript (strict) | Material tables and cell flags stay type-safe |
| Rendering | Canvas 2D, `ImageData` blitted to a small canvas, scaled up with `image-rendering: pixelated` | One pixel per cell, crisp at any size |
| UI | Vanilla TS + CSS (a few DOM elements) | The toolbar is small; no framework needed |
| Tests | Vitest | Runs sim rules headless, locally only (npm test); not part of the pipeline |
| Lint / format | ESLint + Prettier | Consistent code for humans and agents |
| Hosting | GitHub Pages, deployed by GitHub Actions | Free, HTTPS, no server |
| Optional later | Web Worker + `OffscreenCanvas`, PWA manifest + service worker | Only if profiling shows the main thread is the bottleneck |
| Sound | Web Audio API, effects synthesized in code | No audio files to download; volume follows what the sim is doing |
| GIF export | gifenc (small npm library), run in a Web Worker | Fast encoding without freezing the game |
| Progress saving | localStorage (one JSON save) | Discoveries and the last globe stay in the browser; no backend |
| Share links | Built-in CompressionStream + URL hash | The whole globe fits in the link; nothing stored on a server |
| Licence | MIT | Simple, permissive, standard for small open-source games |

**GitHub Pages notes**

- The repo is public, so GitHub Pages is free on a free GitHub account; private repos would need a paid plan ([GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)).
- In the repo, set *Settings → Pages → Source* to **GitHub Actions**.
- The pipeline does one thing: on every push to `main`, it builds the site and publishes it. It is GitHub’s standard Pages deploy workflow (the one Vite’s docs show for GitHub Pages): checkout, set up Node, `npm ci`, `npm run build`, then the official `actions/configure-pages`, `actions/upload-pages-artifact` (the `dist/` folder) and `actions/deploy-pages` steps ([GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)).
- No tests, lint or pull-request checks run in the pipeline; those are run locally.
- Set Vite’s `base` to `'./'` (relative paths) so the site works under `https://<user>.github.io/<repo>/` and on any custom domain without changes.

## Repository setup

The empty repo gets a working skeleton first: tooling, docs for humans and agents, and a deploy pipeline that publishes a blank globe. Everything after that is feature work.

**Folder structure**

```text
/
├─ index.html
├─ src/
│  ├─ main.ts              # bootstrap, game loop (fixed timestep)
│  ├─ sim/                 # pure, DOM-free simulation
│  │  ├─ grid.ts           # typed arrays, circular mask, cell helpers
│  │  ├─ materials.ts      # the material table (single source of truth)
│  │  ├─ behaviours/       # powder.ts, liquid.ts, gas.ts, fire.ts, explosion.ts
│  │  ├─ reactions.ts      # pairwise reaction table
│  │  ├─ heat.ts           # temperature diffusion and phase changes
│  │  ├─ motion.ts         # gravity vector, shake impulses, velocity
│  │  ├─ plants.ts         # growth tips and species rules
│  │  ├─ events.ts         # per-tick counters + "first created" events
│  │  └─ step.ts           # one simulation tick
│  ├─ creatures/           # eggs, animal species, state machines
│  ├─ progress/            # recipes.ts (unlock tree + hints), save.ts (localStorage)
│  ├─ share/               # encode/decode globe <-> link, .sandglobe files
│  ├─ scenes/              # forest, house, beach, volcano, winter + loader
│  ├─ render/
│  │  ├─ renderer.ts       # ImageData, colour variation, glow, shimmer
│  │  ├─ sprites.ts        # animal and egg sprites
│  │  └─ globe.ts          # ball outline, glass shine, base sprite
│  ├─ audio/               # Web Audio engine + 8-bit style effects
│  ├─ export/              # gif.ts (recorder) + gifWorker.ts (encoder)
│  ├─ input/
│  │  ├─ pointer.ts        # pour, erase, drag animals, drag-to-shake
│  │  └─ deviceMotion.ts   # tilt and shake on phones
│  ├─ ui/                  # toolbar, palette, scene picker, discovery book, styles
│  └─ util/                # rng.ts (xorshift), math.ts
├─ public/                 # favicon.svg, favicon.ico, apple-touch-icon.png,
│                          # icon-192.png, icon-512.png, manifest, sprites, pixel font
├─ tests/                  # Vitest specs (run locally)
├─ .github/workflows/deploy.yml
├─ AGENTS.md
├─ README.md
├─ LICENSE                 # MIT
├─ .gitignore
├─ .editorconfig
├─ package.json, tsconfig.json, vite.config.ts
└─ eslint.config.js, .prettierrc
```

**AGENTS.md** — instructions for coding agents (and a fast onboarding page for humans):

- What the project is, in two sentences, and a link to this plan.
- Commands: `npm run dev`, `npm run build`, `npm test`, `npm run lint`, `npm run typecheck`.
- Architecture map: `sim/` is pure and DOM-free; `render/`, `input/` and `ui/` talk to the browser.
- Hot-loop rules: typed arrays only, no allocations, no closures or `Array` methods inside the per-cell loop.
- How to add a material: one entry in `materials.ts`, optional rows in `reactions.ts`, one test in `tests/`.
- Every new material, seed or egg needs an unlock recipe and a hint in `src/progress/recipes.ts`; the reachability test must still pass.
- How to add an animal: a sprite sheet in `public/sprites/`, a species entry in `src/creatures/`, and its egg’s hatch condition.
- How to add a scene: one file in `src/scenes/` plus its 256 × 256 layout image, and a thumbnail in the picker.
- Mobile rules: every control at least 44 × 44 px, no hover-only behaviour, test at 360 px wide.
- Definition of done: lint, type-check, tests and build pass locally (the pipeline only builds and deploys); checked in the browser with the Claude in Chrome extension, including a phone-sized window; then handed to the user to verify.
- Do not: add a backend, add a UI framework, commit `dist/`, add tests or lint steps to the deploy workflow, or change it without saying so.
- Workflow for every step and every new feature: build → local checks → test in the browser with the Claude in Chrome extension (console clean, feature works, phone-sized window, GIF of it working) → report to the user with what to verify → **stop and wait**. Never commit or push: the user verifies, commits and pushes, then says when to continue.

**README.md** — for visitors: the Sandglobe name and icon, a GIF made with the app’s own export, the live link, how to play, the material list, local dev commands, and the licence.

**.gitignore**

```text
node_modules/
dist/
coverage/
.vite/
*.log
.env
.env.*
.DS_Store
Thumbs.db
.idea/
.vscode/*
!.vscode/extensions.json
```

**Other setup files:** `.editorconfig` (2 spaces, LF), a `LICENSE` (MIT), `package.json` scripts for every command above, and `.github/workflows/deploy.yml` that builds and deploys on every push to `main`.

## Simulation engine

The world is a square cellular-automaton grid (256 × 256 by default, about 50,000 live cells inside the ball) where only the cells inside a circle are live; everything outside the circle is glass wall. Each tick, every live cell looks at its neighbours and decides whether to move, swap, react or change temperature, following the classic “falling sand” approach used by games like Noita and The Powder Toy.

**Data layout (struct of arrays, one entry per cell)**

| Array | Type | Holds |
| --- | --- | --- |
| `type` | `Uint8Array` | Material id (0 = empty, 1 = wall, ...) |
| `shade` | `Uint8Array` | Random colour variation, fixed when the cell is created, so sand looks grainy |
| `temp` | `Int16Array` | Temperature in °C |
| `life` | `Uint8Array` | Timer for fire, steam, smoke, cooling glass |
| `vx`, `vy` | `Float32Array` | Velocity in cells per tick, for momentum when shaken |
| `flags` | `Uint8Array` | “Updated this tick” bit, wet bit, burning bit |
| `mask` | `Uint8Array` | 1 inside the ball, 0 outside (precomputed once) |
| aux | Uint16Array | Plant species and growth stage, soil moisture, anchored bit |

**Movement rules by family**

- **Powder** (sand, snow, salt, ash, ...): try to move one step “down”, else diagonally down-left or down-right (random order). A per-material `friction` chance blocks diagonal moves, giving each powder its own pile angle: snow piles steeply, salt flows almost like liquid. Powders sink through any liquid or gas lighter than them by swapping places.
- **Liquid** (water, honey, oil, lava, molten glass): like powder, then spread sideways up to `dispersion` cells per tick. `viscosity` is the chance a liquid skips its move this tick, so honey and lava ooze while water rushes. Liquids layer by `density`: oil floats on water, honey sinks under it.
- **Gas** (steam, smoke, fire): the same rules with gravity reversed, plus random drift and a `life` countdown, after which steam condenses to water and smoke disappears.
- **Static** (the glass wall, and anchored scene structures such as tree trunks and house walls, until fire, lava or heat destroys them): never move.

**Gravity in any direction**

The ball can tilt and shake, so “down” is a vector `g = (gx, gy)`, not always +y. Each tick, `g` is snapped to the nearest of the 8 neighbour directions; “diagonal down” means the two neighbours on either side of it. The grid is scanned starting from the side gravity points to (bottom-up for normal gravity, left-to-right when tilted left, and so on), alternating the horizontal direction every tick to avoid a sideways bias.

**Momentum and shaking**

Every movable cell carries a velocity. Gravity and shake impulses add to it; each tick a cell travels `round(v)` cells along a Bresenham line and stops at the first blocked cell, losing some speed and scattering a little to the side. This is what makes sand spray up the wall and water slosh back when you shake. Velocity decays quickly through friction, so a resting pile costs almost nothing to simulate.

**Tick loop**

- Fixed timestep of 60 ticks per second with an accumulator; at most 3 ticks per animation frame so slow devices slow down instead of freezing.
- Order inside one tick: apply motion (gravity + shake), move cells, run reactions, diffuse heat, grow plants, update animals, then render.
- A seeded xorshift random number generator, so tests and shared scenes are repeatable.
- Grid size adapts to the device: on first load a one-second hidden benchmark fills a test ball and picks the largest size (256, 224 or 192) that ticks in under 6 ms. The result is cached in localStorage. To make 256 the usual result, the grid is split into 16 × 16 chunks from the start, and chunks where nothing moved last tick are skipped.

## Materials catalog

Sandglobe has about 40 materials, plus 8 seed types and 7 eggs (see Plants and seeds, and Eggs and animals). The player starts with 6 and discovers the rest by combining things (see Discovery and unlocking). Every material is one entry in `materials.ts` with the same fields: `family`, `density` (relative, water = 100), `viscosity` (0 to 1), `dispersion` (cells per tick), `friction`, `palette` (3 to 4 pixel colours), thermal values (`meltAt`, `boilAt`, `freezeAt`, `ignitesAt`, `conductivity`), and an optional `shimmer` effect for special looks such as glitter and Aether.

**Powders**

| Material | Feel | Signature behaviour |
| --- | --- | --- |
| Sand | Fine, mixes into everything | Sinks through liquids; turns into wet sand with water; melts into molten glass |
| Snow | Light, fluffy, clumps | Steep piles; keeps nearby water below 0 °C; melts near heat; flies far when shaken |
| Dirt | Clumpy | Where plants grow; turns to mud with water |
| Mud | Heavy, sticky | Slows animals down; pressed under sand it becomes clay |
| Clay | Dense, smooth | Bakes into brick with heat |
| Salt | Fast-flowing grains | Dissolves into water as salt water; one of the three gunpowder ingredients |
| Sugar | Sparkly white grains | Dissolves in water; caramelises (turns brown, then burns) near heat |
| Gravel | Coarse, heavy | Steep piles; crushes berries into juice |
| Ash | Very light, grey | Left by anything that burns; fertilises soil; turns water grey |
| Coal | Black lumps | Burns long and very hot |
| Sulfur | Bright yellow crystals | Dissolves in water as acid; gunpowder ingredient |
| Gunpowder | Dark grey grains | Explodes when lit: a burst of sparks that pushes everything outward (contained by the glass) |
| Glitter | Drifts slowly, twinkles | Cycles through colours; key ingredient of Aether |
| Gold dust | Heavy, shiny | Sinks through everything; glints when shaken |

**Chunky solids** (high friction, tumble in lumps; shaking never breaks anchored structures)

| Material | Feel | Signature behaviour |
| --- | --- | --- |
| Stone | Grey lumps | Loose chunks crack into gravel on a hard hit; melts back to lava only with long heat |
| Glass | Clear, light-catching | Melts to molten glass; loose chunks shatter into glitter on a hard hit; dissolved by nothing |
| Ice | Pale blue | Floats on water; melts above 0 °C; slippery for animals |
| Obsidian | Black, glossy | Lava cooled instantly by ice; heat-proof |
| Brick | Red-brown | Heat-proof; acid slowly eats it |
| Crystal | Pale violet, glows softly | Grows from glass touched by Aether; lights up neighbouring pixels |

**Liquids** (layer by density; lowest density floats on top)

| Liquid | Density | Feel | Signature behaviour |
| --- | --- | --- | --- |
| Aether (magic) | 50 | Silky, floats on everything | Deep purple with a holographic shimmer (hue sweeps purple → pink → cyan across the surface) and twinkling glitter pixels. Makes plants grow and bloom instantly, turns ash back into seedlings, stone into gold dust and glass into crystal; animals that touch it float gently for a few seconds. Fire passing over it becomes rainbow sparks. |
| Oil | 80 | Smooth | Floats on water; very flammable |
| Nectar | 95 | Thin, golden | Drips from flowers; turns to honey when warmed |
| Water | 100 | Fast, splashy | Levels out quickly; boils to steam; freezes next to snow; puts out fire |
| Berry juice | 105 | Thin, deep red | Stains sand pink; boils down to sugar |
| Salt water | 110 | Like water | Boils away, leaving salt; where seaweed grows |
| Acid | 115 | Bright green, fizzing | Slowly dissolves dirt, stone, brick and metal; neutralised by ash |
| Slime | 120 | Green, wobbly, sticks together | Moves in blobs, bounces off the glass when shaken |
| Honey | 140 | Very slow, sticky | Powders sink into it slowly; animals get sticky feet |
| Molten glass | 230 | Slow, glowing orange | Cools into glass |
| Lava | 250 | Slow, glowing | Very hot; burns, melts and boils its neighbours; cools to stone |

**Gases and energy**

| Material | Signature behaviour |
| --- | --- |
| Steam | Rises; condenses into droplets that run down the glass |
| Smoke | Rises and fades |
| Fire | Short-lived; spreads to anything flammable; becomes smoke and leaves ash |
| Spark | Flies out of explosions and fireworks of burning glitter; lights what it touches |

**Grown and built** (made by plants or placed in scenes; anchored until fire, lava, acid or heat destroys them)

| Material | Signature behaviour |
| --- | --- |
| Grass | One pixel thick on dirt; burns fast; grows on dirt or mud, no water needed |
| Wood | Trunks and planks; burns slowly to ash (a grown tree burns down whole once lit); buried and heated, it becomes coal |
| Leaves | Burn fast; buried in mud and heated, they become oil |
| Berries, acorns, pine cones | Loose fruit that drops when the globe is shaken; animals eat them |

Chunky solids move as clumps, so they read as solid lumps that still tumble inside the globe. Structures placed by scenes or grown by plants are anchored instead: they never move or break when the globe is shaken, only when a material that would normally destroy them reaches them.

## Discovery and unlocking

The player starts with 6 things in the palette: **sand, water, dirt, snow, lava and grass seeds**. Everything else is discovered by combining: the first time a material, seed or egg is *created* in your globe (by a reaction, by growth, or by hatching), it is unlocked and joins the palette for good. Progress is saved only in the browser, with no backend and no account.

**Rules**

- Something counts as discovered only when it is made in your globe while you play. Materials that are merely present, in a preset scene or a shared globe, do not unlock by being there, but anything you cause there counts: setting the forest scene on fire unlocks fire and ash.
- Each recipe is a reaction or growth rule that already exists in the simulation; the unlock system just watches for the first time each output appears (`events.ts` reports it).
- Every discovery is reachable from the starting 6. A unit test walks the recipe graph to prove it.

**Unlock tree** (tier = how many steps from the starting set)

| Tier | Discovery | How it is first made |
| --- | --- | --- |
| 0 | Sand, water, dirt, snow, lava, grass seeds | Available from the start |
| 1 | Steam | Lava boils water |
| 1 | Stone | Lava meets water |
| 1 | Mud | Dirt soaks up water |
| 1 | Ice | Water surrounded by snow freezes |
| 1 | Molten glass, glass | Lava heats sand until it melts; it cools into glass |
| 1 | Fire, smoke, ash | Lava touches grass; the fire burns out |
| 1 | Flower seeds | Some grass seeds planted in mud bloom into flowers |
| 2 | Obsidian | Lava meets ice |
| 2 | Gravel | A loose stone chunk hits the glass hard during a shake |
| 2 | Clay | Mud buried under sand is pressed into clay |
| 2 | Brick | Clay is baked by heat |
| 2 | Salt water | Water rests on stone for a while |
| 2 | Salt | Salt water boils away |
| 2 | Nectar | Grown flowers drip it |
| 2 | Berry seeds | Flower seeds planted in soil mixed with ash |
| 2 | Chicken egg | 10 flowers bloom at once |
| 3 | Acorns | Berry seeds planted in clay |
| 3 | Wood, leaves | The first tree finishes growing |
| 3 | Berries | A berry bush ripens |
| 3 | Berry juice | Berries crushed by gravel or stone, or squashed in a hard shake |
| 3 | Honey | Nectar warmed near (not touching) lava |
| 3 | Sulfur | Sometimes left behind when lava hits water |
| 3 | Duck egg | A chick wades into water |
| 3 | Frog spawn | Flowers grow on the edge of a mud pond |
| 4 | Pine cones | Acorns planted in snow |
| 4 | Cactus seeds | Any seed planted in hot, dry sand |
| 4 | Seaweed spores | Any seed planted under salt water |
| 4 | Mushroom spores | Any seed planted in mud, buried at least 5 cells deep |
| 4 | Sugar | Berry juice boils down |
| 4 | Coal | Wood heated while buried (no air) |
| 4 | Oil | Leaves buried in mud and heated |
| 4 | Acid | Sulfur dissolves in water |
| 4 | Slime | Mud mixed with nectar |
| 4 | Turtle egg | An egg rests in warm sand next to salt water |
| 4 | Penguin egg | An egg rests in snow next to ice |
| 4 | Squirrel egg | An oak tree grows to full size |
| 4 | Fish roe | Seaweed grows |
| 3 | Dog egg | An animal digs its way up out of deep dirt |
| 5 | Cat egg | A fish lies out of the water for a few seconds |
| 5 | Gunpowder | Coal, sulfur and salt touch each other |
| 5 | Glitter | A loose glass chunk shatters against the glass during a hard shake |
| 5 | **Aether** (magic fluid) | Glitter dissolves in nectar warmed by lava |
| 6 | Gold dust | Aether touches stone |
| 6 | Crystal | Aether touches glass |

The recipes above are the design target; exact chances and durations are tuning values in the reaction table.

**In the interface**

- The palette shows discovered items plus locked slots drawn as a “?” silhouette, and a counter (for example “14 / 52 discovered”).
- Tapping a locked slot shows a riddle hint (for Stone: “What happens when fire meets water?”). After about 5 minutes without progress, hints get more specific.
- Unlock animation (normal mode only): the pixel where the new thing first appeared flashes and throws out a ring of sparkles, a copy of its swatch flies from there into the palette, the palette does a little bounce, a short chiptune jingle plays, and a banner slides down for 2 seconds (“New: Glass!”); the new swatch has a small dot until first used.
- A **Discovery book** lists everything found, with a description, the recipe that found it, and the date.

**Saving progress (localStorage only)**

- One key, `sandglobe.save`, holding JSON: `version`, the list of discovered ids with dates, settings (sound on/off, chosen grid size), and the last globe (compressed the same way as share links) so the ball is as you left it.
- Saved after every discovery and when the page is hidden or closed (`visibilitychange`, `pagehide`). The whole save stays well under 100 KB.
- `version` allows migrating old saves when new materials are added; unknown ids are ignored, so an older save never breaks a newer game.
- If storage is unavailable (some private-browsing modes), the game still works and shows a small note that progress will not be kept.
- Settings include **Reset progress**. For development and testing, `?unlockAll` in the URL unlocks everything without touching the save.

**Sandbox mode**

- A switch at the top of the palette toggles between **Discovery** (normal play) and **Sandbox**. Every player can switch at any time.
- Sandbox shows every material, seed and egg, so you can test and build freely. Reactions, plants and animals behave exactly the same.
- Each mode keeps its own globe, so switching back returns you to where you were.
- Things created in Sandbox do not count as discoveries and trigger no unlock animation, so the discovery game stays meaningful. Your Discovery progress is never touched by Sandbox.

**Backup code**

- Settings → **Backup** shows a short code such as `SG1-7KQ2-M9XA-4TRB-HC3P`. It packs the list of discoveries (one bit per item, about 52 bits), a version number and a checksum into base32 text, so it is short enough to write down or send to yourself.
- The same backup is offered as a link (`.../#restore=...`), which restores with one tap on another device, and can be copied or shared with the Web Share API.
- **Restore** accepts the code or link, checks the checksum (so a typo is caught instead of silently loading the wrong thing), shows what will be added, and **merges** it with what the device already has: restoring never removes a discovery.
- Discovery dates are not in the code (to keep it short); restored items get the restore date.
- The code covers discoveries and settings only. To move a globe itself, use a share link.

## Interactions and heat

Reactions come from two simple systems working together: a **pairwise reaction table** for direct contact (“lava touches water”) and a **temperature field** for anything gradual (melting, boiling, cooling, glowing). Each tick a cell checks one random neighbour against the table, so reactions spread organically instead of all at once.

**Pairwise reactions (contact)**

| When | Touches | Chance per tick | Result |
| --- | --- | --- | --- |
| Lava | Water | High | Lava → stone, water → steam (sizzle burst); sometimes sulfur |
| Lava | Ice | High | Lava → obsidian, ice → water |
| Lava | Snow | High | Snow → water, often straight to steam |
| Lava | Oil / honey / plants / wood | High | Neighbour → fire (a forest or house catches) |
| Sand | Water | Medium | Sand → wet sand, water consumed slowly |
| Dirt | Water | Medium | Dirt → mud |
| Water | Stone | Very low | Water → salt water (minerals dissolve) |
| Salt | Water | Low | Salt dissolves; water → salt water |
| Sulfur | Water | Medium | Sulfur dissolves; water → acid |
| Mud | Nectar | Medium | Both → slime |
| Gravel / stone | Berries | High | Berries → berry juice |
| Coal + sulfur + salt | Each other | Medium | All three → gunpowder |
| Fire | Oil / honey / seeds | High | Neighbour ignites |
| Fire | Leaves / grass / other plant parts | High | Burns away fast, leaving ash; the fire runs along the whole plant, down into its roots |
| Fire | Poured wood / coal | Low | Burns for a long time, very hot; then ash |
| Fire | Seaweed and its spores | High out of the water, never in it | Burns away like other soft plants |
| Fire / spark | Gunpowder | Very high | Explosion: a ring of sparks and an outward push |
| Fire | Water / snow | High | Fire → steam or smoke (put out) |
| Acid | Dirt / stone / brick / plants | Medium | Dissolves them; the acid is used up |
| Acid | Ash | High | Neutralised into grey water |
| Water | Ash | Medium | Ash mixes in; water turns grey |
| Glitter | Warm nectar | Medium | Both → Aether |
| Aether | Plants / ash | High | Plants grow and bloom instantly; ash → seedlings |
| Aether | Stone / glass | Low | Stone → gold dust; glass → crystal |
| Aether | Fire | High | Fire → rainbow sparks |
| Steam | Wall near top of ball | Medium | Condenses to water droplets that run down the glass |

**Temperature field**

- Every cell has a temperature; each tick a fraction of the difference flows to neighbours, scaled by `conductivity` (stone and lava conduct well, snow and air poorly).
- Lava is a constant heat source until it cools below its solidify point and becomes stone; the glass wall slowly pulls the whole ball back to room temperature (20 °C).
- Phase changes come from thresholds in the material table:
  - Sand above about 1,000 °C (game scale) → molten glass, which glows orange and flows like slow lava; below about 600 °C → glass.
  - Water above 100 °C → steam; below 0 °C → ice. Snow and ice above 0 °C → water.
  - Oil and honey above their ignition point → fire. Nectar warmed to 40–90 °C → honey; berry juice and salt water boiled → sugar and salt; clay baked → brick; wood or leaves heated while buried → coal or oil.
- The renderer tints hot cells: lava and molten glass pulse between orange and yellow, heated stone glows dull red as it cools. That glow is most of the “wow” factor.

**Mixing rules**

Sand is “small and mixes with everything”: any powder can swap with a lighter liquid or gas, and when the ball is shaken, swaps between neighbouring powders are allowed too, so layers blend instead of staying in neat bands. Honey is the exception: powders that land in it slow almost to a stop, making nice suspended speckles.

The tables above are the starting rule set; each rule’s probability is a tuning knob, and tuning is expected to take a few rounds of play-testing.

## The globe and shaking

Shaking works like a real snow globe: when the ball accelerates, its contents feel the opposite push. In the ball’s frame, the force on every grain is `effectiveGravity = gravity − ballAcceleration`, so a hard jerk to the right throws everything left, and stopping suddenly sloshes it back.

**The ball**

- A perfect circle in the grid (radius about 124 cells in a 256 grid). Cells outside it are wall and never update.
- Collisions with the curved wall reflect velocity along the wall’s normal, so material rolls and swirls around the inside instead of sticking.
- Drawn with a thick pixel-art glass rim, a highlight arc in the upper left, and a small decorative base under it (wood or stone pedestal). The base doubles as the “grab here to shake” handle.

**Ways to shake**

| Input | Action | Effect |
| --- | --- | --- |
| Drag the base or rim (touch or mouse) | Ball follows the finger, then springs back to centre | Acceleration from the drag becomes the shake force |
| Two-finger drag anywhere on the ball | Same as above | Lets phone users shake without aiming for the base |
| Shake button | Plays a short random shake (about 0.6 s) | Works on any device, including desktop with a trackpad |
| Phone motion (`DeviceMotionEvent`) | Real shaking of the phone | Acceleration fed straight into the sim; iOS needs a one-time permission tap |
| Tilt (`DeviceOrientationEvent`) or tilt slider | Rotates the gravity direction | Material slides to the low side of the ball |
| Swirl gesture (circle drag on the base) | Spins the ball | Adds a sideways force tangent to the circle, creating a whirlpool |

The visible ball moves with the shake (a few pixels of offset and a small rotation wobble), so the motion is felt, not just simulated. All shake forces are clamped so contents fly dramatically but the sim never tunnels through the wall.

**Pouring**

Material appears where you touch inside the ball, sprayed in a soft circular brush (sizes: 1, 3, 6, 10 cells). Holding still keeps pouring. An eraser tool removes material, and a “Clear” button empties the ball (with a quick fade-out animation).

## Plants and seeds

Seeds are tiny powders you pour like sand. When one lands on the right soil (some also need water nearby), it sprouts and grows into a plant, pixel by pixel, over 10 to 60 seconds. Grown plants are anchored: shaking the globe never breaks them, but it does shake their fruit loose.

| Seed | Grows in | Becomes | Produces |
| --- | --- | --- | --- |
| Grass seeds | Dirt or mud | A carpet of grass, 1 to 3 pixels tall | Spreads over dirt and mud |
| Flower seeds | Dirt or mud | Small flowers in 8 colours and 5 shapes (daisy, tulip, big bloom, spike, bell) | Nectar drops, new flower seeds flung a few cells away |
| Berry seeds | Dirt or mud | A round berry bush | Red berries that fall when ripe or shaken |
| Acorns | Dirt, mud or clay, also between grass and flowers, at least 14 cells from the next trunk | A big oak, 70 to 95 pixels tall, with a thick trunk, branches and a wide crown (smaller where there is little room) | Acorns that fall when shaken |
| Pine cones | Snow or cold dirt | A narrow pine tree that survives freezing | Pine cones; snow settles on its branches |
| Cactus seeds | Hot, dry sand | A cactus with a pink flower | Survives heat and drought; burns a little slower than leaves |
| Seaweed spores | Under salt water, on sand | Waving strands of seaweed | Casts spores that start new clumps nearby; fish roe; ducks eat it |
| Mushroom spores | Mud with at least 5 cells above it | A cluster of glowing mushrooms | Slowly spreads in the dark; animals avoid them |

**How growth works**

- A sprouted seed becomes a **growth tip**: a special cell that every few ticks adds a stem, branch, leaf or fruit pixel next to itself, then moves. Each species is a small rule set (grow up, branch with this chance, crown shape, where fruit appears), so new plants are cheap to add.
- Loose seeds never block growth: a plant pushes them aside, or grows over them where there is no room, and the bottom seeds of a heap sprout under the others. Grass seeds lying on grass grow into it.
- A loose seed (acorns, pine cones and spores too) that has not sprouted 20 seconds after it was poured or fell vanishes, wherever it lies and however it is moved, so the ones that find no soil, or fall too close to a trunk, do not pile up. Fruit on a plant starts its 20 seconds when it falls; berries stay.
- “Up” is decided once, when the seed sprouts (away from gravity at that moment), so a plant planted in a tilted globe grows crooked, like a real one.
- Only growth tips run plant logic; finished plants cost nothing per tick. Species and growth stage live in an extra per-cell array (`aux`).
- Plants need water: soil moisture is tracked on the dirt around the roots. Grass, flowers, berry bushes and oaks get by on plain dirt. In a long drought, leaves turn brown and fall as dry leaves; with water again, the plant recovers.
- Fire, lava, sparks and heat light any part of any grown plant, and once lit it burns down whole: the fire runs along it by itself (leaves fast, wood slowly) and down into its roots, which leave ash in the soil. Water puts it out, and parts with water beside them do not catch; seaweed burns only out of the water. Frost kills everything except pine trees and seaweed; acid dissolves them; Aether makes them grow and bloom instantly.
- Animals eat fruit and grass, and squirrels bury acorns that sprout into new oaks, so a globe can slowly turn into a forest on its own. Once six oaks stand, acorns sprout only in the open, not under a crown, so trees never take over the whole ball.
- An oak’s wood grows in place of the grass, flowers and leaves in its way, so neighbours do not stunt it; stone and the glass do.

## Eggs and animals

Eggs are placed like a material (one tap drops one egg). After 20 to 40 seconds in the right conditions, an egg cracks open and a small pixel animal hatches that lives in the globe: it walks, eats, swims and sleeps on its own. When you shake the globe, the animals get swirled around with everything else, land somewhere, shake off the dizziness and carry on.

| Animal | Hatches when the egg is | Lives on | Does |
| --- | --- | --- | --- |
| Chick | Warm and dry | Grass, dirt | Pecks at grass and seeds; grows into a hen that sometimes lays a new egg |
| Duckling | Next to water | Water surface | Floats and paddles; dives for seaweed |
| Frog | In shallow water (frog spawn) | Mud, pond edges | Hops in arcs; sits on leaves |
| Turtle | In warm sand | Beach, shallow water | Walks slowly, swims; eats berries |
| Penguin | In snow | Snow, ice | Waddles; slides on its belly across ice |
| Squirrel | Anywhere dry | Trees, ground | Climbs trunks or walks past them, as it likes, and lets go when it likes; collects acorns and buries them (new oaks sprout) |
| Fish | Under water (fish roe) | Inside water | Swims in schools; flops back to water if shaken onto land |
| Wiener dog | Anywhere | Dirt, sand, snow | Long and low; digs holes, flinging the grains back over its tail |
| Cat | Anywhere | Dry ground | Crouches and pounces, naps a lot, turns back at the water's edge |

**How animals work**

- Animals are **sprites**, not grid cells: small 4 to 8 pixel animations drawn on top of the simulation, at most about 24 in one globe. They are kept in a separate list, so they never slow down the cell simulation.
- Each animal has a position, velocity and a simple state machine: idle, walk, eat, sleep, swim, flee, tumble, dizzy, held.
- They read the grid to move: they stand on any powder or solid, step up 1 to 2 pixel ledges, fall when there is nothing below, and float, swim or wade in liquids depending on species. Honey and mud slow them down; snow shows little footprints.
- Plants are the background: animals are drawn in front of them and walk (or swim) past every part of a plant that grew or came with a scene, also the dead remains of one. Wood and leaves the player pours are solid. Roots and a trunk’s foot carry animals like the soil they lie in, but not where they are laid bare. Frogs and squirrels can sit on leaves of either kind.
- An animal that sand, wood or leaves are poured over digs its way out: up, or, if it is filled up to the glass there, whichever way there is room.
- They run away from danger. If one touches something that would hurt it (lava, fire, acid, an explosion, or deep cold for animals that are not cold-adapted), it plays a short death animation: it flashes, topples over, and a little pixel ghost floats up and fades. Then it is gone. Shaking alone never hurts an animal.
- **Breeding:** hens lay an egg now and then by default. For every other species, two adults of the same kind that spend time near each other have a small, rare chance (roughly once every few minutes of them being together) to have a baby: a smaller version with its own sprite that grows into an adult over about 3 minutes. Breeding stops when the globe holds 24 animals, so it never gets crowded.
- **Shaking:** an animal switches to *tumble*: it gets the same shake force as the materials, spins in 90° steps, bounces off the curved glass, and lands wherever it ends up. Then it shows 2 seconds of little dizzy stars and goes back to what it was doing.
- **Dragging:** pressing on an animal (with any tool but the eraser) picks it up instead of pouring. It follows the pointer without weight, never through glass or anything solid, and drops when let go, keeping a little of the drag’s speed. Lava and the like still hurt it. Eggs are not picked up.
- Aether makes an animal float gently and sparkle for a few seconds.
- Eggs are small loose objects too: they roll and tumble when shaken but never break.

## Preset scenes

The player can start from an empty globe or one of five preset scenes. Scenes are built from the same simulated pixels as everything else, so whatever you pour in interacts with them: lava sets the forest on fire, snow piles on the house roof, water floods the beach.

| Scene | What is in the ball | Fun things that happen |
| --- | --- | --- |
| Forest | Dirt ground with grass, 3 to 4 trees (wood trunks, leaf crowns), a small pond | Fire or lava starts a forest fire that jumps crown to crown and leaves ash, the trees burning down whole; water stops it; snow settles on the crowns |
| House | Grassy hill, brick house with a wood door and roof, glass windows, a chimney that puffs smoke | Snow piles on the roof; water floods the garden; sand buries the house; lava burns roof and door but the brick walls stand; heat melts the windows |
| Beach | Sand dunes sloping into salt water, a palm tree, a few stone “shells” | Shaking makes waves wash up the sand; lava hitting the sea makes steam and stone; oil floats as a slick; lava on dry sand turns it to glass |
| Volcano | Stone mountain on gravel with a lava chamber and vent, a few trees at its foot | Erupts on its own every 20 to 40 seconds; water on the vent makes a stone crust and a steam burst; trees at the foot catch fire |
| Winter | Snow ground, frozen pond, pine trees, a snowman | Cold ball (−5 °C), so poured water freezes into ice; lava melts everything into slush; shaking makes a blizzard |

**How scenes work**

- Each scene is a 256 × 256 layout image drawn in a pixel editor (such as Aseprite or Piskel), where each colour stands for a material (wood in a tree has its own, so that animals walk past the tree but not through a wooden door), plus a small TypeScript file with its name, thumbnail, ambient temperature and any scripted behaviour (the volcano’s eruptions, the chimney smoke).
- When loaded, every pixel gets the usual random shade so the scene looks textured, not flat. If the device runs a smaller grid, the layout is scaled down with nearest-neighbour.
- Structures (trunks, leaves, walls, roof, snowman) are **anchored**: they do not fall or tumble when the ball is shaken, but they still burn, melt and dissolve. Shaking, however hard, never breaks them; only a material that would normally destroy them can. An anchored cell with fewer than 2 anchored neighbours becomes loose, so pieces cut off by fire or lava crumble and fall naturally.
- A scene’s trees count as grown plants: animals walk past them, a squirrel climbs them, they burn down whole, and acorns keep their distance. They have no plant record, only a mark in `aux`, so they do not grow or bear fruit. (Globes saved before the mark existed get it when they are loaded.)
- Loose material (sand, snow, water) in a scene behaves normally, so shaking the beach makes real waves. Scenes also come with a few animals: hens at the house, a squirrel in the forest, turtles on the beach and penguins in winter.
- The scene picker is a sheet of 6 large thumbnails (Empty plus the 5 scenes), opened from a Scenes button and shown on first visit. Picking a scene replaces the ball’s contents, with a confirmation if you have already poured something in.

## Rendering and pixel-art style

One grid cell is one art pixel, always scaled by a whole number so the pixels stay perfectly square and sharp.

- **Pipeline:** write colours into a `Uint32Array` view of one `ImageData`, `putImageData` onto a 256 × 256 offscreen canvas, then draw that onto the visible canvas at the largest integer scale that fits the screen, with image smoothing off and CSS `image-rendering: pixelated`.
- **Texture:** each material has a palette of 3 to 4 close shades; a cell’s `shade` value picks one at creation, so sand looks grainy and water shimmers slightly. Liquids re-roll their shade occasionally while moving to suggest flow.
- **Heat glow:** hot cells step through a fixed red-orange-yellow colour ramp by temperature; lava gets a slow pulse.
- **Glass ball overlay:** drawn on top of the sim as a separate pixel-art layer: rim outline, a 2 to 3 pixel highlight arc, and a faint reflection, so the contents look like they are *inside* glass.
- **Background and base:** a dark, low-contrast backdrop (deep navy or charcoal) so bright materials pop; a pixel-art pedestal under the ball.
- **Palette:** one limited master palette (up to 128 colours, including glow ramps, the Aether shimmer ramp and animal sprites) shared by UI and materials, so every pixel on screen is a palette index (this makes GIF export exact and cheap), to keep the whole app coherent. Material swatches in the toolbar use the same colours.
- **Small delights:** sparkles on glitter, a puff when lava meets water, droplets running down the glass from steam, a soft bounce on the ball when it is released after a drag.
- **Type:** one pixel font for UI labels (for example an open-licence font like “Press Start 2P” or “Silkscreen”, self-hosted in `public/` so no external requests).

**Favicon and app icons**

The icon is a 32 × 32 pixel-art Sandglobe: a glass ball on a wooden base, holding a sand dune, a pool of water, a speck of glowing lava and falling snow. Exported files go in `public/`: `favicon.svg` (crisp at any size), `favicon.ico` (16, 32 and 48 px), `apple-touch-icon.png` (180 px, dark background for iOS), and `icon-192.png` / `icon-512.png` for the web app manifest.

&#91;image: Sandglobe pixel-art favicon: a glass ball on a wooden base with sand, water, lava and snow\]

## Sound effects

**Dropped (2026-12-19):** sound was built in M8 and then removed at the owner's request; the game is silent. The design below is kept for reference only.

All effects are synthesized live with the Web Audio API in a retro 8-bit style that matches the pixel art (square, triangle and noise waves, like old game consoles), so there are no audio files to download and every sound can follow the simulation exactly.

| Sound | Triggered by | Character |
| --- | --- | --- |
| Pour | Holding the brush down | Soft hiss, brighter for sand and salt, muffled for snow, trickle for water, low gloop for honey |
| Slosh | Shaking while liquids move | Low swell that grows with how much liquid is moving |
| Sizzle | Lava meeting water or snow | Short bright bursts, one per reaction (capped) |
| Crackle | Burning cells | Random pops; the bigger the fire, the denser the crackle |
| Clink | Stone, glass or ice chunks hitting fast | Short glassy ping, pitch by material |
| Rumble | Volcano eruption, very hard shakes | Deep, low noise |
| UI clicks | Buttons and material swatches | Tiny pixel-style click |
| Discovery jingle | A new material, seed or egg unlocked | Short rising arpeggio, like collecting an item |
| Hatch and chirps | An egg cracking; animals now and then | Crack, then a tiny voice per species (peep, quack, croak) |
| Explosion | Gunpowder going off | Noise boom with a quick pitch drop |
| Shimmer | Aether flowing or touching something | Soft sparkling chime |

**How it works**

- The sim counts events each tick in `events.ts` (cells poured, liquid cells moving, sizzles, burning cells, chunk impacts). It never calls audio code directly.
- About 30 times a second the audio engine reads those counters and sets the volume and density of a few long-running voices, so sound costs almost nothing even when the whole ball is on fire.
- A compressor on the output keeps big moments from getting harsh or too loud.
- Browsers only allow sound after a tap, so audio starts on the first touch or click. A mute button sits in the toolbar and the choice is remembered in localStorage. Sound pauses when the tab is hidden.

## GIF export

A record button captures the ball as an animated GIF that can be downloaded, or shared straight to other apps on a phone.

- **Recording:** tap Record to start, tap again to stop (maximum 10 seconds). Frames are captured at 20 fps from the 256 × 256 frame buffer, including the glass overlay and base, at 2× scale (512 × 512 px, still pixel-sharp).
- **Cheap capture:** because every colour comes from one master palette (see Rendering), each frame is stored as palette indexes, 64 KB per frame, about 13 MB for 10 seconds. No colour quantizing is needed, so the GIF looks exactly like the screen.
- **Encoding:** the gifenc library encodes the frames in a Web Worker, with a small progress indicator, so the game keeps running smoothly.
- **Saving:** on desktop the file downloads as `sandglobe-<date>.gif`. On phones, the Web Share API opens the share sheet (save to photos, send in a chat), with download as the fallback.
- **Size:** a busy 10-second clip should land at a few MB; if a clip is larger than about 8 MB, the export offers a 1× (256 px) version.
- A one-tap PNG snapshot uses the same path and is a cheap extra.

## Share links

A Share button turns the current globe into a link. The whole globe is packed into the link itself, so it works on GitHub Pages with no backend and no storage anywhere.

- **What is saved:** the material in every cell, the anchored flag, plant species and growth stage, each animal and egg (type, position), the scene it started from, and the grid size. Temperatures, velocities and colour shades are left out and regenerated on load.
- **Encoding:** run-length encode the grid, compress with the browser’s built-in `CompressionStream('deflate-raw')`, then encode as URL-safe base64 after a version byte. The data goes in the URL hash (`https://<user>.github.io/sandglobe/#g=...`), which browsers never send to the server.
- **Size:** a typical globe compresses to about 2 to 15 KB of link. If a link would be very long (over about 16 KB), Share also offers a small `.sandglobe` file instead, which opens the same way when dropped onto the page or picked with a file button.
- **Sharing:** on phones the Web Share API opens the share sheet; on desktop the link is copied to the clipboard with a short “Link copied” toast.
- **Opening a shared globe:** the game asks before replacing the current globe (which is autosaved first), then loads the shared one. Everything in it can be shaken, burned and played with. Materials the visitor has not discovered stay locked in their own palette, but anything they create inside the shared globe counts as their discovery.
- The version byte keeps old links working after new materials are added.

## UI and mobile

Design for a phone held in portrait first, then let the layout spread out on wider screens. The ball is the hero: it takes all the space the controls do not need.

**Layout**

| Screen | Ball | Controls |
| --- | --- | --- |
| Phone, portrait (360–430 px wide) | Top, full width minus margins | Bottom bar: scrollable row of material swatches (discovered ones first, then locked “?” slots), plus tool row (brush size, eraser, shake, clear, scenes, share, discovery book, record GIF, sound on/off) |
| Phone, landscape | Left, full height | Vertical toolbar on the right |
| Tablet / desktop | Centred, as large as fits at an integer scale | Side panel with materials and labels, plus keyboard shortcuts (1–9 for materials, Space to shake, R to record, M to mute) |

**Touch handling**

- `touch-action: none` on the canvas and `overscroll-behavior: none` on the page, so drawing never scrolls the page or triggers pull-to-refresh.
- Pointer Events (`pointerdown/move/up`) for mouse, pen and touch in one code path; track pointers by id to detect two-finger shake.
- One finger inside the ball pours; on an animal it picks it up and drags it; on the base or rim it shakes; two fingers anywhere shake. A small mode switch (Pour / Shake) is the fallback if the gesture split feels awkward in testing.
- Every button is at least 44 × 44 px with clear pressed states; no hover-only information.
- The current material shows as a large swatch with its name, so it is obvious what you are about to pour.

**Mobile platform details**

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, and `env(safe-area-inset-*)` padding so the toolbar clears the iPhone home bar and notch.
- Use `100dvh` for full height, so the layout does not jump when mobile browser bars appear.
- Recompute the integer scale on `resize` and orientation change.
- Phone motion and tilt are off until the player taps “Enable motion” (required by iOS Safari, and polite everywhere).
- Pause the simulation when the tab is hidden (`visibilitychange`) to save battery.
- Add a web app manifest and icons so it can be added to the home screen and opens full-screen.

## Milestones

Build in ten milestones, each ending in something you can try on the live site. Deploying the empty skeleton first (M0) means every later milestone ships the moment it is merged.

| Milestone | Scope | Done when |
| --- | --- | --- |
| M0 · Skeleton and deploy | Vite + TypeScript, lint, Vitest (local), AGENTS.md, README, MIT licence, .gitignore, favicon, deploy workflow | A push to `main` puts a blank Sandglobe page live on GitHub Pages |
| M1 · Ball and rendering | 256 × 256 circular grid, integer-scaled pixel canvas, glass rim and base, responsive mobile layout | A crisp empty globe fits every screen from 360 px wide up |
| M2 · First playable | Sand and water, pouring brush, eraser, clear, material palette, fixed-timestep loop, first sim tests | Sand piles and water levels out on a phone at 60 fps |
| M3 · Shaking | Gravity in any direction, velocity and wall bounce, drag-to-shake, shake button, phone motion and tilt | A shake throws material around the ball and it settles naturally |
| M4 · Materials and discovery | Unlock system, hints, unlock animation, Discovery book, localStorage save, backup code, Sandbox mode | You start with 6 materials and your unlocks survive closing the browser |
| M5 · Reactions and heat | Reaction table, temperature field, glass, steam, fire, acid, gunpowder, Aether and its holographic shimmer | Every recipe in the unlock tree works from the starting 6 (reachability test passes) |
| M6 · Plants and seeds | Growth tips, 8 species from grass to oak trees, soil moisture, fruit that drops when the globe is shaken | An acorn grows into an oak and shaking the globe drops its acorns |
| M7 · Eggs and animals | Sprite layer, 7 species, hatching, rare breeding with babies that grow up, death animation, tumbling | A chick hatches, wanders around, and lands safely after a hard shake |
| M8 · Scenes and sound | Forest, house, beach, volcano and winter scenes with animals; 8-bit sound effects, discovery jingle, mute | Lava burns the forest, snow piles on the house roof, and each event is audible |
| M9 · Sharing and polish | Share links, GIF export, sparkles, droplets on the glass, ball wobble, home-screen install | A shared link opens on another phone and the manual mobile checklist passes |

M2 is the first version worth showing people; M3 (shaking) is the feature that makes it a snow globe rather than a generic sand game, so it comes before the bigger material set.

## Development workflow

Every milestone, and every new feature or addition after that, follows the same loop: the coding agent builds it, tests it in a real browser with the Claude in Chrome extension, then stops and hands over to you. You check it, commit and push yourself, and tell the agent when to continue. The agent never commits or pushes.

1. **Build** the step and run the local checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
2. **Start the dev server** (`npm run dev`, usually `http://localhost:5173`).
3. **Test in the browser with Claude in Chrome:**
   - Open the page in a new tab and confirm it loads with no errors in the console.
   - Use the new feature the way a player would: pick materials, pour, press Shake, load a scene, unlock something, and so on.
   - Resize the window to a phone size (about 390 × 844) and check that the layout, buttons and touch targets still work.
   - Check the frame rate with the `?debug` overlay.
   - Record a short GIF of the feature working to show you.
4. **Fix and re-test** anything that failed, until the browser check passes.
5. **Report and stop:** tell you what was built, what was tested in the browser (with the GIF), anything that could not be tested in the browser (for example real phone shaking or tilting), and exactly what to try yourself. Then wait.
6. **You verify**, commit and push. Pushing to `main` deploys the step to GitHub Pages.
7. **You say “continue”**, and the agent starts the next step.

The extension cannot simulate real phone motion, multi-touch or iOS Safari, so those stay on the manual checklist under Testing and performance.

## Testing and performance

The simulation is pure TypeScript with a seeded random generator, so most behaviour can be tested headless in Vitest; the feel of shaking and touch is tested by hand on real phones.

**Automated tests (Vitest, run locally with npm test, not in the pipeline)**

- Sand dropped above empty space lands on the floor of the ball within N ticks.
- Water poured on one side levels out across the bottom.
- Oil and water separate with oil on top; honey ends up under water.
- Sand dropped into water ends up below the water.
- Lava + water produces stone and steam; sand near lava becomes molten glass and then glass after cooling.
- Nothing ever leaves the circle mask, and total cell count is conserved by pure movement (no reactions).
- Gravity pointing left makes a pile slide to the left wall. Anchored scene structures stay put during a shake, and fire in the forest scene leaves ash. Every discovery is reachable from the starting 6; a globe survives a share-link round trip unchanged; an old save loads in a newer version; a backup code restores the same discoveries in a fresh browser and rejects a mistyped code.

**Manual checklist before each release**

- iOS Safari and Android Chrome on a real phone: pour, shake via base, two-finger shake, device shake after the permission tap, rotate the phone.
- Desktop Chrome, Firefox and Safari with mouse and trackpad.
- No page scroll, zoom or pull-to-refresh while playing.
- Ball stays pixel-sharp at every window size. Every scene loads; sound starts after the first tap and mutes; a GIF downloads on desktop and opens the share sheet on a phone. A share link opens on another phone; discoveries survive closing the browser; animals tumble, land and recover when shaken; the unlock animation plays for a new discovery; switching to Sandbox shows everything and switching back restores the Discovery globe.

**Browser checks (Claude in Chrome)**

Every step and every new feature is tested by the agent in a real Chrome tab before it is handed to you, as described under Development workflow. The manual checklist above covers what the extension cannot: real phones, touch, device motion and Safari.

**Performance budget**

- Target: 60 fps with the ball 100% full on a mid-range phone (sim tick under 6 ms, render under 2 ms).
- A small debug overlay (toggle with `?debug` in the URL) showing fps, tick time and cell count.
- Levers if too slow, in order: skip sleeping chunks, update heat every second tick, let the benchmark pick a smaller grid (224 or 192), move the sim into a Web Worker.
