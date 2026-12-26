// ===== LV0 BASEMENT =====
import { BODY_GROUP } from '../physics/index.mjs';
import { buildMapPackets } from './builder.mjs';
import { roomGraph } from './rooms.mjs';

const extentOf = packet => {
    const s = packet.collision_shape ?? packet.render_shape;
    if (!s) return 0;
    return s.shape_type === 'circle' ? 2 * s.radius : Math.max(...(s.dimensions ?? [0]));
};
// A city places the same lamp, bench or tree thousands of times. Each placement came out of the map builder with its
// own deep copy of the kind's parts, so the map kept thousands of copies of the same drawing (85% of the city's part
// data). Placements whose parts are equal now keep one shared copy. Nothing writes to a stored packet: an entity made
// from it copies its parts when it is created.
// Placements made from one record by a maker that shares its parts already arrive with the same parts object: those are
// known by the object, without writing its parts out as text again (0.75 s for the city).
function shareParts(entries) {
    const seen = new Map(), known = new Map();
    for (const entry of entries) {
        const parts = entry.packet?.components;
        if (!parts || typeof parts !== 'object') continue;
        let first = known.get(parts);
        if (first === undefined) { const key = JSON.stringify(parts); first = seen.get(key); if (first === undefined) seen.set(key, first = parts); known.set(parts, first); }
        if (first !== parts) entry.packet = { ...entry.packet, components: first };
    }
}
const moved = (entity, packet) => Math.hypot(entity.position[0] - packet.position[0], entity.position[1] - packet.position[1]) > 1e-6 || Math.abs((entity.rotation ?? 0) - (packet.rotation ?? 0)) > 1e-6;

// A sliding leaf's place is its door's to say, not something it was left at: a map come back to finds its doors shut.
// A hinged door's swing, in radians: shut within `home`, open past `ajar`, and heard to shut after going past `wide` (the classic's).
const SWING = Object.freeze({ home: .03, ajar: .06, wide: .3, rebound: .4 });
const slides = packet => (packet.data?.role === 'door' || packet.data?.role === 'door_panel') && !packet.data.hinged;
/**
 * One loaded map in one physics world. Every map streams the same way, whatever its size: entries are
 * bucketed into square regions by their centre (`regions.size`, 1024 px by default), entries larger
 * than a region (boundaries, long walls, big buildings) stay loaded, and regions are built within
 * `regions.radius` of the map's focuses and released past `radius + keep`. A map smaller than its radius
 * therefore loads whole at construction, round its spawn. A streamed entity that was moved keeps its
 * pose in the map's region memory while its region is unloaded, and belongs to the region it is in now:
 * driven or pushed out of its own region, it stays while the region it reached is loaded, and is built
 * again where it was left (`options.memory`, a `saveState().memory`, carries that to a later instance of
 * the same map). Other per-region work (ground tiles,
 * baked light, navigation) joins through `addTier`, each tier with its own radius.
 */
export class mapInstance {
    #physics; #entries; #openings; #byId = new Map(); #byRole = new Map(); #bySection = new Map(); #regions = new Map(); #memory = new Map(); #swings = new Map(); #region_size; #tiers = new Map(); #inRange = null; #queue = []; #area = [0, 0]; #areaKeys = null; #bounds = new Map(); #options; #order = 0; #followers = null;
    #stats = { region_loads: 0, region_unloads: 0, created: 0, destroyed: 0 };
    constructor(physics, definition, options = {}) {
        this.#physics = physics; this.map_id = definition.map_id ?? null; this.#options = options;
        const built = buildMapPackets(definition, options);
        shareParts(built.entries);
        this.kind = built.kind; this.spawn = built.spawn; this.#entries = built.entries; this.#openings = built.openings;
        const regions = definition.regions ?? {}, size = regions.size ?? 1024;
        if (!(size > 0)) throw new TypeError('Map region size must be positive');
        this.#region_size = size;
        for (const entry of this.#entries) this.#enter(entry);
        for (const entry of this.#entries) if (entry.region === null) this.#create(entry);
        // The entities tier: the bodies themselves, the one tier every map has.
        this.#tiers.set('entities', { radius: regions.radius ?? 4096, keep: regions.keep ?? size, loaded: new Set(),
            load: key => this.#build(this.#regions.get(key)), release: key => { for (const entry of [...this.#regions.get(key) ?? []]) this.#release(entry, { from: key }); } });
        const [w, h] = definition.size ?? [0, 0];
        this.#area = [w, h];
        this.setFocus(options.focus ?? this.spawn ?? [w / 2, h / 2], { budget_ms: Infinity });
        /** Rooms, their links and who is in which (an empty graph when the map has no rooms). */
        this.rooms = new roomGraph(physics, this, definition, built.door_kinds);
    }
    /** Takes an entry in: under its id, its region (where it was left, if it was moved), its role and its section. */
    #enter(entry) {
        const id = entry.packet.data?.authored_id;
        if (id !== undefined) { if (this.#byId.has(id)) throw new Error(`Duplicate map id: ${id}`); }
        entry.id = id ?? null; entry.entity = null; entry.order = this.#order++;
        const pose = id !== undefined && !slides(entry.packet) ? this.#options.memory?.[id] : null;
        if (pose) this.#memory.set(id, { position: [...pose.position], rotation: pose.rotation ?? 0 });
        entry.region = extentOf(entry.packet) <= this.#region_size ? this.#regionKey(pose?.position ?? entry.packet.position) : null;
        if (entry.region !== null) { if (!this.#regions.has(entry.region)) this.#regions.set(entry.region, []); this.#regions.get(entry.region).push(entry); }
        if (id !== undefined) this.#byId.set(id, entry);
        // Sorted once by role and section, so a lookup walks only its own entries.
        for (const [index, key] of [[this.#byRole, entry.packet.data?.role], [this.#bySection, entry.section]]) {
            let list = index.get(key); if (!list) index.set(key, list = []); list.push(entry);
        }
    }
    #regionKey([x, y]) { return `${Math.floor(x / this.#region_size)},${Math.floor(y / this.#region_size)}`; }
    // A region's bounds, worked out once per key: setFocus measures every region every step, and parsing the key each time cost more than the measuring.
    #regionBounds(key) {
        let b = this.#bounds.get(key);
        if (!b) { const [rx, ry] = key.split(',').map(Number), s = this.#region_size; this.#bounds.set(key, b = Object.freeze({ left: rx * s, top: ry * s, right: (rx + 1) * s, bottom: (ry + 1) * s })); }
        return b;
    }
    /** Builds entries in their authored order, so a region set built at once matches a whole build. */
    #build(entries) { for (const entry of [...entries].sort((a, b) => a.order - b.order)) if (!entry.entity) this.#create(entry); }
    #create(entry) {
        const pose = entry.id !== null ? this.#memory.get(entry.id) : null;
        entry.entity = this.#physics.createEntity(pose ? { ...entry.packet, position: [...pose.position], rotation: pose.rotation } : entry.packet);
        this.#join(entry);
        this.#stats.created++;
    }
    /** The joints the map authored for this entry (a hinged door's hinge), created on its live entity. */
    #join(entry) {
        if (!entry.joints || !entry.entity || this.#physics.getBodyConstraints(entry.entity).length) return;
        for (const joint of entry.joints) this.#physics.createConstraint({ ...structuredClone(joint), body_a: entry.entity });
    }
    /** Moves a streamed entry to the region its body is in now. */
    #rehome(entry, position) {
        const key = this.#regionKey(position); if (entry.region === null || key === entry.region) return;
        const old = this.#regions.get(entry.region); old.splice(old.indexOf(entry), 1); if (!old.length) this.#regions.delete(entry.region);
        if (!this.#regions.has(key)) this.#regions.set(key, []); this.#regions.get(key).push(entry); entry.region = key;
    }
    #release(entry, { from = null } = {}) {
        const e = entry.entity; if (!e) return;
        // (moved on into a region still in reach, it stays, that region now its own: a car driven off the street it was parked on)
        if (from !== null && !e.destroyed && entry.region !== null) {
            this.#rehome(entry, e.position);
            if (entry.region !== from && this.#inRange?.(entry.region)) { this.#tiers.get('entities').loaded.add(entry.region); return; }
        }
        if (entry.id !== null && !e.destroyed && !slides(entry.packet)) { if (moved(e, entry.packet)) this.#memory.set(entry.id, { position: [...e.position], rotation: e.rotation ?? 0 }); else this.#memory.delete(entry.id); }
        if (!e.destroyed) e.destroy();
        entry.entity = null; this.#stats.destroyed++;
    }

    /** The live entity built for an authored id, or null (unloaded region, destroyed). */
    entity(authored_id) { const e = this.#byId.get(authored_id)?.entity; return e && !e.destroyed ? e : null; }
    /**
     * Puts the entry with this authored id at `position` (and `rotation`), built or not: a live entity is moved there at rest,
     * one not built yet is remembered there and built now when that region is in reach (a car called round to whoever called
     * it). Returns the live entity, or null (an unknown id, or a region not loaded).
     */
    move(authored_id, { position, rotation = 0 }) {
        const entry = this.#byId.get(authored_id); if (!entry) return null;
        if (!Array.isArray(position) || position.length !== 2 || !position.every(Number.isFinite) || !Number.isFinite(rotation)) throw new TypeError('move needs a finite [x, y] position and rotation');
        this.#memory.set(authored_id, { position: [...position], rotation });
        this.#rehome(entry, position);
        const e = this.entity(authored_id);
        if (e) { e.updateBody({ position: [...position], rotation, linear_velocity: [0, 0], angular_velocity: 0 }); return e; }
        const loaded = this.#tiers.get('entities').loaded;
        if (entry.region === null || loaded.has(entry.region)) this.#create(entry);
        else if (this.#inRange?.(entry.region)) { loaded.add(entry.region); this.#build(this.#regions.get(entry.region)); }   // (a region in reach not built yet: all of it, as a focus would)
        return this.entity(authored_id);
    }
    /**
     * Adds a placement (as the definition's `placements` are written, with an `authored_id`) to the loaded map: from then on
     * it is one of the map's own, streamed, moved, remembered and saved like the rest. It is built at once when its region
     * is loaded. Returns its live entity, or null while its region is not loaded. An id the map has already is an error.
     * With `part` 'lights' it is one of the definition's lights instead (a lamp brought in with its light).
     */
    place(placement, { part = 'placements' } = {}) {
        if (part !== 'placements' && part !== 'lights') throw new TypeError("place puts down one of 'placements' or 'lights'");
        if (typeof placement?.authored_id !== 'string' || !placement.authored_id) throw new TypeError('place needs a placement with an authored_id');
        if (this.#byId.has(placement.authored_id)) throw new Error(`Duplicate map id: ${placement.authored_id}`);
        const [entry] = buildMapPackets({ map_id: this.map_id, kind: this.kind, [part]: [placement] }, this.#options).entries;
        this.#entries.push(entry); this.#enter(entry);
        if (entry.region === null || this.#tiers.get('entities').loaded.has(entry.region)) this.#create(entry);
        else if (this.#inRange?.(entry.region)) { this.#tiers.get('entities').loaded.add(entry.region); this.#build(this.#regions.get(entry.region)); }
        return this.entity(placement.authored_id);
    }
    /** Whether the map has an entry with this authored id, built or not. */
    has(authored_id) { return this.#byId.has(authored_id); }
    /** Takes the entry with this authored id off the map for good, its entity and its remembered place with it. Returns whether it was there. */
    remove(authored_id) {
        const entry = this.#byId.get(authored_id); if (!entry) return false;
        const drop = (index, key) => { const list = index.get(key), at = list?.indexOf(entry) ?? -1; if (at >= 0) list.splice(at, 1); };
        if (entry.entity && !entry.entity.destroyed) { entry.entity.destroy(); this.#stats.destroyed++; }
        entry.entity = null; this.#entries.splice(this.#entries.indexOf(entry), 1); this.#byId.delete(authored_id); this.#memory.delete(authored_id);
        if (entry.region !== null) drop(this.#regions, entry.region);
        drop(this.#byRole, entry.packet.data?.role); drop(this.#bySection, entry.section);
        return true;
    }
    /**
     * Live entities with this data role ('wall', 'prop', 'lamp', 'door', ...), in build order; with
     * `{section}`, only those built from that part of the definition ('walls', 'placements', 'lights',
     * 'triggers', ...). Entries are sorted by role and section when the map is built, so a lookup walks
     * only its own.
     */
    entities(role, { section } = {}) {
        const list = role !== undefined ? this.#byRole.get(role) : section !== undefined ? this.#bySection.get(section) : this.#entries, out = [];
        if (list) for (const entry of list) if (entry.entity && !entry.entity.destroyed && (section === undefined || entry.section === section)) out.push(entry.entity);
        return out;
    }
    /**
     * Every door, arches included, in authored order: `{door_key, index, type, opening, leaves}`, where
     * `leaves` holds each leaf's live entity (null while unloaded) in kind order. For artists and tools.
     */
    getDoors() { return this.#openings.map(({ leaf_ids, opening, ...door }) => ({ ...door, opening: structuredClone(opening), leaves: leaf_ids.map(id => this.entity(id)) })); }
    /**
     * Asks a door that opens when 'asked' (its kind's `opens`: a lift's) to open, or with `open: false` to shut; its leaves
     * move from the next step (`at_once`: they stand there already, as a lift she has just ridden up in). Returns whether there was such a door here to ask (loaded, by its authored id).
     */
    askDoor(door_key, open = true, { at_once = false } = {}) {
        const door = this.entity(door_key); if (door?.data.role !== 'door' || door.data.opens !== 'asked') return false;
        door.data.asked = !!open;
        if (at_once) for (const id of this.#openings.find(d => d.door_key === door_key).leaf_ids) { const leaf = this.entity(id); if (!leaf || leaf.data.hinged) continue;
            leaf.data.open = !!open; this.#physics.motion.stopBodyMotion(leaf); this.#physics.updateBody(leaf, { position: open ? leaf.data.open_position : leaf.data.closed_position }); }
        return true;
    }
    /** How far open a door stands: 0 shut, 1 wide open (its least open sliding leaf). An arch, or a door not loaded, is null. */
    doorOpenness(door_key) {
        const door = this.#openings.find(d => d.door_key === door_key), leaves = (door?.leaf_ids ?? []).map(id => this.entity(id)).filter(e => e && !e.data.hinged); if (!leaves.length) return null;
        const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        return Math.min(...leaves.map(({ position, data }) => Math.min(1, far(position, data.closed_position) / (far(data.open_position, data.closed_position) || 1))));
    }
    /** Whatever the map placed `with_door` this one takes how far open it stands as its look's `door_open` value (0 to 1), as it changes. */
    #follow(door_key) {
        if (!this.#followers) { this.#followers = new Map(); for (const { packet: { data } } of this.#entries) if (data?.with_door) this.#followers.set(data.with_door, [...(this.#followers.get(data.with_door) ?? []), data.authored_id]); }
        const ids = this.#followers.get(door_key); if (!ids) return;
        const open = Math.round((this.doorOpenness(door_key) ?? 0) * 100) / 100;
        for (const id of ids) { const entity = this.entity(id), look = entity?.get('look'); if (look && look.values?.door_open !== open) entity.set('look', { ...look, values: { ...look.values, door_open: open } }); }
    }
    // Whether a door's hinged leaves just left their frame (true) or fell home (false), else null. Home is within SWING.home
    // radians, ajar is past SWING.ajar, and one that was only nudged (never past SWING.wide) comes home without a word.
    #swing(leaves, key) {
        if (!leaves.length) return null;
        // As its spring brings it home a leaf swings a little through its frame and back: that is not opening again, until it
        // goes further than such a rebound can (SWING.rebound of the swing before) or has come to rest.
        const angle = Math.max(...leaves.map(leaf => Math.abs(leaf.rotation - leaf.data.closed_rotation))), was = this.#swings.get(key) ?? { widest: 0, rebound: 0 };
        if (!was.widest) {
            if (was.rebound && angle < SWING.home && leaves.every(leaf => Math.abs(leaf.angular_velocity) < SWING.home)) this.#swings.delete(key);
            if (angle <= Math.max(SWING.ajar, was.rebound)) return null;
            this.#swings.set(key, { widest: angle, rebound: 0 }); return true;
        }
        if (angle >= SWING.home) { was.widest = Math.max(was.widest, angle); return null; }
        this.#swings.set(key, { widest: 0, rebound: was.widest * SWING.rebound }); return was.widest > SWING.wide ? false : null;
    }
    /** Authored packets, for tools and tests. */
    packets() { return this.#entries.map(e => e.packet); }

    /**
     * Streams the map round its focuses: each a point `[x, y]` or `{position, velocity}` (a moving focus
     * also pulls in what lies `lead` seconds ahead of it). For every tier, regions within its radius of
     * the nearest focus are built, nearest first, and regions past its radius + keep are released
     * (hysteresis, so walking along a border does not thrash). Building stops once `budget_ms` is spent;
     * what is left waits for the next call. `radius` and `keep` override the entities tier's.
     * Returns `{loaded, unloaded, pending}` for this call.
     */
    setFocus(focuses, { radius, keep, budget_ms = 3, lead = 1, now = () => performance.now() } = {}) {
        const points = (Array.isArray(focuses) && typeof focuses[0] === 'number' ? [focuses] : focuses).flatMap(f => {
            const p = Array.isArray(f) ? f : f.position, v = Array.isArray(f) ? null : f.velocity;
            if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) throw new TypeError('A map focus is a point or {position, velocity}');
            return v && (v[0] || v[1]) ? [p, [p[0] + v[0] * lead, p[1] + v[1] * lead]] : [p];
        });
        const distance = key => { const b = this.#regionBounds(key); let d = Infinity;
            for (const [px, py] of points) d = Math.min(d, Math.hypot(Math.max(b.left - px, 0, px - b.right), Math.max(b.top - py, 0, py - b.bottom))); return d; };
        let loaded = 0, unloaded = 0;
        const t0 = now(), work = [], bodies = this.#tiers.get('entities');
        this.#inRange = key => distance(key) <= (radius ?? bodies.radius) + (keep ?? bodies.keep);
        for (const [name, tier] of this.#tiers) {
            const r = name === 'entities' && radius !== undefined ? radius : tier.radius, k = name === 'entities' && keep !== undefined ? keep : tier.keep;
            for (const key of [...tier.loaded]) if (distance(key) > r + k) { tier.loaded.delete(key); tier.release(key, this.#regionBounds(key)); unloaded++; if (name === 'entities') this.#stats.region_unloads++; }
            for (const key of tier.every ? this.#everyKey() : this.#regions.keys()) if (!tier.loaded.has(key) && distance(key) <= r) work.push({ name, tier, key, d: distance(key) });
        }
        work.sort((x, y) => x.d - y.d || (x.name === 'entities' ? -1 : 0) - (y.name === 'entities' ? -1 : 0));
        let done = 0;
        if (budget_ms === Infinity) {            // (all at once: the bodies in authored order, as a whole build)
            this.#build(work.filter(w => w.name === 'entities').flatMap(w => this.#regions.get(w.key)));
            for (const w of work) { if (w.name !== 'entities') w.tier.load(w.key, this.#regionBounds(w.key)); w.tier.loaded.add(w.key); loaded++; if (w.name === 'entities') this.#stats.region_loads++; }
            done = work.length;
        } else for (const w of work) {
            if (done && now() - t0 >= budget_ms) break;
            w.tier.load(w.key, this.#regionBounds(w.key)); w.tier.loaded.add(w.key); loaded++; done++; if (w.name === 'entities') this.#stats.region_loads++;
        }
        return { loaded, unloaded, pending: work.length - done };
    }
    /**
     * Adds per-region work beside the bodies: `load(key, bounds)` when a region comes within `radius` of a
     * focus, `release(key, bounds)` past `radius + keep`. Regions already in reach load on the next setFocus.
     * With `every`, the tier streams every region over the map's size, empty ones too (light spilling onto bare ground).
     */
    addTier(name, { radius, keep = this.#region_size, load, release, every = false }) {
        if (typeof name !== 'string' || !name || this.#tiers.has(name)) throw new TypeError(`A map tier needs a new name (${name})`);
        if (!(radius >= 0) || !(keep >= 0) || typeof load !== 'function' || typeof release !== 'function') throw new TypeError('A map tier needs a radius, a keep, load and release');
        this.#tiers.set(name, { radius, keep, load, release, every: !!every, loaded: new Set() });
        return this;
    }
    get region_size() { return this.#region_size; }
    /** Every region key over the map's size, empty ones included (a tier with `every` streams them all). */
    #everyKey() { if (!this.#areaKeys) { const s = this.#region_size, out = []; for (let x = 0; x < Math.max(1, Math.ceil(this.#area[0] / s)); x++) for (let y = 0; y < Math.max(1, Math.ceil(this.#area[1] / s)); y++) out.push(`${x},${y}`); for (const key of this.#regions.keys()) if (!out.includes(key)) out.push(key); this.#areaKeys = out; } return this.#areaKeys; }
    get loaded_regions() { return [...this.#tiers.get('entities').loaded]; }

    /**
     * The map's work for one fixed step, called by the Lobby's runtime (through the level that owns
     * the map): opens each kinematic door while a body of `include_groups` is within its range, by a
     * timed move of all its sliding leaves (`near_range(door)` gives the range, default 90), then
     * updates room occupancy. A door whose kind `opens` when 'asked' goes by `askDoor` instead of by who is near, and a
     * kind's own `seconds` time its slide. Hinged leaves are only watched: physics swings them and their spring
     * closes them. Returns the doors that began to move, `[{key, open, position}]` (null when none did), a hinged one as it
     * leaves its frame and as it falls home from a real swing: `key` is the
     * door's authored id, `open` which way it went, `position` its opening's centre.
     */
    updateState({ near_range = () => 90, duration = 0.35, easing = 'smooth', include_groups = BODY_GROUP.CHARACTER } = {}) {
        const panels = new Map(); let moved = null;
        for (const leaf of this.entities('door_panel')) panels.set(leaf.data.door_key, [...(panels.get(leaf.data.door_key) ?? []), leaf]);
        for (const door of this.entities('door')) {
            const leaves = [door, ...(panels.get(door.data.authored_id) ?? [])], sliding = leaves.filter(leaf => !leaf.data.hinged);
            const swung = this.#swing(leaves.filter(leaf => leaf.data.hinged), door.data.authored_id);
            if (swung !== null) (moved ??= []).push({ key: door.data.authored_id, open: swung, position: door.data.opening.position });
            if (!sliding.length) continue;
            this.#follow(door.data.authored_id);
            const near = door.data.opens === 'asked' ? !!door.data.asked : this.#physics.peruseNearbyEntities(door.data.trigger_position ?? door, { near_range: near_range(door), include_groups, include_ghosts: false }).length > 0;
            if (near === sliding[0].data.open) continue;
            (moved ??= []).push({ key: door.data.authored_id, open: near, position: door.data.opening.position });
            for (const leaf of sliding) {
                leaf.data.open = near;
                this.#physics.motion.moveBodyTo(leaf, { position: near ? leaf.data.open_position : leaf.data.closed_position, rotation: near ? leaf.data.open_rotation : leaf.data.closed_rotation, duration: leaf.data.slide_seconds ?? duration, easing });
            }
        }
        this.rooms.updateState();
        return moved;
    }

    /**
     * Re-links authored ids to entities after the world was restored from a physics snapshot
     * (regions the snapshot holds count as loaded; the rest build as a focus reaches them), and creates any authored joint the snapshot
     * lacks (a save made before the entry had one). Unmatched entries are left unbuilt.
     */
    reconnect() {
        const live = new Map();
        for (const e of this.#physics.elements.getEntities()) if (e.data?.authored_id !== undefined) live.set(e.data.authored_id, e);
        for (const entry of this.#entries) { entry.entity = entry.id !== null ? live.get(entry.id) ?? null : null; this.#join(entry); }
        const loaded = this.#tiers.get('entities').loaded; loaded.clear();
        for (const [key, entries] of this.#regions) if (entries.some(entry => entry.entity)) loaded.add(key);   // (a region the snapshot held is loaded; the rest build as focus reaches them)
    }

    /** Region memory and loaded regions, as plain data. The loaded regions' bodies save with the physics snapshot. */
    saveState() { return { map_id: this.map_id, rooms: this.rooms.saveState(), memory: Object.fromEntries([...this.#memory].map(([id, pose]) => [id, structuredClone(pose)])), loaded_regions: this.loaded_regions }; }
    loadState(state) {
        this.rooms.loadState(state?.rooms);
        this.#memory = new Map(Object.entries(state?.memory ?? {}).filter(([id]) => this.#byId.has(id) && !slides(this.#byId.get(id).packet)).map(([id, pose]) => [id, structuredClone(pose)]));
        for (const [id, pose] of this.#memory) { const entry = this.#byId.get(id), e = this.entity(id); if (e) e.updateBody({ position: [...pose.position], rotation: pose.rotation }); else if (entry.region !== null) this.#rehome(entry, pose.position); }   // (already built round the spawn: put it where it was left)
        return this;
    }
    getStatistics() { return { ...this.#stats, entries: this.#entries.length, regions: this.#regions.size, loaded_regions: this.#tiers.get('entities').loaded.size, remembered: this.#memory.size }; }

    /** Releases every entity this map built and every tier's regions (region memory is kept for a later instance via saveState). */
    destroy() { this.#inRange = null; for (const tier of this.#tiers.values()) { const keys = [...tier.loaded]; tier.loaded.clear(); for (const key of keys) tier.release(key, this.#regionBounds(key)); } for (const entry of this.#entries) if (entry.entity) this.#release(entry); }
}

/** One active map per physics world. */
export class mapSystem {
    #physics; #current = null;
    constructor(physics) { if (!physics?.createEntity) throw new TypeError('mapSystem requires a physicsSystem'); this.#physics = physics; }
    get current() { return this.#current; }
    /** Replaces the active map. The previous map's entities are released first. */
    load(definition, options = {}) {
        this.unload();
        this.#current = new mapInstance(this.#physics, definition, options);
        return this.#current;
    }
    unload() { this.#current?.destroy(); this.#current = null; }
}
