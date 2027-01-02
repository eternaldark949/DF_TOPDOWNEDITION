// ===== LV0 BASEMENT =====
// The occlusion order: what stands between the eye and another thing draws after it, whatever their heights.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraSystem,renderSystem,recordingRenderer,occlusionOrder,canHide,renderFrame} from '../index.mjs';
import {physicsSystem} from '../../physics/index.mjs';

const eye=[0,300];
const solid=(hulls,z0,z1,box,bias=0)=>({hulls,z0,z1,box,eye,bias});

test('a thing wholly lower never hides one above it; a line with the eye on one side holds the other off it',()=>{
 const low=solid([[[-10,-10],[10,-10],[10,10],[-10,10]]],0,5,[-10,-10,10,10]),high=solid([[[-5,-5],[5,-5],[5,5],[-5,5]]],5,9,[-5,-5,5,5]);
 assert.equal(canHide(low,high),false,'every sight line comes down from above');
 assert.equal(canHide(high,low),true);
 // a wall's foot along y = 0, 22 to 126 high; a rail in front of it (toward the eye), 20 to 26 high
 const wall=solid([[[-50,0],[50,0]]],22,126,[-60,-80,60,2]),rail=solid([[[-10,5],[10,5],[10,10],[-10,10]]],20,26,[-11,4,11,12]);
 assert.equal(canHide(wall,rail),false,'the wall is behind the rail');
 assert.equal(canHide(rail,wall),true,'the rail, though it starts lower, can cover the wall');
 // the eye between two things: neither can hide the other
 const west=solid([[[-90,290],[-80,290],[-80,310],[-90,310]]],0,50,[-95,280,-75,320]),east=solid([[[80,290],[90,290],[90,310],[80,310]]],0,50,[75,280,95,320]);
 assert.equal(canHide(west,east),false);assert.equal(canHide(east,west),false);
});

test('a paved court a sliver above a car\'s foot never hides the car stamped whole on it',()=>{
 // (the motor court's paving, its top 1 unit up, under a car whose one stamped solid starts at its tyres' foot)
 const court=solid([[[-200,-200],[200,-200],[200,200],[-200,200]]],1,1,[-200,-200,200,200]),car=solid([[[-100,-40],[100,-40],[100,40],[-100,40]]],0,87,[-100,-60,100,40]);
 assert.equal(canHide(court,car),false);assert.equal(canHide(car,court),true);
 assert.deepEqual(occlusionOrder([{n:'car',solid:car},{n:'court',solid:court}]).map(i=>i.n),['court','car']);
 // an awning well above a figure's foot still can
 const awning=solid([[[-20,-20],[20,-20],[20,20],[-20,20]]],50,51,[-20,-60,20,20]),figure=solid([[[-5,-5],[5,-5],[5,5],[-5,5]]],0,90,[-5,-80,5,5]);
 assert.equal(canHide(awning,figure),true);
});

test('occlusionOrder keeps the order given except where one can hide another; a shared solid moves as one',()=>{
 const wall=solid([[[-50,0],[50,0]]],22,126,[-60,-80,60,2]),rail=solid([[[-10,5],[10,5],[10,10],[-10,10]]],20,26,[-11,-10,11,12]);
 const items=[{n:'rail a',solid:rail},{n:'rail b',solid:rail},{n:'loose'},{n:'wall',solid:wall}];
 assert.deepEqual(occlusionOrder(items).map(i=>i.n),['loose','wall','rail a','rail b'],'the rail waits for the wall, its two packets together');
 assert.deepEqual(occlusionOrder(items.slice(2)).map(i=>i.n),['loose','wall'],'nothing to bend');
 assert.deepEqual(occlusionOrder(items,{group:i=>i.n==='wall'?1:0}).map(i=>i.n),['rail a','rail b','loose','wall'],'other groups (layers) are never compared');
 assert.deepEqual(occlusionOrder([{n:'r',solid:{...rail,bias:1}},{n:'w',solid:wall}]).map(i=>i.n),['r','w'],'nor are other biases (a look\'s depth)');
 // three that each say the next can hide them, round in a ring: every item still comes out, once
 const ring=[0,1,2].map(i=>({n:i,solid:solid([[[i,0],[i+1,0],[i+1,1],[i,1]]],0,1,[0,0,3,1])}));
 assert.equal(occlusionOrder(ring).length,3);
});

test('solids of one body keep the order given among themselves, and still sort against the rest',()=>{
 // a limb given under a chest (by its height) whose span, tipped, reaches over the chest's
 const limb=solid([[[0,0],[10,0],[10,4],[0,4]]],50,60,[0,0,10,4]),chest=solid([[[2,-2],[8,-2],[8,6],[2,6]]],50,50,[2,-2,8,6]);
 assert.equal(canHide(limb,chest),true);assert.equal(canHide(chest,limb),false);
 const order=(a,b)=>occlusionOrder([{n:'limb',solid:a},{n:'chest',solid:b}]).map(i=>i.n);
 assert.deepEqual(order(limb,chest),['chest','limb'],'two things: the one that can hide goes after');
 assert.deepEqual(order({...limb,body:7},{...chest,body:7}),['limb','chest'],'one body: the given order holds');
 assert.deepEqual(order({...limb,body:7},{...chest,body:8}),['chest','limb'],'two bodies still sort');
});

test('another solid among one body\'s parts cannot reorder them (a gun at the hip does not lift the head over the hair)',()=>{
 const sq=(x,y,w,h)=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];
 // the body's a over its b by their given order; the gun w can be hidden by a and can hide b, which alone would put b before a
 const a=solid(sq(0,0,10,4),50,60,[0,0,10,4]),w=solid(sq(2,-2,6,8),50,50,[2,-2,8,6]),b=solid(sq(3,-3,4,10),40,40,[3,-3,7,7]);
 assert.ok(canHide(a,w)&&canHide(w,b));
 const order=occlusionOrder([{n:'a',solid:{...a,body:7}},{n:'b',solid:{...b,body:7}},{n:'w',solid:w}]).map(i=>i.n);
 assert.ok(order.indexOf('a')<order.indexOf('b'),`the body's own order holds (${order.join(' ')})`);
});

test('a rigid body\'s parts go up from their bases, whatever order they were given, and are never weighed against each other',()=>{
 const sq=(x,y,w,h)=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];
 // a car: its body (8 to 46) given first, the top of a tyre under it (0 to 33) after, as a body drawn whole from its base puts them
 const body=solid(sq(0,0,40,20),8,46,[0,-10,40,20]),tyre=solid(sq(2,2,6,4),0,33,[2,-4,8,6]);
 const order=(rigid)=>occlusionOrder([{n:'body',solid:{...body,body:3,rigid}},{n:'tyre',solid:{...tyre,body:3,rigid}}]).map(i=>i.n);
 assert.deepEqual(order(true),['tyre','body'],'rigid: lowest base first');
 assert.deepEqual(order(undefined),['body','tyre'],'a posed figure keeps the order given');
 // and against a wall behind it, both still sort as before
 const wall=solid([[[-50,-30],[90,-30]]],0,120,[-60,-120,100,-28]);
 const all=occlusionOrder([{n:'body',solid:{...body,body:3,rigid:true}},{n:'wall',solid:wall},{n:'tyre',solid:{...tyre,body:3,rigid:true}}]).map(i=>i.n);
 assert.ok(all.indexOf('wall')<all.indexOf('tyre')&&all.indexOf('tyre')<all.indexOf('body'),all.join(' '));
});

test('a look with solid_body fills one eight-sided outline per layer, shared by its walls and top, carrying its entity as one rigid body',async()=>{
 const {world,frame}=await scene();
 const round={shape:'ellipse',x:0,y:0,radius_x:40,radius_y:18,fill:'#345'};
 const car=world.elements.createEntity({kind:'static',position:[0,100],look:{solid_body:true},components:[
  {name:'tyres',layers:[{layer:0,height:0,thickness:12,solid:false,sides:'#111',steps:[rect(-30,-20,12,6,'#222'),rect(18,-20,12,6,'#222'),rect(-30,14,12,6,'#222'),rect(18,14,12,6,'#222')]}]},
  {name:'car',layers:[{layer:1,height:4,thickness:20,solid:false,sides:'#456',steps:[round]},{layer:2,height:24,thickness:10,solid:false,sides:'#567',steps:[{...round,radius_x:20,radius_y:12}]}]}]});
 const packets=frame().filter(p=>p.solid),own=packets.filter(p=>p.solid.body===car.entity_id);
 assert.equal(own.length,packets.length,'every part of it fills its one body');
 const solids=[...new Set(own.map(p=>p.solid))];
 assert.equal(solids.length,3,'one solid per layer, its walls and its top together');
 for(const s of solids){assert.equal(s.rigid,true);assert.equal(s.hulls.length,1);assert.ok(s.hulls[0].length<=8,`${s.hulls[0].length} corners`);}
 const order=own.map(p=>p.solid.z0);assert.deepEqual(order,[...order].sort((a,b)=>a-b),'its layers go up from their bases');
});

const scene=async({camera=eye}={})=>{
 class Rec extends recordingRenderer{constructor(...a){super(...a);Rec.last=this;}}
 const world=new physicsSystem(),render=new renderSystem({physics_system:world,camera:new cameraSystem({position:camera,viewport:{width:1200,height:1200}})});
 render.registerRenderer('recording',Rec);await render.setRenderer('recording',{surface:null});render.setHeightView({eye:700});
 return {world,render,frame:()=>{world.updateState(1/60);render.beginFrame();render.drawLooks();render.endFrame();return Rec.last.frames.at(-1).passes.flatMap(p=>p.packets);}};
};
const rect=(x,y,w,h,fill)=>({shape:'rectangle',x,y,width:w,height:h,fill});
const fills=(packets,fill)=>packets.map((p,i)=>p.material?.fill===fill?i:-1).filter(i=>i>=0);

test('a rail in front of a tall wall draws after it, though it starts under the wall\'s foot',async()=>{
 const {world,frame}=await scene();
 // (its top's front, 30.2 high, is drawn over the tower's foot)
 world.elements.createEntity({kind:'static',position:[0,0],components:[
  {name:'tower',layers:[{layer:0,height:0,thickness:22,solid:false,sides:'#444',steps:[rect(-100,-50,200,100,'#333')]},{layer:1,height:22,thickness:104,solid:false,sides:'#555',steps:[rect(-100,-50,200,100,'#666')]}]},
  {name:'balcony',layers:[{layer:0,height:20.2,thickness:10,solid:false,sides:'#c00',steps:[rect(-10,50.5,20,6,'#d00')]}]}]});
 const packets=frame(),wall=fills(packets,'#555'),top=packets.findIndex(p=>p.solid?.z0===30.2);
 assert.ok(wall.length&&top>=0);
 assert.ok(top>Math.max(...wall),'the balcony\'s top, which its base (20.2) put under the storeys (22), draws over them');
});

test('a post in front of the far end of a long wall draws after it, across entities',async()=>{
 const {world,frame}=await scene();
 world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'wall',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#555',steps:[rect(-400,-10,800,20,'#666')]}]}]});
 world.elements.createEntity({kind:'static',position:[380,15],components:[{name:'post',layers:[{layer:0,height:0,thickness:60,solid:false,sides:'#c00',steps:[rect(-3,-3,6,6,'#d00')]}]}]});
 const packets=frame();
 assert.ok(Math.max(...fills(packets,'#555'))<Math.min(...fills(packets,'#c00')),'its nearest point is farther from the camera than the wall\'s, yet it stands in front');
 // and behind the wall, it goes first
 const behind=await scene({camera:[0,-300]});
 behind.world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'wall',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#555',steps:[rect(-400,-10,800,20,'#666')]}]}]});
 behind.world.elements.createEntity({kind:'static',position:[0,30],components:[{name:'post',layers:[{layer:0,height:0,thickness:10,solid:false,sides:'#c00',steps:[rect(-3,-3,6,6,'#d00')]}]}]});
 const back=behind.frame(),post=fills(back,'#d00');
 assert.ok(post.length===0||Math.max(...post)<Math.min(...fills(back,'#555')),'a post behind the wall (seen from the north) is under it');
});

test('a frame orders by solids after layer and depth, and leaves packets without them where they were',()=>{
 const frame=new renderFrame();frame.begin(new cameraSystem({position:[0,0],viewport:{width:100,height:100}}).getView());
 const g={type:'path',commands:[['move',0,0],['line',1,0],['line',1,1],['close']]};
 const wall=solid([[[-50,0],[50,0]]],22,126,[-60,-80,60,2]),rail=solid([[[-10,5],[10,5],[10,10],[-10,10]]],20,26,[-11,-10,11,12]);
 frame.submit({type:'shape',geometry:g,material:{fill:'#c00'},depth:20,solid:rail});
 frame.submit({type:'shape',geometry:g,material:{fill:'#555'},depth:22,solid:wall});
 frame.submit({type:'shape',geometry:g,material:{fill:'#000'},depth:30});
 frame.submit({type:'shape',geometry:g,material:{fill:'#fff'},depth:1,layer:5,solid:wall});
 assert.deepEqual(frame.finish().passes[0].packets.map(p=>p.material.fill),['#555','#c00','#000','#fff']);
});

test('a posed hand shares world occlusion with a higher-layer table and wall',async()=>{
 async function order(camera,wall){
    const {world,frame,render}=await scene({camera});
    const actor=world.elements.createEntity({kind:'character',position:[0,20],components:[
        {name:'hand',joint:'hand',layers:[{layer:0,height:0,thickness:2,solid:false,steps:[rect(-8,-8,16,16,'#e94')]}]}
    ]});
    world.rigs.createRig(actor,{definition:{joints:[{name:'hand',height:35}]},clips:[]});
    world.elements.createEntity({kind:'static',position:[0,wall?0:20],look:{layer:wall?10:1},components:[
        {name:'fixture',layers:[{layer:0,height:0,thickness:wall?85:20,solid:false,sides:'#348',steps:[rect(-25,-10,50,20,'#452')]}]}
    ]});
    try{
        const packets=frame(),hand=packets.findIndex(p=>p.solid?.z0===37),fixture=packets.flatMap((p,i)=>p.layer===(wall?10:1)&&p.solid?[i]:[]);
        assert.ok(hand>=0&&fixture.length, JSON.stringify(packets.map(p=>[p.material?.fill,p.solid?.z0,p.layer])));
        return {hand,fixture};
    }finally{render.dispose();}
 }
 const table=await order([0,300],false);
 assert.ok(table.hand>Math.max(...table.fixture),'the tabletop cannot cover the hand');
 const near=await order([0,300],true);
 assert.ok(near.hand>Math.min(...near.fixture),'the hand can draw ahead of the wall from its own side');
 const far=await order([0,-300],true);
 assert.ok(far.hand<Math.max(...far.fixture),'the opposite view can hide the hand behind the wall');
});

test('a piece that waits on a ring does not jump ahead of it when the ring is broken (a crossarm over people round its post)',()=>{
 const sq=(x,y,w,h)=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];
 // two bodies whose parts contradict each other round a ring (a1 before a2 by its body; b1 can cover a2; b1 before b2
 // by its body; a1 can cover b2), and a high arm over both, of two footprints so its waits are not firm
 const a1={...solid(sq(0,0,4,4),5,10,[0,0,4,4]),body:1},a2={...solid(sq(0,0,4,4),10,20,[0,0,4,4]),body:1};
 const b1={...solid(sq(1,1,4,4),20,30,[1,1,5,5]),body:2},b2={...solid(sq(1,1,4,4),0,5,[1,1,5,5]),body:2};
 const arm=solid([...sq(-2,-2,3,3),...sq(3,3,3,3)],280,280,[-2,-2,6,6]);
 const items=[{n:'a1',solid:a1},{n:'b1',solid:b1},{n:'a2',solid:a2},{n:'b2',solid:b2},{n:'arm',solid:arm}];
 const order=occlusionOrder(items).map(i=>i.n);
 assert.equal(order.length,5);
 assert.equal(order.at(-1),'arm',`the arm stays over every body (${order.join(' ')})`);
});

test('footprints seen in an earlier frame give the same order as new ones, as the eye moves and some pieces move',()=>{
 // occlusionOrder remembers, for footprints it has seen before, which of their edges hold each other off; the
 // same scene shifted far away is all new footprints, so it takes the plain test: both orders must agree
 let seed=11;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648,int=n=>Math.floor(rnd()*n);
 const foot=(x,y)=>{const n=2+int(5),r=8+int(40),h=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2;h.push([x+Math.round(Math.cos(a)*r),y+Math.round(Math.sin(a)*r)]);}return h;};
 const pieces=Array.from({length:30},()=>{const x=int(400),y=int(400);return{hulls:rnd()<.2?[foot(x,y),foot(x+30,y+10)]:[foot(x,y)],z0:int(30),z1:30+int(90),moves:rnd()<.25};});
 const scene=(shift,eye)=>pieces.flatMap((p,n)=>{
  const hulls=p.hulls.map(h=>h.map(([x,y])=>[x+shift,y+shift])),xs=hulls.flat().map(v=>v[0]),ys=hulls.flat().map(v=>v[1]);
  const s={hulls,z0:p.z0,z1:p.z1,box:[Math.min(...xs),Math.min(...ys)-p.z1,Math.max(...xs),Math.max(...ys)],eye:[eye[0]+shift,eye[1]+shift],bias:0};
  return [{n,solid:s},{n:n+.5,solid:s}];
 });
 for(let frame=0;frame<12;frame++){
  const eye=[200+Math.round(Math.cos(frame)*300),200+Math.round(Math.sin(frame*1.3)*300)];
  for(const p of pieces)if(p.moves)p.hulls=p.hulls.map(h=>h.map(([x,y])=>[x+int(3),y+int(3)]));
  const seen=occlusionOrder(scene(0,eye)).map(i=>i.n),fresh=occlusionOrder(scene(4096*(frame+1),eye)).map(i=>i.n);
  if(frame)assert.deepEqual(seen,fresh,`frame ${frame}`);
 }
});

test('one who sits on a thing is painted on it where the two fill the same space, and hidden by its back seen from behind',()=>{
 const square=(l,t,r,b)=>[[l,t],[r,t],[r,b],[l,b]],piece=(name,hull,z0,z1,eye,more={})=>({name,solid:{hulls:[hull],z0,z1,box:[-60,-60,60,60],eye,bias:0,...more}});
 const order=(eye,on)=>occlusionOrder([piece('sitter',square(-14,-14,14,14),2,87,eye,on?{on:[7],body:3}:{body:3}),piece('cushion',square(-13,-12,13,19),14,22,eye,{of:7}),piece('back',square(-21,-30,21,-16),14,120,eye,{of:7})]).map(p=>p.name);
 assert.deepEqual(order([0,300],false),['back','sitter','cushion'],'unsaid, the given order holds and the cushion covers them');
 assert.deepEqual(order([0,300],true),['back','cushion','sitter']);
 const behind=order([0,-300],true);assert.ok(behind.indexOf('cushion')<behind.indexOf('sitter')&&behind.indexOf('sitter')<behind.indexOf('back'),behind.join());
});
