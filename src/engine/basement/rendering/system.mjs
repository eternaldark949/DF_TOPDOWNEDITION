// ===== LV0 BASEMENT =====
import {coverAmounts,coverKey} from './covers.mjs';
import {viewAhead,aheadOf} from './camera.mjs';
import {groundCell} from './floor-batch.mjs';
import {pendingPaints,checkPictureLimit} from './picture-store.mjs';
import {renderFrame} from './frame.mjs';
import {geometry,material,requirements,retainPath} from './packets.mjs';
import {effect,effectStack,effectsAt,effectNeeds,effectTargets} from './effects.mjs';
import {color,finite,identifier,freezeData,CAPABILITIES} from './values.mjs';
import {readColor} from './colors.mjs';
import {artScene} from './art.mjs';
import {drawLook,drawComponents,componentCovers,carriedLookSolid,entityLeaningView,fallen,bodyFingerprint,bodyStamp,floorTiles,tileShapes,FLOOR_TILE,FLOOR_DENSITY} from './looks.mjs';
import {heightView} from './height.mjs';
import {occlusionOrder,orderLooks} from './depth.mjs';
import {createLightLayerParts,entityLights,reach,lightGroupOf,groundLightPackets} from './lighting.mjs';
import {lightFade} from './light-fade.mjs';
import {GLARE,glarePackets,readGlare} from './glare.mjs';
import {particlePackets,particleLayer} from './particles.mjs';
// A distant figure's sprites (`look.pose_picture`): frames a clip cycle, facings round, world units a patch of the screen,
// poses a second for a figure without a rig, world units round its outline, and how many sprites are kept.
const POSE=Object.freeze({frames:8,directions:16,spread:512,rate:12,margin:6,kept:768});
// Include off-screen sources up to the longest beam plus its offset on its owner.
const LIGHT_MARGIN=1400;
const OVER_ALL=1e9;   // the layer of what is drawn over everything in its pass (glare, particles)
const PICK_STEPS=Object.freeze([1,.75,.5,.25,0]);   // top first: what the camera sees of a tall thing is its top
const multiplyMatrix=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const BODY_DRIFT=.75,BODY_BUILDS=4,BODY_KEPT=256;   // a stamped body: how far (world units) its top or foot may stand off before it is made again, how many are made a frame, how many are kept

// A look's `heat` ({color, amount}: a body burning white-hot in night vision) turns every colour it is drawn in toward
// `color` by `amount` (0 to 1), its alpha kept; a gradient's stops turn too, a pattern stays as it is. Mixed colours
// are kept by setting, so a frame of hot bodies reads each colour once.
const HEAT_MEMO=new Map();
function readHeat(heat){
    if(!heat||typeof heat!=='object'||Array.isArray(heat))throw new TypeError('A look\'s heat is {color, amount}');
    const amount=heat.amount??1;if(!(Number.isFinite(amount)&&amount>=0&&amount<=1))throw new TypeError('A look\'s heat amount is from 0 to 1');
    const key=`${heat.color??'#ffffff'}|${amount}`;let out=HEAT_MEMO.get(key);
    if(!out){const [r,g,b]=readColor(heat.color??'#ffffff');if(HEAT_MEMO.size>64)HEAT_MEMO.clear();HEAT_MEMO.set(key,out={rgb:[r,g,b],amount,mixed:new Map()});}
    return out;
}
function heatColor(text,heat){
    let out=heat.mixed.get(text);if(out!==undefined)return out;
    const [r,g,b,a]=readColor(text),k=heat.amount,mix=(c,i)=>Math.round((c+(heat.rgb[i]-c)*k)*255);
    out=`rgba(${mix(r,0)}, ${mix(g,1)}, ${mix(b,2)}, ${+a.toFixed(4)})`;if(heat.mixed.size>2048)heat.mixed.clear();heat.mixed.set(text,out);return out;
}
function heatPaint(paint,heat){
    if(typeof paint==='string')return heatColor(paint,heat);
    if(paint&&(paint.type==='linear'||paint.type==='radial')&&Array.isArray(paint.stops))return {...paint,stops:paint.stops.map(([at,c])=>[at,typeof c==='string'?heatColor(c,heat):c])};
    return paint;
}
function heated(packet,heat){
    const m=packet.material;if(!m||heat.amount<=0)return packet;
    return {...packet,material:{...m,...(m.fill!==undefined?{fill:heatPaint(m.fill,heat)}:{}),...(m.stroke!=null?{stroke:heatPaint(m.stroke,heat)}:{})}};
}

function normalizeResource(description){
    if(!description||typeof description!=='object')throw new TypeError('A data resource descriptor is required');
    const type=description.type;
    if(type==='geometry')return freezeData({type,geometry:geometry(description.geometry)});
    if(type==='material')return freezeData({type,material:material(description.material)});
    if(!['image','target'].includes(type))throw new TypeError('Unknown rendering resource');
    if(type==='image'&&description.url!==undefined){if(typeof description.url!=='string'||!description.url)throw new TypeError('Image URL required');return Object.freeze({type,url:description.url});}
    const width=finite(description.width,'resource width',1),height=finite(description.height,'resource height',1);if(!Number.isInteger(width)||!Number.isInteger(height))throw new TypeError('Resource sizes must be integral');
    if(type==='target')return Object.freeze({type,width,height});
    const data=description.pixels;if((!Array.isArray(data)&&!ArrayBuffer.isView(data))||data.length!==width*height*4||Array.prototype.some.call(data,v=>!Number.isFinite(v)||v<0||v>255))throw new TypeError('Expected width*height*4 RGBA bytes');
    return Object.freeze({type,width,height,pixels:new Uint8ClampedArray(data)});
}
const methods=['initialize','resize','render','registerResource','releaseResource','getSurfaceBounds','measureText','dispose'];

/**
 * Backend selection and frame orchestration. Visibility uses the existing native world index.
 * Backends are a light switch: register each once, then `setRenderer(id)` swaps to it between frames,
 * carrying every resource across. Give `create_surface(renderer_id)` (the host makes a fresh canvas
 * for that backend and puts it on screen) and a switch needs no surface; `onSurfaceChanged` tells the
 * host which surface is live.
 */
export class renderSystem {
    #pictureLimit=null;#picturePlace=null;
    #poses=new Map();#outfits=new WeakMap();#outfitSerial=0;
    #createSurface=null;#sink=null;#only=null;#lean=null;#still=true;#floorKeys=new WeakMap();#bodies=new Map();#bodySerial=0;#bodyBuilds=0;#textures=new Map();#texturesWanted=[];#textureChain=Promise.resolve();#world;#camera;#frame=new renderFrame();#renderers=new Map();#resources=new Map();#backend=null;#backendId=null;#surface=null;
    #nightFade=null;
    #background='transparent';#effects=Object.freeze([]);#slots=new Map();#layerEffects=new Map();#collecting=false;#busy=false;#disposed=false;#generation=0;#last=null;#surfaceListeners=new Set();#frameListeners=new Set();#requirements=[];#visible=[];#over=[];#halos=new Map();#haloMemo=null;#lightsMemo=null;#clock={time:0,beat:null};#groupsOff=new Set();#shadows=null;#shadowCache=new WeakMap();
    constructor({physics_system,camera,create_surface=null}={}){if(create_surface!==null&&typeof create_surface!=='function')throw new TypeError('create_surface makes a surface for a renderer id');this.#createSurface=create_surface;if(!physics_system?.queryEntitiesInBounds||!camera?.getView)throw new TypeError('renderSystem requires native world and camera');this.#world=physics_system;this.#camera=camera;}
    get renderer_id(){return this.#backendId;}
    get disposed(){return this.#disposed;}
    #live(){if(this.#disposed)throw new Error('renderSystem is disposed');}
    #boundary(){this.#live();if(this.#collecting||this.#busy)throw new Error('Rendering resources/backend changes require an idle boundary');}
    registerRenderer(renderer_id,Constructor){this.#boundary();identifier(renderer_id);if(typeof Constructor!=='function')throw new TypeError('Register a renderer class');if(this.#renderers.has(renderer_id))throw new Error('Renderer already registered');this.#renderers.set(renderer_id,Constructor);return this;}
    listRenderers(){return [...this.#renderers.keys()];}
    getCapabilities(){this.#live();return Object.freeze(this.#backend?[...this.#backend.capabilities]:[]);}
    getSurfaceBounds(){this.#live();return this.#backend?.getSurfaceBounds()??Object.freeze({left:0,top:0,width:this.#camera.viewport.width,height:this.#camera.viewport.height});}
    onSurfaceChanged(handler){this.#boundary();if(typeof handler!=='function')throw new TypeError('Surface handler must be a function');this.#surfaceListeners.add(handler);return ()=>this.#surfaceListeners.delete(handler);}
    onFrameRendered(handler){this.#boundary();if(typeof handler!=='function')throw new TypeError('Frame handler must be a function');this.#frameListeners.add(handler);return ()=>this.#frameListeners.delete(handler);}
    /** The backend now drawing, or null. */
    getRenderer(){this.#live();return this.#backendId;}
    async setRenderer(renderer_id,{surface}={}){
        this.#boundary();const Constructor=this.#renderers.get(renderer_id);if(!Constructor)throw new Error('Unknown renderer');
        if(renderer_id===this.#backendId&&surface===undefined)return;
        if(surface===undefined&&this.#createSurface)surface=this.#createSurface(renderer_id);
        if(this.#backend&&surface!=null&&surface===this.#surface){if(renderer_id===this.#backendId)return;throw new Error('A different backend requires a fresh surface; context types cannot share a canvas');}
        this.#busy=true;const generation=this.#generation;let next=null,installed=false;
        try{
            next=new Constructor();for(const method of methods)if(typeof next[method]!=='function')throw new TypeError(`Renderer is missing ${method}`);
            if(!Array.isArray(next.capabilities)||next.capabilities.some(v=>!CAPABILITIES.includes(v)))throw new TypeError(`Renderer must declare capabilities among ${CAPABILITIES.join(', ')}`);
            await next.initialize(surface,{viewport:this.#camera.viewport});
            for(const [id,resource]of this.#resources)await next.registerResource(id,resource);
            if(this.#disposed||generation!==this.#generation)throw new Error('Renderer preparation was cancelled');
            if(this.#pictureLimit!==null)next.setPictureLimit?.(this.#pictureLimit);
            next.setPicturePlace?.(this.#picturePlace);
            const old=this.#backend;this.#backend=next;this.#backendId=renderer_id;this.#surface=surface;installed=true;
            for(const entry of this.#textures.values())if(entry.state==='painted')entry.state='ready';
            const errors=[];
            try{old?.dispose();}catch(error){errors.push(error);}
            for(const handler of this.#surfaceListeners)try{handler(Object.freeze({surface,renderer_id}));}catch(error){errors.push(error);}
            if(errors.length)throw new AggregateError(errors,'Renderer installed; surface notification/old-backend cleanup failed');
        }finally{try{if(next&&!installed)next.dispose();}finally{this.#busy=false;}}
    }
    async registerResource(resource_id,description){
        this.#boundary();identifier(resource_id);const normalized=normalizeResource(description),generation=this.#generation;this.#busy=true;
        try{if(this.#backend)await this.#backend.registerResource(resource_id,normalized);if(this.#disposed||generation!==this.#generation)throw new Error('Resource registration was cancelled');this.#resources.set(resource_id,normalized);}
        finally{this.#busy=false;}return resource_id;
    }
    releaseResource(resource_id){this.#boundary();if(!this.#resources.has(resource_id))return false;this.#backend?.releaseResource(resource_id);return this.#resources.delete(resource_id);}
    /** One line of text's width, ascent and descent ({width, ascent, descent}) as the live backend draws it. */
    measureText(text,font={}){this.#live();if(!this.#backend)throw new Error('Measure text with a renderer set');return this.#backend.measureText(String(text),font);}
    listResources(){return [...this.#resources.keys()];}
    #resource(id,types){const data=this.#resources.get(id);if(!data||!(Array.isArray(types)?types:[types]).includes(data.type))throw new Error(`Missing or incompatible rendering resource: ${id}`);return data;}
    resize(dimensions){
        this.#boundary();const old=this.#camera.viewport;
        this.#camera.setViewport(dimensions);
        try{this.#backend?.resize(this.#camera.viewport);}catch(error){this.#camera.setViewport(old);throw error;}return this;
    }
    /** The height view now drawn (a heightView at the camera), or null when everything draws flat. */
    heightViewAt(blend=1){return this.#height?new heightView({camera:this.#camera.getView(blend).position,...this.#height}):null;}
    /** The camera's viewport ({width, height, pixel_ratio}) and the world bounds it sees. */
    getViewport(){return this.#camera.viewport;}
    getVisibleBounds(blend=1,margin=0){return this.#camera.getVisibleBounds({blend,margin});}
    getVisibleEntities({blend=1,margin=0,...options}={},results=[]){this.#live();return this.#world.queryEntitiesInBounds({...options,bounds:this.#camera.getVisibleBounds({blend,margin}),bounds_type:'render'},results);}
    /**
     * Leans heights toward the camera, the way a camera `eye` world units above the ground sees them:
     * each component layer draws in the plane of its top, scaled about the camera, and a layer with
     * `sides` shows its walls. `lean` exaggerates (or softens) it. null draws everything flat.
     */
    setHeightView(options){this.#live();if(options===null){this.#lean=null;this.#camera.setHeightView?.(null);return this;}const {eye,lean=1}=options??{};new heightView({camera:[0,0],eye,lean}).k(0);if(!(eye>0))throw new RangeError('A height view needs an eye above the ground');this.#lean={eye,lean};this.#camera.setHeightView?.(this.#lean);return this;}
    getHeightView(){const h=this.#height;return h?{...h}:null;}
    // The camera's height view when it keeps one (so camera.setHeightView and this agree), else this system's.
    get #height(){return this.#camera.getHeightView?this.#camera.getHeightView():this.#lean;}
    /** Still pictures (on by default where the renderer draws pictures): each component layer that is not on a tipped bone is
     *  painted once into a picture, per its steps and look, and stamped under its place every frame, so detailed furniture
     *  costs one image a layer. Off, every shape is drawn every frame. */
    setStillPictures(on){this.#live();this.#still=!!on;return this;}
    getStillPictures(){return this.#still;}
    /**
     * A paint that names a texture, `{type: 'pattern', texture, values, scale, rotation, offset, repeat}`, as the pattern
     * the backend draws: the texture resource's tile, painted once for these values into a target of its own and
     * repeated, `pixels_per_unit` pixels to a world unit, turned by `rotation`, scaled by `scale` and moved by `offset`
     * in the shape's space. The first frame a tile is asked for it is not painted yet, so the texture's `base` colour
     * stands in; its target is made after that frame and painted at the start of the next. Any other paint is returned.
     */
    resolvePaint(paint){return this.#paint(paint);}
    #paint(paint,building){
        if(!paint||typeof paint!=='object'||paint.type!=='pattern'||paint.texture===undefined)return paint;
        const id=paint.texture,texture=this.#world.elements.asset_library.getResource(id);if(texture?.kind!=='texture')throw new TypeError(`${id} is not a texture`);
        const values={...(texture.values??{}),...(paint.values??{})},key=`${id} ${JSON.stringify(values)}`;let entry=this.#textures.get(key);
        if(!entry){const ppu=texture.pixels_per_unit??4,[w,h]=texture.size;entry={key,resource_id:`texture:${this.#textures.size}:${id}`,size:[w,h],pixels:[Math.max(1,Math.round(w*ppu)),Math.max(1,Math.round(h*ppu))],ppu,steps:texture.steps,values,state:'wanted'};this.#textures.set(key,entry);this.#texturesWanted.push(entry);}
        if(entry.state!=='painted'){
            if(building){
                let waiting=pendingPaints.get(building);
                if(!waiting)pendingPaints.set(building,waiting=new Set());
                waiting.add(entry);
            }
            return texture.base;
        }
        const scale=paint.scale??1,turn=paint.rotation??0,[ox,oy]=paint.offset??[0,0],[sx,sy]=[entry.size[0]/entry.pixels[0]*scale,entry.size[1]/entry.pixels[1]*scale],c=Math.cos(turn),s=Math.sin(turn);
        return {type:'pattern',image:entry.resource_id,repeat:paint.repeat??'repeat',matrix:[c*sx,s*sx,-s*sy,c*sy,ox,oy]};
    }
    #picturePackets(packets){
        const out=[];
        for(const packet of packets)out.push(this.#textured(packet,out));
        return out;
    }
    #textured(packet,building){const m=packet.material;if(!m)return packet;const fill=this.#paint(m.fill,building),stroke=this.#paint(m.stroke,building);return fill===m.fill&&stroke===m.stroke?packet:{...packet,material:{...m,fill,stroke}};}
    // After a frame: make a target for each tile asked for (a target is made at once; the promise settles before the next frame).
    /** Settles once every tile asked for so far has its target (for tests and loading screens). */
    texturesReady(){return this.#textureChain;}
    #registerTextures(){
        for(const entry of this.#texturesWanted.splice(0)){entry.state='registering';
            this.#textureChain=this.#textureChain.then(()=>this.registerResource(entry.resource_id,{type:'target',width:entry.pixels[0],height:entry.pixels[1]})).then(()=>{entry.state='ready';},error=>{entry.state='failed';entry.error=error;});}
    }
    // At the start of a frame: paint every tile whose target is ready, before anything that repeats it. A tile's
    // shapes are drawn nine times, shifted a tile each way, so a shape across an edge comes back on the other side.
    #paintTextures(frame){
        for(const entry of this.#textures.values()){if(entry.state!=='ready'||!this.#backend)continue;
            const [pw,ph]=entry.pixels,[w,h]=entry.size,scene=new artScene();
            for(const dx of [-w,0,w])for(const dy of [-h,0,h])scene.draw(entry.steps,{at:[dx*pw/w,dy*ph/h],scale:[pw/w,ph/h],values:entry.values});
            frame.beginPass({target_id:entry.resource_id,clear_color:'transparent',viewport:{width:pw,height:ph}});
            for(const packet of scene.finish())frame.submit({...packet,space:'screen'});
            frame.endPass();entry.state='painted';
        }
    }
    /** An entity's live meshes for drawComponents: a cloth it carries (a garment's train), by name, where it is drawn now. */
    #meshes(entity,blend){
        const world=this.#world;if(!entity.body||!world.findCloth)return null;
        // read once a draw: every step drawn through a cloth (hair has dozens) asks for the same points
        const seen=new Map();
        return name=>{if(seen.has(name))return seen.get(name);const id=world.findCloth(entity,name),points=id===null?null:world.getClothPoints?world.getClothPoints(id,blend):world.getClothState(id,[],blend).map(state=>state.position);seen.set(name,points);return points;};
    }
    /** Draws every visible entity's look (a `drawing` asset) and its components into the open frame, at its `look.layer` and `look.depth`; a component layer's depth adds its height, so higher parts draw over lower ones. `time` (seconds of play) sets where pulsing layers are in their pulse, and with `beat` (the music's beats, audio.musicBeat(), or null) where animated lights are (setLightClock). With `weather` ({cover: {state: 0..1}, tops: {state: weather_cover id}}, the world's weather's covers: worldWeather.covers()) the covers are laid: each covered material's (`covers`) stages over its shapes, and `tops` over every walled part's top (covers.mjs). Returns how many entities it drew. */
    drawLooks(blend=1,{covers=null,faces=false,time=0,beat=null,weather=null,glass=null}={}){
        this.#live();if(!this.#collecting)throw new Error('Draw looks inside an open render frame');this.setLightClock({time,beat});
        const source=this.#world.elements.asset_library,view=this.#height?new heightView({camera:this.#camera.getView(blend).position,...this.#height}):null;let drawn=0,shown=null,grounded=false;this.#over=[];this.#bodyBuilds=0;this.#halos=new Map();if(covers!==null&&!(Number.isFinite(covers)))throw new TypeError('covers is the height (world units) a part stands over to cover the light under it');
        const profiler=this.#world.profiler?.recording?this.#world.profiler:null;
        const cover=weather?coverKey(coverAmounts(weather.cover)):'';
        const visible=profiler?profiler.measure('rendering.looks.visibility',()=>this.getVisibleEntities({blend},this.#visible)):this.getVisibleEntities({blend},this.#visible);
        // whoever sits (`rests_on`, the ids of what they sit on) is drawn after it where the two fill the same space (depth.mjs)
        let seats=null;for(const {entity} of visible){const on=entity?.get('rests_on');if(on)for(const id of on)(seats??=new Set()).add(id);}
        for(const {entity} of visible){
            if(!entity||(this.#only&&!this.#only.has(entity)))continue;
            const on=seats&&(entity.get('rests_on')??entity.parent?.get('rests_on')),of=seats?.has(entity.entity_id)?entity.entity_id:undefined;
            const settle=solid=>{if(solid){if(on)solid.on=on;if(of!==undefined)solid.of=of;}};
            if(!grounded&&entity.get('emission')?.ground!==undefined)grounded=true;
            const look=entity.get('look',{}),layer=look.layer??0,depth=look.depth??0,fade=look.opacity??1;let drew=false;
            if(!(fade>0))continue;   // (`opacity` 0..1 fades the whole look: a body going)
            const heat=look.heat?readHeat(look.heat):null;
            const halo=look.halo?(profiler?profiler.measure('rendering.looks.effects',()=>this.#haloOf(look.halo)):this.#haloOf(look.halo)):null,ring=halo?this.#halos.get(halo.key)??this.#halos.set(halo.key,{effect:halo.effect,packets:[]}).get(halo.key):null;
            const put=from=>{
                if(on||of!==undefined)settle(from.solid);
                const packet=heat&&from.type!=='picture'?heated(from,heat):from,m=packet.material;
                const ready=this.#sink?packet:profiler&&(m?.fill?.texture!==undefined||m?.stroke?.texture!==undefined)
                    ?profiler.measure('rendering.looks.materials',()=>this.#textured(packet)):this.#textured(packet);
                const shown=fade<1?{...ready,opacity:(ready.opacity??1)*Math.min(1,fade)}:ready;
                if(this.#sink)this.#sink.push(shown);else this.#frame.submit(shown);
                if(ring)ring.packets.push(shown);
            };
            if(entity.assets?.drawing){
                const scene=new artScene();
                const drawnLook=profiler?profiler.measure('rendering.looks.artwork',()=>drawLook(scene,entity,source,blend,{view,profiler})):drawLook(scene,entity,source,blend,{view});
                if(drawnLook){
                    const z=entity.world_elevation??0,solid=view&&entity.parent?carriedLookSolid(entity,source,blend,view):null;
                    const submit=()=>{for(const packet of scene.finish())put({...packet,layer,depth:depth+z,solid});};
                    if(profiler)profiler.measure('rendering.looks.submission',submit);else submit();
                    drew=true;
                }
            }
            if(entity.has('components')){
                let pose;const rigs=this.#world.rigs,joints=name=>{pose??=rigs?.getRig(entity)?rigs.getPose(entity,{blend,world_space:true}):null;return pose?.joints[name]??null;};
                const pictures=!heat&&this.#still&&!!this.#backend?.capabilities.includes('picture'),screen=view?(shown??=this.#camera.getView(blend)):null;
                const night=covers!==null&&view,lit=!this.#groupsOff.size||this.lightGroupOn(lightGroupOf(entity));
                const meshes=this.#meshes(entity,blend);
                const detail=look.pose_picture;
                const sample=detail&&pictures&&screen&&screen.zoom<=detail.zoom&&!ring&&look.visible!==false
                    ?this.#samplePose(entity,look,view,blend,time,!!night&&lit,cover):null;
                if(sample?.cached){
                    this.#stampPose(sample.cached,sample,put,layer,depth);
                    drawn++;continue;
                }
                const options={joints,meshes,view,pictures:pictures&&!sample,screen,shines:night&&lit,covers:night?covers:null,faces:!!(night&&faces),time,weather,glass,profiler};
                // a rigid body standing still (a parked car) is one stamp of its whole look, walls and all, while it holds still
                if(pictures&&screen&&!ring&&!sample&&look.solid_body===true){
                    const stamped=profiler?profiler.measure('rendering.looks.stamps',()=>this.#stampBody(entity,look,source,view,blend,options,put,layer,depth)):this.#stampBody(entity,look,source,view,blend,options,put,layer,depth);
                    if(stamped){drawn++;continue;}
                }
                const parts=profiler?profiler.measure('rendering.looks.components',()=>drawComponents(entity,source,blend,options)):drawComponents(entity,source,blend,options);
                if(sample&&this.#savePose(entity,sample,parts,view,put,layer,depth)){
                    drawn++;continue;
                }
                if(on||of!==undefined)for(const part of parts){settle(part.solid);settle(part.cover_solid);for(const packet of part.sides)settle(packet.solid);}
                const submit=()=>{
                    for(const part of parts){
                        if(part.cover)this.#over.push({packet:part.cover,over:part.cover_low?'veil':'cover',height:part.peak,layer,depth:depth+part.depth,solid:part.cover_solid??null,at:entity.position,...(part.faces?{faces:part.faces}:{})});   // (at its base, before its own: under its walls' windows and its glowing steps, over what stands lower)
                        for(const packet of part.sides){if(packet.shine){this.#over.push({packet,over:'shine',layer,depth:depth+part.depth+packet.depth,solid:packet.solid??null});continue;}put({...packet,layer,depth:depth+part.depth+packet.depth});}
                        if(part.floor)this.#stampFloor(part.floor,put,ring,screen,view,layer,depth+part.top,part.solid??null);   // (before its glowing shapes, which lie on it)
                        for(const packet of part.packets){put({...packet,layer,depth:depth+part.top,solid:part.solid??null});if(packet.shine)this.#over.push({packet,over:'shine',layer,depth:depth+part.top,solid:part.solid??null});}
                        for(const packet of part.shines??[])this.#over.push({packet,over:'shine',layer,depth:depth+part.top,solid:part.solid??null});   // (a kept drawing's, joined)
                        if(part.picture){const {key,bounds,matrix,build}=part.picture;
                            put({type:'picture',picture:{key,bounds,matrix,layered:true,build:()=>this.#picturePackets(build())},layer,depth:depth+part.top,solid:part.solid??null});}
                        for(const packet of part.tops??[])put({...packet,layer,depth:depth+part.top,solid:part.solid??null});   // (the weather's cover on its top, after the top)
                        drew=true;}
                };
                if(profiler)profiler.measure('rendering.looks.submission',submit);else submit();
            }
            if(drew)drawn++;
        }
        // (a ground light's colour on the floor at its layer, so whoever stands on it draws over it)
        if(grounded){
            const ground=()=>{for(const l of this.groundLights(blend))for(const p of groundLightPackets([l])){const g={...p,layer:l.ground,depth:1e9};if(this.#sink)this.#sink.push(g);else this.#frame.submit(g);}};
            if(profiler)profiler.measure('rendering.looks.effects',ground);else ground();
        }
        return drawn;
    }
    /**
     * What drawLooks would draw, kept instead of drawn: `{packets, over}`, the packets in the order a frame draws them
     * (by layer and depth, then what stands between the eye and another after it), their texture paints left as they
     * are (`{type: 'pattern', texture, ...}`), and the night's over list (nightOver) for the same draw. It needs no
     * renderer and no open frame: a world drawn somewhere else (another map seen through a window) is drawn this way,
     * and the render system that shows it resolves the paints (picturePackets). `options` as drawLooks's, and `only`:
     * the entities to draw, of those the camera shows (a share of a big draw at a time; orderLooks puts the shares together).
     */
    collectLooks(blend=1,options={}){
        this.#live();if(this.#collecting)throw new Error('Collect looks between frames');
        const {only=null,...draw}=options,sink=[];this.#sink=sink;this.#only=only?new Set(only):null;this.#collecting=true;
        try{this.drawLooks(blend,draw);}finally{this.#sink=null;this.#only=null;this.#collecting=false;this.#lightsMemo=null;}
        return {packets:orderLooks(sink),over:this.nightOver()};
    }
    /**
     * Packets with their texture paints resolved, as a picture's build returns them: a paint naming a texture becomes
     * its pattern, or its base colour until the texture is painted, and a picture of these packets is painted again then.
     */
    picturePackets(packets){return this.#picturePackets(packets);}
    /**
     * A rigid body can reuse its picture and night silhouettes while its look
     * and orientation hold. At low zoom only relative travel matters. Rebuild
     * once either end would drift by BODY_DRIFT, allowing twice that error
     * while the per-frame build slots are occupied. Otherwise draw live.
     */
    #stampBody(entity,look,source,view,blend,options,put,layer,depth){
        const own=entityLeaningView(view,entity,look),kept=this.#bodies.get(entity),[x,y]=entity.getRenderState(blend).position;
        // At distance a moving rigid body can share its last projection.
        // Turning still changes the fingerprint, including directional shading.
        const zoom=options.screen.zoom,translate=zoom<=.8;
        if(!translate&&kept&&(kept.x!==x||kept.y!==y)){kept.x=x;kept.y=y;kept.key=null;kept.stamp=null;return false;}
        const print=bodyFingerprint(entity,source,blend,{translate,eye:own.eye,lean:own.lean,shines:options.shines,covers:options.covers,weather:options.weather});
        if(!print){this.#bodies.delete(entity);return false;}
        if(!kept||kept.key!==print.key||kept.components!==print.components||kept.steps.length!==print.steps.length||kept.steps.some((s,i)=>s!==print.steps[i])){
            this.#bodies.delete(entity);this.#bodies.set(entity,{x,y,key:print.key,components:print.components,steps:print.steps,stamp:null,failed:false});
            if(this.#bodies.size>BODY_KEPT)this.#bodies.delete(this.#bodies.keys().next().value);
            return false;
        }
        if(kept.failed)return false;
        const [cx,cy]=own.camera;let stamp=kept.stamp;
        if(stamp){
            // Error at the highest/lowest plane is proportional to relative travel.
            const off=Math.hypot(cx-stamp.cx-(x-stamp.x),cy-stamp.cy-(y-stamp.y))*stamp.spread*Math.min(1,zoom);
            if(off>BODY_DRIFT){if(this.#bodyBuilds<BODY_BUILDS)stamp=null;else if(off>2*BODY_DRIFT)return false;}}
        if(!stamp){
            if(this.#bodyBuilds>=BODY_BUILDS)return false;
            this.#bodyBuilds++;
            const parts=drawComponents(entity,source,blend,{...options,pictures:false,screen:{zoom:options.screen.zoom}});
            const laid=bodyStamp(parts);if(!laid){kept.failed=true;return false;}
            const k0=own.k(laid.z0),k1=own.k(laid.z1),packets=laid.packets;
            for(const item of laid.over){
                const p=item.packet;
                if(p.geometry?.type==='path')item.packet={...p,geometry:retainPath(p.geometry)};
            }
            stamp=kept.stamp={...laid,x,y,cx,cy,km:(k0+k1)/2,spread:Math.abs(k1-k0)/2,key:`body:${++this.#bodySerial}`,build:()=>this.#picturePackets(packets)};
        }
        const tx=x-stamp.x,ty=y-stamp.y;
        const dx=stamp.km*tx+(1-stamp.km)*(cx-stamp.cx),dy=stamp.km*ty+(1-stamp.km)*(cy-stamp.cy),b=stamp.solid.box;
        // Hulls are in world coordinates. The projected box and masks move with the picture.
        const hulls=tx||ty?stamp.solid.hulls.map(loop=>loop.map(([u,v])=>[u+tx,v+ty])):stamp.solid.hulls;
        const solid={...stamp.solid,hulls,box:[b[0]+dx,b[1]+dy,b[2]+dx,b[3]+dy],eye:own.camera};
        put({type:'picture',picture:{key:stamp.key,bounds:stamp.bounds,matrix:[1,0,0,1,dx,dy],temporary:true,build:stamp.build},layer,depth:depth+stamp.depth,solid});
        for(const o of stamp.over){
            const m=o.packet.matrix??[1,0,0,1,0,0],packet={...o.packet,matrix:[m[0],m[1],m[2],m[3],m[4]+dx,m[5]+dy]};
            this.#over.push(o.over==='shine'?{packet,over:'shine',layer,depth:depth+o.depth,solid}:{packet,over:o.over,height:o.height,layer,depth:depth+o.depth,solid});
        }
        return true;
    }
    /**
     * A big busy floor (a part's `floor`: a block's ground, a roof) stamped as tiles of the world's FLOOR_TILE grid, as the classic
     * baked its ground: each tile the screen shows is painted once, at most FLOOR_DENSITY pixels a world unit, and stamped in the
     * plane of the floor's top; the tiles half a tile past the screen's edge are painted ahead, as the frame's budget allows.
     * Inside a halo (which gathers what it draws as shapes) the floor draws as its shapes.
     */
    #stampFloor(floor,put,ring,screen,view,layer,depth,solid){
        if(ring){for(const packet of floor.packets)put({...packet,matrix:multiplyMatrix(floor.matrix,packet.matrix??[1,0,0,1,0,0]),layer,depth,solid});return;}
        // Its shapes were drawn anew (a step of rain or snow): the tiles of the ones before will never be asked for again.
        const before=this.#floorKeys.get(floor.slot);
        if(before!==floor.key){if(before)this.#backend?.retirePictures?.(before);this.#floorKeys.set(floor.slot,floor.key);}
        // Double the ground tile width only when its interior still fits in 512 pixels.
        // Raised floors have their own projection and must stay separate.
        const flat=floor.k===1&&solid?.z0===0&&solid.z1===0;
        const size=flat&&screen.zoom*screen.pixel_ratio<=.5?FLOOR_TILE*2:FLOOR_TILE;
        const shown=new Set();
        const emit=(tile,prepare)=>put({type:'picture',prepare,[groundCell]:flat?tile.cell:undefined,picture:{key:tile.key,bounds:tile.bounds,source:tile.bounds,
            matrix:floor.matrix,max_density:FLOOR_DENSITY,build:()=>this.#picturePackets(tileShapes(floor,tile.bounds))},layer,depth,solid:prepare?null:solid});
        for(const tile of floorTiles(floor,screen.bounds,view.camera,0,size)){
            shown.add(tile.key);emit(tile,false);
        }
        const velocity=this.#camera.velocity??[0,0],speed=Math.hypot(...velocity);
        const ahead=viewAhead(screen.bounds,aheadOf({velocity,lead:Math.min(.75,size/Math.max(1,speed))}));
        for(const tile of floorTiles(floor,ahead,view.camera,size/2,size))if(!shown.has(tile.key))emit(tile,true);
    }
    // A distant figure's drawing, kept as a sprite: one picture per outfit (its parts, its look, its skeleton), per
    // frame of each clip it plays (its rig's phases, `frames` a cycle, weighed by halves), per facing (`directions` round) and per patch
    // of the screen (`spread` world units from the camera, so its lean is near enough), shared by everyone who wears
    // that outfit and found again each time a walk comes round to that frame. A figure with no rig takes a new one
    // `rate` times a second. The sprite is stamped where the figure stands, moved by the lean of its middle height.
    #samplePose(entity,look,view,blend,time,shines,cover){
        const detail=look.pose_picture,pose=entity.getRenderState(blend),[x,y]=pose.position,[cx,cy]=view.camera;
        if(Math.hypot(x-cx,y-cy)<=detail.near)return null;
        const rig=this.#world.rigs?.getRig(entity),frames=detail.frames??POSE.frames,turns=detail.directions??POSE.directions,spread=detail.spread??POSE.spread;
        let moment='';
        if(rig){for(const {clip_id,phase,weight} of rig.getPhases()){const w=Math.round(weight*2);if(w)moment+=`${clip_id}:${Math.floor(phase*frames)%frames}:${w};`;}}   // (a layer under a quarter's weight, a lean into a turn, does not make frames of its own)
        else moment='@'+Math.floor(time*(detail.rate??POSE.rate)+(entity.body_id%13)/13)+':'+this.#outfit(entity);
        const facing=((Math.round(pose.rotation/(2*Math.PI)*turns)%turns)+turns)%turns;
        const key=`${this.#outfit(entity.get('components'))}|${this.#outfit(look)}|${rig?this.#outfit(rig.definition):'-'}|${moment}|${facing}|${Math.floor((x-cx)/spread)},${Math.floor((y-cy)/spread)}|${pose.elevation??0}|${shines}|${view.eye},${view.lean}|${cover}`;
        const cached=this.#poses.get(key)??null;
        if(cached){this.#poses.delete(key);this.#poses.set(key,cached);}   // (most recently used last: the oldest go first)
        return {key,cached,x,y,look,lean:entityLeaningView(view,entity,look)};
    }
    // A number for what an object holds, the same for two that hold the same (two walkers in one outfit), kept per object.
    #outfit(object){
        if(object===null||typeof object!=='object')return String(object);
        let id=this.#outfits.get(object);if(id!==undefined)return id;
        let text;try{text=JSON.stringify(object);}catch{text=null;}
        if(text===null||text===undefined)id='o'+ ++this.#outfitSerial;
        else{let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);id=(h>>>0).toString(36)+'.'+text.length.toString(36);}
        this.#outfits.set(object,id);return id;
    }
    #savePose(entity,sample,parts,view,put,layer,depth){
        // Only flat, self-contained art: walls and masks over the night must still interleave with the rest of the world.
        if(!parts.length||parts.some(p=>p.cover||p.sides.length||p.tops?.length))return false;
        const packets=[],lights=[];
        for(const part of parts)for(const packet of part.shines??[])lights.push({packet,top:part.top});
        for(const part of parts)for(const packet of part.packets){
            if(packet.type!=='shape'||packet.blend!=='normal')return false;
            packets.push(packet);
            if(packet.shine)lights.push({packet,top:part.top});
        }
        const {x,y,look,lean}=sample,r=look.pose_picture.radius,height=parts.at(-1).top;
        const [u,v]=lean.at(x,y,height/2);
        // as tight as the figure's own outline allows (its parts' boxes as drawn, and a margin for strokes and hair), never past `radius`
        let l=Infinity,t=Infinity,R=-Infinity,b=-Infinity;
        for(const part of parts){const box=part.solid?.box;if(!box)continue;if(box[0]<l)l=box[0];if(box[1]<t)t=box[1];if(box[2]>R)R=box[2];if(box[3]>b)b=box[3];}
        const pad=POSE.margin,bounds=l<Infinity?[Math.max(u-r,l-pad),Math.max(v-r,t-pad),0,0]:[u-r,v-r,2*r,2*r];
        if(l<Infinity){bounds[2]=Math.min(u+r,R+pad)-bounds[0];bounds[3]=Math.min(v+r,b+pad)-bounds[1];}
        const picture={key:'pose:'+sample.key,bounds,eager:true,build:()=>this.#picturePackets(packets)};
        const saved={height,picture,lights,u,v};
        this.#poses.set(sample.key,saved);
        if(this.#poses.size>POSE.kept)this.#poses.delete(this.#poses.keys().next().value);
        this.#stampPose(saved,sample,put,layer,depth);return true;
    }
    #stampPose(saved,{x,y,lean},put,layer,depth){
        const [u,v]=lean.at(x,y,saved.height/2),dx=u-saved.u,dy=v-saved.v;
        put({type:'picture',picture:{...saved.picture,matrix:[1,0,0,1,dx,dy]},layer,depth:depth+saved.height});
        // Translate the cutouts in the darkness with the picture every frame.
        for(const {packet,top} of saved.lights){
            const matrix=[...packet.matrix];matrix[4]+=dx;matrix[5]+=dy;
            this.#over.push({packet:{...packet,matrix},over:'shine',layer,depth:depth+top,solid:null});
        }
    }
    // A look's `halo` (true, or the halo effect's changes) read once per setting: the effect and a key for its pass.
    #haloOf(halo){
        const memo=this.#haloMemo??=new Map(),key=halo===true?'true':JSON.stringify(halo);let out=memo.get(key);
        if(!out){if(halo!==true&&(typeof halo!=='object'||Array.isArray(halo)))throw new TypeError('A look\'s halo is true or {color, strength, radius}');
            out={key,effect:effect({...(halo===true?{}:halo),type:'halo'})};memo.set(key,out);}
        return out;
    }
    /**
     * The halos of the looks drawn by the last drawLooks: each look whose `halo` is set (true, or {color, strength,
     * radius} as the halo effect takes them) drawn again on a layer pass that the halo effect turns into the soft ring
     * round its outside. Call it after the night (drawNight) so the ring reads by day and by night alike, as a halo
     * is light. Looks with the same setting share one pass. Returns how many passes it drew.
     */
    drawHalos(){
        this.#live();if(!this.#collecting)throw new Error('Draw halos inside an open render frame');
        let passes=0;
        for(const {effect:e,packets} of this.#halos.values()){if(!packets.length)continue;
            this.#frame.beginPass({layer:{effects:[e]},clear_color:'transparent'});
            try{for(const packet of packets)this.#frame.submit(packet);}finally{this.#frame.endPass();}
            passes++;}
        this.#halos=new Map();return passes;
    }
    /**
     * What stood over the light in the last drawLooks({covers}), for the light layer's `over`, in the order the
     * frame draws it: each walled part (a layer with `sides`) whose top is over `covers` as a `cover` (its
     * silhouette, leaning as drawn, where the night comes back over the light on the ground) and each lit window
     * as a `shine` (cut out of the night). Empty without a height view, or when drawLooks was not asked.
     */
    nightOver(){return occlusionOrder(this.#over.sort((a,b)=>a.layer-b.layer||a.depth-b.depth),{group:item=>item.solid?.world?'world':item.layer}).map(({packet,over,height,faces,at})=>({packet,over,...(height===undefined?{}:{height}),...(faces?{faces}:{}),...(at&&over==='cover'?{at}:{})}));}
    /**
     * The lights the visible things carry (their `lights` and `emission`), in the world, leaning with the height view.
     * Inside an open frame they are found once for a blend and margin (the night, its glare and the particles share them).
     */
    /**
     * Turns a light group on or off. A thing joins a group by its `light_group` (a street lamp's 'street_lights'):
     * while its group is off it carries no lights (visibleLights) and its glowing steps do not shine through the
     * night (the night stays on them); a light grid is told the same with its own setLightGroup. Returns whether
     * anything changed.
     */
    setLightGroup(name,on){
        this.#live();if(typeof name!=='string'||!name)throw new TypeError('A light group is named');
        const was=!this.#groupsOff.has(name);if(was===!!on)return false;
        if(on)this.#groupsOff.delete(name);else this.#groupsOff.add(name);this.#lightsMemo=null;return true;
    }
    /** Whether the light group `name` is on (every group is, until turned off; a thing in no group always is). */
    lightGroupOn(name){return name===null||name===undefined||!this.#groupsOff.has(name);}
    /**
     * The moment animated lights show (a light's `animation`, see animateLight): `time` seconds of play and `beat` the
     * music's beats played (audio.musicBeat()), or null when no music with a bpm plays (each light then counts its own
     * bpm on `time`). drawLooks sets it from its own `time` and `beat`.
     */
    setLightClock({time=0,beat=null}={}){
        this.#live();if(!Number.isFinite(time))throw new TypeError('Light clock time is seconds');if(beat!==null&&!Number.isFinite(beat))throw new TypeError('Light clock beat is a number of beats or null');
        if(time!==this.#clock.time||beat!==this.#clock.beat){this.#clock={time,beat};this.#lightsMemo=null;}return this;
    }
    /** The light clock (setLightClock): {time, beat}. */
    get light_clock(){return this.#clock;}
    /**
     * The ground lights the visible things carry (a light whose `ground` is a look layer), at the light clock's moment:
     * coloured light lying on the floor. drawLooks draws them at their layer; visibleLights (the night's) leaves them out.
     */
    groundLights(blend=1,{margin=LIGHT_MARGIN}={}){this.visibleLights(blend,{margin});return this.#lightsMemo?.lights.filter(l=>l.ground!==undefined)??[];}
    visibleLights(blend=1,{margin=LIGHT_MARGIN}={}){
        const profiler = this.#world.profiler;
        if (profiler?.recording) return profiler.measure('rendering.lighting', () => this.#collectLights(blend, margin));
        return this.#collectLights(blend, margin);
    }
    #collectLights(blend, margin){
        this.#live();const memo=this.#lightsMemo;
        if(this.#collecting&&memo&&memo.blend===blend&&memo.margin===margin)return memo.lights.filter(l=>l.ground===undefined);
        const view=this.heightViewAt(blend),out=[],bounds=this.getVisibleBounds(blend,64);
        for(const {entity} of this.getVisibleEntities({blend,margin},[]))if(entity&&(!this.#groupsOff.size||this.lightGroupOn(lightGroupOf(entity)))){
            const lights=entityLights(entity,{pose:entity.getRenderState?.(blend)??null,view,clock:this.#clock});
            const kept=[];
            lights.forEach((l,i)=>{
                // Reject beams pointing away before casting any rays. Keep the original cache index.
                if(l.shape==='beam'){
                    const [left,top,right,bottom]=reach(l,l.shape);
                    if(right<bounds.left||bottom<bounds.top||left>bounds.right||top>bounds.bottom)return;
                }
                kept.push([l,i]);
            });
            if (this.#shadows) {
                const profiler = this.#world.profiler;
                if (profiler?.recording) profiler.measure('rendering.shadows', () => kept.forEach(([l,i])=>this.#shade(entity,i,l)));
                else kept.forEach(([l,i])=>this.#shade(entity,i,l));
            }
            for(const [l] of kept)out.push(l);
        }
        this.#lightsMemo=this.#collecting?{blend,margin,lights:out}:null;
        return out.filter(l=>l.ground===undefined);
    }
    /**
     * Turns lights' shadows on or off (a map's `lighting` switch turns them on). On, every point light or beam a thing carries
     * that says `shadows` 'static' (walls and other still bodies that block light) or 'dynamic' (moving ones too) is
     * limited to what it can reach: the world's getVisibilityPolygon from where it stands on the ground, at the height
     * it shines from, shifted with it when it leans. Each polygon is kept, the same array, until the light moves,
     * changes its reach or something that blocks light changes near it (getLightRevision), so a still lamp's light
     * stays in the cached tiles. `settings`: true, or {resolution} (rays round each light, default 96); null or false
     * turns them off. Returns whether they are on.
     */
    setLightShadows(settings){
        this.#live();
        if(settings===null||settings===false||settings===undefined){this.#shadows=null;}
        else{const resolution=settings===true?96:settings.resolution??96;if(!(Number.isInteger(resolution)&&resolution>=8&&resolution<=4096))throw new RangeError('Light shadows resolution is a whole number of rays, 8 to 4096');this.#shadows={resolution};}
        this.#shadowCache=new WeakMap();this.#lightsMemo=null;return !!this.#shadows;
    }
    /** Whether lights cast shadows (setLightShadows). */
    get light_shadows(){return !!this.#shadows;}
    // A light's polygon from its kept one, or cast again when it moved, its reach changed or a blocker near it changed.
    #shade(entity,i,l){
        // Include both far corners of the beam in the visibility sweep.
        const r=l.shape==='beam'?Math.max(l.near_width??15,Math.hypot(l.length,l.width)):l.shape==='point'?l.radius:0;
        if((l.shadows!=='static'&&l.shadows!=='dynamic')||!l.origin||!(r>0))return;
        let kept=this.#shadowCache.get(entity);if(!kept)this.#shadowCache.set(entity,kept=[]);
        const [ox,oy]=l.origin,h=l.at_height??0,dx=l.position[0]-ox,dy=l.position[1]-oy,rev=this.#world.getLightRevision({origin:l.origin,radius:r});
        let k=kept[i];
        if(!k||k.x!==ox||k.y!==oy||k.r!==r||k.h!==h||k.kind!==l.shadows||k.rev!==rev){
            const cast=this.#world.getVisibilityPolygon({origin:l.origin,radius:r,resolution:this.#shadows.resolution,...(h>0?{at_height:h}:{}),...(l.shadows==='static'?{include_moving:false}:{})});
            // Something stirred within its reach (a door on its hinge) but most often threw no other shadow: then the outline
            // before is kept, the same array, so what was painted with it still stands.
            if(k&&k.x===ox&&k.y===oy&&k.points.length===cast.points.length&&k.points.every(([x,y],n)=>x===cast.points[n][0]&&y===cast.points[n][1])){k.r=r;k.h=h;k.kind=l.shadows;k.rev=rev;}
            else k=kept[i]={x:ox,y:oy,r,h,kind:l.shadows,rev,points:cast.points,dx:NaN,dy:NaN,polygon:null};
        }
        if(k.points.length<3)return;
        if(k.dx!==dx||k.dy!==dy){k.dx=dx;k.dy=dy;k.polygon=dx||dy?k.points.map(([x,y])=>[x+dx,y+dy]):k.points;}   // (a new array only when the lean moves it)
        l.polygon=k.polygon;
    }
    /**
     * The night over the open frame, after drawLooks: one light layer pass (createLightLayerParts) over the view,
     * `tint` its dark, with the visible things' lights (visibleLights, unless `carried` is false) and `lights`,
     * the light grids (`grids`, a lightGridSystem's grids(view)), `areas`, `cuts` (more packets that thin the dark, as
     * a reflection pass's darknessCut(), so a reflection shines through the night), and what stood over the light in the last
     * drawLooks({covers}) (nightOver: roofs keep the night, lit windows and glowing steps shine through it). The
     * layer is drawn at `scale` of the frame (the light is soft; half the pixels is a quarter of the cost), in
     * tiles of `tile_size` world units cached as pictures, and blurred by `soft` of its own pixels before it is stretched
     * (the layer pass's `soft`; 0 leaves the half-size pixels as steps along each light's edge). With `glare` (true or the night's glare settings,
     * readGlare) each of those lights that asks for it (`glare` on the light) gets the lens's star and fog over
     * the finished layer, at full size (drawGlare). With `grade` (a grade effect's fields, effects.mjs) the picture is
     * graded where the night lies and as deeply as it lies there (the layer's grade, beginPass): the dark turns toward
     * the night's colour while what the lights cut out of it keeps its own. `amount` (0 to 1) is how much of the night there is: the layer
     * and the glare are laid at that strength, so a dusk can deepen into the night (0 draws nothing). Returns how
     * many lights it drew.
     */
    drawNight({tint,lights=[],grids=[],areas=[],cuts=[],carried=true,scale=.5,soft=0,tile_size,margin=64,key='night',blend=1,glare=null,grade=null,amount=1,max_lights=Infinity,fade_seconds=0,wall_light=0,top_light=null,phase=null}={}){
        this.#live();if(!this.#collecting)throw new Error('Draw the night inside an open render frame');
        if(!(max_lights>=0))throw new RangeError('max_lights is how many live lights the night draws, 0 or more');
        if(!(amount>=0&&amount<=1))throw new RangeError('Night amount is 0 to 1');if(amount<.001)return 0;
        // Four small light tiles can share a picture while the result fits
        // in 256 layer pixels per side. An explicit tile size always wins.
        const screen=this.#camera.getView(blend);
        if(tile_size===undefined)tile_size=screen.zoom*screen.pixel_ratio*scale<=.5?512:256;
        const view=screen.bounds;let all=[...(carried?this.visibleLights(blend):[]),...lights];
        // A light whose source is on screen always shines, whatever the zoom. Of the live lights off screen that only
        // throw their glow in, at most `max_lights`, nearest the middle of the view first (classic lit its 40, 18 or 10
        // nearest lamps by zoom); a still light is in the light tiles already and costs nothing more, so it is always kept.
        const cut=new Set();
        if(all.length>max_lights){
            const [cx,cy]=[(view.left+view.right)/2,(view.top+view.bottom)/2],d=l=>(l.position[0]-cx)**2+(l.position[1]-cy)**2;
            const shown=l=>{const [x,y]=l.position;return x>=view.left&&x<=view.right&&y>=view.top&&y<=view.bottom;};
            const off=all.filter(l=>l.still!==true&&!shown(l)).sort((a,b)=>d(a)-d(b));
            for(const light of off.slice(max_lights))cut.add(light);
        }
        if(fade_seconds>0){
            if(this.#nightFade?.key!==key)this.#nightFade={key,fade:new lightFade()};
            all=this.#nightFade.fade.apply(all,cut,this.#clock.time,fade_seconds);
        }else{
            this.#nightFade=null;
            if(cut.size)all=all.filter(l=>!cut.has(l));
        }
        phase?.('rendering.level.occlusion');
        const over=this.nightOver();
        phase?.('rendering.level.layer');
        // A pan must only change which tiles we see. Snap both edges, including negative
        // coordinates, so the final row and column also keep their full size and key.
        const bounds=viewAhead(view,margin);
        let extent=bounds;
        if(tile_size){
            const size=finite(tile_size,'tile_size',1);
            extent={left:Math.floor(bounds.left/size)*size,top:Math.floor(bounds.top/size)*size,
                right:Math.ceil(bounds.right/size)*size,bottom:Math.ceil(bounds.bottom/size)*size};
        }
        const parts=createLightLayerParts({extent,tint,areas,lights:all,grids,cuts,over,key,tile_size,view,ahead:margin,wall_light,top_light,phase});
        phase?.('rendering.level.submission');
        this.#frame.beginPass({layer:{scale,opacity:amount,grade,soft},clear_color:'transparent'});
        try{for(const part of parts)this.#frame.submit(part.picture&&!part.type?{type:'picture',...part}:part);}finally{this.#frame.endPass();}
        if(glare){phase?.('rendering.level.glare');const g=readGlare(glare===true?undefined:glare);this.drawGlare({lights:all,settings:amount<1?{...g,strength:g.strength*amount}:g,carried:false,blend});}
        return all.length;
    }
    /**
     * The lens's glare (glare.mjs) over the open frame: a star and a fog stamped additively over each light that
     * asks for it (`glare: true` or its own changes on the light), in its colour, with the visible things' lights
     * (unless `carried` is false) and `lights`. `settings` are the defaults every glare starts from (GLARE).
     * Off-screen lights whose star cannot reach the view are skipped. Returns how many it drew.
     */
    drawGlare({lights=[],settings,carried=true,blend=1}={}){
        this.#live();if(!this.#collecting)throw new Error('Draw the glare inside an open render frame');
        const b=this.#camera.getVisibleBounds({blend}),all=[...(carried?this.visibleLights(blend):[]),...lights];
        const near=l=>{if(!l.glare)return false;const g=l.glare===true?{}:l.glare,r=(g.reach??settings?.reach??GLARE.reach)*Math.max(1,g.fog??settings?.fog??GLARE.fog),[x,y]=l.position;return x+r>=b.left&&x-r<=b.right&&y+r>=b.top&&y-r<=b.bottom;};
        const glaring=all.filter(near);for(const packet of glarePackets(glaring,settings))this.#frame.submit({...packet,layer:OVER_ALL});
        return glaring.length;
    }
    /**
     * The world's particle systems (physics' readParticleSystems) over the open frame, each drawn from its record's
     * `look` (particles.mjs): streaks, dots or rings, between the last two steps at `blend`, leaning with the height
     * view when one is set. Particles of a `lit` look near the visible things' lights (and `lights`; `carried: false`
     * leaves the visible ones out) take the light's colour. Drawn over everything, or with the looks of things at a look's `layer`. `layered` true draws
     * only the systems whose look has a layer, false only those without, null both: draw the layered ones before
     * anything that opens a pass of its own over the world (the night), so the looks over them still cover them.
     * Returns how many packets it drew.
     */
    drawParticles({lights=[],carried=true,margin=32,blend=1,phase=null,layered=null,lit_by=null}={}){
        this.#live();if(!this.#collecting)throw new Error('Draw the particles inside an open render frame');
        const systems=this.#world.readParticleSystems?.()??[];if(!systems.some(s=>s.look&&s.count))return 0;
        const v=this.#camera.getView(blend),bounds=this.#camera.getVisibleBounds({blend,margin}),all=systems.some(s=>s.look?.lit)?[...(carried?this.visibleLights(blend):[]),...lights].filter(l=>!lit_by||lit_by(l)):[];
        const groups=new Map();for(const s of systems){if(!s.look||!s.count)continue;const own=particleLayer(s.look);if(layered!==null&&(own!==null)!==layered)continue;const layer=own??OVER_ALL;let group=groups.get(layer);if(!group)groups.set(layer,group=[]);group.push(s);}
        let drawn=0;for(const [layer,group] of groups){const packets=particlePackets(group,{bounds,blend,view:this.heightViewAt(blend),camera:v.position,zoom:v.zoom,lights:all,phase});for(const packet of packets)this.#frame.submit({...packet,layer});drawn+=packets.length;}
        return drawn;
    }
    /**
     * Every visible entity's look as parts, for passes that draw the world again (a reflection, a height layer):
     * `[{entity, parts: [{packets, sides, z0, z1}]}]`, each part's packets at the entity's pose and the heights it
     * spans (a drawing look spans its elevation up to its `height`; a component layer its base to its top).
     * `above` leaves out looks at that layer or under (the ground). With `mirror` (how far a reflection falls per
     * unit of height) every part is drawn as a wet floor shows it, `mirror` × its height lower down the world's
     * y: a drawing at its middle height, each component layer at its top, its walls from base to top
     * (drawComponents' mirror); otherwise as drawLooks draws them, leaning when a height view is set.
     * `margin` widens the view (world units), so what stands just off screen is found too.
     */
    lookParts(blend=1,{above=-Infinity,mirror=null,margin=0,filter=null}={}){
        this.#live();const lib=this.#world.elements.asset_library,view=this.#height?new heightView({camera:this.#camera.getView(blend).position,...this.#height}):null,out=[];
        for(const {entity} of this.getVisibleEntities({blend,margin},[])){
            if(!entity)continue;const look=entity.get('look',{});if((look.layer??0)<=above||look.visible===false||look.reflect===false)continue;
            if(filter&&!filter(entity))continue;
            const parts=[],z=entity.world_elevation??0,h=entity.height??0;
            if(entity.assets?.drawing){const scene=new artScene();if(mirror!==null)scene.enter({matrix:fallen(view,mirror,z+h/2)});if(drawLook(scene,entity,lib,blend,{view:mirror===null?view:null})){if(mirror!==null)scene.leave();parts.push({packets:scene.finish(),sides:[],z0:z,z1:z+h,drawing:true});}}
            if(entity.has('components')){
                let pose;const rigs=this.#world.rigs,joints=name=>{pose??=rigs?.getRig(entity)?rigs.getPose(entity,{blend,world_space:true}):null;return pose?.joints[name]??null;};
                for(const part of drawComponents(entity,lib,blend,{joints,meshes:this.#meshes(entity,blend),view,mirror}))parts.push({packets:part.packets,sides:part.sides,z0:part.height,z1:part.peak,drawing:false});
            }
            if(parts.length)out.push({entity,parts,layer:look.layer??0,depth:look.depth??0});
        }
        return out;
    }
    /** A paint with its textures read (see resolvePaint), for a packet a pass draws again. */
    textured(packet){return this.#textured(packet);}
    /**
     * Everything at a world point, top first, the way a ray from the camera meets it: higher `look.layer`
     * first, then the higher top (its elevation plus its components' highest top), then the one made later.
     * With a height view on, the ray leans like the drawing: a tall thing is hit where it is drawn. Each hit
     * is {entity, body, position (the ground point under the hit), height (its top), layer}. `bounds` is `collision` (default) or `render`; `kind`,
     * `tag` and `property` (an entity property it must have, like UPBGE's propName) filter. Without
     * `xray` the first thing met blocks the ray: only it can be hit. `ignore` lists entities to look past.
     */
    pickAllAt(point,{bounds='collision',kind,tag,property,xray=true,ignore=[],blend=1}={}){
        this.#live();const [x,y]=point;finite(x,'pick x');finite(y,'pick y');
        if(!['collision','render'].includes(bounds))throw new TypeError('Pick bounds are collision or render');
        const skip=new Set((Array.isArray(ignore)?ignore:[ignore]).map(e=>e?.entity_id??e)),hits=[];
        // Leaning toward the camera, what is drawn at this point stands somewhere between it and the camera: at
        // height z it is the ground point camera + (point − camera) / k(z). Each candidate is tested from its base to its top.
        const view=this.#height?new heightView({camera:this.#camera.getView(blend).position,...this.#height}):null,[cx,cy]=view?view.camera:[x,y];
        const area={left:Math.min(x,cx)-.5,top:Math.min(y,cy)-.5,right:Math.max(x,cx)+.5,bottom:Math.max(y,cy)+.5};
        for(const {entity,body} of this.#world.queryEntitiesInBounds({bounds:area,bounds_type:bounds},[])){
            if(!entity||skip.has(entity.entity_id))continue;
            const base=entity.world_elevation??0,top=base+(entity.height??0);
            const entityView=entityLeaningView(view,entity);
            const at=(entityView?PICK_STEPS.map(t=>base+(top-base)*t):[base]).map(z=>[z,entityView?entityView.scaled(x,y,1/entityView.k(z)):[x,y]]).find(([,p])=>this.#world.containsPoint(body,p,{bounds_type:bounds}));
            if(at)hits.push({entity,body,position:at[1],height:top,layer:entity.get('look',{}).layer??0});
        }
        hits.sort((a,b)=>b.layer-a.layer||b.height-a.height||b.entity.entity_id-a.entity.entity_id);
        const passes=h=>(kind===undefined||h.entity.kind===kind)&&(tag===undefined||h.entity.tags.includes(tag))&&(property===undefined||h.entity.has(property));
        if(!xray)return hits.length&&passes(hits[0])?[hits[0]]:[];
        return hits.filter(passes);
    }
    /** The top thing at a world point that passes the filters (see pickAllAt), or null. Without `xray: true`, something on top that fails them blocks the pick. */
    pickAt(point,options={}){return this.pickAllAt(point,{xray:false,...options})[0]??null;}
    /**
     * Effects on everything drawn from now on (a list of effects, or {preset, ...changes} naming an `effects`
     * resource in the world's data), or null for none. See effects.mjs.
     */
    /**
     * Post effects on the whole picture. Each `slot` holds its own stack (a map's night in 'main', a game's night vision in
     * one of its own), and the frame takes them all, in the order the slots were first set; null empties a slot.
     */
    setEffects(effects,{amount=1,slot='main',keep_slot=false}={}){
        this.#live();if(typeof slot!=='string'||!slot)throw new TypeError('An effects slot is a name');
        const stack=effectsAt(this.#stack(effects),amount);if(stack.length||keep_slot)this.#slots.set(slot,stack);else this.#slots.delete(slot);
        this.#effects=Object.freeze([...this.#slots.values()].flat());return this;
    }
    /** Effects on one packet layer number alone, drawn as a pass of its own (null removes them). */
    setLayerEffects(layer,effects){this.#live();if(!Number.isFinite(layer))throw new TypeError('A layer is a number');const stack=this.#stack(effects);if(stack.length)this.#layerEffects.set(layer,stack);else this.#layerEffects.delete(layer);return this;}
    /** A stack read from a list or a preset in the world's data. */
    #stack(value){return effectStack(value,id=>this.#world.elements.asset_library.getResource(id));}
    getEffects(){return {frame:this.#effects,layers:Object.fromEntries(this.#layerEffects)};}
    /**
     * The colour each frame starts from, where nothing is drawn ('transparent' by default, showing the page
     * behind). An opaque one, such as the page's own background, lets a backend skip keeping the frame's shape
     * through its screen effects: a grade, tint or grain then needs no copies of the whole screen.
     */
    setBackground(clear_color='transparent'){this.#live();color(clear_color);this.#background=clear_color;return this;}
    getBackground(){return this.#background;}
    beginFrame(blend=1){
        this.#live();if(this.#collecting)throw new Error('A render frame is already open');this.#collecting=true;this.#lightsMemo=null;
        try{const frame=this.#frame.begin(this.#camera.getView(blend),{clear_color:this.#background});if(this.#effects.length)frame.setEffects(this.#effects);for(const [layer,stack] of this.#layerEffects)frame.setLayerEffects(layer,stack);this.#paintTextures(frame);return frame;}
        catch(error){this.#collecting=false;this.#frame.abort();throw error;}
    }
    endFrame(){
        this.#live();if(!this.#collecting)throw new Error('No open render frame');
        try{
            const frame=this.#frame.finish(),caps=this.#backend?new Set(this.#backend.capabilities):null;
            if(caps)for(const need of [...effectNeeds(frame.effects),...frame.passes.flatMap(pass=>pass.layer?effectNeeds(pass.layer.effects):[])])if(!caps.has(need))throw new Error(`Renderer capability unavailable: ${need}`);
            for(const id of [...effectTargets(frame.effects),...frame.passes.flatMap(pass=>pass.layer?effectTargets(pass.layer.effects):[])])this.#resource(id,'target');
            for(const pass of frame.passes){
                if(pass.target_id!==null){this.#resource(pass.target_id,'target');if(caps&&!caps.has('target'))throw new Error('Renderer does not support targets');}
                if(pass.layer&&caps&&!caps.has('layer'))throw new Error('Renderer capability unavailable: layer');
                const writes=pass.layer?pass.layer.into:pass.target_id;
                for(const draw of pass.packets){
                    if(draw.resource_id===writes&&writes!==null)throw new Error('A pass cannot sample its own render target');
                    for(const need of requirements(draw,(id,types)=>this.#resource(id,types),this.#requirements))if(caps&&!caps.has(need))throw new Error(`Renderer capability unavailable: ${need}`);
                }
            }
            const profiler = this.#world.profiler;
            const result = profiler?.recording ? profiler.measure('rendering.backend', () => profiler.phases(phase => this.#backend?.render(frame, phase))) : this.#backend?.render(frame);
            if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw new TypeError('Renderer.render must be synchronous');}
            this.#last=frame;
            if(this.#backend&&this.#frameListeners.size){const event=Object.freeze({targets:Object.freeze([...new Set(frame.passes.map(pass=>pass.target_id).filter(id=>id!==null))])});for(const handler of this.#frameListeners)handler(event);}
            return frame.packet_count;
        }finally{this.#collecting=false;this.#registerTextures();}
    }
    abortFrame(){this.#frame.abort();this.#collecting=false;}
    getFrameSnapshot(){this.#live();return this.#frame.snapshot();}
    /** Change the resident pixel ceiling between frames. Null restores each backend's default. */
    setPictureLimit(bytes=null){
        this.#live();
        if(this.#collecting)throw new Error('Set the picture limit between frames');
        checkPictureLimit(bytes);
        this.#backend?.setPictureLimit?.(bytes);
        this.#pictureLimit=bytes;
    }
    /**
     * Names the place drawn from now on (a map's id), between frames. Kept pictures last drawn there or in the place just
     * left stay, so going back paints nothing again; those only older places drew are let go. A map level calls it on entering.
     */
    setPicturePlace(place){
        this.#live();
        if(this.#collecting)throw new Error('Set the picture place between frames');
        if(typeof place!=='string'||!place)throw new TypeError('A picture place is a name');
        this.#backend?.setPicturePlace?.(place);
        this.#picturePlace=place;
    }
    /** Sample retained pictures unused for this many draws only when requested. */
    getIdlePictureBytes(frames=60){this.#live();return this.#backend?.getIdlePictureBytes?.(frames)??null;}
    /** Last rendered frame's picture traffic and resident storage, when the backend reports it. */
    getPictureStatistics(){this.#live();return this.#backend?.picture_statistics??null;}
    getStatistics(){return {...this.#frame.getStatistics(),resources:this.#resources.size,renderer_id:this.#backendId};}
    dispose(){if(this.#disposed)return;this.#disposed=true;this.#generation++;this.abortFrame();try{this.#backend?.dispose();}finally{this.#backend=null;this.#surface=null;this.#resources.clear();this.#renderers.clear();this.#poses.clear();this.#bodies.clear();this.#surfaceListeners.clear();this.#frameListeners.clear();this.#last=null;}}
}
