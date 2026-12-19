// The preview's knuckles and executions: the game's knuckles.mjs and executions.mjs on the walker, handed to the
// preview's weapons, and how they look: a thin gold reticle turning under whoever she could take right now (classic's
// execute cue), and a gold ring bursting where a haymaker lands or a body slams into a wall.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { knuckles } from '../../src/game/mechanics/knuckles.mjs';
import { executions } from '../../src/game/mechanics/executions.mjs';

const RING = .45, WAIST = 20;

export function previewTakedowns(engine, { entity, forces, weapons, noise, notify }) {
    const fists = knuckles({ engine, entity, forces, noise });
    const takes = executions({ engine, entity, forces, noise });
    weapons.fight(fists, takes);
    const rings = [];
    let cue = null, cued = null, clock = 0;
    const ring = (at, slam) => rings.push({ at: [...at], slam, age: 0, look: null });
    fists.on('stagger', ({ target }) => ring(target.position, false));
    fists.on('slam', ({ at }) => { ring(at, true); notify?.('SLAM!'); });
    takes.on('execution', ({ healed }) => { if (healed > 0) notify?.(`EXECUTION +${Math.round(healed)} HP`); });

    function drawCue(target) {
        cue ??= engine.createEntity({ template: 'engine:decoration', position: target.position, elevation: (target.world_elevation ?? 0) + 2, render_shape: { shape_type: 'circle', radius: 30 }, look: { layer: 3 } });
        // (just over the floor it stands on: a raised floor would hide one drawn at the ground)
        engine.basement.physics.updateBody(cue, { position: target.position, rotation: clock * .8 });
        const r = 15 + Math.sin(clock * 6) * 1.2, steps = [{ shape: 'ellipse', x: 0, y: 3, radius_x: r, radius_y: r * .62, stroke: 'rgba(255, 215, 120, .85)', line_width: 1.2 }];
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; steps.push({ shape: 'line', points: [[Math.cos(a) * (r + 2), Math.sin(a) * (r + 2)], [Math.cos(a) * (r + 7), Math.sin(a) * (r + 7)]], stroke: 'rgba(255, 215, 120, .85)', line_width: 1.2 }); }
        cue.set('components', readComponents([{ name: 'execute_cue', layers: [{ layer: 0, solid: false, steps }] }]));
    }

    engine.registerSystem('preview_takedowns', {
        afterPhysics(context, seconds) {
            clock += seconds;
            // the cue: under whoever she could take right now (it shows with the reticle's turn, so it is redrawn each step it shows)
            const target = takes.target({ blade: weapons.blade })?.entity ?? null;
            if (target) drawCue(target);
            else if (cued && cue) cue.set('components', readComponents([]));
            cued = target;
            for (const r of [...rings]) {
                r.age += seconds;
                if (r.age >= RING) { r.look?.destroy(); rings.splice(rings.indexOf(r), 1); continue; }
                r.look ??= engine.createEntity({ template: 'engine:decoration', position: r.at, elevation: (entity.world_elevation ?? 0) + WAIST, render_shape: { shape_type: 'circle', radius: 64 }, look: { layer: 5 } });
                const k = r.age / RING, radius = (r.slam ? 18 : 14) + Math.sqrt(k) * (r.slam ? 40 : 30), alpha = (1 - k * k).toFixed(2);
                r.look.set('components', readComponents([{ name: 'knuckle_ring', layers: [{ layer: 0, solid: false, steps: [
                    { shape: 'ellipse', x: 0, y: 0, radius_x: radius, radius_y: radius, stroke: `rgba(232, 184, 74, ${alpha})`, line_width: 4 * (1 - k) + 1.5 },
                    { shape: 'glow', x: 0, y: 0, radius: radius * .8, color: '#ffd76a', alpha: .35 * (1 - k) }] }] }]));
            }
        },
        levelLeaving() { for (const r of rings) r.look?.destroy(); rings.length = 0; if (cue && !cue.destroyed) cue.destroy(); cue = null; cued = null; }
    });
    return { fists, takes };
}
