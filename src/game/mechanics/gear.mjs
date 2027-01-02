// GEAR: what her worn attachments do, after classic's attachments (made at the workbench: crafting.mjs; classic's
// engine/status-effects.js, combat-effects.js and knuckles.js). An attachment is an item of the `attachment` category,
// each in a slot of its own, with an `attachment` block that says what it does; she wears up to the start record's
// `max_attachments` at once (player-state.mjs). What the blocks hold:
//
//   gun_damage          her rounds hit that many times harder (the Bloodthirsty Muzzle, ×1.75)
//   blade_damage        her blades cut that many times harder (the Crimson Edge, ×1.5)
//   bleed_stacks        her blades' wounds stack that deep (the Crimson Edge: five)
//   lifesteal           the share of a punch's damage she heals (Vampiric Fists: 15%, bare fists or brass);
//   haymaker_lifesteal  a haymaker's share (30%), and `haymaker_bleed` `{dps, seconds}` the bleed it opens
//   laser               `{reach, color "r, g, b", width, alpha}`: a faint beam from her drawn gun to the first wall
//                       (the Laser Sight)
//   mirror_blade        true: a hostile round her blade meets mid-cut flies back at whoever fired it (the Mirror
//                       Blade), as classic's deflectShots turned it
//
// A weapon's own data adds two of the same: `lifesteal`, the share of a blade's cut she heals (its bleed heals nothing),
// and `bane` `{nature: times}`, how much harder its strikes land on one of that `nature` (an enemy record's: demon).
//
// Two worn multiply; a stack depth is the deepest worn. Also here: the orbs a round that `sticks` leaves on what it
// hits (Golden Child's), burning on it as long as its wound does, one orb a stack; and the Mirrored Glass, a wardrobe
// piece (`mirrored()`), with the `mirror` record's `glass`: all she deals `damage` times as hard, and a shield of
// `shield` that turns hostile shots back at their shooters until it is spent, refilling over `recharge` s once
// `delay` s have passed since it was last struck (and at once when spent). A blow by hand (cut or blunt) within `near` it only
// blunts: it stops the share `melee` of it and gives that much back to whoever struck, out of the same shield. Unseen until
// then: mirror-glass.mjs draws it struck, breaking and whole again.
// A turned round is a new round of hers in the mirror's `color`, along the way back.
import { readComponents, BODY_GROUP } from '../../engine/basement/physics/index.mjs';
import { glassShow } from './mirror-glass.mjs';

const MULTIPLIERS = ['gun_damage', 'blade_damage'];
const SHARES = ['lifesteal', 'haymaker_lifesteal'];
const ORB = { gold: 'rgba(255, 215, 0, 0.95)', glow: 'rgba(255, 190, 60, 0.35)', core: '#fff5dc', radius: 2.6, most: 4, layer: 6 };

/** Checks an item's `attachment` block (`where` names it in errors) and returns it. */
export function readAttachment(block, where = 'attachment') {
    if (!block || typeof block !== 'object' || Array.isArray(block)) throw new TypeError(`${where} is an object`);
    for (const name of MULTIPLIERS) if (block[name] !== undefined && !(Number.isFinite(block[name]) && block[name] > 0)) throw new TypeError(`${where}.${name} is a multiplier above 0`);
    for (const name of SHARES) if (block[name] !== undefined && !(Number.isFinite(block[name]) && block[name] >= 0 && block[name] <= 1)) throw new TypeError(`${where}.${name} is a share 0..1`);
    if (block.bleed_stacks !== undefined && !(Number.isInteger(block.bleed_stacks) && block.bleed_stacks >= 1)) throw new TypeError(`${where}.bleed_stacks is a whole number >= 1`);
    const bleed = block.haymaker_bleed;
    if (bleed !== undefined && !(bleed && bleed.dps > 0 && bleed.seconds > 0)) throw new TypeError(`${where}.haymaker_bleed is {dps, seconds} above 0`);
    if (block.mirror_blade !== undefined && block.mirror_blade !== true) throw new TypeError(`${where}.mirror_blade is true`);
    const laser = block.laser;
    if (laser !== undefined) {
        if (!laser || !(laser.reach > 0) || !(laser.width > 0) || !(laser.alpha > 0 && laser.alpha <= 1)) throw new TypeError(`${where}.laser is {reach, color, width, alpha}`);
        if (typeof laser.color !== 'string' || !/^\d{1,3}, ?\d{1,3}, ?\d{1,3}$/.test(laser.color)) throw new TypeError(`${where}.laser.color is "r, g, b"`);
    }
    return block;
}

/** Checks the `mirror` record (the Mirror Blade's and the Mirrored Glass's numbers) and returns it. */
export function readMirror(record, where = 'mirror') {
    if (!record || record.kind !== 'mirror') throw new TypeError(`${where} is not a mirror record`);
    const G = record.glass;
    if (!G || !(G.damage > 0) || !(G.shield > 0) || !(G.recharge > 0) || !(G.delay >= 0)) throw new TypeError(`${where}.glass is {damage, shield, recharge, delay}`);
    if (!(G.melee >= 0 && G.melee < 1) || !(G.near > 0)) throw new TypeError(`${where}.glass.melee is a share 0 to under 1, and near is above 0`);
    if (!(record.blade?.pad >= 0)) throw new TypeError(`${where}.blade.pad is a number >= 0`);
    for (const name of ['color', 'core']) if (!/^#[0-9a-f]{6}$/i.test(record[name] ?? '')) throw new TypeError(`${where}.${name} is a hex colour`);
    if (!/^\d{1,3}, ?\d{1,3}, ?\d{1,3}$/.test(record.ring?.color ?? '')) throw new TypeError(`${where}.ring is {color "r, g, b"}`);
    return record;
}

/**
 * Her gear on `engine`: `player` her state (player-state.mjs: `attachments()`, `inventory`, `entity`). `aim()` is
 * where her drawn gun points (`{from, angle}`), or null with none drawn: the laser's. `cut()` is her blade's cut while
 * she swings it (`{facing, reach, arc}`), or null: the Mirror Blade's. `mirrored()` whether she holds the Mirrored
 * Glass, `driving()` whether she is at the wheel (where it turns nothing). `notify(words)` says when its shield is
 * spent and back. Registers the system `gear`. Returns `{worn(), value(name), deepest(name), strike(data, {haymaker},
 * land), laser(), orbs(), shield(), on('deflected' | 'glass', fn), stop()}`:
 * `strike` is how her melee lands: it calls `land(data)` with the weapon as her gear makes it (her blades' wounds
 * stacking), and hears the punches it lands (Vampiric Fists), a `haymaker` drinking deeper.
 */
export function gear({ engine, player, aim = () => null, cut = () => null, mirrored = () => false, driving = () => false, notify = () => {}, record = 'combat:mirror', round = 'weapons:round' }) {
    const damage = engine.damage, physics = engine.basement.physics, her = () => player.entity;
    const M = readMirror(engine.directory.assets.getResource(record), record);
    let landing = null;   // (the strike of hers that is landing: {haymaker, weapon})
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const checked = new Map();
    const blockOf = id => {
        if (!checked.has(id)) { const item = player.inventory.item(id); checked.set(id, item.attachment ? readAttachment(item.attachment, `${id}.attachment`) : {}); }
        return checked.get(id);
    };
    const worn = () => player.attachments().map(blockOf);
    const value = name => worn().reduce((k, b) => k * (b[name] ?? 1), 1);
    const deepest = name => worn().reduce((n, b) => Math.max(n, b[name] ?? 0), 0);
    const first = name => worn().find(b => b[name] !== undefined)?.[name] ?? null;

    // A blow by hand on the Mirrored Glass: it stops a share of it, and owes that to whoever struck (paid once the blow has landed).
    const stopBlunt = damage.adjust(({ target, from, amount, kind }) => {
        if (target !== her() || (kind !== 'cut' && kind !== 'blunt') || !from || from === her() || from.destroyed || !up() || !M.glass.melee) return 1;
        const dx = from.position[0] - her().position[0], dy = from.position[1] - her().position[1];
        if (Math.hypot(dx, dy) > M.glass.near) return 1;
        const stopped = amount * M.glass.melee;
        owed = { from, amount: stopped }; struck(stopped, Math.atan2(dy, dx), true);
        return 1 - M.glass.melee;
    });
    let owed = null;
    const stopOwed = damage.on('hit', ({ target }) => {
        if (target !== her() || !owed) return;
        const { from, amount } = owed; owed = null;
        // (just what it stopped: the glass does not make its own answer harder)
        if (!from.destroyed && damage.alive(from)) damage.damage(from, { amount: amount / M.glass.damage, kind: 'glass', from: her(), at: from.position, grace: false });
    });

    // her rounds and her blades, harder (bleeds and burns tick as they were opened); the Mirrored Glass, all she deals
    const stopAdjust = damage.adjust(({ from, target, kind }) => {
        if (from !== her() || target === her()) return 1;
        const glass = (mirrored() ? M.glass.damage : 1) * (landing?.weapon.bane?.[target.get('nature')] ?? 1);   // (and a weapon that is their bane: a maiden's blade on a demon)
        return glass * (kind === 'shot' ? value('gun_damage') : kind === 'cut' ? value('blade_damage') : 1);
    });

    // A turned round: a new one of hers where it was, back at whoever fired it (or the way it came), in silver.
    function reflect({ at, elevation, template = round, damage: amount, push = 0, from = null, toward = null, look = null, by }) {
        const shooter = from && !from.destroyed && damage.alive(from) ? from : null;
        const angle = shooter ? Math.atan2(shooter.position[1] - at[1], shooter.position[0] - at[0]) : Math.atan2(toward[1], toward[0]);
        const direction = [Math.cos(angle), Math.sin(angle)], start = [at[0] + direction[0] * 6, at[1] + direction[1] * 6];
        const back = engine.createEntity({ template, position: start, elevation, rotation: angle, direction, owner_id: her().entity_id,
            look: { values: { ...(look?.values ?? {}), color: M.color, core: M.core } },
            data: { damage: amount, push, team: her().get('team') ?? 'player', deflected: by } });
        emit('deflected', { by, at: [...at], round: back, shooter });
        return back;
    }
    // The Mirrored Glass's shield: a hostile shot that would reach her is turned while it has charge.
    const glass = { charge: M.glass.shield, spent: false, since: Infinity, worn: false }, seen = glassShow(M.ring.color);
    const up = () => mirrored() && !driving() && !glass.spent;
    // struck, by a shot or a blow, from `angle`: `amount` out of its shield
    function struck(amount, angle, blow = false) {
        glass.charge = Math.max(0, glass.charge - amount); glass.since = 0; glass.worn = true;
        if (glass.charge > 0) { seen.show('hit', { angle, worn: 1 - glass.charge / M.glass.shield, blow }); emit('glass', { what: blow ? 'blow' : 'shot' }); return; }
        glass.spent = true; seen.show('broke'); emit('glass', { what: 'broke' }); notify('MIRRORED GLASS — RECHARGING');
    }
    const stopGuard = damage.guard(({ target, kind, from, at, amount, direction }) => {
        if (target !== her() || kind !== 'shot' || !up() || !from || from === her()) return false;
        struck(amount, direction ? Math.atan2(-direction[1], -direction[0]) : Math.atan2(from.position[1] - her().position[1], from.position[0] - her().position[0]));
        reflect({ at, elevation: (her().world_elevation ?? 0) + 30, damage: amount, from, toward: direction ? [-direction[0], -direction[1]] : [1, 0], by: 'glass' });
        return true;
    });
    // The Mirror Blade: a hostile round that her cut meets, ahead of her within her blade's reach, is turned.
    function deflectWithBlade() {
        const swing = worn().some(b => b.mirror_blade) ? cut() : null;
        if (!swing) return;
        const [x, y] = her().position, team = her().get('team') ?? 'player', reach = swing.reach + 16 + M.blade.pad;
        for (const p of physics.elements.getEntities({ kind: 'projectile' })) {
            if (p.destroyed || !(p.get('damage') > 0) || p.get('team') === team || p.get('deflected')) continue;
            const dx = p.position[0] - x, dy = p.position[1] - y, d = Math.hypot(dx, dy);
            if (d > reach) continue;
            let off = Math.abs(Math.atan2(dy, dx) - swing.facing) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
            const v = p.linear_velocity ?? [0, 0];
            if (off > swing.arc / 2 + .3 || v[0] * -dx + v[1] * -dy <= 0) continue;   // (ahead of her, in the cut's arc, coming at her)
            const owner = p.motor?.config?.owner_id ?? null, from = owner !== null ? physics.elements.fetchEntity(owner) : null;
            const speed = Math.hypot(v[0], v[1]) || 1;
            reflect({ at: p.position, elevation: p.world_elevation ?? 0, template: p.template_id ?? round, damage: p.get('damage'), push: p.get('push') ?? 0, from,
                toward: [-v[0] / speed, -v[1] / speed], look: p.get('look'), by: 'blade' });
            p.destroy();
        }
    }
    let ring = null, shown = false;
    function drawRing(seconds) {
        if (seen.updateState(seconds)) emit('glass', { what: 'whole' });
        if (!seen.showing) { if (shown) { ring.set('components', readComponents([])); shown = false; } return; }
        if (!ring || ring.destroyed) ring = engine.createEntity({ template: 'engine:decoration', position: her().position, elevation: (her().world_elevation ?? 0) + 18, render_shape: { shape_type: 'circle', radius: 70 }, look: { layer: 6 } });
        physics.updateBody(ring, { position: her().position, rotation: 0 });
        ring.set('components', readComponents([{ name: 'mirror_ring', layers: [{ layer: 0, solid: false, steps: seen.steps() }] }])); shown = true;
    }
    // while a strike of hers lands: her blade drinks (its own `lifesteal`), and Vampiric Fists do on her punches
    const stopHits = damage.on('hit', ({ from, target, kind, amount, killed }) => {
        if (!landing || from !== her() || target === her()) return;
        if (kind === 'cut' && landing.weapon.lifesteal) damage.heal(her(), Math.max(1, Math.round(amount * landing.weapon.lifesteal)));
        if (kind !== 'blunt') return;
        const share = landing.haymaker ? first('haymaker_lifesteal') ?? first('lifesteal') : first('lifesteal');
        if (share) damage.heal(her(), Math.max(1, Math.round(amount * share)));
        const bleed = landing.haymaker ? first('haymaker_bleed') : null;
        if (bleed && !killed) damage.afflict(target, { kind: 'bleed', dps: bleed.dps, seconds: bleed.seconds, from: her() });
    });
    function strike(data, { haymaker = false } = {}, land) {
        const stack = deepest('bleed_stacks');
        const weapon = data.wound && (data.damage_kind ?? 'blunt') === 'cut' && stack > 1 ? { ...data, wound: { ...data.wound, stack } } : data;
        landing = { haymaker, weapon };
        try { return land(weapon); } finally { landing = null; }
    }

    // the laser: a line from the muzzle along her aim, to the first wall or prop, or its reach
    let beam = null, drawn = false;
    function laserLine() {
        const L = first('laser'), shot = L && aim();
        if (!shot) return null;
        const to = [shot.from[0] + Math.cos(shot.angle) * L.reach, shot.from[1] + Math.sin(shot.angle) * L.reach];
        const hit = physics.raycast({ from: shot.from, to, include_groups: BODY_GROUP.STATIC | BODY_GROUP.PROP, include_ghosts: false });
        const far = hit && hit.entity !== her() ? Math.min(L.reach, hit.distance ?? L.reach) : L.reach;
        return { from: [...shot.from], angle: shot.angle, far, laser: L };
    }
    function drawLaser(line) {
        const [x, y] = her().position, c = Math.cos(line.angle), s = Math.sin(line.angle), L = line.laser;
        const at = d => [line.from[0] - x + c * d, line.from[1] - y + s * d];
        const steps = [
            { shape: 'line', points: [at(0), at(line.far)], stroke: `rgba(${L.color}, ${(L.alpha * .35).toFixed(2)})`, line_width: L.width * 3, line_cap: 'round' },
            { shape: 'line', points: [at(0), at(line.far)], stroke: `rgba(${L.color}, ${L.alpha})`, line_width: L.width, line_cap: 'round' },
            { shape: 'ellipse', x: at(line.far)[0], y: at(line.far)[1], radius_x: 1.6, radius_y: 1.6, fill: `rgba(${L.color}, ${Math.min(1, L.alpha + .3).toFixed(2)})` }
        ];
        beam ??= engine.createEntity({ template: 'engine:decoration', position: her().position, elevation: (her().world_elevation ?? 0) + 20, render_shape: { shape_type: 'circle', radius: L.reach + 40 }, look: { layer: 5 } });
        physics.updateBody(beam, { position: her().position, rotation: 0 });
        beam.set('components', readComponents([{ name: 'laser', layers: [{ layer: 0, solid: false, steps }] }]));
        drawn = true;
    }

    // Golden Child's orbs: one a stack of the burn its round opened, stuck where it struck, while the burn lasts
    const stuck = new Map();   // target → {target, offsets: [[x, y]], look}
    const stopRounds = physics.on?.('projectileHit', ({ projectile, target_body, world_point, sensor_only }) => {
        if (sensor_only || !projectile?.get?.('sticks')) return;
        const target = physics.elements.getEntityForBody(target_body);
        if (!target || !damage.alive(target)) return;
        const s = stuck.get(target) ?? { target, offsets: [], look: null, shown: -1 };
        const p = world_point ?? target.position, off = [p[0] - target.position[0], p[1] - target.position[1]];
        const r = Math.hypot(...off), k = r > 9 ? 9 / r : 1;   // (on the body, not out in the air where the shot met its edge)
        s.offsets.push([off[0] * k, off[1] * k]);
        if (s.offsets.length > ORB.most) s.offsets.shift();
        stuck.set(target, s);
    });
    function drawOrbs(s, n, clock) {
        const steps = [];
        for (const [i, [ox, oy]] of s.offsets.slice(-n).entries()) {
            const pulse = 1 + .18 * Math.sin(clock * 9 + i * 1.7);
            steps.push({ shape: 'ellipse', x: ox, y: oy, radius_x: ORB.radius * 2.4 * pulse, radius_y: ORB.radius * 2.4 * pulse, fill: ORB.glow, blur: 2 });
            steps.push({ shape: 'ellipse', x: ox, y: oy, radius_x: ORB.radius, radius_y: ORB.radius, fill: ORB.gold });
            steps.push({ shape: 'ellipse', x: ox - .6, y: oy - .6, radius_x: ORB.radius * .4, radius_y: ORB.radius * .4, fill: ORB.core });
        }
        s.look ??= engine.createEntity({ template: 'engine:decoration', position: s.target.position, elevation: (s.target.world_elevation ?? 0) + 18, render_shape: { shape_type: 'circle', radius: 24 }, look: { layer: ORB.layer } });
        physics.updateBody(s.look, { position: s.target.position, rotation: 0 });
        s.look.set('components', readComponents([{ name: 'orbs', layers: [{ layer: 0, solid: false, steps }] }]));
    }
    let clock = 0;
    const clearAll = () => {
        for (const s of stuck.values()) if (s.look && !s.look.destroyed) s.look.destroy();
        stuck.clear();
        if (beam && !beam.destroyed) beam.destroy();
        beam = null; drawn = false;
        if (ring && !ring.destroyed) ring.destroy();
        ring = null; shown = false; seen.clear();
    };

    engine.registerSystem('gear', {
        // (before the rounds move: one her cut meets this step is turned before it reaches her)
        beforePhysics() { deflectWithBlade(); },
        afterPhysics(context, seconds) {
            clock += seconds;
            // the glass's shield refills: once spent, or `delay` s after it last turned a shot
            glass.since += seconds;
            if (mirrored() && (glass.spent || glass.since >= M.glass.delay) && glass.charge < M.glass.shield) {
                glass.charge = Math.min(M.glass.shield, glass.charge + M.glass.shield / M.glass.recharge * seconds);
                if (glass.charge >= M.glass.shield) {
                    if (glass.spent) { glass.spent = false; seen.show('whole'); notify('MIRRORED GLASS — RESTORED'); }
                    else if (glass.worn) seen.show('topped');
                    glass.worn = false;
                }
            }
            drawRing(seconds);
            const line = laserLine();
            if (line) drawLaser(line);
            else if (drawn) { beam.set('components', readComponents([])); drawn = false; }
            for (const [target, s] of stuck) {
                const burn = !target.destroyed && damage.alive(target) ? damage.woundsOf(target).find(w => w.kind === 'burn') : null;
                if (!burn) { if (s.look && !s.look.destroyed) s.look.destroy(); stuck.delete(target); continue; }
                drawOrbs(s, Math.min(s.offsets.length, burn.stacks ?? 1), clock);
            }
        },
        levelLeaving: clearAll
    });

    return {
        worn, value, deepest, strike,
        /** The laser's line now, `{from, angle, far, laser}`, or null with no laser worn or no gun drawn. */
        laser: laserLine,
        /** The orbs stuck now: `[{target, count}]`. */
        orbs: () => [...stuck.values()].map(s => ({ target: s.target, count: Math.min(s.offsets.length, damage.woundsOf(s.target).find(w => w.kind === 'burn')?.stacks ?? 0) })),
        /** The Mirrored Glass's shield: `{charge, most, spent, showing}`. */
        shield: () => ({ charge: glass.charge, most: M.glass.shield, spent: glass.spent, showing: seen.showing }),
        /** Hears `deflected` (`{by: 'blade' | 'glass', at, round, shooter}`) or `glass` (`{what: 'shot' | 'blow' | 'broke' | 'whole'}`, whole as its ring closes). Returns the call that stops listening. */
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); },
        stop() { stopAdjust(); stopBlunt(); stopOwed(); stopHits(); stopGuard(); stopRounds?.(); clearAll(); }
    };
}
