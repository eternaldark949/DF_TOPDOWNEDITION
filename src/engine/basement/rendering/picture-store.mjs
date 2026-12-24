// ===== LV0 BASEMENT =====
// The two backends own different pixel storage but make the same decisions about retention.
// A ceiling on resident RGBA pixels, allocated on demand. A missing memory hint gets the smaller cap.
export function pictureLimit(memory=globalThis.navigator?.deviceMemory){
    return (memory>=4?96:64)*1048576;
}

export function checkPictureLimit(bytes){
    if(bytes!==null&&(!Number.isSafeInteger(bytes)||bytes<=0))throw new RangeError('Picture limit must be a positive whole number of bytes or null');
}

// A build can run lazily, after submission. Associate only builds that actually
// used a texture's base colour with the tiles they waited for. No global key
// generation, and no reverse list keeping an evicted picture alive.
export const pendingPaints=new WeakMap();

// When both are busy, leave three quarters for artwork and one quarter for composited layers.
// Either can borrow idle space. Never displace visible art to prepare an off-screen tile.
export class pictureStore {
    #entries=new Map();#bytes=0;#layerBytes=0;#frame=0;#free;#pending=0;#temporary=new Set();#place=null;
    #initialLimit;
    constructor(limit,free){
        this.#initialLimit=this.limit=limit;this.#free=free;
        this.hits=this.builds=this.evictions=this.fallbacks=this.prepared=0;
    }
    setLimit(bytes){
        checkPictureLimit(bytes);
        this.limit=bytes??this.#initialLimit;
        // Use the usual eviction order, including the backend's release hook.
        if(this.#bytes>this.limit)this.reserve(0,false,true);
    }
    idleBytes(frames){
        if(!Number.isSafeInteger(frames)||frames<1)throw new RangeError('Idle frames must be a positive integer');
        let bytes=0;
        for(const entry of this.#entries.values()){
            const last=entry.frame<0?entry.wanted:entry.frame;
            if(this.#frame-last>=frames)bytes+=entry.bytes;
        }
        return bytes;
    }
    beginFrame(){
        this.#frame++;
        // Short-lived animation frames are useless once their replacement was displayed.
        for(const entry of this.#temporary)if(entry.frame<this.#frame-1)this.#remove(entry);
        this.hits=this.builds=this.evictions=this.fallbacks=this.prepared=0;
    }
    get statistics(){
        return Object.freeze({pictures:this.#entries.size,bytes:this.#bytes,max_bytes:this.limit,layer_bytes:this.#layerBytes,
            hits:this.hits,builds:this.builds,evictions:this.evictions,fallbacks:this.fallbacks,prepared:this.prepared});
    }
    // Prefer the exact density. A sharper neighbour also works for scale-independent paint.
    // A speculative lookup never promotes a tile ahead of the ones actually on screen.
    #current(id){
        const entry=this.#entries.get(id);
        if(entry?.waiting){
            for(const tile of entry.waiting)if(tile.state==='painted'){
                this.#remove(entry);
                return;
            }
        }
        return entry;
    }
    find(id,key,next,stamp){
        let entry=this.#current(id);
        if(!entry&&next!==undefined){
            const sharper=this.#current(key+'@'+next);
            if(sharper?.scalable)entry=sharper;
        }
        if(entry&&!stamp&&entry.frame<0)entry.wanted=this.#frame;
        if(entry&&stamp){
            if(entry.frame<0)this.#pending-=entry.bytes;
            this.#entries.delete(entry.id);this.#entries.set(entry.id,entry);
            entry.frame=this.#frame;entry.place=this.#place;this.hits++;
        }
        return entry;
    }
    #remove(entry){
        this.#entries.delete(entry.id);this.#bytes-=entry.bytes;
        if(entry.layer)this.#layerBytes-=entry.bytes;
        if(entry.frame<0)this.#pending-=entry.bytes;
        this.#temporary.delete(entry);
        this.#free(entry.image);
    }
    // Limit speculative work even on backends without a clock budget.
    canPrepare(bytes){
        if(this.prepared||bytes>this.limit)return false;
        if(this.#bytes+bytes<=this.limit)return true;
        // Room still wanted ahead counts towards a soft eighth. First prove
        // the whole tile fits without evicting anything the last eight frames used.
        let room=this.limit-this.#bytes,pending=this.#pending;
        for(const entry of this.#entries.values()){
            if(entry.frame<0){
                if(entry.wanted>=this.#frame-8)continue;
                pending-=entry.bytes;
            }else if(entry.frame>=this.#frame-8)continue;
            room+=entry.bytes;
            if(room>=bytes&&pending+bytes<=this.limit/8)return true;
        }
        return false;
    }
    reserve(bytes,layer,stamp){
        if(bytes>this.limit||(!stamp&&!this.canPrepare(bytes)))return false;
        if(!stamp&&this.#bytes+bytes>this.limit){
            // Discard abandoned preloads first, including those left behind by a turn.
            for(const entry of this.#entries.values()){
                if(entry.frame<0&&entry.wanted<this.#frame-8){
                    this.#remove(entry);this.evictions++;
                    if(this.#bytes+bytes<=this.limit&&this.#pending+bytes<=this.limit/8)break;
                }
            }
        }
        while(this.#bytes+bytes>this.limit){
            const preferLayer=this.#layerBytes+(layer?bytes:0)>this.limit/4;
            let victim=null;
            for(const entry of this.#entries.values()){
                if(!stamp&&(entry.frame<0||entry.frame>=this.#frame-8))continue;
                // Look past this frame's art for unused preloads and pictures left behind.
                if(entry.frame<this.#frame-1){victim=entry;break;}
                // Recency wins over a soft share. Within the same frame prefer the
                // overrepresented group, then its least recently stamped picture.
                if(!victim||entry.frame<victim.frame||
                    (entry.frame===victim.frame&&entry.layer===preferLayer&&victim.layer!==preferLayer))victim=entry;
            }
            this.#remove(victim);this.evictions++;
        }
        return true;
    }
    keep(id,image,bytes,layer,stamp,packets,temporary=false){
        // Device-pixel effects would change size when a sharper picture is scaled down.
        const scalable=!packets.some(p=>p.material_id||p.material?.shadow||p.material?.blur);
        const entry={id,image,bytes,layer,scalable,waiting:pendingPaints.get(packets),frame:stamp?this.#frame:-1,wanted:this.#frame,place:this.#place};
        if(temporary)this.#temporary.add(entry);
        if(!stamp)this.#pending+=bytes;
        this.#entries.set(id,entry);this.#bytes+=bytes;
        if(layer)this.#layerBytes+=bytes;
        this.builds++;if(!stamp)this.prepared++;
        return entry;
    }
    // Names the place being drawn from now on. What was last drawn there or in the place just left stays (going back
    // through a door paints nothing again); what only older places drew goes, instead of filling the store to its limit.
    setPlace(place){
        if(place===this.#place)return;
        const left=this.#place;this.#place=place;
        for(const entry of this.#entries.values())if(entry.place!==place&&entry.place!==left)this.#remove(entry);
    }
    // Drops every picture painted from a floor's shapes, a tile shared with other floors included (their keys joined by '|').
    retire(key){
        const own=key+':',shared='|'+own;
        for(const entry of this.#entries.values())if(entry.id.startsWith(own)||entry.id.includes(shared))this.#remove(entry);
    }
    release(prefix=''){
        for(const entry of this.#entries.values())if(entry.id.startsWith(prefix))this.#remove(entry);
    }
}
