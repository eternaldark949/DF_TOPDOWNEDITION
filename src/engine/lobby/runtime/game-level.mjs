// ===== LV1 LOBBY =====
/** Content/lifecycle contract. A level never owns a world, clock or collision solver. */
export class gameLevel {
    constructor({ level_id } = {}) {
        if (typeof level_id !== 'string' || !level_id.trim()) throw new TypeError('A level requires level_id');
        Object.defineProperty(this, 'level_id', { value: level_id, enumerable: true });
    }
    // Preparation may be asynchronous. Its context contains assets, not a live world.
    prepare({ assets }, options) { return options; }
    enter(context, prepared) {}
    beforePhysics(context, seconds) {}
    afterPhysics(context, seconds) {}
    /** Once a frame, after however many steps it took (`steps`): work that need not run every step. */
    afterSteps(context, steps) {}
    /** What the loop's drawLooks is given this frame (render.drawLooks options, such as `covers` at night). */
    lookOptions(context, blend) { return {}; }
    render(context, blend, frame) {}
    leave(context) {}
    disposePrepared(prepared) {}
}
