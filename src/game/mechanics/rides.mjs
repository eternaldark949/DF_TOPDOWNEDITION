import { pathGeometry } from '../../engine/basement/physics/index.mjs';

// The same road trip serves the passenger app and a driver handing over the wheel.
const AHEAD = [200, 450, 700];   // how far on along a lane a cab may pull up when the place itself is taken
const ALONG = [140, 280, -140, 420, -280, 560, 700, -420];   // and from the quoted place, once traffic has taken it
const PICKUPS = 4;   // lanes near her a cab's way is tried from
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

/** A trip time as a driver would say it, to the nearest five seconds: `45 s`, `1 min 20 s`. */
export function tripTime(seconds) {
    const s = Math.max(5, Math.round(seconds / 5) * 5), rest = s % 60;
    return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (rest ? ' ' + rest + ' s' : '');
}

/**
 * `icon(mark)` gives a stop's picture for the list (a `map_mark` id's name, or `pin`), `map_open` whether the app's map
 * starts unfolded. `view` is what that map draws: `{stops, chosen, route, share, map_open, revision}`.
 */
export function rideService({ engine, drive, player, notify, guidance = null, icon = () => '', map_open = true, random = Math.random, ui = engine.ui, record = engine.directory.assets.getResource('rides:zib') }) {
    const physics = engine.basement.physics, roads = physics.navigation.roads;
    const here = () => engine.active_level?.level_id === record.map && engine.active_level.agents;
    const origin = () => (drive.car ?? player.entity).position;
    const screen = 'phone.zib';
    let trip = null, chosen = null, revision = 0, shown = 0;
    let kerbs = null;
    let landing = null;   // the drop-off she is still to be set down at
    const quotes = new Map();   // (each stop's drive from here, worked out once each time the app opens)

    const pin = () => guidance?.pin?.map === record.map ? guidance.pin : null;
    function destinations() {
        const target = pin();
        return target ? [{ ...target, id: 'map_pin', label: target.label, what: 'Your pin', mark: 'pin' }, ...record.stops] : record.stops;
    }
    // Where a cab can pull up for her now: the first clear stretch of each lane near, looked for once each time the app opens.
    function pickups() {
        if (kerbs) return kerbs;
        const shape = engine.directory.assets.resolveTemplate(engine.active_level.definition.agents.profiles[record.profile].template).collision_shape, lanes = new Set(); kerbs = [];
        for (const at of approaches(origin(), true)) {
            const lane = roads.snapToLane(at, { near_range: 5 }); if (!lane || lanes.has(lane.lane.lane_id)) continue;   // (one a lane: some lead only out of town)
            const { rotation } = pathGeometry.pointOnPath(lane.lane.points, lane.along);
            if (physics.findClearPlacement({ from: at, to: at, rotation, collision_shape: shape, query_unmounted: true })) { kerbs.push(at); lanes.add(lane.lane.lane_id); }
            if (kerbs.length === PICKUPS) break;
        }
        return kerbs;
    }
    // The quickest drive to a stop from here, `{route, points, length, seconds}`, or null: a cab's from where it can pull
    // up, her own car's from the lanes near it.
    function quote(stop) {
        if (quotes.has(stop.id)) return quotes.get(stop.id);
        const agents = here(); let found = null;
        for (const from of !agents ? [] : drive.car ? [origin()] : pickups()) {
            const route = roads.findRoute({ from, to: stop.at, near_range: record.pickup, start_range: drive.car ? record.pickup : 5, max_candidates: 12, profile: 'car' });
            if (!route || route.length < 1) continue;
            const seconds = agents.travelSeconds(route, { speed: record.speed, signal_wait: record.signal_wait });
            if (!found || seconds < found.seconds) found = { route, points: route.points, length: route.length, seconds };
        }
        quotes.set(stop.id, found); return found;
    }
    const forget = () => { quotes.clear(); kerbs = null; };
    const fareTo = stop => drive.car ? 0 : rideFare(record, origin(), stop.at);
    const timeTo = stop => { const q = quote(stop); return q ? tripTime(q.seconds) : ''; };
    // The nearest stop first; her own pin before them all.
    const listed = () => destinations().map(stop => ({ stop, far: stop.id === 'map_pin' ? -1 : distance(origin(), stop.at) })).sort((a, b) => a.far - b.far).map(s => s.stop);
    function show(message = '') {
        const city = !!here(), taxi = trip ? !!trip.taxi : !drive.car, stop = !trip && city ? destinations().find(s => s.id === chosen) ?? null : null;
        if (!stop) chosen = null;
        const fare = stop ? fareTo(stop) : 0, q = stop && quote(stop);
        revision++;
        ui.setValue('rides', {
            balance: player.money + ' PP', note: message, map: map_open && city, in_city: city,
            title: !city ? 'Service available in the city' : taxi ? 'Where to?' : 'Drive me to',
            idle: city && !trip && !stop, away: !city, confirm: !!stop, active: !!trip, passenger: !!trip?.taxi,
            leave: trip?.taxi ? 'Get out · ' + Math.round(trip.share * trip.fare) + ' PP' : 'Take the wheel',
            stops: !city || trip || stop ? [] : listed().map(s => {
                const cost = fareTo(s), short = cost - player.money;
                return { id: s.id, label: s.label, about: [s.what, timeTo(s)].filter(Boolean).join(' · '), icon: icon(s.mark), open: short <= 0,
                    cost: !taxi ? '' : short > 0 ? short + ' PP short' : cost + ' PP' };
            }),
            trip: stop ? { id: stop.id, name: stop.label, what: stop.what ?? '', icon: icon(stop.mark), road: q ? Math.round(q.length / 50) + ' m · ' + tripTime(q.seconds) : 'No road found',
                    fare: taxi ? fare + ' PP' : 'Free', left: player.money - fare + ' PP', paid: taxi, go: taxi ? 'Call Zib · ' + fare + ' PP' : 'Start AutoDrive' }
                : trip ? { id: trip.stop.id, name: trip.stop.label, what: trip.stop.what ?? '', icon: icon(trip.stop.mark), share: trip.share, time: trip.seconds ? tripTime(trip.seconds * (1 - trip.share)) : Math.round(100 * trip.share) + '%' } : {}
        });
    }
    function pick(id) {
        const stop = !trip && here() && destinations().find(s => s.id === id); if (!stop || fareTo(stop) > player.money) return false;
        chosen = id; show(); return true;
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
    // A caller standing in the lane may occupy the pickup itself. Try the next few car lengths too.
    function* approaches(from, taxi) {
        const nearby = roads.snapToLane(from, { near_range: taxi ? record.pickup : 400 }, []);
        for (const point of nearby.slice(0, 12)) {
            yield point.position;
            for (const on of taxi ? AHEAD : []) if (point.along + on < point.lane.length) yield pathGeometry.pointOnPath(point.lane.points, point.along + on).position;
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
                trip = { car, control, stop: { label: 'Free cruise' }, length: route.length, points: route.points,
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
    // The ways to try, best first: a cab's quoted one; the same way from a little on or back along its first lane, since the
    // street has moved while she made up her mind; then whatever way there is.
    function* ways(stop, taxi, starts, ends) {
        const shown = taxi ? quote(stop)?.route : null;
        if (shown) {
            yield shown;
            const { lane_id, from } = shown.spans[0], lane = roads.getLane(lane_id);
            for (const on of ALONG) {
                if (from + on < 0 || from + on > lane.length - 100) continue;
                const route = roads.findRoute({ from: pathGeometry.pointOnPath(lane.points, from + on).position, to: stop.at, near_range: record.pickup, start_range: 5, max_candidates: 12, profile: 'car' });
                if (route?.length >= 1) yield route;
            }
        }
        yield* roadTrips(roads, starts, ends);
    }
    function start(id, automatic = false) {
        const agents = here(), stop = destinations().find(s => s.id === id);
        if (trip || !agents || !stop) return false;
        const taxi = !drive.car, from = origin(), fare = taxi ? rideFare(record, from, stop.at) : 0;
        if (fare > player.money) return fail('Insufficient funds · ' + fare + ' PP needed');
        const ends = roads.snapToLane(stop.at, { near_range: id === 'map_pin' ? record.pickup * 2 : record.pickup }, []);
        if (!ends.length) return fail('No road near this stop');
        const starts = [...approaches(from, taxi)];
        for (const route of ways(stop, taxi, starts, ends)) {
            const car = taxi ? dispatch(route) : drive.car;
            if (!car) continue;
            const control = agents.driveRoute(car, route, { speed: record.speed });
            if (!control) {
                if (taxi && drive.exit({ force: true })) car.destroy();
                return fail('Route unavailable');
            }
            if (fare) player.spend(fare);
            trip = { car, taxi, stop, control, fare, automatic, target: pin(), length: route.length, points: route.points,
                seconds: agents.travelSeconds(route, { speed: record.speed, signal_wait: record.signal_wait }), share: 0, idle: 0, progress: 0 };
            chosen = null;
            // A cab ride stays on the app, to be watched on its map; at her own wheel the phone goes away.
            if (taxi && ui.isOpen(screen)) show(); else if (!automatic) close();
            notify(stop.label + (taxi ? ' · Zib' : ' · AutoDrive'));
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
        if (mode === 'arrived' || mode === 'blocked') close();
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
                landing = t.stop.at; setDown();
            }
            notify((mode === 'blocked' ? 'Road blocked · refunded' : full ? t.stop.label : 'Left Zib') + ' · ' + paid + ' PP');
        } else notify(full ? t.stop.label : 'AutoDrive off');
        return true;
    }
    /**
     * Sets her down at the drop-off once she is out of her seat. On a step with physics commands still waiting (a crash,
     * a knock) her getting out waits with them, and a body still seated may not be moved: it is tried again after each
     * step until she is out.
     */
    function setDown() {
        const body = player.entity;
        if (!landing || physics.getAttachmentState(body)) return;
        const place = physics.findClearPlacement({ body, from: landing, to: landing, query_unmounted: true });
        landing = null;
        if (place) body.body.setPosition(place.position, { placement_mode: 'clear' });
    }
    drive.on('exited', () => finish('early'));
    engine.registerSystem('rides', {
        levelLeaving() { finish('early'); landing = null; },
        afterPhysics(context, seconds) {
            setDown();
            if (!trip) return;
            if (trip.automatic && trip.target !== pin()) { automatic(); return; }
            const state = trip.control.state();
            if (!state) return finish('blocked');
            if (state.finished && trip.automatic && !trip.target) { automatic(trip); return; }
            if (state.finished) return finish('arrived');
            trip.share = Math.min(1, Math.max(0, state.progress / trip.length));
            if (state.progress > trip.progress + 15) { trip.idle = 0; trip.progress = state.progress; }
            else if ((trip.idle += seconds) > 45) return finish('blocked');
            // The phone doesn't stop the world: an open app keeps up with the ride, four times a second.
            if (ui.isOpen(screen) && (shown += seconds) >= .25) { shown = 0; show(); }
        }
    });
    ui.on('open', ({ screen: name }) => { if (name === screen) { forget(); chosen = null; show(); } });
    ui.on('close', ({ screen: name }) => { if (name === screen) { forget(); chosen = null; } });
    ui.on('ride_pick', ({ data }) => pick(data?.id));
    // Back from the fare to the list, and from the list out of the app.
    ui.on('ride_back', () => { if (chosen) { chosen = null; show(); } else ui.close(screen); });
    ui.on('ride_map', () => { map_open = !map_open; show(); });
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
    return { start, show, pick, takeWheel, get map_open() { return map_open; },
        get view() {
            const free = !trip && !!here();
            return { stops: here() ? destinations().map(s => ({ id: s.id, at: s.at, mark: s.mark, short: free && fareTo(s) > player.money })) : [],
                chosen: trip ? trip.stop.id : chosen, route: trip?.points ?? (chosen ? quotes.get(chosen)?.points : null) ?? null, share: trip?.share ?? 0, riding: !!trip, map_open, revision };
        }, get active() { return !!trip; }, get progress() { return trip?.share ?? 0; } };
}
