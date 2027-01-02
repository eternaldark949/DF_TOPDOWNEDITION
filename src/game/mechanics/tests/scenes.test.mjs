// The stage on the engine with the game's own data: every scene of scenes.json reads and uses only verbs the stage
// has; a scene borrows people, walks them, types its lines and waits for a tap, offers a choice and sets flags; a
// skip leaves everyone where the scene would and stops at a choice; who the scene brought leaves with it, and her
// controls and the camera come back when it ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry, scenesOf, screensOf } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { dancing } from '../dancing.mjs';
import { people } from '../people.mjs';
import { sceneStage, LINE_PACE } from '../scenes.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['libraries/people', 'libraries/emotes', 'libraries/crew', 'libraries/dances', 'libraries/wardrobe', 'libraries/time', 'libraries/scenes'].map(read);

async function world(extra = {}) {
    const room = { library_id: 'room', resources: { people: { kind: 'people', placements: [{ cast: 'mirabel', at: [300, 200], face: 0 }] }, spots: { kind: 'spots', spots: { door: { at: [100, 100], face: 0 }, bar: { at: [400, 200], face: 3.1416 } } }, ...extra } };
    const registry = createEngineRegistry({ libraries: [...LIBRARIES, room] });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('room', class extends gameLevel {});
    engine.ui.define(...screensOf(registry));
    const dances = dancing({ engine }), folk = people({ engine, dances });
    await engine.loadLevel('room'); engine.start();
    const her = folk.spawn('player', [200, 300]);   // (any person stands in for her here)
    const stage = sceneStage({ engine, folk, her: { entity: her.entity, updateState() {} }, travel: id => engine.loadLevel(id).then(() => true), zoom: () => 1.4 });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    run(1 / 60);
    return { engine, folk, stage, run, ui: engine.ui };
}

test('every scene in scenes.json reads and uses only the stage\'s verbs; the story\'s opening is player:start\'s scene', async () => {
    const { engine } = await world();
    const ids = engine.scenes.list().map(s => s.id);
    for (const id of ['scenes:prologue', 'scenes:van', 'scenes:new_game', 'scenes:bartender_talk', 'scenes:grum_talk']) assert.ok(ids.includes(id), id);
    assert.deepEqual(engine.scenes.missingVerbs(), []);
    assert.equal(read('libraries/player').resources.start.scene, 'scenes:new_game');
    assert.equal(read('libraries/people').resources.cast.people.bartender.scene, 'scenes:bartender_talk');
    assert.equal(read('libraries/people').resources.cast.people.grum_north.scene, 'scenes:grum_talk');
    const registry = createEngineRegistry({ libraries: LIBRARIES });
    assert.equal(scenesOf(registry).length, ids.length);
    engine.dispose();
});

test('a scene walks someone, types a line and waits for a tap, offers a choice, and sets flags', async () => {
    const { engine, folk, stage, run, ui } = await world();
    engine.scenes.define('test:talk', { steps: [
        { spawn: 'josh', at: 'door', face: 0 },
        { move: 'josh', to: 'bar', offset: [-30, 0], face: 180 },
        { say: 'josh', text: 'Well, more like hired mercenaries.' },
        { choose: [{ text: 'Yes', then: [{ set: { agreed: true } }] }, { text: 'No', then: [] }] },
        { narrate: 'The end.', auto: 0.5 }
    ] });
    assert.equal(engine.scenes.play('test:talk'), true);
    assert.equal(stage.holdsControls, true);
    run(8);
    const josh = folk.find('josh');
    assert.ok(Math.hypot(josh.position[0] - 370, josh.position[1] - 200) < 8, 'he walked to the bar');
    assert.equal(josh.owner, 'scene');
    run(2);
    const words = 'Well, more like hired mercenaries.';
    assert.equal(ui.getValue('scene.line.text'), words, `typed at ${LINE_PACE.chars_per_second} a second`);
    assert.equal(ui.getValue('scene.line.name'), 'Josh');
    run(3); assert.equal(ui.getValue('scene.line.text'), words, 'and it waits for a tap');
    stage.tap(); run(.1);
    assert.deepEqual(ui.getValue('scene.choices').map(c => c.text), ['Yes', 'No']);
    stage.pick(0); run(.1);
    assert.equal(engine.scenes.flags.get('agreed'), true);
    assert.deepEqual(ui.getValue('scene.choices'), [], 'the options go once one is picked');
    run(1.5);
    assert.equal(engine.scenes.playing, null);
    assert.equal(folk.find('josh'), null, 'whoever the scene brought in leaves with it');
    assert.equal(folk.find('mirabel').owner, null);
    assert.equal(stage.holdsControls, false);
    engine.dispose();
});

test('a skip leaves everyone where the scene would, stops at a choice, and a scene borrowed from the map gives them back', async () => {
    const { engine, folk, stage, run, ui } = await world();
    engine.scenes.define('test:walk', { steps: [
        { move: 'mirabel', to: 'door' },
        { say: 'mirabel', text: 'I want you to find him.' },
        { camera: 'move', to: 'bar', zoom: 2.5, seconds: 3 },
        { choose: [{ text: 'Fine', then: [{ set: { fine: true } }] }] },
        { fade: 'out', seconds: 2 },
        { set: { done: true } }
    ] });
    engine.scenes.play('test:walk'); run(.5);
    stage.skip();
    const mirabel = folk.find('mirabel');
    assert.ok(Math.hypot(mirabel.position[0] - 100, mirabel.position[1] - 100) < 1, 'put where her walk ends');
    assert.equal(engine.basement.camera.getView().zoom, 2.5);
    assert.equal(engine.scenes.playing, 'test:walk', 'the choice is offered');
    assert.equal(ui.getValue('scene.choices').length, 1);
    stage.pick(0); run(.1); stage.skip(); run(.1);
    assert.equal(engine.scenes.flags.get('done'), true);
    assert.equal(engine.scenes.playing, null);
    assert.equal(mirabel.owner, null, 'given back');
    assert.ok(Math.hypot(mirabel.post.at[0] - 100, mirabel.post.at[1] - 100) < 1, 'where the scene left her is her post');
    assert.equal(engine.basement.camera.getView().zoom, 1.4, 'the camera is the game\'s again');
    engine.dispose();
});

test('a line reads a story flag, and an event the scene names is told once it has ended (a stopped scene tells nothing)', async () => {
    const { engine, stage, run, ui } = await world();
    engine.scenes.flags.set('gauntlet.best', 7);
    engine.scenes.define('test:grum', { steps: [
        { say: 'mirabel', text: 'Your record: Wave {flag:gauntlet.best}.' },
        { choose: [{ text: 'Gauntlet', then: [{ event: 'gauntlet_menu', data: { from: 'test' } }] }, { text: 'Leave', then: [] }] }
    ] });
    const heard = [];
    stage.on('gauntlet_menu', e => heard.push({ ...e, playing: engine.scenes.playing }));
    engine.scenes.play('test:grum'); run(3);
    assert.equal(ui.getValue('scene.line.text'), 'Your record: Wave 7.');
    stage.tap(); run(.1); stage.pick(0);
    assert.deepEqual(heard, [], 'not while the scene plays');
    run(.2);
    assert.deepEqual(heard, [{ scene: 'test:grum', data: { from: 'test' }, playing: null }], 'told once it has ended');
    engine.scenes.play('test:grum'); run(3); stage.tap(); run(.1); stage.pick(0); engine.scenes.stop(); run(.2);
    assert.equal(heard.length, 1, 'a stopped scene tells nothing');
    await new Promise(r => setTimeout(r, 0));   // (the stopped scene's way back settles first)
    engine.dispose();
});
