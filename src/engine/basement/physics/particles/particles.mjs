// ===== LV0 BASEMENT =====
import { number, vector, clone, length, sub, add, rotate, BODY_GROUP, EPS } from '../core/values.mjs';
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
        const frame = owner ? [...this._jointFrame({ owner_id: owner.id, joint }, null, false, owner), ...owner.position] : null, at = p => frame ? place(frame, p, owner.rotation) : p;
        if (rest && !owner) throw new TypeError('A cloth rests on its owner: rest needs an owner');
        // A cloth that collides with nothing is plain numbers: its points and threads are moved here, by the same sums
        // the world would use for a free body and a distance joint, but none of them is a body in the world's grid,
        // contact pass or moving list. Under a vertical pull (gravity[2]) its points would need the world's falling, so
        // there it stays bodies.
        if (!packet.collide && !this.world.config.gravity[2]) {
            const n = points.length, x = new Float64Array(2 * n), pins = new Uint8Array(n), threads = new Int32Array(2 * edges.length), lengths = new Float64Array(edges.length);
            points.forEach((p, i) => { const [px, py] = owner ? at(p) : p; x[2 * i] = px; x[2 * i + 1] = py; });
            for (const i of anchors) pins[i] = 1;
            edges.forEach(([a, b], k) => { threads[2 * k] = a; threads[2 * k + 1] = b; lengths[k] = length(sub(at(points[a]), at(points[b]))); });
            const pts = { x, p: Float64Array.from(x), v: new Float64Array(2 * n), f: new Float64Array(2 * n), pins, asleep: new Uint8Array(n), sleep_time: new Float64Array(n),
                threads, lengths, mass, inverse: 1 / mass, damping, stiffness, slack };
            const cloth = { pts, bodies, constraints, anchors, local_points, owner_id: owner?.id ?? null, wind, settle, name, ...(joint !== null ? { joint } : {}), ...(wiggle ? { wiggle } : {}), ...(fall && length(fall) ? { fall } : {}),
                ...(rest ? { rest, still: 0, resting: null } : {}) };
            this.cloths.set(id, cloth); this._indexCloth(id, cloth); return id;
        }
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
            this.#wake(c); validated.forEach((p, i) => { c.local_points[c.anchors[i]] = p; const at = owner ? place(frame, p, owner.rotation) : p;
                if (c.pts) { c.pts.x[2 * c.anchors[i]] = at[0]; c.pts.x[2 * c.anchors[i] + 1] = at[1]; } else c.bodies[c.anchors[i]].setPosition(at); });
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
        results.length = 0;
        if (c.pts) { const { x, p, v, pins, asleep } = c.pts;
            for (let i = 0; i < c.local_points.length; i++) results.push(blend === null
                ? { vertex: i, position: [x[2 * i], x[2 * i + 1]], linear_velocity: [v[2 * i], v[2 * i + 1]], physics_type: pins[i] ? 'static' : 'no_collision', sleeping: !!asleep[i], active: !c.resting }
                : { vertex: i, position: [p[2 * i] + (x[2 * i] - p[2 * i]) * blend, p[2 * i + 1] + (x[2 * i + 1] - p[2 * i + 1]) * blend] });
            return results; }
        for (const b of c.bodies) results.push(blend === null ? b.getState() : b.getRenderState(blend)); return results;
    }
    /** Just where each vertex is drawn, between the last two steps (`blend` 0..1): what a drawing reads, with no state copied. */
    getClothPoints(cloth_id, blend = 1, results = []) {
        const c = this.cloths.get(cloth_id); if (!c) throw new Error('Unknown cloth');
        results.length = 0;
        if (c.pts) { const { x, p } = c.pts; for (let i = 0; i < c.local_points.length; i++) results.push([p[2 * i] + (x[2 * i] - p[2 * i]) * blend, p[2 * i + 1] + (x[2 * i + 1] - p[2 * i + 1]) * blend]); return results; }
        for (const b of c.bodies) results.push(b.getRenderState(blend).position); return results;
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
    _rescale(owner_id, previous, next, record = null) {
        const ids = this.owner_cloths.get(owner_id); if (!ids?.size) return;
        const kx = next[0] / previous[0], ky = next[1] / previous[1], k = (kx + ky) / 2, owner = record ?? this.world._record(owner_id);
        const local = p => rotate(sub(p, owner.position), -owner.rotation), world = p => add(owner.position, rotate(p, owner.rotation));
        this.world._mutate(() => {
            for (const id of ids) {
                const c = this.cloths.get(id); this.#wake(c); const index = new Map(c.bodies.map((b, i) => [b.body_id, i]));
                if (c.joint === undefined) c.local_points = c.local_points.map(([x, y]) => [x * kx, y * ky]);
                const frame = c.joint === undefined ? null : [...this._jointFrame(c, next, false, owner), 0, 0], rest = p => frame ? place(frame, p, 0) : p;
                if (c.pts) {
                    const { x, p, threads, lengths } = c.pts;
                    for (let i = 0; i < c.local_points.length; i++) { const [lx, ly] = local([x[2 * i], x[2 * i + 1]]), [wx, wy] = world([lx * kx, ly * ky]); x[2 * i] = p[2 * i] = wx; x[2 * i + 1] = p[2 * i + 1] = wy; }
                    for (let k = 0; k < lengths.length; k++) lengths[k] = length(sub(rest(c.local_points[threads[2 * k]]), rest(c.local_points[threads[2 * k + 1]])));
                    continue;
                }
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
    /**
     * `r` was put somewhere else at once (the world's `#bringAlong`): the cloth and hair it wears, and what is mounted on it
     * wears, go with it as they hang (`moved` takes an old place to its new one), moving only as it now moves.
     */
    _bringAlong(r, moved) {
        for (const c of this.cloths.values()) {
            const owner = c.owner_id === null ? null : this.world.fetchBody(c.owner_id);
            if (!owner || !this.world._ridesOn(this.world._record(owner), r)) continue;
            if (c.pts) {
                const { x, p, v, pins } = c.pts;
                for (let i = 0; i < pins.length; i++) {
                    const at = moved([x[2 * i], x[2 * i + 1]]); x[2 * i] = p[2 * i] = at[0]; x[2 * i + 1] = p[2 * i + 1] = at[1];
                    if (!pins[i]) { v[2 * i] = c.resting ? 0 : r.velocity[0]; v[2 * i + 1] = c.resting ? 0 : r.velocity[1]; }
                }
                continue;
            }
            for (const b of c.bodies) {
                const q = this.world._record(b); q.position = moved(q.position); q.previous_position = [...q.position];
                if (q.config.physics_type !== 'static') q.velocity = c.resting ? [0, 0] : [...r.velocity];
                this.world._syncBody(b);
            }
        }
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
            // (a resting cloth is carried whole: the pose its rig was last worked out in is near enough, and asking for a
            // newer one would work out a far figure's pose every step)
            if (c.resting) { c.frame = this._jointFrame(c, null, true); continue; }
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
            if (c.pts) { this.#pushPoints(c, seconds, time, home ? frame : null, turn, w, side, fall); continue; }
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
    _jointFrame(c, scale = null, posed = false, owner = null) {
        if (c.joint === undefined || c.joint === null) return [1, 0, 0, 1, 0, 0];
        // (`owner`, its record, when it is at hand: a body made while the world hands out its events joins the world
        // only after them, so its id finds nothing yet, though the body it is and its rig are already there)
        const rig = this.world.rigs.getRig((owner ?? this.world._record(c.owner_id)).handle);
        if (!rig) throw new TypeError(`A cloth on joint ${c.joint} needs a rig on its owner`);
        const m = (posed ? rig._posedJoint(c.joint) : rig.getJoint(c.joint)).matrix, [sx, sy] = scale ?? this.world.elements.fetchEntity(c.owner_id)?.world_scale ?? [1, 1];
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
                if (c.pts) {
                    const { x, p, pins } = c.pts;
                    c.resting.forEach((at, i) => { const next = place(frame, at, r.rotation);
                        if (pins[i]) c.carried = Math.max(c.carried, Math.hypot(next[0] - x[2 * i], next[1] - x[2 * i + 1]));
                        const last = place(before, at, r.previous_rotation); p[2 * i] = last[0]; p[2 * i + 1] = last[1]; x[2 * i] = next[0]; x[2 * i + 1] = next[1]; });
                    continue;
                }
                c.bodies.forEach((b, i) => { const v = this.world._record(b), next = place(frame, c.resting[i], r.rotation);
                    if (c.anchors.includes(i)) c.carried = Math.max(c.carried, Math.hypot(next[0] - v.position[0], next[1] - v.position[1]));
                    v.previous_position = place(before, c.resting[i], r.previous_rotation); v.position = next; });
            } else if (owner) {
                const r = this.world._record(owner), frame = [...(c.frame ?? this._jointFrame(c)), ...r.position];
                if (c.pts) { const x = c.pts.x; for (const i of c.anchors) { const [ax, ay] = place(frame, c.local_points[i], r.rotation); x[2 * i] = ax; x[2 * i + 1] = ay; } continue; }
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
        for (const c of this.cloths.values()) if (c.pts && !c.resting) this.#sleepPoints(c, dt);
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
        const moved = c.pts ? i => { const { x, p } = c.pts; return fast([(x[2 * i] - p[2 * i]) / dt, (x[2 * i + 1] - p[2 * i + 1]) / dt]); }
            : i => { const a = this.world._record(c.bodies[i]); return fast([(a.position[0] - a.previous_position[0]) / dt, (a.position[1] - a.previous_position[1]) / dt]); };
        const stirring = fast(o.velocity) || Math.abs(o.angular_velocity) * c.rest.reach > speed || (c.resting ? (c.carried ?? 0) / dt > speed : c.anchors.some(moved));
        // Something struck a resting point (its velocity changed while it rested), or its owner moves.
        // (Plain points have no body for anything to strike.)
        if (c.resting) { if (c.bodies.some(b => { const v = this.world._record(b).velocity; return v[0] || v[1]; }) || (!away && (!calm || stirring))) this.#wake(c); return; }
        if (!calm && !away) { c.still = 0; return; }
        const moving = c.pts ? () => { const { v, pins } = c.pts; for (let i = 0; i < pins.length; i++) if (!pins[i] && fast([v[2 * i], v[2 * i + 1]])) return true; return false; }
            : () => c.bodies.some(b => { const v = this.world._record(b); return v.config.physics_type !== 'static' && fast(v.velocity); });
        c.still = stirring || moving() ? 0 : c.still + dt;
        if (!away && c.still < delay) return;
        // Each point's place in its joint's frame, as it hangs now.
        const m = [...(c.frame ?? this._jointFrame(c)), ...o.position], det = m[0] * m[3] - m[1] * m[2];
        if (Math.abs(det) < 1e-12) return;
        const local = position => { const [x, y] = rotate(sub(position, [m[6], m[7]]), -o.rotation), u = x - m[4], w = y - m[5];
            return [(m[3] * u - m[2] * w) / det, (m[0] * w - m[1] * u) / det]; };
        if (c.pts) {
            const { x, v, pins, asleep } = c.pts;
            c.resting = c.local_points.map((_, i) => local([x[2 * i], x[2 * i + 1]]));
            c.placed_tick = this.world.simulation_tick; c.carried = 0;
            for (let i = 0; i < pins.length; i++) { asleep[i] = 0; if (!pins[i]) v[2 * i] = v[2 * i + 1] = 0; }
            return;
        }
        c.resting = c.bodies.map(b => local(this.world._record(b).position));
        c.placed_tick = this.world.simulation_tick; c.carried = 0;
        for (const b of c.bodies) this.world.updateBody(b, { active: false, ...(this.world._record(b).config.physics_type === 'static' ? {} : { linear_velocity: [0, 0] }) });
    }
    /**
     * A plain cloth's step before the joints, as the world steps a free body: last place kept for the blend, its
     * forces (wind, fall, settling, wiggle) added, then (unless asleep) the velocity they give, gravity, damping, and
     * the move. Its anchors are placed after its owner moves (_syncAnchors).
     */
    #pushPoints(c, dt, time, frame, turn, w, side, fall) {
        const { x, p, v, f, pins, asleep, sleep_time, mass, inverse, damping } = c.pts, wind = c.wind, stirred = !!(length(wind) || w);
        const g = this.world.config.gravity, gx = g[0] * mass * dt * inverse, gy = g[1] * mass * dt * inverse, keep = Math.exp(-damping * dt);
        p.set(x);
        for (let i = 0, n = pins.length; i < n; i++) {
            if (pins[i]) continue;
            const ix = 2 * i, iy = ix + 1;
            let fx = f[ix] + wind[0], fy = f[iy] + wind[1];
            if (fall) { fx += fall[0] * mass; fy += fall[1] * mass; }
            if (frame) { const [tx, ty] = place(frame, c.local_points[i], turn), k = c.settle * mass; fx += (tx - x[ix]) * k; fy += (ty - x[iy]) * k; }
            if (w) { const push = w.force * mass * Math.sin(time * w.rate + i * w.phase); fx += side[0] * push; fy += side[1] * push; }
            if (stirred) { asleep[i] = 0; sleep_time[i] = 0; }
            // Asleep, its push waits, as on a sleeping body.
            if (asleep[i]) { f[ix] = fx; f[iy] = fy; continue; }
            let vx = v[ix], vy = v[iy];
            if (fx || fy) { vx += fx * dt * inverse; vy += fy * dt * inverse; sleep_time[i] = 0; }
            if (g[0] || g[1]) { vx += gx; vy += gy; sleep_time[i] = 0; }
            if (damping && (vx || vy)) { vx *= keep; vy *= keep; }
            f[ix] = f[iy] = 0; v[ix] = vx; v[iy] = vy;
            if (vx || vy) { x[ix] += vx * dt; x[iy] += vy * dt; }
        }
    }
    /**
     * One pass of every awake plain cloth's threads, `dt` a solver iteration: the world's distance joint between two
     * points (its stiffness, slack and the joint's damping of 4), anchors fixed. Run once an iteration, after the
     * anchors are placed. Returns whether any cloth was solved.
     */
    _solveCloths(dt) {
        let any = false;
        for (const c of this.cloths.values()) {
            if (!c.pts || c.resting) continue;
            any = true;
            const { x, v, pins, asleep, sleep_time, threads, lengths, inverse, stiffness, slack } = c.pts, give = Math.min(0.2 / dt, stiffness), soften = Math.min(1, 4 * dt);
            for (let k = 0, m = lengths.length; k < m; k++) {
                const a = threads[2 * k], b = threads[2 * k + 1], ax = 2 * a, bx = 2 * b;
                let dx = x[bx] - x[ax], dy = x[bx + 1] - x[ax + 1];
                const distance = Math.hypot(dx, dy);
                if (distance > EPS) { dx /= distance; dy /= distance; } else { dx = 1; dy = 0; }
                const error = distance - lengths[k];
                if (slack && error <= 0) continue;
                const ia = pins[a] ? 0 : inverse, ib = pins[b] ? 0 : inverse, den = ia + ib;
                if (den <= EPS) continue;
                const vax = v[ax], vay = v[ax + 1], vbx = v[bx], vby = v[bx + 1];
                const relative = (vbx - vax) * dx + (vby - vay) * dy, impulse = (error * give + relative * soften) / den;
                if (!pins[a]) { v[ax] = vax + dx * impulse * ia; v[ax + 1] = vay + dy * impulse * ia; asleep[a] = 0; sleep_time[a] = 0; }
                if (!pins[b]) { v[bx] = vbx - dx * impulse * ib; v[bx + 1] = vby - dy * impulse * ib; asleep[b] = 0; sleep_time[b] = 0; }
                const correction = error * 0.5 / den;
                x[ax] += dx * correction * ia; x[ax + 1] += dy * correction * ia;
                x[bx] -= dx * correction * ib; x[bx + 1] -= dy * correction * ib;
            }
        }
        return any;
    }
    /** After the joints, as the world does for a body: a point slower than its sleep speed for its sleep delay sleeps. */
    #sleepPoints(c, dt) {
        const { v, pins, asleep, sleep_time } = c.pts, { sleep_speed, sleep_delay } = this.world.config;
        for (let i = 0, n = pins.length; i < n; i++) {
            if (pins[i]) continue;
            if (Math.hypot(v[2 * i], v[2 * i + 1]) < sleep_speed) {
                sleep_time[i] += dt;
                if (sleep_time[i] >= sleep_delay) { asleep[i] = 1; v[2 * i] = v[2 * i + 1] = 0; }
            } else sleep_time[i] = 0;
        }
    }
    #wake(c) {
        if (!c?.resting) return; c.resting = null; c.still = 0;
        if (c.pts) { c.pts.asleep.fill(0); return; }
        for (const b of c.bodies) if (this.world.fetchBody(b.body_id)) this.world.updateBody(b, { active: true });
    }
    _clear() { this.systems._clear(); this.pools.clear(); this.chains.clear(); this.cloths.clear(); this.cloth_vertices.clear(); this.owner_cloths.clear(); this.next_id = 1; }
    _saveState() {
        return { next_id: this.next_id,
            cloths: [...this.cloths].map(([id, c]) => ({ id, ...clone({ ...c, frame: undefined, bodies: c.bodies.map(b => b.body_id), constraints: c.constraints.map(v => v.constraint_id),
                ...(c.pts ? { pts: Object.fromEntries(Object.entries(c.pts).map(([k, v]) => [k, ArrayBuffer.isView(v) ? [...v] : v])) } : {}) }) })),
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
        const ARRAYS = { x: Float64Array, p: Float64Array, v: Float64Array, f: Float64Array, pins: Uint8Array, asleep: Uint8Array, sleep_time: Float64Array, threads: Int32Array, lengths: Float64Array };
        for (const c of packet.cloths ?? []) {
            if (c.pts) {
                const n = c.local_points?.length ?? 0, pts = { ...c.pts };
                for (const [k, Type] of Object.entries(ARRAYS)) { if (!Array.isArray(pts[k]) || pts[k].some(v => !Number.isFinite(v))) throw new TypeError(`Invalid cloth ${k}`); pts[k] = Type.from(pts[k]); }
                if (pts.x.length !== 2 * n || pts.lengths.length * 2 !== pts.threads.length || [...pts.threads].some(i => i < 0 || i >= n) || c.anchors.some(i => !Number.isInteger(i) || i < 0 || i >= n)) throw new TypeError('Invalid cloth points');
                if (c.owner_id !== null) this.world._record(c.owner_id);
                const cloth = { ...clone({ ...c, pts: undefined }), wind: vector(c.wind), bodies: [], constraints: [], pts };
                delete cloth.id; this.cloths.set(c.id, cloth); this._indexCloth(c.id, cloth); continue;
            }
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
