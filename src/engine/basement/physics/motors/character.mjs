// ===== LV0 BASEMENT =====
import { massProperties, ownInertia, changeAngularSpeed } from '../core/mass.mjs';
import { bodyRecord, changeVelocity, inverseInertia } from '../core/state.mjs';
import { EPS, vector, number, length, sub, scale, add, unit, clamp, angleDelta, clone } from '../core/values.mjs';
import { shapeReach } from '../collision/shape.mjs';
import { referencePosition, referenceBody } from '../spatial/queries.mjs';

const equalData=(a,b)=>a===b||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,i)=>equalData(value,b[i]))||!!a&&!!b&&Object.getPrototypeOf(a)===Object.prototype&&Object.getPrototypeOf(b)===Object.prototype&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>equalData(a[key],b[key]));
const sameRequest=(prior,mode,target,options)=>prior?.mode===mode&&(prior.target===target||Array.isArray(target)&&equalData(prior.target,target))&&Object.keys(prior).length===Object.keys(options).length+2&&Object.keys(options).every(key=>equalData(prior[key],options[key]));

export class characterMotor {
    constructor(body, config = {}) {
        this.body = body;
        this.config = { max_speed: 180, acceleration: 900, braking: 1200, arrival_distance: 2, physical_turning: false, turn_speed: 12, turn_acceleration: 80, knock_damping: 6.3, knock_max_speed: 2400, ...clone(config) };
        for (const k of ['max_speed', 'acceleration', 'braking', 'arrival_distance', 'turn_speed', 'turn_acceleration', 'knock_damping', 'knock_max_speed']) number(this.config[k], k, 0);
        if (typeof this.config.physical_turning !== 'boolean') throw new TypeError('physical_turning must be boolean');
        this.suspended_for = 0; this.intent = null; this.path = null; this.replan = 0; this.facing = null;
        this.knocked = [0, 0]; this.carried = [0, 0];   // (a knock's velocity still to carry, and what of it the body moved with last step)
    }
    /**
     * A knock: `velocity` (units a second) the body is carried along beside its own walking, easing off by
     * `knock_damping` a second (a hit's shove, which the motor's own steering would otherwise brake away at once).
     * Knocks add up to `knock_max_speed`; a wall or a stop that takes the carried speed off ends it.
     */
    knock(velocity) {
        const v = vector(velocity);
        return this._request(() => { const k = add(this.knocked, v), n = length(k), cap = this.config.knock_max_speed; this.knocked = n > cap ? scale(k, cap / n) : k; });
    }
    /** The knock's velocity still to carry: `[x, y]`. */
    getKnock() { return [...this.knocked]; }
    /** Takes last step's carried knock off the body's velocity (less what a wall or a stop already took), and ends a knock that was stopped. */
    #unknock(r) {
        const n = length(this.carried); if (!(n > EPS)) return;
        const u = scale(this.carried, 1 / n), along = r.velocity[0] * u[0] + r.velocity[1] * u[1], kept = Math.max(0, Math.min(n, along));
        if (kept) changeVelocity(r, scale(u, -kept * massProperties(r).mass));
        if (kept < n * .5) this.knocked = [0, 0];
        this.carried = [0, 0];
    }
    /** Puts this step's knock on the body's velocity and eases it off. */
    #carry(r, dt) {
        const n = length(this.knocked); if (!(n > EPS)) return;
        if (r.parent_mount || n < 6) { this.knocked = [0, 0]; return; }
        this.carried = [...this.knocked];
        changeVelocity(r, scale(this.carried, massProperties(r).mass));
        this.knocked = scale(this.knocked, Math.exp(-this.config.knock_damping * dt));
    }
    _request(fn) { const r = bodyRecord(this.body); r.world._mutate(() => { r.sleeping = false; r.sleep_time = 0; fn(); }); return this; }
    setMovement(direction, options = {}) { const v = direction===undefined?bodyRecord(this.body).world.resolveAim(this.body,{angle:options.angle}).direction:vector(direction); if (options.speed !== undefined) number(options.speed, 'speed', 0); if(options.acceleration!==undefined)number(options.acceleration,'acceleration',0);if(options.turn_speed!==undefined)number(options.turn_speed,'turn_speed',0); return this._request(() => { this.intent = { ...clone(options), mode: 'direction', direction: v }; this.path = null; }); }
    setRotation(angle, options = {}) { this.body.setRotation(angle, { preserve_velocity: true, ...options }); return this; }
    moveTo(position, options = {}) { const target=vector(position),world=bodyRecord(this.body).world;if(world._canReuseMotorRequest()&&sameRequest(this.intent,'move',target,options))return this;return this._request(()=>{this.intent={...clone(options),mode:'move',target};this.path=null;this.replan=0;}); }
    followTarget(target, options = {}) {const world=bodyRecord(this.body).world;referencePosition(world,target);if(options.target_offset!==undefined)vector(options.target_offset,'target_offset');if(world._canReuseMotorRequest()&&sameRequest(this.intent,'follow',target,options))return this;return this._request(()=>{this.intent={...clone(options),mode:'follow',target};this.path=null;this.replan=0;});}
    static _validateOrbit(options){
        number(options.radius,'radius',0);number(options.angular_speed??.5,'angular_speed');number(options.phase??0,'phase');
        const count=number(options.slot_count??1,'slot_count',1,4096),index=number(options.slot_index??0,'slot_index',0,count-1);if(!Number.isInteger(count)||!Number.isInteger(index))throw new TypeError('Orbit slots must be integral');
    }
    orbitTarget(target,options={}){
        const world=bodyRecord(this.body).world;referencePosition(world,target);
        characterMotor._validateOrbit(options);
        const prior=this.intent?{...this.intent}:null;if(prior)delete prior.orbit_time;
        if(world._canReuseMotorRequest()&&sameRequest(prior,'orbit',target,options))return this;
        return this._request(()=>{this.intent={...clone(options),mode:'orbit',target,orbit_time:world.simulation_seconds};this.path=null;this.replan=0;});
    }
    fleeTarget(target, options = {}) {const world=bodyRecord(this.body).world;referencePosition(world,target);if(world._canReuseMotorRequest()&&sameRequest(this.intent,'flee',target,options))return this;return this._request(()=>{this.intent={...clone(options),mode:'flee',target};});}
    lookAtTarget(target, options = {}) { referencePosition(bodyRecord(this.body).world, target); return this._request(() => { this.facing = { ...clone(options), target }; }); }
    clearFacing(){return this._request(()=>{this.facing=null;});}
    lookInDirection(direction, options = {}) { const d = vector(direction); return this._request(() => { this.facing = { ...clone(options), direction:d }; }); }
    teleportInDirection(direction, { distance, angle, ...options }) {
        const r = bodyRecord(this.body); number(distance, 'distance', 0);
        if(angle!==undefined)number(angle,'angle');
        const heading=vector(direction??[Math.cos(angle??r.rotation),Math.sin(angle??r.rotation)]);
        if(length(heading)<=EPS)return null;
        return this.teleportTo(add(r.position, scale(unit(heading), distance)), options);
    }
    /** Target-relative blink with a swept path and checked landing, all in engine space. */
    teleportToward(target, { stop_distance = 0, min_distance = 0, ...options } = {}) {
        number(stop_distance, 'stop_distance', 0); number(min_distance, 'min_distance', 0);
        const r = bodyRecord(this.body), delta = sub(referencePosition(r.world, target), r.position);
        const travel = length(delta) - stop_distance;
        if (travel <= EPS || travel < min_distance || r.parent_mount) return null;
        const to = add(r.position, scale(unit(delta), travel));
        const path = r.world.getPathClearance({ ...options, body:this.body, from:r.position, to, include_ghosts:false });
        if (!path.clear) return null;
        // A clear endpoint alone must never allow blinking through a wall.
        return this.teleportTo(to, { ...options, placement_mode:'clear', min_distance });
    }
    dashTo(position, options = {}) { return this.moveTo(position, { ...options, speed: options.speed ?? this.config.max_speed * 3, direct: true }); }
    teleportTo(position, options = {}) {
        const world = bodyRecord(this.body).world;
        if ((options.placement_mode ?? 'clear') === 'exact') this.body.setPosition(position, options);
        else {
            const landing = world.findClearPlacement({ ...options, body: this.body, to: position, include_ghosts: false });
            if (landing) this.body.setPosition(landing.position, { ...options, placement_mode: 'clear' });
            else return null;
        }
        return this;
    }
    /** Stops its own walking (a knock it is carried by goes on). */
    stopMovement() { return this._request(() => { this.intent = null; this.path = null; const r = bodyRecord(this.body); if (!r.parent_mount) { this.body.stopMovement(); if (length(this.carried) > EPS) changeVelocity(r, scale(this.carried, massProperties(r).mass)); } }); }
    cancelMovement() {if(!this.intent&&!this.path&&bodyRecord(this.body).world._canReuseMotorRequest())return this;return this._request(() => { this.intent = null; this.path = null; }); }
    /** The share of every speed asked of it that it moves at (1: all of it), until set again: a wound or a slick that slows it, whoever steers. */
    setPace(share) { this.pace = number(share, 'share', 0); return this; }
    suspendMovement(seconds) { number(seconds, 'seconds', 0); return this._request(() => { this.suspended_for = seconds; }); }
    evadeBody(threat, { distance = 50, speed = this.config.max_speed * 2, min_distance = 4, teleport = false } = {}) {
        number(distance, 'distance', 0); number(speed, 'speed', EPS); number(min_distance, 'min_distance', 0);
        if (typeof teleport !== 'boolean') throw new TypeError('teleport must be boolean');
        const r = bodyRecord(this.body), other = r.world._record(referenceBody(threat));
        const forward = length(other.velocity) > EPS ? unit(other.velocity) : [Math.cos(other.rotation), Math.sin(other.rotation)];
        const side = [-forward[1], forward[0]], delta = sub(r.position, other.position), sign = delta[0] * side[0] + delta[1] * side[1] >= 0 ? 1 : -1;
        for (const direction of [sign, -sign]) {
            const to = add(r.position, scale(side, distance * direction));
            const clearance = r.world.getPathClearance({ body: this.body, from: r.position, to, include_ghosts: false });
            const travel = Math.min(distance, Math.max(0, clearance.distance - 1e-3));
            if (travel < min_distance) continue;
            const landing = add(r.position, scale(side, travel * direction));
            return teleport ? this.teleportTo(landing) : this.dashTo(landing, { speed });
        }
        return null;
    }
    getMovementState(result = {}) { return Object.assign(result, { mode: this.intent?.mode ?? 'idle', suspended_for: this.suspended_for, has_path: !!this.path, speed: length(bodyRecord(this.body).velocity) }); }
    _update(dt) {
        const r = bodyRecord(this.body);
        this.#unknock(r);
        try { this.#steer(r, dt); } finally { this.#carry(r, dt); }
    }
    #steer(r, dt) {
        if (this.suspended_for > 0) { this.suspended_for = Math.max(0, this.suspended_for - dt); return; }
        const world = r.world, intent = this.intent;
        let desired = [0, 0], target = null, heading = null;
        const braking = this.config.braking * r.config.mass / massProperties(r).mass;
        if (intent) {
            const speed = number(intent.speed ?? this.config.max_speed, 'speed', 0) * (this.pace ?? 1);
            if (intent.mode === 'direction') {
                const n = length(intent.direction), v = n > 1 ? scale(intent.direction, 1 / n) : intent.direction;
                const a = intent.space === 'local' ? r.rotation : 0;
                desired = [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)]; desired = scale(desired, speed);
            } else {
                try { target = referencePosition(world, intent.target);if(intent.mode==='orbit'){intent.orbit_time+=dt;const a=(intent.phase??0)+intent.orbit_time*(intent.angular_speed??.5)+Math.PI*2*(intent.slot_index??0)/(intent.slot_count??1);target=add(target,[Math.cos(a)*intent.radius,Math.sin(a)*intent.radius]);}if(intent.mode==='follow'&&intent.target_offset)target=Array.isArray(intent.target)?add(target,intent.target_offset):world.getBodyPoint(intent.target,intent.target_offset).position; }
                catch { this.intent = null; this.path = null; world._emit('movementBlocked', { body: this.body, reason: 'missing_target' }); target = [...r.position]; }
                const delta = sub(target, r.position), distance = length(delta);
                let arrive = intent.arrival_distance ?? this.config.arrival_distance;
                if (intent.mode === 'follow' && !Array.isArray(intent.target) && this.intent) {
                    const other = world._record(referenceBody(intent.target));
                    const reach = body => body.shape.packet.shape_type === 'circle' ? body.shape.packet.radius : shapeReach(body.shape);
                    arrive = Math.max(arrive, reach(r) + reach(other) + 1e-3);
                }
                const approach = intent.mode === 'follow' ? add(target, scale(unit(delta), -arrive)) : target;
                if (intent.mode === 'flee') {
                    if (distance < (intent.safety_distance ?? 200)) desired = scale(unit(scale(delta, -1)), speed);
                } else if (distance > arrive + EPS) {
                    this.replan -= dt;
                    if (!intent.direct && this.replan <= 0) {
                        // Navigation returns the same path object while it remains valid, so progress is kept.
                        const path = world.findPath({ body: this.body, to: approach, reuse: this.path, max_nodes: intent.max_nodes, search_margin: intent.search_margin, radius: intent.navigation_radius }); this.replan = 0.25;
                        if (!path || path !== this.path) this.path_index = 1;
                        this.path = path;
                    }
                    let goal = approach;
                    if (!intent.direct) {
                        if (!this.path) { world._emit('movementBlocked', { body: this.body, reason: 'no_path' }); goal = r.position; }
                        else {
                            while (this.path_index < this.path.points.length - 1 && length(sub(this.path.points[this.path_index], r.position)) < Math.max(2, speed * dt)) this.path_index++;
                            goal = this.path.points[this.path_index];
                        }
                    }
                    const d = sub(goal, r.position), cap = Math.min(speed, Math.max(0, Math.sqrt(2 * braking * Math.max(0, distance - arrive) + (braking * dt) ** 2) - braking * dt), length(d) / dt);
                    desired = scale(unit(d), cap);
                } else if (intent.mode === 'move') {
                    this.intent = null; this.path = null; world._emit('destinationReached', { body: this.body, position: [...r.position] });
                }
            }
            if (intent.personal_space > 0) {
                const neighbours = world.peruseNearbyEntities(this.body, { near_range: intent.personal_space, include_groups: intent.avoid_groups });
                const heading = unit(desired), side = [-heading[1], heading[0]];
                for (const hit of neighbours) {
                    const pressure = 1 - hit.distance / intent.personal_space;
                    desired = add(desired, scale(hit.direction, -speed * pressure));
                    // Right-side passing is relative to the requested heading. Opposing
                    // walkers therefore choose opposite world-space sides without pairs
                    // being coordinated in a separate crowd solver or grid.
                    if (heading[0] * hit.direction[0] + heading[1] * hit.direction[1] > 0.5) desired = add(desired, scale(side, speed * pressure));
                }
                const actual = length(desired); if (actual > speed) desired = scale(desired, speed / actual);
            }
            if (intent.face_movement && length(desired) > 0.01 && !r.config.axis_lock.rotation) {
                // with a turn_speed (rad/s) it turns toward the way it moves no faster than that, as a person turns round; without, at once
                const a = Math.atan2(desired[1], desired[0]);
                heading = intent.turn_speed === undefined ? a : r.rotation + clamp(angleDelta(r.rotation, a), -intent.turn_speed * dt, intent.turn_speed * dt);
            }
        }
        const difference = sub(desired, r.velocity), d = length(difference);
        const accel = length(desired) > length(r.velocity) ? this.intent?.acceleration??this.config.acceleration : this.config.braking;
        if (d) changeVelocity(r, scale(difference, Math.min(1, accel * dt / d) * r.config.mass), r.position);
        if (this.facing && !r.config.axis_lock.rotation) {
            let target;
            try { target = this.facing.direction ? add(r.position, this.facing.direction) : referencePosition(world, this.facing.target); } catch { this.facing = null; target = null; }
            if (target) {
                const d = sub(target, r.position);
                if (length(d) > 1e-7) {
                    const a = Math.atan2(d[1], d[0]);
                    heading = this.config.physical_turning ? a : r.rotation + clamp(angleDelta(r.rotation, a), -(this.facing.turn_speed ?? 12) * dt, (this.facing.turn_speed ?? 12) * dt);
                }
            }
        }
        if (this.config.physical_turning && !r.config.axis_lock.rotation) {
            const turnSpeed = this.facing?.turn_speed ?? this.config.turn_speed;
            const target = heading == null ? 0 : clamp(angleDelta(r.rotation, heading) / dt, -turnSpeed, turnSpeed);
            const budget = ownInertia(r) * this.config.turn_acceleration * dt;
            changeAngularSpeed(r, clamp(target - r.angular_velocity, -budget * inverseInertia(r), budget * inverseInertia(r)));
        } else if (heading != null) r.rotation = heading;
    }
}
