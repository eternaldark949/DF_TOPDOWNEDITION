// ===== LV0 BASEMENT =====
import {number,vector,clone,angleDelta} from '../core/values.mjs';
import {definitionRecord} from './rig-definition.mjs';
import {name,fields,inverse,matrix,transform} from './values.mjs';
import {carry} from './rig-pose.mjs';
/**
 * Inverse kinematics on a rigPose, in rig space. Each solver turns joints' local rotations so an
 * end reaches or faces a target; joint limits still clamp the result. Pure: no bodies, no clock.
 *  two_bone  joints [root, mid, end]   analytic reach, bend +1 or -1 picks the elbow side
 *  chain     joints [j0, …, end]       cyclic coordinate descent, any length
 *  look_at   joints [joint]            turns one joint's forward (+x, plus aim_offset) to the target
 *  plant     joints [root, …, end]     a leg seen from above: turns the root about the ground and tips its pitch
 *                                      so the end stands on the target, the end keeping its facing; the bends
 *                                      below the root stay as animated. A root tipped more than max_angle from
 *                                      its animated pitch stops there.
 */
export const IK_SOLVERS=Object.freeze(['two_bone','chain','look_at','plant']);
const GOAL_FIELDS=['solver','joints','target','space','weight','bend','aim_offset','max_angle','iterations','tolerance'];
const det=m=>m[0]*m[3]-m[1]*m[2];
/** Validates a goal against a definition and returns a detached, normalised copy. */
export function ikGoal(definition,packet){
    fields(packet,GOAL_FIELDS);const r=definitionRecord(definition),solver=packet.solver;
    if(!IK_SOLVERS.includes(solver))throw new TypeError('Unknown IK solver');
    if(!Array.isArray(packet.joints))throw new TypeError('IK joints must be a list');
    const joints=packet.joints.map(name),size={two_bone:3,look_at:1}[solver];
    if(size?joints.length!==size:joints.length<2||joints.length>64)throw new TypeError(`The ${solver} solver takes ${size??'2..64'} joints`);
    for(const id of joints)if(!r.index.has(id))throw new TypeError('Unknown IK joint');
    const ancestor=(upper,lower)=>{for(let at=r.joints[r.index.get(lower)].parent;at!==null;at=r.joints[r.index.get(at)].parent)if(at===upper)return true;return false;};
    for(let i=1;i<joints.length;i++)if(!ancestor(joints[i-1],joints[i]))throw new TypeError('Each IK joint must descend from the one before it');
    const space=packet.space??'rig';if(space!=='rig'&&space!=='world')throw new TypeError('IK space is rig or world');
    const bend=packet.bend??1;if(bend!==1&&bend!==-1)throw new TypeError('IK bend is 1 or -1');
    return {solver,joints,target:vector(packet.target,'IK target'),space,weight:number(packet.weight??1,'IK weight',0,1),bend,
        aim_offset:number(packet.aim_offset??0,'IK aim offset'),max_angle:number(packet.max_angle??Math.PI,'IK max angle',0,Math.PI),
        iterations:number(packet.iterations??12,'IK iterations',1,64),tolerance:number(packet.tolerance??.01,'IK tolerance',0)};
}
/** Turns `id` so its subtree rotates by `delta` in rig space. A mirrored parent flips the local sense. */
function turn(pose,id,delta){
    if(!delta)return;const local=pose.getLocalJoint(id),parent=det(pose.getJoint(id).matrix)*det(matrix(local));
    pose.setJoint(id,{rotation:local.rotation+(parent<0?-delta:delta)});
}
const at=(pose,id)=>pose.getJoint(id).position;
const heading=(from,to)=>Math.atan2(to[1]-from[1],to[0]-from[0]);
/** Analytic, then refined: under a non-uniformly scaled parent a bone's length depends on its angle, so the closed form is re-run until the end stops moving. */
function twoBone(pose,joints,target,goal){
    for(let pass=0;pass<4;pass++){const before=at(pose,joints[2]);twoBonePass(pose,joints,target,goal);const after=at(pose,joints[2]);if(Math.hypot(after[0]-before[0],after[1]-before[1])<1e-9||goal.weight<1)break;}
}
function twoBonePass(pose,[root,mid,end],target,{bend,weight}){
    const a=at(pose,root),b=at(pose,mid),c=at(pose,end),upper=Math.hypot(b[0]-a[0],b[1]-a[1]),lower=Math.hypot(c[0]-b[0],c[1]-b[1]);
    if(upper<1e-9||lower<1e-9)return;
    const reach=Math.min(upper+lower,Math.max(Math.abs(upper-lower)+1e-9,Math.hypot(target[0]-a[0],target[1]-a[1])));
    const opening=Math.acos(Math.max(-1,Math.min(1,(upper*upper+reach*reach-lower*lower)/(2*upper*reach))));
    turn(pose,root,weight*angleDelta(heading(a,b),heading(a,target)-bend*opening));
    turn(pose,mid,weight*angleDelta(heading(at(pose,mid),at(pose,end)),heading(at(pose,mid),target)));
}
function chain(pose,joints,target,{weight,iterations,tolerance}){
    const end=joints.at(-1),start=clone(pose.getLocalPose()),miss=()=>{const e=at(pose,end);return Math.hypot(e[0]-target[0],e[1]-target[1]);};
    for(let pass=0;pass<iterations&&miss()>tolerance;pass++)for(let i=joints.length-2;i>=0;i--){const p=at(pose,joints[i]);turn(pose,joints[i],angleDelta(heading(p,at(pose,end)),heading(p,target)));}
    if(weight<1){const solved=pose.getLocalPose();pose.setPose(Object.fromEntries(joints.map(id=>[id,start[id]])));pose.setPose(Object.fromEntries(joints.map(id=>[id,{rotation:solved[id].rotation}])),{weight});}
}
function lookAt(pose,[id],target,{aim_offset,max_angle,weight}){
    const joint=pose.getJoint(id),wanted=angleDelta(joint.rotation+aim_offset,heading(joint.position,target));
    turn(pose,id,weight*Math.max(-max_angle,Math.min(max_angle,wanted)));
}
/**
 * A pitched leg reaches the ground along its root's heading: the end lies at a signed distance in front of
 * or behind the root. Turn the root so that line passes through the target (whichever way round is nearer
 * the animated heading), then tip its pitch by Newton steps until the distance matches. The end is turned
 * back by the root's turn, so a planted foot keeps facing the way it was animated to.
 */
function plant(pose,joints,target,{weight,max_angle,iterations,tolerance}){
    // Only the leg is placed while solving: its parent once, then the root (at a trial turn and pitch) and the bones below it.
    const r=definitionRecord(pose.definition),root=joints[0],end=joints.at(-1),path=[];
    for(let id=end;id!==root;id=r.joints[r.index.get(id)].parent)path.unshift(id);
    const parent=r.joints[r.index.get(root)].parent,P=parent===null?null:pose.getJoint(parent),sign=P&&det(P.matrix)<0?-1:1;
    const start=pose.getLocalJoint(root),below=path.map(id=>pose.getLocalJoint(id));
    const place=(rotation,pitch)=>{
        const t={...start,rotation,pitch};let out=P?carry(t,P.matrix,P.height,P.pitch):{matrix:matrix(t),height:t.height,pitch:t.pitch};
        const m=out.matrix;for(const local of below)out=carry(local,out.matrix,out.height,out.pitch);
        const heading=Math.atan2(m[1],m[0]),c=Math.cos(heading),s=Math.sin(heading);
        return {a:[m[4],m[5]],e:[out.matrix[4],out.matrix[5]],heading,c,s,reach:(out.matrix[4]-m[4])*c+(out.matrix[5]-m[5])*s};
    };
    let rotation=start.rotation,pitch=start.pitch,leg=place(rotation,pitch);const yaw0=leg.heading;
    if(Math.hypot(leg.e[0]-target[0],leg.e[1]-target[1])<=tolerance)return;   // already there, as a planted foot walking straight is
    for(let pass=0;pass<iterations;pass++){
        const t=[target[0]-leg.a[0],target[1]-leg.a[1]],distance=Math.hypot(t[0],t[1]);
        // the reach line through the target: forward when the target is ahead of the animated heading, else backward
        let want=0;if(distance>1e-9){const toward=Math.atan2(t[1],t[0]);want=angleDelta(leg.heading,Math.cos(angleDelta(leg.heading,toward))>=0?toward:toward+Math.PI);}
        if(want){rotation+=sign*want;leg=place(rotation,pitch);}
        const miss=t[0]*leg.c+t[1]*leg.s-leg.reach;
        if(Math.abs(miss)<=tolerance&&Math.abs(want)*distance<=tolerance)break;
        const probe=1e-3,slope=(place(rotation,pitch+probe).reach-leg.reach)/probe;
        const next=pitch+(Math.abs(slope)>1e-6?Math.max(-.3,Math.min(.3,miss/slope)):0);
        pitch=start.pitch+Math.max(-max_angle,Math.min(max_angle,angleDelta(start.pitch,next)));leg=place(rotation,pitch);
    }
    rotation=start.rotation+weight*(rotation-start.rotation);pitch=start.pitch+weight*(pitch-start.pitch);
    // the end keeps its facing in rig space: turned back by the root's turn, in the sense its own parent gives it (a mirror flips it)
    const changes={[root]:{rotation,pitch}};
    if(path.length){const flips=[P?det(P.matrix):1,det(matrix(start)),...below.slice(0,-1).map(local=>det(matrix(local)))].filter(d=>d<0).length,local=below.at(-1);
        changes[end]={rotation:local.rotation-(flips%2?-1:1)*angleDelta(yaw0,place(rotation,pitch).heading)};}
    pose.setPose(changes);
}
const SOLVE={two_bone:twoBone,chain,look_at:lookAt,plant};
/** Applies goals in order. `root` ({position, rotation}) maps world-space targets into rig space. */
export function solveIk(pose,goals,{root=null}={}){
    const toRig=root?inverse(matrix(transform(root))):null;
    for(const goal of goals){
        if(!goal.weight)continue;let target=goal.target;
        if(goal.space==='world'&&toRig)target=[toRig[0]*target[0]+toRig[2]*target[1]+toRig[4],toRig[1]*target[0]+toRig[3]*target[1]+toRig[5]];
        SOLVE[goal.solver](pose,goal.joints,target,goal);
    }
    return pose;
}
