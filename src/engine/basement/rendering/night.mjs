// ===== LV0 BASEMENT =====
// NIGHT SETTINGS: how a place looks at night, as data. A map (or anything else) holds one `night` record;
// whoever draws a night hands its fields to renderSystem.drawNight and its `effects` to render.setEffects.
import {effect} from './effects.mjs';
import {readGlare} from './glare.mjs';
import {readColor} from './colors.mjs';

/**
 * A night's fields and their defaults:
 * - tint: the dark's colour (any CSS colour; its alpha is how dark), drawNight's `tint`.
 * - scale: the share of the frame the light layer is drawn at (0 to 1), drawNight's `scale`.
 * - soft: how far the light layer is blurred before it is stretched over the frame (pixels of the layer, 0 to 8),
 *   drawNight's `soft`: a half-size layer stretched alone shows its pixels as steps along each light's edge; 1
 *   blurs them away as classic's soft shadows did (its half-size layer box-blurred twice), 0 keeps them hard.
 * - effects: the frame's effects at night (a list of effects or {preset, ...changes}; see effects.mjs), or null.
 *   They are done to the whole picture, lights and all: a colour grade here turns a lamp's pool and a lit shop
 *   window toward its colour too. For the night's colour, use `grade`.
 * - grade: a grade effect's fields (effects.mjs; `type` may be left out), drawNight's `grade`: done only where the
 *   night lies, as deeply as it lies (the light layer's own cover), so the dark turns toward the night's colour
 *   while what the lights cut out of it keeps its own colours. null for none.
 * - glare: the lens's glare over lights that ask for it (true, or GLARE's fields), or null for none.
 * - covers: the height (world units) a part stands over to keep the night on it (drawLooks' `covers`).
 * - wall_light: the share (0 to 1) of a lamp's light that the walls' faces turned toward it take back from the night
 *   (drawNight's `wall_light`, with drawLooks' `faces`): 0, the default, keeps every wall over `covers` dark but for
 *   lights above its top (roofs over a lit street); indoors, a lamp lights the walls and doors of its room.
 * - top_light: {count, height} or null (the default): each thing lower than `height` also takes on its top the light of the
 *   strongest lamps on the floor where it stands, `count` at most, as if they shone from `height` (drawNight's `top_light`).
 *   So furniture is lit wherever it is moved, and the lamps stay kept in the tiles.
 */
export const NIGHT=Object.freeze({tint:'rgba(10,8,30,.86)',scale:.5,soft:1,effects:null,grade:null,glare:null,covers:24,wall_light:0,top_light:null,max_lights:[40,18,10]});   // max_lights: live lights drawn at near, mid and far zoom (classic's lamp budget)
/** A night record checked and filled in from the defaults. Unknown fields are refused. */
export function readNight(night,where='night'){
    if(!night||typeof night!=='object'||Array.isArray(night))throw new TypeError(`${where} is {${Object.keys(NIGHT).join(', ')}}`);
    for(const key of Object.keys(night))if(!Object.hasOwn(NIGHT,key))throw new TypeError(`Unknown ${where} field: ${key} (one of ${Object.keys(NIGHT).join(', ')})`);
    const out={...NIGHT,...night};
    try{readColor(out.tint);}catch{throw new TypeError(`${where}.tint is a CSS colour`);}
    if(!(Number.isFinite(out.scale)&&out.scale>0&&out.scale<=1))throw new RangeError(`${where}.scale is a number over 0, up to 1`);
    if(!(Number.isFinite(out.soft)&&out.soft>=0&&out.soft<=8))throw new RangeError(`${where}.soft is a blur in the light layer's pixels, 0 to 8`);
    const fx=out.effects;
    if(Array.isArray(fx))fx.forEach((e,i)=>{try{effect(e);}catch(error){throw new TypeError(`${where}.effects[${i}]: ${error.message}`);}});
    else if(fx!==null&&!(fx&&typeof fx==='object'&&typeof fx.preset==='string'))throw new TypeError(`${where}.effects is a list of effects, {preset, ...changes} or null`);
    if(out.grade!==null){const g=out.grade;if(!g||typeof g!=='object'||Array.isArray(g)||(g.type!==undefined&&g.type!=='grade'))throw new TypeError(`${where}.grade is a grade's fields or null`);
        try{out.grade=effect({...g,type:'grade'});}catch(error){throw new TypeError(`${where}.grade: ${error.message}`);}}
    if(!(Array.isArray(out.max_lights)&&out.max_lights.length===3&&out.max_lights.every(n=>Number.isInteger(n)&&n>=0)))throw new RangeError(`${where}.max_lights is [near, mid, far]: how many live lights at each zoom, whole numbers`);
    if(!(Number.isFinite(out.covers)&&out.covers>=0))throw new RangeError(`${where}.covers is a height, 0 or more`);
    if(!(Number.isFinite(out.wall_light)&&out.wall_light>=0&&out.wall_light<=1))throw new RangeError(`${where}.wall_light is the share of a lamp's light the walls facing it take, 0 to 1`);
    if(out.top_light!==null){const t=out.top_light;if(!t||typeof t!=='object'||Object.keys(t).some(k=>k!=='count'&&k!=='height')||!(Number.isInteger(t.count)&&t.count>0)||!(Number.isFinite(t.height)&&t.height>0))throw new TypeError(`${where}.top_light is {count: lamps a thing, height: what they shine from} or null`);out.top_light=Object.freeze({...t});}
    if(out.glare!==null&&out.glare!==false)out.glare=readGlare(out.glare,undefined,`${where}.glare`);else out.glare=null;
    return Object.freeze(out);
}
/**
 * A day's fields and their defaults, the night's counterpart: how a place looks by daylight.
 * - effects: the frame's effects by day (a list of effects or {preset, ...changes}; see effects.mjs), or null: laid as
 *   strongly as the night is not, so at dusk the day's look goes out as the night's comes in.
 */
export const DAY=Object.freeze({effects:null});
/** A day record checked and filled in from the defaults. Unknown fields are refused. */
export function readDay(day,where='day'){
    if(!day||typeof day!=='object'||Array.isArray(day))throw new TypeError(`${where} is {${Object.keys(DAY).join(', ')}}`);
    for(const key of Object.keys(day))if(!Object.hasOwn(DAY,key))throw new TypeError(`Unknown ${where} field: ${key} (one of ${Object.keys(DAY).join(', ')})`);
    const out={...DAY,...day},fx=out.effects;
    if(Array.isArray(fx))fx.forEach((e,i)=>{try{effect(e);}catch(error){throw new TypeError(`${where}.effects[${i}]: ${error.message}`);}});
    else if(fx!==null&&!(typeof fx==='object'&&typeof fx.preset==='string'))throw new TypeError(`${where}.effects is a list of effects, {preset, ...changes} or null`);
    return Object.freeze(out);
}
/**
 * Where rooms thin the night, as the light layer's `areas` (drawNight's `areas`): an outdoor room lets the sky's
 * light in, so the dark there is only as deep as the sky's (`sky`: the world clock's darkness, 0 by day, up to the
 * night's own); an indoor room with a `fill` stands no darker than its fill while its lights are on (its `lights_off`
 * flag not set), however dark the night. `rooms` are room records ({type, fill, rects, flags}, as roomGraph.rooms
 * gives them) and `night` a night record (readNight): the dark is its tint's alpha. Each cut is kept to steps of
 * 1/64, so a sky that darkens slowly repaints the cached tiles only now and then.
 */
export function nightAreas(rooms,night,{sky=0}={}){
    const dark=readColor(night.tint)[3];if(!(dark>0))return [];
    const step=v=>Math.round(Math.max(0,Math.min(1,v))*64)/64,out=[];
    for(const room of rooms??[]){
        const cut=room.type==='outdoor'?1-Math.min(1,Math.max(0,sky)/dark):Number.isFinite(room.fill)&&!room.flags?.lights_off?1-Math.min(1,room.fill/dark):0;
        const k=step(cut);if(k>0&&room.rects?.length)out.push({rects:room.rects,cut:k});
    }
    return out;
}
