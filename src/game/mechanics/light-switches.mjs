// LIGHT SWITCHES: turning lamps off and on, after classic's (engine/events.js, `light_switch`), which darkened a whole room.
// Here a switch on the wall works only what is built into its room, and a lamp that stands on its own has its own.
//
//   groups      what goes off together is one of the engine's light groups: every lamp, sconce and map light in it says so
//               (`data.light_group`, named `<map>/<room>` or `<map>/<piece>`, so no two maps share one). A thing in no
//               group (a candle, a fire, a machine's glow) has no switch and stays lit.
//   switch      a thing with `data.light_switch: {group, room}`: it works that group, and its room (a map's) stands as dark
//               as the night itself while it is off (the room flag `lights_off`). Its look takes `data.switch_look.on` or
//               `.off`.
//   lamp        a thing with its own lights (`data.own_lights`) and a `light_group`: it is its own switch, wherever it stands.
//   near        the nearest of them within `reach` of her, one she faces before one she does not, never through a wall:
//               only what is in the room she is in.
//   words       what working it is called: `data.switch_words: {name, off, on}` ('Candles', 'Snuff', 'Light').
//   kept        what is off in a home of hers is so when she comes back: the save section `home.lights`. Anywhere else
//               (a gauntlet's arena) everything is on again once she has left.

const GROUP = /^[a-z0-9_]+\/[a-z0-9_]+$/;

/** Checks a switch's `data.light_switch` and returns it. */
export function readSwitch(record, where = 'data.light_switch') {
    if (!record || !GROUP.test(record.group ?? '')) throw new TypeError(`${where}.group is a light group, 'map/room'`);
    if (record.room !== undefined && (typeof record.room !== 'string' || !record.room)) throw new TypeError(`${where}.room names a room of the map`);
    return record;
}

/**
 * The lights that can be switched on `engine`. `entity` is her, `free()` whether her hands are free, `reach` how far she
 * can stand from one. Registers the system `light_switches` and the save section `home.lights`. Returns
 * `{near, label, isOn(group), set(group, on, {by}), press(), works(group), on('switched', fn)}`: `near` is `{entity, group, lamp}` or null,
 * `press()` works it, `works` is the thing that works a group (its switch or the lamp itself, or null), `set` works any (anyone may: `by` says who), and `switched` is told `{group, on, by, position}`.
 */
export function lightSwitches({ engine, entity, free = () => true, reach = 34 }) {
    const { physics } = engine.basement, listeners = new Set();
    let off = new Set(), passing = new Set(), near = null;   // (`passing`: off until she leaves this map)
    const map = () => engine.active_level?.map ?? null;
    const isOn = group => !off.has(group) && !passing.has(group);
    /** What works `e`'s light: its switch's group, or the lamp's own; null for anything else. */
    const groupOf = e => { const s = e?.get('light_switch'); return s ? s.group : e?.get('own_lights')?.length ? e.get('light_group') ?? null : null; };

    /** Shows a group as it is: its lights and glow, and what its switches say and do to their rooms. */
    function show(group) {
        const on = isOn(group), level = engine.active_level;
        engine.basement.render?.setLightGroup(group, on); level?.light_grid?.setLightGroup(group, on);
        for (const e of switches().filter(e => e.get('light_switch').group === group)) {
            const { room } = readSwitch(e.get('light_switch')), look = e.get('look'), values = e.get('switch_look')?.[on ? 'on' : 'off'];
            if (room) map().rooms.setFlag(room, 'lights_off', !on);
            if (look && values) e.set('look', { ...look, values: { ...look.values, ...values } });
        }
    }
    const switches = () => (map()?.entities(undefined, { section: 'placements' }) ?? []).filter(e => e?.get('light_switch'));

    function seek() {
        const rooms = map()?.rooms; if (!rooms) return null;
        const [x, y] = entity.position, here = rooms.roomAt([x, y])?.id ?? null; let best = null, least = Infinity;
        for (const { entity: e, bounds: b } of physics.queryEntitiesInBounds({ bounds: { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach }, bounds_type: 'collision', sort_by: 'none' })) {
            const group = groupOf(e); if (!group) continue;
            const at = [Math.max(b.left, Math.min(x, b.right)), Math.max(b.top, Math.min(y, b.bottom))], gap = Math.hypot(at[0] - x, at[1] - y);
            if (gap > reach || (e.get('light_switch')?.room ?? rooms.roomAt(e.position)?.id ?? null) !== here) continue;
            const dx = e.position[0] - x, dy = e.position[1] - y, far = Math.hypot(dx, dy) || 1;
            const score = (gap + 6) * (2 - (dx * Math.cos(entity.rotation) + dy * Math.sin(entity.rotation)) / far);
            if (score < least) { least = score; best = { entity: e, group, lamp: !e.get('light_switch')?.room }; }
        }
        return best;
    }
    function set(group, on, { by = null, position = null } = {}) {
        if (!GROUP.test(group ?? '')) throw new TypeError("A switched light group is 'map/name'");
        if (isOn(group) === !!on) return false;
        if (on) { off.delete(group); passing.delete(group); } else (engine.active_level?.definition?.home ? off : passing).add(group);
        show(group); for (const fn of [...listeners]) fn({ group, on: !!on, by, position });
        return true;
    }
    engine.saves?.section('home.lights', {
        capture: () => ({ off: [...off].sort() }),
        check: state => { if (!Array.isArray(state?.off) || !state.off.every(g => GROUP.test(g))) throw new TypeError('home.lights is {off: [light group]}'); },
        restore: state => renew(new Set(state.off)),
        reset: () => renew(new Set())
    });
    function renew(next) { const was = off; off = next; for (const g of new Set([...was, ...next])) show(g); }

    engine.registerSystem('light_switches', {
        beforePhysics() { near = free() ? seek() : null; },
        levelEntered() { near = null; for (const g of new Set([...off, ...switches().map(e => e.get('light_switch').group)])) show(g); },
        levelLeaving() { near = null; const was = passing; passing = new Set(); for (const g of was) show(g); }
    });
    return {
        get near() { return near; },
        /** What working it would do, for her prompt: '' with none by her. */
        get label() { if (!near) return ''; const words = near.entity.get('switch_words'), on = isOn(near.group); return `${words?.name ?? (near.lamp ? 'Lamp' : 'Lights')} · ${on ? words?.off ?? 'Turn off' : words?.on ?? 'Turn on'}`; },
        isOn, set,
        works: group => (map()?.entities(undefined, { section: 'placements' }) ?? []).find(e => e && !e.destroyed && groupOf(e) === group) ?? null,
        press() { if (!near || near.entity.destroyed) return false; return set(near.group, !isOn(near.group), { by: entity, position: [...near.entity.position] }); },
        on(event, fn) { if (event !== 'switched') throw new TypeError(`Light switches have no ${event} event`); listeners.add(fn); return () => listeners.delete(fn); }
    };
}
