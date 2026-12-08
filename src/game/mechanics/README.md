# Game mechanics

Dimensions Freelancer's own code, written on the engine to its rules: it may import every engine level and the
game's data, and nothing in `src/engine/` imports it. See
[READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md), section 2, *The game*. Each file is
`.mjs`; its tests are in `tests/` and run in CI with no page.

| File | What it is |
| --- | --- |
| `player-state.mjs` | `playerState({engine, entity, start, money})`: her health (the entity's `health` and `max_health` properties, the same ones damage uses on everyone), money and what she carries (a Basement `inventory` over `items:*`), and the status effects on her (a Basement `statusSystem` over `status:*`, run on the world's clock as classic's buffs were). Keeps the save sections `player.vitals`, `player.inventory` and `player.status`; New Game puts back `player:start`. Provides the UI value `player` (`health`, `max_health`, `health_share`, `money`, `effects`, `items`) that the HUD and the inventory page read. Calls: `earn`, `spend`, `buy`, `use`, `value(property, base)`, `setHealth`, `on('status_started' \| 'status_ended')`. |
| `game-flow.mjs` | `gameFlow({engine, entity, maps, travel, notify, label, start, page})` (calls `newGame`, `save(slot | NEW_SAVE)`, `load(slot)`, `remove(slot)`): the menus' flow as classic ran it. Start New Game opens the story list (`main.story`: Story of 949 starts a new game, every save section reset and she wakes on `player:start`'s `map`; Story of 747 is locked), Save Game (`pause.save`) offers New Save on top and every numbered save below it to write over, as many as the page's storage holds (`save_1`, `save_2`, ...; classic had three cards); Load (`pause.saves`) lists every save and the autosave (`auto`, made quietly when the page goes to the background, never written by hand), newest first; each has a delete that asks on the first press and deletes on the second, and saving over a save asks the same way ("Overwrite Save 3?"). Keeps the save section `player.place` (the map and her place on it). Map loading is the caller's `travel(map, save)`, so the page keeps its fade. |
