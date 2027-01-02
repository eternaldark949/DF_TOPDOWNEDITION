// MACHINES: placed things that move by themselves (Biggs' Ferris wheel). A thing's template says so in its data, `machine`:
//   skeleton  the `skeleton` resource its components' joints belong to
//   clips     the `clip_set` resource with its movements
//   clip      the clip it plays, over and over
//   reach     world units from its middle to its farthest moving part: it runs while any of it can be seen
// Which are near is the world's grid's answer, asked `every` seconds; one coming near is given its rig, set where the
// clip would be had it run all along, and out of sight it rests like every rig.
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

/** Checks one thing's `machine` block; answers it, or throws naming `where`. */
export function readMachine(block, where = 'machine') {
    const ok = block && typeof block === 'object' && Object.keys(block).every(k => ['skeleton', 'clips', 'clip', 'reach'].includes(k))
        && ['skeleton', 'clips', 'clip'].every(k => typeof block[k] === 'string' && block[k]) && Number.isFinite(block.reach) && block.reach >= 0;
    if (!ok) throw new TypeError(`${where} is {skeleton, clips: resource ids, clip: a clip id, reach: world units >= 0}`);
    return block;
}

/** `machines({engine, margin, every})`: registers the system `machines`. `margin` is how far outside the view one is set going. */
export function machines({ engine, margin = 1200, every = .5 }) {
    const physics = engine.basement.physics, assets = engine.directory.assets, checked = new WeakSet(), found = [];
    let wait = 0;
    function start(thing) {
        checked.add(thing);
        const raw = thing.get('machine'); if (!raw) return;
        const block = readMachine(raw, `${thing.template_id ?? 'thing'}.machine`);
        if (physics.rigs.getRig(thing)) return;   // (it came back from a save with its rig, still running)
        const { kind, ...definition } = assets.getResource(block.skeleton), { clips } = assets.getResource(block.clips);
        const rig = physics.rigs.createRig(thing, { definition, clips, reach: block.reach }).play(block.clip);
        rig.seek(engine.lobby.played % clips.find(c => c.clip_id === block.clip).duration);
    }
    engine.registerSystem('machines', {
        levelLeaving() { wait = 0; },
        afterPhysics(context, seconds) {
            if ((wait -= seconds) > 0 || !engine.basement.camera) return;
            wait = every;
            const bounds = engine.basement.camera.getVisibleBounds({ margin });
            physics.queryEntitiesInBounds({ bounds, include_groups: BODY_GROUP.STATIC, sort_by: 'none' }, found);
            for (const { entity } of found) if (entity && !entity.destroyed && !checked.has(entity)) start(entity);
            found.length = 0;
        }
    });
}
