// FURNISHING: her furniture, as records she keeps, and moving it about her home by hand, after classic's furniture system
// (engine/furniture.js): stand by a piece, grab it, and it comes with her, a real body in the world that walls, doorways
// and the rest of the furniture stop. New here: the fire stick turns what she holds, to the nearest of eight ways.
//
//   records     each `furniture` resource (home.json) is a piece as the inventory lists it: `{object (the template it is), also (the same piece in other sizes),
//               name, icon, description, front (degrees: which way it faces at rotation 0; 90, down the map, when left
//               out), fitted (built into its home: listed, never grabbed)}`. A map with a `home` name holds hers.
//   holding     she steps up to it first (its `gap` from her, for `step_seconds` at most), hands on it. The piece turns rigid at the kit's `mass`, keeps its angle, and is pinned to where she stands beside it.
//               She walks at `pace` of her own; letting go sets it down as scenery again, where it is.
//   turning     `turn(direction)` points its front that way, snapped: `square` degrees either side of up, down, left and
//               right go to those (the 90s), what is left between goes to the diagonals (the 45s). It pivots before her,
//               her gap to it kept, in `turn_seconds`; where that would not fit it is tried up to
//               `search` px round it, and with no room at all it stays as it was.
//   lights      a placement's `data.own_lights` names the map's lights that are its own (a floor lamp's): they go with it.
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
    if (record.front !== undefined && !Number.isFinite(record.front)) throw new TypeError(`${where}.front is degrees`);
    if (record.fitted !== undefined && typeof record.fitted !== 'boolean') throw new TypeError(`${where}.fitted is true or false`);
    return record;
}
/** Checks the `furnishing` kit (how she grabs, walks and turns a piece) and returns it. */
export function readFurnishing(record, where = 'furnishing') {
    if (!record || record.kind !== 'furnishing') throw new TypeError(`${where} is not a furnishing record`);
    for (const k of ['reach', 'mass', 'pace', 'gap', 'step_seconds', 'turn_seconds', 'square', 'search', 'reset_hold']) if (!(Number.isFinite(record[k]) && record[k] > 0)) throw new TypeError(`${where}.${k} is a number above 0`);
    if (!(record.square < 45)) throw new TypeError(`${where}.square is under 45 degrees, so the diagonals keep some room`);
    return record;
}
/** The way a stick points, snapped to one of eight (radians): `square` degrees either side of a square way are its own. */
export function snapWay([x, y], square) {
    const a = Math.atan2(y, x), right = Math.round(a / (TAU / 4)) * (TAU / 4);
    if (Math.abs(wrap(a - right)) <= square * Math.PI / 180) return wrap(right);
    return wrap((Math.floor(a / (TAU / 4)) + .5) * (TAU / 4));
}

/**
 * Her furniture on `engine`. `entity` is her; `free()` whether her hands are free to grab or go on holding; `bought()`
 * what she has bought and not placed (`{object: count}`), `named(object)` its name. `notify(words)` says what happened.
 * Registers the system `furnishing` and the save section `home.layout`. Returns
 * `{holding, entity, near, pace, step, facing, press(), release(), turn(direction), turnBy(steps), putBack(), putBackAll(), resetting(down, seconds), records(), on(event, fn)}`.
 */
export function furnishing({ engine, entity, free = () => true, bought = () => ({}), named = () => null, notify = () => {}, kit = 'home:hands' }) {
    const assets = engine.directory.assets, { physics } = engine.basement, K = readFurnishing(assets.getResource(kit), kit);
    const pieces = new Map(assets.listResources({ kind: 'furniture' }).flatMap(id => { const r = { ...readFurniture(assets.getResource(id), id), id }; return [r.object, ...(r.also ?? [])].map(object => [object, r]); }));
    // Her homes: the maps that say so (`home`: its name), each with the pieces its placements stand there.
    const homes = assets.listResources({ kind: 'map' }).map(id => [id, assets.getResource(id)]).filter(([, m]) => typeof m.home === 'string').map(([id, m]) => ({
        map: m.map_id ?? id, name: m.home,
        placed: (m.placements ?? []).filter(p => pieces.has(p.object)).map(p => ({ id: p.authored_id, object: p.object, position: [...p.at], rotation: p.rotation ?? 0, lights: p.data?.own_lights ?? [] }))
    }));
    for (const home of homes) for (const p of home.placed) if (!p.id && !pieces.get(p.object).fitted) throw new TypeError(`${home.name}: a ${p.object} she can move needs an authored_id`);
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let layout = {}, held = null, near = null;
    const map = () => engine.active_level?.map ?? null;
    const home = () => homes.find(h => h.map === (map()?.map_id ?? null)) ?? null;
    const standing = id => home()?.placed.find(p => p.id === id) ?? null;
    const pieceOf = e => pieces.get(e?.get('object'));

    /** Where a piece belongs now: where she left it, else where the home was built with it. */
    const poseOf = p => layout[home().map]?.[p.id] ?? p;
    function light(p, position) {
        // (each of its lights keeps its place on the piece as the home was built)
        for (const id of p.lights) { const e = map().entity(id), at = e?.get('home_position') ?? null; if (e) physics.updateBody(e, { position: at ? [position[0] + at[0] - p.position[0], position[1] + at[1] - p.position[1]] : position }); }
    }
    function lay() {
        const h = home(); if (!h) return;
        for (const p of h.placed) if (p.id) { const at = poseOf(p); map().move(p.id, { position: at.position, rotation: at.rotation }); light(p, at.position); }
    }
    function keep(p, e) {
        const h = home(), at = { position: e.position.map(v => Math.round(v * 100) / 100), rotation: Math.round(wrap(e.rotation) * 1e6) / 1e6 };
        layout = { ...layout, [h.map]: { ...layout[h.map], [p.id]: at } };
    }
    engine.saves?.section('home.layout', {
        capture: () => { if (held && !held.turning && home()) keep(held.p, held.e); return structuredClone(layout); },
        check: state => {
            if (!state || typeof state !== 'object' || Array.isArray(state)) throw new TypeError('home.layout is {map: {piece: {position, rotation}}}');
            for (const [m, set] of Object.entries(state)) for (const [id, at] of Object.entries(set ?? {}))
                if (!(Array.isArray(at?.position) && at.position.length === 2 && at.position.every(Number.isFinite) && Number.isFinite(at.rotation))) throw new TypeError(`home.layout: ${m}'s ${id} stands at a position and a rotation`);
        },
        restore: state => { drop(); layout = structuredClone(state); lay(); },
        reset: () => { drop(); layout = {}; lay(); }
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
        held.joint = physics.createConstraint({ constraint_type: 'attachment', body_a: e, body_b: entity, local_anchor_a: away });
    }
    function unpin() { if (held?.joint) { physics.removeConstraint(held.joint); held.joint = null; } }
    function grab(e) {
        if (!e || held || !free()) return false;
        const p = standing(e.get('authored_id')), piece = pieceOf(e); if (!p || !piece || piece.fitted) return false;
        const was = { mass: e.mass, friction: e.friction, linear_damping: e.linear_damping, angular_damping: e.angular_damping };
        e.updateBody({ physics_type: 'rigid', mass: K.mass, friction: 0, linear_damping: 0, angular_damping: 0, axis_lock: { x: false, y: false, rotation: true } });
        held = { e, p, piece, was, gap: K.gap, left: K.step_seconds, joint: null, turning: null, way: wrap(e.rotation + front(piece)) };
        emit('grabbed', { piece }); return true;
    }
    const front = piece => (piece.front ?? 90) * Math.PI / 180;
    function drop() {
        if (!held) return false;
        const { e, p, piece, was, turning } = held; unpin();
        if (!e.destroyed) {
            if (turning) physics.updateBody(e, { position: turning.position, rotation: turning.rotation });
            const plain = Object.fromEntries(Object.entries(was).filter(([, v]) => v !== undefined));
            e.updateBody({ ...plain, physics_type: 'static', linear_velocity: [0, 0], angular_velocity: 0, axis_lock: { x: false, y: false, rotation: false } });
            if (home()) { keep(p, e); light(p, e.position); }
        }
        held = null; emit('released', { piece }); return true;
    }
    /** Whether `e` may stand at `position` turned `rotation`: clear of everything, her too, and on her side of any wall. */
    function fits(e, position, rotation) {
        if (!physics.isPlacementClear(e, position, { rotation, include_ghosts: false })) return false;
        const hit = physics.raycast({ from: entity.position, to: position, ignore_body: [entity, e], include_ghosts: false });
        return !hit || hit.entity?.kind === 'character';
    }
    /** Where `e` stands turned to `rotation`: on the line from her through it, its near edge `gap` from her. */
    function pivot(e, rotation, gap) {
        const [x, y] = entity.position, dx = e.position[0] - x, dy = e.position[1] - y, size = Math.hypot(dx, dy) || 1, way = [dx / size, dy / size];
        const w = Math.abs(gripOf(e, 0).local_position[0] - gripOf(e, 2).local_position[0]) / 2, h = Math.abs(gripOf(e, 1).local_position[1] - gripOf(e, 3).local_position[1]) / 2;
        const u = spin(way, -rotation).map(Math.abs), clear = d => Math.hypot(Math.max(0, u[0] * d - w), Math.max(0, u[1] * d - h));
        let near = 0, far = Math.hypot(w, h) + gap;
        for (let i = 0; i < 20; i++) { const d = (near + far) / 2; if (clear(d) < gap) near = d; else far = d; }
        return [x + way[0] * far, y + way[1] * far];
    }
    function turnTo(way) {
        if (!held || !held.joint || held.turning) return false;
        const { e, piece } = held, rotation = wrap(way - front(piece));
        if (Math.abs(wrap(rotation - e.rotation)) < 1e-3) return false;
        // It pivots in place before her: the same way from her as it was, just far enough out that the gap she holds it at stays.
        const wish = pivot(e, rotation, held.gap);
        let position = fits(e, wish, rotation) ? wish : null;
        for (let r = 8; !position && r <= K.search; r += 8) for (let i = 0; i < 12 && !position; i++) {
            const at = [wish[0] + Math.cos(i * TAU / 12) * r, wish[1] + Math.sin(i * TAU / 12) * r]; if (fits(e, at, rotation)) position = at;
        }
        if (!position) { if (held.refused !== way) { held.refused = way; notify('NO ROOM TO TURN IT'); emit('refused', { piece }); } return false; }
        unpin(); held.refused = null; held.way = way;
        e.updateBody({ physics_type: 'kinematic', linear_velocity: [0, 0] });
        physics.motion.moveBodyTo(e, { position, rotation: e.rotation + wrap(rotation - e.rotation), duration: K.turn_seconds, easing: 'smooth' });
        held.turning = { position, rotation, left: K.turn_seconds };
        emit('turned', { piece, way }); return true;
    }
    /** Points the held piece's front where the stick does (`[x, y]`), snapped. */
    const turn = direction => held && Math.hypot(...direction) > .5 ? turnTo(snapWay(direction, K.square)) : false;
    /** Turns it `steps` eighths round (keys). */
    const turnBy = steps => held ? turnTo(wrap(Math.round(held.way / STEP) * STEP + steps * STEP)) : false;

    /** She steps out of the way of what was just stood where she is: the nearest clear spot with nothing between. */
    function stepAside() {
        const [x, y] = entity.position, clear = at => physics.isPlacementClear(entity, at, { include_ghosts: false });
        if (clear([x, y])) return;
        for (let r = 8; r <= 160; r += 8) for (let i = 0; i < 16; i++) {
            const at = [x + Math.cos(i * TAU / 16) * r, y + Math.sin(i * TAU / 16) * r];
            if (!clear(at)) continue;
            const wall = physics.raycast({ from: [x, y], to: at, include_ghosts: false, ignore_body: [entity, ...home().placed.filter(p => p.id).map(p => map().entity(p.id)).filter(Boolean)] });
            if (!wall) { physics.updateBody(entity, { position: at }); return; }
        }
    }
    /** Another piece standing in the place `p` was built in, or null. */
    function inPlaceOf(p) {
        const e = map().entity(p.id), others = home().placed.filter(o => o.id && o !== p).map(o => ({ o, e: map().entity(o.id) }));
        // (what stands where it was built was built to fit beside it)
        const moved = others.filter(({ o, e: body }) => Math.hypot(body.position[0] - o.position[0], body.position[1] - o.position[1]) > 1 || Math.abs(wrap(body.rotation - o.rotation)) > .01);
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
        const { p, piece } = held, other = inPlaceOf(p);
        if (other) { notify(`THE ${other.name.toUpperCase()} IS IN ITS PLACE`); return false; }
        drop(); const { [p.id]: _, ...rest } = layout[home().map] ?? {}; layout = { ...layout, [home().map]: rest };
        lay(); stepAside(); notify(`${piece.name.toUpperCase()} PUT BACK`); return true;
    }
    /** Stands every piece of this home back where it was built. */
    function putBackAll() {
        const h = home(); if (!h) return false;
        drop(); layout = { ...layout, [h.map]: {} }; lay(); stepAside(); notify('ALL FURNITURE PUT BACK'); return true;
    }
    // The button for both, read each step: let go before `reset_hold` puts the one back, held that long puts back all.
    let pressed = 0, spent = false;
    function resetting(down, seconds) {
        if (down && !spent) { if (held || pressed) pressed += seconds; if (pressed >= K.reset_hold) { spent = true; putBackAll(); } }
        if (down) return;
        if (pressed && !spent) putBack();
        pressed = 0; spent = false;
    }

    engine.registerSystem('furnishing', {
        beforePhysics() {
            if (!held) { near = free() ? seek() : null; return; }
            if (held.e.destroyed || !free()) drop();
        },
        afterPhysics(context, seconds) {
            if (!held) return;
            light(held.p, held.e.position);
            if (held.left > 0) {
                const { distance } = gripOf(held.e); held.left -= seconds;
                if (distance <= K.gap + 1 || held.left <= 0) { held.left = 0; held.gap = Math.max(K.gap, distance); pin(); }
                return;
            }
            if (held.turning && (held.turning.left -= seconds) <= 1e-6) {
                const { e, turning } = held;
                physics.motion.stopBodyMotion(e); e.updateBody({ physics_type: 'rigid', position: turning.position, rotation: turning.rotation, linear_velocity: [0, 0], angular_velocity: 0 });
                held.turning = null; pin();
            }
        },
        levelEntered() { near = null; lay(); },
        levelLeaving() { drop(); near = null; }
    });

    const label = e => pieceOf(e)?.name ?? '';
    engine.ui?.provide('furnishing', () => ({
        holding: !!held, can: !!held || !!near, label: held ? 'LET GO' : near ? `GRAB ${label(near).toUpperCase()}` : '',
        prompt: held ? `G  ·  Let go of the ${held.piece.name}   ·   Backspace  ·  Put it back (hold: all)` : near ? `G  ·  Grab the ${label(near)}` : '',
        // (degrees clockwise from up: the turn stick's arrow)
        way: held ? Math.round(held.way * 180 / Math.PI + 90) : 0
    }));
    return {
        get holding() { return held?.piece ?? null; },
        get entity() { return held?.e ?? null; },
        get near() { return near ? pieceOf(near) : null; },
        /** The share of her pace she keeps with a piece in hand. */
        get pace() { return held ? held.turning ? 0 : K.pace : 1; },
        /** The way she steps as she closes on the piece she took hold of, or null: hers to walk again. */
        get step() {
            if (!held || !(held.left > 0)) return null;
            const [x, y] = entity.position, g = gripOf(held.e), at = spin([x - held.e.position[0], y - held.e.position[1]], -held.e.rotation), w = Math.abs(gripOf(held.e, 0).local_position[0]), h = Math.abs(gripOf(held.e, 1).local_position[1]);
            const to = spin([Math.max(-w, Math.min(w, at[0])) - at[0], Math.max(-h, Math.min(h, at[1])) - at[1]], held.e.rotation);
            return g.distance > 1e-6 ? to.map(v => v / g.distance) : [0, 0];
        },
        /** The way she faces with a piece in hand (toward it), or null. */
        get facing() { return held ? [held.e.position[0] - entity.position[0], held.e.position[1] - entity.position[1]] : null; },
        /** Grabs the piece by her, or lets go of the one she holds. */
        press: () => held ? drop() : grab(near ?? seek()),
        release: drop, turn, turnBy, putBack, putBackAll, resetting,
        /** Her furniture for the inventory: what stands in her homes, then what she bought and has not placed. */
        records() {
            const out = [], row = (id, piece, count, tag) => ({ id: `furniture:${id}`, icon: piece.icon, name: piece.name, category: 'furniture', description: piece.description, count, tag, count_text: '', note: '', equipped: false, usable: false, slot_item: false });
            for (const h of homes) {
                const counts = new Map(); for (const p of h.placed) { const piece = pieces.get(p.object); counts.set(piece, (counts.get(piece) ?? 0) + 1); }
                for (const piece of new Set(pieces.values())) if (counts.has(piece)) out.push(row(`${h.map}.${piece.id}`, piece, counts.get(piece), `${piece.fitted ? 'FITTED' : 'PLACED'} · ${h.name.toUpperCase()}`));
            }
            for (const [object, n] of Object.entries(bought())) out.push(row(`stored.${object}`, pieces.get(object) ?? { icon: '▣', name: named(object) ?? object, description: 'Bought and waiting for a place in her home.' }, n, 'STORED'));
            return out;
        },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
