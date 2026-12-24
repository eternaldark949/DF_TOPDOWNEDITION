// ===== LV0 BASEMENT =====
// A still rigid body (a parked car) stamped as one picture of its whole look, walls and all.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraSystem,renderSystem,recordingRenderer,pictureDensity,FLOOR_TILE} from '../index.mjs';
import {physicsSystem} from '../../physics/index.mjs';

const rect=(x,y,w,h,fill)=>({shape:'rectangle',x,y,width:w,height:h,fill});
const round={shape:'ellipse',x:0,y:0,radius_x:40,radius_y:18,fill:'#345'};
const car=(world,position=[0,100])=>world.elements.createEntity({kind:'static',position,look:{solid_body:true},components:[
 {name:'tyres',layers:[{layer:0,height:0,thickness:12,solid:false,sides:'#111',steps:[rect(-30,-20,12,6,'#222'),rect(18,-20,12,6,'#222'),rect(-30,14,12,6,'#222'),rect(18,14,12,6,'#222')]}]},
 {name:'car',layers:[{layer:1,height:4,thickness:20,solid:false,sides:'#456',steps:[round]},{layer:2,height:24,thickness:10,solid:false,sides:'#567',steps:[{...round,radius_x:20,radius_y:12}]}]}]});
const scene=async({camera=[0,300],still=true,size=1200}={})=>{
 class Rec extends recordingRenderer{constructor(...a){super(...a);Rec.last=this;}render(frame){Rec.raw=frame.passes.flatMap(p=>p.packets).find(p=>p.type==='picture'&&p.picture.key.startsWith('body:'))?.build??null;super.render(frame);}}
 const world=new physicsSystem(),view=new cameraSystem({position:camera,viewport:{width:size,height:size}}),render=new renderSystem({physics_system:world,camera:view});
 render.registerRenderer('recording',Rec);await render.setRenderer('recording',{surface:null});render.setHeightView({eye:700});render.setStillPictures(still);
 return {world,render,view,build:()=>Rec.raw,frame:()=>{world.updateState(1/60);render.beginFrame();render.drawLooks();render.endFrame();return Rec.last.frames.at(-1).passes.flatMap(p=>p.packets);}};
};
const fill=p=>p.material?.fill??null;

test('a still rigid body draws as its parts the first frame, then as one picture holding them in the order the frame gave them',async()=>{
 const drawn=await scene({still:false});const c0=car(drawn.world);drawn.frame();
 const order=drawn.frame().filter(p=>p.solid?.body===c0.entity_id).map(fill);
 const {world,frame,build}=await scene(),c=car(world);
 const first=frame();
 assert.ok(first.filter(p=>p.solid?.body===c.entity_id).length>2,'drawn as its parts while it is new');
 const second=frame(),own=second.filter(p=>p.solid?.body===c.entity_id);
 assert.equal(own.length,1,'one stamp');assert.equal(own[0].type,'picture');
 assert.equal(own[0].solid.rigid,true);assert.ok(own[0].solid.hulls[0].length<=8);
 assert.equal(own[0].solid.z0,0);assert.equal(own[0].solid.z1,34,'from the tyres\' foot to the roof');
 assert.deepEqual(build()().map(fill),order,'the stamp holds every packet the car draws, in the order the frame sorts them');
});

test('the stamp follows the camera by the lean of its middle height, and is made again once its top or foot would stand off',async()=>{
 const {world,view,frame}=await scene(),c=car(world);frame();
 const at=()=>frame().find(p=>p.solid?.body===c.entity_id);
 const a=at();assert.equal(a.type,'picture');
 view.setView({position:[10,300]});const b=at();
 assert.equal(b.picture.key,a.picture.key,'a short step keeps the stamp');
 const k=z=>700/(700-z),km=(k(0)+k(34))/2;
 assert.ok(Math.abs(b.picture.matrix[4]-(1-km)*10)<1e-9,'moved by (1 - k) of the step at its middle height');
 assert.ok(Math.abs(b.solid.box[0]-a.solid.box[0]-(1-km)*10)<1e-9,'and what it fills with it');
 view.setView({position:[200,300]});const d=at();
 assert.equal(d.type,'picture');assert.notEqual(d.picture.key,a.picture.key,'a long one makes it again');
 assert.ok(Math.abs(d.picture.matrix[4])<1e-9&&Math.abs(d.picture.matrix[5])<1e-9,'made where the camera stands now');
});

test('a body that moves draws as its parts, and is stamped again once it holds still',async()=>{
 const {world,frame}=await scene(),c=car(world);frame();
 assert.equal(frame().filter(p=>p.solid?.body===c.entity_id).length,1);
 c.setPosition([5,100]);
 assert.ok(frame().filter(p=>p.solid?.body===c.entity_id).length>1,'moved: drawn');
 assert.ok(frame().filter(p=>p.solid?.body===c.entity_id).length>1,'and the frame it first stands still');
 assert.equal(frame().filter(p=>p.solid?.body===c.entity_id).length,1,'still for a frame: stamped');
 c.set('look',{solid_body:true,values:{lamp:1}});
 assert.ok(frame().filter(p=>p.solid?.body===c.entity_id).length>1,'its look changed: drawn');
 assert.equal(frame().filter(p=>p.solid?.body===c.entity_id).length,1,'and stamped once it holds');
});

test('a stamped body still sorts against the world: a wall behind it draws first',async()=>{
 const {world,frame}=await scene();
 world.elements.createEntity({kind:'static',position:[0,40],components:[{name:'wall',layers:[{layer:0,height:0,thickness:120,solid:false,sides:'#c00',steps:[rect(-120,-6,240,12,'#d00')]}]}]});
 const c=car(world);frame();
 const packets=frame(),stamp=packets.findIndex(p=>p.solid?.body===c.entity_id),wall=packets.map((p,i)=>fill(p)==='#c00'||fill(p)==='#d00'?i:-1).filter(i=>i>=0);
 assert.equal(packets[stamp].type,'picture');assert.ok(wall.length);
 assert.ok(stamp>Math.max(...wall),'the car, between the eye and the wall, draws over it');
});

// ----- Floor tiles -----

test('a big busy floor is stamped as tiles of the world\'s grid where the screen shows them, a pixel a world unit at most, and the ring past the screen painted ahead',async()=>{
 const {world,frame}=await scene({camera:[1000,1000],size:1000});   // (the screen 500 to 1500: tiles 0 to 2, and 3 half a tile past it)
 const steps=[];for(let i=0;i<8;i++)steps.push(rect(i*400-1600,-1500,300,3000,'#3'+i+'3'));
 world.elements.createEntity({kind:'static',position:[1000,1000],look:{layer:-100},components:[{name:'floor',layers:[{layer:0,height:0,thickness:0,steps}]}]});
 const packets=frame(),tiles=packets.filter(p=>p.picture?.key.startsWith('floor:'));
 assert.equal(packets.filter(p=>p.type==='shape'&&/^#3\d3$/.test(p.material.fill)).length,0,'none of its shapes is drawn as a shape');
 const shown=tiles.filter(p=>!p.prepare),ahead=tiles.filter(p=>p.prepare);
 assert.ok(shown.length>=4,`${shown.length} tiles on screen`);assert.ok(ahead.length>0,'and some painted ahead');
 for(const t of tiles){const [x,y,w,h]=t.picture.bounds;
  assert.ok(w<=FLOOR_TILE+2&&h<=FLOOR_TILE+2&&Math.floor((x+1)/FLOOR_TILE)===Math.floor((x+w-1-1e-6)/FLOOR_TILE),'one tile of the grid, a unit round it');
  assert.deepEqual(t.picture.source,t.picture.bounds,'painted at once, never drawn whole as shapes');
  assert.equal(t.picture.max_density,1);}
 const keys=frame().filter(p=>p.picture?.key.startsWith('floor:')).map(p=>p.picture.key);
 assert.deepEqual(keys,tiles.map(p=>p.picture.key),'a still frame keeps every key: nothing repaints');
});

test('a floor of a few shapes is drawn as its shapes',async()=>{
 const {world,frame}=await scene();
 world.elements.createEntity({kind:'static',position:[0,0],look:{layer:-100},components:[{name:'lot',layers:[{layer:0,height:0,thickness:0,steps:[rect(-3000,-3000,6000,6000,'#343')]}]}]});
 const packets=frame();
 assert.equal(packets.filter(p=>p.picture?.key.startsWith('floor:')).length,0);
 assert.equal(packets.filter(p=>p.material?.fill==='#343').length,1);
});

test('a picture\'s max_density caps the density it is painted at, however far the view zooms in',()=>{
 const d=[.25,.5,1,1.5,2,3,4];
 assert.equal(pictureDensity(d,.8),1);assert.equal(pictureDensity(d,5),undefined,'past the last: drawn as vector');
 assert.equal(pictureDensity(d,.8,1),1);assert.equal(pictureDensity(d,2.5,1),1,'capped');assert.equal(pictureDensity(d,5,1),1,'capped, not vector');
 assert.equal(pictureDensity(d,.3,1),.5,'under the cap it follows the view');assert.equal(pictureDensity(d,9,.1),.25,'under the first: the first');
});

test('distant moving bodies translate the world hull and the projected image independently',async()=>{
 const {world,view,frame}=await scene(),c=car(world);
 view.setView({zoom:.5});
 const at=()=>frame().find(p=>p.solid?.body===c.entity_id);
 frame();const a=at();assert.equal(a.type,'picture');
 c.setPosition([20,100]);view.setView({position:[20,300]});
 const b=at();assert.equal(b.picture.key,a.picture.key);
 assert.equal(b.picture.matrix[4],20);
 assert.equal(b.solid.hulls[0][0][0],a.solid.hulls[0][0][0]+20);
 c.setPosition([30,100]);const d=at();
 assert.equal(d.picture.key,b.picture.key);assert.ok(d.picture.matrix[4]>30);
 world.updateBody(c,{rotation:.5});assert.ok(!at().picture?.key.startsWith('body:'));
});

test('coplanar floors share a tile only when adjacent in paint order',async()=>{
 const {world,frame,view}=await scene({camera:[250,250],size:100});
 const steps=Array.from({length:8},(_,i)=>rect(i*80-350,-500,100,1000,'#345'));
 for(const depth of [0,2])world.elements.createEntity({kind:'static',position:[250,250],look:{layer:-100,depth},
  components:[{name:'floor',layers:[{layer:0,height:0,thickness:0,steps}]}]});
 const shown=()=>frame().filter(p=>!p.prepare&&p.picture?.key.startsWith('floor:'));
 assert.equal(shown().length,1);
 world.elements.createEntity({kind:'static',position:[250,250],look:{layer:-100,depth:1},
  components:[{name:'inlay',layers:[{layer:0,height:0,thickness:0,steps:[round]}]}]});
 assert.equal(shown().length,2,'the inlay stays between them');
 view.setView({zoom:.25});assert.ok(shown().some(p=>p.picture.bounds[2]>512));
});

test('a look\'s opacity fades every packet it submits, and at 0 it is not drawn',async()=>{
 const drawn=await scene({still:false});const c=car(drawn.world);
 const mine=()=>drawn.frame().filter(p=>p.solid?.body===c.entity_id);
 const full=mine();assert.ok(full.length&&full.every(p=>(p.opacity??1)===1));
 c.set('look',{...c.get('look'),opacity:.4});const faded=mine();
 assert.equal(faded.length,full.length);assert.ok(faded.every(p=>Math.abs(p.opacity-.4)<1e-9),faded.map(p=>p.opacity).join());
 c.set('look',{...c.get('look'),opacity:0});assert.equal(mine().length,0);
});

test('a floor leaves out the tiles none of its shapes paints: the middle of a pavement round a block',async()=>{
 const {world,frame}=await scene({camera:[1024,1024],size:2000});
 // a ring 100 wide round a 2048 block, as four strips, and two corner stones to make it busy
 const steps=[rect(-1024,-1024,2048,100,'#345'),rect(-1024,924,2048,100,'#345'),rect(-1024,-1024,100,2048,'#345'),rect(924,-1024,100,2048,'#345'),
  rect(-1024,-1024,90,90,'#567'),rect(934,934,90,90,'#567')];
 world.elements.createEntity({kind:'static',position:[1024,1024],look:{layer:-100},components:[{name:'floor',layers:[{layer:0,height:0,thickness:0,steps}]}]});
 const cells=new Set(frame().filter(p=>p.picture?.key.startsWith('floor:')).map(p=>p.picture.key.split(':').at(-1)));
 for(const cell of ['1,1','2,1','1,2','2,2'])assert.ok(!cells.has(cell),`${cell} is empty`);
 for(let i=0;i<4;i++)for(const cell of [`${i},0`,`${i},3`,`0,${i}`,`3,${i}`])assert.ok(cells.has(cell),`${cell} holds pavement`);
});

test('a floor drawn anew retires the tiles of the shapes before, once',async()=>{
 const {world,render,frame}=await scene({camera:[250,250],size:100});
 const retired=[];recordingRenderer.prototype.retirePictures=key=>retired.push(key);
 try{
  const steps=Array.from({length:8},(_,i)=>({...rect(i*80-350,-500,100,1000,'#345'),fill:'$paint'}));
  const lot=world.elements.createEntity({kind:'static',position:[250,250],look:{layer:-100,values:{paint:'#345'}},components:[{name:'floor',layers:[{layer:0,height:0,thickness:0,steps}]}]});
  const key=()=>frame().find(p=>!p.prepare&&p.picture?.key.startsWith('floor:')).picture.key.split(':').slice(0,2).join(':');
  const before=key();key();assert.deepEqual(retired,[]);
  lot.set('look',{layer:-100,values:{paint:'#543'}});
  const after=key();key();assert.notEqual(after,before);assert.deepEqual(retired,[before]);
 }finally{delete recordingRenderer.prototype.retirePictures;}
});

test('a wide slab of one plain shape draws as its shape, a small or busy one stays a picture',async()=>{
 const {world,frame}=await scene({camera:[0,0]});
 const slab=(steps,x)=>world.elements.createEntity({kind:'static',position:[x,0],components:[{name:'slab',layers:[{layer:0,height:0,thickness:0,solid:false,steps}]}]}).entity_id;
 slab([rect(-150,-150,300,300,'#a4a0ae')],-300);slab([rect(-20,-20,40,40,'#123456')],0);slab(Array.from({length:4},(_,i)=>rect(-150,i*75-150,300,75,'#65432'+i)),300);
 const packets=frame();
 assert.equal(packets.filter(p=>fill(p)==='#a4a0ae').length,1);
 assert.equal(packets.filter(p=>p.picture?.key.startsWith('still:')).length,2);
});

test('a floor is named by what it is drawn from: made again where it was it finds its tiles, elsewhere it does not',async()=>{
 const steps=()=>Array.from({length:8},(_,i)=>rect(i*80-350,-500,100,1000,'#34'+i));
 const key=async(position,list=steps())=>{const {world,frame}=await scene({camera:[250,250],size:100});
  world.elements.createEntity({kind:'static',position,look:{layer:-100},components:[{name:'floor',layers:[{layer:0,height:0,thickness:0,steps:list}]}]});
  return frame().find(p=>!p.prepare&&p.picture?.key.startsWith('floor:')).picture.key;};
 const first=await key([250,250]);assert.equal(await key([250,250]),first);
 assert.notEqual(await key([251,250]),first);assert.notEqual(await key([250,250],[...steps(),rect(0,0,5,5,'#fff')]),first);
});
