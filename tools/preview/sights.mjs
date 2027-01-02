// The preview's sights: the game's night vision, scope and quick draw (sights.mjs, quick-draw.mjs) on the walker, and
// how the scope looks: the world under a violet-black veil but for a soft lane about her width along her line of fire,
// out to where the shot would land, with a hairline down it (red while it sways, warm once steady), the camera leaning
// down the line, and a thin arc round her for the focus left. V toggles night vision, X raises a sniper's scope, Z arms
// a quick draw (F is its release; Z again leaves it).
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { nightVision, scope } from '../../src/game/mechanics/sights.mjs';
import { quickDraw } from '../../src/game/mechanics/quick-draw.mjs';

const VIEW_REACH = 2400, WAIST = 20;
const HOLD_QUICK = .5;   // s: classic's hold on the holster button that arms a quick draw

export function previewSights(engine, { entity, weapons, notify, has }) {
    const { controls, camera } = engine.basement;
    const nv = nightVision({ engine, has });
    nv.on('night_vision', ({ on }) => notify?.(on ? 'NIGHT VISION: ON' : 'NIGHT VISION: OFF'));
    const aiming = () => weapons.aimDirection().some(Boolean);
    let held = 0, holdArmed = false;
    const sight = scope({ engine, entity, scoping: () => weapons.sniper && (controls.active('scope') || aiming()), shot: () => weapons.shot() });
    const quick = weapons.quickDrawWith(hands => quickDraw({ engine, ...hands }));
    quick.on('armed', () => notify?.('QUICK DRAW: PRESS F TO DRAW AND FIRE'));
    quick.on('recovering', () => notify?.('QUICK DRAW: RECOVERING'));
    let veil = null, drawn = false, lean = [0, 0];

    // (the veil, in the lane's own frame: four quads round the lane, above and below it, behind her and past where
    // the shot lands; a softer, wider pass and a narrower one give the lane its feather)
    function laneSteps(v) {
        const steps = [], R = VIEW_REACH, c = Math.cos(v.angle), s = Math.sin(v.angle), at = (x, y) => [v.from[0] - entity.position[0] + c * x - s * y, v.from[1] - entity.position[1] + s * x + c * y];
        const quad = (x0, y0, x1, y1) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
        // (the two passes lay the veil's full darkness outside the lane, and a share of it on the feather)
        for (const [half, share] of [[v.width * .9, .62], [v.width * .5, .5]]) {
            const end = v.far + 40, fill = `rgba(${v.veil_color}, ${(v.veil * v.k * share).toFixed(3)})`;
            for (const points of [quad(-R, -R, R, -half), quad(-R, half, R, R), quad(-R, -half, 0, half), quad(end, -half, R, half)]) steps.push({ shape: 'polygon', points, fill });
        }
        steps.push({ shape: 'line', points: [at(4, 0), at(v.far, 0)], stroke: v.steady >= 1 ? '#ffd9a0' : '#ff6a7a', line_width: .8, alpha: +((.35 + .35 * v.steady) * v.k).toFixed(2) });
        // the focus arc: lavender, draining clockwise; red when nearly gone
        if (v.focus < .999 || v.slowed) {
            const ring = n => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * 2 * v.focus * i / n; return [Math.cos(a) * 27, Math.sin(a) * 27]; });
            steps.push({ shape: 'ellipse', x: 0, y: 0, radius_x: 27, radius_y: 27, stroke: `rgba(202, 176, 250, ${(.16 * v.k).toFixed(2)})`, line_width: 2 });
            if (v.focus > .01) steps.push({ shape: 'line', points: ring(Math.max(4, Math.ceil(48 * v.focus))), stroke: v.focus < .25 ? `rgba(255, 138, 146, ${(.85 * v.k).toFixed(2)})` : `rgba(241, 232, 254, ${(.75 * v.k).toFixed(2)})`, line_width: 2, line_cap: 'round' });
        }
        return steps;
    }

    engine.registerSystem('preview_sights', {
        beforePhysics(_context, seconds) {
            if (controls.justActivated('night_vision')) nv.toggle();
            // Touch's holster button, as classic's: a tap puts the weapon away or draws it (or, in a quick draw, goes back
            // to drawn fire); held HOLD_QUICK seconds with a gun it arms a quick draw.
            if (controls.active('touch_holster')) {
                held += seconds;
                if (!holdArmed && held >= HOLD_QUICK && weapons.gun && !quick.armed) { holdArmed = true; quick.arm(); }
            } else if (held > 0) {
                if (!holdArmed) quick.armed ? quick.cancel() : weapons.toggleHolster();
                held = 0; holdArmed = false;
            }
            if (controls.justActivated('quick_draw')) quick.armed ? quick.cancel() : weapons.gun ? quick.arm() : notify?.('QUICK DRAW NEEDS A GUN');
        },
        afterPhysics() {
            const v = sight.view();
            if (v) {
                veil ??= engine.createEntity({ template: 'engine:decoration', position: entity.position, elevation: (entity.world_elevation ?? 0) + WAIST, render_shape: { shape_type: 'circle', radius: VIEW_REACH * 1.5 }, look: { layer: 9 } });
                engine.basement.physics.updateBody(veil, { position: entity.position, rotation: 0 });
                veil.set('components', readComponents([{ name: 'scope', layers: [{ layer: 0, solid: false, steps: laneSteps(v) }] }]));
                drawn = true;
            } else if (drawn) { veil.set('components', readComponents([])); drawn = false; }
            // the camera leans down the line, as a share of the half view
            const half = Math.min(camera.viewport.width, camera.viewport.height) / 2 / camera.getView().zoom, next = v ? [Math.cos(v.angle) * half * v.lean, Math.sin(v.angle) * half * v.lean] : [0, 0];
            if (Math.abs(next[0] - lean[0]) + Math.abs(next[1] - lean[1]) > .5 || (!v && (lean[0] || lean[1]))) {
                lean = Math.hypot(...next) < .5 ? [0, 0] : next;
                camera.follow(entity, { offset: lean, smoothing: .12, snap: false });
            }
        },
        levelLeaving() { if (veil && !veil.destroyed) veil.destroy(); veil = null; drawn = false; lean = [0, 0]; held = 0; holdArmed = false; }
    });
    return { nv, sight, quick };
}
