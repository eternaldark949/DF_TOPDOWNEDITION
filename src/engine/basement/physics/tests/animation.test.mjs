// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import {physicsSystem,rigDefinition,rigPose,animationClip,animationController,measureGait,gaitStance,solveIk,ikGoal} from '../index.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const definition={rig_id:'arm',joints:[{name:'hand',parent:'root',position:[10,0]},{name:'root'}],anchors:{grip:{joint:'hand',position:[2,0]}}};
const clip={clip_id:'reach',duration:1,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[10,0]},{time:1,value:[20,0]}]}],markers:[{name:'contact',time:.5,data:{sound:'tap'}}]};
const advance=(c,n)=>{const events=[];for(let i=0;i<n;i++)events.push(...c.advance(.1));return events;};
test('hierarchies resolve unordered parents, scaling, rotation and named anchors without physical bodies',()=>{
    const d=new rigDefinition(definition),p=new rigPose(d);p.setJoint('root',{position:[3,4],rotation:Math.PI/2,scale:[2,1]});
    const hand=p.getJoint('hand'),grip=p.getAnchor('grip');near(hand.position[0],3);near(hand.position[1],24);near(grip.position[1],28);
    d.toJSON().joints[0].position[0]=999;hand.position[0]=999;near(p.getJoint('hand').position[0],3);
});
test('definition rejects duplicate, unknown and cyclic joints and anchors',()=>{
    for(const joints of [[{name:'a'},{name:'a'}],[{name:'a',parent:'b'}],[{name:'a',parent:'b'},{name:'b',parent:'a'}]])assert.throws(()=>new rigDefinition({joints}));
    assert.throws(()=>new rigDefinition({...definition,anchors:{bad:{joint:'missing'}}}));
});
test('pose writes are atomic and joint limits are enforced',()=>{
    const p=new rigPose({rig_id:'limited',joints:[{name:'root',limits:{min_rotation:-1,max_rotation:1}}]});p.setJoint('root',{rotation:2});near(p.getJoint('root').rotation,1);
    const saved=p.getSnapshot();assert.throws(()=>p.setPose({root:{position:[3,4]},missing:{position:[0,0]}}));assert.deepEqual(p.getSnapshot(),saved);
    const bad=structuredClone(saved);bad.locals.root.rotation=2;assert.throws(()=>p.load(bad));assert.deepEqual(p.getSnapshot(),saved);
});
test('keyframe sampling clamps, loops and interpolates rotations by the shortest arc',()=>{
    const c=new animationClip({...clip,loop:false});near(c.sample(.5).hand.position[0],15);near(c.sample(99).hand.position[0],20);
    const r=new animationClip({clip_id:'turn',duration:1,loop:false,tracks:[{joint:'root',channel:'rotation',keys:[{time:0,value:Math.PI-.1},{time:1,value:-Math.PI+.1}]}]});near(r.sample(.5).root.rotation,Math.PI);
    const loop=new animationClip(clip);near(loop.sample(1.25).hand.position[0],12.5);
    assert.throws(()=>new animationClip({...clip,tracks:[clip.tracks[0],clip.tracks[0]]}));
});
test('hold and smooth keyframes have deterministic samples',()=>{
    for(const [interpolation,expected] of [['hold',10],['smooth',11.5625]]){
        const packet=structuredClone(clip);packet.tracks[0].keys[0].interpolation=interpolation;near(new animationClip(packet).sample(.25).hand.position[0],expected);
    }
});
test('marker crossings emit once across loops and pause/seek do not replay events',()=>{
    const c=new animationController({definition,clips:[clip]});c.play('reach');assert.equal(advance(c,25).length,3);
    c.pause();const before=c.getSnapshot();assert.deepEqual(c.advance(.1),[]);assert.deepEqual(c.getSnapshot(),before);
    c.resume().seek(.5);assert.equal(c.advance(.1).length,0);c.seek(1.4);assert.equal(advance(c,2).length,1);
});
test('masks, additive layers, crossfades and procedural poses compose on the same clock',()=>{
    const c=new animationController({definition,clips:[clip,{clip_id:'offset',duration:1,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[2,0]}]}]}]});
    c.play('reach').seek(.5);c.play('offset',{layer:'upper',additive:true,mask:['hand']});near(c.getJoint('hand').position[0],17);
    c.setProceduralPose({root:{position:[3,4]}});near(c.getAnchor('grip').position[0],22);
    c.stop('upper');near(c.getJoint('hand').position[0],18);
    c.setProceduralPose({}).play('offset',{fade:.1});near(c.getJoint('hand').position[0],15);c.advance(.05);near(c.getJoint('hand').position[0],8.5);c.advance(.05);near(c.getJoint('hand').position[0],2);
});
test('distance synchronized clips use actual travel instead of wall clock time',()=>{
    const c=new animationController({definition,clips:[clip]});c.play('reach',{distance_per_cycle:100});advance(c,4);near(c.getJoint('hand').position[0],10);
    c.advance(.1,{distance:25});near(c.getJoint('hand').position[0],12.5);
});
test('world owns the animation clock and joints add no bodies or grid instances',()=>{
    const w=new physicsSystem(),body=w.createEntity({ kind: 'character' }),c=w.rigs.createRig(body,{definition,clips:[clip]});c.play('reach');
    assert.throws(()=>c.advance(.1),/owning world/);for(let i=0;i<6;i++)w.updateState();near(c.getJoint('hand').position[0],11);
    assert.equal(w.getStatistics().bodies,1);assert.equal(w.getStatistics().spatial.instances,1);
    const before=w.savePhysicsState();for(let i=0;i<100;i++)w.rigs.getPose(body,{blend:.5});assert.deepEqual(w.savePhysicsState(),before);
    near(w.rigs.getAnchor(body,'grip',{world_space:false,blend:0}).position[0],12+5/6);near(w.rigs.getAnchor(body,'grip',{world_space:false}).position[0],13);
});
test('native anchor mounts keep real identity, animate velocity, interpolate and combine mass',()=>{
    const w=new physicsSystem(),parent=w.createBody({mass:10,collision_mask:0}),child=w.createBody({mass:5,collision_mask:0}),c=w.rigs.createRig(parent,{definition,clips:[clip]});
    c.play('reach');w.attachBody(child,{parent_body:parent,rig_anchor:'grip',local_position:[1,0],combine_mass:true});const id=child.body_id;
    near(child.position[0],13);near(w.getMassProperties(parent).mass,15);const oldInertia=w.getMassProperties(parent).inertia;
    w.updateState(.1);near(child.position[0],14);near(child.linear_velocity[0],10);near(child.getRenderState(.5).position[0],13.5);
    assert.equal(child.body_id,id);assert.equal(w.getStatistics().bodies,2);assert.ok(w.getMassProperties(parent).inertia>oldInertia);
    assert.throws(()=>w.rigs.removeRig(parent),/Detach/);assert.throws(()=>w.attachBody(w.createBody(),{parent_body:parent,rig_anchor:'missing'}));
});
test('world snapshot restores playback and anchors and validates before replacing live bodies',()=>{
    const w=new physicsSystem(),parent=w.createBody({collision_mask:0}),child=w.createBody({collision_mask:0}),c=w.rigs.createRig(parent,{definition,clips:[clip]});c.play('reach');w.attachBody(child,{parent_body:parent,rig_anchor:'grip'});w.updateState(.1);
    const saved=w.savePhysicsState(),bad=structuredClone(saved);bad.rigs[0].animation.layers.base.clip_id='unknown';assert.throws(()=>w.loadPhysicsState(bad));assert.equal(w.fetchBody(parent.body_id),parent);assert.deepEqual(w.savePhysicsState(),saved);
    w.loadPhysicsState(saved);assert.deepEqual(w.savePhysicsState(),saved);near(w.rigs.getAnchor(parent.body_id,'grip').position[0],13);w.updateState(.1);near(w.fetchBody(child.body_id).position[0],14);
    assert.throws(()=>c.play('reach'),/removed|belong/);
});
test('rig removal and world clearing invalidate old controllers even when body ids are reused',()=>{
    const w=new physicsSystem(),body=w.createBody(),c=w.rigs.createRig(body,{definition,clips:[clip]});w.rigs.removeRig(body);assert.throws(()=>c.play('reach'),/removed/);
    const next=w.rigs.createRig(body,{definition});w.clearWorld();w.createBody();assert.throws(()=>next.pause());
});
test('controller snapshot restore is atomic, deterministic, and rejects unknown fields',()=>{
    const c=new animationController({definition,clips:[clip]});c.play('reach');advance(c,4);const snapshot=c.getSnapshot(),other=new animationController({definition});other.load(snapshot);
    assert.deepEqual(other.advance(.1),c.advance(.1));assert.deepEqual(other.getSnapshot(),c.getSnapshot());
    const before=other.getSnapshot(),bad=structuredClone(before);bad.layers.base.time=NaN;assert.throws(()=>other.load(bad));assert.deepEqual(other.getSnapshot(),before);
    assert.throws(()=>new animationClip({...clip,surprise:true}));
});
const rootClip={clip_id:'stride',duration:1,tracks:[],root_motion:[{time:0,value:[0,0]},{time:1,value:[60,0]}]};
test('root tracks unwrap loops and restore their portable authored data',()=>{
    const clip=new animationClip(rootClip);near(clip.getRootMotion(.9,1.2)[0],18);assert.deepEqual(new animationClip(clip.toJSON()).toJSON(),clip.toJSON());
    const c=new animationController({definition,clips:[clip]});c.play('stride',{root_motion:true});assert.deepEqual(c.getRootMotion(.1),[6,0]);
    assert.throws(()=>c.play('stride',{root_motion:true,distance_per_cycle:10}));
});
test('root motion requests the native motor and respects walls, axis locks, and cancellation ownership',()=>{
    const w=new physicsSystem(),body=w.createEntity({ kind: 'character', collision_shape:{shape_type:'circle',radius:2}}),c=w.rigs.createRig(body,{definition,clips:[rootClip]});
    w.elements.createEntity({ kind: 'static', position:[20,0],collision_shape:{shape_type:'box',dimensions:[2,100]}});
    c.play('stride',{root_motion:true});for(let i=0;i<90;i++)w.updateState();assert.ok(body.position[0]>2&&body.position[0]<18);
    c.stop();body.motor.setMovement([-1,0],{speed:20});w.updateState();assert.equal(body.motor.intent.rig_motion_owner,undefined);
    body.motor.setMovement([0,1],{speed:10});w.rigs.removeRig(body);assert.deepEqual(body.motor.intent.direction,[0,1]);
});
test('marker payload validation and unknown tracks cannot partially mutate a controller',()=>{
    assert.throws(()=>new animationClip({...clip,markers:[{name:'bad',time:.5,data:{x:NaN}}]}));
    assert.throws(()=>new animationClip({...clip,markers:[{name:'bad',time:.5,data:()=>{}}]}));
    const c=new animationController({definition,clips:[clip]}),before=c.getSnapshot();assert.throws(()=>c.addClip({...clip,clip_id:'bad',tracks:[{...clip.tracks[0],joint:'absent'}]}));assert.deepEqual(c.getSnapshot(),before);
});
test('crossfading a base layer does not apply an upper additive layer twice',()=>{
    const offset={clip_id:'offset',duration:1,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[2,0]}]}]},rest={clip_id:'rest',duration:1,tracks:[]};
    const c=new animationController({definition,clips:[clip,offset,rest]});c.play('reach').seek(.5).play('offset',{layer:'upper',additive:true});near(c.getJoint('hand').position[0],17);
    c.play('rest',{fade:.1});near(c.getJoint('hand').position[0],17);c.advance(.05);near(c.getJoint('hand').position[0],14.5);c.advance(.05);near(c.getJoint('hand').position[0],12);
    c.stop('upper').play('offset',{layer:'upper',additive:true,fade:.1});near(c.getJoint('hand').position[0],10);c.advance(.05);near(c.getJoint('hand').position[0],11);
});
test('loading an owned controller invalidates interpolated pose caches',()=>{
    const w=new physicsSystem(),body=w.createBody({collision_mask:0}),c=w.rigs.createRig(body,{definition,clips:[clip]});c.play('reach').seek(.1);const first=w.rigs.getAnchor(body,'grip',{blend:.5,world_space:false}).position[0],saved=c.getSnapshot();saved.layers.base.time=.8;c.load(saved);
    assert.ok(w.rigs.getAnchor(body,'grip',{blend:.5,world_space:false}).position[0]>first);
});
test('root movement and world-space anchors honor native axis locks and body rotation',()=>{
    const w=new physicsSystem(),body=w.createEntity({ kind: 'character', rotation:Math.PI/2,axis_lock:{y:true}}),c=w.rigs.createRig(body,{definition,clips:[rootClip]});c.play('stride',{root_motion:true});
    for(let i=0;i<5;i++)w.updateState();near(body.position[1],0);const a=w.rigs.getAnchor(body,'grip');near(a.position[0],body.position[0]);near(a.position[1],12);
});
test('invalid root-motion owners reject at selection and mounting suspends translation safely',()=>{
    const w=new physicsSystem(),prop=w.createBody({collision_mask:0}),p=w.createEntity({ kind: 'character' }),c=w.rigs.createRig(prop,{definition,clips:[rootClip]});
    const before=c.getSnapshot();assert.throws(()=>c.play('stride',{root_motion:true}),/character motor/);assert.deepEqual(c.getSnapshot(),before);
    const rig=w.rigs.createRig(p,{definition,clips:[rootClip]});rig.play('stride',{root_motion:true});w.updateState();w.attachBody(p,{parent_body:prop,local_position:[0,20]});w.updateState();assert.deepEqual(p.position,[prop.position[0],prop.position[1]+20]);assert.equal(p.motor.intent,null);
});
test('a non-humanoid example uses the same animation and body attachment API',async()=>{
    const {createRigExample}=await import('../examples/rig.mjs'),{world,base,load}=createRigExample();let markers=0;world.on('animationMarker',()=>markers++);
    for(let i=0;i<61;i++)world.updateState();assert.equal(markers,1);assert.equal(world.getStatistics().bodies,2);assert.equal(world.getStatistics().spatial.instances,2);assert.equal(world.rigs.getRig(base).definition.getJointNames().length,3);assert.deepEqual(load.position,world.rigs.getAnchor(base,'hook').position);
});
test('snapshots preserve numeric layer insertion order and partial crossfades',()=>{
    const offset={clip_id:'offset',duration:1,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[2,0]}]}]};
    const c=new animationController({definition,clips:[clip,offset]});c.play('reach',{layer:'2'}).seek(.4,{layer:'2'}).play('offset',{layer:'1',additive:true,fade:.1});c.advance(.05);
    const snapshot=c.getSnapshot(),other=new animationController({definition});other.load(JSON.parse(JSON.stringify(snapshot)));assert.deepEqual(other.getState().layer_order,['2','1']);assert.deepEqual(other.getPose(),c.getPose());assert.deepEqual(other.advance(.05),c.advance(.05));assert.deepEqual(other.getPose(),c.getPose());
});
test('marker ordering follows crossings within the step rather than independent layer clock origins',()=>{
    const first={clip_id:'older',duration:20,tracks:[],markers:[{name:'late',time:10.09}]},second={clip_id:'younger',duration:1,tracks:[],markers:[{name:'early',time:.02}]};
    const c=new animationController({definition,clips:[first,second]});c.play('older').seek(10).play('younger',{layer:'action'});assert.deepEqual(c.advance(.1).map(e=>e.name),['early','late']);assert.throws(()=>c.getAnchor('toString'),/Unknown rig anchor/);
});

const limb={rig_id:'limb',joints:[{name:'shoulder'},{name:'elbow',parent:'shoulder',position:[10,0]},{name:'wrist',parent:'elbow',position:[10,0]},{name:'finger',parent:'wrist',position:[4,0]}]};
const reach=(c,joint)=>c.getJoint(joint).position;
test('a two-bone goal puts the end on a reachable target, on the chosen elbow side, and straightens toward one out of reach',()=>{
    for(const bend of [1,-1]){
        const c=new animationController({definition:limb});c.setIkGoal('hand',{solver:'two_bone',joints:['shoulder','elbow','wrist'],target:[12,9],bend});
        const w=reach(c,'wrist'),e=reach(c,'elbow');near(w[0],12);near(w[1],9);near(Math.hypot(...e),10);
        const side=Math.sign(12*e[1]-9*e[0]);assert.equal(side,bend===1?-1:1,'bend picks the elbow side');
    }
    const far=new animationController({definition:limb}).setIkGoal('hand',{solver:'two_bone',joints:['shoulder','elbow','wrist'],target:[0,50]});
    near(reach(far,'wrist')[0],0);near(reach(far,'wrist')[1],20);
});
test('a chain goal reaches with any number of joints, and look-at turns one joint within its limit',()=>{
    const c=new animationController({definition:limb}).setIkGoal('tip',{solver:'chain',joints:['shoulder','elbow','wrist','finger'],target:[5,14],tolerance:1e-4,iterations:64});
    const f=reach(c,'finger');assert.ok(Math.hypot(f[0]-5,f[1]-14)<1e-3,`chain reached (${f})`);
    const head=new animationController({definition:{rig_id:'head',joints:[{name:'neck',limits:{min_rotation:-1,max_rotation:1}}]}});
    head.setIkGoal('look',{solver:'look_at',joints:['neck'],target:[0,10]});near(head.getJoint('neck').rotation,1);
    head.setIkGoal('look',{solver:'look_at',joints:['neck'],target:[10,10],max_angle:.5});near(head.getJoint('neck').rotation,.5);
    assert.throws(()=>head.setIkGoal('bad',{solver:'two_bone',joints:['neck'],target:[0,0]}));
    assert.throws(()=>new animationController({definition:limb}).setIkGoal('bad',{solver:'chain',joints:['wrist','shoulder'],target:[0,0]}),'joints must run root to tip');
});
test('IK solves after clips at partial weight and survives a snapshot',()=>{
    const wave={clip_id:'wave',duration:1,tracks:[{joint:'shoulder',channel:'rotation',keys:[{time:0,value:0},{time:1,value:1}]}]};
    const c=new animationController({definition:limb,clips:[wave]});c.play('wave');c.advance(.05);
    c.setIkGoal('hand',{solver:'two_bone',joints:['shoulder','elbow','wrist'],target:[0,15]});near(reach(c,'wrist')[0],0);near(reach(c,'wrist')[1],15);
    c.moveIkGoal('hand',[15,0],{weight:0});near(c.getJoint('shoulder').rotation,c.getPose().shoulder.rotation);
    c.moveIkGoal('hand',[0,15],{weight:1});const copy=new animationController({definition:limb,clips:[wave]});copy.load(c.getSnapshot());
    assert.deepEqual(copy.getIkGoals(),c.getIkGoals());near(reach(copy,'wrist')[1],15);
    c.removeIkGoal('hand');assert.deepEqual(c.getIkGoals(),{});
});
test('an owned rig solves world-space goals against its body, and the goal saves with the world',()=>{
    const p=new physicsSystem(),body=p.elements.createEntity({ kind: 'character', position:[100,50],rotation:Math.PI/2,collision_shape:{shape_type:'circle',radius:4}});
    const rig=p.rigs.createRig(body,{definition:limb});rig.setIkGoal('hand',{solver:'two_bone',joints:['shoulder','elbow','wrist'],target:[88,62],space:'world'});
    const hand=p.rigs.getPose(body,{world_space:true}).joints.wrist.position;near(hand[0],88);near(hand[1],62);
    body.motor.teleportTo([102,52]);p.updateState();const moved=p.rigs.getPose(body,{world_space:true}).joints.wrist.position;near(moved[0],88);near(moved[1],62);
    const copy=new physicsSystem();copy.loadPhysicsState(p.savePhysicsState());
    const again=copy.rigs.getPose(copy.elements.getEntities()[0],{world_space:true}).joints.wrist.position;near(again[0],88);near(again[1],62);
});

const tail={rig_id:'tail',joints:[{name:'base'},{name:'a',parent:'base',position:[-10,0]},{name:'b',parent:'a',position:[-10,0],limits:{min_rotation:-.6,max_rotation:.6}},{name:'c',parent:'b',position:[-10,0]},{name:'tip',parent:'c',position:[-10,0]}]};
const sway={clip_id:'sway',duration:1,tracks:[{joint:'a',channel:'rotation',keys:[{time:0,value:-.4},{time:.5,value:.4},{time:1,value:-.4}]}]};
const tailWorld=()=>{const p=new physicsSystem(),body=p.elements.createEntity({ kind: 'character', position:[100,100],mass:10,collision_shape:{shape_type:'circle',radius:6}});const rig=p.rigs.createRig(body,{definition:tail,clips:[sway]});return {p,body,rig,chain:p.rigs.createPhysicalChain(body,{chain_id:'tail',joints:['a','b','c','tip']})};};
const tipOf=(p,body)=>p.rigs.getPose(body,{world_space:true}).joints.tip.position;
const animatedTip=(rig,body)=>rig.getAnimatedJoint('tip',{root:{position:body.position,rotation:body.rotation}}).position;
test('a physical chain is one hinged capsule per bone that never collides with its owner or itself',()=>{
    const {p,body,chain}=tailWorld();assert.equal(chain.segments.length,3);assert.equal(chain.hinges.length,3);
    for(const id of chain.segments){const s=p.fetchBody(id).getState();assert.equal(s.collision_shape.shape_type,'capsule');assert.ok(s.tags.includes('rig_segment'));
        for(const other of [body.body_id,...chain.segments])if(other!==id)assert.equal(p._canCollide(id,other),false);}
    for(let i=0;i<60;i++)p.updateState();const tip=tipOf(p,body);near(Math.round(tip[0]*1e3)/1e3,60);assert.ok(Math.abs(tip[1]-100)<1e-3,'at rest it holds the rest pose');
    assert.throws(()=>p.rigs.createPhysicalChain(body,{chain_id:'other',joints:['b','c']}),'a joint belongs to one chain');
    assert.throws(()=>p.rigs.createPhysicalChain(body,{chain_id:'gap',joints:['base','b']}),'joints must be parent and child');
});
test('the chain follows its animation with lag, trails its body when it runs, and gives way to a hit',()=>{
    const {p,body,rig,chain}=tailWorld();rig.play('sway');let gap=0,moved=0;
    for(let i=0;i<60;i++){p.updateState();const t=tipOf(p,body),a=animatedTip(rig,body);gap=Math.max(gap,Math.hypot(t[0]-a[0],t[1]-a[1]));moved=Math.max(moved,Math.abs(t[1]-100));}
    assert.ok(moved>8,`the tail swings (${moved.toFixed(1)})`);assert.ok(gap>.5&&gap<12,`it lags a little behind the clip (${gap.toFixed(1)})`);
    rig.stop();for(let i=0;i<120;i++)p.updateState();const settled=tipOf(p,body);assert.ok(Math.hypot(settled[0]-60,settled[1]-100)<.5,'and settles when the clip stops');
    p.fetchBody(chain.segments[2]).applyImpulse([0,300]);p.updateState();p.updateState();
    const hit=tipOf(p,body);assert.ok(hit[1]-100>1,`a hit knocks the tip aside (${(hit[1]-100).toFixed(1)})`);
    const b=p.rigs.getPose(body).joints.b.rotation;assert.ok(Math.abs(b)<=.6+1e-9,'joint limits still hold');
});
test('a chain saves with the world and goes when a segment, the rig or the body goes',()=>{
    const {p,body,rig,chain}=tailWorld();rig.play('sway');for(let i=0;i<20;i++)p.updateState();
    const copy=new physicsSystem();copy.loadPhysicsState(p.savePhysicsState());const twin=copy.fetchBody(body.body_id);
    assert.deepEqual(copy.rigs.getPhysicalChains(twin),p.rigs.getPhysicalChains(body));
    for(let i=0;i<10;i++){p.updateState();copy.updateState();}const a=tipOf(p,body),b=tipOf(copy,twin);near(a[0],b[0]);near(a[1],b[1]);
    p.removeBody(p.fetchBody(chain.segments[1]));assert.equal(p.rigs.getPhysicalChains(body).length,0);for(const id of chain.segments)assert.equal(p.fetchBody(id),null);
    assert.equal(p.getBodyConstraints(body).length,0);
    copy.rigs.removeRig(twin);for(const id of chain.segments)assert.equal(copy.fetchBody(id),null);
});
test('a chain with reaction false follows its body but never pushes it; a one-way hinge leaves body B alone',()=>{
    const drift=reaction=>{const p=new physicsSystem(),body=p.elements.createEntity({ kind: 'character', position:[100,100],mass:.2,linear_damping:0,collision_shape:{shape_type:'circle',radius:6}});
        const rig=p.rigs.createRig(body,{definition:tail,clips:[sway]});p.rigs.createPhysicalChain(body,{chain_id:'tail',joints:['a','b','c','tip'],mass:1,reaction});rig.play('sway');
        let most=0;for(let i=0;i<60;i++){p.updateState();most=Math.max(most,Math.hypot(body.position[0]-100,body.position[1]-100));}return {most,p,body};};
    assert.ok(drift(true).most>.05,'a heavy tail on a light body swings the body');
    const {most,p,body}=drift(false);assert.equal(most,0,'a one-way tail never moves it');
    const tip=p.rigs.getPose(body,{world_space:true}).joints.tip.position;assert.ok(Math.hypot(tip[0]-60,tip[1]-100)<15,'and still hangs off it');
    p.rigs.removePhysicalChain(body,'tail');assert.throws(()=>p.rigs.createPhysicalChain(body,{chain_id:'x',joints:['a','b'],reaction:1}));
    assert.throws(()=>p.createConstraint({constraint_type:'hinge',body_a:body,one_way:'yes'}));
});

// Two feet on a hip: in the first half the left foot is down and sweeps back, easing in and out, while the right swings forward; then they swap.
const legs={rig_id:'legs',joints:[{name:'hip'},{name:'foot_l',parent:'hip'},{name:'foot_r',parent:'hip'}]};
const stepping={clip_id:'walk',duration:1,tracks:[
    {joint:'foot_l',channel:'position',keys:[{time:0,value:[10,0]},{time:.5,value:[-10,0],interpolation:'smooth'},{time:1,value:[10,0]}].map((k,i)=>i===0?{...k,interpolation:'smooth'}:k)},
    {joint:'foot_r',channel:'position',keys:[{time:0,value:[-10,0]},{time:.5,value:[10,0],interpolation:'smooth'},{time:1,value:[-10,0]}].map((k,i)=>i===0?{...k,interpolation:'smooth'}:k)}]};
test('a gait is measured from the feet: the ground the planted foot covers, and when',()=>{
    const gait=measureGait(new rigDefinition(legs),stepping,{feet:['foot_l','foot_r']});
    near(gait.distance,40);assert.equal(gait.curve.length,65);assert.equal(gait.curve[0],0);assert.equal(gait.curve[64],1);near(gait.curve[32],.5);
    assert.ok(gait.curve[4]<.04&&gait.curve[16]>.2,'little ground is covered as the foot eases in, most in mid stance');
    assert.ok(gait.curve.every((v,i)=>!i||v>gait.curve[i-1]),'the share always climbs, so the clock never stalls');
    assert.throws(()=>measureGait(new rigDefinition(legs),{clip_id:'stand',duration:1,tracks:[]},{feet:['foot_l']}),/does not walk/);
    assert.throws(()=>measureGait(new rigDefinition(legs),stepping,{feet:[]}));
});
test('on its measured curve, a planted foot stays where it was put down',()=>{
    const gait=measureGait(new rigDefinition(legs),stepping,{feet:['foot_l','foot_r']}),slide={curve:0,even:0};
    for(const shaped of [true,false]){
        const c=new animationController({definition:legs,clips:[stepping]});c.play('walk',{distance_per_cycle:gait.distance,...(shaped?{distance_curve:gait.curve}:{})});
        let ground=0,worst=0;const foot=()=>c.getJoint('foot_l').position[0];
        for(let i=0;i<40;i++){const before=foot(),d=.5;c.advance(.1,{distance:d});ground+=d;const after=foot();if(c.getState().layers.base.time%1<.5&&i<38)worst=Math.max(worst,Math.abs(before-after-d));}
        slide[shaped?'curve':'even']=worst;
    }
    assert.ok(slide.curve<.05,`the planted foot moves back as far as the body goes (off by ${slide.curve.toFixed(3)})`);
    assert.ok(slide.even>.3,`an even clock slides it (${slide.even.toFixed(3)})`);
});
test('a distance curve needs a distance clock, never falls, and saves with the controller',()=>{
    const gait=measureGait(new rigDefinition(legs),stepping,{feet:['foot_l','foot_r']}),c=new animationController({definition:legs,clips:[stepping]});
    assert.throws(()=>c.play('walk',{distance_curve:gait.curve}),/distance_per_cycle/);
    assert.throws(()=>c.play('walk',{distance_per_cycle:40,distance_curve:[0,.6,.4,1]}),/never falls/);
    c.play('walk',{distance_per_cycle:gait.distance,distance_curve:gait.curve});c.advance(.1,{distance:7});
    const copy=new animationController({definition:legs,clips:[stepping]});copy.load(c.getSnapshot());
    c.advance(.1,{distance:3});copy.advance(.1,{distance:3});near(copy.getJoint('foot_l').position[0],c.getJoint('foot_l').position[0]);
    const time=c.getState().layers.base.time;c.play('walk',{distance_per_cycle:gait.distance*2,distance_curve:gait.curve});
    assert.equal(c.getState().layers.base.time,time,'a new stride on the same clip carries on without a restart');
});
test('the gait says which foot is down at each moment',()=>{
    const gait=measureGait(new rigDefinition(legs),stepping,{feet:['foot_l','foot_r']});
    assert.equal(gait.stance.length,64);assert.equal(gaitStance(gait,.1),0);assert.equal(gaitStance(gait,.7),1);assert.equal(gaitStance(gait,1.1),0,'it loops');
});
// A leg hanging from a hip, seen from above: the hip tips it down (pitch), the knee bends it.
const leg={rig_id:'leg',joints:[{name:'pelvis'},{name:'hip',parent:'pelvis',position:[0,5],pitch:-Math.PI/2+.3},{name:'knee',parent:'hip',position:[20,0],pitch:.2},{name:'foot',parent:'knee',position:[20,0],pitch:Math.PI/2-.5,rotation:.1}]};
test('a planted leg turns and tips so its foot stands on a point, the foot keeping its facing',()=>{
    const definition=new rigDefinition(leg);
    for(const shift of [[3,0],[0,4],[-4,-2],[-2,3]]){
        const pose=new rigPose(definition),foot=pose.getJoint('foot'),target=[foot.position[0]+shift[0],foot.position[1]+shift[1]],knee=pose.getLocalJoint('knee');
        solveIk(pose,[ikGoal(definition,{solver:'plant',joints:['hip','knee','foot'],target})]);
        const now=pose.getJoint('foot');
        assert.ok(Math.hypot(now.position[0]-target[0],now.position[1]-target[1])<.02,`the foot is on the point (${shift})`);
        near(now.rotation,foot.rotation);assert.deepEqual(pose.getLocalJoint('knee'),knee,'the knee keeps its animated bend');
    }
    const pose=new rigPose(definition),before=pose.getLocalPose();solveIk(pose,[ikGoal(definition,{solver:'plant',joints:['hip','knee','foot'],target:pose.getJoint('foot').position})]);
    assert.deepEqual(pose.getLocalPose(),before,'a foot already on its point changes nothing');
    const half=new rigPose(definition),start=half.getJoint('foot').position;solveIk(half,[ikGoal(definition,{solver:'plant',joints:['hip','knee','foot'],target:[start[0],start[1]+4],weight:.5})]);
    const moved=half.getJoint('foot').position[1]-start[1];assert.ok(moved>1.5&&moved<2.5,`half the weight goes about half way (${moved.toFixed(2)})`);
    const far=new rigPose(definition);solveIk(far,[ikGoal(definition,{solver:'plant',joints:['hip','knee','foot'],target:[200,0],max_angle:.2})]);
    assert.ok(Math.abs(far.getLocalJoint('hip').pitch-(-Math.PI/2+.3))<=.2+1e-9,'an unreachable point tips the hip no further than max_angle');
});
test('IK goal changes pose the rig once, when it is next read',()=>{
    const c=new animationController({definition:leg,clips:[]}),foot=c.getJoint('foot').position,revision=c.revision;
    c.setIkGoal('a',{solver:'plant',joints:['hip','knee','foot'],target:[foot[0]+2,foot[1]]}).moveIkGoal('a',[foot[0]+3,foot[1]]);
    assert.ok(Math.abs(c.getJoint('foot').position[0]-foot[0]-3)<.01);assert.equal(c.revision,revision+1,'two changes, one pose');
    c.removeIkGoal('a');near(c.getJoint('foot').position[0],foot[0]);
});
test('layers blend lowest order first, whenever one is played again, and a save keeps the order',()=>{
    const at=x=>({clip_id:'at'+x,duration:1,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[x,0]}]}]});
    const c=new animationController({definition,clips:[at(10),at(20),at(30)]});
    c.play('at20',{layer:'hold'});c.play('at10',{layer:'walk',order:-1});
    assert.deepEqual(c.getState().layer_order,['walk','hold']);near(c.getJoint('hand').position[0],20);
    c.stop('walk');c.play('at30',{layer:'walk',order:-1});   // stopped and played again, it still blends under the hold
    near(c.getJoint('hand').position[0],20);assert.equal(c.getState().layers.walk.order,-1);
    c.play('at30',{layer:'walk',order:1});near(c.getJoint('hand').position[0],30);   // carried on at a new order, it moves
    const copy=new animationController({definition,clips:[at(10),at(20),at(30)]});copy.load(c.getSnapshot());
    assert.deepEqual(copy.getState().layer_order,['hold','walk']);assert.throws(()=>c.play('at10',{order:'first'}));
});
test('a layer that follows another keeps its phase, whatever drives that one, and a save keeps it following',()=>{
    const cycle=d=>({clip_id:'c'+d,duration:d,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[0,0]},{time:d,value:[1,0]}]}]});
    const c=new animationController({definition,clips:[cycle(2),cycle(.5)]});
    c.play('c2',{distance_per_cycle:100});c.play('c0.5',{layer:'sway',additive:true,follow:'base'});
    for(let i=0;i<7;i++)c.advance(.1,{distance:30});
    const phase=layer=>{const {time}=c.getClock(layer),d=layer==='base'?2:.5;return (time%d)/d;};
    near(phase('sway'),phase('base'));assert.ok(c.getClock('sway').time>0,'it moved on');
    const copy=new animationController({definition,clips:[cycle(2),cycle(.5)]});copy.load(c.getSnapshot());assert.equal(copy.getState().layers.sway.follow,'base');
    assert.throws(()=>c.play('c0.5',{layer:'own',follow:'own'}));assert.throws(()=>c.play('c0.5',{layer:'x',follow:'base',distance_per_cycle:5}));
});
test('a rig out of the view rests: no clip time passes until its body is back in sight, and root motion never rests',()=>{
    const w=new physicsSystem(),body=w.createEntity({ kind: 'character' }),c=w.rigs.createRig(body,{definition,clips:[{...clip,markers:[]}]});c.play('reach');
    w.rigs.setView({left:100,top:100,right:200,bottom:200},{margin:10});assert.deepEqual(w.rigs.getView(),{left:90,top:90,right:210,bottom:210});
    assert.equal(w.rigs.isResting(body),true);
    for(let i=0;i<6;i++)w.updateState();near(c.getJoint('hand').position[0],10);   // resting: still where the clip began
    w.updateBody(body,{position:[150,150]});assert.equal(w.rigs.isResting(body),false);
    for(let i=0;i<6;i++)w.updateState();near(c.getJoint('hand').position[0],11);   // in sight: it carries on from there
    w.rigs.setView(null);w.updateBody(body,{position:[0,0]});assert.equal(w.rigs.isResting(body),false);
    const wide=w.createEntity({ kind: 'prop' });w.rigs.createRig(wide,{definition,clips:[clip],reach:120});w.rigs.setView({left:100,top:-50,right:200,bottom:50});
    assert.equal(w.rigs.isResting(wide),false,'a wide rig runs while its reach is in the view');assert.equal(w.rigs.isResting(body),true);
    w.updateBody(wide,{position:[-30,0]});assert.equal(w.rigs.isResting(wide),true);w.rigs.setView(null);
    assert.throws(()=>w.rigs.setView({left:0,top:0,right:1}),/view bottom/);
    const walker=w.createEntity({ kind: 'character' }),r=w.rigs.createRig(walker,{definition,clips:[{clip_id:'stride',duration:1,tracks:[],root_motion:[{time:0,value:[0,0]},{time:1,value:[10,0]}]}]});
    r.play('stride',{root_motion:true});w.rigs.setView({left:100,top:100,right:200,bottom:200});
    assert.equal(r.root_motion,true);assert.equal(w.rigs.isResting(walker),false,'its clip moves its body, so it animates anywhere');
});
test('past the detail radius a rig is plain: its chain rests carried whole while its clip plays on',()=>{
    const {p,body,rig,chain}=tailWorld(),resting=()=>p.fetchBody(chain.segments[0]).getState().active===false;
    rig.play('sway');for(let i=0;i<5;i++)p.updateState();assert.ok(!resting(),'swaying, it is awake');
    const [x,y]=body.position;
    p.rigs.setView({left:x-500,top:y-500,right:x+500,bottom:y+500},{detail:{at:[x,y],radius:50}});
    assert.equal(p.rigs.isPlain(body),false,'within the radius it keeps its detail');
    p.rigs.setView({left:x-500,top:y-500,right:x+500,bottom:y+500},{detail:{at:[x+300,y],radius:50}});
    assert.equal(p.rigs.isPlain(body),true);assert.equal(p.rigs.isResting(body),false,'in view, its rig still animates');
    const t0=rig.getClock().time;p.updateState();assert.ok(resting(),'its chain rests');assert.ok(rig.getClock().time>t0,'its clip plays on');
    p.rigs.setView(null);assert.equal(p.rigs.isPlain(body),false);
    assert.throws(()=>p.rigs.setView(null,{detail:{at:[0,0],radius:-1}}),/detail radius/);
});
test('a plain rig plays its clip every step but works its pose out every fourth, and its clock never falls behind',()=>{
    const w=new physicsSystem(),body=w.createEntity({ kind: 'character', position:[0,0] }),c=w.rigs.createRig(body,{definition,clips:[{...clip,markers:[]}]});c.play('reach');
    w.rigs.setView({left:-500,top:-500,right:500,bottom:500},{detail:{at:[400,0],radius:50}});assert.equal(w.rigs.isPlain(body),true);
    const revisions=[],times=[];for(let i=0;i<8;i++){w.updateState();revisions.push(c._posedRevision());times.push(c.getClock().time);}
    assert.equal(revisions.filter((r,i)=>i&&r!==revisions[i-1]).length,2,`posed twice in eight steps (${revisions})`);
    for(let i=1;i<times.length;i++)assert.ok(times[i]>times[i-1],'its clock moves every step');
    const read=c.getJoint('hand').position[0];near(read,10+times.at(-1)*10);   // read, the pose is worked out where its clock is
    w.rigs.setView(null);const before=c._posedRevision();w.updateState();assert.ok(c._posedRevision()>before,'near again, it is posed every step');
});
test('a rig\'s phases say where each layer is in its cycle and how much it weighs',()=>{
    const c=new animationController({definition,clips:[{clip_id:'loop',duration:2,loop:true,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[0,0]},{time:2,value:[1,0]}]}]}]});
    c.play('loop');for(let i=0;i<25;i++)c.advance(.1);
    const [base]=c.getPhases();assert.equal(base.clip_id,'loop');near(base.phase,.25);near(base.weight,1);
    c.play('loop',{layer:'half',weight:.5,fade:1});c.advance(.05);near(c.getPhases()[1].weight,.025);
});
test('a still chain rests carried whole, wakes when its clip or body moves, saves resting, and rests with its rig out of view',()=>{
    const {p,body,rig,chain}=tailWorld(),resting=()=>p.fetchBody(chain.segments[0]).getState().active===false;
    for(let i=0;i<60;i++)p.updateState();assert.ok(resting(),'still for half a second, it rests');
    const tip=tipOf(p,body);body.motor.teleportTo([100,130]);p.updateState();
    const moved=tipOf(p,body);assert.ok(Math.abs(moved[1]-tip[1]-30)<1e-6&&Math.abs(moved[0]-tip[0])<1e-6,'a teleport carries it whole');
    const copy=new physicsSystem();copy.loadPhysicsState(p.savePhysicsState());
    assert.equal(copy.fetchBody(chain.segments[0]).getState().active,false,'it saves resting');
    rig.play('sway');for(let i=0;i<20;i++)p.updateState();assert.ok(!resting(),'its clip turns a joint away: it wakes');
    let swung=0;for(let i=0;i<40;i++){p.updateState();swung=Math.max(swung,Math.abs(tipOf(p,body)[1]-130));}assert.ok(swung>8,`and swings again (${swung.toFixed(1)})`);
    p.rigs.setView({left:500,top:500,right:600,bottom:600});p.updateState();
    assert.ok(resting()&&p.rigs.isResting(body),'out of view, the chain rests and so does its rig');
    p.rigs.setView(null);p.updateState();assert.ok(!p.rigs.isResting(body));
    const stiff=tailWorld();stiff.p.rigs.removePhysicalChain(stiff.body,'tail');
    assert.throws(()=>stiff.p.rigs.createPhysicalChain(stiff.body,{chain_id:'tail',joints:['a','b','c','tip'],rest:{slow:1}}),/chain rest/);
    stiff.p.rigs.createPhysicalChain(stiff.body,{chain_id:'tail',joints:['a','b','c','tip'],rest:false});
    for(let i=0;i<60;i++)stiff.p.updateState();assert.equal(stiff.p.fetchBody(stiff.p.rigs.getPhysicalChains(stiff.body)[0].segments[0]).getState().active,true,'rest: false never rests');
});

test('the cycle readout excludes fades and one-shots and wraps the clip clock',()=>{
    const c=new animationController({definition,clips:[clip,{...clip,clip_id:'once',loop:false}]});
    assert.equal(c.getCycle(),null);
    c.play('reach',{fade:.2});c.advance(.1);assert.equal(c.getCycle(),null);
    advance(c,12);near(c.getCycle().phase,.3);assert.equal(c.getCycle().clip_id,'reach');
    c.play('once');assert.equal(c.getCycle(),null);
});
