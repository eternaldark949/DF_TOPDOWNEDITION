// ===== LV0 BASEMENT =====
// LOOKS: an object's art as data. An entity whose `drawing` asset names a drawing resource
// ({kind: 'drawing', steps}) is drawn every frame at its own pose, with the values in its `look`
// property ({values, scale, layer, depth, visible}). A step's `material` names a material resource
// ({kind: 'material', fill, stroke, ..., surface}). `fitBounds` turns a drawing into the collision
// shape that matches it, the way Blender's collision bounds are worked out from a mesh.
import {dropShapes,readDrops} from './drops.mjs';
import {artScene,DRAWING,SHOULDER_LIGHT,readValues,readEmits,burnCast,burnPaint,readMesh,beside} from './art.mjs';
import {heightView} from './height.mjs';
import {readWeatherCover,coverAmounts,coverKey,shownStages} from './covers.mjs';
import {MATERIAL} from './art.mjs';
import {flattenGeometry,pathBounds,pathsTouch,MITER_LIMIT} from './paths.mjs';
import {batchShapes,joinedArt,joinedShines,throughPlane} from './shape-batch.mjs';
import {retainPath} from './packets.mjs';
import {inverse} from './values.mjs';

/** The collision bounds a drawing can be fitted to. */
export const BOUNDS=Object.freeze(['circle','box','capsule','hull','parts']);
const UNSOLID=new Set(['glow','ground_shadow','text','line']);   // never solid unless a step says so
const SAMPLES=16;

/** The id of a material named in a drawing: a bare name is in the drawing's own library. */
export function qualifyResource(name,drawing_id){return name.includes(':')||!drawing_id.includes(':')?name:`${drawing_id.split(':')[0]}:${name}`;}

/**
 * Every outline point of a drawing in its own space, each tagged solid or not: [{points, solid}].
 * A step is solid when it says `solid: true`; when no step in the drawing says so, every shape but
 * glows, ground shadows, text and lines is.
 */
export function drawingOutline(steps,{values={},fine=false}={}){
    return traceOutline(steps,values,fine);
}
// When a pose needs both bounds and walls, walk its groups and resolve its values
// once. Bounds still use the ordinary outline even for a finely faceted wall.
function traceOutline(steps,values,fine,box=null){
    const out=[];let marked=false,part=0;
    const walk=(list,m,top=false)=>{
        if(!Array.isArray(list))throw new TypeError('A drawing is a list of steps');
        for(const raw of list){
            if(top)part++;
            const step=readValues(raw,values),{shape}=step;
            if(shape==='group'){const {steps,x=0,y=0,rotation=0,scale=1}=step,[sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);
                walk(steps,compose(m,[c*sx,s*sx,-s*sy,c*sy,x,y]));continue;}
            if(!DRAWING[shape])throw new TypeError(`Unknown drawing shape: ${shape}`);
            if(step.solid===true)marked=true;
            const points=outline(step,fine).map(p=>apply(m,p));
            if(box){
                const different=fine&&((shape==='rectangle'&&step.radius)||((shape==='circle'||shape==='ellipse')&&points.length!==SAMPLES));
                const bounds=different?outline(step).map(p=>apply(m,p)):points;
                for(const [x,y] of bounds){
                    box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);
                    box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
                }
            }
            out.push({points,solid:step.solid,shape,part});
        }
    };
    walk(steps,[1,0,0,1,0,0],true);
    return out.map(({points,solid,shape,part})=>({points,solid:marked?solid===true:solid!==false&&!UNSOLID.has(shape),part}));
}

/**
 * The steps of a drawing that glow (`emits` on the step, or on the material it names), each as
 * `{outline, open, width, bounds, color, strength, reach, height}` through `at`, `rotation` and `scale`:
 * `outline` the shape's points (a convex ring, or a polygon's own points), `open` true for a line (lit
 * along it, `width` across), `bounds` [left, top, right, bottom], `color` '#rrggbb' (the emits colour,
 * else the step's fill, else its stroke, else white), and the emits strength, reach and height (plus
 * `elevation` when given). `materials(name)` gives a material record. One list feeds the light grid
 * and the reflections, so a glowing step is marked once.
 */
export function drawingEmitters(steps,{at=[0,0],rotation=0,scale=1,values={},materials=null,elevation=0}={}){
    const out=[],[sx0,sy0]=typeof scale==='number'?[scale,scale]:scale,c0=Math.cos(rotation),s0=Math.sin(rotation);
    const walk=(list,m)=>{
        if(!Array.isArray(list))throw new TypeError('A drawing is a list of steps');
        for(const raw of list){
            const step=readValues(raw,values),{shape}=step;
            if(shape==='group'){const {steps,x=0,y=0,rotation=0,scale=1}=step,[sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);
                walk(steps,compose(m,[c*sx,s*sx,-s*sy,c*sy,x,y]));continue;}
            const record=step.material!==undefined&&materials?materials(step.material):null;
            const emits=readEmits(step.emits!==undefined?step.emits:record?.emits??null,`${shape} emits`);if(!emits||emits.strength<=0)continue;
            const fill=step.fill??record?.fill,stroke=step.stroke??record?.stroke,hex=v=>typeof v!=='string'?null:/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():/^#[0-9a-f]{3}$/i.test(v)?'#'+[...v.slice(1).toLowerCase()].map(d=>d+d).join(''):null;
            const open=shape==='line',k=Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]));
            const local=outline(step),points=(open||shape==='polygon'||shape==='curve'?local:convexHull(local)).map(p=>apply(m,p));
            const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),width=open?(step.line_width??record?.line_width??1)*k:0;
            out.push({outline:points,open,width,bounds:[Math.min(...xs)-width/2,Math.min(...ys)-width/2,Math.max(...xs)+width/2,Math.max(...ys)+width/2],
                color:hex(emits.color)??hex(fill)??hex(stroke)??'#ffffff',strength:emits.strength*burnCast(emits.burn),reach:emits.reach*k,height:emits.height+elevation,...(emits.reflect>0?{reflect:emits.reflect}:{})});
        }
    };
    walk(steps,[c0*sx0,s0*sx0,-s0*sy0,c0*sy0,at[0],at[1]]);
    return out;
}

/**
 * The lit windows of a layer's facade as glowing shapes, for the light grid and the reflections: one per bay
 * of each wall (or per spot, for panels hung at spots) whose panels say `emits` and have windows lit there, a short line along the bay a hair outside
 * the wall, at the mean height of its lit windows (from `z0`, the layer's base) and as strong as `emits.strength`
 * times how many are lit. The same windows are lit as the facade draws. `place` is {at, rotation, scale} as
 * the layer is drawn, `z1` its top. `color` is the emits colour, else the panel's lit fill.
 */
export function facadeEmitters(steps,facade,{at=[0,0],rotation=0,scale=1}={},values={},z0=0,z1=0,{follow='shapes',scale:vs=1}={}){
    if(!facade||!(z1>z0))return [];
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);
    const panels=(facade.panels??[]).map((p,k)=>({k,emits:readEmits(p.emits??null,`facade panel ${k} emits`)})).filter(p=>p.emits&&p.emits.strength>0);
    if(!panels.length)return [];
    const art=facadeArt(facade,values,Math.sqrt(Math.abs(sx*sy)),vs,z1-z0),where=`${at[0]},${at[1]},${rotation},${sx},${sy}`,out=[];
    const place=([x,y])=>{const px=x*sx,py=y*sy;return [at[0]+px*c-py*s,at[1]+px*s+py*c];},flip=sx*sy<0;
    const hex=v=>typeof v!=='string'?null:/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():/^#[0-9a-f]{3}$/i.test(v)?'#'+[...v.slice(1).toLowerCase()].map(d=>d+d).join(''):null;
    for(const loop of sideLoops(steps,values,follow)){
        const pts=loop.map(place),n=pts.length,plan=facadePlan(loop,where,pts,art),{storeys}=art;
        // a point s along wall W, and the wall's outward normal there
        const onWall=(W,s)=>{if(W.closed)s=((s%W.length)+W.length)%W.length;let f=W.facets[0];for(const g of W.facets)if(plan.facet[g].s0<=s)f=g;
            const F=plan.facet[f],t=Math.max(0,Math.min(1,(s-F.s0)/((F.s1-F.s0)||1))),p=pts[f],q=pts[(f+1)%n],L=Math.hypot(q[0]-p[0],q[1]-p[1])||1;
            let nx=(q[1]-p[1])/L,ny=-(q[0]-p[0])/L;if(flip){nx=-nx;ny=-ny;}return [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,nx,ny];};
        for(const W of plan.walls){
            // where its panels are: the middle of each bay, then each spot (numbered past the bays, as paintFacade does)
            const places=[];for(let b=0;b<W.count;b++)places.push({b,mid:W.margin+(b+.5)*W.bay,only:null});
            for(const q of W.spots??[])places.push({b:W.count+1+q.j,mid:q.s,only:q.k});
            for(const {b,mid,only} of places){
                for(const {k,emits} of panels){
                    const panel=art.panels[k];if(only===null?panel.spots||!onFace(panel,W)||!inBays(panel,b,W):only!==k)continue;if((panel.shapes&&!panel.lit_shapes&&!panel.lit_fill)||!(panel.lit>0))continue;
                    let lit=0,zs=0;
                    for(let r=0;r<storeys.count;r++){
                        if(panel.storeys&&!panel.storeys.includes(r)&&!panel.storeys.includes(r-storeys.count))continue;
                        if(!((panel.lit_fill||panel.lit_shapes)&&hash(W.key,b,r,k,art.seed)<panel.lit))continue;
                        const za=storeys.base+r*storeys.height+panel.at,zb=za+(panel.height??storeys.height-panel.at);lit++;zs+=(za+zb)/2;
                    }
                    if(!lit)continue;
                    const half=Math.min(panel.width,only===null?W.bay:Infinity)/2,[ax,ay,nx,ny]=onWall(W,mid-half),[bx,by,mx,my]=onWall(W,mid+half),o=1.5;
                    const outline=[[ax+nx*o,ay+ny*o],[bx+mx*o,by+my*o]],width=1;
                    out.push({outline,open:true,width,bounds:[Math.min(outline[0][0],outline[1][0])-width/2,Math.min(outline[0][1],outline[1][1])-width/2,Math.max(outline[0][0],outline[1][0])+width/2,Math.max(outline[0][1],outline[1][1])+width/2],
                        color:hex(emits.color)??hex(panel.lit_fill)??'#ffffff',strength:emits.strength*burnCast(emits.burn)*lit,reach:emits.reach,height:emits.height+z0+zs/lit,...(emits.reflect>0?{reflect:emits.reflect}:{})});
                }
            }
        }
    }
    return out;
}

/**
 * The collision shape that fits a drawing: `bounds` is circle, box, capsule or hull. It reads only the
 * drawing's solid steps, at rest, once. Returns a collision_shape packet for the physics body.
 */
export function fitBounds(steps,bounds,{values={}}={}){
    if(!BOUNDS.includes(bounds))throw new TypeError(`Collision bounds are ${BOUNDS.join(', ')}`);
    const solid=drawingOutline(steps,{values}).filter(part=>part.solid),points=solid.flatMap(part=>part.points);
    if(!points.length)throw new TypeError('The drawing has no solid steps to fit bounds to');
    if(bounds!=='parts')return fit(points,bounds);
    // One box round each top-level step (a component's layer is one): a building and the lamps before it collide
    // as themselves, not as one box over the forecourt between them.
    const groups=new Map();for(const p of solid){if(!groups.has(p.part))groups.set(p.part,[]);groups.get(p.part).push(...p.points);}
    const boxes=[...groups.values()].map(pts=>fit(pts,'box')),edges=b=>b.shape_type==='box'?[b.local_position[0]-b.dimensions[0]/2,b.local_position[1]-b.dimensions[1]/2,b.local_position[0]+b.dimensions[0]/2,b.local_position[1]+b.dimensions[1]/2]:null;
    // (a box inside another, a floor's cornice round its walls, adds nothing)
    const within=(a,b)=>{const p=edges(a),q=edges(b);return p&&q&&p[0]>=q[0]-1e-9&&p[1]>=q[1]-1e-9&&p[2]<=q[2]+1e-9&&p[3]<=q[3]+1e-9;};
    const kept=boxes.filter((a,i)=>!boxes.some((b,j)=>j!==i&&within(a,b)&&(!within(b,a)||j<i)));
    return kept.length===1?kept[0]:{shape_type:'compound',children:kept};
}
/** A circle round everything the drawing paints, glows included: what the camera must see to draw it. */
export function drawingReach(steps,{values={}}={}){
    const points=drawingOutline(steps,{values}).flatMap(part=>part.points);
    if(!points.length)throw new TypeError('The drawing paints nothing');
    return fit(points,'circle');
}

/**
 * Draws one entity's look into `scene` at its render pose, or does nothing when it has none. The
 * drawing and its materials are read from `source` (the world's data source).
 */
export function drawLook(scene,entity,source,blend=1,{view=null,profiler=null}={}){
    const drawing_id=entity.assets?.drawing;if(!drawing_id)return false;
    const look=entity.get('look',{});if(look.visible===false)return false;
    const drawing=resource(source,drawing_id,'drawing'),pose=entity.getRenderState(blend);
    const [wx,wy]=entity.world_scale??[1,1],k=look.scale??1;
    view=entityLeaningView(view,entity,look);
    // Leaning toward the camera, a look stands in the plane of its base's elevation.
    if(view)scene.enter({matrix:view.plane(view.k(pose.elevation??0))});
    scene.draw(drawing.steps,{at:pose.position,rotation:pose.rotation,scale:[wx*k,wy*k],values:look.values??{},materials:lookMaterials(source,drawing_id,profiler)});
    if(view)scene.leave();
    return true;
}

/** A carried drawing occupies the plane of its interpolated attachment. */
export function carriedLookSolid(entity,source,blend,view){
    const look=entity.get('look',{}),pose=entity.getRenderState(blend);
    view=entityLeaningView(view,entity,look);
    const [wx,wy]=entity.world_scale??[1,1],scale=look.scale??1,z=pose.elevation??0;
    const drawing=resource(source,entity.assets.drawing,'drawing');
    return partSolid(drawing.steps,look.values??EMPTY,{at:pose.position,rotation:pose.rotation,scale:[wx*scale,wy*scale]},view,z,z,view.camera,look.depth??0);
}
/**
 * The steps of an entity's components, placed in the entity's own space, as one drawing: each layer a
 * group at its component's `at` and `rotation`. `solid_only` keeps the solid layers (for collision
 * bounds). A component on a rig joint is placed at rest, on the entity's origin.
 */
export function componentSteps(components,source,{solid_only=false}={}){
    const out=[];
    for(const c of components)for(const layer of c.layers)if(!solid_only||layer.solid)out.push({shape:'group',x:c.at[0],y:c.at[1],rotation:c.rotation,steps:layerSteps(layer,source)});
    return out;
}
/**
 * Draws an entity's components, one scene per visible layer, lowest first: [{height, depth, layer, component,
 * packets}]; `depth` is the height its packets sort by (its component's base when it draws whole).
 * Heights are z in the world. A component off a joint stands on the entity's base (its elevation); one on a joint stands on the joint, placed by `joints(name)` ({position, rotation, scale,
 * height, pitch} in the world), when it gives one. Either way a layer's `height` counts up from there. A
 * joint's pitch tips its bone out of the ground plane, so from above the component is shortened along
 * the bone by the pitch's cosine, and its `at` rises with the bone. Layers draw by their height in the
 * world, then layer number, then component order, so taller parts cover lower ones. Leaning toward the
 * camera, parts at one height draw farthest from the camera first, and a component set on the entity above
 * its base (a bottle on a tray) draws whole from that base, so a near bottle covers the foot of a far one.
 */
export function drawComponents(entity,source,blend=1,{joints=()=>null,meshes=null,view=null,mirror=null,pictures=false,screen=null,shines=false,covers=null,faces=false,time=0,weather=null,glass=null,profiler=null}={}){
    if(!Number.isFinite(time))throw new TypeError('time is the seconds of play a pulsing layer follows');
    if(view!==null&&!(view instanceof heightView))throw new TypeError('A height view is a heightView or null');
    if(mirror!==null&&!(Number.isFinite(mirror)&&mirror>=0))throw new TypeError('A mirror is how far a reflection falls per unit of height, 0 or more');
    if(meshes!==null&&typeof meshes!=='function')throw new TypeError('meshes is name => the world points of the entity\'s live mesh of that name (a cloth), or null');
    // A reflection: each part where it falls, in the plane of its depth below the floor (k(-z)) and `mirror` × its height down the world's y.
    const below=mirror!==null?view:null;if(mirror!==null)view=null;
    const components=entity.get('components')??[];if(!components.length)return [];
    const look=entity.get('look',{});if(look.visible===false)return [];
    view=entityLeaningView(view,entity,look);
    const pose=entity.getRenderState(blend),scale=look.scale??1,[wx,wy,wz]=entity.world_scale??[1,1,1],values=look.values??{},elevation=pose.elevation??0,parts=[];
    // the weather's covers (snow, puddles) in their drawing steps: over covered materials, and over walled parts' tops
    const amounts=weather?coverAmounts(weather.cover):null,laid=amounts&&mirror===null?{amounts,cover:coverResolver(source)}:null,tops=laid?weatherTops(weather.tops,amounts):null;
    // A thing with no bones and no live mesh draws the same parts while nothing they are drawn from has changed (where
    // it stands, its look, the view and the screen, the night and the weather): those are kept. A pulsing layer's are
    // kept at full strength and dimmed each frame (`pulsed`), so one blinking window does not draw its whole building anew.
    const kept=mirror===null&&steady(components,source,true)?keptParts(entity,components,source,look,pose,view,screen,pictures,shines,covers===null?null:`${covers}${faces?'f':''}`,amounts,weather?.tops):null;
    if(kept?.parts)return wetted(pulsed(kept.parts,time),glass,time,shines);
    for(const {component:c,layer,order} of listLayers(components)){
        if(layer.shown_when&&!shownNow(entity,layer.shown_when))continue;
        // A joint's world pose carries the rig's scale (a taller rig, a scaled entity) and its height; off a joint the entity's scale and the look's apply.
        const joint=c.joint?joints(c.joint):null,base=joint??{position:pose.position,rotation:pose.rotation},pitch=joint?.pitch??0,fore=Math.cos(pitch);
        const size=joint?.scale?[joint.scale[0]*scale,joint.scale[1]*scale]:[wx*scale,wy*scale],kx=joint?fore:wx*scale,ky=joint?1:wy*scale;
        const cos=Math.cos(base.rotation),sin=Math.sin(base.rotation),x=c.at[0]*kx,y=c.at[1]*ky;
        const ground=joint?(joint.height??elevation)+c.at[0]*Math.sin(pitch)*wz:elevation,z0=ground+layer.height*wz,z1=ground+(layer.height+layer.thickness)*wz;
        parts.push({c,layer,order,z0,z1,fore,rise:joint?Math.sin(pitch)*size[0]*wz:0,place:{at:[base.position[0]+x*cos-y*sin,base.position[1]+x*sin+y*cos],rotation:base.rotation+c.rotation,scale:size}});
    }
    // Leaning, a component off a joint that stands above the entity's base is a thing set on it (a bottle on a
    // tray): it draws whole, its layers in height order, and things on one base draw farthest from the camera
    // first, so a near one covers the foot of a far one, as from the eye above. Parts rising from the base (a
    // building's floors) and parts on joints keep drawing layer by layer, by height, so they sort with the world.
    // A flat part on a joint (a forearm, a torso seen from above) sorts by its top, the face the eye sees: a forearm
    // swinging past the chest goes under it, since the chest stands taller, though the forearm starts higher than the waist.
    const base=new Map();for(const p of parts)if(!p.c.joint)base.set(p.c,Math.min(base.get(p.c)??Infinity,p.z0));
    const whole=p=>view&&!p.c.joint&&base.get(p.c)>elevation;
    for(const p of parts){const w=whole(p);p.key=w?base.get(p.c):p.c.joint&&!p.layer.sides?p.z1:p.z0;p.far=view?-Math.hypot(p.place.at[0]-view.camera[0],p.place.at[1]-view.camera[1]):0;p.then=w?[p.order,p.z0,p.layer.layer]:[p.layer.layer,p.order,0];}
    parts.sort((a,b)=>a.key-b.key||a.far-b.far||a.then[0]-b.then[0]||a.then[1]-b.then[1]||a.then[2]-b.then[2]);
    // A figure on a rig (a person) is one body to the rest of the frame: every part on a joint fills the same outline,
    // round all of them from the lowest to the highest, so the frame asks once whether the person is behind a wall or
    // not, and the limbs keep their own height order among themselves (occlusionOrder never weighs a body against itself).
    let shell;
    const bodyShell=()=>shell!==undefined?shell:(shell=view?rigShell(parts,source,values,view,look.depth??0,entity.entity_id??entity):null);
    const drawn=parts.map(({c,layer,z0,z1,fore,rise,place,key})=>{
        // A tipped bone is drawn in the plane of its joint, but its far end is lower or higher: leaning toward
        // the camera, it slants on to where that end is drawn, so a hanging leg reaches its knee and its foot.
        const lean=view&&rise?boneLean(view,place,z1,rise):null;
        // what the screen cannot show at all is not drawn: a still part whose box, leaning from its base to its top, misses it
        if(screen?.bounds&&view&&!c.joint&&offScreen(layerSteps(layer,source),values,place,view,z0,z1,screen.bounds))return null;
        const own=layerSteps(layer,source),live=meshes&&own.some(step=>step?.mesh),authored=!live?own:
            profiler?profiler.measure('rendering.looks.meshes',()=>meshSteps(entity,own,place,fore,meshes)):meshSteps(entity,own,place,fore,meshes);
        const scene=new artScene(),steps=fore===1&&!lean?authored:live?foreshorten(authored,fore,lean??[0,0]):shortened(authored,fore,lean??[0,0]);
        // Leaning toward the camera: the walls from the layer's base to its top, then its shapes in the plane of its top.
        const library=layer.drawing??entity.template_id,materials=lookMaterials(source,library,profiler);
        // A layer with walls draws them at its base's depth and its top at its top's height, so wherever two
        // walls meet, every face goes under every top at that height and none stands taller than the other.
        // Among faces, the farthest from the camera goes first, so a near wall's face hides the end of one behind it.
        // A part drawn whole (a bottle on a tray) keeps its walls and top together at its base.
        // A still part says what it fills (its walls run by run, its top), so the frame puts whatever stands
        // between the eye and it after it, whatever their heights (occlusionOrder): a rail in front of a tall
        // wall starts under the wall's foot, yet covers it. (parts on joints keep their rig's order)
        const fills=view&&!c.joint&&!lean&&(!layer.slope||look.solid_body===true)?{eye:view.camera,bias:look.depth??0}:null;
        // A rigid thing in parts (`look.solid_body`: a car) fills, layer by layer, one eight-sided outline round all of
        // that layer's shapes, its walls and top together, and its layers are one body: weighed only against the rest
        // of the frame, never against each other, they keep their own height order.
        const rigid=fills&&look.solid_body===true;
        let sides=[],top=key;
        const low=layer.cover===true&&!(z1>covers);
        // (what a tilted top fills: from its own height, which orders it in its body, up to its high edge)
        const span=()=>{if(!layer.slope)return [z0,z1];const heights=slopeHeights(steps,values,place,z1,layer.slope,layer.thickness>0?(z1-z0)/layer.thickness:1);return [z0,Math.max(z1,...heights)];};
        let cover=null,solid=null,whole_solid=null,lit_faces=null;const panes=layer.facade?[]:null;
        const project=()=>{
            if(view&&layer.sides&&z1>z0){sides=drawSides(steps,place,values,sidesPaint(layer.sides,values,materials),view,z0,z1,{...layer.sides,facade:layer.facade,panes,scale:layer.thickness>0?(z1-z0)/layer.thickness:1,screen,shines,slope:layer.slope??null,solid:rigid?(solid??=bodySolid(steps,values,place,view,...span(),fills,entity.entity_id??entity)):fills});if(whole({c}))for(const packet of sides)packet.depth=0;else top=key+z1-z0;}
            // with `covers` (a height), a walled part whose top stands over it gives its silhouette too: where the night comes back over the light on the ground
            // (one marked `cover: true` gives it however low it stands, as a veil: only over glowing ground under it, a car on a lit stop bar)
            // (a tilted top with no walls, a house's roof, holds the night only when it says `cover: true`: its own outline)
            const roof=!!layer.slope&&!layer.sides&&layer.cover===true;
            if(covers!==null&&view&&(layer.sides||roof)&&layer.cover!==false&&(z1>covers||low)&&!c.joint&&!lean){
                const mask=()=>roof?slopeCover(steps,values,place,view,z1,layer.slope,layer.thickness>0?(z1-z0)/layer.thickness:1):coverOf(steps,place,values,layer.sides.follow??'shapes',view,z0,z1);
                cover=profiler?profiler.measure('rendering.looks.effects',mask):mask();
                // with `faces`, the faces the camera sees too, each with the way it faces, so the night can light those a lamp faces
                if(faces&&cover&&!low&&layer.sides)lit_faces=faceQuads(steps,place,values,layer.sides.follow??'shapes',view,z0,z1);
            }
            if(rigid){solid??=bodySolid(steps,values,place,view,...span(),fills,entity.entity_id??entity);whole_solid=cover?solid:null;return;}
            solid=view&&!layer.slope?(c.joint
                ? bodyShell()
                : partSolid(steps,values,place,view,z1,z1,fills.eye,fills.bias)):null;
            whole_solid=cover&&fills?partSolid(steps,values,place,view,z0,z1,fills.eye,fills.bias):null;
        };
        if(view){
            if(profiler)profiler.measure('rendering.looks.projection',project);else project();
        }
        if(mirror!==null&&layer.sides&&z1>z0)sides=mirrorSides(steps,place,values,sidesPaint(layer.sides,values,materials),mirror,z0,z1,below);
        // A still layer (not on a tipped bone) is the same art wherever it stands: with `pictures` it is drawn once
        // into a picture, keyed by its steps and look, and stamped each frame under its place and its plane.
        // (with `shines`, a layer with glowing steps is drawn each frame, so they are found among its packets)
        if(layer.pulse&&!kept){
            const pulse=()=>{const k=pulseAt(layer.pulse,time);for(const packet of sides)packet.opacity=(packet.opacity??1)*k;scene.enter({},{opacity:k});};
            if(profiler)profiler.measure('rendering.looks.effects',pulse);else pulse();
        }
        // a sloped layer's top (an awning) is drawn in its own tilted plane, fitted through three corners of its box
        const up_scale=layer.thickness>0?(z1-z0)/layer.thickness:1,tilt=view&&layer.slope?slopePlane(steps,values,place,view,z1,layer.slope,up_scale):null;
        // a wide one (a house's roof) seen aslant narrows as it falls, which no one matrix draws: its outlines go point by point
        const aslant=tilt?slopeSkew(steps,values,place,view,z1,layer.slope,up_scale,tilt)>SKEW:false;
        // snow on a walled part's top (a roof, a ledge, a kerb): its outline in the plane of its top, under each stage
        let on_top=[];
        if(tops&&layer.sides&&z1>z0&&!c.joint&&!lean){
            const overlay=()=>topCover(steps,values,layer.sides.follow??'shapes',place,tilt??(view?view.plane(view.k(z1)):null),tops,laid,z1);
            on_top=profiler?profiler.measure('rendering.looks.effects',overlay):overlay();
        }
        if(pictures&&layer.stamp!==false&&!aslant&&!live&&!layer.pulse&&!layer.drift&&mirror===null&&fore===1&&!lean&&!(shines&&glowing(steps,materials,values))){
            // The cached builder can run later in the backend. Never capture a frame's profiler there.
            const paint=profiler?lookMaterials(source,library,null):materials;
            const art=profiler?profiler.measure('rendering.looks.artwork',()=>stillArt(steps,values,paint,place.rotation,laid&&covered(steps,materials,values)?laid:null))
                :stillArt(steps,values,materials,place.rotation,laid&&covered(steps,materials,values)?laid:null);
            if(art){const m=placeMatrix(place),matrix=view?compose(tilt??view.plane(view.k(z1)),m):m;
                return {height:z0,peak:z1,depth:key,top,layer:layer.layer,component:c.name,sides,cover,cover_low:!!(cover&&low),faces:lit_faces,cover_solid:whole_solid,solid,...(panes?.length?{panes}:{}),packets:[],tops:on_top,picture:{key:art.key,bounds:art.bounds,matrix,build:art.build}};}
        }
        // A top drawn as shapes (too big for a picture: a floor, a lawn) is the same art wherever the camera stands, only
        // scaled in the plane of its top: its shapes are kept while it holds still, and only that plane is laid over them.
        if(mirror===null&&!tilt&&!live&&!layer.pulse&&!layer.drift&&fore===1&&!lean){
            const art=()=>keptTop(entity,layer,steps,place,values,materials,library,shines,laid);
            const own=profiler?profiler.measure('rendering.looks.artwork',art):art();
            const plane=view?view.plane(view.k(z1)):null;
            // with pictures, a big busy one (a block's ground, a roof) is stamped as tiles where the screen shows it, as the classic baked its ground
            // (one with glowing steps too: what nothing plain lies over is drawn live on its tiles, and all that glows is cut out of the night)
            const lights=shines&&glowing(steps,materials,values),ground=pictures&&plane?(lights?litFloorOf:plainFloorOf)(own,TOPS.get(entity).get(layer)):null;
            if(ground)return {height:z0,peak:z1,depth:key,top,layer:layer.layer,component:c.name,sides,cover,cover_low:!!(cover&&low),faces:lit_faces,cover_solid:whole_solid,solid,...(panes?.length?{panes}:{}),packets:throughPlane(ground.packets,plane),shines:throughPlane(ground.shines,plane),tops:on_top,floor:{...ground.floor,matrix:plane,k:view.k(z1)}};
            const joined=joinedArt(own);
            return {height:z0,peak:z1,depth:key,top,layer:layer.layer,component:c.name,sides,cover,cover_low:!!(cover&&low),faces:lit_faces,cover_solid:whole_solid,solid,...(panes?.length?{panes}:{}),packets:throughPlane(joined.packets,plane),shines:throughPlane(joined.shines,plane),tops:on_top};
        }
        if(view)scene.enter({matrix:tilt??view.plane(view.k(z1))});
        else if(mirror!==null)scene.enter({matrix:fallen(below,mirror,z1)});
        scene.mark_shines=shines;scene.weather=laid;
        if(profiler)profiler.measure('rendering.looks.artwork',()=>scene.draw(steps,{...place,values,materials}));
        else scene.draw(steps,{...place,values,materials});
        if(view||mirror!==null)scene.leave();
        if(layer.pulse&&!kept)scene.leave();
        const packets=scene.finish();
        return {height:z0,peak:z1,depth:key,top,layer:layer.layer,component:c.name,sides,cover,cover_low:!!(cover&&low),faces:lit_faces,cover_solid:whole_solid,solid,...(panes?.length?{panes}:{}),packets:aslant?slopeOutlines(packets,tilt,place,view,z1,layer.slope,up_scale):packets,tops:on_top,...(kept&&layer.pulse?{pulse:layer.pulse}:{}),...(layer.drift?{drift:driftOf(layer.drift,place,view?view.k(z1):1)}:{})};
    }).filter(Boolean);
    if(!kept)return wetted(drawn.some(p=>p.drift)?pulsed(drawn,time):drawn,glass,time,shines);
    kept.keep(drawn);return wetted(pulsed(drawn,time),glass,time,shines);
}
// The parts with the rain on their windows (drops.mjs): what a facade's panels with `drops` wear now, over their walls. The
// walls themselves are kept as they were; only the drops are made anew. `glass`: {left: {state: 0..1}, falling: {state: amount}}.
function wetted(parts,glass,time,shines){
    if(!glass||!parts.some(p=>p.panes))return parts;
    return parts.map(part=>{
        if(!part.panes)return part;const more=[];
        for(const {drops,x,y,w,h,on,px,seed,depth,solid} of part.panes){
            const wet=glass.left?.[drops.state]??0,falling=glass.falling?.[drops.state]??0;if(!(wet>0||falling>0))continue;
            const shapes=dropShapes(w,h,drops,{wet:Math.max(wet,Math.min(1,falling)*.5),falling,time,seed,at:[x,y],px}),scene=new artScene();
            for(const kind of ['trail','fill','shade','glint']){const path=[];for(const points of shapes[kind]){points.forEach(([px,py],i)=>{const [X,Y]=on(x+px,y+py);path.push([i?'line':'move',X,Y]);});path.push(['close']);}if(path.length)scene.fill(path,drops[kind]);}
            for(const packet of scene.finish()){more.push({...packet,depth,solid});if(shines)more.push({...packet,depth,solid,shine:true});}
        }
        return more.length?{...part,sides:[...part.sides,...more]}:part;
    });
}
// ----- Kept parts ------------------------------------------------------------------------------------
// Whether a thing's parts can be kept between frames: none on a bone, none pulsing, none with a live mesh (a cloth).
// `pulses` true lets a pulse by, for a caller that dims the kept parts itself.
const STEADY=[new WeakMap(),new WeakMap()];
function steady(components,source,pulses=false){
    const known=STEADY[pulses?1:0];let v=known.get(components);if(v!==undefined)return v;
    v=components.every(c=>!c.joint&&c.layers.every(layer=>(pulses||!(layer.pulse||layer.drift))&&!layerSteps(layer,source).some(step=>step?.mesh)));
    known.set(components,v);return v;
}
// A layer's drift as drawn: how far it slides in the plane of its top, turned and sized as the thing stands.
function driftOf({by:[x,y],period},{rotation,scale:[sx,sy]},k){const c=Math.cos(rotation),s=Math.sin(rotation),dx=x*sx,dy=y*sy;return {period,by:[(dx*c-dy*s)*k,(dx*s+dy*c)*k]};}
// Kept parts as they stand at `time`: a pulsing layer's walls and shapes at its strength now, a drifting one's as far
// along its slide as it has come, the rest as they are.
function pulsed(parts,time){
    if(!parts.some(p=>p.pulse||p.drift))return parts;
    return parts.map(part=>{
        if(part.drift){const {by,period}=part.drift,u=((time/period)%1+1)%1;part={...part,packets:throughPlane(part.packets,[1,0,0,1,by[0]*u,by[1]*u])};}
        if(!part.pulse)return part;
        const k=pulseAt(part.pulse,time),dim=p=>({...p,opacity:(p.opacity??1)*k});
        return {...part,sides:part.sides.map(dim),packets:part.packets.map(dim)};
    });
}
// A thing's parts as last drawn, with what they were drawn from: `parts` while that is unchanged, else `keep(parts)`
// stores the new ones. A part's drawing named from the library is checked by identity too (an edited drawing redraws).
// Only the things drawn most lately are kept (KEEP_THINGS of them), so a long walk through a city holds no more than a screenful or two.
const KEEP_THINGS=256;
class keptThings{
    #map=new Map();
    get(entity){const v=this.#map.get(entity);if(v!==undefined){this.#map.delete(entity);this.#map.set(entity,v);}return v;}
    set(entity,v){this.#map.delete(entity);this.#map.set(entity,v);if(this.#map.size>KEEP_THINGS)this.#map.delete(this.#map.keys().next().value);return this;}
}
const KEPT_PARTS=new keptThings();
function keptParts(entity,components,source,look,pose,view,screen,pictures,shines,covers,amounts,tops){
    const b=screen?.bounds,shown=[];
    for(const c of components)for(const layer of c.layers)if(layer.shown_when)shown.push(shownNow(entity,layer.shown_when)?1:0);
    const key=[pose.position[0],pose.position[1],pose.rotation,pose.elevation??0,...(entity.world_scale??[1,1,1]),JSON.stringify(look),
        view?view.camera[0]:'',view?view.camera[1]:'',view?.eye??'',view?.lean??'',b?b.left:'',b?b.top:'',b?b.right:'',b?b.bottom:'',screen?.zoom??'',
        pictures?1:0,shines?1:0,covers??'',amounts?coverKey(amounts):'',tops?JSON.stringify(tops):'',shown.join('')].join('|');
    const steps=[];for(const c of components)for(const layer of c.layers)steps.push(layerSteps(layer,source));
    const last=KEPT_PARTS.get(entity);
    if(last&&last.key===key&&last.components===components&&last.steps.length===steps.length&&last.steps.every((s,i)=>s===steps[i])){if(!last.settled){last.parts.forEach(settle);last.settled=true;}return {parts:last.parts};}
    return {parts:null,keep:parts=>KEPT_PARTS.set(entity,{key,components,steps,parts})};
}
// Parts asked for a second time unchanged are holding still: their outlines are kept as they are, so the frame neither
// checks nor copies them again and the backend can keep their paths. (Not the first time: a walk makes new ones each frame.)
function settle(part){
    for(const list of [part.sides,part.packets,part.tops])for(const packet of list)if(packet.type==='shape'&&packet.geometry?.type==='path')packet.geometry=retainPath(packet.geometry);
}
// ----- Stamped bodies --------------------------------------------------------------------------------
// Whether a rigid body's look can be stamped whole: steady (no bone, pulse or live mesh) and no dressed facade (which follows the screen).
const STAMPABLE=new WeakMap();
function stampable(components,source){
    let v=STAMPABLE.get(components);if(v!==undefined)return v;
    v=steady(components,source)&&components.every(c=>c.layers.every(layer=>!layer.facade));
    STAMPABLE.set(components,v);return v;
}
/**
 * A rigid body's (`look.solid_body`: a car) fingerprint for a stamp of its whole look: all that its parts are drawn
 * from but the camera and the screen (where it stands, its scale, its look, the height view's eye and lean, the
 * night, the weather, which conditional layers show), with `components` and `steps` to check by identity.
 * With translate, position is handled by the projection error test.
 * Null when it cannot be stamped whole: not a solid body, hidden, on a bone, pulsing, a live mesh or a dressed facade.
 */
export function bodyFingerprint(entity,source,blend,{eye,lean,shines=false,covers=null,weather=null,translate=false}={}){
    const look=entity.get('look',{});if(look.solid_body!==true||look.visible===false)return null;
    const components=entity.get('components')??[];if(!components.length||!stampable(components,source))return null;
    const pose=entity.getRenderState(blend),shown=[],steps=[];
    for(const c of components)for(const layer of c.layers){steps.push(layerSteps(layer,source));if(layer.shown_when)shown.push(shownNow(entity,layer.shown_when)?1:0);}
    const amounts=weather?coverAmounts(weather.cover):null;
    const key=[translate?'':pose.position[0],translate?'':pose.position[1],pose.rotation,pose.elevation??0,...(entity.world_scale??[1,1,1]),JSON.stringify(look),eye,lean,
        shines?1:0,covers??'',amounts?coverKey(amounts):'',weather?.tops?JSON.stringify(weather.tops):'',shown.join('')].join('|');
    return {key,components,steps};
}
/**
 * A rigid body's drawn parts (drawComponents with a view and no pictures) laid out as one stamp: its packets in the
 * order the frame would give them (a rigid body's pieces go up from their bases, then by depth, then as drawn), the
 * entries that go over the night (covers, shines) with their depths, one solid round all of it (an eight-sided outline
 * round every layer's, from the lowest base to the highest top) and the box all of it covers. Null when the parts
 * are not all one rigid body's (a piece with no rigid solid, a picture, a blend that needs what is under it).
 */
export function bodyStamp(parts){
    const items=[],over=[];let seq=0;
    for(const part of parts){
        if(part.picture)return null;
        if(part.cover)over.push({packet:part.cover,over:part.cover_low?'veil':'cover',height:part.peak,depth:part.depth});
        for(const packet of part.sides){if(packet.shine){over.push({packet,over:'shine',depth:part.depth+packet.depth});continue;}items.push({packet,depth:part.depth+packet.depth,solid:packet.solid,seq:seq++});}
        for(const packet of part.packets){items.push({packet,depth:part.top,solid:part.solid,seq:seq++});if(packet.shine)over.push({packet,over:'shine',depth:part.top});}
        for(const packet of part.shines??[])over.push({packet,over:'shine',depth:part.top});
        for(const packet of part.tops??[])items.push({packet,depth:part.top,solid:part.solid,seq:seq++});
    }
    if(!items.length||items.some(({packet,solid})=>!solid?.rigid||(packet.blend??'normal')!=='normal'||packet.type!=='shape'))return null;
    items.sort((a,b)=>(a.solid.z0-b.solid.z0)||(a.depth-b.depth)||(a.seq-b.seq));
    const solids=[...new Set(items.map(i=>i.solid))],box=[Infinity,Infinity,-Infinity,-Infinity];
    for(const s of solids){box[0]=Math.min(box[0],s.box[0]);box[1]=Math.min(box[1],s.box[1]);box[2]=Math.max(box[2],s.box[2]);box[3]=Math.max(box[3],s.box[3]);}
    const z0=Math.min(...solids.map(s=>s.z0)),z1=Math.max(...solids.map(s=>s.z1));
    const solid={hulls:[octagon(solids.flatMap(s=>s.hulls))],z0,z1,box,eye:solids[0].eye,bias:solids[0].bias,world:true,body:solids[0].body,rigid:true};
    // the box every packet covers, its stroke round it (a packet named by geometry id has no geometry here: the solid's box, grown)
    const bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(const {packet} of items){
        const g=packet.geometry,local=g?pathBounds(flattenGeometry(g,1),(packet.material?.stroke!=null?(packet.material.stroke_width??1):0)+1):null;
        if(!local){if(g)continue;bounds[0]=Math.min(bounds[0],box[0]-12);bounds[1]=Math.min(bounds[1],box[1]-12);bounds[2]=Math.max(bounds[2],box[2]+12);bounds[3]=Math.max(bounds[3],box[3]+12);continue;}
        const m=packet.matrix??[1,0,0,1,0,0];
        for(const [x,y] of [[local[0],local[1]],[local[2],local[1]],[local[2],local[3]],[local[0],local[3]]]){const X=m[0]*x+m[2]*y+m[4],Y=m[1]*x+m[3]*y+m[5];if(X<bounds[0])bounds[0]=X;if(X>bounds[2])bounds[2]=X;if(Y<bounds[1])bounds[1]=Y;if(Y>bounds[3])bounds[3]=Y;}
    }
    if(!(bounds[2]>bounds[0]&&bounds[3]>bounds[1]))return null;
    return {packets:items.map(i=>i.packet),depth:Math.min(...items.map(i=>i.depth)),over,solid,bounds:[Math.floor(bounds[0]),Math.floor(bounds[1]),Math.ceil(bounds[2])-Math.floor(bounds[0]),Math.ceil(bounds[3])-Math.floor(bounds[1])],z0,z1};
}
// ----- Floor tiles -----------------------------------------------------------------------------------
/** The side of a floor tile, in world units, and the most pixels a world unit a tile is painted at: one, so a tile holds about a megabyte. */
export const FLOOR_TILE=512,FLOOR_DENSITY=1;
const FLOOR_BUSY=6;   // a floor of fewer shapes than this (a plain lot) is cheaper drawn than stamped
const FLOORS=new WeakMap();
// A big top's kept shapes as a floor to stamp in tiles: a key for these shapes, by all they are
// drawn from (another when a step of rain is laid on them; the same on coming back to a map, whose tiles may still be kept), the box
// they cover and the `slot` they fill: one object per thing's layer, the same however often its shapes are drawn anew, so the
// renderer can let go of the tiles of the shapes before (rain wets a city's ground in COVER_STEPS steps, each a whole new ground).
// Null for a few shapes, or any but plain shapes in the normal blend (a picture's blends would have nothing under them).
function floorOf(packets,{key,steps,library,slot}){
    if(FLOORS.has(packets))return FLOORS.get(packets);
    let out=null;
    if(packets.length>=FLOOR_BUSY&&packets.every(p=>p.type==='shape'&&p.geometry&&(p.blend??'normal')==='normal'&&!p.clips?.length)){
        const box=[Infinity,Infinity,-Infinity,-Infinity],boxes=[];
        for(const packet of packets){
            const own=packetBox(packet);boxes.push(own);if(!own)continue;
            box[0]=Math.min(box[0],own[0]);box[1]=Math.min(box[1],own[1]);box[2]=Math.max(box[2],own[2]);box[3]=Math.max(box[3],own[3]);
        }
        if(box[2]>box[0]&&box[3]>box[1])out={key:`floor:${floorId(steps,`${library}|${key}`)}`,box,packets,slot,boxes,painted:new Map()};
    }
    FLOORS.set(packets,out);return out;
}
// The box a shape paints in, in its packet's parent frame, its stroke and a unit round it; null when it paints nothing.
// `corners`: how many stroke widths a sharp corner may reach.
function packetBox(packet,corners=1){
    const local=pathBounds(flattenGeometry(packet.geometry,1),(packet.material?.stroke!=null?(packet.material.stroke_width??1)*corners:0)+1);if(!local)return null;
    const m=packet.matrix??[1,0,0,1,0,0],own=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,y] of [[local[0],local[1]],[local[2],local[1]],[local[2],local[3]],[local[0],local[3]]]){const X=m[0]*x+m[2]*y+m[4],Y=m[1]*x+m[3]*y+m[5];if(X<own[0])own[0]=X;if(X>own[2])own[2]=X;if(Y<own[1])own[1]=Y;if(Y>own[3])own[3]=Y;}
    return own;
}
const NONE=Object.freeze([]);
function plainFloorOf(packets,top){const floor=floorOf(packets,top);return floor&&{floor,packets:NONE,shines:NONE};}
const LIT_FLOORS=new WeakMap(),ANYWHERE=Object.freeze([-Infinity,-Infinity,Infinity,Infinity]);
/**
 * A big floor with glowing steps (a hotel's lit forecourt and its lawns) at night: {floor, packets, shines}, once per list.
 * `floor` is its tiles; `packets` its glowing shapes, sharp at any zoom, drawn over the tiles; `shines` what all that glows
 * cuts out of the night. A glowing shape something plain lies over later stays in the tiles, so the order they
 * are drawn in never shows a difference. Null when what is left is no floor (floorOf), or is small enough to be a
 * thing rather than a ground: that is drawn as its shapes, sharp, as before.
 */
function litFloorOf(packets,top){
    if(LIT_FLOORS.has(packets))return LIT_FLOORS.get(packets);
    const live=[],tiled=[],boxes=[];
    for(let i=packets.length-1;i>=0;i--){   // (from the last drawn, so what lies over a shape is known when it is reached)
        const packet=packets[i],soft=packet.material?.blur||packet.material?.shadow;
        const box=packet.type==='shape'&&packet.geometry&&!soft?packetBox(packet,MITER_LIMIT/2):ANYWHERE;
        if(packet.shine&&!(box&&boxes.some(b=>b[0]<box[2]&&b[2]>box[0]&&b[1]<box[3]&&b[3]>box[1]))){live.push(packet);continue;}
        const {shine,...plain}=packet;tiled.push(plain);if(box)boxes.push(box);
    }
    const floor=floorOf(tiled.reverse(),top),wide=floor&&(floor.box[2]-floor.box[0])*(floor.box[3]-floor.box[1])>STILL_AREA;
    const out=wide?{floor,packets:joinedArt(live.reverse()).packets,shines:joinedShines(packets)}:null;
    LIT_FLOORS.set(packets,out);return out;
}
function floorId(steps,place){
    let id=STEPS_ID.get(steps);if(id===undefined)STEPS_ID.set(steps,id=contentKey(steps));
    return `${id}-${contentKey(place)}`;
}
// Whether any of a floor's shapes paints inside a tile, found once per tile: a pavement that runs round a block has
// nothing in the middle, and an empty tile would hold as much memory as a full one. Unsure (a blur) counts as painted.
function paintsTile({packets,boxes,painted},cell,[x,y,w,h]){
    let found=painted.get(cell);if(found!==undefined)return found;
    const r=x+w,b=y+h;
    found=packets.some((packet,i)=>{
        const own=boxes[i];if(!own||own[0]>r||own[2]<x||own[1]>b||own[3]<y)return false;
        const {fill,stroke,stroke_width=1,blur,shadow}=packet.material??{};if(!packet.material||blur||shadow)return true;
        const m=packet.matrix??[1,0,0,1,0,0],scale=Math.max(Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3]));
        // (a sharp corner's stroke reaches up to MITER_LIMIT half widths past its point)
        const pad=1+(stroke!=null?stroke_width*scale*MITER_LIMIT/2:0);
        const paths=flattenGeometry(packet.geometry,1).map(({points,closed})=>{const out=[];for(let k=0;k<points.length;k+=2)out.push(m[0]*points[k]+m[2]*points[k+1]+m[4],m[1]*points[k]+m[3]*points[k+1]+m[5]);return {points:out,closed};});
        return pathsTouch(paths,[x-pad,y-pad,r+pad,b+pad],{filled:fill!==null,rule:packet.geometry.fill_rule});
    });
    painted.set(cell,found);return found;
}
/**
 * The shapes of a floor that can paint inside `bounds` [x, y, w, h], in order: all a tile needs drawn. A lawn of
 * thousands of blades has a few hundred in a tile. Unsure (a blur, a shadow) counts as painting.
 */
export function tileShapes({packets,boxes},[x,y,w,h]){
    return packets.filter((packet,i)=>{
        const own=boxes[i];if(!own)return false;
        const {stroke,stroke_width=1,blur,shadow}=packet.material??{};if(!packet.material||blur||shadow)return true;
        const m=packet.matrix??[1,0,0,1,0,0],pad=1+(stroke!=null?stroke_width*Math.max(Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3]))*MITER_LIMIT/2:0);
        return own[0]-pad<=x+w&&own[2]+pad>=x&&own[1]-pad<=y+h&&own[3]+pad>=y;
    });
}
/**
 * The tiles of a floor (a part's `floor`: its shapes, the box they cover, the plane of its top and that plane's scale `k`)
 * that the screen's world `bounds` {left, top, right, bottom} show, each grown by `margin` world units: [{key, bounds}],
 * a tile being the FLOOR_TILE square of the world's grid it stands in and a unit round it, cut to the floor's box. A tile
 * none of its shapes paints is left out.
 */
export function floorTiles(floor,bounds,camera,margin=0,size=FLOOR_TILE){
    // the screen's box, taken back from the plane of the floor's top to the floor's own units: p = c + (q - c) / k
    const [cx,cy]=camera,k=floor.k,l=cx+(bounds.left-cx)/k-margin,t=cy+(bounds.top-cy)/k-margin,r=cx+(bounds.right-cx)/k+margin,b=cy+(bounds.bottom-cy)/k+margin;
    const [x0,y0,x1,y1]=floor.box,out=[];
    const i0=Math.floor(Math.max(l,x0)/size),i1=Math.floor(Math.min(r,x1)/size),j0=Math.floor(Math.max(t,y0)/size),j1=Math.floor(Math.min(b,y1)/size);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        // (a world unit past each side: neighbours overlap, so no hairline shows where two tiles' smoothed edges meet)
        const a=Math.max(x0,i*size-1),c=Math.max(y0,j*size-1),w=Math.min(x1,(i+1)*size+1)-a,h=Math.min(y1,(j+1)*size+1)-c;
        if(!(w>0&&h>0))continue;
        const cell=`${size}:${i},${j}`,bounds=[a,c,w,h];
        if(paintsTile(floor,cell,bounds))out.push({key:`${floor.key}:${cell}`,cell,bounds});
    }
    return out;
}
// One layer's top shapes, drawn where the thing stands and kept while it stands there (its place, look values, the night's shines and the weather unchanged).
const TOPS=new keptThings();
function keptTop(entity,layer,steps,place,values,materials,library,shines,laid){
    const [sx,sy]=typeof place.scale==='number'?[place.scale,place.scale]:place.scale;
    const key=`${place.at[0]}|${place.at[1]}|${place.rotation}|${sx}|${sy}|${JSON.stringify(values)}|${shines?1:0}|${laid?coverKey(laid.amounts):''}`;
    let byLayer=TOPS.get(entity);if(!byLayer)TOPS.set(entity,byLayer=new WeakMap());
    const last=byLayer.get(layer);if(last&&last.key===key&&last.steps===steps&&last.library===library)return last.packets;
    const scene=new artScene();scene.mark_shines=shines;scene.weather=laid;
    const packets=scene.draw(steps,{...place,values,materials}).finish();
    byLayer.set(layer,{key,steps,library,packets,slot:last?.slot??{}});return packets;
}
/**
 * The matrix that draws a sloped layer's top (world to drawn): its height is z1 plus slope[0] per unit across its own
 * x and slope[1] per unit down its own y (times the vertical scale `vs`), fitted through three corners of its box.
 */
function slopePlane(steps,values,place,view,z1,[gx,gy],vs){
    const box=localBox(steps,values);if(!box)return view.plane(view.k(z1));
    const m=placeMatrix(place),[l,t,r,b]=box,[sx,sy]=typeof place.scale==='number'?[place.scale,place.scale]:place.scale;
    const world=([x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]],corners=[[l,t],[r,t],[l,b]];
    const W=corners.map(world),S=corners.map(([x,y],i)=>view.at(W[i][0],W[i][1],z1+(gx*x*sx+gy*y*sy)*vs));
    // the affine map taking W to S: solve for [a, b, c, d, e, f] with x' = a x + c y + e, y' = b x + d y + f
    const [p,q,u]=W,det=(q[0]-p[0])*(u[1]-p[1])-(u[0]-p[0])*(q[1]-p[1]);if(Math.abs(det)<1e-12)return view.plane(view.k(z1));
    const solve=k=>{const dq=S[1][k]-S[0][k],du=S[2][k]-S[0][k],A=(dq*(u[1]-p[1])-du*(q[1]-p[1]))/det,C=(du*(q[0]-p[0])-dq*(u[0]-p[0]))/det;return [A,C,S[0][k]-A*p[0]-C*p[1]];};
    const [a,c,e]=solve(0),[bb,d,f]=solve(1);return [a,bb,c,d,e,f];
}
// The heights of a sloped top at its box's four corners.
function slopeHeights(steps,values,{scale},z1,[gx,gy],vs){
    const box=localBox(steps,values);if(!box)return [z1];const [l,t,r,b]=box,[sx,sy]=typeof scale==='number'?[scale,scale]:scale;
    return [[l,t],[r,t],[l,b],[r,b]].map(([x,y])=>z1+(gx*x*sx+gy*y*sy)*vs);
}
// Where each world point of a sloped top is drawn, at its own height.
function slopePoint({at,rotation,scale},view,z1,[gx,gy],vs){
    const c=Math.cos(rotation),s=Math.sin(rotation);
    return ([x,y])=>{const dx=x-at[0],dy=y-at[1];return view.at(x,y,z1+(gx*(dx*c+dy*s)+gy*(dy*c-dx*s))*vs);};
}
// How far (world units, as drawn) a sloped top's one matrix misses its box's fourth corner, the one it is not fitted
// through; past SKEW it is drawn by its outlines (an awning misses by a hair and stays a stamped picture).
const SKEW=1.5;
function slopeSkew(steps,values,place,view,z1,slope,vs,tilt){
    const box=localBox(steps,values);if(!box)return 0;
    const w=apply(placeMatrix(place),[box[2],box[3]]),[x,y]=slopePoint(place,view,z1,slope,vs)(w),[u,v]=apply(tilt,w);return Math.hypot(x-u,y-v);
}
// A sloped top's own outline where it draws, as one fill: what it covers of the ground's light and of what glows under it.
function slopeCover(steps,values,place,view,z1,slope,vs,paint='#ffffff'){
    const at=slopePoint(place,view,z1,slope,vs),m=placeMatrix(place),path=[];
    for(const loop of sideLoops(steps,values,'shapes')){let ring=loop.map(p=>at(apply(m,p)));if(signedArea(ring)<0)ring=ring.reverse();ring.forEach(([x,y],i)=>path.push([i?'line':'move',x,y]));path.push(['close']);}
    if(!path.length)return null;
    const scene=new artScene();scene.fill(path,paint);return scene.finish()[0];
}
/** A sloped top's packets with every point of their outlines where it truly draws; patterns and strokes keep the plane's matrix. */
function slopeOutlines(packets,tilt,place,view,z1,slope,vs){
    const true_at=slopePoint(place,view,z1,slope,vs),to_world=inverse(tilt);
    return packets.map(packet=>{
        if(packet.geometry?.type!=='path')return packet;
        const back=inverse(packet.matrix),out=[],move=(x,y)=>apply(back,true_at(apply(to_world,apply(packet.matrix,[x,y]))));
        for(const c of packet.geometry.commands){
            if(c[0]==='rect'){const [,x,y,w,h]=c;out.push(['move',...move(x,y)],['line',...move(x+w,y)],['line',...move(x+w,y+h)],['line',...move(x,y+h)],['close']);}
            else if(c[0]==='ellipse')out.push([c[0],...move(c[1],c[2]),...c.slice(3)]);
            else{const moved=[c[0]];for(let i=1;i+1<c.length;i+=2)moved.push(...move(c[i],c[i+1]));out.push(moved);}
        }
        return {...packet,geometry:{...packet.geometry,commands:out}};
    });
}
/** The view a thing's parts are drawn in: the view, or (with `look.lean`, a number above 0) one leaning that many times as hard. */
export function leaningView(view,look){
    const lean=look?.lean;if(lean===undefined||lean===1||!view)return view;
    if(!(Number.isFinite(lean)&&lean>0))throw new TypeError('A look\'s lean is how many times as hard as the view its walls lean, above 0');
    return view.leaning(view.lean*lean);
}
/** A carried look inherits the nearest authored lean along its attachment chain. */
export function entityLeaningView(view,entity,look=entity.get('look',{})){
    if(!view)return view;
    if(look.lean!==undefined)return leaningView(view,look);
    for(let owner=entity.parent;owner;owner=owner.parent){
        const parentLook=owner.get('look',{});
        if(parentLook.lean!==undefined)return leaningView(view,parentLook);
    }
    return view;
}
/** Whether a layer's `shown_when` ("occupied", "!occupied") holds for an entity now: its property set (truthy), or not. */
export function shownNow(entity,when){const not=when[0]==='!',value=typeof entity.get==='function'?entity.get(not?when.slice(1):when):entity.data?.[not?when.slice(1):when];return not?!value:!!value;}
/**
 * A pulse's strength at `time` seconds: from `low` to 1 and back over `period` (the classic's exit mats, (sin+1)/2);
 * with `on: [start, end]` (shares of the period) it is full from start to end and `low` the rest, a blink: lamps given
 * later starts in one period light one after another and go out together (a sweeping turn signal).
 */
export function pulseAt({period,low=0,on},time){
    if(on){const t=((time/period)%1+1)%1;return t>=on[0]&&t<on[1]?1:low;}
    return low+(1-low)*(.5+.5*Math.sin(2*Math.PI*time/period));
}
// A drawing's box in its own frame [left, top, right, bottom], once per steps and look values (null when it paints nothing).
const BOXES=new WeakMap();
function localBox(steps,values,trace=null){
    let byValues=BOXES.get(steps);if(!byValues)BOXES.set(steps,byValues=new WeakMap());
    const key=values&&typeof values==='object'&&Object.keys(values).length?values:EMPTY;if(byValues.has(key))return byValues.get(key);   // (no values: one key, though each frame may give a fresh {})
    let box=[Infinity,Infinity,-Infinity,-Infinity];
    try{
        const parts=traceOutline(steps,values,!!trace,box);
        if(trace)trace.parts=parts;
        if(box[0]===Infinity)box=null;
    }catch{box=null;}
    byValues.set(key,box);return box;
}
// Whether a part placed at `place`, standing from z0 to z1, is drawn wholly off the screen's bounds (a margin kept for strokes and shading).
function offScreen(steps,values,{at,rotation,scale},view,z0,z1,B,pad=16){
    const box=localBox(steps,values);if(!box)return false;
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);
    let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
    for(const k of [view.k(z0),view.k(z1)])for(const [x,y] of [[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]]){
        const px=x*sx,py=y*sy,[X,Y]=view.scaled(at[0]+px*c-py*s,at[1]+px*s+py*c,k);if(X<l)l=X;if(X>r)r=X;if(Y<t)t=Y;if(Y>b)b=Y;}
    return r<B.left-pad||l>B.right+pad||b<B.top-pad||t>B.bottom+pad;
}
/**
 * What of an entity stands taller than `above`, leaning as `view` draws it: one fill packet per walled layer
 * (a layer with `sides`) whose top is over `above`, covering its top and every wall from its base up, as one
 * shape. The light layer lays the night back over these (its `covers`), so light on the ground (a street lamp,
 * a lit window's glow) does not show on a roof that leans over it. `paint` fills them.
 */
export function componentCovers(entity,source,view,{blend=1,above=24,paint='#ffffff'}={}){
    if(!(view instanceof heightView))throw new TypeError('Covers lean: give a heightView');
    const components=entity.get('components')??[];if(!components.length)return [];
    const look=entity.get('look',{});if(look.visible===false)return [];
    view=leaningView(view,look);
    const pose=entity.getRenderState(blend),scale=look.scale??1,[wx,wy,wz]=entity.world_scale??[1,1,1],values=look.values??{},elevation=pose.elevation??0,out=[];
    const cos=Math.cos(pose.rotation),sin=Math.sin(pose.rotation);
    for(const {component:c,layer} of listLayers(components)){
        const roof=!!layer.slope&&!layer.sides&&layer.cover===true;if(c.joint||!(layer.sides||roof)||layer.cover===false)continue;
        const z0=elevation+layer.height*wz,z1=elevation+(layer.height+layer.thickness)*wz;if(!(z1>above))continue;
        const x=c.at[0]*wx*scale,y=c.at[1]*wy*scale,at=[pose.position[0]+x*cos-y*sin,pose.position[1]+x*sin+y*cos],r=pose.rotation+c.rotation,sx=wx*scale,sy=wy*scale,place={at,rotation:r,scale:[sx,sy]};
        const cover=roof?slopeCover(layerSteps(layer,source),values,place,view,z1,layer.slope,wz,paint):coverOf(layerSteps(layer,source),place,values,layer.sides.follow??'shapes',view,z0,z1,paint);if(cover)out.push(cover);
    }
    return out;
}
// One walled layer's silhouette, leaning: its top and every wall from base to top, as one fill packet (or null).
/**
 * The faces of a walled part that the camera sees, for the night to light (drawNight's `wall_light`): each
 * {quad (its four corners where it is drawn, leaning, wound one way), from and to (its foot along the ground, in the world),
 * normal (the way it faces, outward), z0, z1}. Mirrored placements keep their faces outward.
 */
function faceQuads(steps,{at,rotation,scale},values,follow,view,z0,z1){
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,cr=Math.cos(rotation),sr=Math.sin(rotation),flip=sx*sy<0;
    const place=([u,v])=>{const px=u*sx,py=v*sy;return [at[0]+px*cr-py*sr,at[1]+px*sr+py*cr];};
    const k0=view.k(z0),k1=view.k(z1),out=[];
    for(const loop of sideLoops(steps,values,follow)){
        const pts=loop.map(place),n=pts.length;
        for(let i=0;i<n;i++){
            const a=pts[i],b=pts[(i+1)%n],ex=b[0]-a[0],ey=b[1]-a[1],L=Math.hypot(ex,ey);if(!(L>1e-6))continue;
            let nx=ey/L,ny=-ex/L;if(flip){nx=-nx;ny=-ny;}
            if(!view.sees({x1:a[0],y1:a[1],x2:b[0],y2:b[1],nx,ny}))continue;
            let quad=[view.scaled(a[0],a[1],k0),view.scaled(b[0],b[1],k0),view.scaled(b[0],b[1],k1),view.scaled(a[0],a[1],k1)];
            if(signedArea(quad)<0)quad=quad.reverse();   // (all wound one way, so faces joined in one path fill as one)
            out.push({quad,from:a,to:b,normal:[nx,ny],z0,z1});
        }
    }
    return out.length?out:null;
}
function coverOf(steps,{at,rotation,scale},values,follow,view,z0,z1,paint='#ffffff'){
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,cr=Math.cos(rotation),sr=Math.sin(rotation);
    const place=([u,v])=>{const px=u*sx,py=v*sy;return [at[0]+px*cr-py*sr,at[1]+px*sr+py*cr];};
    const k0=view.k(z0),k1=view.k(z1),path=[];
    for(const loop of sideLoops(steps,values,follow)){
        const pts=loop.map(place),n=pts.length,lo=pts.map(([px,py])=>view.scaled(px,py,k0)),hi=pts.map(([px,py])=>view.scaled(px,py,k1));
        const ring=r=>{if(signedArea(r)<0)r=[...r].reverse();r.forEach(([px,py],j)=>path.push([j?'line':'move',px,py]));path.push(['close']);};
        // An outline that is convex, or nearly (a car's body, a box), leans into one convex shape: the hull of its base and
        // its top, a single ring, its points thinned where they lie within a fifth of a unit of a straight run, rather
        // than the top and a quad for every wall (a car's 84 rings, 484 commands). The cover is laid in the night's soft,
        // half-size layer, where a dent that small never shows.
        if(nearlyConvex(pts)){ring(thinRing(convexHull([...lo,...hi]),.2));continue;}
        // otherwise the top and each wall as a quad, all wound one way, so the nonzero fill joins them
        ring(hi);for(let m=0;m<n;m++){const q=(m+1)%n;ring([lo[m],lo[q],hi[q],hi[m]]);}
    }
    if(!path.length)return null;
    const scene=new artScene();scene.fill(path,paint);return scene.finish()[0];
}
// Whether a drawing has a glowing step (`emits` on it or its material), once per steps list. A material named by a
// "$name" look value is read through `values` (a bar cart's "$wheel"), and such a list is asked again each time, as
// another thing drawn from it may name another material.
const GLOWING=new WeakMap();
function glowing(steps,materials,values={}){
    let v=GLOWING.get(steps);if(v!==undefined)return v;
    let looked=false;
    const material=name=>{if(name.startsWith('$')){looked=true;name=values[name.slice(1)];if(typeof name!=='string'||!name||name.startsWith('$'))return null;}return materials(name);};
    const walk=list=>list.some(st=>st?.shape==='group'?Array.isArray(st.steps)&&walk(st.steps):st?.emits!==undefined&&st.emits!==false||(typeof st?.material==='string'&&!!material(st.material)?.emits));
    v=Array.isArray(steps)&&walk(steps);if(!looked)GLOWING.set(steps,v);return v;
}
// Every visible layer with its component and the component's place in the list.
function listLayers(components){const out=[];components.forEach((component,order)=>{for(const layer of component.layers)if(layer.visible!==false)out.push({component,layer,order});});return out.sort((a,b)=>a.layer.height-b.layer.height||a.layer.layer-b.layer.layer||a.order-b.order);}
// A layer's sides paint: a colour, a "$look" value, or {material} (its fill, else its stroke).
function sidesPaint(sides,values,materials){if(typeof sides==='string')return readValues({fill:sides},values).fill;const m=materials(readValues({m:sides.material},values).m);return m.fill??m.stroke;}
/**
 * A layer's walls, seen from above: from the plane of its base to the plane of its top, each face the camera sees.
 * By default every solid shape stands on its own true outline: a rounded rectangle rounds its corners, a circle or
 * an arc is faceted finely enough to read as a curve, and a hollow shape (a crescent, an L) keeps its hollow. A
 * shape lying wholly inside another (a button on a cushion) adds no walls. `follow: 'hull'` wraps the whole layer
 * in one convex skin instead. Each face is darkened by `shade` the more it turns from the light (from the upper
 * left), so a curve reads round. A `facade` lays windows, piers and bands on the walls (facadeArt). Returns their
 * packets, each with a `depth` a hair over 0 that is lower the farther its face's nearest point is from the camera,
 * so faces at one height draw farthest first (the painter's order for walls standing on one floor: a nearer face is
 * never behind a farther one where they overlap), and over anything flat at the height they stand on (the top of
 * the floor below, a roof they rise from), but under every top above it.
 */
function drawSides(steps,{at,rotation,scale},values,fill,view,z0,z1,{shade=.35,follow='shapes',facade=null,panes=null,scale:vs=1,screen=null,shines=false,slope=null,solid=null}={}){
    if(z1<=z0)return [];
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);
    const place=([x,y])=>{const px=x*sx,py=y*sy;return [at[0]+px*c-py*s,at[1]+px*s+py*c];};
    const flip=sx*sy<0,loops=sideLoops(steps,values,follow);if(!loops.length)return [];
    const k0=view.k(z0),k1=view.k(z1),out=[];
    // A curve is many short faces: each unbroken run the camera sees is filled as one shape (no hairline seams
    // between facets), and its shading laid over in bands of faces that turn alike.
    // (a sloped layer's top stands at its own height at each corner: z1 plus the slope across its own frame)
    let local=null;const top=m=>slope?view.k(z1+(slope[0]*local[m%local.length][0]*sx+slope[1]*local[m%local.length][1]*sy)*vs):k1;
    const strip=(pts,i,j,path=[])=>{
        for(let m=i;m<=j;m++){const q=pts[m%pts.length],[x,y]=view.scaled(q[0],q[1],k0);path.push([m===i?'move':'line',x,y]);}
        for(let m=j;m>=i;m--){const q=pts[m%pts.length],[x,y]=view.scaled(q[0],q[1],top(m));path.push(['line',x,y]);}
        path.push(['close']);return path;
    };
    const art=facade?facadeArt(facade,values,Math.sqrt(Math.abs(sx*sy)),vs,z1-z0):null,where=art?`${at[0]},${at[1]},${rotation},${sx},${sy}`:'';
    for(const loop of loops){
        local=loop;const pts=loop.map(place),n=pts.length,face=[],plan=art?facadePlan(loop,where,pts,art):null;
        for(let i=0;i<n;i++){
            const a=pts[i],b=pts[(i+1)%n],ex=b[0]-a[0],ey=b[1]-a[1],L=Math.hypot(ex,ey);
            // loops run with a positive signed area, so the outward side is (ey, -ex); a mirror flips it
            let nx=L>1e-9?ey/L:0,ny=L>1e-9?-ex/L:0;if(flip){nx=-nx;ny=-ny;}
            const seen=L>1e-9&&view.sees({x1:a[0],y1:a[1],x2:b[0],y2:b[1],nx,ny});
            face.push({seen,dark:seen?Math.round(shade*(1-(nx*LIGHT[0]+ny*LIGHT[1]))/2*50)/50:0,d:seen?nearest(view.camera,a,b):Infinity});
        }
        // runs of seen faces, starting just after an unseen one so a run never wraps in two pieces
        let start=face.findIndex(f=>!f.seen);if(start<0)start=0;
        for(let m=0;m<n;){
            const i=(start+m)%n;if(!face[i].seen){m++;continue;}
            let len=0;while(len<n-m&&face[(i+len)%n].seen)len++;
            const scene=new artScene();scene.fill(strip(pts,i,i+len),fill);
            const glazed=[],lit=plan?paintFacade(scene,view,pts,plan,art,i,len,z0,face,screen,panes?glazed:null):null;
            for(let u=0;u<len;){let v=u;while(v+1<len&&face[(i+v+1)%n].dark===face[(i+u)%n].dark)v++;const dk=face[(i+u)%n].dark;if(dk>.004)scene.fill(strip(pts,i+u,i+v+1),`rgba(0,0,0,${dk})`);u=v+1;}
            if(lit)lit(scene);
            let d=Infinity;for(let q=0;q<len;q++)d=Math.min(d,face[(i+q)%n].d);const depth=1/(d+1000);
            // with `solid` ({eye, bias}), what the run fills: the hull of its foot and the heights it spans, its box as drawn
            // (a solid already made, with its hulls, is what every run of a rigid body's layer fills: `bodySolid`)
            const fills=solid?.hulls?solid:solid?runSolid(pts,i,len,z0,z1,view,solid):null;
            for(const packet of scene.finish())out.push({...packet,depth,solid:fills});
            for(const pane of glazed)panes.push({...pane,depth,solid:fills});   // (the windows the weather wets, over this run)
            // with `shines`, the lit windows again, marked: what shows through the night (the light layer's shines)
            if(lit&&shines){const glow=new artScene();lit(glow);for(const packet of batchShapes(glow.finish(),{mask:true}))out.push({...packet,depth,shine:true,solid:fills});}
            m+=len;
        }
    }
    return out;
}
/**
 * A layer's walls in a reflection below it: each face of its hull that looks down the screen (+y), from where its
 * base falls (`fall` × z0 below its foot) to where its top falls (`fall` × z1), as a still wet floor shows it.
 */
function mirrorSides(steps,{at,rotation,scale},values,fill,fall,z0,z1,view=null){
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,points=drawingOutline([{shape:'group',x:at[0],y:at[1],rotation,scale:[sx,sy],steps}],{values}).flatMap(part=>part.points),hull=convexHull(points);
    if(hull.length<3)return [];
    const cx=hull.reduce((t,p)=>t+p[0],0)/hull.length,cy=hull.reduce((t,p)=>t+p[1],0)/hull.length,m0=fallen(view,fall,z0),m1=fallen(view,fall,z1),at0=p=>[m0[0]*p[0]+m0[4],m0[3]*p[1]+m0[5]],at1=p=>[m1[0]*p[0]+m1[4],m1[3]*p[1]+m1[5]],scene=new artScene();
    for(let i=0;i<hull.length;i++){
        const a=hull[i],b=hull[(i+1)%hull.length];let nx=b[1]-a[1],ny=a[0]-b[0];if(nx*((a[0]+b[0])/2-cx)+ny*((a[1]+b[1])/2-cy)<0){nx=-nx;ny=-ny;}
        if(ny<=0)continue;
        scene.fill([['move',...at0(a)],['line',...at0(b)],['line',...at1(b)],['line',...at1(a)],['close']],fill);
    }
    return scene.finish().map(packet=>({...packet,depth:0}));
}
/**
 * Where a thing at height z shows in a wet floor, as a matrix on world coordinates: in the plane of its depth below the
 * floor (the view's k(-z), toward the camera, when a height view leans) and `fall` × z down the world's y.
 */
export function fallen(view,fall,z){
    if(!view)return [1,0,0,1,0,fall*z];
    const [cx,cy]=view.camera,k=view.k(-z);return [k,0,0,k,cx*(1-k),cy*(1-k)+fall*z];
}
// ----- Facades ---------------------------------------------------------------------------------------
// A layer's `facade` is the art on its walls, laid out as an architect would: the walls run from corner to corner
// (a curve or a rounded corner carries on round, a turn of more than 30 degrees starts a new wall); each wall is cut
// into equal bays about `bays.width` wide, `bays.margin` kept clear at each end, and the layer into `storeys`. A
// panel (a window, a spandrel, a door) stands in every bay of every storey, piers stand between the bays, and bands
// run along the whole wall. Every point is placed at its own height, so the art leans exactly with the wall.
const CORNER=Math.PI/6,SLIVER=.6;
// A panel's own drawing (a fan, a crest, a sign): each shape's outline in the panel's frame (x across from its middle,
// y down from its top), scaled to the wall, with its paint.
// (`burn`: how hot the panel burns, for the steps that do not say so themselves)
function panelShapes(steps,values,h,v,burn=1){
    return steps.map(raw=>{const st=readValues(raw,values),hot=st.emits!==undefined?readEmits(st.emits)?.burn??1:burn;if(hot!==1){if(st.fill!==undefined)st.fill=burnPaint(st.fill,hot);if(st.stroke!==undefined)st.stroke=burnPaint(st.stroke,hot);}
        // a text step stays text: drawn on the face under the wall's own matrix (a sign, a name, a number)
        if(st.shape==='text')return {text:String(st.text),x:(st.x??0)*h,y:(st.y??0)*v,h,v,font:{family:st.family??'sans-serif',size:st.size??16,weight:st.weight??400,style:st.style??'normal'},
            align:st.align??'left',baseline:st.baseline??'alphabetic',fill:st.fill===undefined&&st.stroke===undefined?'#000':st.fill,stroke:st.stroke,line_width:st.line_width??1};
        const [part]=drawingOutline([st],{values,fine:true});
        return {points:part.points.map(([x,y])=>[x*h,y*v]),fill:st.fill,stroke:st.stroke,line_width:(st.line_width??1)*h,open:st.shape==='line'};});
}
const near0=v=>Number.isFinite(v)?v:0;
/** A facade's fields with its look values read and its lengths in the world (h: along walls, v: up them). */
const ARTS=new WeakMap();
function facadeArt(facade,values,h,v,H){
    let byKey=ARTS.get(facade);if(!byKey)ARTS.set(facade,byKey=new Map());
    const key=`${h},${v},${H},${values&&typeof values==='object'?(VALUES_KEY.get(values)??(VALUES_KEY.set(values,JSON.stringify(values)),VALUES_KEY.get(values))):''}`;
    let art=byKey.get(key);if(!art){if(byKey.size>64)byKey.clear();byKey.set(key,art=readFacade(facade,values,h,v,H));}return art;
}
// A panel's drops with the panes they run on: its own, or the whole panel cut at its bars.
function glassOf(p){
    const drops=readDrops(p.drops,"A panel's drops");if(drops.panes)return drops;
    const n=(p.bars??0)+1,bar=n>1?(p.bar_width??1)/2:0,w=p.width/n;return {...drops,panes:Array.from({length:n},(_,i)=>{const a=i?bar:0,b=i<n-1?bar:0;return [-p.width/2+i*w+a,0,w-a-b,p.height];})};
}
function readFacade(facade,values,h,v,H){
    const read=o=>o?readValues(o,values):null,up=x=>x===undefined?undefined:x*v,from=(x,d)=>{const z=x===undefined?d:x*v;return z<0?H+z:z;};
    const st=read(facade.storeys)??{},bays=read(facade.bays)??{};
    const height=Math.max(1e-6,(st.height??H/v)*v),base=from(st.from,0),count=st.count??Math.max(1,Math.floor((H-base)/height+1e-6));
    return {
        storeys:{base,height,count},seed:facade.seed??0,top:H,
        bays:{width:Math.max(1e-6,(bays.width??H/v)*h),margin:near0(bays.margin)*h},
        panels:(facade.panels??[]).map(read).map(p=>{const burn=readEmits(p.emits??null)?.burn??1;return {...p,lit_fill:burnPaint(p.lit_fill,burn),shapes:p.steps?panelShapes(p.steps,values,h,v):null,lit_shapes:p.lit_steps?panelShapes(p.lit_steps,values,h,v,burn):null,width:p.width*h,height:up(p.height),at:up(p.at??0),line_width:p.line_width??1,bars:p.bars??0,bar_width:(p.bar_width??1)*h,lit:p.lit??0,storeys:p.storeys??null,detail:p.detail??0,glint_travel:(p.glint_travel??0)*h,plain:!!(p.fill||p.lit_fill),spots:p.spots??null,across:h,upward:v,drops:p.drops?glassOf(p):null};}),
        piers:(facade.piers??[]).map(read).map(p=>({...p,width:p.width*h,from:from(p.from,0),to:from(p.to,H),edge_width:(p.edge_width??1)*h})),
        bands:(facade.bands??[]).map(read).map(b=>({...b,from:from(b.from,0),to:from(b.to,H)}))
    };
}
/**
 * Where a loop's walls and bays fall: each facet's wall and its stretch [s0, s1] along it, and each wall's length,
 * bays and whether it closes on itself (a circle or a rounded block with no corner).
 */
const PLANS=new WeakMap();
function facadePlan(loop,where,pts,art){
    let byPlace=PLANS.get(loop);if(!byPlace)PLANS.set(loop,byPlace=new Map());
    const key=`${where}|${art.bays.width},${art.bays.margin}|${spotKey(art)}`;let plan=byPlace.get(key);
    if(!plan){if(byPlace.size>256)byPlace.clear();byPlace.set(key,plan=planWalls(pts,art,loop));}return plan;
}
function planWalls(pts,art,loop=pts){
    const n=pts.length,ang=[],len=[];
    for(let i=0;i<n;i++){const a=pts[i],b=pts[(i+1)%n];len.push(Math.hypot(b[0]-a[0],b[1]-a[1]));ang.push(Math.atan2(b[1]-a[1],b[0]-a[0]));}
    const turn=i=>{let d=ang[i]-ang[(i-1+n)%n];while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return Math.abs(d);};
    let starts=[];for(let i=0;i<n;i++)if(len[i]>1e-9&&turn(i)>CORNER)starts.push(i);
    const closed=!starts.length;if(closed)starts=[0];
    const facet=new Array(n),walls=[];
    starts.forEach((a,w)=>{
        const b=starts[(w+1)%starts.length];let s=0,i=a;
        const list=[];do{facet[i]={wall:w,s0:s,s1:s+len[i]};list.push(i);s+=len[i];i=(i+1)%n;}while(i!==b);
        const {width,margin}=art.bays,m=closed?0:Math.min(margin,s/2),span=s-2*m,count=span>=width*.6?Math.max(1,Math.round(span/width)):0;
        const [x,y]=pts[a];walls.push({facets:list,length:s,closed,margin:m,bay:count?span/count:0,count,key:Math.round(x)*73856093^Math.round(y)*19349663,facing:closed?null:facingOf(loop[a],loop[b])});
    });
    hangSpots(art,loop,pts,len,facet,walls);
    return {facet,walls};
}
// What decides where a facade's spotted panels hang: their spots, in order.
const SPOT_KEYS=new WeakMap();
function spotKey(art){let k=SPOT_KEYS.get(art);if(k===undefined)SPOT_KEYS.set(art,k=art.panels.map(p=>p.spots?JSON.stringify(p.spots):'').join(';'));return k;}
/**
 * Hangs each panel with `spots` on its walls: a spot (in the thing's own frame) goes on the nearest wall its `faces`
 * allow, at the foot of the spot along it (on every wall as near, so a window midway through a thin wall shows on
 * both its faces). Each wall keeps its spots, {k: the panel, j: the spot, s: where along it}, in `W.spots`.
 */
function hangSpots(art,loop,pts,len,facet,walls){
    for(const W of walls)W.spots=[];
    art.panels.forEach((panel,k)=>{
        if(!panel.spots)return;
        if(!Array.isArray(panel.spots))return;   // (a "$look" value its look does not give)
        panel.spots.forEach(([x,y],j)=>{
            let best=Infinity;const found=[];
            walls.forEach(W=>{
                if(!onFace(panel,W))return;
                for(const f of W.facets){
                    const a=loop[f],b=loop[(f+1)%loop.length],ex=b[0]-a[0],ey=b[1]-a[1],L2=ex*ex+ey*ey;if(!(L2>0))continue;
                    const t=((x-a[0])*ex+(y-a[1])*ey)/L2;if(t<-1e-6||t>1+1e-6)continue;
                    const d=Math.hypot(a[0]+ex*t-x,a[1]+ey*t-y),F=facet[f];
                    found.push({W,d,s:F.s0+Math.max(0,Math.min(1,t))*len[f]});best=Math.min(best,d);
                }
            });
            const tie=1e-6*Math.max(1,best);
            for(const {W,d,s} of found)if(d<=best+tie&&!W.spots.some(q=>q.k===k&&q.j===j))W.spots.push({k,j,s});
        });
    });
}
// Which way a wall from a to b faces in its thing's own frame (y runs south): the outward side of a loop with a positive area.
const facingOf=(a,b)=>{const ex=b[0]-a[0],ey=b[1]-a[1],nx=ey,ny=-ex;return Math.abs(nx)>=Math.abs(ny)?(nx>0?'east':'west'):(ny>0?'south':'north');};
// Whether a facade's panel, pier or band is laid on wall W: on every wall, or on those its `faces` name.
const onFace=(item,W)=>!item.faces||item.faces.includes(W.facing);
// Whether a panel goes in bay b of wall W: in every bay, or in those its `bays` name (from 0; -1 is the last).
const inBays=(panel,b,W)=>!panel.bays||panel.bays.includes(b)||panel.bays.includes(b-W.count);
// A whole number from a few: which windows are lit is the same every frame and on every machine.
function hash(...k){let h=2166136261;for(const v of k){h=Math.imul(h^(v|0),16777619);h^=h>>>13;}h=Math.imul(h,0x5bd1e995);h^=h>>>15;return (h>>>0)/4294967296;}
/** Paints the facade on the run of facets i .. i+len-1 into `scene`; returns a painter for the lit panels (drawn over the shading), or null. */
function paintFacade(scene,view,pts,plan,art,i,len,z0,face,screen,glazed=null){
    const n=pts.length,{storeys}=art,paths=new Map(),get=(key)=>{let p=paths.get(key);if(!p)paths.set(key,p=[]);return p;},K=new Map(),kOf=z=>{let k=K.get(z);if(k===undefined)K.set(z,k=view.k(z0+z));return k;};
    // the stretch [a, b] of facet f at heights za .. zb (above the layer's base), as a quad on the wall
    // what the screen shows: a facet wholly off it is not dressed, and a piece thinner on screen than SLIVER px is left out
    const B=screen?.bounds,zoom=screen?.zoom??0,[cx,cy]=view.camera;
    const piece=(out,f,a,b,za,zb)=>{
        const F=plan.facet[f],L=F.s1-F.s0;if(!(L>0))return;const lo=Math.max(a,F.s0),hi=Math.min(b,F.s1);if(hi-lo<1e-6||zb-za<1e-6)return;
        const ka=kOf(za),kb=kOf(zb);if(zoom&&(Math.min((hi-lo)*ka,(kb-ka)*face[f].d)*zoom<SLIVER))return;
        const p=pts[f],q=pts[(f+1)%n],t0=(lo-F.s0)/L,t1=(hi-F.s0)/L;
        const x0=p[0]+(q[0]-p[0])*t0,y0=p[1]+(q[1]-p[1])*t0,x1=p[0]+(q[0]-p[0])*t1,y1=p[1]+(q[1]-p[1])*t1;
        const A=view.scaled(x0,y0,ka),B=view.scaled(x1,y1,ka),C=view.scaled(x1,y1,kb),D=view.scaled(x0,y0,kb);
        out.push(['move',A[0],A[1]],['line',B[0],B[1]],['line',C[0],C[1]],['line',D[0],D[1]],['close']);
    };
    // a point s along wall W at height z (above the layer's base), where it is drawn
    const onWall=(W,s,z)=>{
        if(W.closed)s=((s%W.length)+W.length)%W.length;
        const list=W.facets;let lo=0,hi=list.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(plan.facet[list[mid]].s0<=s)lo=mid;else hi=mid-1;}
        const f=list[lo],F=plan.facet[f],t=Math.max(0,Math.min(1,(s-F.s0)/((F.s1-F.s0)||1))),p=pts[f],q=pts[(f+1)%n],k=kOf(z);
        return view.scaled(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,k);
    };
    // every stretch [a, b] of a wall, wrapped round a closed one, met by facet f
    const spans=(f,a,b,fn)=>{const F=plan.facet[f],W=plan.walls[F.wall];if(W.closed&&b>W.length){fn(a,b);fn(a-W.length,b-W.length);}else if(W.closed&&a<0){fn(a,b);fn(a+W.length,b+W.length);}else fn(a,b);};
    for(let m=0;m<len;m++){
        const f=(i+m)%n,F=plan.facet[f],W=plan.walls[F.wall];
        // the stretch of the facet the screen shows, at its foot or its top (a long straight wall is mostly off it)
        let v0=F.s0,v1=F.s1;
        if(B){const p=pts[f],q=pts[(f+1)%n],L=F.s1-F.s0;let t0=Infinity,t1=-Infinity;
            for(const k of [kOf(0),kOf(art.top)]){
                let a=0,b=1;
                for(const [ax,lo,hi] of [[0,B.left,B.right],[1,B.top,B.bottom]]){
                    const c=view.camera[ax],u=c+(p[ax]-c)*k,d=(q[ax]-p[ax])*k;
                    if(Math.abs(d)<1e-12){if(u<lo||u>hi){a=1;b=0;}continue;}
                    let ta=(lo-u)/d,tb=(hi-u)/d;if(ta>tb)[ta,tb]=[tb,ta];a=Math.max(a,ta);b=Math.min(b,tb);
                }
                if(a<=b){t0=Math.min(t0,a);t1=Math.max(t1,b);}
            }
            if(!(t0<=t1))continue;
            const pad=W.bay||0;v0=Math.max(F.s0,F.s0+L*t0-pad);v1=Math.min(F.s1,F.s0+L*t1+pad);
        }
        art.bands.forEach((band,k)=>{if(onFace(band,W))piece(get(`b${k}`),f,v0,v1,band.from,band.to);});
        // one panel in place on facet f: in bay b, or at a spot (b is then its own number past the bays)
        const hang=(panel,k,b,centre)=>{
            // For a glass highlight only, slide its artwork by the signed viewing angle.
            // Stay on the centre facet and inside this bay, even at grazing angles.
            let mid=centre;
            if(panel.glint_travel){
                if(centre<F.s0||centre>=F.s1)return;
                const [x,y]=pts[f],q=pts[(f+1)%n],L=F.s1-F.s0;
                const along=((cx-x)*(q[0]-x)+(cy-y)*(q[1]-y))/L-(centre-F.s0);
                const travel=Math.min(panel.glint_travel,Math.max(0,(W.bay-panel.width)/2),centre-F.s0,F.s1-centre);
                mid+=travel*along/Math.hypot(along,face[f].d,1);
            }
            for(let r=0;r<storeys.count;r++){
                if(panel.storeys&&!panel.storeys.includes(r)&&!panel.storeys.includes(r-storeys.count))continue;
                // drawn as its steps when it stands at least `detail` px tall on screen; smaller, as the plain panel if it has one
                const small=panel.shapes&&zoom&&(()=>{const za=storeys.base+r*storeys.height+panel.at,H=panel.height??storeys.height-panel.at;return (kOf(za+H)-kOf(za))*face[f].d*zoom<Math.max(SLIVER*3,panel.detail);})();
                if(panel.shapes&&small&&!panel.plain)continue;
                // a window the weather wets: each pane of its glass, and where a point of it is drawn (none when it shows too small to see one)
                if(glazed&&panel.drops&&!small){
                    const at=W.closed?((mid%W.length)+W.length)%W.length:mid,za=storeys.base+r*storeys.height+panel.at,H=panel.height??storeys.height-panel.at;
                    if(at>=F.s0&&at<F.s1&&!(zoom&&(kOf(za+H)-kOf(za))*face[f].d*zoom<6))panel.drops.panes.forEach(([x,y,w,h],q)=>{const pane={drops:panel.drops,x,y,w,h,px:zoom?zoom*kOf(za+H)*panel.across:30,seed:Math.floor(hash(W.key,b,r,k*31+q)*1e6),
                        on:(px,py)=>{let s=mid-px*panel.across;if(!W.closed)s=Math.max(0,Math.min(W.length,s));const list=W.facets;let lo=0,hi=list.length-1;if(W.closed)s=((s%W.length)+W.length)%W.length;while(lo<hi){const m=(lo+hi+1)>>1;if(plan.facet[list[m]].s0<=s)lo=m;else hi=m-1;}
                            const g=list[lo],G=plan.facet[g],t=(s-G.s0)/((G.s1-G.s0)||1),p=pts[g],e=pts[(g+1)%n];return view.scaled(p[0]+(e[0]-p[0])*t,p[1]+(e[1]-p[1])*t,view.k(z0+za+H-py*panel.upward));}};
                        // (one the screen does not show is left out)
                        const seen=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(p=>pane.on(...p));if(B&&(seen.every(p=>p[0]<B.left)||seen.every(p=>p[0]>B.right)||seen.every(p=>p[1]<B.top)||seen.every(p=>p[1]>B.bottom)))return;
                        glazed.push(pane);});
                }
                if(panel.shapes&&!small){
                    // drawn whole, once, from the facet its middle stands on; x runs left to right as seen from outside
                    const at=W.closed?((mid%W.length)+W.length)%W.length:mid;const pad=Math.max(W.bay,panel.width);if(at<F.s0||at>=F.s1||at<v0-pad||at>v1+pad)continue;
                    const za=storeys.base+r*storeys.height+panel.at,H=panel.height??storeys.height-panel.at;
                    // a lit one (as many as `lit` says, the same every frame) is drawn as its `lit_steps`, with the lit panels
                    const lit=panel.lit_shapes&&panel.lit>0&&hash(W.key,b,r,k,art.seed)<panel.lit,shapes=lit?panel.lit_shapes:panel.shapes,tag=lit?'u':'x';
                    // a panel wholly on one flat facet: each point straight from the facet's line and its height's scale (no search along the wall)
                    const fast=!W.closed&&at-panel.width/2>=F.s0&&at+panel.width/2<=F.s1;let fx=0,fy=0,ux=0,uy=0;
                    if(fast){const p=pts[f],q=pts[(f+1)%n],L=(F.s1-F.s0)||1;ux=(q[0]-p[0])/L;uy=(q[1]-p[1])/L;fx=p[0]+ux*(at-F.s0);fy=p[1]+uy*(at-F.s0);}
                    shapes.forEach((sh,j)=>{
                        // text: an affine map from the panel's frame onto the face, exact on the panel's own facet
                        // (it leans with the wall; text running past a corner is not bent round it)
                        if(sh.text!==undefined){
                            const p=pts[f],q=pts[(f+1)%n],L=(F.s1-F.s0)||1,u=at,on=(s,z)=>{const t=(s-F.s0)/L;return view.scaled(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,kOf(z));};
                            const O=on(u-sh.x,za+H-sh.y),X=on(u-sh.x-sh.h,za+H-sh.y),Y=on(u-sh.x,za+H-sh.y-sh.v);
                            get(`${lit?'T':'t'}${k}.${j}`).push([X[0]-O[0],X[1]-O[1],Y[0]-O[0],Y[1]-O[1],O[0],O[1]]);return;
                        }
                        const path=sh.points.map(fast?([x,y],q)=>{const k=view.k(z0+za+H-y),wx=fx-x*ux,wy=fy-x*uy;return [q?'line':'move',cx+(wx-cx)*k,cy+(wy-cy)*k];}:([x,y],q)=>{const [X,Y]=onWall(W,mid-x,za+H-y);return [q?'line':'move',X,Y];});if(!sh.open)path.push(['close']);
                        if(sh.fill)get(`${tag}${k}.${j}`).push(...path);if(sh.stroke)get(`${lit?'v':'y'}${k}.${j}`).push(...path);
                    });
                    continue;
                }
                const za=storeys.base+r*storeys.height+panel.at,zb=za+(panel.height??storeys.height-panel.at),on=panel.lit>0&&panel.lit_fill&&hash(W.key,b,r,k,art.seed)<panel.lit;
                spans(f,mid-panel.width/2,mid+panel.width/2,(a,c)=>{
                    piece(get(on?`l${k}`:`w${k}`),f,a,c,za,zb);
                    if(panel.stroke)piece(get(`s${k}`),f,a,c,za,zb);
                    for(let q=1;q<=panel.bars;q++){const x=mid-panel.width/2+panel.width*q/(panel.bars+1);if(x>=a&&x<=c)piece(get(`r${k}`),f,x-panel.bar_width/2,x+panel.bar_width/2,za,zb);}
                });
            }
        };
        if(W.count){
            // the bays this facet meets
            const b0=Math.max(W.closed?-1:0,Math.floor((v0-W.margin)/W.bay)-1),b1=Math.min(W.closed?W.count+1:W.count,Math.ceil((v1-W.margin)/W.bay)+1);
            art.piers.forEach((pier,k)=>{if(!onFace(pier,W))return;for(let b=Math.max(b0,0);b<=Math.min(b1,W.count);b++){if(W.closed&&b===W.count)continue;const s=W.margin+b*W.bay;spans(f,s-pier.width/2,s+pier.width/2,(a,c)=>{piece(get(`p${k}`),f,a,c,pier.from,pier.to);if(pier.edge)piece(get(`e${k}`),f,a,a+pier.edge_width,pier.from,pier.to);});}});
            for(let b=Math.max(b0,0);b<Math.min(b1,W.count);b++){
                const mid=W.margin+(b+.5)*W.bay;
                art.panels.forEach((panel,k)=>{if(!panel.spots&&onFace(panel,W)&&inBays(panel,b,W))hang(panel,k,b,mid);});
            }
        }
        // the panels hung at spots, each where its spot falls along this wall (all of the wall's, as a long panel crosses facets)
        for(const q of W.spots??[]){const panel=art.panels[q.k];if(q.s+panel.width/2>=v0-(W.bay||0)&&q.s-panel.width/2<=v1+(W.bay||0))hang(panel,q.k,W.count+1+q.j,q.s);}
    }
    const fill=(key,paint,into=scene)=>{const p=paths.get(key);if(p&&p.length&&paint)into.fill(p,paint);};
    // a panel's text, once for each place it stands (each matrix maps the panel's frame onto the face)
    const words=(key,sh,into=scene)=>{for(const matrix of paths.get(key)??[]){into.enter({matrix});
        if(sh.fill)into.text(sh.text,0,0,{font:sh.font,align:sh.align,baseline:sh.baseline},{fill:sh.fill});
        if(sh.stroke)into.text(sh.text,0,0,{font:sh.font,align:sh.align,baseline:sh.baseline},{stroke:sh.stroke,stroke_width:sh.line_width});into.leave();}};
    art.bands.forEach((band,k)=>{if(!band.lit)fill(`b${k}`,band.fill);});   // (a lit band goes with the lit panels: over the shading, and shining at night)
    art.piers.forEach((pier,k)=>{fill(`p${k}`,pier.fill);fill(`e${k}`,pier.edge);});
    art.panels.forEach((panel,k)=>{fill(`w${k}`,panel.fill);fill(`r${k}`,panel.bar_fill);const s=paths.get(`s${k}`);if(s&&s.length)scene.stroke(s,panel.stroke,panel.line_width);
        panel.shapes?.forEach((sh,j)=>{if(sh.text!==undefined)return words(`t${k}.${j}`,sh);fill(`x${k}.${j}`,sh.fill);const t=paths.get(`y${k}.${j}`);if(t&&t.length)scene.stroke(t,sh.stroke,sh.line_width);});});
    const glows=art.panels.some((p,k)=>paths.get(`l${k}`)?.length||p.lit_shapes?.some((sh,j)=>paths.get(`u${k}.${j}`)?.length||paths.get(`v${k}.${j}`)?.length||paths.get(`T${k}.${j}`)?.length))||art.bands.some((b,k)=>b.lit&&paths.get(`b${k}`)?.length);
    return glows?into=>{art.bands.forEach((band,k)=>{if(band.lit)fill(`b${k}`,band.fill,into);});art.panels.forEach((panel,k)=>{fill(`l${k}`,panel.lit_fill,into);fill(`r${k}`,panel.bar_fill,into);
        panel.lit_shapes?.forEach((sh,j)=>{if(sh.text!==undefined)return words(`T${k}.${j}`,sh,into);fill(`u${k}.${j}`,sh.fill,into);const t=paths.get(`v${k}.${j}`);if(t&&t.length)into.stroke(t,sh.stroke,sh.line_width);});});}:null;
}
const LIGHT=(()=>{const x=-.55,y=-.83,l=Math.hypot(x,y);return [x/l,y/l];})();   // toward the light, upper left
/**
 * The closed loops a layer's walls stand on, in the drawing's own space, counter-clockwise (y down), worked out
 * once per drawing and look. 'shapes': each solid shape's fine outline that no larger one covers; 'hull': one hull.
 */
const LOOPS=new WeakMap();
function sideLoops(steps,values,follow,traced=null){
    let byValues=LOOPS.get(steps);if(!byValues)LOOPS.set(steps,byValues=new WeakMap());
    const key=values&&typeof values==='object'&&Object.keys(values).length?values:EMPTY;let byFollow=byValues.get(key);if(!byFollow)byValues.set(key,byFollow={});
    if(byFollow[follow])return byFollow[follow];
    const parts=(traced??drawingOutline(steps,{values,fine:true})).filter(p=>p.solid&&p.points.length>=3);
    let loops;
    if(follow==='hull'){const h=convexHull(parts.flatMap(p=>p.points));loops=h.length>=3?[counterClockwise(h)]:[];}
    else{
        const sized=parts.map(({points})=>{const area=signedArea(points);return {points:area<0?[...points].reverse():points,area:Math.abs(area)};}).filter(p=>p.area>1e-6).sort((a,b)=>b.area-a.area);
        // a shape covered by a larger one (a shine laid over its cushion, a button on it) adds no walls: tested
        // with its points drawn a hair toward its middle, so a copy of the same outline counts as covered
        loops=[];
        for(const p of sized){
            if(!loops.length){loops.push(p);continue;}
            const points=p.points,n=points.length;
            let mx=0,my=0;
            for(const [x,y] of points){mx+=x/n;my+=y/n;}
            // Stop at the first outside point. No temporary inset polygon is needed.
            if(!loops.some(o=>o.area>=p.area*.999&&points.every(([x,y])=>inside(x+(mx-x)*.02,y+(my-y)*.02,o.points))))loops.push(p);
        }
        loops=loops.map(p=>p.points);
    }
    return byFollow[follow]=loops;
}
const EMPTY={};
// Whether a closed outline fills at least 97% of its convex hull (its dents too small to matter in a cover).
function nearlyConvex(pts){
    if(pts.length<3)return false;const hull=convexHull(pts);if(hull.length<3)return false;
    const area=Math.abs(signedArea(pts)),whole=Math.abs(signedArea(hull));return whole>0&&area>=.97*whole;
}
// A convex ring with each point dropped that lies within `tolerance` of the line between its kept neighbours.
function thinRing(ring,tolerance){
    if(ring.length<=8)return ring;const out=[ring[0]];
    for(let i=1;i<ring.length;i++){
        const a=out[out.length-1],b=ring[i],c=ring[(i+1)%ring.length],dx=c[0]-a[0],dy=c[1]-a[1],len=Math.hypot(dx,dy);
        if(len>0&&Math.abs((b[0]-a[0])*dy-(b[1]-a[1])*dx)/len<tolerance)continue;out.push(b);
    }
    return out.length>=3?out:ring;
}
function signedArea(pts){let a=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;}
// Counter-clockwise on screen (y down) is a positive signed area here.
function counterClockwise(pts){return signedArea(pts)<0?[...pts].reverse():pts;}
function inside(x,y,pts){let c=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [xi,yi]=pts[i],[xj,yj]=pts[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;}
// How far a point is from the segment a–b.
// What a run of faces fills (see occlusionOrder in depth.mjs): its foot's hull, from z0 to z1, boxed as drawn.
function runSolid(pts,i,len,z0,z1,view,{eye,bias}){
    const foot=[];for(let m=i;m<=i+len;m++)foot.push(pts[m%pts.length]);
    return {hulls:[convexHull(foot)],z0,z1,box:drawnBox(foot,view,[view.k(z0),view.k(z1)]),eye,bias,world:true};
}
function drawnBox(points,view,ks){
    let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
    for(const k of ks)for(const [x,y] of points){const [X,Y]=view.scaled(x,y,k);if(X<l)l=X;if(X>r)r=X;if(Y<t)t=Y;if(Y>b)b=Y;}
    return [l,t,r,b];
}
// A drawing's footprints in its own frame, for what its parts fill: the hull of each loop it stands on, or its box
// when a step reaches past them (a sign, a glow) or there are too many to be worth telling apart.
const FEET=new WeakMap();
function footprints(steps,values,follow){
    let byValues=FEET.get(steps);if(!byValues)FEET.set(steps,byValues=new WeakMap());
    const key=values&&typeof values==='object'&&Object.keys(values).length?values:EMPTY;let byFollow=byValues.get(key);if(!byFollow)byValues.set(key,byFollow={});
    if(byFollow[follow])return byFollow[follow];
    const trace={},box=localBox(steps,values,trace);if(!box)return byFollow[follow]=[];
    const rect=[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]];
    let hulls=sideLoops(steps,values,follow==='hull'?'hull':'shapes',trace.parts).map(convexHull).filter(h=>h.length>=2);
    if(hulls.length){let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;for(const h of hulls)for(const [x,y] of h){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;}
        if(box[0]<l-.5||box[1]<t-.5||box[2]>r+.5||box[3]>b+.5)hulls=[];}
    return byFollow[follow]=hulls.length&&hulls.length<=24?hulls:[rect];
}
// Place each footprint once. Accumulate its world bounds while placing it, without
// flattening the hulls or allocating a projected point for each vertex.
function placedHulls(steps,values,{at,rotation,scale},bounds,fore=1){
    const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);
    const local=footprints(steps,values,'shapes'),hulls=[],kx=sx*fore;
    for(const loop of local){
        const points=[];
        for(const [x,y] of loop){
            const px=x*kx,py=y*sy,X=at[0]+px*c-py*s,Y=at[1]+px*s+py*c;
            points.push([X,Y]);
            if(bounds){
                if(X<bounds[0])bounds[0]=X;if(Y<bounds[1])bounds[1]=Y;
                if(X>bounds[2])bounds[2]=X;if(Y>bounds[3])bounds[3]=Y;
            }
        }
        hulls.push(points);
    }
    return hulls;
}
// At each height the projection is a uniform scale about the eye. Two opposite
// corners give all four extrema, including for a reflected or negatively scaled part.
function partSolid(steps,values,place,view,z0,z1,eye,bias){
    const bounds=[Infinity,Infinity,-Infinity,-Infinity],hulls=placedHulls(steps,values,place,bounds);
    if(!hulls.length)return null;
    const corners=[[bounds[0],bounds[1]],[bounds[2],bounds[3]]];
    return {hulls,z0,z1,box:drawnBox(corners,view,z0===z1?[view.k(z1)]:[view.k(z0),view.k(z1)]),eye,bias,world:true};
}
// What one layer of a rigid body (`look.solid_body`) fills: a single eight-sided outline round every shape of it
// (its sides square to the world's axes and diagonals), from its base to its top, carrying its entity as its body.
// It holds all of the layer, so what it says cannot hide is true of every shape; eight points keep each test short.
function bodySolid(steps,values,place,view,z0,z1,{eye,bias},body){
    const bounds=[Infinity,Infinity,-Infinity,-Infinity],hulls=placedHulls(steps,values,place,bounds);
    if(!hulls.length)return null;
    return {hulls:[octagon(hulls)],z0,z1,box:drawnBox([[bounds[0],bounds[1]],[bounds[2],bounds[3]]],view,z0===z1?[view.k(z1)]:[view.k(z0),view.k(z1)]),eye,bias,world:true,body,rigid:true};
}
/** The smallest outline with sides along x, y and both diagonals round every point of `loops`: at most eight corners. */
function octagon(loops){
    let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity,s0=Infinity,s1=-Infinity,d0=Infinity,d1=-Infinity;
    for(const loop of loops)for(const [x,y] of loop){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;const s=x+y,d=x-y;if(s<s0)s0=s;if(s>s1)s1=s;if(d<d0)d0=d;if(d>d1)d1=d;}
    return convexHull([[l,s0-l],[s0-t,t],[d1+t,t],[r,r-d1],[r,s1-r],[s1-b,b],[d0+b,b],[l,l-d0]]);
}
// What a figure on a rig fills, for the rest of the frame: one eight-sided outline round the boxes of all its parts on
// joints (each part's own box, placed and shortened along its bone, kept between frames), from the lowest top (or tipped
// end) of them to the highest, carrying the entity as its body. Four corners a part keep it cheap however many limbs the figure has.
function rigShell(parts,source,values,view,bias,body){
    const points=[];let lo=Infinity,hi=-Infinity;
    for(const {c,layer,z1,fore,rise,place:{at,rotation,scale}} of parts){
        if(!c.joint||layer.slope)continue;
        const box=localBox(layerSteps(layer,source),values);if(!box)continue;
        const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,kx=sx*fore,co=Math.cos(rotation),si=Math.sin(rotation);
        for(const [x,y] of [[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]]){const px=x*kx,py=y*sy;points.push([at[0]+px*co-py*si,at[1]+px*si+py*co]);}
        const a=z1+Math.max(0,box[0])*rise,b=z1+Math.max(0,box[2])*rise;
        lo=Math.min(lo,a,b);hi=Math.max(hi,a,b);   // (a tipped bone's ends; a round end behind the joint stays at its height)
    }
    if(!points.length)return null;
    const hull=octagon([points]);let l=Infinity,t=Infinity,r=-Infinity,d=-Infinity;for(const [x,y] of hull){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>d)d=y;}
    return {hulls:[hull],z0:lo,z1:hi,box:drawnBox([[l,t],[r,d]],view,lo===hi?[view.k(hi)]:[view.k(lo),view.k(hi)]),eye:view.camera,bias,world:true,body};
}
function nearest([px,py],a,b){const ex=b[0]-a[0],ey=b[1]-a[1],L=ex*ex+ey*ey,t=L?Math.max(0,Math.min(1,((px-a[0])*ex+(py-a[1])*ey)/L)):0;return Math.hypot(a[0]+ex*t-px,a[1]+ey*t-py);}
// A tipped bone's steps, kept between frames: the pitch's cosine and the lean are rounded to 1/256 (under a tenth of
// a unit along a 20-unit limb), so a bone holding still or swinging slowly draws the same steps object frame after
// frame, and what is worked out once per drawing (its paths, its footprints for the occlusion order) is found again.
const SHORTENED=new WeakMap(),Q=256,KEPT=48;
function shortened(steps,k,[lx,ly]){
    const qk=Math.round(k*Q),qx=Math.round(lx*Q),qy=Math.round(ly*Q),key=`${qk},${qx},${qy}`;
    let kept=SHORTENED.get(steps);if(!kept)SHORTENED.set(steps,kept=new Map());
    let out=kept.get(key);if(out)return out;
    if(kept.size>=KEPT)kept.delete(kept.keys().next().value);   // the oldest goes: a limb sweeps through many, then comes back to few
    kept.set(key,out=foreshorten(steps,qk/Q,[qx/Q,qy/Q]));return out;
}
/**
 * Steps seen along a tilted bone: every place along x (a step's x, from, to and points) is shortened by `k`,
 * the cosine of the bone's pitch, and slanted by `lean` ([x, y] per unit of x, for a leaning view), and every size is kept, because body parts are round: a leg pointing
 * straight down is seen from above as the circle at its end, not as a squashed sliver.
 */
export function foreshorten(steps,k,[lx,ly]=[0,0]){
    const p=v=>Array.isArray(v)&&v.length===2&&typeof v[0]==='number'&&typeof v[1]==='number'?[v[0]*(k+lx),v[1]+v[0]*ly]:v;
    return steps.map(step=>{const out={...step};
        if(typeof out.x==='number'){if(ly&&(out.y===undefined||typeof out.y==='number'))out.y=(out.y??0)+out.x*ly;out.x*=k+lx;}
        for(const key of ['from','to'])if(out[key]!==undefined)out[key]=p(out[key]);
        if(Array.isArray(out.points))out.points=out.points.map(p);if(out.shape==='group'&&Array.isArray(out.steps)){out.steps=foreshorten(out.steps,k,[lx,ly]);if(out.clip)[out.clip]=foreshorten([out.clip],k,[lx,ly]);}return out;});
}
/**
 * How a tipped bone slants when the view leans: per unit along the bone, the extra offset (in the part's own
 * frame and scale) that carries a point from the plane of the joint's height to where its own height is
 * drawn. `rise` is the height gained per unit along the bone.
 */
function boneLean(view,{at,rotation,scale},z,rise){
    const k=view.k(z),d=(view.k(z+rise)-view.k(z-rise))/(2*k),[cx,cy]=view.camera,wx=(at[0]-cx)*d,wy=(at[1]-cy)*d;
    const cos=Math.cos(rotation),sin=Math.sin(rotation),[sx,sy]=typeof scale==='number'?[scale,scale]:scale;
    return [(wx*cos+wy*sin)/sx,(-wx*sin+wy*cos)/sy];
}
const LAST_MESH=new WeakMap();
/**
 * A step with `mesh: {name, vertices}` takes its points from a live mesh the entity carries (a garment's cloth):
 * those vertices, in order, brought from the world into the part's own frame (and out of its foreshortening).
 * A shape placed at one spot (`x`, `y`: an ellipse, a group) moves to its one vertex, or midway between its two and
 * turned along them. Without the mesh (off the world: a portrait, a chart) it keeps its own `points` or spot, the rest shape.
 */
function meshSteps(entity,steps,place,fore,meshes){
    // Keep one local pose per entity and drawing. A resting mesh can reuse its
    // cached outlines. Read the current vertices even when the caller reuses an array.
    let poses=LAST_MESH.get(entity);if(!poses)LAST_MESH.set(entity,poses=new WeakMap());
    const previous=poses.get(steps);
    const [sx,sy]=typeof place.scale==='number'?[place.scale,place.scale]:place.scale,c=Math.cos(place.rotation),s=Math.sin(place.rotation),[ax,ay]=place.at;
    const next=steps.map((step,index)=>{
        if(!step?.mesh)return step;
        const {name,vertices}=readMesh(step.mesh),world=meshes(name);if(!world)return step;
        const points=vertices.map(i=>{const p=world[i];if(!p)throw new TypeError(`Mesh ${name} has no vertex ${i}`);const dx=p[0]-ax,dy=p[1]-ay;return [(dx*c+dy*s)/sx/fore,(-dx*s+dy*c)/sy];});
        const last=previous?.[index]===step?null:previous?.[index];
        if(step.points!==undefined||step.x===undefined){
            if(last?.points?.length===points.length&&points.every(([x,y],i)=>Object.is(x,last.points[i][0])&&Object.is(y,last.points[i][1])))return last;
            return {...step,points};
        }
        // A single anchor follows one vertex. A pair also turns the shape.
        const [[x0,y0],end]=points;
        if(!end)return last&&Object.is(x0,last.x)&&Object.is(y0,last.y)?last:{...step,x:x0,y:y0};
        const [x1,y1]=end,x=(x0+x1)/2,y=(y0+y1)/2,rotation=Math.atan2(y1-y0,x1-x0);
        return last&&Object.is(x,last.x)&&Object.is(y,last.y)&&Object.is(rotation,last.rotation)?last:{...step,x,y,rotation};
    });
    if(previous&&next.every((step,i)=>step===previous[i]))return previous;
    poses.set(steps,next);return next;
}
function layerSteps(layer,source){return layer.steps??resource(source,layer.drawing,'drawing').steps;}
// A material record, with a texture its paint repeats named in the material's own library when written bare.
const QUALIFIED=new WeakMap();
function lookMaterials(source,library,profiler){
    const read=name=>materialOf(source,qualifyResource(name,library??name));
    return profiler?name=>profiler.measure('rendering.looks.materials',()=>read(name)):read;
}
function materialOf(source,id){
    const m=resource(source,id,'material');let out=QUALIFIED.get(m);if(out)return out;
    const paint=p=>p&&typeof p==='object'&&p.type==='pattern'&&typeof p.texture==='string'?{...p,texture:qualifyResource(p.texture,id)}:p;
    out={...m,fill:paint(m.fill),stroke:paint(m.stroke)};if(m.fill===undefined)delete out.fill;if(m.stroke===undefined)delete out.stroke;
    if(Array.isArray(m.covers))out.covers=m.covers.map(c=>qualifyResource(c,id));QUALIFIED.set(m,out);return out;
}
function resource(source,id,kind){const value=source.getResource(id);if(value.kind!==kind)throw new TypeError(`${id} is a ${value.kind}, not a ${kind}`);return value;}


// ----- Weather covers -------------------------------------------------------------------------------
// A registry's weather covers, read once each: {state, stages: [{paint, from, to}]}, each stage's paint its material's.
const RESOLVERS=new WeakMap();
function coverResolver(source){
    let fn=RESOLVERS.get(source);if(fn)return fn;const seen=new Map();
    fn=id=>{if(seen.has(id))return seen.get(id);
        const record=readWeatherCover(resource(source,id,'weather_cover'),id);
        const out={state:record.state,stages:record.stages.map(st=>{const m=materialOf(source,qualifyResource(st.material,id)),paint={};for(const k of MATERIAL.paint)if(m[k]!==undefined)paint[k]=m[k];return {paint,from:st.from,to:st.to,replaces:st.replaces,whole:st.whole};})};
        seen.set(id,out);return out;};
    RESOLVERS.set(source,fn);return fn;
}
// The tops covers of the states that have cover now: [state, cover id, above] (or null).
function weatherTops(tops,amounts){
    if(!tops)return null;if(typeof tops!=='object'||Array.isArray(tops))throw new TypeError('Weather tops is {state: {cover: weather_cover id, above}}');
    const out=[];for(const [state,t] of Object.entries(tops)){
        if(!t||typeof t.cover!=='string'||!t.cover||!(Number.isFinite(t.above??0)&&(t.above??0)>=0))throw new TypeError(`Weather tops ${state} is {cover: a weather_cover id, above: world units}`);
        if(amounts[state]>0)out.push([state,t.cover,t.above??0]);}
    return out.length?out:null;
}
// A walled layer's top under the weather's tops covers (those it stands over `above`): its outline in its top's plane (`plane`, or flat), once per stage shown.
function topCover(steps,values,follow,place,plane,tops,laid,z1){
    const loops=sideLoops(steps,values,follow);if(!loops.length)return [];
    const scene=new artScene();if(plane)scene.enter({matrix:plane});
    for(const [state,id,above] of tops){if(!(z1>above))continue;const c=laid.cover(id),a=laid.amounts[state];
        for(const [stage,k] of shownStages(c.stages,a).stages)scene.draw(loops.map(points=>({shape:'polygon',points,...stage.paint,alpha:(stage.paint.alpha??1)*k})),{...place});}
    if(plane)scene.leave();return scene.finish();
}
// Whether a drawing has a step whose material takes a weather cover, once per steps list (as glowing).
const COVERED=new WeakMap();
function covered(steps,materials,values={}){
    let v=COVERED.get(steps);if(v!==undefined)return v;let looked=false;
    const material=name=>{if(name.startsWith('$')){looked=true;name=values[name.slice(1)];if(typeof name!=='string'||!name||name.startsWith('$'))return null;}return materials(name);};
    const walk=list=>list.some(st=>st?.shape==='group'?Array.isArray(st.steps)&&walk(st.steps):typeof st?.material==='string'&&!!material(st.material)?.covers?.length);
    v=Array.isArray(steps)&&walk(steps);if(!looked)COVERED.set(steps,v);return v;
}

// ----- Still art ------------------------------------------------------------------------------------
// A layer's art, painted once: its key names its steps (by identity) and its look values, its bounds hold every
// shape with room for strokes, blurs and shadows, and `build` draws it at the origin. One record per steps and look.
const STILL_AREA=800*800;   // the most a still picture covers, in square world units
const PLAIN_AREA=256*256,PLAIN_STEPS=3,PLAIN_SHAPES=new Set(['rectangle','circle','ellipse','polygon']);
// A wide drawing of a few plain shapes (a wall's top, a slab) costs less drawn than kept: one rectangle 700 units across is 21 MB as a picture at zoom 4.
const plainArt=(steps,area)=>area>=PLAIN_AREA&&steps.length<=PLAIN_STEPS&&steps.every(st=>PLAIN_SHAPES.has(st?.shape)&&!st.material&&!st.shadow&&!st.blur&&st.fill?.type!=='pattern');
const STILL=new WeakMap(),STEPS_ID=new WeakMap(),VALUES_KEY=new WeakMap();
// Two 32-bit hashes of the drawing's text and its length: a name for its content, made once per steps list.
function contentKey(steps){const t=JSON.stringify(steps);let a=2166136261,b=5381;for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;}return `${(a>>>0).toString(36)}${(b>>>0).toString(36)}.${t.length}`;}
function stillArt(steps,values,materials,rotation,laid=null){
    if(!Array.isArray(steps)||!steps.length||hasText(steps))return null;   // text's width is the font's: no sure bounds
    // a step with a shoulder is shaded from the world's light, so its picture is drawn for the way the thing faces,
    // one for each of SHOULDER_TURNS headings (the shade off by under 6 degrees at most)
    const turn=(SHOULDERED.get(steps)??(SHOULDERED.set(steps,shouldered(steps)),SHOULDERED.get(steps)))?((Math.round((rotation||0)/(2*Math.PI)*SHOULDER_TURNS)%SHOULDER_TURNS)+SHOULDER_TURNS)%SHOULDER_TURNS:-1;
    const art=stillAt(steps,values,materials,laid);
    if(!art||turn<0)return art;
    const turns=art.turns??=[];if(turns[turn])return turns[turn];
    const a=-turn/SHOULDER_TURNS*2*Math.PI,[lx,ly]=SHOULDER_LIGHT,light=[Math.cos(a)*lx-Math.sin(a)*ly,Math.sin(a)*lx+Math.cos(a)*ly];
    return turns[turn]={key:`${art.key}:${turn}`,bounds:art.bounds,build:()=>{const scene=new artScene();scene.light=light;scene.weather=laid;return scene.draw(steps,{values,materials}).finish();}};
}
const SHOULDER_TURNS=32;
function stillAt(steps,values,materials,laid=null){
    let byValues=STILL.get(steps);if(!byValues)STILL.set(steps,byValues=new Map());
    const vk=(values&&typeof values==='object'?(VALUES_KEY.get(values)??(VALUES_KEY.set(values,JSON.stringify(values)),VALUES_KEY.get(values))):'')+(laid?`~${coverKey(laid.amounts)}`:'');
    if(byValues.has(vk))return byValues.get(vk);
    let id=STEPS_ID.get(steps);if(id===undefined)STEPS_ID.set(steps,id=contentKey(steps));   // by content: copies of one drawing share it
    const points=drawingOutline(steps,{values}).flatMap(p=>p.points);let art=null;
    if(points.length){
        let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const [x,y] of points){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
        const pad=reach(steps)+1;
        // a big flat layer (a roof, a lawn) draws cheaply as shapes, and as a picture would crowd small, busy art out of the cache
        const area=(x1-x0+2*pad)*(y1-y0+2*pad);
        if(area<=STILL_AREA&&!plainArt(steps,area))art={key:`still:${id}:${vk}`,bounds:[x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad],build:()=>{const scene=new artScene();scene.weather=laid;return scene.draw(steps,{values,materials}).finish();}};
    }
    byValues.set(vk,art);return art;
}
const hasText=steps=>steps.some(st=>st&&(st.shape==='text'||(st.shape==='group'&&Array.isArray(st.steps)&&hasText(st.steps))));
// How far past its outline a drawing can paint: its widest stroke, its softest blur or shadow.
function reach(steps){let r=0;for(const st of steps){if(!st||typeof st!=='object')continue;r=Math.max(r,(+st.line_width||0)/2,(+st.blur||0)*3,st.shadow?(+st.shadow.blur||0)*3+Math.hypot(...(st.shadow.offset??[0,0])):0);if(st.shape==='group'&&Array.isArray(st.steps))r=Math.max(r,reach(st.steps)*Math.max(1,Math.abs(+(Array.isArray(st.scale)?Math.max(...st.scale):st.scale??1))));}return r;}
// The matrix a place draws under: moved to `at`, turned by `rotation`, scaled.
function placeMatrix({at,rotation,scale}){const [sx,sy]=typeof scale==='number'?[scale,scale]:scale,c=Math.cos(rotation),s=Math.sin(rotation);return [c*sx,s*sx,-s*sy,c*sy,at[0],at[1]];}

// ----- Geometry -------------------------------------------------------------------------------------
const compose=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const apply=(m,[x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
// The sample counts are bounded by facets. Only the radii and turn change with the pose.
const RINGS=new Map();
function ring(x,y,rx,ry,turn=0,n=SAMPLES){
    let unit=RINGS.get(n);
    if(!unit){
        unit=Array.from({length:n},(_,i)=>{const a=i/n*Math.PI*2;return [Math.cos(a),Math.sin(a)];});
        RINGS.set(n,unit);
    }
    const c=Math.cos(turn),s=Math.sin(turn);
    return unit.map(([u,v])=>{const px=u*rx,py=v*ry;return [x+px*c-py*s,y+px*s+py*c];});
}
// How many points round a curve of radius r when walls stand on it: about one every 3 units, 16 to 96.
const facets=r=>Math.max(16,Math.min(96,Math.ceil(2*Math.PI*Math.abs(r)/3)));
/** A rounded rectangle's outline: each corner a quarter circle of `n` steps (clockwise from the top left, y down). */
function roundedRect(x,y,w,h,r,n){
    const rr=Math.max(0,Math.min(Math.abs(r),Math.abs(w)/2,Math.abs(h)/2));if(!(rr>0))return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    const out=[],corner=(cx,cy,a0)=>{for(let i=0;i<=n;i++){const a=a0+i/n*Math.PI/2;out.push([cx+Math.cos(a)*rr,cy+Math.sin(a)*rr]);}};
    corner(x+w-rr,y+rr,-Math.PI/2);corner(x+w-rr,y+h-rr,0);corner(x+rr,y+h-rr,Math.PI/2);corner(x+rr,y+rr,Math.PI);return out;
}
/** A step's outline. `fine`: as walls stand on it, its curves faceted to their size and a rectangle's corners rounded. */
function outline(step,fine=false){
    const {shape,x=0,y=0}=step;
    switch(shape){
        case 'rectangle':return fine&&step.radius?roundedRect(x,y,step.width,step.height,step.radius,Math.max(3,Math.ceil(facets(step.radius)/4))):[[x,y],[x+step.width,y],[x+step.width,y+step.height],[x,y+step.height]];
        case 'circle':return ring(x,y,step.radius,step.radius,0,fine?facets(step.radius):SAMPLES);
        case 'ellipse':return ring(x,y,step.radius_x,step.radius_y,step.rotation??0,fine?facets(Math.max(step.radius_x,step.radius_y)):SAMPLES);
        case 'capsule':return [...ring(...step.from,step.radius,step.radius),...ring(...step.to,step.radius,step.radius)];
        case 'limb':{const [r0,rb,r1]=step.radii,t=step.belly_at??.3,m=[step.from[0]+(step.to[0]-step.from[0])*t,step.from[1]+(step.to[1]-step.from[1])*t];return [...ring(...step.from,r0,r0),...ring(...m,rb,rb),...ring(...step.to,r1,r1)];}
        case 'line':return step.offset?beside(step.points,step.offset):step.points.map(p=>[...p]);
        case 'polygon':case 'curve':return step.points.map(p=>[...p]);
        case 'glow':return ring(x,y,step.radius,step.radius);
        case 'ground_shadow':return ring(x,y,step.radius_x,step.radius_y);
        case 'text':{const size=step.size??16,w=String(step.text).length*size*.6;return [[x,y-size],[x+w,y-size],[x+w,y],[x,y]];}
    }
    return [];
}
function fit(points,bounds){
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const [x,y] of points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
    const centre=[(left+right)/2,(top+bottom)/2],w=right-left,h=bottom-top;
    const circle=()=>({shape_type:'circle',radius:Math.max(1e-6,...points.map(([x,y])=>Math.hypot(x-centre[0],y-centre[1]))),local_position:centre});
    if(bounds==='circle')return circle();
    if(bounds==='box')return w>0&&h>0?{shape_type:'box',dimensions:[w,h],local_position:centre}:circle();
    if(bounds==='capsule'){
        const r=Math.min(w,h)/2,half=Math.max(w,h)/2-r;if(!(r>0)||half<1e-6)return circle();
        const [cx,cy]=centre;return {shape_type:'capsule',radius:r,points:w>=h?[[cx-half,cy],[cx+half,cy]]:[[cx,cy-half],[cx,cy+half]]};
    }
    const hull=convexHull(points);return hull.length>=3?{shape_type:'polygon',points:hull}:circle();
}
// Coalesce points at six decimal places, keeping the last as before. Most loops
// have no points close enough to share a key. Scan in x order and fall back to
// the exact keys for close pairs or a dense column (bound the scan to linear work).
function sortedVertices(points){
    const order=(a,b)=>a[0]-b[0]||a[1]-b[1],sorted=points.slice().sort(order);
    let budget=points.length;
    for(let i=1;i<sorted.length;i++){
        const [x,y]=sorted[i];
        for(let j=i-1;j>=0&&x-sorted[j][0]<=1e-6;j--){
            if(--budget<0||Math.abs(y-sorted[j][1])<=1e-6){
                return [...new Map(points.map(q=>[`${q[0].toFixed(6)},${q[1].toFixed(6)}`,q])).values()].sort(order);
            }
        }
    }
    return sorted;
}
/** The convex hull, counter-clockwise, with no three points in a line. */
function convexHull(points){
    const p=sortedVertices(points);
    if(p.length<3)return p;
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),half=list=>{const out=[];for(const q of list){while(out.length>=2&&cross(out[out.length-2],out[out.length-1],q)<=1e-9)out.pop();out.push(q);}out.pop();return out;};
    return [...half(p),...half([...p].reverse())];
}

const SHOULDERED=new WeakMap();
/** Whether any step (in a group too) carries a `shoulder`. */
function shouldered(steps){return steps.some(step=>step&&(step.shoulder!==undefined||(step.shape==='group'&&Array.isArray(step.steps)&&shouldered(step.steps))));}
