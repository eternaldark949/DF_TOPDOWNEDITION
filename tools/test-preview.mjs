// The engine preview, built and played in Chromium: it boots on the apartment, every map loads from the picker, and
// a walker takes the apartment's exit to the city (its streets alive with traffic and people) and the Silver Queen's
// door back in.
// Run: node --test tools/test-preview.mjs   (needs Playwright with Chromium; skips without it)
// One part of it: PREVIEW_PART=2/4 node --test tools/test-preview.mjs   (CI runs the parts side by side; all of them together are the whole file)
import { test as declare } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { profilerRows, deviceRow, deviceSpeed } from './preview/profiler.mjs';
import { shotSteps } from './preview/shot-effects.mjs';
import { impactHaptics, vibration } from './preview/haptics.mjs';
import { measureInPage, outOfBalance } from './sound-levels.mjs';

// The tests are dealt to the parts like cards, there and back (1 2 3 4 4 3 2 1), so a new one always lands in exactly one.
const [part, parts] = (process.env.PREVIEW_PART ?? '1/1').split('/').map(Number);
if (!(Number.isInteger(part) && Number.isInteger(parts) && part >= 1 && part <= parts)) throw new Error(`PREVIEW_PART is a part of a whole, such as 2/4, not ${process.env.PREVIEW_PART}`);
let dealt = 0;
const test = (...args) => { const k = dealt++ % (2 * parts); if ((k < parts ? k : 2 * parts - 1 - k) === part - 1) declare(...args); };

test('impact haptics use the phone without a rumble-capable controller and cancel on the previous output', () => {
    const calls = [], gamepad = { pad: {}, rumble: (ms, strength) => calls.push(['controller', ms, strength]) };
    const pulse = impactHaptics(gamepad, { vibrate: ms => calls.push(['phone', ms]) });
    pulse(89.6, .2);
    gamepad.pad.vibrationActuator = { playEffect() {} };
    pulse(240, 1);
    pulse(0, 0);
    assert.deepEqual(calls, [['phone', 90], ['phone', 0], ['controller', 240, 1], ['controller', 0, 0]]);
    assert.doesNotThrow(() => impactHaptics({ pad: null }, {})(90, .2));
});

const root = join(fileURLToPath(import.meta.url), '../..');
let chromium = null; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}
// The page the tests play is built here, from the source as it stands: it is never committed.
if (chromium) execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs'), '--check']);
// A key press on a menu, pressed again until `until` holds (up to four times): a press that waits through a frame longer than
// the controls' queue_wait_time (0.8 s, as a loaded CI runner can take while a menu opens) is dropped, so the step would never come.
const pressUntil = async (page, key, until, arg) => {
    for (let i = 0; i < 4; i++) { await page.keyboard.press(key); try { await page.waitForFunction(until, arg, { timeout: 4000 }); return; } catch {} }
    await page.waitForFunction(until, arg, { timeout: 1000 });
};
// One step down a screen's menu: ArrowDown until its focused item is another.
const stepDown = async (page, screen) => {
    const was = await page.evaluate(s => document.querySelector(`[data-ui="${s}"] .is-focus`)?.dataset.uiItem ?? null, screen);
    await pressUntil(page, 'ArrowDown', ([s, w]) => (document.querySelector(`[data-ui="${s}"] .is-focus`)?.dataset.uiItem ?? null) !== w, [screen, was]);
};
// The inventory pill that holds an item, by the id its parts carry (run in the page: shelf, then place on the shelf).
const pillOf = id => { for (const [i, shelf] of preview.ui.getValue('inventory.sections').entries()) { const j = shelf.items.findIndex(item => item.id === id); if (j >= 0) return `inventory_sections.${i}.inventory_items.${j}`; } return null; };

test('asked by strength, a phone gives a weaker pulse as a shorter one, and the Vibration setting stops them all', () => {
    const calls = [], buzz = impactHaptics({ pad: null }, { vibrate: ms => calls.push(ms) }, { by_strength: true });
    buzz(30, 1); buzz(30, .2); assert.ok(calls[0] === 30 && calls[1] < 20 && calls[1] >= 8);
    vibration.on = false; try { buzz(30, 1); assert.equal(calls.length, 2); buzz(0, 0); assert.equal(calls.at(-1), 0, 'one running still stops'); } finally { vibration.on = true; }
});

test('the compact preview unpacks its data and opens the city offline', { skip: !chromium && 'Playwright is not installed', timeout: 90000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preview-')), out = join(dir, 'compact.html');
    let browser;
    try {
        execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs'), '--compact', '--check', '--out', out]);
        browser = await chromium.launch();
        const page = await browser.newPage({ offline: true }), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(pathToFileURL(out).href + '?nomenu&map=sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        assert.equal(await page.locator('#preview-data').count(), 0, 'released the compressed payload');
        assert.deepEqual(errors, []);
    } finally {
        await browser?.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

test('the preview boots, loads every map and travels between the apartment and the city', { skip: !chromium && 'Playwright is not installed', timeout: 240000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preview-')), out = join(dir, 'preview.html');
    execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs'), '--check', '--out', out]);
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(pathToFileURL(out).href);
        await page.waitForFunction(() => window.preview?.active_level, null, { timeout: 60000 });
        const state = () => page.evaluate(() => ({ level: preview.active_level?.level_id, at: [...preview.basement.elements.getEntities({ kind: 'character' })[0].position], prompt: document.getElementById('prompt').classList.contains('show') ? document.getElementById('exit-label').textContent : null }));
        assert.equal((await state()).level, 'apt_949', 'it opens in the apartment');
        // The main menu (engine UI, screens from data) is up over a paused game; Start New Game lets the game run.
        const screens = () => page.evaluate(() => ({ stack: preview.ui.stack, paused: preview.paused, input: preview.basement.controls.input_context }));
        await page.waitForFunction(() => preview.ui.isOpen('main'), null, { timeout: 10000 });
        assert.deepEqual(await screens(), { stack: ['hud', 'main'], paused: true, input: 'menu' });
        // A click on the words of a row works as Enter would (the words are labels inside the pressable row): Start New
        // Game opens classic's story list, where 747 is still locked and 949 starts the game in her apartment.
        // Load Saved Game on the title opens the saves page over the title, where it can be seen and tapped (not under it).
        await page.click('[data-ui-item="load_game_text"]'); await page.waitForFunction(() => preview.ui.isOpen('pause.saves'));
        assert.ok(await page.evaluate(() => { const back = document.querySelector('[data-ui="pause.saves"] [data-ui-item="back"]').getBoundingClientRect();
            return !!document.elementFromPoint(back.x + back.width / 2, back.y + back.height / 2)?.closest('[data-ui="pause.saves"]'); }), 'the saves page is on top of the title');
        await page.click('[data-ui="pause.saves"] [data-ui-item="back"]'); await page.waitForFunction(() => !preview.ui.isOpen('pause.saves'));
        await page.click('[data-ui-item="new_game_text"]'); await page.waitForFunction(() => preview.ui.isOpen('main.story'));
        await page.click('[data-ui-item="story_747_text"]'); await page.waitForFunction(() => preview.ui.getValue('title.notice') === 'TIMELINE 747 LOCKED.');
        await page.click('[data-ui-item="story_949_text"]'); await page.waitForFunction(() => !preview.ui.isOpen('main') && !previewFlow.busy);
        // New Game plays the opening scene (player:start.scene) over the game; stopping it gives the game back.
        await page.waitForFunction(() => preview.ui.isOpen('scene'), null, { timeout: 10000 });
        assert.deepEqual(await screens(), { stack: ['hud', 'scene'], paused: false, input: 'menu' });
        await page.evaluate(() => previewScenes.scenes.stop());
        await page.waitForFunction(() => !preview.ui.isOpen('scene') && !previewFlow.busy && preview.active_level?.level_id === 'apt_949', null, { timeout: 30000 });
        assert.deepEqual(await screens(), { stack: ['hud'], paused: false, input: 'gameplay' });
        // Escape pauses into the pause menu. Settings comes after Save, Load, Inventory, Map, Team Management, Augments and Scenes.
        await pressUntil(page, 'Escape', () => preview.ui.isOpen('pause'));
        assert.deepEqual(await screens(), { stack: ['hud', 'pause'], paused: true, input: 'menu' });
        assert.equal(await page.evaluate(() => document.querySelector('[data-ui-item="mini_map"] canvas')?.getBoundingClientRect().width), 0, 'the minimap is the HUD\'s alone: it does not spread over the pause menu');
        for (let i = 0; i < 8; i++) await stepDown(page, 'pause'); await pressUntil(page, 'Enter', () => preview.ui.isOpen('pause.settings'));
        await page.waitForFunction(() => preview.ui.isOpen('pause.settings'));
        const sky = await page.evaluate(() => preview.weather.state);
        await stepDown(page, 'pause.settings'); await pressUntil(page, 'ArrowRight', sky => preview.weather.state !== sky, sky);   // Weather: one choice on
        await page.waitForFunction(sky => preview.weather.state !== sky, sky);
        // The wardrobe's pickers list the cosmetics whose garments are built: a click steps to the next one.
        const outfit = page.locator('[data-ui="pause.settings"] [data-ui-item="wardrobe_outfit"]'), hair = page.locator('[data-ui="pause.settings"] [data-ui-item="wardrobe_wig"]');
        assert.deepEqual(await page.evaluate(() => ['outfit', 'wig', 'skin'].map(k => preview.ui.getValue('wardrobe.' + k))), ['none', 'none', 'none']);
        await hair.click();
        await page.evaluate(() => { preview.ui.setValue('wardrobe.outfit', 'outfit_sorcerer_long'); preview.ui.setValue('wardrobe.skin', 'skin_ebony'); });
        await page.waitForFunction(() => /Street Sorcerer \(Long Sleeve\)/.test(document.querySelector('[data-ui="pause.settings"] [data-ui-item="wardrobe_outfit"]').textContent));
        assert.match(await hair.textContent(), /Midnight Afro/, 'the first wig in the catalog');
        await page.evaluate(() => preview.ui.setValue('wardrobe.wig', 'wig_ponytail_black'));
        await page.waitForFunction(() => /Sorcerer's Tail/.test(document.querySelector('[data-ui="pause.settings"] [data-ui-item="wardrobe_wig"]').textContent));
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !preview.ui.isOpen('pause'));
        assert.deepEqual(await screens(), { stack: ['hud'], paused: false, input: 'gameplay' });
        assert.equal(await page.evaluate(() => document.querySelector('[data-ui-item="location"]').textContent), 'Silver Queen Apartments', 'the HUD reads the place it is in');
        const grain = () => page.evaluate(() => {
            const el = document.querySelector('.ui-grain');
            if (!el) return null;
            const css = getComputedStyle(el);
            return { blend: css.mixBlendMode, opacity: css.opacity, moving: css.animationName, size: css.backgroundSize,
                duration: css.animationDuration, embedded: css.backgroundImage.startsWith('url("data:image/png;base64,') };
        });
        assert.deepEqual(await grain(), { blend: 'overlay', opacity: '0.2', moving: 'ui-grain', size: '192px 192px',
            duration: '0.84s', embedded: true }, 'the offline preview uses the same gameplay grain as Classic');
        await page.evaluate(() => preview.ui.setValue('options.film_grain', false)); assert.equal(await grain(), null, 'and the setting takes it away');
        await page.evaluate(() => preview.ui.setValue('options.film_grain', true));
        const wardrobe = () => page.evaluate(() => {
            const { elements, rigs } = preview.basement.physics;
            const walker = elements.getEntities({ kind: 'character' }).find(entity => entity.name === 'walker');
            return {
                id: walker.entity_id,
                top: walker.get('look').values.top ?? null, skin: walker.get('look').values.skin,
                tail: walker.hasComponent('ponytail_0'),
                segments: rigs.getPhysicalChains(walker).find(chain => chain.chain_id === 'ponytail')?.segments.length ?? 0
            };
        });
        await page.waitForFunction(() => preview.ui.getValue('wardrobe.wig') === 'wig_ponytail_black' &&
            preview.basement.physics.elements.getEntities({ kind: 'character' })[0].hasComponent('ponytail_0'));
        const dressed = await wardrobe();
        assert.deepEqual(dressed, { id: dressed.id, top: '#1a0a2a', skin: '#2b1a12', tail: true, segments: 6 });

        // Clear just the wig, leaving the outfit equipped and the player on the same entity.
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => preview.ui.isOpen('pause'));
        await page.locator('[data-ui="pause"] [data-ui-item="settings"]').first().click();
        await page.waitForFunction(() => preview.ui.isOpen('pause.settings'));
        await hair.click();   // past the only built wig, back to her own hair
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
        await page.waitForFunction(() => !preview.paused &&
            !preview.basement.physics.elements.getEntities({ kind: 'character' })[0].hasComponent('ponytail_0'));
        assert.deepEqual(await wardrobe(), { ...dressed, tail: false, segments: 0 });
        // She owns only the starting pieces. Neural Systems' counter sells the rest (Buy, then Sure?): a piece bought takes
        // its price and goes on, and one she owns cannot be bought again.
        const bought = await page.evaluate(() => {
            const shop = previewNeuralStore, before = previewWardrobe.owns('outfit_gold');
            previewPlayer.earn(400 + 200 + 250);
            const buys = ['outfit_gold', 'leg_thigh_bands', 'leg_hose_stripe'].map(id => [shop.buy(id), shop.buy(id)]);
            const gold = shop.offers('outfit').find(o => o.object === 'outfit_gold');
            return { before, buys, again: shop.buy('outfit_gold'), money: previewPlayer.money, gold: [gold.button, gold.can],
                sells: ['acc_mirror_glass', 'outfit_casual'].map(id => shop.offers('outfit').concat(shop.offers('wig')).some(o => o.object === id)) };
        });
        assert.deepEqual(bought, { before: false, buys: [['asking', 1], ['asking', 1], ['asking', 1]], again: null, money: 100, gold: ['Owned', false], sells: [false, false] });
        // The phone (P): the world runs on behind it, but its NEU.ME app pauses the game, puts a piece on at once, and Escape twice puts the phone away.
        await page.keyboard.press('p'); await page.waitForFunction(() => preview.ui.isOpen('phone'));
        // UMaps comes first, as classic listed it; NEU.ME is beside it.
        await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await page.waitForFunction(() => preview.ui.isOpen('phone.neume'));
        // It opens out of its icon behind its launch screen (classic's app-launch), which then gives way to the app.
        await page.waitForFunction(() => document.querySelector('.app-splash')?.style.getPropertyValue('--acc') === '#ff4fe0');
        await page.waitForFunction(() => !document.querySelector('.app-splash'));
        assert.deepEqual(await page.evaluate(() => preview.ui.getValue('wardrobe.tabs').map(t => t.category)), ['outfit', 'wig', 'skin', 'legwear', 'hat', 'jewelry', 'accessory'], 'the tabs with something ready to wear, in the data\'s order');
        const gold = await page.evaluate(() => preview.ui.getValue('wardrobe.cards').findIndex(c => c.id === 'outfit_gold'));
        await page.click(`[data-ui="phone.neume"] [data-ui-item="cards.${gold}"]`);
        await page.waitForFunction(() => preview.basement.physics.elements.getEntities({ kind: 'character' })[0].get('look').values.top === '#daa520');
        assert.equal(await page.evaluate(() => preview.paused), true, 'dressed while the game waits');
        assert.equal(await page.evaluate(() => preview.ui.getValue('wardrobe.outfit')), 'outfit_gold', 'the settings picker follows the phone');
        await page.click('[data-ui="phone.neume"] [data-ui-item="tabs.3"]');
        await page.waitForFunction(() => preview.ui.getValue('wardrobe.cards')[0]?.category === 'legwear');
        assert.deepEqual(await page.evaluate(() => preview.ui.getValue('wardrobe.cards').map(c => c.id)), ['leg_thigh_bands', 'leg_hose_stripe'], 'NEU.ME lists only what she owns');
        assert.equal(await page.evaluate(() => preview.ui.getValue('wardrobe.cards').filter(c => c.on).length), 2, 'legwear layers: bands and tights at once');
        await page.click('[data-ui="phone.neume"] [data-ui-item="cards.0"]');
        assert.deepEqual(await page.evaluate(() => preview.ui.getValue('wardrobe.cards').filter(c => c.on).map(c => c.id)), ['leg_hose_stripe'], 'a tap takes one off');
        await page.click('[data-ui="phone.neume"] [data-ui-item="tabs.6"]');
        await page.waitForFunction(() => preview.ui.getValue('wardrobe.cards')[0]?.category === 'accessory');
        const pours = await page.evaluate(() => preview.ui.getValue('wardrobe.cards').filter(c => c.category === 'pour').map(c => c.id));
        assert.equal(pours.length, 9);
        await page.locator('.nm-card').filter({ hasText: 'Neon Cocktail' }).click();
        assert.equal(await page.evaluate(() => previewWardrobe.drink?.name), 'Neon Cocktail');
        await page.click('[data-ui="phone.neume"] [data-ui-item="cards.0"]');
        assert.equal(await page.evaluate(() => previewWardrobe.drink), null);
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !preview.ui.isOpen('phone') && !preview.paused);
        // Every map from the picker.
        const maps = await page.evaluate(async () => {
            const out = {}, select = document.getElementById('maps');
            for (const id of [...select.options].map(o => o.value)) {
                select.value = id; select.dispatchEvent(new Event('change'));
                const t0 = performance.now(); while (preview.active_level?.level_id !== id && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 50));
                out[id] = preview.active_level?.level_id === id;
            }
            return out;
        });
        assert.equal(Object.keys(maps).length, 26); assert.deepEqual(Object.entries(maps).filter(([, ok]) => !ok), [], 'every map loads');
        // Into the apartment, onto its exit, and out to the city.
        const go = id => page.evaluate(async id => { const s = document.getElementById('maps'); s.value = id; s.dispatchEvent(new Event('change')); while (preview.active_level?.level_id !== id) await new Promise(r => setTimeout(r, 50)); }, id);
        const put = at => page.evaluate(at => { const e = preview.basement.elements.getEntities({ kind: 'character' })[0]; preview.basement.physics.updateBody(e, { position: at }); }, at);
        const until = (test, ms = 30000) => page.waitForFunction(test, null, { timeout: ms });
        await go('apt_949');
        await page.keyboard.press('Escape');
        await page.locator('[data-ui="pause"] [data-ui-item="map"]').click();
        const chart = page.locator('[data-ui="pause.map"] canvas');
        await chart.waitFor();
        // The starting bedroom is charted. The living room remains hidden until entered.
        await until(() => previewMap.at([1060, 380]));
        const [bedX, bedY] = await page.evaluate(() => previewMap.at([1060, 380]));
        await chart.click({ position: { x: bedX, y: bedY } });
        await until(() => previewGuidance.pin?.map === 'apt_949');
        await page.click('[data-ui-item="map_clear"]');
        await until(() => !previewGuidance.pin);
        // The freelancer menu's shared sidebar: Inventory swaps the map's middle for the inventory's, fading, while the
        // sidebar and Back hold still (handed over, not played again); Map swaps back.
        await page.click('[data-ui="pause.map"] [data-ui-item="nav_inventory"]');
        await until(() => preview.ui.isOpen('pause.inventory') && !preview.ui.isOpen('pause.map'));
        assert.deepEqual(await page.evaluate(() => {
            const page = document.querySelector('[data-ui="pause.inventory"]'), moving = id => page.querySelector(`[data-ui-item="${id}"]`).getAnimations().length > 0;
            return [moving('fl_left'), moving('back'), moving('centre'), page.getAnimations().length > 0];
        }), [false, false, true, false], 'only the middle fades');
        await page.click('[data-ui="pause.inventory"] [data-ui-item="nav_map"]');
        await until(() => preview.ui.isOpen('pause.map') && !preview.ui.isOpen('pause.inventory'));
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
        await page.locator('[data-ui-item="mini_map"] canvas').waitFor();
        await page.evaluate(() => previewGuidance.setPin('sdc', [1075, 2700], 'City waypoint'));
        await until(() => previewGuidance.guide?.exit?.target === 'sdc');
        await put([700, 880]);
        await until(() => document.getElementById('prompt').classList.contains('show'));
        assert.equal((await state()).prompt, 'Down to Lobby'); assert.equal(await page.locator('#exit-also-label').textContent(), 'Exit to City');
        await page.keyboard.press('x'); await until(() => preview.active_level?.level_id === 'sdc');   // (the door's second way: past the lobby)
        await until(() => previewGuidance.guide?.points.length > 1 && !previewGuidance.guide.exit);
        assert.equal(await page.evaluate(() => previewGuidance.pin.label), 'City waypoint');
        assert.equal(await page.locator('[data-ui-item="mini_map"]').textContent(), '');
        assert.equal(await page.locator('[data-ui-item="mini_waypoint"]').count(), 0, 'the minimap stays text-free with an active waypoint');
        await page.evaluate(() => previewGuidance.clearPin());
        const outside = await state();
        assert.ok(Math.abs(outside.at[0] - 867.5) < 2 && outside.at[1] > 2440 && outside.at[1] < 2470, `out of the Silver Queen's door onto the street (${outside.at})`);
        assert.equal(outside.prompt, null, 'the apartment\'s exit prompt went with the apartment');
        // The keys walk (up the steps), and on the door's mat the prompt shows. (The city's traffic and people slow a
        // software-drawn frame enough that a walker can cross the mat between two looks, so it is stood on it.)
        // Held until it has walked: on a slow software-drawn runner 400 ms can be only a few frames.
        await page.keyboard.down('w');
        await page.waitForFunction(y => preview.basement.elements.getEntities({ kind: 'character' })[0].position[1] < y - 5, outside.at[1], { timeout: 5000 }).catch(() => {});
        await page.keyboard.up('w');
        assert.ok((await state()).at[1] < outside.at[1] - 5, 'w walks up');
        const mat = await page.evaluate(() => { const b = preview.active_level.getExits().find(x => x.label === 'Enter the Silver Queen').bounds; return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; });
        await put(mat); await until(() => document.getElementById('prompt').classList.contains('show'));
        assert.equal((await state()).prompt, 'Enter the Silver Queen');
        // Street life is kept round the player, so it fills in over the first seconds after arriving.
        await until(() => preview.active_level.agents.getStatistics().agents > 20);   // (a slow CI runner can take over 15 s)
        assert.equal(await page.locator('#exit-also-label').textContent(), 'Home · 949');
        await page.keyboard.press('x'); await until(() => preview.active_level?.level_id === 'apt_949');
        const inside = await state();
        assert.ok(inside.at[1] < 860 && Math.abs(inside.at[0] - 700) < 2, `back inside, above its exit (${inside.at})`);
        // Save Game keeps where she is and the clock in the engine's save; out in the city at another hour, the
        // slot's Load brings both back, and the main menu's Load lists it.
        // Her state: 100 PP and the loadout at the start; a bubble tea bought and drunk from the inventory page shows its
        // effect on the HUD and quickens her step.
        assert.deepEqual(await page.evaluate(() => [previewPlayer.health, previewPlayer.money, previewPlayer.inventory.entries({ category: 'weapon' }).length]), [100, 100, 9]);
        assert.ok(await page.evaluate(() => previewPlayer.buy('items:bubble_tea')));
        await page.evaluate(() => preview.ui.open('pause')); await until(() => preview.ui.isOpen('pause'));
        await page.click('[data-ui="pause"] [data-ui-item="inventory"]'); await until(() => preview.ui.isOpen('pause.inventory'));
        // Classic's pills: a tap on a pill opens its gold diamond, and the action that slides out drinks the tea.
        const tea = await page.evaluate(pillOf, 'items:bubble_tea');
        await page.click(`[data-ui="pause.inventory"] [data-ui-item="${tea}"]`);
        await page.click(`[data-ui="pause.inventory"] [data-ui-item="${tea}.pill_menu.pill_consume"]`);
        // (bubble tea asks what she will let it give her)
        await until(() => preview.ui.isOpen('mix')); await page.getByText('Bubble Shield').click();
        await until(() => !preview.ui.isOpen('mix') && preview.ui.getValue('player.effects').length === 1);
        assert.equal(await page.evaluate(() => previewPlayer.value('speed', 70)), 84);
        // A pill dragged by its diamond moves down its shelf, the order is kept, and the press that dragged it opens nothing.
        const weapons = await page.evaluate(() => preview.ui.getValue('inventory.sections').find(s => s.id === 'weapons').items.map(item => item.id));
        const first = await page.evaluate(pillOf, weapons[0]), second = await page.evaluate(pillOf, weapons[1]);
        // Consuming the tea rebuilds the shelf. Wait for its new grip before measuring.
        const handle = page.locator(`[data-ui="pause.inventory"] [data-ui-item="${first}.pill_node"]`);
        await handle.waitFor({ state: 'visible' });
        // (a box is null until the rebuilt row has laid out: ask again until both are there)
        const boxOf = async locator => { for (let i = 0; i < 40; i++) { const box = await locator.boundingBox(); if (box) return box; await page.waitForTimeout(50); } return locator.boundingBox(); };
        const grip = await boxOf(handle);
        const below = await boxOf(page.locator(`[data-ui="pause.inventory"] [data-ui-item="${second}"]`));
        const gx = grip.x + grip.width / 2, gy = grip.y + grip.height / 2;
        await page.mouse.move(gx, gy); await page.mouse.down();
        await page.mouse.move(gx, gy + 12, { steps: 3 }); await page.mouse.move(gx, below.y + below.height * 0.8, { steps: 10 }); await page.mouse.up();
        await page.waitForFunction(([a, b]) => { const ids = preview.ui.getValue('inventory.sections').find(s => s.id === 'weapons').items.map(item => item.id); return ids[0] === b && ids[1] === a; }, [weapons[0], weapons[1]], { timeout: 10000 });
        assert.deepEqual(await page.evaluate(() => preview.saves.capture().sections['inventory.order']?.data?.slice(0, 2) ?? null), [weapons[1], weapons[0]]);
        assert.equal(await page.evaluate(() => preview.ui.getValue('inventory.sections').some(s => s.items.some(item => item.open))), false);
        await page.keyboard.press('Escape'); await until(() => !preview.ui.isOpen('pause.inventory'));
        assert.match(await page.evaluate(() => document.querySelector('[data-ui-item="effects.0"]').textContent), /BUBBLE FEVER · BUBBLE SHIELD · 2h 00m/);
        // What she wears goes in the save too.
        await page.evaluate(() => { preview.ui.setValue('wardrobe.outfit', 'outfit_gold'); preview.ui.setValue('wardrobe.wig', 'wig_ponytail_black'); });
        await page.click('[data-ui="pause"] [data-ui-item="save"]'); await until(() => preview.ui.isOpen('pause.save'));
        assert.deepEqual(await page.evaluate(() => preview.ui.getValue('saves.write_slots').map(s => s.label)), ['New Save']);
        await page.click('[data-ui="pause.save"] [data-ui-item="slots.0.pick"]');
        await until(() => preview.ui.getValue('saves.slots').length === 1 && !preview.ui.isOpen('pause.save'));
        const kept = await page.evaluate(() => ({ clock: preview.time.time_of_day, slot: preview.ui.getValue('saves.slots')[0] }));
        assert.match(kept.slot.label, /^Save 1 · Silver Queen Apartments · 70 PP$/);
        await page.keyboard.press('Escape'); await until(() => !preview.paused);
        await page.evaluate(() => { preview.time.setTime({ hour: (preview.time.hour + 5) % 24 }); previewPlayer.spend(70); previewPlayer.status.clear('player');
            preview.ui.setValue('wardrobe.outfit', 'none'); preview.ui.setValue('wardrobe.wig', 'none'); });
        await go('sdc');
        await page.evaluate(() => preview.ui.open('pause.saves')); await until(() => preview.ui.isOpen('pause.saves'));
        await page.click('[data-ui="pause.saves"] [data-ui-item="slots.0.pick"]');
        await until(() => preview.active_level?.level_id === 'apt_949' && !preview.ui.isOpen('pause.saves'));
        const loaded = await state();
        assert.ok(Math.abs(loaded.at[0] - inside.at[0]) < 2 && Math.abs(loaded.at[1] - inside.at[1]) < 2, `back where she was saved (${loaded.at})`);
        const gap = await page.evaluate(() => preview.time.time_of_day) - kept.clock;
        assert.ok(gap >= 0 && gap < 600, `and at the hour she was saved (${gap} s on)`);
        assert.deepEqual(await page.evaluate(() => [previewPlayer.money, previewPlayer.status.has('player', 'status:neon_rush')]), [70, true], 'with her money and her drink');
        assert.deepEqual(await page.evaluate(() => ['outfit', 'wig'].map(k => preview.ui.getValue('wardrobe.' + k))), ['outfit_gold', 'wig_ponytail_black'], 'and dressed as she was');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('the touch HUD moves and aims independently, and only an armed sniper release fires', { skip: !chromium && 'Playwright is not installed', timeout: 90000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preview-touch-')), out = join(dir, 'preview.html');
    execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs'), '--out', out]);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(out).href + '?nomenu');
        const aim = page.locator('[data-ui-item="touch_aim"]'), move = page.locator('[data-ui-item="touch_move"]');
        await aim.waitFor({ timeout: 30000 });
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        const a = await aim.boundingBox(), m = await move.boundingBox();
        const right = { id: 2, x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) };
        const left = { id: 1, x: Math.round(m.x + m.width / 2), y: Math.round(m.y + m.height / 2) };
        const walked = { ...left, x: left.x + 38 }, aimed = { ...right, y: right.y - 33 }, armed = { ...right, y: right.y - 73 };
        const button = id => page.locator(`[data-ui="hud"] [data-ui-item="${id}"]`);
        const action = button('touch_use');
        await action.waitFor({ state: 'hidden' });
        await page.setViewportSize({ width: 844, height: 390 });
        await page.waitForFunction(() => document.querySelector('[data-ui-item="touch_aim"]').getBoundingClientRect().left > 500);
        const land = await aim.boundingBox(), cx = land.x + land.width / 2, cy = land.y + land.height / 2;
        assert.ok(844 - cx >= 145 && 390 - cy >= 110, 'thumb clearance at right and bottom');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => document.querySelector('[data-ui-item="touch_aim"]').getBoundingClientRect().top > 500);
        await button('pause_button').tap();
        await page.locator('[data-ui="pause"] [data-ui-item="inventory"]').tap();
        // A tap on the rifle's pill opens its diamond; the action equips it, and again takes it off.
        const rifle = await page.evaluate(pillOf, 'items:sniper_sara');
        const equip = async () => { await page.locator(`[data-ui="pause.inventory"] [data-ui-item="${rifle}"]`).tap(); await page.locator(`[data-ui="pause.inventory"] [data-ui-item="${rifle}.pill_menu.pill_equip"]`).tap(); };
        await equip();
        await page.waitForFunction(() => previewPlayer.inventory.equipped('weapon') === 'items:sniper_sara');
        // The pill shows it as worn at the UI's next poll, not in the same frame.
        await page.waitForFunction(id => document.querySelector(`[data-ui="pause.inventory"] [data-ui-item="${id}"]`)?.classList.contains('is-active'), rifle);
        await equip();
        await page.waitForFunction(() => previewPlayer.inventory.equipped('weapon') === null);
        await equip();
        await page.waitForFunction(() => previewPlayer.inventory.equipped('weapon') === 'items:sniper_sara');
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
        await page.waitForFunction(() => !preview.paused && preview.basement.elements.getEntities().some(e => e.template_id === 'weapons:sniper_sara'));
        await button('touch_sneak').tap();
        await page.waitForFunction(() => previewMoves.sneaking);
        await button('touch_sneak').tap();
        await page.waitForFunction(() => !previewMoves.sneaking);
        await button('touch_night_vision').tap();
        await page.waitForFunction(() => preview.ui.getValue('night_vision'));
        await button('touch_night_vision').tap();
        await page.waitForFunction(() => !preview.ui.getValue('night_vision'));
        await page.evaluate(() => {
            window.previewFlashes = 0;
            preview.basement.physics.on('entityRegistered', ({ entity }) => {
                if (entity.template_id === 'weapons:flash') window.previewFlashes++;
            });
        });
        await page.waitForFunction(() => preview.basement.elements.getEntities().some(e => e.template_id === 'weapons:sniper_sara'));
        await touch('touchStart', [left, right]);
        await touch('touchMove', [walked, aimed]);
        await page.waitForFunction(() => {
            const controls = preview.basement.controls;
            return controls.direction('move')[0] > .3 && controls.direction('aim')[1] < -.2;
        });
        await page.waitForFunction(() => previewPlayer.entity.motor.intent?.speed === 175);
        assert.equal(await aim.getAttribute('data-stick-state'), 'aiming');
        for (const [dx, dy] of [[74, 0], [52, 52], [0, 74]]) {
            await touch('touchMove', [walked, { ...right, x: right.x + dx, y: right.y + dy }]);
            assert.equal(await aim.getAttribute('data-stick-state'), 'armed');
        }
        await touch('touchMove', [walked, armed]);
        assert.equal(await aim.getAttribute('data-stick-state'), 'armed');
        await touch('touchCancel', []);
        assert.equal(await aim.getAttribute('data-stick-state'), 'idle');
        assert.equal(await page.evaluate(() => window.previewFlashes), 0);

        await touch('touchStart', [right]);
        await touch('touchMove', [armed]);
        await touch('touchEnd', []);
        await page.waitForFunction(() => window.previewFlashes === 1);
        await page.evaluate(() => {
            const physics = preview.basement.physics;
            physics.isPlacementClear = () => false;
        });
        // Holding the paw's holster button arms a quick draw, as classic's did.
        const holsterBox = await button('touch_holster').boundingBox();
        const holsterAt = { id: 3, x: Math.round(holsterBox.x + holsterBox.width / 2), y: Math.round(holsterBox.y + holsterBox.height / 2) };
        await touch('touchStart', [holsterAt]); await page.waitForTimeout(800); await touch('touchEnd', []);
        await page.waitForFunction(() => document.querySelector('[data-ui="hud"] [data-ui-item="touch_holster"]')?.textContent === 'QUICK');
        await page.waitForFunction(() => previewSights.quick.armed);
        await touch('touchStart', [right]);
        await touch('touchMove', [armed]);
        await touch('touchEnd', []);
        await page.waitForFunction(() => window.previewFlashes === 2);
        await page.waitForFunction(() => {
            const { elements, physics } = preview.basement;
            const rifle = elements.getEntities().find(entity => entity.template_id === 'weapons:sniper_sara');
            return rifle && previewSights.quick.phase === 'ready' && physics.getAttachmentState(rifle)?.rig_anchor === 'back';
        });
        await page.evaluate(() => {
            const b = preview.active_level.getExits()[0].bounds;
            preview.basement.physics.updateBody(previewPlayer.entity, { position: [(b.left + b.right) / 2, (b.top + b.bottom) / 2] });
        });
        await action.filter({ hasText: 'Lobby' }).waitFor();   // (it may be showing the lamp she stood by until the next step)
        assert.equal(await action.textContent(), 'Down\nto Lobby');
        assert.match(await action.getAttribute('class'), /action-leave/);
        assert.match(await action.evaluate(el => getComputedStyle(el, '::before').maskImage), /image\/svg/);
        await page.evaluate(() => preview.ui.open('pause'));
        await aim.waitFor({ state: 'hidden' });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});


test('Classic shot effects use the traveled path and keep distinct trail signatures', () => {
    const shot = {
        points: [[0, 0], [100, 0], [325, 0], [350, 0]],
        color: '#ffd700', core: '#fffaff', trail_color: '#b48cff',
        streak_length: 25, remaining: .1, age: .1, lifetime: .7, seed: 4
    };
    const sniper = shotSteps({ ...shot, style: { fade: .1, long_tail: 300 } });
    assert.deepEqual(sniper[0].points[0], [50, 0]);
    assert.ok(sniper.every(step => step.points.at(-1)[0] === 350));

    const crackle = { fade: .1, flicker: .045, amplitude: 2.4, passes: 1 };
    const first = shotSteps({ ...shot, style: crackle });
    const next = shotSteps({ ...shot, style: crackle, age: .145 });
    assert.notDeepEqual(first, next, 'electrical trail changes at the flicker cadence');
    assert.ok(shotSteps({ ...shot, style: { ...crackle, passes: 2 } }).length > first.length);

    const wisp = shotSteps({ ...shot, remaining: 0,
        puffs: [{ at: [325, 0], born: 0, phase: 0 }],
        style: { fade: .065, sample_interval: .033333, lifetime: .833333, dust: '#ffd76a' }
    });
    assert.deepEqual(wisp.map(step => step.shape), ['glow', 'rectangle']);
    assert.ok(wisp.every(step => step.x < 350 && step.alpha > 0), 'dust lingers behind the ended streak');
});

test('every weapon rides on the body, is drawn into its hold in the hand, and goes back where it came from', async () => {
    const { readFileSync } = await import('node:fs');
    const { physicsSystem } = await import('../src/engine/basement/physics/index.mjs');
    const { createEngineRegistry } = await import('../src/engine/directory/index.mjs');
    const { humanoid } = await import('../src/engine/penthouse/index.mjs');
    const { carrier } = await import('../src/engine/penthouse/index.mjs');
    const { handlingOf } = await import('./preview/weapons.mjs');
    const lib = name => JSON.parse(readFileSync(join(root, 'src/game/data/libraries', name + '.json'), 'utf8'));
    const libraries = [lib('wardrobe'), lib('weapons')], ids = libraries[1].resources.catalog.entries;
    for (const id of ids) {
        const registry = createEngineRegistry({ libraries }), physics = new physicsSystem({ asset_library: registry });
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], rotation: 0 });
        for (const clip of registry.getResource('wardrobe:preview_combat_clips').clips) person.rig.addClip(clip);
        const data = registry.getTemplate('weapons:' + id).data, weapons = registry.getResource('weapons:carry').places[data.holster].hands.map(() => physics.elements.createEntity({ template: 'weapons:' + id }));
        const carried = new carrier(physics, person, { kit: 'weapons:carry' }).equip(weapons, handlingOf(data));
        const step = () => { person.updateState(); physics.updateState(1 / 60); return carried.update(1 / 60); };
        const where = () => weapons.map(w => physics.getAttachmentState(w).rig_anchor);
        assert.deepEqual(where(), carried.place.spots.map(s => s.rig_anchor), `${id} starts on the body (${carried.place.name})`);
        carried.draw(); const seen = new Set(); let gap = Infinity;
        for (let i = 0; i < 90; i++) {
            const before = weapons.map(w => [...w.position]), stage = step(); seen.add(stage);
            if (stage === 'drawing' && gap === Infinity) gap = Math.max(...weapons.map((w, k) => Math.hypot(w.position[0] - before[k][0], w.position[1] - before[k][1])));
        }
        assert.equal(carried.stage, 'drawn', `${id} is drawn within a second and a half`);
        assert.ok(['reaching', 'drawing'].every(stage => seen.has(stage)), `${id} is reached for, then drawn`);
        assert.deepEqual(where(), carried.place.hands.map(h => 'hand_' + h), `${id} is in the hand`);
        assert.ok(gap < 3, `${id} goes from the body to the hand where the hand is (it moved ${gap.toFixed(2)} px as it was taken)`);
        assert.equal(person.rig.getClock('carry_hold').clip_id, data.hold_clip, `${id} is held in ${data.hold_clip}`);
        assert.equal(person.stance, data.stance, `${id} stands in ${data.stance}`);
        carried.stow(); for (let i = 0; i < 90; i++) step();
        assert.equal(carried.stage, 'holstered', `${id} is put away`);
        assert.deepEqual(where(), carried.place.spots.map(s => s.rig_anchor), `${id} is back on the body`);
        assert.equal(person.rig.getClock('carry_hold'), null, `${id} put away leaves the arms to the walk`);
        assert.equal(person.stance, null, `${id} put away lets the legs stand as they like`);
    }
});

test('a drawn weapon stands the legs in its stance, a strike turns the hips with it, and every gun kicks when it fires, rifle and pistol alike', async () => {
    const { readFileSync } = await import('node:fs');
    const { physicsSystem } = await import('../src/engine/basement/physics/index.mjs');
    const { createEngineRegistry } = await import('../src/engine/directory/index.mjs');
    const { humanoid } = await import('../src/engine/penthouse/index.mjs');
    const { previewWeapons } = await import('./preview/weapons.mjs');
    const lib = name => JSON.parse(readFileSync(join(root, 'src/game/data/libraries', name + '.json'), 'utf8'));
    const { audioSystem } = await import('../src/engine/basement/audio/index.mjs');
    const libraries = [lib('wardrobe'), lib('weapons'), lib('sounds')];
    for (const id of ['none', 'golden_retribution', 'blood_pact', 'rifle_rb98', 'pistol_fpx']) {
        const registry = createEngineRegistry({ libraries }), physics = new physicsSystem({ asset_library: registry });
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], rotation: 0 });
        const input = { aim: false, fire: false };
        const controls = { direction: name => name === 'aim' && input.aim ? [1, 0] : [0, 0], justActivated: name => name === 'preview_fire' && input.fire, active: name => (name === 'preview_fire' || name === 'aim_fire') && input.fire, gamepad: { isActive: () => input.fire } };
        const audio = new audioSystem({ source: registry });
        const engine = { audio, slowTime: () => () => {}, basement: { physics, controls, audio }, ui: { on: () => () => {}, getValue: () => id }, createEntity: packet => physics.elements.createEntity(packet) };
        const weapons = previewWeapons(engine, registry, person), context = { defer() {}, engine };
        weapons.attach(context);
        const layers = new Set();
        const step = () => { weapons.beforePhysics(context, 1 / 60); person.updateState(); physics.updateState(1 / 60); weapons.afterPhysics(context, 1 / 60); for (const layer of ['carry_body', 'carry_kick']) if (person.rig.getClock(layer)) layers.add(layer); };
        const data = id === 'none' ? {} : registry.getTemplate('weapons:' + id).data, gun = !(id === 'none' || /slash|strike/.test(data.effect));
        input.aim = gun; for (let i = 0; i < 90; i++) step();   // drawn (a gun by aiming at once, a melee weapon at its first strike)
        input.fire = true; let attacking = false; for (let i = 0; i < 40; i++) { step(); attacking ||= weapons.attacking; }
        input.fire = false; for (let i = 0; i < 30; i++) step();
        assert.equal(person.stance, id === 'none' ? 'stance_boxing' : data.stance, `${id} stands in its stance`);
        assert.ok(attacking, `${id} counts as attacking (walking slower) while it strikes or shoots`);
        if (gun) assert.ok(audio.backend.played().some(p => p.sound.steps[0].wave === 'square'), `${id}'s shot is heard`);
        assert.equal(layers.has('carry_body'), !gun, `${id} ${gun ? 'shoots without' : 'strikes with'} its hips`);
        assert.equal(layers.has('carry_kick'), Boolean(data.kick), `${id} ${data.kick ? 'kicks' : 'does not kick'}`);
        for (let i = 0; i < 90; i++) step();
        assert.equal(person.rig.getClock('carry_body') ?? person.rig.getClock('carry_kick'), null, `${id}: the hips and the kick end with the strike and the shot`);
    }
});

test('her guns fire as often as their data says, not a step late, and her fists and every blade crit as her shots do', async () => {
    const { readFileSync } = await import('node:fs');
    const { physicsSystem } = await import('../src/engine/basement/physics/index.mjs');
    const { createEngineRegistry } = await import('../src/engine/directory/index.mjs');
    const { humanoid } = await import('../src/engine/penthouse/index.mjs');
    const { previewWeapons } = await import('./preview/weapons.mjs');
    const { audioSystem } = await import('../src/engine/basement/audio/index.mjs');
    const lib = name => JSON.parse(readFileSync(join(root, 'src/game/data/libraries', name + '.json'), 'utf8'));
    const libraries = ['wardrobe', 'weapons', 'sounds', 'combat'].map(lib);
    const fists = [['none', .1], ['golden_retribution', .1], ['maiden_kukri', .1], ['maiden_kukris', .1], ['blood_pact', .2]];
    for (const [id, crit] of [['pistol_fpx'], ['pistol_anavia'], ['rifle_rb98'], ['pistol_ganger'], ['golden_child'], ...fists]) {
        const registry = createEngineRegistry({ libraries }), physics = new physicsSystem({ asset_library: registry });
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], rotation: 0 });
        const input = { fire: false }, gun = crit === undefined;
        const controls = { direction: name => name === 'aim' && gun ? [1, 0] : [0, 0], justActivated: () => false, active: name => (name === 'preview_fire' || name === 'aim_fire') && input.fire, gamepad: { isActive: () => input.fire } };
        const audio = new audioSystem({ source: registry });
        const engine = { audio, slowTime: () => () => {}, basement: { physics, controls, audio }, ui: { on: () => () => {}, getValue: () => id }, createEntity: packet => physics.elements.createEntity(packet) };
        const shots = [], struck = []; let n = 0;
        const weapons = previewWeapons(engine, registry, person, { onShot: () => shots.push(n), strike: data => { struck.push(data.crit_chance); return []; } }), context = { defer() {}, engine };
        weapons.attach(context);
        const step = () => { n++; weapons.beforePhysics(context, 1 / 60); person.updateState(); physics.updateState(1 / 60); weapons.afterPhysics(context, 1 / 60); };
        for (let i = 0; i < 90; i++) step();
        input.fire = true; for (let i = 0; i < 150; i++) step();
        if (gun) {
            const want = Math.round(registry.getTemplate('weapons:' + id).data.fire_interval * 60), gaps = shots.slice(1).map((at, i) => at - shots[i]);
            assert.ok(gaps.length > 2 && gaps.every(gap => gap === want), `${id} fires every ${want} steps (${gaps})`);
        } else assert.ok(struck.length > 2 && struck.every(chance => chance === crit), `${id} crits at ${crit} (${struck})`);
    }
});

test('her gatling glows molten as it fires, overheats when full and never fires then, and fires again only once it has cooled', async () => {
    const { readFileSync } = await import('node:fs');
    const { physicsSystem } = await import('../src/engine/basement/physics/index.mjs');
    const { createEngineRegistry } = await import('../src/engine/directory/index.mjs');
    const { humanoid } = await import('../src/engine/penthouse/index.mjs');
    const { previewWeapons } = await import('./preview/weapons.mjs');
    const { audioSystem } = await import('../src/engine/basement/audio/index.mjs');
    const lib = name => JSON.parse(readFileSync(join(root, 'src/game/data/libraries', name + '.json'), 'utf8'));
    const registry = createEngineRegistry({ libraries: [lib('wardrobe'), lib('weapons'), lib('sounds')] }), physics = new physicsSystem({ asset_library: registry });
    const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], rotation: 0 });
    const input = { aim: true, fire: false };
    const controls = { direction: name => name === 'aim' && input.aim ? [1, 0] : [0, 0], justActivated: () => false, active: name => (name === 'preview_fire' || name === 'aim_fire') && input.fire, gamepad: { isActive: () => input.fire } };
    const audio = new audioSystem({ source: registry });
    const engine = { audio, slowTime: () => () => {}, basement: { physics, controls, audio }, ui: { on: () => () => {}, getValue: () => 'gatling' }, createEntity: packet => physics.elements.createEntity(packet) };
    let shots = 0;
    const weapons = previewWeapons(engine, registry, person, { onShot: () => shots++ }), context = { defer() {}, engine };
    weapons.attach(context);
    const step = () => { weapons.beforePhysics(context, 1 / 60); person.updateState(); physics.updateState(1 / 60); weapons.afterPhysics(context, 1 / 60); };
    for (let i = 0; i < 90; i++) step();
    assert.deepEqual(weapons.heat, { heat: 0, overheated: false });
    const barrel = () => weapons.hands.items[0].get('look').values;
    assert.equal(barrel().heat_5_2, 0, 'cold, no glow'); assert.equal(weapons.spin, 0, 'still');
    input.fire = true;
    for (let i = 0; i < 8; i++) step();
    assert.ok(shots === 0 && weapons.windUp.winding && person.rig.getClock('carry_brace'), 'from still it winds up first, braced, with no shot');
    let frames = 0; while (!weapons.heat.overheated && frames < 600) { step(); frames++; }
    assert.ok(weapons.heat.overheated, 'held down, it overheats');
    const burst = shots;
    assert.ok(burst > 20, `a long burst first (${burst} shots in ${(frames / 60).toFixed(1)} s)`);
    assert.ok(barrel().heat_5_2 > .8 && barrel().heat_glow > .2, `white-hot as it locks (${JSON.stringify(barrel())})`);
    assert.ok(weapons.spin > 15, `its barrels spun up while it fired (${weapons.spin})`);
    const turned = barrel().barrel_y_0; step(); step();
    assert.ok(weapons.spin < 19.2, 'locked, they run down'); assert.notEqual(barrel().barrel_y_0, turned, 'and still turn as they slow');
    for (let i = 0; i < 120; i++) step();
    assert.equal(shots, burst, 'never fires while overheated, the trigger still held');
    assert.ok(weapons.heat.heat < 1 && weapons.heat.overheated, 'cooling, still locked');
    frames = 0; while (weapons.heat.overheated && frames < 600) { step(); frames++; }
    assert.ok(weapons.heat.heat <= .03 + 1e-9, `unlocked only once cooled all the way (its first shot back on: ${weapons.heat.heat})`);
    for (let i = 0; i < 30; i++) step();
    assert.ok(shots > burst, 'and fires again');
    engine.ui.getValue = () => 'pistol_fpx'; for (let i = 0; i < 60; i++) step();
    assert.equal(weapons.heat, null, 'another gun shows no meter');
});

test('a gun carried at the ready swings with her steps while she walks, and holds steady standing, aiming or in a blade', async () => {
    const { readFileSync } = await import('node:fs');
    const { audioSystem } = await import('../src/engine/basement/audio/index.mjs');
    const { physicsSystem } = await import('../src/engine/basement/physics/index.mjs');
    const { createEngineRegistry } = await import('../src/engine/directory/index.mjs');
    const { humanoid } = await import('../src/engine/penthouse/index.mjs');
    const { previewWeapons } = await import('./preview/weapons.mjs');
    const lib = name => JSON.parse(readFileSync(join(root, 'src/game/data/libraries', name + '.json'), 'utf8'));
    for (const id of ['rifle_rb98', 'maiden_kukri']) {
        const registry = createEngineRegistry({ libraries: [lib('wardrobe'), lib('weapons'), lib('sounds')] }), physics = new physicsSystem({ asset_library: registry });
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], rotation: 0 });
        const input = { aim: false };
        const controls = { direction: name => name === 'aim' && input.aim ? [1, 0] : [0, 0], justActivated: () => false, active: () => false, gamepad: { isActive: () => false } };
        const audio = new audioSystem({ source: registry });
        const engine = { audio, slowTime: () => () => {}, basement: { physics, controls, audio }, ui: { on: () => () => {}, getValue: () => id }, createEntity: packet => physics.elements.createEntity(packet) };
        const weapons = previewWeapons(engine, registry, person), context = { defer() {}, engine };
        weapons.attach(context);
        const swaying = (n, move) => { let most = 0; for (let i = 0; i < n; i++) { weapons.beforePhysics(context, 1 / 60); person.entity.motor.setMovement(move, { speed: 70, face_movement: !input.aim }); person.updateState(); physics.updateState(1 / 60); weapons.afterPhysics(context, 1 / 60); most = Math.max(most, person.rig.getState().layers.carry_sway?.weight ?? 0); } return most; };
        assert.equal(swaying(90, [0, 0]), 0, `${id} standing holds steady`);
        const walking = swaying(90, [1, 0]);
        if (id === 'maiden_kukri') { assert.equal(walking, 0, 'a blade keeps its guard'); continue; }
        assert.ok(walking > .5, `${id} swings walking (${walking.toFixed(2)})`);
        assert.deepEqual(person.rig.getState().layer_order.slice(-2), ['carry_hold', 'carry_sway'], 'the swing is added over the hold');
        input.aim = true; swaying(20, [1, 0]);
        assert.equal(swaying(30, [1, 0]), 0, `${id} aimed holds steady`);
    }
});

// Outside fullscreen a phone browser's bars cover the screen's foot: the game's box is shorter than the window. Every menu
// must fit that box, in portrait and on its side, with its way out on screen and taking the tap.
test('a ganger shot dead by a round (its death inside the hit) falls with its gun let go and laid beside it, nothing thrown', async () => {
    const { readFileSync } = await import('node:fs');
    const { gameEngine } = await import('../src/engine/game-engine.mjs');
    const { createEngineRegistry } = await import('../src/engine/directory/index.mjs');
    const { gameLevel } = await import('../src/engine/lobby/runtime/game-level.mjs');
    const { previewEnemies } = await import('./preview/enemies.mjs');
    const lib = name => JSON.parse(readFileSync(join(root, 'src/game/data/libraries', name + '.json'), 'utf8'));
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat', 'wardrobe'].map(lib) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [200, 0], data: { team: 'player', health: 1e6, max_health: 1e6 } }, { lifetime: 'session' });
    const { forces } = previewEnemies(engine, registry, { target: () => her });
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    run(3);   // (it has seen her: its gun is drawn, in its hand)
    // (a round's hit is dealt while the physics hands out its events: the gun's letting go waits for the step to commit)
    engine.createEntity({ template: ganger.gun.projectile, position: [ganger.entity.position[0] + 40, ganger.entity.position[1]], elevation: 30, rotation: Math.PI, owner_id: her.entity_id, direction: [-1, 0], data: { damage: 5000, team: 'player' } });
    run(2);
    assert.equal(ganger.brain.state, 'dead', 'the round killed it');
    const guns = engine.basement.elements.getEntities().filter(e => e.template_id === ganger.weapon && !e.destroyed);
    assert.ok(guns.length && guns.every(g => !engine.basement.physics.getAttachmentState(g) && Math.hypot(g.position[0] - ganger.entity.position[0], g.position[1] - ganger.entity.position[1]) < 40), 'its gun is let go and lies beside it');
    engine.dispose();
});

test('every menu fits the visible box on a phone with its browser bars showing', { skip: !chromium && 'Playwright is not installed', timeout: 240000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'preview-')), out = join(dir, 'preview.html');
    execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs'), '--check', '--out', out]);
    const browser = await chromium.launch();
    const EXITS = { main: 'exit', 'main.story': 'story_back', pause: 'quit', 'pause.settings': 'back', 'pause.saves': 'back', 'pause.save': 'back', 'pause.inventory': 'back', 'pause.character': 'back', gauntlet: 'close', boss_replay: 'close', colour_grade: 'close' };
    try {
        for (const [width, height, visible] of [[390, 844, 664], [844, 390, 300], [900, 415, 415]]) {
            const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
            await page.goto(pathToFileURL(out).href);
            await page.waitForFunction(() => window.preview?.running && preview.ui.isOpen('main'), null, { timeout: 60000 });
            await page.addStyleTag({ content: `#stage { height: ${visible}px !important; max-height: ${visible}px !important; }` });
            for (const [screen, exit] of Object.entries(EXITS)) {
                // Its way out takes the focus, as keys or a pad would bring it there: a list that scrolls must show it.
                await page.evaluate(([screen, exit]) => {
                    const ui = preview.ui; for (const id of [...ui.stack].reverse()) if (id !== 'hud') ui.close(id);
                    if (screen.startsWith('pause.')) ui.open('pause'); if (screen === 'main.story') ui.open('main'); ui.open(screen); ui.focus(exit, screen);
                }, [screen, exit]);
                // Closing and reopening main briefly leaves two copies with the same item IDs.
                // Measure after the outgoing screen is gone and the incoming transition has finished.
                await page.waitForFunction(screen => {
                    const active = document.querySelector(`[data-ui="${screen}"]:not(.ui-leaving)`);
                    return active && !document.querySelector('.ui-leaving') &&
                        active.getAnimations({ subtree: true }).every(a => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity);   // (its items land one after another)
                }, screen, { timeout: 10000 });
                const where = await page.evaluate(([screen, exit, visible]) => {
                    const box = el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
                    const item = document.querySelector(`[data-ui="${screen}"] [data-ui-item="${exit}"]`), title = document.querySelector(`[data-ui="${screen}"] .pm-title, [data-ui="${screen}"] .mm-title`);
                    const b = box(item), hit = document.elementFromPoint(b.x, b.y);
                    return { on: b.top >= 0 && b.bottom <= visible + .5, tapped: !!hit && item.contains(hit), title: title ? title.getBoundingClientRect().top >= -.5 : true };
                }, [screen, exit, visible]);
                assert.deepEqual(where, { on: true, tapped: true, title: true }, `${screen} at ${width}x${visible}`);
            }
            await page.close();
        }
    } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('profiler categories add each operation once, including the remainder of Looks', () => {
    const rows = profilerRows([
        { name: 'rendering.looks', self_ms: .25 },
        { name: 'rendering.looks.components', self_ms: 2 },
        { name: 'rendering.looks.artwork', self_ms: .75 },
        { name: 'rendering.backend', self_ms: 1 },
        { name: 'systems.street.walk.beforePhysics', self_ms: 3.5 },
        { name: 'physics.step', self_ms: 1 }
    ]);
    assert.deepEqual(rows.map(r => [r.label, r.text]), [['Rendering', '4.00'], ['Systems', '3.50'], ['Physics', '1.00']]);
    const [looks, backend] = rows[0].children;
    assert.equal(looks.text, '3.00');
    assert.equal(looks.value, .75);
    assert.deepEqual(looks.children.filter(r => r.text !== '—').map(r => r.label), ['Component assembly', 'Entity artwork', 'Other looks']);
    assert.equal(looks.children.find(r => r.label === 'Cloth & meshes').text, '—');
    assert.equal(backend.text, '1.00');
    const [rendering] = profilerRows([
        { name: 'rendering.backend', self_ms: 1 },
        { name: 'rendering.backend.effect_bloom', self_ms: 3 },
        { name: 'rendering.level.layer', self_ms: 2 },
        { name: 'rendering.level', self_ms: .5 },
        { name: 'rendering.lighting', self_ms: 1 }
    ]);
    assert.equal(rendering.text, '7.50');
    assert.deepEqual(rendering.children.map(r => r.text), ['4.00', '2.50', '1.00']);
    assert.equal(rendering.children[0].children[0].label, 'FX bloom');
    assert.equal(rendering.children[1].children[0].label, 'Light layer & tiles');
    assert.equal(rows[1].children[0].group, 'before physics');
    assert.equal(rows[1].children[0].label, 'Street.walk');
    assert.deepEqual(profilerRows([]), []);
});

test('the device row tells a slower device from a heavier game, and counts the steps a slow frame catches up on', () => {
    let clock = 0, cost = 2; const device = deviceSpeed(() => clock, () => { clock += cost; });
    assert.equal(device.speed, null);
    for (let s = 0; s < 8; s++) device.sample(s * 1000);
    assert.equal(device.best, 2); assert.equal(device.speed, 1);
    assert.equal(device.sample(7500), false, 'about once a second');
    cost = 4; for (let s = 8; s < 13; s++) device.sample(s * 1000);
    assert.equal(device.speed, .5, 'the same sum takes twice as long'); assert.equal(device.best, 2);
    const later = deviceSpeed(() => clock, () => { clock += cost; }); later.best = 2;
    for (let s = 0; s < 8; s++) later.sample(s * 1000);
    assert.equal(later.speed, .5, 'a phone already warm when the page opens still shows it');
    const row = deviceRow({ frame_ms: 43, packets: 1195, pixel_ratio: .75, speed: .5, report: { duration_ms: 41, rows: [
        { name: 'physics.step', self_ms: 3, calls: 2.5 }, { name: 'physics.collisions', self_ms: 1, calls: 2.5 },
        { name: 'systems.walk.beforePhysics', self_ms: 1, calls: 2.5 }, { name: 'systems.street.afterSteps', self_ms: 9, calls: 1 }, { name: 'rendering.backend', self_ms: 20, calls: 1 }] } });
    assert.equal(row.text, '50%');
    assert.deepEqual(row.children.map(r => r.text), ['2.5', '2.00', '1195', '0.75×', '2.00']);
});

test('the HUD profiler folds, drags and stays reachable after a reload and a resize', { skip: !chromium, timeout: 120000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'profiler-')), out = join(dir, 'preview.html');
    execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs'), '--check', '--out', out]);
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 920, height: 620 }, hasTouch: true });
        page.on('pageerror', e => errors.push(e.message));
        // A stable origin for local storage, with the built page served entirely in memory.
        await page.route('http://localhost/preview.html*', route => route.fulfill({ path: out, contentType: 'text/html' }));
        await page.goto('http://localhost/preview.html?nomenu');
        await page.waitForFunction(() => window.preview?.running);
        const panel = page.locator('[data-ui-item="profile_panel"]'), fold = panel.locator('[data-ui-item="profile_fold"]');
        assert.equal(await panel.isVisible(), false);
        await page.keyboard.press('Escape');
        await page.locator('[data-ui="pause"] [data-ui-item="settings"]').first().click();
        const cache = page.locator('[data-ui="pause.settings"] [data-ui-item="picture_cache"]');
        const limit = () => page.evaluate(() => preview.basement.render.getPictureStatistics().max_bytes / 1048576);
        const automatic = await limit();
        assert.equal(await page.evaluate(() => preview.ui.getValue('options.picture_cache')), 'auto');
        assert.deepEqual(await page.evaluate(() => [preview.ui.getValue('options.zoom'), preview.basement.camera.getView().zoom, document.querySelector('#zoom').textContent]), [1, 1, '1×']);
        for (const size of [64, 96, 192]) {
            await cache.click();
            assert.equal(await limit(), size);
        }
        await page.locator('[data-ui="pause.settings"] [data-ui-item="profiler"]').click();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !preview.ui.isOpen('pause.settings'));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !preview.paused);
        await fold.click();
        await panel.locator('.ui-chart-row').first().waitFor();
        assert.equal(await page.evaluate(() => preview.ui.stack.at(-1)), 'hud');
        const toggle = id => panel.locator(`details[data-row="${id}"] > summary`);
        // (a refresh re-ranks the rows, so a row can move between a pointer's press and its release and the press is
        // lost: a row is flipped by one click on its summary, which the details open or close on wherever it stands)
        const flip = id => toggle(id).evaluate(summary => summary.click());
        await flip('device');
        assert.match(await panel.locator('[data-row="device.steps"] .ui-chart-value').textContent(), /^\d+\.\d$/);
        await flip('device');
        await toggle('cache').tap();
        await panel.getByText('Evictions / frame', { exact: true }).waitFor();
        await panel.getByText('MiB of 192', { exact: true }).waitFor();
        assert.match(await panel.locator('[data-row="cache.idle"] .ui-chart-value').textContent(), /^\d+\.\d$/);
        assert.match(await panel.locator('[data-row="cache.memory"] .ui-chart-value').textContent(), /^\d+\.\d$/);
        await toggle('cache').tap();
        const component = panel.getByText('Component assembly', { exact: true });
        await flip('rendering');
        for (const [category, operation] of [['backend', 'soften'], ['level', 'layer']]) {
            const task = panel.locator(`[data-row="rendering.${category}.${operation}"]`);
            await flip(category);
            await task.waitFor();
            assert.notEqual(await task.locator('.ui-chart-value').textContent(), '—');
            await flip(category);
            await task.waitFor({ state: 'hidden' });
        }
        await flip('looks');
        await component.waitFor();
        await panel.getByText('Draw submission', { exact: true }).waitFor();
        // A refresh can change every rank. Folding a parent leaves its child's choice alone.
        const before = await page.evaluate(() => preview.ui.getValue('timings.rows'));
        await page.waitForFunction(rows => JSON.stringify(preview.ui.getValue('timings.rows')) !== JSON.stringify(rows), before);
        assert.ok(await component.isVisible());
        await flip('rendering');
        await component.waitFor({ state: 'hidden' });
        await flip('rendering');
        await component.waitFor();
        await flip('looks');
        await component.waitFor({ state: 'hidden' });
        assert.ok(await toggle('looks').isVisible());
        await flip('rendering');
        const grip = panel.locator('[data-ui-item="profile_grip"]'), from = await grip.boundingBox();
        await page.mouse.move(from.x + 22, from.y + 12);
        await page.mouse.down();
        await page.mouse.move(from.x + 422, from.y + 12, { steps: 4 });
        await page.mouse.up();
        const moved = await panel.boundingBox();
        assert.ok(moved.x > 350);
        await fold.tap();
        await panel.locator('.dp-details').waitFor({ state: 'hidden' });
        await page.reload();
        await panel.waitFor();
        assert.equal(await limit(), 192);
        await page.evaluate(() => preview.ui.setValue('options.picture_cache', 'auto'));
        assert.equal(await limit(), automatic);
        const compact = await panel.boundingBox();
        assert.equal(compact.x, moved.x);
        assert.ok(compact.height < moved.height);
        await page.setViewportSize({ width: 380, height: 650 });
        await page.waitForFunction(() => document.querySelector('.dev-prof').getBoundingClientRect().right <= 380);
        // Check phone taps before sending the low-level drag events below.
        await fold.tap();
        await flip('rendering');
        await flip('looks');
        await component.waitFor();
        assert.ok(await panel.locator('.dp-rows').evaluate(el => el.scrollWidth <= el.clientWidth));
        await flip('looks');
        await component.waitFor({ state: 'hidden' });
        await flip('rendering');
        await toggle('looks').waitFor({ state: 'hidden' });
        await fold.tap();
        await panel.locator('.dp-details').waitFor({ state: 'hidden' });
        const touch = await page.context().newCDPSession(page), at = await grip.boundingBox();
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x + 24, y: at.y + 12 }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 38, y: 80 }] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction(() => document.querySelector('.dev-prof').getBoundingClientRect().left < 25);
        // Dropped where the finger let go: the position is kept, and the panel has stopped moving before the next tap.
        await page.waitForFunction(() => (preview.ui.getValue('profiler_position')?.[0] ?? 99) < 25);
        await page.waitForFunction(() => new Promise(done => { const a = document.querySelector('.dev-prof').getBoundingClientRect();
            requestAnimationFrame(() => requestAnimationFrame(() => { const b = document.querySelector('.dev-prof').getBoundingClientRect(); done(a.left === b.left && a.top === b.top); })); }));
        // The fold still opens the panel in full after the drag. (A click: GitHub's headless Chromium does not turn a
        // synthetic tap made right after a synthetic touch drag into a click; the tap itself is checked above.)
        // (on a slow machine it now and then loses the click after the drag too: pressed again only while the panel is still folded)
        const opened = () => page.waitForFunction(() => preview.ui.getValue('options.profiler') === 'full', null, { timeout: 8000 }).then(() => true, () => false);
        let open = false; for (let tries = 3; tries && !open; tries--) { await fold.click(); open = await opened(); }
        assert.ok(open, 'the fold opens the panel after the drag');
        await panel.locator('.ui-chart-row').first().waitFor();
        await flip('rendering');
        await toggle('looks').waitFor();
        await page.evaluate(() => { preview.ui.setValue('options.profiler', 'off'); });
        await panel.waitFor({ state: 'hidden' });
        assert.equal(await page.evaluate(() => preview.basement.profiler.enabled), false);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('Zib keeps its header in view and the final fare reachable in a long list', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ hasTouch: true });
        await page.route('http://localhost/zib?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/zib?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.active_level?.level_id === 'sdc');
        await page.evaluate(() => {
            const ui = preview.ui;
            for (const id of [...ui.stack].reverse()) if (id !== 'hud') ui.close(id);
            ui.open('phone');
            ui.open('phone.zib');
            const rides = ui.getValue('rides');
            ui.setValue('rides', { ...rides, stops: Array.from({ length: 70 }, (_, i) => ({
                id: 'stop' + i, label: 'Destination ' + i + ' with a very long name', about: 'Somewhere far', open: true, cost: '1234 PP'
            })) });
        });
        for (const [width, height] of [[844, 300], [320, 540]]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(600);
            const result = await page.locator('.zb-stops').evaluate(list => {
                const header = document.querySelector('.zb-head');
                list.scrollTop = 0;
                const top = header.getBoundingClientRect().top;
                list.scrollTop = list.scrollHeight;
                const box = list.lastElementChild.getBoundingClientRect();
                return list.scrollTop > 0 && list.scrollWidth <= list.clientWidth + 1 &&
                    box.bottom <= list.getBoundingClientRect().bottom + 1 && box.top >= list.getBoundingClientRect().top &&
                    top >= 0 && header.getBoundingClientRect().top === top;
            });
            assert.ok(result, width + ' × ' + height);
        }
    } finally { await browser.close(); }
});

test('Zib checks the fare before it is paid, and its ride runs on live under the open phone', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/zib?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/zib?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        await page.evaluate(() => { preview.ui.open('phone'); preview.ui.open('phone.zib'); });
        assert.equal(await page.evaluate(() => preview.paused), false, 'the phone leaves the world running');
        await page.waitForFunction(() => previewZibMap.at([0, 0]), null, { timeout: 10000 });
        await page.waitForTimeout(800);
        // her 100 PP reach the Silver Queen and the Double Nights only; what she cannot pay says how far off it is and does nothing
        const rows = await page.locator('.zb-stop').evaluateAll(all => all.map(e => [e.querySelector('.zb-cost').innerText, e.classList.contains('is-inactive')]));
        assert.equal(rows.filter(r => !r[1]).length, 2); assert.ok(rows.filter(r => r[1]).every(r => r[0].toLowerCase().endsWith('pp short')), JSON.stringify(rows));
        // a mark on the map picks its stop, and nothing is paid until she says so
        const [x, y] = await page.evaluate(() => previewZibMap.at(previewRides.view.stops.find(s => s.id === 'silver_queen_door').at));
        await page.mouse.click(x, y - 18);
        await page.waitForFunction(() => previewRides.view.chosen === 'silver_queen_door' && previewRides.view.route?.length > 1);
        assert.equal(await page.evaluate(() => preview.ui.getValue('rides.balance')), '100 PP');
        await page.locator('.zb-go').click();
        await page.waitForFunction(() => previewRides.active && previewRides.progress > .02 && preview.ui.isOpen('phone.zib'), null, { timeout: 60000 });
        assert.equal(await page.evaluate(() => preview.ui.getValue('rides.balance')), '15 PP');
        // the map folds away and the choice is kept
        await page.locator('.zb-fold').click();
        assert.equal(await page.evaluate(() => preview.ui.getValue('rides.map')), false);
        await page.locator('.zb-skip').click();
        await page.waitForFunction(() => !previewRides.active && !preview.ui.isOpen('phone'));
        await page.evaluate(() => { preview.ui.open('phone'); preview.ui.open('phone.zib'); });
        assert.equal(await page.evaluate(() => preview.ui.getValue('rides.map')), false);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('Grum\'s talk opens his menu, an arena\'s waves start with their readout, and its way out lands her by him', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/gauntlet?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/gauntlet?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        const her = () => page.evaluate(() => [...preview.basement.elements.getEntities({ kind: 'character' })[0].position]);
        // Grum stands by the Scrapyard all day; his talk (scenes:grum_talk) ends on a choice, and Gauntlet opens his menu once it is over
        await page.waitForFunction(() => !!previewPeople.find('grum_north'), null, { timeout: 10000 });   // (placed on the city's first step)
        await page.evaluate(() => previewScenes.scenes.play('scenes:grum_talk', { data: { with: 'grum_north' } }));
        await page.waitForFunction(() => { previewScenes.tap(); return preview.ui.getValue('scene.choices')?.length === 3; }, null, { polling: 250, timeout: 30000 });
        assert.deepEqual(await page.evaluate(() => preview.ui.getValue('scene.choices').map(c => c.text)), ['Gauntlet', 'Boss replay', 'Leave']);
        await page.evaluate(() => previewScenes.pick(0));
        await page.waitForFunction(() => preview.ui.isOpen('gauntlet') && !preview.ui.isOpen('scene'), null, { timeout: 10000 });
        await page.waitForTimeout(400);
        const cards = await page.evaluate(() => [...document.querySelectorAll('[data-ui="gauntlet"] .gt-arena')].map(el => [el.querySelector('.gt-name').textContent, el.classList.contains('is-inactive')]));
        assert.deepEqual(cards, [['The House of Death', false], ['The Demoness Palace', false], ['🔒 Sealed', true], ['🔒 Sealed', true]]);
        assert.equal(await page.evaluate(() => preview.paused), true, 'his menu holds the game');
        // The House of Death: she arrives, the first wave comes in after its countdown and the readout counts it
        await page.locator('[data-ui="gauntlet"] .gt-arena').first().click();
        await page.waitForFunction(() => preview.active_level?.level_id === 'house_of_death' && previewWaves.active && !preview.paused, null, { timeout: 60000 });
        await page.waitForFunction(() => previewWaves.wave === 1 && previewWaves.remaining === 6, null, { timeout: 20000 });
        await page.waitForFunction(() => { const el = document.querySelector('.wave-hud'); return el && !el.hidden && /Wave 1/i.test(el.textContent) && /6 left/i.test(el.textContent); }, null, { timeout: 5000 });
        assert.ok(await page.evaluate(() => preview.scenes.flags.get('gauntlet.best.house_of_death') === 1), 'her best wave is kept');
        // A save in the middle of the wave and a load put the run back as it was
        const saved = await page.evaluate(() => JSON.stringify(previewWaves.state()));
        assert.equal(JSON.parse(saved).run.members.length, 6);
        // Out through the house's exit: the run ends and she comes out beside Grum
        await page.evaluate(() => { const e = preview.basement.elements.getEntities({ kind: 'character' })[0]; preview.basement.physics.updateBody(e, { position: [900, 1485] }); });
        await page.waitForTimeout(300);
        await page.keyboard.press('e');
        await page.waitForFunction(() => preview.active_level?.level_id === 'sdc' && !previewFlow.busy, null, { timeout: 60000 });
        const at = await her();
        assert.ok(Math.hypot(at[0] - 30660, at[1] - 26960) < 40, `beside Grum (${at})`);
        assert.equal(await page.evaluate(() => previewWaves.active), false, 'leaving ended the run');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('Grum sends her back to Lilitu at the wave she names, and a save there keeps that fight', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/replay?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/replay?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc' && !!previewPeople.find('grum_north'), null, { timeout: 60000 });
        await page.evaluate(() => previewScenes.scenes.play('scenes:grum_talk', { data: { with: 'grum_north' } }));
        await page.waitForFunction(() => { previewScenes.tap(); return preview.ui.getValue('scene.choices')?.length === 3; }, null, { polling: 250, timeout: 30000 });
        await page.evaluate(() => previewScenes.pick(1));
        await page.waitForFunction(() => preview.ui.isOpen('boss_replay') && !preview.ui.isOpen('scene'), null, { timeout: 10000 });
        const cards = () => page.evaluate(() => [...document.querySelectorAll('[data-ui="boss_replay"] .gt-arena')].map(el => [el.querySelector('.gt-name').textContent, el.querySelector('.gt-best').textContent]));
        await page.waitForFunction(() => document.querySelectorAll('[data-ui="boss_replay"] .gt-arena').length === 4, null, { timeout: 10000 });
        assert.deepEqual(await cards(), [['The Triumvirate', '1,950 HEALTH EACH'], ['The Demoness', '1,800 HEALTH'], ['Lilitu', '4,000 HEALTH'], ['The Captive', '1,500 HEALTH']]);
        await page.evaluate(() => preview.ui.setValue('replay.wave', 20));
        await page.waitForFunction(() => /5,000/.test(document.querySelectorAll('[data-ui="boss_replay"] .gt-arena')[2].textContent), null, { timeout: 10000 });
        await page.locator('[data-ui="boss_replay"] .gt-arena').nth(2).click();
        await page.waitForFunction(() => preview.active_level?.level_id === 'demoness_palace' && previewWaves.id === 'lilitu_replay' && previewWaves.remaining === 1 && previewEnemies.forces.list().length > 0, null, { timeout: 60000 });
        const foes = () => page.evaluate(() => previewEnemies.forces.list().filter(e => e.id !== 'enemies:lilitu_mirror').map(e => [e.id, e.entity.get('max_health')]));
        assert.deepEqual(await foes(), [['enemies:lilitu', 5000]]);
        assert.equal(await page.evaluate(() => preview.scenes.flags.get('gauntlet.best', 0)), 0, 'a replay sets no record');
        // Her health hangs under the readout and falls as she is hurt
        await page.evaluate(() => { const e = previewEnemies.forces.list().find(f => f.id === 'enemies:lilitu').entity; e.set('health', e.get('max_health') * .8); });
        await page.waitForFunction(() => {
            const bars = [...document.querySelectorAll('.wave-hud .w-boss')], pill = document.querySelector('.wave-hud')?.getBoundingClientRect(); if (bars.length !== 1) return false;
            return /Lilitu/.test(bars[0].textContent) && bars[0].querySelector('.ui-fill').style.width === '80%' && bars[0].getBoundingClientRect().top >= pill.bottom;
        }, null, { timeout: 5000 });
        // Loaded, the Palace's own waves give way to her
        assert.equal(await page.evaluate(() => previewFlow.load(previewFlow.save())), true);
        await page.waitForFunction(() => !previewFlow.busy && previewWaves.id === 'lilitu_replay' && previewWaves.remaining === 1, null, { timeout: 60000 });
        assert.deepEqual(await foes(), [['enemies:lilitu', 5000]]);
        await page.waitForFunction(() => /Replay · Wave 20/i.test(document.querySelector('.wave-hud')?.textContent ?? ''), null, { timeout: 5000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('gangers hurt her and knock her back in the city and in the House of Death\'s waves, and the fallen lie there with their guns', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/hurt?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/hurt?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        // what happens to her: the shots at her, the hits on her, how far they pushed her
        await page.evaluate(() => {
            const her = previewPlayer.entity;   // (her, not whichever character was listed first)
            window.hurtLog = { shots: 0, hits: 0, furthest: 0, from: null, knock: 0 };
            previewEnemies.forces.on('shot', () => hurtLog.shots++);
            preview.damage.on('hit', packet => { if (packet.target === her) { hurtLog.hits++; hurtLog.from ??= [...her.position]; hurtLog.seen ??= { kind: packet.kind, amount: packet.amount, push: packet.push, direction: packet.direction, by: packet.from?.template_id ?? null, poise: her.get('poise') ?? 0, mass: her.mass, motor: her.motor?.constructor?.name, knock: her.motor.getKnock?.() }; } });
            preview.registerSystem('hurt_watch', { afterPhysics() { hurtLog.knock = Math.max(hurtLog.knock, Math.hypot(...her.motor.getKnock())); if (hurtLog.from) hurtLog.furthest = Math.max(hurtLog.furthest, Math.hypot(her.position[0] - hurtLog.from[0], her.position[1] - hurtLog.from[1])); } });
        });
        const health = () => page.evaluate(() => previewPlayer.health);
        assert.equal(await health(), 100);
        // (by day, so the dark does not hide her, and on open ground off the street she starts in, where a car stopping between the two takes the rounds)
        await page.evaluate(() => { preview.time.setTime({ time: '12:00' }); preview.basement.physics.updateBody(previewPlayer.entity, { position: [3700, 1440] }); });
        await page.waitForTimeout(500);
        // (one who comes to a stand with something between the two never hits her: another is brought in its place)
        for (let tries = 3; tries && await health() === 100; tries--) {
            await page.evaluate(() => { previewEnemies.forces.clear(); previewEnemies.bringHere(220, 'enemies:ganger'); });
            await page.waitForFunction(() => previewPlayer.health < 100, null, { timeout: 20000 }).catch(() => {});
        }
        await page.waitForTimeout(800);   // (the knock carries her on a moment after the hit)
        const city = await page.evaluate(() => ({ health: previewPlayer.health, ...hurtLog }));
        assert.ok(city.health < 100, `a ganger's rounds take her health in the city (${JSON.stringify(city)})`);
        // (how far depends on what stands behind her where she is: a knock against a wall ends there, so its speed is what is checked)
        assert.ok(city.knock > 60 && city.furthest > 2, `and knock her back (${city.knock.toFixed(0)} units a second, ${city.furthest.toFixed(1)} moved, ${city.hits} hits, first ${JSON.stringify(city.seen)}, page errors ${JSON.stringify(errors.slice(0, 3))})`);
        // shot dead, a ganger falls and lies on its back, a ghost, with its gun on the floor beside it
        const fall = await page.evaluate(async () => {
            const e = previewEnemies.forces.list().find(x => x.brain.state !== 'dead');
            preview.damage.damage(e.entity, { amount: 1000, direction: [1, 0], grace: false });
            for (const until = performance.now() + 30000; e.dead_for < 1.4 && performance.now() < until;) await new Promise(done => setTimeout(done, 100));   // (the game's seconds: a slow machine's run behind the clock's)
            const joints = Object.values(preview.basement.physics.rigs.getPose(e.entity, { world_space: true }).joints);
            const guns = preview.basement.elements.getEntities().filter(g => g.template_id === e.weapon && !g.parent && !g.destroyed);
            return { state: e.brain.state, dead_for: +e.dead_for.toFixed(2), dead: e.entity.get('dead'), listed: previewEnemies.forces.list().includes(e), ghost: e.entity.body.getState().ghost, tallest: Math.max(...joints.map(j => j.height ?? 0)), near: guns.some(g => Math.hypot(g.position[0] - e.entity.position[0], g.position[1] - e.entity.position[1]) < 40) };
        });
        assert.deepEqual(fall, { state: fall.state, dead_for: fall.dead_for, dead: fall.dead, listed: true, ghost: true, tallest: fall.tallest, near: true });
        assert.ok(fall.tallest < 15, `lying down (${JSON.stringify(fall)}, page errors ${JSON.stringify(errors.slice(0, 3))})`);
        // The House of Death through Grum's menu: the first wave hurts her too
        await page.waitForFunction(() => !!previewPeople.find('grum_north'), null, { timeout: 10000 });
        await page.evaluate(() => { previewEnemies.forces.clear(); previewPlayer.setHealth(100); previewScenes.scenes.play('scenes:grum_talk', { data: { with: 'grum_north' } }); });
        await page.waitForFunction(() => { previewScenes.tap(); return preview.ui.getValue('scene.choices')?.length === 3; }, null, { polling: 250, timeout: 30000 });
        await page.evaluate(() => previewScenes.pick(0));
        await page.waitForFunction(() => preview.ui.isOpen('gauntlet') && !preview.ui.isOpen('scene'), null, { timeout: 10000 });
        await page.waitForTimeout(400);
        await page.locator('[data-ui="gauntlet"] .gt-arena').first().click();
        await page.waitForFunction(() => preview.active_level?.level_id === 'house_of_death' && previewWaves.active && previewWaves.wave === 1 && !preview.paused, null, { timeout: 60000 });
        await page.evaluate(() => {
            hurtLog.shots = 0; hurtLog.hits = 0; hurtLog.struck = {}; hurtLog.rounds = []; previewPlayer.setHealth(100);
            // (what the enemies' rounds strike, and where they fly, should they miss her)
            const physics = preview.basement.physics;
            physics.on('projectileHit', ({ projectile, target_body }) => {
                if (projectile?.get?.('team') !== 'hostile') return;
                const t = physics.elements.getEntityForBody(target_body), key = t ? `${t.kind}:${t.template_id ?? t.name ?? '?'}` : 'none';
                hurtLog.struck[key] = (hurtLog.struck[key] ?? 0) + 1;
            });
            previewEnemies.forces.on('shot', ({ round, position }) => { if (hurtLog.rounds.length < 4) hurtLog.rounds.push({ at: position.map(Math.round), elevation: round.world_elevation, span: round.body.getState().height_span ?? null }); });
        });
        // (one who stands with something between the two never hits her here either: she steps out onto open ground before the nearest)
        for (let tries = 3; tries; tries--) {
            if (await page.waitForFunction(() => previewPlayer.health < 100, null, { timeout: 15000 }).then(() => true, () => false)) break;
            await page.evaluate(() => {
                const her = previewPlayer.entity, physics = preview.basement.physics, off = e => Math.hypot(e.entity.position[0] - her.position[0], e.entity.position[1] - her.position[1]);
                const near = previewEnemies.forces.list().filter(e => e.brain.state !== 'dead').sort((a, b) => off(a) - off(b))[0]; if (!near) return;
                const [x, y] = near.entity.position, open = at => !physics.overlapShape({ collision_shape: { shape_type: 'circle', radius: 20 }, position: at }).some(h => (h.entity ?? h).kind === 'static');
                for (let k = 0; k < 16; k++) { const c = Math.cos(k * Math.PI / 8), s = Math.sin(k * Math.PI / 8); if ([40, 80, 120].every(d => open([x + c * d, y + s * d]))) { physics.updateBody(her, { position: [x + c * 120, y + s * 120] }); return; } }
            });
        }
        const house = await page.evaluate(() => { const her = previewPlayer.entity; return { health: previewPlayer.health, shots: hurtLog.shots, hits: hurtLog.hits, struck: hurtLog.struck, rounds: hurtLog.rounds,
            her: { at: her.position.map(Math.round), elevation: her.world_elevation, span: her.body.getState().height_span ?? null, team: her.get('team'), dead: her.get('dead') ?? false }, members: previewEnemies.forces.list().map(e => [e.brain.state, e.entity.position.map(Math.round), e.entity.world_elevation]) }; });
        assert.ok(house.health < 100, `the House of Death's gangers take her health (${JSON.stringify(house)})`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('Neural Lock bends a shot toward a hostile and Echo Pulse puts it on the radar', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/assist?nomenu', route => route.fulfill({ path: process.env.PREVIEW_PAGE ?? join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/assist?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc' && window.previewEnemies, null, { timeout: 60000 });
        const seen = await page.evaluate(async () => {
            const her = previewPlayer.entity, foe = (previewEnemies.bringHere(160, 'enemies:ganger') ?? previewEnemies.forces.list()[0]).entity;
            await new Promise(done => setTimeout(done, 300));
            previewPlayer.earn?.(5000);
            const bought = ['augments:auto_aim', 'augments:radar_ext'].map(id => previewAugments.buy(id) && previewAugments.fit(id));
            await new Promise(done => setTimeout(done, 600));   // (the radar looks a few times a second)
            const to = Math.atan2(foe.position[1] - her.position[1], foe.position[0] - her.position[0]), off = a => Math.abs(Math.atan2(Math.sin(a - to), Math.cos(a - to)));
            return { bought, assist: previewPlayer.value('aim_assist', 0), radar: previewPlayer.value('radar', 0), before: off(to + .2), after: off(previewAssist.aim([...her.position], to + .2)), dots: previewAssist.radar()?.length ?? 0 };
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(seen.bought, [true, true], JSON.stringify(seen));
        assert.ok(seen.after < seen.before - .1, `the shot bends toward the ganger (${JSON.stringify(seen)})`);
        assert.ok(seen.dots > 0, `the radar shows the ganger (${JSON.stringify(seen)})`);
    } finally { await browser.close(); }
});

test('sliding doors sound as they open for her and shut behind her, in each map\'s own voice', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        for (const [map, style] of Object.entries({ apt_949: 'glass', hotel_suite: 'soft', moon_city_nightclub: 'heavy', house_of_death: 'spirit' })) {
            const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
            page.on('pageerror', e => errors.push(`${map}: ${e.message}`));
            await page.route('http://localhost/doors?nomenu', route => route.fulfill({ path: process.env.PREVIEW_PAGE ?? join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
            await page.goto(`http://localhost/doors?nomenu#${map}`);
            await page.waitForFunction(map => window.preview?.running && preview.active_level?.level_id === map && window.previewPlayer?.entity, map, { timeout: 60000 });
            const heard = await page.evaluate(async () => {
                const audio = preview.audio, play = audio.playSound, log = [], wait = ms => new Promise(done => setTimeout(done, ms));
                const her = previewPlayer.entity, door = preview.active_level.definition.doors.find(d => d.type === 'sliding'), x = door.x + door.w / 2, y = door.y + door.h / 2;
                // (this door's only: an enemy may walk through another)
                audio.playSound = function (sound, options) { const voice = play.call(this, sound, options); if (String(sound).includes('slide_') && Math.hypot(options.at[0] - x, options.at[1] - y) < 1) log.push([sound, options.muffle, !!voice]); return voice; };
                const away = d => door.orientation === 'H' ? [x, y + d] : [x + d, y];
                her.moveTo(away(-160)); await wait(900); log.length = 0;
                her.moveTo(away(-60)); await wait(900); her.moveTo(away(-160)); await wait(900);
                return log;
            });
            assert.deepEqual(heard, [[`sounds:slide_${style}_open`, 0, true], [`sounds:slide_${style}_shut`, 0, true]], map);
            await page.close();
        }
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});
test('either door of the Double Nights leads into its lobby, and the way out is under Another Night', { skip: !chromium && 'Playwright is not installed', timeout: 240000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/doors?nomenu', route => route.fulfill({ path: process.env.PREVIEW_PAGE ?? join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/doors?nomenu#sdc');
        const on = map => page.waitForFunction(map => window.preview?.running && preview.active_level?.level_id === map && window.previewPlayer?.entity && !document.getElementById('fade').classList.contains('on'), map, { timeout: 120000 });
        const take = async at => {
            await page.evaluate(at => previewPlayer.entity.moveTo(at), at);
            await page.waitForFunction(() => !!preview.active_level.exitAt(previewPlayer.entity), null, { timeout: 20000 }); await page.waitForTimeout(200);
            await page.evaluate(() => document.getElementById('prompt').onclick());
        };
        await on('sdc');
        for (const pad of [[4681.5, 2297], [5318.5, 2297]]) {
            await take(pad); await on('hotel_lobby');
            await take([500, 1175]); await on('sdc');
            const at = await page.evaluate(() => [...previewPlayer.entity.position]);
            assert.ok(Math.hypot(at[0] - 5376.8, at[1] - 2364.4) < 30, `out under Another Night (${at})`);
            assert.equal(await page.evaluate(() => !!preview.active_level.exitAt(previewPlayer.entity)), false, 'clear of the pad she came out by');
        }
        assert.ok(await page.evaluate(() => ['doorman_one', 'doorman_another'].every(id => previewPeople.find(id))), 'a doorman at each door');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('the lobby lift: its doors open, she walks in, then the fade; the ninth floor\'s hall leads on to the penthouse and back down, and a map picked on the way in wins', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/lift?nomenu', route => route.fulfill({ path: process.env.PREVIEW_PAGE ?? join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/lift?nomenu#hotel_lobby');
        const on = map => page.waitForFunction(map => window.preview?.running && preview.active_level?.level_id === map && window.previewPlayer?.entity && !document.getElementById('fade').classList.contains('on'), map, { timeout: 60000 });
        // Stands her at `at`, takes the exit, and notes where she and the door were when the fade began, and what was heard.
        const ride = async (at, door) => {
            await page.evaluate(([at, door]) => {
                previewPlayer.entity.moveTo(at); window.ridden = null; window.heard = [];
                const audio = preview.audio, play = audio.playSound; if (!audio.noted) { audio.noted = true; audio.playSound = function (sound, options) { if (String(sound).includes('elevator_')) window.heard.push(sound); return play.call(this, sound, options); }; }
                const fade = document.getElementById('fade'), watch = new MutationObserver(() => { if (!fade.classList.contains('on')) return; watch.disconnect();
                    window.ridden = { at: [...previewPlayer.entity.position], open: preview.active_level.map.doorOpenness(door) }; });
                watch.observe(fade, { attributes: true });
            }, [at, door]);
            await page.waitForFunction(() => !!preview.active_level.exitAt(previewPlayer.entity), null, { timeout: 10000 }); await page.waitForTimeout(200);
            await page.evaluate(() => document.getElementById('prompt').onclick());
            await page.waitForFunction(() => window.ridden, null, { timeout: 30000 });
            return page.evaluate(() => ({ ...window.ridden, heard: window.heard[0] }));
        };
        await on('hotel_lobby');
        const up = await ride([138, 480], 'door_0');
        assert.ok(Math.hypot(up.at[0] - 38, up.at[1] - 450) < 14, `in the car when the fade begins (${up.at})`); assert.equal(up.open, 0, 'its doors shut on her'); assert.equal(up.heard, 'sounds:elevator_open');
        await on('hotel_hallway');
        assert.ok(await page.evaluate(() => { return previewCrowds.staff().length === 3; }), 'the robots are at work');
        await ride([930, 360], 'door_3'); await on('hotel_room');
        const left = await ride([450, 690], 'door_0'); assert.ok(Math.hypot(left.at[0] - 450, left.at[1] - 762) < 14, `out of room 905 by its door (${left.at})`);
        await on('hotel_hallway'); assert.ok(await page.evaluate(() => Math.abs(previewPlayer.entity.position[0] - 930) < 40), 'outside 905 again');
        await ride([1865, 460], 'door_2'); await on('hotel_suite');
        const out = await ride([115, 500], 'door_3'); assert.ok(Math.hypot(out.at[0] - 38, out.at[1] - 500) < 14, `out through the suite's own door (${out.at})`);
        await on('hotel_hallway'); assert.ok(await page.evaluate(() => previewPlayer.entity.position[0] > 1700), 'out on the penthouse landing');
        const down = await ride([125, 360], 'door_0'); assert.ok(Math.hypot(down.at[0] - 38, down.at[1] - 350) < 14, `down by the hall's lift (${down.at})`);
        await on('hotel_lobby');
        // a guard by the lifts, talked to, tells classic's joke over his head
        const joke = await page.evaluate(() => { const guard = previewPeople.find('guard_unit_alpha'); previewPeople.talk(guard); return previewSpeech.talk.bubbles().find(b => b.name === 'Guard Unit Alpha')?.text; });
        assert.equal(joke, 'I work 24/7, 366 on leap years.');
        await page.waitForFunction(() => [0, 1, 2, 3].every(i => preview.active_level.map.doorOpenness(`door_${i}`) === 0), null, { timeout: 15000 });   // (back again, every door is shut)
        await page.evaluate(() => previewPlayer.entity.moveTo([138, 480])); await page.waitForTimeout(300);
        await page.evaluate(() => { document.getElementById('prompt').onclick(); }); await page.waitForFunction(() => previewBoarding.active, null, { timeout: 10000 });
        await page.selectOption('#maps', 'medbay_sw'); await on('medbay_sw');
        assert.equal(await page.evaluate(() => previewBoarding.active), false);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});
test('a hit on a ganger pops its number and its bar over the map, drawn on the overlay above the night', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/hits?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/hits?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        const seen = await page.evaluate(async () => {
            preview.time.setTime({ hour: 23, minute: 0, second: 0 });
            const foe = previewEnemies.bringHere(160, 'enemies:ganger');
            await new Promise(done => setTimeout(done, 300));
            const ganger = (foe ?? previewEnemies.forces.list()[0]).entity;
            preview.damage.damage(ganger, { amount: 12, direction: [1, 0], grace: false });
            await new Promise(done => setTimeout(done, 150));
            const overlay = document.getElementById('hits'), data = overlay.getContext('2d').getImageData(0, 0, overlay.width, overlay.height).data;
            let lit = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 0) lit++;
            return { numbers: previewHits.feedback.numbers().map(n => n.text), bars: previewHits.feedback.bars().length, lit, over: getComputedStyle(overlay).pointerEvents };
        });
        assert.ok(seen.numbers.includes('12') && seen.bars === 1, `its number and its bar (${JSON.stringify(seen)})`);
        assert.ok(seen.lit > 40 && seen.over === 'none', `drawn on the overlay, which lets presses through (${JSON.stringify(seen)})`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test("enemies wear classic's looks: a ganger in pink over maroon, a hooded hunter, Lilitu's horns, wings and gown", { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/dress?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/dress?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        const worn = await page.evaluate(async () => {
            const out = {};
            for (const [n, id] of [[0, 'ganger'], [1, 'hunter'], [2, 'lilitu']]) previewEnemies.bringHere(180 + n * 40, `enemies:${id}`);
            await new Promise(done => setTimeout(done, 600));   // (drawn a few frames in their garments)
            for (const foe of previewEnemies.forces.list()) out[foe.id.split(':')[1]] = { wearing: foe.body.wearing, skin: foe.entity.get('look').values.skin, top: foe.entity.get('look').values.top };
            return out;
        });
        assert.equal(worn.ganger?.top, '#ff0055', `the gang's pink (${JSON.stringify(worn)})`);
        assert.equal(worn.hunter?.wearing.hat, 'wardrobe:hood_up', 'a hunter has its hood up');
        assert.equal(worn.lilitu?.skin, '#8a0707', 'crimson skin');
        for (const [slot, garment] of Object.entries({ horns: 'wardrobe:lilitu_horns', wings: 'wardrobe:lilitu_wings', hair: 'wardrobe:lilitu_hair', train: 'wardrobe:lilitu_train' }))
            assert.equal(worn.lilitu.wearing[slot], garment, `Lilitu wears ${garment}`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test("the Demoness's braid takes over from her hair while it lashes, on her head, and gives it back", { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/lash?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/lash?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        const seen = await page.evaluate(async () => {
            const her = previewPlayer.entity, [x, y] = her.position, foe = previewEnemies.forces.spawn('enemies:demoness', [x + 90, y], { rotation: Math.PI }), { brain, entity } = foe, out = {};
            const show = async (name, state) => {   // (watched for, not timed: a slow machine's frames are long)
                brain.think = () => Object.assign(brain, { tell: null, lash: null, ...state });
                const due = name === 'wind' || name === 'sweep', now = () => entity.get('braid_out') ?? false;
                for (const until = performance.now() + 8000; performance.now() < until && now() !== due;) await new Promise(requestAnimationFrame);
                await new Promise(done => setTimeout(done, 200)); out[name] = now();
            };
            await show('before', {});
            await show('wind', { tell: { kind: 'lash', share: .6, angle: Math.PI, turn: 1 } });
            await show('sweep', { lash: { kind: 'sweep', share: .5, angle: Math.PI, turn: 1 } });
            await show('after', {});
            // (if it ever sticks: what the game was doing)
            const now = JSON.stringify({ level: preview.active_level?.level_id, paused: preview.paused, running: preview.running, foe_gone: entity.destroyed, foe: brain.state, listed: previewEnemies.forces.list().includes(foe), her_down: !!her.get('dead'), health: her.get('health') });
            return { out, now };
        });
        assert.deepEqual(errors, []);
        assert.deepEqual(seen.out, { before: false, wind: true, sweep: true, after: false }, `the braid, before, winding, sweeping and after: ${JSON.stringify(seen.out)}, with ${seen.now}`);
    } finally { await browser.close(); }
});

test("the action button offers classic's Execute at an unaware back, and a press takes them", { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/execute?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/execute?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        // a ganger facing away from her, an arm's length ahead of her, as she sneaks up
        const offered = await page.evaluate(async () => {
            const her = previewPlayer.entity, [x, y] = her.position;
            her.set('sneaking', true);
            const foe = previewEnemies.forces.spawn('enemies:ganger', [x + 36, y], { rotation: 0 });
            // (its look is drawn the frame after its value changes, and a slow machine's frames are long: watched for, not timed)
            const seen = () => { const button = document.querySelector('[data-ui="hud"] [data-ui-item="touch_use"]'); return { id: foe.id, kind: preview.ui.getValue('interaction.kind'), caption: preview.ui.getValue('interaction.caption'), execute: !!button?.classList.contains('action-execute') }; };
            for (const until = performance.now() + 5000; performance.now() < until && !(seen().kind === 'execute' && seen().execute);) await new Promise(requestAnimationFrame);
            return seen();
        });
        assert.equal(offered.kind, 'execute', `the button offers Execute (${JSON.stringify(offered)})`);
        assert.ok(offered.execute && /^Execute/.test(offered.caption), JSON.stringify(offered));
        await page.keyboard.press('e');
        await page.waitForFunction(() => previewEnemies.forces.list().every(e => e.brain.state === 'dead' || !preview.damage.alive(e.entity)), null, { timeout: 5000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('in night vision the hostiles burn white-hot: a hooded hunter reads dark by night and near white once night vision is on', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        // (reduced motion: a round landing anywhere near her shakes the camera, which would move the spot read off the screenshot)
        const page = await browser.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce' });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/heat?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/heat?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        await page.evaluate(() => {
            preview.time.setTime({ hour: 23, minute: 0, second: 0 });
            preview.weather.set('clear', 'normal'); preview.ui.setGrain(null);
            const her = previewPlayer.entity;
            previewEnemies.forces.spawn('enemies:hunter', [her.position[0] + 90, her.position[1]], { rotation: 0 });
        });
        // the brightest pixel round the hunter's head, where the camera shows it now
        const read = async () => {
            const where = () => page.evaluate(() => {
                // (a car stops for him in the road and stands there with its headlights on him: the street's traffic is kept off it)
                const street = preview.active_level.agents; for (const { entity } of street.agents) if (entity.kind === 'vehicle' && Math.hypot(entity.position[0] - previewPlayer.entity.position[0], entity.position[1] - previewPlayer.entity.position[1]) < 1500) { street.release(entity); entity.destroy(); }
                previewPlayer.setHealth(100);   // (he fights her while he is read: on a slow machine he won, and her death clears every enemy)
                const foe = previewEnemies.forces.list().find(e => e.id === 'enemies:hunter'), box = document.getElementById('view').getBoundingClientRect();
                return [...preview.basement.camera.worldToClient(foe.entity.position, box)];
            });
            await where(); await page.waitForTimeout(1500);
            // (he walks while the picture is taken, further than the spot read is wide: only one he stood still for counts)
            let at, shot, still = false;
            for (let tries = 0; tries < 20 && !still; tries++) {
                at = await where(); shot = (await page.screenshot()).toString('base64');
                const after = await where(); still = Math.hypot(after[0] - at[0], after[1] - at[1]) < 5;
            }
            assert.ok(still, 'he stood still for a picture');
            return page.evaluate(async ({ shot, at }) => {
                const img = new Image(); img.src = 'data:image/png;base64,' + shot; await img.decode();
                const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
                const d = g.getImageData(Math.round(at[0]) - 8, Math.round(at[1]) - 8, 17, 17).data;
                let bright = 0; for (let i = 0; i < d.length; i += 4) bright = Math.max(bright, .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]);
                return Math.round(bright);
            }, { shot, at });
        };
        await page.waitForTimeout(6500);   // (the rain fades out over the weather's 6 s)
        // (the street is live: a car passing over him hides him for a picture, and its lamps light him, so a reading is taken again until one shows him)
        const clear = async good => { let v; for (let tries = 0; tries < 5; tries++) { v = await read(); if (good(v)) break; } return v; };
        const off = await clear(v => v < 140);
        await page.evaluate(() => previewSights.nv.toggle(true));
        const on = await clear(v => v > 200 && v > off + 60);
        const look = await page.evaluate(() => ({ level: previewHeat.level, heat: previewEnemies.forces.list().find(e => e.id === 'enemies:hunter').entity.get('look').heat }));
        assert.equal(look.level, 1, JSON.stringify(look));
        assert.equal(look.heat?.amount, .9, `drawn white-hot (${JSON.stringify(look)})`);
        assert.ok(on > 200 && on > off + 60, `near white in night vision (${off} by night, ${on} in night vision)`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test("the Gatling Gunner's barrels glow molten as it fires, as classic's did, and her own gatling shows the heat it has left on its hand\'s bar", { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/gatling?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/gatling?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        assert.equal(await page.evaluate(() => previewPlayer.inventory.count('items:gatling')), 1, 'in her inventory');
        await page.evaluate(() => { preview.time.setTime({ hour: 13, minute: 0, second: 0 }); const her = previewPlayer.entity; previewEnemies.forces.spawn('enemies:gatling_gunner', [her.position[0] + 160, her.position[1]], { rotation: Math.PI }); });
        await page.waitForFunction(() => (previewEnemies.forces.list().find(e => e.id === 'enemies:gatling_gunner')?.body.heat ?? 0) > .4, null, { timeout: 30000 });
        const glow = await page.evaluate(() => {
            const foe = previewEnemies.forces.list().find(e => e.id === 'enemies:gatling_gunner');
            return { heat: foe.body.heat, spin: foe.body.spin, values: foe.body.guns.map(g => g.get('look').values) };
        });
        assert.ok(glow.values.length > 0 && glow.values.every(v => v.heat_glow > 0 && Object.keys(v).some(k => /^heat_\d_\d$/.test(k) && v[k] > 0)), `its barrels drawn molten (${JSON.stringify(glow)})`);
        assert.ok(glow.spin > 10, `its barrels spin as it fires (${glow.spin} rad/s)`);
        await page.evaluate(() => previewEnemies.forces.clear());
        // hers: equipped from the inventory, what heat it has left is on its hand's bar in the equip panel
        await page.evaluate(() => { previewPlayer.toggleEquipment('items:gatling'); });
        await page.waitForFunction(() => previewWeapons.heat && preview.ui.getValue('hands').main.id === 'gatling' && preview.ui.getValue('hands').main.steady === 1, null, { timeout: 20000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('her fast guns meet what she points at, close and far, and her torch, in her other hand, burns a demon facing her', { skip: !chromium, timeout: 240000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })).newPage(), cdp = await page.context().newCDPSession(page);
        page.on('pageerror', e => errors.push(e.message));
        const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] });
        await page.route('http://localhost/guns?nomenu&map=moon_city_nightclub', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/guns?nomenu&map=moon_city_nightclub');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'moon_city_nightclub' && window.previewTorch, null, { timeout: 90000 });
        const stick = async (push, until) => {
            const q = await page.locator('[data-ui="hud"] [data-ui-item="touch_aim"]').boundingBox(), x = q.x + q.width / 2, y = q.y + q.height / 2;
            await touch('touchStart', x, y); await touch('touchMove', x + 20, y); await touch('touchMove', x + push, y);
            await page.waitForFunction(until, null, { timeout: 30000 }); await touch('touchEnd');
        };
        // she and a target, both held where they are; every round of hers counted, and every hit
        await page.evaluate(() => {
            const P = preview.basement.physics, her = previewPlayer.entity, at = [...her.position], T = window.T = { gap: 40, fired: 0, hits: 0, rounds: [] };
            const foe = T.foe = preview.createEntity({ template: 'engine:character', position: [at[0] + 40, at[1]], data: { team: 'hostile', nature: 'demon', health: 1e6, max_health: 1e6 } });
            preview.damage.on('hit', h => { if (h.target === foe) { if (h.kind === 'burn') T.burnt = true; else T.hits++; } });
            const make = preview.createEntity; preview.createEntity = function (d, ...rest) { const e = make.call(this, d, ...rest); if (d.owner_id === her.entity_id && d.direction) { T.fired++; T.rounds.push(e); } return e; };
            preview.registerSystem('hold_range', { beforePhysics() { P.updateBody(her, { position: at, linear_velocity: [0, 0] }); P.updateBody(foe, { position: [at[0] + T.gap, at[1]], linear_velocity: [0, 0] }); foe.rotateTo(Math.PI);
                // (a guest who walks into the lane would take the round, as they should: they are kept out of it)
                for (const { entity: e } of P.queryEntitiesInBounds({ bounds: { left: at[0] - 30, right: at[0] + 200, top: at[1] - 40, bottom: at[1] + 40 }, bounds_type: 'collision' })) if (e?.kind === 'character' && e !== her && e !== foe) e.moveTo([at[0], at[1] - 400]);
            } });
        });
        for (const id of ['rifle_rb98', 'gatling', 'pistol_anavia']) for (const gap of [35, 160]) {
            await page.evaluate(id => preview.ui.setValue('preview_weapon', id), id);
            await page.waitForFunction(id => preview.ui.getValue('hands').main.id === id && previewWeapons.hands.ready && preview.ui.getValue('hands').main.steady === 1, id, { timeout: 30000 });
            await page.evaluate(gap => Object.assign(T, { gap, fired: 0, hits: 0, rounds: [] }), gap);
            await stick(85, () => T.fired >= 8); await page.waitForFunction(() => T.rounds.every(r => r.destroyed), null, { timeout: 20000 });
            const { fired, hits } = await page.evaluate(() => ({ fired: T.fired, hits: T.hits }));
            assert.ok(hits >= fired * .8, `${id} at ${gap}: ${hits} of ${fired} landed`);
        }
        await page.evaluate(() => { T.gap = 120; previewPlayer.toggleEquipment('items:luminary_torch'); });
        await page.waitForFunction(() => preview.ui.getValue('hands').support.id === 'luminary_torch' && previewTorch.held, null, { timeout: 30000 });
        await stick(42, () => previewTorch.beaming && T.burnt);
        await page.evaluate(() => preview.ui.setValue('preview_weapon', 'rifle_rb98'));
        await page.waitForFunction(() => preview.ui.getValue('hands').both && !previewTorch.held, null, { timeout: 15000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('in the House of Death the cult drains what it holds, and the circle broken, it is loose and then goes', { skip: !chromium, timeout: 240000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 667, height: 375 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/rite?nomenu&map=house_of_death', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/rite?nomenu&map=house_of_death');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'house_of_death' && window.previewRite, null, { timeout: 90000 });
        // her out of the way in the hall, and only the cult to deal with
        await page.evaluate(() => {
            const her = previewPlayer.entity, T = window.T = { heard: [], of: id => previewEnemies.forces.list().filter(e => e.id === 'enemies:' + id && e.brain.state !== 'dead'), kill: e => preview.damage.damage(e.entity, { amount: 1e5, kind: 'x', grace: false }) };
            for (const e of ['began', 'drunk', 'broken', 'dry', 'went']) previewRite.on(e, () => T.heard.push(e));
            preview.registerSystem('hold_her', { beforePhysics() { her.set('health', 100); her.set('visible', false); preview.basement.physics.updateBody(her, { position: [900, 620], linear_velocity: [0, 0] }); } });
            previewWaves.restore({ run: { id: 'house_of_death', wave: 4, delay: .05, kills: 0, size: 0, members: [], pending: [] } });
        });
        await page.waitForFunction(() => previewRite.chanting === 6, null, { timeout: 30000 });
        await page.evaluate(() => { for (const id of ['ganger', 'gatling_gunner']) T.of(id).forEach(T.kill); T.of('captive')[0].brain.kept.drawn = .995; });
        await page.waitForFunction(() => T.heard.includes('drunk'), null, { timeout: 30000 });
        const held = await page.evaluate(() => ({ bars: preview.ui.getValue('waves.hud').bosses.map(b => b.name), candles: previewRite.lit, chapel: previewLights.isOn('house_of_death/chapel'), health: Math.round(T.of('captive')[0].entity.get('health')) }));
        assert.deepEqual(held, { bars: ['The Captive', 'The draining'], candles: 4, chapel: false, health: 792 });
        await page.evaluate(() => T.of('cultist').slice(0, 5).forEach(T.kill));
        await page.waitForFunction(() => T.heard.includes('broken') && T.of('captive')[0]?.brain.state === 'hunting', null, { timeout: 30000 });
        await page.evaluate(() => T.of('cultist').forEach(T.kill));
        await page.waitForFunction(() => T.heard.includes('went') && previewWaves.view().between, null, { timeout: 90000 });
        assert.equal(await page.evaluate(() => preview.scenes.flags.get('house.captive.went')), 1, 'the story remembers it was let go');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('in the palace a brazier flares in the demons\' eyes and burns out, and Lilitu snuffs her torch until a brazier lights it', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/flare?nomenu&map=demoness_palace', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/flare?nomenu&map=demoness_palace');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'demoness_palace' && window.previewFlares, null, { timeout: 90000 });
        // she stands by a brazier; only the foes brought in here live
        await page.evaluate(() => {
            const P = preview.basement.physics, her = previewPlayer.entity, T = window.T = { at: [1030, 800], keep: new Set(), said: [] };
            preview.registerSystem('hold_palace', { beforePhysics() { her.set('health', 100); P.updateBody(her, { position: T.at, linear_velocity: [0, 0] }); for (const f of previewEnemies.forces.list()) if (!T.keep.has(f) && f.brain.state !== 'dead' && !f.kind.label.includes('Mirror')) { f.entity.set('health', 0); f.brain.die(); } } });
            previewEnemies.forces.on('hunter', e => T.said.push(e.event)); previewPlayer.toggleEquipment('items:luminary_torch'); preview.ui.setValue('preview_weapon', 'pistol_anavia');
        });
        await page.waitForFunction(() => previewTorch.held && preview.ui.getValue('lights').prompt.includes('Flare'), null, { timeout: 30000 });
        await page.evaluate(() => { T.foe = previewEnemies.forces.spawn('enemies:hunter', [1150, 900], { rotation: 0, health: 1e4 }); T.keep.add(T.foe); });
        await page.waitForTimeout(300); await page.evaluate(() => previewFlares.press());
        const after = await page.evaluate(() => ({ lit: previewLights.isOn('demoness_palace/furn_brazier_4'), label: previewFlares.label, stunned: T.foe.brain.staggered > 0, arm: T.foe.eyes?.cover > 0, hurt: T.foe.entity.get('health') < 1e4 }));
        assert.deepEqual(after, { lit: false, label: 'Brazier · Too cold to light', stunned: true, arm: true, hurt: true });
        await page.evaluate(() => { T.keep.clear(); T.at = [900, 900]; const L = previewEnemies.forces.spawn('enemies:lilitu', [760, 880], { rotation: 0 }); T.keep.add(L); L.entity.set('health', L.entity.get('max_health') * .5); });
        await page.waitForFunction(() => previewTorch.out && preview.ui.getValue('hands').support.count === 'OUT', null, { timeout: 60000 });
        await page.evaluate(() => { T.keep.clear(); T.at = [1027, 1270]; });
        await page.waitForFunction(() => !previewTorch.out && previewTorch.held, null, { timeout: 20000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('in bubble fever her guns fire pearls that come off a wall, and a flit through a hunter leaves it slipping with bubble gut', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })).newPage(), cdp = await page.context().newCDPSession(page);
        page.on('pageerror', e => errors.push(e.message));
        const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] });
        await page.route('http://localhost/fever?nomenu&map=demoness_palace', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/fever?nomenu&map=demoness_palace');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'demoness_palace' && window.previewFever, null, { timeout: 90000 });
        await page.evaluate(() => {
            const P = preview.basement.physics, her = previewPlayer.entity, T = window.T = { at: [330, 640], keep: new Set(), rounds: [] };
            preview.registerSystem('hold_palace', { beforePhysics() { her.set('health', 100); if (T.at) P.updateBody(her, { position: T.at, linear_velocity: [0, 0] }); for (const f of previewEnemies.forces.list()) if (!T.keep.has(f) && f.brain.state !== 'dead') { f.entity.set('health', 0); f.brain.die(); } } });
            const make = preview.createEntity; preview.createEntity = function (d, ...rest) { if (d.owner_id === her.entity_id && d.direction) T.rounds.push([d.template, d.direction[0]]); return make.call(this, d, ...rest); };
            previewPlayer.inventory.add('items:bubble_tea', 1); previewPlayer.use('items:bubble_tea', 'trail'); preview.ui.setValue('preview_weapon', 'pistol_anavia');
        });
        await page.waitForFunction(() => preview.ui.getValue('hands').main.id === 'pistol_anavia' && previewWeapons.hands.ready, null, { timeout: 30000 }).catch(() => {});
        const q = await page.locator('[data-ui="hud"] [data-ui-item="touch_aim"]').boundingBox(), x = q.x + q.width / 2, y = q.y + q.height / 2;
        await touch('touchStart', x, y); await touch('touchMove', x - 20, y); await touch('touchMove', x - 85, y);
        await page.waitForFunction(() => T.rounds.some(([, way]) => way < -.9) && T.rounds.some(([, way]) => way > .9), null, { timeout: 30000 }); await touch('touchEnd');
        assert.ok(await page.evaluate(() => T.rounds.every(([template]) => template === 'weapons:pearl_round')));
        await page.evaluate(() => { T.at = null; previewPlayer.entity.moveTo([700, 860]); previewPlayer.entity.rotateTo(0); T.foe = previewEnemies.forces.spawn('enemies:hunter', [790, 860], { rotation: Math.PI, health: 1e4 }); T.keep.add(T.foe); });
        await page.keyboard.press('q');
        await page.waitForFunction(() => T.foe.gut && T.foe.slipping > 0 && previewFever.trails.length === 1, null, { timeout: 15000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('her second weapon rides on her body, clear of the one in hand, and a tap on the equip panel or Tab swaps them', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })).newPage();
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/swap?nomenu&map=moon_city_nightclub', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/swap?nomenu&map=moon_city_nightclub');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'moon_city_nightclub' && window.previewWeapons, null, { timeout: 90000 });
        const inHand = (main, second) => page.waitForFunction(([m, s]) => { const h = preview.ui.getValue('hands'); return h.main.id === m && h.second.id === s && previewWeapons.hands.ready; }, [main, second], { timeout: 30000 });
        const worn = id => page.evaluate(id => [...previewPlayer.entity.children].filter(e => e.template === 'weapons:' + id || e.data?.label === preview.directory.assets.getTemplate('weapons:' + id).data.label).length, id);
        // (every weapon she starts with, each second to the next, so every place on her body is tried)
        const all = await page.evaluate(() => { previewPlayer.inventory.add('items:maiden_kukris', 1); previewPlayer.inventory.add('items:golden_retribution', 1); return previewPlayer.inventory.entries({ category: 'weapon' }).filter(e => e.item.slot === 'weapon').map(e => e.id.slice(6)); });
        await page.evaluate(id => previewPlayer.toggleEquipment('items:' + id), all[0]);
        for (let i = 1; i < all.length; i++) { await page.evaluate(id => previewPlayer.toggleEquipment('items:' + id), all[i]); await inHand(all[i], all[i - 1]); assert.ok(await worn(all[i - 1]) >= 1, `${all[i - 1]} is on her body`); }
        const box = await page.locator('[data-ui-item="hands_swap"]').boundingBox(); assert.ok(box.width >= 44 && box.height >= 44);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await inHand(all.at(-2), all.at(-1));
        await page.keyboard.press('Tab'); await inHand(all.at(-1), all.at(-2));
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test("her death plays classic's return: she falls, OFFLINE on black, and she wakes at Dr. Yin's clinic with ONLINE on amber", { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/down?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/down?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        await page.evaluate(() => preview.damage.damage(previewPlayer.entity, { amount: 1000, grace: false }));
        await page.waitForFunction(() => previewDowned.stage === 'offline', null, { timeout: 10000 });
        await page.waitForFunction(() => document.querySelector('[data-ui-item="downed"]')?.classList.contains('stage-offline'), null, { timeout: 5000 });
        const offline = await page.evaluate(() => [...document.querySelectorAll('[data-ui-item="downed_offline"] [data-ui-item]')].map(e => e.textContent));
        assert.deepEqual(offline, ['OFF', 'LINE']);
        await page.waitForFunction(() => previewDowned.stage === 'online', null, { timeout: 30000 });
        const woke = await page.evaluate(() => ({ map: preview.active_level?.level_id, at: previewPlayer.entity.position.map(Math.round), health: previewPlayer.health, dead: previewPlayer.entity.get('dead') }));
        assert.equal(woke.map, 'medbay_sw', JSON.stringify(woke));
        assert.ok(Math.hypot(woke.at[0] - 212, woke.at[1] - 328) < 12, `beside the recovery bed (${woke.at})`);
        assert.equal(woke.health, 100); assert.equal(woke.dead, false);
        await page.waitForFunction(() => !previewDowned.active, null, { timeout: 10000 });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('blood glows white in night vision: a pool on the street reads dark by night and near white once night vision is on', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        // (reduced motion: a round landing anywhere near her shakes the camera, which would move the spot read off the screenshot)
        const page = await browser.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce' });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/nv?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/nv?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        // a night, and a pool of red blood on the street a little way from her
        const spots = await page.evaluate(() => {
            preview.time.setTime({ hour: 23, minute: 0, second: 0 });
            // (a clear night with no film grain: the city starts in rain, whose streaks and the grain's noise cross the pool
            // and the street at random and can hide how red a pool this dark reads)
            preview.weather.set('clear', 'normal'); preview.ui.setGrain(null);
            // (someone takes a hit beside her and is gone: its blood stays on the street, as the marks lay it)
            const her = previewPlayer.entity, at = [her.position[0] + 70, her.position[1]];
            const marked = new Set(preview.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'mark'));
            const hurt = preview.createEntity({ template: 'engine:character', position: at, data: { health: 1e6, max_health: 1e6, blood: 'red' } });
            preview.damage.damage(hurt, { amount: 60, direction: [0, -1], grace: false });
            hurt.destroy();
            const mark = preview.basement.elements.getEntities().find(e => e.get('components')?.[0]?.name === 'mark' && !marked.has(e));
            return { blood: [...mark.position], street: [mark.position[0] + 60, mark.position[1]] };
        });
        // round the pool, its brightest pixel and its reddest; beside it, the street's mean (where the camera puts them now)
        const read = async () => {
            await page.waitForTimeout(1500);
            const at = await page.evaluate(spots => {
                const box = document.getElementById('view').getBoundingClientRect();   // (the map's own canvas)
                return { blood: preview.basement.camera.worldToClient(spots.blood, box), street: preview.basement.camera.worldToClient(spots.street, box) };
            }, spots);
            const shot = (await page.screenshot()).toString('base64');
            return page.evaluate(async ({ shot, at }) => {
                const img = new Image(); img.src = 'data:image/png;base64,' + shot; await img.decode();
                const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
                const box = ([x, y]) => [...g.getImageData(Math.round(x) - 6, Math.round(y) - 6, 13, 13).data];
                const px = d => { const out = []; for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2]]); return out; };
                const lum = ([r, gr, b]) => .2126 * r + .7152 * gr + .0722 * b;
                const pool = px(box(at.blood)), street = px(box(at.street));
                return { bright: Math.round(Math.max(...pool.map(lum))), red: Math.max(...pool.map(([r, gr]) => r - gr)), street: Math.round(street.map(lum).reduce((a, b) => a + b, 0) / street.length), street_red: Math.max(...street.map(([r, gr]) => r - gr)) };
            }, { shot, at });
        };
        await page.waitForTimeout(6500);   // (the rain fades out over the weather's 6 s)
        // (the street is alive: a car or its lights crossing the pool or the patch beside it spoils a look, so look again once it has gone by)
        let off = await read(); for (let i = 0; i < 4 && !(off.red > off.street_red && off.bright < 120); i++) off = await read();
        await page.evaluate(() => previewSights.nv.toggle(true));
        const on = await read();
        const seen = await page.evaluate(() => { const twins = preview.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'glow');
            return { renderer: preview.basement.render.getStatistics().renderer_id, nv: previewSights.nv.intensity, twins: twins.length, shown: Math.max(0, ...twins.map(t => t.get('look').opacity ?? 1)) }; });
        const said = `(seen ${JSON.stringify(seen)}, at ${JSON.stringify(spots)}, off ${JSON.stringify(off)}, on ${JSON.stringify(on)}, errors ${JSON.stringify(errors.slice(0, 3))})`;
        assert.ok(off.red > off.street_red && off.bright < 120, `by night without it the blood is dark red ${said}`);
        assert.ok(on.bright > 180 && on.bright > on.street + 60, `in night vision it glows near white, well over the street ${said}`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('Anavia\'s talk offers salvage once five bounties are done, its guards come in at the spot, and Story/Missions lists the job', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch(), errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://localhost/missions?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/missions?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 60000 });
        // Anavia stands outside Enni Cole; before five bounties her talk has no scrap topic and her card only says come back later
        await page.waitForFunction(() => !!previewPeople.find('anavia'), null, { timeout: 10000 });
        await page.evaluate(() => previewScenes.scenes.play('scenes:anavia_talk', { data: { with: 'anavia' } }));
        await page.waitForFunction(() => { previewScenes.tap(); return preview.ui.getValue('scene.choices')?.length > 0; }, null, { polling: 250, timeout: 30000 });
        assert.deepEqual(await page.evaluate(() => preview.ui.getValue('scene.choices').map(c => c.text)), ['Ask about work', 'Goodbye']);
        await page.evaluate(() => previewScenes.pick(0));
        await page.waitForFunction(() => { previewScenes.tap(); return preview.ui.isOpen('job.offer') && !preview.ui.isOpen('scene'); }, null, { polling: 250, timeout: 20000 });
        assert.equal(await page.evaluate(() => preview.ui.getValue('contracts.offer.can')), false);
        await page.locator('[data-ui="job.offer"] [data-ui-item="decline"]').click();
        // (the card fades out before it opens again: wait until it is gone, so only the new one is there to tap)
        await page.waitForFunction(() => !preview.ui.isOpen('job.offer') && !document.querySelector('[data-ui="job.offer"]'), null, { timeout: 5000 });
        // five bounties in: her card has a job; taking it pins the spot and the HUD reads it
        await page.evaluate(() => { preview.scenes.flags.set('missions.bounties', 5); previewMissions.open('jobs:salvage'); });
        await page.waitForFunction(() => preview.ui.isOpen('job.offer') && preview.ui.getValue('contracts.offer.can') === true, null, { timeout: 5000 });
        await page.locator('[data-ui="job.offer"] [data-ui-item="take"]:visible').click();
        await page.waitForFunction(() => !!previewMissions.job && !preview.ui.isOpen('job.offer'), null, { timeout: 5000 });
        const job = await page.evaluate(() => ({ at: previewMissions.job.at, n: previewMissions.job.targets.length, title: previewMissions.job.title }));
        await page.waitForFunction(title => previewGuidance.pin?.label === title, job.title, { timeout: 5000 });
        assert.equal(await page.evaluate(() => previewGuidance.pin?.label), job.title);
        await page.waitForFunction(() => { const el = document.querySelector('.job-hud'); return el && getComputedStyle(el).display !== 'none' && /Head to the site/.test(el.textContent); }, null, { timeout: 5000 });
        // the mission banner slides down naming the job, NEW, as classic's did, below the job's readout
        await page.waitForFunction(() => { const el = document.querySelector('.mission-banner'); return el?.classList.contains('new') && el.classList.contains('active') && el.getBoundingClientRect().top >= 60; }, null, { timeout: 5000 });
        const banner = await page.evaluate(() => { const el = document.querySelector('.mission-banner'), hud = document.querySelector('.job-hud');
            return { text: el.textContent, below: el.getBoundingClientRect().top >= hud.getBoundingClientRect().bottom - 4, width: el.getBoundingClientRect().width }; });
        assert.match(banner.text, /Salvage: .+New/); assert.ok(banner.below, 'clear of the job readout'); assert.ok(banner.width >= 900, 'across the screen');
        // at the spot the guards come in
        const before = await page.evaluate(() => previewEnemies.forces.list().length);
        await page.evaluate(([x, y]) => { const e = preview.basement.elements.getEntities({ kind: 'character' })[0]; preview.basement.physics.updateBody(e, { position: [x, y + 400] }); }, job.at);
        await page.waitForFunction(([b, n]) => previewEnemies.forces.list().length >= b + n && previewMissions.job.phase === 'fight', [before, job.n], { timeout: 30000 });
        // Pause → Story/Missions lists the story's mission and the job on
        await page.waitForFunction(() => /Clear the hostiles/.test(document.querySelector(".job-hud")?.textContent), null, { timeout: 5000 });
        await page.evaluate(() => preview.ui.open('pause.story'));
        await page.waitForTimeout(500);
        const text = await page.evaluate(() => document.querySelector('[data-ui="pause.story"]').textContent);
        assert.match(text, /Old Contacts/); assert.match(text, new RegExp(job.title.replace(/[·]/g, '.')));
        assert.match(text, /Clear the hostiles/);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('wet lamp reflections follow visible bulbs under the cars only on wet nights', async () => {
    const { wetLamps } = await import('./preview/wet-lamps.mjs');
    const lamp = { position: [15, 22], color: '#ff163c', radius: 82, height: 9, intensity: 0, glow: .39, reflect: .85 };
    const render = {
        getVisibleBounds: () => ({ left: 0, right: 100, top: 0, bottom: 100 }),
        visibleLights(blend) {
            assert.equal(blend, .25);
            return [lamp, { ...lamp, position: [200, 10] }, { ...lamp, reflect: 0 }];
        }
    };
    const packets = [], frame = { submit: packet => packets.push(packet) };
    wetLamps(null, frame, .25, 0, 1);
    wetLamps(null, frame, .25, 1, 0);
    assert.equal(packets.length, 0);
    wetLamps(render, frame, .25, 1, 1);
    assert.equal(packets.length, 4, 'one bulb casts scatter, streak, head and core');
    assert.ok(packets.every(p => p.layer < -1 && p.blend === 'add'));
    assert.equal(packets[0].matrix[4] + packets[0].material.fill.from[0], 15);
    assert.ok(packets[0].matrix[5] + packets[0].material.fill.from[1] > 22);
});

test('the veranda looks out onto the city: its street drawn once from the city\'s data, sliding with the camera', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await page.route('http://localhost/view?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/view?nomenu#apt_949');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'apt_949');
        await page.waitForFunction(() => preview.active_level.views?.[0]?.view.ready, null, { timeout: 90000 });
        await page.waitForFunction(() => preview.active_level.views[0].opacity === 1, null, { timeout: 30000 });   // (faded in)
        await page.waitForTimeout(100);
        const shown = await page.evaluate(() => {
            const pictures = preview.basement.render.getFrameSnapshot().passes.flatMap(pass => pass.packets).filter(p => p.type === 'picture' && p.picture.key.startsWith('map_view:'));
            return { pictures: pictures.map(p => [p.picture.key.split(':').slice(2).join(':'), p.layer, p.opacity]), matrix: pictures[0]?.picture.matrix };
        });
        assert.deepEqual(shown.pictures.filter(([key]) => key === 'sdc:day').map(([, layer, opacity]) => [layer, opacity]), [[-100, 1]], 'the city\'s street, under the apartment');
        assert.ok(Math.abs(shown.matrix[0] + .3) < 1e-9, 'turned half round, at 0.3');
    } finally { await browser.close(); }
});

test('the simulation runs at full or half rate from the settings, at the same speed, and the choice is kept', async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await page.route('http://localhost/rate?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/rate?nomenu#apt_949');
        await page.waitForFunction(() => window.preview?.running);
        const rate = () => page.evaluate(() => [preview.ui.getValue('options.step_rate'), preview.step_rate, preview.basement.physics.config.fixed_step, preview.lobby.clock.loop_config.STEP_MS]);
        assert.deepEqual(await rate(), [60, 60, 1 / 60, 1 / 60 * 1000], 'full by default');
        await page.keyboard.press('Escape');
        await page.locator('[data-ui="pause"] [data-ui-item="settings"]').first().click();
        await page.locator('[data-ui="pause.settings"] [data-ui-item="step_rate"]').click();
        assert.deepEqual(await rate(), [30, 30, 1 / 30, 1 / 30 * 1000], 'a tap is half');
        await page.reload();
        await page.waitForFunction(() => window.preview?.running);
        assert.deepEqual(await rate(), [30, 30, 1 / 30, 1 / 30 * 1000], 'the choice is kept');
        await page.evaluate(() => preview.ui.setValue('options.step_rate', 60));
        assert.deepEqual(await rate(), [60, 60, 1 / 60, 1 / 60 * 1000], 'and full again');
    } finally { await browser.close(); }
});

test('the camera edge lock holds the camera over the map, and the settings switch takes it off and keeps the choice', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await page.route('http://localhost/edges?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/edges?nomenu#apt_949');
        await page.waitForFunction(() => window.preview?.running);
        // far off the map's top-left corner: held inside the map while the lock is on, left there while it is off
        const far = () => page.evaluate(() => { const c = preview.basement.camera; c.setView({ position: [-5000, -5000] }); return c.getView().position; });
        assert.equal(await page.evaluate(() => preview.ui.getValue('options.camera_edges')), true, 'on by default');
        let [x, y] = await far();
        assert.ok(x > -5000 && y > -5000, `held over the map: ${x}, ${y}`);
        await page.evaluate(() => preview.ui.setValue('options.camera_edges', false));
        [x, y] = await far();
        assert.deepEqual([x, y], [-5000, -5000], 'off: the camera goes where it is put');
        await page.reload();
        await page.waitForFunction(() => window.preview?.running);
        assert.equal(await page.evaluate(() => preview.ui.getValue('options.camera_edges')), false, 'the choice is kept');
        await page.evaluate(() => preview.ui.setValue('options.camera_edges', true));
        [x, y] = await far();
        assert.ok(x > -5000 && y > -5000, 'on again');
    } finally { await browser.close(); }
});

test('colour grades compare, reset, round-trip through JSON and survive reload', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await page.route('http://localhost/grade?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/grade?nomenu#apt_949');
        await page.waitForFunction(() => window.preview?.running);
        await page.evaluate(() => preview.ui.open('pause'));
        await page.locator('[data-ui="pause"] [data-ui-item="colour_grade"]').click();
        const item = id => page.locator('.cg [data-ui-item="' + id + '"]');
        const frame = () => page.evaluate(() => preview.basement.render.getEffects().frame);
        const grade = () => page.evaluate(() => preview.ui.getValue('grade'));
        const baseline = await frame();
        await item('neon_dream').click();
        assert.equal((await grade()).saturate, 140);
        assert.notDeepEqual(await frame(), baseline);
        await item('before').click();
        assert.deepEqual(await frame(), baseline);
        await item('after').click();
        await page.setViewportSize({ width: 390, height: 664 });
        // (the panel is laid out again a few frames after the resize: click the track once it stands still)
        const slot = item('temp').locator('.ui-track'); let track = null;
        for (let still = 0; still < 5;) { const box = await slot.boundingBox(); still = track && box && box.x === track.x && box.y === track.y && box.width === track.width ? still + 1 : 0; track = box; await page.waitForTimeout(100); }
        await page.mouse.click(track.x + track.width * .7, track.y + 1);
        const custom = await grade();
        assert.ok(Math.abs(custom.temp - 40) <= 2);
        const download = page.waitForEvent('download');
        await item('export').click();
        const file = await (await download).path();
        await item('none').click();
        assert.deepEqual(await frame(), baseline);
        const chooser = page.waitForEvent('filechooser');
        await item('import').click();
        await (await chooser).setFiles(file);
        await page.waitForFunction(() => preview.ui.getValue('grade_status') === 'Grade imported');
        assert.deepEqual(await grade(), custom);
        await page.reload();
        await page.waitForFunction(() => window.preview?.running);
        assert.deepEqual(await grade(), custom);
    } finally { await browser.close(); }
});

test('Auto grades follow the clock with separate Day, Night and legacy Manual values', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await page.route('http://localhost/cycle?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.addInitScript(() => {
            const key = 'dfab.preview.colour_grade';
            if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ values: { saturate: 83 } }));
        });
        await page.goto('http://localhost/cycle?nomenu#apt_949');
        const open = () => page.evaluate(() => { preview.ui.open('pause'); preview.ui.open('colour_grade'); });
        const click = id => page.locator('.cg [data-ui-item="' + id + '"]').click();
        // (the drawer lies over the game's own look, so its grade is the last)
        const saturation = () => page.evaluate(() => preview.basement.render.getEffects().frame.findLast(e => e.type === 'grade').saturation);
        await page.waitForFunction(() => window.preview?.running);
        assert.equal(await saturation(), .83);
        await open();
        await click('night'); assert.equal(await saturation(), 1.23);
        await click('ember_drive'); assert.equal(await saturation(), 1.28);
        await click('day'); await click('neon_dream');
        assert.equal(await saturation(), 1.4);
        await click('night'); await click('amber_night');
        assert.equal(await saturation(), 1.1);
        await page.evaluate(() => { preview.ui.close('colour_grade'); preview.ui.close('pause'); preview.time.setSpeed(0); });
        for (const [hour, expected] of [[12, 1.4], [19, 1.19], [22, 1.1], [6, 1.25]]) {
            await page.evaluate(hour => { preview.time.setTime({ hour, minute: 0, second: 0 }); }, hour);
            await page.waitForFunction(value => Math.abs(preview.basement.render.getEffects().frame.findLast(e => e.type === 'grade').saturation - value) < .0001, expected);
        }
        await page.reload();
        await page.waitForFunction(() => window.preview?.running);
        assert.equal(await page.evaluate(() => preview.ui.getValue('grading').auto), true);
        await open();
        for (const [id, expected] of [['day', 1.4], ['night', 1.1], ['manual', .83]]) {
            await click(id);
            assert.equal(await saturation(), expected);
        }
    } finally { await browser.close(); }
});

test('the Color Grade panel moves by its title bar, folds down to it, and keeps both', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
        await page.route('http://localhost/panel?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/panel?nomenu#apt_949'); await page.waitForFunction(() => window.preview?.running, null, { timeout: 90000 });
        const open = () => page.evaluate(() => { preview.ui.open('pause'); preview.ui.open('colour_grade'); }), card = page.locator('.cg .cg-card'), item = id => page.locator('.cg [data-ui-item="' + id + '"]');
        await open(); const from = await card.boundingBox(), title = await item('title').boundingBox();
        await page.mouse.move(title.x + 40, title.y + 8); await page.mouse.down(); await page.mouse.move(title.x - 160, title.y - 32, { steps: 5 }); await page.mouse.up();
        const moved = await card.boundingBox(); assert.ok(Math.abs(moved.x - (from.x - 200)) < 2 || moved.x === 0, `it follows the hand (${from.x} to ${moved.x})`);
        await item('contrast').locator('[data-nudge="1"]').click(); assert.equal(await page.evaluate(() => preview.ui.getValue('grade').contrast), 101, 'its dials work where it stands');
        await item('fold').click(); await item('contrast').waitFor({ state: 'hidden' });
        const small = await card.boundingBox(); assert.ok(small.height < 70 && small.x === moved.x, 'folded down to its bar, in place');
        await page.reload(); await page.waitForFunction(() => window.preview?.running, null, { timeout: 90000 }); await open();
        const kept = await card.boundingBox(); assert.ok(Math.abs(kept.x - small.x) < 2 && kept.height < 70, 'both kept');
        await page.setViewportSize({ width: 390, height: 640 }); await page.waitForFunction(() => { const b = document.querySelector('.cg-card').getBoundingClientRect(); return b.left >= 0 && b.right < 391; }); // its width is not a whole pixel
        await item('fold').click(); await item('contrast').waitFor(); const full = await card.boundingBox(); assert.ok(full.y >= 0 && full.y + full.height <= 641, 'opened again, it stays on the screen');
    } finally { await browser.close(); }
});

test('in the city, Day and Night tune its own two looks to a tenth, kept for it alone', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await page.route('http://localhost/city?nomenu', route => route.fulfill({ path: join(root, 'DFAB Preview.html'), contentType: 'text/html' }));
        await page.goto('http://localhost/city?nomenu#sdc'); await page.waitForFunction(() => window.preview?.running, null, { timeout: 90000 });
        await page.evaluate(() => { preview.time.setSpeed(0); preview.time.setTime({ hour: 13, minute: 0 }); });
        await page.waitForFunction(() => !preview.active_level.night_on);
        await page.evaluate(() => { preview.ui.open('pause'); preview.ui.open('colour_grade'); });
        const item = id => page.locator('.cg [data-ui-item="' + id + '"]'), grade = id => page.evaluate(id => preview.ui.getValue('grade')[id], id);
        const night = () => page.evaluate(() => { const l = preview.active_level; return { on: l.night_on, tint: l.night.tint, contrast: l.night.effects.find(e => e.type === 'grade').contrast ?? 1 }; });
        const shipped = await night(); assert.equal(shipped.on, false, 'noon');
        await item('night').click(); assert.deepEqual(await night(), { ...shipped, on: true }, 'the night, shown at noon, as its data has it');
        assert.equal(await item('dark_color').isVisible(), false); await item('advanced').click(); await item('dark_color').waitFor();
        await item('contrast').locator('[data-nudge="1"]').click(); assert.equal(await grade('contrast'), Math.round(shipped.contrast * 100) + 1, 'one more than the city ships with');
        await item('contrast').locator('.ui-value').click(); await page.keyboard.type('96.54'); await page.keyboard.press('Enter');
        assert.equal(await grade('contrast'), 96.5); assert.equal((await night()).contrast, .965);
        await item('dark_color').locator('input').evaluate(e => { e.value = '#003040'; e.dispatchEvent(new Event('input', { bubbles: true })); });
        assert.equal((await night()).tint, 'rgba(0,48,64,0.7)', 'its colour, not its depth');
        const effects = () => page.evaluate(() => preview.active_level.night.effects.map(e => e.type)), plain = await effects();
        await item('sh_lift').locator('[data-nudge="1"]').click(); assert.ok((await effects()).includes('shadows'));
        assert.equal(await item('bokeh').isVisible(), false); await item('lens').click(); await item('jewels').click();
        const bokeh = await page.evaluate(() => preview.active_level.night.effects.find(e => e.type === 'bokeh')); assert.deepEqual([bokeh.blades, bokeh.rim, bokeh.clear], [6, 1, .3], 'cut glass round a clear centre');
        for (const id of ['blur', 'motion', 'aberration', 'star', 'fog', 'grain']) await item(id).locator('[data-nudge="1"]').click();
        assert.deepEqual((await effects()).filter(t => !plain.includes(t)), ['shadows', 'fog_glow', 'star_glow', 'blur', 'motion_blur', 'bokeh', 'aberration', 'grain'], 'each dial its effect, in order');
        for (const id of ['blur', 'motion', 'aberration', 'star', 'fog', 'grain', 'bokeh', 'sh_lift']) { await item(id).locator('.ui-value').click(); await page.keyboard.type('0'); await page.keyboard.press('Enter'); }
        assert.deepEqual(await effects(), plain, 'at 0 nothing is laid, at no cost');
        await item('before').click(); assert.equal((await night()).tint, shipped.tint, 'Original is the city as it ships');
        await page.evaluate(() => { preview.ui.close('colour_grade'); preview.ui.close('pause'); });
        assert.equal((await night()).on, false, 'closing goes back to the clock'); assert.equal((await night()).contrast, .965, 'with what was tuned');
        await page.reload(); await page.waitForFunction(() => window.preview?.running, null, { timeout: 90000 });
        await page.waitForFunction(() => preview.active_level.night.tint === 'rgba(0,48,64,0.7)', null, { timeout: 20000 });
        await page.evaluate(() => { preview.ui.open('pause'); preview.ui.open('colour_grade'); });
        await item('night').click(); await item('place').click(); assert.equal((await night()).tint, shipped.tint, 'Built-in puts it back');
    } finally { await browser.close(); }
});

test('touch HUD slides on visibility changes and glitches only the target on swaps', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 880, height: 430 }, isMobile: true, hasTouch: true });
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        const dock = page.locator('[data-ui-item="touch_use"]');
        await dock.evaluate(button => {
            window.motionLog = [];
            button.addEventListener('transitionrun', e => motionLog.push(e.propertyName));
            button.addEventListener('animationstart', e => motionLog.push(e.animationName));
        });
        const move = async x => page.evaluate(x => {
            window.motionLog = [];
            preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, 589] });
        }, x);
        await move(202);
        await page.waitForFunction(() => motionLog.includes('translate') && motionLog.includes('opacity'));
        await dock.evaluate(button => Promise.all(button.getAnimations().map(a => a.finished)).then(() => true));
        await move(305);
        await page.waitForFunction(() => motionLog.includes('paw-target-in') && motionLog.includes('paw-target-out'));
        assert.equal(await page.evaluate(() => motionLog.includes('translate')), false);
        assert.equal(await dock.locator('.paw-target').textContent(), 'Stims');
        await move(485);
        await page.waitForFunction(() => motionLog.includes('translate') && motionLog.includes('opacity'));
        assert.equal(await dock.evaluate(button => getComputedStyle(button).pointerEvents), 'none');
        await dock.waitFor({ state: 'hidden' });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await move(202);
        await dock.waitFor();
        await move(305);
        await page.locator('[data-ui-item="touch_use"].action-refill').waitFor();
        assert.equal(await dock.evaluate(button => button.getAnimations({ subtree: true }).length), 0);
    } finally { await browser.close(); }
});

test('the apartment\'s workbench opens its crafting screen, and Craft, then Sure?, makes the Laser Sight from scrap', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        await page.evaluate(() => {
            previewPlayer.inventory.add('items:scrap', 400);
            const bench = preview.basement.elements.getEntities({ kind: 'prop' }).find(e => e.get('station') === 'craft');
            const [x, y] = bench.position;
            preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, y + 40] });
        });
        await page.locator('[data-ui-item="touch_use"].action-craft').tap();
        const screen = page.locator('[data-ui="workbench"]');
        await screen.getByText('400 scrap').waitFor();
        await screen.getByText('Laser Sight').waitFor();
        const make = screen.locator('[data-ui-item="recipes.0.recipe_make"]');
        await make.tap();
        await screen.getByText('Sure?').waitFor();
        await make.tap();
        await page.waitForFunction(() => previewPlayer.inventory.has('items:laser_sight'));
        assert.equal(await page.evaluate(() => previewPlayer.inventory.count('items:scrap')), 250);
        await screen.getByText('1 of 9 crafted').waitFor();
        await screen.locator('[data-ui-item="close"]').tap();
        await page.waitForFunction(() => !preview.ui.isOpen('workbench'));
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('the Clothing Dyer, made at the workbench, stands in her bedroom and dyes the top of her outfit for 20 scrap', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        const made = await page.evaluate(() => {
            previewPlayer.inventory.add('items:scrap', 1020);
            previewCrafting.craft('clothing_dyer');
            return previewCrafting.craft('clothing_dyer');
        });
        assert.equal(made, true);
        await page.evaluate(() => {
            const station = preview.basement.elements.getEntities({ kind: 'prop' }).find(e => e.get('station') === 'dye');
            const [x, y] = station.position;
            preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, y + 38] });
        });
        await page.locator('[data-ui-item="touch_use"].action-dye').tap();
        const screen = page.locator('[data-ui="dyer"]');
        await screen.getByText('20 scrap a piece').waitFor();
        await screen.locator('[data-ui-item="palette.15"]').tap();   // (Violet)
        await screen.getByText('Dye 1 · 20 scrap').waitFor();
        await screen.locator('[data-ui-item="apply"]').tap();
        await page.waitForFunction(() => previewWardrobe.dyes(previewWardrobe.outfit())?.top === '#8a2be2');
        assert.equal(await page.evaluate(() => previewPlayer.inventory.count('items:scrap')), 0);
        await screen.getByText('1 piece dyed').waitFor();
        await screen.locator('[data-ui-item="close"]').tap();
        await page.waitForFunction(() => !preview.ui.isOpen('dyer'));
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('what she owns stands on a map a save is restored onto: Car.ME brings a bought car round, and her dyer is home', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const open = async map => {   // (a fresh page: the map is built first, the save restored onto it after)
            await page.goto('about:blank');
            await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#' + map);
            await page.waitForFunction(id => globalThis.preview?.running && preview.active_level?.level_id === id, map, { timeout: 60000 });
        };
        await open('sdc');
        const bought = await page.evaluate(() => {
            const id = previewGarage.buy('gelfash', 'gelfash_sprint').id, came = !!previewCarMe.summon(id);
            previewPlayer.inventory.add('items:scrap', 1000); previewCrafting.craft('clothing_dyer'); previewCrafting.craft('clothing_dyer');
            globalThis.kept = preview.saves.capture();
            return { id, came, kept };
        });
        assert.equal(bought.came, true, 'bought with the city loaded, it comes');
        await open('sdc');
        const restored = await page.evaluate(({ id, kept }) => {
            preview.saves.restore(kept);
            const car = previewCarMe.summon(id), near = car && Math.hypot(car.position[0] - previewPlayer.entity.position[0], car.position[1] - previewPlayer.entity.position[1]);
            const count = () => preview.basement.physics.elements.getEntities({ kind: 'vehicle' }).filter(c => c.get('car_id') === id).length;
            const one = count(); previewGarage.sell(id);
            return { near, one, sold: count() };
        }, bought);
        assert.ok(restored.near > 0 && restored.near < 260, 'a restored car comes to her side');
        assert.deepEqual([restored.one, restored.sold], [1, 0], 'one of it, and none once sold');
        await open('apt_949');
        assert.equal(await page.evaluate(kept => { preview.saves.restore(kept); return !!preview.active_level.map.entity('clothing_dyer'); }, bought.kept), true, 'her dyer stands');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('Car.ME\'s Summon looks as it works: gold while it has focus in the city, faded at home', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
        const errors = []; page.on('pageerror', error => errors.push(error.message));
        for (const [map, ready] of [['sdc', true], ['apt_949', false]]) {
            await page.goto('about:blank');
            await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#' + map);
            await page.waitForFunction(id => globalThis.preview?.running && preview.active_level?.level_id === id, map, { timeout: 60000 });
            await page.evaluate(() => preview.ui.open('phone.carme'));
            const button = page.locator('.cm-summon'); await button.waitFor();
            await page.waitForFunction(ready => document.querySelector('.cm-summon').classList.contains(ready ? 'is-focus' : 'is-inactive'), ready, { timeout: 10000 });
            const look = await button.evaluate(el => { const s = getComputedStyle(el); return { gold: s.backgroundImage.includes('gradient'), faded: Number(s.opacity) < 1 }; });
            assert.deepEqual(look, { gold: true, faded: !ready }, map);
        }
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('menus come in one item after another, in order, and the volume sliders drag, set the mix and are kept', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 500 } }), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const load = async () => { await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949'); await page.waitForFunction(() => window.preview?.running, null, { timeout: 60000 }); };
        await load();
        const turns = (screen, column) => page.evaluate(([screen, column]) => {
            preview.ui.open(screen);
            return [...document.querySelector(`[data-ui="${screen}"] [data-ui-item="${column}"]`).children].filter(e => e.dataset.uiItem && !e.hidden).map(e => e.getAnimations()[0]?.effect.getTiming().delay ?? null);
        }, [screen, column]);
        for (const [screen, column] of [['pause', 'nav'], ['pause.settings', 'body']]) {
            const delays = await turns(screen, column);
            assert.ok(delays.length > 10 && delays.every((d, i) => d !== null && (!i || d > delays[i - 1])), `${screen}: ${delays}`);
        }
        await page.waitForTimeout(1600);
        const drag = async (id, share) => {
            const track = page.locator(`[data-ui="pause.settings"] [data-ui-item="${id}"] .ui-track`); await track.scrollIntoViewIfNeeded();
            const box = await track.boundingBox(), y = box.y + box.height / 2;
            await page.mouse.move(box.x + box.width * .9, y); await page.mouse.down(); await page.mouse.move(box.x + box.width * share, y, { steps: 3 }); await page.mouse.up();
        };
        await drag('music_volume', .25); await drag('sfx_volume', .4);
        const mix = () => page.evaluate(() => [preview.audio.getLevel('music'), preview.audio.getLevel('sfx')]);
        assert.deepEqual(await mix(), [.25, .4]);
        await load(); assert.deepEqual(await mix(), [.25, .4], 'kept for the next play');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('by touch she grabs her sofa, drags it, and turns it with the stick that takes the fire stick\'s place', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        await page.evaluate(() => preview.basement.physics.updateBody(previewPlayer.entity, { position: [487, 640] }));
        const sofa = () => page.evaluate(() => { const e = preview.active_level.map.entity('furn_sofa'); return [...e.position, Math.round(e.rotation * 180 / Math.PI + 720) % 360]; });
        const from = await sofa(), touch = await page.context().newCDPSession(page);
        const send = (type, at) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1 }] : [] });
        await page.locator('[data-ui-item="touch_grab"]').tap();
        await page.locator('[data-ui-item="touch_turn"]').waitFor();
        assert.equal(await page.locator('[data-ui-item="touch_aim"]').isVisible(), false, 'no firing with her hands full');
        await send('touchStart', [120, 300]); await send('touchMove', [120, 355]);
        await page.waitForFunction(y => preview.active_level.map.entity('furn_sofa').position[1] > y + 30, from[1]);
        await send('touchEnd');
        const box = await page.locator('[data-ui-item="touch_turn"]').boundingBox(), centre = [box.x + box.width / 2, box.y + box.height / 2];
        await send('touchStart', centre); await send('touchMove', [centre[0] + 40, centre[1] - 38]);
        await page.waitForFunction(() => Math.round(preview.active_level.map.entity('furn_sofa').rotation * 180 / Math.PI + 720) % 360 === 225);
        await send('touchMove', [centre[0] + 50, centre[1] + 6]);
        await page.waitForFunction(() => Math.round(preview.active_level.map.entity('furn_sofa').rotation * 180 / Math.PI + 720) % 360 === 270);
        await send('touchEnd');
        await page.locator('[data-ui-item="touch_put_back"]').tap();
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        assert.deepEqual((await sofa()).map(Math.round), from.map(Math.round), 'a tap on PUT BACK stands it where it was');
        assert.equal(await page.evaluate(() => previewHome.holding), null);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('every sound stands where its group should over the music, and none is left out of the balance', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.waitForFunction(() => globalThis.preview?.running && preview.active_level);
        const levels = await page.evaluate(() => preview.directory.assets.getResource('sounds:levels')), { scores } = await page.evaluate(measureInPage, false);
        assert.ok(Object.keys(scores).length > 50); assert.deepEqual(outOfBalance(levels, scores), []);
    } finally { await browser.close(); }
});

test('from the inventory a stored couch comes out into her hands and goes back, and her car is called round in the city', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }), errors = [], url = pathToFileURL(join(root, 'DFAB Preview.html')).href;
        page.on('pageerror', error => errors.push(error.message));
        const act = async (name, action) => {
            await page.evaluate(() => preview.ui.open('pause.inventory'));
            const pill = page.locator('.fl-inv', { hasText: name }).first(); await pill.scrollIntoViewIfNeeded(); await pill.locator('.fl-inv-node').tap();
            await page.waitForFunction(({ name, action }) => [...document.querySelectorAll('.fl-inv')].some(e => e.textContent.includes(name) && e.querySelector('.fl-inv-caption')?.textContent === action), { name, action });
            await pill.locator('.fl-inv-consume').tap(); await page.waitForFunction(() => !preview.ui.isOpen('pause.inventory'));
        };
        await page.goto(url + '?nomenu#apt_949'); await page.locator('[data-ui-item="touch_aim"]').waitFor();
        await page.evaluate(() => { previewPlayer.earn(9000); previewStore.open(); previewStore.buy('furniture:channel_couch'); previewStore.buy('furniture:channel_couch'); preview.basement.physics.updateBody(previewPlayer.entity, { position: [700, 430] }); });
        await act('Channel Couch', 'PLACE');
        await page.waitForFunction(() => previewHome.holding?.name === 'Channel Couch');
        await page.locator('[data-ui-item="touch_store"]').tap();
        await page.waitForFunction(() => !previewHome.holding && previewHome.stored().get('furniture:channel_couch') === 1);
        await page.goto('about:blank'); await page.goto(url + '?nomenu#sdc'); await page.waitForFunction(() => globalThis.preview?.running && globalThis.previewCarMe && preview.active_level?.map);
        // (the street is live: with someone on every side of her there is no room to bring it to, and she asks again)
        const beside = () => page.waitForFunction(() => { const car = preview.active_level.map.entity('blackmark'), her = previewPlayer.entity; return car && Math.hypot(car.position[0] - her.position[0], car.position[1] - her.position[1]) < 260; }, null, { timeout: 8000 }).then(() => true, () => false);
        let round = false;
        for (let tries = 0; tries < 5 && !round; tries++) { await act('Blackmark', 'SUMMON'); round = await beside(); }
        assert.ok(round, 'her car is brought round');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('by touch the Silver Queen is entered by its lobby or straight home, and the lift is for residents', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const on = id => page.waitForFunction(id => globalThis.preview?.running && preview.active_level?.level_id === id && !preview.active_level.loading, id, { timeout: 60000 });
        const stand = (x, y) => page.evaluate(([x, y]) => preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, y] }), [x, y]);
        const use = page.locator('[data-ui-item="touch_use"]'), also = page.locator('[data-ui-item="touch_use_also"]');
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#silver_queen_lobby'); await on('silver_queen_lobby');
        // the concierge talks across her desk
        await stand(222, 430); await use.filter({ hasText: 'Odile' }).waitFor();
        await page.evaluate(() => previewUnits.revoke('apt_949'));
        await stand(500, 150); await use.filter({ hasText: 'Residents only' }).tap(); await page.waitForTimeout(600);
        assert.equal(await page.evaluate(() => preview.active_level.level_id), 'silver_queen_lobby', 'the lift does not go up for her');
        await page.evaluate(() => previewUnits.grant('apt_949')); await stand(500, 400); await use.waitFor({ state: 'hidden' });
        await stand(500, 150); await use.filter({ hasText: 'Apartment 949' }).tap(); await on('apt_949');
        await stand(700, 870); await use.filter({ hasText: 'to Lobby' }).waitFor(); await also.filter({ hasText: 'to City' }).tap(); await on('sdc');
        await stand(867.5, 2410); await use.filter({ hasText: 'the Silver Queen' }).waitFor(); await also.filter({ hasText: '949' }).tap(); await on('apt_949');
        await stand(700, 870); await use.filter({ hasText: 'to Lobby' }).tap(); await on('silver_queen_lobby');
        const [x, y] = await page.evaluate(() => previewPlayer.entity.position); assert.ok(y < 260 && x > 300 && x < 700, `she comes down by the lifts (${x}, ${y})`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('by touch the Ashgrove opens to anyone: its agent talks across the desk, and its lift is for residents, up to the flat behind the bay', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const on = id => page.waitForFunction(id => globalThis.preview?.running && preview.active_level?.level_id === id && !preview.active_level.loading, id, { timeout: 60000 });
        const stand = (x, y) => page.evaluate(([x, y]) => preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, y] }), [x, y]);
        const use = page.locator('[data-ui-item="touch_use"]');
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#sdc'); await on('sdc');
        await stand(21700, 24415); await use.filter({ hasText: 'the Ashgrove' }).tap(); await on('ashgrove_lobby');
        await stand(995, 560); await use.filter({ hasText: 'Rowan' }).waitFor();
        await stand(300, 140); await use.filter({ hasText: 'Residents only' }).tap(); await page.waitForTimeout(600);
        assert.equal(await page.evaluate(() => preview.active_level.level_id), 'ashgrove_lobby');
        // hers: up by the lift, its kitchen hers to list, and home straight from the street
        const kitchens = () => page.evaluate(() => previewHome.records().filter(r => r.name === 'Gas Range').length), before = await kitchens();
        await page.evaluate(() => previewUnits.grant('ashgrove_unit')); assert.equal(await kitchens(), before + 1, 'another\'s kitchen is not in her inventory until the home is hers');
        await stand(300, 400); await use.waitFor({ state: 'hidden' }); await stand(300, 140); await use.filter({ hasText: 'Home' }).tap(); await on('ashgrove_unit');
        await stand(690, 960); await use.filter({ hasText: 'to Lobby' }).tap(); await on('ashgrove_lobby');
        await stand(720, 845); await use.filter({ hasText: 'to City' }).tap(); await on('sdc');
        const [x, y] = await page.evaluate(() => previewPlayer.entity.position); assert.ok(Math.hypot(x - 21700, y - 24448) < 60, `out by its own door (${x}, ${y})`);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('touch cabinets sell a drink once and restore health and stims', { skip: !chromium, timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        const visit = async kind => {
            await page.evaluate(kind => {
                const station = preview.basement.elements.getEntities({ kind: 'prop' }).find(e => e.get('station') === kind);
                const [x, y] = station.position;
                preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, y + 49] });
            }, kind);
            await page.locator('[data-ui-item="touch_use"].action-' + kind).tap();
        };
        await visit('vend');
        await page.locator('[data-ui-item="bubble_tea"]').waitFor();
        const cabinet = page.locator('[data-ui="minispree"] [data-ui-item="cabinet"]');
        await cabinet.waitFor();
        await cabinet.evaluate(img => img.decode());
        assert.ok(await cabinet.evaluate(img => img.naturalWidth >= 480));
        assert.equal(await page.locator('[data-ui-item="stellar_lemonade"]').isVisible(), false);
        await page.locator('[data-ui-item="bubble_tea"]').tap();
        await page.getByText('Bubble Tea is in your bag (1)').waitFor();
        assert.equal(await page.evaluate(() => previewPlayer.money), 70);
        assert.equal(await page.evaluate(() => previewPlayer.value('speed', 100)), 100, 'bought, not yet drunk');
        await page.locator('[data-ui="minispree"] [data-ui-item="close"]').tap();
        await page.evaluate(() => previewPlayer.use('items:bubble_tea'));
        assert.equal(await page.evaluate(() => previewPlayer.value('speed', 100)), 120);
        await page.evaluate(() => preview.scenes.flags.set('missions.bounties', 5));
        await visit('vend');
        await page.locator('[data-ui-item="stellar_lemonade"]').tap();
        await page.getByText('Not enough Personics').waitFor();
        assert.equal(await page.evaluate(() => previewPlayer.money), 70);
        await page.locator('[data-ui="minispree"] [data-ui-item="close"]').tap();
        const full = await page.evaluate(() => {
            const count = previewMoves.boosters;
            previewPlayer.setHealth(40);
            previewMoves.booster();
            return count;
        });
        assert.equal(await page.evaluate(() => previewMoves.boosters), full - 1);
        await visit('refill');
        await page.waitForFunction(count => previewMoves.boosters === count && previewPlayer.health === previewPlayer.max_health, full);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('speech bubbles: her emote from the dance picker is answered, drawn in the look the settings pick, stacked clear of hers; Off hides them and the choice is kept', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = []; page.on('pageerror', error => errors.push(error.message));
        const url = pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu&crew=max#moon_city_nightclub';
        await page.goto(url); await page.waitForFunction(() => globalThis.previewSpeech && globalThis.preview?.running && preview.active_level?.level_id === 'moon_city_nightclub', null, { timeout: 60000 });
        await page.waitForFunction(() => previewCrew.members().some(m => m.id === 'max' && m.entity));
        // (both bubbles up at once is a moment: a slow runner can miss it, so she smiles again)
        for (let tries = 3; ; ) {
            if (!await page.locator('.emote-smile').isVisible()) await page.locator('[data-ui-item="touch_dance"]').tap();
            await page.locator('.emote-smile').tap();
            try { await page.waitForFunction(() => { const b = previewSpeech.talk.bubbles(); return b.some(x => x.emote === 'smile') && b.some(x => x.name === 'Max' && x.scale === 1); }, null, { timeout: 10000 }); break; }
            catch (error) { if (!--tries) throw error; }
        }
        await page.waitForSelector('#bubbles.bb-light .bb-named');
        const apart = await page.evaluate(() => { const [a, b] = ['.bb-her .bb-body', '.bb-named .bb-body'].map(s => document.querySelector(s)?.getBoundingClientRect()); return !a || a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left; });
        assert.ok(apart, 'the answer does not lie over her face');
        await page.evaluate(() => { preview.ui.open('pause'); preview.ui.open('pause.settings'); });
        const next = page.locator('[data-ui-item="bubbles"]'); await next.scrollIntoViewIfNeeded();
        // (a slow runner can drop a tap while the page is still sliding in: tapped again only if the setting has not moved)
        const bubbles = () => page.evaluate(() => preview.ui.getValue('options.bubbles'));
        for (const look of ['neon', 'off']) for (let tries = 3, was = await bubbles(); ; ) {
            await next.tap();
            try { await page.waitForFunction(look => preview.ui.getValue('options.bubbles') === look, look, { timeout: 10000 }); break; }
            catch (error) { if (!--tries || await bubbles() !== was) throw error; }
        }
        await page.evaluate(() => preview.ui.close('pause')); await page.waitForFunction(() => !document.querySelector('#bubbles .bb'));
        assert.equal(await page.evaluate(() => previewSpeech.talk.emote('smile')), false, 'off is off');
        await page.reload(); await page.waitForFunction(() => globalThis.previewSpeech && globalThis.preview?.running, null, { timeout: 60000 });
        assert.equal(await page.evaluate(() => preview.ui.getValue('options.bubbles')), 'off', 'the choice is kept');
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('the music player and the lists come out over the running game: its stations switch, a row pins its place, she still walks, and both fit every screen', { skip: !chromium, timeout: 180000 }, async () => {
    const browser = await chromium.launch(), url = pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#sdc', errors = [];
    const ready = async options => { const page = await browser.newPage(options); page.on('pageerror', e => errors.push(e.message)); await page.goto(url); await page.waitForFunction(() => globalThis.previewLists && globalThis.preview?.running && preview.active_level?.level_id === 'sdc' && preview.ui.isOpen('hud'), null, { timeout: 60000 }); return page; };
    try {
        const page = await ready({ viewport: { width: 1280, height: 720 } });
        await pressUntil(page, 'o', () => previewRadio.open);
        await page.click('[data-ui-item="radio_station"]'); assert.equal(await page.evaluate(() => previewRadio.station), 'mune');
        await page.waitForFunction(() => { const i = document.querySelector('.rd-logo'); return i.src.startsWith('data:image/svg') && i.complete && i.naturalWidth > 0; });
        await page.click('[data-ui-item="radio_play"]'); assert.equal(await page.evaluate(() => previewRadio.playing), true);
        await pressUntil(page, 'l', () => previewLists.open);
        await page.locator('.gl-attractions .gl-entry').nth(1).click();
        const row = await page.evaluate(() => previewLists.rows('attractions')[1].text);
        assert.equal(await page.evaluate(() => previewGuidance.pin?.label), row);
        const from = await page.evaluate(() => [...preview.basement.elements.getEntities({ kind: 'character' })[0].position]);
        await page.keyboard.down('d'); await page.waitForFunction(x => preview.basement.elements.getEntities({ kind: 'character' })[0].position[0] > x + 5, from[0]); await page.keyboard.up('d');
        assert.deepEqual(await page.evaluate(() => [preview.paused, previewLists.open]), [false, true], 'the game runs on under the lists');
        await page.click('[data-ui-item="lists_button"]'); await page.click('[data-ui-item="radio_away"]');
        assert.deepEqual(await page.evaluate(() => [previewLists.open, previewRadio.open]), [false, false]);
        await page.close();
        for (const [width, height] of [[390, 844], [844, 390], [667, 375], [360, 640]]) {
            const phone = await ready({ viewport: { width, height }, isMobile: true, hasTouch: true });
            await phone.locator('[data-ui-item="radio_button"]').tap(); await phone.locator('.rd').waitFor();
            const box = async s => phone.locator(s).evaluateAll(all => all.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
            const inside = ([l, t, r, b]) => l >= 0 && t >= 0 && r <= width + .5 && b <= height + .5;
            assert.ok((await box('.rd')).every(inside), `the player fits ${width} by ${height}`);
            await phone.locator('[data-ui-item="lists_button"]').tap(); await phone.locator('.gl-card').first().waitFor();
            const cards = await box('.gl-card'); assert.equal(cards.length, 3);
            assert.ok(cards.every(inside), `the lists fit ${width} by ${height}: ${JSON.stringify(cards)}`);
            await phone.locator('.gl-attractions .gl-entry').first().tap(); await phone.waitForFunction(() => previewGuidance.pin);
            await phone.locator('[data-ui-item="lists_button"]').tap(); assert.equal(await phone.evaluate(() => previewLists.open), false);
            await phone.close();
        }
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('the equip panel shows every weapon\'s own art in her hands, both slots as one for a long gun, clear of the minimap and the waves\' readout, upright and on its side', { skip: !chromium, timeout: 180000 }, async () => {
    const { readFileSync } = await import('node:fs');
    const own = Object.entries(JSON.parse(readFileSync(join(root, 'src/game/data/libraries/items.json'), 'utf8')).resources).filter(([, item]) => item.slot === 'weapon').map(([id]) => id);
    const browser = await chromium.launch();
    try {
        for (const viewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
            const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true }), errors = []; page.on('pageerror', error => errors.push(error.message));
            await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#demoness_palace');
            await page.waitForFunction(() => globalThis.previewWaves?.active && preview.active_level?.level_id === 'demoness_palace', null, { timeout: 60000 });
            const box = id => page.locator(`[data-ui="hud"] [data-ui-item="${id}"]`).boundingBox();
            for (const id of own) {
                await page.evaluate(id => preview.ui.setValue('preview_weapon', id), id);
                await page.waitForFunction(id => preview.ui.getValue('hands').main.id === id, id, { timeout: 10000 });
                const drawn = await page.evaluate(async () => { const image = new Image(); image.src = preview.ui.getValue('hands').main.picture; await image.decode(); const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d'); g.drawImage(image, 0, 0); const { data } = g.getImageData(0, 0, c.width, c.height); let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 40) n++; return n / (c.width * c.height); });
                assert.ok(drawn > .02, `${id} is drawn in its slot (${drawn})`);
            }
            await page.evaluate(() => preview.ui.setValue('preview_weapon', 'pistol_fpx')); await page.waitForFunction(() => !preview.ui.getValue('hands').both && preview.ui.getValue('hands').main.held);
            const hands = await box('equip_hands'), apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
            for (const id of ['mini_map', 'wave', 'stats', 'attunement']) assert.ok(apart(hands, await box(id)), `clear of ${id} at ${viewport.width} wide`);
            assert.deepEqual(errors, []); await page.close();
        }
    } finally { await browser.close(); }
});

test('held on, her rifle and her blade tire: the hand\'s bar falls and turns amber, and a rest brings it back', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }), errors = []; page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#moon_city_nightclub');
        await page.waitForFunction(() => globalThis.preview?.running && globalThis.previewWeapons && preview.active_level?.level_id === 'moon_city_nightclub', null, { timeout: 60000 });
        const cdp = await page.context().newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] });
        for (const id of ['rifle_rb98', 'blood_pact']) {
            await page.evaluate(id => preview.ui.setValue('preview_weapon', id), id);
            await page.waitForFunction(id => preview.ui.getValue('hands').main.id === id && previewWeapons.hands.ready, id, { timeout: 15000 });
            const box = await page.locator('[data-ui="hud"] [data-ui-item="touch_aim"]').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
            await touch('touchStart', x, y); await touch('touchMove', x + 20, y); await touch('touchMove', x - 85, y);   // (out to the ring, where it fires)
            await page.waitForFunction(() => { const { main, support } = preview.ui.getValue('hands'); return main.state === 'tired' && main.steady < .5 && support.steady === main.steady && document.querySelector('[data-ui-item="steady_main"]').classList.contains('hand-tired'); }, null, { timeout: 30000 });
            await touch('touchEnd');
            await page.waitForFunction(() => preview.ui.getValue('hands').main.steady === 1, null, { timeout: 20000 });
        }
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('her weapon put away, the emote stick takes the fire stick\'s place: a short drag makes a face, a long one a dance, the middle nothing; drawn, the fire stick is back, and it stays away onto the next map', { skip: !chromium, timeout: 150000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = []; page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#moon_city_nightclub');
        await page.waitForFunction(() => globalThis.previewWheel && preview.running && preview.active_level?.level_id === 'moon_city_nightclub', null, { timeout: 60000 });
        const item = id => page.locator(`[data-ui="hud"] [data-ui-item="${id}"]`), cdp = await page.context().newCDPSession(page);
        const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] });
        const holster = async () => { const b = await item('touch_holster').boundingBox(); await touch('touchStart', b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(150); await touch('touchEnd'); };
        await page.evaluate(() => preview.ui.setValue('preview_weapon', 'pistol_fpx'));
        await page.waitForFunction(() => previewWeapons.hands.inHand);
        await item('touch_aim').waitFor(); await item('touch_emote').waitFor({ state: 'hidden' });
        await holster();
        await item('touch_emote').waitFor(); await item('touch_aim').waitFor({ state: 'hidden' }); await item('touch_dance').waitFor({ state: 'hidden' });
        const box = await item('touch_emote').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
        const drag = async ([dx, dy]) => { await touch('touchStart', x, y); await touch('touchMove', x + dx, y + dy); await page.waitForTimeout(60); const name = await page.locator('.emote-name').textContent(); await touch('touchEnd'); return name; };
        const at = id => page.evaluate(id => previewWheel.slots.find(s => s.id === id).at, id);
        const inside = await page.evaluate(() => [...document.querySelectorAll('.emote-slot')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
        assert.ok(inside, 'the whole wheel is on the screen');
        assert.equal(await drag([12, 0]), ''); assert.equal(await page.evaluate(() => previewSpeech.talk.bubbles().some(b => b.emote)), false, 'let go in the middle');
        assert.equal(await drag(await at('zany')), 'Zany');
        await page.waitForFunction(() => previewSpeech.talk.bubbles().some(b => b.emote === 'zany'));
        const twirl = await at('twirl'), dancing = () => page.evaluate(() => preview.ui.getValue('dancing.moves').find(m => m.on)?.id ?? null);
        assert.equal(await drag(twirl), 'Twirl'); assert.equal(await dancing(), 'twirl');
        assert.equal(await drag(twirl), 'Stop · Twirl'); assert.equal(await dancing(), null);
        // put away by her, it stays away on the next map, until she draws it
        await page.evaluate(() => preview.loadLevel('apt_949', { travellers: [previewPlayer.entity.entity_id] }));
        await page.waitForFunction(() => preview.active_level?.level_id === 'apt_949' && previewWeapons.hands.stage === 'holstered');
        await page.waitForTimeout(500); await item('touch_emote').waitFor();
        await holster(); await item('touch_aim').waitFor(); await page.waitForFunction(() => previewWeapons.hands.inHand);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('her bed asks when to wake, on a ribbon dragged to the hour; she sleeps, wakes whole that morning and the game is saved', { skip: !chromium, timeout: 120000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.locator('[data-ui-item="touch_aim"]').waitFor();
        await page.evaluate(() => {
            preview.time.setTime({ time: '22:00' }); previewPlayer.setHealth(30);
            const [x, y] = preview.active_level.map.entity('furn_bed').position;
            preview.basement.physics.updateBody(previewPlayer.entity, { position: [x, y + 75] });
        });
        await page.locator('[data-ui-item="touch_use"].action-rest').tap();
        const screen = page.locator('[data-ui="rest"]');
        await screen.getByText('Wake at 08:00').waitFor();
        assert.equal(await page.evaluate(() => preview.paused), true, 'the hour waits while she picks');
        await page.waitForTimeout(700);   // (the page has slid in)
        const track = await screen.locator('[data-ui-item="hour"] .ui-track').boundingBox(), action = await screen.locator('[data-ui-item="sleep"]').boundingBox();
        assert.ok(track.height >= 34 && action.height >= 34 && action.y + action.height <= 390, 'both are a thumb\'s size, on the screen');
        await page.mouse.click(track.x + track.width * 6 / 23, track.y + track.height / 2);
        await screen.getByText('Wake at 06:00').waitFor();
        const day = await page.evaluate(() => preview.time.day);
        await screen.locator('[data-ui-item="sleep"]').tap();
        await page.waitForFunction(() => preview.ui.isOpen('rest.asleep'));
        await page.waitForFunction(() => !previewRest.active, null, { timeout: 60000 });
        const woke = await page.evaluate(() => ({ hour: preview.time.hour, day: preview.time.day, whole: previewPlayer.health === previewPlayer.max_health, saved: preview.saves.has('auto'), top: preview.ui.top, paused: preview.paused }));
        assert.deepEqual(woke, { hour: 6, day: day + 1, whole: true, saved: true, top: 'hud', paused: false });
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});

test('hits and health bars stay over the map when the renderer is switched, to WebGL and back', { skip: !chromium && 'Playwright is not installed', timeout: 90000 }, async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 500 } }), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(pathToFileURL(join(root, 'DFAB Preview.html')).href + '?nomenu#hotel_suite');
        await page.waitForFunction(() => window.preview?.active_level?.level_id === 'hotel_suite', null, { timeout: 60000 });
        // a number and a bar held at her, so there is one to draw whenever a frame is
        await page.evaluate(() => {
            const at = () => [...previewPlayer.entity.position];
            previewHits.feedback.numbers = () => [{ at: at(), size: 14, text: '25', color: '#fff', outline: '#000', alpha: 1 }];
            previewHits.feedback.bars = () => [{ at: at(), width: 30, height: 4, share: .5, alpha: 1, back: '#000', color: '#f00' }];
        });
        for (const id of ['canvas', 'webgl', 'canvas']) {
            await page.evaluate(id => preview.ui.setValue('options.renderer', id), id);
            await page.waitForFunction(id => preview.basement.render.renderer_id === id, id);
            await page.waitForFunction(() => {
                const hits = previewHits.overlay.canvas, a = hits.getBoundingClientRect(), b = document.getElementById('view').getBoundingClientRect();
                if (!a.width || ['left', 'top', 'width', 'height'].some(k => Math.abs(a[k] - b[k]) > 1)) return false;
                return hits.getContext('2d').getImageData(0, 0, hits.width, hits.height).data.some((v, i) => i % 4 === 3 && v > 0);
            }, null, { timeout: 15000 });
            await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        }
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
});
