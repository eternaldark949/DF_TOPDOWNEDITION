// ===== LV0 BASEMENT =====
import {characterMotor} from '../motors/character.mjs';
import {number,clone} from '../core/values.mjs';
import {referenceBody} from '../spatial/queries.mjs';
import {animationController} from './animation-controller.mjs';
import {physicalChain} from './physical-chain.mjs';
import {rigPose} from './rig-pose.mjs';
import {fields,name,inverse,multiply,describe} from './values.mjs';
/** Body-owned animation service. Joints create no bodies unless a physical chain is asked for; no extra clock or spatial index. */
// A plain rig's pose is worked out once every this many steps (15 times a second at 60 steps), its clips every step.
const PLAIN_EVERY=4;
export class rigSystem {
    #world;#rigs=new Map();#authority=Symbol('world rig clock');#guard=()=>{};#view=null;#detail=null;#steps=0;
    constructor(world){this.#world=world;}
    /**
     * Rests every rig whose body stands outside `view` ({left, top, right, bottom} world units, grown by `margin`): its
     * clips and IK goals are not advanced or evaluated until it comes back in, while its body moves on as before. A rig
     * with root motion never rests (its animation moves its body); its physical chains rest with it, carried whole, unless
     * one was made with `rest: false`. `null` animates every rig (the default). With `detail` ({at, radius}), a rig past
     * `radius` from `at` is plain too (`isPlain`): its chains and cloth rest while its clips play on.
     */
    setView(view,{margin=0,detail=null}={}){
        if(detail!==null){number(detail?.radius,'detail radius',0);for(const v of detail?.at??[NaN,NaN])number(v,'detail point');if(detail.at?.length!==2)throw new TypeError('detail.at is [x, y]');}
        this.#detail=detail===null?null:{at:[detail.at[0],detail.at[1]],radius:detail.radius};
        if(view===null){this.#view=null;return this;}
        number(margin,'rest margin',0);for(const k of ['left','top','right','bottom'])number(view?.[k],`view ${k}`);
        this.#view={left:view.left-margin,top:view.top-margin,right:view.right+margin,bottom:view.bottom+margin};return this;
    }
    /**
     * Is this body's rig plain: out of the view, or (with `setView`'s `detail`, {at: [x, y], radius}) farther than
     * `radius` from `at`? A plain rig's physical chains rest, carried whole, and so does cloth it owns, while its clips
     * play on: a figure drawn from afar (a sprite of its pose) keeps walking without its hair and hems being simulated.
     */
    isPlain(body){const entry=this.#rigs.get(this.#record(body).id);return !!entry&&this.#plain(entry);}
    #plain(entry){
        if(this.#outside(entry))return true;
        const d=this.#detail;if(!d||entry.controller.root_motion)return false;
        const [x,y]=entry.record.position;return Math.hypot(x-d.at[0],y-d.at[1])>d.radius;
    }
    /** The view rigs rest outside of (margin included), or null when every rig animates. */
    getView(){return this.#view?{...this.#view}:null;}
    /** Is this body's rig resting (out of the view, so not animated this step)? False with no rig. */
    isResting(body){const entry=this.#rigs.get(this.#record(body).id);return !!entry&&this.#resting(entry);}
    #resting(entry){
        if(!this.#outside(entry))return false;
        for(const chain of entry.chains.values())if(!chain.resting)return false;
        return true;
    }
    #outside(entry){
        const v=this.#view;if(!v||entry.controller.root_motion)return false;
        const [x,y]=entry.record.position,r=entry.reach;return x+r<v.left||x-r>v.right||y+r<v.top||y-r>v.bottom;
    }
    _setGuard(guard){this.#guard=guard;}
    #record(body){return this.#world._record(referenceBody(body));}
    /** `reach`: world units its parts stand out from its body, so a wide one (a Ferris wheel) runs while any of it is in the view. */
    createRig(body,{definition,clips=[],reach=0}={}){
        this.#guard();number(reach,'rig reach',0);const record=this.#record(body);if(this.#rigs.has(record.id))throw new Error('Body already owns a rig');
        const entry={record,controller:null,previous:null,chains:new Map(),reach};
        const guard=()=>{this.#guard();this.#record(record.handle);if(entry.controller&&this.#rigs.get(record.id)!==entry)throw new Error('Rig was removed');};
        entry.controller=new animationController({definition,clips,authority:this.#authority,guard,root_motion_guard:()=>{if(!(record.motor instanceof characterMotor)||record.parent_mount)throw new Error('Root motion requires an unmounted character motor');}});
        this.#place(entry);entry.previous=entry.controller.getPose();this.#rigs.set(record.id,entry);this.#posed(entry);return entry.controller;
    }
    /** Its joints' heights in rig space, by name (null with no rig): what a component on a joint stands on. */
    _jointHeights(body){const entry=this.#rigs.get(this.#record(body).id);if(!entry)return null;const pose=entry.controller;return id=>{try{return pose.getJoint(id).height;}catch{return null;}};}
    #posed(entry){const entity=this.#world.elements.fetchEntity(entry.record.id);if(entity)this.#world.elements._rigPosed(entity);}
    /** The rig's root in the world: its body's pose, at its entity's scale. */
    #root(entry,pose={position:entry.record.position,rotation:entry.record.rotation}){const s=this.#world.elements.fetchEntity(entry.record.id)?.world_scale;return {position:[...pose.position],rotation:pose.rotation,...(s&&(s[0]!==1||s[1]!==1)?{scale:[s[0],s[1]]}:{})};}
    /** The world options a rig-space pose is read with: the root, the base's elevation and the entity's height scale. */
    #world_options(entry,state){return {root:this.#root(entry,state),elevation:state.elevation??0,height_scale:this.#world.elements.fetchEntity(entry.record.id)?.world_scale?.[2]??1};}
    // defer: the step's advance poses the rig right after, so a new root need not pose it first
    #place(entry,defer=false){entry.controller._setRoot(this.#root(entry),this.#authority,defer);}
    getRig(body){return this.#rigs.get(this.#record(body).id)?.controller??null;}
    removeRig(body){
        this.#guard();const record=this.#record(body);
        for(const child of this.#world.getAttachedBodies(record.handle))if(this.#world.getAttachmentState(child)?.rig_anchor)throw new Error('Detach rig-mounted bodies before removing the rig');
        if(record.motor?.intent?.rig_motion_owner===record.id)record.motor.cancelMovement();
        const entry=this.#rigs.get(record.id);this.#rigs.delete(record.id);
        for(const chain of entry?.chains.values()??[])chain._remove();
    }
    /**
     * Makes a run of joints physical: rigid capsules hinged bone to bone and to this body, sprung
     * toward the animated pose. Returns the chain's state ({chain_id, joints, segments, hinges}).
     */
    createPhysicalChain(body,packet){
        this.#guard();const entry=this.#entry(body),chain_id=packet?.chain_id??'chain';
        if(entry.chains.has(chain_id))throw new TypeError('Duplicate physical chain');
        for(const other of entry.chains.values())if(packet?.joints?.some(id=>other.joints.slice(0,-1).includes(id)))throw new TypeError('A joint belongs to one physical chain');
        const chain=new physicalChain(this.#world,entry.record,entry.controller,this.#authority,packet);entry.chains.set(chain.chain_id,chain);this.#measure(entry);return chain.getState();
    }
    removePhysicalChain(body,chain_id){this.#guard();const entry=this.#entry(body),chain=entry.chains.get(chain_id);if(!chain)return;entry.chains.delete(chain_id);chain._remove();this.#measure(entry);}
    /** Rebuilds a body's physical chains at its entity's new scale: same chains, same ids, bones and radii sized again. */
    _rescale(body){
        const entry=this.#rigs.get(this.#record(body).id);if(!entry?.chains.size)return;
        for(const [chain_id,chain] of [...entry.chains]){const {packet}=chain._saveState();entry.chains.delete(chain_id);chain._remove();const again=new physicalChain(this.#world,entry.record,entry.controller,this.#authority,packet);entry.chains.set(again.chain_id,again);}
        this.#measure(entry);
    }
    getPhysicalChains(body){return [...this.#entry(body).chains.values()].map(chain=>chain.getState());}
    #measure(entry){const locals={};for(const chain of entry.chains.values())Object.assign(locals,chain._measure());entry.controller._setPhysicalPose(locals,this.#authority);}
    #entry(body){const entry=this.#rigs.get(this.#record(body).id);if(!entry)throw new TypeError('Body has no rig');return entry;}
    #pose(entry,blend){
        number(blend,'rig blend',0,1);
        if(blend===1)return entry.controller;
        if(entry.cached_pose?.blend===blend&&entry.cached_pose.revision===entry.controller.revision)return entry.cached_pose.pose;
        const pose=new rigPose(entry.controller.definition);
        pose.setPose(entry.previous);pose.setPose(entry.controller.getPose(),{weight:blend});entry.cached_pose={blend,revision:entry.controller.revision,pose};return pose;
    }
    getPose(body,{blend=1,world_space=false,relative_to=null}={}){
        if(typeof world_space!=='boolean')throw new TypeError('world_space must be boolean');
        const entry=this.#entry(body),pose=this.#pose(entry,blend),root=world_space?entry.record.handle.getRenderState(blend):null;
        const options=root?this.#world_options(entry,root):undefined;
        if(relative_to!==null&&world_space)throw new TypeError('Choose world space or a relative joint');
        const relative=relative_to===null?null:inverse(pose.getJoint(relative_to).matrix),project=value=>relative?describe(multiply(relative,value.matrix)):value;
        return {rig_id:entry.controller.definition.rig_id,joints:Object.fromEntries(entry.controller.definition.getJointNames().map(id=>[id,project(pose.getJoint(id,options))])),anchors:Object.fromEntries(entry.controller.definition.getAnchorNames().map(id=>[id,project(pose.getAnchor(id,options))]))};
    }
    getAnchor(body,anchor,{blend=1,world_space=true}={}){
        name(anchor);if(typeof world_space!=='boolean')throw new TypeError('world_space must be boolean');
        const entry=this.#entry(body),pose=this.#pose(entry,blend),root=world_space?entry.record.handle.getRenderState(blend):null;
        return pose.getAnchor(anchor,root?this.#world_options(entry,root):undefined);
    }
    _beforeStep(seconds){
        const requests=[];
        for(const entry of this.#rigs.values()){
            const {record,controller}=entry,motor=record.motor,delta=record.config.active&&!record.parent_mount?controller.getRootMotion(seconds):null;
            if(delta===null){if(motor?.intent?.rig_motion_owner===record.id)requests.push(()=>motor.cancelMovement());continue;}
            if(!(motor instanceof characterMotor)||record.parent_mount)throw new Error('Root motion requires an unmounted character motor');
            const distance=number(Math.hypot(...delta),'root motion distance',0),speed=number(distance/seconds,'root motion speed',0),direction=distance?delta.map(v=>v/distance):[0,0];
            requests.push(()=>motor.setMovement(direction,{space:'local',speed,rig_motion_owner:record.id}));
        }
        for(const request of requests)request();
        for(const entry of this.#rigs.values())if(entry.record.config.active&&entry.chains.size){
            const away=this.#plain(entry);
            for(const chain of entry.chains.values()){chain._restOrWake(seconds,away);chain._drive();}
        }
    }
    // (a pose not worked out again since the last copy is that copy: a plain rig posed every few steps is copied as seldom)
    _capturePrevious(){for(const entry of this.#rigs.values()){const revision=entry.controller._posedRevision();if(entry.previous&&entry.previous_revision===revision)continue;entry.previous=entry.controller._posedPose();entry.previous_revision=revision;entry.cached_pose=null;}}
    _update(seconds){
        this.#steps++;
        for(const entry of this.#rigs.values())for(const chain of entry.chains.values())chain._carry();
        for(const entry of this.#rigs.values()){
            if(!entry.record.config.active||this.#resting(entry))continue;
            this.#place(entry,true);const distance=this.#world.getBodyMotion(entry.record.handle).distance;
            // A plain rig (past the detail radius) is a far figure: as a game engine updates a distant skeleton less often,
            // its clips move on every step but its pose is worked out every PLAIN_EVERY steps (each rig on its own step).
            const plain=this.#plain(entry),turn=!plain||(this.#steps+entry.record.id)%PLAIN_EVERY===0;
            for(const marker of entry.controller.advance(seconds,{distance,pose:turn},this.#authority))this.#world._emit('animationMarker',{body:entry.record.handle,...marker});
            if(!turn)continue;
            if(entry.chains.size)this.#measure(entry);
            this.#posed(entry);
        }
    }
    /** `r` was put somewhere else at once (the world's `#bringAlong`): its chains, and those of what is mounted on it, go too. */
    _bringAlong(r,moved,angle){for(const entry of this.#rigs.values())if(entry.chains.size&&this.#world._ridesOn(entry.record,r))for(const chain of entry.chains.values())chain._bringAlong(moved,angle,r.velocity);}
    _bodyRemoved(id){
        const owned=this.#rigs.get(id);if(owned){this.#rigs.delete(id);for(const chain of owned.chains.values())chain._remove();return;}
        // Losing one segment ends its chain: the rest of the chain goes too and the joints return to their animation.
        for(const entry of this.#rigs.values())for(const [chain_id,chain] of entry.chains)if(chain.owns(id)){entry.chains.delete(chain_id);chain._remove();this.#measure(entry);return;}
    }
    _clear(){this.#rigs.clear();}
    _saveState(){return [...this.#rigs.values()].map(entry=>({body_id:entry.record.id,animation:entry.controller.getSnapshot(),previous:clone(entry.previous),...(entry.reach?{reach:entry.reach}:{}),...(entry.chains.size?{chains:[...entry.chains.values()].map(chain=>chain._saveState())}:{})}));}
    _loadState(entries=[]){
        if(!Array.isArray(entries))throw new TypeError('Invalid saved rigs');
        for(const saved of entries){
            fields(saved,['body_id','animation','previous','chains','reach']);const controller=this.createRig(saved.body_id,{definition:saved.animation?.definition,clips:saved.animation?.clips,reach:saved.reach??0});controller.load(saved.animation);
            const pose=new rigPose(controller.definition);pose.load({format_version:1,rig_id:controller.definition.rig_id,locals:saved.previous});const entry=this.#entry(saved.body_id);entry.previous=pose.getLocalPose();
            for(const chain of saved.chains??[]){fields(chain,['packet','segments','hinges','lengths','offsets','resting','still']);const restored=new physicalChain(this.#world,entry.record,controller,this.#authority,chain.packet,chain);entry.chains.set(restored.chain_id,restored);}
            if(entry.chains.size)this.#measure(entry);
            this.#posed(entry);
        }
    }
}
