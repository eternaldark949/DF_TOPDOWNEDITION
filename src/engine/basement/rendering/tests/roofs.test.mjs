// ===== LV0 BASEMENT =====
// Rooms unseen: which part of a map a roof covers, how a room's shadow follows her and the doors, and what is drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOF, ROOM_LOOK, readRoomLook, roofShape, underRoof, easeRooms, roomCoverPackets, heightView } from '../index.mjs';

const room = (id, x, y, w, h, type = 'indoor') => ({ id, type, rects: [{ x, y, w, h }] });
const HOUSE = [room('porch', 0, 0, 400, 100, 'outdoor'), room('den', 8, 108, 192, 284), room('bed', 208, 108, 184, 284)], SIZE = { size: [400, 400] };
const covers = (shape, x, y) => shape.strips.some(s => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);

test('a map\'s room_look is laid over the engine\'s, and false is none', () => {
    assert.deepEqual(readRoomLook(), { ...ROOM_LOOK }); assert.equal(readRoomLook(false), null);
    assert.equal(readRoomLook({ roof: { fill: '#123456' } }).roof.rim, ROOF.rim); assert.equal(readRoomLook({ roof: null }).roof, null);
    assert.throws(() => readRoomLook({ shade: 1 }), /unknown field shade/); assert.throws(() => readRoomLook({ away: 2 }), /0\.\.1/); assert.throws(() => readRoomLook({ roof: { along: 'z' } }), /along x or y/); assert.throws(() => readRoomLook({ roof: { tiles: 1 } }), /unknown field tiles/);
});

test('a roof covers the indoor rooms and their walls, never the porch', () => {
    const shape = roofShape(HOUSE, SIZE);
    assert.deepEqual(shape.loops, [[[0, 100], [400, 100], [400, 400], [0, 400]]], 'one outline, wall and all');
    assert.ok(covers(shape, 204, 200), 'the wall between two rooms'); assert.ok(!covers(shape, 200, 50));
    assert.equal(roofShape(HOUSE.slice(1), SIZE), null, 'no porch to see it from');
    const court = roofShape([room('court', 100, 100, 100, 100, 'outdoor'), { id: 'ring', type: 'indoor', rects: [{ x: 0, y: 0, w: 300, h: 90 }, { x: 0, y: 210, w: 300, h: 90 }, { x: 0, y: 90, w: 90, h: 120 }, { x: 210, y: 90, w: 90, h: 120 }] }], { size: [300, 300] });
    assert.equal(court.loops.length, 2, 'a court is a hole in it'); assert.ok(!covers(court, 150, 150));
});

test('other rooms sit in shadow, less through an open door; the roof comes on from the porch', () => {
    const state = { veil: new Map() }, go = (here, open = 0, more = {}) => { for (let i = 0; i < 240; i++) easeRooms(state, HOUSE, { here, openness: () => open, ...more }); return state; };
    go('den'); assert.deepEqual([...state.veil], [['porch', 0], ['den', 0], ['bed', .45]]); assert.equal(state.roof, 0);
    go('den', 1); assert.ok(Math.abs(state.veil.get('bed') - .45 * .15) < .004, 'the door is open');
    easeRooms(state, HOUSE, { here: 'porch' }); assert.ok(state.roof > 0 && state.roof < .2, 'it fades in');
    assert.equal(go('porch').roof, 1); assert.equal(go('porch', 0, { hidden: true }).roof, .25, 'thin where it would hide her'); assert.equal(go('bed').roof, 0);
});

test('a roof hides a point by the wall only when the camera looks from over the house', () => {
    const shape = roofShape(HOUSE, SIZE), at = [100, 80], from = y => new heightView({ camera: [100, y], eye: 600 });
    assert.equal(underRoof(shape, from(300), at, { height: 120 }), true); assert.equal(underRoof(shape, from(20), at, { height: 120 }), false);
});

test('they are drawn only when there is something to draw', () => {
    const view = new heightView({ camera: [200, 50], eye: 600 }), shape = roofShape(HOUSE, SIZE), draw = (veil, roof, more = {}) => roomCoverPackets({ view, rooms: HOUSE, shape, height: 120, state: { veil: new Map(veil), roof }, ...more });
    assert.equal(draw([['bed', 0]], 0).length, 0); assert.ok(draw([['bed', .4]], 0).length > 0);
    const day = JSON.stringify(draw([], 1)), night = JSON.stringify(draw([], 1, { night: { tint: 'rgba(22,10,48,0.95)', amount: 1 } })), snow = JSON.stringify(draw([], 1, { cover: { snow: 1 } }));
    assert.ok(day.length > 100); assert.notEqual(day, night, 'dark by night'); assert.notEqual(day, snow, 'white under snow');
    assert.equal(roomCoverPackets({ view, rooms: HOUSE, shape: null, state: { veil: new Map(), roof: 1 } }).length, 0);
});
