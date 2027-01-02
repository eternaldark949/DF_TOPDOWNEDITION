// THE GAUNTLET: waves of hostiles on an arena map (classic's HordeGauntlet, reference/classic/entities/enemies.js), as
// data (`waves.json`). A `wave_encounter` record is one arena (or one fight, the Sanctum's replay): who comes in each
// wave, where, how strong, what a cleared wave pays. Grum's menu (the `gauntlet` record) lists the arenas, and the
// bosses he sends her back to (`bossReplay`), each as strong as on the wave she names.
//
// The level owns the bodies: `forces` (enemies.mjs) spawns and clears them. Only deaths of this run's members count.
// A run keeps its wave, its countdown, its kills and every living member (and those still to come in) for the save
// (`state()` / `restore(state)`); the best wave on each arena is a story flag (`gauntlet.best.<id>`, and `gauntlet.best`
// for the best of all), so a talk can say it.

import { bossName } from './enemies.mjs';
import { readRite } from './rite.mjs';

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const point = (p, where) => { if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw new TypeError(`${where} is [x, y]`); return p; };
const count = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks a `wave_encounter` record (`where` names it in errors) and returns it. */
export function readWaveEncounter(record, where = 'wave_encounter') {
    if (!plain(record) || record.kind !== 'wave_encounter') throw new TypeError(`${where} is not a wave_encounter`);
    for (const name of ['initial_delay', 'intermission', 'min_distance', 'lead_error', 'stall_seconds', 'stall_error', 'scale_after', 'health_factor', 'damage_step'])
        count(record[name], `${where}.${name}`);
    if (record.map !== undefined && typeof record.map !== 'string') throw new TypeError(`${where}.map is a map id`);
    if (record.start !== undefined && !['entry', 'asked'].includes(record.start)) throw new TypeError(`${where}.start is entry or asked`);
    if (record.last_wave !== undefined && !(Number.isInteger(record.last_wave) && record.last_wave > 0)) throw new TypeError(`${where}.last_wave is a wave number`);
    if (record.name !== undefined && typeof record.name !== 'string') throw new TypeError(`${where}.name is what the readout calls it`);
    if (!Array.isArray(record.fallback) || !record.fallback.length) throw new TypeError(`${where}.fallback lists spawn points`);
    record.fallback.forEach((p, i) => point(p, `${where}.fallback[${i}]`));
    if (record.reward !== undefined) for (const name of ['base', 'per_wave', 'scrap', 'every', 'bonus']) count(record.reward[name], `${where}.reward.${name}`);
    if (record.prizes !== undefined && !(Array.isArray(record.prizes) && record.prizes.every(p => Number.isInteger(p?.wave) && p.wave > 0 && typeof p.item === 'string' && typeof p.words === 'string'))) throw new TypeError(`${where}.prizes is [{wave, item, words}]`);
    if (record.rite !== undefined) readRite(record.rite, `${where}.rite`);
    if (!Array.isArray(record.groups) || !record.groups.length) throw new TypeError(`${where}.groups lists who comes`);
    record.groups.forEach((g, i) => {
        const at = `${where}.groups[${i}]`;
        if (typeof g.enemy !== 'string') throw new TypeError(`${at}.enemy is an enemy record id`);
        if (!g.members) for (const name of ['from', 'initial']) count(g[name], `${at}.${name}`);
        for (const name of ['every', 'cap', 'only_every', 'not_every', 'growth']) if (g[name] !== undefined) count(g[name], `${at}.${name}`);
        if (g.holds !== undefined && typeof g.holds !== 'boolean') throw new TypeError(`${at}.holds is true or false`);
        if (g.fewer !== undefined) for (const name of ['every', 'by']) count(g.fewer?.[name], `${at}.fewer.${name}`);
        if (g.health !== undefined && g.health !== null) count(g.health, `${at}.health`);
        if (g.points) g.points.forEach((p, k) => point(p, `${at}.points[${k}]`));
        if (g.members) g.members.forEach((m, k) => point(m.at, `${at}.members[${k}].at`));
        if (g.call !== undefined && !(Array.isArray(g.call) && g.call.length === 2 && g.call.every(s => typeof s === 'string'))) throw new TypeError(`${at}.call is [one, many]`);
        if (g.chip !== undefined && !(typeof g.chip === 'string' || (Array.isArray(g.chip) && g.chip.length === 2))) throw new TypeError(`${at}.chip is a name or [one, many]`);
        if (g.won !== undefined && !(typeof g.won === 'string' && g.won && g.alone)) throw new TypeError(`${at}.won is a story flag, on a group that comes alone`);
    });
    return record;
}

/** Whether `group` comes in on `wave`. */
const comesIn = (group, wave) => wave >= (group.from ?? 1) && !(group.only_every && wave % group.only_every) && !(group.not_every && wave % group.not_every === 0);

/**
 * Who comes in on `wave`: `[{id, points, options, group}]`, `group` the index of the record's group. A group's count is
 * `initial` and one more every `every` waves past `from`, up to `cap`; or its `members`, each at its own spot. `power`
 * is the wave they are as strong as (their health and damage), `wave` itself unless a replay names another.
 */
export function wavePlan(record, wave, random = Math.random, power = wave) {
    const extra = Math.max(0, power - record.scale_after), plan = [];
    record.groups.forEach((group, index) => {
        if (!comesIn(group, wave)) return;
        const fixed = group.members ?? null;
        const less = group.fewer && wave % group.fewer.every === 0 ? group.fewer.by : 0;   // (fewer of them on a wave that brings something else)
        const n = fixed ? fixed.length : Math.max(0, Math.min(group.cap ?? Infinity, group.initial + Math.floor((wave - group.from) / (group.every ?? Infinity))) - less);
        const weapon = group.weapons?.filter(t => wave >= t.from).at(-1)?.id;
        const scales = group.health_scales !== false;
        for (let i = 0; i < n; i++) {
            const elite = group.elites && wave >= record.elite_from && random() < 1 / record.elite_every
                ? group.elites[Math.floor(random() * group.elites.length)] : null;
            const health = group.health === undefined || group.health === null ? null
                : Math.round((group.health + (group.growth ?? 0) * power) * (scales ? record.health_factor ** extra : 1));
            const options = { health, damage_scale: 1 + record.damage_step * extra, weapon, elite };
            if (fixed?.[i].variant) options.variant = fixed[i].variant;
            if (Number.isInteger(fixed?.[i].slot)) options.slot = fixed[i].slot;
            plan.push({ id: group.enemy, points: fixed ? [fixed[i].at] : group.points ?? record.fallback, options, group: index });
        }
    });
    return plan;
}

/** What a cleared `wave` of `record` pays: `{money, scrap, resonance}` (nothing for a fight with no `reward`). */
export function wavePay(record, wave) {
    const r = record.reward;
    if (!r) return { money: 0, scrap: 0, resonance: 0 };
    return { money: r.base + r.per_wave * wave, scrap: r.scrap * wave + (wave % r.every === 0 ? r.bonus : 0), resonance: (r.resonance ?? 0) * wave };
}

/** "WAVE 5 — 10 GANGERS + 1 GUNNER (1 ELITE)", "WAVE 10 — LILITU HUNTS YOU ALONE": a wave's call, from its groups' `call`, `then` and `alone`. */
export function waveCall(record, plan, wave) {
    const by = new Map();
    for (const p of plan) by.set(p.group, (by.get(p.group) ?? 0) + 1);
    const groups = [...by.keys()].sort((a, b) => a - b).map(i => [record.groups[i], by.get(i)]);
    if (groups.length === 1 && groups[0][0].alone) return `WAVE ${wave} — ${groups[0][0].alone}`;
    const parts = groups.filter(([g]) => g.call).map(([g, n]) => `${n} ${n === 1 ? g.call[0] : g.call[1]}`);
    const elites = plan.filter(p => p.options.elite).length;
    let text = `WAVE ${wave}` + (parts.length ? ` — ${parts.join(' + ')}` : '') + (elites ? ` (${elites} ELITE${elites > 1 ? 'S' : ''})` : '');
    for (const [g] of groups) if (g.then) text += ` — ${g.then}`;
    return text;
}

/**
 * A run of waves. `forces` the enemies (enemies.mjs), `place(at)` whether a body fits there, `player` her wallet and
 * inventory (`earn(n)`, `inventory.add(id, n)`, `entity`), `notify(words)`, `earn(n, tags)` her Resonance (optional),
 * `flags` the story's flags (optional: the best waves are kept there). Returns `{enter(record, id, {power}), end(), update(seconds),
 * view(), state(), restore(state), best(id), wave, kills, remaining, active, id, on}`; `on` hears `wave` ({wave}),
 * `cleared` ({wave, pay, won}: `won` the flag a lone group's win counted in, or null) and `ended` ({id, wave, kills}).
 */
export function waveEncounter({ forces, place, player, notify, earn = null, flags = null, random = Math.random }) {
    let record = null, id = null, wave = 0, delay = 0, pending = [], stall = 0, kills = 0, retry = 0, size = 0, secured = null, summary = null, won = null, power = null;
    const members = new Map();                         // enemy → its group's index
    const listeners = new Map(), emit = (name, e) => { for (const fn of listeners.get(name) ?? []) fn(e); };
    const bests = new Map();                           // (with no story flags to keep them)
    forces.on('vanished', ({ enemy }) => { members.delete(enemy); });   // (gone, not killed: the captive let be)
    forces.on('death', ({ enemy }) => { if (members.delete(enemy)) kills++; });

    const best = key => flags ? Number(flags.get(`gauntlet.best.${key}`, 0)) || 0 : bests.get(key) ?? 0;
    function recordBest(key, n) {
        if (n <= best(key)) return;
        if (!flags) { bests.set(key, n); return; }
        flags.set(`gauntlet.best.${key}`, n);
        if (n > (Number(flags.get('gauntlet.best', 0)) || 0)) flags.set('gauntlet.best', n);
    }

    /**
     * Starts a fresh run of `data` (`key` its id, for the records and the save), ending any run on. null only ends it.
     * `power` holds every wave of it at that wave's strength (a boss replay); left out, each wave is as strong as its number.
     */
    function enter(data, key = null, { power: strength = null } = {}) {
        if (strength !== null && !(Number.isInteger(strength) && strength > 0)) throw new TypeError('power is a wave number');
        end();
        members.clear();
        record = data ? readWaveEncounter(data, key ?? 'wave_encounter') : null;
        id = record ? key ?? record.map ?? 'arena' : null;
        wave = kills = stall = size = retry = 0; power = strength;
        delay = record?.initial_delay ?? 0;
        pending = []; secured = null;
        if (record) summary = null;
    }
    /** What a one-fight record is called: "Replay", and the strength she asked for: "Replay · Wave 20". */
    const titled = () => record.name && power ? `${record.name} · Wave ${power}` : record.name;
    /** Ends the run on (she left, or fell); its summary stays on the readout for 6 s. Returns `{id, wave, kills}`, or null. */
    function end() {
        if (!record) return null;
        const done = { id, wave, kills }, name = titled() ?? 'Gauntlet', one = record.last_wave === 1;
        record = null; members.clear(); pending = [];
        if (done.wave > 0) {
            summary = { ...done, name, one, left: 6 };
            notify(`${name.toUpperCase()} OVER — ${one ? '' : `WAVE ${done.wave} — `}${done.kills} KILL${done.kills === 1 ? '' : 'S'}`);
        }
        emit('ended', done);
        return done;
    }
    function lead(enemy, error) {
        const angle = random() * Math.PI * 2, [x, y] = player.entity.position;
        enemy.brain.hear([x + Math.cos(angle) * error, y + Math.sin(angle) * error]);
    }
    // (a wave of one group that comes alone, as Lilitu's duel, counts its wins in its `won` flag once cleared)
    function lone(indices) {
        const groups = new Set(indices), only = groups.size === 1 ? record.groups[[...groups][0]] : null;
        return only?.alone && only.won ? only.won : null;
    }
    function startWave() {
        pending = wavePlan(record, ++wave, random, power ?? wave);
        size = pending.length; secured = null;
        won = lone(pending.map(p => p.group));
        if (record.start !== 'asked') recordBest(id, wave);   // (a fight she asked for is no record)
        notify(waveCall(record, pending, power ?? wave));
        stall = retry = 0;
        emit('wave', { wave });
    }
    function settle() {
        const pay = wavePay(record, wave);
        if (pay.money) player.earn(pay.money);
        if (pay.scrap) player.inventory.add('items:scrap', pay.scrap);
        if (pay.resonance) earn?.(pay.resonance, ['wave']);
        secured = [pay.money ? `+${pay.money} PP` : null, pay.scrap ? `+${pay.scrap} scrap` : null].filter(Boolean);
        if (secured.length) notify(`WAVE ${wave} CLEARED — ${secured.join(', ').toUpperCase()}`);
        for (const prize of record.prizes ?? []) if (prize.wave === wave && !player.inventory.has(prize.item)) {   // (once: a wave's own prize, hers to keep)
            player.inventory.add(prize.item, 1); secured.push(player.inventory.item(prize.item).name); notify(prize.words);
        }
        if (won) flags?.set(won, (Number(flags.get(won, 0)) || 0) + 1);
        emit('cleared', { wave, pay, won });
    }
    function update(seconds) {
        if (summary && (summary.left -= seconds) <= 0) summary = null;
        if (!record) return;
        if (delay > 0) {
            delay -= seconds;
            if (delay > 0) return;
            startWave();
        }
        if (pending.length && (retry -= seconds) <= 0) {
            retry = .25;
            const [x, y] = player.entity.position;
            pending = pending.filter(({ id: enemy_id, points, options, group }) => {
                const fixed = !!record.groups[group].members;
                const pool = fixed || points === record.fallback ? [...points] : [...points, ...record.fallback];
                for (let n = fixed ? 0 : points.length; n > 0; n--) {
                    const i = Math.floor(random() * n);
                    [pool[i], pool[n - 1]] = [pool[n - 1], pool[i]];
                }
                for (const at of pool) {
                    if ((!fixed && Math.hypot(x - at[0], y - at[1]) < record.min_distance) || !place(at)) continue;
                    const enemy = forces.spawn(enemy_id, at, options);
                    members.set(enemy, group);
                    if (!record.groups[group].holds) lead(enemy, record.lead_error);   // (a guard stays by what it guards)
                    return false;
                }
                return true; // retry blocked positions without paying for an empty wave
            });
        }
        if (members.size || pending.length) {
            for (const enemy of members.keys()) if (enemy.brain.state === 'alert') { stall = 0; return; }
            if ((stall += seconds) >= record.stall_seconds) {
                const roaming = [...members].filter(([, g]) => !record.groups[g].holds), due = roaming.length ? roaming : [...members];   // (the guards only once they are all that is left)
                for (const [enemy] of due) lead(enemy, record.stall_error);
                stall = 0;
            }
            return;
        }
        if (wave === 0) return;
        settle();
        if (record.last_wave && wave >= record.last_wave) { end(); return; }
        delay = record.intermission;
    }

    // the bosses standing, `[{name, share}]` (`share` of their health): one list, its rows read again in place until who stands changes
    let bossRows = [], bossOf = [];
    function bosses() {
        const now = [...members.keys()].filter(enemy => bossName(enemy) !== null);
        if (now.length !== bossOf.length || now.some((enemy, i) => enemy !== bossOf[i])) { bossOf = now; bossRows = now.map(enemy => ({ name: bossName(enemy), share: 1 })); }
        now.forEach(({ entity }, i) => { bossRows[i].share = Math.max(0, Math.min(1, entity.get('health') / (entity.get('max_health') || 1))); });
        return bossRows;
    }
    /** The wave readout (classic's #ui-wave), for the HUD: `{show, title, sub, chips, bosses, tag, spoils, secured, share, between}`. */
    function view() {
        if (!record) {
            if (!summary) return { show: false, chips: [], bosses: bosses() };
            return { show: true, title: `${summary.name} over`, sub: (summary.one ? '' : `Wave ${summary.wave} · `) + `${summary.kills} kill${summary.kills === 1 ? '' : 's'}`, chips: [], bosses: bosses(), tag: '', spoils: '', secured: false, share: 0, between: true };
        }
        if (delay > 0 || wave === 0) {
            const n = Math.max(1, Math.ceil(delay)), cleared = wave > 0;
            return { show: true, title: cleared ? `Wave ${wave} cleared` : record.last_wave === 1 ? titled() ?? 'Wave 1' : 'Wave 1', sub: cleared ? `Next in ${n}` : `In ${n}`, chips: [], bosses: bosses(),
                tag: cleared && secured?.length ? 'Secured' : '', spoils: cleared && secured ? secured.join(' · ') : '', secured: true, share: 0, between: true };
        }
        const live = new Map(), chips = [];
        for (const [enemy, g] of members) if (bossName(enemy) === null) live.set(g, (live.get(g) ?? 0) + 1);   // (a boss's bar names it)
        for (const p of pending) live.set(p.group, (live.get(p.group) ?? 0) + 1);
        record.groups.forEach((g, i) => {
            const n = live.get(i) ?? 0; if (!n || !g.chip) return;
            chips.push({ text: typeof g.chip === 'string' ? g.chip : n === 1 ? g.chip[0] : `${n} ${g.chip[1]}` });
        });
        const left = members.size + pending.length, pay = wavePay(record, wave);
        const pays = [pay.money ? `${pay.money} PP` : null, pay.scrap ? `${pay.scrap} scrap` : null].filter(Boolean);
        return { show: true, title: record.last_wave === 1 ? titled() ?? `Wave ${wave}` : `Wave ${wave}`, sub: `${left} left`, chips, bosses: bosses(), tag: pays.length ? 'Pays' : '', spoils: pays.join(' · '), secured: false,
            share: size ? left / size : 0, between: false };
    }

    /** The save's part: the run on (its wave, countdown, kills, its living members and those still to come in). */
    function state() {
        const kept = flags ? {} : { bests: Object.fromEntries(bests) };
        if (!record) return { run: null, ...kept };
        const living = [...members].filter(([enemy]) => enemy.brain.state !== 'dead' && !enemy.entity.destroyed).map(([enemy, group]) => {
            const e = enemy.entity, row = { id: enemy.id, group, at: [Math.round(e.position[0]), Math.round(e.position[1])], rotation: e.rotation,
                health: e.get('health'), max_health: e.get('max_health'), damage_scale: enemy.damage_scale ?? 1, weapon: enemy.weapon ?? null, elite: enemy.elite ?? null };
            if (enemy.variant) row.variant = enemy.variant;
            if (enemy.brain.fallen?.length) row.fallen = enemy.brain.fallen;
            if (Number.isInteger(enemy.brain.slot)) row.slot = enemy.brain.slot;
            if (Number.isFinite(e.get('ward'))) row.ward = e.get('ward');
            if (enemy.brain.kept) row.kept = { ...enemy.brain.kept };
            return row;
        });
        return { run: { id, wave, ...(power ? { power } : {}), delay: Math.max(0, delay), kills, size, members: living,
            pending: pending.map(p => ({ ...p, points: p.points === record.fallback ? null : p.points })) }, ...kept };
    }
    /**
     * Puts back a saved run once its arena is the map (call it after `enter`): its wave, countdown and kills, and its
     * members where they stood with the health they had. A save from another arena, or none, leaves the fresh run.
     */
    function restore(saved) {
        if (!flags && plain(saved?.bests)) for (const [k, n] of Object.entries(saved.bests)) if (Number.isFinite(n)) bests.set(k, n);
        const run = saved?.run;
        if (!record || !plain(run) || run.id !== id) return false;
        members.clear();
        wave = Math.max(0, Math.floor(run.wave || 0)); delay = Math.max(0, run.delay || 0); kills = Math.max(0, Math.floor(run.kills || 0));
        power = Number.isInteger(run.power) && run.power > 0 ? run.power : null;
        size = Math.max(0, Math.floor(run.size || 0)); stall = retry = 0; secured = null;
        pending = (run.pending ?? []).filter(p => record.groups[p.group]).map(p => ({ ...p, points: p.points ?? record.fallback }));
        for (const row of run.members ?? []) {
            if (!record.groups[row.group] || !Array.isArray(row.at) || !(row.health > 0)) continue;
            const options = { health: row.max_health ?? row.health, damage_scale: row.damage_scale ?? 1, weapon: row.weapon ?? null, elite: row.elite ?? null, rotation: row.rotation ?? 0 };
            if (row.variant) options.variant = row.variant;
            if (Array.isArray(row.fallen)) options.fallen = row.fallen;
            if (Number.isInteger(row.slot)) options.slot = row.slot;
            if (plain(row.kept)) options.kept = row.kept;
            const enemy = forces.spawn(row.id, row.at, options);
            enemy.entity.set('health', row.health);
            if (Number.isFinite(row.ward)) enemy.entity.set('ward', row.ward);
            members.set(enemy, row.group);
            if (!record.groups[row.group].holds) lead(enemy, record.lead_error);    // (they come looking round where she is, as at a wave's start)
        }
        if (!wave && !delay) delay = record.initial_delay;
        won = lone([...pending.map(p => p.group), ...members.values()]);
        return true;
    }

    return {
        enter, end, update, view, state, restore, best,
        get wave() { return wave; }, get kills() { return kills; }, get remaining() { return members.size + pending.length; },
        get active() { return !!record; }, get record() { return record; }, get id() { return id; },
        on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name).delete(fn); }
    };
}

/**
 * The fight a `bosses` row of Grum's menu asks for, made from its encounter's own record so that a change to the boss there
 * is a change here: her group alone (`enemy`), once, with nothing paid, no prize and no win counted. An encounter that is
 * already `asked` for (the Sanctum's three) is the fight as it stands.
 */
export function bossReplay(boss, record) {
    if (record.start === 'asked') return record;
    const group = record.groups.find(g => g.enemy === boss.enemy);
    if (!group) throw new TypeError(`${boss.id}: ${boss.encounter} has no ${boss.enemy}`);
    const { reward, prizes, ...arena } = record, once = ({ only_every, not_every, every, cap, won, fewer, ...g }) => ({ ...g, from: 1, initial: 1 });
    const circle = record.rite?.captive === boss.enemy ? record.groups.filter(g => g.enemy === record.rite.chanter) : [];   // (the captive comes with those who hold it)
    return { ...arena, name: 'Replay', start: 'asked', last_wave: 1, groups: [...circle, group].map(once) };
}

/**
 * Checks the `gauntlet` record (Grum's menu: `arenas`, each `{encounter, label, blurb}`, or `{label, blurb, locked: true}`;
 * `bosses`, each `{id, encounter, enemy, label, blurb}`; `replay_waves`, `{most, first}`: the last wave she may name and
 * the one shown first).
 */
export function readGauntlet(record, where = 'gauntlet') {
    if (!plain(record) || record.kind !== 'gauntlet') throw new TypeError(`${where} is not a gauntlet record`);
    if (!Array.isArray(record.arenas) || !record.arenas.length) throw new TypeError(`${where}.arenas lists the arenas`);
    record.arenas.forEach((a, i) => {
        if (typeof a.label !== 'string' || typeof a.blurb !== 'string') throw new TypeError(`${where}.arenas[${i}] has a label and a blurb`);
        if (!a.locked && typeof a.encounter !== 'string') throw new TypeError(`${where}.arenas[${i}].encounter names its wave_encounter`);
    });
    if (record.bosses !== undefined) {
        if (!Array.isArray(record.bosses) || !record.bosses.length) throw new TypeError(`${where}.bosses lists the bosses`);
        record.bosses.forEach((b, i) => { for (const name of ['id', 'encounter', 'enemy', 'label', 'blurb']) if (typeof b[name] !== 'string') throw new TypeError(`${where}.bosses[${i}].${name} is words`); });
        const { most, first } = record.replay_waves ?? {};
        if (!(Number.isInteger(most) && Number.isInteger(first) && first >= 1 && first <= most)) throw new TypeError(`${where}.replay_waves is {most, first}, wave numbers`);
    }
    return record;
}
