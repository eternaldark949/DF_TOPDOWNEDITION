// The engine file with all four levels plugged in, run with no game present.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../game-engine.mjs';
import { gameLevel } from '../lobby/runtime/game-level.mjs';
import { createEngineRegistry } from '../directory/index.mjs';

const runtime = options => new gameEngine({ schedule_frame:null, ...options });
class Room extends gameLevel {
    enter(context, prepared) {
        this.context=context;this.options=prepared;
        this.wall=context.createEntity({kind:'static',position:[200,0],collision_shape:{shape_type:'box',dimensions:[10,100]}});
    }
}
async function ready(options) { const e=runtime(options);e.registerLevel('one',Room).registerLevel('two',Room);await e.loadLevel('one');return e; }

test('new runtime exposes canonical native APIs and prevents any other owner stepping its world',async()=>{
 const e=await ready(),world=e.basement.physics;
 assert.equal(e.basement.physics,world);assert.equal(e.basement.elements,world.elements);assert.equal(e.directory.assets,world.elements.asset_library);
 assert.equal(e.basement.motion,world.motion);assert.equal(e.basement.traffic,world.traffic);assert.ok([e.basement,e.directory,e.penthouse,e.game].every(Object.isFrozen));
 assert.throws(()=>{e.basement={};},TypeError);assert.throws(()=>world.updateState(),/owning runtime/);
 assert.equal(e.updateState(),false);e.start();assert.equal(e.updateState(),true);assert.equal(world.simulation_tick,1);
 assert.throws(()=>e.basement.elements.world.updateState(),/owning runtime/);assert.equal(world.simulation_tick,1);e.dispose();
});

test('levels share one world/grid and preserve session entity body identity and native motion',async()=>{
 const e=await ready(),world=e.basement.physics,grid=world.spatial_grid,old=e.active_level.wall;
 const player=e.createEntity({kind:'character',position:[0,0]},{lifetime:'session'}),body=player.body;
 const raw=world.elements.createEntity({ kind: 'prop', position:[500,500]}); // Native factories also default to the active level's lifetime.
 e.start();player.motor.setMovement([1,0]);e.updateState();const pose=player.position,tick=world.simulation_tick;
 await e.loadLevel('two',{tag:'next'});
 assert.equal(e.basement.physics,world);assert.equal(world.spatial_grid,grid);assert.equal(player.body,body);assert.deepEqual(player.position,pose);
 assert.equal(world.simulation_tick,tick);assert.ok(old.destroyed);assert.ok(raw.destroyed);assert.equal(world.getStatistics().entities,2);
 assert.equal(e.active_level.options.tag,'next');e.updateState();assert.ok(player.position[0]>pose[0]);
 e.unloadLevel();assert.equal(world.getStatistics().entities,1);assert.equal(e.active_level,null);e.dispose();assert.equal(world.getStatistics().bodies,0);
});

test('system hooks have deterministic registration order and exactly one physics step between policy and consequences',async()=>{
 const e=runtime(),trace=[];
 class Ordered extends gameLevel {
  beforePhysics(c){trace.push(`level:before:${c.basement.physics.simulation_tick}`);}
  afterPhysics(c){trace.push(`level:after:${c.basement.physics.simulation_tick}`);}
  render(c,a){trace.push(`level:render:${a}`);}
 }
 for(const id of ['input','combat'])e.registerSystem(id,{beforePhysics(c){trace.push(`${id}:before:${c.basement.physics.simulation_tick}`);},afterPhysics(c){trace.push(`${id}:after:${c.basement.physics.simulation_tick}`);},render(c,a){trace.push(`${id}:render:${a}`);}});
 e.registerLevel('ordered',Ordered);await e.loadLevel('ordered');e.start();e.updateState();e.render(.5);
 assert.deepEqual(trace,['input:before:0','combat:before:0','level:before:0','level:after:1','input:after:1','combat:after:1','level:render:0.5','input:render:0.5','combat:render:0.5']);e.dispose();
});

test('pause tokens compose, paused rendering uses current pose, and rendering never advances physics',async()=>{
 const e=await ready();let blend;e.registerSystem('view',{render(c,a){blend=a;c.basement.elements.getEntities().forEach(entity=>entity.getRenderState(a));}});
 e.start();const releaseMenu=e.pause('menu'),releaseMap=e.pause('map'),before=e.basement.physics.savePhysicsState();
 assert.equal(e.updateState(),false);e.render(.2);assert.equal(blend,1);assert.deepEqual(e.basement.physics.savePhysicsState(),before);
 releaseMenu();assert.equal(e.paused,true);releaseMap();releaseMap();assert.equal(e.paused,false);e.updateState();assert.equal(e.basement.physics.simulation_tick,1);e.dispose();
});

test('asynchronous preparation leaves the current scene live and failure preserves actual bodies',async()=>{
 const e=await ready();let rejectPreparation;
 class Failed extends gameLevel {prepare(context){assert.deepEqual(Object.keys(context),['assets']);return new Promise((resolve,reject)=>{rejectPreparation=reject;});}}
 e.registerLevel('failed',Failed);const old=e.active_level,body=old.wall.body,load=e.loadLevel('failed');
 await assert.rejects(e.loadLevel('two'),/already in progress/);e.start();e.updateState();assert.equal(e.active_level,old);
 rejectPreparation(Error('asset missing'));await assert.rejects(load,/Failed to load/);assert.equal(e.active_level,old);assert.equal(e.basement.physics.fetchBody(body.body_id),body);assert.equal(e.phase,'idle');e.dispose();
});

test('failed entry cleans partial entities and retired contexts, without inventing a fallback world',async()=>{
 const e=await ready();const player=e.createEntity({kind:'character'},{lifetime:'session'});let stale;
 class Broken extends gameLevel {enter(c){stale=c;c.createEntity({kind:'prop'});c.defer(()=>{});throw Error('failed enter');}}
 e.registerLevel('broken',Broken);await assert.rejects(e.loadLevel('broken'),/Failed to load/);
 assert.equal(e.active_level,null);assert.equal(e.basement.physics.getStatistics().entities,1);assert.equal(e.basement.elements.fetchEntity(player.entity_id),player);
 assert.throws(()=>stale.createEntity({}),/retired/);await e.loadLevel('two');assert.equal(e.basement.physics.getStatistics().entities,2);e.dispose();
});

test('level-owned subscriptions, pending event-time spawns and cleanup callbacks retire at transition',async()=>{
 const e=await ready();let calls=0,cleaned=0;
 const c=e.active_level.context;c.on('contactBegin',()=>{calls++;e.basement.elements.createEntity({ kind: 'prop', position:[1000,1000]});});c.defer(()=>{cleaned++;});
 c.createEntity({kind:'prop',position:[0,0]});c.createEntity({kind:'prop',position:[0,0]});e.start();e.updateState();assert.ok(calls>0);
 await e.loadLevel('two');assert.equal(cleaned,1);assert.equal(e.basement.physics.getStatistics().entities,1);
 const atTransition=calls;e.createEntity({kind:'prop',position:[0,0]});e.createEntity({kind:'prop',position:[0,0]});e.updateState();assert.equal(calls,atTransition);
 assert.throws(()=>c.on('contactBegin',()=>{}),/retired/);e.dispose();
});

test('physics callbacks may request a transition but cannot replace a level or recurse into simulation mid-step',async()=>{
 const e=await ready();let load;
 const c=e.active_level.context;c.createEntity({kind:'prop'});c.createEntity({kind:'prop'});
 c.on('contactBegin',()=>{if(load)return;assert.throws(()=>e.unloadLevel(),/boundary/);assert.throws(()=>e.updateState(),/boundary/);load=e.loadLevel('two');assert.equal(e.active_level.level_id,'one');});
 e.start();e.updateState();assert.equal(e.active_level.level_id,'one');await load;assert.equal(e.active_level.level_id,'two');assert.equal(e.basement.physics.simulation_tick,1);e.dispose();
});

test('cleanup failures still retire every body, subscription and system and dispose remains terminal',async()=>{
 const e=await ready();let detached=0;const c=e.active_level.context;c.defer(()=>{throw Error('cleanup failed');});
 e.registerSystem('bad',{detach(){detached++;throw Error('detach failed');}});e.registerSystem('good',{detach(){detached++;}});
 assert.throws(()=>e.dispose(),/disposal failed/);assert.equal(detached,2);assert.equal(e.destroyed,true);assert.equal(e.phase,'disposed');assert.equal(e.basement.physics.getStatistics().bodies,0);
 assert.throws(()=>e.start(),/disposed/);assert.throws(()=>c.createEntity({}),/disposed/);
});

test('disposal while assets prepare cannot resurrect a level or its world',async()=>{
 const e=await ready();let resolvePreparation,discarded=0;
 class Slow extends gameLevel {prepare(){return new Promise(resolve=>{resolvePreparation=resolve;});}disposePrepared(){discarded++;}}
 e.registerLevel('slow',Slow);const pending=e.loadLevel('slow');e.dispose();resolvePreparation({});await assert.rejects(pending,/Failed to load/);
 assert.equal(e.active_level,null);assert.equal(e.phase,'disposed');assert.equal(e.basement.physics.getStatistics().bodies,0);assert.equal(discarded,1);
});

test('one scheduled loop survives stop/restart without stale callbacks stealing the next frame',async()=>{
 let next=0;const scheduled=new Map(),cancelled=[];
 const e=await ready({schedule_frame:callback=>{scheduled.set(++next,callback);return next;},cancel_frame:id=>{cancelled.push(id);}});
 assert.equal(e.start(),true);assert.equal(e.start(),false);assert.equal(next,1);const stale=scheduled.get(1);e.stop();e.start();assert.equal(next,2);
 stale();assert.equal(next,2);scheduled.get(2)();assert.equal(next,3);e.stop();assert.deepEqual(cancelled,[1,3]);e.dispose();
});

test('runtime composition contains no mixins, legacy fallbacks, local collision solver or second index',()=>{
 const source=readFileSync(new URL('../game-engine.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/engineMixin|Object\.defineProperties|CollisionSystem|collisionWorld|PlayerEntity|new spatialGrid|new Spatial/);
 assert.equal([...source.matchAll(/new physicsSystem\(/g)].length,1);
});
test('asynchronous lifecycle hooks reject before executing and render-time entity creation stops the loop',async()=>{
 const e=await ready();let ran=false;
 assert.throws(()=>e.registerSystem('async',{async attach(){ran=true;}}),/Failed to attach/);assert.equal(ran,false);assert.equal(e.phase,'idle');
 e.registerSystem('bad-render',{render(c){c.createEntity({kind:'prop'});}});e.start();
 assert.throws(()=>e.render(),/Render hooks/);assert.equal(e.running,false);assert.equal(e.basement.physics.getStatistics().entities,1);e.dispose();
});

test('the runtime owns one input service and input edges are visible to every policy system exactly once',async()=>{
 const e=await ready({controls:{keymap:{use:['e']}}}),seen=[];e.registerSystem('reader-a',{beforePhysics(c){seen.push(['a',c.basement.controls.justActivated('use')]);}});
 e.registerSystem('reader-b',{afterPhysics(c){seen.push(['b',c.basement.controls.justActivated('use')]);}});e.start();e.basement.controls.setInput('keyboard','e',true);e.updateState();e.updateState();
 assert.deepEqual(seen,[['a',true],['b',true],['a',false],['b',false]]);assert.equal(e.basement.controls.active('use'),true);e.dispose();assert.equal(e.basement.controls.disposed,true);
});

test('pause, resume and level changes cannot carry a held action into a new gameplay context',async()=>{
 const e=await ready({controls:{keymap:{fire:['space']}}});e.start();e.basement.controls.setInput('keyboard','space',true);
 const resume=e.pause('menu');assert.equal(e.basement.controls.active('fire'),false);resume();e.updateState();assert.equal(e.basement.controls.active('fire'),false);
 e.basement.controls.setInput('keyboard','space',false);e.basement.controls.setInput('keyboard','space',true);assert.equal(e.basement.controls.active('fire'),true);
 await e.loadLevel('two');assert.equal(e.basement.controls.active('fire'),false);assert.equal(e.basement.controls.readQueue('fire'),false);e.dispose();
});

test('render hooks receive a neutral frame, camera follows the same player, and drawing cannot advance physics',async()=>{
 const e=await ready(),player=e.createEntity({kind:'character'},{lifetime:'session'});e.basement.camera.follow(player);
 let frameRef;e.registerSystem('appearance',{render(c,blend,frame){frameRef=frame;assert.equal(typeof frame.getContext,'undefined');frame.submit({type:'shape',position:player.getRenderState(blend).position,geometry:{type:'ellipse',radii:[12,12]},material:{fill:'#fff'}});}});
 e.start();player.motor.setMovement([1,0]);e.updateState();assert.deepEqual(e.basement.camera.getView().position,player.position);
 const before=e.basement.physics.savePhysicsState();e.render(.5);e.render(.5);assert.deepEqual(e.basement.physics.savePhysicsState(),before);assert.equal(e.basement.render.getFrameSnapshot().packet_count,1);assert.throws(()=>frameRef.submit({type:'custom'}),/open/);e.dispose();assert.equal(e.basement.render.disposed,true);
});

test('failed render producers abort partial frames and stop the loop without invoking a backend',async()=>{
 const e=await ready();e.registerSystem('broken',{render(c,a,frame){frame.submit({type:'shape',geometry:{type:'rect',size:[1,1]}});throw Error('bad producer');}});e.start();assert.throws(()=>e.render(),/bad producer/);
 assert.equal(e.phase,'idle');assert.equal(e.running,false);assert.equal(e.basement.render.getStatistics().packets,0);e.removeSystem('broken');e.start();assert.doesNotThrow(()=>e.render());e.dispose();
});


test('engine alone: map levels with exits, an auto exit, and travellers carried to the way back', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const { travelSystem } = await import('../lobby/runtime/travel-system.mjs');
    const maps = {
        hall: { map_id: 'hall', size: [400, 300], boundary: { thickness: 20 }, spawn: [200, 150], triggers: [{ x: 360, y: 100, w: 40, h: 100, role: 'exit', data: { target: 'yard', auto: true } }] },
        yard: { map_id: 'yard', size: [300, 300], boundary: { thickness: 20 }, spawn: [150, 150], triggers: [{ x: 0, y: 120, w: 30, h: 60, role: 'exit', data: { target: 'hall', label: 'Back in' } }] }
    };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = runtime(); e.registerLevel('hall', Place).registerLevel('yard', Place);
    let walker, dog;
    e.registerSystem('party', { attach(c) { walker = c.createEntity({ kind: 'character', position: [200, 150], collision_shape: { shape_type: 'circle', radius: 8 } }, { lifetime: 'session' }); dog = c.createEntity({ kind: 'character', position: [180, 150], collision_shape: { shape_type: 'circle', radius: 6 } }, { lifetime: 'session' }); } });
    const travel = new travelSystem({ get_travellers: () => [walker, dog] }); e.registerSystem('travel', travel);
    await e.loadLevel('hall'); e.start();
    assert.deepEqual(e.active_level.getExits().map(x => [x.target, x.auto]), [['yard', true]]);
    e.basement.physics.updateBody(walker, { position: [380, 150] }); e.updateState();
    assert.equal(travel.traveling, true, 'an auto exit travels on contact');
    await new Promise(r => setTimeout(r, 0)); while (travel.traveling) await new Promise(r => setTimeout(r, 0));
    assert.equal(e.active_level.level_id, 'yard'); assert.equal(travel.previous_level, 'hall');
    assert.ok(walker.position[0] >= 40 && walker.position[0] <= 70 && Math.abs(walker.position[1] - 150) < 1, `the walker steps in from the west exit (${walker.position})`);
    assert.ok(!walker.destroyed && !dog.destroyed && dog.position[0] > 30, `and the dog arrives beside, out of the exit (${dog.position})`);
    e.updateState(); assert.equal(travel.exit, null);
    e.basement.physics.updateBody(walker, { position: [15, 150] }); e.updateState();
    assert.deepEqual(travel.exit, { target: 'hall', label: 'Back in', auto: false, available: true });
    const back = e.active_level.getExits()[0].entity; assert.equal(back.get('occupied'), true, 'someone stands on it: its marker\'s look switches');
    e.basement.physics.updateBody(walker, { position: [150, 150] }); e.updateState(); assert.equal(back.get('occupied'), false, 'and back when they step off');
    e.basement.physics.updateBody(walker, { position: [15, 150] }); e.updateState();
    await travel.travel(); assert.equal(e.active_level.level_id, 'hall');
    assert.ok(walker.position[0] < 360 && walker.position[0] > 300, `back in the hall beside its east exit (${walker.position})`);
    e.dispose();
});

test('a traveller arriving in a streamed map stands at the exit leading back, however far it lies from the spawn', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const { travelSystem } = await import('../lobby/runtime/travel-system.mjs');
    const maps = {
        flat: { map_id: 'flat', size: [400, 300], spawn: [200, 150], triggers: [{ x: 360, y: 100, w: 40, h: 100, role: 'exit', data: { target: 'city' } }] },
        // a door in a building's front, mid-map: the building stands on its north side, the street to its south
        city: { map_id: 'city', size: [6000, 6000], regions: { size: 512 }, spawn: [300, 300], walls: [{ x: 5300, y: 3800, w: 260, h: 180 }], triggers: [{ x: 5400, y: 3980, w: 60, h: 28, role: 'exit', data: { target: 'flat', label: 'Home' } }] }
    };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = runtime(); e.registerLevel('flat', Place).registerLevel('city', Place);
    let walker; e.registerSystem('party', { attach(c) { walker = c.createEntity({ kind: 'character', position: [200, 150], collision_shape: { shape_type: 'circle', radius: 8 } }, { lifetime: 'session' }); } });
    const travel = new travelSystem({ get_travellers: () => [walker] }); e.registerSystem('travel', travel);
    const heard = []; travel.onExitChanged(exit => heard.push(exit?.target ?? null));
    await e.loadLevel('flat'); e.start(); e.basement.physics.updateBody(walker, { position: [380, 150] }); e.updateState();
    await travel.travel(); assert.equal(e.active_level.level_id, 'city');
    assert.deepEqual(heard, ['city', null], 'leaving the map tells the listeners the exit is gone (a prompt for it goes)');
    assert.ok(Math.abs(walker.position[0] - 5430) < 1 && walker.position[1] > 4008 && walker.position[1] < 4100, `the walker steps out of the far door into the street, away from the building, not at the spawn (${walker.position})`);
    e.dispose();
});

test('an exit that names where it arrives lands the traveller there, on a map with no way back', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const { travelSystem } = await import('../lobby/runtime/travel-system.mjs');
    const maps = {
        arena: { map_id: 'arena', size: [400, 300], spawn: [200, 150], triggers: [{ x: 360, y: 100, w: 40, h: 100, role: 'exit', data: { target: 'city', arrive: [4800, 2100, 0] } }] },
        city: { map_id: 'city', size: [6000, 6000], regions: { size: 512 }, spawn: [300, 300] }
    };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = runtime(); e.registerLevel('arena', Place).registerLevel('city', Place);
    let walker; e.registerSystem('party', { attach(c) { walker = c.createEntity({ kind: 'character', position: [200, 150], collision_shape: { shape_type: 'circle', radius: 8 } }, { lifetime: 'session' }); } });
    const travel = new travelSystem({ get_travellers: () => [walker] }); e.registerSystem('travel', travel);
    await e.loadLevel('arena'); e.start(); e.basement.physics.updateBody(walker, { position: [380, 150] }); e.updateState();
    assert.deepEqual(travel.exit.arrive, { position: [4800, 2100], rotation: 0 });
    await travel.travel(); assert.equal(e.active_level.level_id, 'city');
    assert.deepEqual(walker.position.map(Math.round), [4800, 2100], 'at the exit\'s arrival, not the spawn');
    assert.equal(walker.rotation, 0);
    e.dispose();
});

test('a map level whose switches turn the light grid on bakes it on entry and re-bakes round a glowing mover after physics', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const glow = { library_id: 'glow', resources: { underglow: { kind: 'drawing', steps: [{ shape: 'ellipse', radius_x: 20, radius_y: 10, fill: '#33ccff', emits: { reach: 80 } }] } } };
    const street = { map_id: 'street', size: [1024, 512], regions: { size: 512 }, switches: { light_grid: true }, light_grid: { cell: 32 },
        floors: [{ shape: 'rectangle', x: 100, y: 100, width: 60, height: 8, fill: '#ff3399', emits: { reach: 100 } }], walls: [{ x: 90, y: 112, w: 80, h: 10 }] };
    class Street extends mapLevel { mapDefinition() { return { definition: street }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [glow] }), schedule_frame: null }); e.registerLevel('street', Street);
    await e.loadLevel('street');
    const grid = e.active_level.light_grid;
    assert.ok(grid, 'the switch made the light grid'); assert.equal(grid.pending, 0, 'baked whole behind the level change');
    assert.ok(grid.sample(130, 80)[0] > .3 && grid.sample(130, 140)[0] < grid.sample(130, 80)[0] * .25, 'lit on the sign\'s side of the wall');
    const car = e.basement.physics.createEntity({ kind: 'vehicle', position: [700, 300], collision_shape: { shape_type: 'circle', radius: 10 }, assets: { drawing: 'glow:underglow' } });
    e.start(); e.updateState(1 / 60);
    for (let k = 0; k < 10 && grid.pending; k++) e.updateState(1 / 60);
    assert.ok(grid.sample(700, 300)[2] > .3, 'the moving car lights the ground under it');
    assert.equal(grid.liveLights().length, 1);
    const other = e.basement.physics.createEntity({ kind: 'vehicle', position: [950, 450], collision_shape: { shape_type: 'circle', radius: 10 }, assets: { drawing: 'glow:underglow' } });
    e.updateState(1 / 60); assert.equal(grid.liveLights().length, 2, 'each glowing mover is its own (by its entity id)');
    e.basement.physics.updateBody(car, { position: [300, 300] }); e.updateState(1 / 60);
    for (let k = 0; k < 10 && grid.pending; k++) e.updateState(1 / 60);   // (a step bakes within its budget, the rest on the next steps)
    assert.ok(grid.sample(300, 300)[2] > .3 && grid.sample(700, 300)[2] < .01, 'and its light moves with it');
    e.dispose();
});

test('a map level with a height view sets the camera\'s eye on entry and clears it on leaving', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const maps = { tall: { map_id: 'tall', size: [256, 256], height_view: { eye: 280, lean: 1.5 } }, flat: { map_id: 'flat', size: [256, 256] } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null }); e.registerLevel('tall', Place); e.registerLevel('flat', Place);
    await e.loadLevel('tall'); assert.deepEqual(e.basement.render.getHeightView(), { eye: 280, lean: 1.5 });
    await e.loadLevel('flat'); assert.equal(e.basement.render.getHeightView(), null);
    e.dispose();
});

test('every map is graded by the level\'s base grade, as its own `grade` tunes it, under what the game lays over it', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const maps = { plain: { map_id: 'plain', size: [256, 256] }, tuned: { map_id: 'tuned', size: [256, 256], grade: { grade: { exposure: 1 }, vignette: false } }, bare: { map_id: 'bare', size: [256, 256], grade: false } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } baseGrade() { return 'look:base'; } }
    const look = { library_id: 'look', resources: { base: { kind: 'effects', default: true, effects: [{ type: 'grade', curve: 1 }, { type: 'vignette' }] } } };
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [look] }), schedule_frame: null }), render = e.basement.render; for (const id of Object.keys(maps)) e.registerLevel(id, Place);
    const frame = () => render.getEffects().frame.map(x => x.type);
    await e.loadLevel('plain'); render.setEffects([{ type: 'grain' }], { slot: 'sight' }); assert.deepEqual(frame(), ['grade', 'vignette', 'grain']);
    await e.loadLevel('tuned'); assert.deepEqual(frame(), ['grade', 'grain'], 'its place under the rest is kept'); assert.equal(render.getEffects().frame[0].exposure, 1); assert.equal(render.getEffects().frame[0].curve, 1);
    await e.loadLevel('bare'); assert.deepEqual(frame(), ['grain']);
});

test('a map level keeps its night and its particle systems, and puts the night\'s effects on the frame only while it is night', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const night = { tint: 'rgba(24, 0, 78, 0.72)', effects: [{ type: 'grade', tint: '#d0a0ff', tint_amount: 0.5 }], glare: { reach: 58 } };
    const rain = { density: 20, height: [30, 30], velocity: [[0, 0], [0, 0], [-60, -60]], look: { shape: 'streak' } };
    const maps = { city: { map_id: 'city', size: [256, 256], night, particles: [{ system: rain, area: 'view' }] }, room: { map_id: 'room', size: [256, 256] } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null }); e.registerLevel('city', Place); e.registerLevel('room', Place);
    const effects = () => { const frame = e.basement.render.beginFrame(); const out = frame.getEffects(); e.basement.render.abortFrame(); return out; };
    const city = await e.loadLevel('city'), context = e.levels?.context ?? { basement: e.basement };
    assert.equal(city.night.glare.reach, 58); assert.equal(city.night.scale, 0.5, 'the defaults filled in');
    const physics = e.basement.physics; assert.equal(physics.readParticleSystems().length, 1, 'its rain is made');
    e.start(); for (let i = 0; i < 30; i++) e.updateState(); const drops = physics.readParticleSystems()[0], view = e.basement.camera.getVisibleBounds({ margin: 96 });
    assert.ok(drops.count > 0 && [...drops.x.slice(0, drops.count)].every(x => x >= view.left && x <= view.right), 'it falls where the camera looks');
    assert.deepEqual(effects(), [], 'by day the frame is plain');
    assert.equal(city.setNight(context, true), true); assert.equal(effects()[0].type, 'grade', 'at night it takes the night\'s effects');
    assert.equal(city.setNight(context, false), false); assert.deepEqual(effects(), []);
    city.setNight(context, true); const room = await e.loadLevel('room'); assert.deepEqual(effects(), [], 'leaving takes them off'); assert.equal(physics.readParticleSystems().length, 0, 'and removes its particles');
    assert.equal(room.setNight(context, true), false, 'a map with no night stays off'); assert.equal(room.night, null);
    e.dispose();
});

test('a game\'s sight eases a map\'s own look out from under its own: its grade, day and night effects by setLookScale, the slots in their order', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const city = { map_id: 'city', size: [256, 256], grade: [{ type: 'grade', contrast: 2 }], night: { effects: [{ type: 'vignette', strength: 0.6 }] }, day: { effects: [{ type: 'bloom', strength: 0.4 }] } };
    class Place extends mapLevel { mapDefinition() { return { definition: city }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null }); e.registerLevel('city', Place);
    const level = await e.loadLevel('city'), context = { basement: e.basement, lobby: e.lobby }, render = e.basement.render, frame = () => render.getEffects().frame;
    render.setEffects([{ type: 'grain' }], { slot: 'sight' }); level.setNight(context, true);
    const own = frame(); assert.deepEqual(own.map(x => x.type), ['grade', 'vignette', 'bloom', 'grain'], 'a night that comes on under a sight stays under it');
    level.setLookScale(context, .5);
    const half = Object.fromEntries(frame().map(x => [x.type, x])); assert.equal(half.grade.contrast, 1.5); assert.equal(half.vignette.strength, .3); assert.equal(half.bloom.strength, .2);
    level.setLookScale(context, 0); assert.deepEqual(frame().map(x => x.type), ['grain'], 'only the sight\'s');
    level.setNight(context, false); level.setNight(context, true); assert.deepEqual(frame().map(x => x.type), ['grain'], 'and stays so as the night comes and goes');
    level.setLookScale(context, 1); assert.deepEqual(frame(), own, 'back as it was, in the same order');
    assert.throws(() => level.setLookScale(context, 2), /0 to 1/);
    e.dispose();
});

test('the loop draws a map\'s night and particles from its data: covers in drawLooks, layered particles, then drawNight and the rest', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const night = { tint: 'rgba(24, 0, 78, 0.72)', scale: 0.4, glare: { reach: 40 }, covers: 30 };
    const rain = { density: 20, height: [30, 30], velocity: [[0, 0], [0, 0], [-60, -60]], look: { shape: 'streak' } };
    const city = { map_id: 'city', size: [256, 256], height_view: { eye: 300 }, night, particles: [{ system: rain, area: 'view' }] };
    class Place extends mapLevel { mapDefinition() { return { definition: city }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, render: { create_surface: () => ({}) } }); e.registerLevel('city', Place);
    const render = e.basement.render; await render.setRenderer('recording');
    const calls = []; for (const name of ['drawLooks', 'drawNight', 'drawParticles']) { const own = render[name].bind(render); render[name] = (...args) => { calls.push([name, args[name === 'drawLooks' ? 1 : 0], args[0]?.layered]); return own(...args); }; }
    const level = await e.loadLevel('city'), context = { basement: e.basement };
    e.start(); e.updateState(); calls.length = 0; e.render(1);
    assert.deepEqual(calls.map(c => c[0]), ['drawLooks', 'drawParticles', 'drawParticles'], 'by day: the looks and the particles, no night');
    assert.deepEqual(calls.slice(1).map(c => c[2]), [true, false], 'particles with a look layer first (tyre spray under the cars), the rest over everything');
    assert.deepEqual(calls[0][1], { time: e.lobby.played, beat: null, glass: calls[0][1].glass }, 'the seconds played, for pulsing looks, and the music\'s beat (none playing)'); assert.ok(e.lobby.played > 0);
    level.setNight(context, true); calls.length = 0; e.render(1);
    assert.deepEqual(calls.map(c => c[0]), ['drawLooks', 'drawParticles', 'drawNight', 'drawParticles'], 'at night: layered particles before the night, so its pass doesn\'t put them over the cars, the rest after');
    assert.deepEqual([calls[1][2], calls[3][2]], [true, false]);
    assert.deepEqual(calls[0][1], { time: e.lobby.played, beat: null, glass: { left: e.weather.covers().cover, falling: e.weather.amounts() }, covers: 30 }, 'the looks keep the night\'s covers'); assert.equal(calls[2][1].tint, night.tint); assert.equal(calls[2][1].scale, 0.4); assert.equal(calls[2][1].glare.reach, 40);
    assert.equal(calls[2][1].amount, 1);
    level.night_scale = .3; calls.length = 0; e.render(1);
    assert.ok(Math.abs(calls[2][1].amount - .3) < 1e-9, 'a game\'s sight thins the dark (night vision)');
    e.dispose();
});

test('a map with the lighting switch is lamp-lit: its night always on, its lamps stopped by its walls, its rooms thinning the dark', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const room = { map_id: 'room', size: [400, 300], switches: { lighting: true }, night: { tint: 'rgba(22, 10, 48, 0.8)' },
        walls: [{ x: 200, y: -400, w: 10, h: 1100 }], lights: [{ position: [100, 150], radius: 300, color: '#ffcc88', glow: 0.1, shadows: 'static' }],
        rooms: { parlour: { x: 0, y: 0, w: 200, h: 300, fill: 0.4 }, porch: { x: 210, y: 0, w: 190, h: 300, type: 'outdoor' } } };
    class Place extends mapLevel { mapDefinition() { return { definition: room }; } }
    const plain = { map_id: 'plain', size: [256, 256] };
    class Plain extends mapLevel { mapDefinition() { return { definition: plain }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, render: { create_surface: () => ({}) } });
    e.registerLevel('room', Place); e.registerLevel('plain', Plain); const render = e.basement.render; await render.setRenderer('recording');
    const drawn = []; const own = render.drawNight.bind(render); render.drawNight = options => { drawn.push(options); return own(options); };
    const level = await e.loadLevel('room');
    assert.equal(level.night_on, true, 'no clock needed: the night is on from entry'); assert.equal(render.light_shadows, true, 'and lamps cast shadows');
    e.start(); e.updateState(); e.render(1);
    const { profiler } = e.basement;
    profiler.configure({ enabled: true });
    profiler.frame(() => e.render(1));
    const { operations } = profiler.history()[0];
    for (const part of ['night', 'rooms', 'occlusion', 'layer', 'live_lights', 'surface_lights', 'submission']) {
        assert.ok(operations['rendering.level.' + part], part);
    }
    const levelTime = Object.entries(operations).reduce((sum, [id, row]) =>
        sum + (id === 'rendering.level' || id.startsWith('rendering.level.') ? row.self_ms : 0), 0);
    assert.ok(Math.abs(levelTime + operations['rendering.lighting'].total_ms - operations['rendering.level'].total_ms) < 1e-6);
    const night = drawn.at(-1); assert.equal(night.amount, 1, 'at full strength'); assert.equal(night.tint, room.night.tint);
    assert.deepEqual(night.areas.map(a => a.cut), [0.5, 1], 'the parlour down to its fill (1 - .4/.8), the porch open to a sky with no clock');
    render.beginFrame(); const [lamp] = render.visibleLights(); render.abortFrame();
    assert.ok(lamp.polygon?.length >= 3, 'the lamp has a shadow polygon'); assert.ok(Math.max(...lamp.polygon.map(p => p[0])) <= 200.001, 'stopped at the wall');
    render.beginFrame(); const [again] = render.visibleLights(); render.abortFrame(); assert.equal(again.polygon, lamp.polygon, 'kept, the same array, while nothing changes');
    level.map.rooms.setFlag('parlour', 'lights_off', true); e.render(1); assert.deepEqual(drawn.at(-1).areas.map(a => a.cut), [1], 'its lights off, the parlour keeps the whole dark');
    await e.loadLevel('plain'); assert.equal(render.light_shadows, false, 'leaving turns the shadows off');
    const without = { ...room, night: undefined }; class Bare extends mapLevel { mapDefinition() { return { definition: without }; } }
    e.registerLevel('bare', Bare); const bare = await e.loadLevel('bare'); assert.equal(bare.night.tint, 'rgba(10,8,30,.86)', 'no night record: the engine\'s');
    e.dispose();
});

test('the loop steps the world clock with the game, and a map with the day_night switch lays its night from the clock\'s darkness', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const phases = [{ name: 'day', from: '07:00', dark: 0 }, { name: 'dusk', from: '17:00', dark: 0 }, { name: 'evening', from: '19:00', dark: 0.5 }, { name: 'night', from: '21:00', dark: 1 }, { name: 'dawn', from: '05:00', dark: 1 }];
    const city = { map_id: 'city', size: [256, 256], night: { tint: 'rgba(24, 0, 78, 0.72)', effects: [{ type: 'grade', tint: '#d0a0ff', tint_amount: 0.5 }] }, switches: { day_night: true } };
    class Place extends mapLevel { mapDefinition() { return { definition: city }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, render: { create_surface: () => ({}) }, time: { start: { time: '16:00' }, speed: 3600, phases, windows: { street_lights: [['18:00', '06:00']] } } });
    e.registerLevel('city', Place); const render = e.basement.render; await render.setRenderer('recording');
    assert.equal(e.time, e.lobby.time); assert.equal(e.time.text(), '16:00');
    const amounts = []; const own = render.drawNight.bind(render); render.drawNight = options => { amounts.push(options.amount); return own(options); };
    const level = await e.loadLevel('city'), step = e.basement.physics.config.fixed_step;
    assert.equal(level.night_on, false, 'by day its night is off'); assert.equal(render.lightGroupOn('street_lights'), false, 'the lamps are off by day');
    e.start(); const hour = Math.round(1 / step);
    for (let i = 0; i < hour * 3.5; i++) e.updateState();
    assert.equal(e.time.text(), '19:30'); assert.ok(e.time.is('evening')); assert.equal(level.night_on, true, 'the evening turns it on'); assert.ok(render.lightGroupOn('street_lights'), 'and the lamps in their window');
    e.render(1); assert.ok(Math.abs(amounts.at(-1) - 0.625) < 0.01, 'laid at the clock\'s darkness');
    assert.ok(Math.abs(render.getEffects().frame[0].tint_amount - 0.3125) < 0.01, 'and its effects come in with it');
    const resume = e.pause('menu'); for (let i = 0; i < hour; i++) e.updateState(); assert.equal(e.time.text(), '19:30', 'the clock pauses with the game'); resume();
    e.time.setTime({ time: '23:00' }); e.updateState(); e.render(1); assert.ok(amounts.at(-1) > 0.99, 'the full night');
    e.time.setTime({ time: '12:00' }); e.updateState(); assert.equal(level.night_on, false, 'and the day takes it off'); assert.deepEqual(render.getEffects().frame, []);
    e.time.setTime({ time: '06:30' }); e.updateState(); assert.equal(level.night_on, true, 'the dawn is still dark'); assert.equal(render.lightGroupOn('street_lights'), false, 'but the lamps are out');
    await e.unloadLevel?.(); assert.ok(render.lightGroupOn('street_lights'), 'leaving puts every group back on');
    e.dispose();
    assert.throws(() => new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, time: { sped: 2 } }), /unknown field sped/);
});

test('a map\'s day effects are laid as strongly as its night is not, and leave with it', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const phases = [{ name: 'day', from: '07:00', dark: 0 }, { name: 'evening', from: '19:00', dark: 0.5 }, { name: 'night', from: '21:00', dark: 1 }, { name: 'dawn', from: '05:00', dark: 1 }];
    const day = { effects: [{ type: 'grade', exposure: 1 }] }, maps = { city: { map_id: 'city', size: [256, 256], day, night: {}, switches: { day_night: true } }, yard: { map_id: 'yard', size: [256, 256], day }, plain: { map_id: 'plain', size: [256, 256] } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, render: { create_surface: () => ({}) }, time: { start: { time: '10:00' }, speed: 0, phases } });
    for (const id of Object.keys(maps)) e.registerLevel(id, Place); const render = e.basement.render, exposure = () => render.getEffects().frame[0]?.exposure;
    await e.loadLevel('city'); e.start(); e.time.setTime({ time: '07:00' }); e.updateState(); assert.equal(exposure(), 1, 'whole by day');
    e.time.setTime({ time: '20:00' }); e.updateState(); assert.ok(Math.abs(exposure() - (1 - e.time.darkness)) < 0.02, 'going out as the night comes in');
    e.time.setTime({ time: '23:00' }); e.updateState(); assert.deepEqual(render.getEffects().frame, [], 'gone at night, at no cost');
    const level = e.active_level, tint = level.night.tint; level.setLook({ basement: e.basement, lobby: e.lobby }, { day: { effects: [{ type: 'grade', exposure: 0.5 }] }, night: { tint: 'rgba(9,9,9,0.5)' }, dark: 0 });
    assert.equal(exposure(), 0.5, 'a tuned day, shown as at noon whatever the clock says'); assert.equal(level.night_on, false); assert.equal(level.night.tint, 'rgba(9,9,9,0.5)');
    e.updateState(); assert.equal(level.night_on, false, 'and it holds'); level.setLook({ basement: e.basement, lobby: e.lobby }); assert.equal(level.night_on, true, 'its own look by the clock again'); assert.equal(level.night.tint, tint); assert.deepEqual(render.getEffects().frame, []);
    await e.loadLevel('yard'); assert.equal(exposure(), 1, 'a map with no clock switch keeps its day whole');
    await e.loadLevel('plain'); assert.deepEqual(render.getEffects().frame, [], 'leaving clears it'); e.dispose();
});

test('a room\'s walls take their sky colours from the clock: the day\'s, the night\'s, and mixed between', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const phases = [{ name: 'day', from: '07:00', dark: 0 }, { name: 'dusk', from: '17:00', dark: 0 }, { name: 'evening', from: '19:00', dark: 0.5 }, { name: 'night', from: '21:00', dark: 1 }, { name: 'dawn', from: '05:00', dark: 1 }];
    const room = { map_id: 'room', size: [256, 256], walls: [{ x: 0, y: 0, w: 256, h: 8 }], wall_look: { material: 'x:plaster', height: 100, values: { sky: '#ffffff', frame: '#102030' }, night_values: { sky: '#000000' } } };
    class Place extends mapLevel { mapDefinition() { return { definition: room }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, time: { start: { time: '12:00' }, phases } });
    e.registerLevel('room', Place); const level = await e.loadLevel('room'); e.start();
    const values = time => { e.time.setTime({ time }); e.updateState(); return level.map.entities('wall')[0].get('look').values; };
    assert.deepEqual(values('12:00'), { sky: 'rgba(255,255,255,1)', frame: '#102030' }, 'the day\'s, the rest as it is');
    assert.equal(values('23:00').sky, 'rgba(0,0,0,1)'); assert.match(values('19:00').sky, /^rgba\((1[0-9]{2}|[1-9][0-9]),/, 'between them at dusk');
    const kept = values('23:00'); e.updateState(); assert.equal(level.map.entities('wall')[0].get('look').values, kept, 'set again only as the sky moves');
    e.dispose();
});

test('the loop steps the world weather, and a map with the weather switch takes its particle systems, fading as it changes', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const rain = { density: 20, height: [30, 30], velocity: [[0, 0], [0, 0], [-60, -60]], look: { shape: 'streak' } }, snow = { rate: 50, height: [30, 30], velocity: [[0, 0], [0, 0], [-10, -10]], look: { shape: 'dot' } };
    const weather = { states: { clear: {}, rain: { particles: [{ system: rain, area: 'view' }] }, snow: { particles: [{ system: snow, area: 'view' }] } }, start: { state: 'rain', intensity: 'heavy' }, fade: 1 };
    const maps = { street: { map_id: 'street', size: [256, 256], switches: { weather: true } }, room: { map_id: 'room', size: [256, 256] } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, weather });
    e.registerLevel('street', Place); e.registerLevel('room', Place); assert.equal(e.weather, e.lobby.weather);
    await e.loadLevel('street'); const physics = e.basement.physics, rates = () => physics.readParticleSystems().map(s => [s.look.shape, s.count]);
    e.start(); for (let i = 0; i < 30; i++) e.updateState();
    let [r, n] = rates(); assert.ok(r[1] > 0 && n[1] === 0, 'it rains, no snow');
    e.weather.set('snow', 'normal'); const step = e.basement.physics.config.fixed_step; for (let i = 0; i < Math.round(2 / step); i++) e.updateState();
    assert.deepEqual(e.weather.amounts(), { clear: 0, rain: 0, snow: 1 }); [r, n] = rates(); assert.ok(n[1] > 0, 'the snow came in');
    const paused = e.pause('menu'); e.weather.set('rain'); for (let i = 0; i < 60; i++) e.updateState(); assert.equal(e.weather.amount('snow'), 1, 'the weather pauses with the game'); paused();
    await e.loadLevel('room'); assert.equal(physics.readParticleSystems().length, 0, 'a map without the switch has no weather');
    e.dispose();
    assert.throws(() => new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, weather: { start: { state: 'hail' } } }), /start/);
});

const toys = { library_id: 'toys', resources: {
    lamp: { kind: 'drawing', steps: [{ shape: 'glow', radius: 60, color: '#ffd27f' }, { shape: 'circle', radius: 10, material: 'brass', solid: true }, { shape: 'rectangle', x: -2, y: 10, width: 4, height: 30, material: 'brass', solid: true }] },
    brass: { kind: 'material', fill: '#b5a642' } },
    templates: { lamp: { kind: 'prop', assets: { drawing: 'lamp' }, bounds: 'circle' } } };
test('the engine makes objects with level lifetime and the loop draws their looks every frame', async () => {
    const engine = new gameEngine({ asset_library: createEngineRegistry({ libraries: [toys] }), schedule_frame: null });
    let made = null;
    engine.registerLevel('yard', class extends gameLevel { enter(context) { made = context.engine.createObject('toys:lamp', [0, 0]); } });
    await engine.loadLevel('yard'); engine.updateState(1 / 60);
    assert.equal(engine.render(1), true);
    assert.equal(engine.basement.render.getStatistics().packets, 3, 'the glow, the head and the post');
    await engine.unloadLevel(); assert.equal(made.destroyed, true, 'level objects leave with their level');
});

test('the engine registers its backends and switches between them with one call', async () => {
    const made = [];
    const engine = new gameEngine({ render: { create_surface: id => { const surface = { id }; made.push(surface); return surface; } } });
    const render = engine.basement.render;
    assert.deepEqual(render.listRenderers(), ['canvas', 'webgl', 'recording']);
    await render.setRenderer('recording');
    assert.equal(render.getRenderer(), 'recording');
    assert.deepEqual(made.map(surface => surface.id), ['recording']);
});

test('a click on an entity reaches it: pointerHit, and pointerEnter and pointerLeave as the mouse moves', async () => {
    const window = new EventTarget(), document = new EventTarget(); document.hidden = false;
    const emit = (type, p) => { const e = new Event(type, { cancelable: true }); Object.assign(e, p); window.dispatchEvent(e); };
    const engine = await ready({ controls: { event_target: window, document, keymap: { select: ['mouseLeft'] } }, camera: { position: [0, 0], viewport: { width: 100, height: 100 } } });
    const { elements, controls } = engine.basement;
    const crate = elements.createEntity({ kind: 'static', name: 'crate', position: [0, 0], collision_shape: { shape_type: 'box', dimensions: [20, 20] } });
    engine.start(); engine.updateState();
    const heard = []; for (const type of ['pointerHit', 'pointerEnter', 'pointerLeave']) crate.on(type, event => heard.push(type + (event.action ? `:${event.action}` : '')));
    emit('mousemove', { clientX: 50, clientY: 50 }); controls.updateState();
    assert.equal(controls.hit().entity, crate, 'the middle of the screen is the camera position');
    emit('mousedown', { button: 0, clientX: 50, clientY: 50 }); emit('mouseup', { button: 0, clientX: 50, clientY: 50 });
    emit('mousemove', { clientX: 5, clientY: 5 }); controls.updateState();
    engine.updateState();
    assert.deepEqual(heard, ['pointerEnter', 'pointerHit:select', 'pointerLeave']);
    engine.dispose();
});

test('the UI runs in the input phase while paused: a pausing screen opens from a gameplay action, stops play and gives the controls back', async () => {
    const e = runtime({ controls: { keymap: { pause: ['Escape'] }, event_target: null, document: null }, ui: false });
    e.registerLevel('room', class extends gameLevel {}); await e.loadLevel('room'); e.start();
    e.ui.define({ name: 'pause', modal: true, pauses_game: true, controls: 'menu', open_with: 'pause', items: [{ id: 'resume', type: 'button', text: 'Resume', on_click: { close: 'pause' } }] });
    const controls = e.basement.controls, key = k => { controls.setInput('keyboard', k, true); controls.setInput('keyboard', k, false); };
    key('Escape'); e.updateState();
    assert.deepEqual([e.ui.stack, e.paused, e.pause_reasons, controls.input_context], [['pause'], true, ['ui:pause'], 'menu']);
    assert.equal(e.updateState(), false, 'the world does not step while the menu pauses it');
    key('Enter'); e.updateState();
    assert.deepEqual([e.ui.stack, e.paused, controls.input_context], [[], false, 'gameplay']);
    e.dispose();
});

test('a map level plays its audio: the listener\'s room\'s reverb, its music through the doors, muffled sounds and footsteps from the floor', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const tone = { kind: 'sound', steps: [{ shape: 'tone', wave: 'sine', from: 440, amp: .1, decay: .1 }] };
    const library = { library_id: 'snd', resources: { step: tone, heel: tone, bang: tone, room: { kind: 'reverb', decay: .5, predelay: 6, damp: 6000, wet: .14 }, tile: { kind: 'reverb', decay: 1.1, predelay: 4, damp: 9000, wet: .26 },
        feet: { kind: 'footsteps', floors: { wood: { sound: 'snd:step' }, carpet: { sound: 'snd:step', soft: .5 } }, shoes: { heels: 'snd:heel' }, shoe: 'heels' } } };
    const place = { map_id: 'flat', size: [400, 200], rooms: { lounge: { x: 0, y: 0, w: 200, h: 200 }, bath: { x: 200, y: 0, w: 200, h: 200 } },
        audio: { reverb: 'snd:room', rooms: { bath: { reverb: 'snd:tile' } }, footsteps: 'snd:feet', floor: 'wood', floors: [{ x: 0, y: 0, w: 50, h: 50, floor: 'carpet' }], music: [{ track: 'song', room: 'bath', volume: .5 }] } };
    class Place extends mapLevel { mapDefinition() { return { definition: place }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [library] }), schedule_frame: null });
    e.registerLevel('flat', Place);
    const walker = e.createEntity({ kind: 'character', position: [100, 100] }, { lifetime: 'session' });
    await e.loadLevel('flat');
    const audio = e.audio, backend = audio.backend;
    assert.equal(backend.room.decay, .5, 'in the lounge: the map\'s reverb');
    const song = backend.log.find(entry => entry.op === 'music');
    assert.equal(song.track, 'song'); assert.ok(song.level > 0 && song.level < .5 && song.cutoff < 2000, 'the bath\'s music, heard through a shut wall');
    audio.playSound('snd:bang', { at: [300, 100] });
    assert.ok(backend.played().at(-1).cutoff < 1000, 'a bang in the bath is muffled from the lounge');
    e.start(); e.basement.physics._emit('animationMarker', { body: walker.body, name: 'footstep_l' }); e.updateState();   // (events reach their listeners with the step)
    assert.deepEqual(backend.played().slice(-2).map(p => p.volume > 0), [true, true], 'a step: the wood and the heel on it');
    const steps = backend.played().length;   // (a walk and the pace over it both mark the foot: one sound)
    for (const layer of ['base', 'pace']) e.basement.physics._emit('animationMarker', { body: walker.body, name: 'footstep_r', layer }); e.updateState();
    assert.equal(backend.played().length, steps + 2, 'one step, however many clips mark it'); for (let i = 0; i < 6; i++) e.updateState();
    walker.set('shoes', 'heels'); walker.moveTo([20, 20]); e.updateState();
    const before = backend.log.length;
    e.basement.physics._emit('animationMarker', { body: walker.body, name: 'footstep_l' }); e.updateState();
    const [floor, heel] = backend.played(before); assert.ok(Math.abs(heel.volume / floor.volume - .5) < 1e-9, 'carpet lets half the heel through');
    walker.moveTo([300, 100]); e.updateState();
    assert.equal(backend.room.decay, 1.1, 'into the bath: its tiles\' reverb');
    e.dispose();
});

test('rain is heard indoors through the windows: near the glass, not past a shut wall, all of it out on the porch, and on a roof that drums', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const hum = { kind: 'hum', voices: [{ wave: 'pink', ratio: 1, amp: 1 }] }, library = { library_id: 'snd', resources: { out: hum, low: hum, tap: { kind: 'sound', steps: [{ shape: 'tone', wave: 'sine', from: 900, amp: .1, decay: .05 }] } } };
    const weather = { states: { clear: {}, rain: { sound: { hum: 'snd:out', indoors: { hum: 'snd:low', far: .4, reach: 300, drops: [{ sound: 'snd:tap', rate: 20 }] } } } }, start: { state: 'rain', intensity: 'normal' }, fade: 0 };
    const maps = { house: { map_id: 'house', size: [1000, 600], rooms: { porch: { x: 0, y: 0, w: 1000, h: 90, type: 'outdoor' }, den: { x: 0, y: 100, w: 600, h: 500 }, cellar: { x: 610, y: 100, w: 390, h: 500 } },
        wall_look: { panels: { window: { width: 100, height: 60, at: 20, fill: '#113', drops: {} } } }, wall_panels: [{ x: 100, y: 92, w: 100, h: 6, panels: ['window'] }] },
        van: { map_id: 'van', size: [200, 200], audio: { roof: .8 } }, vault: { map_id: 'vault', size: [200, 200] } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [library] }), schedule_frame: null, weather });
    for (const id of Object.keys(maps)) e.registerLevel(id, Place);
    const walker = e.createEntity({ kind: 'character', position: [150, 130] }, { lifetime: 'session' }); await e.loadLevel('house'); e.start();
    const go = at => { walker.moveTo(at); const from = e.audio.backend.log.length; for (let i = 0; i < 120; i++) e.updateState(); const [w] = e.active_level.weather_sounds; return { out: !!w.sound?.playing, inside: !!w.inside?.playing, taps: e.audio.backend.played(from).length }; };
    const near = go([150, 130]); assert.deepEqual([near.out, near.inside], [false, true]); assert.ok(near.taps > 2, `${near.taps} taps at the window`);
    assert.deepEqual(go([550, 580]), { out: false, inside: true, taps: 0 }, 'across the room: the bed, no taps');
    assert.deepEqual(go([800, 300]), { out: false, inside: false, taps: 0 }, 'past a shut wall');
    const porch = go([500, 40]); assert.deepEqual([porch.out, porch.inside], [true, false], 'out on the porch');
    walker.moveTo([100, 100]); await e.loadLevel('van'); assert.deepEqual(go([100, 100]), { out: false, inside: true, taps: 0 }, 'on the van\'s roof');
    await e.loadLevel('vault'); assert.deepEqual(go([100, 100]), { out: false, inside: false, taps: 0 }, 'no window, no roof: quiet');
    assert.equal(e.audio.held, 0, 'nothing left held'); e.dispose();
});

test('an indoor map\'s outdoor room takes the weather: on it alone from indoors, on all in view with the roof on', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const rain = { kind: 'particle_system', capacity: 4000, density: 40, height: [100, 101], velocity: [[0, 0], [0, 0], [-1000, -1000]], life: [1, 1], land: 'die' };
    const weather = { states: { clear: {}, rain: { particles: [{ system: rain, area: 'view', margin: 0 }] } }, start: { state: 'rain', intensity: 'normal' }, fade: 0 };
    const rooms = { porch: { x: 20, y: 20, w: 560, h: 180, type: 'outdoor' }, den: { x: 20, y: 210, w: 560, h: 370 } }, maps = { house: { map_id: 'house', size: [600, 600], rooms }, hut: { map_id: 'hut', size: [600, 600], rooms: { den: rooms.den } } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [] }), schedule_frame: null, weather, camera: { position: [300, 300], viewport: { width: 1000, height: 1000 } } }); for (const id of Object.keys(maps)) e.registerLevel(id, Place);
    const walker = e.createEntity({ kind: 'character', position: [300, 400] }, { lifetime: 'session' }); await e.loadLevel('house'); e.start();
    const drops = at => { walker.moveTo(at); for (let i = 0; i < 240; i++) e.updateState(); const [s] = e.basement.physics.readParticleSystems(); return Array.from({ length: s.count }, (_, i) => [s.x[i], s.y[i]]); };
    const inside = drops([300, 400]); assert.ok(inside.length > 10, `${inside.length}`); assert.ok(inside.every(([x, y]) => x >= 20 && x <= 580 && y >= 20 && y <= 200), 'on the porch alone'); assert.equal(e.active_level.room_state.roof, 0);
    const out = drops([300, 100]); assert.equal(e.active_level.room_state.roof, 1); assert.ok(out.some(([, y]) => y > 250), 'on the roof too');
    await e.loadLevel('hut'); assert.equal(e.basement.physics.readParticleSystems().length, 0, 'no sky, no rain'); e.dispose();
});

test('a map\'s sliding doors sound as they open and shut: clear from either room, muffled past a shut one, silent when no type is named', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const tone = from => ({ kind: 'sound', steps: [{ shape: 'tone', wave: 'sine', from, amp: .1, decay: .1 }] });
    const library = { library_id: 'snd', resources: { open: tone(440), shut: tone(220) } };
    const place = { map_id: 'flat', size: [600, 200], rooms: { a: { x: 0, y: 0, w: 200, h: 200 }, b: { x: 200, y: 0, w: 200, h: 200 }, c: { x: 400, y: 0, w: 200, h: 200 } },
        doors: [{ x: 196, y: 80, w: 8, h: 40, orientation: 'V', type: 'sliding', rooms: ['a', 'b'] }, { x: 396, y: 80, w: 8, h: 40, orientation: 'V', rooms: ['b', 'c'] }],
        audio: { doors: { sliding: { open: 'snd:open', shut: 'snd:shut' } } } };
    class Place extends mapLevel { mapDefinition() { return { definition: place }; } mapFocuses() { return [walker.position]; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [library] }), schedule_frame: null });
    e.registerLevel('flat', Place);
    const walker = e.createEntity({ kind: 'character', position: [40, 100] }, { lifetime: 'session' });
    await e.loadLevel('flat'); e.start(); e.updateState();
    const backend = e.audio.backend, sounds = from => backend.played(from).map(p => [p.sound.steps[0].from, p.cutoff > 10000]);
    assert.deepEqual(sounds(0), [], 'nobody near: still and silent');
    walker.moveTo([150, 100]); e.updateState();
    assert.deepEqual(sounds(0), [[440, true]], 'it opens once, clear');
    let n = backend.log.length; e.updateState(); assert.deepEqual(sounds(n), [], 'and stays open in silence');
    walker.moveTo([40, 100]); e.updateState(); assert.deepEqual(sounds(n), [[220, true]], 'and shuts');
    n = backend.log.length; walker.moveTo([390, 100]); e.updateState(); assert.deepEqual(sounds(n), [], 'a plain door here names no sound');
    walker.moveTo([500, 100]); for (let i = 0; i < 60; i++) e.updateState();
    const other = e.createEntity({ kind: 'character', position: [150, 100] }); e.updateState();
    assert.deepEqual(sounds(n), [[440, false]], 'from the room past a shut door it is muffled');
    other.moveTo([40, 100]); e.dispose();
});

test('a map\'s hinged doors sound as they are pushed open and as they fall home, not as they rebound', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const tone = from => ({ kind: 'sound', steps: [{ shape: 'tone', wave: 'sine', from, amp: .1, decay: .1 }] });
    const place = { map_id: 'flat', size: [400, 200], doors: [{ x: 196, y: 60, w: 8, h: 70, orientation: 'V', type: 'hinged' }], audio: { doors: { hinged: { open: 'snd:open', shut: 'snd:shut' } } } };
    class Place extends mapLevel { mapDefinition() { return { definition: place }; } mapFocuses() { return [[40, 100]]; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [{ library_id: 'snd', resources: { open: tone(440), shut: tone(220) } }] }), schedule_frame: null });
    e.registerLevel('flat', Place); await e.loadLevel('flat'); e.start();
    const steps = n => { for (let i = 0; i < n; i++) e.updateState(); }, heard = () => e.audio.backend.played(0).map(p => p.sound.steps[0].from);
    const leaf = e.levels?.active?.map?.entity('door_0') ?? e.basement.physics.elements.getEntities().find(b => b.data?.authored_id === 'door_0');
    steps(30); assert.deepEqual(heard(), [], 'still and silent');
    leaf.updateBody({ rotation: 1.4 }); steps(300);
    assert.deepEqual(heard(), [440, 220], 'pushed open, then home once: its rebound says nothing');
    leaf.updateBody({ rotation: -1.2 }); steps(300);
    assert.deepEqual(heard(), [440, 220, 440, 220], 'and again the other way');
    leaf.updateBody({ rotation: .15 }); steps(300);
    assert.deepEqual(heard().slice(4), [440], 'a nudge creaks but has no weight to shut with');
    e.dispose();
});

test('a map with the weather switch sounds like its weather, one hum held while the state lasts, silent under a pause and gone on leaving', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    const sky = { library_id: 'sky', resources: { bed: { kind: 'hum', voices: [{ wave: 'pink', ratio: 1, amp: .5 }] }, drop: { kind: 'sound', steps: [{ shape: 'tone', wave: 'sine', from: 900, amp: .1, decay: .05 }] } } };
    const weather = { states: { clear: {}, rain: { sound: { hum: 'sky:bed', drops: [{ sound: 'sky:drop', rate: 10, scatter: 50 }] } } }, start: { state: 'rain' }, fade: 1 };
    const maps = { street: { map_id: 'street', size: [256, 256], switches: { weather: true } }, room: { map_id: 'room', size: [256, 256] } };
    class Place extends mapLevel { mapDefinition() { return { definition: maps[this.level_id] }; } mapFocuses() { return [[128, 128]]; } }
    const e = new gameEngine({ asset_library: createEngineRegistry({ libraries: [sky] }), schedule_frame: null, weather }), out = e.audio.backend;
    e.registerLevel('street', Place); e.registerLevel('room', Place); await e.loadLevel('street'); e.start();
    const run = seconds => { for (let i = 0; i < seconds / e.basement.physics.config.fixed_step; i++) e.updateState(); };
    run(3); assert.equal(out.holding().length, 1); assert.ok(out.holding()[0].level > 0); assert.ok(out.log.some(l => l.op === 'play'), 'drops land');
    const resume = e.pause('menu'); run(.1); assert.equal(out.holding()[0].level, 0, 'silent under a pause'); resume();
    e.weather.set('clear'); run(2); assert.equal(out.holding().length, 0, 'gone in the clear');
    e.weather.set('rain'); run(2); assert.equal(out.holding().length, 1);
    await e.loadLevel('room'); run(.5); assert.equal(out.holding().length, 0, 'a map without the switch hears none');
    e.dispose();
});

test('the engine keeps its world clock and weather in every save, and a new game puts back how they began', () => {
    const e = runtime({ time: { start: { time: '08:00' } }, weather: { states: { clear: {}, rain: {} } } });
    assert.equal(e.saves, e.basement.saves);
    assert.deepEqual(e.saves.sections, ['world.clock', 'world.weather', 'story.flags']);
    e.time.setTime({ time: '22:30' }); e.weather.set('rain', undefined, { fade: 0 });
    e.saves.save('one');
    e.saves.newGame(); assert.equal(e.time.text(), '08:00'); assert.equal(e.weather.state, 'clear');
    e.saves.load('one'); assert.equal(e.time.text(), '22:30'); assert.equal(e.weather.state, 'rain');
    e.dispose();
});

test('the engine plays scenes before the systems each step, and keeps the story\'s flags in every save', async () => {
    const e = await ready(), order = [];
    assert.equal(e.scenes, e.basement.scenes);
    e.scenes.defineVerb('mark', () => { order.push('scene'); });
    e.scenes.define('first', { steps: [{ mark: true }, { set: { met: true } }] });
    e.registerSystem('probe', { beforePhysics() { order.push('system'); } });
    e.scenes.play('first'); e.start(); e.updateState();
    assert.deepEqual(order.slice(0, 2), ['scene', 'system']);
    assert.equal(e.scenes.flags.get('met'), true);
    e.saves.save('one'); e.saves.newGame(); assert.equal(e.scenes.flags.count, 0);
    e.saves.load('one'); assert.equal(e.scenes.flags.get('met'), true);
    e.dispose();
});

test('slow motion eases in, holds, eases back out on real time, stands still while paused, and can be ended early',async()=>{
 const e=await ready(),scale=ms=>e.lobby.clock.jacks.timeScale(ms);
 assert.equal(e.time_scale,1);
 const end=e.slowTime(.25,{seconds:1,ramp_in:.1,ramp_out:.5});
 assert.ok(Math.abs(scale(50)-.625)<1e-9,'half way in');
 assert.ok(Math.abs(scale(50)-.25)<1e-9);assert.equal(e.time_scale,.25);
 const resume=e.pause('menu');scale(5000);assert.equal(e.time_scale,.25,'paused: no real time passes');resume();
 scale(950);assert.ok(Math.abs(e.time_scale-.25)<1e-9,'held for its second');
 scale(300);assert.ok(Math.abs(e.time_scale-.625)<1e-9,'half way back out, on an S-curve');
 scale(250);assert.equal(e.time_scale,1);
 const stop=e.slowTime(.5);scale(16);assert.equal(e.time_scale,.5);stop(0);scale(16);assert.equal(e.time_scale,1,'ended at once');
 const breath=e.slowTime(.35,{slot:'breath'}),beat=e.slowTime(.25,{seconds:1});scale(16);assert.equal(e.time_scale,.25,'the slowest of the slots');
 beat(0);scale(16);assert.equal(e.time_scale,.35,'the other slot holds');breath(0);scale(16);assert.equal(e.time_scale,1);
 assert.throws(()=>e.slowTime(0));assert.throws(()=>e.slowTime(.5,{seconds:-1}));
 void end;e.dispose();
});

test('Lobby samples accepted frames with individual system hooks and nested Basement work', async () => {
    const e = await ready({ clock: { STEP_BUDGET_MS: 0 }, profiler: { enabled: true } });
    const { profiler, physics } = e.basement;
    e.registerSystem('probe', { beforePhysics() {
        physics.navigation.findPath({ from: [0, 0], to: [10, 0], radius: 2 });
    } });
    e.start();
    const clock = e.lobby.clock;
    clock.accumulator = clock.loop_config.STEP_MS * 2;
    clock.runEngine();
    const [frame] = profiler.history();
    assert.equal(frame.operations['lobby.simulation'].count, 2);
    assert.equal(frame.operations['physics.step'].count, 2);
    assert.ok(frame.operations['physics.collisions'].count >= 2);
    assert.equal(frame.operations['systems.probe.beforePhysics'].count, 2);
    assert.equal(frame.operations['navigation.findPath'].count, 2);
    assert.equal(frame.operations['lobby.render'].count, 1);
    assert.equal(frame.operations['rendering.looks'].count, 1);
    clock.plugIn({ frameRateLimit: () => 30 });
    clock.next_draw_due = Infinity;
    clock.runEngine();
    assert.equal(profiler.history().length, 1);
    e.dispose();
});

test('a frame of several steps runs afterPhysics each step and afterSteps once, after them; a hand step runs both once', async () => {
    const e = await ready({ clock: { STEP_BUDGET_MS: 0 } }), seen = [];
    e.registerSystem('probe', { afterPhysics() { seen.push('step'); }, afterSteps(context, steps) { seen.push(`frame:${steps}`); } });
    e.start();
    const clock = e.lobby.clock;
    clock.accumulator = clock.loop_config.STEP_MS * 3.5;
    clock.runEngine();
    assert.deepEqual(seen, ['step', 'step', 'step', 'frame:3']);
    seen.length = 0; e.updateState();
    assert.deepEqual(seen, ['step', 'frame:1']);
    seen.length = 0; const resume = e.lobby.pause('test'); clock.accumulator = clock.loop_config.STEP_MS * 2.5; clock.runEngine(); resume();
    assert.deepEqual(seen, []);
});

test('exit colour fades independently of travel and reverses at the current mix', async () => {
    const { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    class Entry extends mapLevel {
        mapDefinition() {
            return { definition: { map_id: 'entry', size: [300, 300],
                markers: { exit: { fade_in: .25, fade_out: .4 } },
                triggers: [{ role: 'exit', x: 50, y: 50, w: 100, h: 60, data: { target: 'street' } }] } };
        }
    }
    const e = runtime();
    e.registerLevel('entry', Entry);
    await e.loadLevel('entry');
    const level = e.active_level, mat = level.getExits()[0].entity;
    const walker = e.basement.physics.createEntity({ kind: 'character', position: [100, 80] });
    const check = (inside, seconds, expected) => {
        e.basement.physics.updateBody(walker, { position: [100, inside ? 80 : 180] });
        level.followExits({ basement: e.basement }, seconds);
        const { marker_rest, marker_active } = mat.get('look').values;
        assert.equal(mat.get('occupied'), inside);
        assert.equal(marker_rest + marker_active, 1);
        assert.ok(Math.abs(marker_active - expected) < 1e-8);
        assert.equal(!!mat.get('marker_full'), expected === 1);
        assert.equal(!!mat.get('marker_lit'), expected > 0);
    };
    check(true, .125, .5);
    check(false, .1, .25);
    check(true, .1875, 1);
    check(false, .4, 0);
    check(true, .25, 1);
    check(false, .2, .5);
    check(false, .2, 0);
    e.dispose();
});

test('a map level shows its views onto other maps: drawn a share a frame, kept for the next visit, even half drawn', async () => {
    const street = { size: [2000, 1000], floors: [{ shape: 'rectangle', x: 0, y: 400, width: 2000, height: 200, fill: '#222' }], lights: [{ position: [1000, 500], radius: 200 }], night: { tint: 'rgba(10,8,30,0.7)' } };
    const flat = { size: [800, 400], switches: { lighting: true }, views: [{ map: 'street', from: [500, 300, 1000, 400], eye: [1000, 380], at: [400, 0], scale: .5, turn: 180, window: [100, -150, 600, 150] }] };
    const asked = [], { mapLevel } = await import('../lobby/runtime/map-level.mjs');
    class Place extends mapLevel {
        mapDefinition() { return { definition: this.level_id === 'flat' ? flat : street }; }
        viewDefinition(context, id) { asked.push(id); return { definition: street }; }
        viewBudget() { return .001; }
    }
    const e = runtime(); e.registerLevel('flat', Place).registerLevel('other', Place);
    await e.loadLevel('flat'); e.start();
    const first = e.active_level.views[0].view;
    assert.equal(first.ready, false, 'not drawn on entry'); e.updateState(); e.render(1);
    assert.ok(!e.basement.render.getFrameSnapshot().passes.flatMap(p => p.packets).some(p => p.type === 'picture'), 'nothing shown while it is drawn');
    await e.loadLevel('other'); await e.loadLevel('flat');
    assert.equal(e.active_level.views[0].view, first, 'the half-drawn view carries on'); assert.deepEqual(asked, ['street']);
    for (let i = 0; i < 400 && !first.ready; i++) e.updateState();
    assert.equal(first.ready, true);
    e.render(1);
    const [picture] = e.basement.render.getFrameSnapshot().passes.flatMap(p => p.packets).filter(p => p.type === 'picture' && p.picture.key.startsWith('map_view:'));
    assert.ok(picture && picture.layer === -100, 'drawn under the map\'s looks'); assert.ok(picture.opacity < 1, 'fading in');
    assert.ok(e.active_level.views[0].view.lights([400, 0]).length === 1);
    e.dispose();
});

test('the step rate changes between steps: the loop and the world keep to one step length, and nothing changes speed',async()=>{
 const e=await ready();e.start();const got=[];e.registerSystem('probe',{beforePhysics(c,seconds){got.push(seconds);}});
 assert.equal(e.step_rate,60);const own=e.lobby.clock.loop_config.STEP_MS;
 assert.equal(e.setStepRate(30),e);assert.equal(e.step_rate,30);
 assert.equal(e.basement.physics.config.fixed_step,1/30);assert.equal(e.lobby.clock.loop_config.STEP_MS,1/30*1000);
 e.updateState();assert.deepEqual(got,[1/30],'systems are handed the longer step');
 e.setStepRate(60);assert.equal(e.lobby.clock.loop_config.STEP_MS,own);
 for(const bad of [0,19,121,30.5,'30'])assert.throws(()=>e.setStepRate(bad),RangeError);assert.equal(e.step_rate,60);
 let refused;e.removeSystem('probe');e.registerSystem('inside',{beforePhysics(){try{e.setStepRate(30);}catch(error){refused=error;}}});e.updateState();
 assert.match(refused.message,/boundary/,'not from inside a step');e.dispose();
});
