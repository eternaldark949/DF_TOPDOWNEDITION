// SCORCHED EYES: what light does to whoever cannot bear it, for all to see. A demon the torch (torch.mjs) or a brazier's flare
// (flares.mjs) catches throws an arm over its eyes and reels, and as it burns embers and smoke come off its face, more
// the hotter it is, and smoke a moment after. Kept on the enemy as `eyes: {cover, heat}`: seconds its arm stays up, and how
// hot they are (0 to 1); its body shows the arm (preview enemies.mjs) and this the rest.
//
//   record `eye_scorch`   {reel, cool, smoke, embers, smoke_system, ember_system}: how fast it reels back (px/s), heat
//                         lost a second, and puffs and sparks a second at full heat
const TAU = Math.PI * 2;

/** `scorch({engine, record})` on the engine: `dazzle(enemy, seconds, from)` and `sear(enemy, heat)`. Registers the system `scorch`. */
export function scorch({ engine, record, random = Math.random }) {
    const { physics } = engine.basement, hot = new Set(), systems = {};
    for (const name of ['reel', 'cool', 'smoke', 'embers']) if (!(Number.isFinite(record?.[name]) && record[name] >= 0)) throw new TypeError(`eye_scorch.${name} is a number >= 0`);
    const eyesOf = enemy => { hot.add(enemy); return enemy.eyes ??= { cover: 0, heat: 0, owed: 0, smoked: 0 }; };
    const puff = (name, at, height) => { systems[name] ??= physics.createParticleSystem(engine.directory.assets.getResource(record[name])); physics.burstParticles(systems[name], 1, { at, height, turn: random() * TAU }); };
    engine.registerSystem('scorch', {
        afterPhysics(_context, seconds) {
            for (const enemy of hot) {
                const { entity, eyes } = enemy;
                if (entity.destroyed) { hot.delete(enemy); continue; }
                eyes.cover = Math.max(0, eyes.cover - seconds); eyes.heat = Math.max(0, eyes.heat - record.cool * seconds);
                if (eyes.cover <= 0 && eyes.heat <= 0) { hot.delete(enemy); continue; }
                if (eyes.heat <= 0 || engine.basement.camera?.pointInView?.(entity.position, { margin: 64 }) === false) continue;
                eyes.owed += record.embers * eyes.heat * seconds; eyes.smoked += record.smoke * eyes.heat * seconds;
                if (eyes.owed < 1 && eyes.smoked < 1) continue;
                const rig = physics.rigs?.getRig?.(entity), head = rig ? physics.rigs.getAnchor(entity, 'head') : { position: entity.position, height: 40 }, a = entity.rotation;
                const face = [head.position[0] + Math.cos(a) * 5, head.position[1] + Math.sin(a) * 5];
                for (; eyes.owed >= 1; eyes.owed--) puff('ember_system', face, head.height);
                for (; eyes.smoked >= 1; eyes.smoked--) puff('smoke_system', face, head.height + 4);
            }
        },
        levelLeaving() { hot.clear(); }
    });
    return {
        /** Its arm goes up for `seconds`, and it reels away from `from` ([x, y]). */
        dazzle(enemy, seconds, from = null) {
            const eyes = eyesOf(enemy), e = enemy.entity; eyes.cover = Math.max(eyes.cover, seconds);
            if (!from || enemy.kind.boss || !e.body) return;
            const a = Math.atan2(e.position[1] - from[1], e.position[0] - from[0]); e.body.setLinearVelocity([Math.cos(a) * record.reel, Math.sin(a) * record.reel]);
        },
        /** Its eyes burn, `heat` of the most they can (0 to 1), and its arm stays up while they do. */
        sear(enemy, heat) { const eyes = eyesOf(enemy); eyes.heat = Math.max(eyes.heat, heat); eyes.cover = Math.max(eyes.cover, .3); }
    };
}
