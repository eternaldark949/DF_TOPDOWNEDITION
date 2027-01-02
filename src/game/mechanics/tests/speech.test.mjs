// Speech on the engine with the game's own data: street talk, danger and a drawn gun, bumps, her emotes and who answers
// them, the manners (one line each, a rest after, no line twice at once), Off, and the looks the settings offer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { speech, readSpeech, readSpeechLooks } from '../speech.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const S = read('speech').resources.speech, cast = read('people').resources.cast.people;
async function street(options = {}) {
    const registry = createEngineRegistry({ libraries: ['speech', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('street', class extends gameLevel {}); await engine.loadLevel('street'); engine.start();
    engine.basement.camera.resize?.({ width: 844, height: 390, pixel_ratio: 1 }); engine.basement.camera.setView({ position: [0, 0], zoom: 1 });
    const someone = (at, data = {}, more = {}) => engine.createEntity({ template: 'engine:character', position: at, data, ...more });
    const her = someone([0, 0], { team: 'player' });
    const who = entity => { const c = cast[entity.get('cast_id')]; return c ? { id: entity.get('cast_id'), name: c.name, color: c.colour } : null; };
    const talk = speech({ engine, her: () => her, who, random: () => 0, ...options });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, her, someone, talk, run };
}
const lines = talk => talk.bubbles().filter(b => !b.emote);

test('the records read, every answer is a cast member\'s, and the settings offer each look and Off', () => {
    assert.equal(readSpeech(S).kind, 'speech');
    assert.throws(() => readSpeech({ ...S, answers: { max: { sulk: ['No.'] } } }), /an emote she lacks: sulk/);
    for (const id of Object.keys(S.answers)) assert.ok(cast[id], `${id} is in the cast`);
    const looks = readSpeechLooks(read('speech').resources.looks);
    const find = items => { for (const item of items ?? []) { if (item.id === 'bubbles') return item; const inside = find(item.items); if (inside) return inside; } return null; };
    assert.deepEqual(find(read('screens').resources.pause_settings.items).choices.map(c => c.value), [...looks.looks.map(l => l.id), 'off']);
    for (const { id } of looks.looks) assert.ok(looks.css.some(rule => rule.includes(`.bb-${id} `)), `${id} has its style`);
});

test('someone near her talks, reads out their line, then rests; no two say the same line at once', async () => {
    const { someone, talk, run } = await street();
    someone([100, 0]); someone([-200, 100]);
    run(.5);
    const said = lines(talk);
    assert.equal(said.length, 2); assert.notEqual(said[0].text, said[1].text);
    assert.ok(said.every(b => S.lines.roaming.includes(b.text) && b.kind === 'person'));
    run(4); assert.equal(lines(talk).length, 0, 'read, and resting');
    run(8.5); assert.ok(lines(talk).length > 0, 'and they talk again');
});

test('people off the screen, and one too close beside a talker, keep quiet', async () => {
    const { someone, talk, run } = await street();
    someone([100, 0]); someone([140, 0]); someone([0, 400]);
    run(.5); assert.equal(lines(talk).length, 1);
});

test('a hostile near them is danger; her drawn gun counts only in front of them', async () => {
    const a = await street();
    a.someone([100, 0]); a.someone([300, 0], { team: 'hostile', health: 50 }); a.run(.5);
    assert.deepEqual([lines(a.talk).length, lines(a.talk)[0].kind], [1, 'danger']); assert.ok(S.lines.danger.includes(lines(a.talk)[0].text));
    const b = await street({ armed: () => true });
    b.someone([100, 0], {}, { rotation: Math.PI }); b.run(.5); assert.ok(S.lines.weapon.includes(lines(b.talk)[0].text));
    const c = await street({ armed: () => true });
    c.someone([100, 0], {}, { rotation: 0 }); c.run(.5); assert.ok(S.lines.roaming.includes(lines(c.talk)[0].text), 'her back is behind them');
});

test('her emote goes up over her, and the nearest answers: a named one in their own words', async () => {
    const { her, someone, talk, run } = await street({ random: () => .9 });   // (nobody starts talking by themselves)
    someone([150, 0]); someone([60, 0], { cast_id: 'max' });
    assert.equal(talk.emote('smile'), true); run(.1);
    let [mine] = talk.bubbles(); assert.deepEqual([mine.emote, mine.kind, mine.at], ['smile', 'her', [...her.position]]);
    assert.equal(lines(talk).length, 0, 'a beat first'); run(.7);
    const [reply] = lines(talk); assert.deepEqual([reply.kind, reply.name, reply.color], ['named', 'Max', cast.max.colour]);
    assert.ok(S.answers.max.smile.includes(reply.text));
    talk.emote('cry'); assert.equal(talk.bubbles().filter(b => b.emote).length, 1, 'a new face takes the old one\'s place');
    assert.throws(() => talk.emote('sulk'), /No emote sulk/);
});

test('one of the cast with nothing to say leaves the answer to the next; out of reach, nobody answers', async () => {
    const a = await street({ random: () => .9 });
    a.someone([60, 0], { cast_id: 'torque' }); a.someone([120, 0]); a.talk.emote('frown'); a.run(.8);
    assert.ok(S.lines.frown.includes(lines(a.talk)[0].text));
    const b = await street({ random: () => .9 }); b.someone([190, 0]); b.talk.emote('frown'); b.run(.8); assert.equal(lines(b.talk).length, 0);
});

test('a loud noise alarms who hears it, a quiet one does not; her car going into someone cuts their line short', async () => {
    const { someone, talk, run } = await street({ random: () => .3 });
    const ped = someone([100, 0]); run(.02);
    talk.hear([0, 0], 90); assert.equal(lines(talk).length, 0);
    talk.hear([0, 0], 600); assert.ok(S.lines.danger.includes(lines(talk)[0].text));
    talk.alarm(ped, 'hit'); assert.deepEqual([lines(talk).length, S.lines.hit.includes(lines(talk)[0].text)], [1, true]);
});

test('her car passing close and fast is a near miss, a slow one is not', async () => {
    for (const [speed, line] of [[400, 'near_miss'], [100, 'roaming']]) {
        const car = { position: [0, 0], linear_velocity: [speed, 0] };
        const { someone, talk, run } = await street({ car: () => car });
        someone([60, 40]); run(.1); assert.ok(S.lines[line].includes(lines(talk)[0].text), line);
    }
});

test('Off (or a scene) is silence, at once; someone gone takes their line along; a new map starts quiet', async () => {
    let quiet = false; const { engine, someone, talk, run } = await street({ quiet: () => quiet });
    const ped = someone([100, 0]); run(.5); assert.equal(lines(talk).length, 1);
    ped.destroy(); run(.05); assert.equal(lines(talk).length, 0);
    someone([-100, 0]); run(.5); assert.equal(lines(talk).length, 1);
    quiet = true; run(.05); assert.equal(talk.bubbles().length, 0); assert.equal(talk.emote('smile'), false);
    quiet = false; talk.emote('smile'); assert.equal(talk.bubbles().length, 1); await engine.loadLevel('street'); assert.equal(talk.bubbles().length, 0);
});

test('a voice speaks its own lines, a named person with one too, and what is told comes beat by beat', async () => {
    assert.throws(() => readSpeech({ ...S, voices: { hum: { sing: ['La.'] } } }), /no such line: sing/);
    for (const [id, p] of Object.entries(cast)) if (p.voice) assert.ok(S.voices[p.voice], `${id} speaks in a voice there is`);
    const { someone, talk, run } = await street(), V = S.voices.double_nights;
    const guard = someone([60, 0], { cast_id: 'guard_unit_alpha', voice: 'double_nights' });
    run(12); assert.ok(lines(talk).some(b => V.roaming.includes(b.text) && b.name === 'Guard Unit Alpha'), 'he chats, in the hotel\'s voice');
    const [beats] = cast.guard_unit_alpha.says; assert.equal(beats.at(-1), "What? Backside?? No! Just the regular ol' moon.");
    assert.equal(talk.tell(guard, cast.guard_unit_alpha.says, { name: 'Guard Unit Alpha', color: '#cccccc' }), true);
    const heard = []; for (let i = 0; i < 60 * 14; i++) { run(1 / 60); const b = lines(talk).find(b => b.name === 'Guard Unit Alpha'); if (b && heard.at(-1) !== b.text) heard.push(b.text); }
    assert.deepEqual(heard.slice(0, 3), beats);
});

test('Moon City\'s door and valets answer every face, and a bump, in their own voices', async () => {
    const club = JSON.parse(readFileSync(new URL('../../data/maps/moon_city_nightclub.json', import.meta.url), 'utf8'));
    const bouncer = club.resources.crowd.staff.find(m => m.name === 'Bouncer');
    assert.deepEqual([bouncer.voice, cast.valet_west.voice, cast.valet_east.voice], ['moon_city_bouncer', 'moon_city_valet', 'moon_city_valet']);
    for (const data of [{ voice: bouncer.voice }, { voice: cast.valet_west.voice, cast_id: 'valet_west' }]) {
        const V = S.voices[data.voice];
        for (const { id } of S.emotes) {
            const { someone, talk, run } = await street({ random: () => .9 }); someone([60, 0], data);
            talk.emote(id); run(.8); assert.ok(V[id].includes(lines(talk)[0]?.text), `${data.voice} answers ${id}`);
        }
        const a = await street(); a.someone([60, 0], data); a.run(.5); assert.ok(V.roaming.includes(lines(a.talk)[0].text), `${data.voice} chats`);
        const b = await street({ random: () => .9 }); b.someone([60, 0], data);
        for (let i = 0; i < 60 && !lines(b.talk).length; i++) { b.engine.basement.physics.updateBody(b.her, { linear_velocity: [300, 0] }); b.run(1 / 60); }
        assert.ok(V.bumped.includes(lines(b.talk)[0]?.text), `${data.voice} minds a bump`);
    }
});

test('bumped again and again, a bouncer minds it more each time: deadpan, a warning, respect; left alone, he forgets', async () => {
    const V = S.voices.moon_city_bouncer, { again, forget, then } = V.bumps;
    assert.throws(() => readSpeech({ ...S, voices: { a: { bumps: { again: 1, forget: 1, then: [['No.']] } } } }), /forget is longer than again/);
    assert.throws(() => readSpeech({ ...S, voices: { a: { bumps: { again: 1, forget: 9, then: [] } } } }), /then lists sets/);
    assert.ok(then[1].every(t => /warning/i.test(t))); assert.deepEqual(then[3], ['I respect the commitment.']);
    const { engine, her, someone, talk, run } = await street({ random: () => .9 }), him = someone([60, 0], { voice: 'moon_city_bouncer' });
    const bump = () => { her.moveTo([him.position[0] - 60, him.position[1]]); run(1 / 60); const was = lines(talk)[0]?.text;
        for (let i = 0; i < 40; i++) { engine.basement.physics.updateBody(her, { linear_velocity: [300, 0] }); run(1 / 60); const t = lines(talk)[0]?.text; if (t !== was) return t; } return null; };
    assert.ok(V.bumped.includes(bump()), 'the first');
    assert.equal(bump(), null, 'straight after is the same bump');
    for (const [i, set] of [...then, then.at(-1)].entries()) { run(again); assert.ok(set.includes(bump()), `bump ${i + 2}`); }
    her.moveTo([-300, 0]); run(forget + 1);
    assert.ok(V.bumped.includes(bump()), 'forgotten: from the start');
    // the valets have no such ladder: after a line they rest
    const b = await street({ random: () => .9 }), valet = b.someone([60, 0], { voice: 'moon_city_valet' });
    const push = () => { b.her.moveTo([valet.position[0] - 60, 0]); for (let i = 0; i < 40; i++) { b.engine.basement.physics.updateBody(b.her, { linear_velocity: [300, 0] }); b.run(1 / 60); } };
    push(); const one = lines(b.talk)[0].text; b.run(1); push(); assert.ok(lines(b.talk).every(l => l.text === one));
});
