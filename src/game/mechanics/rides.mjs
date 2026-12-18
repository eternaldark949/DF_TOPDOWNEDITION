import { pathGeometry } from '../../engine/basement/physics/index.mjs';

// The same road trip serves the passenger app and a driver handing over the wheel.
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function rideFare(record, from, to) {
    return Math.round(record.base + distance(from, to) * record.rate);
}

// Use the same ordered approaches for trip quotes and actual dispatch.
export function* roadTrips(roads, starts, ends) {
    for (const end of ends.slice(0, 12)) for (const point of starts) {
        const route = roads.findRoute({ from: point, to: end.position, near_range: 50, profile: 'car' });
        if (route && route.points.length >= 2 && route.length >= 1) yield route;
    }
}

export function rideService({ engine, drive, player, notify, guidance = null, random = Math.random, ui = engine.ui, record = engine.directory.assets.getResource('rides:zib') }) {
    const physics = engine.basement.physics, roads = physics.navigation.roads;
    const here = () => engine.active_level?.level_id === record.map && engine.active_level.agents;
    const origin = () => (drive.car ?? player.entity).position;
    const screen = 'phone.zib';
    let trip = null;

    const pin = () => guidance?.pin?.map === record.map ? guidance.pin : null;
    function destinations() {
        const target = pin();
        return target ? [{ ...target, id: 'map_pin', label: 'Pin · ' + target.label }, ...record.stops] : record.stops;
    }
    function show(message) {
        const city = !!here(), taxi = !drive.car;
        ui.setValue('rides', {
            balance: player.money + ' PP',
            status: message ?? (trip ? trip.stop.label + ' · ' + Math.round(100 * trip.share) + '%' :
                !city ? 'Service available in the city' : taxi ? 'Where to?' : 'AutoDrive · Choose a stop'),
            active: !!trip, passenger: !!trip?.taxi, idle: city && !trip,
            leave: trip?.taxi ? 'Exit early · ' + Math.round(trip.share * trip.fare) + ' PP' : 'Take the wheel',
            stops: destinations().map(stop => ({ id: stop.id, label: stop.label, cost: taxi ? rideFare(record, origin(), stop.at) + ' PP' : '' }))
        });
    }
    function close() {
        for (const name of [screen, 'phone']) if (ui.isOpen(name)) ui.close(name);
    }
    function fail(reason) { if (ui.isOpen(screen)) show(reason); else notify(reason); return false; }

    // Dispatch at a clear lane near the caller, facing along the first leg.
    function dispatch(route) {
        const [at, next] = route.points, profile = engine.active_level.definition.agents.profiles[record.profile];
        const rotation = Math.atan2(next[1] - at[1], next[0] - at[0]);
        const template = engine.directory.assets.resolveTemplate(profile.template);
        if (!physics.findClearPlacement({ from: at, to: at, rotation, collision_shape: template.collision_shape, query_unmounted: true })) return null;
        const car = engine.createEntity({ template: profile.template, position: at, rotation,
            look: { ...template.look, values: { ...template.look.values, ...profile.looks[0] } } });
        if (drive.enter(car, { passenger: true })) return car;
        car.destroy();
        return null;
    }
    // A caller standing in the lane may occupy the pickup itself. Try the next car length too.
    function* approaches(from, taxi) {
        const nearby = roads.snapToLane(from, { near_range: taxi ? record.pickup : 400 }, []);
        for (const point of nearby.slice(0, 12)) {
            yield point.position;
            if (taxi && point.along + 200 < point.lane.length) {
                yield pathGeometry.pointOnPath(point.lane.points, point.along + 200).position;
            }
        }
    }
    function automatic(previous = null) {
        const old = trip, car = drive.car;
        if (!car || !here() || old?.taxi) return false;
        if (old) { old.control.release(); trip = null; }
        if (pin()) {
            if (start('map_pin', true)) return true;
        } else {
            const nearby = roads.snapToLane(car.position, { near_range: 400 }, []);
            const score = p => p.distance + 350 * (1 - Math.cos(car.rotation - pathGeometry.pointOnPath(p.lane.points, p.along).rotation));
            nearby.sort((a, b) => score(a) - score(b));
            const recent = previous?.recent ?? [];
            for (const point of nearby) {
                const route = roads.cruiseRoute(point, { recent, random });
                if (!route) continue;
                const control = here().driveRoute(car, route, { speed: record.speed });
                if (!control) continue;
                trip = { car, control, stop: { label: 'Free cruise' }, length: route.length,
                    share: 0, progress: 0, idle: 0, automatic: true, target: null,
                    recent: [...recent, ...route.spans.map(s => s.lane_id)].slice(-24) };
                if (!previous) notify('AutoDrive · Free cruise');
                return true;
            }
            notify('Move onto a through road to cruise');
        }
        car.motor.stopVehicle();
        return false;
    }
    function start(id, automatic = false) {
        const agents = here(), stop = destinations().find(s => s.id === id);
        if (trip || !agents || !stop) return false;
        const taxi = !drive.car, from = origin(), fare = taxi ? rideFare(record, from, stop.at) : 0;
        if (fare > player.money) return fail('Insufficient funds · ' + fare + ' PP needed');
        const ends = roads.snapToLane(stop.at, { near_range: id === 'map_pin' ? record.pickup * 2 : record.pickup }, []);
        if (!ends.length) return fail('No road near this stop');
        const starts = [...approaches(from, taxi)];
        for (const route of roadTrips(roads, starts, ends)) {
            const car = taxi ? dispatch(route) : drive.car;
            if (!car) continue;
            const control = agents.driveRoute(car, route, { speed: record.speed });
            if (!control) {
                if (taxi && drive.exit({ force: true })) car.destroy();
                return fail('Route unavailable');
            }
            if (fare) player.spend(fare);
            trip = { car, taxi, stop, control, fare, automatic, target: pin(), length: route.length, share: 0, idle: 0, progress: 0 };
            if (!automatic) close();
            notify(stop.label + (taxi ? ' · Zib · Open phone to skip' : ' · AutoDrive'));
            return true;
        }
        return fail(taxi ? 'No clear pickup nearby' : 'Move onto a road to start AutoDrive');
    }
    function finish(mode) {
        if (!trip) return false;
        const t = trip;
        if (mode === 'skip' && !physics.findClearPlacement({ body: player.entity, from: t.stop.at, to: t.stop.at, query_unmounted: true })) {
            return fail('Drop-off blocked · Continue riding or exit early');
        }
        trip = null;
        t.control.release();
        if (!t.car.destroyed) t.car.motor.parkVehicle();
        const full = mode === 'skip' || mode === 'arrived';
        if (t.taxi) {
            const paid = full ? t.fare : mode === 'blocked' ? 0 : Math.round(t.fare * t.share);
            if (paid < t.fare) player.earn(t.fare - paid);
            if (drive.car === t.car) drive.exit({ force: true });
            if (!drive.car && !t.car.destroyed) t.car.destroy();
            // A user pin can be inside scenery. Leave the passenger at the roadside on normal arrival.
            if (full && !drive.car && (mode === 'skip' || t.stop.id !== 'map_pin')) {
                const at = t.stop.at, body = player.entity;
                const landing = physics.findClearPlacement({ body, from: at, to: at, query_unmounted: true });
                if (landing) body.body.setPosition(landing.position, { placement_mode: 'clear' });
            }
            notify((mode === 'blocked' ? 'Road blocked · refunded' : full ? t.stop.label : 'Left Zib') + ' · ' + paid + ' PP');
        } else notify(full ? t.stop.label : 'AutoDrive off');
        return true;
    }
    drive.on('exited', () => finish('early'));
    engine.registerSystem('rides', {
        levelLeaving() { finish('early'); },
        afterPhysics(context, seconds) {
            if (!trip) return;
            if (trip.automatic && trip.target !== pin()) { automatic(); return; }
            const state = trip.control.state();
            if (!state) return finish('blocked');
            if (state.finished && trip.automatic && !trip.target) { automatic(trip); return; }
            if (state.finished) return finish('arrived');
            trip.share = Math.min(1, Math.max(0, state.progress / trip.length));
            if (state.progress > trip.progress + 15) { trip.idle = 0; trip.progress = state.progress; }
            else if ((trip.idle += seconds) > 45) finish('blocked');
        }
    });
    ui.on('open', ({ screen: name }) => { if (name === screen) show(); });
    ui.provide('autodrive', () => ({
        visible: !!drive.car && !!here() && !trip?.taxi,
        engaged: !!trip,
        label: trip ? 'CANCEL' : 'AUTO DRIVE'
    }));
    ui.on('auto_drive', () => {
        if (!drive.car || !here() || trip?.taxi || engine.paused) return;
        if (trip) takeWheel();
        else automatic();
    });
    ui.on('ride_start', ({ data }) => start(data?.id));
    ui.on('ride_end', () => { if (finish('early')) close(); });
    ui.on('ride_skip', () => { if (trip?.taxi && finish('skip')) close(); });
    function takeWheel() { if (trip && !trip.taxi) finish('early'); }
    return { start, show, takeWheel, get active() { return !!trip; }, get progress() { return trip?.share ?? 0; } };
}
