# Game mechanics

Dimensions Freelancer's own code, written on the engine to its rules: it may import every engine level and the
game's data, and nothing in `src/engine/` imports it. See
[READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md), section 2, *The game*. Each file is
`.mjs`; its tests are in `tests/` and run in CI with no page.

| File | What it is |
| --- | --- |
| `player-state.mjs` | `playerState({engine, entity, start, money})`: her health (the entity's `health` and `max_health` properties, the same ones damage uses on everyone), money and what she carries (a Basement `inventory` over `items:*`), and the status effects on her (a Basement `statusSystem` over `status:*`, run on the world's clock as classic's buffs were). Keeps the save sections `player.vitals`, `player.inventory` and `player.status`; New Game puts back `player:start`. Provides the UI value `player` (`health`, `max_health`, `health_share`, `money`, `effects`, `items`) that the HUD and the inventory page read. Calls: `earn`, `spend`, `buy`, `use`, `value(property, base)`, `setHealth`, `on('status_started' \| 'status_ended')`. |
