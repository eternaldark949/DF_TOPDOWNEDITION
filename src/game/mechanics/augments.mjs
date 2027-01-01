// HER AUGMENTS: Dr. Yin's clinic, after classic's AugmentSystem (ui/inventory-augments.js) and its clinic and
// Augments screens (engine/screens-ui.js). An `augment_clinic` record (`augments:clinic`) lists the `augment` records
// on sale and how many she can have fitted at once (`max_equipped`, classic's 3). She buys one once, with her money;
// a bought one is hers to fit and take out as she likes. What a fitted augment does is its `effect`, a status effect
// with no end that she holds while it is fitted: its modifiers change her properties wherever the game reads them
// (`armor`, `fire_cooldown`, `flit_cooldown`, `flit_distance`, `regen`, `boosters`, `crew_aura`, `aim_assist`, `radar`,
// `search_reach`, `car_top_speed`, `car_acceleration`), so nothing here knows what any one augment does.
//
// What she owns and has fitted go in the save (`player.augments`, restored after her status effects, whose fitted
// effects it puts back); the screens read the UI value `augments`.

const fail = (where, what) => { throw new TypeError(`${where}: ${what}`); };

/** Checks an `augment_clinic` record and its augments; returns `{ max_equipped, augments: [{id, ...augment}] }`. */
export function readClinic(registry, id = 'augments:clinic') {
    const clinic = registry.getResource(id);
    if (clinic?.kind !== 'augment_clinic') fail(id, 'is not an augment_clinic record');
    if (!(Number.isInteger(clinic.max_equipped) && clinic.max_equipped > 0)) fail(id, 'max_equipped is a whole number above 0');
    if (!Array.isArray(clinic.augments) || !clinic.augments.length) fail(id, 'augments lists the augments on sale');
    const augments = clinic.augments.map(aid => {
        const a = registry.getResource(aid);
        if (a?.kind !== 'augment') fail(aid, 'is not an augment record');
        for (const key of ['name', 'desc', 'slot', 'icon']) if (typeof a[key] !== 'string' || !a[key]) fail(aid, `${key} is text`);
        if (!(Number.isInteger(a.price) && a.price >= 0)) fail(aid, 'price is a whole number >= 0');
        if (registry.getResource(a.effect)?.kind !== 'status_effect') fail(aid, 'effect names a status_effect record');
        return { id: aid, ...a };
    });
    return { label: clinic.label ?? 'Clinic', max_equipped: clinic.max_equipped, augments };
}

/**
 * Her augments on `engine`. `player` is her playerState (her money and her status effects); `notify(words)` tells her
 * what happened. Keeps the save section `player.augments` and provides the UI value `augments`. Returns
 * `{buy(id), fit(id), remove(id), toggle(id), owns(id), fitted(id), owned, equipped, max_equipped, catalog, on}`;
 * `on` hears `bought`, `fitted` and `removed` (`{id}`).
 */
export function augments({ engine, player, clinic = 'augments:clinic', notify = () => {} }) {
    const C = readClinic(engine.directory.assets, clinic), byId = new Map(C.augments.map(a => [a.id, a]));
    const state = { owned: [], equipped: [] }, listeners = new Map(), holder = 'player';
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const known = id => { if (!byId.has(id)) fail('augments', `${id} is not on sale at the clinic`); return byId.get(id); };

    function buy(id) {
        const a = known(id);
        if (state.owned.includes(id)) { notify('ALREADY OWNED.'); return false; }
        if (!player.spend(a.price)) { notify('INSUFFICIENT FUNDS.'); return false; }
        state.owned.push(id); notify(`AUGMENT INSTALLED: ${a.name}`); emit('bought', { id });
        return true;
    }
    function fit(id) {
        const a = known(id);
        if (!state.owned.includes(id) || state.equipped.includes(id)) return false;
        if (state.equipped.length >= C.max_equipped) { notify(`MAX ${C.max_equipped} AUGMENTS EQUIPPED. UNEQUIP ONE FIRST.`); return false; }
        state.equipped.push(id); player.status.apply(holder, a.effect);
        notify(`AUGMENT EQUIPPED: ${a.name}`); emit('fitted', { id });
        return true;
    }
    function remove(id) {
        const at = state.equipped.indexOf(id); if (at < 0) return false;
        state.equipped.splice(at, 1); player.status.clear(holder, known(id).effect);
        notify('AUGMENT REMOVED.'); emit('removed', { id });
        return true;
    }
    /** Puts her fitted effects to match what she has fitted (after a load or a new game). */
    function refit() {
        for (const a of C.augments) if (player.status.has(holder, a.effect) && !state.equipped.includes(a.id)) player.status.clear(holder, a.effect);
        for (const id of state.equipped) if (!player.status.has(holder, byId.get(id).effect)) player.status.apply(holder, byId.get(id).effect);
    }
    const check = data => {
        const list = v => Array.isArray(v) && v.every(id => byId.has(id)) && new Set(v).size === v.length;
        if (!data || !list(data.owned) || !list(data.equipped) || data.equipped.length > C.max_equipped || !data.equipped.every(id => data.owned.includes(id)))
            fail('player.augments', `is {owned, equipped}: clinic augment ids, at most ${C.max_equipped} fitted, each one owned`);
    };
    engine.saves?.section('player.augments', {
        capture: () => ({ owned: [...state.owned], equipped: [...state.equipped] }), check, order: 10,
        restore: data => { state.owned = [...data.owned]; state.equipped = [...data.equipped]; refit(); },
        reset: () => { state.owned = []; state.equipped = []; refit(); }
    });
    // the clinic's list as the screens show it (one array, its rows changed in place: a new list would rebuild the rows under a finger)
    let ownedRows = [], fittedRows = [], slots = [];
    const rows = C.augments.map(a => ({ id: a.id, icon: a.icon, name: a.name, desc: a.desc, slot: `Slot · ${a.slot}`, slot_name: a.slot, price: a.price }));
    engine.ui?.provide('augments', () => {
        const money = player.money;
        for (const row of rows) {
            const owned = state.owned.includes(row.id), on = state.equipped.includes(row.id);
            Object.assign(row, { owned, fitted: on, affordable: owned || money >= row.price, price_text: owned ? (on ? '● FITTED' : '✓ OWNED') : `${row.price.toLocaleString()} PP`,
                action: owned ? (on ? 'REMOVE' : 'FIT') : 'BUY' });
        }
        // (her owned rows: the same array while she owns the same ones, so the list is not rebuilt each look)
        const ids = rows.filter(r => r.owned);
        if (ids.length !== ownedRows.length || ids.some((r, i) => r !== ownedRows[i])) ownedRows = ids;
        const inHer = rows.filter(r => r.fitted);
        if (!slots.length || inHer.length !== fittedRows.length || inHer.some((r, i) => r !== fittedRows[i])) {
            fittedRows = inHer;   // (`slots`: each place she has for one, those still open last)
            slots = [...inHer, ...Array.from({ length: C.max_equipped - inHer.length }, (_, i) => ({ id: `open_${i}`, icon: '', name: 'Empty', slot_name: '', fitted: false }))];
        }
        return { label: C.label, catalog: rows, owned: ownedRows, slots, owned_count: state.owned.length, fitted_count: state.equipped.length, max_equipped: C.max_equipped,
            fitted_text: `${state.equipped.length} / ${C.max_equipped} fitted`, money_text: `${money.toLocaleString()} PP` };
    });
    engine.ui?.on?.('augment_pick', ({ data }) => { if (byId.has(data?.id)) toggle(data.id); });
    /** The clinic's one button: buys it, else fits it, else takes it out. */
    function toggle(id) { return !state.owned.includes(id) ? buy(id) : state.equipped.includes(id) ? remove(id) : fit(id); }

    return {
        buy, fit, remove, toggle,
        owns: id => state.owned.includes(id), fitted: id => state.equipped.includes(id),
        get owned() { return [...state.owned]; }, get equipped() { return [...state.equipped]; },
        max_equipped: C.max_equipped, catalog: C.augments,
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
