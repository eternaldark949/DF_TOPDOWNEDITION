// FURNISHING: her furniture, as records she keeps, and moving it about her home by hand, after classic's furniture system
// (engine/furniture.js): stand by a piece, grab it, and it comes with her, a real body in the world that walls, doorways
// and the rest of the furniture stop. New here: the fire stick turns her with it in her hands, and it settles to eighths.
//
//   records     each `furniture` resource (home.json) is a piece as the inventory lists it: `{object (the template it is), also (the same piece in other sizes),
//               name, icon, description, weight (kg), lights (its own, for one brought out: a map's
//               lights without a position), fitted (built into its home: listed, never grabbed)}`. A map with a `home` name holds hers.
//   holding     she steps up to it first (its `gap` from her, for `step_seconds` at most), hands on it. The piece turns rigid at the kit's `mass` (the solver's; what it weighs to her is its own `weight`: `pace` is [with nothing in it, at `full_weight`]), keeps its angle, and is pinned to where she stands beside it.
//               She walks at `pace` of her own; letting go sets it down as scenery again, where it is.
//   turning     she is the hinge: `turn(direction)`, asked each step while the stick is out, is the way she turns to face,
//               and the piece swings round her as one with her, a heavier sweep for a bigger piece (`turn_speed` rad/s at
//               most, its far corner no faster than `sweep` px/s; `ease` and `heft` are how it gathers and slows). Near one
//               of eight ways the stick is drawn to it (`pull` degrees either side of the 90s, `pull_diagonal` of the 45s);
//               let go, it eases on to the nearest (the 90s reach `square` degrees). What it swings against pushes back:
//               she gives way, or it stops there, and settles the nearest way it can.
//   lights      a placement's `data.own_lights` names the map's lights that are its own (a floor lamp's): they go with it.
//   stored      `store()` puts the held piece away, its lights with it; `place(object)` brings a stored one out into her
//               hands, before her where it fits. Stored is what she bought and has not placed (`bought`) and what she put
//               away of her homes' own. A piece brought out is one more of the map's while it stands there (an `added` one,
//               its lights the record's `lights`); one of this home's own comes back as itself. Kept in `home.placing`.
//   the layout  where she left each piece is hers, kept in the save section `home.layout`. `putBack()` stands the held one
//               where the home was built with it, `putBackAll()` every one; a tap and a hold (`reset_hold` s) of one button.

const ID = /^[a-z0-9_]+:[a-z0-9_]+$/, TAU = Math.PI * 2, STEP = Math.PI / 4;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const spin = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** Checks a `furniture` record and returns it. */
export function readFurniture(record, where = 'furniture') {
    if (!record || record.kind !== 'furniture') throw new TypeError(`${where} is not a furniture record`);
    if (!ID.test(record.object ?? '')) throw new TypeError(`${where}.object names a record (library:id)`);
    if (record.also !== undefined && !(Array.isArray(record.also) && record.also.every(o => ID.test(o)))) throw new TypeError(`${where}.also is a list of records`);
    for (const k of ['name', 'icon', 'description']) if (typeof record[k] !== 'string' || !record[k]) throw new TypeError(`${where}.${k} is text`);
    if (!record.fitted && !(Number.isFinite(record.weight) && record.weight > 0)) throw new TypeError(`${where}.weight is kg, for a piece she can move`);
    if (record.fitted !== undefined && typeof record.fitted !== 'boolean') throw new TypeError(`${where}.fitted is true or false`);
    return record;
}
/** Checks the `furnishing` kit (how she grabs, walks and turns a piece) and returns it. */
export function readFurnishing(record, where = 'furnishing') {
    if (!record || record.kind !== 'furnishing') throw new TypeError(`${where} is not a furnishing record`);
    for (const k of ['reach', 'mass', 'full_weight', 'gap', 'step_seconds', 'turn_speed', 'sweep', 'ease', 'heft', 'pull', 'pull_diagonal', 'square', 'slip', 'reset_hold']) if (!(Number.isFinite(record[k]) && record[k] > 0)) throw new TypeError(`${where}.${k} is a number above 0`);
    if (!(Array.isArray(record.pace) && record.pace.length === 2 && record.pace.every(v => v > 0 && v <= 1))) throw new TypeError(`${where}.pace is [light, heavy], shares of her walk`);
    if (!(record.square < 45)) throw new TypeError(`${where}.square is under 45 degrees, so the diagonals keep some room`);
    if (!(record.pull < 22.5 && record.pull_diagonal < 22.5)) throw new TypeError(`${where}.pull and pull_diagonal are under 22.5 degrees`);
    return record;
}
/** The way a stick points, snapped to one of eight (radians): `square` degrees either side of a square way are its own. */
export function snapWay([x, y], square) {
    const a = Math.atan2(y, x), right = Math.round(a / (TAU / 4)) * (TAU / 4);
    if (Math.abs(wrap(a - right)) <= square * Math.PI / 180) return wrap(right);
    return wrap((Math.floor(a / (TAU / 4)) + .5) * (TAU / 4));
}

/** The way a stick at `angle` turns her (radians): held on each of eight ways for its pull, and smoothly from one to the next between them. */
export function drawnWay(angle, { pull, pull_diagonal }) {
    const n = Math.round(angle / STEP), way = n * STEP, off = angle - way, p = (n % 2 ? pull_diagonal : pull) * Math.PI / 180, half = STEP / 2;
    return wrap(way + Math.sign(off) * Math.max(0, Math.abs(off) - p) * half / (half - p));
}

/**
 * Her furniture on `engine`. `entity` is her; `free()` whether her hands are free to grab or go on holding; `bought()`
 * what she has bought and not placed (`{object: count}`), `named(object)` its name. `notify(words)` says what happened.
 * `owns(unit)` says whether a home is hers yet: another's furniture is not listed.
 * Registers the system `furnishing` and the save section `home.layout`. Returns
 * `{holding, entity, near, pace, step, facing, turning, press(), release(), walk(direction), turn(direction), turnBy(steps), store(), place(object), stored(), putBack(), putBackAll(), resetting(down, seconds), records(), on(event, fn)}`.
 */
export function furnishing({ engine, entity, free = () => true, bought = () => ({}), named = () => null, notify = () => {}, owns = () => true, kit = 'home:hands' }) {
    const assets = engine.directory.assets, { physics } = engine.basement, K = readFurnishing(assets.getResource(kit), kit);
    const pieces = new Map(assets.listResources({ kind: 'furniture' }).flatMap(id => { const r = { ...readFurniture(assets.getResource(id), id), id }; return [r.object, ...(r.also ?? [])].map(object => [object, r]); }));
    // Her homes: the maps that say so (`home`: its name), each with the pieces its placements stand there.
    const homes = assets.listResources({ kind: 'map' }).map(id => [id, assets.getResource(id)]).filter(([, m]) => typeof m.home === 'string').map(([id, m]) => ({
        map: m.map_id ?? id, name: m.home,
        placed: (m.placements ?? []).filter(p => pieces.has(p.object)).map(p => ({ id: p.authored_id, object: p.object, position: [...p.at], rotation: p.rotation ?? 0, lights: p.data?.own_lights ?? [],
            made: p, lit: (m.lights ?? []).filter(l => p.data?.own_lights?.includes(l.authored_id)) }))
    }));
    for (const home of homes) for (const p of home.placed) if (!p.id && !pieces.get(p.object).fitted) throw new TypeError(`${home.name}: a ${p.object} she can move needs an authored_id`);
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let layout = {}, held = null, near = null, wanted = null;
    let away = {}, added = {}, serial = 0;   // (by map: the ids of the home's own put away; those brought in, `{id, object}`)
    let out = new Map();   // (the brought-in pieces standing on the loaded map: id to entry)
    const map = () => engine.active_level?.map ?? null;
    const home = () => homes.find(h => h.map === (map()?.map_id ?? null)) ?? null;
    const awayOf = h => away[h.map] ?? [], entries = new Map();
    /** The light group of a lamp she brings in, as a home's own lamps have theirs: it is switched by itself (light-switches.mjs). */
    const groupOf = id => `${home()?.map.split(':')[0] ?? 'home'}/${id}`;
    /** A brought-in piece as a home's own is listed: where it stands is the layout's. */
    const entryOf = ({ id, object }) => {
        if (entries.get(id)?.object !== object) { const group = groupOf(id), lit = (pieces.get(object)?.lights ?? []).map((l, i) => ({ ...l, authored_id: `${id}_light_${i}`, data: { light_group: group } })); entries.set(id, { id, object, group, position: [0, 0], rotation: 0, added: true, lit, lights: lit.map(l => l.authored_id) }); }
        return entries.get(id);
    };
    /** What stands in a home now: its own that are not put away, and what she brought in. */
    const placedIn = h => [...h.placed.filter(p => !p.id || !awayOf(h).includes(p.id)), ...(added[h.map] ?? []).map(entryOf)];
    const standing = id => { const h = home(); return h && id ? placedIn(h).find(p => p.id === id) ?? null : null; };
    /** How many of each object are stored: bought or put away, less those brought out. */
    function stored() {
        const counts = new Map(Object.entries(bought())), count = (object, n) => counts.set(object, (counts.get(object) ?? 0) + n);
        for (const h of homes) { for (const id of awayOf(h)) { const p = h.placed.find(o => o.id === id); if (p) count(p.object, 1); } for (const a of added[h.map] ?? []) count(a.object, -1); }
        return new Map([...counts].filter(([, n]) => n > 0));
    }
    function put(p, at) {
        map().place(p.made ? { ...p.made, at: [...at.position], rotation: at.rotation } : { object: p.object, authored_id: p.id, at: [...at.position], rotation: at.rotation, ...(p.lights.length ? { data: { own_lights: p.lights, light_group: p.group } } : {}) });
        for (const l of p.lit) if (!map().has(l.authored_id)) map().place({ ...l, position: [...at.position] }, { part: 'lights' });
        if (p.added) out.set(p.id, p);
    }
    function strip(p) { for (const id of [p.id, ...p.lights]) map().remove(id); out.delete(p.id); }
    /** Makes the loaded home hold what it should: its own that are not away, and what she brought in. */
    function furnish() {
        const h = home(); if (!h) return;
        const now = placedIn(h).filter(p => p.id);
        for (const p of [...out.values()]) if (!now.includes(p)) strip(p);
        for (const p of h.placed) if (p.id && !now.includes(p) && map().has(p.id)) strip(p);
        for (const p of now) if (!map().has(p.id)) put(p, poseOf(p));
    }
    const pieceOf = e => pieces.get(e?.get('object'));

    /** Where a piece belongs now: where she left it, else where the home was built with it. */
    const poseOf = p => layout[home().map]?.[p.id] ?? p;
    function light(p, position) {
        // (each of its lights keeps its place on the piece as the home was built)
        for (const id of p.lights) { const e = map().entity(id), at = e?.get('home_position') ?? null; if (e) physics.updateBody(e, { position: at ? [position[0] + at[0] - p.position[0], position[1] + at[1] - p.position[1]] : position }); }
    }
    function lay() {
        const h = home(); if (!h) return;
        furnish();
        for (const p of placedIn(h)) if (p.id) { const at = poseOf(p); map().move(p.id, { position: at.position, rotation: at.rotation }); light(p, at.position); }
    }
    function keep(p, e) {
        const h = home(), at = { position: e.position.map(v => Math.round(v * 100) / 100), rotation: Math.round(wrap(e.rotation) * 1e6) / 1e6 };
        layout = { ...layout, [h.map]: { ...layout[h.map], [p.id]: at } };
    }
    engine.saves?.section('home.layout', {
        capture: () => { if (held && held.goal === null && home()) keep(held.p, held.e); return structuredClone(layout); },
        check: state => {
            if (!state || typeof state !== 'object' || Array.isArray(state)) throw new TypeError('home.layout is {map: {piece: {position, rotation}}}');
            for (const [m, set] of Object.entries(state)) for (const [id, at] of Object.entries(set ?? {}))
                if (!(Array.isArray(at?.position) && at.position.length === 2 && at.position.every(Number.isFinite) && Number.isFinite(at.rotation))) throw new TypeError(`home.layout: ${m}'s ${id} stands at a position and a rotation`);
        },
        restore: state => { drop(true); layout = structuredClone(state); lay(); },
        reset: () => { drop(true); layout = {}; lay(); }
    });
    engine.saves?.section('home.placing', {
        capture: () => structuredClone({ away, added, serial }),
        check: state => {
            const lists = (set, ok) => set && typeof set === 'object' && Object.values(set).every(list => Array.isArray(list) && list.every(ok));
            if (!lists(state?.away, id => typeof id === 'string') || !lists(state?.added, a => typeof a?.id === 'string' && ID.test(a.object ?? '')) || !(Number.isInteger(state.serial) && state.serial >= 0)) throw new TypeError('home.placing is {away: {map: [piece]}, added: {map: [{id, object}]}, serial}');
        },
        restore: state => { drop(true); ({ away, added, serial } = structuredClone(state)); lay(); },
        reset: () => { drop(true); away = {}; added = {}; serial = 0; lay(); }
    });

    const gripOf = (e, side, gap = 0) => physics.getBodyGrip(e, { near: entity.position, ...(side === undefined ? {} : { side }), gap });
    /** The piece she could grab: the nearest she may move within the kit's `reach`, by the spatial grid. */
    function seek() {
        if (!home()) return null;
        const [x, y] = entity.position, r = K.reach; let best = null, far = r;
        for (const { entity: e } of physics.queryEntitiesInBounds({ bounds: { left: x - r, right: x + r, top: y - r, bottom: y + r }, bounds_type: 'collision', sort_by: 'none' })) {
            const piece = pieceOf(e); if (!piece || piece.fitted || !standing(e.get('authored_id'))) continue;
            const { distance } = gripOf(e); if (distance < far) { far = distance; best = e; }
        }
        return best;
    }
    function pin() {
        const { e } = held, away = spin([entity.position[0] - e.position[0], entity.position[1] - e.position[1]], -e.rotation);
        held.hands = away;
        held.moving = null;
        held.joint = physics.createConstraint({ constraint_type: 'hinge', body_a: e, body_b: entity, local_anchor_a: away, min_rotation: -1e6, max_rotation: 1e6 });
    }
    const heftOf = piece => Math.min(1, (piece.weight ?? K.full_weight) / K.full_weight);
    /** Says it knocked on something at `speed` px/s: another piece, or the house itself. */
    function knock(speed, position = held.e.position, rotation = held.e.rotation) {
        const { e } = held, [w, h] = halves(e), c = Math.abs(Math.cos(rotation)), n = Math.abs(Math.sin(rotation)), x = w * c + h * n + 3, y = w * n + h * c + 3;
        const other = physics.queryEntitiesInBounds({ bounds: { left: position[0] - x, right: position[0] + x, top: position[1] - y, bottom: position[1] + y }, bounds_type: 'collision', sort_by: 'none' }).some(q => q.entity !== e && pieceOf(q.entity));
        emit('bump', { what: other ? 'furniture' : 'wall', speed, position: [...e.position], heft: heftOf(held.piece) });
    }
    /** What the last step stopped: speed lost all at once toward something solid is a knock. */
    function feelStop(seconds) {
        const { e } = held, was = held.moving, now = { x: e.position[0], y: e.position[1], vx: 0, vy: 0 };
        if (was) { now.vx = (now.x - was.x) / seconds; now.vy = (now.y - was.y) / seconds; }
        held.moving = now; if (!was || held.goal !== null) return;
        const lx = was.vx - now.vx, ly = was.vy - now.vy, lost = Math.hypot(lx, ly);
        if (lost > 25 && !apart(e, [now.x + lx / lost * 3, now.y + ly / lost * 3], e.rotation)) knock(lost);
    }
    function unpin() { if (held?.joint) { physics.removeConstraint(held.joint); held.joint = null; } }
    function grab(e) {
        if (!e || held || !free()) return false;
        const p = standing(e.get('authored_id')), piece = pieceOf(e); if (!p || !piece || piece.fitted) return false;
        const was = { mass: e.mass, friction: e.friction, linear_damping: e.linear_damping, angular_damping: e.angular_damping };
        e.updateBody({ physics_type: 'rigid', mass: K.mass, friction: 0, linear_damping: 0, angular_damping: 0, axis_lock: { x: false, y: false, rotation: true } });
        // She takes it by the side nearest her, square on: `at` is where she stands to it, in its own frame, clear of its corners.
        const { side } = gripOf(e), out = side * TAU / 4, [w, h] = halves(e), half = side % 2 ? h : w, along = side % 2 ? w : h;
        const local = spin([entity.position[0] - e.position[0], entity.position[1] - e.position[1]], -e.rotation - out), room = Math.max(0, along - 12);
        held = { e, p, piece, was, left: K.step_seconds, joint: null, at: spin([half + K.gap, Math.max(-room, Math.min(room, local[1]))], out), face: out + Math.PI,
            far: Math.hypot(half * 2 + K.gap, along * 2), now: e.rotation + out + Math.PI, square: e.rotation + out + Math.PI,
            steer: null, goal: null, last: null, round: 0, speed: 0, stuck: 0, tries: 0, letting: false };
        emit('grabbed', { piece }); return true;
    }
    const halves = e => [Math.abs(gripOf(e, 0).local_position[0]), Math.abs(gripOf(e, 1).local_position[1])];
    const facingOf = ({ e, face }) => e.rotation + face;
    /** Where the held piece stands about her when she faces `way`. */
    function about(way) {
        const rotation = way - held.face, [x, y] = spin(held.hands, rotation);
        return { position: [entity.position[0] - x, entity.position[1] - y], rotation };
    }
    const fits = ({ position, rotation }) => physics.isPlacementClear(held.e, position, { rotation, include_ghosts: false });
    function drop(quiet = false) {
        if (!held) return false;
        const { e, p, piece, was } = held; unpin();
        if (!e.destroyed) {
            // (taken from her hands mid-swing, it is still left square, if there is room)
            if (held.goal !== null) { const pose = about(snapAngle(facingOf(held))); if (fits(pose)) physics.updateBody(e, pose); }
            const plain = Object.fromEntries(Object.entries(was).filter(([, v]) => v !== undefined));
            e.updateBody({ ...plain, physics_type: 'static', linear_velocity: [0, 0], angular_velocity: 0, axis_lock: { x: false, y: false, rotation: false } });
            if (home()) { keep(p, e); light(p, e.position); }
        }
        held = null; emit('released', { piece, position: [...e.position], heft: heftOf(piece), quiet: quiet === true }); return true;
    }
    /** Lets go: at once when it stands square, else as soon as it has settled. */
    function letGo() {
        if (held.goal === null || held.letting) return drop();
        held.letting = true; return true;
    }
    const snapAngle = a => snapWay([Math.cos(a), Math.sin(a)], K.square);
    /** Turns her, the piece in her hands, toward `direction` (`[x, y]`) this step. */
    function turn(direction) {
        if (!held?.joint || held.letting || Math.hypot(...direction) < .3) return false;
        held.steer = drawnWay(Math.atan2(direction[1], direction[0]), K); return true;
    }
    /** Turns her on `steps` eighths (keys). */
    function turnBy(steps) {
        if (!held?.joint || held.letting) return false;
        const from = held.goal ?? held.now;
        Object.assign(held, { goal: (Math.round(from / STEP) + steps) * STEP, steered: false, stuck: 0, tries: 0 }); return true;
    }
    // Room for the piece and for her, each asked without the other: they move as one.
    const apart = (body, position, rotation) => physics.isPlacementClear(body, position, { rotation, include_ghosts: false, ignore_body: [held.e, entity] });
    const GIVE = [1, 2, 3, 4], DRAW = [6, 10, 16, 24, 34, 46, 60];
    /** The least step back that lets the piece come round to `pose`: `[0, 0]` when nothing is in its way, null when nowhere near is clear. */
    function wayFor({ position, rotation }, reach = GIVE) {
        if (apart(held.e, position, rotation)) return [0, 0];
        for (const r of reach) for (let i = 0; i < 16; i++) {
            const dx = Math.cos(i * TAU / 16) * r, dy = Math.sin(i * TAU / 16) * r;
            if (apart(held.e, [position[0] + dx, position[1] + dy], rotation) && apart(entity, [entity.position[0] + dx, entity.position[1] + dy], entity.rotation)) return [dx, dy];
        }
        return null;
    }
    /** One step of the swing: gathered and eased round her; what is in its way moves her back, and with no way on it stops there. */
    function swing(seconds) {
        const { e } = held; held.now += wrap(facingOf(held) - held.now);   // (counted on past a whole turn, so she can go back the way she came)
        if (held.steer !== null) {
            if (held.last === null || Math.abs(wrap(held.steer - held.last)) > STEP / 2) { held.last = held.steer; held.round = 0; held.stuck = 0; }
            held.goal = held.now + wrap(held.steer - held.now); held.steer = null; held.steered = true; held.tries = 0;
            // (blocked one way, she takes the other way round)
            if (held.round && Math.abs(held.goal - held.now) > .1) { if (Math.sign(held.goal - held.now) !== held.round) held.goal += held.round * TAU; } else held.round = 0;
        } else if (held.steered) { held.steered = false; held.last = null; held.round = 0; held.stuck = 0; held.goal = held.now + wrap(snapAngle(held.now + held.speed * .08) - held.now); }
        if (held.goal === null) return;
        const left = held.goal - held.now, top = Math.min(K.turn_speed, K.sweep / held.far);
        if (!held.steered && Math.abs(left) < .004 && Math.abs(held.speed) < .06) { settle(about(held.goal)); return; }
        const want = Math.max(-top, Math.min(top, left * K.ease));
        held.speed += (want - held.speed) * (1 - Math.exp(-K.heft * seconds));
        // (drawing it out of a tight place first, a few px a step, before it can come round)
        if (held.draw) {
            const { way, far } = held.draw, step = Math.min(far, 150 * seconds); held.draw = far - step > .01 ? { way, far: far - step } : null; held.speed = 0;
            const v = way.map(d => d * step / seconds);
            physics.updateBody(entity, { position: [entity.position[0] + v[0] * seconds, entity.position[1] + v[1] * seconds] }); e.updateBody({ linear_velocity: v, angular_velocity: 0, axis_lock: { x: false, y: false, rotation: true } });
            return;
        }
        const next = about(held.now + held.speed * seconds), give = Math.abs(held.speed) < 1e-4 ? [0, 0] : wayFor(next);
        if (!give) {
            const back = held.stuck === 0 && !held.drew ? wayFor(next, DRAW) : null;
            if (back) { const far = Math.hypot(...back); held.draw = { way: back.map(v => v / far), far }; held.drew = true; return; }
            if (Math.abs(held.speed) > .4 && !held.touching) { held.touching = .3; knock(Math.abs(held.speed) * held.far / 2, next.position, next.rotation); }
            held.speed = 0; held.stuck += seconds;
            e.updateBody({ angular_velocity: 0, axis_lock: { x: false, y: false, rotation: true } });
            if (held.stuck < .15) return;
            held.stuck = 0;
            if (held.steered) { if (!held.round) held.round = -Math.sign(left); }
            // (it cannot settle there: the next way back, then the way it last stood, by the way it came)
            else if (held.tries++ === 0) held.goal = (left > 0 ? Math.floor(held.now / STEP + 1e-6) : Math.ceil(held.now / STEP - 1e-6)) * STEP;
            else if (held.tries === 2) held.goal = held.square;
            else settle(null);
            return;
        }
        held.drew = false; if (Math.abs(left) > .004) held.stuck = Math.max(0, held.stuck - seconds / 2);
        held.touching = Math.max(0, (held.touching ?? 0) - seconds);
        if (give[0] || give[1]) { if (!held.touching) knock(Math.abs(held.speed) * held.far / 2, next.position, next.rotation); held.touching = .3; }
        if (give[0] || give[1]) physics.updateBody(entity, { position: [entity.position[0] + give[0], entity.position[1] + give[1]] });
        // (aimed at where the arc has it a step from now, so she stands still under it)
        const { position } = about(held.now + held.speed * seconds), [vx, vy] = entity.linear_velocity;
        e.updateBody({ axis_lock: { x: false, y: false, rotation: false }, angular_velocity: held.speed, linear_velocity: [vx + (position[0] - e.position[0]) / seconds, vy + (position[1] - e.position[1]) / seconds] });
    }
    /** Where she walks this step (`[x, y]`): a corner a piece only just catches on is slipped past, so it finds a gap its own size. */
    function walk(direction) { if (held) held.walk = Math.hypot(...direction) > .3 ? direction : null; }
    function slip(seconds) {
        const { e, walk: way } = held; if (!way) return;
        // (along whichever of its own sides she is most pushing it)
        const local = spin(way, -e.rotation), ahead = spin(Math.abs(local[0]) > Math.abs(local[1]) ? [Math.sign(local[0]), 0] : [0, Math.sign(local[1])], e.rotation), aside = [-ahead[1], ahead[0]];
        const at = (from, on, by) => [from[0] + ahead[0] * on + aside[0] * by, from[1] + ahead[1] * on + aside[1] * by];
        if (apart(e, at(e.position, 4, 0), e.rotation)) return;
        for (let far = 1.5; far <= K.slip; far += 1.5) for (const side of [1, -1]) {
            if (!apart(e, at(e.position, 4, far * side), e.rotation)) continue;
            const step = Math.min(far, 120 * seconds) * side, to = at(entity.position, 0, step);
            if (!apart(e, at(e.position, 0, step), e.rotation) || !apart(entity, to, entity.rotation)) continue;
            physics.updateBody(e, { position: at(e.position, 0, step) }); physics.updateBody(entity, { position: to }); return;
        }
    }
    function settle(pose) {
        const { e, piece } = held;
        e.updateBody({ ...(pose && fits(pose) ? pose : pose ? { rotation: pose.rotation } : {}), linear_velocity: [0, 0], angular_velocity: 0, axis_lock: { x: false, y: false, rotation: true } });
        if (pose) held.square = held.goal;
        held.goal = null; held.speed = 0; emit('settled', { piece });
        if (held.letting) drop();
    }

    /** She steps out of the way of what was just stood where she is: the nearest clear spot with nothing between. */
    function stepAside() {
        const [x, y] = entity.position, clear = at => physics.isPlacementClear(entity, at, { include_ghosts: false });
        if (clear([x, y])) return;
        for (let r = 8; r <= 160; r += 8) for (let i = 0; i < 16; i++) {
            const at = [x + Math.cos(i * TAU / 16) * r, y + Math.sin(i * TAU / 16) * r];
            if (!clear(at)) continue;
            const wall = physics.raycast({ from: [x, y], to: at, include_ghosts: false, ignore_body: [entity, ...placedIn(home()).filter(p => p.id).map(p => map().entity(p.id)).filter(Boolean)] });
            if (!wall) { physics.updateBody(entity, { position: at }); return; }
        }
    }
    /** Another piece standing in the place `p` was built in, or null. */
    function inPlaceOf(p) {
        const e = map().entity(p.id), others = placedIn(home()).filter(o => o.id && o !== p).map(o => ({ o, e: map().entity(o.id) })).filter(x => x.e);
        // (what stands where it was built was built to fit beside it)
        const moved = others.filter(({ o, e: body }) => o.added || Math.hypot(body.position[0] - o.position[0], body.position[1] - o.position[1]) > 1 || Math.abs(wrap(body.rotation - o.rotation)) > .01);
        const corners = (body, at, rotation) => { const w = Math.abs(gripOf(body, 0).local_position[0]), h = Math.abs(gripOf(body, 1).local_position[1]); return [[-w, -h], [w, -h], [w, h], [-w, h]].map(c => { const s = spin(c, rotation); return [at[0] + s[0], at[1] + s[1]]; }); };
        const mine = corners(e, p.position, p.rotation), apart = (a, b, r) => [r, r + Math.PI / 2].some(t => {
            const along = set => set.map(c => c[0] * Math.cos(t) + c[1] * Math.sin(t)), u = along(a), v = along(b);
            return Math.max(...u) <= Math.min(...v) + .5 || Math.max(...v) <= Math.min(...u) + .5;
        });
        for (const { o, e: body } of moved) { const its = corners(body, body.position, body.rotation); if (!apart(mine, its, p.rotation) && !apart(mine, its, body.rotation)) return pieces.get(o.object); }
        return null;
    }
    /** Stands the held piece back where the home was built with it, unless another is in its place. */
    function putBack() {
        if (!held) return false;
        if (held.p.added) return store();   // (it was never built here)
        const { p, piece } = held, other = inPlaceOf(p);
        if (other) { notify(`THE ${other.name.toUpperCase()} IS IN ITS PLACE`); return false; }
        drop(); const { [p.id]: _, ...rest } = layout[home().map] ?? {}; layout = { ...layout, [home().map]: rest };
        lay(); stepAside(); notify(`${piece.name.toUpperCase()} PUT BACK`); return true;
    }
    /** Stands every piece of this home back where it was built. */
    function putBackAll() {
        const h = home(); if (!h) return false;
        drop();
        added = { ...added, [h.map]: [] };   // (what she brought in goes back to storage, and what is stored of the home's own comes out)
        const have = stored(); away = { ...away, [h.map]: awayOf(h).filter(id => { const { object } = h.placed.find(p => p.id === id), n = have.get(object) ?? 0; have.set(object, n - 1); return n < 1; }) };
        layout = { ...layout, [h.map]: {} }; lay(); stepAside(); notify('ALL FURNITURE PUT BACK'); return true;
    }
    /** Puts the held piece away: stored, for here or another home. */
    function store() {
        if (!held || !home()) return false;
        const { p, piece, e } = held, h = home(), position = [...e.position]; drop(true);
        if (p.added) added = { ...added, [h.map]: (added[h.map] ?? []).filter(a => a.id !== p.id) }; else away = { ...away, [h.map]: [...awayOf(h), p.id] };
        const { [p.id]: _, ...rest } = layout[h.map] ?? {}; layout = { ...layout, [h.map]: rest };
        strip(p); notify(`${piece.name.toUpperCase()} STORED`); emit('stored', { piece, position, heft: heftOf(piece) }); return true;
    }
    /** Asks for one stored `object` in her hands, as soon as they are free (the menu it was picked in still closing). Returns whether it can come. */
    function place(object) {
        const piece = pieces.get(object);
        if (!home()) { notify('YOU CAN PLACE IT AT HOME'); return false; }
        if (!piece || piece.fitted || !(stored().get(object) > 0)) return false;
        wanted = object; return true;
    }
    function bringOut(object) {
        const h = home(); if (!h || !(stored().get(object) > 0)) return false;
        const own = awayOf(h).map(id => h.placed.find(p => p.id === id)).find(p => p?.object === object), p = own ?? entryOf({ id: `own_${serial + 1}`, object });
        put(p, { position: [...entity.position], rotation: 0 });
        const e = map().entity(p.id), spot = e && spotFor(e);
        if (!spot) { strip(p); notify('NO ROOM HERE. TRY A CLEARER SPOT'); return false; }
        if (own) away = { ...away, [h.map]: awayOf(h).filter(id => id !== own.id) }; else { serial++; added = { ...added, [h.map]: [...(added[h.map] ?? []), { id: p.id, object }] }; }
        layout = { ...layout, [h.map]: { ...layout[h.map], [p.id]: spot } };
        map().move(p.id, spot); light(p, spot.position); return grab(e);
    }
    /** Where a piece fits before her, square to her: the way she faces first, then round her, its back to her if it can be. */
    function spotFor(e) {
        const [x, y] = entity.position, [w, h] = halves(e), ahead = Math.round((entity.rotation ?? 0) / STEP) * STEP;
        for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) for (const side of [3, 1, 0, 2]) {
            const way = ahead + turn * STEP, out = side * TAU / 4, rotation = wrap(way - out - Math.PI), arm = (side % 2 ? h : w) + K.gap, position = [x + Math.cos(way) * arm, y + Math.sin(way) * arm];
            if (!physics.isPlacementClear(e, position, { rotation, include_ghosts: false, ignore_body: [e, entity] })) continue;
            const wall = physics.raycast({ from: [x, y], to: position, include_ghosts: false, ignore_body: [e, entity] }); if (!wall) return { position, rotation };
        }
        return null;
    }
    // The button for both, read each step: let go before `reset_hold` puts the one back, held that long puts back all.
    let pressed = 0, spent = false;
    function resetting(down, seconds) {
        if (down && !spent) { if (held || pressed) pressed += seconds; if (pressed >= K.reset_hold) { spent = true; putBackAll(); } }
        if (down) return;
        if (pressed && !spent) putBack();
        pressed = 0; spent = false;
    }

    /** From her to where she stands to take hold of it. */
    function toHands() {
        const [x, y] = spin(held.at, held.e.rotation); return [held.e.position[0] + x - entity.position[0], held.e.position[1] + y - entity.position[1]];
    }

    engine.registerSystem('furnishing', {
        beforePhysics(context, seconds) {
            if (!held && wanted && free()) { const object = wanted; wanted = null; bringOut(object); }
            if (!held) { near = free() ? seek() : null; return; }
            if (held.e.destroyed || !free()) { drop(); return; }
            if (held.joint) { swing(seconds); if (held && held.goal === null) slip(seconds); if (held) held.walk = null; }
        },
        afterPhysics(context, seconds) {
            if (!held) return;
            light(held.p, held.e.position);
            if (held.left > 0) {
                held.left -= seconds;
                if (Math.hypot(...toHands()) <= 1.5) held.left = 0;
                if (held.left <= 0) { held.left = 0; pin(); emit('taken', { piece: held.piece, entity: held.e, heft: heftOf(held.piece) }); }
            } else feelStop(seconds);
        },
        levelEntered() { near = wanted = null; out = new Map(); lay(); },
        levelLeaving() { drop(true); near = null; }
    });

    const label = e => pieceOf(e)?.name ?? '';
    engine.ui?.provide('furnishing', () => ({
        holding: !!held, can: !!held || !!near, label: held ? 'LET GO' : near ? `GRAB ${label(near).toUpperCase()}` : '',
        prompt: held ? `G  ·  Let go of the ${held.piece.name}   ·   Backspace  ·  Put it back (hold: all)   ·   Delete  ·  Store it` : near ? `G  ·  Grab the ${label(near)}` : '',
        // (degrees clockwise from up: the turn stick's arrow)
        way: held ? Math.round(facingOf(held) * 180 / Math.PI + 90) : 0
    }));
    return {
        get holding() { return held?.piece ?? null; },
        get entity() { return held?.e ?? null; },
        get near() { return near ? pieceOf(near) : null; },
        /** The share of her pace she keeps with a piece in hand. */
        get pace() { return held ? K.pace[0] + (K.pace[1] - K.pace[0]) * heftOf(held.piece) : 1; },
        /** How heavy the held piece is to her (0..1), how far its far corner is from its middle, and whether it is in her hands yet. */
        get heft() { return held ? heftOf(held.piece) : 0; },
        get radius() { return held ? Math.hypot(...halves(held.e)) : 0; },
        get carrying() { return !!held?.joint; },
        /** The way she steps as she closes on the piece she took hold of, or null: hers to walk again. */
        get step() {
            if (!held || !(held.left > 0)) return null;
            const to = toHands(), far = Math.hypot(...to); return far > 1e-6 ? to.map(v => v / Math.max(6, far)) : [0, 0];
        },
        /** The way she faces with a piece in hand (square to the side she holds), or null. */
        get facing() { return held ? [Math.cos(facingOf(held)), Math.sin(facingOf(held))] : null; },
        /** Whether it is swinging. */
        get turning() { return !!held && held.goal !== null; },
        /** Grabs the piece by her, or lets go of the one she holds. */
        press: () => held ? letGo() : grab(near ?? seek()),
        release: () => drop(), store, place, stored, walk, turn, turnBy, putBack, putBackAll, resetting,
        /** Her furniture for the inventory: what stands in her homes, then what she bought and has not placed. */
        records() {
            const out = [], row = (id, piece, count, tag, more) => ({ id: `furniture:${id}`, icon: piece.icon, name: piece.name, category: 'furniture', description: piece.description, count, tag, count_text: '', note: '', equipped: false, usable: false, slot_item: false, action: '', ...more });
            for (const h of homes.filter(h => owns(h.map.split(':')[0]) || h === home())) {
                const counts = new Map(); for (const p of placedIn(h)) { const piece = pieces.get(p.object); counts.set(piece, (counts.get(piece) ?? 0) + 1); }
                for (const piece of new Set(pieces.values())) if (counts.has(piece)) out.push(row(`${h.map}.${piece.id}`, piece, counts.get(piece), `${piece.fitted ? 'FITTED' : 'PLACED'} · ${h.name.toUpperCase()}`));
            }
            const here = !!home();
            for (const [object, n] of stored()) {
                const piece = pieces.get(object) ?? { icon: '▣', name: named(object) ?? object, description: 'Bought and waiting for a place in her home.' };
                out.push(row(`stored.${object}`, piece, n, 'STORED', pieces.has(object) && here ? { usable: true, action: 'PLACE', object } : { object }));
            }
            return out;
        },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
