// WINGS: wings kept folded out of sight until their wearer attacks (Lilitu's). An enemy record's `wings` is
//
//   {open, hold, close}   seconds they take to open, stay open after the last move, and fold away
//   {spread, turn}        [folded, open]: their size (1 as drawn) and how far they swing back from how they are drawn
//                         (radians; below 0 they reach out to the sides)
//
// `wingShow(record)` follows it: `update(seconds, attacking)` gives `{out, spread, turn}`, and `wearWings(entity, pose)` puts
// that on the body for a wings garment to draw: the property `wings_out` (its layer's `shown_when`) and the look values
// `wings_spread` and `wings_turn` (its steps' scale and rotation).

/** Checks a `wings` record and returns it. */
export function readWings(record, where = 'wings') {
    for (const key of ['open', 'hold', 'close']) if (!(Number.isFinite(record?.[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number >= 0`);
    if (!record.open || !record.close) throw new TypeError(`${where}: open and close are above 0`);
    for (const key of ['spread', 'turn']) if (!(Array.isArray(record[key]) && record[key].length === 2 && record[key].every(Number.isFinite))) throw new TypeError(`${where}.${key} is [folded, open]`);
    if (!record.spread.every(v => v > 0)) throw new TypeError(`${where}.spread is above 0`);
    return record;
}

export function wingShow(record) {
    const w = readWings(record); let share = 0, held = 0;
    return {
        get share() { return share; },
        update(seconds, attacking) {
            held = attacking ? w.hold : Math.max(0, held - seconds);
            share = attacking || held > 0 ? Math.min(1, share + seconds / w.open) : Math.max(0, share - seconds / w.close);
            const k = share * share * (3 - 2 * share), snap = Math.sin(share * Math.PI) * .08;   // (a little past full as they snap open)
            const at = ([from, to]) => from + (to - from) * k;
            return { out: share > 0, spread: at(w.spread) + snap, turn: at(w.turn) };
        }
    };
}

/** Puts a wing pose on a body; nothing is written while it holds still. */
export function wearWings(entity, { out, spread, turn }) {
    const look = entity.get('look'), wings_spread = +spread.toFixed(3), wings_turn = +turn.toFixed(3);
    if (out && (look.values.wings_spread !== wings_spread || look.values.wings_turn !== wings_turn)) entity.set('look', { ...look, values: { ...look.values, wings_spread, wings_turn } });
    if (!!entity.get('wings_out') !== out) entity.set('wings_out', out);
}
