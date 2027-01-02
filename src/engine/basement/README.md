# LV0 Basement: base engine systems

The mechanisms any game could use: physics, forces, joints, motors, rigs and animation, maths, the world's one spatial grid, navigation, maps and rooms, rendering, controls, the UI overlay, audio, damage, the save envelope, and the services still to build (lighting).

- **May import:** only `src/engine/basement/`.
- **Must never:** import another level or the game, contain a game name, read game globals, or advance itself. Each system exposes `updateState()` and the Lobby calls it.
- **Timers:** the world's clock, [`timers/`](timers/README.md): the date and time of day, the day's phases and how dark each is, stepped by the Lobby.
- **Weather:** the world's weather, [`weather/`](weather/README.md): named states and intensities as data, fading from one to the next, stepped by the Lobby.
- **Views:** windows onto other maps, [`views/`](views/README.md): a stretch of another map built from its own data in a world of its own, drawn once and shown through a window of this one, sliding with the camera.
- **Agents:** street life, [`agents/`](agents/README.md): cars and people on foot as one kind of agent on a map's street network, the junctions' lights, kept round a focus.
- **Audio:** the sound service, [`audio/`](audio/README.md): channels into a master, sounds as data, placed sounds heard from a listener and muffled through walls, rooms' reverb, the music, footsteps tables.
- **Combat:** health and hits, [`combat/`](combat/README.md): damage by kind through armor and resistances, teams, hit grace, wounds that tick, `hit` and `death` events; projectiles carrying `damage` deal it.
- **Decals:** marks on the world that fade, [`decals/`](decals/README.md): still decorations drawn from steps, aged on the game's clock, the oldest going past a cap.
- **UI:** one overlay for every screen, [`ui/`](ui/README.md): screens as data on a stack, focus and the menu actions through Controls' `menu` context, live values, transitions, drawn as page elements with CSS.
- **Saves:** the game-wide save envelope, [`saves/`](saves/README.md): sections any system keeps, slots in a storage the game hands in, migrations, checks before anything restores, and new-game resets.
- **Scenes:** a story's scenes as data and the flags it remembers, [`scenes/`](scenes/README.md): steps played on the game's clock, verbs the game defines by name, branches and choices, skipping that leaves the end state, the flags kept in every save.
- **Inventory:** what someone carries, [`inventory/`](inventory/README.md): counts of catalog items within their stacks (money is an item with no limit), equipment slots, state for a save.
- **Status effects:** timed changes to properties as data, [`status/`](status/README.md): modifiers that multiply or add, refresh, extend or stack, stepped by the Lobby.
- **Units:** one length unit everywhere, the world unit; [`units/`](units/README.md) says how many make a metre and reads `"3 m"` or `"24 cm"` in data.
- **Layout:** one package per folder, each with its own `README.md` (API), `tests/` and, where useful, `examples/` and `benchmarks/`.
- **Banner:** every `.mjs` file starts with `// ===== LV0 BASEMENT =====`.

Section 2 of [READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md) has the full rules.
