// ENEMY WEAR: what an enemy wears, from its record's `dress` (classic's looks: the gangers' pink cuts, hair, caps,
// shades and gold; the hunters' hooded coats; the Demoness's horns, wings and gown). A `dress` is
//
//   bodies  [{body, builds?}]: one is picked (a body template id, `engine:body_male`), then one of its `builds` (a
//           build template id, or null for none). Left out: the template's own body.
//   height  [low, high]: a height picked between them (1 her size). Left out: 1.
//   wear    [{share?, garments, values?}]: each slot is worn with chance `share` (0 to 1, default 1): one of its
//           `garments` (a garment id, or `{garment, body}` worn only on that body), coloured by one of its `values`
//           sets. Only the main colours need giving: a garment's shades (a hair's sheen and highlights, a top's seam,
//           a shoe's sheen) are worked out from them (`withShades`).
//
// `enemyDress(dress, random)` picks one enemy's `{body, build, height, wear}`, for makePerson's record.

const SHADES = {
    hair: { hair_sheen: [43, 34, 51], hair_tie: [20, 12, 28], hair_dark: -127, hair_shade: -76, hair_deep: -45, hair_mid: 28, hair_lift: 50, hair_shine: 60 },
    top: { top_seam: [30, 25, 36] }, bottom: { bottom_seam: [31, 27, 33] }, shoes: { shoes_sheen: [63, 54, 67] }
};
const DARK = 0x30;   // a hair this dark (its brightest channel under it) has its highlights lifted further, as the catalog's wigs do
const DARK_LIFT = 1.6, LIFTED = ['hair_mid', 'hair_lift', 'hair_shine'];

const hex = color => {
    const m = /^#([0-9a-f]{6})$/i.exec(color ?? ''); if (!m) return null;
    const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255];
};
const toHex = rgb => '#' + rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('');

/** `values` with each main colour's shades filled in where they are missing (a given shade is kept). */
export function withShades(values) {
    const out = { ...values };
    for (const [main, shades] of Object.entries(SHADES)) {
        const rgb = hex(values[main]); if (!rgb) continue;
        const dark = main === 'hair' && Math.max(...rgb) < DARK;
        for (const [name, by] of Object.entries(shades)) {
            if (out[name] !== undefined) continue;
            const step = Array.isArray(by) ? by : [by, by, by], lift = dark && LIFTED.includes(name) ? DARK_LIFT : 1;
            out[name] = toHex(rgb.map((c, i) => c + step[i] * lift));
        }
    }
    return out;
}

const share = (value, where) => { if (!(Number.isFinite(value) && value >= 0 && value <= 1)) throw new TypeError(`${where} is a chance from 0 to 1`); };
const id = (value, where) => { if (typeof value !== 'string' || !value.includes(':')) throw new TypeError(`${where} is a template id`); };

/** Checks a `dress` record and returns it. Unknown fields are refused. */
export function readEnemyDress(dress, where = 'dress') {
    if (!dress || typeof dress !== 'object' || Array.isArray(dress)) throw new TypeError(`${where} is {bodies?, height?, wear}`);
    for (const key of Object.keys(dress)) if (!['bodies', 'height', 'wear'].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    const { bodies, height, wear } = dress;
    if (bodies !== undefined) {
        if (!Array.isArray(bodies) || !bodies.length) throw new TypeError(`${where}.bodies is a list of {body, builds?}`);
        bodies.forEach((b, i) => {
            id(b?.body, `${where}.bodies[${i}].body`);
            if (b.builds !== undefined && !(Array.isArray(b.builds) && b.builds.length)) throw new TypeError(`${where}.bodies[${i}].builds is a list of build ids (or null)`);
            for (const build of b.builds ?? []) if (build !== null) id(build, `${where}.bodies[${i}].builds`);
        });
    }
    if (height !== undefined && !(Array.isArray(height) && height.length === 2 && height.every(h => Number.isFinite(h) && h > 0) && height[0] <= height[1])) throw new TypeError(`${where}.height is [low, high], both above 0`);
    if (!Array.isArray(wear)) throw new TypeError(`${where}.wear is a list of slots`);
    wear.forEach((slot, i) => {
        const at = `${where}.wear[${i}]`;
        if (!slot || typeof slot !== 'object') throw new TypeError(`${at} is {share?, garments, values?}`);
        for (const key of Object.keys(slot)) if (!['share', 'garments', 'values'].includes(key)) throw new TypeError(`Unknown ${at} field: ${key}`);
        if (slot.share !== undefined) share(slot.share, `${at}.share`);
        if (!Array.isArray(slot.garments) || !slot.garments.length) throw new TypeError(`${at}.garments is a list of garment ids`);
        for (const g of slot.garments) { if (typeof g === 'string') id(g, `${at}.garments`); else { id(g?.garment, `${at}.garments`); id(g.body, `${at}.garments body`); } }
        if (slot.values !== undefined && !(Array.isArray(slot.values) && slot.values.length && slot.values.every(v => v && typeof v === 'object' && !Array.isArray(v)))) throw new TypeError(`${at}.values is a list of value sets`);
    });
    return dress;
}

/** One enemy's `{body, build, height, wear: [{garment, values}]}` from its `dress`. */
export function enemyDress(dress, random = Math.random) {
    const pick = list => list[Math.floor(random() * list.length) % list.length];
    const chosen = dress.bodies ? pick(dress.bodies) : null;
    const body = chosen?.body ?? null, build = chosen?.builds ? pick(chosen.builds) : null;
    const height = dress.height ? dress.height[0] + random() * (dress.height[1] - dress.height[0]) : 1;
    const wear = [];
    for (const slot of dress.wear) {
        if (slot.share !== undefined && !(random() < slot.share)) continue;
        const fits = slot.garments.filter(g => typeof g === 'string' || g.body === body);
        if (!fits.length) continue;
        const g = pick(fits), values = slot.values ? pick(slot.values) : {};
        wear.push({ garment: typeof g === 'string' ? g : g.garment, values: withShades(values) });
    }
    return { body, build, height: +height.toFixed(3), wear };
}
