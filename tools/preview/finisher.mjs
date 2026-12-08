// The preview's finisher: the game's finisher.mjs on the walker, and what it looks like. The camera glides to the
// body and closes in while time is slow, then glides to her and closes in further, then eases home (classic's finCam);
// as the beat turns to her, the kill's glitter bursts from the body in the colour of her weapon and settles as flecks.
// Her gun's twirl is not drawn yet. Settings → Finisher picks full, subtle or off.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { finisher } from '../../src/game/mechanics/finisher.mjs';

const GLITTER = 1.6, FLECKS = 26, SUBTLE_FLECKS = 14, WAIST = 20;

export function previewFinisher(engine, { entity, forces, moves, weapons }) {
    const { camera } = engine.basement, ui = engine.ui;
    const fin = finisher({ engine, entity, forces, moves, weapon: () => ui.getValue('preview_weapon'), setting: () => ui.getValue('options.finisher') ?? 'full' });
    weapons.whenFired(() => fin.cut());
    const cam = { dx: 0, dy: 0, z: 1, active: false };
    let base = null, last = null;
    const bursts = [];
    fin.on('burst', ({ at }) => {
        const view = fin.view(), n = view?.subtle ? SUBTLE_FLECKS : FLECKS, color = weapons.color ?? '#e9dcff', flecks = [];
        for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 50 + Math.random() * 110; flecks.push({ a, v, spin: Math.random() * 6.28, size: 1.2 + Math.random() * 1.6 }); }
        bursts.push({ at: [...at], color, flecks, age: 0, look: null });
    });

    function glitter(b) {
        // (flecks fly out, slow as they go, and settle, twinkling: a decoration over the floor she stands on)
        b.look ??= engine.createEntity({ template: 'engine:decoration', position: b.at, elevation: (entity.world_elevation ?? 0) + WAIST, render_shape: { shape_type: 'circle', radius: 120 }, look: { layer: 6 } });
        const k = b.age / GLITTER, steps = [];
        for (const f of b.flecks) {
            const d = f.v * (1 - Math.exp(-b.age * 3)) / 3, x = Math.cos(f.a) * d, y = Math.sin(f.a) * d - 18 * Math.min(1, b.age * 2);
            const twinkle = .55 + .45 * Math.sin(f.spin + b.age * 14), alpha = Math.max(0, (1 - k) * twinkle);
            steps.push({ shape: 'ellipse', x, y, radius_x: f.size, radius_y: f.size * .6, rotation: f.spin + b.age * 5, fill: b.color, alpha: +alpha.toFixed(2) });
        }
        steps.push({ shape: 'glow', x: 0, y: 0, radius: 34, color: b.color, alpha: +(.5 * Math.max(0, 1 - k * 2)).toFixed(2) });
        b.look.set('components', readComponents([{ name: 'glitter', layers: [{ layer: 0, solid: false, steps }] }]));
    }

    engine.registerSystem('preview_finisher', {
        afterPhysics(context, seconds) {
            // (the camera and the glitter keep real time, as classic's beats did: a slowed step is longer in it)
            const now = performance.now(), real = last === null ? seconds : Math.min(.1, (now - last) / 1000); last = now;
            const view = fin.view();
            if (view && !view.subtle) {
                if (!cam.active) { cam.active = true; base = camera.getView().zoom; }
                const tx = view.on === 'body' ? view.at[0] - entity.position[0] : 0, ty = view.on === 'body' ? view.at[1] - entity.position[1] : 0;
                const k = 1 - Math.exp(-real / (view.on === 'body' ? .15 : .22));
                cam.dx += (tx - cam.dx) * k; cam.dy += (ty - cam.dy) * k; cam.z += (view.zoom - cam.z) * k;
            } else if (cam.active) {
                const k = 1 - Math.exp(-real / .16);
                cam.dx -= cam.dx * k; cam.dy -= cam.dy * k; cam.z += (1 - cam.z) * k;
            }
            if (cam.active) {
                const home = !view && Math.abs(cam.dx) < .5 && Math.abs(cam.dy) < .5 && Math.abs(cam.z - 1) < .003;
                if (home) { cam.active = false; cam.dx = cam.dy = 0; cam.z = 1; }
                camera.follow(entity, home ? { smoothing: .12, snap: false } : { offset: [cam.dx, cam.dy], smoothing: .02, snap: false });
                camera.setView({ zoom: base * cam.z });
            }
            for (const b of [...bursts]) {
                b.age += real;
                if (b.age >= GLITTER) { b.look?.destroy(); bursts.splice(bursts.indexOf(b), 1); continue; }
                glitter(b);
            }
        },
        levelLeaving() { for (const b of bursts) b.look?.destroy(); bursts.length = 0; cam.active = false; cam.dx = cam.dy = 0; cam.z = 1; }
    });
    return fin;
}
