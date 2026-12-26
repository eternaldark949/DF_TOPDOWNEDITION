// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { controlSystem } from '../../controls/index.mjs';
import { uiSystem, readScreen } from '../index.mjs';

const PAUSE = {
    name: 'pause', modal: true, pauses_game: true, controls: 'menu', open_with: 'pause', focus: 'resume',
    items: [
        { id: 'title', type: 'label', text: 'Paused' },
        { id: 'resume', type: 'button', text: 'Resume', on_click: { close: 'pause' } },
        { id: 'save', type: 'button', text: 'Save', enabled: '{can_save}', on_click: { event: 'save' } },
        { id: 'settings', type: 'button', text: 'Settings', on_click: { open: 'pause.settings' } },
        { id: 'quit', type: 'button', text: 'Quit', on_click: [{ event: 'quit', data: { from: '{data.place}' } }, { close: 'pause' }] }
    ]
};
const SETTINGS = {
    name: 'pause.settings', modal: true, controls: 'menu',
    items: [
        { id: 'music', type: 'toggle', text: 'Music', value: '{options.music}' },
        { id: 'volume', type: 'slider', text: 'Volume', min: 0, max: 1, step: .25, value: '{options.volume}' },
        { id: 'speed', type: 'slider', text: 'Speed', choices: [{ value: 1, text: 'Normal' }, { value: 4, text: 'Fast' }], value: '{options.speed}' },
        { id: 'back', type: 'button', text: 'Back', on_click: { back: true } }
    ]
};
const HUD = { name: 'hud', items: [{ id: 'money', type: 'label', text: '${player.money}' }, { id: 'clock', type: 'label', text: '{clock}' }] };

function setup() {
    const controls = new controlSystem({ keymap: { pause: ['Escape'], interact: ['e'] }, event_target: null, document: null });
    const pauses = [];
    const ui = new uiSystem({ controls, pause: reason => { pauses.push(reason); return () => pauses.splice(pauses.indexOf(reason), 1); }, values: { options: { music: true, volume: .5, speed: 1 }, can_save: false } });
    ui.define(PAUSE, SETTINGS, HUD);
    const key = (k, held = false) => { controls.setInput('keyboard', k, true); if (!held) controls.setInput('keyboard', k, false); ui.updateState(); controls.generateGhostImage(); };
    return { controls, ui, pauses, key };
}

test('a screen opens from its open_with action, pauses the game and switches to the menu controls', () => {
    const { ui, controls, pauses, key } = setup();
    assert.equal(controls.input_context, 'gameplay');
    key('Escape');
    assert.deepEqual(ui.stack, ['pause']);
    assert.deepEqual(pauses, ['ui:pause']);
    assert.equal(controls.input_context, 'menu');
    assert.equal(ui.get('resume').focused, true);
    key('Escape');                                   // ui_back in the menu context
    assert.deepEqual(ui.stack, []); assert.deepEqual(pauses, []); assert.equal(controls.input_context, 'gameplay');
});

test('up and down move focus, skip what is inactive and wrap; accept presses', () => {
    const { ui, key } = setup();
    ui.open('pause');
    key('ArrowDown'); assert.equal(ui.get('settings').focused, true, 'save is inactive, so it is skipped');
    key('ArrowDown'); assert.equal(ui.get('quit').focused, true);
    key('ArrowDown'); assert.equal(ui.get('resume').focused, true, 'focus wraps');
    key('ArrowUp'); assert.equal(ui.get('quit').focused, true);
    ui.setValue('can_save', true); ui.updateState();
    key('ArrowUp'); key('ArrowUp'); assert.equal(ui.get('save').focused, true, 'save is live once can_save is true');
    let saved = 0; ui.on('save', () => saved++);
    key('Enter'); assert.equal(saved, 1);
});

test('pages open on the stack and Back returns along it, with focus kept', () => {
    const { ui, key } = setup();
    ui.open('pause'); ui.focus('settings'); key('Enter');
    assert.deepEqual(ui.stack, ['pause', 'pause.settings']);
    assert.equal(ui.get('music').focused, true);
    key('Escape'); assert.deepEqual(ui.stack, ['pause']); assert.equal(ui.get('settings').focused, true);
    ui.open('pause.settings'); ui.close('pause'); assert.deepEqual(ui.stack, [], 'closing a screen closes the pages above it');
});

test('toggles and sliders change with left, right and accept, writing their bound values', () => {
    const { ui, key } = setup();
    const sets = []; ui.on('set', s => sets.push(s));
    ui.open('pause.settings');
    key('Enter'); assert.equal(ui.getValue('options.music'), false);
    key('ArrowDown'); key('ArrowRight'); assert.equal(ui.getValue('options.volume'), .75);
    key('ArrowRight'); key('ArrowRight'); assert.equal(ui.getValue('options.volume'), 1, 'a slider stops at its max');
    key('ArrowDown'); key('ArrowRight'); assert.equal(ui.getValue('options.speed'), 4);
    key('ArrowRight'); assert.equal(ui.getValue('options.speed'), 1, 'choices go round');
    assert.deepEqual(sets.map(s => s.path), ['options.music', 'options.volume', 'options.volume', 'options.speed', 'options.speed']);
    ui.setValue('options.music', true); ui.updateState(); assert.equal(ui.get('music').value, true, 'a bound item follows its value');
});

test('text reads live values, providers and the data a screen was opened with', () => {
    const { ui } = setup();
    let money = 40; ui.provide('player', () => ({ money })); ui.provide('clock', () => '21:30');
    ui.open('hud'); assert.equal(ui.get('money').text, '$40'); assert.equal(ui.get('clock').text, '21:30');
    money = 55; ui.updateState(); assert.equal(ui.get('money').text, '$55');
    const quits = []; ui.on('quit', e => quits.push(e.data.from));
    ui.open('pause', { place: 'Silver Queen' }); ui.press('quit');
    assert.deepEqual(quits, ['Silver Queen']); assert.deepEqual(ui.stack, ['hud'], 'a list of actions runs in order');
    assert.equal(ui.back(), false, 'the HUD is not modal: Back leaves it');
});

test('a list is filled from a value, one item per entry, and rebuilt when it changes', () => {
    const { ui, key } = setup();
    ui.define({ name: 'saves', modal: true, controls: 'menu', items: [{ id: 'slots', type: 'list', from: '{saves}', empty: 'No saves', template: { type: 'button', text: '{item.label} ({index})', on_click: { event: 'load', data: { slot: '{item.slot}' } } } }] });
    ui.setValue('saves', [{ slot: 1, label: 'Night one' }, { slot: 2, label: 'Docks' }]);
    ui.open('saves');
    assert.equal(ui.get('slots').count, 2); assert.equal(ui.get('slots.1').text, 'Docks (1)');
    const loads = []; ui.on('load', e => loads.push(e.data.slot));
    key('ArrowDown'); key('Enter'); assert.deepEqual(loads, [2]);
    ui.setValue('saves', [{ slot: 3, label: 'New' }]); ui.updateState();
    assert.equal(ui.get('slots').count, 1); assert.equal(ui.get('slots.0').focused, true, 'focus moves off an entry that went away');
});

test('items change live through set; hidden items take no focus', () => {
    const { ui, key } = setup();
    ui.open('pause');
    ui.set('resume', 'text', 'Continue'); assert.equal(ui.get('resume').text, 'Continue');
    ui.set('settings', 'visible', false); key('ArrowDown'); assert.equal(ui.get('quit').focused, true);
    assert.throws(() => ui.set('resume', 'type', 'label'), /cannot change/);
});

test('an item is on by its own switch, and its style reads values: a filled list of tabs and swatches', () => {
    const ui = new uiSystem();
    ui.define({ name: 'closet', items: [
        { id: 'music', type: 'toggle', value: '{options.music}' },
        { id: 'pieces', type: 'list', from: '{cards}', template: { type: 'button', text: '{item.name}', active: '{item.on}', style: { background: '{item.swatch}', width: '{item.w}px' }, on_click: { event: 'wear', data: { id: '{item.id}' } }, } },
        { id: 'rows', type: 'list', from: '{cards}', template: { type: 'panel', focusable: true, items: [{ id: 'name', type: 'label', text: '{item.name}' }] } }
    ] });
    const cards = [{ id: 'a', name: 'Noir', on: false, swatch: '#111', w: 40 }, { id: 'b', name: 'Gold', on: true, swatch: '#e8c27a', w: 40 }];
    ui.setValue('options', { music: true }); ui.setValue('cards', cards); ui.open('closet');
    assert.equal(ui.get('music').active, true, 'a toggle is on while its value is');
    assert.deepEqual([ui.get('pieces.0').active, ui.get('pieces.1').active], [false, true]);
    const worn = []; ui.on('wear', e => { worn.push(e.data.id); for (const c of cards) c.on = c.id === e.data.id; });
    ui.press('pieces.0'); ui.updateState();
    assert.deepEqual(worn, ['a']); assert.deepEqual([ui.get('pieces.0').active, ui.get('pieces.1').active], [true, false], 'an entry changed in place is read again, its list kept');
    assert.deepEqual([ui.get('rows.0.name').text, ui.get('rows.1.name').text], ['Noir', 'Gold'], 'each entry\'s parts are its own: <list>.<index>.<id>');
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'button', active: 3 }] }), /active is true, false/);
});

test('up and down go by rows in a grid and step out of a row, past its edge to what is before or after it', () => {
    const { ui, key } = setup();
    ui.define({ name: 'closet', modal: true, controls: 'menu', items: [
        { id: 'tabs', type: 'list', layout: { direction: 'row' }, items: [{ id: 't1', type: 'button' }, { id: 't2', type: 'button' }, { id: 't3', type: 'button' }] },
        { id: 'cards', type: 'list', layout: { kind: 'grid', columns: 2 }, items: [{ id: 'c1', type: 'button' }, { id: 'c2', type: 'button' }, { id: 'c3', type: 'button' }] },
        { id: 'close', type: 'button' }
    ] });
    ui.open('closet'); const at = () => ['t1', 't2', 't3', 'c1', 'c2', 'c3', 'close'].find(id => ui.get(id).focused);
    key('ArrowRight'); assert.equal(at(), 't2', 'along the row');
    key('ArrowDown'); assert.equal(at(), 'c1', 'out of the row, into the grid');
    key('ArrowRight'); key('ArrowDown'); assert.equal(at(), 'close', 'no card under c2: out of the grid');
    key('ArrowUp'); assert.equal(at(), 'c3'); key('ArrowUp'); assert.equal(at(), 'c1', 'up a row');
    key('ArrowUp'); assert.equal(at(), 't3', 'out of the grid\'s top, to the row above');
});

test('readScreen refuses what a screen cannot hold, and says why', () => {
    assert.throws(() => readScreen({ name: 'Pause', items: [] }), /needs a name/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'knob' }] }), /type is one of/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'button', on_click: { open: 'x', back: true } }] }), /exactly one/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'label' }, { id: 'a', type: 'label' }] }), /used twice/);
    assert.throws(() => readScreen({ name: 'p', focus: 'b', items: [{ id: 'a', type: 'button' }] }), /focus names/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 's', type: 'slider' }] }), /min and max/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'button', animations: { enter: { name: 'spin' } } }] }), /animation/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'button', flow: {} }] }), /only a panel or a list/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'list', flow: { name: 'spin' } }] }), /animation/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'list', flow: true }] }), /has none/);
    assert.doesNotThrow(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'panel', flow: {}, items: [{ id: 'b', type: 'list', flow: true }] }] }));
    assert.doesNotThrow(() => readScreen(PAUSE));
});

test('a steady item is a true or false at the top of a screen; shared styles are CSS, and without a page they are only checked', () => {
    assert.doesNotThrow(() => readScreen({ name: 'p', items: [{ id: 'side', type: 'panel', steady: true, items: [{ id: 'a', type: 'button' }] }] }));
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'side', type: 'panel', steady: 'yes' }] }), /steady is true or false/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'side', type: 'panel', items: [{ id: 'a', type: 'button', steady: true }] }] }), /top of a screen/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'l', type: 'list', from: '{x}', template: { type: 'label', steady: true } }] }), /unknown item field steady/);
    const ui = new uiSystem();
    assert.equal(ui.addStyles({ css: '.a { color: red; }' }, [{ css: ['.b {}', '.c {}'] }]), ui);
    assert.throws(() => ui.addStyles({ css: '' }), /A style is/);
    assert.throws(() => ui.addStyles({ rules: '.a {}' }), /A style is/);
});

test('dispose releases the pauses it holds', () => {
    const { ui, pauses } = setup();
    ui.open('pause'); assert.equal(pauses.length, 1);
    ui.dispose(); assert.equal(pauses.length, 0); assert.throws(() => ui.open('pause'), /disposed/);
});

test('film grain is one setting, filled in from its defaults, cleared by null, and refused out of range; without a page it is the state alone', () => {
    const ui = new uiSystem();
    assert.equal(ui.grain, null);
    assert.deepEqual({ ...ui.setGrain({ fps: 12 }).grain }, { amount: .2, size: 1.5, fps: 12 });
    const tile = { src: 'grain.png', pixels: 192 }, offsets = [[-37, -121]];
    ui.setGrain({ tile, offsets, size: 1 });
    offsets[0][0] = 0;
    assert.deepEqual(ui.grain.tile, tile);
    assert.deepEqual(ui.grain.offsets, [[-37, -121]]);
    assert.throws(() => ui.setGrain({ tile, offsets: [[-193, 0]] }), /offsets/);
    assert.equal(ui.setGrain(null).grain, null);
    assert.throws(() => ui.setGrain({ amount: 1.5 }), /amount/); assert.throws(() => ui.setGrain({ colour: 'red' }), /Unknown grain field/); assert.throws(() => ui.setGrain(true), /grain is/);
});

test('a floating chart reads bound values without taking menu focus', () => {
    const ui = new uiSystem();
    const panel = { id: 'inspector', type: 'panel', drag_handle: 'grip', value: '{position}', items: [
        { id: 'grip', type: 'sparkline', value: '{samples}', max: 20 },
        { id: 'rows', type: 'bar_chart', value: '{rows}' }
    ] };
    const screen = { name: 'floating', items: [panel] };
    ui.define(screen);
    ui.setValue('position', [6, 12]).setValue('samples', [15, 8]).setValue('rows', [{ label: 'task', value: .3 }]);
    ui.open('floating');
    assert.deepEqual(ui.get('inspector').value, [6, 12]);
    assert.equal(ui.get('grip').focused, false);
    assert.equal(ui.get('rows').value[0].value, .3);
    assert.throws(() => readScreen({ ...screen, items: [{ ...panel, drag_handle: 'missing' }] }), /drag_handle/);
    assert.throws(() => readScreen({ ...screen, items: [{ id: 'curve', type: 'sparkline' }] }), /max/);
    ui.dispose();
});

test('a pad holds items and an image reads its picture live', () => {
    readScreen({ name: 'pick', items: [{ id: 'shade', type: 'pad', value: '{colour.shade}', items: [{ id: 'thumb', type: 'panel' }] }] });
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'button', items: [] }] }), /only a panel, a list or a pad holds items/);
    const ui = new uiSystem();
    ui.define({ name: 'pick', items: [{ id: 'shade', type: 'pad', value: '{colour.shade}' }, { id: 'car', type: 'image', src: '{car.picture}' }] });
    ui.setValue('car', { picture: 'data:image/png;base64,AAAA' });
    ui.open('pick'); ui.updateState();
    assert.deepEqual(ui.get('shade').value ?? [0, 0], [0, 0]);
    assert.equal(ui.getValue('car.picture'), 'data:image/png;base64,AAAA');
});

test('a class may read a value, and a filled list may be put in order by hand through a handle in its template', () => {
    const ui = new uiSystem();
    ui.define({ name: 'bag', items: [{ id: 'things', type: 'list', from: '{things}', reorder: 'grip', on_change: { event: 'order' }, template: { type: 'panel', class: 'pill kind-{item.kind}', items: [{ id: 'grip', type: 'button', text: '◆' }] } }] });
    const things = [{ id: 'a', kind: 'weapon' }, { id: 'b', kind: 'consumable' }];
    ui.setValue('things', things); ui.open('bag');
    assert.equal(ui.get('things.0').class, 'pill kind-weapon'); assert.equal(ui.get('things.1').class, 'pill kind-consumable');
    things[0].kind = 'collectible'; ui.updateState();
    assert.equal(ui.get('things.0').class, 'pill kind-collectible', 'the class is read again as the value changes');
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'l', type: 'list', from: '{x}', reorder: 'nope', template: { type: 'panel', items: [{ id: 'grip', type: 'button' }] } }] }), /reorder names an item inside/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'l', type: 'list', items: [{ id: 'grip', type: 'button' }], reorder: 'grip' }] }), /reorder names an item inside/, 'only a filled list is put in order by hand');
});

test('a precise slider steps from where it stands, and a color item holds a colour', () => {
    const ui = new uiSystem({ controls: null });
    ui.define({ name: 'fine', items: [{ id: 'a', type: 'slider', min: 0, max: 100, step: 1, precise: .1, value: '{a}' }, { id: 'c', type: 'color', text: 'Edge', value: '{c}' }] });
    ui.setValue('a', 12.4); ui.setValue('c', '#ffdca0'); ui.open('fine'); ui.updateState();
    assert.equal(ui.get('a').value, 12.4, 'a typed value is kept as it is'); assert.equal(ui.get('c').value, '#ffdca0'); assert.equal(ui.focus('c'), true, 'a color takes focus');
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'slider', choices: [1, 2], precise: .1 }] }), /precise/);
    assert.throws(() => readScreen({ name: 'p', items: [{ id: 'a', type: 'slider', min: 0, max: 1, precise: 0 }] }), /precise/);
    ui.dispose();
});
