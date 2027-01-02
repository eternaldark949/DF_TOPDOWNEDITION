// ===== LV0 BASEMENT =====
// WEATHER COVERS: what a weather leaves on the world as it lasts (snow settling, puddles gathering), as data. A cover
// belongs to one weather state and is a list of stages, each a material laid over the surface it covers, fading in
// between two amounts of cover: a dusting first, then drifts, then a whole white. A material names the covers it takes
// (`covers`, a list of cover ids: a lawn takes snow, a road takes puddles); a weather state names the cover laid on the
// tops of walled parts (roofs, ledges, car roofs, kerbs). How much cover there is (0 to 1) is the world's weather's
// to keep (worldWeather.cover); drawing reads it in steps (COVER_STEPS), so a still picture is painted again only when
// its cover reaches a new step.

/** The fields of a weather cover record: the state whose cover it is, and its stages ({material, from, to, replaces, whole}). */
export const WEATHER_COVER=Object.freeze({state:'',stages:Object.freeze([])});
/** How many steps cover is drawn at, from none to whole. */
export const COVER_STEPS=16;
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
/**
 * A weather cover record checked: `state` (a weather state's name) and `stages`, each `{material, from = 0, to = 1,
 * whole = false}`: the material laid over the surface, fully shown at `to` of cover and not at all at or under `from`.
 * Once fully shown, a stage that `replaces` hides the stages before it (its own art holds them), and a `whole` one hides
 * the surface too (deep snow): what it hides is not drawn at all, which saves their fills. Unknown fields are refused.
 */
export function readWeatherCover(record,where='weather_cover'){
    if(!plain(record))throw new TypeError(`${where} is {state, stages: [{material, from, to}]}`);
    const {kind,...fields}=record;
    for(const key of Object.keys(fields))if(!Object.hasOwn(WEATHER_COVER,key))throw new TypeError(`${where}: unknown field ${key} (one of ${Object.keys(WEATHER_COVER).join(', ')})`);
    if(typeof fields.state!=='string'||!fields.state)throw new TypeError(`${where}.state names the weather state whose cover it is`);
    if(!Array.isArray(fields.stages)||!fields.stages.length)throw new TypeError(`${where}.stages is a list of {material, from, to}`);
    const stages=fields.stages.map((s,i)=>{
        const at=`${where}.stages[${i}]`;
        if(!plain(s)||Object.keys(s).some(k=>!['material','from','to','replaces','whole'].includes(k)))throw new TypeError(`${at} is {material, from, to, replaces, whole}`);
        for(const key of ['replaces','whole'])if(s[key]!==undefined&&typeof s[key]!=='boolean')throw new TypeError(`${at}.${key} is true or false`);
        if(typeof s.material!=='string'||!s.material)throw new TypeError(`${at}.material names a material`);
        const from=s.from??0,to=s.to??1;
        if(!(Number.isFinite(from)&&Number.isFinite(to)&&from>=0&&to<=1&&to>from))throw new TypeError(`${at}: from and to are cover amounts, 0 <= from < to <= 1`);
        return Object.freeze({material:s.material,from,to,replaces:!!(s.replaces||s.whole),whole:s.whole??false});
    });
    return Object.freeze({state:fields.state,stages:Object.freeze(stages)});
}
/**
 * The stages of a cover shown at `amount`, each with how strongly ([stage, k]), from the last fully shown stage that
 * replaces those before it; `hides` when one fully shown hides the surface too (whole).
 */
export function shownStages(stages,amount){
    let first=0,hides=false;
    for(let i=stages.length-1;i>=0;i--){if(stages[i].replaces&&stageShown(amount,stages[i])>=1){first=i;break;}}
    for(let i=first;i<stages.length;i++)if(stages[i].whole&&stageShown(amount,stages[i])>=1)hides=true;
    const out=[];for(let i=first;i<stages.length;i++){const k=stageShown(amount,stages[i]);if(k>0)out.push([stages[i],k]);}
    return {stages:out,hides};
}
/** An amount of cover in its drawing step (0 to 1). */
export const coverStep=a=>Math.round(Math.max(0,Math.min(1,+a||0))*COVER_STEPS)/COVER_STEPS;
/** How strongly a stage shows at `amount` of cover (0 to 1). */
export const stageShown=(amount,{from,to})=>Math.max(0,Math.min(1,(amount-from)/(to-from)));
/**
 * The cover amounts a drawing reads, `{state: amount}`, each in its step and only those above none; null when there are none.
 */
export function coverAmounts(amounts){
    if(amounts===null||amounts===undefined)return null;
    if(!plain(amounts))throw new TypeError('Weather cover is {state: amount (0 to 1)}');
    const out={};for(const [state,a] of Object.entries(amounts)){if(!Number.isFinite(a))throw new TypeError(`Weather cover ${state} is a number from 0 to 1`);const s=coverStep(a);if(s>0)out[state]=s;}
    return Object.keys(out).length?out:null;
}
/** A key naming cover amounts, for a still picture painted under them. */
export const coverKey=amounts=>amounts?Object.keys(amounts).sort().map(s=>`${s}${Math.round(amounts[s]*COVER_STEPS)}`).join(','):'';
