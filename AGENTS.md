# AGENTS.md

Sandglobe is a front-end-only, pixel-art "falling sand" toy: a glass ball you fill with sand, water, lava and more, then shake to watch everything mix, melt, burn and settle. It is a static Vite + TypeScript site on GitHub Pages; the full design is in [docs/Pixel sand globe — build plan.md](docs/Pixel%20sand%20globe%20%E2%80%94%20build%20plan.md).

## Commands

| Command             | What it does                                                     |
| ------------------- | ---------------------------------------------------------------- |
| `npm run dev`       | Dev server at http://localhost:5173                              |
| `npm run build`     | Type-check, then build the static site to `dist/`                |
| `npm test`          | Vitest specs in `tests/` (headless sim tests)                    |
| `npm run lint`      | ESLint                                                           |
| `npm run typecheck` | `tsc --noEmit`                                                   |
| `npm run format`    | Prettier                                                         |
| `npm run icons`     | Regenerate every icon in `public/` from `scripts/make-icons.mjs` |
| `npm run sprites`   | Regenerate the animal sprites in `public/sprites/`               |
| `npm run scenes`    | Regenerate the scene layout images in `public/scenes/`           |

Add `?debug` to the URL for the fps / tick time / cell count overlay (it also exposes `window.sandglobe` for tests), and `?unlockAll` to unlock everything without touching the save. Progress lives in localStorage under `sandglobe.save`.

## Architecture map

- `src/sim/` is pure and DOM-free: grid (struct of typed arrays + circular mask), material table, behaviours, reactions, heat, motion, plants, events, and `step.ts` (one tick). It must run headless in Vitest.
- `src/render/`, `src/input/`, `src/ui/`, `src/audio/` and `src/export/` talk to the browser. `src/share/` packs a globe into a share link (`#g=…`) or a `.sandglobe` file.
- `src/main.ts` bootstraps and runs the fixed-timestep loop (60 ticks/s, at most 3 ticks per frame).
- `src/util/rng.ts` is the seeded xorshift RNG; the sim only ever uses it (never `Math.random`), so tests and shared globes repeat.
- The sim never calls audio or UI code: it reports through counters and events in `sim/events.ts`.

## Hot-loop rules

Inside any per-cell loop (sim tick, renderer):

- Typed arrays only; no allocations, no closures, no `Array` methods (`forEach`, `map`, ...), no object creation.
- Hoist array references into locals before the loop.

## How to add things

- **Material:** one entry in `src/sim/materials.ts` (its id is its index), optional rows in `src/sim/reactions.ts`, one test in `tests/`.
- **Discoveries:** every new material, seed or egg needs an unlock recipe and a hint in `src/progress/recipes.ts`; the reachability test must still pass.
- **Animal:** a sprite sheet in `public/sprites/`, a species entry in `src/creatures/`, and its egg's hatch condition.
- **Scene:** one file in `src/scenes/` (added to `SCENES` in `index.ts`) plus its 256 × 256 layout image in `public/scenes/`, drawn with the colours in `src/scenes/legend.json` (by `scripts/make-scenes.mjs` or by hand); the picker draws its thumbnail from the layout. Anything it does by itself goes in `src/scenes/scripts.ts`.

## Mobile rules

- Every control at least 44 × 44 px; no hover-only behaviour.
- Test at 360 px wide and at about 390 × 844.
- The canvas keeps `touch-action: none`; the page keeps `overscroll-behavior: none`.
- The ball is always scaled by a whole number of device pixels per art pixel.

## Definition of done

Lint, type-check, tests and build pass locally (the pipeline only builds and deploys). The feature is checked in the browser with the Claude in Chrome extension, including a phone-sized window, and then handed to the user to verify.

Keep `README.md` up to date: when a change adds or changes a relevant user-visible feature (a mode, control, shortcut, animal, plant, scene, sharing option), a setup step or an npm script, update the README in the same change, in its existing style. Small polish (styling, animations, bug fixes) doesn't need a README entry.

## Workflow for every step and every new feature

1. Build it, then run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
2. Start `npm run dev` and test in the browser with Claude in Chrome: console clean, the feature works the way a player would use it, phone-sized window, `?debug` frame rate. Check it with screenshots; never record or store GIFs.
3. Fix and re-test until the browser check passes.
4. Report to the user: what was built, what was tested, what could not be tested in the browser (real phone motion, multi-touch, iOS Safari), and exactly what to try.
5. **Stop and wait.** Never commit or push: the user verifies, commits and pushes (pushing to `main` deploys), then says when to continue.

## Do not

- Add a backend, accounts or any server-side storage.
- Add a UI framework.
- Commit `dist/`.
- Record, export or store GIFs (not in the repo, not in Downloads, nowhere).
- Add tests or lint steps to `.github/workflows/deploy.yml`, or change that workflow without saying so.
