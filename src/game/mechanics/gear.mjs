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
//
// Two worn multiply; a stack depth is the deepest worn. Also here: the orbs a round that `sticks` leaves on what it
// hits (Golden Child's), burning on it as long as its wound does, one orb a stack.
import { readComponents, BODY_GROUP } from '../../engine/basement/physics/index.mjs';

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
    const laser = block.laser;
    if (laser !== undefined) {
        if (!laser || !(laser.reach > 0) || !(laser.width > 0) || !(laser.alpha > 0 && laser.alpha <= 1)) throw new TypeError(`${where}.laser is {reach, color, width, alpha}`);
        if (typeof laser.color !== 'string' || !/^\d{1,3}, ?\d{1,3}, ?\d{1,3}$/.test(laser.color)) throw new TypeError(`${where}.laser.color is "r, g, b"`);
    }
    return block;
}

/**
 * Her gear on `engine`: `player` her state (player-state.mjs: `attachments()`, `inventory`, `entity`). `aim()` is
 * where her drawn gun points (`{from, angle}`), or null with none drawn: the laser's. Registers the system `gear`.
 * Returns `{worn(), value(name), deepest(name), strike(data, {haymaker}, land), laser(), orbs(), stop()}`:
 * `strike` is how her melee lands: it calls `land(data)` with the weapon as her gear makes it (her blades' wounds
 * stacking), and hears the punches it lands (Vampiric Fists), a `haymaker` drinking deeper.
 */
export function gear({ engine, player, aim = () => null }) {
    const damage = engine.damage, physics = engine.basement.physics, her = () => player.entity;
    const checked = new Map();
    const blockOf = id => {
        if (!checked.has(id)) { const item = player.inventory.item(id); checked.set(id, item.attachment ? readAttachment(item.attachment, `${id}.attachment`) : {}); }
        return checked.get(id);
    };
    const worn = () => player.attachments().map(blockOf);
    const value = name => worn().reduce((k, b) => k * (b[name] ?? 1), 1);
    const deepest = name => worn().reduce((n, b) => Math.max(n, b[name] ?? 0), 0);
    const first = name => worn().find(b => b[name] !== undefined)?.[name] ?? null;

    // her rounds and her blades, harder (bleeds and burns tick as they were opened)
    const stopAdjust = damage.adjust(({ from, target, kind }) => {
        if (from !== her() || target === her()) return 1;
        return kind === 'shot' ? value('gun_damage') : kind === 'cut' ? value('blade_damage') : 1;
    });
    // her punches, while a strike of hers lands: Vampiric Fists drink
    let landing = null;
    const stopHits = damage.on('hit', ({ from, target, kind, amount, killed }) => {
        if (!landing || from !== her() || target === her() || kind !== 'blunt') return;
        const share = landing.haymaker ? first('haymaker_lifesteal') ?? first('lifesteal') : first('lifesteal');
        if (share) damage.heal(her(), Math.max(1, Math.round(amount * share)));
        const bleed = landing.haymaker ? first('haymaker_bleed') : null;
        if (bleed && !killed) damage.afflict(target, { kind: 'bleed', dps: bleed.dps, seconds: bleed.seconds, from: her() });
    });
    function strike(data, { haymaker = false } = {}, land) {
        const stack = deepest('bleed_stacks');
        const weapon = data.wound && (data.damage_kind ?? 'blunt') === 'cut' && stack > 1 ? { ...data, wound: { ...data.wound, stack } } : data;
        landing = { haymaker };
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
    };

    engine.registerSystem('gear', {
        afterPhysics(context, seconds) {
            clock += seconds;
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
        stop() { stopAdjust(); stopHits(); stopRounds?.(); clearAll(); }
    };
}
