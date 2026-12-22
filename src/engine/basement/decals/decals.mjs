// ===== LV0 BASEMENT =====
// DECALS: marks left on the world that fade, after classic's DecalSystem (skid marks, blood, debris), each one a
// still decoration in the physics world (so the spatial grid culls and finds it like anything else) drawn from
// drawing steps. Each mark lives `seconds` on the game's clock and fades out over the last part of it; past `max`
// marks the oldest goes first. It decides nothing about what leaves a mark: the game adds them.
//
//   decals.add({ position: at, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: 4, radius_y: 3, fill: 'rgb(110,6,8)' }] });
//   decals.add({ position: hit, elevation: 30, layer: 3, steps, seconds: 20 });   // a mark up on a wall

import { readComponents } from '../physics/index.mjs';

/** The defaults: how many marks stay at once, how long one lasts (s), the share of that before it starts to fade, its look layer. */
export const DECALS = Object.freeze({ max: 200, seconds: 30, fade_start: .7, layer: -40 });
const FADE_STEP = .05;   // the fade is redrawn when it has moved this far

export class decalSystem {
    #physics; #marks = []; #stats = { added: 0, evicted: 0 };
    max = DECALS.max;

    constructor({ physics, max = DECALS.max }) { this.#physics = physics; this.max = max; }

    /**
     * Leaves a mark at `position` (turned `rotation`, raised to `elevation`) drawn with `steps` (drawing steps in
     * its own space; a step's alpha is the fade, so put any see-through in its colours, or in a group's own steps, whose
     * alpha is a share of the group's), on look `layer`. It lasts
     * `seconds` and fades from `fade_start` of that. Returns its entity.
     */
    add({ position, rotation = 0, elevation = 0, layer = DECALS.layer, steps, seconds = DECALS.seconds, fade_start = DECALS.fade_start }) {
        if (!Array.isArray(position) || position.length !== 2 || !position.every(Number.isFinite)) throw new TypeError('A mark\'s position is [x, y]');
        if (!Array.isArray(steps) || !steps.length) throw new TypeError('A mark is drawn from steps');
        if (!(seconds > 0) || !(fade_start >= 0 && fade_start <= 1)) throw new TypeError('A mark lasts seconds > 0 and fades from a share 0..1');
        this.#forget();
        while (this.#marks.length >= this.max) { const old = this.#marks.shift(); if (!old.entity.destroyed) old.entity.destroy(); this.#stats.evicted++; }
        const components = readComponents([{ name: 'mark', layers: [{ layer: 0, height: 0, thickness: 1, solid: false, steps: steps.map(step => ({ ...step, alpha: '$fade' })) }] }]);
        const entity = this.#physics.createEntity({ kind: 'decoration', physics_type: 'static', collision_group: 0, collision_mask: 0, query_mask: 0,
            collision_shape: { shape_type: 'circle', radius: 4 }, position, rotation, elevation, components, look: { layer, values: { fade: 1 } } });
        this.#marks.push({ entity, age: 0, seconds, fade_start, fade: 1 });
        this.#stats.added++;
        return entity;
    }
    /** How many marks are down. */
    get count() { this.#forget(); return this.#marks.length; }
    /** Takes every mark away. */
    clear() { for (const { entity } of this.#marks) if (!entity.destroyed) entity.destroy(); this.#marks = []; }
    // marks a level took with it when it left
    #forget() { if (this.#marks.some(m => m.entity.destroyed)) this.#marks = this.#marks.filter(m => !m.entity.destroyed); }

    /** Each step on the game's clock: marks age, fade and go. */
    updateState(seconds) {
        let gone = false;
        for (const mark of this.#marks) {
            if (mark.entity.destroyed) { gone = true; continue; }
            mark.age += seconds;
            if (mark.age >= mark.seconds) { mark.entity.destroy(); gone = true; continue; }
            const from = mark.seconds * mark.fade_start, fade = mark.age <= from ? 1 : 1 - (mark.age - from) / (mark.seconds - from);
            if (Math.abs(fade - mark.fade) >= FADE_STEP) { mark.fade = fade; const look = mark.entity.get('look'); mark.entity.set('look', { ...look, values: { ...look.values, fade } }); }
        }
        if (gone) this.#forget();
        return this;
    }
    getStatistics() { return { ...this.#stats, marks: this.#marks.length }; }
}
