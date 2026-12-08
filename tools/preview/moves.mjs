// The preview's moves: the game's playerMoves (src/game/mechanics/moves.mjs) on the walker, and what a flit looks
// like, after classic's flit VFX (engine/daytime-flit.js): a violet ghost of her left where she stood, fading over
// 1.25 s; three jagged lightning arcs from there to where she landed, crackling (redrawn) and gone in 0.2 s; and a
// bloom where she arrived, 0.5 s. C sneaks, Q flits (the way she is walking, else her facing), R takes a booster.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { playerMoves } from '../../src/game/mechanics/moves.mjs';

const GHOST = 1.25, ARCS = .2, BLOOM = .5, CRACKLE = .05, WAIST = 20;

export function previewMoves(engine, { entity, player, noise, notify }) {
    const physics = engine.basement.physics, moves = playerMoves({ engine, entity, player, noise });
    const fx = [];
    function arc(from, to, jitter) {
        const dx = to[0] - from[0], dy = to[1] - from[1], d = Math.hypot(dx, dy) || 1, n = Math.max(4, Math.floor(d / 12)), px = -dy / d, py = dx / d, pts = [];
        for (let i = 0; i <= n; i++) { const t = i / n, j = (Math.random() - .5) * d * .15 * Math.sin(t * Math.PI) * jitter; pts.push([dx * t + px * j, dy * t + py * j]); }
        return pts;
    }
    moves.on('flit', ({ from, to }) => {
        // (a render_shape that reaches the landing, so the view does not cull the arcs and the bloom; made at the next step)
        const reach = Math.hypot(to[0] - from[0], to[1] - from[1]) + 30;
        fx.push({ from, to, reach, look: null, age: 0, crackle: 0 }); notify?.('FLIT!');
    });
    moves.on('flit_failed', ({ reason }) => { if (reason === 'spent') notify?.('NO ATTUNEMENT'); });
    moves.on('booster', ({ healed, reason }) => notify?.(healed ? 'STIM PACK USED. HP RESTORED.' : reason === 'full' ? 'HEALTH FULL' : 'NO BOOSTERS REMAINING.'));
    moves.on('sneak', ({ on }) => notify?.(on ? 'SNEAKING' : 'STANDING'));

    function draw(f) {
        const steps = [], to = [f.to[0] - f.from[0], f.to[1] - f.from[1]];
        const ghost = 1 - f.age / GHOST, arcs = 1 - f.age / ARCS, bloom = 1 - f.age / BLOOM;
        if (ghost > 0) steps.push({ shape: 'ellipse', x: 0, y: 0, radius_x: 13, radius_y: 13, fill: `rgba(200, 160, 255, ${(.55 * ghost).toFixed(2)})`, stroke: `rgba(232, 216, 255, ${(.7 * ghost).toFixed(2)})`, line_width: 1 });
        if (arcs > 0) for (const [jitter, width, alpha] of [[1, 3, 1], [1.4, 1.5, .6], [1.6, 1, .4]])
            steps.push({ shape: 'line', points: arc([0, 0], to, jitter), stroke: `rgba(214, 190, 255, ${(alpha * arcs).toFixed(2)})`, line_width: width, blend: 'add' });
        if (bloom > 0) steps.push({ shape: 'glow', x: to[0], y: to[1], radius: 26, color: '#e6d8ff', alpha: .8 * bloom });
        f.look.set('components', readComponents([{ name: 'flit', layers: [{ layer: 0, solid: false, steps }] }]));
    }
    engine.registerSystem('preview_moves', {
        afterPhysics(context, seconds) {
            for (const f of [...fx]) {
                // (at her waist, above the floor she stands on: a raised floor would hide a trail drawn at the ground)
                f.look ??= engine.createEntity({ template: 'engine:decoration', position: f.from, elevation: (entity.world_elevation ?? 0) + WAIST, render_shape: { shape_type: 'circle', radius: f.reach }, look: { layer: 5 } });
                f.age += seconds;
                if (f.age >= GHOST || f.look.destroyed) { if (!f.look.destroyed) f.look.destroy(); fx.splice(fx.indexOf(f), 1); continue; }
                // (while the arcs crackle they are redrawn every 0.05 s; after, only as the ghost fades)
                if ((f.crackle -= seconds) <= 0) { f.crackle = f.age < ARCS ? CRACKLE : .1; draw(f); }
            }
        },
        levelLeaving() { for (const f of fx) if (f.look && !f.look.destroyed) f.look.destroy(); fx.length = 0; }
    });
    return moves;
}
