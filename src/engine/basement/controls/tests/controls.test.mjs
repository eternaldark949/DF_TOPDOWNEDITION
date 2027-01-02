// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { controlSystem, controlsSystem, TAP, DOUBLETAP, HELD, REPEAT, DRAG } from '../index.mjs';

class Element extends EventTarget {
 constructor(rect={left:0,top:0,width:100,height:100}){super();this.rect=rect;const classes=new Set();this.classList={add:x=>classes.add(x),remove:x=>classes.delete(x)};this.style={setProperty(){}};}
 getBoundingClientRect(){return this.rect;}
 setPointerCapture(){}
 closest(){return null;}
}
const emit=(target,type,properties={})=>{const event=new Event(type,{cancelable:true});Object.assign(event,properties);target.dispatchEvent(event);};
function fixture(options={}){
 let now=0;const window=new EventTarget(),document=new EventTarget();document.hidden=false;
 const input=new controlSystem({event_target:window,document,now:()=>now,...options});
 return {input,window,document,time:value=>{now=value;},emit:(type,p)=>emit(window,type,p)};
}
const mapping={move_up:['w'],move_down:['s'],move_left:['a'],move_right:['d']};
const vectors={move:{touch:'move',gamepad:'left',dead_zone:.15},aim:{touch:'aim',gamepad:'right',dead_zone:.15}};
const pad=()=>({index:0,connected:true,axes:[0,0,0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0}))});

test('canonical controlSystem retains the Python terminology and the classic name is the same class',()=>{
 assert.equal(controlsSystem,controlSystem);const {input}=fixture({keymap:{fire:['space']}});
 input.setInput('keyboard','space',true);assert.equal(input.keyboard.input_active.has('space'),true);assert.equal(input.keyboard.input_just_activated.has('space'),true);
 assert.deepEqual(input.getActiveInputs(),['space']);assert.deepEqual(input.getActiveActions(),['fire']);
 input.generateGhostImage();assert.equal(input.keyboard.ghost_image.has('space'),true);assert.equal(input.justActivated('fire'),false);assert.equal(input.active('fire'),true);input.dispose();
});

test('aggregate action edges survive arbitrary queries and releasing one binding does not release another',()=>{
 const {input}=fixture({keymap:{fire:['space','mouseLeft']}});
 input.setInput('keyboard','space',true);assert.equal(input.justActivated('fire'),true);assert.equal(input.justActivated('fire'),true);input.generateGhostImage();
 input.setInput('mouse','mouseLeft',true);assert.equal(input.justActivated('fire'),false);
 input.setInput('keyboard','space',false);assert.equal(input.active('fire'),true);assert.equal(input.justReleased('fire'),false);
 input.setInput('mouse','mouseLeft',false);assert.equal(input.active('fire'),false);assert.equal(input.justReleased('fire'),true);
 assert.ok(Object.isFrozen(input.getState('fire')));input.dispose();
});

test('a tap between simulation ticks preserves both edges and buffered actions expire at read time',()=>{
 const {input,time}=fixture({keymap:{interact:[['e',TAP]]}});
 input.setInput('keyboard','e',true);time(.05);input.setInput('keyboard','e',false);input.updateState();
 assert.deepEqual(input.getState('interact'),{active:false,just_activated:true,just_released:true,value:0,held:0});
 assert.equal(input.readQueue('interact',TAP),true);assert.equal(input.readQueue('interact'),false);
 input.setInput('keyboard','e',true);time(.1);input.setInput('keyboard','e',false);time(2);assert.equal(input.readQueue('interact'),false);input.dispose();
});

test('held and double-tap recognition is centralized and a hold never becomes a tap',()=>{
 const {input,time}=fixture({keymap:{tap:[['e',TAP]],hold:[['e',HELD,.3]],double:[['e',DOUBLETAP]]}});
 input.setInput('keyboard','e',true);time(.4);input.updateState();assert.equal(input.readQueue('hold',HELD),true);input.updateState();assert.equal(input.readQueue('hold'),false);
 time(.45);input.setInput('keyboard','e',false);assert.equal(input.readQueue('tap'),false);
 time(1);input.setInput('keyboard','e',true);time(1.05);input.setInput('keyboard','e',false);assert.equal(input.readQueue('tap'),false);
 time(1.1);input.setInput('keyboard','e',true);time(1.14);input.setInput('keyboard','e',false);assert.equal(input.readQueue('double',DOUBLETAP),true);
 time(1.5);input.updateState();assert.equal(input.readQueue('tap'),false);input.dispose();
});

test('focus loss cancels taps and OS key repeats cannot resurrect held gameplay input',()=>{
 const {input,time,emit}=fixture({keymap:{use:[['e',TAP]],fire:[['space',REPEAT]]}});
 emit('keydown',{key:'e'});time(.05);emit('blur');emit('keyup',{key:'e'});assert.equal(input.readQueue('use'),false);
 emit('keydown',{key:' ',repeat:true});assert.equal(input.active('fire'),false);
 emit('keydown',{key:' '});assert.equal(input.active('fire'),true);input.clear();emit('keydown',{key:' ',repeat:true});assert.equal(input.readQueue('fire'),false);
 emit('keyup',{key:' '});emit('keydown',{key:' '});assert.equal(input.readQueue('fire'),true);input.dispose();
});

test('typing does not activate movement, while explicitly allowed callback actions can still handle Escape',()=>{
 let escaped=0;const {input,emit}=fixture({keymap:{move_up:['w'],back:['Escape']},actions:[['back',null,()=>escaped++]]});
 const field=new Element();field.closest=()=>field;const event={key:'w',target:field};input.keyboard.event(event,true);assert.equal(input.active('move_up'),false);
 input.keyboard.event({key:'Escape',target:field},true);assert.equal(escaped,1);input.dispose();
});

test('digital and analog directions share dead zones and bounded magnitude without adding device speeds',()=>{
 const controller=pad();const {input}=fixture({keymap:mapping,vectors,read_gamepads:()=>[controller]});
 controller.axes=[.575,0,0,0];input.updateState();assert.ok(Math.abs(input.direction('move')[0]-.5)<1e-9);assert.equal(input.active('move'),true);assert.equal(input.justActivated('move'),true);
 input.setInput('keyboard','w',true);input.setInput('keyboard','d',true);const diagonal=input.direction('move');assert.ok(Math.abs(Math.hypot(...diagonal)-1)<1e-9);assert.ok(diagonal[1]<0);
 assert.ok(Object.isFrozen(input.getState('move').direction));input.keyboard.setInputs([]);controller.axes=[0,0,0,0];input.updateState();assert.equal(input.active('move'),false);assert.equal(input.justReleased('move'),true);
 assert.deepEqual(input.gamepad.stick('left',0),{x:0,y:0,m:0});assert.throws(()=>input.gamepad.stick('left',1),/dead_zone/);input.dispose();
});

test('trigger values and held gamepad inputs remain suppressed through clear until neutral',()=>{
 const controller=pad();const {input}=fixture({keymap:{fire:['gamepadRTrigger']},vectors,read_gamepads:()=>[controller]});
 controller.axes[0]=1;controller.buttons[7]={pressed:true,value:.7};input.updateState();assert.equal(input.value('fire'),.7);assert.equal(input.active('fire'),true);
 input.clear();input.updateState();assert.equal(input.value('fire'),0);assert.equal(input.active('fire'),false);assert.deepEqual(input.direction('move'),[0,0]);
 controller.axes[0]=0;controller.buttons[7]={pressed:false,value:0};input.updateState();controller.axes[0]=1;controller.buttons[7]={pressed:true,value:.8};input.updateState();
 assert.equal(input.value('fire'),.8);assert.equal(input.active('fire'),true);assert.deepEqual(input.direction('move'),[1,0]);input.dispose();
});

test('gamepad disconnection cancels gestures rather than firing a tap or keeping a stick active',()=>{
 const controller=pad();let connected=true;const {input,time}=fixture({keymap:{use:[['gamepadA',TAP]]},vectors,read_gamepads:()=>connected?[controller]:[]});
 controller.buttons[0]={pressed:true,value:1};controller.axes[0]=1;input.updateState();time(.05);connected=false;input.updateState();
 assert.equal(input.readQueue('use'),false);assert.equal(input.gamepad.connected,false);assert.deepEqual(input.direction('move'),[0,0]);input.dispose();
});

test('two touch sticks and a fire button keep separate fingers, and cancel releases only the owned control',()=>{
 const {input}=fixture({keymap:{fire:['touchFire']},vectors});const move=new Element(),aim=new Element({left:200,top:0,width:100,height:100}),button=new Element();
 input.touch.stick('move',{zone:move,travel:40});input.touch.stick('aim',{zone:aim,travel:40});input.touch.button(button,'touchFire');
 emit(move,'touchstart',{changedTouches:[{identifier:1,clientX:50,clientY:50}]});emit(aim,'touchstart',{changedTouches:[{identifier:2,clientX:250,clientY:50}]});
 emit(move,'touchmove',{changedTouches:[{identifier:1,clientX:90,clientY:50}]});emit(aim,'touchmove',{changedTouches:[{identifier:2,clientX:250,clientY:90}]});emit(button,'pointerdown',{pointerId:3,button:0});
 assert.deepEqual(input.direction('move'),[1,0]);assert.deepEqual(input.direction('aim'),[0,1]);assert.equal(input.active('fire'),true);
 emit(move,'touchmove',{changedTouches:[{identifier:99,clientX:10,clientY:10}]});assert.deepEqual(input.direction('move'),[1,0]);
 emit(move,'touchcancel',{changedTouches:[{identifier:1}]});assert.deepEqual(input.direction('move'),[0,0]);assert.deepEqual(input.direction('aim'),[0,1]);assert.equal(input.active('fire'),true);input.dispose();
});

test('multiple fingers on one touch button produce one press and cancel never completes a tap',()=>{
 let presses=0;const {input}=fixture({keymap:{press:['touchUse'],tap:[['touchUse',TAP]]},actions:[['press',null,()=>presses++]]});const el=new Element();input.touch.button(el,'touchUse');
 emit(el,'pointerdown',{pointerId:1,button:0});emit(el,'pointerdown',{pointerId:2,button:0});assert.equal(presses,1);
 emit(el,'pointerup',{pointerId:1});assert.equal(input.active('press'),true);emit(el,'pointercancel',{pointerId:2});assert.equal(input.active('press'),false);assert.equal(input.readQueue('tap'),false);input.dispose();
});

test('pointer snapshots are detached, wheel units normalize to pixels, and disposal removes all DOM handlers',()=>{
 const {input,emit}=fixture();emit('mousemove',{clientX:10,clientY:20});emit('mousemove',{clientX:14,clientY:28});emit('wheel',{deltaX:0,deltaY:2,deltaMode:1});
 assert.deepEqual(input.pointer(),{position:[14,28],delta:[4,8],wheel:[0,32],known:true});assert.ok(Object.isFrozen(input.pointer().position));input.generateGhostImage();assert.deepEqual(input.pointer().delta,[0,0]);
 input.dispose();emit('mousemove',{clientX:100,clientY:100});assert.deepEqual(input.pointer().position,[14,28]);assert.throws(()=>input.updateState(),/disposed/);input.dispose();
});

test('rebinding validates before mutation, clears held gestures and does not resurrect an old key',()=>{
 const {input}=fixture({keymap:{use:['e']}});input.setInput('keyboard','e',true);assert.throws(()=>input.setKeymap({bad:[null]}),/binding/);assert.equal(input.active('use'),true);
 input.setKeymap({new_use:['e']});assert.equal(input.active('new_use'),false);input.setInput('keyboard','e',false);input.setInput('keyboard','e',true);assert.equal(input.active('new_use'),true);input.dispose();
});

test('retired touch bindings are idempotent and cannot delete replacements or retain old listeners',()=>{
 const {input}=fixture({keymap:{use:['touchUse']}}),old=new Element(),next=new Element();old.style.touchAction='pan-y';
 const release=input.touch.button(old,'touchUse');input.touch.button(next,'touchUse');release();
 emit(old,'pointerdown',{pointerId:1,button:0});assert.equal(input.active('use'),false);
 emit(next,'pointerdown',{pointerId:2,button:0});assert.equal(input.active('use'),true);assert.equal(old.style.touchAction,'pan-y');
 input.dispose();emit(next,'pointerdown',{pointerId:3,button:0});assert.equal(input.active('use'),false);assert.equal(next.style.touchAction,'');
});

test('canceled sticks notify frontend cleanup once without completing a release gesture',()=>{
 const {input}=fixture({keymap:{released:[['touchRing',5]]}}),zone=new Element(),events=[];
 const stick=input.touch.stick('aim',{zone,travel:40,ring:[20,10],input:'touchRing',onEnd:(sample,event)=>events.push([sample.active,event.type,!!event.cancelled])});
 emit(zone,'touchstart',{changedTouches:[{identifier:1,clientX:50,clientY:50}]});emit(zone,'touchmove',{changedTouches:[{identifier:1,clientX:90,clientY:50}]});input.cancel();
 assert.deepEqual(events,[[true,'touchcancel',true]]);assert.equal(input.readQueue('released'),false);assert.equal(stick.s.active,false);input.dispose();assert.equal(events.length,1);
});

test('frontend callback failures cannot prevent other touch cleanup or retain device listeners',()=>{
 const {input,emit:windowEmit}=fixture({keymap:{move_right:['d']}});let other=0;
 for(const [name,onEnd]of [['bad',()=>{throw Error('frontend error');}],['good',()=>{other++;}]]){
  const zone=new Element();input.touch.stick(name,{zone,onEnd});emit(zone,'touchstart',{changedTouches:[{identifier:name,clientX:50,clientY:50}]});
 }
 assert.throws(()=>input.dispose(),/disposal failed/);assert.equal(input.disposed,true);assert.equal(other,1);windowEmit('keydown',{key:'d'});assert.equal(input.active('move_right'),false);
});

test('surface retargeting cancels old mouse input and removes old listeners without duplicating new ones',()=>{
 const old=new Element(),next=new Element(),{input}=fixture({mouse_target:old,keymap:{fire:['mouseLeft']}});
 emit(old,'mousedown',{button:0,clientX:1,clientY:2});assert.equal(input.active('fire'),true);input.setMouseTarget(next);assert.equal(input.active('fire'),false);assert.equal(input.readQueue('fire'),false);
 emit(old,'mousemove',{clientX:100,clientY:100});assert.equal(input.pointer().known,false);emit(next,'mousemove',{clientX:20,clientY:30});assert.deepEqual(input.pointer().position,[20,30]);
 input.dispose();emit(next,'mousedown',{button:0,clientX:20,clientY:30});assert.equal(input.active('fire'),false);
});

test('a mouse press that moves past its drag threshold is a drag, reports where it went, and is no tap',()=>{
 const {input,time,emit}=fixture({keymap:{pan:[['mouseLeft',DRAG,20]],click:[['mouseLeft',TAP]]}});
 emit('mousemove',{clientX:100,clientY:100});emit('mousedown',{button:0,clientX:100,clientY:100});
 emit('pointermove',{clientX:110,clientY:100});time(.05);input.updateState();
 assert.equal(input.drag('pan'),null);assert.equal(input.readQueue('pan',DRAG),false);
 emit('pointermove',{clientX:130,clientY:100});time(.1);input.updateState();
 assert.equal(input.readQueue('pan',DRAG),true);const d=input.drag('pan');
 assert.deepEqual([...d.origin],[100,100]);assert.deepEqual([...d.position],[130,100]);assert.deepEqual([...d.delta],[30,0]);assert.equal(d.distance,30);
 emit('mouseup',{button:0,clientX:130,clientY:100});time(.12);input.updateState();
 assert.equal(input.drag('pan'),null);assert.equal(input.readQueue('click',TAP),false);input.dispose();
});

test('a touch button drag follows its own finger, and the default threshold comes from timing',()=>{
 const {input,time,emit}=fixture({keymap:{swipe:[['touchFire',DRAG]]},timing:{drag_threshold:5}});
 const el=new Element();input.touch.button(el,'touchFire');
 emit('pointerdown',{pointerId:7,clientX:10,clientY:10});el.dispatchEvent(Object.assign(new Event('pointerdown',{cancelable:true}),{pointerId:7,button:0,clientX:10,clientY:10}));
 emit('pointermove',{pointerId:8,clientX:90,clientY:90});input.updateState();assert.equal(input.drag('swipe'),null);
 emit('pointermove',{pointerId:7,clientX:10,clientY:16});time(.03);input.updateState();
 assert.deepEqual([...input.drag('swipe').delta],[0,6]);input.dispose();
});

test('tap and double-tap bindings take their own thresholds',()=>{
 const {input,time}=fixture({keymap:{quick:[['q',TAP,.05]],slow:[['s',TAP,.5]],dash:[['d',DOUBLETAP,.6]]}});
 input.setInput('keyboard','q',true);time(.1);input.setInput('keyboard','q',false);input.updateState();assert.equal(input.readQueue('quick',TAP),false);
 time(1);input.setInput('keyboard','s',true);time(1.4);input.setInput('keyboard','s',false);input.updateState();assert.equal(input.readQueue('slow',TAP),true);
 time(2);input.setInput('keyboard','d',true);time(2.05);input.setInput('keyboard','d',false);time(2.5);input.updateState();input.setInput('keyboard','d',true);
 assert.equal(input.readQueue('dash',DOUBLETAP),true);input.dispose();
});

test('a click or a tap is a hit: the picker says what it landed on, the hover follows the mouse',()=>{
 const {input,window,time}=fixture({keymap:{select:['mouseLeft','touchScreen']}}),asked=[];
 assert.throws(()=>input.hitAt([1,2]),/No picker/);
 input.setPicker((point,options)=>{asked.push(point);return point[0]>50?{entity:{name:'crate'},position:point,options}:null;});
 assert.equal(input.hit(),null,'the mouse has not been seen');
 emit(window,'mousemove',{clientX:80,clientY:10});assert.equal(input.hit().entity.name,'crate');assert.equal(input.hitAt([10,10]),null);
 assert.equal(input.hitAt([60,0],{kind:'prop'}).options.kind,'prop');
 const fired=[];input.on_fire.push((action,type,ev)=>fired.push([action,ev.position,ev.hit?.entity.name??null]));
 time(1);emit(window,'mousedown',{button:0,clientX:70,clientY:20});time(1.05);emit(window,'mouseup',{button:0,clientX:70,clientY:20});
 assert.deepEqual(fired[0],['select',[70,20],'crate']);assert.equal(input.hitOf('select').entity.name,'crate');
 time(5);assert.equal(input.hitOf('select'),null,'a hit waits as long as its action does');
 const changes=[];const stop=input.onHover(({entity,previous})=>changes.push([entity?.name??null,previous?.name??null]));
 input.updateState();emit(window,'mousemove',{clientX:10,clientY:10});input.updateState();input.updateState();
 assert.deepEqual(changes,[['crate',null],[null,'crate']]);stop();emit(window,'mousemove',{clientX:90,clientY:10});input.updateState();assert.equal(changes.length,2);
 fired.length=0;time(6);emit(window,'pointerdown',{pointerType:'touch',pointerId:7,button:0,clientX:90,clientY:40});time(6.05);emit(window,'pointerup',{pointerType:'touch',pointerId:7,clientX:90,clientY:40});
 assert.deepEqual(fired.map(f=>f.slice(0,1).concat(f[2])),[['select','crate']],'a finger on the screen is touchScreen');
 const button=new Element();input.touch.button(button,'touchFire');fired.length=0;time(7);
 emit(button,'pointerdown',{pointerType:'touch',pointerId:8,button:0,clientX:90,clientY:40});
 assert.equal(input.touch.isActive('touchScreen'),false,'a touch button keeps its press to itself');input.dispose();
});

test('hover picks when the mouse moves, and while it rests at most once an interval',()=>{
 let t=0;const target=new EventTarget(),doc=new EventTarget();doc.hidden=false;
 const input=new controlSystem({event_target:target,document:doc,now:()=>t});let picks=0;
 const crate={name:'crate'};input.setPicker(point=>{picks++;return {entity:crate,position:point};});
 const changes=[];input.onHover(({entity})=>changes.push(entity?.name??null));
 const move=(x,y)=>{const e=new Event('mousemove');Object.assign(e,{clientX:x,clientY:y});target.dispatchEvent(e);};
 move(10,10);input.updateState();assert.equal(picks,1);
 input.updateState();input.updateState();assert.equal(picks,1,'a resting mouse in the same moment picks once');
 t=.01;input.updateState();assert.equal(picks,1);t=.04;input.updateState();assert.equal(picks,2,'and again once the interval has passed');
 move(20,10);input.updateState();assert.equal(picks,3,'a move picks at once');
 assert.deepEqual(changes,['crate']);input.dispose();
});
