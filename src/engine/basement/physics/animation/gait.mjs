// ===== LV0 BASEMENT =====
import {number} from '../core/values.mjs';
import {name} from './values.mjs';
import {rigPose} from './rig-pose.mjs';
import {animationClip} from './animation-clip.mjs';
/**
 * How far a walk clip carries its rig over one cycle, measured from its feet, so a distance-driven walk
 * never slides them. The clip is sampled at `samples` evenly spaced times. Between two samples, the foot on
 * the ground is the one sweeping back along the rig's +x the most (`feet` names the joints; a swinging foot
 * goes forward): the body moves over it, so it covers that much ground in that slice of the cycle. (Heights
 * do not tell: a straight leg swinging through can stand as low as the one on the ground.) Returns
 * `{distance, curve}`: the ground one cycle covers (rig units, at the definition's own scale) and the share
 * of it covered by each sample's time, `samples + 1` values from 0 to 1. Played with both
 * (`play(walk, {distance_per_cycle: distance, distance_curve: curve})`), the clip advances exactly as fast
 * as the planted foot sweeps back, so that foot stays where it was put down. `stance` says which foot is
 * planted in each slice (`samples` entries: its index in `feet`, or -1 when none moves back); `gaitStance`
 * reads it at a phase.
 * A slice where no foot moves back still takes a sliver of the share (`floor`, a fraction of an even
 * slice), so the clock never jumps.
 */
export function measureGait(definition,clip,{feet,samples=64,floor=.02}={}){
    if(!(clip instanceof animationClip))clip=new animationClip(clip);
    if(!Array.isArray(feet)||feet.length<1)throw new TypeError('A gait is measured from one or more feet');
    feet=feet.map(name);if(!Number.isInteger(samples)||samples<4||samples>4096)throw new TypeError('samples is a whole number from 4 to 4096');number(floor,'floor',0,1);
    const pose=new rigPose(definition),duration=clip.duration,at=[];
    for(let i=0;i<=samples;i++){pose.resetPose();pose.setPose(clip.sample(i/samples*duration));at.push(feet.map(id=>pose.getJoint(id).position[0]));}
    const steps=[],stance=[];
    for(let i=0;i<samples;i++){let best=0,foot=-1;feet.forEach((_,f)=>{const back=at[i][f]-at[i+1][f];if(back>best){best=back;foot=f;}});steps.push(best);stance.push(foot);}
    const distance=steps.reduce((a,b)=>a+b,0);if(!(distance>1e-9))throw new TypeError('No planted foot moves back over the clip: it does not walk');
    const slice=distance/samples*floor,total=distance+slice*samples,curve=[0];let sum=0;
    for(const s of steps){sum+=s+slice;curve.push(sum/total);}
    curve[samples]=1;return {distance,curve:readGaitCurve(curve),stance:Object.freeze(stance)};
}
const READ=new WeakSet();
/**
 * Throws unless `curve` is a gait curve: two or more numbers from 0 to 1, never falling. Returns a frozen
 * copy, or the curve itself when it is one already read, so a walker passing the same curve every step
 * costs one lookup and keeps the same curve.
 */
export function readGaitCurve(curve){
    if(READ.has(curve))return curve;
    if(!Array.isArray(curve)||curve.length<2||curve[0]!==0||curve.at(-1)!==1||curve.some((v,i)=>!Number.isFinite(v)||i&&v<curve[i-1]))throw new TypeError('A distance curve runs from 0 to 1 and never falls');
    const copy=Object.freeze([...curve]);READ.add(copy);return copy;
}
/** The share of its distance a cycle has covered at phase u (0..1), on `curve`. */
export function gaitShare(curve,u){const n=curve.length-1,x=Math.min(n,Math.max(0,u*n)),i=Math.min(n-1,Math.floor(x));return curve[i]+(curve[i+1]-curve[i])*(x-i);}
/** The phase (0..1) at which a cycle has covered share s, on `curve` (the first such phase). */
export function gaitPhase(curve,s){
    const n=curve.length-1;if(s<=0)return 0;if(s>=1)return 1;
    let lo=0,hi=n;while(hi-lo>1){const mid=(lo+hi)>>1;if(curve[mid]<=s)lo=mid;else hi=mid;}
    const span=curve[lo+1]-curve[lo];return (lo+(span>0?(s-curve[lo])/span:0))/n;
}
/** Which foot (its index in the measured `feet`, or -1) is planted at phase u (0..1) of a measured gait. */
export function gaitStance(gait,u){const n=gait.stance.length;return gait.stance[Math.min(n-1,Math.max(0,Math.floor((u-Math.floor(u))*n)))];}
