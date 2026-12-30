// WHAT IS IN HER HANDS: the HUD's equip panel (ETERNAL's design: two stitched slots, main hand and support hand, each with
// its rounds, a bar of them, and its wear up the outer side), after classic's equipment panel (engine/screens-ui.js
// updateEquipmentHUD: '∞' for a gun, '--' for what has no rounds, faded while put away). It only reads: `equipHands()`
// gives the values the HUD's `hands.*` items show. No gun counts rounds yet and nothing wears yet, so a gun reads '∞'
// and wear stays full; `rounds` and `wear` are where they come in.
//
// A weapon's record says what it asks of her: `two_hands: true` (a rifle, a gatling) fills both slots as one.

const EMPTY = Object.freeze({ id: '', name: 'Empty', picture: '', count: '--', fill: 0, rounds: false, low: false, held: false, wear: 1 });
const LOW = .2;   // the share of its rounds a gun warns at (classic's low-ammo)

/** One hand's slot for `weapon` ({id, data}), `rounds` null (never runs out) or {loaded, capacity}, `wear` 1 (new) to 0. */
export function handSlot(weapon, { picture = '', rounds = null, wear = 1 } = {}) {
    if (!weapon) return { ...EMPTY };
    if (rounds && !(Number.isInteger(rounds.capacity) && rounds.capacity > 0 && Number.isInteger(rounds.loaded) && rounds.loaded >= 0 && rounds.loaded <= rounds.capacity))
        throw new TypeError(`${weapon.id}: rounds are {loaded, capacity}, whole numbers, loaded no more than capacity`);
    if (!(wear >= 0 && wear <= 1)) throw new TypeError(`${weapon.id}: wear is a share, 0 to 1`);
    const gun = Boolean(weapon.data.projectile), share = rounds ? rounds.loaded / rounds.capacity : 1;
    return { id: weapon.id, name: weapon.data.label, picture, count: !gun ? '--' : rounds ? String(rounds.loaded) : '∞', fill: gun ? share : 0, rounds: gun, low: gun && share <= LOW, held: true, wear };
}

/** Both hands: `weapon` {id, data} or null (fists), `pair` one in each hand (the knuckles), `away` put away. The rest is
 *  handSlot's. Returns {main, support, both, away}; with `both` the one weapon spans the two slots. */
export function equipHands({ weapon = null, pair = false, away = false, ...slot } = {}) {
    const main = handSlot(weapon, slot), both = Boolean(weapon?.data.two_hands);
    return { main, support: weapon && pair && !both ? { ...main } : { ...EMPTY }, both, away: Boolean(weapon) && away };
}
