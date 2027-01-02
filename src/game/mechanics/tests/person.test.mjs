// Every person is made one way (person.mjs): no game or preview file makes a humanoid of its own; the player is the
// cast's player record; a record's skin, colours and garments reach the body it makes, a crew member's from the crew.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { makePerson, castRecord } from '../person.mjs';

const root = new URL('../../../../', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(`src/game/data/${path}.json`, root), 'utf8'));

test('no game or preview code makes a humanoid but person.mjs', () => {
    const files = [...readdirSync(new URL('src/game/mechanics/', root)).map(f => 'src/game/mechanics/' + f), ...readdirSync(new URL('tools/preview/', root)).map(f => 'tools/preview/' + f)]
        .filter(f => f.endsWith('.mjs') && !f.endsWith('/person.mjs'));
    for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /new humanoid\(/, `${f} makes a humanoid of its own: use makePerson`);
});

test('the player is the cast record the people settings name, and a record dresses the body it makes', () => {
    const registry = createEngineRegistry({ libraries: ['libraries/people', 'libraries/crew', 'libraries/wardrobe'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const S = registry.getResource('people:settings'), her = castRecord(registry, S.player);
    const body = makePerson(engine, { template: S.template, at: [10, 20], face: 1, name: 'walker', record: her });
    const look = body.entity.get('look');
    assert.deepEqual(body.entity.position, [10, 20]);
    for (const [k, v] of Object.entries(her.values)) assert.equal(look.values[k], v);
    const max = castRecord(registry, 'max'), member = registry.getResource('crew:crew').members.max;
    assert.equal(max.name, 'Max'); assert.equal(max.skin, member.skin);
    const crewBody = makePerson(engine, { template: S.template, record: max });
    assert.equal(crewBody.entity.get('look').values.skin, member.skin);
    assert.throws(() => castRecord(registry, 'nobody'), /No one in the cast/);
});
