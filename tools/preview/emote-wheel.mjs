// Her emote stick on the HUD (src/game/mechanics/emote-wheel.mjs): the wheel's slots drawn round the stick while a thumb is
// on it, the one under the thumb lit and named, and let go, made.
import { readEmoteWheel, wheelSlots, pickSlot } from '../../src/game/mechanics/emote-wheel.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const BOX = { emotes: '4 5 16 14', dances: '0 0 24 24' };   // (the boxes their paths are drawn in)

/** `emotes` and `dances.moves` are what it offers, `person` who dances, `pick(of, id)` makes one, `faces()` whether her faces show at all (the Bubbles setting). */
export function mountEmoteWheel(ui, controls, { wheel, emotes, dances, person, pick, faces = () => true }) {
    const W = readEmoteWheel(wheel, 'speech:wheel'), item = id => ui.root.querySelector(`[data-ui="hud"] [data-ui-item="${id}"]`);
    const zone = item('touch_emote'), knob = item('touch_emote_knob'), slots = wheelSlots(W, { emotes, dances: dances.moves });
    const picture = ({ of, path }) => {
        const svg = document.createElementNS(SVG, 'svg'), line = document.createElementNS(SVG, 'path');
        svg.setAttribute('viewBox', BOX[of]); line.setAttribute('d', path); svg.append(line); return svg;
    };
    const layer = document.createElement('div'), name = document.createElement('span'), shown = new Map();
    layer.className = 'emote-wheel'; layer.setAttribute('aria-hidden', 'true'); name.className = 'emote-name';
    for (const slot of slots) {
        const el = document.createElement('i'); el.className = `emote-slot of-${slot.of}`; el.dataset.id = slot.id;
        el.style.setProperty('--x', `${slot.at[0].toFixed(1)}px`); el.style.setProperty('--y', `${slot.at[1].toFixed(1)}px`);
        el.append(picture(slot)); layer.append(el); shown.set(slot, el);
    }
    layer.append(name); zone.append(layer);

    // The knob wears what she is doing: her dance, else the first face.
    let on = null, open = false, offered = slots;
    const wear = slot => knob.replaceChildren(picture(slot));
    const dancing = () => slots.find(s => s.of === 'dances' && s.id === dances.of(person)) ?? null;
    const rest = () => { if (!open) wear(dancing() ?? slots[0]); };
    for (const event of ['start', 'stop']) dances.on(event, ({ person: who }) => { if (who === person) rest(); });
    function light(slot) {
        if (slot === on) return;
        shown.get(on)?.classList.remove('is-picked'); shown.get(slot)?.classList.add('is-picked'); on = slot;
        name.textContent = !slot ? '' : slot === dancing() ? `Stop · ${slot.label}` : slot.label;
        if (slot) { wear(slot); try { navigator.vibrate?.(8); } catch { /* no haptics */ } } else wear(dancing() ?? slots[0]);
    }
    controls.touch.stick('emote', {
        zone, knob, anchor: 'centre', travel: 18,
        onStart() {
            open = true; zone.dataset.wheel = 'open'; layer.classList.toggle('no-faces', !faces());
            offered = faces() ? slots : slots.filter(s => s.of !== 'emotes');
            const now = dancing(); for (const [slot, el] of shown) el.classList.toggle('is-on', slot === now);
        },
        onMove(S) { light(pickSlot(W, offered, S.dx, S.dy)); },
        onEnd(S, event) {
            const slot = on; light(null); open = false; delete zone.dataset.wheel;
            if (slot && !event.cancelled) pick(slot.of, slot.id);
            rest();
        }
    });
    rest();
    return { slots, get open() { return open; }, get picked() { return on?.id ?? null; } };
}
