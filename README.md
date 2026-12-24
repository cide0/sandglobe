<p align="center"><img src="./public/icon-192.png" alt="icon" width="85"/></p>
<h1 align="center">Sandglobe</h1>

**Please note:** This repo and all of its content have been created 100% by AI (Claude Opus 5.5/5.6).

**Sandglobe** is a pixel-art falling-sand snow globe. Fill the glass ball with sand, water, lava, plants, animals and more, then shake it and watch everything mix, melt, burn and settle.

It is available through this repository's GitHub Pages: [https://cide0.github.io/sandglobe/](https://cide0.github.io/sandglobe/)

It runs in the browser on phones and desktops. There is no backend, so everything the game saves is stored in your browser.

## Current Features

### The Globe

- **Pour:** Pick a material and press inside the ball to pour it, hold still to keep pouring. The brush has several sizes, and there is an eraser.
- **Shake:** Drag the glass with the mouse or a finger, or use two fingers anywhere on the globe.
- **Turn:** Drag the wooden base to turn the whole globe around. **Reset** stands it upright again.
- **Motion:** On phones, the Motion button lets you shake and tilt the globe by moving your phone.
- **Animals:** Press on an animal to pick it up, drag it around and let it go.

### Modes

- **Discovery:** Start with six materials (sand, water, dirt, snow, lava and grass seeds) and find the rest by combining them, 55 discoveries in total.
  - Things you can discover next show up as a "?" in the palette. Tap one for a hint.
  - The Discovery book lists everything you found and how you found it, with hints for what's still missing.
- **Sandbox:** Every material is unlocked from the start.
- Each mode keeps its own globe.

### Materials, Plants & Animals

- **Materials:** Powders, liquids, gases and solids that react with each other: they melt, freeze, burn, dissolve, explode and more. There is even dynamite! :boom:
- **Plants:** Seeds and spores grow into grass, flowers, berry bushes, oaks, pines, cacti, seaweed and mushrooms, and most of them burn very well.
- **Animals:** Eggs hatch into chickens, ducks, frogs, turtles, penguins, squirrels, fish, wiener dogs and cats.
  - Each of them has its own behaviour, and grown-up pairs sometimes have babies.
  - Fish come in 45 different kinds (5 forms in 9 colours).
  - Some animals react to Aether in magical ways... :unicorn:

### Scenes

Start with an empty globe or one of the ready-made scenes:

- **Forest:** Drop lava on a tree and watch the fire jump.
- **House:** Snow piles up on the roof, and lava burns it down while the walls stand.
- **Beach:** Shake it to make waves.
- **Volcano:** Erupts by itself, unless you plug the crater with water.
- **Winter:** A cold ball where poured water freezes. Shake it for a blizzard.

### Sharing & Backup

- Share your whole globe, with its plants and animals, as a link, or save it as a `.sandglobe` file. Drop the file on the page to open it again.
- Your discoveries and settings can be moved to another device with a short backup code or a restore link (this doesn't include the globe itself).

### Keyboard Shortcuts

- `1` - `9` - Pick a material.
- `/` - Search the materials.
- `E` - Toggle the eraser.
- `[` and `]` - Change the brush size.
- `Space` - Shake the globe.
- `←` and `→` - Turn the globe.
- `↑` - Stand the globe upright.

## Setup

1. Install [Node.js](https://nodejs.org/) (the current LTS version).

2. Run these commands in order:
   - `npm install`
   - `npm run dev`

3. Open your browser and go to [Localhost on port 5173](http://localhost:5173).
   - Add `?debug` to the URL to show the frame rate, tick time and cell count.
   - Add `?unlockAll` to the URL to unlock everything without changing your save.

Note: Every push to `main` builds the site and deploys it to GitHub Pages.

## npm Scripts

There are different npm scripts available to run and work on this project:

- `npm run dev` - Start the dev server.
- `npm run build` - Type-check and build the static site to `dist/`.
- `npm test` - Run the tests.
- `npm run lint` - Run ESLint.
- `npm run typecheck` - Run the TypeScript type check.
- `npm run format` - Format the code with Prettier.
- `npm run icons` - Regenerate the icons in `public/`.
- `npm run sprites` - Regenerate the animal sprites in `public/sprites/`.
- `npm run scenes` - Regenerate the scene layouts in `public/scenes/`.

## License

[MIT](LICENSE)
