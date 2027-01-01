# DF_TOPDOWNEDITION
Repo for the top down edition of my game Dimensions Freelancer

> **Working on the code?** Read [READ-FIRST/ENGINE-ARCHITECTURE.md](READ-FIRST/ENGINE-ARCHITECTURE.md) before anything else. It defines how the engine and the game are structured.

## Play
Download **`DFAB V8.html`** and open it in your browser. That one file is the whole game, and it works offline.

On a phone, the easiest download is the whole repo as a ZIP:
`https://github.com/eternaldark949/DF_TOPDOWNEDITION/archive/refs/heads/main.zip`
Unzip it with your Files app, then open `DFAB V8.html` in Chrome.

### The new engine: `DFAB Preview.html`
It is built, not kept in the repo: download the latest from the [`preview` release](https://github.com/eternaldark949/DF_TOPDOWNEDITION/releases/tag/preview), or run `node tools/build-preview.mjs`.

`DFAB Preview.html` runs the new engine (`src/engine/`) on the game's data (`src/game/data/`). It is not the game yet: no story or combat. It has classic's title menu (Story of 949 starts a new game in her apartment), saves (three cards in the pause menu and a quiet autosave when the page goes to the background), her health, money and an inventory, and the vending drinks' effects on the HUD; the rest is the maps to walk. Pick any of the 21 maps from the bar along the top, walk with **WASD** or the arrows at 1.4 m/s (**Shift** walks fast, 1.8 times as fast; with a weapon picked, **H** puts it away and draws it again, and aiming draws it), and press **E** on an exit's mat to travel through it: the Silver Queen apartment and the city lead to each other. The city's streets are alive: cars keep to their lanes and stop at the lights, and people walk the pavements and cross in the walk. The bar also sets the time of day (☀ ◐ ☾, ⏩ runs the clock fast), the weather, the zoom (**+** and **−**) and the renderer (Canvas or WebGL), and shows the frame rate. A gamepad works (left stick, **A** to use an exit, **RB** to run, **X** to holster or draw), and on a phone the left half of the screen is a stick and **USE** takes an exit. It is one file that works offline, like V8. It is built from `tools/preview/` with `node tools/build-preview.mjs`; rebuild it after changing the engine or the data.

For a smaller offline copy, run `node tools/build-preview.mjs --compact --check`. This writes `DFAB Compact.html` with gzip-compressed libraries and maps. The browser unpacks them once at startup with `DecompressionStream`. Both builds use the same data in play and keep the Ogg audio intact. Use the regular preview on older browsers.

In the engine preview, open **Pause → Inventory** and select a weapon to equip it. Select it again to unequip it.
On touch, the movement wheel reaches 3.5 m/s at full deflection. Classic's cat's paw sits round the fire stick:
**✚** (a booster), **👁️** (night vision), **⚡** (flit), **HOLSTER** and **SNEAK**, with **USE** above it. The fire stick
attacks with whatever she holds (a punch with nothing), and a sniper scopes while you aim it.

**Dancing.** Tap **💃** (above the cat's paw; **Y** on a keyboard) to open the dance picker and tap a move: hip wiggle, twirl,
fist pump, fist shake, raise the roof, disco point, shimmy or side kick. She dances on the beat of the music playing (the
club's 140 bpm) or at 120 bpm with none; tap the move again, or walk, to stop. **U** dances the next move. Moon City's
dance floor fills with dancers on the same beat.

Open **Pause → Map** or **UMaps** on the in-game phone. Tap a charted spot to pin it, drag to pan, and use pinch,
the mouse wheel, or the zoom buttons to zoom. On a controller, pan with the right stick and select **Pin center**
with the usual menu controls. The HUD minimap shows your active pin and route. If the pin is on another map,
guidance points to the next exit. Discovered maps, rooms, and your pin are included in saves.

## Quick draw
Hold **Holster/Draw** for about half a second with a firearm equipped. Drag the fire stick past its ring and release to draw, fire once, and reholster. Drag back inside the ring to cancel. The button shows recovery time; tap it to return to regular drawn fire. Menus and pause preserve the mode but cancel the armed shot, requiring a fresh aim and release. On desktop, aim with the left mouse button held and release to shoot.

## Controller (gamepad)
Plug in or pair any standard controller (Xbox, PlayStation, most Bluetooth pads), then press a button so the browser notices it.
- **Left stick** move / steer · **Right stick** aim · **RT** fire
- **A** interact · **B** flit · **X** holster/draw · **Y** doors and exits
- **LB** sneak · **RB** booster (hold: on an ally) · **LT** handbrake · **L3** auto-drive
- **Back** map · **D-pad ↑** phone · **D-pad ↓** night vision · **Start** pause
- In menus, dialogue and the title screen: **D-pad / left stick** moves the highlight, **A** selects, **B** goes back, **right stick** scrolls.

## How the project is organised
- `DFAB V8.html` is the **last build of the classic game**, kept as the playable reference. It is frozen: nothing rebuilds it.
- `DFAB Preview.html` is the new engine walking the game's maps, built from `tools/preview/` by `tools/build-preview.mjs` (never committed).
- `src/engine/` is **the new engine**, by level: Basement, Lobby, Directory, Penthouse. Start with the [engine user guide](src/engine/API.md) and the [Engine API spec](READ-FIRST/ENGINE-API.md). The game is written again on it, to its rules.
- `reference/classic/` is the classic code and its `GAME_DB`, read-only, kept for how things looked and felt.
- `assets/images` and `assets/audio` hold your own images and sounds.

## Checks (Node 20)
```
node tools/check-layout.mjs                       # folder and level rules
node --test src/engine/tests/*.test.mjs src/engine/*/tests/*.test.mjs src/engine/basement/*/tests/*.test.mjs
node --test tools/test-art-pixels.mjs             # drawing on a real canvas (needs Playwright with Chromium)
node tools/migration-inventory.mjs --check        # every classic script has a row
node tools/build-preview.mjs --check              # the preview builds, every engine module whole
```

## Moving to the new engine
The [migration inventory](docs/migration/README.md) lists every classic script, where it goes on the engine and what is still missing.
