// AMBER DELIVERY: her first way to earn, as classic's deliveries (story/missions.js) and its driver app (ui/amber-app.js).
//
//   offer     Barista Ren (her cast record `opens` the offer card, screen `amber.offer`) hands her a box in person: the
//             drop-off is the door of an apartment in the job's city (any building whose template has
//             `data.delivery_door`, a point in its own frame before its front door), at least `near_metres` from her,
//             named by its street (`24 Crimson Blvd`: the nearest straight road, numbered along it, even on one side
//             and odd on the other). Taking it pins the door on her map (map-guidance.mjs).
//   the run   the clock runs while she plays (not while paused); the estimate includes road travel, lights,
//             pickup and handoff. Knocks while she drives bruise the box (`box`). Near the door a resident steps
//             out (people.mjs's `extra`), comes over once she is on foot, and takes it from her hand: the box goes hand
//             to hand, so pulling up in the car is not enough.
//   pay       `pay.base` + `pay.per_metre` a metre, give or take `pay.spread`; an order from the app adds a tip that
//             rides on time against the estimate and on the box's condition, and is rated in stars.
//   the app   after `unlock_after` runs for Ren the Amber app appears on her phone (screen `phone.amber`): `orders`
//             near her (`premium.orders` with Premium, the first an Express paying `express_pay` times as much),
//             kept `board_seconds`; taking one in the city has Amber's courier hand her the box where she stands.
//             Online, a new order pings her phone every `ping_seconds` while she is free. Premium costs
//             `premium.cost` once and lifts tips by `tip.premium`. Between runs before the app, Ren texts another
//             job (the HUD's card for `text_seconds`), handed to her by the courier.
//   banner    the record's `banner` names the run on the mission banner (mission-banners.mjs): classic's `Deliver to:`.
//   values    under `amber` for the screens; events `amber_take`, `amber_decline`, `amber_text`, `amber_order` {i},
//             `amber_online`, `amber_premium`, `amber_way`, `amber_drop`. The save section `jobs.amber` keeps her
//             numbers, the app and the run she is on.
import { roadTrips } from './rides.mjs';
import { toMetres } from '../../engine/basement/units/index.mjs';
import { rowPlacements } from '../../engine/basement/maps/index.mjs';
import { readStreetWardrobe, streetLook, dressPerson } from './street-wear.mjs';

const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const num = (v, where) => { if (!Number.isFinite(v)) throw new TypeError(`${where} is a number`); return v; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Checks a `delivery_job` record and returns it. */
export function readDeliveryJob(record, where = 'delivery_job') {
    if (!plain(record) || record.kind !== 'delivery_job') throw new TypeError(`${where} is not a delivery_job record`);
    if (typeof record.map !== 'string' || !record.map) throw new TypeError(`${where}.map names the map its doors are on`);
    for (const [block, keys] of Object.entries({ pay: ['base', 'per_metre', 'spread'], eta: ['standard_seconds', 'express_seconds', 'standard_buffer', 'express_buffer', 'signal_wait', 'metres_per_second'], tip: ['share', 'slowest', 'care_least', 'spread', 'premium'],
        box: ['from_speed', 'least', 'per_speed', 'most', 'warn_below', 'rattle_below'], meet: ['appear', 'approach', 'reach', 'hand', 'hint', 'leave_after'], premium: ['cost', 'orders'] })) {
        if (!plain(record[block])) throw new TypeError(`${where}.${block} is {${keys.join(', ')}}`);
        for (const k of keys) num(record[block][k], `${where}.${block}.${k}`);
    }
    for (const k of ['near_metres', 'express_pay', 'unlock_after', 'orders', 'board_seconds', 'text_seconds']) num(record[k], `${where}.${k}`);
    if (!(Array.isArray(record.ping_seconds) && record.ping_seconds.length === 2 && record.ping_seconds.every(Number.isFinite))) throw new TypeError(`${where}.ping_seconds is [least, most]`);
    const L = record.lines;
    for (const k of ['offer', 'again', 'app', 'thanks', 'late']) if (!(Array.isArray(L?.[k]) && L[k].length && L[k].every(s => typeof s === 'string'))) throw new TypeError(`${where}.lines.${k} is a list of lines`);
    for (const k of ['busy', 'rattle']) if (typeof L[k] !== 'string') throw new TypeError(`${where}.lines.${k} is a line`);
    if (typeof record.banner !== 'string' || !record.banner.includes('{address}')) throw new TypeError(`${where}.banner is the mission banner's words, with the drop-off's {address}`);
    return record;
}

const inside = (at, size) => !Array.isArray(size) || (at[0] >= 0 && at[1] >= 0 && at[0] <= size[0] && at[1] <= size[1]);

/**
 * Every door on `map` (a map definition) whose building's template has `data.delivery_door`: `{at, face, kind}`. A door
 * outside the map is left out: a building on the city's outer edge that faces off the map fronts no street, and a pin
 * there (map-guidance.mjs) is refused, so its job showed no pin and no way to the door (`221 Harbor St`, Dec 20).
 */
export function deliveryDoors(map, registry) {
    const out = [], known = new Map();
    for (const p of [...(map.placements ?? []), ...rowPlacements(map)]) {
        if (typeof p.object !== 'string') continue;
        if (!known.has(p.object)) known.set(p.object, registry.hasTemplate(p.object) ? registry.resolveTemplate(p.object).data ?? {} : {});
        const data = known.get(p.object), door = data.delivery_door;
        if (!Array.isArray(door)) continue;
        const r = p.rotation ?? 0, c = Math.cos(r), s = Math.sin(r), at = [p.at[0] + door[0] * c - door[1] * s, p.at[1] + door[0] * s + door[1] * c];
        if (inside(at, map.size)) out.push({ at, face: r + Math.PI / 2, kind: data.label ?? 'Apartments' });
    }
    return out;
}

/** A door's street address on `map`: the nearest straight road it fronts, numbered along it (even on its north or west side). */
export function streetAddress(map, at) {
    let best = null, off = Infinity;
    for (const road of map.streets?.roads ?? []) {
        if (![road.x, road.y, road.w, road.h].every(Number.isFinite) || Math.min(road.w, road.h) > 1000 || typeof road.name !== 'string') continue;
        const dx = Math.max(road.x - at[0], 0, at[0] - road.x - road.w), dy = Math.max(road.y - at[1], 0, at[1] - road.y - road.h), d = Math.hypot(dx, dy);
        if (d < off) { off = d; best = road; }
    }
    if (!best) return 'Apartments';
    const across = best.w >= best.h, along = across ? at[0] - best.x : at[1] - best.y;
    const before = across ? at[1] < best.y + best.h / 2 : at[0] < best.x + best.w / 2;
    return `${Math.max(1, Math.round(toMetres(along) / 6)) * 2 + (before ? 0 : 1)} ${best.name}`;
}

// Quotes are made at offer and pickup only. Away from the city its road network is unloaded.
export function deliveryETA(eta, agents, roads, service, at, door, express) {
    const fixed = express ? eta.express_seconds : eta.standard_seconds;
    const buffer = express ? eta.express_buffer : eta.standard_buffer;
    let travel = toMetres(dist(at, door)) / eta.metres_per_second;
    if (agents && roads) {
        // One search from every lane near her to every lane near the door finds the fastest drive at once. Trying
        // each pair in turn (roadTrips, as AutoDrive picks its route) ran up to 60 failed searches for one quote.
        const route = roads.findRoute({ from: at, to: door, near_range: service.pickup * 2, max_candidates: 12, profile: 'car' })
            ?? roadTrips(roads, roads.snapToLane(at, { near_range: service.pickup }, []).slice(0, 12).map(s => s.position),
                roads.snapToLane(door, { near_range: service.pickup * 2 }, [])).next().value;
        if (route) travel = agents.travelSeconds(route, { speed: service.speed, signal_wait: eta.signal_wait });
    }
    return Math.ceil(fixed + buffer * travel);
}

const fresh = () => ({ unlocked: false, online: false, premium: false, ren_runs: 0, runs: 0, tips: 0, earned: 0, stars: [], last_tip: null });
const clock = seconds => { const s = Math.max(0, Math.round(seconds)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);

/**
 * Amber Delivery on `engine`: `wallet` her money (`{money, earn, spend}`), `guidance` her map pins (map-guidance.mjs),
 * `folk` the people (people.mjs, for the resident), `her` her entity, `driving()` whether she is at the wheel, `notify`
 * says what happened, `dress(body)` dresses a resident (by default from the job map's street wardrobe), `busy()` whether
 * another job is on (a bounty or salvage job, missions.mjs: one job at a time, as classic). Returns `{offer, take, decline, board, order, online, buyPremium,
 * knock, drop, state, job, current, on}`; `on` hears `taken`, `delivered`, `dropped`, `unlocked` and `ping` (`taken`, `delivered`
 * and `dropped` carry `banner`, the record's `banner` for the run: the mission banner's words); `current()` is `{banner, map}`
 * for the run on.
 */
export function deliveries({ engine, wallet, guidance = null, folk = null, her, driving = () => false, busy = () => false, notify = () => {}, dress = null, record = 'jobs:amber', random = Math.random }) {
    const registry = engine.directory.assets, J = readDeliveryJob(registry.getResource(record), record), ui = engine.ui;
    const bannerOf = j => J.banner.replace(/\{address\}/g, j.address);
    const map = registry.getResource(`${J.map}:map`);
    // a resident is dressed like the city's people on foot (its street wardrobe), unless the caller dresses them
    const wear = `${J.map}:street_wardrobe`, street = registry.listResources?.({ kind: 'street_wardrobe' }).includes(wear) ? readStreetWardrobe(registry.getResource(wear)) : null;
    dress ??= street ? body => dressPerson(body, streetLook(street, random), registry.getResource('cosmetics:catalog').items) : null;
    let doors = null;
    const doorsOf = () => doors ??= deliveryDoors(map, registry).map(d => ({ ...d, address: streetAddress(map, d.at) }));
    const listeners = new Map(), emit = (name, e) => { for (const fn of listeners.get(name) ?? []) fn(e); };
    let S = fresh(), job = null, pending = null, text = 0, board = [], boardAge = Infinity, pingIn = null, fresh_order = false, later = [];
    let pass = 0, needsDress = false;
    let unlocking = false, resident = null, leaving = null, hinted = false, warned = false, steer = 0, repin = false;
    const pick = list => list[Math.floor(random() * list.length) % list.length];
    const onMap = () => engine.active_level?.level_id === J.map || engine.active_level?.map?.map_id === J.map;
    const giver = J.giver ?? 'Amber';

    /** Where she is on the job's map: herself there, else the way out of where she is (the café's door). */
    function from() {
        if (onMap()) return [...her.position];
        const here = engine.active_level?.level_id, exit = guidance?.exits(J.map).find(e => e.target === here);
        return exit ? [...exit.at] : [...(map.spawn ?? [0, 0])];
    }
    function estimate(at, door, express) {
        return deliveryETA(J.eta, onMap() && engine.active_level?.agents, engine.basement?.physics.navigation.roads,
            registry.getResource('rides:zib'), at, door, express);
    }
    /** A delivery from `at`: a door at least `near_metres` off, its pay and estimate. */
    function make({ source, at = from(), express = false, later = false } = {}) {
        const all = doorsOf(); if (!all.length) return null;
        const far = all.filter(d => toMetres(dist(d.at, at)) >= J.near_metres), door = pick(far.length ? far : all);
        const metres = toMetres(dist(door.at, at));
        const pay = Math.round((J.pay.base + metres * J.pay.per_metre + random() * J.pay.spread) * (express ? J.express_pay : 1));
        // `later`: a board offer starts with the straight-line estimate and its road quote follows, one offer a step
        const eta = later ? deliveryETA(J.eta, null, null, null, at, door.at, express) : estimate(at, door.at, express);
        return { source, express, door: door.at, face: door.face, kind: door.kind, address: door.address, metres: Math.round(metres), pay, eta, elapsed: 0, box: 100,
            ...(later ? { from: at, quoted: false } : {}) };
    }

    // ── taking a job and finishing it ────────────────────────────────
    function take(offer) {
        if (!offer || job || busy()) return false;
        job = { ...offer, eta: Math.max(offer.eta, estimate(from(), offer.door, offer.express)), awaiting_city: !onMap(), elapsed: 0, box: 100 }; pending = null; text = 0; hinted = false; warned = false;
        guidance?.setPin(J.map, job.door, job.address);
        emit('taken', { job, banner: bannerOf(job) }); show();
        return true;
    }
    function finish() {
        const m = job; job = null;
        const app = m.source === 'amber';
        let tip = null;
        if (app) {
            const onTime = m.elapsed <= m.eta, pace = onTime ? 1 : Math.max(J.tip.slowest, 1 - (m.elapsed - m.eta) / m.eta), care = Math.max(0, m.box / 100);
            let amount = Math.round(m.pay * J.tip.share * pace * (J.tip.care_least + (1 - J.tip.care_least) * care) * (1 - J.tip.spread + random() * 2 * J.tip.spread));
            if (S.premium) amount = Math.round(amount * J.tip.premium);
            tip = { tip: amount, stars: Math.max(1, Math.min(5, Math.round(1 + 4 * (.5 * pace + .5 * care)))), on_time: onTime, address: m.address };
            S.runs++; S.tips += tip.tip; S.earned += m.pay + tip.tip; S.stars.push(tip.stars); if (S.stars.length > 50) S.stars.shift(); S.last_tip = tip;
        } else S.ren_runs++;
        wallet.earn(m.pay + (tip?.tip ?? 0));
        if (guidance?.pin && guidance.pin.label === m.address) guidance.clearPin();
        const said = m.box < J.box.rattle_below ? J.lines.rattle : m.elapsed > m.eta * 1.5 ? pick(J.lines.late) : pick(J.lines.thanks);
        notify(tip ? `DELIVERED · +${m.pay} PP · TIP +${tip.tip} PP · ${stars(tip.stars)}` : `DELIVERED · +${m.pay} PP`);
        later.push({ in: 1.8, run: () => notify(`“${said}”`) });
        emit('delivered', { job: m, tip, banner: bannerOf(m) });
        if (app) { boardAge = Infinity; schedulePing(); }
        else if (!S.unlocked && S.ren_runs >= J.unlock_after) {
            if (unlocking) return show();
            unlocking = true; schedulePing();
            later.push({ in: 4, run: () => notify(`${giver.toUpperCase()}: ${J.lines.app[0]}`) }, { in: 7.5, run: () => notify(`${giver.toUpperCase()}: ${J.lines.app[1]}`) },
                { in: 11, run: () => { S.unlocked = true; unlocking = false; notify('NEW APP · AMBER DELIVERY'); emit('unlocked', {}); show(); } });
        } else {
            // Ren texts another, handed to her by the courier wherever she is
            const next = make({ source: 'ren', at: [...her.position] });
            if (next) later.push({ in: 4, run: () => { if (job || busy()) return; pending = { ...next, line: J.lines.again[(S.ren_runs - 1) % J.lines.again.length], texted: true }; text = J.text_seconds; show(); } });
        }
        show();
    }
    function drop() {
        if (!job) return false;
        if (guidance?.pin && guidance.pin.label === job.address) guidance.clearPin();
        notify(`JOB DROPPED · ${job.address.toUpperCase()}`);
        const m = job;
        job = null; sendHome(); emit('dropped', { job: m, banner: bannerOf(m) }); show(); return true;
    }
    function knock(strength) {
        if (!job || !driving() || !(strength >= J.box.from_speed)) return;
        const was = job.box;
        job.box = Math.max(0, Math.round(job.box - Math.min(J.box.most, J.box.least + (strength - J.box.from_speed) * J.box.per_speed)));
        if (!warned && was >= J.box.warn_below && job.box < J.box.warn_below) { warned = true; notify('CAREFUL. THE PACKAGE IS TAKING A BEATING.'); }
    }

    // ── the offer card and the app ───────────────────────────────────
    /** Ren's offer: what she has going out (one is made when she is asked), or why not. */
    function offer() {
        if (job || busy()) return null;
        if (!pending) { const o = make({ source: 'ren' }); if (o) pending = { ...o, line: pick(J.lines.offer), texted: false }; }
        return pending;
    }
    function decline() { pending = null; text = 0; show(); }
    function takeOffer() {
        if (!pending) return false;
        if (pending.texted && !onMap()) { notify('THE COURIER MEETS YOU IN THE CITY.'); return false; }
        const was = pending;
        if (!take(was)) return false;
        notify(was.texted ? 'AMBER\'S COURIER HANDS YOU THE PACKAGE.' : `${giver.toUpperCase()} HANDS YOU THE PACKAGE.`);
        return true;
    }
    function refreshBoard(force = false) {
        if (!force && board.length && boardAge < J.board_seconds) return board;
        const n = S.premium ? J.premium.orders : J.orders, at = from(), out = [];
        for (let i = 0; i < n * 3 && out.length < n; i++) {
            const o = make({ source: 'amber', at, express: S.premium && out.length === 0, later: true });
            if (o && !out.some(x => x.address === o.address)) out.push(o);
        }
        board = out; boardAge = 0;
        return board;
    }
    function order(i) {
        const o = refreshBoard()[i]; if (!o || job) return false;
        if (busy()) { notify('FINISH YOUR CURRENT JOB FIRST.'); return false; }
        if (!onMap()) { notify('AMBER ORDERS ARE PICKED UP IN THE CITY.'); return false; }
        board.splice(i, 1);
        take(o); notify('AMBER\'S COURIER HANDS YOU THE PACKAGE. WALK IT TO THE DOOR.');
        return true;
    }
    function online(on = !S.online) { S.online = !!on; schedulePing(); notify(S.online ? 'AMBER · YOU\'RE ONLINE' : 'AMBER · OFFLINE'); show(); return S.online; }
    function buyPremium() {
        if (S.premium || !S.unlocked) return false;
        if (wallet.money < J.premium.cost) { notify(`AMBER PREMIUM · ${J.premium.cost} PP NEEDED`); return false; }
        wallet.spend(J.premium.cost); S.premium = true; refreshBoard(true);
        notify('AMBER PREMIUM · WELCOME ABOARD'); show(); return true;
    }
    function schedulePing() { const [a, b] = J.ping_seconds; pingIn = a + random() * (b - a); }
    function ping() {
        schedulePing();
        const o = refreshBoard(true)[0]; if (!o) return;
        fresh_order = true;
        notify(`AMBER · NEW ORDER · ${o.address.toUpperCase()} · ${o.pay} PP`);
        emit('ping', { order: o }); show();
    }

    // ── the resident at the door ─────────────────────────────────────
    function sendHome(door = job?.door, received = false) {
        pass = 0;
        if (!resident) return;
        const r = resident; resident = null;
        try { r.goTo(door ?? r.entity.position); } catch { /* gone with its map */ }
        if (leaving) folk.dismiss(leaving.actor);
        leaving = { received, actor: r, left: J.meet.leave_after };
    }
    function meet(seconds) {
        const at = her.position, d = dist(at, job.door), car = driving();
        if (!resident && folk && d < J.meet.appear) {
            resident = folk.extra(job.door, { face: job.face, name: 'Resident' });
            needsDress = true;
            // Cloth needs the new body committed to physics before dressing it.
            return;
        }
        if (resident && needsDress) { dress?.(resident.body); needsDress = false; }
        if (car && d < J.meet.hint && !hinted) { hinted = true; notify('STEP OUT AND WALK THE PACKAGE TO THE DOOR.'); }
        if (resident && (steer -= seconds) <= 0) {
            steer = .4;
            const a = Math.atan2(at[1] - job.door[1], at[0] - job.door[0]), reach = !car && d < J.meet.approach ? Math.min(J.meet.reach, Math.max(0, d - 40)) : 12;
            const to = [job.door[0] + Math.cos(a) * reach, job.door[1] + Math.sin(a) * reach];
            if (dist(resident.entity.position, to) > 16) resident.goTo(to, { face: her });
            else resident.face?.(her);
        }
        const near = resident ? dist(at, resident.entity.position) < J.meet.hand : d < J.meet.hand + 30;
        if (car || !near || her.get?.('dead')) { pass = 0; return; }
        // A door without an actor still accepts a delivery. A live recipient must stay in reach.
        if (resident) {
            resident.face(her);
            const delta = Math.atan2(resident.entity.position[1] - at[1], resident.entity.position[0] - at[0]) - her.rotation;
            her.rotateTo(her.rotation + Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, seconds * 14));
            pass = Math.min(1, pass + seconds / .65);
            if (pass < 1) return;
        }
        sendHome(job.door, true);
        finish();
    }

    // ── the values the screens read ──────────────────────────────────
    const rating = () => S.stars.length ? S.stars.reduce((a, b) => a + b, 0) / S.stars.length : 5;
    function hud() {
        if (!job) return { visible: false };
        const there = dist(her.position, job.door) < J.meet.hint && onMap();
        return { visible: true, title: job.source === 'amber' ? (job.express ? 'Amber express' : 'Amber delivery') : 'Delivery for Ren',
            step: there ? (driving() ? 'Step out and walk it to the door' : 'Hand it to the resident') : `Deliver to ${job.address}`,
            time: `${clock(job.elapsed)} / ${clock(job.eta)}`, late: job.elapsed > job.eta, box: `${job.box}%`, rough: job.box < J.box.rattle_below };
    }
    function show() {
        if (!ui) return;
        const tipMost = o => Math.round(o.pay * J.tip.share * (1 + J.tip.spread) * (S.premium ? J.tip.premium : 1));
        const busy_now = !!job || busy(), list = S.unlocked ? refreshBoard() : [];
        const p = pending, H = hud();
        ui.setValue('amber', {
            unlocked: S.unlocked, fresh: S.unlocked && fresh_order, online: S.online, online_label: S.online ? '● Online' : 'Offline',
            rating: `${rating().toFixed(1)}★`, runs: String(S.runs), tips: String(S.tips), earned: String(S.earned),
            live: H.visible ? { ...H, address: job.address, kind: job.source === 'amber' ? (job.express ? 'Express · on the way' : 'On the way') : 'Delivery for Ren',
                width: `${Math.min(100, job.elapsed / job.eta * 100)}%` } : { visible: false },
            has_tip: !!S.last_tip, tip_line: S.last_tip ? `${stars(S.last_tip.stars)} · ${S.last_tip.address} tipped ${S.last_tip.tip} PP${S.last_tip.on_time ? ' · on time' : ''}` : '',
            pings: S.online ? 'pings on' : 'go online for pings',
            orders: list.map((o, i) => ({ i, express: o.express, kind: `${o.express ? '⚡ Express' : 'Cozy Cafe'} · ${(o.metres / 1000).toFixed(2)} km · ~${clock(o.eta)}`,
                address: o.address, pay: `${o.pay} PP`, tips: `+ tips up to ${tipMost(o)}`, take: busy_now ? 'Busy' : 'Accept', can: !busy_now })),
            none: S.unlocked && !list.length,
            premium: S.premium, can_buy: !S.premium, premium_cost: `${J.premium.cost} PP`,
            premium_note: S.premium ? 'Tips ×1.5 · Express orders · a fourth order on the board' : 'Tips ×1.5 · Express orders that pay 50% more · a fourth order on the board',
            offer: p ? { who: giver, initial: [...giver.replace(/^Barista /, '')][0], line: p.line, address: p.address, kind: p.kind,
                pay: `${p.pay} PP`, info: `${(p.metres / 1000).toFixed(2)} km · ~${clock(p.eta)}`, can: true, busy: false }
                : { who: giver, initial: [...giver.replace(/^Barista /, '')][0], line: job || busy() ? J.lines.busy : 'Nothing going out right now.', address: job?.address ?? '', kind: '', pay: '', info: '', can: false, busy: true },
            text: text > 0 && p?.texted ? `📦 ${giver.replace(/^Barista /, '')}: another one?` : '',
            hud: H
        });
    }

    // ── the save, the screens' events and the clock ──────────────────
    /** A saved run to a door that is no longer offered (off the map's edge) goes to the nearest door that is, and is pinned. */
    function moved(j) {
        if (doorsOf().some(d => dist(d.at, j.door) < 1)) return j;
        const near = doorsOf().reduce((a, d) => (!a || dist(d.at, j.door) < dist(a.at, j.door) ? d : a), null);
        if (!near) return j;
        repin = true;
        return { ...j, door: [...near.at], face: near.face, kind: near.kind, address: near.address };
    }
    const keep = j => j && { source: j.source, express: j.express, door: j.door, face: j.face, kind: j.kind, address: j.address, metres: j.metres, pay: j.pay, eta: j.eta, awaiting_city: !!j.awaiting_city, elapsed: j.elapsed, box: j.box };
    engine.saves?.section('jobs.amber', {
        capture: () => ({ ...S, stars: [...S.stars], job: keep(job) }),
        check: state => {
            if (!plain(state) || !['runs', 'ren_runs', 'tips', 'earned'].every(k => Number.isFinite(state[k])) || !Array.isArray(state.stars)) throw new TypeError('Invalid Amber Delivery state');
            if (state.job !== null && !(plain(state.job) && Array.isArray(state.job.door) && typeof state.job.address === 'string')) throw new TypeError('Invalid Amber Delivery job');
        },
        restore: state => { const { job: j, ...rest } = state; S = { ...fresh(), ...rest, stars: [...rest.stars] }; job = j ? moved({ ...j }) : null; pending = null; text = 0; board = []; resident = leaving = null; pass = 0; show(); },
        reset: () => { S = fresh(); job = null; pending = null; text = 0; board = []; resident = leaving = null; pass = 0; show(); }
    });
    if (ui) {
        ui.on('open', ({ screen }) => {
            if (screen === 'amber.offer') { offer(); show(); }
            if (screen === 'phone.amber') { fresh_order = false; refreshBoard(); show(); }
        });
        ui.on('amber_take', () => { takeOffer(); });
        ui.on('amber_decline', () => decline());
        ui.on('amber_text', () => { if (pending?.texted) { text = 0; ui.open('amber.offer'); } });
        ui.on('amber_order', ({ data }) => order(Number(data?.i)));
        ui.on('amber_online', () => online());
        ui.on('amber_premium', () => buyPremium());
        ui.on('amber_way', () => { if (job) { guidance?.setPin(J.map, job.door, job.address); notify(`PINNED · ${job.address.toUpperCase()}`); } });
        ui.on('amber_drop', () => drop());
    }
    let shown = 0;
    engine.registerSystem('deliveries', {
        afterPhysics(_context, seconds) {
            for (const l of later) l.in -= seconds;
            const due = later.filter(l => l.in <= 0); later = later.filter(l => l.in > 0); for (const l of due) l.run();
            boardAge += seconds;
            // A board's road quotes, one offer a step: a whole board at once held a frame for up to 40 ms (Dec 18)
            const unquoted = onMap() && engine.active_level?.agents && board.find(o => o.quoted === false);
            if (unquoted) { unquoted.eta = estimate(unquoted.from, unquoted.door, unquoted.express); unquoted.quoted = true; }
            if (text > 0 && (text -= seconds) <= 0) { text = 0; if (pending?.texted) pending = null; }
            if (leaving && (leaving.left -= seconds) <= 0) { try { folk?.dismiss(leaving.actor); } catch { /* gone */ } leaving = null; }
            if (job?.awaiting_city && onMap() && engine.active_level.agents) {
                job.eta = Math.max(job.eta, estimate(from(), job.door, job.express));
                job.awaiting_city = false;
            }
            // after a restore that moved the run's door: the map's own section restores its (missing) pin too, so pin it here
            if (repin) { repin = false; if (job) guidance?.setPin(J.map, job.door, job.address); }
            if (job) { job.elapsed += seconds; if (onMap()) meet(seconds); }
            else if (S.unlocked && S.online && onMap() && pingIn !== null && (pingIn -= seconds) <= 0) ping();
            if ((shown -= seconds) <= 0) { shown = .25; show(); }
        },
        levelLeaving() { resident = null; leaving = null; pass = 0; }
    });
    if (job === null) show();
    return {
        offer, take: takeOffer, decline, board: refreshBoard, order, online, buyPremium, knock, drop, doors: doorsOf,
        get recipient() { return pass ? resident?.entity : null; },
        get progress() { return pass; },
        get deliveredTo() { return leaving?.received ? leaving.actor.entity : null; },
        get job() { return job; }, get pending() { return pending; },
        /** The run on as the mission banner names it, and the map it is on: `{banner, map}`, or null. */
        current: () => job && { banner: bannerOf(job), map: J.map },
        state: () => ({ ...S, stars: [...S.stars], job: keep(job) }),
        on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name).delete(fn); }
    };
}
