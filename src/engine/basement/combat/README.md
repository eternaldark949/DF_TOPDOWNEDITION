# Combat (LV0 Basement)

Health on any object and the one way it is lost, after classic's `takeDamage`, its hit grace and its bleeds. It knows
nothing about who fights whom or how a hit looks: the game listens to its events and draws blood, plays sounds and
decides what a death means.

```js
entity.set('max_health', 40); entity.set('health', 40); entity.set('team', 'hostile'); entity.set('hit_grace', .33);
engine.damage.damage(entity, { amount: 12, kind: 'cut', from: attacker, at: point, direction, push: 80 });
engine.damage.afflict(entity, { kind: 'bleed', dps: 6, seconds: 3, from: attacker });
entity.on('death', ({ kind, from }) => ...);
```

## What an object says about itself (its properties)

| Property | Meaning |
| --- | --- |
| `health`, `max_health` | What it has left and its most; an object with no `health` cannot be hurt |
| `armor` | Share (0..1) taken off every hit |
| `poise` | Share (0..1) taken off every hit's `push` (the shove); a character with a motor is knocked by the rest (`motor.knock`, the impulse over its mass), anything else takes it as an impulse |
| `resist` | `{<kind>: share}` more taken off hits of that kind (`shot`, `cut`, `blunt`, `bleed`, `burn`, ...: the kinds are the game's words) |
| `team` | A hit from its own team does not land unless `damage.friendly_fire` is set |
| `hit_grace` | Seconds a graced hit (a swing, a bump) keeps it from the next graced one |
| `dead` | Set when its health reaches 0; `revive` clears it |

A projectile deals its `damage` property on contact (`damage_kind`, default `shot`; `push`; `crit`; a `wound` it opens on a target it does not kill; its own `team`,
so a dead shooter's rounds still know their side), times the `impact_scale` the physics gives the contact (a round that went
through something on its way, losing its `penetration_loss`, hits for what it kept). Shots never start or respect grace: classic's grace was for
melee and bumps only.

## Calls

| Call | What it does |
| --- | --- |
| `damage(target, {amount, kind, from, at, direction, push, grace = true, crit = 1})` | Hurts it; returns `{amount, health, killed}`, or null when it did not land |
| `afflict(target, {kind, dps, seconds, from, tick = .5, stack = 1})` | A wound ticking on the game's clock; the same kind again keeps the worse, and keeps its tick (a fire stood in, renewing it every step, still ticks). With `stack` above 1 the same kind again while it ticks adds a stack (up to `stack`), hurting by the higher `dps` for each stack and running its `seconds` again, as classic's bleeds deepened |
| `woundsOf(target)` / `cure(target, kind?)` | The wounds on it (`{kind, dps, left, stacks}`); ends them |
| `heal(target, amount)` / `revive(target, health?)` | Health back, never past `max_health`; a dead object back |
| `alive(target)` / `graceOf(target)` | Whether it can be hurt; its grace left |
| `guard(fn)` | `fn({target, amount, kind, from, at, direction})` sees every hit about to land (after grace and teams, before armor) and returns true to stop it: a shield, a ward, a dodge. Returns the call that takes it away |
| `adjust(fn)` | `fn({target, amount, kind, from, at, direction})` sees every hit past the guards and returns a number that multiplies it (a shell that turns most of a shot, a weak spot that takes more), or nothing to leave it be; armor and resist apply after. Returns the call that takes it away |
| `on('hit' \| 'death' \| 'blocked', fn)` | Hears `{target, from, amount, kind, at, direction, health, crit, killed}` as it happens; `entity.on` hears the same on the object, with the next step's events |
| `updateState(seconds)` | Grace and wounds; the Lobby calls it after physics |
