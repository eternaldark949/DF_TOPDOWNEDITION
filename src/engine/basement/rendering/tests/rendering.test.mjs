// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import {pathsTouch} from '../paths.mjs';
import {cameraSystem,renderSystem,renderFrame,canvasRenderer,pictureCache,orderLooks} from '../index.mjs';
import {retainPath} from '../packets.mjs';
import {physicsSystem} from '../../physics/index.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const view=()=>new cameraSystem({position:[50,50],viewport:{width:100,height:100,pixel_ratio:2}});
const fixture=()=>{const world=new physicsSystem(),camera=view();return {world,camera,render:new renderSystem({physics_system:world,camera})};};
const rect=(fill='#f00',extra={})=>({type:'shape',geometry:{type:'rect',size:[20,20]},position:[50,50],material:{fill},...extra});
class Capture {
 static instances=[];
 constructor(){this.capabilities=new canvasRenderer().capabilities;this.frames=[];this.resources=new Map();this.disposed=false;Capture.instances.push(this);}
 initialize(surface,{viewport}){this.surface=surface;this.resize(viewport);}
 resize(viewport){this.viewport=viewport;}
 getSurfaceBounds(){return {left:0,top:0,width:this.viewport.width,height:this.viewport.height};}
 registerResource(id,data){this.resources.set(id,data);}
 releaseResource(id){this.resources.delete(id);}
 render(frame){this.frames.push(structuredClone(frame));}
 measureText(text){return {width:text.length,ascent:1,descent:0};}
 dispose(){this.disposed=true;this.resources.clear();}
}

function context(){
 const calls=[],ctx={calls,stack:0,createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})};
 for(const name of ['setLineDash','setTransform','transform','clearRect','fillRect','beginPath','rect','roundRect','ellipse','closePath','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','clip','fill','stroke','drawImage','fillText','strokeText','putImageData'])ctx[name]=(...args)=>calls.push([name,...args]);
 ctx.save=()=>{ctx.stack++;calls.push(['save']);};ctx.restore=()=>{ctx.stack--;calls.push(['restore']);};
 for(const name of ['createLinearGradient','createRadialGradient'])ctx[name]=(...args)=>{calls.push([name,...args]);return {addColorStop(...stop){calls.push(['stop',...stop]);}};};
 return ctx;
}
function surface(ctx=context()){return {width:0,height:0,ctx,getContext(type){assert.equal(type,'2d');return ctx;},getBoundingClientRect(){return {left:10,top:20,width:100,height:100};}};}

test('camera world/screen/client coordinates round-trip with rotation, zoom, CSS scaling and DPR',()=>{
 const camera=new cameraSystem({position:[12,-40],zoom:2.5,rotation:.7,viewport:{width:300,height:200,pixel_ratio:3}}),p=[45,70],screen=camera.worldToScreen(p),back=camera.screenToWorld(screen);
 near(back[0],p[0]);near(back[1],p[1]);const bounds={left:17,top:29,width:600,height:400},client=camera.worldToClient(p,bounds),restored=camera.clientToWorld(client,bounds);near(restored[0],p[0]);near(restored[1],p[1]);assert.ok(Object.isFrozen(camera.getView().world_to_screen));
});

test('rotated view bounds clamp to authored bounds and a small map centers without changing physical poses',()=>{
 const camera=new cameraSystem({position:[999,999],rotation:Math.PI/2,viewport:{width:200,height:100},bounds:{left:0,top:0,right:500,bottom:500}}),v=camera.getView();near(v.position[0],450);near(v.position[1],400);
 camera.setBounds({left:0,top:0,right:20,bottom:20});assert.deepEqual(camera.getView().position,[10,10]);assert.throws(()=>camera.setView({zoom:0}),/zoom/);
});

test('camera follows the official body with fixed-step smoothing/interpolation and never writes physics',()=>{
 const {world,camera}=fixture(),person=world.createEntity({ kind: 'character', position:[10,20]});camera.follow(person,{smoothing:0});person.motor.setMovement([1,0]);world.updateState();camera.updateState(world.config.fixed_step);
 const before=world.savePhysicsState(),a=camera.getView(0).position,b=camera.getView(1).position;near(a[0],10);near(b[0],person.position[0]);assert.ok(b[0]>a[0]);camera.getView(.5);assert.deepEqual(world.savePhysicsState(),before);
 person.destroy();camera.updateState(1/60);assert.doesNotThrow(()=>camera.getView());
});

test('frames copy submitted data, sort stably within a pass and reuse their packet capacity',()=>{
 const frame=new renderFrame(),camera=view(),source=rect('#f00',{layer:2});frame.begin(camera.getView());frame.submit(source);source.position[0]=999;frame.submit(rect('#00f',{layer:1}));frame.submit(rect('#0f0',{layer:2}));
 const first=frame.finish();assert.deepEqual(first.passes[0].packets.map(p=>p.material.fill),['#00f','#f00','#0f0']);assert.equal(first.passes[0].packets[1].transform[4],50);
 for(let i=0;i<20;i++){frame.begin(camera.getView());frame.submit(rect());frame.finish();}assert.equal(frame.getStatistics().packet_capacity,3);assert.ok(Object.isFrozen(frame.snapshot().passes));
 assert.throws(()=>frame.submit(rect()),/open/);
});

test('reused path commands copy the current coordinates and trim a longer command in shapes and clips',()=>{
 const frame=new renderFrame(),camera=view().getView(),path=commands=>({type:'path',commands});
 for(const cmd of [['cubic',1,2,3,4,5,6],['move',2,3],['line',4,5],['close'],['rect',1,2,3,4]]){
  const input=path([[...cmd]]);
  frame.begin(camera);frame.submit({...rect(),geometry:input,clips:[{geometry:input}]});
  input.commands[0][0]='changed';
  const p=frame.finish().passes[0].packets[0];
  assert.deepEqual(p.geometry.commands,[cmd]);assert.deepEqual(p.clips[0].geometry.commands,[cmd]);
 }
 frame.begin(camera);
 for(const bad of [['line',1],['move',1,2,3],['move',Infinity,0],['line',0,NaN]]){
  assert.throws(()=>frame.submit({...rect(),clips:[{geometry:path([bad])}]}),/path command|path coordinate/);
 }
 frame.abort();
});

test('a retained silhouette survives reuse of its shape and clip slots',()=>{
 const frame=new renderFrame(),camera=view().getView();
 const input={type:'path',commands:[['move',1,2],['line',3,4]]},mask=retainPath(input);
 const draw=geometry=>{
  frame.begin(camera);frame.submit({...rect(),geometry,clips:[{geometry}]});
  return frame.finish().passes[0].packets[0];
 };
 const saved=draw(mask);
 assert.equal(saved.geometry,mask);assert.equal(saved.clips[0].geometry,mask);
 input.commands[0][1]=20;
 const live=draw(input);
 assert.equal(live.geometry.commands[0][1],20);assert.equal(live.clips[0].geometry.commands[0][1],20);
 assert.equal(mask.commands[0][1],1);assert.ok(Object.isFrozen(mask.commands[0]));
 assert.throws(()=>retainPath({type:'path',commands:[['move',1,NaN]]}),/path coordinate/);
});

test('ordered target passes create continuation barriers and reject unclosed nesting',()=>{
 const frame=new renderFrame();frame.begin(view().getView());frame.submit(rect());frame.beginPass({target_id:'glow',viewport:{width:20,height:20}});frame.submit(rect());frame.endPass();frame.submit(rect());
 assert.deepEqual(frame.finish().passes.map(p=>[p.target_id,p.clear_color]),[[null,'transparent'],['glow','transparent'],[null,false]]);
 frame.begin(view().getView());frame.beginPass({target_id:'glow'});assert.throws(()=>frame.finish(),/Unclosed/);frame.abort();assert.doesNotThrow(()=>frame.begin(view().getView()));frame.abort();
});

test('data packets reject Canvas callbacks, DOM/image handles and unsupported path commands',()=>{
 const frame=new renderFrame();frame.begin(view().getView());assert.throws(()=>frame.submit({type:'custom',draw(){}}),/packet/);
 assert.throws(()=>frame.submit({type:'sprite',resource_id:{getContext(){}},size:[1,1]}),/ID/);
 assert.throws(()=>frame.submit({...rect(),geometry:{type:'path',commands:[['callback',()=>{}]]}}),/path command/);frame.abort();
});

test('visibility reads render bounds from the single native grid',()=>{
 const {world,render}=fixture();const e=world.elements.createEntity({ kind: 'decoration', position:[150,50],render_shape:{shape_type:'box',dimensions:[200,10]}});const original=world.queryEntitiesInBounds.bind(world),queries=[];
 world.queryEntitiesInBounds=(packet,results)=>{queries.push(packet);return original(packet,results);};
 assert.equal(render.getVisibleEntities()[0].entity,e);assert.equal(queries[0].bounds_type,'render');assert.deepEqual(queries[0].bounds,{left:0,top:0,right:100,bottom:100});render.dispose();
});

test('backend selection preserves physical state, uploads resources and requires a fresh surface across types',async()=>{
 const {world,render}=fixture();render.registerRenderer('first',Capture);class Other extends Capture{}render.registerRenderer('other',Other);
 await render.registerResource('red',{type:'material',material:{fill:'#f00'}});const oldWorld=world.spatial_grid,s={};await render.setRenderer('first',{surface:s});const old=Capture.instances.at(-1);assert.equal(old.resources.size,1);
 await assert.rejects(render.setRenderer('other',{surface:s}),/fresh surface/);await render.setRenderer('other',{surface:{}});assert.equal(old.disposed,true);assert.equal(Capture.instances.at(-1).resources.size,1);assert.equal(world.spatial_grid,oldWorld);assert.equal(world.simulation_tick,0);render.dispose();
});

test('unsupported backend features fail before drawing and resources/feedback loops validate centrally',async()=>{
 const {render}=fixture();class Limited extends Capture{constructor(){super();this.capabilities=['shape','geometry:rect','blend:normal'];}}render.registerRenderer('limited',Limited);await render.setRenderer('limited',{surface:{}});const b=Capture.instances.at(-1);
 render.beginFrame().submit(rect('#f00',{material:{fill:{type:'linear',from:[0,0],to:[20,0],stops:[[0,'#000'],[1,'#fff']]}}}));assert.throws(()=>render.endFrame(),/capability/);assert.equal(b.frames.length,0);render.abortFrame();
 render.beginFrame().submit({type:'sprite',resource_id:'missing',size:[10,10]});assert.throws(()=>render.endFrame(),/Missing/);render.abortFrame();
 await render.registerResource('layer',{type:'target',width:10,height:10});const frame=render.beginFrame();frame.beginPass({target_id:'layer'});frame.submit({type:'sprite',resource_id:'layer',size:[10,10]});frame.endPass();assert.throws(()=>render.endFrame(),/targets|own render target/);render.dispose();
});

test('a failing or disposed renderer preparation cannot replace the active backend',async()=>{
 const {render}=fixture();render.registerRenderer('good',Capture);await render.setRenderer('good',{surface:{}});const old=Capture.instances.at(-1);let resolve;
 class Slow extends Capture{initialize(){return new Promise(r=>{resolve=r;});}}render.registerRenderer('slow',Slow);const pending=render.setRenderer('slow',{surface:{}}),next=Capture.instances.at(-1);render.dispose();resolve();await assert.rejects(pending,/cancelled/);assert.equal(old.disposed,true);assert.equal(next.disposed,true);assert.equal(render.disposed,true);
});

test('Canvas executes data packets with balanced transforms, clips, text and cached geometry',async()=>{
 const {render}=fixture(),main=surface(),paths=[];
 class Canvas extends canvasRenderer{constructor(){super({create_surface:()=>surface(),create_path:()=>{const p=context();paths.push(p);return p;}});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});await render.registerResource('shape',{type:'geometry',geometry:{type:'rect',size:[20,20]}});
 const frame=render.beginFrame();frame.submit({type:'shape',geometry_id:'shape',material:{fill:'#f00'},clips:[{geometry:{type:'ellipse',radii:[5,5]},transform:[1,0,0,1,2,0]}]});frame.submit({type:'text',text:'hello',font:{size:18,family:'sans-serif'},material:{fill:'#fff'}});render.endFrame();
 assert.equal(main.width,200);assert.equal(main.height,200);assert.equal(main.ctx.stack,0);assert.equal(paths.length,1);assert.ok(main.ctx.calls.some(c=>c[0]==='fillText'&&c[1]==='hello'));assert.ok(main.ctx.calls.some(c=>c[0]==='clip'));
 render.beginFrame().submit({type:'shape',geometry_id:'shape'});render.endFrame();assert.equal(paths.length,1);render.dispose();
});

test('Canvas image replacement is atomic and pending decoded images close after disposal',async()=>{
 const {render}=fixture(),main=surface(),closed=[];let pendingResolve;
 class Canvas extends canvasRenderer{constructor(){super({decode_image:url=>url==='first'?Promise.resolve({id:'first',close(){closed.push('first');}}):url==='bad'?Promise.reject(Error('decode failed')):new Promise(r=>{pendingResolve=r;}),create_surface:()=>surface()});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});await render.registerResource('image',{type:'image',url:'first'});await assert.rejects(render.registerResource('image',{type:'image',url:'bad'}),/decode/);
 render.beginFrame().submit({type:'sprite',resource_id:'image',size:[10,10]});render.endFrame();assert.equal(main.ctx.calls.find(c=>c[0]==='drawImage')[1].id,'first');
 const pending=render.registerResource('next',{type:'image',url:'later'});render.dispose();pendingResolve({close(){closed.push('later');}});await assert.rejects(pending,/cancelled/);assert.deepEqual(closed,['first','later']);
});

test('generic rendering and camera have no Canvas calls or private physical/spatial owners',async()=>{
 const {readFileSync}=await import('node:fs');
 for(const name of ['system.mjs','frame.mjs','camera.mjs'])assert.doesNotMatch(readFileSync(new URL('../'+name,import.meta.url),'utf8'),/getContext|Path2D|\bdocument\b|new physicsSystem|new spatialGrid/);
});

test('public rendering and camera members have a shareable API reference',async()=>{
 const {readFileSync}=await import('node:fs'),api=await import('../index.mjs'),reference=readFileSync(new URL('../README.md',import.meta.url),'utf8');
 for(const [name,Class]of Object.entries(api)){assert.ok(reference.includes(name),name);for(const member of Object.getOwnPropertyNames(Class.prototype??{}))if(member!=='constructor')assert.ok(reference.includes(member),`${name}.${member}`);}
});

test('target caches receive only successful backend frames and unsubscribe cleanly',async()=>{
 const {render}=fixture(),events=[];const off=render.onFrameRendered(event=>events.push(event));
 await render.registerResource('cache',{type:'target',width:10,height:10});let frame=render.beginFrame();frame.beginPass({target_id:'cache'});frame.endPass();render.endFrame();assert.equal(events.length,0,'headless collection did not draw a target');
 render.registerRenderer('capture',Capture);await render.setRenderer('capture',{surface:{}});frame=render.beginFrame();frame.beginPass({target_id:'cache'});frame.endPass();render.abortFrame();assert.equal(events.length,0);
 const backend=Capture.instances.at(-1),draw=backend.render;backend.render=()=>{throw new Error('GPU failure');};frame=render.beginFrame();frame.beginPass({target_id:'cache'});frame.endPass();assert.throws(()=>render.endFrame(),/GPU/);assert.equal(events.length,0);
 backend.render=draw;frame=render.beginFrame();frame.beginPass({target_id:'cache'});frame.endPass();render.endFrame();assert.deepEqual(events[0].targets,['cache']);assert.ok(Object.isFrozen(events[0].targets));off();render.beginFrame();render.endFrame();assert.equal(events.length,1);render.dispose();
});

test('Canvas migration overlay preserves host transform, opacity, surface size and state without clearing',()=>{
 const ctx=context(),cv=surface(ctx);cv.width=100;cv.height=80;ctx.canvas=cv;ctx.globalAlpha=.4;ctx.globalCompositeOperation='screen';ctx.fillStyle='#123456';ctx.getTransform=()=>({a:2,b:0,c:0,d:3,e:11,f:17});
 const saved=[],save=ctx.save,restore=ctx.restore;ctx.save=()=>{saved.push({globalAlpha:ctx.globalAlpha,globalCompositeOperation:ctx.globalCompositeOperation,fillStyle:ctx.fillStyle});save();};ctx.restore=()=>{restore();Object.assign(ctx,saved.pop());};
 const drawnOpacity=[],fill=ctx.fill;ctx.fill=(...args)=>{drawnOpacity.push(ctx.globalAlpha);fill(...args);};
 const original=rect('#ff0000',{opacity:.5});assert.equal(canvasRenderer.drawPackets(ctx,[original]),1);assert.equal(original.opacity,.5);assert.deepEqual(drawnOpacity,[.2]);assert.ok(ctx.calls.some(c=>c[0]==='setTransform'&&c.slice(1).join(',')==='2,0,0,3,11,17'));assert.equal(ctx.calls.some(c=>c[0]==='clearRect'),false);assert.equal(ctx.globalAlpha,.4);assert.equal(ctx.globalCompositeOperation,'screen');assert.equal(ctx.fillStyle,'#123456');assert.equal(ctx.stack,0);assert.deepEqual([cv.width,cv.height],[100,80]);
});
test('Canvas overlay validates a complete inline batch before painting and recovers after rejection',()=>{
 const ctx=context(),cv=surface(ctx);cv.width=cv.height=100;ctx.canvas=cv;ctx.globalAlpha=1;ctx.getTransform=()=>({a:1,b:0,c:0,d:1,e:0,f:0});
 assert.throws(()=>canvasRenderer.drawPackets(ctx,[rect(),{type:'sprite',resource_id:'unregistered',size:[1,1]}]),/inline packets/);assert.equal(ctx.calls.some(c=>c[0]==='fill'),false);assert.equal(canvasRenderer.drawPackets(ctx,[rect()]),1);assert.equal(ctx.stack,0);
});

test('a picture is painted once at the density the view needs and stamped after, under the given matrix',()=>{
 const host=()=>{const ctx=context(),cv=surface(ctx);cv.width=cv.height=200;ctx.canvas=cv;ctx.globalAlpha=1;let m={a:1.2,b:0,c:0,d:1.2,e:0,f:0};ctx.getTransform=()=>m;ctx.zoom=k=>{m={a:k,b:0,c:0,d:k,e:0,f:0};};return ctx;};
 const made=[],cache=new pictureCache({now:()=>0,create_surface:(w,h)=>{const s=surface();s.width=w;s.height=h;s.ctx.canvas=s;s.ctx.globalAlpha=1;s.ctx.getTransform=()=>({a:1,b:0,c:0,d:1,e:0,f:0});made.push(s);return s;}});   // (a still clock: a slow runner's first paint must not spend the budget the second needs)
 const ctx=host();let builds=0;const build=()=>{builds++;return [rect('#0f0',{position:[0,0]})];};
 const at={key:'chair:1',bounds:[-12,-12,24,24],matrix:[1,0,0,1,40,50]};
 assert.equal(cache.draw(ctx,at,build),'paint');assert.equal(cache.draw(ctx,at,build),'stamp');assert.equal(builds,1);
 assert.deepEqual([made[0].width,made[0].height],[36,36],'1.2 device px per unit takes the 1.5 density');
 assert.ok(made[0].ctx.calls.some(c=>c[0]==='fill'),'the packets were painted into the picture');
 const stamp=ctx.calls.filter(c=>c[0]==='drawImage').at(-1);assert.equal(stamp[1],made[0]);assert.deepEqual(stamp.slice(2),[-12,-12,24,24]);
 assert.ok(ctx.calls.some(c=>c[0]==='setTransform'&&c.slice(1).join(',')==='1.2,0,0,1.2,48,60'),'stamped under the view times the matrix');assert.equal(ctx.stack,0);
 ctx.zoom(2.5);assert.equal(cache.draw(ctx,at,build),'paint');assert.deepEqual([made[1].width,made[1].height],[72,72],'zooming in paints a sharper one');
 ctx.zoom(9);assert.equal(cache.draw(ctx,at,build),'vector','past the last density it draws as vector');
 assert.equal(cache.statistics.pictures,2);assert.equal(cache.statistics.bytes,(36*36+72*72)*4);
 cache.release('chair:');assert.equal(cache.statistics.pictures,0);assert.equal(cache.statistics.bytes,0);assert.equal(made[0].width,0,'released surfaces are emptied');
});

test('the picture cache keeps to its time and memory budgets and never bakes a blend',()=>{
 let clock=0;const make=(w,h)=>{const s=surface();s.width=w;s.height=h;s.ctx.canvas=s;s.ctx.globalAlpha=1;s.ctx.getTransform=()=>({a:1,b:0,c:0,d:1,e:0,f:0});return s;};
 const cache=new pictureCache({create_surface:make,budget_ms:2,max_bytes:10*10*4*2,densities:[1],now:()=>clock});
 const ctx=context(),cv=surface(ctx);cv.width=cv.height=100;ctx.canvas=cv;ctx.globalAlpha=1;ctx.getTransform=()=>({a:1,b:0,c:0,d:1,e:0,f:0});
 const slow=()=>{clock+=3;return [rect()];},at=key=>({key,bounds:[0,0,10,10]});
 assert.equal(cache.draw(ctx,at('a'),slow),'paint');assert.equal(cache.draw(ctx,at('b'),slow),'vector','the frame budget is spent');
 cache.beginFrame();assert.equal(cache.draw(ctx,at('b'),slow),'paint');cache.beginFrame();cache.draw(ctx,at('a'),slow);
 cache.beginFrame();assert.equal(cache.draw(ctx,at('c'),slow),'paint');assert.equal(cache.statistics.pictures,2);
 cache.beginFrame();assert.equal(cache.draw(ctx,at('a'),slow),'stamp','the least recently stamped picture went first');assert.equal(cache.draw(ctx,at('b'),slow),'paint','and b, pushed out for c, paints again');
 cache.beginFrame();assert.equal(cache.draw(ctx,at('glow'),()=>[rect('#fff',{blend:'add'})]),'vector');cache.beginFrame();assert.equal(cache.draw(ctx,at('glow'),()=>[rect('#fff',{blend:'add'})]),'vector','a blended picture stays vector');
 assert.throws(()=>cache.draw(ctx,{key:'',bounds:[0,0,1,1]},slow),/key/);assert.throws(()=>cache.draw(ctx,{key:'x',bounds:[0,0,0,1]},slow),/bounds/);assert.throws(()=>new pictureCache({densities:[2,1]}),/rise/);
});

test('text is measured as the backend draws it',()=>{
 let font;const ctx={set font(v){font=v;},get font(){return font;},measureText:s=>({width:s.length*3,actualBoundingBoxAscent:4,actualBoundingBoxDescent:1})};
 const size=new canvasRenderer({create_surface:()=>({getContext:()=>ctx})}).measureText('honey',{family:'Georgia, serif',size:5,weight:600});
 assert.deepEqual({...size},{width:15,ascent:4,descent:1});assert.equal(font,'normal 600 5px Georgia, serif');
});

test('a view readied ahead grows on the side the camera moves toward',async()=>{
 const {aheadOf,viewAhead}=await import('../index.mjs'),view={left:0,top:0,right:100,bottom:50};
 assert.deepEqual({...aheadOf({margin:10,velocity:[200,-40],lead:.5})},{left:10,top:30,right:110,bottom:10});
 assert.deepEqual(viewAhead(view,aheadOf({margin:10,velocity:[200,-40],lead:.5})),{left:-10,top:-30,right:210,bottom:60});
 assert.deepEqual(viewAhead(view,5),{left:-5,top:-5,right:105,bottom:55});
 assert.throws(()=>aheadOf({margin:-1}),/margin/);assert.throws(()=>viewAhead(view,{left:1,top:1,right:1}),/ahead bottom/);
});

// A context that keeps its transform, so pictures can read it back.
function tracked(){
 const ctx=context();let m=[1,0,0,1,0,0];const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 const set=ctx.setTransform,turn=ctx.transform,saved=[],save=ctx.save,restore=ctx.restore;ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
 ctx.setTransform=(...a)=>{set(...a);m=a.length===1?[a[0].a,a[0].b,a[0].c,a[0].d,a[0].e,a[0].f]:a;};ctx.transform=(...a)=>{turn(...a);m=mul(m,a);};
 ctx.getTransform=()=>({a:m[0],b:m[1],c:m[2],d:m[3],e:m[4],f:m[5]});
 ctx.save=()=>{save();saved.push([m,ctx.globalAlpha,ctx.globalCompositeOperation]);};ctx.restore=()=>{restore();[m,ctx.globalAlpha,ctx.globalCompositeOperation]=saved.pop();};
 ctx.drawImage=(...a)=>ctx.calls.push(['drawImage',...a,ctx.globalAlpha,ctx.globalCompositeOperation]);
 const s=surface(ctx);ctx.canvas=s;return s;
}

test('picture packets are stamped from the backend\'s cache and keep their build off the data',async()=>{
 const {render}=fixture(),main=tracked(),made=[];
 class Canvas extends canvasRenderer{constructor(){super({create_surface:(w,h)=>{const s=tracked();s.width=w;s.height=h;made.push(s);return s;}});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});
 let builds=0;const picture={key:'sign:1',bounds:[-10,-10,20,20],build:()=>{builds++;return [rect('#0f0',{position:[0,0]})];}};
 for(let i=0;i<3;i++){render.beginFrame().submit({type:'picture',picture,position:[50,50],opacity:.5});render.endFrame();}
 assert.equal(builds,1,'painted once, stamped after');assert.equal(made.length,1);
 const stamps=main.ctx.calls.filter(c=>c[0]==='drawImage'&&c[1]===made[0]);assert.equal(stamps.length,3);assert.equal(stamps[0].at(-2),.5,'at the packet\'s opacity');
 const snap=render.getFrameSnapshot().passes[0].packets[0];assert.equal(snap.picture.key,'sign:1');assert.equal(snap.build,undefined,'the snapshot is data only');
 render.beginFrame().submit({type:'picture',picture,prepare:true});render.endFrame();assert.equal(main.ctx.calls.filter(c=>c[0]==='drawImage'&&c[1]===made[0]).length,3,'a prepare packet draws nothing');
 const frame=render.beginFrame();assert.throws(()=>frame.submit({type:'picture',picture:{key:'x',bounds:[0,0,1,1]}}),/build/);assert.throws(()=>frame.submit({type:'picture',picture,material:{fill:'#fff'}}),/own paint/);render.abortFrame();
 render.dispose();
 const plain=fixture();class Old{constructor(){this.capabilities=['shape','blend:normal'];}initialize(){}resize(){}render(){}registerResource(){}releaseResource(){}getSurfaceBounds(){}measureText(){}dispose(){}}
 plain.render.registerRenderer('old',Old);await plain.render.setRenderer('old',{surface:{}});plain.render.beginFrame().submit({type:'picture',picture});assert.throws(()=>plain.render.endFrame(),/capability unavailable: picture/);plain.render.dispose();
});

test('a layer pass draws into a scaled surface laid over its pass at its blend and opacity',async()=>{
 const frame=new renderFrame();frame.begin(view().getView());frame.submit(rect());frame.beginPass({layer:{scale:.5,blend:'multiply',opacity:.8},clear_color:'#000'});frame.submit(rect());
 assert.throws(()=>frame.beginPass(),/layer pass cannot/);frame.endPass();frame.submit(rect());
 assert.deepEqual(frame.finish().passes.map(p=>[p.target_id,p.layer?.blend??null]),[[null,null],[null,'multiply'],[null,null]]);
 frame.begin(view().getView());assert.throws(()=>frame.beginPass({layer:{scale:2}}),/scale/);assert.throws(()=>frame.beginPass({layer:{},target_id:'t'}),/no target/);frame.abort();
 const {render}=fixture(),main=tracked(),made=[];
 class Canvas extends canvasRenderer{constructor(){super({create_surface:(w,h)=>{const s=tracked();s.width=w;s.height=h;made.push(s);return s;}});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});
 const f=render.beginFrame();f.submit(rect());f.beginPass({layer:{scale:.5,blend:'multiply',opacity:.8},clear_color:'#000'});f.submit(rect('#fff',{blend:'destination-out'}));f.endPass();render.endFrame();
 const layer=made[0];assert.deepEqual([layer.width,layer.height],[100,100],'half the 200 px surface');assert.ok(layer.ctx.calls.some(c=>c[0]==='fillRect'),'the layer was cleared to its colour');assert.ok(layer.ctx.calls.some(c=>c[0]==='fill'));
 const over=main.ctx.calls.find(c=>c[0]==='drawImage'&&c[1]===layer);assert.deepEqual(over.slice(2),[0,0,200,200,.8,'multiply']);assert.equal(main.ctx.stack,0);assert.equal(layer.ctx.stack,0);
 render.beginFrame().beginPass({layer:{}}).endPass();render.endFrame();assert.equal(made.length,1,'one layer surface serves every frame');render.dispose();
});

test('wide Canvas bloom keeps the half-size threshold and three spreads, and sums one level smaller only on opaque frames',async()=>{
 const {render}=fixture(),main=tracked(),made=[];
 class Canvas extends canvasRenderer{constructor(){super({create_surface:(w,h)=>{const s=Object.assign(tracked(),{width:w,height:h});made.push(s);return s;}});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});
 const draw=(radius,clear)=>{
  render.setEffects([{type:'bloom',radius}]);
  const f=render.beginFrame();f.clear(clear);f.submit(rect('#fff'));render.endFrame();
  const sum=main.ctx.calls.findLast(c=>c[0]==='drawImage')[1];
  const spreads=sum.ctx.calls.filter(c=>c[0]==='drawImage').slice(-3);
  assert.equal(spreads.length,3);
  assert.deepEqual(spreads.map(c=>c.at(-1)),['lighter','lighter','lighter']);
  const threshold=made.find(s=>s.ctx.calls.some(c=>c[0]==='drawImage'&&c[1]===main));
  assert.equal(threshold.width,100,'threshold taken at half size');
  return [sum.width,...spreads.map(c=>c[1].width)];
 };
 assert.deepEqual(draw(3,'#000'),[50,50,25,25]);
 assert.deepEqual(draw(3,'transparent'),[100,100,50,25]);
 assert.deepEqual(draw(2,'#000'),[100,100,50,25]);
 assert.deepEqual(draw(3,'#000'),[50,50,25,25],'scratch surfaces resize on a switch back');
 render.dispose();
});

test('a soft layer pass is blurred in its own pixels, edges repeated, before it is stretched over its pass',async()=>{
 const frame=new renderFrame();frame.begin(view().getView());
 assert.throws(()=>frame.beginPass({layer:{soft:-1}}),/soft/);assert.throws(()=>frame.beginPass({layer:{soft:9}}),/soft/);
 frame.beginPass({layer:{scale:.5,soft:1}});frame.endPass();assert.equal(frame.finish().passes[1].layer.soft,1);
 const {render}=fixture(),main=tracked(),made=[];
 class Canvas extends canvasRenderer{constructor(){super({create_surface:(w,h)=>{const s=tracked();s.width=w;s.height=h;made.push(s);return s;}});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});
 const f=render.beginFrame();f.beginPass({layer:{scale:.5,soft:1},clear_color:'#000'});f.submit(rect());f.endPass();render.endFrame();
 const [layer,pad,other]=made,p=2;
 assert.deepEqual([pad.width,pad.height],[100+2*p,100+2*p],'padded by two pixels');
 assert.equal(pad.ctx.calls.filter(c=>c[0]==='drawImage'&&c[1]===layer).length,9,'the layer and its four edges and four corners');
 const steps=[...other.ctx.calls.filter(c=>c[0]==='drawImage'&&c[1]===pad),...pad.ctx.calls.filter(c=>c[0]==='drawImage'&&c[1]===other)];
 assert.equal(steps.length,4,'sigma 1: four half-pixel steps (a variance of 1/4 each)');
 assert.deepEqual(steps.map(c=>[c[2],c[3],c[5]]).sort((a,b)=>a[0]-b[0]),[[-.5,-.5,'copy'],[-.5,-.5,'copy'],[.5,.5,'copy'],[.5,.5,'copy']],'down-right and back, so it stays put');
 const over=main.ctx.calls.find(c=>c[0]==='drawImage'&&c[1]===pad);assert.deepEqual(over.slice(2,10),[p,p,100,100,0,0,200,200],'the padding cropped off as it is stretched');
 assert.equal(main.ctx.calls.find(c=>c[0]==='drawImage'&&c[1]===layer),undefined,'the hard layer is not laid');
 render.dispose();
});

test('a tile of a picture is painted past the frame budget, since as vector it draws the whole picture',()=>{
 let clock=0;const make=(w,h)=>{const s=surface();s.width=w;s.height=h;s.ctx.canvas=s;s.ctx.globalAlpha=1;s.ctx.getTransform=()=>({a:1,b:0,c:0,d:1,e:0,f:0});return s;};
 const cache=new pictureCache({create_surface:make,budget_ms:2,densities:[1],now:()=>clock}),host=tracked().ctx,slow=()=>{clock+=3;return [rect()];};
 assert.equal(cache.draw(host,{key:'a',bounds:[0,0,10,10]},slow),'paint');assert.equal(cache.draw(host,{key:'b',bounds:[0,0,10,10]},slow),'vector','a whole picture waits');
 assert.equal(cache.draw(host,{key:'strip',bounds:[0,0,40,10],source:[0,0,10,10]},slow),'paint','a tile does not');
 assert.equal(cache.draw(host,{key:'later',bounds:[0,0,40,10],source:[0,0,10,10],stamp:false},slow),'later','one only readied ahead still waits');
});

test('a pattern fill repeats a registered image and the frame refuses one it does not have',async()=>{
 const {render}=fixture(),main=surface(),patterns=[];main.ctx.createPattern=(image,repeat)=>{patterns.push([image.id,repeat]);return {pattern:image.id};};
 class Canvas extends canvasRenderer{constructor(){super({decode_image:url=>Promise.resolve({id:url,close(){}}),create_surface:()=>surface()});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:main});await render.registerResource('bricks',{type:'image',url:'bricks.png'});
 assert.ok(render.getCapabilities().includes('pattern'));
 render.beginFrame().submit(rect({type:'pattern',image:'bricks',repeat:'repeat-x'}));render.endFrame();
 assert.deepEqual(patterns,[['bricks.png','repeat-x']]);
 render.beginFrame().submit(rect({type:'pattern',image:'missing'}));assert.throws(()=>render.endFrame(),/missing/);
 assert.throws(()=>new renderFrame().begin(view().getView()).submit(rect({type:'pattern',image:'bricks',repeat:'mirror'})),/repeat/);
});

test('switching backends is a light switch: one call, resources carried, the same frame drawn',async()=>{
 const {recordingRenderer,CAPABILITIES}=await import('../index.mjs');
 const made=[],world=new physicsSystem(),camera=view();
 const render=new renderSystem({physics_system:world,camera,create_surface:id=>{const s=surface();s.id=id;made.push(s);return s;}});
 class Canvas extends canvasRenderer{constructor(){super({create_surface:()=>surface(),create_path:()=>null});}}
 class Recording extends recordingRenderer{static last;constructor(){super();Recording.last=this;}}
 render.registerRenderer('canvas',Canvas).registerRenderer('recording',Recording);
 const seen=[];render.onSurfaceChanged(({renderer_id})=>seen.push(renderer_id));
 await render.registerResource('box',{type:'geometry',geometry:{type:'rect',size:[10,10]}});
 const draw=()=>{render.beginFrame().submit({type:'shape',geometry_id:'box',position:[50,50],material:{fill:'#0f0',stroke:'#000'},blend:'add'});return render.endFrame();};
 for(const id of ['recording','canvas','recording','canvas','recording']){await render.setRenderer(id);assert.equal(render.getRenderer(),id);assert.equal(draw(),1);}
 assert.deepEqual(seen,['recording','canvas','recording','canvas','recording']);assert.equal(made.length,5,'each switch got a fresh surface');
 const last=Recording.last;assert.deepEqual([...last.resources.keys()],['box']);assert.equal(last.frames.length,1);assert.equal(last.frames[0].passes[0].packets[0].blend,'add','blend names stay the engine\'s own');
 await render.setRenderer('recording');assert.equal(Recording.last,last,'setting the live backend again does nothing');
 assert.equal(render.measureText('abc',{size:10}).width,18);
 assert.ok(new Canvas().capabilities.every(need=>CAPABILITIES.includes(need)));
 class Unknown extends recordingRenderer{constructor(){super();this.capabilities=['shape','webgl:instancing'];}}render.registerRenderer('unknown',Unknown);
 await assert.rejects(render.setRenderer('unknown'),/capabilities among/);assert.equal(render.getRenderer(),'recording');
 assert.throws(()=>new recordingRenderer({capabilities:['bloom']}),/Capabilities are among/);
 render.dispose();
});

test('only the Canvas backend touches Canvas, only the WebGL backend touches WebGL, every other rendering module is backend-free',async()=>{
 const {readFileSync,readdirSync}=await import('node:fs'),dir=new URL('../',import.meta.url);
 for(const name of readdirSync(dir).filter(n=>n.endsWith('.mjs')&&n!=='canvas.mjs')){
  let code=readFileSync(new URL(name,dir),'utf8');
  // the WebGL backend asks its surface for a WebGL 2 context and nothing else; its text is rasterized by canvas.mjs
  if(name==='webgl.mjs'){assert.equal(code.match(/getContext\(/g).length,1);assert.match(code,/getContext\('webgl2'/);code=code.replace("getContext('webgl2'",'').replace("typeof surface.getContext",'').replace('getContextAttributes','');}
  for(const word of ['getContext','globalCompositeOperation','Path2D','OffscreenCanvas','drawImage',"'source-over'","'lighter'"])assert.equal(code.includes(word),false,`${name} uses ${word}`);
  if(name!=='webgl.mjs')for(const word of ['webgl2','WebGL2RenderingContext','gl.drawArrays'])assert.equal(code.includes(word),false,`${name} uses ${word}`);
 }
});

test('a pick meets what is drawn at a point top first: layer, then height, and filters with or without x-ray',()=>{
 const {world,render}=fixture(),E=world.elements;
 const box=(name,extra={})=>E.createEntity({kind:'static',name,position:[50,50],collision_shape:{shape_type:'box',dimensions:[20,20]},...extra});
 const floor=box('floor',{components:[{name:'slab',layers:[{layer:0,height:0,thickness:5,steps:[]}]}]});
 const tower=box('tower',{tags:['tall'],components:[{name:'body',layers:[{layer:0,height:0,thickness:300,steps:[]}]}]});
 const crate=box('crate',{data:{look:{layer:-1},loot:true}});
 const flag=box('flag',{position:[90,90]});
 world.updateState(1/60);
 assert.deepEqual(render.pickAllAt([50,50]).map(h=>h.entity.name),['tower','floor','crate'],'a higher layer first, then the taller');
 assert.equal(render.pickAt([50,50]).entity,tower);assert.equal(render.pickAt([50,50]).height,300);
 assert.equal(render.pickAt([50,50],{property:'loot'}),null,'without x-ray the tower blocks the crate');
 assert.equal(render.pickAt([50,50],{property:'loot',xray:true}).entity,crate);
 assert.equal(render.pickAt([50,50],{ignore:[tower]}).entity,floor);
 assert.equal(render.pickAt([50,50],{tag:'tall'}).entity,tower);assert.equal(render.pickAt([50,50],{kind:'prop'}),null);
 assert.equal(render.pickAt([90,90]).entity,flag);assert.equal(render.pickAt([200,200]),null);
 assert.throws(()=>render.pickAt([0,0],{bounds:'light'}),/collision or render/);
 render.dispose();
});

test('a background colour starts every frame; transparent by default, a non-colour refused',async()=>{
 const {render}=fixture();render.registerRenderer('capture',Capture);await render.setRenderer('capture',{surface:{}});
 render.beginFrame();render.endFrame();const backend=Capture.instances.at(-1);assert.equal(backend.frames.at(-1).passes[0].clear_color,'transparent');
 assert.equal(render.setBackground('#07060b'),render);assert.equal(render.getBackground(),'#07060b');
 render.beginFrame();render.endFrame();assert.equal(backend.frames.at(-1).passes[0].clear_color,'#07060b');
 assert.throws(()=>render.setBackground(''));assert.throws(()=>render.setBackground(7));assert.equal(render.getBackground(),'#07060b');render.dispose();
});

test('picture storage protects recent artwork, borrows room and never evicts for preloads',()=>{
 const make=(w,h)=>Object.assign(tracked(),{width:w,height:h});
 const cache=new pictureCache({create_surface:make,max_bytes:1600,budget_ms:Infinity}),ctx=tracked().ctx;
 const draw=(key,layered=false,stamp=true)=>cache.draw(ctx,{key,layered,stamp,bounds:[0,0,10,10]},()=>[rect()]);
 cache.beginFrame();
 for(const id of ['a','b','c'])assert.equal(draw(id),'paint');
 assert.equal(draw('glow',true),'paint');
 assert.equal(draw('later',true,false),'later');
 assert.equal(cache.statistics.evictions,0);
 assert.equal(draw('new',true),'paint');
 for(const id of ['a','b','c'])assert.equal(draw(id),'stamp');
 assert.deepEqual(cache.statistics,{pictures:4,bytes:1600,max_bytes:1600,layer_bytes:400,hits:3,builds:5,evictions:1,fallbacks:0,prepared:0});
 cache.beginFrame();cache.release('new');
 assert.equal(draw('warm',true,false),'paint');
 assert.equal(draw('warm',true,false),'kept');
 assert.equal(draw('warm',true),'stamp');
 assert.equal(cache.statistics.hits,1);assert.equal(cache.statistics.prepared,1);
 cache.clear();assert.equal(cache.statistics.bytes,0);assert.equal(cache.statistics.layer_bytes,0);
});

test('the next sharper density can serve plain art, while device-pixel effects and new keys repaint',()=>{
 const cache=new pictureCache({create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:Infinity}),ctx=tracked().ctx;
 const at=(key,k,blur=0)=>cache.draw(ctx,{key,bounds:[0,0,10,10],matrix:[k,0,0,k,0,0]},()=>[rect('#fff',{material:{fill:'#fff',blur}})]);
 assert.equal(at('plain',2),'paint');assert.equal(at('plain',1.5),'stamp');
 assert.equal(at('plain',3),'paint');assert.equal(at('changed',1.5),'paint');
 assert.equal(at('soft',2,1),'paint');assert.equal(at('soft',1.5,1),'paint');
 assert.equal(at('plain',5),'vector');assert.equal(cache.statistics.fallbacks,1);
 cache.beginFrame();assert.equal(cache.statistics.fallbacks,0);
});

test('Canvas only shares consecutive masks with the same path, transform, space and rule',async()=>{
 const {render}=fixture(),main=tracked();
 assert.equal(render.getPictureStatistics(),null);
 render.registerRenderer('canvas',canvasRenderer);await render.setRenderer('canvas',{surface:main});
 const draw=(x=10,rule='nonzero',dx=0,space='world')=>rect('#888',{space,clips:[{rule,transform:[1,0,0,1,dx,0],geometry:{type:'path',commands:[['rect',0,0,x,10]]}}]});
 const frame=render.beginFrame();
 for(const p of [draw(),draw(),draw(11),draw(11,'evenodd'),draw(11,'evenodd',1),draw(11,'evenodd',1,'screen'),rect(),draw()])frame.submit(p);
 render.endFrame();
 assert.equal(main.ctx.calls.filter(c=>c[0]==='clip').length,6);
 assert.equal(main.ctx.stack,0);
 assert.equal(render.getPictureStatistics().pictures,0);
 render.dispose();
});

test('a small layer insertion drops an unused preload before recently displayed artwork',()=>{
 const cache=new pictureCache({max_bytes:2000,create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:Infinity});
 const ctx=tracked().ctx,build=()=>[rect()];
 const art={key:'large',bounds:[0,0,20,20]},tile={key:'offscreen',layered:true,bounds:[0,0,10,10]};
 cache.beginFrame();
 assert.equal(cache.draw(ctx,art,build),'paint');
 assert.equal(cache.draw(ctx,{...tile,stamp:false},build),'paint');
 assert.equal(cache.draw(ctx,{...tile,key:'visible'},build),'paint');
 assert.equal(cache.draw(ctx,art,build),'stamp');
 assert.equal(cache.statistics.evictions,1);
 assert.equal(cache.statistics.bytes,2000);
});

test('Canvas fills a single rectangle path directly and keeps compound and stroked paths intact',()=>{
 const ctx=tracked().ctx,box=['rect',2,4,12,13];
 const shape=(commands,stroke=null)=>({type:'shape',geometry:{type:'path',commands},material:{fill:'#888',stroke,stroke_width:1}});
 canvasRenderer.drawPackets(ctx,[shape([box]),shape([box,box]),shape([box],'#aaa')]);
 assert.deepEqual(ctx.calls.filter(c=>c[0]==='fillRect'),[['fillRect',2,4,12,13]]);
 assert.equal(ctx.calls.filter(c=>c[0]==='fill').length,2);
 assert.equal(ctx.calls.filter(c=>c[0]==='stroke').length,1);
});

test('camera travel ignores shake and resets on a cut',()=>{
 const camera=view(),subject={position:[50,50],getRenderState(){}};
 camera.follow(subject);camera.shake({amplitude:20});subject.position=[74,43];
 camera.updateState(.1);assert.deepEqual(camera.velocity,[240,-70]);
 camera.setView({position:[800,900]});assert.deepEqual(camera.velocity,[0,0]);
});

test('the preload reserve reclaims only cold pictures and does not churn a stationary view',()=>{
 const cache=new pictureCache({max_bytes:3200,create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:Infinity});
 const ctx=tracked().ctx,draw=(key,stamp=true)=>cache.draw(ctx,{key,stamp,bounds:[0,0,10,10]},()=>[rect()]);
 cache.beginFrame();for(let i=0;i<8;i++)draw('old'+i);
 for(let i=0;i<8;i++){
  cache.beginFrame();draw('old0');assert.equal(draw('ahead',false),'later');
 }
 cache.beginFrame();assert.equal(draw('ahead',false),'paint');
 assert.equal(cache.statistics.evictions,1);assert.equal(cache.statistics.bytes,3200);
 assert.equal(draw('second',false),'later');
 for(let i=0;i<12;i++){
  cache.beginFrame();assert.equal(draw('old0'),'stamp');
  assert.equal(draw('ahead',false),'kept');assert.equal(draw('second',false),'later');
 }
 assert.equal(draw('ahead'),'stamp');assert.equal(draw('second',false),'paint');
 assert.equal(cache.statistics.bytes,3200);
});

test('zoomed out pictures use a smaller surface and old animation frames expire',()=>{
 const cache=new pictureCache({create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:Infinity});
 const draw=key=>cache.draw(tracked().ctx,{key,temporary:true,bounds:[0,0,100,100],matrix:[.25,0,0,.25,0,0]},()=>[rect()]);
 cache.beginFrame();assert.equal(draw('first'),'paint');assert.equal(cache.statistics.bytes,25*25*4);
 cache.beginFrame();assert.equal(draw('first'),'stamp');
 cache.beginFrame();draw('second');cache.beginFrame();
 assert.equal(cache.statistics.pictures,1);assert.equal(draw('second'),'stamp');
});

test('a distant pose tracks position through a driving zoom and refreshes on a new sample or outfit',async()=>{
 const {world,camera,render}=fixture();
 render.setHeightView({eye:1000});render.registerRenderer('poses',Capture);await render.setRenderer('poses',{surface:{}});
 const look={pose_picture:{near:20,zoom:.8,rate:12,radius:30}};
 const entity=world.elements.createEntity({kind:'character',position:[90,50],look,components:[
  {name:'cap',layers:[{layer:0,height:10,thickness:0,steps:[{shape:'circle',radius:3,fill:'#fff'}]}]}
 ]});
 const shot=(time,zoom=.5)=>{
  camera.setView({zoom});render.beginFrame();render.drawLooks(1,{time,covers:24});render.endFrame();
  return render.getFrameSnapshot().passes.flatMap(p=>p.packets)[0].picture;
 };
 const sprite=p=>p?.key?.startsWith('pose:');
 const a=shot(0);assert.ok(sprite(a));
 world.updateBody(entity,{position:[92,51]});
 // moved by the lean of its middle height (k(5) under an eye of 1000) as the view zooms
 const b=shot(0,.49);assert.equal(b.key,a.key);const k=1000/995;near(b.matrix[4],2*k);near(b.matrix[5],1*k);
 const c=shot(.2);assert.notEqual(c.key,b.key);
 entity.set('look',{...look,values:{shirt:'#ff0'}});assert.notEqual(shot(.2).key,c.key);
 assert.ok(!sprite(shot(.2,1)));
 world.updateBody(entity,{position:[51,50]});assert.ok(!sprite(shot(.2)));
 render.dispose();
});

test('walkers in one outfit share one sprite per frame of their walk and per facing',async()=>{
 const {world,camera,render}=fixture();
 render.setHeightView({eye:1000});render.registerRenderer('poses',Capture);await render.setRenderer('poses',{surface:{}});
 const look={pose_picture:{near:20,zoom:.8,radius:30}};
 const body=at=>{const e=world.elements.createEntity({kind:'character',position:at,look,components:[
  {name:'hand',joint:'hand',layers:[{layer:0,height:0,thickness:2,steps:[{shape:'circle',radius:3,fill:'#fff'}]}]}]});
  world.rigs.createRig(e,{definition:{joints:[{name:'hand',height:20}]},clips:[{clip_id:'swing',duration:1,loop:true,tracks:[{joint:'hand',channel:'position',keys:[{time:0,value:[0,0]},{time:.5,value:[6,0]},{time:1,value:[0,0]}]}]}]}).play('swing');
  return e;};
 body([90,50]);body([140,60]);
 camera.setView({zoom:.5});render.beginFrame();render.drawLooks(1,{time:0});render.endFrame();
 const keys=render.getFrameSnapshot().passes.flatMap(p=>p.packets).filter(p=>p.picture?.key?.startsWith('pose:')).map(p=>p.picture.key);
 assert.equal(keys.length,2);assert.equal(keys[0],keys[1],'one outfit, one frame, one facing: one sprite');
 render.dispose();
});

test('a temporary pose cannot exhaust the time slice for reusable scenery',()=>{
 let clock=0;
 const cache=new pictureCache({create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:3,now:()=>clock});
 const draw=(key,temporary)=>cache.draw(tracked().ctx,{key,temporary,bounds:[0,0,20,20]},()=>{clock+=4;return [rect()];});
 cache.beginFrame();assert.equal(draw('pose',true),'paint');assert.equal(draw('another',true),'vector');
 assert.equal(draw('street',false),'paint');assert.equal(draw('building',false),'vector');
});

test('a newly painted texture refreshes only pictures that used its base colour, even offscreen',async()=>{
 const texture={kind:'texture',size:[4,4],base:'#222',steps:[{shape:'rectangle',width:4,height:4,fill:'#123'}]};
 const world=new physicsSystem({asset_library:{getResource:()=>texture,resolveTemplate:(id,p)=>structuredClone(p)}});
 const camera=view(),render=new renderSystem({physics_system:world,camera});
 let patterns=0;
 class Canvas extends canvasRenderer{constructor(){super({pictures:{budget_ms:Infinity},create_surface:(width,height)=>{
  const s=Object.assign(tracked(),{width,height});
  s.ctx.createPattern=()=>{patterns++;return {setTransform(){}};};return s;
 }});}}
 render.registerRenderer('canvas',Canvas);await render.setRenderer('canvas',{surface:tracked()});render.setHeightView({eye:900});
 for(const [x,fill] of [[40,'#fff'],[60,{type:'pattern',texture:'art:cloth'}]]){
  world.elements.createEntity({kind:'static',position:[x,50],components:[
   {name:'hat',layers:[{height:0,thickness:0,layer:0,steps:[{shape:'circle',radius:5,fill}]}]}
  ]});
 }
 const shot=()=>{render.beginFrame();render.drawLooks();render.endFrame();return render.getPictureStatistics();};
 assert.equal(shot().builds,2);
 await render.texturesReady();camera.setView({position:[500,500]});shot();
 camera.setView({position:[50,50]});const ready=shot();
 assert.equal(ready.builds,1);assert.equal(ready.hits,1);assert.ok(patterns>0);
 render.resolvePaint({type:'pattern',texture:'art:boot'});
 shot();await render.texturesReady();
 const next=shot();assert.equal(next.hits,2);assert.equal(next.builds,0);
 render.dispose();
});

test('frame capacity releases a one-off bake after two small frames',()=>{
 const frame=new renderFrame(),draw=n=>{frame.begin(view().getView());for(let i=0;i<n;i++)frame.submit(rect());frame.finish();};
 draw(1500);draw(2);draw(1500);assert.equal(frame.getStatistics().packet_capacity,1500);
 draw(2);draw(3);draw(1);assert.equal(frame.getStatistics().packet_capacity,3);
});

test('a recurring pose reuses its clip phase and resets on a costume or animation change',async()=>{
 const {world,camera,render}=fixture();
 render.setHeightView({eye:1000});render.registerRenderer('poses',Capture);await render.setRenderer('poses',{surface:{}});
 camera.setView({zoom:.5});
 const look={pose_picture:{near:20,zoom:.8,rate:12,radius:30,frames:12}};
 const e=world.elements.createEntity({kind:'character',position:[90,50],look,components:[
  {name:'cap',layers:[{layer:0,height:10,thickness:0,steps:[{shape:'circle',radius:3,fill:'#fff'}]}]}
 ]});
 const rig=world.rigs.createRig(e,{definition:{rig_id:'head',joints:[{name:'root'}]},
  clips:['walk','idle'].map(clip_id=>({clip_id,duration:1,loop:true,tracks:[]}))});
 rig.play('walk');
 const shot=t=>{
  rig.seek(t);render.beginFrame();render.drawLooks(1,{time:t});render.endFrame();
  return render.getFrameSnapshot().passes[0].packets[0].picture;
 };
 const first=shot(.1);
 assert.equal(first.eager,true);   // a sprite (the shared walker sprites took the place of replay samples)
 assert.notEqual(shot(.6).key,first.key);
 assert.equal(shot(1.1).key,first.key);
 rig.play('idle');assert.notEqual(shot(2.1).key,first.key);
 rig.play('walk');e.set('look',{...look,values:{hat:'#123'}});
 assert.notEqual(shot(3.1).key,first.key);
 render.dispose();
});

test('a busy Canvas frame can borrow a lower density tile and upgrades it when the budget returns',()=>{
 let clock=0;const cache=new pictureCache({budget_ms:1,now:()=>clock,create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h})});
 const ctx=tracked().ctx,bounds=[0,0,20,20],build=()=>{clock+=2;return [rect()];};
 const tile={bounds,source:bounds,key:'floor'};
 cache.beginFrame();ctx.setTransform(.5,0,0,.5,0,0);assert.equal(cache.draw(ctx,tile,build),'paint');
 ctx.setTransform(1,0,0,1,0,0);assert.equal(cache.draw(ctx,tile,build),'stamp');
 cache.beginFrame();assert.equal(cache.draw(ctx,tile,build),'paint');
});

test('small replay pictures can finish a bounded batch without spending the scenery budget',()=>{
 let clock=0;const cache=new pictureCache({budget_ms:1,now:()=>clock,create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h})});
 const draw=(key,replay=true)=>cache.draw(tracked().ctx,{key,replay,bounds:[0,0,20,20]},()=>{clock+=2;return [rect()];});
 cache.beginFrame();for(let i=0;i<5;i++)assert.equal(draw('loop'+i),'paint');
 assert.equal(draw('sixth'),'vector');assert.equal(draw('ground',false),'paint');
});

test('visible layers get a bounded share after ground painting, without extending preloads',()=>{
 let clock=0;
 const cache=new pictureCache({budget_ms:4,now:()=>clock,create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h})});
 const draw=(key,layer,stamp=true,cost=1)=>cache.draw(tracked().ctx,{key,layer,stamp,bounds:[0,0,20,20]},()=>{clock+=cost;return [rect()];});
 cache.beginFrame();
 assert.equal(draw('street',false,true,5),'paint');
 assert.equal(draw('ahead',true,false),'later');
 assert.equal(draw('dark',true),'paint');assert.equal(draw('glow',true),'paint');
 assert.equal(draw('another',true),'vector');
 cache.beginFrame();assert.equal(draw('another',true),'paint');
 assert.equal(draw('more',false,true,3),'paint');
 assert.equal(draw('next',true),'paint');assert.equal(draw('extra',true),'vector');
});

test('a live limit keeps hot pictures on growth, frees excess on reduction and samples idle memory on demand',()=>{
 const surfaces=[],ctx=tracked().ctx;
 const cache=new pictureCache({max_bytes:800,budget_ms:Infinity,create_surface:(width,height)=>{
  const result=Object.assign(tracked(),{width,height});surfaces.push(result);return result;
 }});
 const draw=(key,stamp=true)=>cache.draw(ctx,{key,stamp,bounds:[0,0,10,10]},()=>[rect()]);
 cache.beginFrame();draw('old');draw('hot');
 cache.setLimit(1600);assert.equal(cache.statistics.bytes,800);
 assert.equal(draw('hot'),'stamp');assert.equal(draw('ahead',false),'paint');
 for(let i=0;i<60;i++){cache.beginFrame();draw('hot');}
 assert.equal(cache.idleBytes(60),800);
 assert.equal(cache.idleBytes(61),0);
 assert.equal(draw('ahead',false),'kept');assert.equal(cache.idleBytes(60),400);
 cache.setLimit(400);
 assert.equal(cache.statistics.bytes,400);assert.equal(cache.statistics.pictures,1);
 assert.equal(surfaces[0].width,0);assert.equal(surfaces[2].width,0);
 assert.equal(draw('hot'),'stamp');assert.equal(cache.idleBytes(1),0);
 cache.setLimit(null);assert.equal(cache.statistics.max_bytes,800);
 for(const limit of [0,-1,NaN,Infinity,1.5,'64'])assert.throws(()=>cache.setLimit(limit),/limit/);
 assert.equal(cache.statistics.max_bytes,800);assert.throws(()=>cache.idleBytes(0),/frames/);
});

test('the chosen limit follows renderer switches and auto restores each original limit',async()=>{
 const {render}=fixture();
 class Other extends canvasRenderer{constructor(){super({pictures:{max_bytes:8192}});}}
 render.registerRenderer('first',canvasRenderer);render.registerRenderer('other',Other);
 render.setPictureLimit(4096);
 await render.setRenderer('first',{surface:surface()});
 assert.equal(render.getPictureStatistics().max_bytes,4096);
 render.beginFrame();assert.throws(()=>render.setPictureLimit(1),/between frames/);render.abortFrame();
 await render.setRenderer('other',{surface:surface()});
 assert.equal(render.getPictureStatistics().max_bytes,4096);
 render.setPictureLimit(null);assert.equal(render.getPictureStatistics().max_bytes,8192);
 assert.equal(render.getIdlePictureBytes(),0);
 render.dispose();
});

test('a look\'s heat burns every colour it is drawn in toward its colour, alpha kept, gradients too, patterns as they are',()=>{
    const world=new physicsSystem({asset_library:{getResource:()=>null,resolveTemplate:(id,p)=>structuredClone(p)}});
    const render=new renderSystem({physics_system:world,camera:view()});
    const steps=[{shape:'circle',radius:5,fill:'#000000',stroke:'rgba(0, 0, 0, 0.5)',line_width:1},
        {shape:'circle',radius:3,fill:{type:'radial',from:[0,0],to:[0,0],inner_radius:0,outer_radius:3,stops:[[0,'#ff0000'],[1,'#000000']]}},
        {shape:'circle',radius:2,fill:{type:'pattern',texture:'art:cloth'}}];
    const body=world.elements.createEntity({kind:'static',position:[50,50],look:{heat:{color:'#ffffff',amount:.5}},components:[{name:'body',layers:[{height:0,thickness:0,layer:0,steps}]}]});
    const [plain,ramp,pattern]=render.collectLooks(1,{}).packets.map(p=>p.material);
    assert.equal(plain.fill,'rgba(128, 128, 128, 1)','black half way to white');
    assert.equal(plain.stroke,'rgba(128, 128, 128, 0.5)','its alpha kept');
    assert.deepEqual(ramp.fill.stops,[[0,'rgba(255, 128, 128, 1)'],[1,'rgba(128, 128, 128, 1)']]);
    assert.deepEqual(pattern.fill,{type:'pattern',texture:'art:cloth'});
    body.set('look',{heat:{color:'#ffffff',amount:0}});
    assert.equal(render.collectLooks(1,{}).packets[0].material.fill,'#000000','none at 0');
    body.set('look',{});
    assert.equal(render.collectLooks(1,{}).packets[0].material.fill,'#000000','and none without');
    body.set('look',{heat:{amount:2}});
    assert.throws(()=>render.collectLooks(1,{}),/heat amount/);
    render.dispose();
});

test('collectLooks keeps what drawLooks would draw, in a frame\'s order, its texture paints left for whoever shows it',()=>{
 const texture={kind:'texture',size:[4,4],base:'#222',steps:[{shape:'rectangle',width:4,height:4,fill:'#123'}]};
 const world=new physicsSystem({asset_library:{getResource:()=>texture,resolveTemplate:(id,p)=>structuredClone(p)}});
 const camera=view(),render=new renderSystem({physics_system:world,camera});
 const made=[[40,'#fff',0],[60,{type:'pattern',texture:'art:cloth'},0],[50,'#f00',-5]].map(([x,fill,layer])=>world.elements.createEntity({kind:'static',position:[x,50],look:{layer},components:[
  {name:'hat',layers:[{height:0,thickness:0,layer:0,steps:[{shape:'circle',radius:5,fill}]}]}
 ]}));
 assert.throws(()=>render.drawLooks(),/open render frame/,'drawing needs a frame');
 const {packets,over}=render.collectLooks(1,{});
 assert.deepEqual(packets.map(p=>p.material.fill),['#f00','#fff',{type:'pattern',texture:'art:cloth'}],'lowest layer first, the texture left as it is');
 assert.deepEqual(over,[]);
 assert.deepEqual(render.collectLooks(1,{only:[made[0]]}).packets.map(p=>p.material.fill),['#fff'],'only the things asked for');
 assert.deepEqual(orderLooks([...render.collectLooks(1,{only:[made[1]]}).packets,...render.collectLooks(1,{only:[made[2]]}).packets]).map(p=>p.layer),[-5,0],'shares put back in order');
 assert.equal(render.picturePackets(packets)[2].material.fill,'#222','resolved: the texture\'s base colour until it is painted');
 render.beginFrame();assert.throws(()=>render.collectLooks(),/between frames/);render.abortFrame();
});

test('retiring a floor frees its tiles, shared ones included, and no other floor\'s',()=>{
 const cache=new pictureCache({create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:Infinity}),ctx=tracked().ctx;
 for(const key of ['floor:1:512:0,0','floor:7:512:0,0|floor:1:512:0,0','floor:11:512:0,0','floor:2:512:0,0'])cache.draw(ctx,{key,bounds:[0,0,10,10]},()=>[rect()]);
 assert.equal(cache.statistics.pictures,4);cache.retire('floor:1');
 assert.equal(cache.statistics.pictures,2);assert.equal(cache.statistics.bytes,2*400);
});

test('outlines touch a box they cross or fill round, by the fill rule, and not one in their hole',()=>{
 const box=(l,t,r,b)=>({points:[l,t,r,t,r,b,l,b],closed:true}),ring=[box(0,0,100,100),box(10,10,90,90)];
 assert.equal(pathsTouch(ring,[40,40,60,60],{rule:'evenodd'}),false,'the hole');assert.equal(pathsTouch(ring,[40,40,60,60]),true,'nonzero fills it');
 assert.equal(pathsTouch(ring,[5,40,15,60],{rule:'evenodd'}),true,'across the edge');assert.equal(pathsTouch(ring,[2,40,8,60],{rule:'evenodd'}),true,'inside the band');
 assert.equal(pathsTouch(ring,[110,0,120,10]),false);assert.equal(pathsTouch([box(40,40,60,60)],[0,0,100,100]),true,'a shape within the box');
 const open=[{points:[0,0,100,0,100,100],closed:false}];
 assert.equal(pathsTouch(open,[45,40,55,60],{filled:false}),false,'a line is not closed');assert.equal(pathsTouch(open,[45,40,55,60]),true,'its fill is');
});

test('a new place keeps what it and the place just left last drew, and lets older places\' pictures go',async()=>{
 const cache=new pictureCache({create_surface:(w,h)=>Object.assign(tracked(),{width:w,height:h}),budget_ms:Infinity}),ctx=tracked().ctx;
 const draw=key=>{const before=cache.statistics.builds;cache.draw(ctx,{key,bounds:[0,0,10,10]},()=>[rect()]);return cache.statistics.builds>before;};
 cache.setPlace('flat');draw('bed');draw('her');
 cache.setPlace('hall');assert.equal(cache.statistics.pictures,2,'the flat is only just left');draw('lamp');draw('her');
 cache.setPlace('flat');assert.equal(draw('bed'),false,'back through the door: nothing painted again');draw('her');
 cache.setPlace('hall');cache.setPlace('hall');draw('lamp');draw('her');
 cache.setPlace('street');assert.equal(draw('her'),false,'what every place draws stays');assert.equal(draw('lamp'),false);
 assert.equal(draw('bed'),true,'the flat, two places back, went');
 const {render}=fixture();render.registerRenderer('first',canvasRenderer);await render.setRenderer('first',{surface:surface()});
 assert.throws(()=>render.setPicturePlace(''),/name/);render.beginFrame();assert.throws(()=>render.setPicturePlace('a'),/between frames/);render.abortFrame();render.setPicturePlace('a');render.dispose();
});

test('an easing camera arrives: soon after its target stops, the view holds exactly still',()=>{
 const {world,camera}=fixture(),person=world.createEntity({kind:'character',position:[10,20]});
 camera.follow(person,{smoothing:.12});person.moveTo(110,20);let frames=0;
 while(camera.getView().position[0]!==110&&frames<600){camera.updateState(1/60);frames++;}
 assert.ok(frames>20&&frames<80,`eased there in ${frames} steps`);const at=camera.getView().position;camera.updateState(1/60);assert.deepEqual(camera.getView().position,at);
});
