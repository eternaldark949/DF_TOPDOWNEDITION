// The native HUD owns the stick elements; Controls owns touch capture and geometry.
export function mountPreviewSticks(ui, controls, weapons) {
    const item = id => ui.root.querySelector('[data-ui="hud"] [data-ui-item="' + id + '"]');
    // classic's cat's paw round the fire stick, and its action dock's Use above it
    controls.touch.buttons([
        [item('touch_use'), 'touchInteract'], [item('touch_flit'), 'touchFlit'], [item('touch_sneak'), 'touchSneak'],
        [item('touch_booster'), 'touchBooster'], [item('touch_holster'), 'touchHolster'], [item('touch_night_vision'), 'touchNightVision'],
        [item('touch_handbrake'), 'touchHandbrake'], [item('touch_dance'), 'touchDance']
    ]);
    const aim = item('touch_aim');
    const face = state => { aim.dataset.stickState = state; };
    controls.touch.stick('move', {
        zone: item('touch_move'), base: item('touch_move_base'), knob: item('touch_move_knob'),
        anchor: 'touch', travel: 60, base_radius: 64, edge: 80
    });
    controls.touch.stick('aim', {
        zone: aim, knob: item('touch_aim_knob'), anchor: 'centre', travel: 74,
        ring: [62, 45], input: 'touchAimFire',
        onStart: () => face('aiming'),
        onMove: sample => face(sample.out ? (weapons.firesOnRelease() ? 'armed' : 'firing') : 'aiming'),
        onEnd: (sample, event) => {
            if (!event.cancelled && sample.out && weapons.firesOnRelease()) {
                weapons.releaseShot([Math.cos(sample.angle), Math.sin(sample.angle)]);
            }
            face('idle');
        }
    });
    face('idle');
}
