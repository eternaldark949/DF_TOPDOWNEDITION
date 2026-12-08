// THE GAME'S FLOW: the title screen and its story list, New Game, the save slots, Load, and the quiet autosave when
// the page goes to the background, as classic's menus ran them (reference/classic/app/menu-wiring.js and
// ui/save-slots-pause-menu.js). The screens are data (src/game/data/libraries/screens.json); this hears their events.
// Where she is (the map and her place on it) is kept in every save here; how a map is loaded is the caller's
// `travel`, so the page's fade and level loading stay with the page.

/** Classic's three save cards (Imprint I, II and III) and the autosave made when the app goes to the background. */
export const SAVE_SLOTS = Object.freeze(['slot_1', 'slot_2', 'slot_3']);
export const AUTOSAVE = 'auto';
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

/**
 * Runs the menus' flow on `engine` for `player` (playerState) and her `entity`. `maps` lists the map ids that can be
 * loaded; `travel(map, save)` loads a map (and then restores `save` over it when given) and resolves true when it
 * did; `notify(words)` shows a message; `label()` names the moment for a save card ("Silver Queen · 340 PP");
 * `start` is the player_start record (its `map` is where a new game wakes). `page` is the page whose hiding makes
 * the autosave (null for none). Returns its calls.
 */
export function gameFlow({ engine, entity, maps, travel, notify = () => {}, label = () => '', start = 'player:start', page = globalThis.document ?? null }) {
    const { ui, saves } = engine, registry = engine.directory.assets;
    const begin = registry.getResource(start);
    if (!maps.includes(begin.map)) throw new TypeError(`gameFlow: ${start}.map (${begin.map}) is not a map`);
    let busy = false;

    // Where she is: the map and her place on it.
    saves.section('player.place', {
        capture: () => ({ level: engine.active_level?.level_id ?? null, position: [...entity.position], rotation: entity.rotation }),
        check: place => {
            if (!place || !maps.includes(place.level) || !Array.isArray(place.position) || place.position.length !== 2 ||
                !place.position.every(Number.isFinite) || !Number.isFinite(place.rotation)) throw new TypeError('player.place: is {level, position: [x, y], rotation}');
        },
        restore: place => engine.basement.physics.updateBody(entity, { position: place.position, rotation: place.rotation, linear_velocity: [0, 0] }),
        reset: () => {}
    });

    /** The cards: those to load from (written slots and the autosave, newest first) and the three to save to. */
    const name = slot => slot === AUTOSAVE ? 'Autosave' : `Imprint ${ROMAN[SAVE_SLOTS.indexOf(slot)] ?? slot}`;
    function showSlots() {
        const written = new Map(saves.list().filter(entry => !entry.error && (SAVE_SLOTS.includes(entry.slot) || entry.slot === AUTOSAVE)).map(entry => [entry.slot, entry]));
        ui.setValue('saves', {
            can_save: !!engine.active_level,
            slots: [...written.values()].map(entry => ({ slot: entry.slot, label: `${name(entry.slot)} · ${entry.label}` })),
            write_slots: SAVE_SLOTS.map(slot => ({ slot, label: `${name(slot)} · ${written.get(slot)?.label ?? 'Empty'}` }))
        });
    }
    showSlots();
    ui.setValue('title', { notice: '' });

    const closeMenus = (...names) => { for (const screen of names) if (ui.isOpen(screen)) ui.close(screen); };
    async function run(work) { if (busy) return false; busy = true; try { return await work(); } finally { busy = false; } }

    /** A new game: every save section back to its start, and she wakes on the start map. */
    function newGame() {
        return run(async () => {
            saves.newGame();
            if (!await travel(begin.map, null)) return false;
            closeMenus('main.story', 'main');
            showSlots();
            return true;
        });
    }
    /** Writes the moment to `slot`. */
    function save(slot) {
        if (busy || !engine.active_level) return false;
        saves.save(slot, { label: label(), meta: { level: engine.active_level.level_id } });
        showSlots();
        return true;
    }
    /** Loads `slot`: its map, then everything in it. Resolves whether it did (an empty or bad save changes nothing). */
    function load(slot) {
        return run(async () => {
            const snapshot = saves.read(slot);
            const level = snapshot?.sections['player.place']?.data?.level;
            if (!snapshot || !maps.includes(level)) return false;
            if (!await travel(level, snapshot)) return false;
            closeMenus('pause.saves', 'pause', 'main.story', 'main');
            return true;
        });
    }

    ui.on('new_game', () => { newGame().catch(error => notify(String(error.message ?? error))); });
    ui.on('timeline_locked', ({ data }) => ui.setValue('title.notice', `TIMELINE ${data?.timeline ?? ''} LOCKED.`));
    ui.on('close', ({ screen }) => { if (screen === 'main.story') ui.setValue('title.notice', ''); });
    ui.on('open', ({ screen }) => { if (screen === 'pause' || screen === 'pause.saves' || screen === 'pause.save') showSlots(); });
    ui.on('exit', () => notify('TERMINATING SESSION'));
    ui.on('save', ({ data }) => {
        const slot = SAVE_SLOTS.includes(data?.slot) ? data.slot : SAVE_SLOTS[0];
        try { if (save(slot)) { closeMenus('pause.save'); notify(`MOMENT IMPRINTED · ${ROMAN[SAVE_SLOTS.indexOf(slot)]}`); } }
        catch (error) { notify(`COULD NOT SAVE: ${error.message}`); }
    });
    ui.on('load', ({ data }) => {
        if (!data?.slot) return;
        load(data.slot).then(done => { if (done) notify('MOMENT RECALLED'); }, error => notify(`COULD NOT LOAD: ${error.message}`));
    });

    // The quiet autosave when the app goes to the background (a phone's home button, another tab): its own card,
    // never one of hers, and only while she is in the world (not on the title screen).
    const hidden = () => {
        if (page?.visibilityState !== 'hidden' || busy || !engine.active_level || ui.isOpen('main')) return;
        try { saves.save(AUTOSAVE, { label: label(), meta: { level: engine.active_level.level_id } }); showSlots(); } catch { /* storage full: skip, as classic did */ }
    };
    page?.addEventListener?.('visibilitychange', hidden);

    return {
        newGame, save, load,
        get busy() { return busy; },
        /** Stops listening to the page. */
        dispose() { page?.removeEventListener?.('visibilitychange', hidden); }
    };
}
