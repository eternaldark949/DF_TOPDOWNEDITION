// ===== LV0 BASEMENT =====
// DEPTH BATCHES: things that stand up toward the camera (trunk faces, posts, canopies) must be painted
// lowest first, but a frame of them is hundreds of small shapes. Sorted by height, a shape may still join
// an earlier group of the same look when nothing painted since that group overlaps it: the picture is the
// same, painted in a few calls. Plain data in, groups out; the artist paints each group.

const overlap=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
// Two convex polygons cross when no edge of either separates them; touching along an edge (within a
// quarter pixel) does not count, so the faces of one post do not hold each other apart.
function separates(p,q){
    for(let i=0;i<p.length;i++){
        const a=p[i],b=p[(i+1)%p.length],nx=a[1]-b[1],ny=b[0]-a[0],len=Math.hypot(nx,ny);if(!len)continue;
        let p0=Infinity,p1=-Infinity,q0=Infinity,q1=-Infinity;
        for(const v of p){const d=(v[0]*nx+v[1]*ny)/len;if(d<p0)p0=d;if(d>p1)p1=d;}
        for(const v of q){const d=(v[0]*nx+v[1]*ny)/len;if(d<q0)q0=d;if(d>q1)q1=d;}
        if(Math.min(p1,q1)-Math.max(p0,q0)<=.25)return true;
    }
    return false;
}
const crosses=(a,b)=>overlap(a.box,b.box)&&(!a.convex||!b.convex||!(separates(a.convex,b.convex)||separates(b.convex,a.convex)));

/**
 * Groups `items` ({z, key, box: [left, top, right, bottom], convex}, key null for one that never groups) for
 * painting in order: lowest z first (ties in the order given), each group one key. An item joins the
 * latest group of its key unless a group of another key painted after that one overlaps its box;
 * `lookback` caps how many groups back it looks. A group is one paint, so where its members overlap they
 * are covered once: that is the same picture for opaque paint, so give translucent paint a null key.
 * An item's `convex` ([[x, y], ...], optional) is its outline when convex: then it is tested exactly, not
 * by its box. Returns the groups as arrays of items, in paint order.
 */
const CELL=64,cells=(box,visit)=>{const x0=Math.floor(box[0]/CELL),x1=Math.floor(box[2]/CELL),y0=Math.floor(box[1]/CELL),y1=Math.floor(box[3]/CELL);for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)if(visit(x*65536+y))return true;return false;};
const hits=(group,item)=>overlap(group.box,item.box)&&cells(item.box,cell=>group.grid.get(cell)?.some(other=>crosses(other,item)));
function join(group,item){
    const b=group.box;b[0]=Math.min(b[0],item.box[0]);b[1]=Math.min(b[1],item.box[1]);b[2]=Math.max(b[2],item.box[2]);b[3]=Math.max(b[3],item.box[3]);
    group.items.push(item);cells(item.box,cell=>{let list=group.grid.get(cell);if(!list)group.grid.set(cell,list=[]);list.push(item);return false;});
}
export function depthBatches(items,{lookback=64}={}){
    const order=items.map((item,i)=>[item.z,i]).sort((a,b)=>(a[0]-b[0])||(a[1]-b[1])),groups=[];
    for(const [,i]of order){
        const item=items[i];let target=null;
        if(item.key!==null&&item.key!==undefined)for(let g=groups.length-1,steps=0;g>=0&&steps<lookback;g--,steps++){
            const group=groups[g];
            if(group.key===item.key){target=group;break;}
            if(hits(group,item))break;
        }
        if(!target)groups.push(target={key:item.key,items:[],box:[...item.box],grid:new Map()});
        join(target,item);
    }
    return groups.map(group=>group.items);
}

// OCCLUSION ORDER: heights alone cannot order a scene seen from an eye above the camera. A rail in front of a
// tall wall starts lower than the wall's foot, yet stands between the eye and the wall. Two pieces that each
// say what they fill (a solid: convex footprints and the heights they span) are ordered by what can hide what:
// a piece wholly lower than another never hides it (every sight line comes down from above), and a piece on
// the far side of a line from the other, with the eye on the other's side, never hides it either (the eye's
// sight lines to the near one never cross the line). Everything else keeps the order it was given.
const EPS_Z=1e-6,EPS_XY=.01,THIN_Z=2;
// A piece whose top is within THIN_Z world units of another's foot (a paved court, a mat), where the other rises
// higher, never hides it either: at most that sliver of the other's foot is under its top, and a car stamped whole
// (one solid from its tyres' foot up) would otherwise go under the whole court.
const plateUnder=(a,b)=>a.z1<=b.z0+THIN_Z&&b.z1>a.z1+EPS_Z;
// Whether `a` (one convex footprint) is held off `b` by a line with the eye on b's side.
function heldOff(a,b,eye){
    for(const p of [a,b])for(let i=0;i<p.length;i++){
        const u=p[i],v=p[(i+1)%p.length];let nx=u[1]-v[1],ny=v[0]-u[0];
        for(let turn=0;turn<(p.length===2?2:1);turn++){
            if(turn){const t=nx;nx=-ny;ny=t;}   // (a footprint two points long is a wall: its line, and across its ends)
            const len=Math.hypot(nx,ny);if(!len)continue;
            let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
            for(const q of a){const d=(q[0]*nx+q[1]*ny)/len;if(d<a0)a0=d;if(d>a1)a1=d;}
            for(const q of b){const d=(q[0]*nx+q[1]*ny)/len;if(d<b0)b0=d;if(d>b1)b1=d;}
            const e=(eye[0]*nx+eye[1]*ny)/len;
            // a line between them with the eye on b's side of it: at a's edge, when the eye is past that edge
            if(a1<=b0+EPS_XY&&e>=a1-EPS_XY)return true;
            if(b1<=a0+EPS_XY&&e<=a0+EPS_XY)return true;
        }
    }
    return false;
}
/** Whether solid `a` can hide any of solid `b` from an eye above `a.eye` (false only when it is proved it cannot). */
export function canHide(a,b){
    if(a.z1<=b.z0+EPS_Z||plateUnder(a,b))return false;
    if(!a.hulls.length||!b.hulls.length)return true;
    for(const p of a.hulls)for(const q of b.hulls)if(!heldOff(p,q,a.eye))return true;
    return false;
}

// The same test, remembered. Most of a scene stands still, so the same two footprints are weighed frame after
// frame, and only the eye moves. What `heldOff` asks of a pair splits in two: which edges have one footprint
// wholly on one side (fixed while the footprints are) and which side of each the eye is on (cheap). Footprints
// are known by what they hold, not by which array holds them (a look places its footprints in new arrays every
// frame), and a pair's edges are kept once both footprints were seen in an earlier frame; a footprint that is
// new this frame (a figure walking) takes the plain test, so moving things cost what they did. The numbers are
// worked out the same way as in `heldOff`, so the answer, and the order, is the same to the bit.
const SEEN=new Map(),F64=new Float64Array(1),U32=new Uint32Array(F64.buffer),KEEP_CALLS=64;
let call=0;
function hullHash(h){
    let x=Math.imul(h.length,16777619);
    for(const v of h){F64[0]=v[0];x=Math.imul(x^U32[0],16777619);x=Math.imul(x^U32[1],16777619);F64[0]=v[1];x=Math.imul(x^U32[0],16777619);x=Math.imul(x^U32[1],16777619);}
    return x;
}
function sameHull(a,b){if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i][0]!==b[i][0]||a[i][1]!==b[i][1])return false;return true;}
function seen(h){
    const key=hullHash(h);let list=SEEN.get(key);if(!list)SEEN.set(key,list=[]);
    for(const e of list)if(sameHull(e.hull,h)){e.last=call;return e;}
    const e={hull:h.map(v=>[v[0],v[1]]),first:call,last:call,lines:new WeakMap()};list.push(e);return e;
}
function forget(){
    for(const [key,list] of SEEN){const kept=list.filter(e=>call-e.last<KEEP_CALLS);if(kept.length)SEEN.set(key,kept);else SEEN.delete(key);}
}
// The edges of `heldOff(a, b, eye)` that hold whatever the eye: [nx, ny, len, side, sign] five numbers each.
function edgeLines(a,b){
    const lines=[];
    for(const p of [a,b])for(let i=0;i<p.length;i++){
        const u=p[i],v=p[(i+1)%p.length];let nx=u[1]-v[1],ny=v[0]-u[0];
        for(let turn=0;turn<(p.length===2?2:1);turn++){
            if(turn){const t=nx;nx=-ny;ny=t;}
            const len=Math.hypot(nx,ny);if(!len)continue;
            let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
            for(const q of a){const d=(q[0]*nx+q[1]*ny)/len;if(d<a0)a0=d;if(d>a1)a1=d;}
            for(const q of b){const d=(q[0]*nx+q[1]*ny)/len;if(d<b0)b0=d;if(d>b1)b1=d;}
            if(a1<=b0+EPS_XY)lines.push(nx,ny,len,a1,1);
            if(b1<=a0+EPS_XY)lines.push(nx,ny,len,a0,-1);
        }
    }
    return lines;
}
function heldOffSeen(p,q,eye){
    if(p.first===call||q.first===call)return heldOff(p.hull,q.hull,eye);
    let lines=p.lines.get(q);if(!lines)p.lines.set(q,lines=edgeLines(p.hull,q.hull));
    for(let i=0;i<lines.length;i+=5){
        const e=(eye[0]*lines[i]+eye[1]*lines[i+1])/lines[i+2];
        if(lines[i+4]>0?e>=lines[i+3]-EPS_XY:e<=lines[i+3]+EPS_XY)return true;
    }
    return false;
}
function canHideSeen(a,b,ha,hb){
    if(a.z1<=b.z0+EPS_Z||plateUnder(a,b))return false;
    if(!ha.length||!hb.length)return true;
    for(const p of ha)for(const q of hb)if(!heldOffSeen(p,q,a.eye))return true;
    return false;
}
// Whether `a` sits on what `b` is a part of (`a.on`: the ids it rests on; `b.of`: whose part it is).
const restsOn=(a,b)=>a.on!==undefined&&b.of!==undefined&&a.on.includes(b.of);
const boxesMeet=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
// The pieces not yet painted that stand in a ring of waits (a strongly connected set of two or more, by Tarjan's
// walk, without recursion): when every piece left waits on another, only these can go on without breaking a wait
// that is not part of the contradiction.
function ringPieces(pieces,done){
    const index=new Map(),low=new Map(),stack=[],on=new Set(),ring=new Set();let next=0;
    for(const root of pieces){
        if(done.has(root)||index.has(root))continue;
        const walk=[[root,0]];index.set(root,next);low.set(root,next++);stack.push(root);on.add(root);
        while(walk.length){
            const top=walk[walk.length-1],[v,i]=top;
            if(i<v.after.length){
                top[1]++;const w=v.after[i].then;if(done.has(w))continue;
                if(!index.has(w)){index.set(w,next);low.set(w,next++);stack.push(w);on.add(w);walk.push([w,0]);}
                else if(on.has(w))low.set(v,Math.min(low.get(v),index.get(w)));
                continue;
            }
            walk.pop();if(walk.length){const u=walk[walk.length-1][0];low.set(u,Math.min(low.get(u),low.get(v)));}
            if(low.get(v)===index.get(v)){const set=[];let w;do{w=stack.pop();on.delete(w);set.push(w);}while(w!==v);if(set.length>1)for(const q of set)ring.add(q);}
        }
    }
    return ring;
}
/**
 * `items` in paint order, kept where they are unless what they fill says otherwise. `solid(item)` is null or
 * `{hulls: [[[x, y], ...], ...], z0, z1, box: [left, top, right, bottom], eye: [x, y]}`: its convex
 * footprints in the world, the heights it spans, its box as drawn and the camera under the eye. Items in a
 * row that share one solid move together. `group(item)` keeps items of different groups (layers) apart.
 * Where two solids' boxes meet and one can hide the other but not the other way round, the one that can
 * hide goes after; among the rest, and where solids contradict each other, the given order holds. Two solids
 * of one `body` (a posed figure's limbs) are never weighed against each other: they keep the given order.
 * One that sits on another (`on`, the ids it rests on; `of`, whose part the other is) goes after it where neither can be
 * proved to hide the other: a sitter's body and the seat round them fill the same space. A back that stands between them
 * and the eye still hides them.
 */
export function occlusionOrder(items,{solid=item=>item.solid??null,group=()=>0}={}){
    const pieces=[];
    for(const item of items){const s=solid(item),last=pieces[pieces.length-1];if(s&&last&&last.solid===s&&last.group===group(item))last.items.push(item);else pieces.push({solid:s,group:group(item),items:[item],after:[],need:0,firm:0});}
    const solids=pieces.filter(p=>p.solid);if(solids.length<2)return items;
    // pairs whose boxes meet, by a sweep across x
    const byLeft=solids.slice().sort((a,b)=>a.solid.box[0]-b.solid.box[0]);let edges=0;
    call++;if(call%KEEP_CALLS===0)forget();
    const footprints=new Map(),known=s=>{let h=footprints.get(s);if(!h)footprints.set(s,h=s.hulls.map(seen));return h;};
    pieces.forEach((p,i)=>p.index=i);
    for(let i=0;i<byLeft.length;i++){const p=byLeft[i],pb=p.solid.box;
        for(let j=i+1;j<byLeft.length&&byLeft[j].solid.box[0]<pb[2];j++){
            const q=byLeft[j];if(q.group!==p.group||!boxesMeet(pb,q.solid.box))continue;
            const rests=restsOn(p.solid,q.solid)?1:restsOn(q.solid,p.solid)?-1:0;if(q.solid.bias!==p.solid.bias&&!rests)continue;
            if(p.solid.body!==undefined&&p.solid.body===q.solid.body)continue;   // (one body's own posed parts keep the order their heights gave them)
            const hp=known(p.solid),hq=known(q.solid),pq=canHideSeen(p.solid,q.solid,hp,hq),qp=canHideSeen(q.solid,p.solid,hq,hp);if(pq===qp&&!rests)continue;
            // (a solid of one convex footprint is firm; one of several, spread apart, can stand on both sides of another)
            const [first,then]=(pq===qp?rests>0:pq)?[q,p]:[p,q],firm=pq===qp||p.solid.hulls.length===1&&q.solid.hulls.length===1;first.after.push({then,firm});then.need++;if(firm)then.firm++;edges++;
        }
    }
    if(!edges&&!pieces.some(p=>p.solid?.rigid))return items;
    // a body's own parts keep their order even when another solid sits among them (a gun at the hip must not lift the head over the hair): each waits, firmly, on the one before it
    // (a rigid body's parts, `solid.rigid`: a car, go up from their bases instead, lowest first: a tyre's top, drawn at its own height, still goes under the body set over it)
    const bodies=new Map();for(const p of pieces){const b=p.solid?.body;if(b===undefined)continue;const key=p.group+'|'+b;let list=bodies.get(key);if(!list)bodies.set(key,list=[]);list.push(p);}
    for(const list of bodies.values()){if(list[0].solid.rigid)list.sort((a,b)=>(a.solid.z0-b.solid.z0)||(a.index-b.index));for(let i=1;i<list.length;i++){const prev=list[i-1],p=list[i];prev.after.push({then:p,firm:true});p.need++;p.firm++;}}
    // the given order, bent only where a piece must wait for the ones it can hide
    const heap=[],push=p=>{heap.push(p);let i=heap.length-1;while(i){const up=(i-1)>>1;if(heap[up].index<=heap[i].index)break;[heap[up],heap[i]]=[heap[i],heap[up]];i=up;}},
        pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l].index<heap[m].index)m=l;if(r<heap.length&&heap[r].index<heap[m].index)m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
    for(const p of pieces)if(!p.need)push(p);
    const out=[],done=new Set();
    while(out.length<items.length){
        let p=heap.length?pop():null;
        // Solids that contradict each other (a ring: pieces of several footprints, or people's limbs held in their
        // body's order): one piece of the ring goes on, the earliest that waits on no firm piece, so what a firm piece
        // says still holds; failing that, the earliest. Only a piece of the ring itself: a piece merely waiting on the
        // ring (a lamp's crossarm over the people round its post) keeps waiting, or it would jump under them.
        if(!p){const ring=ringPieces(pieces,done);let loose=null,any=null;for(const q of pieces)if(ring.has(q)){any??=q;if(!q.firm){loose=q;break;}}p=loose??any??pieces.find(q=>!done.has(q));}
        if(done.has(p))continue;done.add(p);out.push(...p.items);
        for(const {then,firm} of p.after){if(firm)then.firm--;if(--then.need===0&&!done.has(then))push(then);}
    }
    return out;
}

/**
 * Packets in the order a frame draws them (renderFrame.finish): by layer, then depth, then as given, then what stands
 * between the eye and another after it (occlusionOrder). For packets kept to be drawn later, collectLooks's.
 */
export function orderLooks(packets){
    const ordered=packets.map((p,i)=>({p,i})).sort((a,b)=>(a.p.layer??0)-(b.p.layer??0)||(a.p.depth??0)-(b.p.depth??0)||a.i-b.i).map(({p})=>p);
    return ordered.some(p=>p.solid)?occlusionOrder(ordered,{group:p=>(p.space??'world')==='world'&&p.solid?.world?'world':p.layer??0}):ordered;
}
