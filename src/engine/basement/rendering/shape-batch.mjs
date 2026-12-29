// ===== LV0 BASEMENT =====
// SHAPES DRAWN TOGETHER: a drawing's plain shapes in one paint (a hundred bulbs, a sign's letters, a row of lit
// windows) joined into one path, so they cost one fill instead of a hundred. The picture stays the same: a shape only
// joins others in its own paint when nothing drawn between them lies over it, and only where joining cannot change
// what two overlapping shapes would show. Used on art that is kept between frames, so the work is done once.
import {flattenGeometry,pathBounds,MITER_LIMIT} from './paths.mjs';
import {retainPath} from './packets.mjs';
import {readColor} from './colors.mjs';

const IDENTITY=Object.freeze([1,0,0,1,0,0]),EVERYWHERE=Object.freeze([-Infinity,-Infinity,Infinity,Infinity]),TOUCH=1e-6;
const multiply=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const over=(a,b)=>a[0]<b[2]-TOUCH&&a[2]>b[0]+TOUCH&&a[1]<b[3]-TOUCH&&a[3]>b[1]+TOUCH;
const wider=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];
// How much of what is under it a fill hides, 0 to 1; null when it differs from place to place (a fading gradient, a pattern).
function alphaOf(fill){
    if(typeof fill==='string')return readColor(fill)[3];
    return (fill?.type==='linear'||fill?.type==='radial')&&fill.stops.every(([,c])=>readColor(c)[3]===1)?1:null;
}
// Which way round a shape of one unbroken bend runs (1 or -1), 0 for any other: two that run alike fill the same
// apart or as one path, so an opaque one may lie over another.
function bend(paths){
    if(paths.length!==1)return 0;
    const p=paths[0].points,n=p.length/2;let sign=0;
    for(let i=0;i<n;i++){
        const a=i*2,b=(i+1)%n*2,c=(i+2)%n*2,turn=(p[b]-p[a])*(p[c+1]-p[b+1])-(p[b+1]-p[a+1])*(p[c]-p[b]);
        if(Math.abs(turn)<1e-9)continue;
        if(sign&&Math.sign(turn)!==sign)return 0;sign=Math.sign(turn);
    }
    return sign;
}
/** A geometry's outline in its packet's parent frame, as path commands, each subpath begun with its own move; null when it cannot be written so. */
function placed(g,m){
    const out=[],[a,b,c,d,e,f]=m,at=(x,y)=>[a*x+c*y+e,b*x+d*y+f],scale=Math.hypot(a,b),turn=Math.atan2(b,a);
    const round=Math.abs(a-d)<=1e-9*scale&&Math.abs(b+c)<=1e-9*scale;   // (turned and sized alike both ways, never mirrored: an arc stays an arc)
    let open=false;
    const move=(x,y)=>{out.push(['move',...at(x,y)]);open=true;};
    const box=(x,y,w,h)=>{move(x,y);out.push(['line',...at(x+w,y)],['line',...at(x+w,y+h)],['line',...at(x,y+h)],['close']);open=false;};
    if(g.type==='rect'){if(g.radius)return null;const [w,h]=g.size;box(-w/2,-h/2,w,h);return out;}
    const commands=g.type==='ellipse'?[['ellipse',0,0,g.radii[0],g.radii[1],0,0,Math.PI*2,0]]:g.commands;
    for(const cmd of commands){
        const op=cmd[0];
        if(op==='move')move(cmd[1],cmd[2]);
        else if(op==='close'){if(open)out.push(['close']);open=false;}
        else if(op==='rect')box(cmd[1],cmd[2],cmd[3],cmd[4]);
        else if(op==='ellipse'){
            if(!round)return null;
            const [,x,y,rx,ry,rotation,start,end,back]=cmd;
            if(!open){const u=rx*Math.cos(start),v=ry*Math.sin(start),co=Math.cos(rotation),si=Math.sin(rotation);move(x+u*co-v*si,y+u*si+v*co);}
            out.push(['ellipse',...at(x,y),rx*scale,ry*scale,rotation+turn,start,end,back?1:0]);
        }else{
            if(!open)return null;
            const next=[op];for(let i=1;i<cmd.length;i+=2)next.push(...at(cmd[i],cmd[i+1]));out.push(next);
        }
    }
    return out;
}
/**
 * `packets` (artScene's, in the order they are drawn) with their plain fills joined where that changes nothing. With
 * `mask` they are what is cut out of the night: only how much each hides counts, not its colour or its turn, so far
 * more of them join. What cannot join (a stroke, a clip, text, a blur, a texture) is given back as it is, in its place.
 */
export function batchShapes(packets,{mask=false}={}){
    const groups=[];
    for(const packet of packets){
        const m=packet.matrix??IDENTITY,material=packet.material,paths=packet.type==='shape'&&packet.geometry?flattenGeometry(packet.geometry,1):null;
        let box=EVERYWHERE,inner=EVERYWHERE;
        if(paths&&!material?.blur&&!material?.shadow&&!packet.material_id){
            const tight=pathBounds(paths,.25);if(!tight)continue;   // (nothing in it: nothing drawn)
            inner=seen(tight,m);box=material?.stroke==null?inner:seen(pathBounds(paths,.25+(material.stroke_width??1)*MITER_LIMIT/2),m);
        }
        const rule=packet.geometry?.fill_rule??'nonzero',opacity=packet.opacity??1,size=Math.hypot(m[0],m[1]);
        // a stroke joins only when it is the fill's own opaque colour (an outlined letter), in a frame that keeps its width even
        const edged=material?.stroke!=null,even=!edged||(material.stroke===material.fill&&opacity===1&&!material.dash?.length&&Math.abs(m[0]*m[2]+m[1]*m[3])<1e-9*size*size&&Math.abs(size-Math.hypot(m[2],m[3]))<1e-9*size);
        const alpha=box!==EVERYWHERE&&material&&even&&material.fill!=null&&!packet.clips?.length&&(packet.blend??'normal')==='normal'?alphaOf(material.fill):null;
        const plain=alpha!==null&&(!edged||alpha===1)&&(mask||typeof material.fill==='string');
        const fill=mask&&plain?(alpha===1?'#fff':`rgba(255,255,255,${alpha})`):material?.fill,width=edged?(material.stroke_width??1)*size:0;
        const key=plain?[fill,opacity,rule,edged?`${width.toFixed(6)},${material.line_cap},${material.line_join}`:''].join('|'):null,solid=alpha===1&&opacity===1&&rule==='nonzero';
        const item={packet,box,inner,run:null},bends=i=>i.run??=bend(flattenGeometry(i.packet.geometry,1))*(turned(i.packet)?-1:1);
        // two shapes of one group may lie over each other only when both are opaque and bend the same way round
        const clash=other=>solid?over(other.inner,inner)&&!(bends(item)&&bends(item)===bends(other)):over(other.box,box);
        let home=null;
        if(plain)for(let i=groups.length-1;i>=0;i--){
            const group=groups[i],near=over(group.box,box);
            if(group.key===key&&!(near&&group.items.some(clash))){home=group;break;}
            if(!mask&&near&&group.items.some(other=>over(other.box,box)))break;   // something over there is drawn before it: it cannot go under that
        }
        if(home){home.items.push(item);home.box=wider(home.box,box);}
        else groups.push({key,fill,width,box,items:[item]});
    }
    return groups.flatMap(({key,fill,width,items})=>{
        const first=items[0].packet;if(key===null||(items.length===1&&!mask))return items.map(i=>i.packet);
        const commands=[],apart=[],paint=width?{fill,stroke:fill}:{fill};
        for(const {packet} of items){const own=placed(packet.geometry,packet.matrix??IDENTITY);if(own)for(const cmd of own)commands.push(cmd);else apart.push(mask?{...packet,material:{...packet.material,...paint}}:packet);}
        if(!commands.length)return apart;
        return [{...first,matrix:[...IDENTITY],geometry:retainPath({type:'path',commands,fill_rule:first.geometry.fill_rule??'nonzero'}),material:{...first.material,...paint,...(width?{stroke_width:width}:{})}},...apart];
    });
}
// A box as it lies in the parent's frame.
function seen([l,t,r,b],m){
    let box=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,y] of [[l,t],[r,t],[r,b],[l,b]]){const X=m[0]*x+m[2]*y+m[4],Y=m[1]*x+m[3]*y+m[5];box=wider(box,[X,Y,X,Y]);}
    return box;
}
// (a mirrored frame turns its shapes the other way)
const turned=({matrix:m=IDENTITY})=>m[0]*m[3]-m[1]*m[2]<0;
const JOINED=new WeakMap();
/**
 * A kept drawing's packets joined, once per list: `packets` to draw, and `shines`, what its glowing steps cut out of
 * the night. Neither carries the `shine` mark: `shines` stands in for it.
 */
export function joinedArt(packets){
    let art=JOINED.get(packets);
    if(!art)JOINED.set(packets,art={packets:batchShapes(packets).map(unmarked),shines:joinedShines(packets)});
    return art;
}
/** What the glowing steps among `packets` cut out of the night, joined. */
export const joinedShines=packets=>batchShapes(packets.filter(p=>p.shine),{mask:true}).map(unmarked);
const unmarked=({shine,...packet})=>packet.type==='shape'?{...packet,geometry:retainPath(packet.geometry)}:packet;
/** The same packets, seen through `matrix`. */
export const throughPlane=(packets,matrix)=>matrix?packets.map(packet=>({...packet,matrix:multiply(matrix,packet.matrix??IDENTITY)})):packets;
