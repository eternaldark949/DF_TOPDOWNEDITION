// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraSystem } from '../camera.mjs';

test('camera shake uses logical pixels, interpolates in real time and leaves the follow pose intact', () => {
    const camera = new cameraSystem({ zoom: 2, rotation: .4 });
    const actor = { position: [20, 30], getRenderState() {} };
    camera.follow(actor);
    const centre = camera.worldToScreen(actor.position);
    camera.shake({ amplitude: 8, duration: .2, frequency: 15 });
    const displaced = camera.worldToScreen(actor.position);
    assert.ok(Math.abs(Math.hypot(displaced[0] - centre[0], displaced[1] - centre[1]) - 8) < 1e-9);
    camera.screenToWorld(displaced).forEach((value, i) => assert.ok(Math.abs(value - actor.position[i]) < 1e-9));
    camera.updateState(.02, .1);
    assert.ok(Math.abs(Math.hypot(...camera.worldToScreen(actor.position).map((v, i) => v - centre[i])) - 2) < 1e-9);
    camera.updateState(.02, .1);
    assert.notDeepEqual(camera.getView(.5).position, actor.position);
    assert.deepEqual(camera.getView().position, actor.position);
    camera.shake({ amplitude: 5 });
    camera.clearShake();
    assert.deepEqual(camera.getView().position, actor.position);
});
