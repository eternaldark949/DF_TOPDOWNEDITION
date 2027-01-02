// ===== LV0 BASEMENT =====
// Shapes of one paint joined into one path: only where the picture stays the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import {artScene,drawComponents,heightView,pulseAt} from '../index.mjs';
import {physicsSystem} from '../../physics/index.mjs';
import {batchShapes,joinedArt} from '../shape-batch.mjs';

const art=steps=>{const scene=new artScene();scene.mark_shines=true;return scene.draw(steps).finish();};
const circle=(x,fill,radius=5)=>({shape:'circle',x,y:0,radius,fill}),box=(x,y,w,h,fill,more={})=>({shape:'rectangle',x,y,width:w,height:h,fill,...more});
const fills=packets=>packets.map(p=>p.material.fill),moves=p=>p.geometry.commands.filter(c=>c[0]==='move').length;

test('bulbs and their halos, drawn in turn, become two fills in the order they were laid',()=>{
 const out=batchShapes(art([0,40,80].flatMap(x=>[circle(x,'rgba(255,200,120,0.2)',9),circle(x,'#ffe6b0')])));
 assert.deepEqual(fills(out),['rgba(255,200,120,0.2)','#ffe6b0']);assert.deepEqual(out.map(moves),[3,3]);
});

test('a shape never goes under one drawn before it, and see-through shapes that overlap stay apart',()=>{
 assert.deepEqual(fills(batchShapes(art([box(0,0,10,10,'#f00'),box(5,0,10,10,'#00f'),box(5,0,10,10,'#f00')]))),['#f00','#00f','#f00']);
 assert.equal(batchShapes(art([circle(0,'rgba(0,0,0,.3)'),circle(4,'rgba(0,0,0,.3)')])).length,2);
 assert.equal(batchShapes(art([circle(0,'#000'),circle(4,'#000')])).length,1,'opaque ones that turn alike may');
 const wound=[{shape:'polygon',points:[[0,0],[10,0],[10,10],[0,10]],fill:'#000'},{shape:'polygon',points:[[0,0],[0,10],[10,10],[10,0]],fill:'#000'}];
 assert.equal(batchShapes(art(wound)).length,2,'turning opposite ways they would cut a hole in each other');
});

test('what cannot join is given back as it was, in its place: strokes, blurs, text, fading paint',()=>{
 const packets=art([box(0,0,5,5,'#111'),{shape:'line',points:[[20,0],[30,0]],stroke:'#222'},box(40,0,5,5,'#333',{blur:2}),{shape:'text',text:'A',x:60,y:0,fill:'#444'},box(80,0,5,5,'#111')]);
 const out=batchShapes(packets);assert.equal(out.length,5);out.forEach((p,i)=>assert.equal(p,packets[i]));
 const letters=batchShapes(art([0,20,40].map(x=>({shape:'polygon',points:[[x,0],[x+8,0],[x+4,9]],fill:'#fea',stroke:'#fea',line_width:.9}))));
 assert.equal(letters.length,1,'an outline in the fill\'s own colour does join');assert.equal(letters[0].material.stroke_width,.9);
});

test('shapes keep their place when their frames differ, and an arc stays an arc',()=>{
 const [one]=batchShapes(art([{shape:'group',x:10,y:0,rotation:Math.PI/2,scale:2,steps:[circle(3,'#abc',1)]},{shape:'group',x:50,y:0,steps:[circle(0,'#abc',1)]}]));
 const arcs=one.geometry.commands.filter(c=>c[0]==='ellipse');assert.equal(arcs.length,2);
 assert.ok(Math.hypot(arcs[0][1]-10,arcs[0][2]-6)<1e-9);assert.equal(arcs[0][3],2);assert.deepEqual(arcs[1].slice(1,4),[50,0,1]);
});

test('what glows is cut out of the night by how much it hides, whatever its colour',()=>{
 const {packets,shines}=joinedArt(art([circle(0,'#f00'),circle(40,'#0f0'),circle(80,'#00f')].map(s=>({...s,emits:true})).concat(circle(120,'#fff'))));
 assert.equal(packets.length,4);assert.equal(shines.length,1);assert.equal(moves(shines[0]),3,'only the glowing three');
 assert.ok([...packets,...shines].every(p=>p.shine===undefined));
});

test('a building with a pulsing layer keeps its parts between frames and only dims that layer',()=>{
 const world=new physicsSystem(),view=new heightView({camera:[0,0],eye:900}),pulse={period:2,low:.2};
 const layer=(fill,more={})=>({layer:0,height:0,thickness:40,solid:false,sides:'#777',steps:[box(-50,-20,100,40,fill)],...more});
 const make=list=>world.elements.createEntity({kind:'static',position:[0,-300],components:list});
 const e=make([{name:'hall',layers:[layer('#333')]},{name:'glow',layers:[layer('#f0f',{pulse})]}]);
 const at=time=>drawComponents(e,null,1,{view,time}),part=(parts,name)=>parts.find(p=>p.component===name);
 const a=at(0),b=at(.5);
 assert.equal(part(a,'hall'),part(at(1.3),'hall'),'the hall is the same one, not drawn again');
 for(const [parts,time] of [[a,0],[b,.5]]){
  const k=pulseAt(pulse,time),glow=part(parts,'glow');assert.ok([...glow.sides,...glow.packets].length);
  for(const p of [...glow.sides,...glow.packets])assert.ok(Math.abs((p.opacity??1)-k)<1e-9,`${p.opacity} at ${time}`);
 }
});
