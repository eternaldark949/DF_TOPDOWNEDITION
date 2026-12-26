// ===== LV2 DIRECTORY =====
// The garment structure: what a humanoid wears, checked when its library is registered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngineRegistry, validateGarment, STRUCTURES } from '../index.mjs';

const part = { name: 'torso', joint: 'torso', layers: [{ layer: 0, height: '-30 cm', thickness: '52 cm', steps: [{ shape: 'ellipse', radius_x: 7, radius_y: 12, fill: '$top' }] }] };
const vest = { kind: 'garment', slot: 'top', components: [part], values: { top: '#604020' } };
const library = resources => ({ library_id: 'closet', resources });

const train = { name: 'train', points: [[-6, -4], [-6, 4], [-26, 0]], edges: [[0, 2], [1, 2]], anchors: [0, 1] };
test('a garment is a slot, its parts on rig joints, colour values, an optional chain, an optional cloth and the parts it hides', () => {
    assert.ok(STRUCTURES.garment);
    assert.equal(validateGarment(vest), vest, 'lengths may be written in cm');
    assert.ok(validateGarment({ ...vest, chain: { chain_id: 'tail', joints: ['a', 'b'], radius: 1 } }));
    assert.ok(validateGarment({ ...vest, cloth: { ...train, settle: 5, slack: true, damping: 4 } }));
    assert.ok(validateGarment({ ...vest, cloth: { ...train, joint: 'head', wiggle: { force: 400, rate: 5, phase: .9 }, fall: [-900, 0] } }));
    assert.ok(validateGarment({ ...vest, hides: ['crown'] }), 'hides names the parts it hides');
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
        extra_field: { ...vest, colour: '#fff' },
        unanchored_cloth: { ...vest, cloth: { ...train, anchors: [] } },
        loose_cloth_edge: { ...vest, cloth: { ...train, edges: [[0, 3]] } },
        odd_cloth_field: { ...vest, cloth: { ...train, gravity: 1 } },
        negative_settle: { ...vest, cloth: { ...train, settle: -1 } },
        nameless_joint: { ...vest, cloth: { ...train, joint: '' } },
        odd_wiggle: { ...vest, cloth: { ...train, wiggle: { force: 1, speed: 2 } } },
        backward_wiggle: { ...vest, cloth: { ...train, wiggle: { force: -1 } } },
        hides_a_word: { ...vest, hides: 'crown' },
        hides_nameless: { ...vest, hides: [''] },
        odd_fall: { ...vest, cloth: { ...train, fall: -900 } }
    };
    for (const [id, garment] of Object.entries(bad)) {
        assert.throws(() => validateGarment(garment, id), new RegExp(id), id);
        assert.throws(() => createEngineRegistry({ libraries: [library({ [id]: garment })] }), TypeError, id);
    }
});
