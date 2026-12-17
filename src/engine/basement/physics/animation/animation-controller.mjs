// ===== LV0 BASEMENT =====
import {clone,number} from '../core/values.mjs';
import {rigPose} from './rig-pose.mjs';
import {animationClip,clipRecord} from './animation-clip.mjs';
import {name,fields,blendTransform} from './values.mjs';
import {ikGoal,solveIk} from './ik.mjs';
import {readGaitCurve,gaitShare,gaitPhase} from './gait.mjs';
/** Evaluates clips, procedural overlays, then IK goals. Owned rigs are advanced only by their world. */
export class animationController {
    #pose;#clips=new Map();#layers=new Map();#overlay={};#goals=new Map();#root=null;#physical=null;#animated=null;#paused=false;#guard;#authority;#rest;#revision=0;#rootGuard;#stale=false;
    constructor({definition,clips=[],guard=()=>{},authority,root_motion_guard=()=>{}}={}){
        this.#pose=new rigPose(definition);this.#rest=this.#pose.getLocalPose();this.#guard=guard;this.#authority=authority;this.#rootGuard=root_motion_guard;
        for(const clip of clips)this.addClip(clip);
    }
    get revision(){this.#fresh();return this.#revision;}
    // A goal change poses the rig when it is next read (or stepped), so several changes in one step pose it once.
    #fresh(){if(this.#stale)this.#evaluate();}
    get definition(){return this.#pose.definition;}
    /** Does its base layer move its body (root motion)? */
    get root_motion(){return !!this.#layers.get('base')?.root_motion;}
    addClip(packet){
        this.#guard();const clip=packet instanceof animationClip?packet:new animationClip(packet);
        if(this.#clips.has(clip.clip_id))throw new TypeError('Duplicate animation clip');
        const names=new Set(this.definition.getJointNames());
        if(clipRecord(clip).tracks.some(track=>!names.has(track.joint)))throw new TypeError('Animation references an unknown joint');
        this.#clips.set(clip.clip_id,clip);return this;
    }
    play(clip_id,{layer='base',fade=0,weight=1,speed=1,additive=false,mask=null,restart=false,distance_per_cycle=null,distance_curve=null,root_motion=false,order=0,follow=null}={}){
        this.#guard();name(layer);const clip=this.#clips.get(name(clip_id));if(!clip)throw new TypeError('Unknown animation clip');
        number(fade,'fade seconds',0,60);number(weight,'layer weight',0,1);number(speed,'animation speed',0,16);number(order,'layer order',-1e6,1e6);if(follow!==null)name(follow);if(follow!==null&&(distance_per_cycle!==null||follow===layer))throw new TypeError('A layer follows another layer\'s clock instead of its own');
        if(typeof additive!=='boolean'||typeof restart!=='boolean')throw new TypeError('Invalid animation flags');
        if(typeof root_motion!=='boolean'||root_motion&&(layer!=='base'||distance_per_cycle!==null||!clipRecord(clip).root_motion))throw new TypeError('Root motion needs a base-layer root track and a time clock');
        if(distance_per_cycle!==null)number(distance_per_cycle,'distance per cycle',1e-5);
        if(distance_curve!==null){if(distance_per_cycle===null)throw new TypeError('A distance curve shapes a distance clock: give distance_per_cycle too');distance_curve=readGaitCurve(distance_curve);}
        if(mask!==null&&(!Array.isArray(mask)||mask.some(id=>!this.definition.getJointNames().includes(id))||new Set(mask).size!==mask.length))throw new TypeError('Invalid joint mask');
        if(root_motion)this.#rootGuard();
        const previous=this.#layers.get(layer);
        // Playing the clip it already plays carries on; a new distance clock (the walker grew, its gait was measured again) is taken up without a restart.
        if(previous?.clip_id===clip_id&&!restart){if(previous.distance_per_cycle!==distance_per_cycle||previous.distance_curve!==distance_curve)this.#layers.set(layer,{...previous,distance_per_cycle,distance_curve});if((previous.order??0)!==order){this.#layers.get(layer).order=order;this.#sortLayers();this.#stale=true;}if((previous.follow??null)!==follow)this.#layers.get(layer).follow=follow;return this;}
        this.#fresh();   // a new clip fades from the pose as it is now; carrying on needs no pose
        this.#layers.set(layer,{clip_id,time:0,started:false,weight,speed,additive,mask:clone(mask),distance_per_cycle,distance_curve,root_motion,fade,fade_age:0,from_pose:fade?(previous&&previous.additive===additive?this.#sampleLayer(previous):additive?{}:this.#pose.getLocalPose()):null,order,follow});
        if(!previous||(previous.order??0)!==order)this.#sortLayers();
        this.#evaluate();return this;
    }
    // Layers blend lowest `order` first, layers of one order in the order they were first played.
    #sortLayers(){const entries=[...this.#layers];if(entries.every(([,state],i)=>!i||(entries[i-1][1].order??0)<=(state.order??0)))return;entries.sort(([,a],[,b])=>(a.order??0)-(b.order??0));this.#layers=new Map(entries);}
    stop(layer='base'){this.#guard();if(this.#layers.delete(name(layer)))this.#stale=true;return this;}
    /** Changes a playing layer's blend without restarting its clip or marker clock. */
    setLayerWeight(layer,weight){
        this.#guard();const state=this.#layers.get(name(layer));
        if(!state)throw new TypeError('Unknown animation layer');
        number(weight,'layer weight',0,1);
        if(state.weight!==weight){state.weight=weight;this.#stale=true;}   // (posed when next read or stepped, as an IK goal change is)
        return this;
    }
    pause(){this.#guard();this.#paused=true;return this;}
    resume(){this.#guard();this.#paused=false;return this;}
    seek(time,{layer='base'}={}){this.#guard();number(time,'seek seconds',0,1e9);const state=this.#layers.get(name(layer));if(!state)throw new TypeError('Unknown animation layer');state.time=time;state.started=true;this.#stale=true;return this;}   // (posed when next read or stepped)
    setProceduralPose(pose={}){
        this.#guard();const trial=new rigPose(this.definition);trial.setPose(pose);this.#overlay=clone(pose);this.#evaluate();return this;
    }
    /** Sets or replaces an IK goal; goals solve in the order they were first set, after clips and the procedural pose. */
    setIkGoal(goal_id,packet){this.#guard();name(goal_id);this.#goals.set(goal_id,ikGoal(this.definition,packet));this.#stale=true;return this;}
    /** Changes a goal's target (and optionally weight) without re-sending the rest. */
    moveIkGoal(goal_id,target,{weight}={}){this.#guard();const goal=this.#goals.get(name(goal_id));if(!goal)throw new TypeError('Unknown IK goal');return this.setIkGoal(goal_id,{...goal,target,...(weight===undefined?{}:{weight})});}
    removeIkGoal(goal_id){this.#guard();if(this.#goals.delete(name(goal_id)))this.#stale=true;return this;}
    getIkGoals(){return Object.fromEntries([...this.#goals].map(([id,goal])=>[id,clone(goal)]));}
    /** The world pose world-space goals are solved against. Only the owning world sets it for an owned rig. */
    _setRoot(root,authority,defer=false){if(this.#authority!==undefined&&authority!==this.#authority)throw new Error('Only the owning world may place this rig');const changed=!sameRoot(root,this.#root);this.#root=root?clone(root):null;if(changed&&[...this.#goals.values()].some(goal=>goal.space==='world')){if(defer)this.#stale=true;else this.#evaluate();}}
    /** Local rotations a world's physical chain measured; they override the animated pose for those joints. */
    _setPhysicalPose(locals,authority){if(this.#authority!==undefined&&authority!==this.#authority)throw new Error('Only the owning world may drive this rig physically');this.#physical=locals&&Object.keys(locals).length?clone(locals):null;this.#evaluate();}
    /** The pose before physical chains: clips, procedural pose and IK. What a chain's joints are driven toward. */
    getAnimatedJoint(id,options){this.#fresh();return (this.#animated??this.#pose).getJoint(id,options);}
    getAnimatedPose(){this.#fresh();return (this.#animated??this.#pose).getLocalPose();}
    #sampleLayer(state){
        const target=this.#clips.get(state.clip_id).sample(state.time),t=state.fade?Math.min(1,state.fade_age/state.fade):1;
        if(!state.from_pose||t===1)return target;
        const result={};
        for(const joint of new Set([...Object.keys(state.from_pose),...Object.keys(target)])){
            const baseline=state.additive?{position:[0,0],rotation:0,scale:[1,1],height:0,pitch:0}:this.#rest[joint],from=state.from_pose[joint]??{},to=target[joint]??{};
            const blended=blendTransform({...baseline,...from},{...baseline,...to},t);
            result[joint]=Object.fromEntries([...new Set([...Object.keys(from),...Object.keys(to)])].map(channel=>[channel,blended[channel]]));
        }
        return result;
    }
    #evaluate(){
        this.#stale=false;this.#pose.resetPose();
        for(const state of this.#layers.values())this.#pose._blendSampled(this.#sampleLayer(state),state.weight,state.additive,state.mask);
        this.#pose.setPose(this.#overlay);if(this.#goals.size)solveIk(this.#pose,this.#goals.values(),{root:this.#root});
        if(this.#physical){(this.#animated??=new rigPose(this.definition)).setPose(this.#pose.getLocalPose());this.#pose.setPose(Object.fromEntries(Object.entries(this.#physical).map(([id,rotation])=>[id,{rotation}])));}else this.#animated=null;
        this.#revision++;
    }
    advance(seconds,{distance=0,pose=true}={},authority){
        this.#guard();if(this.#authority!==undefined&&authority!==this.#authority)throw new Error('Only the owning world may advance this rig');
        number(seconds,'animation step',0,.1);number(distance,'travel distance',0);if(this.#paused||!seconds){if(this.#stale)this.#evaluate();return [];}
        const events=[],next=new Map(),led=[];
        // a layer that follows another keeps its phase: stepped after the others, to where that layer's clip has got to in its cycle
        const follows=state=>state.follow!==null&&state.follow!==undefined&&this.#layers.has(state.follow);
        for(const [layer,state] of this.#layers)if(follows(state))led.push(layer);
        for(const layer of [...[...this.#layers.keys()].filter(layer=>!led.includes(layer)),...led]){
            const state=this.#layers.get(layer),clip=this.#clips.get(state.clip_id),r=clipRecord(clip);
            let delta;
            if(led.includes(layer)){const leader=next.get(state.follow)??this.#layers.get(state.follow),span=this.#clips.get(leader.clip_id).duration,phase=(leader.time%span)/span,own=(state.time%r.duration)/r.duration;delta=((phase-own+1)%1)*r.duration;}
            else delta=state.distance_per_cycle===null?seconds*state.speed:this.#distanceStep(state,clip.duration,distance*state.speed);
            const end=state.time+delta;
            number(end,'animation clock',0,1e9);
            // Bound pathological authored clips/speeds without partially advancing layers.
            if(delta&&r.markers.length&&delta/r.duration*r.markers.length>4096)throw new RangeError('Animation marker budget exceeded');
            for(const marker of r.markers){
                const first=r.loop?Math.max(0,Math.ceil((state.time-marker.time)/r.duration)):0;
                const last=r.loop?Math.floor((end-marker.time)/r.duration):0;
                for(let cycle=first;cycle<=last;cycle++){
                    const at=marker.time+cycle*r.duration;
                    if(at>end||at<state.time||at===state.time&&(state.started||delta===0))continue;
                    events.push({_offset:delta?(at-state.time)/delta*seconds:0,layer,clip_id:clip.clip_id,name:marker.name,time:at,data:clone(marker.data)});
                }
            }
            next.set(layer,{...state,time:r.loop?end:Math.min(end,r.duration),started:state.started||delta>0,fade_age:Math.min(state.fade,state.fade_age+seconds)});
        }
        // (with `pose: false` the clocks move on and the pose is worked out when it is next read: a plain rig, drawn from afar, is read seldom)
        events.sort((a,b)=>a._offset-b._offset);this.#layers=new Map([...this.#layers.keys()].map(layer=>[layer,next.get(layer)]));if(pose)this.#evaluate();else this.#stale=true;return events.map(({_offset,...event})=>event);
    }
    /** Clip seconds a distance-driven layer moves for `distance`: evenly, or along its distance curve (the share of the cycle's ground covered by each phase). */
    #distanceStep(state,duration,distance){
        const cycles=distance/state.distance_per_cycle;if(!state.distance_curve)return cycles*duration;
        const curve=state.distance_curve,phase=(state.time%duration)/duration,s=gaitShare(curve,phase)+cycles,whole=Math.floor(s);
        return (whole+gaitPhase(curve,s-whole)-phase)*duration;
    }
    getRootMotion(seconds){
        number(seconds,'root motion step',0,.1);const state=this.#layers.get('base');
        if(!state?.root_motion||this.#paused)return null;
        return this.#clips.get(state.clip_id).getRootMotion(state.time,state.time+seconds*state.speed);
    }
    getJoint(id,options){this.#fresh();return this.#pose.getJoint(id,options);}
    getAnchor(id,options){this.#fresh();return this.#pose.getAnchor(id,options);}
    getPose(){this.#fresh();return this.#pose.getLocalPose();}
    /** The pose as last worked out, before any change still waiting to be posed (the world's previous pose, for drawing between steps). */
    _posedPose(){return this.#pose.getLocalPose();}
    /** A joint as the pose was last worked out, without working it out again (for what is carried whole on a far figure). */
    _posedJoint(id,options){return this.#pose.getJoint(id,options);}
    /** How many times the pose has been worked out, without working it out (a copy of it is current while this holds). */
    _posedRevision(){return this.#revision;}
    /** The clip a layer plays and how far into it (seconds, counting every loop), or null: a cheap read for a caller that steps with the clip. */
    getClock(layer='base'){const state=this.#layers.get(name(layer));return state?{clip_id:state.clip_id,time:state.time}:null;}
    /**
     * Where each layer is in its clip, cheaply: [{layer, clip_id, phase, weight}] in layer order, `phase` the share of
     * the cycle played (0 to 1; a clip that does not loop stops at 1) and `weight` the layer's weight times how far it
     * has faded in. For a caller that keys art on the pose a rig is in (a walker's drawing kept per frame of its walk).
     */
    getPhases(){
        const out=[];
        for(const [layer,state] of this.#layers){
            const clip=this.#clips.get(state.clip_id),d=clip.duration,t=d>0?state.time/d:0;
            out.push({layer,clip_id:state.clip_id,phase:clip.loop?t-Math.floor(t):Math.min(1,t),weight:state.weight*(state.fade?Math.min(1,state.fade_age/state.fade):1)});
        }
        return out;
    }
    /** Position within a repeating clip once its transition has finished. */
    getCycle(layer='base'){
        const state=this.#layers.get(name(layer));
        if(!state||state.fade_age<state.fade)return null;
        const clip=this.#clips.get(state.clip_id);
        return clip.loop?{clip_id:state.clip_id,phase:(state.time%clip.duration)/clip.duration}:null;
    }
    getState(){return {paused:this.#paused,layer_order:[...this.#layers.keys()],layers:Object.fromEntries([...this.#layers].map(([key,state])=>[key,clone(state)]))};}
    getSnapshot(){return {format_version:1,definition:this.definition.toJSON(),clips:[...this.#clips.values()].map(clip=>clip.toJSON()),...this.getState(),procedural_pose:clone(this.#overlay),ik_goals:this.getIkGoals()};}
    load(snapshot){
        this.#guard();fields(snapshot,['format_version','definition','clips','paused','layers','layer_order','procedural_pose','ik_goals']);
        if(snapshot.format_version!==1||typeof snapshot.paused!=='boolean'||!snapshot.layers||typeof snapshot.layers!=='object'||Array.isArray(snapshot.layers))throw new TypeError('Invalid animation snapshot');
        if(this.#authority!==undefined&&JSON.stringify(snapshot.definition)!==JSON.stringify(this.definition.toJSON()))throw new TypeError('Cannot replace an owned rig definition');
        const trial=new animationController({definition:snapshot.definition,clips:snapshot.clips});
        const order=snapshot.layer_order??Object.keys(snapshot.layers);
        if(!Array.isArray(order)||order.length!==Object.keys(snapshot.layers).length||new Set(order).size!==order.length||order.some(layer=>typeof layer!=='string'||!Object.hasOwn(snapshot.layers,layer)))throw new TypeError('Invalid animation layer order');
        for(const layer of order){
            const state=snapshot.layers[layer];
            fields(state,['clip_id','time','started','weight','speed','additive','mask','distance_per_cycle','distance_curve','fade','fade_age','from_pose','root_motion','order','follow']);
            trial.play(state.clip_id,{...Object.fromEntries(['weight','speed','additive','mask','distance_per_cycle','distance_curve','fade','root_motion'].map(key=>[key,state[key]])),order:state.order??0,follow:state.follow??null,layer});
            number(state.time,'saved animation time',0,1e9);number(state.fade_age,'saved fade age',0,state.fade);if(typeof state.started!=='boolean')throw new TypeError('Invalid marker cursor');
            if(state.from_pose!==null){const pose=new rigPose(trial.definition);pose.setPose(state.from_pose);}
            trial.#layers.set(layer,{order:0,...clone(state)});
        }
        if(snapshot.ik_goals!==undefined){fields(snapshot.ik_goals,Object.keys(snapshot.ik_goals));for(const [id,goal] of Object.entries(snapshot.ik_goals))trial.#goals.set(name(id),ikGoal(trial.definition,goal));}
        trial.setProceduralPose(snapshot.procedural_pose);trial.#paused=snapshot.paused;trial.#evaluate();
        if(trial.#layers.get('base')?.root_motion)this.#rootGuard();
        this.#pose=trial.#pose;this.#rest=trial.#rest;this.#clips=trial.#clips;this.#layers=trial.#layers;this.#overlay=trial.#overlay;this.#goals=trial.#goals;this.#evaluate();this.#paused=trial.#paused;this.#revision++;return this;
    }
}
// Whether two rig roots ({position, rotation, scale?}, or null) are the same, field by field (read every step for every rig).
function sameRoot(a,b){
    if(!a||!b)return a===b;const ka=Object.keys(a),kb=Object.keys(b);if(ka.length!==kb.length)return false;
    for(const k of ka){const x=a[k],y=b[k];if(Array.isArray(x)){if(!Array.isArray(y)||x.length!==y.length)return false;for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;}else if(typeof x==="object"&&x!==null?JSON.stringify(x)!==JSON.stringify(y):x!==y)return false;}
    return true;
}
