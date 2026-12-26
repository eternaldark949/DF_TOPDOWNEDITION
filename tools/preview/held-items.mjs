// Art is built once per selection. The rig supplies the grip even while walking and turning.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';

const disk = (x, y, radius, fill) => ({ shape: 'circle', x, y, radius, fill });
const tile = (x, y, width, height, radius, fill) => ({ shape: 'rectangle', x, y, width, height, radius, fill });
const line = (points, stroke, line_width) => ({ shape: 'line', points, stroke, line_width, line_cap: 'round', line_join: 'round' });
const silk = (r, ...colors) => ({ type: 'linear', from: [-r, -r], to: [r, r], stops: colors.map((c, i) => [i / (colors.length - 1), c]) });

function glass(d, mirror) {
    const r = d.rim * 1.35, edge = mirror ? '#94fbff' : '#f0fdff';
    const art = [
        disk(.6, 1, r + .7, '#170f2599'),
        disk(0, 0, r, silk(r, edge, '#6285a3', '#efffff', '#779bb6', edge)),
        disk(0, 0, r - .8, silk(r, '#351632', d.liquid, d.liquid2 ?? d.liquid, '#fff4da'))
    ];
    if (d.glow) art.unshift({ shape: 'glow', radius: r * 2, color: d.liquid, x: 0, y: 0, alpha: .55 });
    if (d.ice) for (const [x, y] of [[-3, -1], [0, -3], [.4, .3]]) art.push(tile(x, y, 2.6, 2.6, .55, '#eaffffc9'));
    if (d.foam) art.push(disk(0, 0, r - 1, '#fff2ddad'));
    if (d.bubbles) for (const [x, y] of [[1, 2], [-1, 1], [2, -.8], [.2, -2]]) art.push(disk(x, y, .52, '#fffde9'));
    if (d.straw) art.push(line([[0, 1], [r, -r], [r + 2, -r]], d.straw, 1.2));
    if (d.garnish === 'olive') art.push(line([[-4, 4], [6, -6]], '#ffeabb', .6), disk(1, -1, 2, '#82962e'), disk(1, -1, .8, '#b82819'));
    if (d.garnish === 'citrus') art.push(disk(r - 1, 0, 2.6, '#fff5ab'), disk(r - 1, 0, 2, '#ff9828'), line([[r - 3, 0], [r + 1, 0]], '#fff6b2', .5));
    art.push(line([[-r + 1, -.4], [-r * .65, -r * .58], [-r * .25, -r + 1]], '#ffffff', .9), disk(1, r - .6, .72, edge));
    return art;
}

function parcel() {
    return [
        tile(-8, -11, 19, 25, 2, '#29132090'),
        tile(-9, -12, 19, 25, 2, '#5d291b'),
        tile(-9, -12, 18, 24, 2, silk(11, '#fff2bd', '#efa64c', '#b4591c')),
        tile(-8, -11, 16, 22, 1.4, silk(11, '#ffe8ac', '#ffb63e', '#f08824')),
        tile(-9, -2, 18, 4, .3, '#532139'),
        tile(-1.7, -12, 3.4, 24, .3, '#682640'),
        tile(-1.3, -12, .45, 24, .2, '#ffd588'),
        tile(3, -9.5, 4, 6, .5, '#fff6d8'),
        ...[4, 5, 5.6].map(x => line([[x, -8.6], [x, -5]], '#633733', .37)),
        disk(0, 0, 5, '#ffc863'), disk(0, 0, 4.25, '#371429'),
        line([[-2, 2], [0, -2.4], [2, 2]], '#ffda79', 1.2),
        line([[-1, .7], [1, .7]], '#ffda79', .8)
    ];
}

function pose(id, sides, bend) {
    const tracks = [];
    for (const side of sides) {
        const sign = side === 'r' ? 1 : -1;
        for (const [joint, rotation, pitch] of [['shoulder', bend * .52, -bend], ['elbow', -bend - .23, bend], ['hand', bend * .48 + .23, 0]])
            for (const [channel, value] of [['rotation', rotation * sign], ['pitch', pitch]])
                tracks.push({ joint: joint + '_' + side, channel, keys: [{ time: 0, value }] });
    }
    return { clip_id: id, loop: true, duration: 1, tracks };
}
const sip = pose('glass_hold', 'r', .78), hold = pose('parcel_hold', 'lr', .86), reach = pose('parcel_reach', 'lr', .15), haul = pose('furniture_hold', 'lr', .3);
const prepared = new WeakSet();
function arms(rig, clip) {
    if (!prepared.has(rig)) {
        for (const c of [sip, hold, reach, haul]) rig.addClip(c);
        prepared.add(rig);
    }
    const layer = 'held_item';
    if (!clip) rig.stop(layer);
    else rig.play(clip.clip_id, { layer, order: 1, fade: .18, mask: [...new Set(clip.tracks.map(t => t.joint))] });
}

export function heldItems(engine, her, wardrobe, amber, weapons, driving, hauling = () => false) {
    const { rigs } = engine.basement.physics;
    let prop, received, last, mirrored, receiver, playerPose, otherPose;
    function clear() {
        if (prop && !prop.destroyed) prop.destroy();
        prop = last = null;
    }
    function grip(actor, box) {
        const right = rigs.getAnchor(actor, 'hand_r');
        if (!box) return right.position;
        const left = rigs.getAnchor(actor, 'hand_l');
        return [(left.position[0] + right.position[0]) / 2, (left.position[1] + right.position[1]) / 2];
    }
    function make(owner, item) {
        const steps = item === parcel ? parcel() : glass(item, wardrobe.mirrored);
        const entity = engine.createEntity({ template: 'engine:decoration', position: owner.position, rotation: owner.rotation,
            elevation: rigs.getAnchor(owner, 'hand_r').height + 4, look: { layer: 5 } });
        entity.set('components', readComponents([{ name: 'held_item', layers: [{ layer: 0, solid: false, steps }] }]));
        return entity;
    }
    function update() {
        const next = amber.recipient ?? amber.deliveredTo;
        const other = next && !next.destroyed ? next : null;
        const free = !driving() && !her.get('dead') && !weapons.attacking && ['holstered', 'empty'].includes(weapons.hands.stage);
        const both = hauling(), item = free && !both && (amber.job ? parcel : wardrobe.drink);
        const box = item === parcel;
        const player = both ? haul : box ? amber.progress ? reach : hold : item ? sip : null;
        const receiving = other && (amber.progress ? reach : hold);
        if (player !== playerPose) { arms(rigs.getRig(her), player); playerPose = player; }
        if (other !== receiver || receiving !== otherPose) {
            if (receiver && !receiver.destroyed && receiver !== other) arms(rigs.getRig(receiver), null);
            if (other) arms(rigs.getRig(other), receiving);
            otherPose = receiving; receiver = other;
        }
        // Transfer the same box. The player's glass can now return independently.
        if (other && other === amber.deliveredTo) {
            if (!received || received.destroyed) {
                if (last === parcel && !prop.destroyed) { received = prop; prop = last = null; }
                else received = make(other, parcel);
            }
            received.moveTo(grip(other, true));
            received.rotateTo(other.rotation + Math.PI);
        } else if (received) {
            if (!received.destroyed) received.destroy();
            received = null;
        }
        if (!item) { if (prop) clear(); return; }
        const at = grip(her, box);
        let angle = her.rotation;
        if (box && amber.progress && other) {
            const end = grip(other, true), t = amber.progress, u = t * t * (3 - 2 * t);
            for (let i = 0; i < 2; i++) at[i] += (end[i] - at[i]) * u;
            // Facing hands see opposite edges of the lid. Keep the label upright through the exchange.
            const turn = other.rotation + Math.PI - angle;
            angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * u;
        }
        if (item !== last || prop?.destroyed || mirrored !== wardrobe.mirrored) {
            clear();
            mirrored = wardrobe.mirrored;
            prop = make(her, item);
            last = item;
        }
        prop.moveTo(at);
        prop.rotateTo(angle);
    }
    engine.ui.on('wardrobe_wear', update);
    engine.registerSystem('held_items', {
        afterPhysics: update,
        levelLeaving() {
            clear();
            if (received && !received.destroyed) received.destroy();
            if (playerPose) arms(rigs.getRig(her), null);
            playerPose = receiver = otherPose = received = null;
        }
    });
}
