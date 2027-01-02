# Inventory (LV0 Basement)

What someone carries, `inventory` in `index.mjs`: counts of items from a catalog, the order they were first picked
up, and what is equipped in each slot. Money is an item with no stack limit, so buying is `spend` and `add`. It reads
item records through a lookup the game hands in, and its state is plain data for a save. It is never stepped.

## The item record (`ITEM`, checked by `readItem`; the Directory's `item` resource kind)

| Field | Default | Meaning |
| --- | --- | --- |
| `name` | (required) | What it is called |
| `description`, `icon` | `''` | For screens |
| `category` | `'misc'` | A word that sorts it: weapon, currency, consumable, key, ... |
| `stack` | 1 | The most one inventory holds; `null` for no limit (money) |
| `slot` | null | The equipment slot it goes in (`weapon`, `head`, ...) |
| `price` | null | What it costs |
| `status` | null | A status effect id it gives when used (see [status](../status/README.md)) |
| `tags` | `[]` | Words to find it by |

Other fields (a weapon's stats, a look) belong to the systems that read them and are kept as they are.

## Calls

`new inventory({items: id => record | null})`: pass the registry's lookup.

| Call | What it does |
| --- | --- |
| `add(id, n)` | Adds up to `n`, as many as fit; returns how many |
| `remove(id, n)` / `spend(id, n)` | Takes `n` if it holds that many, else none; returns whether it did. The last one taken is unequipped |
| `count(id)`, `has(id, n)`, `room(id)` | How many it holds, whether at least `n`, how many more fit (Infinity with no limit) |
| `entries({category})` | `[{id, count, item}]` in the order first picked up |
| `equip(id)` / `unequip(slot)` / `equipped(slot)` / `slots()` | Equipment: one held item a slot, in its record's `slot` |
| `item(id)`, `knows(id)` | The checked record; whether the catalog has it |
| `state()` / `check(state)` / `restore(state)` | `{items: [[id, count]], equipped: {slot: id}}` for a save; `check` refuses unknown items, counts past a stack and equipment not held; `restore(null)` empties it |
| `on('change', fn)` | Hears `{id, change, count}`, `{id, slot, equipped}` and `{restored: true}` |

Tests: `tests/inventory.test.mjs`.
