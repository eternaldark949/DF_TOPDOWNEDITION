// WHAT IS IN HER HANDS: the HUD's equip panel (ETERNAL's design: two stitched slots, main hand and support hand, each with
// its rounds, a bar of them, and how steady it is up the outer side), after classic's equipment panel (engine/screens-ui.js
// updateEquipmentHUD: '∞' for a gun, '--' for what has no rounds, faded while put away). It only reads: `equipHands()`
// gives the values the HUD's `hands.*` items show. No gun counts rounds, so a gun reads '∞'; `rounds` is where they
// would come in. The outer bars are stability (stability.mjs), or what an overheating gun has left.
//
// A weapon's record says what it asks of her: `two_hands: true` (a rifle, a gatling) fills both slots as one.

const EMPTY = Object.freeze({ id: '', name: 'Empty', picture: '', count: '--', fill: 0, rounds: false, low: false, held: false, steady: 1, state: 'steady' });
const LOW = .2;   // the share of its rounds a gun warns at (classic's low-ammo)

/** One hand's slot for `weapon` ({id, data}), `rounds` null (never runs out) or {loaded, capacity}, `stability`
 *  {share 1 to 0, state} (weapons.stability). */
export function handSlot(weapon, { picture = '', rounds = null, stability = { share: 1, state: 'steady' } } = {}) {
    if (!(stability.share >= 0 && stability.share <= 1)) throw new TypeError('stability.share is 0 to 1');
    const hand = { steady: stability.share, state: stability.state };
    if (!weapon) return { ...EMPTY, ...hand };
    if (rounds && !(Number.isInteger(rounds.capacity) && rounds.capacity > 0 && Number.isInteger(rounds.loaded) && rounds.loaded >= 0 && rounds.loaded <= rounds.capacity))
        throw new TypeError(`${weapon.id}: rounds are {loaded, capacity}, whole numbers, loaded no more than capacity`);
    const gun = Boolean(weapon.data.projectile), share = rounds ? rounds.loaded / rounds.capacity : 1;
    return { id: weapon.id, name: weapon.data.label, picture, count: !gun ? '--' : rounds ? String(rounds.loaded) : '∞', fill: gun ? share : 0, rounds: gun, low: gun && share <= LOW, held: true, ...hand };
}

/** Both hands: `weapon` {id, data} or null (fists), `pair` one in each hand (the knuckles), `away` put away. The rest is
 *  handSlot's, but `carried`, what her support hand holds beside a one-handed weapon (the torch: {id, name, picture, count, fill, rounds, low}). Returns {main, support, both, away}; with `both` the one weapon spans the two slots. Two hands at work
 *  (a long weapon, a pair, her fists) tire together, unless `stability.support` says how the left one is (a pair of blades); the support hand beside a one-handed weapon stays steady. */
export function equipHands({ weapon = null, pair = false, away = false, carried = null, ...slot } = {}) {
    const main = handSlot(weapon, slot), both = Boolean(weapon?.data.two_hands);
    if (carried && !both && !(weapon && pair)) return { main, support: { ...EMPTY, ...carried, held: true }, both, away: Boolean(weapon) && away };
    return { main, support: weapon && pair && !both ? { ...main, ...(slot.stability?.support ? { steady: slot.stability.support.share, state: slot.stability.support.state } : {}) } : both || !weapon ? { ...EMPTY, steady: main.steady, state: main.state } : { ...EMPTY }, both, away: Boolean(weapon) && away };
}
