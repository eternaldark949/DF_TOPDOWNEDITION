import { stations } from '../../src/game/mechanics/stations.mjs';
import { doorStrikes, stealthGrey, combatDrops } from '../../src/game/mechanics/combat-effects.mjs';
import { colourGrade } from './grade.mjs';
import { rideService } from '../../src/game/mechanics/rides.mjs';
import { bossName } from '../../src/game/mechanics/enemies.mjs';
import { waveEncounter, readGauntlet, bossReplay, wavePlan } from '../../src/game/mechanics/waves.mjs';
// THE ENGINE PREVIEW: explore the native maps, try combat presentation, and search lost property.
// It is built into one page by tools/build-preview.mjs, which hands it every library as `libraries`.
import { gameEngine } from '../../src/engine/game-engine.mjs';
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { mapLevel } from '../../src/engine/lobby/runtime/map-level.mjs';
import { travelSystem } from '../../src/engine/lobby/runtime/travel-system.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf, screensOf, fontsOf, screenStylesOf, filmGrainOf, baseGradeOf } from '../../src/engine/directory/index.mjs';
import { previewProfiler } from './profiler.mjs';
import { DRIVE_DEAD_ZONE, mountPreviewSticks } from './sticks.mjs';
import { previewWeapons, weaponChoices } from './weapons.mjs';
import { previewEnemies } from './enemies.mjs';
import { previewMoves } from './moves.mjs';
import { previewTakedowns } from './takedowns.mjs';
import { previewFinisher } from './finisher.mjs';
import { previewSights } from './sights.mjs';
import { combatMarks } from '../../src/game/mechanics/marks.mjs';
import { impactBursts } from '../../src/game/mechanics/impact-bursts.mjs';
import { roundPush } from '../../src/game/mechanics/round-push.mjs';
import { penetration } from '../../src/game/mechanics/penetration.mjs';
import { downed } from '../../src/game/mechanics/downed.mjs';
import { rest } from '../../src/game/mechanics/rest.mjs';
import { boarding } from '../../src/game/mechanics/boarding.mjs';
import { gunfire as makeGunfire } from '../../src/game/mechanics/gunfire.mjs';
import { stealth as makeStealth } from '../../src/game/mechanics/stealth.mjs';
import { noise as makeNoise } from '../../src/game/mechanics/noise.mjs';
import { impactFeedback } from '../../src/game/mechanics/impact-feedback.mjs';
import { impactHaptics, vibration, tap } from './haptics.mjs';
import { hazardSounds, wardenSound } from '../../src/game/mechanics/hazard-sounds.mjs';
import { hazardField } from '../../src/game/mechanics/hazards.mjs';
import { lostProperty, checkLostProperty } from './lost-property.mjs';
import { webStorage, memoryStorage } from '../../src/engine/basement/saves/index.mjs';
import { objectPacket } from '../../src/engine/penthouse/index.mjs';
import { previewWardrobe } from './wardrobe.mjs';
import { mountMap } from './map.mjs';
import { mountZibMap, rideIcons } from './zib-map.mjs';
import { mountMenu } from './menu.mjs';
import { characterSheet } from '../../src/game/mechanics/character-sheet.mjs';
import { mountAppLaunch } from './app-launch.mjs';
import { mapGuidance } from '../../src/game/mechanics/map-guidance.mjs';
import { webAudioBackend } from '../../src/engine/basement/audio/index.mjs';
import { playerState } from '../../src/game/mechanics/player-state.mjs';
import { gameFlow } from '../../src/game/mechanics/game-flow.mjs';
import { driving } from '../../src/game/mechanics/driving.mjs';
import { occupants } from '../../src/game/mechanics/occupants.mjs';
import { arrivals } from '../../src/game/mechanics/arrivals.mjs';
import { engines as carEngines } from '../../src/game/mechanics/engines.mjs';
import { engineSounds } from '../../src/game/mechanics/engine-sounds.mjs';
import { landmarkView } from '../../src/game/mechanics/landmark-view.mjs';
import { cars } from '../../src/game/mechanics/cars.mjs';
import { carShop } from '../../src/game/mechanics/car-shop.mjs';
import { garage as herGarage } from '../../src/game/mechanics/garage.mjs';
import { carMe } from '../../src/game/mechanics/car-me.mjs';
import { carPicture } from './car-picture.mjs';
import { objectPicture } from './object-picture.mjs';
import { bubbleFever } from '../../src/game/mechanics/bubble-fever.mjs';
import { bubbleShow } from './bubble-show.mjs';
import { scorch as eyeScorch } from '../../src/game/mechanics/scorch.mjs';
import { rite } from '../../src/game/mechanics/rite.mjs';
import { flares as brazierFlares } from '../../src/game/mechanics/flares.mjs';
import { torch as luminaryTorch } from '../../src/game/mechanics/torch.mjs';
import { drift } from '../../src/game/mechanics/drift.mjs';
import { torchHold } from './torch-hold.mjs';
import { equipHands } from '../../src/game/mechanics/equip-hands.mjs';
import { store } from '../../src/game/mechanics/store.mjs';
import { heldItems } from './held-items.mjs';
import { deliveries } from '../../src/game/mechanics/deliveries.mjs';
import { missions } from '../../src/game/mechanics/missions.mjs';
import { radio as musicPlayer } from '../../src/game/mechanics/radio.mjs';
import { cityLists } from '../../src/game/mechanics/city-lists.mjs';
import { missionBanner } from '../../src/game/mechanics/mission-banners.mjs';
import { tyreSpray } from '../../src/game/mechanics/spray.mjs';
import { wetLamps } from './wet-lamps.mjs';
import { machines } from '../../src/game/mechanics/machines.mjs';
import { carWheels } from '../../src/game/mechanics/wheels.mjs';
import { previewCrew } from './crew.mjs';
import { augments } from '../../src/game/mechanics/augments.mjs';
import { resonance } from '../../src/game/mechanics/resonance.mjs';
import { dancing, danceFloor } from '../../src/game/mechanics/dancing.mjs';
import { people } from '../../src/game/mechanics/people.mjs';
import { castRecord, makePerson } from '../../src/game/mechanics/person.mjs';
import { fading } from '../../src/game/mechanics/fading.mjs';
import { crowds } from '../../src/game/mechanics/crowds.mjs';
import { sitting } from '../../src/game/mechanics/sitting.mjs';
import { sceneStage } from '../../src/game/mechanics/scenes.mjs';
import { readStreetWardrobe, streetLook, dressPerson } from '../../src/game/mechanics/street-wear.mjs';
import { nightHeat } from '../../src/game/mechanics/night-heat.mjs';
import { hitFeedback } from '../../src/game/mechanics/hit-feedback.mjs';
import { hitOverlay } from './hit-overlay.mjs';
import { speech, readSpeechLooks } from '../../src/game/mechanics/speech.mjs';
import { bubbleOverlay } from './bubble-overlay.mjs';
import { mountEmoteWheel } from './emote-wheel.mjs';
import { gear as herGear } from '../../src/game/mechanics/gear.mjs';
import { residences } from '../../src/game/mechanics/residences.mjs';
import { furnishing } from '../../src/game/mechanics/furnishing.mjs';
import { lightSwitches } from '../../src/game/mechanics/light-switches.mjs';
import { relight } from '../../src/game/mechanics/relight.mjs';
import { furnitureFeel } from '../../src/game/mechanics/furniture-feel.mjs';
import { crafting } from '../../src/game/mechanics/crafting.mjs';
import { dyer as clothingDyer, readDyer } from '../../src/game/mechanics/dyer.mjs';

const KEYMAP = {
    move_left: ['a', 'ArrowLeft'], move_right: ['d', 'ArrowRight'], move_up: ['w', 'ArrowUp'], move_down: ['s', 'ArrowDown'],
    // G takes hold of a piece of her furniture in reach, or lets it go (else it brings an enemy); comma and period turn it
    grab: ['touchGrab', 'gamepadLTrigger'], put_back: ['Backspace', 'touchPutBack', 'gamepadDLeft'], store_piece: ['Delete', 'touchStore', 'gamepadRBumper'], turn_left: [','], turn_right: ['.'],
    preview_fire: ['f'], preview_spawn: ['g'], preview_heavy: ['b'], preview_hazard: ['j'], preview_drone: ['n'], preview_wardens: ['m'], preview_hunters: ['k'],
    sneak: ['c', 'gamepadLStickButton', 'touchSneak'], flit: ['q', 'gamepadLBumper', 'touchFlit'], booster: ['r', 'gamepadDLeft', 'touchBooster'],
    holster: ['h', 'gamepadX'], swap_weapon: ['Tab', 'gamepadB'], touch_holster: ['touchHolster'], night_vision: ['v', 'gamepadDRight', 'touchNightVision'], scope: ['x'],
    quick_draw: ['z', 'gamepadRStickButton'], aim_fire: ['touchAimFire', 'gamepadRTrigger'],
    interact: ['e', 'Enter', 'space', 'gamepadA', 'gamepadY', 'touchInteract'],
    // a door that leads two ways: X takes the second (home, past the lobby)
    interact_also: ['x', 'gamepadY', 'touchAlso'],
    // at the wheel (driving.mjs): Space is the handbrake, as classic's was, and E, Enter or USE gets her out
    handbrake: ['space', 'gamepadLTrigger', 'touchHandbrake'], exit_car: ['e', 'Enter', 'gamepadA', 'gamepadY', 'touchInteract'],
    // Y (or DANCE on touch) opens the dance picker; U dances the next move
    dance: ['y', 'touchDance'], dance_next: ['u'],
    // her emotes (speech.mjs), in the order of their row over the dance picker
    // the music player out or away, its next station; the lists overlay
    radio: ['o'], radio_next: ['t'], lists: ['l'],
    emote_1: ['1'], emote_2: ['2'], emote_3: ['3'], emote_4: ['4'],
    run: ['Shift', 'gamepadRBumper'], pause: ['Escape', 'gamepadStart'], phone: ['p', 'gamepadBack'], zoom_in: ['=', '+', 'gamepadDUp'], zoom_out: ['-', '_', 'gamepadDDown']
};
const ZOOMS = [.5, .7, 1, 1.4, 2, 2.8];

/** Boots the preview on the page's `#view` canvas with the game's `libraries`; `hud` is the page's controls (see main.mjs). */
export async function bootPreview({ libraries, hud }) {
    const registry = createEngineRegistry({ libraries });
    const maps = libraries.filter(l => l.resources?.map?.kind === 'map').map(l => ({ id: l.library_id, label: l.resources.map.label ?? l.library_id, streets: !!l.resources.map.streets }));
    // Street people beyond `near` world units, at the zoom or under, are drawn as shared sprites of their pose (`look.pose_picture`).
    const SPRITES = { near: 220, zoom: .8 };
    const storage = pageStorage();
    const engine = new gameEngine({
        asset_library: registry, time: registry.getResource('time:city_clock'), weather: registry.getResource('weather:city_weather'),
        controls: { keymap: KEYMAP, vectors: {
            move: { gamepad: 'left', touch: 'move', dead_zone: .15 },
            drive_touch: { touch: 'move', dead_zone: DRIVE_DEAD_ZONE },
            touch_move: { touch: 'move', dead_zone: .15 },
            aim: { gamepad: 'right', touch: 'aim', dead_zone: .08 },
            turn: { gamepad: 'right', touch: 'turn', dead_zone: .35 }
        } },
        camera: { zoom: 1 },
        // Past the distance where street people are drawn as sprites of their pose, their hair and hems rest (carried whole).
        animation: { detail: { radius: SPRITES.near, zoom: SPRITES.zoom } },
        // Saves go to the page's own storage, under a prefix of their own (a page that cannot keep any keeps them in memory).
        saves: { storage, prefix: 'dfab.preview.saves' },
        // Each backend draws on a fresh canvas (a canvas keeps the first kind of context it gives): it takes the old one's place.
        render: { create_surface: () => { const old = document.getElementById('view'), next = old.cloneNode(false); old.replaceWith(next); return next; } }
    });
    const { physics, camera, render, controls } = engine.basement;
    // The sound: Web Audio, the page's own sound files (the build put them in as base64), woken by the first gesture.
    const files = JSON.parse(document.getElementById('preview-audio')?.textContent || '{}');
    const bytes = name => { const text = files[name]; if (!text) return null; const raw = atob(text), out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out.buffer; };
    try {
        engine.audio.setBackend(new webAudioBackend({ load: bytes }));
        const wake = () => engine.audio.wake();
        for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, wake, { capture: true, passive: true });
        document.addEventListener('visibilitychange', () => document.hidden ? engine.audio.backend.suspend?.() : wake());
    } catch (error) { console.warn('No sound on this page', error); }
    await render.setRenderer('canvas');
    // Frames start from the page's own colour (shell.html's --bg) rather than see-through: it looks the same, and an
    // opaque frame spares the night's grade two copies of the whole screen each frame.
    render.setBackground('#07060b');
    const stage = document.getElementById('stage'), visible = window.visualViewport;
    let auto_ratio = 2;
    const fit = () => {
        // The screen's pixels a CSS pixel, up to the Resolution setting's cap: classic drew one a CSS pixel; a high-DPI
        // screen at 2 draws four times the pixels, and every layer and screen effect costs that much more.
        // Auto (the default) starts at Sharp and steps down while the frames run slow (monitorFrames, below).
        const wanted = engine.ui.getValue('options.resolution') ?? 'auto';
        const { width, height } = stage.getBoundingClientRect(), pixel_ratio = Math.min(devicePixelRatio || 1, wanted === 'auto' ? auto_ratio : wanted);
        // The menus sit over the same box as the game: outside fullscreen a phone's browser bars cover the foot of the
        // screen, and a menu sized to the whole screen would put its Back under them.
        const overlay = engine.ui.root, box = stage.getBoundingClientRect();
        if (overlay && !stage.contains(overlay)) Object.assign(overlay.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px`, right: 'auto', bottom: 'auto' });
        const old = camera.viewport;
        if (width >= 1 && height >= 1 && (width !== old.width || height !== old.height || pixel_ratio !== old.pixel_ratio)) {
            render.resize({ width, height, pixel_ratio });
        }
    };
    const fitVisible = () => {
        if (visible) {
            stage.style.left = `${visible.offsetLeft}px`;
            stage.style.top = `${visible.offsetTop}px`;
            stage.style.maxWidth = `${visible.width}px`;
            stage.style.maxHeight = `${visible.height}px`;
        }
        fit();
    };
    new ResizeObserver(fit).observe(stage);
    addEventListener('resize', fitVisible);
    visible?.addEventListener('resize', fitVisible);
    visible?.addEventListener('scroll', fitVisible);
    document.addEventListener('fullscreenchange', fitVisible);
    fitVisible();
    // Auto resolution: once a second it reads how fast frames came (the Lobby's clock), and while they run under
    // 27 a second it steps down a rung (Sharp 2, Balanced 1.5, Classic 1, then 0.75); while they run over 50 it steps
    // back up, but not to a rung that ran slow in the last half minute. A page timer: it reads the clock, moves nothing.
    const RUNGS = [2, 1.5, 1, .75], slow_at = new Map();
    let frames = 0, since = performance.now(), slow = 0, fast = 0, last_frame = engine.lobby.clock.last_frame_time;
    const monitorFrames = () => {
        const clock = engine.lobby.clock, now = performance.now();
        if (clock.last_frame_time !== last_frame) {
            frames++;
            updateProfiler(clock.frame_ms, now);
        }
        last_frame = clock.last_frame_time;
        if (now - since >= 1000) {
            const fps = frames * 1000 / (now - since); frames = 0; since = now;
            const top = Math.min(devicePixelRatio || 1, 2), rungs = RUNGS.filter(r => r <= top || r === RUNGS.at(-1)), at = Math.max(0, rungs.findIndex(r => r <= auto_ratio));
            const watching = engine.ui.getValue('options.resolution') === 'auto' && engine.running && !engine.paused && !document.hidden;
            slow = watching && fps < 27 ? slow + 1 : 0; fast = watching && fps > 50 ? fast + 1 : 0;
            if (slow >= 2 && at < rungs.length - 1) { slow_at.set(rungs[at], now); auto_ratio = rungs[at + 1]; slow = 0; fit(); }
            else if (fast >= 4 && at > 0 && now - (slow_at.get(rungs[at - 1]) ?? -Infinity) > 30000) { auto_ratio = rungs[at - 1]; fast = 0; fit(); }
        }
        requestAnimationFrame(monitorFrames);
    };

    // The person who walks: the engine's humanoid, kept across every map.
    // She is the cast's player record (people:settings names it), made the way everyone is (person.mjs).
    const people_settings = registry.getResource('people:settings'), template = people_settings.template;
    const her = castRecord(registry, people_settings.player);
    let home = null;   // (made below: her furniture, in her hands or by her)
    const person = makePerson(engine, { template, name: 'walker', record: her });
    const base_parts = registry.resolveTemplate(template).components;
    engine.retainEntity(person.entity);
    globalThis.previewFading = fading({ engine, seconds: people_settings.fade });   // (everyone else fades in and out of sight: made before whatever makes them)
    let zoom = ZOOMS.indexOf(1), place = '';
    const ATTACK_WALK = .6;   // striking or shooting, it walks this much slower: a shorter, steadier step
    const footing = drift();   // (her steps lag behind when she has had too much coffee: drift.mjs)
    const WALK = 70;   // px/s: a 1.4 m/s walk; the touch stick pushed all the way jogs 2.5 times as fast (175 px/s)
    const TOUCH_PACE = 2.5;   // a sprint (moves.mjs, Shift or the stick held at its rim) runs at twice that: 350 px/s
    let sticks = null;   // the touch sticks (sticks.mjs): mounted once the HUD is open

    // The screens: the game's main menu, pause menu and its pages and HUD, all data (src/game/data/libraries/screens.json).
    // The preview hands them live values by name and hears what they set and ask for.
    const ui = engine.ui;
    const choices = weaponChoices(registry);
    const screens = screensOf(registry);
    const settings = screens.find(screen => screen.name === 'pause.settings');
    // The settings' rows, wherever in the page they sit (its body list scrolls between the title and Back).
    const rowsOf = items => items.flatMap(item => [item, ...rowsOf(item.items ?? [])]), panel = rowsOf(settings.items);
    panel.find(item => item.id === 'preview_weapon').choices = choices;
    // Keep the device preference outside game saves. Only accept choices the menu offers.
    const cacheKey = 'dfab.preview.picture_cache';
    const cacheChoices = panel.find(item => item.id === 'picture_cache').choices.map(choice => choice.value);
    const applyCache = value => render.setPictureLimit(value === 'auto' ? null : value * 1048576);
    let pictureCache = 'auto';
    try {
        const saved = storage.read(cacheKey);
        pictureCache = cacheChoices.find(value => String(value) === saved) ?? 'auto';
    } catch { /* storage may be unavailable */ }
    applyCache(pictureCache);
    // How many steps a second the game is simulated in: Full, or Half for a slow phone. The device's own, outside saves.
    const stepKey = 'dfab.preview.step_rate', stepChoices = panel.find(item => item.id === 'step_rate').choices.map(choice => choice.value);
    try { const kept = stepChoices.find(value => String(value) === storage.read(stepKey)); if (kept) engine.setStepRate(kept); } catch { /* storage may be unavailable */ }
    // The wardrobe (wardrobe.mjs): the phone's NEU.ME app and the settings' pickers, both from the cosmetics data.
    const dyeRules = readDyer(registry.getResource('shops:clothing_dyer'), 'shops:clothing_dyer');   // (the Clothing Dyer's: its colours follow onto seams)
    const wardrobe = previewWardrobe({ registry, ui, person, own_look: { skin: person.entity.get('look').values.skin }, saves: engine.saves, companions: dyeRules.companions })
    globalThis.previewWardrobe = wardrobe;   // (for the preview's tests and the console);
    for (const category of ['outfit', 'wig', 'skin']) panel.find(item => item.id === 'wardrobe_' + category).choices = wardrobe.choices(category);
    ui.define(screens); ui.addStyles(screenStylesOf(registry)); ui.addFonts(fontsOf(registry)).catch(error => console.warn('A font did not load', error));
    const menu = mountMenu({ engine, screens });   // the freelancer menu's frame: its sidebars and the inventory's Filter
    const titled = word => word ? word[0].toUpperCase() + word.slice(1) : '';
    const saves = engine.saves;
    const travel = new travelSystem({ get_travellers: () => [person.entity] });
    // Her health, money, what she carries and the effects on her (the game's player state, kept in every save).
    const player = playerState({ engine, entity: person.entity });
    const guidance = mapGuidance({ engine, maps, traveller: () => ({ body: person.entity }) });
    // Hostiles near her, by the spatial grid: within `reach` px, alive and not on her side (her augments' radar and aim assist).
    const hostilesNear = (at, reach) => physics.queryEntitiesInBounds({ bounds: { left: at[0] - reach, top: at[1] - reach, right: at[0] + reach, bottom: at[1] + reach }, include_groups: 2, bounds_type: 'collision', sort_by: 'none' })
        .map(hit => hit.entity).filter(e => e && e !== person.entity && e.get('health') > 0 && !e.get('dead') && e.get('team') !== undefined && e.get('team') !== (person.entity.get('team') ?? 'player') && Math.hypot(e.position[0] - at[0], e.position[1] - at[1]) <= reach);
    // the radar's dots (Echo Pulse): looked for a few times a second, not every frame
    let radarAt = -1, radarDots = null;
    const radar = () => {
        const reach = player.value('radar', 0); if (!(reach > 0)) return null;
        const now = performance.now(); if (now - radarAt > 250) { radarAt = now; radarDots = hostilesNear(person.entity.position, reach).map(e => [...e.position]); }
        return radarDots;
    };
    mountMap({ engine, guidance, player: person.entity, menu, radar });
    mountAppLaunch(ui, registry.getResource('screens:app_launch'));   // phone apps open out of their icons, as classic's did
    globalThis.previewGuidance = guidance;
    const loot = lostProperty({ engine, walker: person.entity, wallet: player, canInteract: () => !globalThis.previewSits?.active && !travel.exit?.available && !drive?.driving && !drive?.near(), reach: range => player.value('search_reach', range), yields: () => !!globalThis.previewSits?.near() });
    // Her augments (augments.mjs): Dr. Yin's clinic sells them (talk to her), the pause menu's Augments fits them.
    globalThis.previewAugments = augments({ engine, player, notify: words => loot.notify(words) });
    // Neural Lock (an augment's `aim_assist`, radians): a round bends toward the hostile nearest its line within classic's 350 px and 60° each side
    const ASSIST_RANGE = 350, ASSIST_CONE = Math.PI / 3;
    const aimAssist = (from, angle) => {
        const most = player.value('aim_assist', 0); if (!(most > 0)) return angle;
        let best = null, bestOff = Infinity;
        for (const e of hostilesNear(from, ASSIST_RANGE)) {
            const to = Math.atan2(e.position[1] - from[1], e.position[0] - from[0]), off = Math.atan2(Math.sin(to - angle), Math.cos(to - angle));
            const miss = Math.abs(Math.sin(off)) * Math.hypot(e.position[0] - from[0], e.position[1] - from[1]);
            if (Math.abs(off) <= ASSIST_CONE && miss < bestOff) { best = off; bestOff = miss; }
        }
        return best === null ? angle : angle + Math.max(-most, Math.min(most, best));
    };
    globalThis.previewAssist = { aim: aimAssist, radar };   // (for the preview's tests)
    globalThis.previewPlayer = player;   // (for the preview's tests and the console)
    globalThis.previewWeather = engine.weather;   // (for the preview's tests and the console: its cover, setCover)
    ui.provide('place', () => place).provide('clock', () => engine.time.text()).provide('weather', () => titled(engine.weather.state));
    ui.setValue('loot', { prompt: '', notice: '' });
    const grain = filmGrainOf(registry);   // the game's film grain, on by default as classic's was; the settings switch it
    const greyKey = 'dfab.preview.stealth_grey';
    // How loud the music and the sound effects are, in percent, kept from one play to the next.
    const LOUD = { music: 70, sfx: 100 }, loudKey = name => `dfab.preview.${name}_volume`;
    for (const name of Object.keys(LOUD)) try { const kept = storage.read(loudKey(name)), v = Number(kept); if (kept !== null && kept !== undefined && kept !== '' && v >= 0 && v <= 100) LOUD[name] = v; } catch { /* storage unavailable */ }
    const zibMapKey = 'dfab.preview.zib_map';
    let grey = true;
    try { grey = storage.read(greyKey) !== 'off'; } catch { /* storage unavailable */ }
    // The camera's edge lock: on, the camera stays over the map (its size, the edges its `camera_bounds` moves); a map
    // whose `camera_bounds` is false has none, and the settings' Camera Edge Lock takes it off every map. Kept between visits.
    const edgesKey = 'dfab.preview.camera_edges';
    let edges = true, mapEdges = null;
    try { edges = storage.read(edgesKey) !== 'off'; } catch { /* storage unavailable */ }
    const lockEdges = () => camera.setBounds(edges && mapEdges ? mapEdges : null);
    // How speech bubbles look (speech.mjs), or none; kept between visits.
    const bubblesKey = 'dfab.preview.bubbles', bubbleLooks = readSpeechLooks(registry.getResource('speech:looks'), 'speech:looks');
    let bubbles = bubbleLooks.default;
    try { const kept = storage.read(bubblesKey); if (kept === 'off' || bubbleLooks.looks.some(l => l.id === kept)) bubbles = kept; } catch { /* storage unavailable */ }
    const vibrationKey = 'dfab.preview.vibration';
    try { vibration.on = storage.read(vibrationKey) !== 'off'; } catch { /* storage unavailable */ }
    ui.setValue('options', { bubbles, vibration: vibration.on, stealth_grey: grey, camera_edges: edges, sound: true, music_volume: LOUD.music, sfx_volume: LOUD.sfx, footsteps: true, crowds: 'low', time_speed: 12, weather: engine.weather.state, zoom: ZOOMS[zoom], renderer: 'canvas', resolution: 'auto', picture_cache: pictureCache, step_rate: engine.step_rate, dev_bar: true, film_grain: !!grain, finisher: 'full', sound_rings: 'mirage' });
    // The game's own look (grades:base) grades every map; its slot comes first, so the grade drawer and night vision lie over it.
    const lookOfGame = baseGradeOf(registry); render.setEffects(null, { slot: 'grade', keep_slot: true }); render.setEffects(null, { slot: 'day', keep_slot: true });
    engine.registerSystem('colour_grade', colourGrade({ ui, render, storage, registry, time: engine.time,
        screen: screens.find(s => s.name === 'colour_grade') }));
    const updateProfiler = previewProfiler(engine);
    requestAnimationFrame(monitorFrames);
    ui.setGrain(grain);
    for (const name of Object.keys(LOUD)) engine.audio.setLevel(name, LOUD[name] / 100);
    const equippedWeapon = () => player.inventory.equipped('weapon');
    const syncWeapon = () => ui.setValue('preview_weapon', equippedWeapon()?.slice('items:'.length) ?? 'none');
    syncWeapon();
    player.inventory.on('change', change => {
        if (change.restored || change.slot === 'weapon' || (change.count === 0 && change.id === `items:${ui.getValue('preview_weapon')}`)) syncWeapon();
    });
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const feedback = impactFeedback({
        listener: person.entity, camera, profile: registry.getResource('combat:impact_feedback'),
        rumble: impactHaptics(controls.gamepad), reducedMotion: () => motion.matches
    });
    // Every shot's flash, its light for a moment, and her spent brass (gunfire.mjs); how well she is seen by the light where
    // she stands, and HIDDEN on the HUD in the dark (stealth.mjs); what gives her away, and the rings that show it (noise.mjs:
    // her shots, steps, flits, punches and takedowns are heard by the enemies near; theirs reach her as ember rings).
    const shots = makeGunfire({ engine });
    const seen = makeStealth({ engine, entity: person.entity, encounter: () => !!foes?.forces.list().some(f => f.brain.state !== 'dead'), eyes: () => foes?.forces.eyes(person.entity) ?? 0 });
    let foes = null, talk = null;
    const sound = makeNoise({ engine, her: () => person.entity, hear: (at, reach) => { foes?.forces.hear(at, { radius: reach }); talk?.hear(at, reach); }, setting: () => ui.getValue('options.sound_rings') ?? 'mirage' });
    shots.on('shot', ({ at }) => { if (Math.hypot(at[0] - person.entity.position[0], at[1] - person.entity.position[1]) < 300) seen.refresh(); });
    globalThis.previewStealth = { gunfire: shots, stealth: seen, noise: sound };
    // at the wheel she shoots out of her window (driving.mjs): aiming leans her out, held inside her side's arc, and a shot waits until she is out
    const weapons = previewWeapons(engine, registry, person, { onShot: feedback.recoil, rate: () => player.value('fire_cooldown', 1), strain: () => player.value('strain', 1), pearls: () => player.value('pearls', 0) > 0, second: () => player.second?.slice('items:'.length) ?? null, assist: aimAssist,
        gunfire: shots, heard: (at, reach) => sound.emit(at, reach),
        firstShot: since => since <= player.value('quick_draw_window', 0) ? 1 + player.value('quick_draw', 0) : 1,
        blocked: aiming => !!home?.holding || amber.progress > 0 || (!!drive?.driving && (!!drive.car.get('saddle') || (!aiming && !drive.leaning))),
        steer: direction => drive?.driving ? drive.aimFrom(direction) : direction,
        holdFire: () => !!drive?.driving && !drive.ready,
        strike: (data, how, land) => kit ? kit.strike(data, how, land) : land(data) });
    // Her attachments (gear.mjs), made at the workbench: the muzzle's and the edge's harder hits, the edge's deeper
    // bleeds, Vampiric Fists, the laser from her drawn gun; and Golden Child's orbs burning where they stick.
    // The Mirror Blade turns rounds her cut meets; the Mirrored Glass (NEU.ME's) turns shots, and all she deals is harder.
    const kit = herGear({ engine, player, aim: () => weapons.gun && weapons.hands.inHand ? weapons.shot() : null, cut: () => weapons.cut,
        mirrored: () => wardrobe.mirrored, driving: () => !!drive?.driving, notify: words => loot.notify(words) });
    // the glass's voice: a ting as it is struck, a duller one under a blow, a crack as it breaks, a clink as it is whole again
    kit.on('glass', ({ what }) => engine.audio?.playSound({ shot: 'sounds:glass_ting', blow: 'sounds:glass_blow', broke: 'sounds:glass_break', whole: 'sounds:glass_whole' }[what], { at: person.entity.position }));
    globalThis.previewGear = kit;
    // Her driving (driving.mjs): E or USE beside a car walks her to its nearer front door and gets her in, the stick or keys
    // drive, Space or HAND BRAKE locks the rear. A parked car's engine is off until she starts it (engines.mjs).
    // Every car under one id (cars.mjs): her own is the car with her `own_car` id, on its map like the rest.
    const fleet = cars({ engine }); globalThis.previewCars = fleet;
    // Her garage (garage.mjs): her Blackmark and the cars she buys, parked in the motor court's guest bays (each map's
    // definition gets its bought cars as placements).
    const myCars = herGarage({ engine }); globalThis.previewGarage = myCars;
    // The wheels each car steers with turn with its steering, and a sliding car smokes from its driven wheels (wheels.mjs).
    globalThis.previewWheels = carWheels({ engine });
    // Placed things that move by themselves (Biggs' Ferris wheel) run while they can be seen (machines.mjs).
    machines({ engine });
    const motors = globalThis.previewEngines = carEngines({ engine });
    // Who sits in the street's cars (occupants.mjs): she pulls the driver out, and a passenger rides along until she slows down.
    const inCars = globalThis.previewOccupants = occupants({ engine, agents: () => engine.active_level?.agents ?? null, her: () => person.entity });
    const drive = driving({ engine, entity: person.entity, person, agents: () => engine.active_level?.agents ?? null, aboard: inCars, cars: fleet, engines: motors, tune: (property, base) => player.value(property, base) });
    // Near a big landmark the camera draws back so it and its sign fit (each building's `camera_out`).
    const landmarks = landmarkView({ engine, entity: person.entity }); let landmarkZoom = 1;
    globalThis.previewDriving = drive;
    // Every running car hums (engine-sounds.mjs): hers beside the ear at the wheel, the nearest on the street where they are.
    globalThis.previewEngineSounds = engineSounds({ engine, her: person.entity, drive, engines: motors });
    // On a wet road every moving car's rear tyres throw spray, drawn under the cars (spray.mjs).
    const spray = globalThis.previewSpray = tyreSpray({ engine });
    // A crash shakes the view (unless motion is reduced) and buzzes the pad or the phone, as classic's crunch did.
    const crashBuzz = impactHaptics(controls.gamepad);
    let zibMap = true;
    try { zibMap = storage.read(zibMapKey) !== 'off'; } catch { /* storage unavailable */ }
    const rides = rideService({ engine, drive, player, guidance, notify: words => loot.notify(words), icon: rideIcons(registry), map_open: zibMap });
    ui.on('ride_map', () => { try { storage.write(zibMapKey, rides.map_open ? 'on' : 'off'); } catch { /* kept for this visit */ } });
    mountZibMap({ engine, guidance, rides, player: person.entity });
    globalThis.previewRides = rides;
    drive.on('crash', ({ shake }) => { if (!motion.matches) camera.shake({ amplitude: shake, duration: .25 }); crashBuzz(60 + shake * 10, Math.min(1, shake / 12)); });
    ui.on('drive', () => { if (!engine.paused && !busy) drive.driving ? drive.exit() : talkTo() || drive.approaching || drive.approach(); });
    engine.registerSystem('preview_weapons', weapons);
    globalThis.previewWeapons = weapons;   // (for the preview's tests and the console)
    // Her dances and the club's dancers (dancing.mjs): DANCE (Y) opens the picker, a move starts on the beat, the same
    // move again or walking stops it; a map's dance floor fills with dancers on the same beat.
    const dances = dancing({ engine });
    dances.player(person);
    danceFloor({ engine, dances });
    globalThis.previewDances = dances;
    // The people (people.mjs): each map's named people stand at their posts and walk back when shoved off them. USE beside
    // someone who talks turns them to her (the scenes will start the conversation; until then their name is shown).
    const folk = people({ engine, dances });
    globalThis.previewPeople = folk;
    // She sits where she likes (sitting.mjs): E by a seat, and moving stands her up.
    const sits = globalThis.previewSits = sitting({ engine, person, folk, free: () => !busy && !story.holdsControls && !drive.driving && !drive.approaching && !boards.active && !fallen.active && !engine.paused && !home.holding });
    const seat_line = { prompt: '', place: '' };   // (its prompt stands `above` another: her furniture's)
    ui.provide('sitting', seat_line);
    // A venue's crowd (crowds.mjs): the club's, the café's and the lobby's guests and staff, as many as the Crowds setting asks.
    globalThis.previewCrowds = crowds({ engine, folk, setting: () => engine.ui.getValue('options.crowds') ?? 'low' });
    folk.on('talk', ({ actor }) => {
        actor.face(person.entity).lookAt(person.entity);
        if (actor.record.scene && story.scenes.has(actor.record.scene)) story.scenes.play(actor.record.scene, { data: { with: actor.id } });
        else if (actor.record.opens) ui.open(actor.record.opens);
        else if (actor.record.says && talk?.tell(actor.entity, actor.record.says, { name: actor.record.name, color: actor.record.colour })) return;
        else loot.notify(actor.record.name.toUpperCase());
    });
    // The story's scenes (scenes.mjs): the engine's scene player with the game's verbs. Pause → Scenes plays any of them;
    // while one plays the scene has her controls and the camera.
    const story = sceneStage({ engine, folk, her: person, travel: id => go(id), zoom: () => ZOOMS[zoom] });
    globalThis.previewScenes = story;
    // A scene has the whole screen: the preview's bar steps aside while one plays.
    engine.scenes.on('started', () => document.body.classList.add('in-scene'));
    for (const event of ['ended', 'stopped']) engine.scenes.on(event, () => document.body.classList.remove('in-scene'));
    // Torque Auto (car-shop.mjs): talking to Torque opens his shop, where her cars' paint, headlights and underglow
    // are tried on free and paid for on Apply; a car wears them wherever it stands (cars.mjs keeps them by its id).
    // The shop shows the car itself in what is picked (car-picture.mjs), and its + swatches open the colour picker.
    // Its showroom sells cars into her garage (garage.mjs), parked in the motor court's guest bays.
    const drawCar = carPicture(registry);
    globalThis.previewShop = carShop({ engine, cars: fleet, wallet: player, garage: myCars, notify: words => loot.notify(words), picture: drawCar });
    // The phone's Car.ME (car-me.mjs): her cars with their spec sheets; Summon brings one round to her in the city.
    globalThis.previewCarMe = carMe({ engine, garage: myCars, cars: fleet, her: person.entity, picture: drawCar, notify: words => loot.notify(words),
        driving: () => drive.driving && drive.car ? fleet.idOf(drive.car) : null });
    // Enni Cole's store (store.mjs): talking to Concierge Lux opens it; its departments sell the furniture library's
    // couches, beds and nightstand, each shown as the world draws it (object-picture.mjs). What she buys is kept (saved).
    globalThis.previewStore = store({ engine, wallet: player, notify: words => loot.notify(words), picture: objectPicture(registry) });
    // Her furniture (furnishing.mjs): records in the inventory, and moved about her home by hand.
    const offered = new Map(registry.getResource('shops:enni_cole').departments.flatMap(d => d.offers ?? []).map(o => [o.object, o.name]));
    home = globalThis.previewHome = furnishing({ engine, entity: person.entity, owns: unit => globalThis.previewUnits?.has(unit) ?? true, notify: words => loot.notify(words), bought: () => previewStore.owned(), named: object => offered.get(object),
        free: () => !busy && !story.holdsControls && !drive.driving && !drive.approaching && !fallen.active && !engine.paused && !amber.job && !sits.active });
    ui.provide('home_furniture', () => home.records());
    ui.provide('garage_vehicles', () => previewCarMe.records());
    home.on('settled', () => tap(10));
    // What it sounds and feels like over each floor (furniture-feel.mjs).
    globalThis.previewFeel = furnitureFeel({ engine, home, rumble: impactHaptics(controls.gamepad, navigator, { by_strength: true }) });
    // Light switches (light-switches.mjs): on the wall for what is built into a room, on the lamp for one that stands by itself.
    // E works the one by her; where E is something else's (a bed, a seat, a machine), X does.
    const lamps = globalThis.previewLights = lightSwitches({ engine, entity: person.entity,
        free: () => !busy && !story.holdsControls && !drive.driving && !drive.approaching && !fallen.active && !engine.paused && !home.holding && !sits.active && !travel.exit?.available });
    const lamp_line = { prompt: '', place: '' }; ui.provide('lights', lamp_line);
    lamps.on('switched', ({ by, position }) => { engine.audio?.playSound('sounds:light_switch', position ? { at: position } : {}); if (by === person.entity) tap(10); });
    const workLamp = () => globalThis.previewFlares?.press() || lamps.press();   // (a brazier by her, her torch alight: it flares)
    ui.on('switch_light', () => { workLamp(); });
    ui.on('furnish', () => { if (!engine.paused) home.press(); });
    // Neural Systems' counter (store.mjs again): Prisma sells the cosmetics, as classic's counter did; what she buys is
    // kept by the wardrobe (wardrobe.mjs), so NEU.ME lists it and the save keeps it.
    globalThis.previewNeuralStore = store({ engine, wallet: player, shop: 'shops:neural_systems', keeper: wardrobe.keeper, notify: words => loot.notify(words), picture: id => wardrobe.picture(id) });
    // The workbench in her apartment (crafting.mjs): its station opens the screen; what it makes is paid in scrap.
    const bench = crafting({ engine, player, wardrobe: wardrobe.keeper, notify: words => loot.notify(words) });
    globalThis.previewCrafting = bench;
    // The Clothing Dyer (dyer.mjs), once the workbench has made it: its station in her bedroom, its screen recolouring her outfits.
    globalThis.previewDyer = clothingDyer({ engine, player, wardrobe, notify: words => loot.notify(words) });
    const dyerStation = () => ({ object: dyeRules.station.object, at: [...dyeRules.station.at], authored_id: 'clothing_dyer' });
    const hasDyer = () => !!engine.scenes.flags.get(dyeRules.flag, false);
    const standDyer = () => {   // (made while she is at home, or in a save restored once her home is built: it stands there at once)
        const { map } = engine.active_level ?? {}, { authored_id } = dyerStation();
        if (!map || engine.active_level.level_id !== dyeRules.station.map || map.has(authored_id) === hasDyer()) return;
        if (hasDyer()) map.place(dyerStation()); else map.remove(authored_id);
    };
    bench.on('crafted', standDyer);
    // Amber Delivery (deliveries.mjs): Barista Ren hands her a box, the drop-off is an apartment door in the city, and a
    // resident steps out to take it from her hand; five runs in, the Amber app on her phone has orders any time.
    let contracts = null;   // (bounties and salvage, below: one job at a time across them and Amber's)
    const amber = deliveries({ engine, wallet: player, guidance, folk, her: person.entity, driving: () => !!drive.driving, busy: () => !!contracts?.job, notify: words => loot.notify(words) });
    drive.on('crash', ({ strength }) => amber.knock(strength));
    globalThis.previewAmber = amber;
    heldItems(engine, person.entity, wardrobe, amber, weapons, () => !!drive.driving, () => !!home?.holding);
    const talkTo = () => { const who = folk.talkable(person.entity); if (who) folk.talk(who); return !!who; };
    drive.on('entered', () => { dances.stop(person, { fade: 0 }); dances.open(false); });
    const makeDance = id => { if (!id || engine.paused || drive.driving) return; sits.leave(); dances.toggle(person, id); };
    ui.on('dance', ({ data }) => makeDance(data?.id));
    // Who fights back (enemies.mjs): G brings a ganger in, N a drone (lancer, grappler, seer in turn), M the Sanctum's three wardens, K a hunter (then an alpha, the Demoness and Lilitu's duel), `?enemies=N` brings N on every map. She is on her own team;
    // down, she gets up again at full health a moment later and the fight is cleared.
    person.entity.set('team', 'player'); person.entity.set('blood', 'wine');   // (Stella's own: deep wine)
    let sights = null;   // (made below: night vision makes the blood glow)
    combatMarks({ engine, bleeder: () => person.entity, glow: () => sights?.nv.intensity ?? 0 });   // (hurt, she and every humanoid in view leave a trail of their blood)
    globalThis.previewBursts = impactBursts({ engine });   // (classic's burst in the round's colour wherever a round lands)
    roundPush({ engine });   // (classic's rounds shove the cars and loose things they hit)
    penetration({ engine });   // (classic's penetrating rounds, Sara's and the SR-86's, go on through walls, doors and bodies)
    // Boss hazards (hazards.mjs): J lays the next one round her, to try them; their smoke hides her from the enemies.
    engine.registerSystem('door_strikes', doorStrikes({ physics, audio: engine.audio, noise: sound, profile: registry.getResource('combat:door_strike') }));
    const hazards = hazardField({ engine });
    engine.registerSystem('hazard_sounds', hazardSounds({ hazards, audio: engine.audio, listener: () => person.entity.position }));   // (and what each sounds like, from its record)
    engine.registerSystem('impact_feedback', {
        attach(context) {
            context.defer(engine.damage.on('hit', feedback.hit));
            context.defer(hazards.on('burst', ({ hazard }) => feedback.burst(hazard.at)));
            // (every round that lands near her shakes as classic's did: by who fired it, or its own landing shake)
            context.defer(physics.on('projectileHit', ({ projectile, world_point, sensor_only }) => {
                if (!sensor_only && projectile?.get?.('damage') > 0) feedback.landing(world_point, { team: projectile.get('team') === (person.entity.get('team') ?? 'player') ? 'player' : 'hostile', shake: projectile.get('landing_shake') ?? null });
            }));
        },
        afterPhysics(_context, seconds) { feedback.updateState(seconds / engine.time_scale); },
        gameplayPaused: feedback.clear,
        levelLeaving: feedback.clear
    });
    foes = previewEnemies(engine, registry, { target: () => person.entity, hazards, blocks_sight: (a, b) => hazards.blocksSight(a, b), flame: () => !!globalThis.previewTorch?.held && !previewTorch.out });
    // in night vision the hostiles burn white-hot, as classic drew them (night-heat.mjs); civilians and the crew do not
    globalThis.previewRelight = relight({ engine, forces: foes.forces, lamps });   // (gangers notice what she puts out, and light it again)
    globalThis.previewHeat = nightHeat({ engine, forces: foes.forces, intensity: () => sights?.nv.intensity ?? 0 });
    // What a hit says on screen (hit-feedback.mjs, classic's combat-fx): numbers off every hit, a foe's bar once it is
    // hit (a boss's with its name), the flinch, a crit's gold number and sparks; drawn over the map by hit-overlay.mjs.
    const hits = hitFeedback({ engine, her: () => person.entity, boss: entity => bossName(foes?.forces.of(entity)) });
    globalThis.previewHits = { feedback: hits, overlay: hitOverlay(engine, hits) };
    // their shots flash at their guns too, and reach her as ember rings
    // Bounties and salvage jobs (missions.mjs): Ask about work in the Bartender's talk at Moon City offers a bounty, Anavia's
    // outside Enni Cole a salvage job once five bounties are done; the mark or the guards come in as she nears the pinned
    // spot, a salvage job's crate once they are down. One job at a time, Amber's included. Pause → Story/Missions lists it.
    contracts = missions({ engine, forces: foes.forces, wallet: player, guidance, her: person.entity, driving: () => !!drive.driving, busy: () => !!amber.job,
        place: at => engine.basement.physics.findClearPlacement({ body: person.entity, from: at, to: at, query_unmounted: true }), notify: words => loot.notify(words),
        others: () => {
            const j = amber.job; if (!j) return [];
            const H = ui.getValue('amber.hud') ?? {};
            return [{ source: 'amber', kind: 'Delivery', title: H.title ?? 'Delivery', step: H.step ?? '', place: j.address, pay: `${j.pay} PP`, drop: () => amber.drop(),
                pin: () => { guidance.setPin(registry.getResource('jobs:amber').map, j.door, j.address); loot.notify(`PINNED · ${j.address.toUpperCase()}`); } }];
        } });
    story.on('job_offer', ({ data }) => { if (data?.contract) contracts.open(data.contract); });
    globalThis.previewMissions = contracts;
    // Her music player (radio.mjs; a placeholder: the stations switch, their music comes later) and the lists overlay
    // (city-lists.mjs): O and L or their HUD buttons put them out and away while the game runs on, T is the next station.
    const player_radio = globalThis.previewRadio = musicPlayer({ engine });
    const lists = globalThis.previewLists = cityLists({ engine, guidance, missions: contracts, her: person.entity, notify: words => loot.notify(words) });
    // The mission banner (mission-banners.mjs): classic's band across the top naming the job, NEW when one is taken, COMPLETED
    // when it pays, FAILED when it is abandoned, and IN PROGRESS a moment after she comes back to the map it is on.
    const banner = missionBanner({ engine, ongoing: map => [contracts.current(), amber.current()].find(j => j?.map === map)?.banner ?? null });
    for (const jobs of [contracts, amber]) {
        jobs.on('taken', e => banner.show(e.banner, 'new'));
        jobs.on('dropped', e => banner.show(e.banner, 'failed'));
    }
    contracts.on('completed', e => banner.show(e.banner, 'completed'));
    amber.on('delivered', e => banner.show(e.banner, 'completed'));
    globalThis.previewBanner = banner;
    foes.forces.on('warden', ({ enemy, event, sound: its }) => {
        const heard = wardenSound(enemy.kind, { event, sound: its }); if (heard) engine.audio.playSound(heard, { at: enemy.entity.position });
        if (event === 'last_rites') loot.notify(`LAST RITES — ${bossName(enemy).toUpperCase()} TAKES UP THEIR MOVES`); });
    foes.forces.on('shot', ({ enemy, gun, position, angle, elevation }) => {
        shots.shot(gun, { at: position, rotation: angle, elevation });
        sound.emit(position, enemy.kind.noise_shot ?? gun.noise ?? registry.getResource('combat:sound_rings').enemy_shot, { theirs: true, source: enemy });
    });
    const HAZARD_TRIES = ['sigil', 'censer', 'hymn', 'rite', 'ash_wall'], ELITES = [null, null, 'armored', null, null, 'swift', null, null, 'warded'];
    let hazardTry = 0, brought = 0, drones = 0;
    const DRONES = ['lancer', 'grappler', 'seer'], HUNTERS = ['enemies:hunter', 'enemies:hunter_alpha', 'enemies:demoness', 'enemies:lilitu'];
    let hunters = 0;
    function tryHazard() {
        const id = HAZARD_TRIES[hazardTry++ % HAZARD_TRIES.length], [x, y] = person.entity.position, a = person.entity.rotation;
        if (id === 'censer') hazards.lay('combat:censer', [x + Math.cos(a) * 40, y + Math.sin(a) * 40], { from: [x + Math.cos(a) * 320, y + Math.sin(a) * 320] });
        else if (id === 'hymn') hazards.lay('combat:hymn', [x + Math.cos(a) * 300, y + Math.sin(a) * 300]);
        else hazards.lay('combat:' + id, [x, y]);
    }
    // Her moves (moves.mjs): C sneaks, Q flits, R takes a booster, Shift (or the move stick held at its rim) sprints; a flit is heard by the enemies near it.
    // Her crew (crew.mjs): Pause → Team Management recruits and dismisses them, `?crew=all` (or `?crew=victoria,yenna`) brings them in.
    // They follow her, fight beside her, ride in her car's free seats and shoot out of its windows.
    const team = previewCrew(engine, registry, { leader: () => person.entity, drive, aura: () => player.value('crew_aura', 1) });
    team.on('shot', ({ gun, position, angle, elevation }) => { if (position) shots.shot(gun, { at: position, rotation: angle, elevation }); });
    globalThis.previewCrew = team;
    // (one list kept and its rows updated in place: a new list each frame would rebuild the rows under a finger)
    const crewRows = team.members().map(m => ({ id: m.id, label: m.label }));
    ui.provide('crew', () => {
        const now = team.members();
        for (const row of crewRows) { const m = now.find(x => x.id === row.id);
            Object.assign(row, { recruited: m.recruited, status: m.downed ? 'Down' : m.recruited ? `${Math.round(m.health)} HP` : 'At home', action: m.recruited ? 'DISMISS' : 'RECRUIT' }); }
        return { members: crewRows };
    });
    ui.on('crew_toggle', ({ data }) => { const m = team.members().find(x => x.id === data?.id); if (m) m.recruited ? team.dismiss(m.id) : team.recruit(m.id); });
    team.on('left_behind', () => loot.notify('Vehicle full. Some followers left behind.'));
    team.on('downed', ({ member }) => loot.notify(`${member.M.name.toUpperCase()} IS DOWN! Return to Silver Queen Apartments to recover.`));
    team.on('recovered', ({ member }) => loot.notify(`${member.M.name.toUpperCase()} HAS RECOVERED.`));
    team.on('stim', ({ member }) => loot.notify(`${member.M.name}: Still breathing.`));
    // What people say over their heads and her emotes (speech.mjs), drawn over the map by bubble-overlay.mjs in the look the
    // settings' Bubbles picks. With her weapon put away the emote stick makes them and her dances (emote-wheel.mjs); their
    // row opens with the dance picker too (Y or DANCE); 1 to 4 make them at once.
    const cast = registry.getResource('people:cast').people;
    talk = speech({ engine, her: () => person.entity, armed: () => weapons.hands.inHand, car: () => drive.driving ? drive.car : null,
        quiet: () => story.holdsControls || ui.getValue('options.bubbles') === 'off', open: () => ui.getValue('dancing.open'),
        who: entity => {
            const id = team.of(entity)?.id ?? entity.get('cast_id'), c = cast[id];
            return c ? { id, name: c.name, color: c.colour, quiet: !!folk.of(entity)?.owner } : null;
        } });
    inCars.on('said', ({ person: who, line }) => talk.alarm(who, line));
    // Who steps out at the hotel and the club, and the doormen and valets who welcome them (arrivals.mjs).
    globalThis.previewArrivals = arrivals({ engine, folk, aboard: inCars, agents: () => engine.active_level?.agents ?? null, greet: who => talk.alarm(who, 'greet') });
    drive.on('knocked', ({ target }) => talk.alarm(target, 'hit')); drive.on('hit', ({ target }) => talk.alarm(target, 'hit'));
    const makeFace = id => { if (id && !engine.paused && !drive.driving && !fallen.active) talk.emote(id); };
    ui.on('emote', ({ data }) => makeFace(data?.id));
    globalThis.previewSpeech = { talk, overlay: bubbleOverlay(engine, talk, bubbleLooks, { look: () => ui.getValue('options.bubbles') }) };
    const crewAsked = new URLSearchParams(location.search).get('crew');
    if (crewAsked) for (const id of crewAsked === 'all' ? team.members().map(m => m.id) : crewAsked.split(',')) if (team.members().some(m => m.id === id)) team.recruit(id);
    const moves = previewMoves(engine, { entity: person.entity, player, noise: (at, radius) => sound.emit(at, radius), notify: words => loot.notify(words) });
    globalThis.previewMoves = moves;
    // The menu's Character page (character-sheet.mjs): what she wears, her stats and what is on her
    characterSheet({ engine, player, bases: { walk: WALK }, worn: () => wardrobe.worn_names, weapon: () => weapons.weapon ? weapons.weapon.data.label ?? weapons.weapon.id : null });
    // her Resonance (resonance.mjs): kills pay it, Dr. Yin's tuning screen settles it, its ranks are status effects on her
    globalThis.previewResonance = resonance({ engine, entity: person.entity, player, moves, notify: words => loot.notify(words) });
    // Golden Retribution's haymakers and slams (knuckles.mjs), and executions from behind (executions.mjs): F does both.
    engine.registerSystem('combat_drops', combatDrops({ physics, forces: foes.forces, player, walker: person.entity, moves,
        notify: words => loot.notify(words), profile: registry.getResource('combat:drops') }));
    engine.registerSystem('stealth_grey', stealthGrey({ render, visibility: () => seen.shown ? seen.visibility : 1,
        enabled: () => ui.getValue('options.stealth_grey'), inScene: () => story.holdsControls, spotted: () => foes.forces.spotted() }));
    const takedowns = previewTakedowns(engine, { entity: person.entity, forces: foes.forces, weapons, noise: (at, radius) => sound.emit(at, radius), notify: words => loot.notify(words) });
    globalThis.previewTakedowns = takedowns;
    // The finisher (finisher.mjs): a boss's death or a stylish kill of hers slows time while the camera goes to the body, then to her.
    globalThis.previewFinisher = previewFinisher(engine, { entity: person.entity, forces: foes.forces, moves, weapons });
    // Her sights (sights.mjs, quick-draw.mjs): V night vision, X a sniper's scope, Z a quick draw (F its release).
    sights = previewSights(engine, { entity: person.entity, weapons, notify: words => loot.notify(words), has: status => player.status.has('player', status) });
    globalThis.previewSights = sights;
    const emoting = () => weapons.away && !home?.holding && !drive.driving && !sights.quick.armed && !fallen.active;
    ui.provide('weapon_controls', () => ({
        holster: weapons.hands.items.length > 0, stowed: weapons.hands.stage === 'holstered',
        // classic's holster button: HOLSTER, DRAW while put away, QUICK while a quick draw is armed or recovering
        holster_label: sights.quick.armed ? 'QUICK' : weapons.hands.stage === 'holstered' ? 'DRAW' : 'HOLSTER',
        gun: weapons.gun, sniper: weapons.sniper, quick_draw: sights.quick.armed,
        // her emote stick takes the fire stick's place while her weapon is put away (classic's, emote-wheel.mjs)
        emotes: emoting(), fire: !emoting() && !home?.holding,
        // (the wheel has her dances, so DANCE is on the paw while it is not, or to shut its picker)
        dance: !drive.driving && !home?.holding && (!emoting() || dances.open_now)
    }));
    // Her Luminary Torch (torch.mjs), in her left hand while a one-handed weapon, or none, leaves it free
    const TORCH = 'items:luminary_torch';
    const torchInHand = () => player.inventory.equipped('support') === TORCH && !drive.driving && !home.holding && !sits.active
        && (!weapons.weapon || weapons.hands.stage === 'holstered' || (!weapons.weapon.data.two_hands && !weapons.pair));
    const torchArm = torchHold({ engine, her: person.entity, template: 'weapons:luminary_torch', out: 'weapons:luminary_torch_out', state: () => !torchInHand() ? null : torch.out ? 'out' : torch.beaming ? 'beam' : 'carry' });
    const scorched = eyeScorch({ engine, record: registry.getResource('combat:eye_scorch') });
    const torch = luminaryTorch({ scorch: scorched, engine, entity: person.entity, record: registry.getResource('weapons:luminary'), forces: () => foes?.forces ?? null, inHand: torchInHand, flame: torchArm.tip,
        aim: () => { const way = weapons.aimDirection(); return way.some(Boolean) ? Math.atan2(way[1], way[0]) : null; },
        lit: source => { const group = source.get('light_group'); return !group || lamps.isOn(group); } });
    globalThis.previewTorch = torch;
    // What bubble tea lets her do (bubble-fever.mjs), and how it looks
    const fever = globalThis.previewFever = bubbleFever({ engine, entity: person.entity, value: (property, base) => player.value(property, base), moves, forces: () => foes?.forces ?? null, record: registry.getResource('combat:bubble_fever') });
    bubbleShow({ engine, her: person.entity, fever, notify: words => loot.notify(words) });
    // Lilitu puts it out (her Snuff), and a brazier lights it again; with it alight she can set a brazier flaring (flares.mjs)
    foes.forces.on('hunter', ({ event, landed }) => { if (event === 'snuff' && landed) torch.snuff(); });
    torch.on('snuffed', () => { engine.audio.playSound('sounds:smoke_hiss', { at: person.entity.position }); loot.notify('TORCH SNUFFED · LIGHT IT AT A BRAZIER'); });
    torch.on('relit', () => loot.notify('TORCH LIT'));
    const flare = globalThis.previewFlares = brazierFlares({ engine, entity: person.entity, record: registry.getResource('combat:flare'), lamps, forces: () => foes?.forces ?? null, torch, scorch: scorched });
    let flare_sparks = null;
    flare.on('flare', ({ at }) => { engine.audio.playSound('sounds:ash_rise', { at }); tap(40); flare_sparks ??= engine.basement.physics.createParticleSystem(registry.getResource('combat:flare_burst'));
        for (let i = 0; i < 44; i++) engine.basement.physics.burstParticles(flare_sparks, 1, { at, turn: i * 2.4 }); });
    // What is in her hands (equip-hands.mjs), the HUD's two slots; each weapon's own art is drawn once, wide for one that takes both
    const slotArt = objectPicture(registry, { width: 58, height: 58, trim: true }), wideArt = objectPicture(registry, { width: 123, height: 58, trim: true }), pictures = new Map();
    const pictureOf = ({ id, data }) => { if (!pictures.has(id)) pictures.set(id, (data.two_hands ? wideArt : slotArt)('weapons:' + id)); return pictures.get(id); };
    const torchSlot = () => player.inventory.equipped('support') === TORCH ? { id: 'luminary_torch', name: 'Luminary Torch', picture: pictureOf({ id: 'luminary_torch', data: {} }), count: torch.out ? 'OUT' : `${Math.round(torch.fuel * 100)}`, fill: torch.out ? 0 : torch.fuel, rounds: true, low: torch.out || torch.dry || torch.fuel <= .2 } : null;
    // Her second weapon, and the quick swap: Tab, B on a pad, or a tap on the panel
    const secondSlot = () => { const id = player.second?.slice('items:'.length); if (!id) return { id: '', name: '', picture: '' }; const { data } = registry.getTemplate('weapons:' + id); return { id, name: data.label, picture: pictureOf({ id, data }) }; };
    const swapWeapon = () => { if (drive.driving || home.holding || person.entity.get('dead')) return; if (player.swap()) tap(15); else loot.notify('NO SECOND WEAPON · EQUIP ANOTHER FROM YOUR BAG'); };
    ui.on('swap_weapon', swapWeapon);
    addEventListener('keydown', event => { if (event.key === 'Tab' && ui.stack.at(-1) === 'hud') event.preventDefault(); });   // (it is the swap in play, not the page's focus)
    ui.provide('hands', () => { const weapon = weapons.weapon; return { second: secondSlot(), shown: !drive.driving, jitters: player.value('slide', 0) > .2, ...equipHands({ weapon, carried: torchSlot(), stability: weapons.stability, pair: weapons.pair, away: weapons.hands.stage === 'holstered', picture: weapon ? pictureOf(weapon) : '' }) }; });
    globalThis.previewEnemies = { ...foes, hazards, tryHazard, bringHere: (distance, id, options) => foes.bring(person.entity, distance, id, options) };   // (for the preview's tests and the console)
    const crowd = Math.min(12, Number(new URLSearchParams(location.search).get('enemies')) || 0);
    // The Gauntlet (waves.mjs): Grum North by the Scrapyard talks (scenes:grum_talk), his menu (`gauntlet`) sends her to an
    // arena, whose waves start on arrival; its exit lands her back by him. Its readout is the HUD's `waves.hud`, its run
    // is kept in the save (`gauntlet`), its best waves are story flags. Death or leaving ends a run.
    const waves = waveEncounter({ forces: foes.forces, player, notify: words => loot.notify(words), flags: engine.scenes.flags,
        earn: (n, tags) => globalThis.previewResonance?.earn(n, tags),
        place: at => engine.basement.physics.findClearPlacement({ body: person.entity, from: at, to: at, query_unmounted: true }) });
    globalThis.previewWaves = waves;
    // The House of Death's rite (rite.mjs): the cult drains what it has caught, until the circle is broken
    const ritual = globalThis.previewRite = rite({ engine, forces: foes.forces, lamps, record: () => waves.record?.rite ?? null, notify: words => loot.notify(words) });
    ritual.on('drunk', ({ at }) => { engine.audio.playSound('sounds:hymn_toll', { at }); });
    for (const [event, sound, shake] of [['broken', 'sounds:last_rites', 14], ['dry', 'sounds:smoke_hiss', 6], ['went', 'sounds:smoke_hiss', 0]]) ritual.on(event, ({ at }) => { engine.audio.playSound(sound, { at }); if (shake && !motion.matches) camera.shake({ amplitude: shake, duration: .5 });
        if (event !== 'broken') engine.scenes.flags.set(`house.captive.${event}`, (Number(engine.scenes.flags.get(`house.captive.${event}`, 0)) || 0) + 1); });
    foes.forces.on('captive', ({ event, at }) => { const sound = { lash: 'sounds:penance_sweep', grasp: 'sounds:hook_throw' }[event]; if (sound) engine.audio.playSound(sound, { at }); });
    waves.on('cleared', ({ won }) => { if (won) bench.announce(won); });   // (Lilitu beaten alone: Golden Retribution's schematic)
    const encounters = registry.listResources({ kind: 'wave_encounter' });
    const arenaOf = id => registry.getResource(id).map ?? id.slice(id.indexOf(':') + 1), keyOf = id => id.slice(id.indexOf(':') + 1);
    const gauntlet = readGauntlet(registry.getResource('waves:gauntlet'), 'waves:gauntlet');
    // every fight there is, by its key in a save: the arenas, and the bosses Grum sends her back to
    const fights = new Map(encounters.map(id => [keyOf(id), { key: keyOf(id), map: arenaOf(id), record: registry.getResource(id) }]));
    for (const boss of gauntlet.bosses) fights.set(boss.id, { key: boss.id, map: arenaOf(boss.encounter), record: bossReplay(boss, registry.getResource(boss.encounter)) });
    let asked = null;   // the fight Grum sent her to (with the `power` she named): it starts when its map is the one entered
    /** The fight to run on entering `level`: the one she was sent to, else one that starts on entry there. */
    function encounterOn(level) {
        const fight = asked?.map === level ? asked : [...fights.values()].find(f => f.map === level && f.record.start !== 'asked') ?? null;
        asked = null; return fight;
    }
    async function startFight(key, power = null) {
        const fight = fights.get(key); if (!fight || busy) return false;
        asked = { ...fight, power };
        const ok = await go(fight.map);
        if (!ok) asked = null;
        return ok;
    }
    ui.provide('waves', () => { const hud = waves.view(); return { hud: ritual.rows.length ? { ...hud, bosses: [...hud.bosses, ...ritual.rows] } : hud }; });
    waves.on('wave', () => { if (!motion.matches) camera.shake({ amplitude: 8, duration: .3 }); });
    // Grum's menu: one card per arena, its best wave; sealed ones greyed (one list kept, its rows updated in place)
    const arenaRows = gauntlet.arenas.map((a, i) => ({ id: a.encounter ?? `sealed_${i}`, blurb: a.blurb }));
    ui.provide('gauntlet', () => {
        gauntlet.arenas.forEach((a, i) => {
            const best = a.locked ? 0 : waves.best(keyOf(a.encounter));
            Object.assign(arenaRows[i], { open: !a.locked, label: (a.locked ? '🔒 ' : '') + a.label, best: a.locked ? '' : best ? `BEST: WAVE ${best}` : 'UNPLAYED' });
        });
        return { arenas: arenaRows };
    });
    story.on('gauntlet_menu', () => ui.open('gauntlet'));
    ui.on('gauntlet_start', ({ data }) => { if (!encounters.includes(data?.id)) return; ui.close('gauntlet'); startFight(keyOf(data.id)); });
    // His menu of bosses: the wave she names sets how strong they are, each card saying the health that gives them
    const { most, first } = gauntlet.replay_waves, bossRows = gauntlet.bosses.map(b => ({ id: b.id, label: b.label, blurb: b.blurb, health: '' }));
    const replayWave = () => Math.min(most, Math.max(1, Math.round(Number(ui.getValue('replay.wave')) || first)));
    let shownWave = 0;
    ui.setValue('replay.wave', first);
    ui.provide('boss_replay', () => {
        const wave = replayWave();
        if (wave !== shownWave) for (const row of bossRows) {
            const boss = gauntlet.bosses.find(b => b.id === row.id).enemy, plan = wavePlan(fights.get(row.id).record, 1, Math.random, wave).filter(p => p.id === boss);   // (not those who come with it)
            row.health = `${plan[0].options.health.toLocaleString('en-US')} HEALTH${plan.length > 1 ? ' EACH' : ''}`;
        }
        shownWave = wave;
        return { bosses: bossRows };
    });
    story.on('boss_replay', () => ui.open('boss_replay'));
    ui.on('boss_replay_start', ({ data }) => { if (!bossRows.some(b => b.id === data?.id)) return; ui.close('boss_replay'); startFight(data.id, replayWave()); });
    let bringOnEntry = 0;
    // Her death (downed.mjs, classic's respawnPlayer): she falls, the screen goes to OFFLINE, she wakes at Dr. Yin's
    // clinic with her health, stims and drinks' effects set back, and the screen lifts warm amber with ONLINE.
    // An exit through doors (a lift): they open, she walks in, then the trip (boarding.mjs).
    const boards = boarding({ engine, entity: person.entity, turn_speed: person.turn_speed });
    globalThis.previewBoarding = boards;   // (for the preview's tests and the console)
    const fallen = downed({ engine, entity: person.entity,
        fall: () => { boards.cancel(); waves.end(); weapons.hands.stow?.(); person.perform('die_back', { fade: .06 }); },
        travel: async (map, at) => {
            foes.forces.clear();
            if (engine.active_level?.level_id !== map) await go(map);
            if (at) { engine.basement.physics.updateBody(person.entity, { position: at, linear_velocity: [0, 0] }); camera.setView({ position: at }); }
        },
        wake: () => {
            engine.damage.revive(person.entity); person.stopPerforming({ fade: 0 }); moves.refill();
            for (const { id, left } of player.status.active('player')) if (Number.isFinite(left)) player.status.clear('player', id);
        } });
    globalThis.previewDowned = fallen;   // (for the preview's tests and the console)
    ui.on('set', ({ path, value }) => {
        if (path === 'options.time_speed') engine.time.setSpeed(value);
        if (path === 'options.sound') engine.audio.setLevel('master', value ? 1 : 0);
        for (const name of Object.keys(LOUD)) if (path === `options.${name}_volume`) {
            engine.audio.setLevel(name, value / 100);
            try { storage.write(loudKey(name), String(value)); } catch { /* keep the live choice */ }
        }
        if (path === 'options.vibration') {
            vibration.on = !!value; if (value) tap(20); else try { navigator.vibrate?.(0); } catch { /* no haptics */ }
            try { storage.write(vibrationKey, value ? 'on' : 'off'); } catch { /* keep the live choice */ }
        }
        if (path === 'options.stealth_grey') {
            try { storage.write(greyKey, value ? 'on' : 'off'); } catch { /* keep the live choice */ }
        }
        if (path === 'options.camera_edges') {
            edges = !!value; lockEdges();
            try { storage.write(edgesKey, value ? 'on' : 'off'); } catch { /* keep the live choice */ }
        }
        if (path === 'options.bubbles') {
            try { storage.write(bubblesKey, String(value)); } catch { /* keep the live choice */ }
        }
        if (path === 'options.film_grain') ui.setGrain(value ? grain : null);
        if (path === 'options.weather' && engine.weather.state !== value) engine.weather.set(value, 'normal');
        if (path === 'options.zoom' && ZOOMS[zoom] !== value) setZoom(ZOOMS.indexOf(value));
        if (path === 'options.renderer' && render.renderer_id !== value) switchRenderer(value).then(id => hud.rendered(id), error => { hud.error(error); ui.setValue('options.renderer', render.renderer_id); });
        if (path === 'options.resolution') fit();
        if (path === 'options.picture_cache' && cacheChoices.includes(value)) {
            applyCache(value);
            try { storage.write(cacheKey, String(value)); } catch { /* keep the live choice */ }
        }
        if (path === 'options.step_rate' && stepChoices.includes(value)) {
            engine.setStepRate(value);
            try { storage.write(stepKey, String(value)); } catch { /* keep the live choice */ }
        }
        if (path === 'options.dev_bar') document.body.classList.toggle('no-bar', !value);
    });
    // What a save keeps besides the engine's clock and weather, her state and where she is (game-flow.mjs): the lost property searched.
    saves.section('crew', { capture: () => team.state(), check: state => team.check(state), restore: state => team.restore(state), reset: () => team.restore(null) });
    saves.section('lost_property', { capture: () => loot.state(), check: checkLostProperty, restore: state => loot.restore(state), reset: () => loot.restore(null) });
    // a run saved in an arena goes on where it stood (the map has loaded by now); a boss Grum sent her back to too, in place of the
    // waves that start on entering that map
    saves.section('gauntlet', { capture: () => waves.state(), check: state => state === null || typeof state === 'object',
        restore: state => {
            const fight = fights.get(state?.run?.id);
            if (fight && waves.id !== fight.key && fight.map === engine.active_level?.level_id) waves.enter(fight.record, fight.key);
            waves.restore(state);
        },
        reset: () => {} });   // (a save from before runs were kept, made in an arena, keeps the fresh run its map started, as classic's did)
    // A load or a new game moves the clock and the weather: the settings show what they are now.
    const showWorld = () => { ui.setValue('options.time_speed', engine.time.state().speed); ui.setValue('options.weather', engine.weather.state); };
    saves.on('loaded', showWorld); saves.on('new_game', showWorld);
    saves.on('loaded', standDyer); saves.on('new_game', standDyer);
    ui.on('search_lost_property', () => { if (!engine.paused && !busy) loot.search(); });
    ui.on('sit', () => { if (!engine.paused && !busy) sits.active ? sits.stand() : takeSeat(); });
    const putMenuAway = () => { for (const name of [...ui.stack]) if (name.startsWith('pause')) ui.close(name); };
    ui.on('use_item', ({ data }) => {
        const id = data?.id;
        // A stored piece comes out into her hands, and a car of hers is called round, with the menu put away.
        const shown = [...home.records(), ...previewCarMe.records()].find(r => r.id === id);
        if (shown?.object) { if (home.place(shown.object)) putMenuAway(); return; }
        if (shown?.car) { if (previewCarMe.summon(shown.car)) putMenuAway(); return; }
        if (!id || !player.inventory.has(id)) return;
        const item = player.inventory.item(id);
        if (item.slot && player.full(id)) loot.notify(`ATTACHMENT SLOTS FULL · ${player.max_attachments} WORN`);
        else if (item.slot) player.toggleEquipment(id);
        else if (player.choices(id)) { mixing = id; ui.open('mix'); }   // (she picks what the drink gives her first)
        else if (player.use(id)) loot.notify(item.name.toUpperCase());
    });
    let mixing = null, mix_list = [];
    ui.provide('mix', () => {
        const options = mixing && player.inventory.has(mixing) ? player.choices(mixing) ?? [] : [];
        if (options.length !== mix_list.length || options.some((o, i) => o.id !== mix_list[i].id || o.last !== mix_list[i].last)) mix_list = options.map(o => ({ ...o, words: `${o.icon} ${o.name}${o.last ? ' · last time' : ''}\n${o.text}` })).sort((a, b) => b.last - a.last);
        return { title: mixing ? `${player.inventory.item(mixing).icon} ${player.inventory.item(mixing).name}` : '', options: mix_list };
    });
    ui.on('mix_pick', ({ data }) => {
        const picked = mix_list.find(o => o.id === data?.id); if (!picked || !mixing) return;
        ui.close('mix'); if (player.use(mixing, picked.id)) loot.notify(`${player.inventory.item(mixing).name} · ${picked.name}`.toUpperCase()); mixing = null;
    });
    player.on('status_full', ({ effect }) => loot.notify(effect.full));
    player.on('status_ended', ({ effect }) => { if (effect.ends) loot.notify(effect.ends); });
    // The title screen, New Game, the save cards and the autosave (the game's flow); maps load through the page's fade.
    const flow = gameFlow({ engine, entity: person.entity, maps: maps.map(map => map.id), stands: () => sits.from ?? person.entity.position, travel: (level, snapshot) => go(level, snapshot),
        notify: words => loot.notify(words), label: () => `${place || engine.active_level?.level_id} · ${player.money} PP` });
    globalThis.previewFlow = flow;
    // Her rest (rest.mjs, classic's Rest Mode): a bed asks the hour she wakes; she sleeps till then, whole again, and the autosave keeps it.
    globalThis.previewRest = rest({ engine, player, refill: moves.refill, save: flow.autosave, notify: words => loot.notify(words) });

    class mapPlace extends mapLevel {
        baseGrade() { return lookOfGame; }
        render(context, blend, frame) {
            if (this.night_on && this.weathered) {
                const dark = (this.day_night ? this.night_amount : 1) * this.night_scale;
                wetLamps(context.basement.render, frame, blend, spray.wetness(), dark);
            }
            super.render(context, blend, frame);
        }
        mapDefinition({ assets }) {
            const definition = mapDefinition(assets, `${this.level_id}:map`);
            definition.placements = [...(definition.placements ?? []), ...myCars.placements(this.level_id), ...(this.level_id === dyeRules.station.map && hasDyer() ? [dyerStation()] : [])];
            return { definition, map_options: { door_kinds: doorKindsOf(assets), make_object: (record, at, overrides) => objectPacket(assets, record, at, overrides) } };
        }
        // A view onto another map (the city from the apartment's veranda) is that map as its data says, without the cars parked there.
        viewDefinition({ assets }, id) {
            return { definition: mapDefinition(assets, `${id}:map`), map_options: { door_kinds: doorKindsOf(assets), make_object: (record, at, overrides) => objectPacket(assets, record, at, overrides) } };
        }
        // The footsteps setting quiets every step.
        footstepVolume(context, entity) { return ui.getValue('options.footsteps') === false ? 0 : super.footstepVolume(context, entity); }
        // Only the walker streams the map and stands on its exits.
        mapFocuses() { return [{ position: person.entity.position, velocity: person.entity.linear_velocity }]; }
        exitFocuses() { return drive.driving ? [] : [person.entity]; }   // (no door is taken at the wheel)
        // The city's people are humanoids (a rig to animate each step); its cars are plain entities of their templates.
        makeAgent(context, name, profile, pose) {
            if (profile.template !== 'engine:humanoid') return super.makeAgent(context, name, profile, pose);
            const pick = profile.looks?.[Math.floor(Math.random() * profile.looks.length)] ?? {};
            // dressed from the map's street wardrobe, when it has one, on the walker's body (its skeleton carries hair and hats)
            const id = `${this.level_id}:street_wardrobe`, street = registry.listResources({ kind: 'street_wardrobe' }).includes(id) ? readStreetWardrobe(registry.getResource(id)) : null;
            const someone = makePerson(engine, { template: street ? 'wardrobe:preview_walker' : 'engine:humanoid', at: pose.position, face: pose.rotation, name,
                record: { values: pick }, look: { pose_picture: { radius: 80, ...SPRITES } },
                dress: street ? body => dressPerson(body, streetLook(street), registry.getResource('cosmetics:catalog').items) : null });
            return { entity: someone.entity, body: someone, updateState: () => someone.updateState(), remove: () => someone.remove() };
        }
        enter(context, prepared) {
            super.enter(context, prepared);
            const [w, h] = this.definition.size, moved = this.definition.camera_bounds;
            mapEdges = moved === false ? null : { left: moved?.left ?? 0, top: moved?.top ?? 0, right: moved?.right ?? w, bottom: moved?.bottom ?? h };
            lockEdges();
            camera.follow(person.entity, { smoothing: .12 });
            place = this.definition.label ?? this.level_id;
            hud.arrived(this.level_id, place);
            const encounter = encounterOn(this.level_id);
            waves.enter(encounter?.record ?? null, encounter?.key ?? null, { power: encounter?.power ?? null });
            bringOnEntry = crowd;
        }
    }
    for (const { id } of maps) engine.registerLevel(id, mapPlace);

    engine.registerSystem('travel', travel);
    engine.registerSystem('lost_property', loot);
    // Which units are hers (residences.mjs), and so which ways the door she stands at offers her.
    const units = globalThis.previewUnits = residences({ engine });
    let offered_ways = null;
    // (a way up to a unit she has not still tells her so, built or not)
    const waysHere = () => { const exit = travel.exit; if (!exit) return null; offered_ways ??= units.ways(engine.active_level?.exitAt?.(person.entity) ?? exit); return exit.available || !offered_ways.main.open ? offered_ways : null; };
    const showWays = () => { offered_ways = null; const ways = waysHere(); hud.exit(travel.exit && ways ? { ...travel.exit, available: true, label: ways.main.label, refused: !ways.main.open, also: ways.also?.label ?? null } : travel.exit); };
    travel.onExitChanged(showWays);
    // The way she asked for: the door's own, or its second. One she may not take says so.
    const takeWay = (second = false) => {
        const ways = waysHere(); if (!ways) return false;
        if (second) { if (!ways.also) return false; go(null, null, ways.also); return true; }
        if (!ways.main.open) { loot.notify(ways.main.label.toUpperCase()); return true; }
        go(); return true;
    };
    // Mirror the walker input priority. Reuse the car and search results already published by their systems.
    let cabinetPicture;
    const cabinets = stations({ engine, player, moves, team, missions: contracts,
        picture: object => (cabinetPicture ??= objectPicture(registry, { front: true, width: 480, height: 480 }))(object),
        notify: words => loot.notify(words) });
    const touchHud = document.body.classList.contains('touch');
    const dock = { kind: '', label: '', icon: '', caption: '' };
    ui.provide('interaction', dock);
    const second = { label: '', icon: '', caption: '' };   // (a door's second way, beside the first)
    ui.provide('interaction_also', second);
    let dock_kind = '';   // (what E does by her now)
    function showAction(kind = '', label = '') {
        dock_kind = label ? kind : '';
        cabinets.show(kind, home.near ? 'above' : '');   // (over her furniture's prompt, as the seat's is)
        if (dock.kind === kind && dock.label === label) return;
        dock.kind = kind;
        dock.label = label;
        // Keep the last artwork for the exit transition. The live label controls visibility and input.
        if (!label) return;
        dock.icon = kind;
        const split = label.indexOf(' ');
        dock.caption = split < 0 ? label : label.slice(0, split) + '\n' + label.slice(split + 1).replace(/^· /, '');
    }
    ui.on('use_station', () => {
        if (!engine.paused && !busy && !drive.driving && !story.holdsControls && !fallen.active && !waysHere()) cabinets.use(cabinets.nearby());
    });
    function showSecond(label = '') {
        if (second.label === label) return; second.label = label; if (!label) return;
        const home = /^home\b/i.test(label), split = label.indexOf(' ');
        second.icon = /^(lamp|lights|candles|brazier)\b/i.test(label) ? 'light' : home ? 'home' : /^(leave|exit|return|down)\b/i.test(label) ? 'leave' : 'enter';
        second.caption = split < 0 ? label : label.slice(0, split) + '\n' + label.slice(split + 1).replace(/^· /, '');
    }
    /** On to the seat by her: a dance ends for it, and she slows from a run. */
    function takeSeat(seat = sits.near()) {
        if (!seat) return false;
        if (dances.of(person)) dances.stop(person, { fade: 0 });
        moves.sprint(false);
        return sits.sit(seat);
    }
    /** What E does for a seat, when nothing else by her has it: 'Sit', 'Stand up' or ''. */
    let sit_word = '';
    function sayOf(word = '') { sit_word = word; seat_line.prompt = word && 'E  ·  ' + word; seat_line.place = home.near ? 'above' : ''; }
    let lamp_key = '';   // (the button that works the lamp by her: 'E', 'X', or '' with none)
    function updateAction() {
        sayOf(prompted());
        const label = globalThis.previewFlares?.label || lamps.label, taken = !!dock_kind || !!sit_word || !!ui.getValue('driving.prompt') || !!ui.getValue('loot.prompt') || !!folk.talkable(person.entity) || !!waysHere();
        lamp_key = !label ? '' : taken ? 'X' : 'E';
        lamp_line.prompt = lamp_key && `${lamp_key}  ·  ${label}`; lamp_line.place = ['', 'above', 'higher'][(home.near ? 1 : 0) + (taken ? 1 : 0)];   // (over what E and G say)
        if (lamp_key === 'E') showAction('light', label); else if (lamp_key === 'X') showSecond(label);
    }
    /** Shows what E or the paw does now; returns the seat's word when that is what it is. */
    function prompted() {
        if (sits.active && !story.holdsControls) { showSecond(); showAction('stand', 'Stand up'); return 'Stand up'; }
        const ways = busy || story.holdsControls || fallen.active || home.holding || drive.driving ? null : waysHere();
        showSecond(ways?.also?.label ?? '');
        if (busy || story.holdsControls || fallen.active) return showAction();
        if (home.holding) return showAction();
        if (drive.driving) return showAction('alight', 'Exit vehicle');
        // classic's Execute prompt: an unaware back in reach comes before anything else to use
        const take = weapons.executable();
        if (take) return showAction('execute', take.blade ? 'Execute Blade' : 'Execute Quietly');
        if (ways) {
            const { label, target } = ways.main;
            return showAction(/^(leave|exit|return|down)\b/i.test(label) ? 'leave' : 'enter', label || 'Go to ' + target);
        }
        const station = cabinets.nearby()?.get('station');
        if (station) return showAction(station, cabinets.label(station));
        // (on a desk these three have prompts of their own; the dock is the touch screen's)
        const dockOnly = (kind, label) => { if (touchHud) showAction(kind, label); else showAction(); return ''; };
        const who = folk.talkable(person.entity);
        if (who) return dockOnly('talk', 'Talk · ' + who.record.name);
        const car = ui.getValue('driving.prompt');
        if (car) return dockOnly('drive', car);
        const search = ui.getValue('loot.prompt');
        if (search) return dockOnly('search', search);
        if (sits.near()) { showAction('sit', 'Sit down'); return 'Sit down'; }
        return dockOnly('', '');
    }
    const talkBubbles = () => talk.settings.emotes.forEach((e, i) => { if (controls.justActivated(`emote_${i + 1}`)) talk.emote(e.id); });
    // Each step: walk where the stick or keys say, turn round toward the way you walk (at the body's own turn speed), animate, take an exit when asked.
    engine.registerSystem('walker', {
        beforePhysics(context, seconds) {
            const grabs = controls.justActivated('grab') || (controls.justActivated('preview_spawn') && !!(home.holding || home.near));
            if (controls.justActivated('preview_spawn') && !grabs) foes.bring(person.entity, 260, 'enemies:ganger', { elite: ELITES[brought++ % ELITES.length] });
            if (controls.justActivated('preview_heavy')) foes.bring(person.entity, 300, 'enemies:gatling_gunner');
            if (controls.justActivated('preview_hazard')) tryHazard();
            if (controls.justActivated('preview_wardens')) ['vesper', 'matins', 'compline'].forEach((variant, slot) => foes.bring(person.entity, 300 + slot * 40, 'enemies:warden', { variant, slot }));
            if (controls.justActivated('preview_hunters')) foes.bring(person.entity, 300, HUNTERS[hunters++ % HUNTERS.length]);
            if (controls.justActivated('preview_drone')) foes.bring(person.entity, 240, 'enemies:drone', { variant: DRONES[drones++ % DRONES.length] });
            for (; bringOnEntry > 0; bringOnEntry--) foes.bring(person.entity, 220 + 60 * bringOnEntry);
            if (!story.holdsControls) {
                if (controls.justActivated('radio')) player_radio.toggle();
                if (controls.justActivated('radio_next') && player_radio.open) player_radio.next();
                if (controls.justActivated('lists')) lists.toggle();
            }
            // While a scene plays she walks where it sends her (her motor), not by the stick.
            if (story.holdsControls) { sits.leave(); drive.cancel(); boards.cancel(); if (dances.of(person)) dances.stop(person); person.updateState(); return; }
            if (drive.driving) {
                moves.sprint(false);
                // At the wheel: a stick points where the car should go; keys are pedals and wheel (driving.mjs).
                const keys = [controls.axis('move_left', 'move_right'), controls.axis('move_up', 'move_down')];
                const touch = controls.direction('drive_touch');
                const move = !keys[0] && !keys[1] && touch.some(Boolean) ? touch : controls.direction('move');
                if (rides.active && (Math.hypot(...move) > .2 || controls.active('handbrake'))) rides.takeWheel();
                if (!rides.active) drive.drive({ move, analog: !keys[0] && !keys[1], handbrake: controls.active('handbrake') });
                if (controls.justActivated('exit_car') && !busy) drive.exit();
                if (controls.justActivated('zoom_in')) setZoom(zoom + 1);
                if (controls.justActivated('zoom_out')) setZoom(zoom - 1);
                return;
            }
            // Stepping into a lift she walks herself in: nothing else moves her till she is there.
            if (boards.active) { if (dances.of(person)) dances.stop(person); moves.sprint(false); boards.step(seconds); person.updateState(); return; }
            const [x, y] = fallen.active ? [0, 0] : home.step ?? controls.direction('move');
            const [touchX, touchY] = controls.direction('touch_move');
            const onWheel = (x !== 0 || y !== 0) && x === touchX && y === touchY;
            // On her way to a car's door she walks there herself; the stick, a move or an aim stops the walk.
            if (drive.approaching) {
                const asked = x || y || fallen.active || weapons.attacking || weapons.aimDirection().some(Boolean) || ['sneak', 'flit', 'booster', 'dance'].some(a => controls.justActivated(a));
                if (!asked) {
                    moves.sprint(false); person.updateState();
                    if (controls.justActivated('zoom_in')) setZoom(zoom + 1);
                    if (controls.justActivated('zoom_out')) setZoom(zoom - 1);
                    return;
                }
                drive.cancel();
            }
            // On a seat (sitting.mjs) she stays there: moving, aiming, a strike, a move of hers, a dance or E stands her up.
            if (sits.active) {
                if (fallen.active) sits.leave();
                else {
                    moves.sprint(false);
                    if (x || y || weapons.attacking || weapons.aimDirection().some(Boolean) || ['interact', 'sneak', 'flit', 'booster', 'dance', 'dance_next'].some(a => controls.justActivated(a))) sits.stand();
                    talkBubbles();
                    person.updateState();
                    if (controls.justActivated('zoom_in')) setZoom(zoom + 1);
                    if (controls.justActivated('zoom_out')) setZoom(zoom - 1);
                    return;
                }
            }
            // Her furniture (furnishing.mjs): G or GRAB takes the piece by her, and lets it go; the right stick, comma and period turn it.
            if (grabs) home.press();
            if (home.holding && controls.justActivated('store_piece')) home.store();
            home.resetting(controls.active('put_back') || controls.justActivated('put_back'), seconds);   // (a tap between two steps counts)
            if (home.holding) {
                const way = controls.direction('turn'), round = controls.justActivated('turn_right') - controls.justActivated('turn_left');
                if (way.some(Boolean)) home.turn(way); else if (round) home.turnBy(round);
            }
            if (!fallen.active && !home.holding) {
                if (controls.justActivated('sneak')) moves.sneak();
                if (controls.justActivated('flit')) moves.flit(x || y ? Math.atan2(y, x) : person.entity.rotation);
                if (controls.justActivated('booster')) moves.booster();
                if (controls.justActivated('swap_weapon')) swapWeapon();
            }
            const aim = home.holding ? home.facing : weapons.aimDirection(), aiming = aim.some(Boolean);
            // Dancing: DANCE (Y) opens and shuts the picker, U dances the next move. Walking, aiming or a strike ends a
            // dance: she dances where she stands.
            if (controls.justActivated('dance') && !home.holding) dances.open();
            if (controls.justActivated('dance_next')) {
                const list = dances.moves, at = list.findIndex(move => move.id === dances.of(person));
                dances.start(person, list[(at + 1) % list.length].id);
            }
            if (!fallen.active) talkBubbles();
            if (dances.of(person) && (x || y || aiming || weapons.attacking || fallen.active)) dances.stop(person);
            home.walk([x, y]);
            const motor = person.entity.motor;
            // a sprint while she is moving and neither aiming nor striking: Shift, or the move stick held at its rim
            moves.sprint((x || y) && !fallen.active && !home.holding && !aiming && !weapons.attacking && (controls.active('run') || (onWheel && sticks?.sprinting())));
            const fast = moves.sprinting ? 1 : onWheel ? TOUCH_PACE : 1;
            motor.setMovement(footing.move([x, y], player.value('slide', 0), seconds), { speed: player.value('speed', WALK) * fast * moves.pace() * home.pace * (weapons.attacking ? ATTACK_WALK : 1), face_movement: !aiming, turn_speed: person.turn_speed });
            if (aiming) motor.lookInDirection(aim, { turn_speed: home.step ? 14 : 60 });
            else if (motor.facing) motor.clearFacing();
            person.updateState();
            const also = controls.justActivated('interact_also') && !busy && !home.holding && !drive.driving && (takeWay(true) || (lamp_key === 'X' && workLamp()));
            if (controls.justActivated('interact') && !busy && !home.holding && !also) {
                const station = cabinets.nearby();
                if (dock.kind === 'execute' && weapons.execute()) { /* (taken from behind) */ }
                else if (waysHere()) takeWay();
                else if (lamp_key === 'E') workLamp();
                else if (station) cabinets.use(station);
                else if (!drive.driving && talkTo()) { /* (a conversation) */ }
                else if (drive.approach()) { /* (to a car's door) */ }
                else if (sit_word ? !takeSeat() : true) loot.search();
            }
            if (controls.justActivated('zoom_in')) setZoom(zoom + 1);
            if (controls.justActivated('zoom_out')) setZoom(zoom - 1);
        },
        // An exit's doorway may open onto the map's edge: the walker stays on the map.
        afterPhysics(context, seconds) {
            updateAction();
            waves.update(seconds);
            // The camera leads a moving car and draws back a little at speed; on foot it is hers again. A scene's camera is the scene's.
            if (story.holdsControls) { following = null; return; }
            const car = drive.car, view = drive.view();
            if (car) camera.follow(car, { offset: view.lead, smoothing: .12, snap: false });
            else if (following !== person.entity) camera.follow(person.entity, { smoothing: .12, snap: false });
            following = car ?? person.entity;
            const out = landmarks.update(seconds, (car ?? person.entity).position), easing = out !== landmarkZoom; landmarkZoom = out;
            if ((car || view.zoom < .9999 || out < 1 || easing) && Math.abs(camera.getView().zoom - ZOOMS[zoom] * view.zoom * out) > 1e-4 && !ui.isOpen('phone.neume')) camera.setView({ zoom: ZOOMS[zoom] * view.zoom * out });
            const level = context.engine.active_level, size = level?.definition?.size; if (!size) return;
            const body = car ?? person.entity, [x, y] = body.position, r = car ? 120 : 12, cx = Math.min(Math.max(x, r), size[0] - r), cy = Math.min(Math.max(y, r), size[1] - r);
            // (still getting out of a car, she cannot be moved yet: the next step sees to it)
            if ((cx !== x || cy !== y) && !physics.getAttachmentState(body)) physics.updateBody(body, { position: [cx, cy] });
        }
    });
    // The phone leaves the world running, so a scene may start while it is out: it goes away for one.
    ui.on('open', ({ screen }) => { if (screen === 'scene' && ui.isOpen('phone')) ui.close('phone'); });
    // The dressing room's stage is the world: while NEU.ME is open (it pauses the game itself) the camera comes in on the walker and
    // stands her in the middle of the largest stretch of screen the phone leaves free; closing it gives the view back.
    const HER_SIZE = 40;   // world units across her, shoulders and hair, as the top-down view shows her
    ui.on('open', ({ screen }) => {
        if (screen !== 'phone.neume') return;
        const frame = ui.root?.querySelector('[data-ui="phone.neume"] [data-ui-item="frame"]'); if (!frame) return;
        const { width: W, height: H } = camera.viewport, l = frame.offsetLeft, t = frame.offsetTop, r = l + frame.offsetWidth, b = t + frame.offsetHeight;
        const [x0, y0, x1, y1] = [[0, 0, l, H], [r, 0, W, H], [0, 0, W, t], [0, b, W, H]].sort((p, q) => (q[2] - q[0]) * (q[3] - q[1]) - (p[2] - p[0]) * (p[3] - p[1]))[0];
        const k = Math.max(ZOOMS[zoom], Math.min(6, Math.min(x1 - x0, y1 - y0) * .45 / HER_SIZE));
        const [px, py] = person.entity.position, sx = (x0 + x1) / 2, sy = (y0 + y1) / 2;
        camera.setView({ position: [px - (sx - W / 2) / k, py - (sy - H / 2) / k], zoom: k });
    });
    ui.on('close', ({ screen }) => { if (screen === 'phone.neume') camera.setView({ zoom: ZOOMS[zoom] }); });
    const setZoom = k => { zoom = Math.max(0, Math.min(ZOOMS.length - 1, k)); camera.setView({ zoom: ZOOMS[zoom] }); hud.zoomed(ZOOMS[zoom]); if (ui.getValue('options.zoom') !== ZOOMS[zoom]) ui.setValue('options.zoom', ZOOMS[zoom]); };

    // A backend that cannot start (no WebGL 2) leaves the old one drawing: its canvas goes back on the page.
    async function switchRenderer(id) { const old = document.getElementById('view'); try { await render.setRenderer(id); } catch (error) { document.getElementById('view').replaceWith(old); throw error; } fit(); return render.renderer_id; }

    let busy = null, following = null;
    const go = async (target, snapshot = null, way = null) => {   // (`way`: the second way out of the door she stands at)
        // (a load picked while she is still boarding a lift calls the ride off and goes ahead)
        if (busy && target && boards.cancel()) await busy;
        if (busy) return busy;
        busy = (async () => {
            const exit = target ? null : way ? { ...way, through: [] } : engine.active_level?.exitAt?.(person.entity) ?? null;
            if (exit?.through.length) { hud.exit(null); if (!await boards.board(exit)) return false; }
            hud.fade(true); await new Promise(r => setTimeout(r, 180));
            try {
                if (target) await engine.loadLevel(target, { travellers: [person.entity.entity_id] });
                else if (exit) { const from = engine.active_level.level_id; await travel.travel(exit.target, { arrive: exit.arrive }); if (exit.through.length) boards.arrived(from); }
                else await travel.travel();
                if (snapshot) saves.restore(snapshot);
                landmarks.reset(); landmarkZoom = 1; camera.setView({ position: person.entity.position, zoom: ZOOMS[zoom] });
                return true;
            } catch (error) { hud.error(error); return false; }
            finally { hud.fade(false); }
        })();
        try { return await busy; } finally { busy = null; }
    };

    hud.setup({
        maps, zoom_now: ZOOMS[zoom],
        pick: id => go(id),
        take: () => takeWay(),
        takeAlso: () => takeWay(true),
        setTime: hhmm => engine.time.setTime({ time: hhmm }),
        setSpeed: k => { engine.time.setSpeed(k); ui.setValue('options.time_speed', k); },
        setWeather: (state, intensity) => { engine.weather.set(state, intensity); ui.setValue('options.weather', state); },
        zoom: d => setZoom(zoom + d),
        clock: () => engine.time.text(),
        weather: () => ({ state: engine.weather.state, intensity: engine.weather.intensity }),
        where: () => person.entity.position,
        renderer: async id => { const now = await switchRenderer(id); ui.setValue('options.renderer', now); return now; }
    });
    const start = decodeURIComponent(location.hash.slice(1)) || new URLSearchParams(location.search).get('map') || registry.getResource('player:start').map;   // (#sdc or ?map=sdc opens on that map; else where a new game wakes)
    await go(maps.some(m => m.id === start) ? start : maps[0].id);
    ui.open('hud');
    sticks = mountPreviewSticks(ui, controls, weapons, { flit: angle => !drive.driving && !home.holding && !fallen.active && !boards.active && moves.flit(angle) });
    globalThis.previewWheel = mountEmoteWheel(ui, controls, { wheel: registry.getResource('speech:wheel'), emotes: talk.settings.emotes, dances, person,
        pick: (of, id) => of === 'emotes' ? makeFace(id) : fallen.active || makeDance(id), faces: () => ui.getValue('options.bubbles') !== 'off' });
    if (!new URLSearchParams(location.search).has('nomenu')) ui.open('main');   // (?nomenu goes straight to walking)
    engine.start();
    return engine;
}

/** The page's localStorage, or memory where the page may not keep any (a private window, a file page that refuses it). */
function pageStorage() {
    try { const probe = '__dfab_probe__'; localStorage.setItem(probe, '1'); localStorage.removeItem(probe); return webStorage(localStorage); }
    catch { return memoryStorage(); }
}
