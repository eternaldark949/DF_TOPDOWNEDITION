// ===== GAME DATA =====
// The game's sound: every sound and reverb in the sounds library reads, every map's audio names a reverb, a footstep
// table and floors that exist, every room it names is the map's, and every track and sound file is in assets/audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { readSound, readReverb, readFootsteps, readMapAudio, audioSystem, recordingAudio } from '../../../engine/basement/audio/index.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const folder = name => readdirSync(new URL(`../${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(new URL(`../${name}/${f}`, import.meta.url)));
const maps = folder('maps'), libraries = folder('libraries'), registry = createEngineRegistry({ libraries: [...libraries, ...maps] });
const file = name => existsSync(new URL(`../../../../assets/audio/${name}.ogg`, import.meta.url));

test('every sound, reverb and footstep table reads, and every file a sound plays is in assets/audio', () => {
    const sounds = registry.listResources({ kind: 'sound' });
    assert.ok(sounds.length >= 20, `the combat, door and footstep sounds (${sounds.length})`);
    for (const id of sounds) for (const step of readSound(registry.getResource(id), id).steps) if (step.shape === 'file') assert.ok(file(step.file), `${id}: ${step.file}`);
    for (const id of registry.listResources({ kind: 'reverb' })) readReverb(registry.getResource(id), id);
    for (const id of registry.listResources({ kind: 'footsteps' })) for (const spec of [...Object.values(readFootsteps(registry.getResource(id)).floors).map(f => f.sound), ...Object.values(readFootsteps(registry.getResource(id)).shoes)])
        assert.equal(registry.getResource(spec)?.kind, 'sound', `${id}: ${spec}`);
});

test('every sliding door style has both its sounds, and each shuts as its leaves meet', () => {
    const ids = registry.listResources({ kind: 'sound' }).filter(id => id.startsWith('sounds:slide_')), styles = new Set(ids.map(id => id.split('_')[1]));
    for (const style of ['glass', 'soft', 'heavy', 'spirit', 'puppet', 'malledost', 'suburb', 'maker']) assert.ok(styles.has(style), style);
    for (const style of styles) for (const way of ['open', 'shut']) assert.ok(ids.includes(`sounds:slide_${style}_${way}`), `${style} ${way}`);
    // (mapInstance.updateState moves the leaves in .35 s: a step starts there)
    for (const id of ids.filter(id => id.endsWith('_shut'))) assert.ok(readSound(registry.getResource(id), id).steps.some(s => Math.abs(s.at - .35) < .02), id);
});

test('every map has its sound: a reverb, footsteps on floors the table knows, its rooms, and its tracks', () => {
    for (const library of maps) {
        const map = library.resources.map, id = library.library_id, audio = readMapAudio(map.audio, id);
        assert.equal(registry.getResource(audio.reverb)?.kind, 'reverb', `${id} has a reverb`);
        const table = readFootsteps(registry.getResource(audio.footsteps));
        for (const floor of [audio.floor, ...audio.floors.map(f => f.floor), ...Object.values(audio.rooms).map(r => r.floor).filter(Boolean)]) assert.ok(table.floors[floor], `${id}: floor ${floor}`);
        for (const [room, r] of Object.entries(audio.rooms)) { assert.ok(map.rooms?.[room], `${id}: room ${room}`); if (r.reverb) assert.equal(registry.getResource(r.reverb)?.kind, 'reverb'); }
        // (every map with doors that slide says what they sound like)
        for (const type of new Set((map.doors ?? []).map(d => d.type ?? 'plain').filter(t => t === 'sliding' || t === 'plain'))) assert.ok(audio.doors[type], `${id}: its ${type} doors have sounds`);
        for (const [type, d] of Object.entries(audio.doors)) for (const sound of [d.open, d.shut]) assert.equal(registry.getResource(sound)?.kind, 'sound', `${id}: ${type} door ${sound}`);
        for (const t of audio.music) { assert.ok(file(t.track), `${id}: ${t.track}`); if (t.room) assert.ok(map.rooms?.[t.room], `${id}: music room ${t.room}`); }
    }
    const tracks = new Set(maps.flatMap(m => m.resources.map.audio.music?.map(t => t.track) ?? []));
    assert.deepEqual([...tracks].sort(), readdirSync(new URL('../../../../assets/audio/', import.meta.url)).filter(f => f.endsWith('.ogg')).map(f => f.slice(0, -4)).sort(), 'every classic track plays somewhere');
});

test('the game\'s sounds play through the audio system', () => {
    const backend = new recordingAudio(), audio = new audioSystem({ source: registry, backend });
    for (const id of registry.listResources({ kind: 'sound' })) audio.playSound(id);
    assert.equal(backend.played().length, registry.listResources({ kind: 'sound' }).length);
});
