// HER RESONANCE: what she earns in fights, after classic's core/resonance.js (and engine/combat-fx.js's kill reward,
// engine/tuning-ui.js's tuning screen). A `resonance_rules` record (`resonance:rules`) holds the numbers and names its
// `resonance_tree` records.
//
//   earn     a kill of hers (or her crew's, a share) pays Resonance by how tough it was (its max_health), more for
//            style: soon after a flit, up close, in a chain, untouched. It is unsettled until tuned; a death scatters
//            part of it.
//   tune     Dr. Yin settles it (opening the tuning screen does): settled Resonance makes levels, each a Tuning point;
//            past the cap it is cashed for money.
//   raise    a point buys a node's next rank (three at most), once the level it asks is reached and the node above it
//            in its tree has a rank; `respec` gives every rank back for money.
//
// What a rank does is its status effect (each rank's own, holding that rank's whole bonus), applied on her playerState
// while she has the rank; its modifiers change her properties where the game reads them, so nothing here knows what
// any node does. A node with `waiting` is shown but cannot be raised yet (what it tunes is not in the game).
//
// The state goes in the save (`player.resonance`, restored after her status effects); the screens read `resonance`.

const fail = (where, what) => { throw new TypeError(`${where}: ${what}`); };
const num = (v, where, min = 0) => { if (!(Number.isFinite(v) && v >= min)) fail(where, `is a number >= ${min}`); return v; };

/** Checks the rules record and its trees; returns `{...rules, trees: [{id, name, color, blurb, nodes: [{id, name, unlock_level, waiting, ranks: [{text, effect}]}]}]}`. */
export function readResonance(registry, id = 'resonance:rules') {
    const R = registry.getResource(id);
    if (R?.kind !== 'resonance_rules') fail(id, 'is not a resonance_rules record');
    for (const k of ['cap', 'death_loss', 'respec_cost', 'post_cap_per_pp']) num(R[k], `${id}.${k}`);
    if (!Number.isInteger(R.cap) || R.cap < 1) fail(`${id}.cap`, 'is a whole number above 0');
    num(R.level_cost?.base, `${id}.level_cost.base`, 1); num(R.level_cost?.per_level, `${id}.level_cost.per_level`);
    for (const k of ['base', 'most', 'crew_share', 'flit_window', 'flit_kill', 'melee', 'chain_window', 'chain_step', 'chain_most', 'untouched_seconds', 'untouched', 'per_health']) num(R.kill?.[k], `${id}.kill.${k}`);
    if (typeof R.screen !== 'string' || !R.screen) fail(`${id}.screen`, 'names the tuning screen');
    if (!Array.isArray(R.trees) || !R.trees.length) fail(`${id}.trees`, 'lists resonance_tree records');
    const seen = new Set();
    const trees = R.trees.map(tid => {
        const T = registry.getResource(tid);
        if (T?.kind !== 'resonance_tree') fail(tid, 'is not a resonance_tree record');
        for (const k of ['name', 'color', 'blurb']) if (typeof T[k] !== 'string' || !T[k]) fail(tid, `${k} is text`);
        if (!Array.isArray(T.nodes) || !T.nodes.length) fail(tid, 'nodes lists its nodes');
        const nodes = T.nodes.map((n, i) => {
            const where = `${tid}.nodes[${i}]`;
            if (typeof n.id !== 'string' || !n.id || seen.has(n.id)) fail(where, 'id is text, one per node in every tree'); seen.add(n.id);
            if (typeof n.name !== 'string' || !n.name) fail(where, 'name is text');
            if (n.unlock_level !== undefined && !(Number.isInteger(n.unlock_level) && n.unlock_level >= 0)) fail(where, 'unlock_level is a whole number >= 0');
            if (n.waiting !== undefined && (typeof n.waiting !== 'string' || !n.waiting)) fail(where, 'waiting is text (why it cannot be raised yet)');
            if (!Array.isArray(n.ranks) || !n.ranks.length) fail(where, 'ranks lists its ranks');
            for (const [r, rank] of n.ranks.entries()) {
                if (typeof rank?.text !== 'string' || !rank.text) fail(`${where}.ranks[${r}]`, 'text is text');
                if (registry.getResource(rank.effect)?.kind !== 'status_effect') fail(`${where}.ranks[${r}]`, 'effect names a status_effect record');
            }
            return { id: n.id, name: n.name, unlock_level: n.unlock_level ?? 0, waiting: n.waiting ?? null, ranks: n.ranks };
        });
        return { id: tid, name: T.name, color: T.color, blurb: T.blurb, nodes };
    });
    return { ...R, trees };
}

/**
 * Her Resonance on `engine`, for the player `entity`. `player` is her playerState (money, status effects, since_hit);
 * `moves` her playerMoves (since_flit), or null. `notify(words)` tells her what happened. Keeps the save section
 * `player.resonance`, provides the UI value `resonance` and hears the UI events `resonance_raise` ({id}),
 * `resonance_respec`. Returns `{earn(n), tune(), raise(id), respec(), rank(id), canRaise(id), reward(target, from, kind), level, xp, unsettled, points, on}`;
 * `on` hears `earned` ({amount, tags}), `tuned` ({levels, money}), `raised` ({id, rank}), `lost` ({amount}).
 */
export function resonance({ engine, entity, player, moves = null, rules = 'resonance:rules', notify = () => {} }) {
    const R = readResonance(engine.directory.assets, rules), K = R.kill, holder = 'player';
    const nodes = new Map(); for (const t of R.trees) t.nodes.forEach((n, i) => nodes.set(n.id, { ...n, tree: t, above: t.nodes.slice(0, i).reverse().find(m => !m.waiting) ?? null }));
    const state = { level: 0, xp: 0, unsettled: 0, points: 0, ranks: {} };
    const chain = { count: 0, last: -Infinity }, listeners = new Map();
    let clock = 0;
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const toNext = () => state.level >= R.cap ? Infinity : R.level_cost.base + R.level_cost.per_level * state.level;
    const rank = id => state.ranks[id] ?? 0;

    /** Puts her rank effects to match her ranks (each node's effect for the rank she has, no other). */
    function refit() {
        for (const n of nodes.values()) n.ranks.forEach((r, i) => {
            const want = rank(n.id) === i + 1, has = player.status.has(holder, r.effect);
            if (want && !has) player.status.apply(holder, r.effect); else if (!want && has) player.status.clear(holder, r.effect);
        });
    }
    function earn(amount, tags = []) {
        amount = Math.round(amount); if (!(amount > 0)) return 0;
        state.unsettled += amount; emit('earned', { amount, tags });
        return amount;
    }
    /** What a kill of `target` by `from` (with a `kind` of hit) pays her, and why: `{amount, tags}` (0 when it is not hers). */
    function reward(target, from, kind) {
        const team = entity.get('team'), theirs = target.get('team');
        if (!from || theirs === undefined || theirs === team) return { amount: 0, tags: [] };
        const mine = from === entity, crew = !mine && team !== undefined && from.get?.('team') === team;
        if (!mine && !crew) return { amount: 0, tags: [] };
        const tough = target.get('max_health') ?? 0;
        let amount = Math.min(K.most, Math.max(K.base, tough * K.per_health)), tags = [];
        if (crew) return { amount: amount * K.crew_share, tags: ['crew'] };
        if ((moves?.since_flit ?? Infinity) <= K.flit_window) { amount *= K.flit_kill; tags.push('flit'); }
        if (kind === 'blunt' || kind === 'cut') { amount *= K.melee; tags.push('melee'); }
        if (clock - chain.last <= K.chain_window) chain.count++; else chain.count = 0;
        chain.last = clock;
        if (chain.count) { amount *= Math.min(K.chain_most, 1 + K.chain_step * chain.count); tags.push('chain'); }
        if ((player.since_hit ?? 0) >= K.untouched_seconds) { amount *= K.untouched; tags.push('untouched'); }
        return { amount, tags };
    }
    /** Dr. Yin settles the unsettled Resonance: levels and points, money past the cap. Returns `{levels, money}`. */
    function tune() {
        let levels = 0, money = 0;
        state.xp += state.unsettled; state.unsettled = 0;
        while (state.level < R.cap && state.xp >= toNext()) { state.xp -= toNext(); state.level++; state.points++; levels++; }
        if (state.level >= R.cap && R.post_cap_per_pp > 0) { money = Math.floor(state.xp / R.post_cap_per_pp); state.xp -= money * R.post_cap_per_pp; if (money) player.earn(money); }
        if (levels) notify(`RESONANCE TUNED · LEVEL ${state.level} · +${levels} POINT${levels > 1 ? 'S' : ''}`);
        if (levels || money) emit('tuned', { levels, money });
        return { levels, money };
    }
    function canRaise(id) {
        const n = nodes.get(id);
        return !!n && !n.waiting && state.points >= 1 && rank(id) < n.ranks.length && state.level >= n.unlock_level && (!n.above || rank(n.above.id) > 0);
    }
    function raise(id) {
        if (!canRaise(id)) return false;
        state.ranks[id] = rank(id) + 1; state.points--; refit();
        notify(`${nodes.get(id).name.toUpperCase()} · RANK ${state.ranks[id]}`); emit('raised', { id, rank: state.ranks[id] });
        return true;
    }
    function respec() {
        const back = Object.values(state.ranks).reduce((a, b) => a + b, 0);
        if (!back) return 0;
        if (!player.spend(R.respec_cost)) { notify('INSUFFICIENT FUNDS.'); return 0; }
        state.ranks = {}; state.points += back; refit();
        notify(`RESONANCE RESET · ${back} POINT${back > 1 ? 'S' : ''} BACK`);
        return back;
    }

    const offDeath = engine.damage?.on?.('death', ({ target, from, kind }) => {
        if (target === entity) {
            const lost = Math.floor(state.unsettled * R.death_loss);
            if (lost) { state.unsettled -= lost; emit('lost', { amount: lost }); }
            return;
        }
        const { amount, tags } = reward(target, from, kind);
        earn(amount, tags);
    });
    engine.registerSystem('player_resonance', { afterPhysics(context, seconds) { clock += seconds; }, detach() { offDeath?.(); } });
    const offOpen = engine.ui?.on?.('open', ({ screen }) => { if (screen === R.screen) tune(); });

    const check = d => {
        const whole = v => Number.isInteger(v) && v >= 0;
        if (!d || !whole(d.level) || d.level > R.cap || !whole(d.xp) || !whole(d.unsettled) || !whole(d.points) || typeof d.ranks !== 'object' || d.ranks === null
            || !Object.entries(d.ranks).every(([id, r]) => nodes.has(id) && Number.isInteger(r) && r >= 1 && r <= nodes.get(id).ranks.length))
            fail('player.resonance', 'is {level, xp, unsettled, points, ranks: {<node>: rank}}: whole numbers, known nodes');
    };
    engine.saves?.section('player.resonance', {
        capture: () => ({ ...state, ranks: { ...state.ranks } }), check, order: 10,
        restore: d => { Object.assign(state, d, { ranks: { ...d.ranks } }); refit(); },
        reset: () => { Object.assign(state, { level: 0, xp: 0, unsettled: 0, points: 0, ranks: {} }); refit(); }
    });

    // the tuning screen's rows: a header per tree, then its nodes (one array, its rows changed in place)
    const rows = [];
    for (const t of R.trees) {
        rows.push({ id: t.id, header: true, node: false, name: t.name.toUpperCase(), text: t.blurb, color: t.color });
        for (const n of t.nodes) rows.push({ id: n.id, header: false, node: true, name: n.name, color: t.color });
    }
    engine.ui?.provide('resonance', () => {
        const tuning = !!engine.ui.stack?.includes(R.screen);   // (raised only at Dr. Yin's: the menu's Skills page shows them)
        for (const row of rows) {
            row.raisable = row.node && tuning;
            if (row.header) continue;
            const n = nodes.get(row.id), r = rank(n.id), most = n.ranks.length, ok = canRaise(n.id);
            const locked = state.level < n.unlock_level, closed = n.above && rank(n.above.id) < 1;
            Object.assign(row, {
                pips: '●'.repeat(r) + '○'.repeat(most - r), ranked: r > 0, can: ok,
                text: n.waiting ? `Not in yet: ${n.waiting}` : r ? n.ranks[r - 1].text + (r < most ? `  →  ${n.ranks[r].text}` : '') : n.ranks[0].text,
                action: n.waiting ? '—' : r >= most ? 'MAX' : locked ? `LV ${n.unlock_level}` : closed ? 'LOCKED' : 'RAISE'
            });
        }
        const next = toNext(), ranked = Object.values(state.ranks).reduce((a, b) => a + b, 0);
        return {
            level: state.level, xp: state.xp, next: Number.isFinite(next) ? next : 0, unsettled: state.unsettled, points: state.points, rows,
            xp_share: Number.isFinite(next) ? state.xp / next : 1, has_unsettled: state.unsettled > 0, can_respec: ranked > 0 && player.money >= R.respec_cost,
            hud_text: `◈ Lv ${state.level}${state.unsettled ? ` · ${state.unsettled.toLocaleString()} unsettled` : ''}`,
            level_text: state.level >= R.cap ? `Level ${state.level} · max` : `Level ${state.level} · ${state.xp.toLocaleString()} / ${next.toLocaleString()}`,
            points_text: `${state.points} Tuning point${state.points === 1 ? '' : 's'}`, respec_text: `RESET · ${R.respec_cost} PP`, money_text: `${player.money.toLocaleString()} PP`
        };
    });
    const offRaise = engine.ui?.on?.('resonance_raise', ({ data }) => { if (nodes.has(data?.id)) raise(data.id); });
    const offRespec = engine.ui?.on?.('resonance_respec', () => respec());

    return {
        earn, tune, raise, respec, rank, canRaise, reward, trees: R.trees,
        get level() { return state.level; }, get xp() { return state.xp; }, get unsettled() { return state.unsettled; }, get points() { return state.points; },
        get ranks() { return { ...state.ranks }; },
        detach() { offDeath?.(); offOpen?.(); offRaise?.(); offRespec?.(); },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
