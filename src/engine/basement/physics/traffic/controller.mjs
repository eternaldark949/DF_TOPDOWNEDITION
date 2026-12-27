// ===== LV0 BASEMENT =====
import { massProperties } from '../core/mass.mjs';
import { number, vector, clone, freeze, sub, dot, length, scale, clamp, add, BODY_GROUP } from '../core/values.mjs';
import { shapeReach, shapeBounds } from '../collision/shape.mjs';
import { referenceBody } from '../spatial/queries.mjs';
import { vehicleMotor } from '../motors/vehicle.mjs';

/** The speed (units a second) of others a driver allows for when it looks for what it may hit. */
const PREDICTION_PACE = 240;
/** Below this speed a vehicle past a crossing is queued there, and a driver waits rather than follow it in. */
const QUEUED_SPEED = 30;
/** A car standing with its nose this near its line is waiting there to go (units). */
const AT_LINE = 90;
/** A car changing lanes over a junction lets those keeping theirs go first this long (seconds), then goes ahead of the next. */
const MERGE_PATIENCE = 2;
/** A car kept at its line this long on its own green by cars on turns that cross its own goes before the next of them (seconds). */
const BOX_PATIENCE = 3;
/** Room left for a body turning while it closes (its course is not quite straight). */
const REACH_SLACK = 20;
/** A walker heading for the stretch of a walkway a car crosses holds the car while it will be there within this many seconds. */
const WALKWAY_LEAD = 3;
/** Room kept round a walker on the stretch a car crosses (units), besides its own reach. */
const WALKWAY_ROOM = 12;
/** A walker slower than this along the walkway (units a second) may turn either way: it holds a car wherever it is on it. */
const WALKWAY_MOVING = 10;
/** A car giving way (a left turn in a gap) waits while one coming the other way will be at its line within this many seconds. */
const GIVE_WAY_LEAD = 3;
/** Slower than this (units a second), one coming the other way is waiting at its line, and is not given way to. */
const GIVE_WAY_MOVING = 20;
/** A car coming out onto a lane waits while one on it will be at the stretch it joins within this many seconds. */
const JOIN_LEAD = 4;
/**
 * One kept at the way out this long (seconds) is let in: the next car on the lane that can stops short of the stretch it comes out onto,
 * for `hold` seconds of it standing open at most (someone on the pavement may still keep it), and then the lane goes on for `rest` before another try.
 */
const LET_IN = Object.freeze({ after: 5, hold: 9, rest: 8, room: 10 });
/** One on foot holds a car from the ground it crosses (a stop's `clear`) while they will be on it within this many seconds, with this much room; those further off than the reach are not looked at. */
const FOOT_LEAD = 1.6, FOOT_ROOM = 10, FOOT_REACH = 200;
/**
 * A driver whose way is open but who has stood pinned against another vehicle for `after` seconds backs straight off it
 * by `reach` of its wheel base at `speed`, then tries its way again (classic's own: 1.5 s, then 0.75 s in reverse). It
 * keeps `room` to whatever is behind it, and stays put with less than `least` to back into. Once back it stands `yields`
 * seconds, so the other goes first (both rolling on at once only meet again). Each further try in one hold-up backs
 * `further` of its wheel base more, up to `far` of it, and one that has since driven `clear` on starts afresh. Slower
 * than `still` it is standing.
 */
const BACK_OFF = Object.freeze({ after: 1.5, reach: .6, further: .4, far: 1.8, speed: 70, seconds: 5, yields: 2.5, room: 12, least: 15, clear: 250, still: 8 });
/** Headings closer than this (the cosine between them): the one ahead goes the same way, so it is a queue, and waited in. */
const SAME_WAY = .9;
/** How far along its lane a point `distance` along the route is, on `span`. */
const alongLane = (span, distance) => span.from + (distance - span.start) * (span.length > 0 ? (span.to - span.from) / span.length : 1);
const fronts = new WeakMap();
/** How far a body's shape reaches ahead of its centre (along its heading): where its nose is. */
const frontOf = shape => { let f = fronts.get(shape); if (f === undefined) fronts.set(shape, f = Math.max(0, shapeBounds(shape, [0, 0]).right)); return f; };

/**
 * Route topology and reservations are scheduling data. A route laid along the road network's lanes
 * (`lanes`) puts its drivers on those lanes: each step the controller files every such driver under the
 * lane it is on and how far along, so a driver follows the one ahead of it on its own lanes and waits for
 * a queue past a crossing by reading those lists. A walkway (a crosswalk) is a list too: those on foot
 * enter and leave it, and a car stops before one that is in use. So a driver on the lanes never searches
 * round itself; its forward clearance cast catches whatever else stands in its lane. Other drivers
 * predict against what the world's index finds near them.
 */
export class trafficController {
    #routes = new Map(); #drivers = new Map(); #signals = new Map(); #reservations = new Map(); #occupancy = new Map(); #onLanes = new Set(); #taken = new Map(); #waited = new Map(); #let_in = new Map(); #walkways = new Map();
    constructor(world) {
        if (!world || typeof world._mutate !== 'function') throw new TypeError('Controller requires its physicsSystem owner');
        if (world.traffic) throw new Error('The world already owns its traffic controller');
        Object.defineProperty(this, 'world', { value: world }); Object.freeze(this);
    }
    registerRoute(route_id, packet) {
        if (typeof route_id !== 'string' || !route_id || this.#routes.has(route_id)) throw new TypeError('Route id must be unique');
        const points = packet.points?.map(p => vector(p));
        if (!points || points.length < 2 || points.length > 4096) throw new TypeError('Route needs two or more points');
        const segments = [], distances = [0];
        for (let i = 1; i < points.length; i++) {
            const delta = sub(points[i], points[i - 1]), distance = length(delta);
            if (distance <= 1e-7) throw new TypeError('Route has a zero-length segment');
            segments.push({ from: points[i - 1], direction: scale(delta, 1 / distance), length: distance, start: distances.at(-1) });
            distances.push(distances.at(-1) + distance);
        }
        const route_length = distances.at(-1);
        if (packet.loop && length(sub(points[0], points.at(-1))) > 1e-7) throw new TypeError('Loop route must be closed');
        const stops = clone(packet.stops ?? []);
        for (const stop of stops) {
            number(stop.distance, 'stop distance', 0, route_length);
            number(stop.clearance_distance ??= 20, 'clearance_distance', 0);
            if (!stop.signal_id && !stop.conflict_id && !stop.walkway_id) throw new TypeError('Stop needs a signal_id, conflict_id or walkway_id');
            for (const key of ['signal_id', 'conflict_id', 'walkway_id']) if (stop[key] !== undefined && (typeof stop[key] !== 'string' || !stop[key])) throw new TypeError(`Invalid ${key}`);
            if (stop.box !== undefined && (!stop.signal_id || !Array.isArray(stop.box) || stop.box.some(id => typeof id !== 'string'))) throw new TypeError('A stop\'s box is the lane ids of the turns that cross its own, on a light\'s stop');
            if (stop.takes !== undefined && (!stop.conflict_id || typeof stop.takes !== 'string')) throw new TypeError('A stop\'s takes is the lane id of the turn past it, with a conflict_id');
            if (stop.gap !== undefined) {
                const g = stop.gap;
                if (!stop.signal_id || typeof g?.signal_id !== 'string' || !Array.isArray(g.box ?? []) || (g.box ?? []).some(id => typeof id !== 'string') || !Array.isArray(g.oncoming ?? []) || (g.oncoming ?? []).some(o => typeof o?.lane_id !== 'string' || !(o.length > 0))) throw new TypeError('A stop\'s gap is {signal_id, box: [lane_id], oncoming: [{lane_id, length}]}, the other green it may go on, giving way, on a light\'s stop');
                stop.gap = { signal_id: g.signal_id, box: [...(g.box ?? [])], oncoming: (g.oncoming ?? []).map(o => ({ lane_id: o.lane_id, length: Number(o.length) })) };
            }
            if (stop.clear !== undefined && !(stop.conflict_id && Array.isArray(stop.clear?.area) && stop.clear.area.length === 4 && stop.clear.area.every(Number.isFinite))) throw new TypeError('A stop\'s clear is {area: [left, top, right, bottom]}, the ground past it nobody may be on, with a conflict_id');
            if (stop.joins !== undefined && !(stop.conflict_id && Array.isArray(stop.joins) && stop.joins.every(j => typeof j?.lane_id === 'string' && Number.isFinite(j.from) && j.to >= j.from))) throw new TypeError('A stop\'s joins is [{lane_id, from, to}], the stretch of each lane it comes out onto, with a conflict_id');
            if (stop.crosses !== undefined) {
                if (!stop.walkway_id || !Array.isArray(stop.crosses) || stop.crosses.length !== 2) throw new TypeError('A stop\'s crosses is the two ends of the stretch of its walkway it crosses');
                stop.crosses = stop.crosses.map(p => vector(p));
                if (length(sub(stop.crosses[1], stop.crosses[0])) <= 1e-7) throw new TypeError('A stop\'s crosses has no length');
            }
        }
        stops.sort((a, b) => a.distance - b.distance);
        // Lane spans, in order, as the road network gives them (findRoute's `spans`): each covers [from, to] along its lane,
        // over `length` of the route (as long as that, unless the driver's way over it is its own: a corner swung wide).
        const lanes = [];
        if (packet.lanes !== undefined) {
            if (packet.loop || !Array.isArray(packet.lanes) || !packet.lanes.length) throw new TypeError('Route lanes must be a nonempty list on a route that does not loop');
            let start = 0;
            for (const span of packet.lanes) {
                if (typeof span?.lane_id !== 'string' || !span.lane_id) throw new TypeError('Route lane needs a lane_id');
                const first = number(span.from, 'lane span start', 0), last = number(span.to, 'lane span end', first), driven = number(span.length ?? last - first, 'lane span length', 0);
                const limit = span.speed_limit === undefined ? undefined : number(span.speed_limit, 'lane span speed_limit', 0);
                const merges = span.merges?.map(m => { if (typeof m?.lane_id !== 'string' || typeof m.from !== 'string') throw new TypeError('A lane span\'s merge needs its lane_id and its way in'); return { lane_id: m.lane_id, length: number(m.length, 'merge length', 0), from: m.from, from_length: number(m.from_length, 'merge from_length', 0), first: Math.sign(m.first ?? 0) }; });
                lanes.push(freeze({ lane_id: span.lane_id, from: first, to: last, length: driven, start, ...(limit === undefined ? {} : { speed_limit: limit }), ...(merges?.length ? { merges } : {}) })); start += driven;
            }
        }
        const config = freeze({ points, stops, speed_limit: number(packet.speed_limit ?? 180, 'speed_limit', 0), loop: !!packet.loop, ...(lanes.length ? { lanes: freeze(lanes) } : {}) });
        this.#routes.set(route_id, { config, segments, length: route_length, lanes }); return route_id;
    }
    /** The lane span of `route` holding `distance` along it, from `index` on (spans are in route order). */
    #span(route, distance, index = 0) {
        const lanes = route.lanes; let i = Math.min(index, lanes.length - 1);
        while (i < lanes.length - 1 && distance > lanes[i].start + lanes[i].length) i++;
        return i;
    }
    /** True when a vehicle other than `id`, nearly still, stands within `reach` of the point `distance` along `route`. */
    #queued(route, distance, id, reach) {
        if (route.lanes.length) {
            // On the lanes: read who is filed on the lane at that point, near it.
            const span = route.lanes[this.#span(route, distance)], along = alongLane(span, distance);
            for (const o of this.#occupancy.get(span.lane_id) ?? []) if (o.id !== id && Math.abs(o.along - along) <= reach + o.reach && o.speed < QUEUED_SPEED) return true;
            return false;
        }
        const s = route.segments.find(g => distance <= g.start + g.length) ?? route.segments.at(-1), along = clamp(distance - s.start, 0, s.length);
        const at = [s.from[0] + s.direction[0] * along, s.from[1] + s.direction[1] * along];
        for (const hit of this.world.peruseNearbyEntities(at, { near_range: reach, include_ghosts: false })) {
            const other = this.world._record(hit.body);
            if (other.id !== id && other.motor instanceof vehicleMotor && Math.abs(other.motor.getSpeed()) < QUEUED_SPEED) return true;
        }
        return false;
    }
    /** Forgets a route no driver follows (a one-trip route once its car is gone); false while one does, or when unknown. */
    releaseRoute(route_id) {
        if (!this.#routes.has(route_id)) return false;
        for (const d of this.#drivers.values()) if (d.config.route_id === route_id) return false;
        this.world._mutate(() => this.#routes.delete(route_id)); return true;
    }
    /** `body` (someone on foot) is on the walkway now: cars stop before it until it leaves. */
    enterWalkway(walkway_id, body) {
        if (typeof walkway_id !== 'string' || !walkway_id) throw new TypeError('Walkway needs an id');
        const id = this.world._record(referenceBody(body)).id;
        this.world._mutate(() => { let on = this.#walkways.get(walkway_id); if (!on) this.#walkways.set(walkway_id, on = new Set()); on.add(id); });
    }
    leaveWalkway(walkway_id, body) {
        const id = typeof body === 'number' ? body : this.world._record(referenceBody(body)).id;
        this.world._mutate(() => { const on = this.#walkways.get(walkway_id); if (on?.delete(id) && !on.size) this.#walkways.delete(walkway_id); });
    }
    /** Body ids on a walkway now. */
    getWalkway(walkway_id) { return [...this.#walkways.get(walkway_id) ?? []]; }
    /**
     * Does someone on the walkway hold a car that crosses it along `crosses` (the two ends of the stretch of the
     * walkway its path and body cover)? Those on that stretch do, and those heading for it who would be on it within
     * `WALKWAY_LEAD` seconds; those already past it, or walking away from it, don't. With no `crosses`, anyone on it does.
     */
    walkwayBlocked(walkway_id, crosses = null) {
        const on = this.#walkways.get(walkway_id); if (!on) return false;
        let blocked = false;
        for (const id of on) {
            const body = this.world.fetchBody(id); if (!body) { on.delete(id); continue; }
            if (!crosses) { blocked = true; break; }
            const r = this.world._record(body), delta = sub(crosses[1], crosses[0]), span = length(delta), u = scale(delta, 1 / span);
            const at = dot(sub(r.position, crosses[0]), u), pace = dot(r.velocity, u), room = shapeReach(r.shape) + WALKWAY_ROOM;
            const before = -room - at, after = at - span - room;   // how far short of the stretch it is, either way
            if (before <= 0 && after <= 0) { blocked = true; break; }
            if (Math.abs(pace) < WALKWAY_MOVING || (before > 0 ? pace > 0 && before / pace < WALKWAY_LEAD : pace < 0 && after / -pace < WALKWAY_LEAD)) { blocked = true; break; }
        }
        if (!on.size) this.#walkways.delete(walkway_id);
        return blocked;
    }
    getSignal(signal_id) { return this.#signals.get(signal_id) ?? 'stop'; }
    getRouteStart(route_id) {
        const route = this.#routes.get(route_id); if (!route) throw new TypeError('Unknown route');
        const first = route.segments[0]; return { position: [...first.from], rotation: Math.atan2(first.direction[1], first.direction[0]) };
    }
    addVehicle(vehicle, packet) {
        const body = referenceBody(vehicle), r = this.world._record(body);
        if (!(r.motor instanceof vehicleMotor)) throw new TypeError('Traffic requires a vehicle motor');
        const route = this.#routes.get(packet.route_id); if (!route) throw new TypeError('Unknown route');
        const config = freeze({ route_id: packet.route_id, following_distance: number(packet.following_distance ?? 8, 'following_distance', 0),
            prediction_seconds: number(packet.prediction_seconds ?? 2, 'prediction_seconds', 0, 10),
            arrival_distance: number(packet.arrival_distance ?? 3, 'arrival_distance', 0) });
        this.world._mutate(() => {
            this.removeVehicle(body); this.#drivers.set(body.body_id, { body, config, segment: 0, span: 0, progress: 0, speed_cap: route.config.speed_limit, stop_index: 0, finished: false, suspended: false });
            r.motor.path_controller.path = clone(route.config.points); r.motor.path_controller.index = 1;
            r.motor.path_controller.options = { speed: route.config.speed_limit, following_distance: config.following_distance, arrival_distance: config.arrival_distance };
            r.sleeping = false;
        }); return body;
    }
    requestPassingRoute(vehicle, { route_id, reservation_id = `passing:${route_id}`, ...options }) {
        const body = referenceBody(vehicle), r = this.world._record(body), route = this.#routes.get(route_id);
        if (!(r.motor instanceof vehicleMotor) || !route) throw new TypeError('Passing requires a vehicle and registered alternative route');
        if (typeof reservation_id !== 'string' || !reservation_id) throw new TypeError('Invalid passing reservation id');
        const clear = () => {
            const owner = this.#reservations.get(reservation_id);
            if (owner !== undefined && owner !== r.id) return false;
            let at = r.position, rotation = r.rotation;
            // An authored alternative includes its merge and remaining itinerary. The
            // engine verifies each segment; the caller never tests cars or geometry.
            for (let i = 1; i < route.config.points.length; i++) {
                const to = route.config.points[i], delta = sub(to, at), next_rotation = Math.atan2(delta[1], delta[0]);
                if (!this.world.getPathClearance({ body, from: at, to, from_rotation: rotation, to_rotation: next_rotation, include_ghosts: false }).clear) return false;
                at = to; rotation = next_rotation;
            }
            return true;
        };
        if (!clear()) return false;
        // Validate driver configuration before queuing any mutation.
        number(options.following_distance ?? 8, 'following_distance', 0);
        number(options.prediction_seconds ?? 2, 'prediction_seconds', 0, 10);
        number(options.arrival_distance ?? 3, 'arrival_distance', 0);
        this.world._mutate(() => {
            if (!this.world.fetchBody(r.id)) return;
            if (!clear()) { this.world._emit('passingRouteBlocked', { body, route_id }); return; }
            this.addVehicle(body, { route_id, ...options }); this.#reservations.set(reservation_id, r.id);
            this.world._emit('passingRouteAccepted', { body, route_id });
        }); return true;
    }
    removeVehicle(vehicle) {
        const id = typeof vehicle === 'number' ? vehicle : this.world._record(referenceBody(vehicle)).id;
        this.#drivers.delete(id);
        for (const [key, owner] of this.#reservations) if (owner === id) this.#reservations.delete(key);
    }
    setSignal(signal_id, state) {
        if (typeof signal_id !== 'string' || !signal_id || !['stop', 'go'].includes(state)) throw new TypeError('Signal requires an id and stop/go state');
        this.world._mutate(() => this.#signals.set(signal_id, state));
    }
    getSpeedCap(body) { return this.#drivers.get(this.world._record(referenceBody(body)).id)?.speed_cap ?? Infinity; }
    getState(vehicle) {
        const d = this.#drivers.get(this.world._record(referenceBody(vehicle)).id);
        return d ? { ...clone(d.config), progress: d.progress, speed_cap: d.speed_cap, finished: d.finished, suspended: !!d.suspended, backing: !!d.backing, body_id: d.body.body_id } : null;
    }
    /** Has a driver stop where it is for `seconds` (asked again, the longer of the two): someone at its door. False when `vehicle` is not in traffic. */
    holdVehicle(vehicle, seconds) {
        if (!(Number.isFinite(seconds) && seconds >= 0)) throw new TypeError('A hold is seconds, 0 or more');
        const d = this.#drivers.get(this.world._record(referenceBody(vehicle)).id); if (!d) return false;
        d.held = Math.max(d.held ?? 0, seconds); return true;
    }
    /** The speed `body` is backing off at, or 0 (its path motor asks). */
    _backing(body) { return this.#drivers.get(body.body_id)?.backing ? BACK_OFF.speed : 0; }
    /** How far `r` can back straight up before it meets anything, up to `reach` (what it is pinned against, before it, aside). */
    #roomBehind(r, reach, ignore = []) {
        const to = add(r.position, scale([Math.cos(r.rotation), Math.sin(r.rotation)], -reach));
        return this.world.getPathClearance({ body: r.handle, from: r.position, to, from_rotation: r.rotation, ignore_body: [r.handle, ...ignore], include_ghosts: false }).distance;
    }
    /** Backs a driver off a vehicle it is pinned against, a stretch at a time, so both can try their way again (BACK_OFF). */
    #backOff(d, r, seconds) {
        if (d.backing) {
            const b = d.backing; b.seconds -= seconds;
            const left = b.reach - length(sub(r.position, b.from)), blocker = this.world.fetchBody(b.body_id);
            if (left <= 0 || b.seconds <= 0 || this.#roomBehind(r, BACK_OFF.room, blocker ? [blocker] : []) < BACK_OFF.room - 1) { d.backing = null; d.yields = BACK_OFF.yields; }
            return;
        }
        if (d.yields > 0) { d.yields -= seconds; d.speed_cap = 0; d.pinned = 0; return; }
        if (d.tries && d.progress - d.tried_at > BACK_OFF.clear) d.tries = 0;
        const held = r.motor.path_controller.held_by;
        if (held === null || d.speed_cap < BACK_OFF.still || Math.abs(r.motor.getSpeed()) > BACK_OFF.still) { d.pinned = 0; return; }
        const blocker = this.world.fetchBody(held), other = blocker && this.world._record(blocker);
        // Only another vehicle across its way, and not while that one backs off itself: one of a pair moves at a time.
        if (!(other?.motor instanceof vehicleMotor) || Math.cos(other.rotation - r.rotation) > SAME_WAY || this.#drivers.get(held)?.backing) { d.pinned = 0; return; }
        d.pinned = (d.pinned ?? 0) + seconds;
        if (d.pinned < BACK_OFF.after) return;
        const reach = r.motor.config.wheel_base * Math.min(BACK_OFF.far, BACK_OFF.reach + BACK_OFF.further * (d.tries ?? 0)), room = this.#roomBehind(r, reach + BACK_OFF.room, [blocker]) - BACK_OFF.room;
        if (room < BACK_OFF.least) { d.pinned -= .5; return; }   // (someone behind it: looked at again in half a second)
        d.backing = { from: [...r.position], reach: Math.min(reach, room), seconds: BACK_OFF.seconds, body_id: held };
        d.pinned = 0; d.tries = (d.tries ?? 0) + 1; d.tried_at = d.progress;
    }
    /** Must a car wait: another car on a turn in `box`, or one coming along an `oncoming` lane that will be at its line within `GIVE_WAY_LEAD` seconds? */
    #giveWay({ box, oncoming }, id, waited = 0) {
        for (const lane_id of box ?? []) {
            for (const o of this.#occupancy.get(lane_id) ?? []) if (o.id !== id) return true;
            for (const other of this.#taken.get(lane_id) ?? []) if (other !== id) return true;   // (let in, and on its way to it)
            for (const o of this.#waited.get(lane_id) ?? []) if (o.id !== id && (o.seconds > waited || (o.seconds === waited && o.id < id))) return true;   // (at its line longer than this one: it goes first)
        }
        for (const { lane_id, length } of oncoming ?? []) for (const o of this.#occupancy.get(lane_id) ?? []) {
            if (o.id === id) continue;
            // (one waiting at its line to go over this one's way has been there first; one waiting for anything else is not coming)
            if (o.speed < GIVE_WAY_MOVING) { if (box?.includes(o.next) && length - o.along - o.reach < AT_LINE) return true; continue; }
            if (Math.max(0, length - o.along - o.reach) / o.speed < GIVE_WAY_LEAD) return true;
        }
        return false;
    }
    /** Is someone on foot in `area` ([left, top, right, bottom]), or about to be within `FOOT_LEAD` seconds as they go? (Asked of the spatial grid.) */
    #someoneOn([l, t, r, b]) {
        const near = Math.hypot(r - l, b - t) / 2 + FOOT_REACH;
        for (const hit of this.world.peruseNearbyEntities([(l + r) / 2, (t + b) / 2], { near_range: near, include_ghosts: false, exclude_groups: BODY_GROUP.STATIC, sort_by: 'none' })) {
            const o = this.world._record(hit.body); if (!o.motor || o.motor instanceof vehicleMotor || o.parent_mount) continue;
            const pad = shapeReach(o.shape) + FOOT_ROOM;
            for (let s = 0; s <= FOOT_LEAD; s += FOOT_LEAD / 4) { const x = o.position[0] + o.velocity[0] * s, y = o.position[1] + o.velocity[1] * s; if (x > l - pad && x < r + pad && y > t - pad && y < b + pad) return true; }
        }
        return false;
    }
    /** Is a car on a stretch a driver wants to come out onto (`joins`), or coming to it within `JOIN_LEAD` seconds? One standing in a queue short of it is not. */
    #comingBy(joins, id) {
        for (const { lane_id, from, to } of joins) for (const o of this.#occupancy.get(lane_id) ?? []) {
            if (o.id === id || o.along - o.reach > to) continue;
            const short = from - o.along - o.reach; if (short <= 0 || (o.speed > GIVE_WAY_MOVING && short / o.speed < JOIN_LEAD)) return true;
        }
        return false;
    }
    /** A driver at the way out of a lot (`stop.joins`) kept waiting asks to be let in, until it is out on the lane or has held the lane up long enough. */
    #askIn(d, id, stop, going, at_line, seconds) {
        const j = stop.joins[0], mine = this.#let_in.get(j.lane_id)?.id === id;
        if (mine) { if (!this.#comingBy(stop.joins, id)) d.asking += seconds; if (d.asking > LET_IN.hold && !going) { this.#let_in.delete(j.lane_id); d.asking = -LET_IN.rest; } return; }
        if (going || !at_line) return;
        d.asking = (d.asking ?? 0) + seconds;
        if (d.asking > LET_IN.after && !this.#let_in.has(j.lane_id)) { this.#let_in.set(j.lane_id, { id, from: j.from, to: j.to }); d.asking = 0; }
    }
    /** Files every driver on a lane route under its lane and how far along, nearest the lane's start first. */
    #fileOnLanes() {
        for (const list of this.#occupancy.values()) list.length = 0;
        this.#onLanes.clear(); this.#taken.clear(); this.#waited.clear();
        // (one let in is out once it is on the lane itself, past where it joins it; one gone from the traffic asks no more)
        for (const [lane_id, ask] of this.#let_in) { const d = this.#drivers.get(ask.id), route = d && this.#routes.get(d.config.route_id); if (!route || d.finished || d.suspended || route.lanes[d.span ?? 0]?.lane_id === lane_id) this.#let_in.delete(lane_id); }
        for (const [id, d] of this.#drivers) {
            if (d.takes) { if (this.#reservations.get(d.takes.conflict_id) === id) this.#take(d.takes.lane_id, id); else d.takes = null; }
            if (d.waits?.seconds > BOX_PATIENCE) { let on = this.#waited.get(d.waits.lane_id); if (!on) this.#waited.set(d.waits.lane_id, on = []); on.push({ id, seconds: d.waits.seconds }); }
            const route = this.#routes.get(d.config.route_id); if (!route?.lanes.length || d.finished || d.suspended || !this.world.fetchBody(id)) continue;
            const r = this.world._record(d.body); let s = route.segments[d.segment];
            while (d.segment < route.segments.length - 1 && dot(sub(r.position, s.from), s.direction) >= s.length) s = route.segments[++d.segment];
            d.progress = s.start + clamp(dot(sub(r.position, s.from), s.direction), 0, s.length);
            d.span = this.#span(route, d.progress, d.span ?? 0);
            const span = route.lanes[d.span];
            let list = this.#occupancy.get(span.lane_id); if (!list) this.#occupancy.set(span.lane_id, list = []);
            const speed = Math.max(0, r.motor.getSpeed()), along = alongLane(span, d.progress), braking = r.motor.config.braking * r.config.mass / massProperties(r).mass;
            // (where it goes next, whether it can still stop on this lane, and whether it has waited long enough to merge first)
            list.push({ id, along, speed, reach: shapeReach(r.shape), next: route.lanes[d.span + 1]?.lane_id ?? null, holds: span.to - along - frontOf(r.shape) >= speed * speed / (2 * braking), claims: (d.merging ?? 0) > MERGE_PATIENCE });
            this.#onLanes.add(id);
        }
        for (const list of this.#occupancy.values()) list.sort((a, b) => a.along - b.along || a.id - b.id);
    }
    /** The nearest driver ahead of `d` on its own lanes within `look`: `{gap, other}` (centre to centre, along the route), or null. */
    #ahead(route, d, id, look) {
        for (let i = d.span; i < route.lanes.length; i++) {
            const span = route.lanes[i], from = i === d.span ? alongLane(span, d.progress) : span.from;
            if (span.start - d.progress > look) break;
            for (const o of this.#occupancy.get(span.lane_id) ?? []) {
                if (o.id === id || o.along < from || o.along > span.to) continue;
                const gap = span.start + (o.along - span.from) * (span.to > span.from ? span.length / (span.to - span.from) : 1) - d.progress;
                return gap <= look ? { gap, other: o } : null;
            }
        }
        return null;
    }
    /** Is `d` the first car on the lane it is on? */
    #leads(route, d, id) { return !route.lanes.length || this.#occupancy.get(route.lanes[d.span].lane_id)?.at(-1)?.id === id; }
    /** Files `id` as on its way onto a turn it has been let into. */
    #take(lane_id, id) { let on = this.#taken.get(lane_id); if (!on) this.#taken.set(lane_id, on = new Set()); on.add(id); }
    /**
     * Two lanes of one way in side by side, one changing into the other's way over the junction (a span's `merges`): how
     * much room `d` has behind the car it falls in behind, or Infinity. One clear ahead goes first; side by side, the one
     * that keeps its lane does (`first`), unless the other has waited `MERGE_PATIENCE` and this one can still stop.
     */
    #mergeRoom(route, d, id, reach, look, braking) {
        let least = Infinity;
        for (let i = d.span; i < route.lanes.length; i++) {
            const span = route.lanes[i]; if (span.start - d.progress > look) break;
            if (!span.merges) continue;
            const left = span.start + span.length - d.progress, me = (this.#occupancy.get(route.lanes[d.span].lane_id) ?? []).find(o => o.id === id), coming = i > d.span;
            for (const m of span.merges) for (const [lane_id, length, before] of [[m.lane_id, m.length, false], [m.from, m.length + m.from_length, true]]) for (const o of this.#occupancy.get(lane_id) ?? []) {
                if (o.id === id || (before && o.next !== m.lane_id)) continue;
                const lead = left - (length - o.along), clear = reach + o.reach;
                if (lead > look + clear || lead <= -clear) continue;
                if (lead < clear) {
                    let first = m.first || Math.sign(lead) || Math.sign(id - o.id);   // (1: the other goes first)
                    if (m.first > 0 && me?.claims && before && o.holds) first = -1;
                    if (m.first < 0 && o.claims && coming && me?.holds) first = 1;
                    if (first < 0) continue;
                }
                const room = lead - clear - d.config.following_distance + o.speed * o.speed / (2 * braking);
                // (still short of the junction, it may come up to its line)
                least = Math.min(least, coming ? Math.max(room, span.start - d.progress - frontOf(this.world._record(d.body).shape) - d.config.following_distance) : room);
            }
        }
        return least;
    }
    /** Lane positions of the drivers on lane routes, nearest the lane's start first: `[{body_id, along, speed}]`. */
    getLaneOccupancy(lane_id) { return (this.#occupancy.get(lane_id) ?? []).map(o => ({ body_id: o.id, along: o.along, speed: o.speed })); }
    _update(seconds = this.world.config.fixed_step) {
        this.#fileOnLanes();
        // Stable order makes an unreserved crossing deterministic. No pairwise driver scan.
        for (const [id, d] of this.#drivers) {
            if (!this.world.fetchBody(id)) { this.removeVehicle(id); continue; }
            const r = this.world._record(d.body), route = this.#routes.get(d.config.route_id);
            if (r.parent_mount) {
                if (!d.suspended) for (const [key, owner] of this.#reservations) if (owner === id) this.#reservations.delete(key);
                d.suspended = true; d.speed_cap = 0; continue;
            }
            d.suspended = false;
            if (!r.config.active) { this.removeVehicle(id); continue; }
            if (d.finished) continue;
            // Track adjacent route segments; do not search every road or every car.
            let s = route.segments[d.segment];
            while (d.segment < route.segments.length - 1 && dot(sub(r.position, s.from), s.direction) >= s.length) s = route.segments[++d.segment];
            d.progress = s.start + clamp(dot(sub(r.position, s.from), s.direction), 0, s.length);
            d.speed_cap = route.config.speed_limit;
            if (d.held > 0) { d.held -= seconds; d.speed_cap = 0; }
            const motor = r.motor, speed = Math.max(0, motor.getSpeed()), braking = motor.config.braking * r.config.mass / massProperties(r).mass;
            // A lane span's own limit holds on it, and a slower one ahead is slowed for in time, gently (half the car's
            // braking), its nose there at that speed.
            if (route.lanes.length) {
                const at = this.#span(route, d.progress, d.span ?? 0), gentle = braking / 2, reach = d.speed_cap * d.speed_cap / (2 * gentle) + frontOf(r.shape);
                for (let i = at; i < route.lanes.length; i++) {
                    const span = route.lanes[i], ahead = i === at ? 0 : span.start - d.progress - frontOf(r.shape);
                    if (ahead > reach) break;
                    if (span.speed_limit !== undefined) d.speed_cap = Math.min(d.speed_cap, Math.sqrt(span.speed_limit * span.speed_limit + 2 * gentle * Math.max(0, ahead)));
                }
            }
            const stops = route.config.stops;
            for (; d.stop_index < stops.length && stops[d.stop_index].distance - d.progress < -stops[d.stop_index].clearance_distance; d.stop_index++)
                if (this.#reservations.get(stops[d.stop_index].conflict_id) === id) this.#reservations.delete(stops[d.stop_index].conflict_id);
            for (let k = d.stop_index; k < stops.length; k++) {
                const stop = stops[k], remaining = stop.distance - d.progress;
                if (remaining < -stop.clearance_distance) {
                    if (this.#reservations.get(stop.conflict_id) === id) this.#reservations.delete(stop.conflict_id);
                    continue;
                }
                // Once over the line, finish clearing the crossing even if the signal changes, and heed the next stop
                // (a crossing just past a crosswalk, a crosswalk inside a crossing).
                if (remaining < 0) continue;
                const horizon = speed * speed / (2 * braking) + motor.config.wheel_base + d.config.following_distance;
                const own = !stop.signal_id || this.#signals.get(stop.signal_id) === 'go';
                // (or on another green, in a gap: nothing on a turn that crosses it, nothing coming the other way soon)
                const in_gap = !own && !!stop.gap && this.#signals.get(stop.gap.signal_id) === 'go', signal_ok = own || in_gap;
                const owner = this.#reservations.get(stop.conflict_id);
                // A car holding the crossing that can no longer stop before the line goes on through a change to red.
                const committed = owner === id && remaining <= speed * speed / (2 * braking) + frontOf(r.shape);
                let admitted = (signal_ok || committed) && (!stop.conflict_id || owner === undefined || owner === id) && (!stop.walkway_id || committed || !this.walkwayBlocked(stop.walkway_id, stop.crosses));
                // Not over ground someone is walking on, nor out onto a lane ahead of a car coming along it (looked at until it is on its way).
                if (admitted && !committed && ((stop.clear && this.#someoneOn(stop.clear.area)) || (stop.joins && this.#comingBy(stop.joins, id)))) admitted = false;
                if (stop.joins) this.#askIn(d, id, stop, admitted || committed, speed < QUEUED_SPEED && remaining < AT_LINE + frontOf(r.shape), seconds);
                // Not into a turn while a car is on one that crosses it, nor (giving way) ahead of a car coming the other way.
                if (admitted && !committed && (owner !== id || (stop.takes && !d.takes)) && (in_gap ? this.#giveWay(stop.gap, id) : stop.box && this.#giveWay(stop, id, d.waits?.seconds))) {
                    admitted = false;
                    // (on its own green with only the others in its way: how long, so a steady stream of them lets it in)
                    if (stop.takes && own && speed < QUEUED_SPEED && remaining < AT_LINE + frontOf(r.shape)) { if (d.waits?.lane_id !== stop.takes) d.waits = { lane_id: stop.takes, seconds: 0 }; d.waits.seconds += seconds; }
                } else if (d.waits && own && !admitted) d.waits = null;   // (held by something else: it holds nobody up)
                // A crossing is taken only when the walkways inside it and just past it are clear, so no car waits in the box for walkers.
                if (admitted && stop.conflict_id && owner !== id) for (let j = k + 1; j < stops.length; j++) {
                    const next = stops[j]; if (next.distance > stop.distance + stop.clearance_distance) break;
                    if (next.walkway_id && this.walkwayBlocked(next.walkway_id, next.crosses)) { admitted = false; break; }
                }
                // Don't block the box: a car only takes a crossing when the road past it has room for it.
                if (admitted && stop.conflict_id && owner !== id && this.#queued(route, stop.distance + stop.clearance_distance, id, motor.config.wheel_base)) admitted = false;
                if (admitted && stop.conflict_id && remaining <= horizon) {
                    this.#reservations.set(stop.conflict_id, id);
                    // (only the first in its lane: one queued behind another would hold up those its leader waits for)
                    if (stop.takes && !d.takes && this.#leads(route, d, id)) { d.waits = null; d.takes = { conflict_id: stop.conflict_id, lane_id: stop.takes }; this.#take(stop.takes, id); }
                }
                // One that must wait gives the crossing back, so it never holds a junction it is not in.
                if (!admitted && owner === id) this.#reservations.delete(stop.conflict_id);
                if (!admitted) { d.speed_cap = Math.min(d.speed_cap, Math.sqrt(2 * braking * Math.max(0, remaining - frontOf(r.shape) - d.config.following_distance))); break; }
                // Let through here: heed the next stop too while it is within stopping reach (a light on the same line
                // as the crosswalk before it), else it is met in its turn.
                if (!(k + 1 < stops.length && stops[k + 1].distance - d.progress <= horizon)) break;
            }
            const lanes = this.#onLanes.has(id);
            if (lanes) {
                // Someone waiting to come out of a lot ahead is let in, by the first that can stop short of where it comes out.
                if (this.#let_in.size) for (let i = d.span; i < route.lanes.length; i++) {
                    const span = route.lanes[i], along = i === d.span ? alongLane(span, d.progress) : span.from, off = span.start - d.progress; if (off > PREDICTION_PACE * 2) break;
                    const ask = this.#let_in.get(span.lane_id); if (!ask || ask.id === id || ask.from < along || ask.from > span.to) continue;
                    const room = (i === d.span ? 0 : off) + ask.from - along - shapeReach(r.shape) - LET_IN.room;
                    // (gently, at half its braking, so it is never too late; and it stays put a little over its mark)
                    if (speed * speed / (2 * braking) <= room + LET_IN.room) d.speed_cap = Math.min(d.speed_cap, Math.sqrt(braking * Math.max(0, room)));
                }
                // Follow the car ahead on the lanes: room to stop behind where it could stop.
                const look = speed * speed / (2 * braking) + motor.config.wheel_base * 2 + d.config.following_distance + PREDICTION_PACE;
                const next = this.#ahead(route, d, id, look);
                if (next) {
                    const room = next.gap - shapeReach(r.shape) - next.other.reach - d.config.following_distance + next.other.speed * next.other.speed / (2 * braking);
                    d.speed_cap = Math.min(d.speed_cap, Math.sqrt(2 * braking * Math.max(0, room)));
                }
                const merge = this.#mergeRoom(route, d, id, shapeReach(r.shape), look, braking);
                if (merge < Infinity) {
                    const cap = Math.sqrt(2 * braking * Math.max(0, merge));
                    // (held at its line by the merge alone: that is the wait that earns it its turn)
                    d.merging = cap < d.speed_cap && speed < QUEUED_SPEED ? (d.merging ?? 0) + seconds : d.speed_cap < QUEUED_SPEED ? 0 : d.merging ?? 0;
                    d.speed_cap = Math.min(d.speed_cap, cap);
                } else d.merging = 0;
            }
            // A driver off the lanes predicts the moving bodies the shared spatial grid finds near it. One on the
            // lanes needs no search: it follows the others on the lanes above, meets them only at reserved
            // crossings, stops before walkers on its way over a walkway, and pathMotor's forward clearance cast (same masks and
            // physical shapes) catches anything else standing in its lane.
            const horizon = d.config.prediction_seconds;
            // The reach is what this car covers at its own speed (a slow or waiting car looks only near), plus room
            // for what comes at it at a walking-to-street pace: bodies faster than that are found by their own drivers.
            const radius = (speed + PREDICTION_PACE) * horizon + motor.config.wheel_base * 2;
            if (!lanes) for (const hit of this.world.peruseNearbyEntities(d.body, { near_range: radius, query_body: d.body, include_ghosts: false, exclude_groups: BODY_GROUP.STATIC, sort_by: 'none' })) {
                const other = this.world._record(hit.body);
                if (other.config.physics_type === 'static') continue;
                const relative = sub(other.position, r.position), ahead = dot(relative, [Math.cos(r.rotation), Math.sin(r.rotation)]);
                if (ahead < 0) continue;
                // Two bodies whose bounding circles never meet on their straight courses cannot touch: skip the sweep.
                const v = sub(other.velocity, r.velocity), vv = dot(v, v), t = vv > 1e-9 ? clamp(-dot(relative, v) / vv, 0, horizon) : 0;
                if (length(add(relative, scale(v, t))) > shapeReach(r.shape) + shapeReach(other.shape) + REACH_SLACK) continue;
                const contact = this.world.predictCollision({ body_a: d.body, body_b: hit.body, seconds: horizon });
                if (!contact) continue;
                const distance = Math.max(0, speed * contact.seconds - d.config.following_distance);
                d.speed_cap = Math.min(d.speed_cap, Math.sqrt(2 * braking * distance));
            }
            if (motor.path_controller.path) this.#backOff(d, r, seconds);
            if (!motor.path_controller.path) {
                if (route.config.loop) {
                    // A loop must be authored closed; teleporting between endpoints is never implied.
                    if (length(sub(route.config.points[0], route.config.points.at(-1))) > d.config.arrival_distance) throw new Error('Loop route must be closed');
                    for (const [key, owner] of this.#reservations) if (owner === id) this.#reservations.delete(key);
                    d.segment = d.stop_index = 0; d.progress = 0;
                    motor.path_controller.path = clone(route.config.points); motor.path_controller.index = 1;
                } else { d.finished = true; d.speed_cap = 0; this.removeVehicle(id); this.world._emit('trafficRouteCompleted', { body: d.body, route_id: d.config.route_id }); }
            }
        }
    }
    _clear() { this.#walkways.clear(); this.#drivers.clear(); this.#reservations.clear(); this.#routes.clear(); this.#signals.clear(); this.#occupancy.clear(); this.#onLanes.clear(); this.#taken.clear(); this.#waited.clear(); this.#let_in.clear(); }
    _saveState() { return { routes: [...this.#routes].map(([id, r]) => [id, clone(r.config)]), signals: [...this.#signals], reservations: [...this.#reservations], walkways: [...this.#walkways].map(([id, on]) => [id, [...on]]), drivers: [...this.#drivers].map(([id, d]) => [id, { ...clone(d), body: undefined }]) }; }
    _loadState(packet) {
        if (!packet) return;
        for (const [id, cfg] of packet.routes) this.registerRoute(id, cfg);
        for (const [id, state] of packet.signals) this.setSignal(id, state);
        for (const [id, d] of packet.drivers) {
            const r = this.world._record(id);
            if (!(r.motor instanceof vehicleMotor) || !this.#routes.has(d.config.route_id)) throw new TypeError('Invalid saved traffic driver');
            number(d.segment, 'segment', 0, this.#routes.get(d.config.route_id).segments.length - 1);
            number(d.progress, 'progress', 0); number(d.speed_cap, 'speed_cap', 0); number(d.stop_index, 'stop_index', 0); number(d.span ??= 0, 'span', 0);
            if (![d.segment, d.stop_index, d.span].every(Number.isInteger)) throw new TypeError('Invalid traffic cursor');
            this.#drivers.set(id, { ...clone(d), body: r.handle });
        }
        for (const [walkway_id, ids] of packet.walkways ?? []) this.#walkways.set(walkway_id, new Set(ids.map(id => { number(id, 'walkway body', 0); return id; })));
        for (const [key, id] of packet.reservations) { if (!this.#drivers.has(id)) throw new TypeError('Reservation has no driver'); this.#reservations.set(key, id); }
    }
}
