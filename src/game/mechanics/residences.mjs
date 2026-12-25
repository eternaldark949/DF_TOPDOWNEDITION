// RESIDENCES: which units are hers. A unit goes by its map (`apt_949`); the `home:residences` record says which she starts
// with. A way in marked `unit` on its exit (the lift up to it, the short way home from the street) is hers to take only
// while it is; anyone may use the rest of the building. What sells or gives her a unit calls `grant`.
// Kept in the save section `home.units`.

/** Checks a `residences` record and returns it. */
export function readResidences(record, where = 'residences') {
    if (!record || record.kind !== 'residences') throw new TypeError(`${where} is not a residences record`);
    if (!Array.isArray(record.start) || !record.start.every(id => typeof id === 'string' && id)) throw new TypeError(`${where}.start lists the units she starts with`);
    if (typeof record.refused !== 'string' || !record.refused) throw new TypeError(`${where}.refused is what a way in says to whoever has no unit there`);
    return record;
}

/** Her units on `engine`: `{has(unit), grant(unit), revoke(unit), ways(exit), units}`. */
export function residences({ engine, record = 'home:residences' }) {
    const R = readResidences(engine.directory.assets.getResource(record), record);
    let units = new Set(R.start);
    engine.saves?.section('home.units', {
        capture: () => [...units],
        check: state => { if (!Array.isArray(state) || !state.every(id => typeof id === 'string' && id)) throw new TypeError('home.units is a list of units'); },
        restore: state => { units = new Set(state); },
        reset: () => { units = new Set(R.start); }
    });
    const may = way => !way.unit || units.has(way.unit);
    return {
        has: unit => units.has(unit),
        /** Makes a unit hers. Returns whether it was not already. */
        grant(unit) { if (typeof unit !== 'string' || !unit) throw new TypeError('A unit goes by its map'); const fresh = !units.has(unit); units.add(unit); return fresh; },
        revoke: unit => units.delete(unit),
        /**
         * The ways an exit offers her: `{main: {target, label, open}, also: {...} | null}`. The main way is always told, `open`
         * false where she has no unit there; the other (its `also`) only when it is hers to take.
         */
        ways(exit) {
            const open = may(exit), also = exit.also && may(exit.also) ? { ...exit.also, open: true } : null;
            return { main: { target: exit.target, label: open ? exit.label : R.refused, open }, also };
        },
        get units() { return [...units]; }
    };
}
