// MISSIONS: classic's bounties and salvage jobs (reference/classic/story/missions.js, npc-dialogue.js), and what the pause
// menu's Story/Missions page shows (classic's renderStoryScreen).
//
//   contracts  a `contract` record (jobs.json) is one kind of paid hit: who hands it out (`giver`, a cast id), where (a
//              spot before a door of an apartment on its `map`, the doors Amber Delivery uses, at least `near_metres`
//              from her), who stands there (`targets`: enemy records, how many, their health and guns, a ring round the
//              spot), what it pays, and whether a `crate` waits once they are down. A bounty is one named mark; a salvage
//              job is three to five guards and a crate. `unlock` keeps one shut until a story flag counts high enough
//              (Anavia's salvage: five bounties), and `counts` is the flag a finished one adds to (`missions.bounties`).
//   one job    one job at a time, Amber's deliveries included (`busy()`); taking one pins its spot on her map.
//   the fight  the targets come in when she is within `appear` of the spot on its map (classic spawned them on the hub
//              and lost them to its culling), on clear ground round it (`place(at)`). Leaving the map takes them away;
//              those still standing come back when she does. Only their deaths count. A crate is an object on the spot,
//              picked up on foot within its `reach`.
//   the page   `story_part` records (story.json) give the story's missions as classic's page listed them (part, chapter,
//              mission, intel, side content); the page also lists the job on and who hands work out.
//   banner     a contract's `banner` names the job on the mission banner (mission-banners.mjs): `Hunt: {name}`, classic's.
//   values     under `contracts` (`offer`, `hud`, `page`) and `story_page`; events `contract_take`, `contract_decline`,
//              `contract_pin`, `contract_drop` (the first press asks, the second abandons). The save section
//              `jobs.contracts` keeps the job on, its targets still standing and whether the crate waits.
import { deliveryDoors, streetAddress } from './deliveries.mjs';
import { toMetres } from '../../engine/basement/units/index.mjs';

const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const range = (v, where) => { if (!(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[0] <= v[1])) throw new TypeError(`${where} is [least, most]`); return v; };
const text = (v, where) => { if (typeof v !== 'string' || !v) throw new TypeError(`${where} is a text`); return v; };
const lines = (v, where) => { if (!(Array.isArray(v) && v.length && v.every(s => typeof s === 'string'))) throw new TypeError(`${where} is a list of lines`); return v; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Checks a `contract` record and returns it. */
export function readContract(record, where = 'contract') {
    if (!plain(record) || record.kind !== 'contract') throw new TypeError(`${where} is not a contract record`);
    for (const k of ['map', 'giver', 'name', 'brand', 'icon', 'title', 'banner', 'counts']) text(record[k], `${where}.${k}`);
    if (!record.title.includes('{name}')) throw new TypeError(`${where}.title says where the job's {name} goes`);
    lines(record.names, `${where}.names`);
    for (const k of ['near_metres', 'offset', 'appear']) if (!Number.isFinite(record[k])) throw new TypeError(`${where}.${k} is a number`);
    if (record.unlock !== null) {
        if (!plain(record.unlock)) throw new TypeError(`${where}.unlock is null or {flag, at_least, notice}`);
        text(record.unlock.flag, `${where}.unlock.flag`); text(record.unlock.notice, `${where}.unlock.notice`);
        if (!Number.isFinite(record.unlock.at_least)) throw new TypeError(`${where}.unlock.at_least is a number`);
    }
    if (!Array.isArray(record.targets) || !record.targets.length) throw new TypeError(`${where}.targets lists who stands there`);
    record.targets.forEach((t, i) => {
        const at = `${where}.targets[${i}]`;
        text(t.enemy, `${at}.enemy`); range(t.count, `${at}.count`); range(t.health, `${at}.health`); range(t.ring, `${at}.ring`);
        if (!Number.isFinite(t.spread)) throw new TypeError(`${at}.spread is an angle each side of the door's way out`);
        if (t.weapons !== null && !(Array.isArray(t.weapons) && t.weapons.length && t.weapons.every(w => typeof w === 'string'))) throw new TypeError(`${at}.weapons is null (the record's) or a list of weapon templates`);
        if (typeof t.named !== 'boolean') throw new TypeError(`${at}.named is true or false`);
    });
    if (record.crate !== null && !(plain(record.crate) && typeof record.crate.object === 'string' && Number.isFinite(record.crate.reach))) throw new TypeError(`${where}.crate is null or {object, reach}`);
    if (!plain(record.pay)) throw new TypeError(`${where}.pay is {money, scrap}`);
    range(record.pay.money, `${where}.pay.money`); range(record.pay.scrap, `${where}.pay.scrap`);
    const L = record.lines;
    if (!plain(L)) throw new TypeError(`${where}.lines is {offer, busy, locked, taken, done}`);
    lines(L.offer, `${where}.lines.offer`);
    for (const k of ['busy', 'locked', 'taken', 'done']) text(L[k], `${where}.lines.${k}`);
    if (record.crate !== null) { text(L.cleared, `${where}.lines.cleared`); text(L.collected, `${where}.lines.collected`); }
    const S = record.steps;
    if (!plain(S)) throw new TypeError(`${where}.steps is {travel, fight${record.crate ? ', crate' : ''}}`);
    for (const k of ['travel', 'fight', ...(record.crate ? ['crate'] : [])]) text(S[k], `${where}.steps.${k}`);
    return record;
}

/** Checks a `story_part` record (the story's missions as the Story/Missions page lists them) and returns it. */
export function readStoryPart(record, where = 'story_part') {
    if (!plain(record) || record.kind !== 'story_part') throw new TypeError(`${where} is not a story_part record`);
    if (!Number.isInteger(record.part)) throw new TypeError(`${where}.part is its number`);
    text(record.name, `${where}.name`);
    if (!Array.isArray(record.chapters) || !record.chapters.length) throw new TypeError(`${where}.chapters lists its chapters`);
    record.chapters.forEach((c, i) => {
        text(c.name, `${where}.chapters[${i}].name`);
        if (!Array.isArray(c.missions) || !c.missions.length) throw new TypeError(`${where}.chapters[${i}].missions lists its missions`);
        c.missions.forEach((m, k) => {
            const at = `${where}.chapters[${i}].missions[${k}]`;
            for (const key of ['name', 'desc', 'location', 'location_desc', 'target', 'time']) text(m[key], `${at}.${key}`);
            if (!Array.isArray(m.side)) throw new TypeError(`${at}.side lists its side content`);
            m.side.forEach((s, j) => { text(s.name, `${at}.side[${j}].name`); text(s.desc, `${at}.side[${j}].desc`); });
        });
    });
    return record;
}

const fill = (words, values) => words.replace(/\{(\w+)\}/g, (all, key) => key in values ? String(values[key]) : all);

/**
 * Bounties and salvage jobs on `engine`: `forces` the enemies (enemies.mjs: `spawn`, `on('death')`), `wallet` her money
 * and what she carries (`earn(n)`, `inventory.add(id, n)`), `guidance` her map pins (map-guidance.mjs), `her` her entity,
 * `driving()` whether she is at the wheel, `busy()` whether another job is on (Amber's), `place(at)` whether a body fits
 * there, `notify` says what happened, `flags` the story's flags (the counts are kept there; by default the scene
 * player's), `others()` the other jobs on (Amber's: `[{source, kind, title, step, place, pay, drop(), pin()}]`) for the page. Returns `{offer(id), open(id), take(), decline(), drop(), pin(), job, pending, state(), contracts, on}`; `on`
 * hears `taken`, `spawned`, `cleared`, `completed` and `dropped` (`taken`, `completed` and `dropped` carry `banner`, the job as the
 * mission banner names it); `current()` is `{banner, map}` for the job on.
 */
export function missions({ engine, forces, wallet, guidance = null, her, driving = () => false, busy = () => false, place = () => true, notify = () => {},
    flags = engine.scenes?.flags ?? null, others = () => [], records = null, story = null, random = Math.random }) {
    const registry = engine.directory.assets, ui = engine.ui;
    const ids = records ?? registry.listResources({ kind: 'contract' });
    const C = new Map(ids.map(id => [id, readContract(registry.getResource(id), id)]));
    const parts = (story ?? registry.listResources({ kind: 'story_part' })).map(id => readStoryPart(registry.getResource(id), id)).sort((a, b) => a.part - b.part);
    const cast = registry.listResources({ kind: 'cast' }).flatMap(id => Object.entries(registry.getResource(id).people ?? {}));
    const person = id => cast.find(([k]) => k === id)?.[1] ?? { name: id, colour: '#cab0fa' };
    const counted = new Map();                                     // (with no story flags to keep the counts)
    const count = name => flags ? Number(flags.get(name, 0)) || 0 : counted.get(name) ?? 0;
    const bump = name => flags ? flags.add(name, 1) : (counted.set(name, (counted.get(name) ?? 0) + 1), counted.get(name));
    const listeners = new Map(), emit = (name, e) => { for (const fn of listeners.get(name) ?? []) fn(e); };
    const pick = list => list[Math.floor(random() * list.length) % list.length];
    const roll = ([a, b]) => Math.round(a + random() * (b - a));
    let job = null, pending = null, live = new Map(), crate = null, later = [], asking = 0, asked = null;
    const doors = new Map();
    const doorsOf = map => { if (!doors.has(map)) { const m = registry.getResource(`${map}:map`); doors.set(map, deliveryDoors(m, registry).map(d => ({ ...d, address: streetAddress(m, d.at) }))); } return doors.get(map); };
    const levelId = () => engine.active_level?.level_id ?? engine.active_level?.map?.map_id ?? null;
    const onMap = map => levelId() === map;

    /** Where she is on `map`: herself there, else the way out of where she is toward it. */
    function from(map) {
        if (onMap(map)) return [...her.position];
        const here = levelId(), exit = guidance?.exits?.(map)?.find(e => e.target === here);
        return exit ? [...exit.at] : [...(registry.getResource(`${map}:map`).spawn ?? [0, 0])];
    }
    const locked = R => R.unlock !== null && count(R.unlock.flag) < R.unlock.at_least;
    /** The mission banner's words for job `j` (its contract's `banner`, reading the job's `{name}` and `{address}`). */
    const bannerOf = j => fill(C.get(j.contract).banner, j);

    /** A job of contract `id`: its spot, who stands there and what it pays (none while it is locked or no door is far enough). */
    function make(id) {
        const R = C.get(id), all = doorsOf(R.map), at = from(R.map);
        if (!all.length) return null;
        const far = all.filter(d => toMetres(dist(d.at, at)) >= R.near_metres), door = pick(far.length ? far : all);
        const out = [Math.cos(door.face), Math.sin(door.face)];
        const name = pick(R.names);
        const targets = R.targets.flatMap(t => Array.from({ length: roll(t.count) }, () => ({
            enemy: t.enemy, health: roll(t.health), weapon: t.weapons ? pick(t.weapons) : null, name: t.named ? name : null, alive: true })));
        return { contract: id, name, title: fill(R.title, { name }), address: door.address, door: door.at, face: door.face,
            at: [door.at[0] + out[0] * R.offset, door.at[1] + out[1] * R.offset], money: roll(R.pay.money), scrap: roll(R.pay.scrap),
            metres: Math.round(toMetres(dist(door.at, at))), targets, phase: 'travel' };
    }

    // ── offers, taking a job, finishing it ───────────────────────────
    /** What the giver of contract `id` says now: a job to take, or why not (locked, or busy with one). */
    function offer(id) {
        const R = C.get(id); if (!R) return null;
        if (pending?.contract === id && pending.job) return pending;
        const giver = person(R.giver);
        const base = { contract: id, who: giver.name, colour: giver.colour, brand: R.brand };
        if (locked(R)) pending = { ...base, line: R.lines.locked, job: null };
        else if (job || busy()) pending = { ...base, line: R.lines.busy, job: null };
        else { const j = make(id); pending = { ...base, line: j ? pick(R.lines.offer) : R.lines.busy, job: j }; }
        show();
        return pending;
    }
    /** Makes the offer and opens its card (`job.offer`). */
    function open(id) { if (!offer(id)) return false; ui?.open('job.offer'); return true; }
    function decline() { pending = null; show(); }
    function take() {
        const j = pending?.job;
        if (!j || job || busy()) return false;
        const R = C.get(j.contract);
        job = j; pending = null; asking = 0;
        guidance?.setPin(R.map, job.at, job.title);
        notify(`${R.lines.taken.toUpperCase()} · ${job.address.toUpperCase()}`);
        emit('taken', { job, banner: bannerOf(job) }); show();
        return true;
    }
    function pin(source = 'contract') {
        if (source !== 'contract') { const o = others().find(x => x.source === source); return o?.pin ? (o.pin(), true) : false; }
        if (!job) return false; const R = C.get(job.contract); guidance?.setPin(R.map, job.at, job.title); notify(`PINNED · ${job.address.toUpperCase()}`); return true; }
    function unpin() { if (job && guidance?.pin && guidance.pin.label === job.title) guidance.clearPin(); }
    function clearCrate() { if (crate && !crate.destroyed) crate.destroy(); crate = null; }

    function finish() {
        const m = job, R = C.get(m.contract);
        unpin(); clearCrate(); live.clear(); job = null;
        wallet.earn(m.money);
        if (m.scrap) wallet.inventory?.add('items:scrap', m.scrap);
        const n = bump(R.counts);
        notify(`${fill(R.lines.done, m).toUpperCase()} · +${m.money} PP · +${m.scrap} SCRAP`);
        // a count that opens another contract: its giver lets her know, a moment later (classic's two seconds)
        for (const other of C.values()) if (other.unlock?.flag === R.counts && n === other.unlock.at_least) later.push({ in: 2, run: () => notify(other.unlock.notice) });
        emit('completed', { job: m, count: n, banner: bannerOf(m) }); show();
    }
    /** Abandons a job on (`source` 'contract', or one of `others()`'s): the first call asks for 4 s, the second within them drops it. */
    function drop({ source = 'contract', confirm = false } = {}) {
        const other = source === 'contract' ? null : others().find(o => o.source === source);
        if (!(other || (source === 'contract' && job))) return false;
        if (!confirm && !(asking > 0 && asked === source)) { asking = 4; asked = source; show(); return false; }
        if (other) { asking = 0; other.drop(); show(); return true; }
        const m = job, R = C.get(m.contract);
        unpin(); clearCrate(); live.clear(); job = null; asking = 0;   // (whoever came for it stays and fights: they are real)
        notify(`JOB ABANDONED · ${m.title.toUpperCase()}`);
        emit('dropped', { job: m, contract: R, banner: bannerOf(m) }); show();
        return true;
    }

    // ── the fight at the spot ────────────────────────────────────────
    function spawnAll(R) {
        job.targets.forEach((t, i) => {
            if (!t.alive) return;
            const spec = R.targets.find(s => s.enemy === t.enemy) ?? R.targets[0];
            let at = null;
            for (let tries = 0; tries < 10 && !at; tries++) {
                const a = job.face + (random() * 2 - 1) * spec.spread, r = spec.ring[0] + random() * (spec.ring[1] - spec.ring[0]);
                const p = [job.at[0] + Math.cos(a) * r, job.at[1] + Math.sin(a) * r];
                if (place(p)) at = p;
            }
            const enemy = forces.spawn(t.enemy, at ?? [...job.at], { health: t.health, weapon: t.weapon, rotation: job.face + (random() - .5) });
            if (t.name) enemy.entity.set('name', t.name);
            live.set(enemy, i);
        });
        job.phase = 'fight';
        emit('spawned', { job, enemies: [...live.keys()] });
    }
    forces.on('death', ({ enemy }) => {
        if (!job || !live.has(enemy)) return;
        job.targets[live.get(enemy)].alive = false; live.delete(enemy);
        if (job.targets.some(t => t.alive)) { show(); return; }
        const R = C.get(job.contract);
        emit('cleared', { job });
        if (!R.crate) { finish(); return; }
        job.phase = 'crate';
        notify(R.lines.cleared.toUpperCase()); show();
    });
    function atSpot(R) {
        if (job.phase === 'travel' && dist(her.position, job.at) < R.appear) spawnAll(R);
        if (job.phase !== 'crate') return;
        crate ??= engine.createObject(R.crate.object, [...job.at]);
        if (!driving() && dist(her.position, job.at) < R.crate.reach) { notify(R.lines.collected.toUpperCase()); finish(); }
    }

    // ── the values the screens read ──────────────────────────────────
    const left = () => job ? job.targets.filter(t => t.alive).length : 0;
    function hud() {
        if (!job) return { visible: false };
        const R = C.get(job.contract);
        return { visible: true, icon: R.icon, title: job.title, step: fill(R.steps[job.phase], { ...job, left: left() }) };
    }
    // (lists kept and their rows updated in place while the same rows are in them: a new list each poll rebuilds the rows)
    let shownJobs = [];
    const jobRows = rows => (rows.length === shownJobs.length && rows.every((r, i) => r.source === shownJobs[i].source && r.title === shownJobs[i].title))
        ? (rows.forEach((r, i) => Object.assign(shownJobs[i], r)), shownJobs) : (shownJobs = rows);
    const givers = [...C].map(([id, R]) => ({ id, who: `${person(R.giver).name} · ${R.brand}`, status: '', open: false }));
    function page() {
        for (const row of givers) {
            const R = C.get(row.id), n = count(R.counts);
            row.open = !locked(R);
            row.status = locked(R) ? `Locked · ${count(R.unlock.flag)} of ${R.unlock.at_least}` : n ? `${n} done` : 'Not tried';
        }
        const H = hud(), R = job && C.get(job.contract), now = [];
        if (job) now.push({ source: 'contract', kind: R.name, title: job.title, step: H.step, place: `Near ${job.address}`, pay: `${job.money} PP · ${job.scrap} scrap` });
        for (const o of others()) now.push({ source: o.source, kind: o.kind, title: o.title, step: o.step, place: o.place, pay: o.pay });
        for (const row of now) Object.assign(row, { drop: asking > 0 && asked === row.source ? 'Abandon? Tap again' : 'Abandon', asking: asking > 0 && asked === row.source });
        return { jobs: jobRows(now), givers };
    }
    const sides = parts.flatMap(p => p.chapters.flatMap(c => c.missions.flatMap(m => m.side)));
    function storyPage() {
        // Until the story's steps are ported the page shows Part 1's first mission as the one on, as a new game starts in it.
        const part = parts[0], chapter = part?.chapters[0], m = chapter?.missions[0];
        if (!m) return { has: false, side: [] };
        return { has: true, where: `Part ${part.part} · Chapter 1 · Mission 1`, part: part.name, chapter: chapter.name, name: m.name, desc: m.desc,
            location: m.location, location_desc: m.location_desc, target: m.target, time: `Est. ${m.time}`, side: sides };
    }
    /** The job on as what is left to do, the current step first: `[{text, source, label}]` (`source` for `pin()`, `label` its pin's), or none. */
    function steps() {
        const out = [];
        if (job) {
            const R = C.get(job.contract), order = ['travel', 'fight', ...(R.crate ? ['crate'] : [])];
            for (const phase of order.slice(order.indexOf(job.phase))) out.push({ text: fill(R.steps[phase], { ...job, left: left() }), source: 'contract', label: job.title });
        }
        for (const o of others()) out.push({ text: o.step, source: o.source, label: o.place });
        return out;
    }
    function show() {
        if (!ui) return;
        const p = pending, j = p?.job;
        ui.setValue('contracts', {
            offer: p ? { who: p.who, initial: [...p.who][0], colour: p.colour, brand: p.brand, line: p.line, can: !!j,
                title: j?.title ?? '', place: j ? `Near ${j.address}` : '', info: j ? `${(j.metres / 1000).toFixed(2)} km · ${j.targets.length === 1 ? 'one mark' : `${j.targets.length} hostiles`}` : '',
                pay: j ? `${j.money} PP · ${j.scrap} scrap` : '' } : { can: false },
            hud: hud(), page: page()
        });
        ui.setValue('story_page', storyPage());
    }

    // ── the save, the screens' events and the clock ──────────────────
    const keep = j => j && { contract: j.contract, name: j.name, title: j.title, address: j.address, door: j.door, face: j.face, at: j.at, money: j.money, scrap: j.scrap, metres: j.metres,
        phase: j.phase === 'crate' ? 'crate' : 'travel', targets: j.targets.map(t => ({ ...t })) };
    engine.saves?.section('jobs.contracts', {
        capture: () => ({ job: keep(job), ...(flags ? {} : { counts: Object.fromEntries(counted) }) }),
        check: state => {
            if (!plain(state)) throw new TypeError('Invalid missions state');
            const j = state.job;
            if (j !== null && !(plain(j) && C.has(j.contract) && Array.isArray(j.at) && Array.isArray(j.targets) && ['travel', 'crate'].includes(j.phase))) throw new TypeError('Invalid mission');
        },
        restore: state => { clearCrate(); live.clear(); job = state.job ? { ...state.job, targets: state.job.targets.map(t => ({ ...t })) } : null; pending = null; asking = 0;
            if (!flags && plain(state.counts)) for (const [k, n] of Object.entries(state.counts)) if (Number.isFinite(n)) counted.set(k, n);
            show(); },
        reset: () => { clearCrate(); live.clear(); job = null; pending = null; asking = 0; counted.clear(); show(); }
    });
    if (ui) {
        ui.on('contract_take', () => take());
        ui.on('contract_decline', () => decline());
        ui.on('contract_pin', ({ data }) => pin(data?.source ?? 'contract'));
        ui.on('contract_drop', ({ data }) => drop({ source: data?.source ?? 'contract' }));
    }
    let shown = 0;
    engine.registerSystem('missions', {
        afterPhysics(_context, seconds) {
            for (const l of later) l.in -= seconds;
            const due = later.filter(l => l.in <= 0); later = later.filter(l => l.in > 0); for (const l of due) l.run();
            if (asking > 0 && (asking -= seconds) <= 0) { asking = 0; show(); }
            if (job) { const R = C.get(job.contract); if (onMap(R.map)) atSpot(R); }
            if ((shown -= seconds) <= 0) { shown = .5; show(); }
        },
        // the map's enemies and objects go with it: those still standing come back with her
        levelLeaving() { live.clear(); crate = null; if (job?.phase === 'fight') job.phase = 'travel'; }
    });
    show();
    return {
        offer, open, take, decline, drop, pin,
        get job() { return job; }, get pending() { return pending; }, get contracts() { return [...C.keys()]; },
        count: name => count(name), steps,
        /** Whether contract `id`'s giver has it to hand out yet. */
        unlocked: id => !locked(C.get(id)),
        /** The job on as the mission banner names it, and the map it is on: `{banner, map}`, or null. */
        current: () => job && { banner: bannerOf(job), map: C.get(job.contract).map },
        state: () => ({ job: keep(job) }),
        on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name).delete(fn); }
    };
}
