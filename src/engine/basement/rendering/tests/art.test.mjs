// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderFrame,cameraSystem,artScene,circle,polyline,polygon,rect,roundRect,capsule,smoothShape,glow,groundShadow,hexToRgb,rgbToHex,rgba,mix,shade,seededRandom,hash2,burnColor,burnCast,readColor,drawingEmitters} from '../index.mjs';

const view=()=>new cameraSystem({position:[50,50],viewport:{width:100,height:100}}).getView();
/** Every packet the toolkit makes must pass the frame's own validation. */
const accepted=packets=>{const frame=new renderFrame();frame.begin(view());for(const p of packets)frame.submit(p);return frame.finish().passes[0].packets;};
const ends=commands=>commands.filter(c=>c[0]==='move'||c[0]==='line'||c[0]==='quadratic').map(c=>c.slice(-2));

test('shapes are plain path commands that the frame accepts', () => {
    assert.deepEqual(rect(1,2,3,4),[['rect',1,2,3,4]]);
    assert.equal(polygon([[0,0],[1,0],[0,1]]).at(-1)[0],'close');assert.notEqual(polyline([[0,0],[1,1]]).at(-1)[0],'close');
    assert.throws(()=>polyline([[0,0]]));assert.throws(()=>polygon([[0,0],[1,1]]));
    const box=roundRect(0,0,10,4,9);assert.deepEqual(box[0],['move',2,0],'the radius is clamped to half the short side');
    assert.deepEqual(roundRect(0,0,10,4,0),rect(0,0,10,4));
    const limb=capsule([0,0],[10,0],2);assert.equal(limb.filter(c=>c[0]==='ellipse').length,2);
    const s=new artScene();s.fill(rect(0,0,5,5),'#f00').outlined(box,'#fff','#000',2).stroke(polyline([[0,0],[4,4]]),'#0f0').fill(limb,'#00f').fill(smoothShape([[0,0],[4,0],[4,4],[0,4]]),'#123');
    const packets=accepted(s.finish());assert.equal(packets.length,5);
    assert.deepEqual([packets[1].material.fill,packets[1].material.stroke,packets[1].material.stroke_width],['#fff','#000',2]);
});

test('groups nest transforms and style like canvas save and restore', () => {
    const s=new artScene();s.enter({position:[10,0]},{opacity:.5,blend:'add'}).enter({rotation:Math.PI/2}).fill([circle(0,0,1)],'#fff').leave().leave().fill([circle(0,0,1)],'#fff');
    const [inner,outer]=s.finish();
    assert.deepEqual(inner.matrix.map(v=>+v.toFixed(9)),[0,1,-1,0,10,0]);assert.equal(inner.opacity,.5);assert.equal(inner.blend,'add');
    assert.deepEqual(outer.matrix,[1,0,0,1,0,0]);assert.equal(outer.blend,'normal');
    assert.throws(()=>new artScene().leave());assert.throws(()=>new artScene().enter().finish());
});

test('glows and ground shadows are radial fades the frame accepts, in the group blend unless told', () => {
    const s=new artScene();glow(s,0,0,10,'255,200,0');s.enter({},{blend:'add'});glow(s,0,0,10,'255,200,0',0);s.leave();glow(s,0,0,10,'0,0,255',.3,{blend:'screen',alpha:.5});groundShadow(s,0,0,8,3,{strength:2});
    const [plain,added,screened,shadow]=accepted(s.finish());
    assert.deepEqual([plain.blend,added.blend,screened.blend],['normal','add','screen']);
    assert.equal(plain.material.fill.stops.length,3);assert.equal(added.material.fill.stops.length,2);assert.equal(screened.material.fill.stops[0][1],'rgba(0,0,255,0.5)');
    assert.equal(shadow.material.fill.stops[0][1],'rgba(0,0,0,0.6)');
});

test('the backend takes the masking and lighting blends the classic art uses', () => {
    for(const blend of ['source-atop','destination-over','overlay','soft-light','lighten','darken'])accepted(new artScene().enter({},{blend}).fill([circle(0,0,1)],'#fff').leave().finish());
    assert.throws(()=>accepted(new artScene().enter({},{blend:'copy'}).fill([circle(0,0,1)],'#fff').leave().finish()),'copy would wipe everything under the layer, so it is not a packet blend');
});

test('colour helpers convert, mix and shade hex colours', () => {
    assert.deepEqual(hexToRgb('#f80'),[255,136,0]);assert.equal(rgbToHex([255,136,0]),'#ff8800');assert.throws(()=>hexToRgb('red'));
    assert.equal(rgba('#ff8800',.5),'rgba(255,136,0,0.5)');assert.equal(rgba([1.4,2,3]),'rgba(1,2,3,1)');
    assert.equal(mix('#000000','#ffffff',.5),'#808080');assert.equal(shade('#808080',-1),'#000000');assert.equal(shade('#808080',1),'#ffffff');assert.equal(shade('#808080',0),'#808080');
});

test('seeded randomness repeats for the same seed and cell', () => {
    const a=seededRandom(7),b=seededRandom(7),c=seededRandom(8),run=f=>Array.from({length:5},f);
    const first=run(a);assert.deepEqual(first,run(b));assert.notDeepEqual(first,run(c));assert.ok(first.every(v=>v>=0&&v<1));
    assert.equal(hash2(3,4,1),hash2(3,4,1));assert.notEqual(hash2(3,4,1),hash2(4,3,1));
    const values=Array.from({length:1000},(_,i)=>hash2(i,i*7,2)),mean=values.reduce((s,v)=>s+v,0)/values.length;assert.ok(Math.abs(mean-.5)<.05,`spread evenly (${mean})`);
});

test('rounded boxes take the canvas outline, and text is a packet the frame accepts', () => {
    const box=roundRect(0,0,20,10,4),arcs=box.filter(c=>c[0]==='ellipse');
    assert.equal(arcs.length,4,'four circular corners, as a canvas roundRect');assert.deepEqual(arcs[0].slice(1,5),[16,4,4,4]);
    const s=new artScene();s.enter({position:[10,5]}).clip(rect(0,0,4,4)).text('latte',2,3,{font:{family:'Georgia, serif',size:5,weight:600},align:'center',baseline:'middle'},{fill:'#fff'}).leave();
    const [label]=accepted(s.finish());
    assert.equal(label.type,'text');assert.equal(label.text,'latte');assert.deepEqual(label.transform.slice(4),[12,8]);assert.equal(label.font.weight,600);assert.equal(label.align,'center');
    assert.deepEqual(label.clips[0].transform.slice(4),[-2,-3],'the clip stays where it was drawn');
});

test('the readable drawing calls make the same packets as the shapes they name', () => {
    const a=new artScene().drawRectangle({x:-10,y:-6,width:20,height:12,radius:2,fill:'#5a4632',stroke:'#000',line_width:2}).finish();
    const b=new artScene().paint(roundRect(-10,-6,20,12,2),{fill:'#5a4632',stroke:'#000',stroke_width:2}).finish();
    assert.deepEqual(a,b);
    const s=new artScene().drawCircle({x:1,y:2,radius:3,fill:'#fff'}).drawEllipse({radius_x:2,radius_y:1}).drawCapsule({from:[0,0],to:[5,0],radius:1})
        .drawLine({points:[[0,0],[3,3]]}).drawPolygon({points:[[0,0],[1,0],[0,1]]}).drawCurve({points:[[0,0],[2,0],[2,2]]})
        .drawText({text:'hi',x:1,y:1,size:10}).drawGlow({radius:4,color:'#ff8000'}).drawGroundShadow({radius_x:4,radius_y:2});
    const packets=accepted(s.finish());assert.equal(packets.length,9);
    assert.deepEqual([packets[3].material.fill,packets[3].material.stroke],[null,'#000'],'a line is stroked by default');
    assert.equal(new artScene().drawCircle({radius:1,alpha:.5}).finish()[0].opacity,.5);
    assert.throws(()=>new artScene().drawCircle({radius:1,colour:'#fff'}),/Unknown drawing field: colour/);
});

test('a group can be clipped to one shape, a limb can grow, and a paint reads its $values', () => {
    const leg={shape:'limb',from:[0,0],to:[20,0],radii:'$calf'};
    const [knit,band]=new artScene().draw([
        {shape:'group',clip:{...leg,grow:.5},steps:[{shape:'polygon',points:[[0,-9],[30,-9],[30,9],[0,9]],fill:{type:'linear',from:[0,-4],to:[0,4],stops:[[0,'$hose'],[1,'rgba(0,0,0,0)']]}}]},
        {...leg,grow:1,fill:{type:'pattern',texture:'knit',values:{ink:'$hose'}}}],{values:{calf:[3,3.5,2],hose:'#123456'}}).finish();accepted([knit]);
    assert.equal(knit.clips.length,1,'the knit paints only inside the leg');assert.equal(knit.material.fill.stops[0][1],'#123456','a gradient stop reads the look');
    assert.equal(band.clips.length,0,'the clip ends with its group');assert.deepEqual(band.material.fill.values,{ink:'#123456'},'and a pattern its texture values');
    const r=new artScene().draw([{shape:'limb',from:[0,0],to:[20,0],radii:[3,3.5,2],grow:1}]).finish()[0].geometry,w=new artScene().draw([{shape:'limb',from:[0,0],to:[20,0],radii:[4,4.5,3]}]).finish()[0].geometry;
    assert.deepEqual(r,w,'grown by 1 it is the limb 1 wider all round');
    assert.throws(()=>new artScene().draw([{shape:'group',clip:{shape:'star'},steps:[]}]),/Unknown drawing shape: star/);
});

test('a drawing is data: steps in local space, groups, and $values from a look', () => {
    const drawing=[
        {shape:'rectangle',x:-10,y:-6,width:20,height:12,fill:'$body'},
        {shape:'group',x:5,y:0,rotation:Math.PI/2,steps:[{shape:'circle',radius:3,fill:'$lamp',alpha:.8}]},
        {shape:'line',points:[[-8,6],[8,6]],stroke:'#2b2118',line_width:1}
    ];
    const [box,lamp,line]=accepted(new artScene().draw(drawing,{at:[100,50],rotation:0,scale:2,values:{body:'#5a4632',lamp:'#c9b28a'}}).finish());
    assert.equal(box.material.fill,'#5a4632');assert.equal(lamp.material.fill,'#c9b28a');assert.equal(lamp.opacity,.8);assert.equal(line.material.stroke,'#2b2118');
    const m=new artScene().draw(drawing,{at:[100,50],scale:2,values:{body:'#000',lamp:'#fff'}}).finish()[1].matrix.map(v=>+v.toFixed(9));
    assert.deepEqual(m,[0,2,-2,0,110,50],'the group sits at its offset, scaled and turned with its parent');
    assert.throws(()=>new artScene().draw([{shape:'star'}]),/Unknown drawing shape: star/);
    assert.throws(()=>new artScene().draw(drawing,{values:{body:'#000'}}),/reads \$lamp/);
});

test('a line drawn with an offset runs that far beside its path, eased from start to end', () => {
    const path = [[0, 0], [10, 0], [10, 10]], shifted = new artScene().drawLine({ points: path, offset: [2, 1] }).finish();
    // beside a path along +x is +y; the middle vertex goes along the normal of the chord through its neighbours, eased halfway (1.5)
    const k = 1.5 / Math.SQRT2, expected = new artScene().drawLine({ points: [[0, 2], [10 - k, k], [9, 10]] }).finish();
    assert.deepEqual(shifted[0].geometry, expected[0].geometry);
    assert.deepEqual(new artScene().drawLine({ points: path, offset: 0 }).finish()[0].geometry, new artScene().drawLine({ points: path }).finish()[0].geometry);
    assert.throws(() => new artScene().drawLine({ points: path, offset: 'wide' }), /offset/);
});

test('a shoulder draws the foot, the world-lit shade and the inset top, the light fixed however the thing turns', async () => {
    const {SHOULDER_LIGHT,readShoulder,insetShape}=await import('../index.mjs');
    assert.deepEqual(readShoulder({inset:3}),{inset:3,shade:.5,top:undefined,edge:undefined,edge_width:.5});
    assert.throws(()=>readShoulder({inset:-1}));assert.throws(()=>readShoulder({inset:2,shade:2}));assert.throws(()=>readShoulder({inset:2,glow:1}));
    assert.deepEqual(insetShape('rectangle',{x:0,y:0,width:20,height:10,radius:4},2),{x:2,y:2,width:16,height:6,radius:2});
    const ring=insetShape('polygon',{points:[[-10,-10],[10,-10],[10,10],[-10,10]]},2).points;
    assert.deepEqual(ring.map(p=>p.map(v=>Math.round(v*1e6)/1e6+0)),[[-8,-8],[8,-8],[8,8],[-8,8]]);
    const step={shape:'curve',points:[[-20,-10],[20,-10],[20,10],[-20,10]],fill:'$paint',shoulder:{inset:3,top:'$top',edge:'#000'}};
    const lit=rotation=>{const s=new artScene();s.draw([step],{rotation,values:{paint:'#222',top:'#333'}});const p=accepted(s.finish());
        assert.equal(p.length,3);assert.equal(p[2].material.fill,'#333');assert.equal(p[2].material.stroke,'#000');
        const {from,to}=p[1].material.fill,turn=v=>[Math.cos(rotation)*v[0]-Math.sin(rotation)*v[1],Math.sin(rotation)*v[0]+Math.cos(rotation)*v[1]];
        const d=turn([to[0]-from[0],to[1]-from[1]]),n=Math.hypot(...d);return [d[0]/n,d[1]/n];};
    for(const r of [0,1,Math.PI/2,Math.PI,-2.5]){const [x,y]=lit(r);assert.ok(Math.abs(x-SHOULDER_LIGHT[0])<1e-9&&Math.abs(y-SHOULDER_LIGHT[1])<1e-9,`turned ${r}: [${x},${y}]`);}
});

test('a scene told the light in its own frame shades a shoulder from it (a picture drawn for one heading)', () => {
    const s=new artScene();s.light=[1,0];s.draw([{shape:'rectangle',x:-10,y:-5,width:20,height:10,fill:'#222',shoulder:{inset:2}}]);
    const {from,to}=accepted(s.finish())[1].material.fill;assert.ok(to[0]>from[0]&&Math.abs(to[1]-from[1])<1e-9,'lit from -x, shaded toward +x');
});

test('a surface burns from its colour through vivid and pale to white, and casts more light as it does', () => {
    const c='#7a3cff',at=burn=>readColor(burnColor(c,burn)),low=burn=>Math.min(...at(burn).slice(0,3));
    assert.equal(burnColor(c,1),c,'1 is as painted');assert.ok(at(.25).slice(0,3).every((v,i)=>v<readColor(c)[i]),'under 1 it dims');
    let last=low(1);for(const burn of [2,4,8,16,32,64]){assert.ok(low(burn)>last,`paler at ${burn}`);last=low(burn);}assert.ok(last>.9,'white in the end');
    assert.ok(readColor(burnColor('rgba(200,20,40,0.5)',4))[3]===.5,'its opacity kept');
    assert.equal(burnCast(1),1);assert.equal(burnCast(.5),.5);assert.equal(burnCast(8),4);
    const lamp={shape:'circle',radius:5,fill:c};assert.equal(drawingEmitters([{...lamp,emits:{strength:.2,burn:4}}])[0].strength,.2*3);assert.equal(drawingEmitters([{...lamp,emits:{burn:4}}])[0].color,c,'in its own colour');
    const plain=accepted(new artScene().draw([lamp]).finish()),same=accepted(new artScene().draw([{...lamp,emits:{burn:1}}]).finish());assert.deepEqual(same,plain,'nothing changes at 1');
    const [hot]=accepted(new artScene().draw([{...lamp,emits:{burn:8}}]).finish());assert.equal(hot.material.fill,burnColor(c,8));assert.ok(hot.material.shadow.blur>4,'with a halo');
    const tube=accepted(new artScene().draw([{shape:'line',points:[[0,0],[20,0]],stroke:c,line_width:4,emits:{burn:'$heat'}}],{values:{heat:8}}).finish());
    assert.equal(tube.length,2,'a line is a rim and a heart');assert.equal(tube[1].material.stroke_width,2);assert.equal(tube[1].material.stroke,burnColor(c,8));
    assert.throws(()=>new artScene().draw([{...lamp,emits:{burn:65}}]),/0 to 64/);
});
