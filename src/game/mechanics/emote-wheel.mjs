// THE EMOTE WHEEL: classic's emote stick (engine/events.js, `emoteJoystick`), which takes the fire stick's place while her
// weapon is put away: drag out to a face, let go, and she makes it. Her dances sit in a second ring round the faces, so
// one drag picks either: a short one a face, a long one a dance. An `emote_wheel` record lays the rings out:
//
//   dead    how far (px) the thumb goes from the middle before it picks anything: let go inside it, nothing happens
//   reach   how far past the outermost ring a pick still holds; beyond it, let go to change your mind
//   rings   `{of ('emotes' or 'dances'), radius, from, to}`: its entries spread evenly between two angles (degrees,
//           0 to the right and 90 straight up), in the order the emotes and the dances are listed; or `angles`, one each
//
// Numbers only: the page draws it and follows the thumb (tools/preview/emote-wheel.mjs).

/** Checks an `emote_wheel` record and returns it. */
export function readEmoteWheel(record, where = 'emote_wheel') {
    if (!record || record.kind !== 'emote_wheel') throw new TypeError(`${where} is not an emote_wheel record`);
    for (const name of ['dead', 'reach']) if (!(Number.isFinite(record[name]) && record[name] > 0)) throw new TypeError(`${where}.${name} is a number above 0`);
    if (!Array.isArray(record.rings) || !record.rings.length) throw new TypeError(`${where}.rings lists its rings`);
    for (const [i, ring] of record.rings.entries()) {
        if (!['emotes', 'dances'].includes(ring.of)) throw new TypeError(`${where}.rings[${i}].of is 'emotes' or 'dances'`);
        if (!(Number.isFinite(ring.radius) && ring.radius > record.dead)) throw new TypeError(`${where}.rings[${i}].radius is a number past dead`);
        if (ring.angles) { if (!Array.isArray(ring.angles) || !ring.angles.every(Number.isFinite)) throw new TypeError(`${where}.rings[${i}].angles is angles in degrees`); }
        else for (const name of ['from', 'to']) if (!Number.isFinite(ring[name])) throw new TypeError(`${where}.rings[${i}].${name} is an angle in degrees`);
    }
    return record;
}

/** The wheel's slots: `{of, id, label, path, at: [x, y]}`, `at` in px from the middle (y down). `lists` is `{emotes, dances}`. */
export function wheelSlots(record, lists) {
    return record.rings.flatMap(({ of, radius, from, to, angles }) => lists[of].map(({ id, label, path }, i, all) => {
        if (angles && angles.length !== all.length) throw new TypeError(`The wheel has ${angles.length} places for ${all.length} ${of}`);
        const a = (angles ? angles[i] : all.length > 1 ? from + (to - from) * i / (all.length - 1) : (from + to) / 2) * Math.PI / 180;
        return { of, id, label, path, at: [Math.cos(a) * radius, -Math.sin(a) * radius] };
    }));
}

/** The slot a thumb at `x`, `y` (px from the middle) picks: the nearest one, or null near the middle or far outside. */
export function pickSlot(record, slots, x, y) {
    const far = Math.hypot(x, y);
    if (far < record.dead || !slots.length || far > Math.max(...record.rings.map(r => r.radius)) + record.reach) return null;
    let best = null, distance = record.reach;   // (never one on the wheel's empty side)
    for (const slot of slots) { const d = Math.hypot(slot.at[0] - x, slot.at[1] - y); if (d <= distance) { best = slot; distance = d; } }
    return best;
}
