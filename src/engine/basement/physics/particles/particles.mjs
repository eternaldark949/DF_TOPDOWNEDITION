// ===== LV0 BASEMENT =====
import { number, vector, clone, length, sub, add, rotate, BODY_GROUP } from '../core/values.mjs';
import { particleSystems } from './particle-systems.mjs';
import { constraintRecord, updateConstraint } from '../constraints/constraint.mjs';

/** Particle bodies use the world's ONLY grid and common contact solver. */
export class particlePhysics {
    constructor(world) { this.world = world; this.pools = new Map(); this.chains = new Map(); this.cloths = new Map(); this.cloth_vertices = new Map(); this.owner_cloths = new Map(); this.next_id = 1; this.systems = new particleSystems(world); }
    createParticlePool(packet = {}) {
        const id = this.next_id++, capacity = number(packet.capacity ?? 256, 'capacity', 1, 100000);
        if (!Number.isInteger(capacity)) throw new TypeError('capacity must be integral');
        this.pools.set(id, { capacity, config: clone(packet), particles: new Map() }); return id;
    }
    emitParticles(pool_id, packet = {}) {
        const p = this.pools.get(pool_id); if (!p) throw new Error('Unknown particle pool');
        const count = number(packet.count ?? 1, 'count', 0, p.capacity), ids = [];
        if (!Number.isInteger(count)) throw new TypeError('count must be integral');
        for (let i = 0; i < count && p.particles.size < p.capacity; i++) {
            const cfg = { ...p.config, ...clone(packet) };
            const body = this.world.createBody({ ...cfg, physics_type: cfg.collide ? 'rigid' : 'no_collision', collision_shape: { shape_type: 'circle', radius: cfg.radius ?? 0.5 } });
            p.particles.set(body.body_id, { body, remaining: number(cfg.lifetime ?? 1, 'lifetime', 0) }); ids.push(body.body_id);
        }
        return ids;
    }
    getParticleState(pool_id, results = []) {
        const p = this.pools.get(pool_id); if (!p) throw new Error('Unknown particle pool');
        results.length = 0; for (const v of p.particles.values()) results.push({ ...v.body.getState(), remaining: v.remaining }); return results;
    }
    clearParticles(pool_id) {
        const p = this.pools.get(pool_id); if (!p) return;
        for (const v of p.particles.values()) this.world.removeBody(v.body); p.particles.clear();
    }
    createChain(packet) {
        const points = packet.points?.map(v => vector(v)); if (!points || points.length < 2) throw new TypeError('Chain needs at least two points');
        const anchors = [...(packet.anchors ?? [0])];
        if (anchors.some(i => !Number.isInteger(i) || i < 0 || i >= points.length)) throw new TypeError('Invalid anchor index');
        const id = this.next_id++, constraints = [];
        const bodies = points.map((position, i) => this.world.createBody({ position, mass: packet.mass ?? 1, physics_type: anchors.includes(i) ? 'static' : 'no_collision', linear_damping: packet.damping ?? 3, collision_shape: { shape_type: 'circle', radius: packet.radius ?? 0.2 } }));
        for (let i = 1; i < bodies.length; i++) constraints.push(this.world.createConstraint({ constraint_type: 'distance', body_a: bodies[i - 1], body_b: bodies[i], rest_length: length(sub(points[i], points[i - 1])), stiffness: packet.stiffness ?? 20 }));
        this.chains.set(id, { bodies, constraints, anchors }); return id;
    }
    setChainAnchors(chain_id, positions) {
        const c = this.chains.get(chain_id); if (!c) throw new Error('Unknown chain');
        if (positions.length !== c.anchors.length) throw new TypeError('One position per anchor required');
        positions.forEach((p, i) => c.bodies[c.anchors[i]].setPosition(vector(p)));
    }
    getChainState(chain_id, results = []) {
        const c = this.chains.get(chain_id); if (!c) throw new Error('Unknown chain');
        results.length = 0; for (const b of c.bodies) results.push(b.getState()); return results;
    }
    removeChain(chain_id) {
        const c = this.chains.get(chain_id); if (!c) return;
        for (const v of c.constraints) this.world.removeConstraint(v.constraint_id);
        for (const b of c.bodies) this.world.removeBody(b); this.chains.delete(chain_id);
    }
    createCloth(packet) {
        const points = packet.points?.map(p => vector(p)), edges = clone(packet.edges ?? []), anchors = [...(packet.anchors ?? [])];
        if (!points?.length || points.length > 10000) throw new TypeError('Cloth requires 1..10000 points');
        const index = i => { if (!Number.isInteger(i) || i < 0 || i >= points.length) throw new TypeError('Invalid cloth vertex'); };
        for (const i of anchors) index(i);
        if (new Set(anchors).size !== anchors.length) throw new TypeError('Duplicate cloth anchor');
        if (edges.length > 60000) throw new TypeError('Too many cloth edges');
        for (const edge of edges) { if (!Array.isArray(edge) || edge.length !== 2 || edge[0] === edge[1]) throw new TypeError('Invalid cloth edge'); edge.forEach(index); }
        const anchor_set = new Set(anchors);
        const mass = number(packet.mass ?? 0.1, 'mass', 1e-7), radius = number(packet.radius ?? 0.2, 'radius', 1e-7);
        const stiffness = number(packet.stiffness ?? 30, 'stiffness', 0), damping = number(packet.damping ?? 3, 'damping', 0), wind = vector(packet.wind ?? [0, 0]);
        const settle = number(packet.settle ?? 0, 'settle', 0), slack = packet.slack ?? false, name = packet.name ?? null, joint = packet.joint ?? null, wiggle = readWiggle(packet.wiggle), fall = packet.fall === undefined || packet.fall === null ? null : vector(packet.fall);
        if (typeof slack !== 'boolean') throw new TypeError('Cloth slack must be a boolean');
        const rest = readRest(packet.rest, !!packet.owner);
        if (name !== null && (typeof name !== 'string' || !name)) throw new TypeError('A cloth name is a string');
        const owner = packet.owner ? this.world._record(packet.owner.body ?? packet.owner) : null;
        if (settle && !owner) throw new TypeError('A cloth settles toward its owner: settle needs an owner');
        if (name !== null && owner && this.findCloth(owner.handle, name) !== null) throw new TypeError(`Its owner already has a cloth named ${name}`);
        if (joint !== null && (typeof joint !== 'string' || !owner)) throw new TypeError('A cloth on a joint names a joint of its owner\'s rig');
        const local_points = clone(points), bodies = [], constraints = [], id = this.next_id++;
        // On a joint its points are in that joint's frame (its pose and size this step); otherwise in its owner's.
        const frame = owner ? [...this._jointFrame({ owner_id: owner.id, joint }), ...owner.position] : null, at = p => frame ? place(frame, p, owner.rotation) : p;
        try {
            for (let i = 0; i < points.length; i++) bodies.push(this.world.createBody({
                position: owner ? at(points[i]) : points[i], mass,
                physics_type: anchor_set.has(i) ? 'static' : packet.collide ? 'rigid' : 'no_collision',
                collision_shape: { shape_type: 'circle', radius }, collision_group: BODY_GROUP.PARTICLE,
                collision_mask: packet.collide ? packet.collision_mask ?? (BODY_GROUP.ALL & ~BODY_GROUP.PARTICLE) : 0, query_mask: packet.collide ? BODY_GROUP.ALL : 0, collision_exclusions: owner ? [owner.id] : [],
                axis_lock: { rotation: true }, linear_damping: damping,
            }));
            for (const [a, b] of edges) constraints.push(this.world.createConstraint({ constraint_type: 'distance', body_a: bodies[a], body_b: bodies[b], rest_length: length(sub(at(points[a]), at(points[b]))), stiffness, slack }));
            if (rest && !owner) throw new TypeError('A cloth rests on its owner: rest needs an owner');
            const cloth = { bodies, constraints, anchors, local_points, owner_id: owner?.id ?? null, wind, settle, name, ...(joint !== null ? { joint } : {}), ...(wiggle ? { wiggle } : {}), ...(fall && length(fall) ? { fall } : {}),
                ...(rest ? { rest, still: 0, resting: null } : {}) };
            this.cloths.set(id, cloth); this._indexCloth(id, cloth); return id;
        } catch (error) { for (const c of constraints) this.world.removeConstraint(c); for (const b of bodies) this.world.removeBody(b); throw error; }
    }
    setClothAnchors(cloth_id, positions) {
        const c = this.cloths.get(cloth_id); if (!c) throw new Error('Unknown cloth');
        if (positions.length !== c.anchors.length) throw new TypeError('One position per anchor required');
        const validated = positions.map(p => vector(p));
        this.world._mutate(() => {
            const owner = c.owner_id === null ? null : this.world._record(c.owner_id);
            const frame = owner ? [...this._jointFrame(c), ...owner.position] : null;
            this.#wake(c); validated.forEach((p, i) => { c.local_points[c.anchors[i]] = p; c.bodies[c.anchors[i]].setPosition(owner ? place(frame, p, owner.rotation) : p); });
        });
    }
    setClothWind(cloth_id, wind) {
        const c = this.cloths.get(cloth_id); if (!c) throw new Error('Unknown cloth');
        const value = vector(wind); this.world._mutate(() => { c.wind = value; if (length(value)) this.#wake(c); });
    }
    /** The id of the cloth named `name` that `owner` carries, or null. */
    findCloth(owner, name) {
        const id = this.world._record(owner.body ?? owner).id;
        for (const cloth_id of this.owner_cloths.get(id) ?? []) if (this.cloths.get(cloth_id).name === name) return cloth_id;
        return null;
    }
    /** Each vertex's body state; with `blend` (0..1), where it is drawn between the last two steps. */
    getClothState(cloth_id, results = [], blend = null) {
        const c = this.cloths.get(cloth_id); if (!c) throw new Error('Unknown cloth');
        results.length = 0; for (const b of c.bodies) results.push(blend === null ? b.getState() : b.getRenderState(blend)); return results;
    }
    removeCloth(cloth_id) {
        const c = this.cloths.get(cloth_id); if (!c) return;
        this.world._mutate(() => { this.cloths.delete(cloth_id);
            for (const b of c.bodies) this.cloth_vertices.delete(b.body_id);
            if (c.owner_id !== null) { const list = this.owner_cloths.get(c.owner_id); list?.delete(cloth_id); if (!list?.size) this.owner_cloths.delete(c.owner_id); }
            for (const joint of c.constraints) this.world.removeConstraint(joint); for (const b of c.bodies) if (this.world.fetchBody(b.body_id)) this.world.removeBody(b); this.cloths.delete(cloth_id); });
    }
    /**
     * Its owner was scaled from `previous` to `next` ([x, y, z] world scales): each cloth it carries is the same
     * cloth at the new size, its rest points, where its points lie round the owner now, its threads' lengths and
     * its particles' radius all scaled by the change (x along the owner's facing, y across it).
     */
    _rescale(owner_id, previous, next) {
        const ids = this.owner_cloths.get(owner_id); if (!ids?.size) return;
        const kx = next[0] / previous[0], ky = next[1] / previous[1], k = (kx + ky) / 2, owner = this.world._record(owner_id);
        const local = p => rotate(sub(p, owner.position), -owner.rotation), world = p => add(owner.position, rotate(p, owner.rotation));
        this.world._mutate(() => {
            for (const id of ids) {
                const c = this.cloths.get(id); this.#wake(c); const index = new Map(c.bodies.map((b, i) => [b.body_id, i]));
                if (c.joint === undefined) c.local_points = c.local_points.map(([x, y]) => [x * kx, y * ky]);
                const frame = c.joint === undefined ? null : [...this._jointFrame(c, next), 0, 0], rest = p => frame ? place(frame, p, 0) : p;
                for (const b of c.bodies) {
                    const r = this.world._record(b), [x, y] = local(r.position);
                    r.position = world([x * kx, y * ky]); r.previous_position = [...r.position];
                    const shape = r.config.collision_shape; this.world.updateBody(b, { collision_shape: { ...shape, radius: shape.radius * k } });
                }
                for (const handle of c.constraints) {
                    const joint = this.world.getConstraint(handle.constraint_id); if (!joint) continue;
                    const v = constraintRecord(joint), i = index.get(v.a.id), j = index.get(v.b?.id);
                    if (i !== undefined && j !== undefined) updateConstraint(joint, { rest_length: length(sub(rest(c.local_points[i]), rest(c.local_points[j]))) });
                }
            }
        });
    }
    _indexCloth(id, c) {
        for (const b of c.bodies) this.cloth_vertices.set(b.body_id, id);
        if (c.owner_id !== null) { let set = this.owner_cloths.get(c.owner_id); if (!set) this.owner_cloths.set(c.owner_id, set = new Set()); set.add(id); }
    }
    _bodyRemoved(body_id) {
        this.systems._bodyRemoved(body_id);
        for (const pool of this.pools.values()) pool.particles.delete(body_id);
        const own = this.cloth_vertices.get(body_id); if (own !== undefined) this.removeCloth(own);
        for (const id of [...(this.owner_cloths.get(body_id) ?? [])]) this.removeCloth(id);
    }
    /** Is this cloth resting (carried whole on its owner, its points and threads out of the step)? */
    isClothResting(cloth_id) { const c = this.cloths.get(cloth_id); if (!c) throw new Error('Unknown cloth'); return !!c.resting; }
    _beforeStep(seconds = 0) {
        const time = this.world.simulation_tick * seconds;
        for (const [id, c] of this.cloths) {
            const owner = c.owner_id === null ? null : this.world.fetchBody(c.owner_id);
            if (c.owner_id !== null && !owner) { this.removeCloth(id); continue; }
            if (c.resting) { c.frame = this._jointFrame(c); continue; }
            // Its joint's pose is read once a step, as the rig stands after the last one; its owner moves it within the step.
            c.frame = owner ? this._jointFrame(c) : null;
            // Its rest shape lies where its owner will stand after this step (moving on at its speed), not where it stood
            // before it: a spring toward the old place would leave a cloth a step behind a walking owner.
            const home = c.settle && owner ? this.world._record(owner) : null, ahead = home ? [home.position[0] + home.velocity[0] * seconds, home.position[1] + home.velocity[1] * seconds] : null;
            const frame = home ? [...c.frame, ...ahead] : null, turn = home ? home.rotation + home.angular_velocity * seconds : 0;
            // Wiggling: a push across the cloth's frame, a wave along its vertices (`rate` radians a second, `phase` a vertex).
            const w = c.wiggle, side = w && owner ? rotate(c.frame ? norm([c.frame[2], c.frame[3]]) : [0, 1], this.world._record(owner).rotation) : w ? [0, 1] : null;
            // Falling: a steady pull, per second squared, the way its owner faces (or the world's way without one), so a
            // cloth no other force holds up comes to lie that way: hair down its owner's back.
            const fall = c.fall ? owner ? rotate(c.fall, this.world._record(owner).rotation) : c.fall : null;
            for (const [i, b] of c.bodies.entries()) {
                const r = this.world._record(b);
                if (r.config.physics_type === 'static') continue;
                r.force = add(r.force, c.wind);
                if (fall) r.force = add(r.force, [fall[0] * r.config.mass, fall[1] * r.config.mass]);
                // Settling: each free point is pulled back toward where it lies on its owner at rest, as a spring of
                // `settle` per second squared, so a train fans out again behind someone who stops.
                if (home) { const [x, y] = place(frame, c.local_points[i], turn), k = c.settle * r.config.mass; r.force = add(r.force, [(x - r.position[0]) * k, (y - r.position[1]) * k]); }
                if (w) { const f = w.force * r.config.mass * Math.sin(time * w.rate + i * w.phase); r.force = add(r.force, [side[0] * f, side[1] * f]); }
                if (length(c.wind) || w) { r.sleeping = false; r.sleep_time = 0; }
            }
        }
    }
    /**
     * Where a cloth's points lie on its owner: [a, b, c, d] taking a point of its frame into its owner's (unturned)
     * frame: its joint's pose in the owner's rig at the owner's size, or none for a cloth on the owner itself.
     */
    _jointFrame(c, scale = null) {
        if (c.joint === undefined || c.joint === null) return [1, 0, 0, 1, 0, 0];
        const rig = this.world.rigs.getRig(this.world._record(c.owner_id).handle);
        if (!rig) throw new TypeError(`A cloth on joint ${c.joint} needs a rig on its owner`);
        const m = rig.getJoint(c.joint).matrix, [sx, sy] = scale ?? this.world.elements.fetchEntity(c.owner_id)?.world_scale ?? [1, 1];
        return [m[0] * sx, m[1] * sy, m[2] * sx, m[3] * sy, m[4] * sx, m[5] * sy];
    }
    _syncAnchors() {
        const tick = this.world.simulation_tick;
        for (const c of this.cloths.values()) {
            const owner = c.owner_id === null ? null : this.world.fetchBody(c.owner_id);
            if (owner && c.resting) {
                // A resting cloth is carried whole: each point keeps its place on its joint, once a step.
                if (c.placed_tick === tick) continue; c.placed_tick = tick;
                // Its last pose is where its owner's last pose held it, so it blends with its owner and a teleport draws no stretch.
                const r = this.world._record(owner), joint = c.frame ?? this._jointFrame(c), frame = [...joint, ...r.position], before = [...joint, ...r.previous_position];
                // How far its anchors were carried (a teleport too) still counts as their motion when it decides to wake.
                c.carried = 0;
                c.bodies.forEach((b, i) => { const v = this.world._record(b), next = place(frame, c.resting[i], r.rotation);
                    if (c.anchors.includes(i)) c.carried = Math.max(c.carried, Math.hypot(next[0] - v.position[0], next[1] - v.position[1]));
                    v.previous_position = place(before, c.resting[i], r.previous_rotation); v.position = next; });
            } else if (owner) {
                const r = this.world._record(owner), frame = [...(c.frame ?? this._jointFrame(c)), ...r.position];
                // Anchor updates are internal to the engine step, before constraint solving.
                for (const i of c.anchors) {
                    const anchor = this.world._record(c.bodies[i]);
                    if (anchor.anchor_tick !== this.world.simulation_tick) { anchor.previous_position = [...anchor.position]; anchor.previous_rotation = anchor.rotation; anchor.anchor_tick = this.world.simulation_tick; }
                    const next = place(frame, c.local_points[i], r.rotation);
                    if (anchor.position[0] === next[0] && anchor.position[1] === next[1]) continue;
                    anchor.position = next;
                    this.world._syncBody(anchor.handle);
                }
            }
        }
    }
    _update(dt) {
        this.systems._update(dt);
        for (const c of this.cloths.values()) if (c.rest) this.#restOrWake(c, dt);
        for (const p of this.pools.values()) for (const [id, v] of p.particles) {
            v.remaining -= dt;
            if (v.remaining <= 0) { this.world.removeBody(v.body); p.particles.delete(id); }
        }
    }
    /**
     * After a step: a cloth whose owner, anchors and points have all been slower than its rest `speed` for `delay`
     * seconds, or whose owner's rig is plain (out of view, or past the rigs' detail radius), rests; a resting one wakes when its owner or anchors move
     * faster than that again (in view), or when wind, a new anchor or a new size reaches it.
     */
    #restOrWake(c, dt) {
        const owner = this.world.fetchBody(c.owner_id); if (!owner) return;
        const o = this.world._record(owner), { speed, delay } = c.rest, fast = v => v[0] * v[0] + v[1] * v[1] > speed * speed;
        const away = this.world.rigs.isPlain(owner), calm = !length(c.wind) && !c.wiggle;
        const moved = i => { const a = this.world._record(c.bodies[i]); return fast([(a.position[0] - a.previous_position[0]) / dt, (a.position[1] - a.previous_position[1]) / dt]); };
        const stirring = fast(o.velocity) || Math.abs(o.angular_velocity) * c.rest.reach > speed || (c.resting ? (c.carried ?? 0) / dt > speed : c.anchors.some(moved));
        // Something struck a resting point (its velocity changed while it rested), or its owner moves.
        if (c.resting) { if (c.bodies.some(b => { const v = this.world._record(b).velocity; return v[0] || v[1]; }) || (!away && (!calm || stirring))) this.#wake(c); return; }
        if (!calm && !away) { c.still = 0; return; }
        c.still = stirring || c.bodies.some(b => { const v = this.world._record(b); return v.config.physics_type !== 'static' && fast(v.velocity); }) ? 0 : c.still + dt;
        if (!away && c.still < delay) return;
        // Each point's place in its joint's frame, as it hangs now.
        const m = [...(c.frame ?? this._jointFrame(c)), ...o.position], det = m[0] * m[3] - m[1] * m[2];
        if (Math.abs(det) < 1e-12) return;
        c.resting = c.bodies.map(b => { const [x, y] = rotate(sub(this.world._record(b).position, [m[6], m[7]]), -o.rotation), u = x - m[4], w = y - m[5];
            return [(m[3] * u - m[2] * w) / det, (m[0] * w - m[1] * u) / det]; });
        c.placed_tick = this.world.simulation_tick; c.carried = 0;
        for (const b of c.bodies) this.world.updateBody(b, { active: false, ...(this.world._record(b).config.physics_type === 'static' ? {} : { linear_velocity: [0, 0] }) });
    }
    #wake(c) {
        if (!c?.resting) return; c.resting = null; c.still = 0;
        for (const b of c.bodies) if (this.world.fetchBody(b.body_id)) this.world.updateBody(b, { active: true });
    }
    _clear() { this.systems._clear(); this.pools.clear(); this.chains.clear(); this.cloths.clear(); this.cloth_vertices.clear(); this.owner_cloths.clear(); this.next_id = 1; }
    _saveState() {
        return { next_id: this.next_id,
            cloths: [...this.cloths].map(([id, c]) => ({ id, ...clone({ ...c, frame: undefined, bodies: c.bodies.map(b => b.body_id), constraints: c.constraints.map(v => v.constraint_id) }) })),
            pools: [...this.pools].map(([id, p]) => ({ id, capacity: p.capacity, config: clone(p.config), particles: [...p.particles].map(([body_id, v]) => ({ body_id, remaining: v.remaining })) })),
            chains: [...this.chains].map(([id, c]) => ({ id, bodies: c.bodies.map(b => b.body_id), constraints: c.constraints.map(v => v.constraint_id), anchors: [...c.anchors] })) };
    }
    _loadState(packet) {
        if (!packet) return;
        this.next_id = number(packet.next_id, 'particle next_id', 1);
        for (const p of packet.pools) this.pools.set(p.id, { capacity: number(p.capacity, 'capacity', 1), config: clone(p.config), particles: new Map(p.particles.map(v => {
            const body = this.world.fetchBody(v.body_id); if (!body) throw new TypeError('Missing particle body');
            return [v.body_id, { body, remaining: number(v.remaining, 'remaining') }];
        })) });
        for (const c of packet.cloths ?? []) {
            const bodies = c.bodies.map(id => { const b = this.world.fetchBody(id); if (!b) throw new TypeError('Missing cloth body'); return b; });
            if (c.owner_id !== null) this.world._record(c.owner_id);
            if (c.anchors.some(i => !Number.isInteger(i) || !bodies[i])) throw new TypeError('Invalid cloth anchor');
            const cloth = { ...clone(c), wind: vector(c.wind), bodies, constraints: c.constraints.map(constraint_id => ({ constraint_id })) };
            this.cloths.set(c.id, cloth); this._indexCloth(c.id, cloth);
        }
        for (const c of packet.chains) this.chains.set(c.id, { bodies: c.bodies.map(id => { const body = this.world.fetchBody(id); if (!body) throw new TypeError('Missing chain body'); return body; }),
            constraints: c.constraints.map(constraint_id => ({ constraint_id })), anchors: [...c.anchors] });
    }
}

/** A point of a cloth's frame in the world: through [a, b, c, d, e, f] (its joint, then its owner's place), turned by the owner. */
function place(m, [x, y], turn) {
    const [px, py] = rotate([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], turn);
    return [px + m[6], py + m[7]];
}
/**
 * A cloth's `rest`: false, or `{speed, delay, reach}` (units a second; seconds; units). An owned cloth rests by default. A resting
 * cloth is out of the step: nothing pushes it until its owner wakes it.
 * `reach` is how far from its owner's middle a turn is felt: a turn of `speed / reach` radians a second stirs it.
 */
function readRest(v, fallback) {
    if (v === undefined || v === null) v = fallback;
    if (v === false) return null; if (v === true) v = {};
    if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => !['speed', 'delay', 'reach'].includes(k))) throw new TypeError('A cloth rest is false or {speed, delay, reach}');
    return { speed: number(v.speed ?? 1, 'rest speed', 1e-6), delay: number(v.delay ?? 0.5, 'rest delay', 0), reach: number(v.reach ?? 10, 'rest reach', 0) };
}
function norm([x, y]) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
/** A cloth's `wiggle`: `{force, rate?, phase?}` (force per unit mass, radians a second, radians a vertex), or none. */
function readWiggle(w) {
    if (w === undefined || w === null) return null;
    if (typeof w !== 'object' || Array.isArray(w) || Object.keys(w).some(k => !['force', 'rate', 'phase'].includes(k))) throw new TypeError('A cloth wiggle is {force, rate, phase}');
    return { force: number(w.force, 'wiggle force', 0), rate: number(w.rate ?? 5, 'wiggle rate', 0), phase: number(w.phase ?? 0.9, 'wiggle phase') };
}
