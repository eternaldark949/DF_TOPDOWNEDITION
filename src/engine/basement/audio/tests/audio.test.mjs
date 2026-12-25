// ===== LV0 BASEMENT =====
// The audio service on its recording backend: sounds as data, placed sounds heard from the listener, voice caps,
// the dial under dialogue, rooms, the music and its mix by area and room, floors underfoot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { audioSystem, recordingAudio, readSound, readReverb, readHum, humVoiceLevel, readFootsteps, readMapAudio, hearAt, musicMix, floorAt, OPEN_CUTOFF } from '../index.mjs';

const SHOT = { kind: 'sound', voices: 2, reach: 500, steps: [{ shape: 'tone', wave: 'square', from: 800, to: 100, amp: .1, decay: .15 }] };
const LINE = { kind: 'sound', channel: 'dialogue', length: 2, steps: [{ shape: 'file', file: 'hello' }] };
const HALL = { kind: 'reverb', decay: 2, predelay: 22, damp: 5200, wet: .22 };
const source = { getResource: id => ({ 'sounds:shot': SHOT, 'sounds:line': LINE, 'sounds:hall': HALL })[id] ?? null };
const make = () => { const backend = new recordingAudio(); return { backend, audio: new audioSystem({ source, backend, levels: { music: .5 } }) }; };

test('sounds, reverbs and footstep tables are data, read and checked', () => {
    const shot = readSound(SHOT);
    assert.equal(shot.channel, 'sfx'); assert.ok(Math.abs(shot.length - .153) < 1e-9, 'it rings as long as its longest step');
    assert.equal(readSound({ steps: [{ shape: 'file', file: 'x', loop: true }] }).length, Infinity, 'a looped file rings until stopped');
    assert.throws(() => readSound({ steps: [] }), /steps/);
    assert.throws(() => readSound({ steps: [{ shape: 'tone', wave: 'buzz', from: 1, amp: 1, decay: 1 }] }), /wave/);
    assert.throws(() => readSound({ steps: [{ shape: 'noise', color: 'pink', filter: ['comb', 100], amp: 1, decay: 1 }] }), /filter/);
    assert.throws(() => readSound({ steps: SHOT.steps, loudness: 2 }), /unknown field/);
    assert.equal(readReverb(HALL).echo, 0);
    assert.throws(() => readReverb({ decay: 99 }), /decay/);
    const feet = readFootsteps({ floors: { carpet: { sound: 'a', soft: .35 }, wood: { sound: 'b' } }, shoes: { heels: 'c' }, shoe: 'heels' });
    assert.equal(feet.floors.wood.soft, 1);
    assert.throws(() => readFootsteps({ floors: { wood: { sound: 'b' } }, shoe: 'boots' }), /shoe/);
    assert.throws(() => readMapAudio({ music: [{ track: 'x', area: { x: 0 } }] }), /area/);
});

test('a placed sound is heard from the listener: quieter with distance, to its side, muffled through walls, silent past its reach', () => {
    const { backend, audio } = make();
    audio.listen([0, 0]);
    audio.playSound('sounds:shot', { at: [100, 0] });
    const [near] = backend.played();
    assert.ok(Math.abs(near.volume - .8) < 1e-9 && near.pan > 0 && near.cutoff === OPEN_CUTOFF, 'a fifth of its reach away, to the right');
    assert.equal(audio.playSound('sounds:shot', { at: [600, 0] }), null, 'past its reach nothing plays');
    audio.setHearing(() => 1);
    audio.playSound('sounds:shot', { at: [-100, 0] });
    const behind = backend.played().at(-1);
    assert.ok(behind.pan < 0 && behind.cutoff < 400 && behind.volume < near.volume, 'through a shut wall: darker and quieter');
    assert.equal(hearAt([0, 0], [0, 0]).gain, 1);
});

test('voices are capped while they ring, and come free when they end', () => {
    const { backend, audio } = make();
    assert.ok(audio.playSound('sounds:shot')); assert.ok(audio.playSound('sounds:shot'));
    assert.equal(audio.playSound('sounds:shot'), null, 'two ring at once at most');
    backend.advance(.2); audio.updateState();
    assert.ok(audio.playSound('sounds:shot'), 'rung out, another may play');
    assert.equal(audio.getStatistics().capped, 1);
    assert.throws(() => audio.playSound('sounds:nothing'), /No sound/);
});

test('dialogue lowers the music while it plays, and the music sinks under a pause', () => {
    const { backend, audio } = make();
    assert.equal(backend.getLevel('music'), .5);
    audio.playSound('sounds:line');
    assert.ok(Math.abs(backend.getLevel('music') - .35) < 1e-9, 'the dial lowers it by 30%');
    backend.advance(2.1); audio.updateState();
    assert.equal(backend.getLevel('music'), .5, 'and lets it back up');
    audio.music({ track: 'swig', level: .55, cutoff: 900 });
    const track = backend.log.find(e => e.op === 'music');
    assert.equal(track.level, .55); assert.equal(track.cutoff, 900);
    audio.updateState({ paused: true }); assert.ok(Math.abs(track.level - .165) < 1e-9, 'paused: 30%');
    audio.updateState({ paused: false }); assert.equal(track.level, .55);
    audio.music({ track: 'visitor', level: .5 });
    assert.equal(track.level, 0, 'another track fades the old one out');
    backend.advance(2); audio.updateState(); assert.ok(track.stopped, 'and stops it once faded');
    audio.music(null); backend.advance(5); audio.updateState();
    assert.equal(audio.playing, null, 'a track kept silent stops');
});

test('a room\'s reverb is set by name or record, once per change', () => {
    const { backend, audio } = make();
    audio.setRoom('sounds:hall'); audio.setRoom('sounds:hall');
    assert.equal(backend.log.filter(e => e.op === 'room').length, 1);
    assert.equal(backend.room.decay, 2);
    audio.setRoom(null); assert.equal(backend.room, null);
});

test('the music a map plays rises near its area, and is heard through the doors from outside its room', () => {
    const tracks = readMapAudio({ music: [{ track: 'all', volume: .5 }, { track: 'club', volume: .4, area: { x: 1000, y: 0, w: 100, h: 100 }, fade: 400, lowpass: 260 }] }).music;
    assert.equal(musicMix(tracks, { position: [0, 50] }).track, 'all', 'far from the club: the whole map\'s');
    const club = musicMix(tracks, { position: [1050, 50] });
    assert.equal(club.track, 'club'); assert.equal(club.level, .4); assert.equal(club.cutoff, 260);
    const room = readMapAudio({ music: [{ track: 'suite', room: 'main', volume: .5 }] }).music;
    assert.equal(musicMix(room, { position: [0, 0], room: 'main' }).level, .5);
    const shut = musicMix(room, { position: [0, 0], room: 'bed', openness: () => 0 }), open = musicMix(room, { position: [0, 0], room: 'bed', openness: () => 1 });
    assert.ok(shut.level < open.level && open.level < .5 && shut.cutoff < open.cutoff, 'a shut door is quieter and darker than an open one');
});

test('the floor underfoot: an area first, then the room\'s, then the map\'s', () => {
    const audio = readMapAudio({ floor: 'wood', rooms: { bath: { floor: 'marble' } }, floors: [{ x: 0, y: 0, w: 10, h: 10, floor: 'carpet' }] });
    assert.equal(floorAt(audio, [5, 5], 'bath'), 'carpet');
    assert.equal(floorAt(audio, [50, 5], 'bath'), 'marble');
    assert.equal(floorAt(audio, [50, 5], null), 'wood');
});

const HUM_RECORD = { kind: 'hum', root: 50, reach: 400, volume: .5, filter: ['lowpass', 2600], voices: [
    { wave: 'sine', ratio: 1, amp: .5, detune: -4 }, { wave: 'sine', ratio: 2, amp: .3, wobble: [.23, 5] },
    { wave: 'sawtooth', ratio: 3, amp: .07, filter: ['lowpass', 250, .8], open: 1250 }, { wave: 'sine', ratio: 8, amp: .06, from: .5 }] };

test('a hum is data: its voices, their filters, wobble and lift are read and checked', () => {
    const hum = readHum(HUM_RECORD);
    assert.equal(hum.voices[0].from, null); assert.equal(hum.swell, .2);
    assert.equal(humVoiceLevel(hum.voices[3], .25), 0, 'a voice from half lift is silent below it');
    assert.ok(Math.abs(humVoiceLevel(hum.voices[3], .75) - .03) < 1e-9, 'and comes in above it');
    assert.equal(humVoiceLevel(hum.voices[0], 0), .5);
    assert.throws(() => readHum({ voices: [] }), /voices/);
    assert.throws(() => readHum({ voices: [{ wave: 'sine', ratio: 1, amp: 1, wobble: [1] }] }), /wobble/);
    assert.throws(() => readHum({ voices: HUM_RECORD.voices, loudness: 1 }), /unknown field/);
});

test('a hum may be made of noise, and a voice may judder: a scrape', () => {
    const [voice] = readHum({ voices: [{ wave: 'brown', ratio: 1, amp: .5, judder: [19, .6] }] }).voices;
    assert.deepEqual(voice.judder, [19, .6]); assert.equal(readHum(HUM_RECORD).voices[0].judder, null);
    assert.throws(() => readHum({ voices: [{ wave: 'grey', ratio: 1, amp: 1 }] }), /wave/);
    assert.throws(() => readHum({ voices: [{ wave: 'pink', ratio: 1, amp: 1, judder: [19, 2] }] }), /judder/);
});

test('a held hum plays until stopped: placed, it is heard from the listener as it moves; it sinks under a pause', () => {
    const backend = new recordingAudio(), audio = new audioSystem({ source: { getResource: id => id === 'sounds:hum' ? HUM_RECORD : null }, backend });
    audio.listen([0, 0]);
    const motor = audio.holdSound('sounds:hum', { at: [100, 0], pitch: 1.5, lift: .75 });
    const [entry] = backend.holding();
    assert.ok(entry && Math.abs(entry.level - .5 * .75) < 1e-9 && entry.pan > 0, 'a quarter of its reach away, to the right');
    assert.equal(entry.pitch, 75, 'pitch is a share of its root');
    motor.set({ at: [400, 0] });
    assert.ok(entry.level < .002, 'past its reach it is silent, still held');
    assert.ok(motor.playing && audio.held === 1);
    motor.set({ at: [0, 0] }); audio.listen([200, 0]); audio.updateState();
    assert.ok(Math.abs(entry.level - .5 * .5) < 1e-9 && entry.pan < 0, 'heard again from where the listener now stands');
    audio.updateState({ paused: true });
    assert.equal(entry.level, 0, 'quiet under a pause');
    audio.updateState({ paused: false });
    assert.ok(entry.level > 0);
    const before = backend.log.length; motor.set({ pitch: 1.5 }); assert.equal(backend.log.length, before, 'nothing logged for a set');
    motor.stop();
    assert.ok(entry.stopped && !motor.playing && audio.held === 0);
    const cabin = audio.holdSound(HUM_RECORD, { dry: true });
    assert.equal(backend.holding().at(-1).dry, true, 'unplaced and dry: beside the ear');
    const fresh = new recordingAudio(); audio.setBackend(fresh);
    assert.equal(fresh.holding().length, 1, 'a new backend takes over what is held');
    cabin.stop(); assert.equal(fresh.holding().length, 0);
});
