// WINGS: wings kept folded out of sight until their wearer makes a move worth them (Lilitu's), and held differently for
// each, so they say which is coming. An enemy record's `wings` is
//
//   {open, hold, close}   seconds they take to reach a pose, stay after the last one, and fold away
//   folded, poses         a pose is [size, swing]: their size (1 as drawn) and how far they swing back from how they are
//                         drawn (radians; below 0 out to the sides, then forward). `folded` is out of sight; `poses` are
//                         by move: `gale` as it winds up, `gale_go` as it lands. A move with none leaves them as they are
//
// `wingShow(record)` follows it: `updateState(seconds, pose)` gives `{out, spread, turn}`, and `wearWings(entity, pose)` puts
// that on the body for a wings garment to draw: the property `wings_out` (its layer's `shown_when`) and the look values
// `wings_spread` and `wings_turn` (its steps' scale and rotation).

/** Checks a `wings` record and returns it. */
export function readWings(record, where = 'wings') {
    for (const key of ['open', 'hold', 'close']) if (!(Number.isFinite(record?.[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number >= 0`);
    if (!record.open || !record.close) throw new TypeError(`${where}: open and close are above 0`);
    if (!record.poses || typeof record.poses !== 'object') throw new TypeError(`${where}.poses is {move: [size, swing]}`);
    for (const [name, pose] of [['folded', record.folded], ...Object.entries(record.poses)]) if (!(Array.isArray(pose) && pose.length === 2 && pose.every(Number.isFinite) && pose[0] > 0)) throw new TypeError(`${where} ${name} is [size above 0, swing]`);
    return record;
}

export function wingShow(record) {
    const w = readWings(record); let goal = null, held = 0, out = false, [spread, turn] = w.folded;
    return {
        updateState(seconds, pose) {
            const next = w.poses[pose];
            if (next) { goal = next; held = w.hold; } else if (goal && (held -= seconds) <= 0) goal = null;
            const to = goal ?? w.folded, k = 1 - Math.exp(-seconds * 4 / (goal ? w.open : w.close));   // (all but there in `open` seconds)
            spread += (to[0] - spread) * k; turn += (to[1] - turn) * k;
            out = !!goal || spread - w.folded[0] > .04;
            if (!out) [spread, turn] = w.folded;
            return { out, spread, turn };
        }
    };
}

/** Puts a wing pose on a body; nothing is written while it holds still. */
export function wearWings(entity, { out, spread, turn }) {
    const look = entity.get('look'), wings_spread = +spread.toFixed(3), wings_turn = +turn.toFixed(3);
    if (out && (look.values.wings_spread !== wings_spread || look.values.wings_turn !== wings_turn)) entity.set('look', { ...look, values: { ...look.values, wings_spread, wings_turn } });
    if (!!entity.get('wings_out') !== out) entity.set('wings_out', out);
}
