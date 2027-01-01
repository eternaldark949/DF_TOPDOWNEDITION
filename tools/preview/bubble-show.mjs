// What Bubble Fever looks like (bubble-fever.mjs): the slick of bubbles a flit leaves, glimmering in the dark; the
// bubble round her, its skin thinner as it wears, and what it bursts into; the burps of an enemy with bubble gut.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';

const TAU = Math.PI * 2, REDRAW = 1 / 14, SKIN = 25;
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const components = steps => readComponents([{ name: 'bubbles', layers: [{ layer: 0, solid: false, steps }] }]);

export function bubbleShow({ engine, her, fever, notify }) {
    const { physics } = engine.basement, registry = engine.directory.assets, systems = {}, slicks = new Map();
    let skin = null, clock = 0, wait = 0, hit = { age: 9, angle: 0 }, born = 1;
    const puff = (name, n, at, height) => { systems[name] ??= physics.createParticleSystem(registry.getResource(name)); for (let i = 0; i < n; i++) physics.burstParticles(systems[name], 1, { at, height, turn: Math.random() * TAU }); };
    const sound = (name, at) => engine.audio.playSound(name, { at });
    fever.on('cramp', ({ enemy: { entity } }) => { const rig = physics.rigs.getRig?.(entity), head = rig ? physics.rigs.getAnchor(entity, 'head') : { position: entity.position, height: 30 }; puff('combat:gut_bubbles', 7, head.position, head.height); sound('sounds:bubble_burp', entity.position); });
    fever.on('hit', ({ angle }) => { hit = { age: 0, angle }; sound('sounds:bubble_wobble', her.position); });
    fever.on('burst', () => { puff('combat:bubble_burst', 26, her.position, 24); sound('sounds:bubble_pop', her.position); notify('BUBBLE BURST · DON\'T GET HIT'); });
    fever.on('lost', () => notify('BUBBLE HEALING LOST'));
    fever.on('whole', () => { born = 0; sound('sounds:bubble_wobble', her.position); });

    /** One slick, from its start: a dark wet streak with bubbles swelling, sliding and popping on it. */
    function slick(t) {
        const dx = t.to[0] - t.from[0], dy = t.to[1] - t.from[1], d = Math.hypot(dx, dy), n = Math.min(70, Math.ceil(d / 5)), fade = Math.min(1, t.left / .7), px = -dy / (d || 1), py = dx / (d || 1);
        const wet = (line_width, stroke) => ({ shape: 'line', points: [[0, 0], [dx, dy]], line_width, line_cap: 'round', stroke });
        const steps = [wet(38, `rgba(64, 24, 70, ${(.3 * fade).toFixed(2)})`), wet(25, `rgba(112, 52, 140, ${(.26 * fade).toFixed(2)})`)];
        for (let i = 0; i < n; i++) {
            const life = 1.1 + hash(i + 5) * 1.3, turn = Math.floor((clock + hash(i) * life) / life), k = ((clock + hash(i) * life) / life) % 1, seed = i * 7.3 + turn * 3.1;
            const u = hash(seed), side = (hash(seed + 1) - .5) * 34, r = (1.6 + hash(seed + 2) * 4) * Math.min(1, k * 4), a = fade * (k > .9 ? (1 - k) * 10 : 1), x = dx * u + px * side, y = dy * u + py * side;
            steps.push({ shape: 'circle', x, y, radius: r, fill: `rgba(150, 90, 210, ${(.2 * a).toFixed(2)})`, stroke: `rgba(214, 176, 255, ${(.75 * a).toFixed(2)})`, line_width: .8 },
                { shape: 'circle', x: x - r * .35, y: y - r * .35, radius: r * .22, fill: `rgba(255, 244, 255, ${(.9 * a).toFixed(2)})` });
        }
        return steps;
    }
    /** Her bubble: a film thicker the more it can take, its highlights drifting, dented where it was struck. */
    function film(share) {
        const grow = Math.min(1, born), dent = Math.max(0, 1 - hit.age / .35), points = [], a = .35 + .65 * share;
        for (let i = 0; i < 40; i++) {
            const at = i / 40 * TAU, near = Math.max(0, Math.cos(at - hit.angle)) ** 6;
            const r = SKIN * grow * (1 + Math.sin(at * 3 + clock * 2.3) * .018 + Math.sin(at * 2 - clock * 1.7) * .018 + dent * (Math.sin(at * 5 + hit.age * 40) * .03 - near * .2));
            points.push([Math.cos(at) * r, Math.sin(at) * r]);
        }
        const shine = (from, to, r, line_width, stroke) => ({ shape: 'line', points: Array.from({ length: 9 }, (_, i) => { const t = from + (to - from) * i / 8; return [Math.cos(t) * r * grow, Math.sin(t) * r * grow]; }), stroke, line_width, line_cap: 'round' }), s = Math.sin(clock * .8) * .2;
        return [{ shape: 'polygon', points, fill: { type: 'radial', from: [0, 0], inner_radius: SKIN * .45, to: [0, 0], outer_radius: SKIN * 1.06, stops: [[0, 'rgba(170, 110, 255, 0)'], [.75, `rgba(170, 110, 255, ${(.13 * a).toFixed(2)})`], [1, `rgba(255, 150, 235, ${(.4 * a).toFixed(2)})`]] }, stroke: `rgba(222, 190, 255, ${(.85 * a).toFixed(2)})`, line_width: .7 + 1.1 * share },
            shine(-2.5 + s, -1.75 + s, SKIN * .84, 2.3, `rgba(255, 250, 255, ${(.85 * a).toFixed(2)})`), shine(.7 - s, 1.15 - s, SKIN * .86, 1.3, `rgba(150, 240, 255, ${(.6 * a).toFixed(2)})`)];
    }
    engine.registerSystem('bubble_show', {
        afterPhysics(_context, seconds) {
            clock += seconds; hit.age += seconds; born += seconds * 4; const draw = (wait -= seconds) <= 0; if (draw) wait = REDRAW;
            const s = fever.shield(), shown = s.on && !s.spent && !her.get('dead');
            if (!shown) { if (skin && !skin.destroyed) skin.destroy(); skin = null; }
            else {
                const fresh = !skin || skin.destroyed; if (fresh) { skin = engine.createEntity({ template: 'engine:decoration', position: her.position, elevation: (her.world_elevation ?? 0) + 22, render_shape: { shape_type: 'circle', radius: SKIN + 8 }, look: { layer: 6 } }); born = Math.min(born, .2); }
                physics.updateBody(skin, { position: her.position, rotation: 0 }); if (draw || fresh) skin.set('components', components(film(s.charge / s.most)));
            }
            for (const t of fever.trails) {
                let look = slicks.get(t); const fresh = !look || look.destroyed, d = Math.hypot(t.to[0] - t.from[0], t.to[1] - t.from[1]);
                if (fresh) slicks.set(t, look = engine.createEntity({ template: 'engine:decoration', position: t.from, elevation: (her.world_elevation ?? 0) + .5, render_shape: { shape_type: 'circle', radius: d + 30 }, look: { layer: 1 },
                    data: { lights: [{ shape: 'point', position: [(t.to[0] - t.from[0]) / 2, (t.to[1] - t.from[1]) / 2], shadows: 'none', radius: d / 2 + 50, intensity: .45, glow: .1, color: '#a060ff' }] } }));
                if (draw || fresh) look.set('components', components(slick(t)));
            }
            for (const [t, look] of slicks) if (!fever.trails.includes(t)) { if (!look.destroyed) look.destroy(); slicks.delete(t); }
        },
        levelLeaving() { for (const look of slicks.values()) if (!look.destroyed) look.destroy(); slicks.clear(); if (skin && !skin.destroyed) skin.destroy(); skin = null; }
    });
}
