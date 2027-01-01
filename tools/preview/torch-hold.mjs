// The Luminary Torch in her left hand: its art, and the arm that carries it, held up while it beams.
const arm = (id, shoulder, elbow, hand) => ({ clip_id: id, loop: true, duration: 1, tracks: [['shoulder_l', ...shoulder], ['elbow_l', ...elbow], ['hand_l', ...hand]].flatMap(([joint, rotation, pitch]) =>
    [['rotation', rotation], ['pitch', pitch]].map(([channel, value]) => ({ joint, channel, keys: [{ time: 0, value }] }))) });
const CLIPS = { carry: arm('torch_carry', [-.35, -.78], [.75, .78], [-.4, 0]), out: arm('torch_out', [-.35, -.78], [.75, .78], [-.4, 0]), beam: arm('torch_beam', [-.12, -.2], [.3, .2], [-.18, 0]) };
const LAYER = 'support_hand', TIP = 15;

/** Holds `template`'s art in `her` left hand while `state()` is 'carry', 'beam' or 'out' (snuffed: carried, its flame gone, drawn as `out`; null: not held). `tip()` is where its flame is. */
export function torchHold({ engine, her, template, out = template, state }) {
    const { rigs } = engine.basement.physics, rig = rigs.getRig(her);
    for (const clip of Object.values(CLIPS)) rig.addClip(clip);
    let prop = null, pose = null, shown = null;
    const drop = () => { if (prop && !prop.destroyed) prop.destroy(); prop = null; };
    const tip = () => { const { position: [x, y] } = rigs.getAnchor(her, 'hand_l'), a = her.rotation; return [x + Math.cos(a) * TIP, y + Math.sin(a) * TIP]; };
    engine.registerSystem('torch_hold', {
        afterPhysics() {
            const want = state();
            if (want !== pose) { if (want) rig.play(CLIPS[want].clip_id, { layer: LAYER, order: 6, fade: .14, mask: ['shoulder_l', 'elbow_l', 'hand_l'] }); else rig.stop(LAYER); pose = want; }
            if (!want) return drop();
            const hand = rigs.getAnchor(her, 'hand_l');
            const art = want === 'out' ? out : template; if (art !== shown) { drop(); shown = art; }
            if (!prop || prop.destroyed) prop = engine.createEntity({ template: art, position: hand.position, rotation: her.rotation, elevation: hand.height + 3 });
            prop.moveTo(hand.position); prop.rotateTo(her.rotation);
        },
        levelLeaving() { drop(); if (pose) rig.stop(LAYER); pose = null; }
    });
    return { tip };
}
