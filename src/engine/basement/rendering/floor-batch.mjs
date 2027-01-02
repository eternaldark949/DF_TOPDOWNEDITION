// ===== LV0 BASEMENT =====
// Ground pictures can share a tile only after the frame has decided what
// interleaves with them. A different layer or any other draw ends the run.
import {pendingPaints} from './picture-store.mjs';

// Private to the renderer, never part of a serialized picture.
export const groundCell=Symbol('ground cell');

function together(builders){
    const out=[];
    for(const build of builders){
        const parts=build();
        for(const p of parts)out.push(p);
        const waiting=pendingPaints.get(parts);
        if(waiting){
            if(!pendingPaints.has(out))pendingPaints.set(out,new Set());
            for(const tile of waiting)pendingPaints.get(out).add(tile);
        }
    }
    return out;
}

function join(first,next,builders){
    const a=first.picture,b=next.picture,[x,y,w,h]=a.bounds,[u,v,s,t]=b.bounds;
    const l=Math.min(x,u),top=Math.min(y,v);
    a.bounds=[l,top,Math.max(x+w,u+s)-l,Math.max(y+h,v+t)-top];
    a.source=[...a.bounds];
    a.key+='|'+b.key;
    first.prepare&&=next.prepare;
    if(!builders){
        builders=[first.build];
        first.build=()=>together(builders);
    }
    builders.push(next.build);
    return builders;
}

export function batchFloors(packets,cells){
    let end=0,read=0;
    while(read<packets.length){
        const start=read,layer=packets[start].layer;
        if(!cells.has(packets[start])){packets[end++]=packets[read++];continue;}
        const grouped=new Map();
        while(read<packets.length&&packets[read].layer===layer&&cells.has(packets[read])){
            const packet=packets[read++],cell=cells.get(packet),group=grouped.get(cell);
            if(group)group.builders=join(group.packet,packet,group.builders);
            else grouped.set(cell,{packet});
        }
        // Let the visible ground spend its budget before the look-ahead ring.
        for(const {packet} of grouped.values())if(!packet.prepare)packets[end++]=packet;
        for(const {packet} of grouped.values())if(packet.prepare)packets[end++]=packet;
    }
    const removed=packets.length-end;
    packets.length=end;
    return removed;
}
