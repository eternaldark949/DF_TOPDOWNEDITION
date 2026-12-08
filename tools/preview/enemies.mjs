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

export function previewEnemies(engine, registry, { target, look, blocks_sight = null, hazards = null }) {
    const physics = engine.basement.physics;
    const clips = registry.getResource('wardrobe:preview_combat_clips').clips;
    function makeBody(kind, at, rotation, values, weapon, variant) {
        if (kind.brain === 'drone') return droneBody(kind, at, rotation);
        // a warden: the humanoid twice her size in its own mantle and trim, steel where skin would be (made up: classic's
        // automaton art is not in the reference)
        const guise = kind.brain === 'warden' ? kind.variants[variant] : null;
        if (guise) values = { shirt: guise.mantle, trousers: guise.mantle, shoes: '#111111', hair: guise.accent, skin: '#3a3842' };
        const person = new humanoid(physics, { position: at, rotation, name: 'enemy', look: { ...look, lean: .35, values: { ...look.values, ...(values ?? {}) } } });
        if (guise) person.entity.scaleTo(kind.radius / 15);
        const rig = physics.rigs.getRig(person.entity);
        for (const clip of clips) rig.addClip(clip);
        const hands = new carrier(physics, person, { kit: KIT }), data = registry.getTemplate(weapon).data;
        const items = registry.getResource(KIT).places[data.holster].hands.map(() => engine.createEntity({ template: weapon }));
        hands.equip(items, handlingOf(data));
        const line = engine.createEntity({ template: 'engine:decoration', position: at, look: { layer: 4 } });
        let dead = false, drawn = false;
        return {
            entity: person.entity, turn_speed: person.turn_speed ?? 8,
            muzzle: () => items[0].toWorld(data.muzzle),
            fired: () => hands.fired(),
            die() { dead = true; hands.aim(false); line.set('components', readComponents([])); },
            updateState(seconds, enemy) {
                if (dead) { person.updateState(); return; }
                const fighting = enemy.brain.state === 'alert' || enemy.brain.state === 'suppressing' || enemy.brain.state === 'fighting';
                // (a body the map has not streamed in yet has its gun's attachment still pending: it draws once that lands)
                if (fighting && (hands.stage === 'holstered' || hands.stage === 'stowing') && physics.getAttachmentState(items[0])) hands.draw();
                hands.aim(fighting);
                hands.update(seconds, { turn: () => (enemy.brain.telegraph?.angle ?? person.entity.rotation) - physics.rigs.getAnchor(person.entity, 'hand_r').rotation });
                // (after the carrier: a hand-over from holster to hand must not queue behind the body's own requests)
                person.updateState();
                const t = enemy.brain.telegraph, wind = enemy.brain.winding, steps = [];
                let from = person.entity.position;
                if (t && hands.ready) {
                    from = items[0].toWorld(data.muzzle);
                    const reach = TELEGRAPH_LENGTH * (.35 + .65 * t.share);
                    steps.push({ shape: 'line', points: [[0, 0], [Math.cos(t.angle) * reach, Math.sin(t.angle) * reach]], stroke: data.color ?? '#ff0055', line_width: .6 + t.share, alpha: .25 + .5 * t.share, blend: 'add' });
                }
                if (wind && guise) {
                    // a warden's move winding up: a ring in its eyes' colour closing on it (and the hook's line, for Compline)
                    const glow = `rgba(${guise.eye}, ${(.3 + .6 * wind.share).toFixed(2)})`, o = [person.entity.position[0] - from[0], person.entity.position[1] - from[1]];
                    steps.push({ shape: 'ellipse', x: o[0], y: o[1], radius_x: kind.radius * (2.6 - 1.4 * wind.share), radius_y: kind.radius * (2.6 - 1.4 * wind.share), stroke: glow, line_width: 1.5 + 2 * wind.share, blend: 'add' });
                    if (wind.kind === 'hook') steps.push({ shape: 'line', points: [o, [o[0] + Math.cos(wind.angle) * 420 * wind.share, o[1] + Math.sin(wind.angle) * 420 * wind.share]], stroke: glow, line_width: 1, blend: 'add' });
                }
                // a hunter's crimson dash trail, and Lilitu's tells: the bolts gathering, the Shadow Step's two flares, the gale's cone
                const b = enemy.brain, o = [person.entity.position[0] - from[0], person.entity.position[1] - from[1]];
                if (b.dash && b.dash.age < .35) {
                    const k = 1 - b.dash.age / .35;
                    steps.push({ shape: 'line', points: [[b.dash.from[0] - from[0], b.dash.from[1] - from[1]], [b.dash.to[0] - from[0], b.dash.to[1] - from[1]]], stroke: `rgba(200, 20, 50, ${(.7 * k).toFixed(2)})`, line_width: 10 * k, blend: 'add' });
                }
                const tell = b.tell;
                if (tell?.kind === 'bolts') steps.push({ shape: 'ellipse', x: o[0], y: o[1], radius_x: 30 - 18 * tell.share, radius_y: 30 - 18 * tell.share, stroke: `rgba(255, 90, 26, ${(.4 + .5 * tell.share).toFixed(2)})`, line_width: 2, blend: 'add' });
                if (tell?.kind === 'step') for (const p of [person.entity.position, tell.to]) steps.push({ shape: 'ellipse', x: p[0] - from[0], y: p[1] - from[1], radius_x: 22, radius_y: 22, fill: `rgba(200, 10, 40, ${(.2 + .5 * tell.share).toFixed(2)})`, blend: 'add' });
                if (tell?.kind === 'gale') {
                    const D = kind.duel, pts = [o];
                    for (let i = 0; i <= 8; i++) { const a = tell.angle - D.gale_spread + 2 * D.gale_spread * i / 8; pts.push([o[0] + Math.cos(a) * D.gale_reach, o[1] + Math.sin(a) * D.gale_reach]); }
                    steps.push({ shape: 'polygon', points: pts, fill: `rgba(255, 220, 230, ${(.08 + .22 * tell.share).toFixed(2)})`, stroke: `rgba(255, 220, 230, ${(.3 + .5 * tell.share).toFixed(2)})`, line_width: 1 });
                }
                if (steps.length || drawn) {
                    physics.updateBody(line, { position: from, rotation: 0 });
                    line.set('components', readComponents(steps.length ? [{ name: 'telegraph', layers: [{ layer: 4, solid: false, steps }] }] : []));
                    drawn = steps.length > 0;
                }
            },
            remove() { hands.clear(); for (const item of items) if (!item.destroyed) item.destroy(); line.destroy(); person.remove(); }
        };
    }
    // A drone (drones.mjs): a black armoured bell with a violet eye at its front, cable tendrils trailing under it and
    // two jointed arms ending in lances. It hangs `lift` over its shadow, drawn larger and fainter while it is still high; the lances
    // light up for a dive; a line shows each move's wind-up, its tether and its beam.
    const VIOLET = '#a469ff';
    const shellOf = lift => readComponents([{ name: 'drone', layers: [{ layer: 0, height: lift, thickness: 4, solid: false, steps: [
        ...[-1, 1].flatMap(side => [
            { shape: 'line', points: [[2, side * 14], [14, side * 22], [30, side * 12]], stroke: '#2a2833', line_width: 3.2, alpha: '$shell' },
            { shape: 'line', points: [[30, side * 12], [46, side * 7]], stroke: VIOLET, line_width: 2, alpha: '$lance', blend: 'add' }]),
        ...[-9, -3, 3, 9].map(y => ({ shape: 'line', points: [[-12, y], [-24, y * 1.4 + 2], [-32, y * 1.1]], stroke: '#1b1a22', line_width: 1.4, alpha: '$shell' })),
        { shape: 'ellipse', x: 0, y: 0, radius_x: 19, radius_y: 17, fill: { type: 'radial', from: [4, -5], inner_radius: 0, to: [0, 0], outer_radius: 19, stops: [[0, '#4a4757'], [.55, '#18171f'], [1, '#07070a']] }, stroke: 'rgba(164, 105, 255, .55)', line_width: 1.3, alpha: '$shell' },
        { shape: 'line', points: [[-14, -9], [-4, -15], [8, -13]], stroke: '#5b5869', line_width: 1, alpha: '$shell' },
        { shape: 'ellipse', x: 15, y: 0, radius_x: 11, radius_y: 11, fill: { type: 'radial', from: [15, 0], inner_radius: 0, to: [15, 0], outer_radius: 11, stops: [[0, 'rgba(216, 184, 255, 1)'], [.4, 'rgba(164, 105, 255, .9)'], [1, 'rgba(164, 105, 255, 0)']] }, alpha: '$eye', blend: 'add' },
        { shape: 'ellipse', x: 15, y: 0, radius_x: 3.2, radius_y: 3.2, fill: '#f4ecff', alpha: '$shell' }] }] }]);
    const SHADOW = readComponents([{ name: 'shadow', layers: [{ layer: 0, solid: false, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: '$shadow', radius_y: '$shadow', fill: 'rgba(0, 0, 0, .45)', alpha: '$shade' }] }] }]);
    function droneBody(kind, at, rotation) {
        const lift = kind.drone.flight.lift;
        const entity = engine.createEntity({ kind: 'character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius }, components: SHADOW, look: { layer: -20, values: { shadow: 6, shade: .2 } } });
        // (the shell rides on the body as an attachment, so it costs nothing to move; high up, it is drawn larger and fainter)
        const shell = engine.createEntity({ template: 'engine:decoration', position: at, rotation, components: shellOf(lift), look: { layer: 6, values: { shell: 1, eye: .8, lance: 0 } } });
        entity.attach(shell);
        const line = engine.createEntity({ template: 'engine:decoration', position: at, look: { layer: 5 } });
        let dead = 0, last = '', drawn = false;
        const looks = (target, values) => { const look = target.get('look'); target.set('look', { ...look, values: { ...look.values, ...values } }); };
        return {
            entity, turn_speed: 7,
            muzzle: () => { const f = kind.drone.shell.eye_forward; return [entity.position[0] + Math.cos(entity.rotation) * f, entity.position[1] + Math.sin(entity.rotation) * f]; },
            die() { dead = .001; line.set('components', readComponents([])); },
            updateState(seconds, enemy) {
                const b = enemy.brain, alt = dead ? 0 : b.altitude;
                if (dead) dead += seconds;
                // (look values are set only when they have moved: a still drone redraws nothing)
                const t = b.telegraph, diving = b.state === 'dive', eye = dead ? 0 : Math.min(1, .65 + (t ? .35 * t.share : 0) + (b.eye_hit < .15 ? .35 : 0));
                const values = { shell: dead ? Math.max(0, 1 - dead / 1.5) : Math.min(1, 1.1 - alt * .75), eye: +eye.toFixed(2), lance: diving || b.state === 'recover' ? .9 : t?.kind === 'lance' ? +(.3 + .6 * t.share).toFixed(2) : 0 };
                const shadow = { shadow: +(kind.radius * (.45 + .55 * (1 - alt))).toFixed(1), shade: +(.25 + .75 * (1 - alt)).toFixed(2) };
                const key = JSON.stringify([values, shadow]);
                if (key !== last) { last = key; looks(shell, values); looks(entity, shadow); const look = shell.get('look'); shell.set('look', { ...look, scale: +(1 + alt * .9).toFixed(2) }); }
                // the wind-up, the tether and the beam
                const steps = [], from = [Math.cos(entity.rotation) * 15, Math.sin(entity.rotation) * 15];
                if (t && !dead) {
                    const reach = t.kind === 'lance' ? kind.drone.lance.distance : t.kind === 'beam' ? kind.drone.beam.range : 200;
                    steps.push({ shape: 'line', points: [from, [from[0] + Math.cos(t.angle) * reach, from[1] + Math.sin(t.angle) * reach]], stroke: VIOLET, line_width: t.kind === 'beam' ? 1 + 3 * t.share : .6 + t.share, alpha: .2 + .55 * t.share, blend: 'add' });
                }
                if (b.tether) steps.push({ shape: 'line', points: [from, [b.tether.position[0] - entity.position[0], b.tether.position[1] - entity.position[1]]], stroke: '#c9a8ff', line_width: 1.6, alpha: .85, blend: 'add' },
                    { shape: 'ellipse', x: b.tether.position[0] - entity.position[0], y: b.tether.position[1] - entity.position[1], radius_x: 4, radius_y: 4, fill: '#e6d6ff', alpha: .9, blend: 'add' });
                if (b.beam) {
                    const p = [b.beam.from[0] - entity.position[0], b.beam.from[1] - entity.position[1]], q = [b.beam.to[0] - entity.position[0], b.beam.to[1] - entity.position[1]], fade = 1 - b.beam.share;
                    steps.push({ shape: 'line', points: [p, q], stroke: VIOLET, line_width: kind.drone.beam.width * 1.6, alpha: .35 * fade, blend: 'add' }, { shape: 'line', points: [p, q], stroke: '#f1e8ff', line_width: 3, alpha: .9 * fade, blend: 'add' });
                }
                // (an empty line is cleared once, not every step)
                if (steps.length || drawn) {
                    physics.updateBody(line, { position: entity.position, rotation: 0 });
                    line.set('components', readComponents(steps.length ? [{ name: 'drone_lines', layers: [{ layer: 0, solid: false, steps }] }] : []));
                    drawn = steps.length > 0;
                }
            },
            remove() { for (const e of [line, shell, entity]) if (!e.destroyed) e.destroy(); }
        };
    }
    const forces = enemyForces({ engine, target, makeBody, blocks_sight, hazards });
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
