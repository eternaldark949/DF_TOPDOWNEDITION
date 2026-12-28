// People fade in and out of sight: someone made in view of an open map comes up from nothing; someone let go in view
// walks on as a ghost until gone; out of view, or while a map opens or closes, both happen at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { dancing } from '../dancing.mjs';
import { people } from '../people.mjs';
import { fading, whole } from '../fading.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['libraries/people', 'libraries/emotes', 'libraries/crew', 'libraries/dances', 'libraries/wardrobe', 'libraries/cosmetics', 'libraries/time'].map(read);

async function world() {
    const registry = createEngineRegistry({ libraries: LIBRARIES });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    for (const id of ['room', 'street']) engine.registerLevel(id, class extends gameLevel {});
    engine.basement.camera.getVisibleBounds = () => ({ left: 0, top: 0, right: 800, bottom: 600 });
    const fades = fading({ engine, seconds: registry.getResource('people:settings').fade });
    const folk = people({ engine, dances: dancing({ engine }) });
    await engine.loadLevel('room'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, fades, folk, run };
}
const shown = actor => actor.entity.get('look').opacity ?? 1;

test('someone who arrives in view fades in, and their look is left as it was made', async () => {
    const { engine, folk, run } = await world();
    const early = folk.extra([100, 100]); assert.equal(shown(early), 1, 'there as the map opens: whole');
    run(.5);
    const a = folk.extra([300, 300]); assert.equal(shown(a), 0);
    run(.25); assert.ok(shown(a) > .4 && shown(a) < .6, `half way: ${shown(a)}`);
    run(.3); assert.equal(a.entity.get('look').opacity, undefined);
    assert.equal(shown(folk.extra([2000, 300])), 1, 'out of view: at once');
    const out = folk.extra([300, 400]); whole(engine, out.entity); assert.equal(shown(out), 1, 'one who was there all along');
});

test('someone let go in view is no actor at once, walks on as a ghost while they fade, then is gone', async () => {
    const { engine, fades, folk, run } = await world(); run(.5);
    const a = folk.extra([300, 300]); run(1);
    a.goTo([500, 300]); run(.4); const from = a.entity.position[0];
    folk.dismiss(a);
    assert.equal(folk.extras().length, 0); assert.equal(a.entity.destroyed, false);
    run(.25); assert.ok(shown(a) > .4 && shown(a) < .6); assert.ok(a.entity.position[0] > from + 5, 'still walking');
    const met = engine.basement.physics.peruseNearbyEntities(a.entity.position, { near_range: 30 }).map(h => h.entity ?? engine.basement.physics.elements.getEntityForBody(h.body));
    assert.ok(!met.includes(a.entity), 'no one finds them any more');
    run(.35); assert.equal(a.entity.destroyed, true); assert.equal(fades.people.length, 0);
    const far = folk.extra([2000, 300]); folk.dismiss(far); assert.equal(far.entity.destroyed, true, 'out of view: at once');
});

test('no one fading is carried to the next map', async () => {
    const { engine, fades, folk, run } = await world(); run(.5);
    const going = folk.extra([300, 300]), staying = folk.extra([400, 300]); run(1);
    folk.dismiss(going); run(.1);
    await engine.loadLevel('street');
    assert.ok(going.entity.destroyed && staying.entity.destroyed); assert.equal(fades.people.length, 0);
});
