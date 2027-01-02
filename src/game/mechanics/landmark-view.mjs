// The camera draws back near a landmark. City buildings stand 2.5 times classic's size, so at the player's zoom a big
// one and its sign do not fit a phone's screen. A building says how in its template's data, `camera_out`:
//   zoom   the share of the player's zoom kept at its closest (0.6: the view 1 / 0.6 as wide)
//   reach  world units from the building's middle within which the camera is all the way out
//   fade   world units past `reach` over which it comes back in (0 by the edge of `fade`)
// The nearest pull wins. Which buildings are near is the world's grid's answer (static bodies within the widest
// reach + fade), asked `every` seconds; the zoom itself eases toward its target each step at `ease` a second.
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

/** Checks one building's `camera_out` block; answers it, or throws naming `where`. */
export function readCameraOut(block, where = 'camera_out') {
    const ok = block && typeof block === 'object' && Object.keys(block).every(k => ['zoom', 'reach', 'fade'].includes(k))
        && Number.isFinite(block.zoom) && block.zoom > 0 && block.zoom <= 1
        && Number.isFinite(block.reach) && block.reach >= 0 && Number.isFinite(block.fade) && block.fade >= 0;
    if (!ok) throw new TypeError(`${where} is {zoom: 0 < share <= 1, reach: world units >= 0, fade: world units >= 0}`);
    return block;
}

/** How much of `block`'s pull reaches a point `distance` from the building's middle: 1 within `reach`, 0 past `reach + fade`, smooth between. */
export function pullAt(block, distance) {
    if (distance <= block.reach) return 1;
    if (distance >= block.reach + block.fade || block.fade <= 0) return 0;
    const t = 1 - (distance - block.reach) / block.fade;
    return t * t * (3 - 2 * t);
}

/**
 * `landmarkView({engine, entity, range, every, ease})`: `update(seconds, at?)` once a step (at her, or the car she
 * drives); `zoom` is the share of the player's zoom to keep now (1 away from every landmark). `range` bounds the grid
 * query and must cover the widest `reach + fade` in use.
 */
export function landmarkView({ engine, entity, range = 3000, every = .25, ease = 1.6 }) {
    const physics = engine.basement.physics, checked = new WeakMap();
    const state = { zoom: 1, target: 1, wait: 0 };
    const blockOf = thing => {
        if (checked.has(thing)) return checked.get(thing);
        const raw = thing.get?.('camera_out'), block = raw ? readCameraOut(raw, `${thing.template_id ?? 'building'}.camera_out`) : null;
        checked.set(thing, block); return block;
    };
    function target(at) {
        let least = 1;
        for (const hit of physics.peruseNearbyEntities(at, { near_range: range, include_groups: BODY_GROUP.STATIC, sort_by: 'none' })) {
            const thing = hit.entity, block = thing && blockOf(thing); if (!block) continue;
            least = Math.min(least, 1 - (1 - block.zoom) * pullAt(block, hit.distance));
        }
        return least;
    }
    return {
        get zoom() { return state.zoom; },
        update(seconds, at = entity.position) {
            if ((state.wait -= seconds) <= 0) { state.wait = every; state.target = target(at); }
            state.zoom += (state.target - state.zoom) * Math.min(1, seconds * ease);
            if (Math.abs(state.target - state.zoom) < 5e-4) state.zoom = state.target;
            return state.zoom;
        },
        /** Back to 1 at once (a new map). */
        reset() { state.zoom = state.target = 1; state.wait = 0; }
    };
}
