// THE PLAYER'S STATE: health, money, what she carries and the status effects on her, kept in every save and put
// back by New Game. It is game code on the engine: an inventory and the status system from the Basement, records
// from the game's data (`player:start`, `items:*`, `status:*`), the player entity's own `health` and `max_health`
// properties (the same ones damage uses on everyone), and the save sections that keep them. The HUD reads it as the
// UI value `player`. Her health comes back by itself, as classic's did: once `regen.after` s have passed since she was
// last hit, `regen.amount` every `regen.every` s (her status effects change it: the `regen` property), while she lives.
import { inventory } from '../../engine/basement/inventory/index.mjs';
import { statusSystem } from '../../engine/basement/status/index.mjs';

const HOLDER = 'player';
const ATTACHMENT = 'attachment';   // the item category worn as an attachment

/**
 * A list for the UI that stays the same array while it holds the same entries: the UI rebuilds a list (and plays its
 * entries' entrances) only when it gets a new array, and reads an entry changed in place again. So a timer counting
 * down changes the entry, and a new effect or item makes a new list.
 */
/** Seconds of the world's clock as the HUD writes them: "1h 59m", "12m", "<1m". */
function clockLeft(seconds) {
    const minutes = Math.floor(seconds / 60), h = Math.floor(minutes / 60), m = minutes % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : m ? `${m}m` : '<1m';
}

function steadyList() {
    let last = [];
    return next => {
        if (next.length === last.length && next.every((entry, i) => entry.id === last[i].id)) { next.forEach((entry, i) => Object.assign(last[i], entry)); return last; }
        return (last = next);
    };
}

/** Looks up a record of `kind` by qualified id in the registry, or null (an id the data lacks, or of another kind). */
const lookup = (registry, kind) => id => { try { const r = registry.getResource(id); return r?.kind === kind ? r : null; } catch { return null; } };

/**
 * The player's state on `engine`, for the player `entity`. `start` is the `player_start` record New Game puts back;
 * `money` is the item that is money. Registers the system `player_state` (its effects run on the world's clock) and
 * the save sections `player.vitals`, `player.inventory` and `player.status`, and provides the UI value `player`.
 * Returns its calls.
 */
export function playerState({ engine, entity, start = 'player:start', money = 'items:personics' }) {
    const registry = engine.directory.assets, ui = engine.ui, saves = engine.saves;
    const begin = lookup(registry, 'player_start')(start);
    if (!begin) throw new TypeError(`playerState: ${start} is not a player_start record`);
    const bag = new inventory({ items: lookup(registry, 'item') });
    const status = new statusSystem({ effects: lookup(registry, 'status_effect') });
    bag.item(money);   // (refuses a money id the data lacks, now rather than at the first sale)
    const listeners = new Map();
    const emit = (event, payload) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(payload); };

    const health = () => entity.get('health') ?? 0, max_health = () => entity.get('max_health') ?? 0;
    const vital = { bonus: 0 };   // (what her status effects have added to her max health so far)
    function setVitals({ health: hp, max_health: max, bonus = 0 }) {
        vital.bonus = bonus;
        if (!(Number.isFinite(max) && max > 0) || !(Number.isFinite(hp) && hp >= 0 && hp <= max)) throw new TypeError('player.vitals: is {health, max_health}, 0 <= health <= max_health');
        entity.set('max_health', max); entity.set('health', hp);
    }
    function reset() {
        setVitals({ ...begin, bonus: 0 });
        bag.restore({ items: begin.items ?? [], equipped: begin.equipped ?? {} });
        status.restore(HOLDER, []);
    }
    reset();

    saves.section('player.vitals', {
        capture: () => ({ health: health(), max_health: max_health(), bonus: vital.bonus }),
        check: data => { if (!data || !(Number.isFinite(data.max_health) && data.max_health > 0) || !(Number.isFinite(data.health) && data.health >= 0 && data.health <= data.max_health) || !(data.bonus === undefined || Number.isInteger(data.bonus))) throw new TypeError('player.vitals: is {health, max_health, bonus?}, 0 <= health <= max_health, bonus a whole number'); },
        restore: setVitals, reset: () => setVitals({ ...begin, bonus: 0 })
    });
    // a save made before something joined her loadout (`grants`: [[id, count]], as her gatling) is given it when it lacks it
    const grant = () => { for (const [id, n] of begin.grants ?? []) if (!bag.has(id)) bag.add(id, n); };
    saves.section('player.inventory', { capture: () => bag.state(), check: state => bag.check(state), restore: state => { bag.restore(state); grant(); }, reset: () => bag.restore({ items: begin.items ?? [], equipped: begin.equipped ?? {} }) });
    // Her second weapon: the one she last had in hand, kept on her, a quick swap away. Equipping another puts the one she had here.
    let first = bag.equipped('weapon'), second = null;
    const weaponHeld = id => typeof id === 'string' && bag.has(id) && bag.item(id).slot === 'weapon';
    bag.on('change', change => {
        if (change.restored) { first = bag.equipped('weapon'); second = null; return; }
        if (change.slot === 'weapon') {
            const now = change.equipped ? change.id : null;
            if (now) { if (first && first !== now && bag.has(first)) second = first; else if (second === now) second = null; }
            first = now;
        } else if (change.count === 0) { if (second === change.id) second = null; if (first === change.id) first = null; }
    });
    saves.section('player.second', { capture: () => second, check: data => { if (data !== null && typeof data !== 'string') throw new TypeError('player.second: is an item id or null'); return data; },
        restore: id => { second = weaponHeld(id) && id !== bag.equipped('weapon') ? id : null; }, reset: () => { second = null; } });
    saves.section('player.status', { capture: () => status.state(HOLDER), check: state => status.check(state), restore: state => status.restore(HOLDER, state), reset: () => status.restore(HOLDER, []) });

    // What an effect of hers can be made to give (a status record's `choices`: [{id, status, text}]), picked as she drinks and hers
    // until it ends: the picked one's own status runs beside it. Her last pick is kept in the save.
    const picks = new Map(), choicesOf = effect => status.effect(effect).choices ?? [], chosen = effect => choicesOf(effect).find(c => status.has(HOLDER, c.status)) ?? null;
    saves.section('player.choices', { capture: () => Object.fromEntries(picks), check: data => { if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('player.choices: is {effect: choice}'); return data; },
        restore: data => { picks.clear(); for (const [effect, id] of Object.entries(data)) picks.set(effect, id); }, reset: () => picks.clear() });

    status.on('expired', ({ id }) => emit('status_ended', { id, effect: status.effect(id) }));
    // Effects last in world-clock time, as classic's buffs did (its durations were in-game minutes): a step of play
    // moves them as far as it moves the world's clock, so they pause with the game and run fast with a fast clock.
    // Her regen runs on play time (not the world's clock): it waits out `after` s from her last hit, then heals.
    const regen = begin.regen ?? null, mend = { calm: 0, tick: 0 };
    if (regen && !(regen.after >= 0 && regen.every > 0 && regen.amount >= 0)) throw new TypeError(`${start}.regen is {after >= 0, every > 0, amount >= 0}`);
    const calm = () => { mend.calm = 0; mend.tick = 0; };
    const stopHits = engine.damage?.on?.('hit', ({ target }) => { if (target === entity) calm(); });
    // What her status effects do to hits: `damage_taken` scales what reaches her, `last_stand` (seconds between) leaves
    // her at 1 HP from a hit that would kill her; `gun_damage` scales her shots, `punch_damage` her blunt blows.
    const stand = { ready: 0, clock: 0 };
    const stopAdjust = engine.damage?.adjust?.(({ target, from, kind, amount }) => {
        if (target === entity) {
            let scale = status.value(HOLDER, 'damage_taken', 1);
            const every = status.value(HOLDER, 'last_stand', 0), hp = health(), reach = amount * (1 - Math.min(1, Math.max(0, entity.get('armor') ?? 0)));
            if (every > 0 && stand.clock >= stand.ready && hp > 1 && reach * scale >= hp && reach > 0) {
                stand.ready = stand.clock + every; scale = (hp - 1) / reach; emit('last_stand', { every });
            }
            return scale;
        }
        if (from !== entity) return 1;
        return kind === 'shot' ? status.value(HOLDER, 'gun_damage', 1) : kind === 'blunt' ? status.value(HOLDER, 'punch_damage', 1) : 1;
    });
    engine.registerSystem('player_state', {
        afterPhysics(context, seconds) {
            status.updateState(seconds * engine.time.state().speed);
            stand.clock += seconds;
            // her status effects add to her max health (`max_health`, on the record's): a change moves it, and her health with a rise
            const bonus = Math.round(status.value(HOLDER, 'max_health', begin.max_health)) - begin.max_health;
            if (bonus !== vital.bonus) {
                const most = Math.max(1, max_health() + bonus - vital.bonus), gain = Math.max(0, bonus - vital.bonus);
                vital.bonus = bonus; entity.set('max_health', most); entity.set('health', Math.min(most, health() + gain));
            }
            // her armor (0..1, the share damage takes off every hit) is what her status effects make it: an augment's `armor`
            const armor = Math.min(1, Math.max(0, status.value(HOLDER, 'armor', 0)));
            if ((entity.get('armor') ?? 0) !== armor) entity.set('armor', armor || undefined);
            // and her poise (0..1, the share of a hit's shove she stands against) what `push_taken` leaves of a shove
            const poise = Math.min(1, Math.max(0, 1 - status.value(HOLDER, 'push_taken', 1)));
            if ((entity.get('poise') ?? 0) !== poise) entity.set('poise', poise || undefined);
            if (!regen) return;
            if (entity.get('dead') || health() <= 0 || health() >= max_health()) { mend.tick = 0; mend.calm += seconds; return; }
            if ((mend.calm += seconds) < Math.max(1, status.value(HOLDER, 'regen_after', regen.after))) return;
            for (mend.tick += seconds; mend.tick >= regen.every; mend.tick -= regen.every) engine.damage.heal(entity, status.value(HOLDER, 'regen', regen.amount));
        },
        detach() { stopHits?.(); stopAdjust?.(); }
    });

    /** The status effects as the HUD shows them: those with a label, and how long each has left on the world's clock. */
    const shown = () => status.active(HOLDER).filter(e => e.effect.label).map(e => ({ id: e.id, label: e.stacks > 1 ? `${e.effect.label} ×${e.stacks}` : chosen(e.id) ? `${e.effect.label} · ${status.effect(chosen(e.id).status).name.toUpperCase()}` : e.effect.label, color: e.effect.color ?? '#ffffff', icon: e.effect.icon, stacks: e.stacks,
        left: e.left === null ? '' : clockLeft(e.left) }));
    /** What she carries as the inventory page lists it: money first, then the rest in the order picked up. */
    const carried = () => bag.entries().filter(e => e.id !== money).map(({ id, count, item }) => {
        const worn = item.slot && bag.equipped(item.slot) === id;
        return { id, icon: item.icon, name: item.name, category: item.category, description: item.description ?? '', count, count_text: item.stack === 1 ? '' : ` ×${count}`,
            ...(id === second ? { tag: 'SECOND' } : {}), note: worn ? ' · equipped' : item.slot ? ' · equip' : item.status ? ' · use' : '',
            equipped: !!worn, usable: Boolean(item.slot || item.status), slot_item: Boolean(item.slot) };
    });
    const effects_list = steadyList(), items_list = steadyList();
    ui.provide('player', () => {
        const hp = health(), max = max_health();
        return { health: hp, max_health: max, health_share: max ? hp / max : 0, money: bag.count(money), pp: bag.count(money), effects: effects_list(shown()), items: items_list(carried()) };
    });

    return {
        inventory: bag, status, entity,
        get health() { return health(); },
        get max_health() { return max_health(); },
        get money() { return bag.count(money); },
        /** Adds `n` money. */
        earn(n) { return bag.add(money, n); },
        /** Takes `n` money if she has it. Returns whether she did. */
        spend(n) { return bag.spend(money, n); },
        /**
         * Buys `item` at its price (or `price`), if she has the money and room. Returns whether she did. Nothing is
         * taken when she cannot.
         */
        buy(item, { price = bag.item(item).price ?? 0 } = {}) {
            if (bag.room(item) < 1 || !bag.has(money, price)) return false;
            if (price) bag.spend(money, price);
            bag.add(item);
            return true;
        },
        /**
         * Toggles an owned item's equipment slot. Returns whether it is now equipped. An attachment (an item of the
         * `attachment` category, each in its own slot) goes on only while fewer than the start record's
         * `max_attachments` (2, as classic's) are worn: `full(id)` says when it cannot.
         */
        toggleEquipment(id) {
            if (!bag.has(id)) return false;
            const { slot } = bag.item(id);
            if (!slot) return false;
            if (bag.equipped(slot) === id) { bag.unequip(slot); return false; }
            if (this.full(id)) return false;
            bag.equip(id);
            return true;
        },
        /** The weapon she keeps second (an item id), or null. */
        get second() { return second; },
        /** Swaps the weapon in her hand for her second. Returns the one now in hand, or null when she has no second. */
        swap() { if (!second) return null; const id = second; bag.equip(id); return id; },
        /** The attachments she wears (item ids), in slot order. */
        attachments() { return Object.values(bag.slots()).filter(id => id && bag.item(id).category === ATTACHMENT); },
        /** The most attachments she may wear at once. */
        get max_attachments() { return begin.max_attachments ?? 2; },
        /** Whether `id`, an attachment she does not wear, cannot go on because the most are worn already. */
        full(id) {
            const item = bag.item(id);
            return item.category === ATTACHMENT && bag.equipped(item.slot) !== id && this.attachments().length >= this.max_attachments;
        },
        /** What `item` lets her pick from as she uses it: `[{id, name, icon, text, last}]` (`last`: what she picked before), or null when there is nothing to pick, or what she picked still holds. */
        choices(item) {
            const { status: effect } = bag.item(item); if (!effect || !choicesOf(effect).length || (status.has(HOLDER, effect) && chosen(effect))) return null;
            return choicesOf(effect).map(c => { const { name, icon, color } = status.effect(c.status); return { id: c.id, name, icon, color, text: c.text ?? '', last: picks.get(effect) === c.id }; });
        },
        /** Uses one of `item`: it is taken and its status effect given, with the one of its `choices` named `choice` (else the one she has, else none). Returns the effect's entry, or null if she has none. */
        use(item, choice = null) {
            const { status: effect } = bag.item(item);
            if (!effect || !bag.has(item)) return null;
            // (one that says so when it is `full` is not wasted on her: five cups of coffee)
            const now = status.active(HOLDER).find(e => e.id === effect);
            if (now?.effect.full && now.stacks >= now.effect.max_stacks) { emit('status_full', { id: effect, effect: now.effect }); return null; }
            bag.remove(item);
            const entry = status.apply(HOLDER, effect), pick = chosen(effect) ?? choicesOf(effect).find(c => c.id === choice);
            if (pick) { status.apply(HOLDER, pick.status); picks.set(effect, pick.id); }
            emit('status_started', { id: effect, effect: status.effect(effect) });
            return entry;
        },
        /** `property` as her status effects make it from `base` (her walking `speed`, say). */
        value(property, base) { return status.value(HOLDER, property, base); },
        /** Seconds since she was last hit (as her regen counts them). */
        get since_hit() { return mend.calm; },
        /** Sets her health, kept within 0 and her max_health. */
        setHealth(hp) { entity.set('health', Math.max(0, Math.min(max_health(), hp))); },
        /** Puts everything back as a new game starts (the save service's newGame does this too). */
        reset,
        /** Hears `status_started`, `status_ended` and `status_full` (one more refused, and its item kept), each `{id, effect}`. Returns the call that stops listening. */
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
