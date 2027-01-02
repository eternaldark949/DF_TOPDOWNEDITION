// Classic's door strikes, fading stealth grey and enemy pickups.
import { BODY_GROUP, readComponents } from '../../engine/basement/physics/index.mjs';

export function doorStrikes({ physics, audio, noise, profile }) {
    const jolts = new Map();
    function hit({ projectile, target_body, sensor_only, world_point, incoming_direction }) {
        if (sensor_only || !incoming_direction || !(projectile?.get?.('damage') > 0)) return;
        const door = physics.elements.getEntityForBody(target_body);
        if (!['door', 'door_panel'].includes(door?.get('role'))) return;
        const hinged = door.get('hinged');
        // Classic measures speed in units per 60 Hz tick. Apply at the contact point so the hinge supplies the lever arm.
        const speed = Math.hypot(...projectile.body.linear_velocity);
        const force = Math.min(profile.cap, projectile.get('damage') * speed / 60);
        const [dx, dy] = incoming_direction.map(n => -n);
        if (hinged) {
            const impulse = force * profile.impulse;
            door.body.applyImpulse([dx * impulse, dy * impulse], { world_point });
        } else {
            // Only the drawing recoils across the track. The proximity motor keeps control of the slide.
            const leaf = door.getComponent('door_leaf');
            if (leaf) {
                const [w, h] = door.collision_shape.dimensions, axis = w > h ? 1 : 0;
                const state = jolts.get(door) ?? { leaf, axis, rest: leaf.at, x: 0, v: 0 };
                state.v += Math.sign((axis ? dy : dx) || 1) * Math.min(2.5, force * .0012);
                jolts.set(door, state);
            }
        }
        audio.playSound(hinged ? profile.wood : profile.glass, { at: world_point });
        noise.emit(world_point, profile.noise, { theirs: projectile.get('team') !== 'player', source: door });
    }
    return {
        attach(context) { context.defer(physics.on('projectileHit', hit)); },
        afterPhysics(_, seconds) {
            for (const [door, s] of jolts) {
                if (door.destroyed) { jolts.delete(door); continue; }
                for (let left = seconds * 60; left > 0; left--) {
                    const dt = Math.min(1, left);
                    s.v = (s.v - .3 * s.x * dt) * .72 ** dt;
                    s.x = Math.max(-4, Math.min(4, s.x + s.v * dt));
                }
                if (Math.max(Math.abs(s.x), Math.abs(s.v)) < .02) { s.x = 0; jolts.delete(door); }
                const at = [...s.rest]; at[s.axis] += s.x; s.leaf.moveTo(at);
            }
        },
        levelLeaving() {
            for (const [door, s] of jolts) if (!door.destroyed) s.leaf.moveTo(s.rest);
            jolts.clear();
        }
    };
}

/**
 * The grey of the dark: colour drains as her `visibility()` falls, and comes back over about a second. While an enemy has her (`spotted()`,
 * enemies.mjs) she is not hidden, whatever the light: full colour until it loses her.
 */
export function stealthGrey({ render, enabled, visibility, inScene, spotted = () => false }) {
    const grade = [{ type: 'grade', saturation: 0 }];
    let amount = 0, applied = 0;
    function paint(value) {
        amount = value;
        if (Math.abs(applied - value) < .002 && (value || !applied)) return;
        render.setEffects(value ? grade : null, { slot: 'stealth_grey', amount: value });
        applied = value;
    }
    return {
        afterPhysics(_, seconds) {
            if (!enabled() || inScene()) return paint(0);
            const next = amount + ((spotted() ? 0 : 1 - visibility()) - amount) * (1 - .95 ** (seconds * 60));
            paint(next < .005 ? 0 : next);
        },
        levelLeaving() { paint(0); }
    };
}

export function combatDrops({ physics, forces, player, walker, moves, notify, profile, random = Math.random }) {
    const art = profile.items.map(item => readComponents([{ name: 'pickup', layers: [
        { layer: 0, solid: false, height: 16, thickness: 1, steps: item.steps }
    ] }]));
    function drop({ enemy }) {
        if (profile.exclude.includes(enemy.id)) return;
        const roll = random(), index = profile.items.findIndex(item => roll < item.below);
        if (index < 0) return;
        physics.createEntity({ kind: 'trigger', position: [...enemy.entity.position], collision_mask: 0,
            collision_shape: { shape_type: 'circle', radius: 1 }, components: art[index], look: { layer: 12 },
            data: { combat_pickup: index } });
    }
    return {
        attach(context) { context.defer(forces.on('death', drop)); },
        afterPhysics(_, seconds) {
            if (walker.destroyed || walker.get('dead')) return;
            const range = player.status.has('player', profile.magnet) ? profile.reach * 3 : profile.reach;
            const [x, y] = walker.position;
            for (const { entity } of physics.peruseNearbyEntities(walker, { near_range: range, include_groups: BODY_GROUP.SENSOR, include_ghosts: true })) {
                if (!entity || entity.destroyed) continue;
                const item = profile.items[entity.get('combat_pickup')];
                if (!item) continue;
                const [u, v] = entity.position, d = Math.hypot(x - u, y - v);
                if (d >= range) continue;
                if (d >= profile.reach) {
                    const k = Math.min(1, seconds * 240 / d);
                    entity.body.setPosition([u + (x - u) * k, v + (y - v) * k]);
                    continue;
                }
                if (item.id === 'stim') {
                    if (!moves.addBooster()) {
                        if (!entity.get('warned')) { notify('STIMS FULL'); entity.set('warned', true); }
                        continue;
                    }
                    notify('+STIM');
                } else if (item.id === 'pp') {
                    player.earn(item.amount); notify('+' + item.amount + ' PP');
                } else {
                    const n = item.min + Math.floor(random() * (item.max - item.min + 1));
                    player.inventory.add(item.id, n); notify('+' + n + ' SCRAP');
                }
                entity.destroy();
            }
        }
    };
}
