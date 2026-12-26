// ===== LV0 BASEMENT =====
// What the weather leaves: a cover's stages fade in between their amounts, a stage that replaces hides those before
// it once fully shown, and a whole one hides the surface too; drawn over the materials that take the cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readWeatherCover,shownStages,coverAmounts,coverStep,COVER_STEPS,artScene,drawingEmitters} from '../index.mjs';
import {coverKey} from '../covers.mjs';

const SNOW={state:'snow',stages:[{material:'dust',to:.4},{material:'drift',from:.2,to:.7,replaces:true},{material:'full',from:.6,to:1,whole:true}]};

test('a weather cover is read, and what it does not know is refused',()=>{
    const c=readWeatherCover({kind:'weather_cover',...SNOW});
    assert.deepEqual(c.stages.map(s=>[s.from,s.to,s.replaces,s.whole]),[[0,.4,false,false],[.2,.7,true,false],[.6,1,true,true]],'whole replaces too');
    assert.throws(()=>readWeatherCover({...SNOW,melt:3}),/unknown field melt/);
    assert.throws(()=>readWeatherCover({state:'snow',stages:[]}),/stages/);
    assert.throws(()=>readWeatherCover({state:'snow',stages:[{material:'dust',from:.5,to:.5}]}),/0 <= from < to <= 1/);
    assert.throws(()=>readWeatherCover({state:'snow',stages:[{material:'dust',whole:1}]}),/true or false/);
});

test('stages fade in, a fully shown one that replaces hides those before it, and a whole one the surface',()=>{
    const {stages}=readWeatherCover(SNOW),names=a=>shownStages(stages,a).stages.map(([s,k])=>`${s.material}${+k.toFixed(2)}`);
    assert.deepEqual(names(0),[]);assert.deepEqual(names(.2),['dust0.5']);
    assert.deepEqual(names(.45),['dust1','drift0.5'],'the dusting stays under drifts still coming');
    assert.deepEqual(names(.7),['drift1','full0.25'],'whole drifts hold the dusting');assert.equal(shownStages(stages,.7).hides,false);
    assert.deepEqual(names(1),['full1']);assert.equal(shownStages(stages,1).hides,true,'deep snow hides the lawn');
});

test('cover is read in steps, and a still picture is keyed by them',()=>{
    assert.equal(coverStep(.51),8/COVER_STEPS);assert.equal(coverStep(2),1);
    assert.equal(coverAmounts({snow:.01,rain:0}),null,'under a step is none');
    const a=coverAmounts({snow:.5,rain:.26});assert.deepEqual(a,{snow:.5,rain:.25});assert.equal(coverKey(a),'rain4,snow8');
    assert.throws(()=>coverAmounts({snow:'deep'}),/number/);
});

test('a cover is drawn over each material that takes it, the same shape in the stage\'s paint',()=>{
    const {stages}=readWeatherCover(SNOW),paint={dust:{fill:'#eee'},drift:{fill:'#ddd'},full:{fill:'#fff'}};
    const cover={state:'snow',stages:stages.map(s=>({...s,paint:paint[s.material]}))};
    const materials={lawn:{fill:'#3a3',covers:['snow']},road:{fill:'#333'}};
    const draw=amount=>{const scene=new artScene();scene.weather={amounts:{snow:amount},cover:id=>id==='snow'?cover:null};
        return scene.draw([{shape:'rectangle',width:10,height:10,material:'lawn'},{shape:'rectangle',width:10,height:10,material:'road'},{shape:'line',points:[[0,0],[1,1]],material:'lawn'}],{materials}).finish().filter(p=>p.type==='shape');};
    assert.deepEqual(draw(.2).map(p=>[p.material.fill,+p.opacity.toFixed(2)]).slice(0,3),[['#3a3',1],['#eee',.5],['#333',1]],'the dusting half shown over the lawn, none on the road');
    assert.deepEqual(draw(1).map(p=>p.material.fill).slice(0,2),['#fff','#333'],'deep snow: the lawn under it is not drawn');
    assert.equal(draw(1).length,3,'a line takes no cover');
});

test('on a glowing step only its own paint shines through the night: the snow laid over it is drawn in the scene',()=>{
    const {stages}=readWeatherCover(SNOW),paint={dust:{fill:'#eee'},drift:{fill:'#ddd'},full:{fill:'#fff'}};
    const cover={state:'snow',stages:stages.map(s=>({...s,paint:paint[s.material]}))};
    const scene=new artScene();scene.mark_shines=true;scene.weather={amounts:{snow:.45},cover:id=>id==='snow'?cover:null};
    const out=scene.draw([{shape:'circle',radius:10,material:'crown',emits:{strength:1,reach:40}}],{materials:{crown:{fill:'#fc2',covers:['snow']}}}).finish().filter(p=>p.type==='shape');
    assert.deepEqual(out.map(p=>[p.material.fill,!!p.shine]),[['#fc2',true],['#eee',false],['#ddd',false]]);
});

test('a step that glows with a strength of 0 shines through the night and lights nothing round it',()=>{
    const steps=[{shape:'circle',radius:10,fill:'#fc2',emits:{strength:0,reach:1}},{shape:'circle',radius:5,fill:'#a33',emits:false}];
    const scene=new artScene();scene.mark_shines=true;
    assert.deepEqual(scene.draw(steps).finish().map(p=>!!p.shine),[true,false]);
    assert.deepEqual(drawingEmitters(steps),[]);
});
