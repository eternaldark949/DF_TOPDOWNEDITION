// THE GAME'S FLOW: the title screen and its story list, New Game, the saves, Load, and the quiet autosave when
// the page goes to the background, as classic's menus ran them (reference/classic/app/menu-wiring.js and
// ui/save-slots-pause-menu.js). The screens are data (src/game/data/libraries/screens.json); this hears their events.
// Where she is (the map and her place on it) is kept in every save here; how a map is loaded is the caller's
// `travel`, so the page's fade and level loading stay with the page.

/**
 * Saves are numbered, as many as the page's storage holds (classic had three cards): `save_1`, `save_2`, ... A new save
 * takes the next number. The autosave, made when the app goes to the background, has a slot of its own.
 */
export const AUTOSAVE = 'auto', NEW_SAVE = 'new';
const NUMBERED = /^save_([1-9][0-9]*)$/;
/** The number of a numbered save's slot, or 0 for any other. */
export const saveNumber = slot => Number(NUMBERED.exec(slot)?.[1] ?? 0);

/**
 * Runs the menus' flow on `engine` for `player` (playerState) and her `entity`. `maps` lists the map ids that can be
 * loaded; `travel(map, save)` loads a map (and then restores `save` over it when given) and resolves true when it
 * did; `notify(words)` shows a message; `label()` names the moment for a save card ("Silver Queen · 340 PP");
 * `start` is the player_start record (its `map` is where a new game wakes, and its `scene`, when the engine has that
 * scene, plays once she is there: the story's opening). `page` is the page whose hiding makes
 * the autosave (null for none); `stands()` is the place kept as hers (on a seat, where she will stand up). Returns its calls.
 */
export function gameFlow({ engine, entity, maps, travel, notify = () => {}, label = () => '', start = 'player:start', page = globalThis.document ?? null, stands = () => entity.position }) {
    const { ui, saves } = engine, registry = engine.directory.assets;
    const begin = registry.getResource(start);
    if (!maps.includes(begin.map)) throw new TypeError(`gameFlow: ${start}.map (${begin.map}) is not a map`);
    let busy = false;

    // Where she is: the map and her place on it.
    saves.section('player.place', {
        capture: () => ({ level: engine.active_level?.level_id ?? null, position: [...stands()], rotation: entity.rotation }),
        check: place => {
            if (!place || !maps.includes(place.level) || !Array.isArray(place.position) || place.position.length !== 2 ||
                !place.position.every(Number.isFinite) || !Number.isFinite(place.rotation)) throw new TypeError('player.place: is {level, position: [x, y], rotation}');
        },
        restore: place => engine.basement.physics.updateBody(entity, { position: place.position, rotation: place.rotation, linear_velocity: [0, 0] }),
        reset: () => {}
    });

    /**
     * The lists the save pages read: `saves.slots` (every save to load, the autosave too, newest first) and
     * `saves.write_slots` (a new save on top, then every numbered save to write over). Deleting a save and saving over
     * one each ask twice: the first press marks the save (`confirming` for a delete, `overwriting` for a save over it),
     * the second does it. Pressing anything else's first press moves the mark.
     */
    let pending = null;   // {action: 'delete' | 'overwrite', slot}
    const marked = (action, slot) => pending?.action === action && pending.slot === slot;
    const name = slot => slot === AUTOSAVE ? 'Autosave' : `Save ${saveNumber(slot)}`;
    const written = () => saves.list().filter(entry => !entry.error && (saveNumber(entry.slot) || entry.slot === AUTOSAVE))
        .sort((a, b) => b.saved_at - a.saved_at || saveNumber(b.slot) - saveNumber(a.slot));   // newest first; in the same instant, the higher number
    const row = entry => mark({ slot: entry.slot, base_label: `${name(entry.slot)} · ${entry.label}`, can_delete: true });
    /** Fills in an entry's words for the mark as it stands. */
    function mark(entry) {
        entry.confirming = marked('delete', entry.slot); entry.delete_text = entry.confirming ? 'Delete?' : '✕';
        entry.overwriting = marked('overwrite', entry.slot); entry.label = entry.overwriting ? `Overwrite ${entry.base_label.split(' · ')[0]}?` : entry.base_label;
        return entry;
    }
    function showSlots() {
        const all = written();
        ui.setValue('saves', {
            can_save: !!engine.active_level,
            slots: all.map(row),
            write_slots: [{ slot: NEW_SAVE, label: 'New Save', base_label: 'New Save', can_delete: false, confirming: false, overwriting: false, delete_text: '' }, ...all.filter(entry => saveNumber(entry.slot)).map(row)]
        });
    }
    /** Marks the save waiting for its second press in the lists as they stand: changed in place, so the lists keep their focus. */
    function markPending(next) {
        pending = next;
        for (const path of ['saves.slots', 'saves.write_slots']) for (const entry of ui.getValue(path) ?? []) if (entry.can_delete) mark(entry);
    }
    /** The slot a new save takes: one past the highest number written. */
    const nextSlot = () => `save_${Math.max(0, ...written().map(entry => saveNumber(entry.slot))) + 1}`;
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
            if (begin.scene && engine.scenes?.has(begin.scene)) engine.scenes.play(begin.scene);
            return true;
        });
    }
    /** Writes the moment to `slot` (a numbered save, or NEW_SAVE for the next number). Returns the slot written, or null. */
    function save(slot = NEW_SAVE) {
        if (busy || !engine.active_level) return null;
        const target = slot === NEW_SAVE ? nextSlot() : slot;
        if (!saveNumber(target)) throw new TypeError(`${slot} is not a save slot`);
        saves.save(target, { label: label(), meta: { level: engine.active_level.level_id } });
        pending = null; showSlots();
        return target;
    }
    /** Takes a save away (`AUTOSAVE` too). */
    function remove(slot) {
        if (!saveNumber(slot) && slot !== AUTOSAVE) throw new TypeError(`${slot} is not a save slot`);
        saves.remove(slot); pending = null; showSlots();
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
    ui.on('open', ({ screen }) => { if (screen === 'pause' || screen === 'pause.saves' || screen === 'pause.save') { pending = null; showSlots(); } });
    ui.on('exit', () => notify('TERMINATING SESSION'));
    ui.on('save', ({ data }) => {
        const slot = data?.slot ?? NEW_SAVE;
        if (slot !== NEW_SAVE && saves.has(slot) && !marked('overwrite', slot)) { markPending({ action: 'overwrite', slot }); return; }
        try { const written_to = save(slot); if (written_to) { closeMenus('pause.save'); notify(`MOMENT IMPRINTED · ${name(written_to).toUpperCase()}`); } }
        catch (error) { notify(`COULD NOT SAVE: ${error.message}`); }
    });
    ui.on('delete_save', ({ data }) => {
        const slot = data?.slot; if (!slot || slot === NEW_SAVE) return;
        if (!marked('delete', slot)) { markPending({ action: 'delete', slot }); return; }
        try { remove(slot); notify(`${name(slot).toUpperCase()} FADED`); } catch (error) { notify(`COULD NOT DELETE: ${error.message}`); }
    });
    ui.on('load', ({ data }) => {
        if (!data?.slot) return;
        load(data.slot).then(done => { if (done) notify('MOMENT RECALLED'); }, error => notify(`COULD NOT LOAD: ${error.message}`));
    });

    // The quiet autosave when the app goes to the background (a phone's home button, another tab): its own card,
    // never one of hers, and only while she is in the world (not on the title screen).
    function autosave() {
        if (busy || !engine.active_level || ui.isOpen('main')) return false;
        try { saves.save(AUTOSAVE, { label: label(), meta: { level: engine.active_level.level_id } }); showSlots(); return true; } catch { return false; /* storage full: skip, as classic did */ }
    }
    const hidden = () => { if (page?.visibilityState === 'hidden') autosave(); };
    page?.addEventListener?.('visibilitychange', hidden);

    return {
        newGame, save, load, remove,
        /** Writes the autosave now (she slept). Returns whether it did. */
        autosave,
        get busy() { return busy; },
        /** Stops listening to the page. */
        dispose() { page?.removeEventListener?.('visibilitychange', hidden); }
    };
}
