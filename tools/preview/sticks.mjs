// The native HUD owns the stick elements; Controls owns touch capture and geometry.
//
// The move stick, after classic's initJoystick (engine/player-draw-input.js): full speed at TRAVEL px out. Held at its
// rim (RIM of the way out or more) for HOLD s, she sprints until the thumb eases back inside KEEP. Round it is
// classic's flit ring, its fill her attunement: a fast flick out past RING_IN (at least RING_TRAVEL px at RING_SPEED
// px/ms within RING_WINDOW ms) flits her that way, once, until the thumb comes back inside RING_OUT. A slow push to the
// rim is a sprint, never a flit; a flick is a flit (a sprinting thumb can flick out of the run too).
const TRAVEL = 60, RIM = .95, HOLD = .3, KEEP = .8;
import { tap } from './haptics.mjs';
export const DRIVE_DEAD_ZONE = 7 / TRAVEL;
const RING_IN = 82, RING_OUT = 65, RING_WINDOW = 120, RING_TRAVEL = 24, RING_SPEED = .5;

// The HUD writes the whole caption as text. Split out just the second line on a live target
// change, keeping the button, touch capture and accessible text in place.
function watchAction(button) {
    let previous = '';
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const changes = new MutationObserver(() => {
        const caption = button.textContent;
        const split = caption.indexOf('\n');
        const target = !button.hidden && split >= 0 ? caption.slice(split + 1) : '';
        const old = previous;
        previous = target;
        if (!old || !target || old === target || motion.matches) return;
        const line = document.createElement('span');
        line.className = 'paw-target';
        line.dataset.previous = old;
        line.textContent = target;
        button.replaceChildren(caption.slice(0, split + 1), line);
    });
    changes.observe(button, { childList: true, attributes: true, attributeFilter: ['hidden'] });
}

/** Mounts the HUD's sticks and buttons. `flit(angle)` flits her (true when she went). Returns `{ sprinting() }`. */
export function mountPreviewSticks(ui, controls, weapons, { flit = () => false } = {}) {
    const item = id => ui.root.querySelector('[data-ui="hud"] [data-ui-item="' + id + '"]');
    // classic's cat's paw round the fire stick, and the contextual action above it
    controls.touch.buttons([
        [item('touch_use'), 'touchInteract'], [item('touch_use_also'), 'touchAlso'], [item('touch_flit'), 'touchFlit'], [item('touch_sneak'), 'touchSneak'],
        [item('touch_booster'), 'touchBooster'], [item('touch_holster'), 'touchHolster'], [item('touch_night_vision'), 'touchNightVision'],
        [item('touch_handbrake'), 'touchHandbrake'], [item('touch_dance'), 'touchDance'], [item('touch_grab'), 'touchGrab'], [item('touch_put_back'), 'touchPutBack'], [item('touch_store'), 'touchStore']
    ]);
    watchAction(item('touch_use'));
    watchAction(item('touch_use_also'));
    const aim = item('touch_aim');
    const face = state => { aim.dataset.stickState = state; };
    const ring = item('touch_flit_ring'), now = e => Number.isFinite(e?.timeStamp) && e.timeStamp > 0 ? e.timeStamp : performance.now();
    const cue = name => ring?.animate?.(name === 'flash'
        ? [{ filter: 'drop-shadow(0 0 14px rgba(232, 194, 122, 1)) brightness(1.8)' }, { filter: 'drop-shadow(0 0 6px rgba(190, 140, 255, 0.6))' }]
        : [{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)', filter: 'drop-shadow(0 0 10px rgba(255, 70, 100, 0.95)) hue-rotate(-60deg)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: name === 'flash' ? 350 : 320, easing: 'ease-out' });
    // the sprint: since when the thumb has been at the rim (null: not there), and whether it runs
    let rimSince = null, running = false;
    // the flit ring: armed until it flits, re-armed back inside RING_OUT; the thumb's recent distances out, as classic kept them
    let armed = true, trail = [];
    controls.touch.stick('move', {
        zone: item('touch_move'), base: item('touch_move_base'), knob: item('touch_move_knob'),
        anchor: 'touch', travel: TRAVEL, base_radius: 64, edge: 100,
        onStart: (S, e) => { rimSince = null; running = false; armed = true; trail = [{ t: now(e), far: 0 }]; },
        onMove: (S, e) => {
            const t = now(e), far = S.far;
            if (far >= TRAVEL * RIM) rimSince ??= t;
            else if (far < TRAVEL * KEEP) { rimSince = null; running = false; }
            if (far <= RING_OUT) armed = true;
            // a rested thumb sends nothing: a flick out of a rest arrives as one jump, measured as if it took the whole window
            const last = trail.at(-1);
            if (!last || t - last.t > RING_WINDOW) trail = [{ t: t - RING_WINDOW, far: last?.far ?? 0 }];
            while (trail.length > 1 && t - trail[0].t > RING_WINDOW) trail.shift();
            if (armed && far >= RING_IN && far > trail.at(-1).far && trail.some(p => t > p.t && far - p.far >= RING_TRAVEL && far - p.far >= RING_SPEED * (t - p.t))) {
                armed = false; trail = [];
                if (flit(S.angle)) { cue('flash'); tap(12); }
                else { armed = true; cue('blocked'); }
            }
            trail.push({ t, far });
            if (trail.length > 64) trail.shift();
        },
        onEnd: () => { rimSince = null; running = false; trail = []; }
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
    // With furniture in hand the turn stick stands in the fire stick's place (furnishing.mjs): where it points she turns, the piece swinging round with her.
    controls.touch.stick('turn', {
        zone: item('touch_turn'), knob: item('touch_turn_knob'), anchor: 'centre', travel: 60
    });
    face('idle');
    return {
        /** Whether the move stick sprints: held at its rim for HOLD s (a still thumb sends nothing, so it is timed here). */
        sprinting() {
            if (!running && rimSince !== null && (performance.now() - rimSince) / 1000 >= HOLD) running = true;
            return running;
        }
    };
}
