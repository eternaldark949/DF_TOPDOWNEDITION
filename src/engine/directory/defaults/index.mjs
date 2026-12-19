// ===== LV2 DIRECTORY =====
// DEFAULT LIBRARIES: the data the engine runs on with no game installed. `engine.json` holds the
// base entity kinds (entity, character, prop, static, trigger, decoration) and a default humanoid
// (skeleton, idle and walk clips, locomotion). A game registers its own libraries beside it, and
// its templates may extend `engine:` ones.
import engine from './engine.json' with { type: 'json' };
import { assetLibrary } from '../registry.mjs';
import { validateLibrary, validateRegistered } from '../structures.mjs';
import { sharesBase } from '../values.mjs';
import { readLengths } from '../../basement/units/index.mjs';

const deepFreeze = value => { if (value && typeof value === 'object') { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value); } return value; };

/** The engine's default library packets, validated and frozen. */
export const ENGINE_LIBRARIES = deepFreeze([validateLibrary(engine)]);

/** A registry holding the engine's defaults, then `libraries` in order, each validated as resolved (its `extends` and `use` filled in). */
export function createEngineRegistry({ libraries = [] } = {}) {
    const registry = new assetLibrary({ libraries: ENGINE_LIBRARIES });
    for (const library of libraries) {
        // (a record written whole is checked as written, before it is registered; one over a shared base once resolved)
        validateLibrary(readLengths(library), { skip: sharesBase });
        registry.registerLibrary(library);
        validateRegistered(registry, library.library_id, { only: local => sharesBase(library.resources[local]) });
    }
    return registry;
}
