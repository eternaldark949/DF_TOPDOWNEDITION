// A destination belongs to the player. The map and HUD read the same guidance, whether the
// player walks, drives manually, or later hands the displayed road route to a vehicle motor.
import { toMetres } from '../../engine/basement/units/index.mjs';

const LOCAL = 700;   // px: a field search's reach on a street map; past it the roads guide
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const area = ({ x, y, w, h }, [px, py]) => px >= x && px <= x + w && py >= y && py <= y + h;
const centre = t => [t.x + (t.w ?? t.width ?? 0) / 2, t.y + (t.h ?? t.height ?? 0) / 2];
const within = ([x, y], [w, h]) => x >= 0 && y >= 0 && x <= w && y <= h;
const inRoom = (room, point) => (room.rects ?? [room]).some(rect => area(rect, point));

export function mapGuidance({ engine, maps, traveller }) {
    const registry = engine.directory.assets;
    const definitions = new Map(maps.map(({ id }) => [id, registry.getResource(`${id}:map`)]));
    const exits = new Map([...definitions].map(([id, map]) => [id, (map.triggers ?? [])
        .filter(t => t.role === 'transition')
        .flatMap(t => [t.data, t.data?.also].filter(way => definitions.has(way?.target))   // (a door may lead two ways)
            .map(way => ({ target: way.target, label: way.label ?? definitions.get(way.target).label, at: centre(t) })))]));
    // The places a map marks: every placement whose object names a `map_mark` (a `map_mark` resource) in its data,
    // with the object's label. Read once from the map's data; the chart draws those whose filter is on.
    const marks = new Map([...definitions].map(([id, map]) => [id, (map.placements ?? []).flatMap(({ object, at }) => {
        if (typeof object !== 'string' || !registry.hasTemplate(object)) return [];
        const data = registry.resolveTemplate(object).data ?? {}, mark = data.map_mark && registry.getResource(data.map_mark);
        return mark ? [{ mark, label: data.label ?? mark.label, at: [...at] }] : [];
    })]));
    const visited = new Map();
    let current = null, pin = null, guide = null, refreshIn = 0, revision = 0;

    function discover(position) {
        if (!visited.has(current)) { visited.set(current, new Set()); revision++; }
        const rooms = visited.get(current);
        for (const [id, room] of Object.entries(definitions.get(current).rooms ?? {})) {
            if (!rooms.has(id) && inRoom(room, position)) { rooms.add(id); revision++; }
        }
    }

    function nextExit(from, goal, position) {
        const steps = new Map([[goal, 0]]), queue = [goal];
        for (const target of queue) {
            for (const [id, links] of exits) {
                if (!steps.has(id) && links.some(link => link.target === target)) {
                    steps.set(id, steps.get(target) + 1);
                    queue.push(id);
                }
            }
        }
        return exits.get(from).filter(link => steps.get(link.target) === steps.get(from) - 1)
            .sort((a, b) => distance(a.at, position) - distance(b.at, position))[0];
    }

    function refresh() {
        refreshIn = .65;
        if (!pin || !current) { guide = null; return; }
        const { body, mode = 'foot' } = traveller(), from = body.position;
        const exit = pin.map === current ? null : nextExit(current, pin.map, from);
        if (pin.map !== current && !exit) { guide = { status: 'unreachable', at: null, points: [], metres: null }; return; }
        const at = exit?.at ?? pin.at;
        if (distance(from, at) <= 32 && !exit) { guide = { status: 'arrived', at, points: [], metres: 0 }; return; }
        const nav = engine.basement.physics.navigation;
        let path = null;
        // The city's sidewalk and road lanes cover long trips. The field handles interiors and
        // local trips off the network, with a bounded search so a distant pin stays interactive.
        // On a street map a long trip is the road network's or a bearing: a field search toward a far goal costs
        // tens of milliseconds a refresh, a hitch every 0.65 s.
        const streets = !!definitions.get(current).streets, far = distance(from, at) > LOCAL;
        if (streets && (mode === 'car' || far)) {
            path = nav.roads.findRoute({ from, to: at, profile: mode, near_range: mode === 'car' ? 650 : 400 });
            // (a place pinned by its mark is the middle of its building: the way there ends on the street before it)
            path ??= nav.roads.findRoute({ from, to: at, profile: mode, near_range: 1300, start_range: mode === 'car' ? 650 : 400, max_candidates: 8 });
        }
        if (!path && mode === 'foot' && !(streets && far)) {
            const goal = distance(from, at) <= 2400 ? at : from.map((v, i) => v + (at[i] - v) * 2400 / distance(from, at));
            path = nav.findPath({ body, to: goal, allow_partial: true, search_margin: 220, max_nodes: 6000 });
        }
        const points = path?.points ?? [];
        const complete = points.length > 1 && !path.partial && distance(points.at(-1), at) <= 70;
        const length = complete ? path.length + distance(from, points[0]) + distance(points.at(-1), at) : distance(from, at);
        guide = { status: points.length > 1 ? (complete ? 'route' : 'partial') : 'bearing',
            at, points, metres: Math.round(toMetres(length)), approximate: !complete, exit };
    }

    function isPin(value) {
        return definitions.has(value?.map) && typeof value.label === 'string' && Array.isArray(value.at) && value.at.length === 2 &&
            value.at.every(Number.isFinite) && within(value.at, definitions.get(value.map).size);
    }
    function restore(state) {
        visited.clear();
        for (const [id, rooms] of state.visited) visited.set(id, new Set(rooms));
        if (current && !visited.has(current)) visited.set(current, new Set());
        if (current) discover(traveller().body.position);
        pin = state.pin;
        revision++;
        refreshIn = 0;
        guide = null;
    }
    const empty = () => ({ visited: [], pin: null });
    engine.saves.section('player.map_guidance', {
        capture: () => ({ visited: [...visited].map(([id, rooms]) => [id, [...rooms]]), pin }),
        check: state => {
            if (!Array.isArray(state?.visited) || !state.visited.every(entry => Array.isArray(entry) && entry.length === 2 &&
                definitions.has(entry[0]) && Array.isArray(entry[1]) &&
                entry[1].every(id => typeof id === 'string' && Object.hasOwn(definitions.get(entry[0]).rooms ?? {}, id))) ||
                (state.pin !== null && !isPin(state.pin))) throw new TypeError('Invalid map progress');
        },
        restore, reset: () => restore(empty())
    });
    // New Game changes levels after resetting save sections. The old session's map is no longer discovered.
    engine.saves.on('new_game', () => { visited.clear(); revision++; });
    engine.registerSystem('map_guidance', {
        levelEntered(_context, level) {
            current = level.level_id;
            if (!definitions.has(current)) { current = null; return; }
            discover(traveller().body.position);
            refreshIn = 0;
        },
        afterPhysics(_context, seconds) {
            if (!current) return;
            discover(traveller().body.position);
            if (pin && (refreshIn -= seconds) <= 0) refresh();
        },
        levelLeaving() { current = null; guide = null; }
    });

    return {
        get current() { return current; },
        get pin() { return pin; },
        get guide() { return guide; },
        get revision() { return revision; },
        map: id => definitions.get(id),
        exits: id => exits.get(id) ?? [],
        marks: id => marks.get(id) ?? [],
        known: () => maps.filter(({ id }) => visited.has(id)),
        rooms: id => [...(visited.get(id) ?? [])],
        isCharted(id, at) {
            const map = definitions.get(id);
            return !!map && visited.has(id) && within(at, map.size) &&
                (!Object.keys(map.rooms ?? {}).length || [...visited.get(id)].some(room => inRoom(map.rooms[room], at)));
        },
        setPin(map, at, label = 'Your pin') {
            const next = { map, at, label };
            if (!isPin(next)) return false;
            pin = { ...next, at: [...at] };
            revision++;
            // The map is modal and pauses physics. Make the route visible before the player closes it.
            if (engine.paused) refresh();
            else { refreshIn = 0; guide = null; }
            return true;
        },
        clearPin() { pin = null; guide = null; revision++; }
    };
}
