// WINGS: wings kept folded out of sight until their wearer makes a move worth them (Lilitu's), and held differently for
// each, so they say which is coming. An enemy record's `wings` is
//
//   {open, hold, close}   seconds they take to reach a pose, stay after the last one, and fold away
//   folded, poses         a pose is [size, swing] or [size, swing, seconds]: their size (1 as drawn), how far they swing
//                         back from how they are drawn (radians; below 0 out to the sides, then forward) and how long they
//                         take to it (`open` without). `folded` is out of sight; `poses` are by move: `gale` as it winds
//                         up, `gale_go` as it lands. A move with none leaves them as they are
//   leads                 by move, seconds before it lands that they go on to its `_go` pose: they beat first, she follows
//
// `wingShow(record)` follows it: `updateState(seconds, pose, left)` (`left` the seconds until the move winding up lands) gives
// `{out, spread, turn, lag}`, and `wearWings(entity, pose)` puts that on the body for a wings garment to draw: the property
// `wings_out` (its layer's `shown_when`) and the look values `wings_spread`, `wings_turn` (its steps' scale and rotation),
// `wings_mid` and `wings_rear`: the same turn for the panels behind the leading edge, which trail it as a fan's do.

const TRAIL = .055, MOST = .5, CATCH = .05;   // seconds the last panel is behind the leading edge, the most it may be (radians), and seconds it takes to feel a change

/** Checks a `wings` record and returns it. */
export function readWings(record, where = 'wings') {
    for (const key of ['open', 'hold', 'close']) if (!(Number.isFinite(record?.[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number >= 0`);
    if (!record.open || !record.close) throw new TypeError(`${where}: open and close are above 0`);
    if (!record.poses || typeof record.poses !== 'object') throw new TypeError(`${where}.poses is {move: [size, swing, seconds?]}`);
    for (const [name, pose] of [['folded', record.folded], ...Object.entries(record.poses)]) if (!(Array.isArray(pose) && (pose.length === 2 || pose.length === 3 && pose[2] > 0) && pose.every(Number.isFinite) && pose[0] > 0)) throw new TypeError(`${where} ${name} is [size above 0, swing, seconds above 0?]`);
    for (const [name, seconds] of Object.entries(record.leads ?? {})) if (!(seconds > 0 && record.poses[name + '_go'])) throw new TypeError(`${where}.leads.${name} is seconds above 0, for a move with a ${name}_go pose`);
    return record;
}

export function wingShow(record) {
    const w = readWings(record); let goal = null, held = 0, out = false, lag = 0, [spread, turn] = w.folded;
    return {
        updateState(seconds, pose, left = Infinity) {
            if (pose && left <= (w.leads?.[pose] ?? 0)) pose += '_go';
            const next = w.poses[pose];
            if (next) { goal = next; held = w.hold; } else if (goal && (held -= seconds) <= 0) goal = null;
            const to = goal ?? w.folded, k = 1 - Math.exp(-seconds * 4 / (goal ? goal[2] ?? w.open : w.close)), before = turn;   // (all but there in `open` seconds)
            spread += (to[0] - spread) * k; turn += (to[1] - turn) * k;
            lag += (Math.max(-MOST, Math.min(MOST, (before - turn) / seconds * TRAIL)) - lag) * (1 - Math.exp(-seconds / CATCH));
            out = !!goal || spread - w.folded[0] > .04;
            if (!out) { [spread, turn] = w.folded; lag = 0; }
            return { out, spread, turn, lag };
        }
    };
}

/** Puts a wing pose on a body; nothing is written while it holds still. */
export function wearWings(entity, { out, spread, turn, lag = 0 }) {
    const look = entity.get('look'), wings_spread = +spread.toFixed(3), wings_turn = +turn.toFixed(3), wings_mid = +(turn + lag * .5).toFixed(3), wings_rear = +(turn + lag).toFixed(3);
    if (out && (look.values.wings_spread !== wings_spread || look.values.wings_turn !== wings_turn || look.values.wings_rear !== wings_rear)) entity.set('look', { ...look, values: { ...look.values, wings_spread, wings_turn, wings_mid, wings_rear } });
    if (!!entity.get('wings_out') !== out) entity.set('wings_out', out);
}
