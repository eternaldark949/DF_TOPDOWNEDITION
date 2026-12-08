// The preview's enemies: the game's enemy forces (src/game/mechanics/enemies.mjs) with humanoid bodies holding their
// guns in hand, a telegraph line while one lines up a shot, and hit and death sounds. The `G` key (or the dev bar's
// button) brings a ganger in near the walker, every third an elite; B the Gatling Gunner; `?enemies=N` brings N on
// every map entered.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { carrier, humanoid } from '../../src/engine/penthouse/index.mjs';
import { enemyForces } from '../../src/game/mechanics/enemies.mjs';
import { handlingOf } from './weapons.mjs';

const KIT = 'weapons:carry';
const TELEGRAPH_LENGTH = 260;   // world units the aim line reaches at its fullest
const HIT_SOUNDS = { shot: 'sounds:crunch', blunt: 'sounds:crunch', cut: 'sounds:cut' };

export function previewEnemies(engine, registry, { target, look, blocks_sight = null }) {
    const physics = engine.basement.physics;
    const clips = registry.getResource('wardrobe:preview_combat_clips').clips;
    function makeBody(kind, at, rotation, values, weapon) {
        const person = new humanoid(physics, { position: at, rotation, name: 'enemy', look: { ...look, lean: .35, values: { ...look.values, ...(values ?? {}) } } });
        const rig = physics.rigs.getRig(person.entity);
        for (const clip of clips) rig.addClip(clip);
        const hands = new carrier(physics, person, { kit: KIT }), data = registry.getTemplate(weapon).data;
        const items = registry.getResource(KIT).places[data.holster].hands.map(() => engine.createEntity({ template: weapon }));
        hands.equip(items, handlingOf(data));
        const line = engine.createEntity({ template: 'engine:decoration', position: at, look: { layer: 4 } });
        let dead = false;
        return {
            entity: person.entity, turn_speed: person.turn_speed ?? 8,
            muzzle: () => items[0].toWorld(data.muzzle),
            fired: () => hands.fired(),
            die() { dead = true; hands.aim(false); line.set('components', readComponents([])); },
            updateState(seconds, enemy) {
                if (dead) { person.updateState(); return; }
                const fighting = enemy.brain.state === 'alert' || enemy.brain.state === 'suppressing';
                // (a body the map has not streamed in yet has its gun's attachment still pending: it draws once that lands)
                if (fighting && (hands.stage === 'holstered' || hands.stage === 'stowing') && physics.getAttachmentState(items[0])) hands.draw();
                hands.aim(fighting);
                hands.update(seconds, { turn: () => (enemy.brain.telegraph?.angle ?? person.entity.rotation) - physics.rigs.getAnchor(person.entity, 'hand_r').rotation });
                // (after the carrier: a hand-over from holster to hand must not queue behind the body's own requests)
                person.updateState();
                const t = enemy.brain.telegraph;
                if (t && hands.ready) {
                    const from = items[0].toWorld(data.muzzle), reach = TELEGRAPH_LENGTH * (.35 + .65 * t.share);
                    physics.updateBody(line, { position: from, rotation: 0 });
                    line.set('components', readComponents([{ name: 'telegraph', layers: [{ layer: 4, solid: false, steps: [
                        { shape: 'line', points: [[0, 0], [Math.cos(t.angle) * reach, Math.sin(t.angle) * reach]], stroke: data.color ?? '#ff0055', line_width: .6 + t.share, alpha: .25 + .5 * t.share, blend: 'add' }] }] }]));
                } else line.set('components', readComponents([]));
            },
            remove() { hands.clear(); for (const item of items) if (!item.destroyed) item.destroy(); line.destroy(); person.remove(); }
        };
    }
    const forces = enemyForces({ engine, target, makeBody, blocks_sight });
    engine.damage.on('hit', ({ target: hurt, kind, at, crit }) => {
        if (HIT_SOUNDS[kind]) engine.audio.playSound(HIT_SOUNDS[kind], { at });
        if (crit) engine.audio.playSound('sounds:crit', { at });
    });
    /** Brings an enemy (`id`, a ganger by default) in `distance` ahead of `near` (an entity), on clear ground. */
    function bring(near, distance = 260, id = 'enemies:ganger', options = {}) {
        for (let i = 0; i < 12; i++) {
            const angle = near.rotation + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5;
            const spot = physics.findClearPlacement({ body: near, from: near.position, to: [near.position[0] + Math.cos(angle) * distance, near.position[1] + Math.sin(angle) * distance], query_unmounted: true, include_ghosts: false });
            if (spot && Math.hypot(spot.position[0] - near.position[0], spot.position[1] - near.position[1]) > distance * .5) return forces.spawn(id, spot.position, { rotation: angle + Math.PI, ...options });
        }
        return null;
    }
    return { forces, bring };
}
