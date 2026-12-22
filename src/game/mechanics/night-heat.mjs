// NIGHT HEAT: in night vision the hostiles burn white-hot, as classic's silhouette-fx.js drew them (draw.js set its
// `heat` to night vision's strength round the enemy loop; civilians and her crew were drawn plainly). Every living
// enemy's body, and what it holds, is drawn in the record's colour (a look's `heat`, the render system's) by night
// vision's strength times `amount`, with a white bloom round it (a look's `halo`) as strong. A fallen one goes back to
// its own colours. The numbers are a `night_heat` record (`combat:night_heat`):
//
//   color   the white-hot colour ('#rrggbb'); amount, how far toward it a body goes at full night vision (classic 0.9)
//   halo    {color, strength, radius}: the bloom round the body at full night vision (classic: a 10 px white blur)
//   step    night vision's strength is followed in steps of this (0.05: a body's look changes at most 20 times
//           as night vision comes in, not every frame)

const COLOR = /^#[0-9a-f]{6}$/i;
const FIELDS = ['kind', 'label', 'color', 'amount', 'halo', 'step'];

/** Checks a `night_heat` record and returns it. Unknown fields are refused. */
export function readNightHeat(record, where = 'night_heat') {
    if (!record || record.kind !== 'night_heat') throw new TypeError(`${where} is not a night_heat record`);
    for (const key of Object.keys(record)) if (!FIELDS.includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    if (!COLOR.test(record.color ?? '')) throw new TypeError(`${where}.color is '#rrggbb'`);
    if (!(record.amount >= 0 && record.amount <= 1)) throw new TypeError(`${where}.amount is from 0 to 1`);
    if (!(record.step > 0 && record.step <= 1)) throw new TypeError(`${where}.step is above 0, at most 1`);
    const h = record.halo;
    if (!h || !COLOR.test(h.color ?? '') || !(h.strength >= 0) || !(h.radius > 0)) throw new TypeError(`${where}.halo is {color, strength, radius}`);
    return record;
}

/**
 * Night heat on `engine` for `forces` (enemyForces). `intensity()` is night vision's strength now (0 to 1). An enemy's
 * body may say which entities it is drawn as (`body.heated()`: its body and what it holds); else its entity.
 * Registers the system `night_heat`. Returns `{level}`: the strength it last drew the hostiles at.
 */
export function nightHeat({ engine, forces, intensity, record = 'combat:night_heat' }) {
    const H = readNightHeat(engine.directory.assets.getResource(record), record);
    const shown = new Map();   // entity -> {k: the strength its look is drawn at, halo: its own halo, given back after}
    let level = 0;
    const paint = (entity, k) => {
        const was = shown.get(entity);
        if (entity.destroyed) { shown.delete(entity); return; }
        if ((was?.k ?? 0) === k) return;
        const { heat, halo, ...look } = entity.get('look') ?? {}, own = was ? was.halo : halo;
        if (k > 0) {
            entity.set('look', { ...look, heat: { color: H.color, amount: +(H.amount * k).toFixed(3) }, halo: { ...H.halo, strength: +(H.halo.strength * k).toFixed(3) } });
            shown.set(entity, { k, halo: own });
        } else { entity.set('look', own === undefined ? look : { ...look, halo: own }); shown.delete(entity); }
    };
    engine.registerSystem('night_heat', {
        afterPhysics() {
            level = Math.round(Math.min(1, Math.max(0, intensity() || 0)) / H.step) * H.step;
            level = +level.toFixed(3);
            const seen = new Set();
            for (const enemy of forces.list()) {
                const living = enemy.brain?.state !== 'dead' && engine.damage.alive(enemy.entity);
                for (const entity of enemy.body?.heated?.() ?? [enemy.entity]) { seen.add(entity); paint(entity, living ? level : 0); }
            }
            for (const entity of [...shown.keys()]) if (!seen.has(entity)) paint(entity, 0);   // (gone from the forces: a gun dropped, a body taken away)
        },
        levelLeaving() { shown.clear(); }
    });
    return { get level() { return level; } };
}
