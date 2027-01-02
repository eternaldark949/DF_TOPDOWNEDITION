// STABILITY (ETERNAL's design): how steady her hands are with what she holds. Every shot or swing takes some; held long
// enough her aim starts to wander and her hits lose their vigour, until she rests a moment. It never stops her: a tired
// hand still shoots and swings, only worse. (The gatling is the exception: it has `overheat`, barrel-heat.mjs, instead.)
//
// The kinds are data (`weapons:stability`, a `stability` record: `kinds` by name, and `fists`, the kind bare hands are);
// a weapon's data names its own, `stability: "pistol"`. A kind:
//   per_use   how much of it (0 to 1) one shot or swing takes
//   free      how much may be gone before it tells: a short burst stays sharp
//   delay     s after the last use before it comes back; recover: how much a second
//   sway      radians a shot or a swing may go astray, either side, with none left
//   power     what its damage is multiplied by with none left
const FIELDS = ['per_use', 'free', 'delay', 'recover', 'sway', 'power'];

/** Checks one kind and returns it. */
export function readStability(record, where = 'stability') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {${FIELDS.join(', ')}}`);
    for (const key of Object.keys(record)) if (!FIELDS.includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    for (const key of FIELDS) if (!(Number.isFinite(record[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number >= 0`);
    if (!(record.per_use > 0 && record.per_use <= 1) || !(record.recover > 0) || record.free >= 1 || record.power > 1) throw new TypeError(`${where}: per_use is above 0 to 1, recover above 0, free below 1, power at most 1`);
    return record;
}

/** One weapon's steadiness: `share` 1 (steady) to 0. `use(strain)` spends a shot or swing (`strain` times as much:
 *  coffee) and returns how that one goes,
 *  `{power, stray}` (its damage's multiplier, the radians it goes astray); `update(seconds)` rests. */
export function stability(record, { random = Math.random } = {}) {
    const R = readStability(record);
    let share = 1, since = Infinity;
    const tired = () => Math.max(0, (1 - share - R.free) / (1 - R.free));   // 0 while it does not tell, to 1
    return {
        get share() { return share; },
        get tired() { return tired(); },
        use(strain = 1) {
            const t = tired(), went = { power: 1 - (1 - R.power) * t, stray: (random() * 2 - 1) * R.sway * t };
            share = Math.max(0, share - R.per_use * strain); since = 0;
            return went;
        },
        update(seconds) {
            const rested = Math.min(seconds, Math.max(0, since + seconds - R.delay)); since += seconds;
            share = Math.min(1, share + rested * R.recover);
        }
    };
}

/** Her hands: a steadiness for each weapon she has used (and `none`, her fists), kept while it is put away or swapped,
 *  where it rests all the same. `of(id, data)` is that weapon's, or null for one with no kind. */
export function steadyHands(record, options) {
    if (!record?.kinds || !record.kinds[record.fists]) throw new TypeError('A stability record is {kinds, fists}, fists one of its kinds');
    const kept = new Map();
    return {
        of(id, data = null) {
            const kind = data ? data.stability : record.fists;
            if (kind === undefined) return null;
            if (!record.kinds[kind]) throw new TypeError(`${id}: no such stability kind: ${kind}`);
            if (!kept.has(id)) kept.set(id, stability(record.kinds[kind], options));
            return kept.get(id);
        },
        update(seconds) { for (const one of kept.values()) one.update(seconds); }
    };
}
