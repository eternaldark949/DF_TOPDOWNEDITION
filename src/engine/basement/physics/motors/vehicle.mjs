// ===== LV0 BASEMENT =====
import { massProperties, ownInertia, impulseCenter, changeAngularSpeed } from '../core/mass.mjs';
import { bodyRecord, changeVelocity, inverseMass, inverseInertia } from '../core/state.mjs';
import { number, dot, sub, length, scale, clamp, angleDelta, clone, add, cross } from '../core/values.mjs';

/** The share of its speed a car keeps through the tightest bend. */
const CRAWL = 0.15;
/** How far ahead along its path a car steers for, in seconds at its speed, and at least this many wheel bases. */
const AIM_SECONDS = 0.6, AIM_BASES = 1;

const SENSE_CLEAR = 2;   // steps a clear sweep of the road ahead stands for
const GRAZE = 0.3;     // how far ahead (the cosine off its heading) a body must lie to hold a car up
export class pathMotor {
    #seen = null;
    /** The body standing in its way at a stop (its id), or null: what the traffic controller reads to tell a car that is pinned from one that waits. */
    held_by = null;
    constructor(body) { this.body = body; this.path = null; this.index = 1; this.options = {}; }
    followPath(path, options = {}) {
        const points = path.points ?? path;
        if (!Array.isArray(points) || points.length < 2) throw new TypeError('Path requires at least two points');
        const packet = clone(points); for (const p of packet) { number(p[0], 'path x'); number(p[1], 'path y'); }
        const r = bodyRecord(this.body); r.world._mutate(() => { r.sleeping = false; r.world.traffic.removeVehicle(this.body); this.#seen = null; this.path = packet; this.index = 1; this.options = clone(options); }); return this;
    }
    driveTo(position, options = {}) {
        const r = bodyRecord(this.body), path = r.world.findPath({ ...options, body: this.body, to: position });
        if (!path) { r.world._emit('movementBlocked', { body: this.body, reason: 'no_path' }); return null; }
        return this.followPath(path, options);
    }
    /**
     * The fastest the car may go now and still take the bends ahead within `reach` slowly enough: at a point
     * where the path has turned by an angle from the way it leads now, the speed is `max` times the square of
     * the half angle's cosine (a right angle, half; a hairpin, the crawl), reached by braking from here.
     */
    #cornering(position, max, braking, reach) {
        const path = this.path; let from = position, walked = 0, limit = Infinity;
        const lead = sub(path[this.index], position), heading = Math.atan2(lead[1], lead[0]);
        for (let k = this.index; k < path.length - 1 && walked < reach; k++) {
            walked += length(sub(path[k], from)); from = path[k];
            const next = sub(path[k + 1], path[k]); if (length(next) < 1e-9) continue;
            const turn = Math.abs(angleDelta(heading, Math.atan2(next[1], next[0]))), corner = max * Math.max(CRAWL, Math.cos(turn / 2) ** 2);
            limit = Math.min(limit, Math.sqrt(corner * corner + 2 * braking * walked));
        }
        return limit;
    }
    /**
     * The point `ahead` along the path past the car's place on its current leg: the car steers for it, so it
     * keeps to the line through a bend and back onto it after one, instead of aiming at the next corner.
     */
    #aim(position, ahead) {
        const path = this.path, b = path[this.index], a = path[this.index - 1] ?? position, ab = sub(b, a), len2 = dot(ab, ab);
        const t = len2 > 1e-12 ? clamp(dot(sub(position, a), ab) / len2, 0, 1) : 1;
        let at = [a[0] + ab[0] * t, a[1] + ab[1] * t], left = ahead;
        for (let k = this.index; k < path.length; k++) {
            const leg = sub(path[k], at), d = length(leg);
            if (d >= left) return [at[0] + leg[0] * left / d, at[1] + leg[1] * left / d];
            left -= d; at = path[k];
        }
        // (and on past its end the way it was going, so the car comes to rest straight, not turned in at the very point)
        const e = path[path.length - 1], run = sub(e, path[path.length - 2] ?? position), d = length(run);
        return d > 1e-9 ? [e[0] + run[0] * left / d, e[1] + run[1] * left / d] : e;
    }
    _controls(motor) {
        if (!this.path) return null;
        // Backing off something it is pinned against (the traffic controller says when, and for how far): straight back, slowly.
        const back = bodyRecord(this.body).world.traffic._backing(this.body);
        if (back) { this.held_by = null; this.#seen = null; return { steer: 0, throttle: motor.getSpeed() > -back ? -1 : 0, brake: motor.getSpeed() < -back * 1.2 ? 1 : 0 }; }
        const r = bodyRecord(this.body), cfg = motor.config, point = this.path[this.index], delta = sub(point, r.position), d = length(delta);
        // A point is reached within the arrival distance, or once the car is past it along the path's segment into
        // it: a car that misses a point by a hair drives on rather than circling back for it.
        const before = this.path[this.index - 1], passed = before && dot(sub(r.position, point), sub(point, before)) >= 0;
        if (passed || d < Math.max(this.options.arrival_distance ?? 3, Math.abs(dot(r.velocity, [Math.cos(r.rotation), Math.sin(r.rotation)])) / 30)) {
            if (this.index === this.path.length - 1) { this.path = null; Object.assign(motor.inputs, { throttle: 0, brake: 1, steer: 0 }); r.world._emit('destinationReached', { body: this.body, position: [...r.position] }); return { throttle: 0, brake: 1, steer: 0 }; }
            this.index++;
        }
        const target = sub(this.path[this.index], r.position), facing = [Math.cos(r.rotation), Math.sin(r.rotation)], speed = Math.max(0, dot(r.velocity, facing));
        const aim = sub(this.#aim(r.position, Math.max(cfg.wheel_base * AIM_BASES, speed * AIM_SECONDS)), r.position);
        const error = angleDelta(r.rotation, Math.atan2(aim[1], aim[0]));
        // The wheel is set to the angle whose arc, from the way it faces now, runs through that point: so on a bend it drives
        // the bend itself, neither inside it nor out.
        const wheel = Math.cos(error) > 0 ? Math.atan(2 * cfg.wheel_base * Math.sin(error) / Math.max(length(aim), 1e-6)) : Math.sign(error) * cfg.max_steering;
        const steer = clamp(wheel / (motor.lock || cfg.max_steering), -1, 1), max = this.options.speed ?? cfg.max_speed;
        const braking = cfg.braking * r.config.mass / massProperties(r).mass;
        const stop = speed * speed / (2 * braking) + cfg.wheel_base;
        const look = scale(facing, Math.max(stop, cfg.wheel_base * 2)), to = [r.position[0] + look[0], r.position[1] + look[1]];
        // The road ahead is swept every step while anything is on it; while it is clear, every other step (30 times a
        // second), the clear sweep before standing in between: a car reacts within one step, as a driver would.
        const seen = this.#seen, clearance = seen?.clear && seen.wait-- > 0 ? seen
            : (this.#seen = { ...r.world.getPathClearance({ body: this.body, from: r.position, to, from_rotation: r.rotation, include_ghosts: false }), wait: SENSE_CLEAR - 1 });
        // Only what lies ahead holds the car up: a body it merely brushes at its side (the hit's normal, from the car to
        // the obstacle, square to its heading or behind it) is passed, not waited for.
        const ahead = !clearance.clear && dot(clearance.hit?.normal ?? facing, facing) > GRAZE;
        const safe = !ahead ? max : Math.sqrt(2 * braking * Math.max(0, clearance.distance - (this.options.following_distance ?? 4)));
        this.held_by = ahead && safe < 1 ? clearance.hit?.body_id ?? null : null;
        const end = this.index === this.path.length - 1 ? Math.sqrt(2 * braking * Math.max(0, length(target) - 2)) : max;
        const desired = Math.min(r.world.traffic.getSpeedCap(this.body), max * Math.max(0.15, 1 - Math.abs(error) / Math.PI), safe, end, this.#cornering(r.position, max, braking, stop + cfg.wheel_base * 2));
        // Hold the brake at a stop until the route permits acceleration again.
        const tolerance = 0.5;
        return { steer, throttle: speed < desired - tolerance ? 1 : 0,
            brake: desired <= tolerance || speed > desired + tolerance ? 1 : 0 };
    }
}

export class vehicleMotor {
    constructor(body, template = {}) {
        this.body = body; this.path_controller = new pathMotor(body);
        this.surface = { grip: 1, wetness: 0 }; this.axles = { load: 0, front_slip: 0, rear_slip: 0 };
        this.braking = false;
        this.inputs = { throttle: 0, brake: 0, steer: 0, handbrake: 0 }; this.steering = 0; this.lock = 0;
        this._configure(template);
    }
    _configure(template) {
        const cfg = { max_speed: 300, reverse_speed: 90, acceleration: 100, braking: 240, wheel_base: 40, max_steering: 0.6, steering_rate: 2, lateral_grip: 12, drag: 0.1, tyre_model: 'bicycle', front_grip: 1, rear_grip: 1, cornering_stiffness: 12, max_lateral_acceleration: 500, load_transfer: 0.15, load_rate: 5, handbrake_braking: 1, handbrake_grip: 0.2, power_oversteer: 0, grip_lock: 0, ...clone(template) };
        if (!['bicycle', 'two_axle'].includes(cfg.tyre_model)) throw new TypeError('Invalid tyre_model');
        for (const k of Object.keys(cfg)) if (k !== 'tyre_model') number(cfg[k], k, ['wheel_base', 'braking'].includes(k) ? 1e-7 : 0);
        this.config = cfg;
    }
    _input(key, value, min = 0) { number(value, key, min, 1); const r = bodyRecord(this.body); r.world._mutate(() => { r.sleeping = false; r.world.traffic.removeVehicle(this.body); this.path_controller.path = null; this.inputs[key] = value; }); return this; }
    assembleVehicle(template) { bodyRecord(this.body).world._mutate(() => this._configure(template)); return this; }
    accelerateVehicle(amount = 1) { return this._input('throttle', amount); }
    reverseVehicle(amount = 1) { return this._input('throttle', -number(amount, 'reverse', 0, 1), -1); }
    brakeVehicle(amount = 1) { return this._input('brake', amount); }
    steerVehicle(amount) { return this._input('steer', amount, -1); }
    realignSteering() { return this.steerVehicle(0); }
    setHandbrake(amount) { return this._input('handbrake', amount); }
    followPath(path, options) { this.path_controller.followPath(path, options); return this; }
    driveTo(position, options) { return this.path_controller.driveTo(position, options) ? this : null; }
    stopVehicle() { this._input('throttle', 0); return this.brakeVehicle(1); }
    parkVehicle() { this.stopVehicle(); if (!bodyRecord(this.body).world.getAttachmentState(this.body)) this.body.stopMovement(); return this; }
    setSurface({ grip = 1, wetness = 0 } = {}) {
        number(grip, 'grip', 0); number(wetness, 'wetness', 0, 1);
        bodyRecord(this.body).world._mutate(() => { this.surface = { grip, wetness }; }); return this;
    }
    getSpeed() { const r = bodyRecord(this.body); return dot(r.velocity, [Math.cos(r.rotation), Math.sin(r.rotation)]); }
    getVehicleState(result = {}) { return Object.assign(result, { speed: this.getSpeed(), steering: this.steering, following_path: !!this.path_controller.path, axles: clone(this.axles), surface: clone(this.surface), ...this.body.getState() }); }
    /** Whether nothing drives it: no way to follow, no throttle, no scripted motion, its wheel where it is held. Standing still like that it may sleep, as a body without a motor does. */
    _resting() {
        return !this.path_controller.path && !this.inputs.throttle && Math.abs(this.inputs.steer * this.lock - this.steering) < 1e-6 && !bodyRecord(this.body).prescribed_step;
    }
    _update(dt) {
        const r = bodyRecord(this.body), c = this.config, input = { ...this.inputs, ...this.path_controller._controls(this) };
        const still = r.sleep_time;   // (its own motor holding it is no push from outside: how long it has stood still counts on)
        const f = [Math.cos(r.rotation), Math.sin(r.rotation)], side = [-f[1], f[0]];
        let speed = dot(r.velocity, f), lateral = dot(r.velocity, side);
        // Report the applied controls, including the path controller and handbrake.
        this.braking = input.brake > 0 || input.handbrake > 0;
        const top = input.throttle < 0 ? c.reverse_speed : c.max_speed;
        // Propulsion does not clamp away collision impulses above top speed.
        if (Math.abs(speed) < top || speed * input.throttle < 0) speed += input.throttle * c.acceleration * dt;
        const braking = (input.brake + input.handbrake * c.handbrake_braking) * c.braking * dt;
        speed -= Math.sign(speed) * Math.min(Math.abs(speed), braking);
        speed *= Math.exp(-c.drag * dt);
        if (c.tyre_model === 'bicycle') lateral *= Math.exp(-c.lateral_grip * this.surface.grip * (1 - this.surface.wetness * 0.35) * (input.handbrake ? c.handbrake_grip : 1) * dt);
        // With `grip_lock`, the wheel turns no further than that many times the angle the tyres' grip can carry at this
        // speed (the angle that turns the car at `max_lateral_acceleration`): at speed, lock past it only scrubs the front
        // tyres, and the wheel would spend its time unwinding through it when let go or turned the other way.
        this.lock = c.grip_lock > 0 ? Math.min(c.max_steering, c.grip_lock * Math.atan(c.max_lateral_acceleration * c.wheel_base / Math.max(1e-9, speed * speed))) : c.max_steering;
        this.steering += clamp(input.steer * this.lock - this.steering, -c.steering_rate * dt, c.steering_rate * dt);
        const desired = [f[0] * speed + side[0] * lateral, f[1] * speed + side[1] * lateral];
        changeVelocity(r, scale(sub(desired, r.velocity), r.config.mass), r.position);
        // Steering drives the canonical angular velocity. Contact response and mounted
        // point velocities therefore observe the same yaw that integration advances.
        if (c.tyre_model === 'bicycle' && !r.config.axis_lock.rotation) {
            const yaw = speed / c.wheel_base * Math.tan(this.steering);
            const grip = c.lateral_grip * this.surface.grip * (1 - this.surface.wetness * 0.35);
            changeAngularSpeed(r, ownInertia(r) * inverseInertia(r) * (yaw - r.angular_velocity) * (1 - Math.exp(-grip * dt)));
        }
        if (c.tyre_model === 'two_axle') this._tyres(dt, input, f);
        r.sleep_time = still;
    }
    _tyres(dt, input, forward) {
        const r = bodyRecord(this.body), c = this.config, half = c.wheel_base / 2;
        const requested = clamp((input.brake - Math.abs(input.throttle) * 0.4) * c.load_transfer, -0.45, 0.45);
        this.axles.load += (requested - this.axles.load) * (1 - Math.exp(-c.load_rate * dt));
        const surface = this.surface.grip * (1 - this.surface.wetness * 0.35);
        const axle = (distance, steer, grip, key) => {
            const offset = scale(forward, distance), point = add(r.position, offset), angle = r.rotation + steer;
            const normal = [-Math.sin(angle), Math.cos(angle)];
            const velocity = add(r.velocity, [-r.angular_velocity * offset[1], r.angular_velocity * offset[0]]);
            const slip = dot(velocity, normal); this.axles[key] = slip;
            const den = inverseMass(r, 'x') * normal[0] ** 2 + inverseMass(r, 'y') * normal[1] ** 2 + cross(sub(point, impulseCenter(r)), normal) ** 2 * inverseInertia(r);
            if (den <= 1e-7) return;
            const cap = r.config.mass * 0.5 * c.max_lateral_acceleration * Math.max(0, grip) * surface * dt;
            const impulse = clamp(-slip * (1 - Math.exp(-c.cornering_stiffness * dt)) / den, -cap, cap);
            changeVelocity(r, scale(normal, impulse), point);
        };
        axle(half, this.steering, c.front_grip * (1 + this.axles.load), 'front_slip');
        // (throttle held through a turn spends the rear's grip, `power_oversteer` of it at full throttle and full lock)
        const power = c.power_oversteer * Math.max(0, input.throttle) * Math.min(1, Math.abs(this.steering) / Math.max(1e-6, c.max_steering));
        axle(-half, 0, c.rear_grip * (1 - this.axles.load) * (1 - input.handbrake * (1 - c.handbrake_grip)) * (1 - power), 'rear_slip');
    }
}
