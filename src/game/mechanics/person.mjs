// PERSON: the one way a person's body is made. The cast and a venue's crowd (people.mjs), the player, the street's
// walkers, the crew, the enemies and the dance floor's dancers all come from `makePerson`, so a change to how people are
// made reaches every one of them.
//
//   makePerson(engine, {template, at, face, name, record, look, dress})  a Penthouse humanoid of `template` (default
//             `engine:humanoid`) at `at` facing `face`. `record` is who they are, as a cast record has it: `body`,
//             `build`, `height` (1 her size), `skin`, `values` (look colours) and `wear` (garments with their values). `look` adds to the
//             template's look (`pose_picture`, more `values`); `dress(body)` dresses them further (a wardrobe pick).
//   memberRecord(member)  a crew member's record (`crew:crew`'s `members`) as a cast record has it.
//   castRecord(assets, id, {cast, crew})  a cast record by id, a crew member's body from the crew's record.
import { humanoid } from '../../engine/penthouse/index.mjs';
import { fadeIn, fadeOut } from './fading.mjs';

export function makePerson(engine, { template = 'engine:humanoid', at = [0, 0], face = 0, name = 'someone', record = {}, look = {}, dress = null } = {}) {
    const base = engine.directory.assets.resolveTemplate(template).look;
    const values = { ...base.values, ...(record.skin ? { skin: record.skin } : {}), ...(record.values ?? {}), ...(look.values ?? {}) };
    const body = new humanoid(engine.basement.physics, { template, position: at, rotation: face, name, body: record.body ?? null, build: record.build ?? null, height: record.height ?? 1,
        look: { ...base, lean: .35, ...look, values } });
    for (const { garment, values: v = {} } of record.wear ?? []) body.wear(garment, { values: v });
    dress?.(body);
    // in view they come and go by fading (fading.mjs); `also` goes at the same moment they do (the guns they carried)
    const remove = body.remove.bind(body);
    body.remove = also => fadeOut(engine, body, () => { also?.(); remove(); });
    fadeIn(engine, body);
    return body;
}

export function memberRecord(member) {
    return { name: member.name, build: member.build ? 'engine:' + member.build : undefined, skin: member.skin, wear: member.wear ?? [] };
}

export function castRecord(assets, id, { cast = 'people:cast', crew = 'crew:crew' } = {}) {
    const R = assets.getResource(cast).people?.[id]; if (!R) throw new TypeError(`No one in the cast is ${id}`);
    if (!R.crew) return R;
    const M = assets.listResources({ kind: 'crew' }).includes(crew) ? assets.getResource(crew).members?.[R.crew] : null;
    if (!M) throw new TypeError(`${id} is crew member ${R.crew}, whom ${crew} lacks`);
    return { ...R, ...memberRecord(M), name: R.name };
}
