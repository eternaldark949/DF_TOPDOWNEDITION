// ===== LV0 BASEMENT =====
// The night: what things carry (lights), what their lit windows give the light grid, what stops the glow,
// and what stands over the light on the ground (covers) or shines through the dark (shines).
import test from 'node:test';
import assert from 'node:assert/strict';
import {nightAreas,readNight,cameraSystem,renderSystem,recordingRenderer,drawComponents,pulseAt,entityLights,facadeEmitters,entityEmitters,entityBlockers,componentCovers,heightView,createLightLayer,createLightLayerParts} from '../index.mjs';
import {physicsSystem} from '../../physics/index.mjs';

const near=(a,b,why='',e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${why} ${a} != ${b}`);
const fixture=()=>{const world=new physicsSystem(),camera=new cameraSystem({position:[50,50],viewport:{width:400,height:400}});return {world,render:new renderSystem({physics_system:world,camera})};};
const box={shape:'rectangle',x:-100,y:-30,width:200,height:60,fill:'#a33'};
const facade={storeys:{height:20},bays:{width:40},seed:3,panels:[{width:16,height:10,at:5,fill:'#123',lit:1,lit_fill:'#ffcc88',emits:{strength:.1,reach:50}}]};

test('a thing\'s lights go where it stands, turned with it, their "$name" colours read from its look',()=>{
 const {world}=fixture();
 const e=world.elements.createEntity({kind:'static',position:[100,200],rotation:Math.PI/2,look:{values:{warm:'#ffcc88'}},
  lights:[{shape:'point',position:[10,0],radius:40,color:'$warm',glow:.3},{shape:'beam',position:[0,0],rotation:.5,length:100,width:20,height:50,over:true}]});
 const [a,b]=entityLights(e);
 near(a.position[0],100,'x');near(a.position[1],210,'turned a quarter, 10 ahead is 10 down');assert.equal(a.color,'#ffcc88');assert.equal(a.still,true,'a thing that stands still has still lights');
 near(b.rotation,Math.PI/2+.5,'a beam turns with it');assert.equal(b.over,true);
 const view=new heightView({camera:[0,0],eye:500});const [,lifted]=entityLights(e,{view});
 const k=view.k(50);near(lifted.position[0],100*k,'leaning, a light with a height is drawn where it leans to');
 assert.equal(lifted.still,'stamp','a projected light moves with the camera, so it stays out of the ground tiles and is stamped where it leans');
 const [shaded]=entityLights(world.elements.createEntity({kind:'static',position:[100,200],lights:[{shape:'point',radius:40,height:50,shadows:'static'}]}),{view});
 assert.equal(shaded.still,false,'a raised light that casts shadows is cut again every frame');
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],lights:{radius:4}}),/list of light records/);
 const prop=world.elements.createEntity({kind:'static',position:[5,5],data:{emission:{shape:'strip',size:[10,2],position:[1,0],radius:null}}});
 const [strip]=entityLights(prop);assert.equal(strip.shape,'area','a map light\'s strip is an area light');near(strip.position[0],6);
});

test('lit windows glow: one emitter per lit bay, a hair outside the wall, at the mean height of the lit ones',()=>{
 const out=facadeEmitters([box],facade,{at:[0,0]},{},10,50);
 // 200 x 60 box: two long walls of 5 bays, two short walls of 2 (60 / 40 rounds to 2, then 1.5 → 2)
 assert.ok(out.length>=10,`one per lit bay (${out.length})`);
 const e=out[0];assert.equal(e.open,true);assert.equal(e.color,'#ffcc88','the lit fill colours it');near(e.strength,.2,'two storeys lit');
 near(e.height,10+(5+15+25+35)/2/2,'their mean height over the layer base');
 const [x0,y0]=e.outline[0];assert.ok(Math.abs(y0)>30||Math.abs(x0)>100,'outside the wall');
 assert.equal(facadeEmitters([box],{...facade,panels:[{...facade.panels[0],emits:undefined}]},{},{},0,40).length,0,'no emits, no glow');
 assert.equal(facadeEmitters([box],{...facade,panels:[{...facade.panels[0],lit:0}]},{},{},0,40).length,0,'nothing lit, no glow');
 const {world}=fixture();const b=world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'b',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#777',facade,steps:[box]}]}]});
 assert.equal(entityEmitters(b,null).length,facadeEmitters([box],facade,{},{},0,40).length,'a thing\'s emitters include its facade\'s');
});

test('a building marked blocks_light stops the glow with the footprint of its walled layers',()=>{
 const packet={position:[10,0],blocks_light:true,components:[{name:'b',at:[0,0],layers:[{layer:0,height:0,thickness:40,sides:'#777',steps:[box]},{layer:1,height:40,thickness:5,sides:'#777',steps:[box]}]},{name:'flat',at:[0,0],layers:[{layer:0,height:0,thickness:0,steps:[box]}]}]};
 const out=entityBlockers(packet);assert.equal(out.length,1,'the lowest walled layer of each component');
 const xs=out[0].outline.map(p=>p[0]);near(Math.min(...xs),-90);near(Math.max(...xs),110);
});

test('what stands tall covers the light on the ground; lit windows and glowing steps shine, in drawing order',async()=>{
 const {world,render}=fixture();render.registerRenderer('recording',recordingRenderer);await render.setRenderer('recording',{surface:null});render.setHeightView({eye:900});
 world.elements.createEntity({kind:'static',position:[50,250],components:[
  {name:'low',layers:[{layer:0,height:0,thickness:10,solid:false,sides:'#777',steps:[{shape:'rectangle',x:-120,y:-40,width:20,height:20,fill:'#333'}]}]},
  {name:'tower',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#777',facade,steps:[box]}]},
  {name:'sign',layers:[{layer:0,height:0,thickness:2,solid:false,steps:[{shape:'circle',x:0,y:-50,radius:3,fill:'#fe8',emits:true}]}]}]});
 world.updateState(1/60);
 render.beginFrame();render.drawLooks();assert.equal(render.nightOver().length,0,'only when asked');render.endFrame();
 render.beginFrame();render.drawLooks(1,{covers:24});const over=render.nightOver();
 const covers=over.filter(o=>o.over==='cover'),shines=over.filter(o=>o.over==='shine');
 assert.equal(covers.length,1,'only the tower stands over 24');
 assert.equal(covers[0].height,40,'the lighting pass receives the surface height');
 // (a shine only cuts the night: its shapes are joined whatever their colour, so they are told apart by their outlines)
 const glass=over.findIndex(s=>s.over==='shine'&&s.packet.geometry.commands.filter(c=>c[0]==='move').length>1);
 assert.ok(glass>=0,'its lit windows shine, joined');
 assert.ok(shines.some(s=>s.packet.geometry.commands.some(c=>c[0]==='ellipse')),'a glowing step shines');
 assert.ok(over.indexOf(covers[0])<glass,'a part\'s cover goes before its own windows');
 render.endFrame();
 assert.equal(componentCovers(world.elements.getEntities()[0],world.elements.asset_library,new heightView({camera:[50,50],eye:900}),{above:5}).length,2,'componentCovers gives them for one entity');
 render.dispose();
});

test('a walled layer marked cover: false (a post) gives no cover; cover is true or false',async()=>{
 const {world,render}=fixture();render.registerRenderer('recording',recordingRenderer);await render.setRenderer('recording',{surface:null});render.setHeightView({eye:900});
 const post=cover=>({name:'post',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#222',...(cover===undefined?{}:{cover}),steps:[{shape:'circle',x:0,y:0,radius:3,fill:'#222'}]}]});
 world.elements.createEntity({kind:'static',position:[50,50],components:[post(false)]});world.elements.createEntity({kind:'static',position:[80,50],components:[post()]});
 world.updateState(1/60);
 render.beginFrame();render.drawLooks(1,{covers:24});assert.equal(render.nightOver().filter(o=>o.over==='cover').length,1,'only the post without cover: false');render.endFrame();
 const [thin]=world.elements.getEntities();assert.equal(componentCovers(thin,world.elements.asset_library,new heightView({camera:[50,50],eye:900})).length,0);
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],components:[post('no')]}),/cover is true or false/);
 render.dispose();
});

test('lights are read once a frame: a thing without lights is not asked for its state, one with lights reads it in place',()=>{
 const {world,render}=fixture();
 const lamp=world.elements.createEntity({kind:'static',position:[50,50],lights:[{shape:'point',radius:40,height:10}]}),plain=world.elements.createEntity({kind:'static',position:[60,50]});
 const proto=Object.getPrototypeOf(lamp.body),getState=proto.getState,copies=new Map();
 proto.getState=function(...a){copies.set(this,(copies.get(this)??0)+1);return getState.apply(this,a);};
 try{
 assert.equal(entityLights(plain).length,0);assert.equal(copies.get(plain.body)??0,0,'no lights: no state read');
 entityLights(lamp,{view:new heightView({camera:[0,0],eye:500})});
 assert.equal(copies.get(lamp.body)??0,0,'its motion and elevation read in place, its body\'s whole state never copied (a club\'s 170 lights each did, every frame)');
 render.beginFrame();const a=render.visibleLights(),b=render.visibleLights();assert.deepEqual(a,b);assert.notEqual(a,b,'each call its own list');
 assert.equal(a[0],b[0],'inside a frame the night, its glare and the rain share one look at the lights');render.endFrame();
 render.beginFrame();assert.notEqual(render.visibleLights()[0],a[0],'a new frame reads them again');render.endFrame();
 }finally{proto.getState=getState;render.dispose();}
});

test('the light layer draws covers and shines last, and a light aloft after them, uncached',()=>{
 const square={type:'shape',matrix:[1,0,0,1,0,0],geometry:{type:'path',commands:[['move',0,0],['line',10,0],['line',10,10],['close']]},material:{fill:'#fff'},opacity:1,blend:'normal',clips:[]};
 const tint='rgba(0,0,10,.9)',over=[{packet:square,over:'cover'},{packet:{...square,depth:.5},over:'shine'}];
 const layer=createLightLayer({bounds:{left:0,top:0,right:100,bottom:100},tint,over});
 const tail=layer.slice(-3);
 assert.deepEqual(tail.map(p=>p.blend),['destination-out','normal','destination-out'],'cleared, the dark laid back, then the shine cut');
 assert.equal(tail[1].material.fill,tint);assert.equal(tail[2].depth,0,'one depth, so the frame keeps their order');
 assert.throws(()=>createLightLayer({bounds:{left:0,top:0,right:100,bottom:100},tint,over:[{packet:square,over:'roof'}]}),/cover.*shine/);
 const lights=[{position:[50,50],radius:20,color:'#fff',glow:.5,still:true},{position:[20,20],radius:20,color:'#fff',glow:.5,still:true,over:true}];
 const parts=createLightLayerParts({extent:{left:0,top:0,right:100,bottom:100},tint,lights,over,tile_size:64});
 const at=parts.findLastIndex(p=>p.material?.fill===tint);assert.ok(at>0,'the cover lays the dark back after the plain dark');
 assert.ok(parts.slice(at+2).some(p=>!p.picture),'the light aloft is drawn after the covers, as shapes');
 const keys=list=>list.filter(p=>p.picture).map(p=>p.picture.key).sort();
 assert.deepEqual(keys(parts),keys(createLightLayerParts({extent:{left:0,top:0,right:100,bottom:100},tint,lights:lights.slice(0,1),over,tile_size:64})),'and kept out of the cached tiles');
});

test('only lights above a cover relight its silhouette',()=>{
 const bounds={left:0,top:0,right:100,bottom:100},tint='rgba(0,0,10,.9)';
 const packet={type:'shape',geometry:{type:'path',commands:[['move',0,0],['line',10,0],['line',10,10],['close']]},material:{fill:'#fff'}};
 const low={position:[5,5],radius:20,height:30,color:'#f00',glow:.5,still:true};
 const high={...low,height:50,color:'#0f0'};
 const distant={...high,position:[90,90],radius:4};
 const over=[{packet,over:'cover',height:30}];
 const lights=[low,high,distant];
 for(const parts of [createLightLayer({bounds,tint,over,lights}),createLightLayerParts({extent:bounds,tint,over,lights,tile_size:64})]){
    const cover=parts.findLastIndex(p=>p.material?.fill===tint);
    const relit=parts.slice(cover+1);
    assert.deepEqual(relit.map(p=>p.blend),['destination-out','add']);
    assert.ok(relit.every(p=>p.clips.some(c=>c.geometry===packet.geometry)));
    assert.equal(relit[1].material.fill.stops[0][1],high.color);
 }
});

test('with top_light, a low thing takes the strongest lamps on the floor, and a wall takes none',()=>{
 const bounds={left:0,top:0,right:200,bottom:200},tint='rgba(0,0,10,.9)';
 const packet={type:'shape',geometry:{type:'path',commands:[['move',90,90],['line',110,90],['line',110,110],['line',90,110],['close']]},material:{fill:'#fff'}};
 const lamp=(x,color,more)=>({position:[x,100],radius:100,color,glow:.5,intensity:1,still:true,...more});
 const near_one=lamp(90,'#f00'),second=lamp(70,'#0f0'),far=lamp(30,'#00f');
 const lit=(lights,{height=40,count=2,on=true}={})=>[createLightLayer({bounds,tint,lights,over:[{packet,over:'cover',height,at:[100,100]}],...(on?{top_light:{count,height:75}}:{})}),
  createLightLayerParts({extent:bounds,tint,lights,tile_size:64,over:[{packet,over:'cover',height,at:[100,100]}],...(on?{top_light:{count,height:75}}:{})})]
  .map(parts=>parts.slice(parts.findLastIndex(p=>p.material?.fill===tint)+1).filter(p=>p.blend==='add').map(p=>p.material.fill.stops[0][1]));
 for(const c of lit([far,second,near_one]))assert.deepEqual(c,['#f00','#0f0'],'the two strongest where it stands');
 for(const c of lit([far,second,near_one],{on:false}))assert.deepEqual(c,[],'off, a lamp on the floor leaves its top dark');
 for(const c of lit([near_one],{height:120}))assert.deepEqual(c,[],'a wall stands over them');
 for(const c of lit([lamp(90,'#f00',{shadows:'none'})]))assert.deepEqual(c,[],'a pool of light on the floor is not a lamp');
 for(const c of lit([lamp(90,'#f00',{polygon:[[0,0],[50,0],[50,200],[0,200]]})]))assert.deepEqual(c,[],'nor one behind a wall');
 for(const c of lit([lamp(90,'#f00',{height:75}),second,far]))assert.deepEqual(c,['#f00','#0f0'],'one really above it is lit once, and counted');
 // two lamps level for the last place share it, half each
 for(const parts of [createLightLayer({bounds,tint,lights:[near_one,lamp(70,'#0f0'),lamp(130,'#00f')],over:[{packet,over:'cover',height:40,at:[100,100]}],top_light:{count:2,height:75}})])
  assert.deepEqual(parts.slice(parts.findLastIndex(p=>p.material?.fill===tint)+1).filter(p=>p.blend==='destination-out').map(p=>+(p.opacity??1).toFixed(2)),[.94,.5,.5]);
 assert.equal(readNight({}).top_light,null);assert.deepEqual(readNight({top_light:{count:3,height:75}}).top_light,{count:3,height:75});
 assert.throws(()=>readNight({top_light:{count:0,height:75}}),/top_light/);
});

test('with wall_light, a lamp lights the faces of a cover turned toward it, and not those turned away',()=>{
 const bounds={left:0,top:0,right:200,bottom:200},tint='rgba(0,0,10,.9)';
 const packet={type:'shape',geometry:{type:'path',commands:[['move',90,0],['line',110,0],['line',110,200],['line',90,200],['close']]},material:{fill:'#fff'}};
 // a wall along x = 100, its west face looking -x and its east face +x, each a quad where it leans
 const west={quad:[[90,0],[90,200],[95,200],[95,0]],from:[95,200],to:[95,0],normal:[-1,0],z0:0,z1:120};
 const east={quad:[[105,0],[105,200],[110,200],[110,0]],from:[105,0],to:[105,200],normal:[1,0],z0:0,z1:120};
 const lamp={position:[40,100],base:[40,100],radius:120,color:'#fa8',glow:.5,intensity:1,still:true};
 const over=[{packet,over:'cover',height:120,faces:[west,east]}];
 const after=parts=>parts.slice(parts.findLastIndex(p=>p.material?.fill===tint)+1);
 for(const make of [o=>createLightLayer({bounds,tint,over,lights:[lamp],...o}),o=>createLightLayerParts({extent:bounds,tint,over,lights:[lamp],tile_size:64,...o})]){
  assert.equal(after(make({})).length,0,'without wall_light the cover keeps the dark (the lamp stands below its top)');
  const lit=after(make({wall_light:.5}));
  assert.deepEqual(lit.map(p=>p.blend),['destination-out','add'],'the lamp\'s cut and its colour, on the faces');
  const xs=lit[0].geometry.commands.filter(c=>c[0]!=='close').map(c=>c[1]);
  assert.ok(Math.max(...xs)<=95,'only the west face, which looks toward the lamp');
  near(lit[0].opacity,.5,'its share');
 }
 const far={...lamp,position:[-300,100],base:[-300,100]};
 assert.equal(after(createLightLayer({bounds,tint,over,lights:[far],wall_light:1})).length,0,'out of its reach');
 // the west face is 55 from this lamp, at the very edge of its light (its cut falls to nothing at its reach of 56): too faint to show
 const faint={...lamp,position:[40,100],base:[40,100],radius:56};
 assert.equal(after(createLightLayer({bounds,tint,over,lights:[faint],wall_light:1})).length,0,'too faint on the face to fill');
 // a lamp far along a long wall finds its faces however far the wall runs (faces are looked up by where they lie)
 const long={quad:[[90,-2000],[90,2000],[95,2000],[95,-2000]],from:[95,2000],to:[95,-2000],normal:[-1,0],z0:0,z1:120};
 const lit=after(createLightLayer({bounds,tint,over:[{packet,over:'cover',height:120,faces:[long]}],lights:[{...lamp,position:[40,1500],base:[40,1500]}],wall_light:.5}));
 assert.equal(lit.length,2,'lit at its far end');
});

test('drawLooks gives the faces a cover shows when the night asks for them',async()=>{
 const run=async faces=>{const {world,render}=fixture();render.registerRenderer('recording',recordingRenderer);await render.setRenderer('recording',{surface:null});render.setHeightView({eye:600});
  world.elements.createEntity({kind:'static',position:[50,150],components:[{name:'w',layers:[{layer:0,height:0,thickness:120,solid:false,sides:'#777',steps:[{shape:'rectangle',x:-100,y:-4,width:200,height:8,fill:'#333'}]}]}]});world.updateState(1/60);
  render.beginFrame();render.drawLooks(1,{covers:24,faces});render.endFrame();const over=render.nightOver();render.dispose();return over.filter(o=>o.over==='cover');};
 assert.equal((await run(false))[0].faces,undefined,'not asked: none');
 const [cover]=await run(true);
 assert.ok(cover.faces.length>=1,'the face the camera sees');
 assert.ok(cover.faces.every(f=>f.quad.length===4&&f.normal[1]===-1),'the north face, which looks toward the camera above it');
});

test('a night\'s wall_light is a share, 0 to 1, off by default',()=>{
 assert.equal(readNight({}).wall_light,0);assert.equal(readNight({wall_light:.6}).wall_light,.6);
 assert.throws(()=>readNight({wall_light:2}),/wall_light/);
});

test('a part the screen cannot show at all is not drawn, leaning from its base to its top',()=>{
 const world=new physicsSystem(),e=world.elements.createEntity({kind:'static',position:[1000,0],components:[{name:'b',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#777',steps:[box]}]}]});
 const view=new heightView({camera:[0,0],eye:900}),screen=b=>({bounds:b,zoom:1});
 assert.equal(drawComponents(e,null,1,{view,screen:screen({left:-200,top:-200,right:200,bottom:200})}).length,0,'off screen: nothing');
 assert.equal(drawComponents(e,null,1,{view,screen:screen({left:-200,top:-200,right:1000,bottom:200})}).length,1,'its foot on screen: drawn');
 const k=view.k(40);assert.ok(1100*k>1100+20+16);assert.equal(drawComponents(e,null,1,{view,screen:screen({left:1100+20,top:-200,right:1100*k,bottom:200})}).length,1,'only its leaning top on screen: drawn');
});

test('a lit band, a window drawn as lit steps, and a plain one when it is too small on screen to show them',()=>{
 const world=new physicsSystem(),view=new heightView({camera:[0,0],eye:900});
 const win=fill=>[{shape:'rectangle',x:-8,y:0,width:16,height:10,fill},{shape:'rectangle',x:-.5,y:0,width:1,height:10,fill:'#222'}];
 const art={storeys:{height:20},bays:{width:40},seed:3,bands:[{from:-2,to:-1,fill:'#b49cff',lit:true}],
  panels:[{width:16,height:10,at:5,steps:win('#345'),lit_steps:win('#e9a775'),lit:1,fill:'#123',lit_fill:'#ffcc88',detail:30}]};
 const e=world.elements.createEntity({kind:'static',position:[0,300],components:[{name:'b',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#777',facade:art,steps:[box]}]}]});
 const fills=(zoom,shines=true)=>{const [part]=drawComponents(e,null,1,{view,shines,screen:{bounds:{left:-2000,top:-2000,right:2000,bottom:2000},zoom}});return {all:part.sides.map(p=>p.material.fill),shine:part.sides.filter(p=>p.shine).flatMap(p=>p.geometry.commands.filter(c=>c[0]!=='close').map(c=>`${c[1].toFixed(6)},${c[2].toFixed(6)}`)),lit:fill=>part.sides.filter(p=>!p.shine&&p.material.fill===fill).flatMap(p=>p.geometry.commands.filter(c=>c[0]!=='close').map(c=>`${c[1].toFixed(6)},${c[2].toFixed(6)}`))};};
 const big=fills(20);
 const shines=(at,fill)=>at.lit(fill).length>0&&at.lit(fill).every(p=>at.shine.includes(p));   // (every corner drawn in that colour is cut out of the night too)
 assert.ok(shines(big,'#b49cff'),'a lit band shines');
 assert.ok(shines(big,'#e9a775')&&!big.all.includes('#123'),'close up, a lit window is its lit steps, and it shines');
 const small=fills(1);
 assert.ok(shines(small,'#ffcc88')&&!small.all.includes('#e9a775'),'small on screen: the plain panel, lit the same');
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'b',layers:[{layer:0,height:0,thickness:40,sides:'#777',facade:{...art,panels:[{width:4,height:4,lit_steps:win('#fff')}]},steps:[box]}]}]}),/lit_steps/);
});

test('a text step in a panel is text laid on the face: its matrix puts the panel origin where the wall is, lit text shines, detail drops it',()=>{
 const world=new physicsSystem(),view=new heightView({camera:[0,0],eye:900});
 const sign=fill=>[{shape:'rectangle',x:-50,y:0,width:100,height:20,fill:'#222'},{shape:'text',text:'SIGN',x:0,y:10,size:12,align:'center',baseline:'middle',fill}];
 const art={bays:{width:100,margin:0},panels:[{width:100,height:20,at:10,steps:sign('#888'),lit_steps:sign('#fff'),lit:1,fill:'#222',detail:30}]};
 // a board 100 wide, 2 deep, standing 40 tall at y -300: its south face (y -299) looks at the camera at the origin
 const e=world.elements.createEntity({kind:'static',position:[0,-300],components:[{name:'b',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#777',facade:art,steps:[{shape:'rectangle',x:-50,y:-1,width:100,height:2,fill:'#555'}]}]}]});
 const draw=(zoom,shines=true)=>drawComponents(e,null,1,{view,shines,screen:{bounds:{left:-2000,top:-2000,right:2000,bottom:2000},zoom}})[0].sides;
 const sides=draw(20),texts=sides.filter(p=>p.type==='text');
 assert.ok(texts.length>=1&&texts.every(p=>p.text==='SIGN'),'the text is drawn as text');
 const lit=texts.filter(p=>p.material.fill==='#fff');
 assert.ok(lit.length&&lit.some(p=>p.shine),'a lit sign\'s text shines');
 // the panel's origin (its middle, 10 down from its top) sits on the south face (y -299) at height 10 + 20 - 10 = 20
 const m=lit[0].matrix,k=view.k(20),[X,Y]=view.scaled(0,-299,k);
 near(m[4],X,'x',1e-6);near(m[5],Y,'y',1e-6);
 assert.ok(m[0]>0&&m[3]>0,'it reads left to right and upright, as seen from outside');
 assert.ok(!draw(.5).some(p=>p.type==='text'),'smaller on screen than its detail: no text');
});

test('drawNight takes cuts that thin the dark (a reflection pass\'s darknessCut), drawn in the night\'s layer',async()=>{
 class Rec extends recordingRenderer{constructor(...a){super(...a);Rec.last=this;}}
 const {render}=fixture();render.registerRenderer('recording',Rec);await render.setRenderer('recording',{surface:null});
 const cut={type:'shape',geometry:{type:'path',commands:[['move',0,0],['line',40,0],['line',40,40],['close']]},material:{fill:'#ffffff'},blend:'destination-out',opacity:.5};
 render.beginFrame();render.drawLooks();render.drawNight({tint:'rgba(0,0,20,.8)',cuts:[cut]});render.endFrame();
 const night=Rec.last.frames.at(-1).passes.flatMap(p=>p.packets);
 assert.ok(night.some(p=>p.blend==='destination-out'&&p.geometry?.commands?.[1]?.[1]===40),'the cut is in the night\'s pass');
 render.beginFrame();render.drawLooks();render.drawNight({tint:'rgba(0,0,20,.8)'});render.endFrame();
 assert.ok(!Rec.last.frames.at(-1).passes.flatMap(p=>p.packets).some(p=>p.geometry?.commands?.[1]?.[1]===40),'and only when given');
 render.dispose();
});

test('drawNight\'s grade rides on the night\'s layer pass: done where the dark lies, nowhere when not given',async()=>{
 class Rec extends recordingRenderer{constructor(...a){super(...a);Rec.last=this;}}
 const {render}=fixture();render.registerRenderer('recording',Rec);await render.setRenderer('recording',{surface:null});
 render.beginFrame();render.drawLooks();render.drawNight({tint:'rgba(0,0,20,.8)',grade:{hue:'#a040ff',hue_amount:.2},amount:.5});render.endFrame();
 const layer=Rec.last.frames.at(-1).passes.find(p=>p.layer).layer;
 assert.equal(layer.grade.type,'grade');assert.equal(layer.grade.hue_amount,.2);assert.equal(layer.grade.tint_amount,0,'filled in from the defaults');assert.equal(layer.opacity,.5,'at the night\'s amount');
 render.beginFrame();render.drawLooks();render.drawNight({tint:'rgba(0,0,20,.8)'});render.endFrame();
 assert.equal(Rec.last.frames.at(-1).passes.find(p=>p.layer).layer.grade,null);
 render.beginFrame();assert.throws(()=>render.drawNight({tint:'#000',grade:{hue_amount:2}}),/hue_amount/);render.abortFrame?.();
 render.dispose();
});

test('a layer drifts along its way over its period and starts again, turned with its entity',()=>{
 const world=new physicsSystem(),make=(rotation,drift={by:[0,10],period:2})=>world.createEntity({kind:'decoration',position:[0,0],rotation,components:[{name:'screen',layers:[{layer:0,height:0,thickness:0,solid:false,drift,steps:[{shape:'rectangle',x:0,y:0,width:4,height:1,fill:'#fff'}]}]}]});
 const at=(e,time)=>{const m=drawComponents(e,world,1,{time})[0].packets[0].matrix??[1,0,0,1,0,0];return m.slice(4).map(v=>Math.round(v*100)/100);},still=make(0),start=at(still,0),moved=(e,t,from)=>at(e,t).map((v,i)=>Math.round((v-from[i])*100)/100+0);
 assert.deepEqual(moved(still,1,start),[0,5]);assert.deepEqual(moved(still,2,start),[0,0]);assert.deepEqual(moved(still,3,start),[0,5]);
 const turned=make(Math.PI/2);assert.deepEqual(moved(turned,1,at(turned,0)),[-5,0]);
 assert.throws(()=>make(0,{by:[1],period:2}));assert.throws(()=>make(0,{by:[0,1],period:0}));
});

test('a layer pulses over its period down to its low, and shows only while its entity\'s switch says so; a switched layer lights no grid',()=>{
 const world=new physicsSystem(),glowing={shape:'rectangle',x:-5,y:-5,width:10,height:10,fill:'#a6f',emits:{strength:1,reach:20}};
 const e=world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'mat',layers:[{layer:0,height:0,thickness:0,solid:false,steps:[box]},
  {layer:1,height:0,thickness:0,solid:false,shown_when:'!occupied',pulse:{period:2,low:.5},steps:[box]},{layer:2,height:0,thickness:0,solid:false,shown_when:'occupied',steps:[glowing]}]}]});
 const layers=t=>drawComponents(e,null,1,{time:t}).map(p=>[p.layer,p.packets[0].opacity]);
 assert.deepEqual(layers(0),[[0,1],[1,.75]],'at rest: the steady one and the pulsing one, halfway up its swell');
 near(layers(.5)[1][1],1,'a quarter period on: full');near(layers(1.5)[1][1],.5,'three quarters: its low');near(pulseAt({period:2,low:.5},1),.75);
 e.set('occupied',true);assert.deepEqual(layers(0).map(l=>l[0]),[0,2],'occupied: the other look');
 assert.equal(entityEmitters(e,null).length,0,'a switched layer comes and goes, so it does not light the baked grid');
 e.set('occupied',false);assert.equal(drawComponents(e,null,1,{time:0,pictures:true}).find(p=>p.layer===1).picture,undefined,'a pulsing layer is drawn each frame, never a picture');
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'x',layers:[{layer:0,pulse:{period:0},steps:[box]}]}]}),/pulse/);
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'x',layers:[{layer:0,shown_when:'is occupied',steps:[box]}]}]}),/shown_when/);
 // A blink: full for its share of each period, its low the rest; lamps with later starts light one after another.
 const sweep=[0,.2,.4].map(s=>({period:1,low:0,on:[s,.7]}));
 assert.deepEqual([.1,.3,.5,.8,1.1].map(t=>sweep.map(p=>pulseAt(p,t))),[[1,0,0],[1,1,0],[1,1,1],[0,0,0],[1,0,0]],'one, two, three, all out, and round again');
 const blink=world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'x',layers:[{layer:0,solid:false,pulse:{period:1,on:[.2,.7]},steps:[box]}]}]});
 assert.deepEqual(blink.get('components')[0].layers[0].pulse,{period:1,low:0,on:[.2,.7]},'the window is kept');
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'x',layers:[{layer:0,pulse:{period:1,on:[.7,.2]},steps:[box]}]}]}),/pulse/);
});

test('a facade part can be laid on chosen walls (faces, in the thing\'s own frame) and in chosen bays (from 0; -1 the last)',()=>{
 const lit=(more,rotation=0)=>facadeEmitters([box],{...facade,panels:[{...facade.panels[0],lit:1,...more}]},{at:[0,0],rotation},{},0,40);
 const all=lit({}),front=lit({faces:['south']});
 assert.ok(front.length>0&&front.length<all.length,'only the front');assert.ok(front.every(e=>e.outline[0][1]>30),'the south wall: +y');
 assert.equal(lit({faces:['south'],bays:[0,-1]}).length,2,'its first and last bays');
 const turned=lit({faces:['south']},Math.PI/2);assert.ok(turned.every(e=>e.outline[0][0]<-30),'turned a quarter, the front faces west in the world');
 assert.throws(()=>new physicsSystem().elements.createEntity({kind:'static',position:[0,0],components:[{name:'b',layers:[{layer:0,thickness:40,sides:'#777',steps:[box],facade:{panels:[{width:4,faces:['up']}]}}]}]}),/faces/);
 assert.throws(()=>new physicsSystem().elements.createEntity({kind:'static',position:[0,0],components:[{name:'b',layers:[{layer:0,thickness:40,sides:'#777',steps:[box],facade:{panels:[{width:4,bays:[.5]}]}}]}]}),/bays/);
});

test('a look\'s lean makes a thing lean that many times as hard as the view, so its fronts read from across the road',()=>{
 const world=new physicsSystem(),make=look=>world.elements.createEntity({kind:'static',position:[0,-200],look,components:[{name:'b',layers:[{layer:0,height:0,thickness:40,solid:false,sides:'#777',steps:[box]}]}]});
 const view=new heightView({camera:[0,0],eye:300}),top=look=>drawComponents(make(look),null,1,{view}).at(-1).packets[0].matrix[0];
 near(top({})-1,view.k(40)-1,'as the street');near(top({lean:2})-1,(view.k(40)-1)*2,'twice as hard');
 assert.throws(()=>drawComponents(make({lean:-1}),null,1,{view}),/lean/);
});

test('a layer marked stamp: false is drawn as its shapes, never as a kept picture',()=>{
 const world=new physicsSystem({gravity:[0,0]}),steps=[{shape:'rectangle',x:-10,y:-10,width:20,height:20,fill:'#444'}],view=new heightView({camera:[0,0],eye:700});
 const part=more=>{const e=world.elements.createEntity({kind:'static',position:[0,-100],components:[{name:'a',layers:[{layer:0,height:14,solid:false,slope:[0,-.5],steps,...more}]}]});return drawComponents(e,world.elements.data_source??null,1,{view,pictures:true})[0];};
 assert.ok(part({}).picture);const plain=part({stamp:false});assert.equal(plain.picture,undefined);assert.equal(plain.packets.length,1);
 assert.throws(()=>part({stamp:'no'}),/stamp/);
});
test('a sloped layer (an awning) draws its top in its own tilted plane, and its walls rise to it corner by corner',()=>{
 const world=new physicsSystem(),aw={shape:'rectangle',x:-20,y:0,width:40,height:16,fill:'#e2902c'};
 const e=world.elements.createEntity({kind:'static',position:[0,-100],components:[{name:'a',layers:[{layer:0,height:14,thickness:1,solid:false,slope:[0,-.5],sides:'#c07020',steps:[aw]}]}]});
 const view=new heightView({camera:[0,0],eye:300}),[part]=drawComponents(e,null,1,{view}),M=part.packets[0].matrix;
 const on=(x,y)=>[M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]],near2=(a,b,why)=>{near(a[0],b[0],why,1e-6);near(a[1],b[1],why,1e-6);};
 near2(on(-20,0),view.at(-20,-100,15),'its back edge at its top');near2(on(-20,16),view.at(-20,-84,7),'its front edge 8 lower: half a unit down per unit out');
 assert.ok(part.sides.length>0,'its valance shows');
 // a house's roof, 640 wide and falling 170: every corner stands where its height puts it, turned or not, not only the three the plane is fitted through
 for(const rotation of [0,2]){
  const roof=world.elements.createEntity({kind:'static',position:[-500,-300],rotation,components:[{name:'r',layers:[{layer:0,height:400,slope:[0,-.75],solid:false,steps:[{shape:'rectangle',x:-320,y:0,width:640,height:226,fill:'#444'}]}]}]});
  const [top]=drawComponents(roof,null,1,{view:new heightView({camera:[0,0],eye:3000,lean:1.6})}),{matrix:R,geometry}=top.packets[0],corners=geometry.commands.filter(c=>c[0]!=='close');assert.equal(corners.length,4);
  const seen=new heightView({camera:[0,0],eye:3000,lean:1.6}),c=Math.cos(rotation),s=Math.sin(rotation);
  [[-320,0],[320,0],[320,226],[-320,226]].forEach(([x,y],i)=>{const [,u,v]=corners[i],want=seen.at(-500+x*c-y*s,-300+x*s+y*c,400-.75*y);near(R[0]*u+R[2]*v+R[4],want[0],`corner ${i} x`,1e-6);near(R[1]*u+R[3]*v+R[5],want[1],`corner ${i} y`,1e-6);});
 }
 // a rigid house's roof fills with its body, from the height its data gives; a loose one (an awning) fills nothing and keeps its height order
 const parts=[{name:'r',layers:[{layer:0,height:40,slope:[0,-.5],solid:false,steps:[{shape:'rectangle',x:-50,y:-60,width:100,height:80,fill:'#444'}]}]}],fills=solid_body=>drawComponents(world.elements.createEntity({kind:'static',position:[0,-300],components:parts,look:{solid_body}}),null,1,{view})[0].solid;
 assert.equal(fills(false),null);const solid=fills(true);assert.ok(solid.rigid);near(solid.z0,40,'its own height');near(solid.z1,70,'its high edge');
 // and holds the night over what is under it when it says so, by its own outline
 const held=cover=>drawComponents(world.elements.createEntity({kind:'static',position:[0,-300],components:[{name:'r',layers:[{...parts[0].layers[0],...(cover===undefined?{}:{cover})}]}]}),null,1,{view,covers:24})[0].cover;
 assert.equal(held(undefined),null);const over=held(true).geometry.commands.filter(c=>c[0]!=='close').map(c=>[c[1],c[2]]);
 for(const [x,y] of [[-50,-60],[50,-60],[50,20],[-50,20]]){const [u,v]=view.at(x,-300+y,40-.5*y);assert.ok(over.some(p=>Math.hypot(p[0]-u,p[1]-v)<1e-6),`its corner ${x}, ${y}`);}
 assert.throws(()=>world.elements.createEntity({kind:'static',position:[0,0],components:[{name:'x',layers:[{layer:0,slope:[0],steps:[aw]}]}]}),/slope/);
});

test('lights cast shadows on the walls while the switch is on: kept until the light moves or a blocker near it changes',()=>{
 const {world,render}=fixture();
 world.elements.createEntity({kind:'static',position:[150,50],collision_shape:{shape_type:'box',dimensions:[10,1000]}});
 const lamp=world.elements.createEntity({kind:'static',position:[50,50],data:{emission:{shape:'point',radius:200,position:[0,0],shadows:'static'}}});
 const free=world.elements.createEntity({kind:'static',position:[60,60],data:{emission:{shape:'point',radius:50,position:[0,0],shadows:'none'}}});
 const lights=()=>{render.beginFrame();const out=render.visibleLights();render.abortFrame();return out;};
 const [a]=lights();assert.equal(a.polygon,undefined,'off by default');assert.equal(a.shadows,'static');assert.deepEqual(a.origin,[50,50]);
 assert.equal(render.setLightShadows(true),true);
 const [b,c]=lights();assert.ok(b.polygon.length>=3);assert.ok(Math.max(...b.polygon.map(p=>p[0]))<=145.001,'stopped at the near face of the wall');assert.equal(c.polygon,undefined,'shadows none: no polygon');
 const [b2]=lights();assert.equal(b2.polygon,b.polygon,'the same array while nothing changes (so the tiles stay cached)');
 world.elements.createEntity({kind:'static',position:[50,0],collision_shape:{shape_type:'box',dimensions:[1000,10]}});
 const [b3]=lights();assert.notEqual(b3.polygon,b.polygon,'a new wall in reach casts it again');assert.ok(Math.min(...b3.polygon.map(p=>p[1]))>=4.999);
 const door=world.elements.createEntity({kind:'prop',position:[80,60],blocks_light:true,collision_shape:{shape_type:'box',dimensions:[4,4]}});
 const casts=()=>world.getLightRevision({origin:[50,50],radius:200}),was=casts(),[b5]=lights();door.moveTo(80,70);
 assert.notEqual(casts(),was,'a door stirring in its reach has it cast again');assert.equal(lights()[0].polygon,b5.polygon,'but a moving thing throws no shadow from a static light: the same array');
 lamp.moveTo(40,50);const [b4]=lights();assert.notEqual(b4.polygon,b3.polygon,'and so does moving');
 assert.throws(()=>render.setLightShadows({resolution:2}),/resolution/);
 assert.equal(render.setLightShadows(null),false);const [d]=lights();assert.equal(d.polygon,undefined,'off again');
 render.dispose();
});

test('rooms thin the night: an outdoor room to the sky\'s darkness, an indoor room to its fill while its lights are on',()=>{
 const rects=[{x:0,y:0,w:10,h:10}],night={tint:'rgba(0,0,0,.8)'};
 const areas=nightAreas([{type:'outdoor',rects,flags:{}},{type:'indoor',fill:.4,rects,flags:{}},{type:'indoor',fill:.4,rects,flags:{lights_off:true}},{type:'indoor',fill:null,rects,flags:{}},{type:'indoor',fill:.9,rects,flags:{}}],night,{sky:.2});
 assert.deepEqual(areas.map(a=>a.cut),[.75,.5],'the sky lets .75 of the dark through... away; the fill .5; lights off, no fill, or a fill darker than the night: none');
 assert.equal(nightAreas([{type:'outdoor',rects,flags:{}}],night,{sky:.8}).length,0,'a full night sky thins nothing');
 assert.equal(nightAreas([{type:'outdoor',rects,flags:{}}],night,{sky:.31})[0].cut,39/64,'in steps of 1/64');
});

test('a step whose material is a "$name" look value is read through the look when the night looks for glowing steps',async()=>{
 const materials={'kit:chrome':{kind:'material',fill:'#ccd'},'kit:neon':{kind:'material',fill:'#f0a',emits:true}};
 const world=new physicsSystem({asset_library:{getResource:id=>{if(!materials[id])throw new Error(`Unknown asset resource: ${id}`);return materials[id];},resolveTemplate:(id,packet={})=>structuredClone(packet)}});
 const render=new renderSystem({physics_system:world,camera:new cameraSystem({position:[50,50],viewport:{width:400,height:400}})});
 render.registerRenderer('recording',recordingRenderer);await render.setRenderer('recording',{surface:null});render.setHeightView({eye:900});
 const part=m=>({name:'wheel',layers:[{layer:0,height:0,thickness:4,solid:false,steps:[{shape:'circle',x:0,y:0,radius:5,material:'$wheel'}]}]});
 world.elements.createEntity({kind:'static',position:[40,50],look:{values:{wheel:'kit:chrome'}},components:[part()]});
 world.elements.createEntity({kind:'static',position:[80,50],look:{values:{wheel:'kit:neon'}},components:[part()]});
 world.updateState(1/60);
 render.beginFrame();render.drawLooks(1,{covers:24});const shines=render.nightOver().filter(o=>o.over==='shine');render.endFrame();
 assert.equal(shines.length,1,'the neon one shines, the chrome one does not, from one drawing');
 render.dispose();
});

test('a beam reaches in from outside the view and its shadow follows walls',()=>{
 const {world,render}=fixture();
 world.elements.createEntity({kind:'static',position:[150,50],collision_shape:{shape_type:'box',dimensions:[10,2500]}});
 world.elements.createEntity({kind:'vehicle',position:[-750,50],data:{lights:[{shape:'beam',length:1100,width:360,shadows:'static'}]}});
 render.setLightShadows(true);
 const read=()=>{render.beginFrame();const [light]=render.visibleLights();render.abortFrame();return light;};
 const beam=read();
 assert.ok(beam.polygon.length>=3);
 assert.ok(Math.max(...beam.polygon.map(p=>p[0]))<=145.001);
 assert.equal(read().polygon,beam.polygon);
});

test('night tiles stay on the world grid during a pan and invalidate only the affected pictures',async()=>{
 const camera=new cameraSystem({viewport:{width:100,height:100}}),render=new renderSystem({physics_system:new physicsSystem(),camera});
 render.registerRenderer('record',recordingRenderer);await render.setRenderer('record',{surface:null});
 const sample=(x,color='#f00')=>{
  camera.setView({position:[x,50]});
  render.beginFrame();render.drawNight({tint:'#001',tile_size:100,margin:30,lights:[
   {position:[-60,50],radius:10,color,glow:.6,still:true},
   {position:[30,50],radius:10,color:'#ff0',glow:.4,still:true}
  ]});render.endFrame();
  return render.getFrameSnapshot().passes.flatMap(p=>p.packets).filter(p=>p.picture);
 };
 const a=sample(-10),b=sample(-9.25),c=sample(-9.25,'#00f');
 assert.equal(a.length,4);
 assert.deepEqual(a.map(p=>p.picture.key),b.map(p=>p.picture.key));
 assert.ok(a.every(p=>p.picture.bounds[0]%100===0&&p.picture.bounds[2]===100&&p.picture.bounds[3]===100));
 assert.equal(b.filter((p,i)=>p.picture.key!==c[i].picture.key).length,1);
 const ahead=sample(-65);
 assert.ok(ahead.some(p=>p.prepare&&p.picture.bounds[0]===0));
 assert.ok(ahead.some(p=>!p.prepare&&p.picture.bounds[0]===-100));
 render.dispose();
});

test('live lights beyond the view skip submission, while a light reaching into the view still draws',()=>{
 const view={left:0,top:0,right:100,bottom:100},extent={...view,right:256},tint='#112';
 const lamp=x=>({position:[x,40],radius:20,still:'stamp',color:'#fff',glow:1});
 const parts=lights=>createLightLayerParts({view,extent,tint,lights,tile_size:128,ahead:64}).filter(p=>p.picture);
 assert.equal(parts([lamp(130)]).length,0);
 assert.equal(parts([lamp(119)]).length,2);
});

test('automatic night tiles follow the light layer density and respect explicit sizes',async()=>{
 const camera=new cameraSystem({position:[50,50],viewport:{width:100,height:100,pixel_ratio:2}});
 const render=new renderSystem({physics_system:new physicsSystem(),camera});
 render.registerRenderer('record',recordingRenderer);await render.setRenderer('record',{surface:null});
 const width=(zoom,scale,tile_size)=>{
  camera.setView({zoom});render.beginFrame();
  render.drawNight({tint:'#001',scale,tile_size,lights:[{position:[50,50],radius:10,still:true}]});
  render.endFrame();
  return render.getFrameSnapshot().passes.flatMap(p=>p.packets).find(p=>p.picture).picture.bounds[2];
 };
 assert.equal(width(1,.5),256);assert.equal(width(.5,.5),512);
 assert.equal(width(.5,1),256);assert.equal(width(.5,.5,128),128);
 render.dispose();
});

test('drawNight draws every live light on screen, at most max_lights of those off it (nearest first), and every still one', async () => {
 class Rec extends recordingRenderer{constructor(...a){super(...a);Rec.last=this;}}
 const {render}=fixture();render.registerRenderer('recording',Rec);await render.setRenderer('recording',{surface:null});
 const [cx,cy]=[50,50];
 const near=[0,1].map(i=>({position:[cx+i*10,cy],radius:20,color:'#ffcc88',glow:.5}));
 const off=[0,1,2,3,4].map(i=>({position:[1e5+i*30,cy],radius:20,color:'#ffcc88',glow:.5}));
 const still={still:true,position:[cx-40,cy],radius:20,color:'#ffcc88',glow:.5};
 const lights=[...near,...off,still];
 render.beginFrame();render.drawLooks();const all=render.drawNight({tint:'rgba(0,0,20,.8)',carried:false,lights});render.endFrame();
 render.beginFrame();render.drawLooks();const two=render.drawNight({tint:'rgba(0,0,20,.8)',carried:false,lights,max_lights:2});render.endFrame();
 render.beginFrame();render.drawLooks();const none=render.drawNight({tint:'rgba(0,0,20,.8)',carried:false,lights,max_lights:0});render.endFrame();
 assert.equal(all,8);
 assert.equal(two,5,'both on screen, the two nearest off it and the still one');
 assert.equal(none,3,'a light on screen shines whatever the cap');
 assert.throws(()=>{render.beginFrame();try{render.drawNight({tint:'#000',max_lights:-1});}finally{render.abortFrame();}},/max_lights/);
 render.dispose();
});

test('frozen steps glow the same wherever they stand: worked out once at the origin and moved, as if worked out in place',()=>{
 const lamp=Object.freeze([Object.freeze({shape:'circle',x:4,y:2,radius:6,fill:'#ffaa00',emits:Object.freeze({strength:.8,reach:90,height:30})}),Object.freeze({shape:'line',points:Object.freeze([Object.freeze([-10,0]),Object.freeze([10,0])]),line_width:2,stroke:'#88ccff',emits:Object.freeze({strength:.5,reach:40})})]);
 const loose=JSON.parse(JSON.stringify(lamp));
 for(const [position,rotation,elevation] of [[[0,0],0,0],[[300,-120],.7,12],[[-50,900],2.4,0]]){
  const placed=(steps)=>entityEmitters({position,rotation,elevation,components:[{name:'l',at:[5,-3],rotation:.3,layers:[{layer:0,height:8,thickness:0,steps}]}],data:{look:{values:{}}}},null);
  const a=placed(lamp),b=placed(loose);assert.equal(a.length,2);
  a.forEach((e,i)=>{assert.equal(e.color,b[i].color);near(e.height,b[i].height);near(e.reach,b[i].reach);e.bounds.forEach((v,k)=>near(v,b[i].bounds[k]));e.outline.forEach((p,k)=>{near(p[0],b[i].outline[k][0]);near(p[1],b[i].outline[k][1]);});});
 }
});

test('camera culling fades a vehicle lamp both ways, reversing mid-fade without changing the source', async()=>{
 const camera=new cameraSystem({viewport:{width:100,height:100}});
 const world=new physicsSystem(),render=new renderSystem({physics_system:world,camera});
 world.elements.createEntity({kind:'vehicle',position:[95,50],data:{lights:[{radius:60,color:'#f00',intensity:.8,glow:.6}]}});
 render.registerRenderer('record',recordingRenderer);await render.setRenderer('record',{surface:null});
 function sample(x,time){
  camera.setView({position:[x,50]});
  render.beginFrame();render.setLightClock({time});
  render.drawNight({tint:'#001',max_lights:0,fade_seconds:.2});
  assert.equal(render.visibleLights()[0].glow,.6);
  render.endFrame();
  const lamps=render.getFrameSnapshot().passes.flatMap(p=>p.packets).filter(p=>p.picture?.key.includes(':stamp:'));
  return lamps.map(p=>p.opacity);
 }
 assert.deepEqual(sample(50,0),[.8,.6]);
 assert.deepEqual(sample(40,.1),[.4,.3]);
 assert.deepEqual(sample(40,.1),[.4,.3]);
 near(sample(50,.15)[1],.6*.84375,'reverse');
 assert.deepEqual(sample(40,.36),[]);
 near(sample(50,.46)[0],.4,'fade in');
 assert.deepEqual(sample(50,.58),[.8,.6]);
 render.dispose();
});

test('a night tile is named by its lights\' shadows, so the same shadow cast again finds its picture and another one does not',()=>{
 const keys=polygon=>createLightLayerParts({extent:{left:0,top:0,right:100,bottom:100},tint:'#001',tile_size:100,lights:[{position:[50,50],radius:40,color:'#fff',glow:.5,still:true,polygon}]}).filter(p=>p.picture).map(p=>p.picture.key);
 const square=(r=30)=>[[50-r,50-r],[50+r,50-r],[50+r,50+r],[50-r,50+r]];
 assert.deepEqual(keys(square()),keys(square()));assert.notDeepEqual(keys(square()),keys(square(31)));
});
