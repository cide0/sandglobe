<p align="center"><img src="public/icon-192.png" width="96" height="96" alt="Sandglobe icon: a pixel-art glass ball on a wooden base"></p>

# Sandglobe

A pixel-art falling-sand snow globe. Fill the glass ball with sand, snow, water, honey, oil, lava and more, then shake it and watch everything mix, melt, burn and settle. It runs in the browser on phones and desktops, with no backend.

**Play:** https://cide0.github.io/sandglobe/

<!-- A GIF made with the app's own export goes here once GIF export exists. -->

## How to play

The game is being built in milestones (see the [build plan](docs/Pixel%20sand%20globe%20%E2%80%94%20build%20plan.md)). Once they are done:

- Pick a material and pour it into the ball with a finger or the mouse.
- Shake the ball by dragging its wooden base, with two fingers, with the Shake button, or by shaking your phone.
- Pick up an animal with a finger or the mouse, drag it about and let it go.
- Combine materials to discover new ones, plant seeds, and hatch eggs.

Playable now: sand and water. Press inside the ball to pour, and hold still to keep pouring. **Size** cycles the brush, **Erase** removes material and **Clear** empties the ball. On a keyboard: 1–9 pick a material, E toggles the eraser, and [ and ] change the brush size.

## Materials

Sand, snow, dirt, mud, clay, salt, sugar, gravel, ash, coal, sulfur, gunpowder, glitter, gold dust, stone, glass, ice, obsidian, brick, crystal, Aether, oil, nectar, water, berry juice, salt water, acid, slime, honey, molten glass, lava, steam, smoke, fire, sparks, grass, wood and leaves (arriving milestone by milestone).

## Local development

Needs Node 20 or newer.

```sh
npm install
npm run dev        # http://localhost:5173 (add ?debug for an fps overlay)
npm test           # simulation tests
npm run lint
npm run typecheck
npm run build      # static site in dist/
```

Pushing to `main` builds the site and deploys it to GitHub Pages (Settings → Pages → Source: GitHub Actions).

## Licence

[MIT](LICENSE)
