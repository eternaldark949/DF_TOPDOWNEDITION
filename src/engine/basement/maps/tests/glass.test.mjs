// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { mapGlass } from '../index.mjs';

test('a map\'s windows are its panels with drops, hung or worn by an object, each in the nearest indoor room', () => {
    const rooms = [{ id: 'porch', type: 'outdoor', rects: [{ x: 0, y: 0, w: 400, h: 100 }] }, { id: 'den', type: 'indoor', rects: [{ x: 0, y: 108, w: 200, h: 300 }] }, { id: 'bed', type: 'indoor', rects: [{ x: 208, y: 108, w: 192, h: 300 }] }];
    const templates = { 'a:window': { components: [{ layers: [{ facade: { panels: [{ width: 80, drops: { state: 'snow' } }] } }] }] }, 'a:chair': { components: [{ layers: [{}] }] } };
    const source = { hasTemplate: id => id in templates, getTemplate: id => templates[id] };
    const glass = mapGlass({ wall_look: { panels: { window: { drops: {} }, picture: {} } }, wall_panels: [{ x: 20, y: 100, w: 90, h: 8, panels: ['picture', 'window'] }, { x: 120, y: 100, w: 40, h: 8, panels: ['picture'] }],
        placements: [{ object: 'a:window', at: [300, 104] }, { object: 'a:chair', at: [50, 200] }, { type: 'lamp' }] }, { rooms, source });
    assert.deepEqual(glass, [{ x: 20, y: 100, w: 90, h: 8, room: 'den', state: 'rain' }, { x: 260, y: 101, w: 80, h: 6, room: 'bed', state: 'snow' }]);
    assert.equal(mapGlass({ wall_look: { panels: { window: { drops: {} } } }, wall_panels: [{ x: 0, y: 0, w: 9, h: 9, panels: ['window'] }] })[0].room, null, 'a map with no rooms');
});
