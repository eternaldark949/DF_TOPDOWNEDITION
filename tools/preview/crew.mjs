// The preview's crew: the game's crew (src/game/mechanics/crew.mjs) with dressed humanoid bodies holding their guns
// in hand, drawn and aimed while they fight. Who they are and what they wear is the crew's data (crew.json).
import { carrier, humanoid } from '../../src/engine/penthouse/index.mjs';
import { crew } from '../../src/game/mechanics/crew.mjs';
import { handlingOf } from './weapons.mjs';

const KIT = 'weapons:carry';

export function previewCrew(engine, registry, { leader, drive, look, aura }) {
    const physics = engine.basement.physics;
    const clips = registry.getResource('wardrobe:preview_combat_clips').clips;
    function makeBody(member, at, rotation) {
        const M = member.M;
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: at, rotation, name: M.name, build: M.build ? 'engine:' + M.build : null,
            look: { ...look, lean: .35, values: { ...look.values, skin: M.skin } } });
        for (const { garment, values } of M.wear ?? []) person.wear(garment, { values });
        const rig = physics.rigs.getRig(person.entity);
        for (const clip of clips) rig.addClip(clip);
        const hands = new carrier(physics, person, { kit: KIT }), data = registry.getTemplate(M.weapon).data;
        const items = registry.getResource(KIT).places[data.holster].hands.map(() => engine.createEntity({ template: M.weapon }));
        hands.equip(items, handlingOf(data));
        let aim = null, idle = 99;   // (idle: seconds since they last aimed; the gun is put away after a while at peace)
        return {
            entity: person.entity,
            muzzle: () => hands.inHand ? items[0].toWorld(data.muzzle) : null,
            fired: () => hands.fired(),
            aim(angle) { aim = angle; },
            updateState(seconds) {
                // fighting: the gun drawn and pointed where they shoot; at peace it goes back where it is carried
                if (aim !== null && (hands.stage === 'holstered' || hands.stage === 'stowing') && physics.getAttachmentState(items[0])) hands.draw();
                idle = aim === null ? idle + seconds : 0;
                if (idle > 3 && hands.stage === 'drawn' && !hands.attacking) hands.stow();
                hands.aim(idle < 3);
                hands.update(seconds, { turn: () => (aim ?? person.entity.rotation) - physics.rigs.getAnchor(person.entity, 'hand_r').rotation });
                person.updateState();
            },
            remove() { hands.clear(); for (const item of items) if (!item.destroyed) item.destroy(); person.remove(); }
        };
    }
    return crew({ engine, leader, drive, makeBody, aura });
}
