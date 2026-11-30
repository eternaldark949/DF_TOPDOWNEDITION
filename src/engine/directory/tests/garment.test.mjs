// ===== LV2 DIRECTORY =====
// The garment structure: what a humanoid wears, checked when its library is registered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngineRegistry, validateGarment, STRUCTURES } from '../index.mjs';

const part = { name: 'torso', joint: 'torso', layers: [{ layer: 0, height: '-30 cm', thickness: '52 cm', steps: [{ shape: 'ellipse', radius_x: 7, radius_y: 12, fill: '$top' }] }] };
const vest = { kind: 'garment', slot: 'top', components: [part], values: { top: '#604020' } };
const library = resources => ({ library_id: 'closet', resources });

test('a garment is a slot, its parts on rig joints, colour values and an optional chain', () => {
    assert.ok(STRUCTURES.garment);
    assert.equal(validateGarment(vest), vest, 'lengths may be written in cm');
    assert.ok(validateGarment({ ...vest, chain: { chain_id: 'tail', joints: ['a', 'b'], radius: 1 } }));
    const registry = createEngineRegistry({ libraries: [library({ vest })] });
    assert.equal(registry.getResource('closet:vest').components[0].layers[0].thickness, 26, 'registered in world units');
});

test('a malformed garment is refused when its library is registered', () => {
    const bad = {
        no_slot: { ...vest, slot: '' },
        no_parts: { ...vest, components: [] },
        loose_part: { ...vest, components: [{ ...part, joint: undefined }] },
        bad_layer: { ...vest, components: [{ ...part, layers: [] }] },
        twin_parts: { ...vest, components: [part, part] },
        not_a_colour: { ...vest, values: { top: 'vest' } },
        short_chain: { ...vest, chain: { chain_id: 'tail', joints: ['a'] } },
        extra_field: { ...vest, colour: '#fff' }
    };
    for (const [id, garment] of Object.entries(bad)) {
        assert.throws(() => validateGarment(garment, id), new RegExp(id), id);
        assert.throws(() => createEngineRegistry({ libraries: [library({ [id]: garment })] }), TypeError, id);
    }
});
