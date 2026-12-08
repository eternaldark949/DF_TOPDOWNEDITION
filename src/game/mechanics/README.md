# Game mechanics

Dimensions Freelancer's own code, written on the engine to its rules: it may import every engine level and the
game's data, and nothing in `src/engine/` imports it. See
[READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md), section 2, *The game*. Each file is
`.mjs`; its tests are in `tests/` and run in CI with no page.

| File | What it is |
| --- | --- |
| `player-state.mjs` | `playerState({engine, entity, start, money})`: her health (the entity's `health` and `max_health` properties, the same ones damage uses on everyone), money and what she carries (a Basement `inventory` over `items:*`), and the status effects on her (a Basement `statusSystem` over `status:*`, run on the world's clock as classic's buffs were). Keeps the save sections `player.vitals`, `player.inventory` and `player.status`; New Game puts back `player:start`. Provides the UI value `player` (`health`, `max_health`, `health_share`, `money`, `effects`, `items`) that the HUD and the inventory page read. Calls: `earn`, `spend`, `buy`, `use`, `value(property, base)`, `setHealth`, `on('status_started' \| 'status_ended')`. |
| `enemies.mjs` | `enemyForces({engine, target, makeBody})`: spawns `enemies:*` records (`spawn(id, at, {rotation, weapon})`) and runs their brains each step; `hear(at, {radius, strength})`, `list()`, `clear()`, `on('spawned' \| 'shot' \| 'state' \| 'death')`. The `gunnerBrain` is classic's ganger: idle (wanders round its post), suspicious, alert (closes to 150, backs off inside 80, telegraphs, leads and fires), suppressing (fires at the last place seen, or moves to a spot with a line to it), searching (goes to look, looks round, gives up). Rounds carry the gun's `damage` and the enemy's `team`; a hit alerts it, and a melee hit breaks its aim for 0.2 s. The body is the caller's: a character circle by default. `readEnemy(record)` checks a record. |
| `melee.mjs` | `meleeStrike(engine, attacker, weapon, {facing, multiplier})`: a swing or punch landing on everyone with health within the weapon's `reach` and `arc` ahead with no wall between (the spatial grid's answer), graced so one swing lands once, a crit at `crit_chance`, and the weapon's `wound`. |
