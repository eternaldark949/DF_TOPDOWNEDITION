// HER DRIVING: getting into a car and out of it, and the wheel and pedals while she is in, after classic's
// engine/cars.js and TrafficVehicle.driverInput (traffic/traffic-vehicle.js). A `driving` record (`driving:drive`)
// holds the numbers.
//
//   in    E (or USE) beside a car's body, within `reach`: she walks to its nearer front door (`approach`, the record's
//         `doors`) and gets in there, taking the driver's seat (mounted on the car, so she rides it and its physics
//         carries her), out of sight until seating is drawn. A car off the street leaves the traffic for good (the
//         street life's `release`); every car she drives handles by `handling`. `enter` puts her in at once.
//   doors the front door that gets her driving sooner: the driver's (left), or the passenger's, where she slides across
//         (`slide_seconds`, counted as walk before choosing); round the nose or the tail when she is on the far side,
//         and never a door that is blocked. Any move of the stick stops the walk (`cancel`). Stuck on the way, or slower
//         than `give_up_seconds`, she gets in anyway while still beside the car. A bike's saddle has a side each way and
//         no slide. A car door closes behind her (`door_sound`), getting in and out.
//   taken  a car the street life drives has someone at its wheel (`aboard`, occupants.mjs): its driver stops for her, she
//         goes to their door, pulls them out and gets in. Whoever sat beside them rides along.
//   engine a parked car's engine is off (engines.mjs): getting in starts it, and the car moves once it runs (the slide
//         and the start-up overlap). Getting out leaves it running a while.
//   wheel the stick points where the car should go, as classic's touch stick did: its push along the car is the
//         pedal, its angle off the nose the wheel, eased as the car's turn builds; hauled back while rolling it is
//         the brake, straight. Keys are pedals and wheel: up the throttle, down the brake and then reverse once
//         nearly stopped, left and right the wheel. The handbrake locks the rear.
//   out   E again: she steps out beside the driver's door (the other side, then the ends, when that is blocked) and
//         the car rolls on to a stop where it is.
//   view  at the wheel the camera draws back (`wheel_zoom`), leads the car the way it moves and draws back a little
//         more at speed (`view()`).
//   her car  her own car is the car whose id is `own_car` (cars.mjs): a car on its map like any other, which
//            stands where she leaves it.
//   skids the rear tyres mark the road while they slide, lock under hard braking or drag on the handbrake (`skids`).
//   crashes her car meeting anything hard enough crunches and shakes (`crash`); someone with health it hits fast is hurt
//         and thrown, someone on foot without (a passer-by) is knocked aside; a car that hits her on foot hurts her.
//   seats  she sits in the driver's seat, out of sight under the roof; aiming, she leans out of her window (`seating`,
//         seats.mjs), turned the way she aims inside her side's arc, and shoots once she is far enough out. The crew
//         take the other seats (`board`) and lean out the same way (`aimCrew`); they get out with her.

import { saddlePose } from './riding.mjs';
import { seatLayout, seatAim, seatPose, inArc } from './seats.mjs';
import { readEngine } from './engines.mjs';
import { readEngineSound } from './engine-sounds.mjs';

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Checks a `driving` record and returns it. */
export function readDriving(record, where = 'driving') {
    if (!record || record.kind !== 'driving') throw new TypeError(`${where} is not a driving record`);
    number(record.reach, `${where}.reach`); number(record.exit_gap, `${where}.exit_gap`);
    const fields = {
        handling: ['max_speed', 'reverse_speed', 'acceleration', 'braking', 'max_steering', 'steering_rate', 'lateral_grip', 'drag', 'wheel_base_share', 'grip_lock'],
        stick: ['center_gain', 'turn_rate', 'return_rate', 'fast_return_rate', 'light_lock', 'full_lock_push', 'yaw_damp', 'haul_back', 'reverse_below', 'reverse_lock'],
        camera: ['lead', 'lead_ease', 'wheel_zoom', 'zoom_span', 'zoom_floor'],
        skids: ['slide', 'brake_speed', 'handbrake_speed', 'every', 'width', 'inset', 'seconds'],
        seating: ['seats', 'front_share', 'rear_share', 'side_share', 'arc_degrees', 'knee_degrees', 'lean_rate', 'ready_lean', 'lean_out_share'],
        crashes: ['crunch_speed', 'crunch_full', 'crunch_gap', 'shake_min', 'shake_max', 'shake_per_speed', 'hit_speed', 'damage_per_speed', 'push_share', 'grace', 'knock_speed', 'knock_seconds', 'run_over_speed', 'run_over_damage'],
        doors: ['walk_speed', 'door_gap', 'corner_gap', 'arrive', 'stuck_seconds', 'give_up_seconds', 'slide_seconds']
    };
    for (const [group, names] of Object.entries(fields)) {
        if (!record[group]) throw new TypeError(`${where}.${group} is missing`);
        for (const name of names) number(record[group][name], `${where}.${group}.${name}`);
    }
    if (typeof record.skids.color !== 'string') throw new TypeError(`${where}.skids.color is a colour`);
    if (typeof record.crashes.sound !== 'string') throw new TypeError(`${where}.crashes.sound names a sound`);
    if (typeof record.doors.door_sound !== 'string') throw new TypeError(`${where}.doors.door_sound names a sound`);
    readEngine(record.engine, `${where}.engine`);
    readEngineSound(record.engine_sound, `${where}.engine_sound`);
    if (record.own_car !== undefined && typeof record.own_car !== 'string') throw new TypeError(`${where}.own_car is her car's id`);
    return record;
}

/**
 * Her driving on `engine`, for the player `entity`. `agents()` is the street life of the map she is on, or null (a car
 * taken off its street is released from it); `cars` (cars.mjs) finds her own car by its id. Registers the system
 * `driving` (the camera's lead, the drive ended when a map is left) and the UI value `driving` (`{at_wheel, on_foot, use_label, prompt}`).
 * `aboard` (occupants.mjs) is who sits in the street's cars; without it they are empty.
 * `engines` (engines.mjs) starts a car's engine as she gets in and keeps it running a while after; without it every
 * car runs. Returns `{near(), approach(car), cancel(), enter(car), exit(), drive(input), view(), car, own_car, driving,
 * approaching, holding, on}`; `on` hears `approaching` (`{car, seat, side}`), `pulling` (`{car, side}`), `pulled` (`{car, person}`), `entered` (`{car, taken}`), `exited`
 * (`{car}`), `exit_blocked` (`{car}`), `crash` (`{car, with, strength, at, shake}`: a knock hard enough to crunch,
 * `shake` the camera's in logical pixels), `hit` and `knocked` (`{car, target, strength}`).
 */
export function driving({ engine, entity, person = null, record = 'driving:drive', agents = () => null, aboard = null, cars = null, engines = null, tune = (property, base) => base }) {
    const D = readDriving(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    let saddle = null, stick = D.stick, analogSteering = false;
    const listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const state = { car: null, lead: [0, 0], zoom: 1, near: null, skid: null, crunch: 0, hits: new Map(), clock: 0, approach: null, pull: null, slide: 0 };
    const S = D.seating, riders = new Map();   // (who sits in her car: {seat, lean, target, angle, previous, limited}; she is seat 0)

    /** A car's half length and half width, as it stands (how far its collision shape reaches along and across it, already at its scale). */
    function size(car) {
        const shape = car.collision_shape;
        if (shape?.shape_type === 'box') return [shape.dimensions[0] / 2, shape.dimensions[1] / 2];
        if (shape?.points) { let l = 0, w = 0; for (const [x, y] of shape.points) { l = Math.max(l, Math.abs(x)); w = Math.max(w, Math.abs(y)); } return [l, w]; }
        return [shape?.radius ?? 20, shape?.radius ?? 20];
    }
    /** How far her centre is from the car's body (0 inside it). */
    function gap(car) {
        const [x, y] = car.toLocal(entity.position), [hl, hw] = size(car);
        return Math.hypot(Math.max(0, Math.abs(x) - hl), Math.max(0, Math.abs(y) - hw));
    }
    /** The car she could get into now: the nearest one whose body is within `reach` of her, asked of the world's grid. */
    function near() {
        if (state.car) return null;
        let best = null, distance = D.reach;
        for (const hit of physics.peruseNearbyEntities(entity, { near_range: D.reach + 400 })) {
            const car = physics.elements.getEntityForBody(hit.body);
            if (!car || car.destroyed || car.kind !== 'vehicle' || !car.motor) continue;
            const d = gap(car); if (d <= distance) { best = car; distance = d; }
        }
        return best;
    }
    function show(thing, on) {
        const look = thing.get('look'); if (look) thing.set('look', { ...look, visible: on });
        for (const child of thing.children) show(child, on);
    }

    /** The seats of `car`: its own `seats` count (a property or its template's data), else the record's. */
    const layouts = new WeakMap();   // (a car's seats, worked out once)
    const seatsOf = car => layouts.get(car) ?? layouts.set(car, seatLayout(size(car), Math.max(1, Math.round(car.get('seats', S.seats))), S)).get(car);
    /** Sits `person` in `car`'s seat `index`, out of sight. */
    function sit(car, person, index) {
        const seat = seatsOf(car)[index];
        car.attach(person, { at: car.get('saddle') ?? seatPose(seat, size(car), car.rotation, null, 0, S).at });
        person.motor?.setMovement?.([0, 0]);
        if (!car.get('saddle')) show(person, false);
        riders.set(person, { index, lean: 0, target: 0, angle: null, previous: null, limited: false });
    }
    /** Lays each rider where their lean puts them: sat out of sight, or out of the window, turned the way they aim. */
    function poseRiders(seconds) {
        const car = state.car; if (!car || !riders.size || car.get('saddle')) return;
        const seats = seatsOf(car), half = size(car), k = 1 - Math.exp(-S.lean_rate * seconds);
        for (const [person, r] of riders) {
            if (person.destroyed) { riders.delete(person); continue; }
            r.lean += (r.target - r.lean) * k; if (Math.abs(r.lean - r.target) < 1e-3) r.lean = r.target;
            const seat = seats[r.index], pose = seatPose(seat, half, car.rotation, r.angle ?? car.rotation + seat.side * Math.PI / 2, r.lean, S);
            const was = r.pose;   // (moved only when it changes: a rider sat still costs nothing)
            if (!was || Math.abs(was.at[1] - pose.at[1]) > 1e-3 || Math.abs(wrap(was.rotation - pose.rotation)) > 1e-3) {
                physics.setAttachmentPose(person.body, { local_position: pose.at, local_rotation: pose.rotation }); r.pose = pose;
            }
            const out = r.lean > .1; if (out !== r.shown) { show(person, out); r.shown = out; }
        }
    }
    /** Points `person` (in a seat of her car) along world `angle`, or null to sit back: `{ready, angle, limited}`. */
    function lean(person, angle, { soft = false } = {}) {
        const r = riders.get(person), car = state.car;
        if (!r || !car) return { ready: false, angle, limited: false };
        if (angle === null || !Number.isFinite(angle)) { r.target = 0; r.previous = null; r.limited = false; return { ready: false, angle: r.angle, limited: false }; }
        const seat = seatsOf(car)[r.index];
        r.angle = seatAim(seat, car.rotation, angle, S, { previous: r.previous, soft }); r.previous = r.angle;
        r.limited = !inArc(seat, car.rotation, angle, S); r.target = 1;
        return { ready: r.lean >= S.ready_lean, angle: r.angle, limited: r.limited };
    }
    /** Into a free seat of her car (or seat `index`): the seat, or -1 when there is none. */
    function board(person, index = null) {
        const car = state.car; if (!car || !person || person === entity || riders.has(person)) return -1;
        const taken = new Set([...riders.values()].map(r => r.index)), count = seatsOf(car).length;
        const seat = index ?? [...Array(count).keys()].find(i => i > 0 && !taken.has(i));
        if (seat === undefined || seat <= 0 || seat >= count || taken.has(seat)) return -1;
        sit(car, person, seat);
        emit('boarded', { car, person, seat });
        return seat;
    }
    /** Out of her car, beside its seat's door: true when they got out. */
    function alight(person, { force = false } = {}) {
        const car = state.car, r = riders.get(person); if (!car || !r || person === entity) return false;
        if (!car.detach(person, { exit_points: doors(car, seatsOf(car)[r.index], force), inherit_velocity: false })) return false;
        riders.delete(person); show(person, true);
        emit('alighted', { car, person });
        return true;
    }
    /** Where someone steps out of `seat`: their own side, the other, the ends, and further out when `force`. */
    function doors(car, seat, force) {
        const [hl, hw] = size(car), out = D.exit_gap + 12, x = seat.at[0], s = seat.side;
        const points = [[x, s * (hw + out)], [x, -s * (hw + out)], [-(hl + out), 0], [hl + out, 0], [-x, s * (hw + out)], [-x, -s * (hw + out)]];
        if (force) for (let k = 2; k <= 6; k++) points.push([x, s * (hw + out * k)], [x, -s * (hw + out * k)]);
        return points;
    }

    // --- walking to a door ---
    const G = D.doors;
    /** Where the straight line from `a` to `b` (a car's local frame) crosses its body grown by her radius. */
    function cuts([ax, ay], [bx, by], X, Y) {
        let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
        for (const [p, q] of [[-dx, ax + X], [dx, X - ax], [-dy, ay + Y], [dy, Y - ay]]) {
            if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
            const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
            if (t0 > t1) return false;
        }
        return t1 - t0 > 1e-6;
    }
    const radius = () => { const s = entity.collision_shape; return s?.radius ?? 12; };
    const clear = (car, local) => physics.isPlacementClear(entity.body, car.toWorld(local), { include_ghosts: false });
    /** Her way round `car` to the door at local `door` on `side`: `{via, length}` (corners to pass, in its frame), or null when the way is blocked. */
    function route(car, from, door, side) {
        const [hl, hw] = size(car), r = radius() + 2, X = hl + r, Y = hw + r, cx = hl + G.corner_gap, cy = hw + G.corner_gap;
        const through = points => { let n = 0; for (let i = 1; i < points.length; i++) n += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); return n; };
        if (!cuts(from, door, X, Y)) return { via: [], length: through([from, door]) };
        let best = null;
        for (const end of [1, -1]) {
            const near = [end * cx, side * cy], far = [end * cx, -side * cy];
            const via = from[1] * side > 0 || !cuts(from, near, X, Y) ? [near] : [far, near];
            if (via.some(p => !clear(car, p)) || cuts(from, via[0], X, Y)) continue;
            const length = through([from, ...via, door]);
            if (!best || length < best.length) best = { via, length };
        }
        return best;
    }
    /** The front door that gets her driving sooner: `{seat, side, door, via, cost}`, or null when none is reachable. */
    function pickDoor(car) {
        const seats = seatsOf(car), [, hw] = size(car), from = car.toLocal(entity.position), saddled = !!car.get('saddle'), y = hw + G.door_gap;
        const wheel_only = !saddled && aboard?.has(car);   // (someone at the wheel: it is their door she goes to)
        const doors = wheel_only ? [{ seat: 0, side: -1 }] : saddled || seats.length < 2 ? [{ seat: 0, side: -1 }, ...(saddled ? [{ seat: 0, side: 1 }] : [])] : [{ seat: 0, side: -1 }, { seat: 1, side: 1 }];
        let best = null;
        for (const { seat, side } of doors) {
            const door = [seats[seat].at[0], side * y]; if (!clear(car, door)) continue;
            const way = route(car, from, door, side); if (!way) continue;
            // (the slide across counts as walk: the passenger's door wins only when it gets her driving sooner)
            const cost = way.length + (seat === 1 ? G.slide_seconds * G.walk_speed : 0);
            if (!best || cost < best.cost) best = { seat, side, door, via: way.via, cost };
        }
        return best;
    }
    /** Walks her to `car`'s nearer front door (the nearest car by default) and gets her in there: true when she set off or got in. */
    function approach(car = near()) {
        if (state.car || state.approach || state.pull || !car || car.destroyed || !car.motor) return false;
        const pick = pickDoor(car);
        if (!pick) return enter(car);   // (every door blocked: in at once, as before the walk)
        const at = car.toWorld(pick.door);
        if (!pick.via.length && Math.hypot(at[0] - entity.position[0], at[1] - entity.position[1]) <= G.arrive) return pull(car, pick) || enter(car, { slide: pick.seat === 1 });
        state.approach = { car, ...pick, t: 0, best: Infinity, still: 0 };
        state.near = null;
        emit('approaching', { car, seat: pick.seat, side: pick.side });
        return true;
    }
    /** Stops a walk to a door (the stick moved, a scene took her); true when one was on. */
    function cancel() {
        if (state.pull) { letGo(); return true; }
        if (!state.approach) return false;
        state.approach = null; entity.motor?.cancelMovement?.(); entity.motor?.setMovement?.([0, 0]);
        return true;
    }
    // --- pulling out whoever is at the wheel (occupants.mjs) ---
    /** At the door `pick` of a car someone drives: she starts pulling them out. False when nobody is at its wheel. */
    function pull(car, pick) {
        if (!aboard?.has(car)) return false;
        state.pull = { car, door: pick.door, side: pick.side, t: 0, out: null }; state.near = null;
        entity.motor?.cancelMovement?.(); entity.motor?.setMovement?.([0, 0]);
        if (!car.get('saddle')) engine.audio?.playSound(G.door_sound, { at: car.position });
        aboard.hold(car);
        emit('pulling', { car, side: pick.side });
        return true;
    }
    const hand = side => side < 0 ? 'r' : 'l';   // (the hand nearer the wheel as she faces the car)
    /** Leaves the door: whoever is still at the wheel drives on; with them out already, whoever sat beside them gets out too. */
    function letGo() {
        const p = state.pull; if (!p) return;
        state.pull = null; person?.release?.(hand(p.side)); entity.motor?.clearFacing?.();
        if (p.out && !p.car.destroyed) aboard.abandon(p.car, [p.door[0], -p.door[1]], -p.side);
    }
    /** One step of it: the car held, her hand in at the wheel and then on whoever comes out, and in once they are clear. */
    function tug(seconds) {
        const p = state.pull; if (!p) return;
        const { car } = p, T = aboard.settings.pull;
        if (car.destroyed || !car.motor || (!p.out && !aboard.has(car)) || gap(car) > D.reach) { letGo(); return; }
        p.t += seconds;
        if (!p.out && p.t >= T.out_at) {
            p.out = aboard.pull(car, p.door, p.side) ?? car;
            car.motor.realignSteering(); car.motor.accelerateVehicle(0); car.motor.setHandbrake(1); car.motor.brakeVehicle(1);
            emit('pulled', { car, person: p.out === car ? null : p.out });
            if (p.out !== car && aboard.fighting(p.out)) { letGo(); return; }   // (on their feet and coming at her: she is not getting in yet)
        } else if (!p.out) aboard.hold(car);
        entity.motor?.setMovement?.([0, 0]);
        const seat = car.toWorld([p.door[0], p.side * size(car)[1] * S.side_share]);
        entity.motor?.lookInDirection?.([seat[0] - entity.position[0], seat[1] - entity.position[1]], { turn_speed: 20 });
        const held = p.out && p.out !== car && !p.out.destroyed && p.t < T.out_at + .2 ? p.out.position : p.out ? null : seat;
        if (held) person?.reachFor?.(hand(p.side), held); else person?.release?.(hand(p.side));
        if (p.t >= T.seconds) { state.pull = null; person?.release?.(hand(p.side)); entity.motor?.clearFacing?.(); enter(car); }
    }
    /** One step of the walk: toward the next corner, then the door; in at the door, or beside the car when stuck. */
    function walk(seconds) {
        const a = state.approach; if (!a) return;
        const car = a.car;
        aboard?.hold(car);   // (its driver stops for her)
        if (state.car || car.destroyed || !car.motor || gap(car) > D.reach * 3) { cancel(); return; }
        const her = entity.position, far = p => { const w = car.toWorld(p); return Math.hypot(w[0] - her[0], w[1] - her[1]); };
        while (a.via.length && far(a.via[0]) <= G.arrive + 4) { a.via.shift(); a.best = Infinity; }
        const target = a.via[0] ?? a.door, distance = far(target);
        a.t += seconds;
        if (distance < a.best - 1) { a.best = distance; a.still = 0; } else a.still += seconds;
        const there = !a.via.length && distance <= G.arrive;
        if (there || a.still > G.stuck_seconds || a.t > G.give_up_seconds) {
            const beside = gap(car) <= D.reach;
            cancel();
            if (there || beside) pull(car, a) || enter(car, { slide: a.seat === 1 });
            return;
        }
        entity.motor?.moveTo(car.toWorld(target), { speed: G.walk_speed, direct: true, arrival_distance: 1, face_movement: true, ...(person?.turn_speed ? { turn_speed: person.turn_speed } : {}) });
    }

    /** Into `car` (the nearest by default): true when she got in. `slide`: in by the passenger's door, across to the wheel. */
    function enter(car = near(), { passenger = false, slide = false } = {}) {
        if (state.car || !car || car.destroyed || !car.motor) return false;
        if (passenger && seatsOf(car).length < 2) return false;
        if (state.approach) cancel();
        // (in at once, as with every door blocked: whoever is at the wheel is out of it all the same)
        if (aboard?.has(car)) { const seat = seatsOf(car)[0]; aboard.pull(car, [seat.at[0], -(size(car)[1] + G.door_gap)], -1, { calm: true }); }
        stick = { ...D.stick, ...car.get('stick') };
        analogSteering = false;
        const taken = !!agents()?.release(car);
        const [hl] = size(car), H = { ...D.handling, ...car.get('handling') };
        const { wheel_base_share, ...motor } = H;
        // (her augments can tune the car she gets into: `car_top_speed` and `car_acceleration` scale its handling)
        car.motor.assembleVehicle({ ...motor, max_speed: tune('car_top_speed', motor.max_speed), acceleration: tune('car_acceleration', motor.acceleration), wheel_base: 2 * hl * wheel_base_share });
        car.motor.realignSteering(); car.motor.setHandbrake(0); car.motor.brakeVehicle(0); car.motor.accelerateVehicle(0);
        entity.motor?.setMovement?.([0, 0]);
        // (the driver's seat, seat 0: seats.mjs)
        sit(car, entity, passenger ? 1 : 0);
        car.set('driver', passenger ? 'service' : 'player');
        state.car = car; state.near = null; state.skid = null;
        state.slide = slide && !passenger && !car.get('saddle') && seatsOf(car).length > 1 ? G.slide_seconds : 0;
        if (!car.get('saddle')) engine.audio?.playSound(G.door_sound, { at: car.position });
        if (!passenger) engines?.start(car);
        // (whoever sat beside the driver is still there, before her crew take the seats left)
        const guest = passenger || car.get('saddle') || seatsOf(car).length < 2 ? null : aboard?.guest(car);
        if (guest) { sit(car, guest, 1); riders.get(guest).guest = true; }
        emit('entered', { car, taken });
        if (person && car.get('riding')) saddle = saddlePose(person, car);
        return true;
    }
    /** Whether the car waits on her: still sliding across, or its engine still starting. */
    const holding = () => !!state.car && (state.slide > 0 || (!!engines && state.car.get('driver') === 'player' && !engines.running(state.car)));
    /** Out of the car beside it: true when she got out (false while every side is blocked). */
    function exit({ force = false } = {}) {
        const car = state.car; if (!car) return false;
        if (!car.detach(entity, { exit_points: doors(car, seatsOf(car)[riders.get(entity).index], force), inherit_velocity: false })) { emit('exit_blocked', { car }); return false; }
        saddle?.stop(); saddle = null;
        riders.delete(entity); if (!car.get('saddle')) show(entity, true);
        // her crew get out with her (a crew member boxed in stays put until the next try)
        for (const person of [...riders.keys()]) alight(person, { force });
        // nobody at the wheel: it rolls on and comes to a stop where it is
        car.motor.realignSteering(); car.motor.accelerateVehicle(0); car.motor.setHandbrake(0); car.motor.brakeVehicle(.25);
        car.set('driver', null);
        state.car = null; state.skid = null; state.slide = 0;
        if (!car.get('saddle')) engine.audio?.playSound(G.door_sound, { at: car.position });
        engines?.leave(car);
        emit('exited', { car });
        return true;
    }

    /**
     * One step at the wheel: `move` [x, y] from the stick or keys, `analog` true for a stick (it points where the car
     * should go) and false for keys (pedals and wheel), `handbrake` true while held.
     */
    function drive({ move = [0, 0], analog = false, handbrake = false } = {}) {
        const car = state.car; if (!car) return;
        // (sliding across or the engine still starting: the car does not move for her yet)
        if (holding()) { car.motor.accelerateVehicle(0); car.motor.brakeVehicle(0); car.motor.setHandbrake(0); return; }
        const S = stick, motor = car.motor, speed = motor.getSpeed(), rolling = speed > S.reverse_below, [ix, iy] = move;
        let gas = 0, turn = 0;
        if (analog) {
            const a = car.rotation, push = Math.hypot(ix, iy);
            gas = ix * Math.cos(a) + iy * Math.sin(a);
            if (push > 0) {
                // Backing up, the stick points where the tail should go and the wheel works the other way round. (Classic
                // steered the nose at it: a stick behind the car sat by the ±180° seam, and the wheel flicked lock to
                // lock as it crossed, a reversing car fishtailing across the street.)
                const back = gas < 0 && !rolling, off = wrap(Math.atan2(iy, ix) - a - (back ? Math.PI : 0));
                if (!(rolling && Math.abs(off) > S.haul_back)) {   // (hauled back while rolling: the brake, not a spin)
                    // Controls already removed the radial dead zone. Classic's curve softens
                    // light pushes. Fade in the initial lock so leaving the dead zone cannot jerk the wheel.
                    const reach = .3 * push + .7 * push ** 2.2;
                    const lock = S.light_lock * Math.min(1, push / .15) + (1 - S.light_lock) * Math.min(1, reach / S.full_lock_push);
                    const error = clamp(off * 2, -1, 1);
                    const request = error * (S.center_gain + (1 - S.center_gain) * Math.abs(error));
                    const damped = request * lock - (car.angular_velocity ?? 0) * S.yaw_damp;
                    turn = Math.abs(damped) < .1 && Math.abs(off) < .05 ? 0 : clamp(back ? -damped : damped, -1, 1);
                }
            }
        } else {
            if (iy < 0) gas = 1;
            if (iy > 0) gas = rolling ? -1 : -.5;
            turn = ix < 0 ? -1 : ix > 0 ? 1 : 0;
        }
        if (gas > 0) { motor.brakeVehicle(0); motor.accelerateVehicle(Math.min(1, gas)); }
        else if (gas < 0 && rolling) { motor.accelerateVehicle(0); motor.brakeVehicle(Math.min(1, -gas)); }
        else if (gas < 0) { motor.brakeVehicle(0); motor.reverseVehicle(Math.min(1, -gas)); }
        else { motor.accelerateVehicle(0); motor.brakeVehicle(0); }
        if (speed < 0) turn *= S.reverse_lock;
        // A released keyboard also reports a zero vector. Only ease out a stick turn.
        if (!analog || ix || iy) analogSteering = analog;
        if (analogSteering) {
            // Start at the physical wheel, so taking over from AutoDrive never replays old stick input.
            const wheel = motor.lock > 0 ? clamp(motor.steering / motor.lock, -1, 1) : 0;
            const unwind = S.return_rate + (S.fast_return_rate - S.return_rate) * Math.min(1, Math.abs(speed) / D.handling.max_speed);
            const rate = turn * wheel < 0 ? S.turn_rate * 1.6 : Math.abs(turn) > Math.abs(wheel) ? S.turn_rate : unwind;
            if (Math.abs(turn - wheel) > .006) turn = wheel + (turn - wheel) * (1 - Math.exp(-rate * physics.config.fixed_step));
        }
        motor.steerVehicle(turn);
        motor.setHandbrake(handbrake ? 1 : 0);
    }

    /** Where the camera should look: `{lead: [x, y]}` ahead of the car, and `zoom`, the share of the zoom to keep at its speed. */
    const view = () => ({ lead: [...state.lead], zoom: state.zoom });

    /** The rear tyres' marks: a streak from where each rear wheel was to where it is, every `every` s while they skid. */
    function skids(seconds) {
        const car = state.car, K = D.skids; if (!car) return;
        const v = car.linear_velocity, f = [Math.cos(car.rotation), Math.sin(car.rotation)], speed = Math.abs(v[0] * f[0] + v[1] * f[1]);
        const slide = Math.abs(car.motor.axles?.rear_slip ?? (-v[0] * f[1] + v[1] * f[0])), inputs = car.motor.inputs;
        const level = Math.max(slide > K.slide ? Math.min(1, (slide - K.slide) / K.slide + .4) : 0,
            inputs.handbrake > 0 && speed > K.handbrake_speed ? .8 : 0, inputs.brake > .8 && speed > K.brake_speed ? .7 : 0);
        if (!level) { state.skid = null; return; }
        const [hl, hw] = size(car), x = -hl * (car.get('handling')?.wheel_base_share ?? D.handling.wheel_base_share);
        const y = car.get('single_track') ? 0 : hw - K.inset;
        const wheels = [car.toWorld([x, -y]), car.toWorld([x, y])];
        if (!state.skid) { state.skid = { wheels, t: 0 }; return; }
        if ((state.skid.t += seconds) < K.every) return;
        const from = state.skid.wheels, mid = [(from[0][0] + wheels[1][0]) / 2, (from[0][1] + wheels[1][1]) / 2];
        const line = (a, b) => ({ shape: 'line', points: [[a[0] - mid[0], a[1] - mid[1]], [b[0] - mid[0], b[1] - mid[1]]], stroke: K.color, line_width: K.width, alpha: level });
        engine.decals?.add({ position: mid, steps: y ? [line(from[0], wheels[0]), line(from[1], wheels[1])] : [line(from[0], wheels[0])], seconds: K.seconds });
        state.skid = { wheels, t: 0 };
    }
    /** A contact that began this step: her car meeting something, or a car meeting her on foot. */
    function contact({ body_a, body_b, world_point, normal, relative_velocity, sensor_only }) {
        if (sensor_only) return;
        const C = D.crashes, a = physics.elements.getEntityForBody(body_a), b = physics.elements.getEntityForBody(body_b);
        const strength = Math.abs((relative_velocity?.[0] ?? 0) * normal[0] + (relative_velocity?.[1] ?? 0) * normal[1]);
        const car = state.car, at = world_point ?? null;
        if (car && (a === car || b === car)) {
            const other = a === car ? b : a;
            if (strength >= C.crunch_speed && state.clock - state.crunch >= C.crunch_gap) {
                state.crunch = state.clock;
                engine.audio?.playSound(C.sound, { at: at ?? car.position, volume: Math.min(1, strength / C.crunch_full) });
                emit('crash', { car, with: other, strength, at, shake: Math.min(C.shake_max, C.shake_min + strength * C.shake_per_speed) });
            }
            if (!other || other === entity || other.destroyed || other.kind !== 'character') return;
            const last = state.hits.get(other); if (last !== undefined && state.clock - last < C.grace) return;
            const away = [other.position[0] - car.position[0], other.position[1] - car.position[1]], d = Math.hypot(...away) || 1, direction = [away[0] / d, away[1] / d];
            if (Number.isFinite(other.get('health')) && strength >= C.hit_speed) {
                state.hits.set(other, state.clock);
                engine.damage?.damage(other, { amount: strength * C.damage_per_speed, kind: 'vehicle', from: entity, at, direction, push: strength * C.push_share, grace: false });
                emit('hit', { car, target: other, strength });
            } else if (!Number.isFinite(other.get('health')) && strength >= C.knock_speed) {
                state.hits.set(other, state.clock);
                other.motor?.suspendMovement?.(C.knock_seconds);
                try { physics.updateBody(other, { linear_velocity: [direction[0] * strength * C.push_share, direction[1] * strength * C.push_share] }); } catch { /* (held by something: no shove) */ }
                emit('knocked', { car, target: other, strength });
            }
            return;
        }
        // on foot, a car into her
        if (!state.car && (a === entity || b === entity)) {
            const other = a === entity ? b : a;
            if (other?.kind !== 'vehicle' || strength < C.run_over_speed) return;
            const last = state.hits.get(entity); if (last !== undefined && state.clock - last < C.grace * 3) return;
            state.hits.set(entity, state.clock);
            engine.damage?.damage(entity, { amount: C.run_over_damage, kind: 'vehicle', from: other, at, direction: [normal[0] * (a === entity ? 1 : -1), normal[1] * (a === entity ? 1 : -1)], grace: false });
            emit('crash', { car: other, with: entity, strength, at, shake: C.shake_max * .8 });
        }
    }

    engine.registerSystem('driving', {
        attach(context) { context.defer(physics.on('contactBegin', contact)); },
        levelLeaving() {
            cancel();
            if (state.car && !exit({ force: true })) { saddle?.stop(); saddle = null; for (const person of riders.keys()) show(person, true); riders.clear(); state.car = null; }
            state.lead = [0, 0]; state.zoom = 1; state.slide = 0;
        },
        beforePhysics(context, seconds) { walk(seconds); tug(seconds); },
        afterPhysics(context, seconds) {
            if (state.slide > 0) state.slide = Math.max(0, state.slide - seconds);
            state.clock += seconds; skids(seconds); poseRiders(seconds); saddle?.step(seconds);
            for (const [who, t] of state.hits) if (state.clock - t > 2 || who.destroyed) state.hits.delete(who);
            const car = state.car, C = D.camera, k = 1 - Math.exp(-seconds / Math.max(1e-3, C.lead_ease));
            const v = car ? car.linear_velocity : [0, 0], speed = car ? Math.abs(car.motor.getSpeed()) : 0;
            state.lead = state.lead.map((value, i) => value + (v[i] * C.lead - value) * k);
            state.zoom += ((car ? C.wheel_zoom * Math.max(C.zoom_floor, 1 - C.zoom_span * speed / D.handling.max_speed) : 1) - state.zoom) * k;
            if (!car) state.near = state.approach || state.pull ? null : near();
        }
    });
    engine.ui?.provide('driving', () => ({ at_wheel: !!state.car, on_foot: !state.car, use_label: state.car ? 'EXIT' : 'USE',
        prompt: state.car ? '' : state.near ? 'Drive · ' + (state.near.get('label') ?? 'Car') : '' }));

    const her = () => riders.get(entity);
    const api = {
        near, approach, cancel, enter, exit, drive, view, board, alight,
        /** Walking to a car's door, or pulling its driver out. */
        get approaching() { return !!(state.approach || state.pull); },
        /** Pulling whoever is at the wheel out of the car. */
        get pulling() { return !!state.pull; },
        /** At the wheel but not driving yet: sliding across, or the engine starting. */
        get holding() { return holding(); },
        /**
         * Her aim at the wheel: a stick or keys' `direction` [x, y] (zero to sit back). She leans out of her window to
         * shoot; the answer is the direction she can shoot along, held inside her side's arc ([0, 0] while she sits).
         */
        aimFrom(direction) {
            if (!state.car) return direction;
            if (state.car.get('saddle')) return [0, 0];
            const aiming = Math.hypot(direction[0], direction[1]) > 1e-6;
            const { angle } = lean(entity, aiming ? Math.atan2(direction[1], direction[0]) : null, { soft: true });
            return aiming ? [Math.cos(angle), Math.sin(angle)] : [0, 0];
        },
        /** A crew member's aim from their seat: world `angle` or null to sit back; `{ready, angle, limited}`. */
        aimCrew(person, angle) { return person === entity ? { ready: false, angle, limited: false } : lean(person, angle); },
        /** Whether world `angle` is inside the arc of `person`'s seat. */
        canShoot(person, angle) { const r = riders.get(person); return !!(r && state.car && !state.car.get('saddle') && inArc(seatsOf(state.car)[r.index], state.car.rotation, angle, S)); },
        /** Who of hers sits in her car besides her (not a passenger who came with it). */
        get crew() { return [...riders].filter(([person, r]) => person !== entity && !r.guest).map(([person]) => person); },
        /** At the wheel, leaning out (or on the way out or back in). */
        get leaning() { const r = her(); return !!r && (r.target > 0 || r.lean > .05); },
        /** Far enough out of her window to shoot. */
        get ready() { const r = her(); return !!r && r.lean >= S.ready_lean; },
        /** Her aim is past the end of her arc (held at its end). */
        get aim_limited() { return !!her()?.limited; },
        get car() { return state.car; },
        get driving() { return !!state.car; },
        /** Her own car (the car with the record's `own_car` id), when it stands near her on this map; else null. */
        get own_car() { return D.own_car && cars ? cars.find(D.own_car) : null; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
    aboard?.attach(api);
    return api;
}
